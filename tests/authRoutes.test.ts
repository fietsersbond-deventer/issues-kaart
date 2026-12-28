// Inloggen, sessies en wachtwoordherstel.
//
// Echt: de route-handlers, de middleware, de sessie-hooks, server/utils/sessions,
// bcrypt en een gemigreerde in-memory database met een beheerder (wachtwoord
// STRONG_PASSWORD) en een gewone gebruiker. Nep: de Nuxt/H3-laag (routeHarness
// uit helpers/server), de sessiecookie van nuxt-auth-utils (een object per
// test) en de mailer, die alleen de verzonden mails opvangt.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import bcrypt from "bcryptjs";
import type { DatabaseSync } from "node:sqlite";
import type { H3Event } from "h3";
import { admin, migratedDatabase, routeHarness, seed } from "./helpers/server";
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
  useFakeSessionCookie();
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

/** De inhoud van de sessiecookie, zoals nuxt-auth-utils die versleuteld bewaart. */
let sessionCookie: { user?: unknown; secure?: { sessionToken: string } };

/** De sessie-functies van nuxt-auth-utils, met de cookie als gewoon object. */
function useFakeSessionCookie() {
  sessionCookie = {};
  vi.stubGlobal("setUserSession", async (_event: H3Event, data: object) => {
    sessionCookie = structuredClone(data);
  });
  vi.stubGlobal("replaceUserSession", async (_event: H3Event, data: object) => {
    sessionCookie = structuredClone(data);
  });
  vi.stubGlobal("getUserSession", async () => structuredClone(sessionCookie));
  vi.stubGlobal("clearUserSession", async () => {
    sessionCookie = {};
  });
}

/** Het sessietoken in de cookie na inloggen. */
function sessionToken() {
  return sessionCookie.secure!.sessionToken;
}

function storedSessions() {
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

  it("zet de gebruiker in de sessiecookie, met het sessietoken in het geheime deel", async () => {
    const result = await login();

    expect(sessionCookie.user).toEqual(admin);
    expect(result).not.toHaveProperty("secure");
    const { findSessionUser } = await import("../server/utils/sessions");
    expect(findSessionUser(sessionToken())).toEqual(admin);
  });

  it("trekt een eerdere sessie in dezelfde browser in", async () => {
    await login();
    const previous = sessionToken();

    await login();

    const { findSessionUser } = await import("../server/utils/sessions");
    expect(findSessionUser(previous)).toBeUndefined();
    expect(findSessionUser(sessionToken())).toEqual(admin);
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
    "weigert $credentials met 401 en maakt geen sessie aan",
    async ({ username, password }) => {
      await expect(
        post("login.post", { username, password }),
      ).rejects.toMatchObject({ statusCode: 401 });

      expect(storedSessions()).toEqual([]);
      expect(sessionCookie).toEqual({});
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

describe("gebruiker in de request-context", () => {
  async function runMiddleware() {
    const middleware = (await import("../server/middleware/user")).default;
    await middleware(harness.event);
    return harness.event.context.user;
  }

  it("is leeg zonder sessiecookie", async () => {
    expect(await runMiddleware()).toBeNull();
  });

  it("is de gebruiker van een geldige sessie", async () => {
    await login();

    expect(await runMiddleware()).toEqual(admin);
  });

  // Rol en naam komen uit de database, zodat een wijziging door een beheerder
  // direct geldt.
  it("heeft de actuele rol en naam, niet die uit de cookie", async () => {
    await login();
    db.prepare(
      "UPDATE users SET role = 'user', name = 'Nieuwe naam' WHERE id = ?",
    ).run(admin.id);

    expect(await runMiddleware()).toEqual({
      id: admin.id,
      username: admin.username,
      name: "Nieuwe naam",
      role: "user",
    });
  });

  it("is leeg en wist de cookie als de sessie is ingetrokken", async () => {
    await login();
    const { revokeAllUserSessions } = await import("../server/utils/sessions");
    revokeAllUserSessions(admin.id);

    expect(await runMiddleware()).toBeNull();
    expect(sessionCookie).toEqual({});
  });

  // Zuster-subdomeinen zijn same-site: SameSite=Lax stuurt de cookie dan mee.
  it.each(["https://zutphen.kaart.fietsersbond.nl", "https://evil.test"])(
    "weigert een wijzigend verzoek van %s",
    async (origin) => {
      await login();
      Object.assign(harness.event, {
        method: "POST",
        headers: new Headers({
          origin,
          host: "deventer.kaart.fietsersbond.nl",
        }),
      });

      await expect(runMiddleware()).rejects.toMatchObject({ statusCode: 403 });
    },
  );

  it.each([
    { method: "POST", origin: "https://deventer.kaart.fietsersbond.nl" },
    { method: "GET", origin: "https://zutphen.kaart.fietsersbond.nl" },
  ])("laat $method van $origin door", async ({ method, origin }) => {
    await login();
    Object.assign(harness.event, {
      method,
      headers: new Headers({ origin, host: "deventer.kaart.fietsersbond.nl" }),
    });

    expect(await runMiddleware()).toEqual(admin);
  });

  it("verlengt een sessie die over de helft is en zet de cookie opnieuw", async () => {
    await login();
    db.prepare(
      "UPDATE refresh_tokens SET expires_at = datetime('now', '+2 days')",
    ).run();
    const replace = vi.fn(globalThis.replaceUserSession);
    vi.stubGlobal("replaceUserSession", replace);

    expect(await runMiddleware()).toEqual(admin);
    expect(replace).toHaveBeenCalledOnce();
    const { expires_at } = db
      .prepare("SELECT expires_at FROM refresh_tokens")
      .get() as { expires_at: string };
    expect(Date.parse(expires_at) - Date.now()).toBeGreaterThan(6 * 86_400_000);
  });

  it("zet de cookie niet opnieuw bij een verse sessie", async () => {
    await login();
    const replace = vi.fn(globalThis.replaceUserSession);
    vi.stubGlobal("replaceUserSession", replace);

    await runMiddleware();
    expect(replace).not.toHaveBeenCalled();
  });

  it("is leeg als de gebruiker verwijderd is", async () => {
    await login();
    db.prepare("DELETE FROM refresh_tokens WHERE user_id = ?").run(admin.id);
    db.prepare("DELETE FROM users WHERE id = ?").run(admin.id);

    expect(await runMiddleware()).toBeNull();
  });
});

describe("sessie-hooks", () => {
  type Hook = (session: typeof sessionCookie, event: H3Event) => unknown;
  let hooks: Record<string, Hook>;

  beforeEach(async () => {
    hooks = {};
    vi.stubGlobal("defineNitroPlugin", (plugin: () => void) => plugin);
    vi.stubGlobal("sessionHooks", {
      hook: (name: string, hook: Hook) => {
        hooks[name] = hook;
      },
    });
    const plugin = (await import("../server/plugins/session")).default;
    (plugin as unknown as () => void)();
  });

  it("trekt bij uitloggen de sessie in de database in", async () => {
    await login();
    const token = sessionToken();

    await hooks.clear!(sessionCookie, harness.event);

    const { findSessionUser } = await import("../server/utils/sessions");
    expect(findSessionUser(token)).toBeUndefined();
  });

  it("geeft de browser de actuele naam en rol", async () => {
    await login();
    db.prepare("UPDATE users SET name = 'Nieuwe naam' WHERE id = ?").run(
      admin.id,
    );

    await hooks.fetch!(structuredClone(sessionCookie), harness.event);

    expect(sessionCookie.user).toEqual({ ...admin, name: "Nieuwe naam" });
    expect(sessionCookie.secure?.sessionToken).toBeDefined();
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

  it("antwoordt een bekende gebruiker hetzelfde als de mail blijft hangen of mislukt", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    sendMail.mockReturnValueOnce(new Promise(() => {}));
    expect(await post(REQUEST, { email: admin.username })).toEqual({
      success: true,
    });

    sendMail.mockRejectedValueOnce(new Error("mailserver onbereikbaar"));
    expect(await post(REQUEST, { email: admin.username })).toEqual({
      success: true,
    });
    await vi.waitFor(() => expect(logged).toHaveBeenCalled());
    logged.mockRestore();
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
    await login();
    const token = sessionToken();
    insertResetToken("valid", tomorrow());

    await post(CONFIRM, { token: "valid", password: NEW_PASSWORD });

    const { findSessionUser } = await import("../server/utils/sessions");
    expect(findSessionUser(token)).toBeUndefined();
  });

  it("weigert een token dat vandaag om middernacht (UTC) verliep", async () => {
    // ISO-datum zoals de server die opslaat; vergeleken via julianday().
    db.exec(
      `INSERT INTO password_reset_tokens (user_id, token, expires_at) VALUES (${admin.id}, 'expired', strftime('%Y-%m-%dT00:00:00.000Z', 'now'))`,
    );

    await expect(
      post(CONFIRM, { token: "expired", password: STRONG_PASSWORD }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});
