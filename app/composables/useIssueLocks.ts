import { ref, watch, computed } from "vue";
import { defineStore } from "pinia";
import { useThrottleFn } from "@vueuse/core";
import { useRealtime } from "./useRealtime";
import { useConnectionStatus } from "./useConnectionStatus";

export type IssueEditAvailability = {
  isConnected: boolean;
  isLockedByOther: string | false;
  canEdit: boolean;
};

export const useIssueLocks = defineStore("issueLocks", () => {
  const { selectedId } = storeToRefs(useSelectedIssue());

  const realtime = useRealtime();
  // True once the server knows the user on the realtime connection
  const { isConnected } = useConnectionStatus();

  const editingUsers = ref<
    Record<
      string,
      { peer: string; username: string; displayName: string; lockedAt: number }
    >
  >({});

  const myPeerId = realtime.peerId;
  const ownedLocks = ref<Record<string, number>>({});

  // A new connection starts without locks: claim ours again. When the
  // connection is lost, forget the others' locks to avoid stale indicators.
  watch(isConnected, (connected) => {
    if (!connected) {
      editingUsers.value = {};
      return;
    }
    Object.keys(ownedLocks.value).forEach((issueId) =>
      notifyEditing(Number(issueId), true),
    );
  });

  const unsubscribe = realtime.subscribe((message) => {
    if (message.type === "editing-status") {
      editingUsers.value = message.payload || {};
    }
  });

  function notifyEditing(issueId: number, isEditing: boolean) {
    if (!isConnected.value) return;

    // The server takes the user from the verified session
    if (isEditing) {
      realtime.send("lockIssue", {
        issueId,
      });
    } else {
      realtime.send("unlockIssue", {
        issueId,
      });
    }
  }

  function acquireLock(issueId: number) {
    const key = String(issueId);
    const count = ownedLocks.value[key] ?? 0;
    ownedLocks.value[key] = count + 1;
    if (count === 0) notifyEditing(issueId, true);
  }

  /**
   * De server laat een lock na 15 minuten verlopen. Roep dit aan bij elke
   * wijziging om hem te behouden; er gaat hoogstens één bericht per minuut uit.
   */
  const refreshLock = useThrottleFn(
    (issueId: number) => notifyEditing(issueId, true),
    60_000,
  );

  function releaseLock(issueId: number) {
    const key = String(issueId);
    const count = ownedLocks.value[key];
    if (count === undefined) return;

    if (count > 1) {
      ownedLocks.value[key] = count - 1;
      return;
    }

    ownedLocks.value = Object.fromEntries(
      Object.entries(ownedLocks.value).filter(([issueKey]) => issueKey !== key),
    );
    notifyEditing(issueId, false);
  }

  function isLocked(issueId: number) {
    const editingUser = editingUsers.value[issueId];
    // Show as locked if someone else is editing (different peer ID)
    if (editingUser !== undefined && editingUser.peer !== myPeerId.value) {
      return editingUser.displayName || editingUser.username;
    }
    return false;
  }

  function getEditAvailability(
    issueId: number | null | undefined,
  ): IssueEditAvailability {
    const isLockedByOther = issueId == null ? false : isLocked(issueId);
    return {
      isConnected: isConnected.value,
      isLockedByOther,
      canEdit: isConnected.value && !isLockedByOther,
    };
  }

  const locks = computed(() => {
    const locks: Record<string, string> = {};
    for (const id in editingUsers.value) {
      const user = editingUsers.value[id];
      // Show lock if someone else is editing (different peer ID)
      if (user && user.peer !== myPeerId.value) {
        locks[id] = user.displayName || user.username;
      }
    }
    return locks;
  });

  const isLockedByOther = computed(() => {
    if (!selectedId.value) return false;
    return isLocked(selectedId.value);
  });

  // Cleanup function
  function cleanup() {
    unsubscribe();
  }

  return {
    editingUsers,
    acquireLock,
    refreshLock,
    releaseLock,
    isLockedByOther,
    isLocked,
    getEditAvailability,
    locks,
    isConnected,
    cleanup,
  };
});
