// @vitest-environment jsdom
//
// De bewerkmodus.
// Opzet: helpers/stateComposables.
import { describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { useIsEditing } from "../../app/composables/useIsEditing";
import {
  context,
  setupStateComposables,
  auth,
} from "../helpers/stateComposables";

setupStateComposables();

describe("bewerkmodus", () => {
  it("setEditing zet de bewerkmodus aan", () => {
    const state = context.scope.run(useIsEditing)!;
    state.setEditing(true);
    expect(state.isEditing.value).toBe(true);
  });

  it("toggleEditing zet een aanstaande bewerkmodus uit", () => {
    const state = context.scope.run(useIsEditing)!;
    state.setEditing(true);
    state.toggleEditing();
    expect(state.isEditing.value).toBe(false);
  });

  it("gaat uit als de inlogstatus verandert", async () => {
    const state = context.scope.run(useIsEditing)!;
    state.setEditing(true);

    auth.loggedIn.value = false;
    await nextTick();

    expect(state.isEditing.value).toBe(false);
  });
});
