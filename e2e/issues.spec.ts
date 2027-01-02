import sharp from "sharp";
import { apiHeaders } from "./support/api.js";
import { test, expect } from "./fixtures.js";

for (const type of ["Point", "LineString", "Polygon"] as const) {
  test(`2 — create and persist ${type} with category and tags`, async ({
    app,
    page,
    request,
  }) => {
    await app.loginPage.login();
    await app.header.addIssue();
    await app.issueMap.editor.title.fill(`Nieuw ${type}`);
    await app.issueMap.editor.description.fill(`Beschrijving ${type}`);
    await app.issueMap.editor.selectCategory("E2E Verkeer");
    await app.issueMap.editor.selectTag("Veilig");
    await app.issueMap.map.draw(type);
    const saved = await app.issueMap.editor.saveSuccessfully("POST");
    expect(JSON.parse(saved.geometry).type).toBe(type);
    expect(saved.category_id).toBe(101);
    expect(saved.tags).toEqual(["e2e-veilig"]);
    await page.reload();
    await expect(app.issueMap.details.heading(`Nieuw ${type}`)).toBeVisible();
    await expect(app.issueMap.details.article).toContainText(
      `Beschrijving ${type}`,
    );
    const persisted = await request.get(`/api/issues/${saved.id}`);
    const data = await persisted.json();
    expect(data.geometry.type).toBe(type);
    expect(data.tags).toEqual(["e2e-veilig"]);
    // The saved issue must also be discoverable in the list after navigation.
    await app.header.openList();
    await app.issueList.search.fill(`Nieuw ${type}`);
    await expect(app.issueList.issueCell(`Nieuw ${type}`)).toBeVisible();
  });
}

test("3 — cancel preserves saved content; validation and failed save preserve draft; save persists", async ({
  app,
  page,
  request,
}) => {
  await app.loginPage.login();
  await app.issueMap.editIssue();
  await app.issueMap.editor.title.fill("Geannuleerd");
  await app.issueMap.editor.description.fill("Niet opslaan");
  await app.issueMap.editor.selectCategory("E2E Parkeren");
  await app.issueMap.editor.selectTag("Route");
  await app.issueMap.map.draw("Point", true);
  await app.issueMap.editor.cancel();
  await expect(app.issueMap.details.heading("E2E Point")).toBeVisible();
  const original = await (await request.get("/api/issues/101")).json();
  expect(original.title).toBe("E2E Point");
  expect(original.category_id).toBe(101);
  expect(original.tags).toEqual(["e2e-veilig"]);

  await app.issueMap.editIssue();
  await app.issueMap.editor.title.fill("");
  await app.issueMap.editor.title.blur();
  await expect(app.issueMap.editor.requiredTitle).toBeVisible();
  await expect(app.issueMap.editor.saveButton).toBeDisabled();
  await app.issueMap.editor.title.fill("Bewaarde wijziging");
  await app.issueMap.editor.description.fill("Gewijzigde beschrijving");
  await app.issueMap.editor.selectCategory("E2E Parkeren");
  await app.issueMap.editor.selectTag("Route");
  await app.issueMap.map.draw("Point", true);
  // Fault injection only for this error case; the subsequent save uses the real API.
  await page.route("**/api/issues/101", async (route) => {
    if (route.request().method() === "PATCH")
      await route.fulfill({
        status: 503,
        json: { message: "Tijdelijk niet beschikbaar" },
      });
    else await route.continue();
  });
  const failed = page.waitForResponse(
    (response) => response.request().method() === "PATCH",
  );
  await app.issueMap.editor.submit();
  expect((await failed).status()).toBe(503);
  await expect(app.issueMap.editor.title).toHaveValue("Bewaarde wijziging");
  expect((await (await request.get("/api/issues/101")).json()).title).toBe(
    "E2E Point",
  );
  await page.unroute("**/api/issues/101");
  const saved = await app.issueMap.editor.saveSuccessfully("PATCH");
  expect(saved.category_id).toBe(102);
  expect(saved.tags).toContain("e2e-route");
  expect(JSON.parse(saved.geometry)).not.toEqual(original.geometry);
  await page.reload();
  await expect(app.issueMap.details.article).toContainText(
    "Gewijzigde beschrijving",
  );
  await expect(app.issueMap.details.article).toContainText("E2E Parkeren");
  await expect(app.issueMap.details.article).toContainText("Route");
});

for (const viewport of [
  { width: 1280, height: 720, dialog: { width: 1200, height: 672 } },
  { width: 390, height: 844, dialog: { width: 390, height: 844 } },
]) {
  test(`fullscreen editing keeps one form and its contents (${viewport.width}px)`, async ({
    app,
    page,
  }) => {
    const { editor } = app.issueMap;
    await page.setViewportSize(viewport);
    await app.loginPage.login();
    await app.header.addIssue();
    await editor.title.fill("Volledig");
    await editor.description.fill("Eerste zin.");

    await editor.openFullscreen();
    const dialogEditor = editor.fullscreen.locator(".ql-editor");
    await expect(dialogEditor).toHaveText("Eerste zin.");
    await expect(editor.title).toHaveCount(1);
    await expect
      .poll(() => editor.fullscreen.locator(".v-card").first().boundingBox())
      .toMatchObject(viewport.dialog);
    const editorBox = await dialogEditor.boundingBox();
    expect(editorBox!.height).toBeGreaterThan(viewport.height / 2);
    await dialogEditor.press("End");
    await dialogEditor.pressSequentially(" Tweede zin.");
    // A typed slug no longer follows the title.
    await editor.slug.fill("mijn-url");
    await editor.title.fill("Volledig scherm");
    await expect(editor.slug).toHaveValue("mijn-url");

    await editor.closeFullscreen();
    await expect(editor.fullscreen).toHaveCount(0);
    await expect(editor.description).toHaveText("Eerste zin. Tweede zin.");
    await expect(editor.title).toHaveValue("Volledig scherm");
    await expect(editor.slug).toHaveValue("mijn-url");

    // The browser's back button closes the dialog, not the page.
    await editor.openFullscreen();
    await expect(dialogEditor).toHaveText("Eerste zin. Tweede zin.");
    await page.goBack();
    await expect(editor.fullscreen).toHaveCount(0);
    await expect(page).toHaveURL(/\/kaart\/new/);
    await expect(editor.description).toHaveText("Eerste zin. Tweede zin.");
  });
}

test("save from fullscreen leaves the editor", async ({ app }) => {
  const { editor, details } = app.issueMap;
  await app.loginPage.login();
  await app.issueMap.editIssue();
  await editor.openFullscreen();
  await editor.title.fill("Vanuit volledig scherm");
  await editor.saveSuccessfully("PATCH");
  await expect(editor.fullscreen).toHaveCount(0);
  await expect(details.editButton).toBeEnabled();
  // Editing again starts on the page, not in fullscreen.
  await details.edit();
  await expect(editor.title).toHaveValue("Vanuit volledig scherm");
  await expect(editor.fullscreen).toHaveCount(0);
});

test("stored photos keep their address when edited, and when copied from the map", async ({
  app,
  page,
  request,
}) => {
  const PIXEL =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  const streetView =
    '<div class="streetview-embed" data-lat="52.25" data-lng="6.15" data-heading="0" data-pitch="0" data-fov="75" data-pano-id="BjdrQCpk2ioh8cKo77VL8A" data-embed-src="https://www.google.com/maps/embed?pb=!4v1">';
  const streetViewPhoto = await sharp({
    create: { width: 640, height: 400, channels: 3, background: "#ffffff" },
  })
    .png()
    .toBuffer();
  const headers = await apiHeaders(request);
  const patched = await request.patch("/api/issues/101", {
    headers,
    data: {
      description: `<p>Foto</p><p><img src="${PIXEL}"></p>${streetView}<img src="data:image/png;base64,${streetViewPhoto.toString("base64")}" alt="Street View voorvertoning"></div><p>Einde</p>`,
    },
  });
  const { description } = await patched.json();
  const [address, streetViewAddress] = description.match(
    /\/api\/images\/[0-9a-f]{64}/g,
  );
  const photo = await request.get(address);
  expect(photo.headers()["content-type"]).toBe("image/png");
  expect(photo.headers()["cache-control"]).toContain("immutable");
  // The server adds "© Google", which turns the PNG into a JPEG; the second
  // request comes from the server cache.
  for (const attempt of ["first", "cached"]) {
    const attributed = await request.get(streetViewAddress);
    expect(attributed.headers()["content-type"], attempt).toBe("image/jpeg");
    expect((await sharp(await attributed.body()).metadata()).width).toBe(640);
  }

  await app.loginPage.login();
  await app.issueMap.editIssue();
  const { editor, details } = app.issueMap;
  await editor.title.fill("Met foto");
  const saved = await editor.saveSuccessfully("PATCH");
  expect(saved.description).toContain(`src="${address}"`);
  expect(saved.description).toContain(`src="${streetViewAddress}"`);
  expect(saved.description).not.toContain("data:image");
  expect(saved.description).toContain(streetView);
  await expect(
    details.article.getByRole("button", {
      name: "Klik om Street View te laden",
    }),
  ).toBeVisible();

  // Pasting what the browser copies from a page: the full address.
  await app.issueMap.editIssue(102);
  await editor.description.evaluate((element, src) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData(
      "text/html",
      `<p>Kopie</p><img src="${location.origin}${src}">`,
    );
    (element as HTMLElement).focus();
    element.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData,
        bubbles: true,
        cancelable: true,
      }),
    );
  }, address);
  await expect(editor.description.locator("img")).toHaveCount(1);
  const copy = await editor.saveSuccessfully("PATCH");
  expect(copy.description).toContain(`src="${address}"`);
  await expect(page.locator(`img[src="${address}"]`)).toBeVisible();
});

test("put a removed photo back and delete it permanently", async ({
  app,
  page,
  request,
}) => {
  const PIXEL =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  const headers = await apiHeaders(request);
  const patched = await request.patch("/api/issues/101", {
    headers,
    data: { description: `<p>Tekst</p><p><img src="${PIXEL}"></p>` },
  });
  const [address] = (await patched.json()).description.match(
    /\/api\/images\/[0-9a-f]{64}/,
  );
  await app.loginPage.login();
  const { editor } = app.issueMap;

  await app.issueMap.editIssue();
  await expect(editor.description.locator("img")).toHaveCount(1);
  await editor.description.fill("Zonder foto");
  await editor.saveSuccessfully("PATCH");

  await app.issueMap.editIssue();
  await editor.removedPhotos
    .getByRole("button", { name: "Terugzetten" })
    .click();
  await expect(editor.description.locator("img")).toHaveAttribute(
    "src",
    address,
  );
  await expect(editor.removedPhotos).toHaveCount(0);
  const restored = await editor.saveSuccessfully("PATCH");
  expect(restored.description).toContain("Zonder foto");
  expect(restored.description).toContain(`src="${address}"`);

  await app.issueMap.editIssue();
  await editor.description.fill("Weer zonder foto");
  await editor.saveSuccessfully("PATCH");
  await app.issueMap.editIssue();
  page.once("dialog", (dialog) => dialog.accept());
  await editor.removedPhotos
    .getByRole("button", { name: "Definitief verwijderen" })
    .click();
  await expect(editor.removedPhotos).toHaveCount(0);
  expect((await request.get(address)).status()).toBe(404);
});

test("blur part of a photo and delete the original", async ({
  app,
  page,
  request,
}) => {
  // Vertical stripes of 4 pixels: outside the stroke they stay sharp.
  const width = 800;
  const height = 400;
  const stripes = Buffer.from(
    Array.from({ length: width * height }, (_, i) =>
      Math.floor((i % width) / 4) % 2 ? 255 : 0,
    ),
  );
  const photo = await sharp(stripes, { raw: { width, height, channels: 1 } })
    .png()
    .toBuffer();
  const patched = await request.patch("/api/issues/101", {
    headers: await apiHeaders(request),
    data: {
      description: `<p><img src="data:image/png;base64,${photo.toString("base64")}"></p>`,
    },
  });
  const IMAGE_ADDRESS = /\/api\/images\/[0-9a-f]{64}/;
  const [original] = (await patched.json()).description.match(IMAGE_ADDRESS);
  await app.loginPage.login();
  const { editor } = app.issueMap;
  await app.issueMap.editIssue();

  await editor.description.locator("img").click();
  await page.getByText("Gezicht of kenteken vervagen").click();
  const dialog = page.getByRole("dialog");
  const apply = dialog.getByRole("button", { name: "Toepassen" });
  const canvas = dialog.getByLabel("Foto om te vervagen");
  await expect(canvas).toHaveAttribute("width", String(width));
  await expect(apply).toBeDisabled();
  // Waits until the dialog has finished opening.
  await canvas.hover();
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height / 2, {
    steps: 5,
  });
  await page.mouse.up();
  await expect(apply).toBeEnabled();
  // A second stroke, at the top, is undone with the keyboard.
  await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.07);
  await page.keyboard.press("ControlOrMeta+z");
  await apply.click();
  await expect(dialog).toHaveCount(0);
  const saved = await editor.saveSuccessfully("PATCH");

  const [blurred] = saved.description.match(IMAGE_ADDRESS)!;
  const image = await (await request.get(blurred)).body();
  const contrast = async (top: number) => {
    const area = await sharp(image)
      .extract({ left: 340, top, width: 120, height: 20 })
      .toBuffer();
    return (await sharp(area).stats()).channels[0]!.stdev;
  };
  expect(await contrast(height / 2 - 10)).toBeLessThan(40);
  expect(await contrast(20)).toBeGreaterThan(90);
  expect((await request.get(original)).status()).toBe(404);
});

test("link to another issue by title from the description editor", async ({
  app,
  page,
  request,
}) => {
  const patched = await request.patch("/api/issues/102", {
    headers: await apiHeaders(request),
    data: { slug: "e2e-linestring" },
  });
  expect(patched.ok()).toBeTruthy();
  await app.loginPage.login();
  await app.issueMap.editIssue();
  const { editor, details } = app.issueMap;
  await editor.description.fill("Zie ");
  await editor.description.press("End");
  await editor.description.press("Control+k");
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox").fill("linestring");
  await dialog.getByText("E2E LineString", { exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(editor.description).toBeFocused();
  await editor.saveSuccessfully("PATCH");
  const link = details.article.getByRole("link", { name: "E2E LineString" });
  await expect(link).toHaveAttribute("href", "/kaart/102");
  // Following a link by id loads the issue once, straight by its slug.
  const loaded: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (/^\/api\/issues\/[^/]+$/.test(pathname)) loaded.push(pathname);
  });
  await link.click();
  await expect(details.heading("E2E LineString")).toBeVisible();
  await expect(page).toHaveURL(/\/kaart\/e2e-linestring$/);
  expect(loaded).toEqual(["/api/issues/e2e-linestring"]);
});

test("8 — cancel and confirm deletion; deny unauthenticated mutations and non-admin writes", async ({
  app,
  page,
  request,
}) => {
  for (const method of ["POST", "PATCH", "DELETE"] as const) {
    const response = await request.fetch(
      method === "POST" ? "/api/issues" : "/api/issues/101",
      { method, data: { title: "Unauthorized" } },
    );
    expect(response.status()).toBe(401);
  }
  const headers = await apiHeaders(request);
  expect(
    (
      await request.patch("/api/admin/users/101", {
        headers,
        data: { username: "admin@example.test", role: "user" },
      })
    ).status(),
  ).toBe(403);
  await app.loginPage.login();
  await app.issueMap.editIssue();
  await app.issueMap.editor.delete(false);
  expect((await request.get("/api/issues/101")).ok()).toBeTruthy();
  await expect(app.issueMap.editor.title).toHaveValue("E2E Point");
  const deleted = page.waitForResponse(
    (response) =>
      response.request().method() === "DELETE" &&
      response.url().endsWith("/101"),
  );
  await app.issueMap.editor.delete(true);
  expect((await deleted).ok()).toBeTruthy();
  await expect(page).toHaveURL(/\/kaart$/);
  await page.reload();
  expect((await request.get("/api/issues/101")).status()).toBe(404);
  await app.header.openList();
  await expect(app.issueList.issueCell("E2E LineString")).toBeVisible();
  await expect(app.issueList.issueCell("E2E Point")).toHaveCount(0);
});

test("list — information, comments, edit and delete a single issue", async ({
  app,
  page,
  request,
}) => {
  const list = app.issueList;
  await app.loginPage.login();
  await app.header.openList();

  await list.button("Informatie over E2E Point").click();
  const info = list.dialog("Aangemaakt:");
  await expect(info).toBeVisible();
  await info.getByRole("button", { name: "Sluiten" }).click();
  await expect(info).toBeHidden();

  await list.button("Opmerkingen bij E2E Point").click();
  const comments = list.dialog("Opmerkingen bij E2E Point");
  await expect(comments).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(comments).toBeHidden();

  await list.button("E2E Point bewerken").click();
  await expect(app.issueMap.editor.title).toHaveValue("E2E Point");
  await app.issueMap.editor.title.fill("Gewijzigd in de lijst");
  await app.issueMap.editor.submit();
  await expect(list.issueCell("Gewijzigd in de lijst")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL(/\/lijst$/);

  await list.button("Gewijzigd in de lijst verwijderen").click();
  await list
    .dialog("Gewijzigd in de lijst")
    .getByRole("button", { name: "Verwijderen", exact: true })
    .click();
  await expect(list.issueCell("Gewijzigd in de lijst")).toHaveCount(0);
  await expect(list.rows).toHaveCount(2);
  expect((await request.get("/api/issues/101")).status()).toBe(404);
});

test("list — paging, and select, print and delete several issues", async ({
  app,
  page,
  request,
  secondUser,
}) => {
  const list = app.issueList;
  await app.loginPage.login();
  await page.goto("/lijst?pageSize=2");
  await expect(list.rows).toHaveCount(2);
  await list.pageButton(2).click();
  await expect(page).toHaveURL(/page=2/);
  await expect(list.rows).toHaveCount(1);
  await page.goBack();
  await expect(list.rows).toHaveCount(2);

  await list.button("Selecteren").click();
  await list.rows.first().click();
  await expect(page.getByText("1 geselecteerd")).toBeVisible();
  // Ook het onderwerp op pagina 2 hoort bij alle resultaten.
  await list.button("Alle 3 resultaten selecteren").click();
  await expect(page.getByText("3 geselecteerd")).toBeVisible();

  await list.button("Afdrukken").click();
  await expect(page).toHaveURL(/\/lijst\/afdrukken$/);
  await page.goBack();
  await expect(page.getByText("3 geselecteerd")).toBeVisible();

  // Een onderwerp dat iemand anders bewerkt, blijft staan.
  const other = await secondUser();
  await other.issueMap.editIssue(101);
  await expect(other.issueMap.editor.title).toHaveValue("E2E Point");
  await list.button("Verwijderen").click();
  const dialog = list.dialog("2 onderwerpen wilt verwijderen");
  await expect(dialog).toContainText("1 onderwerp wordt");
  await dialog
    .getByRole("button", { name: "Verwijderen", exact: true })
    .click();
  await expect(page.getByText("1 geselecteerd")).toBeVisible();
  await expect(list.rows).toHaveCount(1);
  await expect(list.issueCell("E2E Point")).toBeVisible();
  expect((await request.get("/api/issues/101")).ok()).toBeTruthy();
  for (const id of [102, 103])
    expect((await request.get(`/api/issues/${id}`)).status()).toBe(404);
});
