// @vitest-environment jsdom
//
// Informatie over een onderwerp (IssueInfoDialog).
// Opzet: helpers/listPage.
import { describe, expect, it, vi } from "vitest";
import { flushPromises } from "@vue/test-utils";
import IssueInfoDialog from "../../../app/components/issue/IssueInfoDialog.vue";
import {
  context,
  setupListPage,
  crossing,
  showError,
  issuesMethods,
  mountList,
  clickButton,
} from "../../helpers/listPage";

setupListPage();

describe("lijst: informatie over een onderwerp", () => {
  async function openInfo() {
    await mountList();
    await clickButton("Informatie over Parking");
    return context.wrapper.getComponent(IssueInfoDialog).text();
  }

  it("toont wanneer het is aangemaakt en wie het het laatst wijzigde", async () => {
    const info = await openInfo();
    expect(info).toMatch(/Aangemaakt: 2 jun 2023/);
    expect(info).toMatch(/Laatst gewijzigd: 1 jan 2024.* door User/s);
  });

  it("laat de wijziging weg als die niet is vastgelegd", async () => {
    issuesMethods.getUpdatedBy.mockResolvedValue({
      updated_by_name: null,
      updated_at: null,
    });
    const info = await openInfo();
    expect(info).toContain("Aangemaakt: 2 jun 2023");
    expect(info).not.toContain("gewijzigd");
  });

  it("meldt een fout als de informatie niet geladen kan worden", async () => {
    issuesMethods.getUpdatedBy.mockRejectedValue(new Error("Network error"));
    await mountList();
    await clickButton("Informatie over Parking");
    expect(showError).toHaveBeenCalledWith(
      "Informatie kon niet worden geladen",
    );
  });

  it("toont alleen de informatie van het laatst gekozen onderwerp", async () => {
    // Het antwoord voor onderwerp 1 komt pas na 100 ms, dat voor 2 meteen.
    issuesMethods.getUpdatedBy.mockImplementation((id: number) =>
      id === crossing.id
        ? new Promise((resolve) =>
            setTimeout(
              () =>
                resolve({
                  updated_by_name: "User 1",
                  updated_at: "2024-01-01",
                }),
              100,
            ),
          )
        : Promise.resolve({
            updated_by_name: "User 2",
            updated_at: "2024-01-02",
          }),
    );
    await mountList();
    await clickButton("Informatie over Safe crossing");
    await clickButton("Informatie over Parking");
    await vi.advanceTimersByTimeAsync(150);
    await flushPromises();
    const info = context.wrapper.getComponent(IssueInfoDialog).text();
    expect(info).toContain("User 2");
    expect(info).not.toContain("User 1");
  });

  it("houdt de informatie open als een eerder gekozen onderwerp mislukt", async () => {
    const earlier = Promise.withResolvers();
    issuesMethods.getUpdatedBy.mockReturnValueOnce(earlier.promise);
    await mountList();
    await clickButton("Informatie over Safe crossing");
    await clickButton("Informatie over Parking");
    earlier.reject(new Error("Network error"));
    await flushPromises();
    expect(context.wrapper.getComponent(IssueInfoDialog).props("open")).toBe(
      true,
    );
    expect(showError).not.toHaveBeenCalled();
  });

  it("blijft laden als alleen het antwoord voor een eerder gekozen onderwerp binnen is", async () => {
    const earlier = Promise.withResolvers();
    issuesMethods.getUpdatedBy
      .mockReturnValueOnce(earlier.promise)
      .mockReturnValueOnce(new Promise(() => {}));
    await mountList();
    await clickButton("Informatie over Safe crossing");
    await clickButton("Informatie over Parking");
    earlier.resolve({ updated_by_name: "User 1", updated_at: "2024-01-01" });
    await flushPromises();
    expect(context.wrapper.getComponent(IssueInfoDialog).text()).not.toContain(
      "Laatst gewijzigd",
    );
  });
});
