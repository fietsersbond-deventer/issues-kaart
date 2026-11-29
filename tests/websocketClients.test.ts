// @vitest-environment jsdom
//
// useRealtime: de ene gedeelde websocketverbinding van de app.
//
// Echt: de composable zelf en Vue-reactiviteit. Nep: useWebSocket van VueUse.
// De nep geeft een socket terug met een status-ref (begint op "CLOSED") en
// spionnen voor send/open/close. Berichten van de server worden nagebootst door
// de callbacks aan te roepen die useRealtime aan useWebSocket meegaf.
// useAuth levert een token-ref (begint op null); de pagina draait op
// https://example.test.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, nextTick, ref } from "vue";
import { vueGlobals } from "./helpers/vue";

const useWebSocketMock = vi.hoisted(() => vi.fn());
vi.mock("@vueuse/core", async (original) => ({
  ...(await original<typeof import("@vueuse/core")>()),
  useWebSocket: useWebSocketMock,
}));

// ---------------------------------------------------------------------------
// Testdata
// ---------------------------------------------------------------------------

const peerConnected = { type: "peer-connected", payload: "peer-1" };
const issueDeleted = { type: "issue-deleted", payload: { id: 1 } };

// ---------------------------------------------------------------------------
// Mounten en hulpfuncties
// ---------------------------------------------------------------------------

let scope: ReturnType<typeof effectScope>;
let socket: {
  status: ReturnType<typeof ref<string>>;
  send: ReturnType<typeof vi.fn>;
  open: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
};
let token: ReturnType<typeof ref<string | null>>;

beforeEach(() => {
  // Elke test begint met een nieuwe gedeelde verbinding.
  vi.resetModules();
  vueGlobals();
  scope = effectScope();
  socket = {
    status: ref("CLOSED"),
    send: vi.fn(),
    open: vi.fn(),
    close: vi.fn(),
  };
  useWebSocketMock.mockReset().mockReturnValue(socket);
  token = ref<string | null>(null);
  vi.stubGlobal("useAuth", () => ({ token }));
  vi.stubGlobal("useRequestURL", () => new URL("https://example.test/lijst"));
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  scope.stop();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Roept useRealtime aan, zoals een component of store dat zou doen. */
async function useRealtimeInScope() {
  const { useRealtime } = await import("../app/composables/useRealtime");
  return scope.run(useRealtime)!;
}

/** De url en opties waarmee useWebSocket bij de n-de verbinding werd aangeroepen. */
function connection(index = 0) {
  const [url, options] = useWebSocketMock.mock.calls[index]!;
  return { url, options };
}

/** Laat de server een bericht sturen over de n-de verbinding. */
function receive(message: unknown, index = 0) {
  const data = typeof message === "string" ? message : JSON.stringify(message);
  connection(index).options.onMessage(null, { data });
}

/** Laat de nep-socket naar een andere status gaan en wacht op de watchers. */
async function setSocketStatus(status: string) {
  socket.status.value = status;
  await nextTick();
}

async function setToken(value: string | null) {
  token.value = value;
  await nextTick();
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("gedeelde verbinding", () => {
  it("opent één verbinding voor alle gebruikers van useRealtime", async () => {
    await useRealtimeInScope();
    await useRealtimeInScope();

    expect(useWebSocketMock).toHaveBeenCalledTimes(1);
  });

  it("verbindt met /ws op dezelfde host, via wss op een https-pagina", async () => {
    await useRealtimeInScope();

    expect(connection().url).toBe("wss://example.test/ws");
  });

  it("bouwt de verbinding op zonder window te gebruiken", async () => {
    vi.stubGlobal("window", undefined);

    const realtime = await useRealtimeInScope();

    expect(realtime.status.value).toBe("CLOSED");
  });

  it("opent een nieuwe verbinding nadat de vorige is opgeruimd", async () => {
    await useRealtimeInScope();
    scope.stop();
    scope = effectScope();

    await useRealtimeInScope();

    expect(useWebSocketMock).toHaveBeenCalledTimes(2);
  });

  it("geeft abonnees van een opgeruimde verbinding geen berichten van de nieuwe", async () => {
    const first = await useRealtimeInScope();
    const oldListener = vi.fn();
    first.subscribe(oldListener);
    scope.stop();
    scope = effectScope();
    const second = await useRealtimeInScope();

    receive({ type: "peer-connected", payload: "new-peer" }, 1);

    expect(oldListener).not.toHaveBeenCalled();
    expect(second.peerId.value).toBe("new-peer");
  });
});

describe("berichten ontvangen", () => {
  it("bezorgt elk bericht één keer bij elke abonnee", async () => {
    const first = await useRealtimeInScope();
    const second = await useRealtimeInScope();
    const listenerA = vi.fn();
    const listenerB = vi.fn();
    first.subscribe(listenerA);
    second.subscribe(listenerB);

    receive(issueDeleted);

    expect(listenerA).toHaveBeenCalledExactlyOnceWith(issueDeleted);
    expect(listenerB).toHaveBeenCalledExactlyOnceWith(issueDeleted);
  });

  it("bezorgt geen berichten meer na afmelden", async () => {
    const realtime = await useRealtimeInScope();
    const listener = vi.fn();
    const unsubscribe = realtime.subscribe(listener);

    unsubscribe();
    receive(issueDeleted);

    expect(listener).not.toHaveBeenCalled();
  });

  it("slaat een bericht dat geen JSON is over", async () => {
    const realtime = await useRealtimeInScope();
    const listener = vi.fn();
    realtime.subscribe(listener);

    receive("malformed");

    expect(listener).not.toHaveBeenCalled();
  });

  it("geeft een late abonnee de laatste stand van peer en online gebruikers, maar geen gebeurtenissen", async () => {
    const realtime = await useRealtimeInScope();
    await setSocketStatus("OPEN");
    const onlineUsers = {
      type: "online-users",
      payload: [{ peerId: "peer-1" }],
    };
    receive(peerConnected);
    receive({ type: "online-users", payload: [] });
    receive(onlineUsers);
    receive(issueDeleted);

    const lateListener = vi.fn();
    realtime.subscribe(lateListener);

    expect(lateListener.mock.calls).toEqual([[peerConnected], [onlineUsers]]);
  });

  it("vergeet de laatste stand zodra de verbinding wegvalt", async () => {
    const realtime = await useRealtimeInScope();
    await setSocketStatus("OPEN");
    receive(peerConnected);

    await setSocketStatus("CONNECTING");
    const lateListener = vi.fn();
    realtime.subscribe(lateListener);

    expect(lateListener).not.toHaveBeenCalled();
  });
});

describe("peer-id", () => {
  it("is leeg zolang de server de gebruiker niet kent", async () => {
    const realtime = await useRealtimeInScope();
    await setSocketStatus("OPEN");

    expect(realtime.peerId.value).toBeNull();
  });

  it("neemt het peer-id over uit het peer-connected-bericht", async () => {
    const realtime = await useRealtimeInScope();
    await setSocketStatus("OPEN");

    receive(peerConnected);

    expect(realtime.peerId.value).toBe("peer-1");
  });

  it("wordt leeg zodra de verbinding wegvalt", async () => {
    const realtime = await useRealtimeInScope();
    await setSocketStatus("OPEN");
    receive(peerConnected);

    await setSocketStatus("CONNECTING");

    expect(realtime.peerId.value).toBeNull();
  });
});

describe("berichten versturen", () => {
  it("verstuurt een getypeerd bericht als JSON met type en payload", async () => {
    const realtime = await useRealtimeInScope();

    realtime.send("lockIssue", { issueId: 3 });

    // false: niet in de wachtrij zetten als de verbinding dicht is.
    expect(socket.send).toHaveBeenCalledWith(
      JSON.stringify({ type: "lockIssue", payload: { issueId: 3 } }),
      false,
    );
  });
});

describe("opnieuw verbinden", () => {
  it("roept de herverbindingshandlers niet aan bij de eerste verbinding", async () => {
    const realtime = await useRealtimeInScope();
    const handler = vi.fn();
    realtime.onReconnect(handler);

    connection().options.onConnected();

    expect(handler).not.toHaveBeenCalled();
  });

  it("roept de herverbindingshandlers aan bij elke volgende verbinding", async () => {
    const realtime = await useRealtimeInScope();
    const handler = vi.fn();
    realtime.onReconnect(handler);

    connection().options.onConnected();
    connection().options.onConnected();
    connection().options.onConnected();

    expect(handler).toHaveBeenCalledTimes(2);
  });

  it("roept een afgemelde herverbindingshandler niet meer aan", async () => {
    const realtime = await useRealtimeInScope();
    const handler = vi.fn();
    const stop = realtime.onReconnect(handler);
    connection().options.onConnected();

    stop();
    connection().options.onConnected();

    expect(handler).not.toHaveBeenCalled();
  });

  it("verbindt pas opnieuw als het token verandert", async () => {
    await useRealtimeInScope();

    expect(socket.open).not.toHaveBeenCalled();
  });

  // De server leest de gebruiker uit de auth-cookie bij het openen van de
  // verbinding, dus elke tokenwijziging vraagt om een nieuwe verbinding.
  it.each([
    { change: "inloggen", from: null, to: "Bearer login" },
    {
      change: "token vernieuwen",
      from: "Bearer login",
      to: "Bearer refreshed",
    },
    { change: "uitloggen", from: "Bearer refreshed", to: null },
  ])("verbindt opnieuw na $change", async ({ from, to }) => {
    token.value = from;
    await useRealtimeInScope();

    await setToken(to);

    expect(socket.open).toHaveBeenCalledTimes(1);
  });
});
