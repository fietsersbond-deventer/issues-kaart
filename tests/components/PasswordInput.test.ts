// @vitest-environment jsdom
//
// PasswordInput: wachtwoordveld met oog-icoon. Mocks: Vuetify (een tekstveld is een
// <input>).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import PasswordInput from "../../app/components/PasswordInput.vue";
import { Field, uiStubs } from "../helpers/ui";
import { vueGlobals } from "../helpers/vue";

let wrapper: VueWrapper;

/** Het (eerste) tekstveld, met de props die de component eraan geeft. */
function field() {
  return wrapper.getComponent(Field);
}

/** Klikt op het oog-icoon in het wachtwoordveld. */
async function clickEye() {
  field().vm.$emit("click:append-inner");
  await flushPromises();
}

beforeEach(() => {
  vueGlobals();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  wrapper.unmount();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("wachtwoordveld", () => {
  beforeEach(() => {
    wrapper = mount(PasswordInput, {
      props: { modelValue: "secret" },
      global: { stubs: uiStubs },
    });
  });

  it("verbergt het wachtwoord standaard", () => {
    expect(field().props("type")).toBe("password");
  });

  it("toont het wachtwoord na een klik op het oog", async () => {
    await clickEye();

    expect(field().props("type")).toBe("text");
  });

  it("geeft een gewijzigd wachtwoord door aan het model", async () => {
    await wrapper.get("input").setValue("updated");

    expect(wrapper.emitted("update:modelValue")?.at(-1)).toEqual(["updated"]);
  });
});
