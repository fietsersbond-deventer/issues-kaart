// @vitest-environment jsdom
//
// Tekstbeheer. Echt: de pagina en formatDbTimestamp. Mocks: useAdminTexts en
// TextEditorDialog.
// Opzet: helpers/adminPages.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount, type VueWrapper } from "@vue/test-utils";
import { ref } from "vue";
import { childStub, setupAdminPage, stubs } from "../../helpers/adminPages";
import TextsPage from "../../../app/pages/admin/texts/index.vue";
import { formatDbTimestamp } from "../../../app/utils/formatDbTimestamp";

setupAdminPage();

let wrapper: VueWrapper;
afterEach(() => wrapper.unmount());

const TextEditorStub = childStub("TextEditorDialog");
const pageStubs = { ...stubs, TextEditorDialog: TextEditorStub };

describe("tekstbeheer", () => {
  const refresh = vi.fn();
  /** Een voorbeeld wordt na zoveel tekens afgebroken. */
  const PREVIEW_LENGTH = 100;
  const shortText = "x".repeat(5);
  const longText = "x".repeat(150);

  const texts = [
    { key: "0", text: `<p>${shortText}</p>`, text_type: "plain" },
    { key: "1", text: `<p>${longText}</p>`, text_type: "rich" },
    { key: "2", text: `<p>${longText}</p>`, text_type: "url" },
  ].map((entry) => ({
    ...entry,
    // UTC, zoals SQLite de tijd bewaart; tekst 1 is in de zomer gewijzigd.
    updated_at:
      entry.key === "1" ? "2026-07-15 10:00:00" : "2026-01-15 10:00:00",
    updated_by_name: null,
  }));

  beforeEach(() => {
    refresh.mockReset();
    vi.stubGlobal("useAdminTexts", () => ({ data: ref(texts), refresh }));
    vi.stubGlobal("formatDbTimestamp", formatDbTimestamp);
    wrapper = mount(TextsPage, {
      global: { stubs: pageStubs, directives: { tooltip: () => {} } },
    });
  });

  /** De rij van de tekst met deze sleutel. */
  function row(key: string) {
    return wrapper
      .findAll("tbody tr")
      .find((tr) => tr.find("td").text() === key)!;
  }

  // Elk teksttype heeft een Nederlandse naam in de kolom Type.
  it.each([
    { key: "0", label: "Platte tekst" },
    { key: "1", label: "Rijke tekst" },
    { key: "2", label: "URL" },
  ])("toont het type van tekst $key als '$label'", ({ key, label }) => {
    expect(row(key).text()).toContain(label);
  });

  it.each([
    { season: "winter", key: "0", shown: "11:00" },
    { season: "zomer", key: "1", shown: "12:00" },
  ])(
    "toont een wijziging om 10:00 UTC in de $season als $shown",
    ({ key, shown }) => {
      expect(row(key).text()).toContain(shown);
    },
  );

  it("toont een korte tekst zonder HTML als voorbeeld", () => {
    expect(row("0").text()).toContain(shortText);
  });

  it("kort een lange tekst in het voorbeeld af met ...", () => {
    expect(row("1").text()).toContain(
      `${longText.slice(0, PREVIEW_LENGTH)}...`,
    );
  });

  it("opent de editor met de gekozen tekst", async () => {
    await row("0").get("button").trigger("click");

    const editor = wrapper.getComponent(TextEditorStub);
    expect(editor.props("modelValue")).toBe(true);
    expect(editor.props("entry").key).toBe("0");
  });

  it("ververst de lijst nadat de editor heeft opgeslagen", () => {
    wrapper.getComponent(TextEditorStub).vm.$emit("saved");

    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
