import type { Page } from "@playwright/test";

export class AccessPage {
  constructor(readonly page: Page) {}
  async goto() {
    await this.page.goto("/admin/access");
  }
  section(title: string) {
    return this.page.getByRole("checkbox", { name: title, exact: true });
  }
  /** Zet een onderdeel om en wacht tot de server het heeft opgeslagen. */
  async toggle(title: string) {
    const saved = this.page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/admin/sections") &&
        response.request().method() === "PUT",
    );
    await this.section(title).click();
    return saved;
  }
  /** Link in het beheermenu. */
  menuLink(title: string) {
    return this.page
      .locator(".v-navigation-drawer")
      .getByRole("link", { name: title });
  }
}
