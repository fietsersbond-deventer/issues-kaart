import { apiHeaders } from "./support/api.js";
import { test, expect } from "./fixtures.js";

test("9 — admin manages users, categories, tags and texts; validation and role restrictions", async ({
  app,
  page,
  request,
}) => {
  await app.loginPage.login("admin@example.test");
  await app.users.goto();
  await app.users.editButton("user@example.test").click();
  await app.users.selectRole("Beheerder");
  await app.users.save();
  await expect(
    app.users.roleCell("user@example.test", "Beheerder"),
  ).toBeVisible();
  await page.reload();
  await expect(
    app.users.roleCell("user@example.test", "Beheerder"),
  ).toBeVisible();

  await app.categories.goto();
  await app.categories.create();
  const invalid = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/categories") &&
      response.request().method() === "POST",
  );
  await app.categories.submit();
  expect((await invalid).status()).toBe(400);
  await expect(app.categories.dialog).toBeVisible();
  await app.categories.name.fill("E2E Nieuwe categorie");
  await app.categories.submit();
  await expect(app.categories.cell("E2E Nieuwe categorie")).toBeVisible();
  await page.reload();
  await expect(app.categories.cell("E2E Nieuwe categorie")).toBeVisible();
  const headers = await apiHeaders(request, "admin@example.test");
  const inUse = await request.delete("/api/categories/101", { headers });
  expect(inUse.status()).toBe(400);
  expect((await inUse.json()).message).toContain("in gebruik");

  await app.tags.goto();
  await app.tags.create();
  await app.tags.label.fill("E2E Nieuw label");
  await app.tags.description.fill("Voor browsercontrole");
  await app.tags.submit();
  await expect(app.tags.cell("E2E Nieuw label")).toBeVisible();
  await page.reload();
  await expect(app.tags.cell("E2E Nieuw label")).toBeVisible();

  await app.texts.goto();
  await app.texts.edit("navbar.header");
  await app.texts.text.fill("E2E Aangepaste kop");
  await app.texts.submit();
  await expect(app.texts.dialog).toHaveCount(0);
  await page.reload();
  await expect(app.header.heading).toHaveText("E2E Aangepaste kop");

  // Restore the ordinary account's role, then verify the actual forbidden boundary.
  expect(
    (
      await request.patch("/api/admin/users/102", {
        headers,
        data: { username: "user@example.test", name: "E2E User", role: "user" },
      })
    ).ok(),
  ).toBeTruthy();
  await app.header.logout();
  await app.loginPage.login();
  await app.users.goto();
  await expect(page).toHaveURL(/\/admin\/categories$/);
  await expect(app.users.createButton).toHaveCount(0);
  await app.tags.goto();
  await expect(page).toHaveURL(/\/admin\/tags$/);
  const ordinaryHeaders = await apiHeaders(request);
  expect(
    (
      await request.get("/api/admin/users", { headers: ordinaryHeaders })
    ).status(),
  ).toBe(403);
  expect(
    (
      await request.post("/api/tags", {
        headers: ordinaryHeaders,
        data: { tag: "allowed" },
      })
    ).ok(),
  ).toBeTruthy();
  // Tags/categories/texts APIs are intentionally available to authenticated ordinary users; only user management is admin-only.
});

test("admin maakt een gebruiker aan, maakt een nieuwe link en verwijdert de gebruiker", async ({
  app,
  page,
}) => {
  const username = "nieuw@example.test";
  const linkDialog = app.users.dialog("Link om wachtwoord in te stellen");
  await app.loginPage.login("admin@example.test");
  await app.users.goto();

  await app.users.createButton.click();
  const form = app.users.dialog("Nieuwe gebruiker");
  await form.getByLabel("Gebruikersnaam", { exact: true }).fill(username);
  await form.getByRole("button", { name: "Toevoegen", exact: true }).click();
  await expect(linkDialog).toContainText(`gemaild naar ${username}`);
  const firstLink = await linkDialog.getByTitle(/reset-password/).innerText();
  await linkDialog.getByRole("button", { name: "Sluiten" }).click();
  await expect(app.users.row(username)).toContainText("Actief tot");

  await app.users.rowButton(username, "Nieuwe reset-link maken").click();
  const confirm = app.users.dialog("Nieuwe reset-link maken");
  await expect(confirm).toContainText("Er is al een link actief tot");
  await confirm.getByRole("button", { name: "Link maken" }).click();
  await expect(confirm).toBeHidden();
  await expect(linkDialog.getByTitle(/reset-password/)).not.toHaveText(
    firstLink,
  );
  await linkDialog.getByRole("button", { name: "Sluiten" }).click();

  await app.users.rowButton(username, "Gebruiker verwijderen").click();
  await app.users
    .dialog("Gebruiker verwijderen")
    .getByRole("button", { name: "Verwijderen", exact: true })
    .click();
  await expect(app.users.row(username)).toHaveCount(0);
  await page.reload();
  await expect(app.users.row("reset@example.test")).toBeVisible();
  await expect(app.users.row(username)).toHaveCount(0);
});

test("admin imports a Google My Maps KMZ with folders as new and existing categories", async ({
  app,
  page,
  request,
}) => {
  const { zipSync, strToU8 } = await import("fflate");
  const placemark = (name: string, coordinates: string, description = "") =>
    `<Placemark><name>${name}</name><description><![CDATA[${description}]]></description>` +
    `<ExtendedData><Data name="Urgentie"><value>Hoog</value></Data></ExtendedData>` +
    `<Point><coordinates>${coordinates},0</coordinates></Point></Placemark>`;
  const kml =
    `<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document>` +
    `<Folder><name>E2E Knelpunten</name>${placemark("E2E Kruising", "6.15,52.25", '<img src="files/foto.png">')}</Folder>` +
    `<Folder><name>Verkeer</name>${placemark("E2E Rotonde", "6.16,52.26")}</Folder>` +
    `</Document></kml>`;
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64",
  );
  const kmz = zipSync({
    "doc.kml": strToU8(kml),
    "files/foto.png": new Uint8Array(png),
  });

  await app.loginPage.login("admin@example.test");
  await page.goto("/admin/import");
  // Het file-input werkt pas na de hydratatie; kies het bestand tot het is ingelezen.
  await expect(async () => {
    await page.locator('input[type="file"]').setInputFiles({
      name: "mymaps.kmz",
      mimeType: "application/vnd.google-earth.kmz",
      buffer: Buffer.from(kmz),
    });
    await expect(
      page.getByText("mymaps.kmz: 2 objecten met een geometrie."),
    ).toBeVisible({ timeout: 1_000 });
  }).toPass();
  // The stepper keeps visited steps in the DOM; act within the active step.
  const step = page.locator(".v-window-item--active");
  const next = step.getByRole("button", { name: "Volgende", exact: true });
  await next.click();
  await expect(step.getByText("Urgentie — Hoog")).toBeVisible();
  await step
    .getByRole("combobox", { name: "Gegevensveld voor tags (optioneel)" })
    .press("Enter");
  await page.getByRole("option", { name: "Urgentie", exact: true }).click();
  await next.click();
  // A new tag for all objects with urgency "Hoog".
  const tags = step.getByRole("combobox", { name: "Tags voor Hoog" });
  await tags.fill("e2e-urgent");
  await tags.press("Enter");
  await tags.press("Escape");

  const importButton = next;
  await expect(importButton).toBeDisabled();
  await step.getByLabel("Categorie voor E2E Knelpunten").press("Enter");
  await page.getByRole("option", { name: "Nieuwe categorie…" }).click();
  await expect(step.getByLabel("Naam nieuwe categorie")).toHaveValue(
    "E2E Knelpunten",
  );
  await expect(page.getByRole("option")).toHaveCount(0);
  await step.getByLabel("Categorie voor Verkeer").press("Enter");
  await page.getByRole("option", { name: "E2E Verkeer" }).click();
  await importButton.click();

  await expect(
    page.getByText(
      "Er worden 2 onderwerpen aangemaakt en 1 nieuwe categorieën.",
    ),
  ).toBeVisible();
  await step.getByRole("button", { name: "Importeren", exact: true }).click();
  await expect(page.getByText("2 onderwerpen geïmporteerd.")).toBeVisible();
  await expect(
    page.getByText("1 onderwerpen met afbeelding, 1 zonder"),
  ).toBeVisible();
  const tag = await page.locator(".v-alert strong").textContent();
  expect(tag).toMatch(/^import-\d{8}-\d{4}/);

  const categories = await (await request.get("/api/categories")).json();
  const created = categories.find(
    (category: { name: string }) => category.name === "E2E Knelpunten",
  );
  const existing = categories.find(
    (category: { name: string }) => category.name === "E2E Verkeer",
  );
  const rows = await (
    await request.get(
      "/api/issues?fields=id,title,category_id,description,tags",
    )
  ).json();
  const crossing = rows.find(
    (row: { title: string }) => row.title === "E2E Kruising",
  );
  const roundabout = rows.find(
    (row: { title: string }) => row.title === "E2E Rotonde",
  );
  expect(crossing.category_id).toBe(created.id);
  expect(crossing.description).toContain('src="/api/images/');
  expect(roundabout.category_id).toBe(existing.id);
  expect(crossing.tags).toEqual(expect.arrayContaining(["e2e-urgent"]));
  // Both issues carry the import tag, so the import can be found afterwards.
  // The tag is internal: only logged-in users can see it or filter on it.
  const taggedUrl = `/api/issues?fields=id&tag=${tag}`;
  expect(await (await request.get(taggedUrl)).json()).toEqual([]);
  const tagged = await (await page.request.get(taggedUrl)).json();
  expect(tagged.map((row: { id: number }) => row.id).sort()).toEqual(
    [crossing.id, roundabout.id].sort(),
  );
});

test("superadmin sluit Tags voor gewone gebruikers; de server dwingt het af", async ({
  app,
  page,
  request,
}) => {
  await app.loginPage.login("superadmin@example.test");
  await app.access.goto();
  await expect(app.access.section("Tags")).toBeChecked();
  expect((await app.access.toggle("Tags")).ok()).toBeTruthy();
  await page.reload();
  await expect(app.access.section("Tags")).not.toBeChecked();
  await expect(app.access.section("Categorieën")).toBeChecked();

  await app.header.logout();
  await app.loginPage.login();
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/categories$/);
  await expect(app.access.menuLink("Categorieën")).toBeVisible();
  await expect(app.access.menuLink("Tags")).toHaveCount(0);
  await app.tags.goto();
  await expect(page).toHaveURL(/\/admin\/categories$/);

  const headers = await apiHeaders(request);
  expect(
    (
      await request.post("/api/tags", { headers, data: { tag: "e2e-dicht" } })
    ).status(),
  ).toBe(403);
  const withNewTag = await request.patch("/api/issues/101", {
    headers,
    data: { tags: ["e2e-veilig", "e2e-nieuw"] },
  });
  expect(withNewTag.status()).toBe(403);
  const withExistingTags = await request.patch("/api/issues/101", {
    headers,
    data: { tags: ["e2e-veilig", "e2e-route"] },
  });
  expect(withExistingTags.ok()).toBeTruthy();

  // Toegang instellen is alleen voor een superadmin, niet voor een admin.
  await app.header.logout();
  await app.loginPage.login("admin@example.test");
  await app.access.goto();
  await expect(page).toHaveURL(/\/admin\/categories$/);
  await expect(app.access.menuLink("Tags")).toBeVisible();
});

test("zonder open beheeronderdelen ziet een gewone gebruiker geen Beheer", async ({
  app,
  page,
  request,
}) => {
  const headers = await apiHeaders(request, "superadmin@example.test");
  expect(
    (
      await request.put("/api/admin/sections", {
        headers,
        data: { openToUsers: [] },
      })
    ).ok(),
  ).toBeTruthy();

  await app.loginPage.login();
  await expect(app.header.adminLink).toHaveCount(0);
  await page.goto("/admin");
  await expect(page).not.toHaveURL(/\/admin/);
});

test("koppen in de tooltip van een categorie hebben de kleur van de tekst", async ({
  app,
  page,
  request,
}) => {
  const headers = await apiHeaders(request, "admin@example.test");
  const saved = await request.patch("/api/categories/101", {
    headers,
    data: { description: "<h2>Kop</h2><p>Tekst</p>" },
  });
  expect(saved.ok()).toBeTruthy();

  await page.goto("/kaart/101");
  await app.issueMap.details.article.getByText("E2E Verkeer").hover();
  const tooltip = page.getByRole("tooltip");
  await expect(tooltip.getByRole("heading", { name: "Kop" })).toBeVisible();
  const color = await tooltip
    .getByText("Tekst")
    .evaluate((text) => getComputedStyle(text).color);
  await expect(tooltip.getByRole("heading", { name: "Kop" })).toHaveCSS(
    "color",
    color,
  );
});

test("iconenkiezer: iconen blijven staan en zijn te kiezen voor een categorie", async ({
  app,
  page,
  request,
}) => {
  await app.loginPage.login("admin@example.test");
  await app.categories.goto();
  await app.categories.create();
  await app.categories.name.fill("E2E Met icoon");
  await app.categories.iconSearch.fill("mdi-bike");
  await expect(app.categories.iconButton("mdi-bike-fast")).toBeVisible();
  // Iconen verdwenen eerder pas kort nadat ze getoond werden.
  await page.waitForTimeout(1_000);
  for (const icon of ["mdi-bike", "mdi-bike-fast"])
    await expect(
      app.categories.iconButton(icon).locator(".iconify"),
    ).toBeVisible();

  await app.categories.iconButton("mdi-bike").click();
  await app.categories.submit();
  await expect(app.categories.cell("E2E Met icoon")).toBeVisible();
  const categories = await (await request.get("/api/categories")).json();
  expect(
    categories.find(
      (category: { name: string }) => category.name === "E2E Met icoon",
    ).icon,
  ).toBe("mdi-bike");
});
