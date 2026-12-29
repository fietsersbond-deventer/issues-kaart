import type { Page } from "@playwright/test";

export class IssueListPage {
  constructor(readonly page: Page) {}
  async goto() {
    await this.page.goto("/lijst");
  }
  get search() {
    return this.page.getByLabel("Zoek", { exact: true });
  }
  issueCell(title: string | RegExp) {
    return this.page.getByRole("cell", { name: title, exact: true });
  }
  get empty() {
    return this.page.getByText("Geen gegevens beschikbaar", { exact: true });
  }
  /** Rijen met een onderwerp, dus zonder de koprij. */
  get rows() {
    return this.page.locator("tbody tr");
  }
  button(name: string) {
    return this.page.getByRole("button", { name, exact: true });
  }
  dialog(text: string) {
    return this.page.getByRole("dialog").filter({ hasText: text });
  }
  /** De bovenste paginering; onder de tabel staat dezelfde nog eens. */
  pageButton(page: number) {
    return this.page
      .getByRole("navigation", { name: "Paginering" })
      .first()
      .getByRole("button", { name: `Ga naar pagina ${page}`, exact: true });
  }
}
