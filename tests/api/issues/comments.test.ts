// Reacties: /api/issues/[id]/comments en /api/comments/[id].
// Opzet en testdata: helpers/issueRoutes.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { admin } from "../../helpers/server";
import {
  context,
  setupIssueRoutes,
  otherUser,
  secondAdmin,
  routes,
  commentRoutes,
  lastEvent,
  events,
  setUser,
  setId,
  setBody,
  setQuery,
  createIssue,
  storedComment,
  addComment,
} from "../../helpers/issueRoutes";

vi.mock("../../../server/utils/db", () => ({ getDb: () => context.db }));

setupIssueRoutes();

describe("reacties", () => {
  let issueId: number;

  beforeEach(async () => {
    issueId = (await createIssue()).id!;
    events.length = 0;
  });

  describe("plaatsen en tonen", () => {
    it("slaat een reactie op zonder scripts, met de naam van de auteur", async () => {
      const comment = await addComment(
        issueId,
        "<p>Important note</p><script>alert(1)</script>",
      );

      expect(comment).toMatchObject({
        issue_id: issueId,
        author_id: admin.id,
        author_name: admin.name,
        body: "<p>Important note</p>",
        is_deleted: false,
        deleted_at: null,
      });
    });

    it("meldt een nieuwe reactie", async () => {
      const comment = await addComment(issueId, "<p>Important note</p>");

      expect(lastEvent()).toEqual({
        name: "comment:created",
        payload: expect.objectContaining({
          id: comment.id,
          createdBy: admin.name,
          createdByUserId: admin.id,
        }),
      });
    });

    it("toont de reacties bij het onderwerp", async () => {
      const comment = await addComment(issueId, "<p>Important note</p>");
      setId(issueId);

      expect(await commentRoutes.list(context.harness.event)).toEqual([
        expect.objectContaining({
          id: comment.id,
          issue_id: issueId,
          author_name: admin.name,
          body: "<p>Important note</p>",
        }),
      ]);
    });

    // Na het verwijderen van HTML en spaties moet er tekst over zijn.
    it.each([
      { invalid: "zonder tekst", body: {} },
      { invalid: "met een lege tekst", body: { body: "" } },
      { invalid: "met alleen spaties", body: { body: "   " } },
      {
        invalid: "met alleen een script",
        body: { body: "<script>bad()</script>" },
      },
    ])("weigert een reactie $invalid met 400", async ({ body }) => {
      setId(issueId);
      setBody(body);

      await expect(
        commentRoutes.create(context.harness.event),
      ).rejects.toMatchObject({
        statusCode: 400,
      });
    });
  });

  describe("toegang", () => {
    it.each([{ action: "update" as const }, { action: "remove" as const }])(
      "weigert $action van een reactie door een bezoeker met 401",
      async ({ action }) => {
        const comment = await addComment(issueId, "Valid comment");
        setUser(null);
        setId(comment.id);
        setBody({ body: "Modified" });

        await expect(
          commentRoutes[action](context.harness.event),
        ).rejects.toMatchObject({ statusCode: 401 });
      },
    );

    it.each([{ action: "create" as const }, { action: "list" as const }])(
      "weigert $action van reacties bij een onderwerp door een bezoeker met 401",
      async ({ action }) => {
        setUser(null);
        setId(issueId);
        setBody({ body: "Modified" });

        await expect(
          commentRoutes[action](context.harness.event),
        ).rejects.toMatchObject({ statusCode: 401 });
      },
    );

    it.each([{ action: "update" as const }, { action: "remove" as const }])(
      "weigert $action door iemand anders dan de auteur met 403",
      async ({ action }) => {
        const comment = await addComment(issueId, "Author comment");
        setUser(otherUser);
        setId(comment.id);
        setBody({ body: "Hacked comment" });

        await expect(
          commentRoutes[action](context.harness.event),
        ).rejects.toMatchObject({ statusCode: 403 });
      },
    );

    it.each([{ role: "admin" }, { role: "superadmin" }])(
      "laat een $role de reactie van een ander wijzigen",
      async ({ role }) => {
        const comment = await addComment(issueId, "Author comment");
        setUser({ ...secondAdmin, role });
        setId(comment.id);
        setBody({ body: "Changed by admin" });

        expect((await commentRoutes.update(context.harness.event)).body).toBe(
          "Changed by admin",
        );
        expect(lastEvent()).toEqual({
          name: "comment:modified",
          payload: expect.objectContaining({
            id: comment.id,
            body: "Changed by admin",
            modifiedBy: secondAdmin.name,
            modifiedByUserId: secondAdmin.id,
          }),
        });
      },
    );
  });

  describe("verwijderen", () => {
    let commentId: number;

    beforeEach(async () => {
      commentId = (await addComment(issueId, "Original message")).id;
      setId(commentId);
      events.length = 0;
    });

    it("verwijdert standaard zacht en meldt dat", async () => {
      expect(await commentRoutes.remove(context.harness.event)).toEqual({
        id: commentId,
        deleted: true,
        soft: true,
      });
      expect(lastEvent()).toEqual({
        name: "comment:deleted",
        payload: expect.objectContaining({
          id: commentId,
          issue_id: issueId,
          deletedBy: admin.name,
          deletedByUserId: admin.id,
          soft: true,
        }),
      });
    });

    it("toont een zacht verwijderde reactie als [deleted comment]", async () => {
      await commentRoutes.remove(context.harness.event);

      expect(await storedComment(commentId)).toMatchObject({
        is_deleted: true,
        deleted_at: expect.any(String),
        body: "[deleted comment]",
      });
    });

    it("toont een zacht verwijderde reactie ook zo in de lijst", async () => {
      await commentRoutes.remove(context.harness.event);
      setId(issueId);

      expect(
        (await commentRoutes.list(context.harness.event))[0],
      ).toMatchObject({
        id: commentId,
        body: "[deleted comment]",
        is_deleted: true,
      });
    });

    it("laat een verwijderde reactie niet meer wijzigen", async () => {
      await commentRoutes.remove(context.harness.event);
      setBody({ body: "Trying to edit deleted comment" });

      await expect(
        commentRoutes.update(context.harness.event),
      ).rejects.toMatchObject({
        statusCode: 400,
        message: "Cannot edit a deleted comment",
      });
    });

    it("verwijdert hard als een beheerder daarom vraagt", async () => {
      setQuery({ hard: "true" });

      expect(await commentRoutes.remove(context.harness.event)).toEqual({
        id: commentId,
        deleted: true,
        soft: false,
      });
      expect(lastEvent()!.payload).toMatchObject({
        id: commentId,
        issue_id: issueId,
        soft: false,
      });
      expect(await storedComment(commentId)).toBeNull();
    });

    it("kan zacht verwijderde reacties weglaten uit de lijst", async () => {
      const kept = await addComment(issueId, "Comment 2");
      setId(commentId);
      await commentRoutes.remove(context.harness.event);
      const { getCommentsForIssue } =
        await import("../../../server/utils/comments");

      const activeOnly = getCommentsForIssue(context.db, issueId, {
        includeDeleted: false,
      });

      expect(activeOnly.map((comment) => comment.id)).toEqual([kept.id]);
    });
  });

  describe("samenhang met gebruikers en onderwerpen", () => {
    it("behoudt een reactie zonder auteur als de gebruiker wordt verwijderd", async () => {
      context.db
        .prepare(
          "INSERT INTO users (id, username, password_hash, name) VALUES (5, 'tempuser', 'hash', 'Temp User')",
        )
        .run();
      setUser({
        id: 5,
        username: "tempuser",
        name: "Temp User",
        role: "contributor",
      });
      const comment = await addComment(issueId, "Comment by temp user");
      expect(comment).toMatchObject({ author_id: 5, author_name: "Temp User" });

      context.db.prepare("DELETE FROM users WHERE id = 5").run();

      expect(await storedComment(comment.id)).toMatchObject({
        id: comment.id,
        author_id: null,
        author_name: null,
        body: "Comment by temp user",
      });
    });

    it("verwijdert de reacties als het onderwerp wordt verwijderd", async () => {
      const comment = await addComment(issueId, "Comment on issue");
      setId(issueId);

      await routes.remove(context.harness.event);

      // ON DELETE CASCADE in de database.
      expect(
        context.db
          .prepare("SELECT COUNT(*) AS count FROM comments WHERE issue_id = ?")
          .get(issueId),
      ).toEqual({ count: 0 });
      expect(await storedComment(comment.id)).toBeNull();
    });

    it("noemt in meldingen de gebruikersnaam als de weergavenaam ontbreekt", async () => {
      setUser({ id: admin.id, username: admin.username, role: "admin" });

      const comment = await addComment(issueId, "Created by nameless");
      setId(comment.id);
      setBody({ body: "Updated by nameless" });
      await commentRoutes.update(context.harness.event);
      await commentRoutes.remove(context.harness.event);

      expect(events.map((event) => event.payload)).toEqual([
        expect.objectContaining({ createdBy: admin.username }),
        expect.objectContaining({ modifiedBy: admin.username }),
        expect.objectContaining({ deletedBy: admin.username }),
      ]);
    });
  });

  describe("ongeldige en onbekende id's", () => {
    const allActions = [
      { action: "update" as const },
      { action: "remove" as const },
      { action: "list" as const },
      { action: "create" as const },
    ];

    it.each(allActions)(
      "weigert $action met een ongeldig id met 400",
      async ({ action }) => {
        setId("invalid-nan");

        await expect(
          commentRoutes[action](context.harness.event),
        ).rejects.toMatchObject({ statusCode: 400 });
      },
    );

    it.each(allActions)(
      "geeft 404 op $action voor een onbekend id",
      async ({ action }) => {
        setId(999999);
        setBody({ body: "Valid body" });

        await expect(
          commentRoutes[action](context.harness.event),
        ).rejects.toMatchObject({ statusCode: 404 });
      },
    );
  });
});
