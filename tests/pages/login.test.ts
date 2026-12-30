// @vitest-environment jsdom
//
// De inlogpagina.
// Opzet: helpers/appShell.
import { describe, expect, it } from "vitest";
import { mount, type VueWrapper } from "@vue/test-utils";
import LoginPage from "../../app/pages/login.vue";
import { setupAppShell, stubs } from "../helpers/appShell";

setupAppShell();

let wrapper: VueWrapper;

function exists(selector: string) {
  return wrapper.find(selector).exists();
}

describe("instappagina's", () => {
  it("toont op de inlogpagina het inlogformulier", () => {
    wrapper = mount(LoginPage, { global: { stubs } });

    expect(exists("login-form-stub")).toBe(true);
  });
});
