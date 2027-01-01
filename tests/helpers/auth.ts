// Gedeelde opzet voor inloggen, sessies en wachtwoordherstel.
//
// Echt: de route-handlers, server/utils/sessions, bcrypt en een gemigreerde
// in-memory database met een beheerder (wachtwoord STRONG_PASSWORD) en een
// gewone gebruiker. Mocks: de Nuxt/H3-laag (routeHarness), de sessiecookie van
// nuxt-auth-utils (een object per test) en de mailer, die alleen de verzonden
// mails opvangt.
//
// Een testbestand roept setupAuth() aan en laat getDb zelf met vi.mock de
// `context.db` van deze helper teruggeven.
import bcrypt from "bcryptjs";
import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { H3Event } from "h3";
import { afterEach, beforeEach, vi } from "vitest";
import { admin, routeHarness, migratedDatabase, seed } from "./server";

/** De database, de mock-request en de sessiecookie van de lopende test. */
export const context = {} as {
  db: DatabaseSync;
  harness: ReturnType<typeof routeHarness>;
  /** De inhoud van de sessiecookie, zoals nuxt-auth-utils die versleuteld bewaart. */
  sessionCookie: { user?: unknown; secure?: { sessionToken: string } };
};

/** Sterk genoeg voor de wachtwoordcontrole (zxcvbn-score van minstens 3). */
export const STRONG_PASSWORD = "sunrise!Giraffe!718!Harbour";
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

// ---------------------------------------------------------------------------
// Hulpfuncties
// ---------------------------------------------------------------------------

export const sendMail = vi.fn().mockResolvedValue(undefined);

/** Zet voor elke test in dit bestand de database en de mock-sessiecookie klaar. */
export function setupAuth() {
  beforeEach(async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    context.harness = routeHarness();
    context.db = await migratedDatabase();
    seed(context.db);
    // Kostfactor 4: snel genoeg voor tests.
    context.db
      .prepare("UPDATE users SET password_hash = ? WHERE id = ?")
      .run(bcrypt.hashSync(STRONG_PASSWORD, 4), admin.id);
    vi.stubGlobal("useNodeMailer", () => ({ sendMail }));
    sendMail.mockClear();
    useFakeSessionCookie();
  });

  afterEach(() => {
    context.db.close();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });
}

/** De auth-routes, per pad onder server/api/auth. */
const routes = {
  "login.post": () => import("../../server/api/auth/login.post"),
  "check-password.post": () =>
    import("../../server/api/auth/check-password.post"),
  "reset-password/request.post": () =>
    import("../../server/api/auth/reset-password/request.post"),
  "reset-password/confirm.post": () =>
    import("../../server/api/auth/reset-password/confirm.post"),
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
export async function post<P extends RoutePath>(
  path: P,
  body: Record<string, unknown>,
) {
  context.harness.input.body = body;
  return (await handler(path))(context.harness.event);
}

export async function login() {
  return post("login.post", {
    username: admin.username,
    password: STRONG_PASSWORD,
  });
}

/** De sessie-functies van nuxt-auth-utils, met de cookie als gewoon object. */
function useFakeSessionCookie() {
  context.sessionCookie = {};
  vi.stubGlobal("setUserSession", async (_event: H3Event, data: object) => {
    context.sessionCookie = structuredClone(data);
  });
  vi.stubGlobal("replaceUserSession", async (_event: H3Event, data: object) => {
    context.sessionCookie = structuredClone(data);
  });
  vi.stubGlobal("getUserSession", async () =>
    structuredClone(context.sessionCookie),
  );
  vi.stubGlobal("clearUserSession", async () => {
    context.sessionCookie = {};
  });
}

/** Het sessietoken in de cookie na inloggen. */
export function sessionToken() {
  return context.sessionCookie.secure!.sessionToken;
}

export function storedSessions() {
  return context.db.prepare("SELECT * FROM refresh_tokens").all();
}

export function storedResetTokens() {
  return context.db
    .prepare("SELECT token FROM password_reset_tokens")
    .all()
    .map((row) => String(row.token));
}

/** De server bewaart tokens alleen als SHA-256-hash. */
export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

/** Slaat een hersteltoken op zoals de server dat doet: alleen de hash. */
export function insertResetToken(token: string, expiresAt: string) {
  context.db
    .prepare(
      "INSERT INTO password_reset_tokens (user_id, token, expires_at) VALUES (?, ?, ?)",
    )
    .run(admin.id, hashToken(token), expiresAt);
}

export const tomorrow = () => new Date(Date.now() + ONE_DAY_MS).toISOString();

/** Het token uit de link in de laatst verstuurde mail. */
export function mailedResetToken() {
  const { text } = sendMail.mock.lastCall![0] as { text: string };
  return text.match(/\/reset-password\/([0-9a-f]+)/)![1]!;
}

export function adminPasswordMatches(password: string) {
  const row = context.db
    .prepare("SELECT password_hash FROM users WHERE id = ?")
    .get(admin.id)!;
  return bcrypt.compareSync(password, String(row.password_hash));
}
