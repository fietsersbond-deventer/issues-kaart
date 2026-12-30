// @vitest-environment jsdom
//
// De kaartindeling op desktop.
// Opzet: helpers/appShell.
import { describe, expect, it } from "vitest";
import { mount, flushPromises, type VueWrapper } from "@vue/test-utils";
import Desktop from "../../../app/components/layout/LayoutDesktop.vue";
import {
  setupAppShell,
  Drawer,
  stubs,
  displayWidth,
} from "../../helpers/appShell";

setupAppShell();

let wrapper: VueWrapper;

describe("kaartindeling op desktop", () => {
  // De zijbalk is de helft van het scherm, maar hoogstens 600 px.
  it.each([
    { screenWidth: 1280, drawerWidth: 600 },
    { screenWidth: 800, drawerWidth: 400 },
  ])(
    "maakt de zijbalk $drawerWidth px breed bij een scherm van $screenWidth px",
    async ({ screenWidth, drawerWidth }) => {
      displayWidth.value = screenWidth;

      wrapper = mount(Desktop, { global: { stubs } });
      await flushPromises();

      expect(wrapper.getComponent(Drawer).props("width")).toBe(drawerWidth);
    },
  );
});
