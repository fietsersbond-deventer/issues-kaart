// @vitest-environment jsdom
//
// De verbindingsstatus.
// Opzet: helpers/liveStores.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";
import { useConnectionStatus } from "../../app/composables/useConnectionStatus";
import {
  setupLiveStores,
  getSocket,
  loggedIn,
  snackbar,
  mountComposable,
  connect,
  disconnect,
  WARNING_DELAY_MS,
} from "../helpers/liveStores";

vi.mock("../../app/composables/useRealtime", () => ({
  useRealtime: () => getSocket(),
}));

setupLiveStores();

describe("verbindingsstatus", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  /** Mount twee componenten die de gedeelde verbindingsstatus gebruiken. */
  function mountTwoConsumers() {
    return [
      mountComposable(useConnectionStatus),
      mountComposable(useConnectionStatus),
    ];
  }

  it("is verbonden zodra de server de gebruiker kent", async () => {
    const { value } = mountComposable(useConnectionStatus);
    await connect();
    expect(value.isConnected.value).toBe(true);
  });

  it("waarschuwt niet als het verbinden na laden of inloggen kort duurt", async () => {
    mountComposable(useConnectionStatus);
    await vi.advanceTimersByTimeAsync(WARNING_DELAY_MS - 2000);
    await connect();
    await vi.advanceTimersByTimeAsync(WARNING_DELAY_MS + 2000);
    expect(snackbar.showPersistent).not.toHaveBeenCalled();
  });

  it("waarschuwt één keer, ook met meerdere gebruikers, als de verbinding wegblijft", async () => {
    const [first] = mountTwoConsumers();
    await connect();

    await disconnect();
    await vi.advanceTimersByTimeAsync(WARNING_DELAY_MS);

    expect(first!.value.isConnected.value).toBe(false);
    expect(snackbar.showPersistent).toHaveBeenCalledExactlyOnceWith(
      "Verbinding verbroken",
    );
  });

  it("verbergt de waarschuwing en meldt herstel als de verbinding terugkomt", async () => {
    mountComposable(useConnectionStatus);
    await vi.advanceTimersByTimeAsync(WARNING_DELAY_MS);

    await connect();

    expect(snackbar.hide).toHaveBeenCalledTimes(1);
    expect(snackbar.showMessage).toHaveBeenCalledWith("Verbinding hersteld");
  });

  it("verbergt de waarschuwing bij uitloggen, zonder herstel te melden", async () => {
    mountComposable(useConnectionStatus);
    await vi.advanceTimersByTimeAsync(WARNING_DELAY_MS);

    loggedIn.value = false;
    await nextTick();

    expect(snackbar.hide).toHaveBeenCalledTimes(1);
    expect(snackbar.showMessage).not.toHaveBeenCalled();
  });

  it("waarschuwt niet meer als geen component de status nog gebruikt", async () => {
    const consumers = mountTwoConsumers();
    await connect();
    consumers.forEach(({ wrapper }) => wrapper.unmount());

    await disconnect();
    await vi.advanceTimersByTimeAsync(WARNING_DELAY_MS);

    expect(snackbar.showPersistent).not.toHaveBeenCalled();
  });
});
