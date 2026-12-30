// Opgeslagen foto's van een onderwerp, ook de verwijderde.
// Opzet en testdata: helpers/issueRoutes.
import { cleanUpImages } from "../../../server/utils/images";
import { describe, expect, it, vi } from "vitest";
import {
  context,
  setupIssueRoutes,
  IMAGE_DATA_URL,
  OTHER_IMAGE_DATA_URL,
  imageVersion,
  imageAddress,
  routes,
  commentRoutes,
  setUser,
  setId,
  setBody,
  validIssueBody,
  updateIssue,
  addComment,
} from "../../helpers/issueRoutes";

vi.mock("../../../server/utils/db", () => ({ getDb: () => context.db }));

setupIssueRoutes();

describe("opgeslagen foto's", () => {
  const PHOTO = `<img src="${IMAGE_DATA_URL}" />`;
  const STORED_PHOTO = `<img src="${imageAddress()}" />`;
  const NO_PHOTO = "<p>Zonder foto</p>";

  /** De inhoud van alle foto's in de database, als tekst. */
  function storedPhotos() {
    return context.db
      .prepare("SELECT data FROM images")
      .all()
      .map(({ data }) => Buffer.from(data as Uint8Array).toString());
  }

  /** De onderwerpen waarin een foto staat of heeft gestaan. */
  function linkedIssueIds() {
    return context.db
      .prepare("SELECT issue_id FROM issue_images ORDER BY issue_id")
      .all()
      .map(({ issue_id }) => issue_id);
  }

  async function createIssueWith(description: string) {
    setBody(validIssueBody({ description }));
    const issue = await routes.create(context.harness.event);
    setId(issue.id);
    return issue;
  }

  it("bewaart de foto apart en zet het adres in de tekst", async () => {
    const issue = await createIssueWith(PHOTO);

    expect(issue.description).toBe(STORED_PHOTO);
    expect(storedPhotos()).toEqual(["hello"]);
  });

  it("bewaart een nieuwe foto ook bij het wijzigen", async () => {
    await createIssueWith(NO_PHOTO);

    const updated = await updateIssue({ description: PHOTO });

    expect(updated.description).toBe(STORED_PHOTO);
    expect(storedPhotos()).toEqual(["hello"]);
  });

  it("laat een adres ongewijzigd bij opnieuw opslaan", async () => {
    await createIssueWith(PHOTO);

    const updated = await updateIssue({ description: STORED_PHOTO });

    expect(updated.description).toBe(STORED_PHOTO);
  });

  it("bewaart dezelfde foto in twee onderwerpen één keer", async () => {
    const first = await createIssueWith(PHOTO);
    const second = await createIssueWith(PHOTO);

    expect(storedPhotos()).toEqual(["hello"]);
    expect(linkedIssueIds()).toEqual([first.id, second.id]);
  });

  it("onthoudt in welk onderwerp een weggehaalde foto stond", async () => {
    const issue = await createIssueWith(PHOTO);

    await updateIssue({ description: NO_PHOTO });

    expect(linkedIssueIds()).toEqual([issue.id]);
  });

  // Een browser plakt een gekopieerde foto met het volledige adres.
  it("maakt het volledige adres van een eigen foto weer kort", async () => {
    await createIssueWith(PHOTO);

    const copy = await createIssueWith(
      `<img src="https://kaart.example.test${imageAddress()}">`,
    );

    expect(copy.description).toBe(STORED_PHOTO);
  });

  it("laat het adres van een foto van een andere site staan", async () => {
    const html = `<img src="https://andere.example.test${imageAddress()}" />`;

    expect((await createIssueWith(html)).description).toBe(html);
  });

  it("bewaart geen foto als het opslaan mislukt", async () => {
    // Een onbekende categorie wordt pas door de database geweigerd.
    setBody(validIssueBody({ description: PHOTO, category_id: 999 }));

    await expect(routes.create(context.harness.event)).rejects.toThrow();
    expect(storedPhotos()).toEqual([]);
  });

  it("bewaart de foto van een nieuwe opmerking apart", async () => {
    const issue = await createIssueWith(NO_PHOTO);

    const comment = await addComment(issue.id!, PHOTO);

    expect(comment.body).toBe(STORED_PHOTO);
    expect(storedPhotos()).toEqual(["hello"]);
  });

  it("bewaart een nieuwe foto ook bij het wijzigen van een opmerking", async () => {
    const issue = await createIssueWith(NO_PHOTO);
    const comment = await addComment(issue.id!, NO_PHOTO);
    setId(comment.id);
    setBody({ body: PHOTO });

    const updated = await commentRoutes.update(context.harness.event);

    expect(updated.body).toBe(STORED_PHOTO);
    expect(storedPhotos()).toEqual(["hello"]);
  });

  describe("verwijderde foto's van een onderwerp", () => {
    /** Slaat een onderwerp op met de foto en daarna zonder. */
    async function createIssueWithRemovedPhoto() {
      const issue = await createIssueWith(PHOTO);
      await updateIssue({ description: NO_PHOTO });
      return issue;
    }

    function removedPhotos() {
      return routes.removedImages(context.harness.event);
    }

    /** Verwijdert de foto "hello" definitief bij het onderwerp in de route-URL. */
    function deletePhoto() {
      context.harness.input.params.hash = imageVersion(IMAGE_DATA_URL);
      return routes.deleteRemovedImage(context.harness.event);
    }

    it("toont een foto die uit de tekst is gehaald", async () => {
      await createIssueWithRemovedPhoto();

      expect(await removedPhotos()).toEqual([imageVersion(IMAGE_DATA_URL)]);
    });

    it("toont alleen wat niet meer in de tekst staat", async () => {
      await createIssueWith(`${PHOTO}<img src="${OTHER_IMAGE_DATA_URL}">`);

      await updateIssue({ description: STORED_PHOTO });

      expect(await removedPhotos()).toEqual([
        imageVersion(OTHER_IMAGE_DATA_URL),
      ]);
    });

    it("toont een teruggezette foto niet meer", async () => {
      await createIssueWithRemovedPhoto();

      await updateIssue({ description: STORED_PHOTO });

      expect(await removedPhotos()).toEqual([]);
    });

    it("toont geen foto's van een ander onderwerp", async () => {
      await createIssueWithRemovedPhoto();
      await createIssueWith(NO_PHOTO);

      expect(await removedPhotos()).toEqual([]);
    });

    it("verwijdert een foto definitief", async () => {
      await createIssueWithRemovedPhoto();

      await deletePhoto();

      expect(await removedPhotos()).toEqual([]);
      expect(storedPhotos()).toEqual([]);
    });

    it("bewaart de foto als die nog in een ander onderwerp staat", async () => {
      const other = await createIssueWith(PHOTO);
      await createIssueWithRemovedPhoto();

      await deletePhoto();

      expect(await removedPhotos()).toEqual([]);
      expect(storedPhotos()).toEqual(["hello"]);
      expect(linkedIssueIds()).toEqual([other.id]);
    });

    it("bewaart de foto als die ook bij een ander onderwerp is weggehaald", async () => {
      const other = await createIssueWithRemovedPhoto();
      await createIssueWithRemovedPhoto();

      await deletePhoto();

      setId(other.id);
      expect(await removedPhotos()).toEqual([imageVersion(IMAGE_DATA_URL)]);
      expect(storedPhotos()).toEqual(["hello"]);
    });

    it("bewaart de foto als die nog in een opmerking staat", async () => {
      const issue = await createIssueWithRemovedPhoto();
      await addComment(issue.id!, PHOTO);

      await deletePhoto();

      expect(await removedPhotos()).toEqual([]);
      expect(storedPhotos()).toEqual(["hello"]);
    });

    it("weigert een foto te verwijderen die nog in de tekst staat", async () => {
      const issue = await createIssueWith(PHOTO);

      await expect(deletePhoto()).rejects.toMatchObject({ statusCode: 404 });

      expect(storedPhotos()).toEqual(["hello"]);
      expect(linkedIssueIds()).toEqual([issue.id]);
    });

    it("weigert het tonen door een bezoeker met 401", async () => {
      await createIssueWithRemovedPhoto();
      setUser(null);

      await expect(removedPhotos()).rejects.toMatchObject({ statusCode: 401 });
    });

    it("weigert het verwijderen door een bezoeker met 401", async () => {
      await createIssueWithRemovedPhoto();
      setUser(null);

      await expect(deletePhoto()).rejects.toMatchObject({ statusCode: 401 });
      expect(storedPhotos()).toEqual(["hello"]);
    });
  });

  describe("opruimen", () => {
    const FIRST_DAY = new Date("2026-01-01T12:00:00Z");
    /** 89 en 91 dagen na de eerste dag: net binnen en net na de 90 dagen. */
    const DAY_89 = new Date("2026-03-31T12:00:00Z");
    const DAY_91 = new Date("2026-04-02T12:00:00Z");

    it("bewaart een foto die nog in een onderwerp staat", async () => {
      await createIssueWith(PHOTO);

      cleanUpImages(context.db, FIRST_DAY);
      cleanUpImages(context.db, DAY_91);

      expect(storedPhotos()).toEqual(["hello"]);
    });

    it("bewaart een weggehaalde foto 90 dagen", async () => {
      await createIssueWith(PHOTO);
      await updateIssue({ description: NO_PHOTO });

      cleanUpImages(context.db, FIRST_DAY);
      cleanUpImages(context.db, DAY_89);

      expect(storedPhotos()).toEqual(["hello"]);
    });

    it("verwijdert een weggehaalde foto na 90 dagen", async () => {
      await createIssueWith(PHOTO);
      await updateIssue({ description: NO_PHOTO });

      cleanUpImages(context.db, FIRST_DAY);
      cleanUpImages(context.db, DAY_91);

      expect(storedPhotos()).toEqual([]);
      expect(linkedIssueIds()).toEqual([]);
    });

    it("begint opnieuw te tellen als de foto tussendoor weer is gebruikt", async () => {
      await createIssueWith(PHOTO);
      await updateIssue({ description: NO_PHOTO });
      cleanUpImages(context.db, FIRST_DAY);
      await updateIssue({ description: STORED_PHOTO });
      cleanUpImages(context.db, DAY_89);
      await updateIssue({ description: NO_PHOTO });

      cleanUpImages(context.db, DAY_91);

      expect(storedPhotos()).toEqual(["hello"]);
    });

    it("bewaart de foto van een verwijderd onderwerp ook 90 dagen", async () => {
      await createIssueWith(PHOTO);
      await routes.remove(context.harness.event);

      cleanUpImages(context.db, FIRST_DAY);
      cleanUpImages(context.db, DAY_89);
      expect(storedPhotos()).toEqual(["hello"]);

      cleanUpImages(context.db, DAY_91);
      expect(storedPhotos()).toEqual([]);
    });

    it("telt een opmerking als gebruik", async () => {
      const issue = await createIssueWith(NO_PHOTO);
      await addComment(issue.id!, PHOTO);

      cleanUpImages(context.db, FIRST_DAY);
      cleanUpImages(context.db, DAY_91);

      expect(storedPhotos()).toEqual(["hello"]);
    });

    it("telt een verwijderde opmerking niet als gebruik", async () => {
      const issue = await createIssueWith(NO_PHOTO);
      const comment = await addComment(issue.id!, PHOTO);
      setId(comment.id);
      await commentRoutes.remove(context.harness.event);

      cleanUpImages(context.db, FIRST_DAY);
      cleanUpImages(context.db, DAY_91);

      expect(storedPhotos()).toEqual([]);
    });

    it("telt een sitetekst als gebruik", async () => {
      await createIssueWith(PHOTO);
      await updateIssue({ description: NO_PHOTO });
      context.db
        .prepare("UPDATE text SET text = ? WHERE key = 'intro.content'")
        .run(STORED_PHOTO);

      cleanUpImages(context.db, FIRST_DAY);
      cleanUpImages(context.db, DAY_91);

      expect(storedPhotos()).toEqual(["hello"]);
    });
  });
});
