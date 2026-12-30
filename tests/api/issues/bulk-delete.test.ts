// Meerdere onderwerpen tegelijk verwijderen.
// Opzet en testdata: helpers/issueRoutes.
import { describe, expect, it, vi } from "vitest";
import { admin } from "../../helpers/server";
import {
  context,
  setupIssueRoutes,
  routes,
  events,
  setBody,
  createIssue,
} from "../../helpers/issueRoutes";

vi.mock("../../../server/utils/db", () => ({ getDb: () => context.db }));

setupIssueRoutes();

describe("meerdere onderwerpen tegelijk verwijderen", () => {
  async function removeMany(body: unknown) {
    setBody(body);
    return routes.removeMany(context.harness.event);
  }

  function remainingIds() {
    return context.db
      .prepare("SELECT id FROM issues")
      .all()
      .map((row) => row.id);
  }

  it("verwijdert de gevraagde onderwerpen en slaat dubbele en onbekende id's over", async () => {
    const first = await createIssue("First");
    const second = await createIssue("Second");
    const third = await createIssue("Third");

    expect(
      await removeMany({ ids: [first.id, third.id, first.id, 999] }),
    ).toEqual({ ids: [first.id, third.id] });

    expect(remainingIds()).toEqual([second.id]);
  });

  it("stuurt één melding voor alle verwijderde onderwerpen", async () => {
    const first = await createIssue("First");
    const second = await createIssue("Second");
    events.length = 0;

    await removeMany({ ids: [first.id, second.id] });

    expect(events).toEqual([
      {
        name: "issues:deleted",
        payload: {
          ids: [first.id, second.id],
          deletedBy: admin.name,
          deletedByUserId: admin.id,
        },
      },
    ]);
  });

  it("stuurt geen melding als er niets te verwijderen was", async () => {
    events.length = 0;

    expect(await removeMany({ ids: [999] })).toEqual({ ids: [] });

    expect(events).toEqual([]);
  });

  // Alleen een niet-lege lijst met positieve gehele getallen is geldig.
  it.each([
    { invalid: "zonder ids", body: {} },
    { invalid: "met een lege lijst", body: { ids: [] } },
    { invalid: "met een id als tekst", body: { ids: ["1"] } },
    { invalid: "met id 0", body: { ids: [0] } },
    { invalid: "zonder body", body: null },
  ])("weigert een verzoek $invalid met 400", async ({ body }) => {
    await expect(removeMany(body)).rejects.toMatchObject({ statusCode: 400 });
  });
});
