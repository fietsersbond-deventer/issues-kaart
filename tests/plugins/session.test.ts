// Sessie-hooks: uitloggen en de actuele gebruiker in de cookie.
// Opzet: helpers/auth.
import type { H3Event } from "h3";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { admin } from "../helpers/server";
import { context, setupAuth, login, sessionToken } from "../helpers/auth";

vi.mock("../../server/utils/db", () => ({ getDb: () => context.db }));

setupAuth();

describe("sessie-hooks", () => {
  type Hook = (
    session: typeof context.sessionCookie,
    event: H3Event,
  ) => unknown;
  let hooks: Record<string, Hook>;

  beforeEach(async () => {
    hooks = {};
    vi.stubGlobal("defineNitroPlugin", (plugin: () => void) => plugin);
    vi.stubGlobal("sessionHooks", {
      hook: (name: string, hook: Hook) => {
        hooks[name] = hook;
      },
    });
    const plugin = (await import("../../server/plugins/session")).default;
    (plugin as unknown as () => void)();
  });

  it("trekt bij uitloggen de sessie in de database in", async () => {
    await login();
    const token = sessionToken();

    await hooks.clear!(context.sessionCookie, context.harness.event);

    const { findSessionUser } = await import("../../server/utils/sessions");
    expect(findSessionUser(token)).toBeUndefined();
  });

  it("geeft de browser de actuele naam en rol", async () => {
    await login();
    context.db
      .prepare("UPDATE users SET name = 'Nieuwe naam' WHERE id = ?")
      .run(admin.id);

    await hooks.fetch!(
      structuredClone(context.sessionCookie),
      context.harness.event,
    );

    expect(context.sessionCookie.user).toEqual({
      ...admin,
      name: "Nieuwe naam",
    });
    expect(context.sessionCookie.secure?.sessionToken).toBeDefined();
  });
});
