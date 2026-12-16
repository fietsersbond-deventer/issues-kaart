// Inloggen, sessies, refresh tokens en wachtwoordherstel.
//
// Echt: de route-handlers, tokenUtils, verifyToken, bcrypt en een gemigreerde
// in-memory database met een beheerder (wachtwoord STRONG_PASSWORD) en een
// gewone gebruiker. Nep: de Nuxt/H3-laag (routeHarness uit helpers/server: de
// test vult body en headers zelf in) en de mailer, die alleen de verzonden
// mails opvangt.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SignJWT } from "jose";
import bcrypt from "bcryptjs";
import type { DatabaseSync } from "node:sqlite";
import type { H3Event } from "h3";
import {
  admin,
  member,
  migratedDatabase,
  routeHarness,
  seed,
} from "./helpers/server";
import { createHash } from "node:crypto";

let db: DatabaseSync;
vi.mock("../server/utils/db", () => ({ getDb: () => db }));

// ---------------------------------------------------------------------------
// Testdata
// ---------------------------------------------------------------------------

/** Sterk genoeg voor de wachtwoordcontrole (zxcvbn-score van minstens 3). */
const STRONG_PASSWORD = "sunrise!Giraffe!718!Harbour";
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

// ---------------------------------------------------------------------------
// Hulpfuncties
// ---------------------------------------------------------------------------

let harness: ReturnType<typeof routeHarness>;
const sendMail = vi.fn().mockResolvedValue(undefined);

beforeEach(async () => {
  vi.stubEnv("NUXT_JWT_SECRET", "unit-test-secret-not-for-production");
  vi.spyOn(console, "error").mockImplementation(() => {});
  harness = routeHarness();
  db = await migratedDatabase();
  seed(db);
  // Kostfactor 4: snel genoeg voor tests.
  db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(
    bcrypt.hashSync(STRONG_PASSWORD, 4),
    admin.id,
  );
  vi.stubGlobal("useNodeMailer", () => ({ sendMail }));
  sendMail.mockClear();
});

afterEach(() => {
  db.close();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

/** De auth-routes, per pad onder server/api/auth. */
const routes = {
  "login.post": () => import("../server/api/auth/login.post"),
  "refresh.post": () => import("../server/api/auth/refresh.post"),
  "session.get": () => import("../server/api/auth/session.get"),
  "check-password.post": () => import("../server/api/auth/check-password.post"),
  "reset-password/request.post": () =>
    import("../server/api/auth/reset-password/request.post"),
  "reset-password/confirm.post": () =>
    import("../server/api/auth/reset-password/confirm.post"),
};
type RoutePath = keyof typeof routes;
type RouteHandler<P extends RoutePath> = Awaited<
  ReturnType<(typeof routes)[P]>
>["default"];

async function handler<P extends RoutePath>(path: P) {
  const route = (await routes[path]()).default;
  return route as unknown as (
    event: H3Event,
  ) => Promise<Awaited<ReturnType<RouteHandler<P>>>>;
}

/** Roept een route aan met deze body. */
async function post<P extends RoutePath>(
  path: P,
  body: Record<string, unknown>,
) {
  harness.input.body = body;
  return (await handler(path))(harness.event);
}

async function login() {
  return post("login.post", {
    username: admin.username,
    password: STRONG_PASSWORD,
  });
}

/** Zet de echte verifyToken klaar voor routes die hem als Nuxt-auto-import gebruiken. */
async function useRealVerifyToken() {
  const { verifyToken } = await import("../server/utils/verifyToken");
  vi.stubGlobal("verifyToken", verifyToken);
  return verifyToken;
}

/** Een toegangstoken zoals een site met hetzelfde geheim het zou uitgeven. */
function signAccessToken(
  claims: { site?: string; expiresAt?: number | string } = {},
) {
  const { site = "http://localhost:3000", expiresAt = "1h" } = claims;
  return new SignJWT({ ...admin })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(site)
    .setAudience(site)
    .setExpirationTime(expiresAt)
    .sign(new TextEncoder().encode(process.env.NUXT_JWT_SECRET));
}

function setBearer(token: string) {
  harness.input.headers.authorization = `Bearer ${token}`;
}

function storedRefreshTokens() {
  return db.prepare("SELECT * FROM refresh_tokens").all();
}

function storedResetTokens() {
  return db
    .prepare("SELECT token FROM password_reset_tokens")
    .all()
    .map((row) => String(row.token));
}

/** De server bewaart tokens alleen als SHA-256-hash. */
function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

/** Slaat een hersteltoken op zoals de server dat doet: alleen de hash. */
function insertResetToken(token: string, expiresAt: string) {
  db.prepare(
    "INSERT INTO password_reset_tokens (user_id, token, expires_at) VALUES (?, ?, ?)",
  ).run(admin.id, hashToken(token), expiresAt);
}

const tomorrow = () => new Date(Date.now() + ONE_DAY_MS).toISOString();

/** Het token uit de link in de laatst verstuurde mail. */
function mailedResetToken() {
  const { text } = sendMail.mock.lastCall![0] as { text: string };
  return text.match(/\/reset-password\/([0-9a-f]+)/)![1]!;
}

function adminPasswordMatches(password: string) {
  const row = db
    .prepare("SELECT password_hash FROM users WHERE id = ?")
    .get(admin.id)!;
  return bcrypt.compareSync(password, String(row.password_hash));
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("inloggen", () => {
  it("geeft de gebruiker terug zonder wachtwoordhash", async () => {
    const result = await login();

    expect(result.user).toEqual(admin);
    expect(result).not.toHaveProperty("password_hash");
  });

  it("geeft een geldig toegangstoken uit", async () => {
    const result = await login();

    const verifyToken = await useRealVerifyToken();
    expect(await verifyToken(result.token)).toMatchObject(admin);
  });

  it("weigert een verzoek zonder gebruikersnaam en wachtwoord met 400", async () => {
    await expect(post("login.post", {})).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it.each([
    {
      credentials: "een onbekende gebruiker",
      username: "absent",
      password: STRONG_PASSWORD,
    },
    {
      credentials: "een fout wachtwoord",
      username: admin.username,
      password: "wrong",
    },
  ])(
    "weigert $credentials met 401 en geeft geen refresh token uit",
    async ({ username, password }) => {
      await expect(
        post("login.post", { username, password }),
      ).rejects.toMatchObject({ statusCode: 401 });

      expect(storedRefreshTokens()).toEqual([]);
    },
  );

  it("weigert een gebruiker die nog geen wachtwoord heeft ingesteld met 401", async () => {
    const { NO_PASSWORD_HASH } =
      await import("../server/utils/passwordResetTokens");
    db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(
      NO_PASSWORD_HASH,
      admin.id,
    );

    await expect(
      post("login.post", { username: admin.username, password: "!" }),
    ).rejects.toMatchObject({ statusCode: 401 });
  });
});

describe("sessie", () => {
  it("geeft de gebruiker van een geldig toegangstoken terug", async () => {
    const { token } = await login();
    const session = await handler("session.get");
    await useRealVerifyToken();

    setBearer(token);

    expect(await session(harness.event)).toEqual(admin);
  });

  it("geeft de actuele rol terug na een wijziging door een beheerder", async () => {
    const { token } = await login();
    const session = await handler("session.get");
    await useRealVerifyToken();
    db.prepare("UPDATE users SET role = 'user' WHERE id = ?").run(admin.id);

    setBearer(token);

    expect(await session(harness.event)).toEqual({ ...admin, role: "user" });
  });

  it("weigert het token van een verwijderde gebruiker met 401", async () => {
    const { token } = await login();
    const session = await handler("session.get");
    await useRealVerifyToken();
    db.prepare("DELETE FROM refresh_tokens WHERE user_id = ?").run(admin.id);
    db.prepare("DELETE FROM users WHERE id = ?").run(admin.id);

    setBearer(token);

    await expect(session(harness.event)).rejects.toMatchObject({
      statusCode: 401,
    });
  });

  it("weigert een verzoek zonder token met 401", async () => {
    const session = await handler("session.get");
    await useRealVerifyToken();

    await expect(session(harness.event)).rejects.toMatchObject({
      statusCode: 401,
    });
  });

  it("weigert een ongeldig token met 401", async () => {
    const session = await handler("session.get");
    await useRealVerifyToken();

    setBearer("broken");

    await expect(session(harness.event)).rejects.toMatchObject({
      statusCode: 401,
    });
  });

  it("herkent een verlopen toegangstoken als TokenExpiredError", async () => {
    const verifyToken = await useRealVerifyToken();
    // Verlopen op 1 seconde na 1 januari 1970.
    const expired = await signAccessToken({ expiresAt: 1 });

    await expect(verifyToken(expired)).rejects.toMatchObject({
      name: "TokenExpiredError",
    });
  });

  // Alle afdelingen kunnen hetzelfde JWT-geheim hebben: een token is alleen
  // geldig op de site die het uitgaf.
  it("weigert een toegangstoken van een andere site met hetzelfde geheim", async () => {
    const verifyToken = await useRealVerifyToken();
    const otherSite = await signAccessToken({
      site: "https://andere-afdeling.example",
    });

    await expect(verifyToken(otherSite)).rejects.toThrow();
  });

  it("weigert een toegangstoken zonder site, zoals van vóór deze controle", async () => {
    const verifyToken = await useRealVerifyToken();
    const withoutSite = await new SignJWT({ ...admin })
      .setProtectedHeader({ alg: "HS256" })
      .setExpirationTime("1h")
      .sign(new TextEncoder().encode(process.env.NUXT_JWT_SECRET));

    await expect(verifyToken(withoutSite)).rejects.toThrow();
  });

  it("geeft geen toegangstoken uit als NUXT_PUBLIC_APP_URL ontbreekt", async () => {
    vi.stubEnv("NUXT_PUBLIC_APP_URL", "");

    await expect(login()).rejects.toMatchObject({ statusCode: 500 });
  });

  it("controleert de site tegen NUXT_PUBLIC_APP_URL, ook met een slash erachter", async () => {
    vi.stubEnv("NUXT_PUBLIC_APP_URL", "https://deventer.example/");
    const verifyToken = await useRealVerifyToken();

    const ownSite = await signAccessToken({ site: "https://deventer.example" });
    const localhost = await signAccessToken();

    expect(await verifyToken(ownSite)).toMatchObject(admin);
    await expect(verifyToken(localhost)).rejects.toThrow();
  });
});

describe("gebruiker in de request-context", () => {
  async function runMiddleware() {
    await useRealVerifyToken();
    const middleware = (await import("../server/middleware/user")).default;
    await middleware(harness.event);
    return harness.event.context.user;
  }

  it("is leeg zonder token", async () => {
    expect(await runMiddleware()).toBeNull();
  });

  it("is leeg bij een ongeldig token", async () => {
    setBearer("bad");

    expect(await runMiddleware()).toBeNull();
  });

  it("is de gebruiker van een geldig token", async () => {
    const { token } = await login();
    setBearer(token);

    expect(await runMiddleware()).toMatchObject(admin);
  });

  // Het token is 4 uur geldig; rol en naam komen uit de database, zodat een
  // wijziging door een beheerder direct geldt.
  it("heeft de actuele rol en naam, niet die uit het token", async () => {
    const { token } = await login();
    db.prepare(
      "UPDATE users SET role = 'user', name = 'Nieuwe naam' WHERE id = ?",
    ).run(admin.id);
    setBearer(token);

    expect(await runMiddleware()).toEqual({
      id: admin.id,
      username: admin.username,
      name: "Nieuwe naam",
      role: "user",
    });
  });

  it("is leeg als de gebruiker van het token verwijderd is", async () => {
    const { token } = await login();
    db.prepare("DELETE FROM refresh_tokens WHERE user_id = ?").run(admin.id);
    db.prepare("DELETE FROM users WHERE id = ?").run(admin.id);
    setBearer(token);

    expect(await runMiddleware()).toBeNull();
  });
});

describe("refresh token vernieuwen", () => {
  it("weigert een verzoek zonder refresh token met 400", async () => {
    await expect(post("refresh.post", {})).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("geeft de gebruiker en een nieuw refresh token terug", async () => {
    const { refreshToken } = await login();

    const next = await post("refresh.post", { refreshToken });

    expect(next.user).toEqual(admin);
    expect(next.refreshToken).not.toBe(refreshToken);
  });

  it("weigert een refresh token dat al gebruikt is met 401", async () => {
    const { refreshToken } = await login();
    await post("refresh.post", { refreshToken });

    await expect(post("refresh.post", { refreshToken })).rejects.toMatchObject({
      statusCode: 401,
    });
  });

  it("kan het nieuwe refresh token weer gebruiken", async () => {
    const { refreshToken } = await login();
    const next = await post("refresh.post", { refreshToken });

    const latest = await post("refresh.post", {
      refreshToken: next.refreshToken,
    });

    expect(latest.user).toEqual(admin);
    expect(latest.refreshToken).not.toBe(next.refreshToken);
  });
});

describe("refresh tokens intrekken", () => {
  it("trekt één token in en laat de andere van dezelfde gebruiker geldig", async () => {
    const tokens = await import("../server/utils/tokenUtils");
    const revoked = tokens.generateRefreshToken(admin.id);
    const kept = tokens.generateRefreshToken(admin.id);

    tokens.revokeRefreshToken(revoked);

    expect(() => tokens.verifyRefreshToken(revoked)).toThrow();
    expect(tokens.verifyRefreshToken(kept).id).toBe(admin.id);
  });

  it("trekt alle tokens van een gebruiker in, maar niet die van een ander", async () => {
    const tokens = await import("../server/utils/tokenUtils");
    const own = tokens.generateRefreshToken(admin.id);
    const other = tokens.generateRefreshToken(member.id);

    tokens.revokeAllUserRefreshTokens(admin.id);

    expect(() => tokens.verifyRefreshToken(own)).toThrow();
    expect(tokens.verifyRefreshToken(other).id).toBe(member.id);
  });
});

describe("wachtwoordsterkte", () => {
  beforeEach(() => insertResetToken("valid", tomorrow()));

  it("weigert een verzoek zonder wachtwoord met 400", async () => {
    await expect(
      post("check-password.post", { token: "valid" }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it.each([
    { link: "zonder token", token: undefined },
    { link: "met een onbekend token", token: "unknown" },
  ])("weigert een verzoek $link met 401", async ({ token }) => {
    await expect(
      post("check-password.post", { password: STRONG_PASSWORD, token }),
    ).rejects.toMatchObject({ statusCode: 401 });
  });

  it("weigert een verlopen token met 401", async () => {
    insertResetToken("expired", new Date(Date.now() - 1000).toISOString());

    await expect(
      post("check-password.post", {
        password: STRONG_PASSWORD,
        token: "expired",
      }),
    ).rejects.toMatchObject({ statusCode: 401 });
  });

  it("keurt een zwak wachtwoord af en noemt de minimale score", async () => {
    expect(
      await post("check-password.post", {
        password: "password",
        token: "valid",
      }),
    ).toMatchObject({ isStrong: false, minimumScore: 3 });
  });

  it("keurt een sterk wachtwoord goed", async () => {
    expect(
      await post("check-password.post", {
        password: STRONG_PASSWORD,
        token: "valid",
      }),
    ).toMatchObject({ isStrong: true });
  });

  it("keurt een wachtwoord van meer dan 128 tekens af", async () => {
    expect(
      await post("check-password.post", {
        password: STRONG_PASSWORD.repeat(5).slice(0, 129),
        token: "valid",
      }),
    ).toMatchObject({
      isStrong: false,
      feedback: { warning: expect.stringContaining("te lang") },
    });
  });
});

describe("wachtwoordherstel aanvragen", () => {
  const REQUEST = "reset-password/request.post";

  it("weigert een verzoek zonder e-mailadres met 400", async () => {
    await expect(post(REQUEST, {})).rejects.toMatchObject({ statusCode: 400 });
  });

  it("geeft voor een onbekend adres hetzelfde antwoord, maar verstuurt geen mail", async () => {
    expect(await post(REQUEST, { email: "unknown@example.test" })).toEqual({
      success: true,
    });

    expect(sendMail).not.toHaveBeenCalled();
  });

  it("mailt een bekende gebruiker een link met een geldig hersteltoken", async () => {
    expect(await post(REQUEST, { email: admin.username })).toEqual({
      success: true,
    });

    expect(sendMail).toHaveBeenLastCalledWith(
      expect.objectContaining({ to: admin.username }),
    );
    const { findPasswordResetUserId } =
      await import("../server/utils/passwordResetTokens");
    expect(findPasswordResetUserId(mailedResetToken())).toBe(admin.id);
  });

  it("slaat het hersteltoken alleen gehasht op", async () => {
    await post(REQUEST, { email: admin.username });

    expect(storedResetTokens()).toEqual([hashToken(mailedResetToken())]);
  });

  it("escapet de naam van de gebruiker in de HTML van de mail", async () => {
    db.prepare("UPDATE users SET name = ? WHERE id = ?").run(
      "<b>Jan</b>",
      admin.id,
    );

    await post(REQUEST, { email: admin.username });

    const { html } = sendMail.mock.lastCall![0] as { html: string };
    expect(html).toContain("&lt;b&gt;Jan&lt;/b&gt;");
  });

  it("vervangt een eerder hersteltoken door een nieuw", async () => {
    await post(REQUEST, { email: admin.username });
    const [first] = storedResetTokens();

    await post(REQUEST, { email: admin.username });

    const tokens = storedResetTokens();
    expect(tokens).toHaveLength(1);
    expect(tokens[0]).not.toBe(first);
  });
});

describe("wachtwoordherstel bevestigen", () => {
  const CONFIRM = "reset-password/confirm.post";
  const NEW_PASSWORD = `${STRONG_PASSWORD}NEW`;

  it("weigert een verzoek zonder token en wachtwoord met 400", async () => {
    await expect(post(CONFIRM, {})).rejects.toMatchObject({ statusCode: 400 });
  });

  it("weigert een zwak wachtwoord met 400", async () => {
    insertResetToken("valid", tomorrow());

    await expect(
      post(CONFIRM, { token: "valid", password: "123" }),
    ).rejects.toMatchObject({ statusCode: 400 });

    expect(adminPasswordMatches(STRONG_PASSWORD)).toBe(true);
  });

  it("weigert een onbekend token met 400", async () => {
    await expect(
      post(CONFIRM, { token: "unknown", password: NEW_PASSWORD }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("stelt met een geldig token het nieuwe wachtwoord in", async () => {
    insertResetToken("valid", tomorrow());

    expect(
      await post(CONFIRM, { token: "valid", password: NEW_PASSWORD }),
    ).toEqual({ success: true });

    expect(adminPasswordMatches(NEW_PASSWORD)).toBe(true);
  });

  it("verwijdert het token na gebruik, zodat het geen tweede keer werkt", async () => {
    insertResetToken("valid", tomorrow());
    await post(CONFIRM, { token: "valid", password: NEW_PASSWORD });

    expect(storedResetTokens()).toEqual([]);
    await expect(
      post(CONFIRM, { token: "valid", password: NEW_PASSWORD }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("weigert een wachtwoord van meer dan 128 tekens met 400", async () => {
    insertResetToken("valid", tomorrow());

    await expect(
      post(CONFIRM, {
        token: "valid",
        password: NEW_PASSWORD.repeat(5).slice(0, 129),
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("beëindigt de bestaande sessies van de gebruiker", async () => {
    const { refreshToken } = await login();
    insertResetToken("valid", tomorrow());

    await post(CONFIRM, { token: "valid", password: NEW_PASSWORD });

    await expect(post("refresh.post", { refreshToken })).rejects.toMatchObject({
      statusCode: 401,
    });
  });

  it("weigert een token dat vandaag om middernacht (UTC) verliep", async () => {
    // ISO-datum zoals de server die opslaat; vergeleken via julianday().
    db.exec(
      "INSERT INTO password_reset_tokens (user_id, token, expires_at) VALUES (1, 'expired', strftime('%Y-%m-%dT00:00:00.000Z', 'now'))",
    );

    await expect(
      post(CONFIRM, { token: "expired", password: STRONG_PASSWORD }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});
