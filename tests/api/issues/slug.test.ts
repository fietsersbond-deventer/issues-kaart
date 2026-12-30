// Slugs van onderwerpen en de voorvertoning ervan.
// Opzet en testdata: helpers/issueRoutes.
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  context,
  setupIssueRoutes,
  routes,
  setId,
  setBody,
  createIssue,
  validIssueBody,
  updateIssue,
} from "../../helpers/issueRoutes";

vi.mock("../../../server/utils/db", () => ({ getDb: () => context.db }));

setupIssueRoutes();

describe("slugs", () => {
  it("geeft een tweede onderwerp met dezelfde titel een volgnummer", async () => {
    await createIssue("De Brink op slot");

    expect((await createIssue("De Brink op slot")).slug).toBe(
      "de-brink-op-slot-2",
    );
  });

  it("normaliseert een eigen slug bij het aanmaken", async () => {
    setBody(validIssueBody({ slug: " Eigen slug " }));

    expect((await routes.create(context.harness.event)).slug).toBe(
      "eigen-slug",
    );
  });

  it("zet een lege slug terug naar de slug van de titel", async () => {
    setBody(validIssueBody({ title: "Titel als slug", slug: "Eigen slug" }));
    const created = await routes.create(context.harness.event);
    setId(created.id);

    expect((await updateIssue({ slug: "   " })).slug).toBe("titel-als-slug");
    expect((await routes.get(context.harness.event)).slug).toBe(
      "titel-als-slug",
    );
  });

  it("geeft een gewijzigde slug die al bestaat een volgnummer", async () => {
    const first = await createIssue("Eerste");
    const second = await createIssue("Tweede");
    setId(first.id);
    await updateIssue({ slug: "Aangepaste slug" });

    setId(second.id);

    expect((await updateIssue({ slug: "Aangepaste slug" })).slug).toBe(
      "aangepaste-slug-2",
    );
  });

  it("vindt een onderwerp na een slugwijziging nog steeds op zijn id", async () => {
    const issue = await createIssue();
    await updateIssue({ slug: "Aangepaste slug" });

    setId(issue.id);

    expect(await routes.get(context.harness.event)).toMatchObject({
      id: issue.id,
      slug: "aangepaste-slug",
    });
  });

  describe("voorvertoning van een slug", () => {
    beforeEach(async () => {
      // Onderwerp 1 en 2 delen een titel; 3 heeft een andere.
      await createIssue("De Brink op slot");
      await createIssue("De Brink op slot");
      await createIssue("Ander onderwerp");
    });

    // Het onderwerp dat wordt bewerkt, telt niet mee als bezette slug.
    it.each([
      {
        slug: "De Brink op slot",
        editing: "een nieuw onderwerp",
        issueId: undefined,
        expected: "de-brink-op-slot-3",
      },
      {
        slug: "De Brink op slot",
        editing: "onderwerp 1",
        issueId: 1,
        expected: "de-brink-op-slot",
      },
      {
        slug: "de-brink-op-slot-2",
        editing: "onderwerp 3",
        issueId: 3,
        expected: "de-brink-op-slot-3",
      },
      {
        slug: "de-brink-op-slot-2",
        editing: "onderwerp 2",
        issueId: 2,
        expected: "de-brink-op-slot-2",
      },
    ])(
      "maakt van '$slug' voor $editing de slug $expected",
      async ({ slug, issueId, expected }) => {
        setBody({ slug, issueId });

        expect(await routes.checkSlug(context.harness.event)).toEqual({
          slug: expected,
        });
      },
    );

    it.each([
      { invalid: "een slug die geen tekst is", body: { slug: 123 } },
      {
        invalid: "een issue-id als tekst",
        body: { slug: "valid", issueId: "1" },
      },
    ])("weigert $invalid met 400", async ({ body }) => {
      setBody(body);

      await expect(
        routes.checkSlug(context.harness.event),
      ).rejects.toMatchObject({
        statusCode: 400,
      });
    });
  });
});
