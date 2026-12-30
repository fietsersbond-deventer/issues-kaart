// @vitest-environment jsdom
//
// De welkomstpagina.
// Opzet: helpers/appShell.
import { describe, expect, it } from "vitest";
import { mount, type VueWrapper } from "@vue/test-utils";
import WelcomePage from "../../../app/pages/kaart/index.vue";
import {
  setupAppShell,
  stubs,
  ORGANIZATION,
  useSeoMeta,
} from "../../helpers/appShell";

setupAppShell();

let wrapper: VueWrapper;

function exists(selector: string) {
  return wrapper.find(selector).exists();
}

describe("instappagina's", () => {
  it("toont op de welkomstpagina de introductie", () => {
    wrapper = mount(WelcomePage, { global: { stubs } });

    expect(exists("intro-stub")).toBe(true);
  });

  it("geeft de welkomstpagina een beschrijving met de naam van de afdeling", () => {
    wrapper = mount(WelcomePage, { global: { stubs } });

    const { description } = useSeoMeta.mock.calls.at(-1)![0];
    expect(description()).toBe(
      `Alle onderwerpen van ${ORGANIZATION} op de kaart.`,
    );
  });
});
