import type { Page } from "@playwright/test";

export class AppHeader {
  constructor(readonly page: Page) {}
  get logoutButton() {
    return this.page.getByRole("button", { name: "Uitloggen", exact: true });
  }
  /** Alleen zichtbaar voor wie een beheeronderdeel mag gebruiken. */
  get adminLink() {
    return this.page.getByRole("link", { name: "Beheer", exact: true });
  }
  get loginLink() {
    return this.page.getByRole("link", {
      name: "Inloggen beheer",
      exact: true,
    });
  }
  /** Only shown to logged-in users, on every screen width. */
  get addIssueLink() {
    return this.page.getByRole("link", {
      name: "Nieuw onderwerp toevoegen",
      exact: true,
    });
  }
  /** Avatar of another logged-in user in the header. */
  onlineUser(name: string) {
    return this.page.getByRole("img", {
      name: `${name} is online`,
      exact: true,
    });
  }
  get heading() {
    return this.page.locator(".header-link");
  }
  async logout() {
    await this.logoutButton.click();
  }
  async addIssue() {
    await this.addIssueLink.click();
  }
  async openList() {
    await this.page
      .getByRole("link", { name: "Ga naar lijst", exact: true })
      .click();
  }
}
