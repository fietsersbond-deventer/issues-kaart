import { test, expect } from "./fixtures.js";
import { apiHeaders } from "./support/api.js";
import { createPages } from "./pages/index.js";
import { socketConnections, interrupt } from "./support/sockets.js";

test("6 — lock ownership, competing editor, cancel, reconnect and disconnect release", async ({
  app,
  page,
  context,
  secondUser,
}) => {
  const sockets = await socketConnections(page);
  await app.loginPage.login();
  const other = await secondUser();
  // Both see each other, also the user who logged in last.
  await expect(app.header.onlineUser("E2E Admin")).toBeVisible();
  await expect(other.header.onlineUser("E2E User")).toBeVisible();
  await other.issueMap.goto(101);
  await expect(other.issueMap.details.editButton).toBeEnabled();
  await app.issueMap.editIssue();
  await expect(other.issueMap.details.lockedBy("E2E User")).toBeVisible();
  await expect(other.issueMap.details.editButton).toHaveCount(0);
  await app.issueMap.editor.cancel();
  await expect(other.issueMap.details.editButton).toBeEnabled();

  await app.issueMap.details.edit();
  await expect(other.issueMap.details.lockedBy("E2E User")).toBeVisible();
  await interrupt(sockets, "/ws");
  await expect(other.issueMap.details.lockedBy("E2E User")).toBeVisible();
  await expect(app.issueMap.editor.title).toHaveValue("E2E Point");
  await context.close();
  await expect(other.issueMap.details.editButton).toBeEnabled();
  await other.issueMap.details.edit();
  await expect(other.issueMap.editor.title).toHaveValue("E2E Point");
});

test("7 — another browser receives real create, update, delete and reconnect recovery", async ({
  app,
  page,
  secondUser,
  context,
  request,
}) => {
  const sockets = await socketConnections(page);
  await app.loginPage.login();
  await app.issueMap.goto(undefined, "?tag=e2e-route");
  await expect(app.issueMap.filters.count(1)).toBeVisible();
  const listPage = await context.newPage();
  const list = createPages(listPage).issueList;
  await list.goto();
  await expect(list.issueCell("E2E Polygon")).toBeVisible();
  const other = await secondUser();
  // Create through the editor in the other browser, not through a fabricated WS message.
  await other.header.addIssue();
  await other.issueMap.editor.title.fill("Realtime onderwerp");
  await other.issueMap.editor.description.fill("Nieuwe inhoud");
  await other.issueMap.editor.selectCategory("E2E Verkeer");
  await other.issueMap.editor.selectTag("Route");
  await other.issueMap.map.draw("Point");
  const created = await other.issueMap.editor.saveSuccessfully("POST");
  await expect(app.issueMap.filters.count(2)).toBeVisible();
  await expect(list.issueCell("Realtime onderwerp")).toBeVisible();
  await app.issueMap.goto(created.id, "?tag=e2e-route");
  await expect(
    app.issueMap.details.heading("Realtime onderwerp"),
  ).toBeVisible();
  await other.issueMap.editIssue(created.id);
  await other.issueMap.editor.title.fill("Realtime bijgewerkt");
  await other.issueMap.editor.saveSuccessfully("PATCH");
  await expect(
    app.issueMap.details.heading("Realtime bijgewerkt"),
  ).toBeVisible();
  await expect(list.issueCell("Realtime bijgewerkt")).toBeVisible();
  await interrupt(sockets, "/ws", async () => {
    await other.issueMap.editIssue(created.id);
    await other.issueMap.editor.title.fill("Na herstel bijgewerkt");
    await other.issueMap.editor.saveSuccessfully("PATCH");
  });
  await expect(
    app.issueMap.details.heading("Na herstel bijgewerkt"),
  ).toBeVisible();
  await expect(app.issueMap.filters.count(2)).toBeVisible();
  // A change by someone else does not replace what is being typed.
  await app.issueMap.editIssue(created.id);
  await app.issueMap.editor.title.fill("Nog aan het typen");
  const patched = await request.patch(`/api/issues/${created.id}`, {
    headers: await apiHeaders(request, "admin@example.test"),
    data: { title: "Realtime van een ander" },
  });
  expect(patched.ok()).toBeTruthy();
  await expect(
    page.getByText('"Realtime van een ander" gewijzigd door'),
  ).toBeVisible();
  await expect(app.issueMap.editor.title).toHaveValue("Nog aan het typen");
  // Saving now would overwrite that change, so the server refuses.
  await app.issueMap.editor.submit();
  await expect(
    page.getByText("Dit onderwerp is intussen gewijzigd"),
  ).toBeVisible();
  await expect(app.issueMap.editor.title).toHaveValue("Nog aan het typen");
  await app.issueMap.editor.cancel();
  await expect(
    app.issueMap.details.heading("Realtime van een ander"),
  ).toBeVisible();
  await app.issueMap.goto(created.id, "?tag=e2e-route");
  await other.issueMap.editIssue(created.id);
  await other.issueMap.editor.delete(true);
  await expect(page).toHaveURL(/\/kaart\?tag=e2e-route$/);
  await expect(app.issueMap.filters.count(1)).toBeVisible();
  await expect(list.issueCell("E2E Polygon")).toBeVisible();
  await expect(list.issueCell(/Realtime|Na herstel/)).toHaveCount(0);
});

test("8 — an open editor receives categories and tags created in another browser", async ({
  app,
  secondUser,
}) => {
  await app.loginPage.login();
  await app.issueMap.editIssue(101);
  const other = await secondUser();
  await other.categories.goto();
  await other.categories.create();
  await other.categories.name.fill("E2E Live categorie");
  await other.categories.submit();
  await expect(other.categories.cell("E2E Live categorie")).toBeVisible();
  await other.tags.goto();
  await other.tags.create();
  await other.tags.label.fill("E2E Live tag");
  await other.tags.submit();
  await expect(other.tags.cell("E2E Live tag")).toBeVisible();
  // Without reloading, the editor offers both.
  await app.issueMap.editor.selectCategory("E2E Live categorie");
  await app.issueMap.editor.selectTag("E2E Live tag");
  await app.issueMap.editor.cancel();
});
