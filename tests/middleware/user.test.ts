// De ingelogde gebruiker in de request-context.
// Opzet: helpers/auth.
import { describe, expect, it, vi } from "vitest";
import { admin } from "../helpers/server";
import { context, setupAuth, login } from "../helpers/auth";

vi.mock("../../server/utils/db", () => ({ getDb: () => context.db }));

setupAuth();

describe("gebruiker in de request-context", () => {
  async function runMiddleware() {
    const middleware = (await import("../../server/middleware/user")).default;
    await middleware(context.harness.event);
    return context.harness.event.context.user;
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
    context.db
      .prepare(
        "UPDATE users SET role = 'user', name = 'Nieuwe naam' WHERE id = ?",
      )
      .run(admin.id);

    expect(await runMiddleware()).toEqual({
      id: admin.id,
      username: admin.username,
      name: "Nieuwe naam",
      role: "user",
    });
  });

  it("is leeg en wist de cookie als de sessie is ingetrokken", async () => {
    await login();
    const { revokeAllUserSessions } =
      await import("../../server/utils/sessions");
    revokeAllUserSessions(admin.id);

    expect(await runMiddleware()).toBeNull();
    expect(context.sessionCookie).toEqual({});
  });

  // Zuster-subdomeinen zijn same-site: SameSite=Lax stuurt de cookie dan mee.
  it.each(["https://zutphen.kaart.fietsersbond.nl", "https://evil.test"])(
    "weigert een wijzigende request van %s",
    async (origin) => {
      await login();
      Object.assign(context.harness.event, {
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
    Object.assign(context.harness.event, {
      method,
      headers: new Headers({ origin, host: "deventer.kaart.fietsersbond.nl" }),
    });

    expect(await runMiddleware()).toEqual(admin);
  });

  it("verlengt een sessie die over de helft is en zet de cookie opnieuw", async () => {
    await login();
    context.db
      .prepare(
        "UPDATE refresh_tokens SET expires_at = datetime('now', '+2 days')",
      )
      .run();
    const replace = vi.fn(globalThis.replaceUserSession);
    vi.stubGlobal("replaceUserSession", replace);

    expect(await runMiddleware()).toEqual(admin);
    expect(replace).toHaveBeenCalledOnce();
    const { expires_at } = context.db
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
    context.db
      .prepare("DELETE FROM refresh_tokens WHERE user_id = ?")
      .run(admin.id);
    context.db.prepare("DELETE FROM users WHERE id = ?").run(admin.id);

    expect(await runMiddleware()).toBeNull();
  });
});
