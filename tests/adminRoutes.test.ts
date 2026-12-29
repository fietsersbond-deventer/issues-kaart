// Beheerroutes: gebruikers, categorieën, tags en teksten.
//
// Echt: de route-handlers, de SQL en een gemigreerde in-memory database met
// een superadmin, een beheerder, een gewone gebruiker en twee categorieën (1 "Routes" met de
// oude kleur #ff0000, 2 "Parking"). Nep: de Nuxt/H3-laag (routeHarness uit
// helpers/server). De test vult params, query en body zelf in; standaard is
// de beheerder ingelogd.
import type { DatabaseSync } from "node:sqlite";
import type { H3Event } from "h3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  admin,
  member,
  migratedDatabase,
  routeHarness,
  seed,
  superadmin,
} from "./helpers/server";
import { getEmitter } from "../server/utils/getEmitter";

let db: DatabaseSync;
vi.mock("../server/utils/db", () => ({ getDb: () => db }));

// ---------------------------------------------------------------------------
// Testdata
// ---------------------------------------------------------------------------

/** Kleuren uit het categoriepalet. */
const PALETTE_BLUE = "#0177A9";
const PALETTE_RED = "#E31E1E";
const PALETTE_YELLOW = "#FFD503";
/** Categorie 1 uit de seed heeft deze kleur van vóór het palet. */
const OLD_COLOR = "#ff0000";

// ---------------------------------------------------------------------------
// Hulpfuncties
// ---------------------------------------------------------------------------

let harness: ReturnType<typeof routeHarness>;

const handlers = import.meta.glob<{
  default: (event: H3Event) => unknown;
}>("../server/api/**/*.ts");

/** Roept de route aan met het pad onder server/api, zonder extensie. */
async function call<T = unknown>(path: string): Promise<T> {
  const route = await handlers[`../server/api/${path}.ts`]!();
  return route.default(harness.event) as T;
}

/** Roept de route aan met deze body. */
async function callWith<T = unknown>(
  path: string,
  body: Record<string, unknown>,
) {
  harness.input.body = body;
  return call<T>(path);
}

/** Telt hoe vaak een server-event wordt uitgezonden tot het eind van de test. */
const listeners: [string, () => void][] = [];
function countEvents(event: "categories:changed" | "tags:changed") {
  const listener = vi.fn();
  getEmitter().on(event, listener);
  listeners.push([event, listener]);
  return listener;
}

beforeEach(async () => {
  harness = routeHarness();
  db = await migratedDatabase();
  seed(db);
});

afterEach(() => {
  listeners
    .splice(0)
    .forEach(([event, listener]) => getEmitter().off(event, listener));
  db.close();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("toegang", () => {
  const adminRoutes = [
    { route: "admin/users/index.get" },
    { route: "admin/users/index.post" },
    { route: "admin/users/[id].patch" },
    { route: "admin/users/[id].delete" },
    { route: "admin/users/[id]/reset-link.post" },
  ];

  it.each(adminRoutes)(
    "weigert een bezoeker op $route met 401",
    async ({ route }) => {
      harness.event.context.user = null;

      await expect(call(route)).rejects.toMatchObject({ statusCode: 401 });
    },
  );

  it.each(adminRoutes)(
    "weigert een gewone gebruiker op $route met 403",
    async ({ route }) => {
      harness.event.context.user = member;

      await expect(call(route)).rejects.toMatchObject({ statusCode: 403 });
    },
  );

  it("laat een superadmin de gebruikers zien", async () => {
    harness.event.context.user = superadmin;

    expect(await call("admin/users/index.get")).toHaveLength(3);
  });

  // De sessiecontrole komt vóór elke databasequery.
  it.each([
    { route: "categories/index.post" },
    { route: "categories/[id].patch" },
    { route: "categories/[id].delete" },
    { route: "texts/[key].patch" },
    { route: "tags/index.post" },
    { route: "tags/[id].patch" },
    { route: "tags/[id].delete" },
  ])(
    "weigert een bezoeker op $route met 401 zonder de database te raken",
    async ({ route }) => {
      harness.event.context.user = null;
      const prepare = vi.spyOn(db, "prepare");

      await expect(call(route)).rejects.toMatchObject({ statusCode: 401 });

      expect(prepare).not.toHaveBeenCalled();
      prepare.mockRestore();
    },
  );
});

describe("toegang tot beheeronderdelen", () => {
  const SECTIONS = "admin/sections";

  function closeForUsers(section: string) {
    db.prepare(
      "UPDATE admin_sections SET open_to_users = 0 WHERE section = ?",
    ).run(section);
  }

  // Per onderdeel een route die een gewone gebruiker standaard mag gebruiken.
  it.each([
    { section: "categories", route: "categories/index.post" },
    { section: "categories", route: "admin/categories/usage.get" },
    { section: "tags", route: "tags/index.post" },
    { section: "texts", route: "admin/texts/index.get" },
    { section: "texts", route: "texts/[key].patch" },
  ])(
    "weigert een gewone gebruiker $route met 403 als $section dicht staat",
    async ({ section, route }) => {
      closeForUsers(section);
      harness.event.context.user = member;

      await expect(call(route)).rejects.toMatchObject({ statusCode: 403 });
    },
  );

  it("laat een gewone gebruiker een open onderdeel gebruiken", async () => {
    harness.event.context.user = member;

    expect(await call("admin/texts/index.get")).toEqual(expect.any(Array));
  });

  it("laat een admin een dicht onderdeel gebruiken", async () => {
    closeForUsers("texts");

    expect(await call("admin/texts/index.get")).toEqual(expect.any(Array));
  });

  it("geeft de onderdelen die open staan voor gebruikers", async () => {
    harness.event.context.user = member;

    expect(await call(`${SECTIONS}.get`)).toEqual([
      "categories",
      "tags",
      "texts",
    ]);
  });

  it("laat een superadmin instellen welke onderdelen open staan", async () => {
    harness.event.context.user = superadmin;

    await callWith(`${SECTIONS}.put`, { openToUsers: ["tags", "import"] });

    expect(await call(`${SECTIONS}.get`)).toEqual(["import", "tags"]);
  });

  it("slaat ook een onderdeel op dat nog geen rij heeft", async () => {
    db.prepare("DELETE FROM admin_sections WHERE section = 'import'").run();
    harness.event.context.user = superadmin;

    await callWith(`${SECTIONS}.put`, { openToUsers: ["import"] });

    expect(await call(`${SECTIONS}.get`)).toEqual(["import"]);
  });

  it("weigert een admin die de instelling wijzigt met 403", async () => {
    await expect(
      callWith(`${SECTIONS}.put`, { openToUsers: [] }),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it.each([
    { openToUsers: undefined },
    { openToUsers: ["users"] },
    { openToUsers: "tags" },
  ])("weigert de instelling $openToUsers met 400", async ({ openToUsers }) => {
    harness.event.context.user = superadmin;

    await expect(
      callWith(`${SECTIONS}.put`, { openToUsers }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});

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
      db.prepare("SELECT password_hash FROM users WHERE id = ?").get(id)!
        .password_hash,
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
      await import("../server/utils/sessions");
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
      await import("../server/utils/passwordResetTokens");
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
    db.exec(
      `INSERT INTO password_reset_tokens (user_id, token, expires_at)
       VALUES (${member.id}, 'hash', strftime('%Y-%m-%dT00:00:00.000Z', 'now'))`,
    );

    expect((await listedUser(member.id)).reset_link_expires_at).toBeNull();
  });

  describe("nieuwe link maken", () => {
    const RESET_LINK = "admin/users/[id]/reset-link.post";

    beforeEach(() => {
      harness.event.context.params = { id: String(member.id) };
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
        await import("../server/utils/passwordResetTokens");
      expect(findPasswordResetUserId(tokenOf(result.resetLink))).toBe(
        member.id,
      );
    });

    it("laat een eerdere link vervallen", async () => {
      const first = await call<{ resetLink: string }>(RESET_LINK);

      await call(RESET_LINK);

      const { findPasswordResetUserId } =
        await import("../server/utils/passwordResetTokens");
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
      harness.event.context.params = { id: String(admin.id) };

      await expect(call(RESET_LINK)).rejects.toMatchObject({
        statusCode: 403,
      });
      expect(sendMail).not.toHaveBeenCalled();
    });

    it("geeft 404 voor een onbekende gebruiker", async () => {
      harness.event.context.params = { id: "99" };

      await expect(call(RESET_LINK)).rejects.toMatchObject({
        statusCode: 404,
      });
    });
  });

  it("wijzigt gebruikersnaam, naam en rol", async () => {
    const user = await createUser();
    harness.event.context.params = { id: String(user.id) };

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
    harness.event.context.params = { id: String(member.id) };

    await callWith("admin/users/[id].patch", {
      username: member.username,
      role: "admin",
    });

    expect(session.isValid()).toBe(false);
  });

  it("laat de sessies staan als alleen de naam verandert", async () => {
    const session = await loggedIn(member.id);
    harness.event.context.params = { id: String(member.id) };

    await callWith("admin/users/[id].patch", {
      username: member.username,
      name: "Nieuwe naam",
      role: member.role,
    });

    expect(session.isValid()).toBe(true);
  });

  it("verwijdert een gebruiker uit de lijst", async () => {
    const user = await createUser();
    harness.event.context.params = { id: String(user.id) };

    expect(await call("admin/users/[id].delete")).toEqual({ success: true });

    expect(await call("admin/users/index.get")).toHaveLength(3);
  });

  it("bewaart de siteteksten van een verwijderde gebruiker", async () => {
    const user = await createUser();
    db.prepare("UPDATE text SET updated_by_user_id = ? WHERE key = ?").run(
      user.id,
      "issue.singular",
    );
    harness.event.context.params = { id: String(user.id) };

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
    harness.event.context.params = { id: String(user.id) };

    await call("admin/users/[id].delete");

    expect(session.isValid()).toBe(false);
    expect(
      db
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
    harness.event.context.params = { id: String(member.id) };

    await expect(
      callWith("admin/users/[id].patch", {
        username: admin.username,
        role: "user",
      }),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it("weigert een wijziging zonder gebruikersnaam met 400", async () => {
    harness.event.context.params = { id: String(member.id) };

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
    harness.event.context.params = { id: String(member.id) };

    await expect(
      callWith(route, { username: "new@example.test", role }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  describe("een admin", () => {
    beforeEach(() => {
      harness.event.context.params = { id: String(superadmin.id) };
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
      harness.event.context.params = { id: String(member.id) };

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
        db.prepare("SELECT role FROM users WHERE id = ?").get(superadmin.id),
      ).toEqual({ role: "superadmin" });
    });

    it("mag de laatste admin een andere rol geven", async () => {
      harness.event.context.params = { id: String(admin.id) };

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
      harness.event.context.user = superadmin;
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
      harness.event.context.params = { id: String(member.id) };

      expect(
        await callWith("admin/users/[id].patch", {
          username: member.username,
          role: "superadmin",
        }),
      ).toMatchObject({ role: "superadmin" });
    });

    it("mag een andere superadmin verwijderen", async () => {
      db.prepare("UPDATE users SET role = 'superadmin' WHERE id = ?").run(
        member.id,
      );
      harness.event.context.params = { id: String(member.id) };

      expect(await call("admin/users/[id].delete")).toEqual({ success: true });
    });
  });

  describe("de laatste superadmin", () => {
    beforeEach(() => {
      harness.event.context.user = superadmin;
      harness.event.context.params = { id: String(superadmin.id) };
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
      db.prepare("UPDATE users SET role = 'superadmin' WHERE id = ?").run(
        admin.id,
      );

      expect(
        await callWith("admin/users/[id].patch", {
          username: superadmin.username,
          role: "admin",
        }),
      ).toMatchObject({ role: "admin" });
    });
  });

  it("geeft 404 bij het wijzigen van een onbekende gebruiker", async () => {
    harness.event.context.params = { id: "99" };

    await expect(
      callWith("admin/users/[id].patch", { username: "unknown", role: "user" }),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe("categorieën", () => {
  type Category = { id: number; color: string };

  async function createCategory() {
    const category = await callWith<Category>("categories/index.post", {
      name: "Lighting",
      description: "Night routes",
      color: PALETTE_BLUE.toLowerCase(),
      icon: "mdi-bike",
      icon_data_url: "data:image/png;base64,YQ==",
    });
    harness.input.params.id = String(category.id);
    return category;
  }

  it("slaat de kleur van een nieuwe categorie op in hoofdletters", async () => {
    const category = await createCategory();

    expect(category.color).toBe(PALETTE_BLUE);
  });

  it("toont een nieuwe categorie in de lijst zoals die is aangemaakt", async () => {
    const category = await createCategory();

    expect(await call("categories/index.get")).toContainEqual(
      expect.objectContaining(category),
    );
  });

  it("toont een nieuwe categorie in de lijst", async () => {
    await createCategory();

    // De twee categorieën uit de seed, plus de nieuwe.
    expect(await call("categories/index.get")).toHaveLength(3);
  });

  it("wijzigt alle gegevens van een categorie", async () => {
    await createCategory();
    const changes = {
      name: "Updated",
      description: "desc",
      color: PALETTE_RED,
      icon: "mdi-car",
      icon_data_url: "data:x",
    };

    expect(await callWith("categories/[id].patch", changes)).toMatchObject(
      changes,
    );
  });

  it("behoudt het icoon als een wijziging geen icoon meestuurt", async () => {
    await createCategory();

    expect(
      await callWith("categories/[id].patch", { name: "Minimal" }),
    ).toMatchObject({
      name: "Minimal",
      icon: "mdi-bike",
      icon_data_url: "data:image/png;base64,YQ==",
    });
  });

  it("wist het icoon als een wijziging null meestuurt", async () => {
    await createCategory();

    expect(
      await callWith("categories/[id].patch", {
        icon: null,
        icon_data_url: null,
      }),
    ).toMatchObject({ name: "Lighting", icon: null, icon_data_url: null });
  });

  it("weigert een wijziging met alleen onbekende velden met 400", async () => {
    await createCategory();

    await expect(
      callWith("categories/[id].patch", { usage_count: 1 }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("verwijdert een ongebruikte categorie", async () => {
    const { id } = await createCategory();

    expect(await call("categories/[id].delete")).toEqual({ success: true });

    expect(await call("categories/index.get")).not.toContainEqual(
      expect.objectContaining({ id }),
    );
  });

  it("meldt aanmaken, wijzigen en verwijderen aan de clients", async () => {
    const changed = countEvents("categories:changed");

    await createCategory();
    await callWith("categories/[id].patch", { name: "Updated" });
    await call("categories/[id].delete");

    expect(changed).toHaveBeenCalledTimes(3);
  });

  it("weigert een nieuwe categorie zonder gegevens met 400", async () => {
    await expect(call("categories/index.post")).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("weigert een wijziging zonder velden met 400", async () => {
    harness.input.params.id = "1";

    await expect(call("categories/[id].patch")).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  const routesWithId = [
    { route: "categories/[id].patch" },
    { route: "categories/[id].delete" },
  ];

  it.each(routesWithId)(
    "weigert $route zonder id met 400",
    async ({ route }) => {
      await expect(call(route)).rejects.toMatchObject({ statusCode: 400 });
    },
  );

  it.each(routesWithId)(
    "geeft 404 op $route voor een onbekende categorie",
    async ({ route }) => {
      harness.input.params.id = "999";

      await expect(callWith(route, { name: "x" })).rejects.toMatchObject({
        statusCode: 404,
      });
    },
  );

  describe("gebruik", () => {
    beforeEach(() => {
      db.prepare(
        "INSERT INTO issues (title, slug, description, geometry, category_id) VALUES ('Linked', 'linked', 'text', '{}', 1)",
      ).run();
    });

    it("telt per categorie welke onderwerpen haar gebruiken", async () => {
      expect(await call("admin/categories/usage.get")).toEqual({
        1: {
          usage_count: 1,
          used_by_issues: [{ id: 1, slug: "linked", title: "Linked" }],
        },
        2: { usage_count: 0, used_by_issues: [] },
      });
    });

    it("weigert een gebruikte categorie te verwijderen en noemt de onderwerpen", async () => {
      harness.input.params.id = "1";

      await expect(call("categories/[id].delete")).rejects.toMatchObject({
        statusCode: 400,
        data: { issues: [{ id: 1, title: "Linked" }] },
      });
    });
  });

  describe("kleurenpalet", () => {
    it("weigert een nieuwe categorie met een kleur buiten het palet", async () => {
      await expect(
        callWith("categories/index.post", {
          name: "Lighting",
          color: "#123456",
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        message: expect.stringContaining("category palette"),
      });
    });

    it("laat een oude kleur van buiten het palet staan als die niet verandert", async () => {
      harness.input.params.id = "1";

      await expect(
        callWith("categories/[id].patch", {
          name: "Renamed",
          color: OLD_COLOR,
        }),
      ).resolves.toMatchObject({ name: "Renamed", color: OLD_COLOR });
    });

    it("weigert een andere kleur van buiten het palet", async () => {
      harness.input.params.id = "1";

      await expect(
        callWith("categories/[id].patch", {
          name: "Renamed",
          color: "#00ff00",
        }),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("accepteert een paletkleur met alfakanaal en slaat die zonder alfa op", async () => {
      harness.input.params.id = "1";

      await expect(
        callWith("categories/[id].patch", {
          name: "Renamed",
          color: "#ffd503ff",
        }),
      ).resolves.toMatchObject({ color: PALETTE_YELLOW });
    });
  });
});

describe("tags", () => {
  type Tag = { id: number; tag: string };

  /** Maakt de tag "cafe" aan met label, beschrijving en icoon. */
  async function createCafeTag() {
    const tag = await callWith<Tag>("tags/index.post", {
      tag: " Café ",
      label: "Coffee",
      description: "Stop",
      icon: "mdi-coffee",
    });
    harness.input.params.id = String(tag.id);
    return tag;
  }

  function linkTagToNewIssue(tag: string) {
    db.exec(
      `INSERT INTO issues (id, title, description, geometry, category_id) VALUES (1, 'x', 'x', '{}', 1);
       INSERT INTO issue_tags (issue_id, tag_id) SELECT 1, id FROM tags WHERE tag = '${tag}'`,
    );
  }

  it("normaliseert de naam van een nieuwe tag: kleine letters, zonder accenten en spaties", async () => {
    expect(await createCafeTag()).toMatchObject({
      tag: "cafe",
      label: "Coffee",
      description: "Stop",
      icon: "mdi-coffee",
    });
  });

  it("weigert een nieuwe tag met een bestaande slug met 409 en laat de bestaande tag staan", async () => {
    await createCafeTag();

    await expect(
      callWith("tags/index.post", { tag: "cafe", label: "Iets anders" }),
    ).rejects.toMatchObject({ statusCode: 409 });

    expect(await call("tags/index.get")).toEqual([
      expect.objectContaining({ tag: "cafe", label: "Coffee" }),
    ]);
  });

  it("toont alle tags in de lijst", async () => {
    await createCafeTag();
    await callWith("tags/index.post", { tag: "bike" });

    expect(await call("tags/index.get")).toHaveLength(2);
  });

  it("zoekt tags op de genormaliseerde naam", async () => {
    await createCafeTag();
    await callWith("tags/index.post", { tag: "bike" });
    harness.input.query = { q: "Café" };

    expect(await call("tags/index.get")).toEqual([
      expect.objectContaining({ tag: "cafe" }),
    ]);
  });

  it("wijzigt alleen de meegestuurde velden en haalt spaties weg", async () => {
    await createCafeTag();

    expect(
      await callWith("tags/[id].patch", { description: " New " }),
    ).toMatchObject({
      tag: "cafe",
      label: "Coffee",
      description: "New",
      icon: "mdi-coffee",
    });
  });

  it("wist label, beschrijving en icoon met null; het label wordt dan de tagnaam", async () => {
    await createCafeTag();

    expect(
      await callWith("tags/[id].patch", {
        label: null,
        description: null,
        icon: null,
      }),
    ).toMatchObject({
      tag: "cafe",
      label: "cafe",
      description: null,
      icon: null,
    });
  });

  it("verwijdert een tag samen met de koppelingen aan onderwerpen", async () => {
    await createCafeTag();
    linkTagToNewIssue("cafe");

    expect(await call("tags/[id].delete")).toEqual({ success: true });

    expect(db.prepare("SELECT * FROM issue_tags").all()).toEqual([]);
  });

  it("geeft 404 bij het verwijderen van een tag die al verwijderd is", async () => {
    await createCafeTag();
    await call("tags/[id].delete");

    await expect(call("tags/[id].delete")).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it.each([
    { route: "tags/index.post" },
    { route: "tags/[id].patch" },
    { route: "tags/[id].delete" },
  ])("weigert $route zonder tag met 400", async ({ route }) => {
    await expect(call(route)).rejects.toMatchObject({ statusCode: 400 });
  });

  it("laat een gewone gebruiker tags aanmaken, wijzigen en verwijderen", async () => {
    harness.event.context.user = member;

    const tag = await callWith<Tag>("tags/index.post", { tag: "bike" });
    harness.input.params.id = String(tag.id);

    expect(tag).toMatchObject({ tag: "bike" });
    expect(await callWith("tags/[id].patch", { label: "Bike" })).toMatchObject({
      tag: "bike",
      label: "Bike",
    });
    expect(await call("tags/[id].delete")).toEqual({ success: true });
  });

  it("meldt aanmaken, wijzigen en verwijderen aan de clients", async () => {
    const changed = countEvents("tags:changed");

    await createCafeTag();
    await callWith("tags/[id].patch", { label: "Bike" });
    await call("tags/[id].delete");

    expect(changed).toHaveBeenCalledTimes(3);
  });
});

describe("teksten", () => {
  it("toont alle teksten", async () => {
    // De vier teksten uit migratie 0012 en de twee uit 0023.
    expect(await call("texts/index.get")).toHaveLength(6);
  });

  it("wijzigt een tekst", async () => {
    harness.input.params.key = "navbar.header";

    expect(
      await callWith("texts/[key].patch", { text: "Plain title" }),
    ).toMatchObject({
      key: "navbar.header",
      text: "Plain title",
      text_type: "plain",
    });
  });

  it("toont in het beheer wie een tekst het laatst wijzigde", async () => {
    harness.input.params.key = "navbar.header";
    await callWith("texts/[key].patch", { text: "Plain title" });

    expect(await call("admin/texts/index.get")).toContainEqual(
      expect.objectContaining({
        key: "navbar.header",
        updated_by_name: admin.name,
      }),
    );
  });

  it("weigert een ongeldige URL in een URL-tekst met 400", async () => {
    harness.input.params.key = "navbar.websiteUrl";

    await expect(
      callWith("texts/[key].patch", { text: "javascript:alert(1)" }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("weigert een wijziging zonder sleutel met 400", async () => {
    await expect(call("texts/[key].patch")).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("weigert een wijziging zonder tekst met 400", async () => {
    harness.input.params.key = "navbar.header";

    await expect(call("texts/[key].patch")).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("geeft 404 voor een onbekende sleutel", async () => {
    harness.input.params.key = "missing";

    await expect(
      callWith("texts/[key].patch", { text: "valid" }),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});
