import { createSharedComposable, useTimeoutFn } from "@vueuse/core";
import { useRealtime } from "./useRealtime";

const WARNING_DELAY_MS = 3000;

/**
 * Whether the server knows the logged-in user on the realtime connection,
 * which editing needs. Warns once when that stays lost for a few seconds;
 * short reconnects, such as right after login, go unnoticed.
 */
export const useConnectionStatus = createSharedComposable(() => {
  const { peerId } = useRealtime();
  const { status: authStatus } = useAuth();
  const { showPersistent, hide, showMessage } = useSnackbar();

  const isConnected = computed(() => peerId.value !== null);
  const isLost = computed(
    () => authStatus.value === "authenticated" && !isConnected.value,
  );

  let warningShown = false;
  const warning = useTimeoutFn(
    () => {
      showPersistent("Verbinding verbroken");
      warningShown = true;
    },
    WARNING_DELAY_MS,
    { immediate: false },
  );

  if (import.meta.client) {
    watch(
      isLost,
      (lost) => {
        if (lost) {
          warning.start();
          return;
        }
        warning.stop();
        if (!warningShown) return;
        hide();
        warningShown = false;
        if (isConnected.value) showMessage("Verbinding hersteld");
      },
      { immediate: true },
    );
  }

  return { isConnected };
});
