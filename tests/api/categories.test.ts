// Categorieën, hun gebruik en het kleurenpalet.
// Opzet: helpers/apiRoutes.
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  context,
  setupApiRoutes,
  call,
  callWith,
  countEvents,
} from "../helpers/apiRoutes";

vi.mock("../../server/utils/db", () => ({ getDb: () => context.db }));

/** Kleuren uit het categoriepalet. */
const PALETTE_BLUE = "#0177A9";
const PALETTE_RED = "#E31E1E";
const PALETTE_YELLOW = "#FFD503";
/** Categorie 1 uit de seed heeft deze kleur van vóór het palet. */
const OLD_COLOR = "#ff0000";

setupApiRoutes();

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
    context.harness.input.params.id = String(category.id);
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
    context.harness.input.params.id = "1";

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
      context.harness.input.params.id = "999";

      await expect(callWith(route, { name: "x" })).rejects.toMatchObject({
        statusCode: 404,
      });
    },
  );

  describe("gebruik", () => {
    beforeEach(() => {
      context.db
        .prepare(
          "INSERT INTO issues (title, slug, description, geometry, category_id) VALUES ('Linked', 'linked', 'text', '{}', 1)",
        )
        .run();
    });

    it("geeft de categorieën die in gebruik zijn", async () => {
      expect(await call("admin/categories/usage.get")).toEqual([1]);
    });

    it("weigert een gebruikte categorie te verwijderen", async () => {
      context.harness.input.params.id = "1";

      await expect(call("categories/[id].delete")).rejects.toMatchObject({
        statusCode: 400,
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
      context.harness.input.params.id = "1";

      await expect(
        callWith("categories/[id].patch", {
          name: "Renamed",
          color: OLD_COLOR,
        }),
      ).resolves.toMatchObject({ name: "Renamed", color: OLD_COLOR });
    });

    it("weigert een andere kleur van buiten het palet", async () => {
      context.harness.input.params.id = "1";

      await expect(
        callWith("categories/[id].patch", {
          name: "Renamed",
          color: "#00ff00",
        }),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("accepteert een paletkleur met alfakanaal en slaat die zonder alfa op", async () => {
      context.harness.input.params.id = "1";

      await expect(
        callWith("categories/[id].patch", {
          name: "Renamed",
          color: "#ffd503ff",
        }),
      ).resolves.toMatchObject({ color: PALETTE_YELLOW });
    });
  });
});
