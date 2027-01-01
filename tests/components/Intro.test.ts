// @vitest-environment jsdom
//
// Intro: de introductietekst op de kaart. Echt: de component en handleLocalLinks.
// Mocks: Vuetify, de teksten en navigateTo.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  enableAutoUnmount,
  mount,
  flushPromises,
  type VueWrapper,
} from "@vue/test-utils";
import { ref } from "vue";
import { vueGlobals } from "../helpers/vue";
import { Field, uiStubs } from "../helpers/ui";
import Intro from "../../app/components/Intro.vue";
import { handleLocalLinks } from "../../app/utils/handleLocalLinks";

const stubs = uiStubs;
const loggedIn = ref(true);
let wrapper: VueWrapper;

enableAutoUnmount(afterEach);

beforeEach(() => {
  vueGlobals();
  loggedIn.value = true;
  vi.stubGlobal("handleLocalLinks", handleLocalLinks);
  vi.stubGlobal("useIssues", () => ({ issues: [] }));
  vi.stubGlobal("useUserSession", () => ({ loggedIn }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function exists(selector: string) {
  return wrapper.find(selector).exists();
}

describe("Intro", () => {
  const EDIT_BUTTON = 'button[aria-label="Introductie bewerken"]';
  const navigate = vi.fn();

  beforeEach(() => {
    navigate.mockReset();
    vi.stubGlobal("navigateTo", navigate);
    vi.stubGlobal("useTitle", vi.fn());
    vi.stubGlobal("useTexts", () => ({
      getText: () => ({
        key: "intro.content",
        text:
          "<h1>Welcome</h1>" +
          '<a href="/kaart/2" target="_blank"><span>Local</span></a>',
        text_type: "rich",
      }),
    }));
    wrapper = mount(Intro, {
      global: {
        mocks: { handleLocalLinks },
        stubs: { ...stubs, TextEditorDialog: Field },
        directives: { tooltip: () => {} },
      },
    });
  });

  it("toont de introductietekst als opgemaakte tekst", () => {
    expect(wrapper.get("h1").text()).toBe("Welcome");
  });

  it("opent een relatieve link binnen de app, ook met target _blank", async () => {
    await wrapper.get("a span").trigger("click");

    expect(navigate).toHaveBeenCalledWith("/kaart/2");
  });

  it("opent de editor met de bewerkknop", async () => {
    await wrapper.get(EDIT_BUTTON).trigger("click");

    expect(wrapper.getComponent(Field).props("modelValue")).toBe(true);
  });

  it("toont bezoekers geen bewerkknop", async () => {
    loggedIn.value = false;
    await flushPromises();

    expect(exists(EDIT_BUTTON)).toBe(false);
  });
});
