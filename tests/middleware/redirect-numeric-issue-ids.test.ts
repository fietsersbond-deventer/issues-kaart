// Doorsturen van /kaart/<id> naar de slug van het onderwerp.
// Opzet en testdata: helpers/issueRoutes.
import { describe, expect, it, vi } from "vitest";
import { context, setupIssueRoutes, createIssue } from "../helpers/issueRoutes";

vi.mock("../../server/utils/db", () => ({ getDb: () => context.db }));

setupIssueRoutes();

describe("doorsturen van numerieke kaart-URL's", () => {
  async function middleware() {
    return (await import("../../server/middleware/redirect-numeric-issue-ids"))
      .default;
  }

  function requestUrl(path: string) {
    vi.stubGlobal("getRequestURL", () => new URL(path, "https://example.test"));
  }

  it.each([
    { query: "", description: "zonder query" },
    { query: "?tag=veilig&search=fiets%20route", description: "met query" },
  ])(
    "stuurt /kaart/<id> door naar de slug, $description",
    async ({ query }) => {
      const issue = await createIssue();
      const response = Promise.resolve();
      const sendRedirect = vi.fn(() => response);
      vi.stubGlobal("sendRedirect", sendRedirect);
      // Voorloopnullen horen bij hetzelfde id.
      requestUrl(`/kaart/00${issue.id}${query}`);

      // Het antwoord teruggeven voorkomt dat Nitro de pagina ook nog rendert.
      expect((await middleware())(context.harness.event)).toBe(response);
      expect(sendRedirect).toHaveBeenCalledExactlyOnceWith(
        context.harness.event,
        `/kaart/${issue.slug}${query}`,
        302,
      );
    },
  );

  it.each([
    { path: "/" },
    { path: "/lijst" },
    { path: "/kaart/safe-cycle-route" },
    { path: "/api/issues/1" },
    { path: "/kaart/999" },
    { path: "/kaart/1/extra" },
  ])("laat $path ongemoeid", async ({ path }) => {
    await createIssue();
    const sendRedirect = vi.fn();
    vi.stubGlobal("sendRedirect", sendRedirect);
    requestUrl(path);

    expect((await middleware())(context.harness.event)).toBeUndefined();
    expect(sendRedirect).not.toHaveBeenCalled();
  });

  it("laat een onderwerp zonder slug ongemoeid", async () => {
    const issue = await createIssue();
    context.db
      .prepare("UPDATE issues SET slug = '' WHERE id = ?")
      .run(issue.id!);
    const sendRedirect = vi.fn();
    vi.stubGlobal("sendRedirect", sendRedirect);
    requestUrl(`/kaart/${issue.id}`);

    (await middleware())(context.harness.event);

    expect(sendRedirect).not.toHaveBeenCalled();
  });
});
