// Gebruikers beheren.
// Opzet: helpers/apiRoutes.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { superadmin, admin, member } from "../../helpers/server";
import {
  context,
  setupApiRoutes,
  call,
  callWith,
} from "../../helpers/apiRoutes";

vi.mock("../../../server/utils/db", () => ({ getDb: () => context.db }));

setupApiRoutes();

describe("gebruikers", () => {
  type CreatedUser = {
    id: number;
    resetLink: string;
    mailSent: boolean;
    reset_link_expires_at: string;
  };
  type ListedUser = { id: number; reset_link_expires_at: string | null };

  const sendMail = vi.fn();

  beforeEach(() => {
    sendMail.mockReset().mockResolvedValue(undefined);
    vi.stubGlobal("useNodeMailer", () => ({ sendMail }));
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => vi.restoreAllMocks());

  async function createUser() {
    return callWith<CreatedUser>("admin/users/index.post", {
      username: "new@example.test",
    });
  }

  function storedPasswordHash(id: number) {
    return String(
      context.db
        .prepare("SELECT password_hash FROM users WHERE id = ?")
        .get(id)!.password_hash,
    );
  }

  function tokenOf(link: string) {
    return link.split("/reset-password/")[1]!;
  }

  async function listedUser(id: number) {
    const users = await call<ListedUser[]>("admin/users/index.get");
    return users.find((user) => user.id === id)!;
  }

  /** Geeft de gebruiker een sessie, zoals na inloggen. */
  async function loggedIn(userId: number) {
    const { createSession, findSessionUser } =
      await import("../../../server/utils/sessions");
    const token = createSession(userId);
    return { isValid: () => findSessionUser(token) !== undefined };
  }

  it("maakt een gewone gebruiker zonder naam aan en geeft geen wachtwoordhash terug", async () => {
    const user = await createUser();

    expect(user).toMatchObject({
      username: "new@example.test",
      name: null,
      role: "user",
    });
    expect(user).not.toHaveProperty("password_hash");
  });

  it("maakt een nieuwe gebruiker aan zonder bruikbaar wachtwoord", async () => {
    const user = await createUser();

    expect(storedPasswordHash(user.id)).not.toMatch(/^\$2/);
  });

  it("mailt een nieuwe gebruiker een uitnodiging met de link", async () => {
    const user = await createUser();

    expect(user.mailSent).toBe(true);
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "new@example.test",
        subject: "Je account is aangemaakt",
        text: expect.stringContaining(user.resetLink),
      }),
    );
  });

  it("geeft een werkende link terug als de mail niet verstuurd kan worden", async () => {
    sendMail.mockRejectedValue(new Error("refused"));

    const user = await createUser();

    expect(user.mailSent).toBe(false);
    const { findPasswordResetUserId } =
      await import("../../../server/utils/passwordResetTokens");
    expect(findPasswordResetUserId(tokenOf(user.resetLink))).toBe(user.id);
  });

  it("toont een nieuwe gebruiker in de lijst, met de vervaldatum van de link", async () => {
    const user = await createUser();

    // De superadmin, de beheerder en de gewone gebruiker, plus de nieuwe.
    expect(await call("admin/users/index.get")).toHaveLength(4);
    expect(await listedUser(user.id)).toMatchObject({
      reset_link_expires_at: user.reset_link_expires_at,
    });
  });

  it("toont de link zelf niet in de lijst", async () => {
    const user = await createUser();

    expect(JSON.stringify(await call("admin/users/index.get"))).not.toContain(
      tokenOf(user.resetLink),
    );
  });

  it("toont een vandaag verlopen link niet als actief", async () => {
    context.db.exec(
      `INSERT INTO password_reset_tokens (user_id, token, expires_at)
       VALUES (${member.id}, 'hash', strftime('%Y-%m-%dT00:00:00.000Z', 'now'))`,
    );

    expect((await listedUser(member.id)).reset_link_expires_at).toBeNull();
  });

  describe("nieuwe link maken", () => {
    const RESET_LINK = "admin/users/[id]/reset-link.post";

    beforeEach(() => {
      context.harness.event.context.params = { id: String(member.id) };
    });

    it("mailt de gebruiker een werkende link en geeft die terug", async () => {
      const result = await call<{ resetLink: string; mailSent: boolean }>(
        RESET_LINK,
      );

      expect(result.mailSent).toBe(true);
      expect(sendMail).toHaveBeenCalledWith(
        expect.objectContaining({
          to: member.username,
          text: expect.stringContaining(result.resetLink),
        }),
      );
      const { findPasswordResetUserId } =
        await import("../../../server/utils/passwordResetTokens");
      expect(findPasswordResetUserId(tokenOf(result.resetLink))).toBe(
        member.id,
      );
    });

    it("laat een eerdere link vervallen", async () => {
      const first = await call<{ resetLink: string }>(RESET_LINK);

      await call(RESET_LINK);

      const { findPasswordResetUserId } =
        await import("../../../server/utils/passwordResetTokens");
      expect(findPasswordResetUserId(tokenOf(first.resetLink))).toBeUndefined();
    });

    it("meldt een mislukte mail, maar geeft de link wel terug", async () => {
      sendMail.mockRejectedValue(new Error("refused"));

      expect(await call(RESET_LINK)).toMatchObject({
        mailSent: false,
        resetLink: expect.stringContaining("/reset-password/"),
      });
    });

    it("weigert een link voor het eigen account met 403", async () => {
      context.harness.event.context.params = { id: String(admin.id) };

      await expect(call(RESET_LINK)).rejects.toMatchObject({
        statusCode: 403,
      });
      expect(sendMail).not.toHaveBeenCalled();
    });

    it("geeft 404 voor een onbekende gebruiker", async () => {
      context.harness.event.context.params = { id: "99" };

      await expect(call(RESET_LINK)).rejects.toMatchObject({
        statusCode: 404,
      });
    });
  });

  it("wijzigt gebruikersnaam, naam en rol", async () => {
    const user = await createUser();
    context.harness.event.context.params = { id: String(user.id) };

    const changes = {
      username: "changed@example.test",
      name: "Updated",
      role: "admin",
    };
    expect(await callWith("admin/users/[id].patch", changes)).toMatchObject(
      changes,
    );
  });

  it("beëindigt de sessies van een gebruiker van wie de rol verandert", async () => {
    const session = await loggedIn(member.id);
    context.harness.event.context.params = { id: String(member.id) };

    await callWith("admin/users/[id].patch", {
      username: member.username,
      role: "admin",
    });

    expect(session.isValid()).toBe(false);
  });

  it("laat de sessies staan als alleen de naam verandert", async () => {
    const session = await loggedIn(member.id);
    context.harness.event.context.params = { id: String(member.id) };

    await callWith("admin/users/[id].patch", {
      username: member.username,
      name: "Nieuwe naam",
      role: member.role,
    });

    expect(session.isValid()).toBe(true);
  });

  it("verwijdert een gebruiker uit de lijst", async () => {
    const user = await createUser();
    context.harness.event.context.params = { id: String(user.id) };

    expect(await call("admin/users/[id].delete")).toEqual({ success: true });

    expect(await call("admin/users/index.get")).toHaveLength(3);
  });

  it("bewaart de siteteksten van een verwijderde gebruiker", async () => {
    const user = await createUser();
    context.db
      .prepare("UPDATE text SET updated_by_user_id = ? WHERE key = ?")
      .run(user.id, "issue.singular");
    context.harness.event.context.params = { id: String(user.id) };

    expect(await call("admin/users/[id].delete")).toEqual({ success: true });

    expect(await call("admin/texts/index.get")).toContainEqual(
      expect.objectContaining({
        key: "issue.singular",
        text: "onderwerp",
        updated_by_user_id: null,
        updated_by_name: null,
      }),
    );
  });

  it("verwijdert de sessies en links van een verwijderde gebruiker", async () => {
    const user = await createUser();
    const session = await loggedIn(user.id);
    context.harness.event.context.params = { id: String(user.id) };

    await call("admin/users/[id].delete");

    expect(session.isValid()).toBe(false);
    expect(
      context.db
        .prepare(
          "SELECT COUNT(*) AS n FROM password_reset_tokens WHERE user_id = ?",
        )
        .get(user.id)!.n,
    ).toBe(0);
  });

  it("weigert een nieuwe gebruiker zonder gebruikersnaam met 400", async () => {
    await expect(call("admin/users/index.post")).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it.each([
    { route: "admin/users/[id].patch" },
    { route: "admin/users/[id].delete" },
    { route: "admin/users/[id]/reset-link.post" },
  ])("weigert $route zonder gebruikers-id met 400", async ({ route }) => {
    await expect(
      callWith(route, { username: "x", role: "user" }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("weigert een nieuwe gebruiker met een bestaande gebruikersnaam met 409", async () => {
    await expect(
      callWith("admin/users/index.post", { username: member.username }),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it("weigert een wijziging naar een bestaande gebruikersnaam met 409", async () => {
    context.harness.event.context.params = { id: String(member.id) };

    await expect(
      callWith("admin/users/[id].patch", {
        username: admin.username,
        role: "user",
      }),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it("weigert een wijziging zonder gebruikersnaam met 400", async () => {
    context.harness.event.context.params = { id: String(member.id) };

    await expect(callWith("admin/users/[id].patch", {})).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  // Alleen bekende rollen; zonder rol zou de database een 500 geven.
  it.each([
    { route: "admin/users/index.post", role: "owner" },
    { route: "admin/users/[id].patch", role: "owner" },
    { route: "admin/users/[id].patch", role: undefined },
  ])("weigert $route met rol $role met 400", async ({ route, role }) => {
    context.harness.event.context.params = { id: String(member.id) };

    await expect(
      callWith(route, { username: "new@example.test", role }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  describe("een admin", () => {
    beforeEach(() => {
      context.harness.event.context.params = { id: String(superadmin.id) };
    });

    it("kan geen superadmin aanmaken", async () => {
      await expect(
        callWith("admin/users/index.post", {
          username: "new@example.test",
          role: "superadmin",
        }),
      ).rejects.toMatchObject({ statusCode: 403 });
    });

    it("kan niemand superadmin maken", async () => {
      context.harness.event.context.params = { id: String(member.id) };

      await expect(
        callWith("admin/users/[id].patch", {
          username: member.username,
          role: "superadmin",
        }),
      ).rejects.toMatchObject({ statusCode: 403 });
    });

    it.each([
      { route: "admin/users/[id].patch" },
      { route: "admin/users/[id].delete" },
      { route: "admin/users/[id]/reset-link.post" },
    ])("kan op $route geen superadmin wijzigen", async ({ route }) => {
      await expect(
        callWith(route, { username: superadmin.username, role: "admin" }),
      ).rejects.toMatchObject({ statusCode: 403 });
      expect(
        context.db
          .prepare("SELECT role FROM users WHERE id = ?")
          .get(superadmin.id),
      ).toEqual({ role: "superadmin" });
    });

    it("mag de laatste admin een andere rol geven", async () => {
      context.harness.event.context.params = { id: String(admin.id) };

      expect(
        await callWith("admin/users/[id].patch", {
          username: admin.username,
          role: "user",
        }),
      ).toMatchObject({ role: "user" });
    });
  });

  describe("een superadmin", () => {
    beforeEach(() => {
      context.harness.event.context.user = superadmin;
    });

    it("mag een superadmin aanmaken", async () => {
      expect(
        await callWith("admin/users/index.post", {
          username: "new@example.test",
          role: "superadmin",
        }),
      ).toMatchObject({ role: "superadmin" });
    });

    it("mag een ander superadmin maken", async () => {
      context.harness.event.context.params = { id: String(member.id) };

      expect(
        await callWith("admin/users/[id].patch", {
          username: member.username,
          role: "superadmin",
        }),
      ).toMatchObject({ role: "superadmin" });
    });

    it("mag een andere superadmin verwijderen", async () => {
      context.db
        .prepare("UPDATE users SET role = 'superadmin' WHERE id = ?")
        .run(member.id);
      context.harness.event.context.params = { id: String(member.id) };

      expect(await call("admin/users/[id].delete")).toEqual({ success: true });
    });
  });

  describe("de laatste superadmin", () => {
    beforeEach(() => {
      context.harness.event.context.user = superadmin;
      context.harness.event.context.params = { id: String(superadmin.id) };
    });

    it("kan geen andere rol krijgen", async () => {
      await expect(
        callWith("admin/users/[id].patch", {
          username: superadmin.username,
          role: "admin",
        }),
      ).rejects.toMatchObject({ statusCode: 422 });
    });

    it("kan niet worden verwijderd", async () => {
      await expect(call("admin/users/[id].delete")).rejects.toMatchObject({
        statusCode: 422,
      });
    });

    it("mag een andere rol krijgen als er nog een superadmin is", async () => {
      context.db
        .prepare("UPDATE users SET role = 'superadmin' WHERE id = ?")
        .run(admin.id);

      expect(
        await callWith("admin/users/[id].patch", {
          username: superadmin.username,
          role: "admin",
        }),
      ).toMatchObject({ role: "admin" });
    });
  });

  it("geeft 404 bij het wijzigen van een onbekende gebruiker", async () => {
    context.harness.event.context.params = { id: "99" };

    await expect(
      callWith("admin/users/[id].patch", { username: "unknown", role: "user" }),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});
