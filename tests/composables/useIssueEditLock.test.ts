// @vitest-environment jsdom
//
// De lock van een bewerkformulier.
// Opzet: helpers/liveStores.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, ref } from "vue";
import { useIssueLocks } from "../../app/composables/useIssueLocks";
import { useIssueEditLock } from "../../app/composables/useIssueEditLock";
import {
  setupLiveStores,
  cleanups,
  getSocket,
  OWN_PEER,
  socket,
  mountComposable,
  sentMessages,
} from "../helpers/liveStores";

vi.mock("../../app/composables/useRealtime", () => ({
  useRealtime: () => getSocket(),
}));

setupLiveStores();

describe("lock van een bewerkformulier", () => {
  beforeEach(() => {
    socket.peerId.value = OWN_PEER;
  });

  /** Mount een formulier dat het onderwerp `issueId` bewerkt. */
  function mountEditor(issueId: Parameters<typeof useIssueEditLock>[0]) {
    const editor = mountComposable(() => useIssueEditLock(issueId));
    // De store ontstaat in het formulier; hef hem na de test op.
    const store = useIssueLocks();
    cleanups.push(() => store.$dispose());
    return editor.wrapper;
  }

  it("vraagt een lock aan voor het onderwerp", () => {
    mountEditor(1);
    expect(sentMessages()).toEqual(["lockIssue 1"]);
  });

  it("wisselt de lock als het formulier een ander onderwerp krijgt", async () => {
    const issueId = ref<number | null>(1);
    mountEditor(issueId);

    issueId.value = 2;
    await nextTick();

    expect(sentMessages()).toEqual([
      "lockIssue 1",
      "unlockIssue 1",
      "lockIssue 2",
    ]);
  });

  it("geeft de lock vrij zonder nieuwe aan te vragen als het onderwerp wegvalt", async () => {
    const issueId = ref<number | null>(1);
    mountEditor(issueId);

    issueId.value = null;
    await nextTick();

    expect(sentMessages()).toEqual(["lockIssue 1", "unlockIssue 1"]);
  });

  it("geeft de lock vrij als het formulier sluit", () => {
    mountEditor(1).unmount();
    expect(sentMessages()).toEqual(["lockIssue 1", "unlockIssue 1"]);
  });

  it("houdt een gedeelde lock tot het laatste formulier hem loslaat", async () => {
    const issueId = ref<number | null>(1);
    mountEditor(issueId);
    const secondEditor = mountEditor(1);

    issueId.value = 2;
    await nextTick();
    expect(sentMessages()).not.toContain("unlockIssue 1");

    secondEditor.unmount();
    expect(sentMessages()).toContain("unlockIssue 1");
  });
});
