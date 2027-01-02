// De websocketroute /ws met alle gateways, zoals Nitro die bij het opstarten
// registreert.
//
// Echt: de route, de gateways (issues, reacties, categorieën en tags, locks,
// aanwezigheid) en de server-events. Mocks: de websocketverbindingen en de
// sessiecontrole. Een mock-peer heeft een naam, request-headers (host localhost)
// en vangt verstuurde berichten op in `send`. De sessiecookie is een mock:
// getUserSession leest het sessietoken uit de cookie-header, en
// findSessionUser accepteert standaard elk token en geeft `testUser` terug. De klok is gemockt, zodat de opruimtijd na
// het sluiten zonder wachten verstrijkt.
import type { DatabaseSync } from "node:sqlite";
import type { Peer } from "crossws";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { getEmitter } from "../../server/utils/getEmitter";
import { migratedDatabase } from "../helpers/server";

/** De database met tags; hieruit blijkt welke tags intern zijn. */
const context = vi.hoisted(() => ({}) as { db: DatabaseSync });
vi.mock("../../server/utils/db", () => ({ getDb: () => context.db }));

const findSessionUserMock = vi.hoisted(() => vi.fn());
vi.mock("../../server/utils/sessions", () => ({
  findSessionUser: findSessionUserMock,
}));

/** Zoals getUserSession van nuxt-auth-utils: het sessietoken uit de cookie. */
const getUserSessionMock = vi.fn(async (peer: Peer) => {
  const cookie = peer.request?.headers.get("cookie") ?? "";
  const token = /nuxt-auth-session=([^;]+)/.exec(cookie)?.[1];
  return token ? { secure: { sessionToken: token } } : {};
});

type Handlers = {
  open(peer: Peer): unknown;
  close(peer: Peer): unknown;
  message(peer: Peer, message: { toString(): string }): unknown;
  error(peer: Peer, error: Error): unknown;
};
let ws: Handlers;

// ---------------------------------------------------------------------------
// Testdata
// ---------------------------------------------------------------------------

const testUser = { id: 1, username: "test", name: "Test", role: "user" };

/** Na het sluiten wachten locks en aanwezigheid maximaal 1 s op herverbinding. */
const CLEANUP_DELAY_MS = 1000;

/** Server-events die naar iedereen gaan, met het websocketbericht dat ze worden. */
const publicEvents = [
  { event: "issue:created", type: "issue-created" },
  { event: "issue:modified", type: "issue-modified" },
  { event: "issue:deleted", type: "issue-deleted" },
  { event: "issues:imported", type: "issues-imported" },
  { event: "issues:deleted", type: "issues-deleted" },
  { event: "categories:changed", type: "categories-changed" },
  { event: "tags:changed", type: "tags-changed" },
];

/** Server-events over reacties: alleen voor ingelogde gebruikers. */
const commentEvents = [
  { event: "comment:created", type: "comment-created" },
  { event: "comment:modified", type: "comment-modified" },
  { event: "comment:deleted", type: "comment-deleted" },
];

// ---------------------------------------------------------------------------
// Hulpfuncties
// ---------------------------------------------------------------------------

type FakePeer = ReturnType<typeof fakePeer>;

/**
 * Een mock-peer. Standaard een ingelogde browser op localhost: met sessiecookie
 * "valid" en origin http://localhost. Geef een lege string mee om de cookie of
 * origin weg te laten.
 */
function fakePeer(
  id: string,
  { token = "valid", origin = "http://localhost" } = {},
) {
  const headers = new Headers({ host: "localhost" });
  if (origin) headers.set("origin", origin);
  if (token) headers.set("cookie", `other=1; nuxt-auth-session=${token}`);
  return {
    toString: () => id,
    send: vi.fn(),
    close: vi.fn(),
    request: { url: "http://localhost/ws", headers },
  };
}

const asPeer = (peer: FakePeer) => peer as unknown as Peer;

/** Opent een verbinding en vergeet de berichten die bij het openen kwamen. */
async function connect(peer: FakePeer) {
  await ws.open(asPeer(peer));
  peer.send.mockClear();
}

function sendMessage(peer: FakePeer, text: string) {
  ws.message(asPeer(peer), { toString: () => text });
}

function sendJson(peer: FakePeer, data: unknown) {
  sendMessage(peer, JSON.stringify(data));
}

/** De types van alle berichten die deze peer heeft ontvangen, op volgorde. */
function receivedTypes(peer: FakePeer) {
  return peer.send.mock.calls.map(([data]) => JSON.parse(data).type);
}

function lastMessage(peer: FakePeer) {
  return JSON.parse(peer.send.mock.calls.at(-1)![0]);
}

/** Het websocketbericht zoals de server het verstuurt. */
function wsMessage(type: string, payload: unknown) {
  return JSON.stringify({ type, payload });
}

beforeAll(async () => {
  vi.useFakeTimers();
  context.db = await migratedDatabase();
  context.db.exec(
    "INSERT INTO tags (tag, internal) VALUES ('bike', 0), ('import', 1)",
  );
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("defineWebSocketHandler", (handlers: Handlers) => handlers);
  vi.stubGlobal("getUserSession", getUserSessionMock);
  ws = (await import("../../server/routes/ws")).default as unknown as Handlers;
  // Nitro voert de realtime-plugin uit bij het opstarten.
  vi.stubGlobal("defineNitroPlugin", (plugin: () => void) => plugin);
  const plugin = (await import("../../server/plugins/realtime"))
    .default as unknown as () => void;
  plugin();
});

beforeEach(() => {
  findSessionUserMock.mockReset().mockReturnValue(testUser);
  getUserSessionMock.mockClear();
});

afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  getEmitter().removeAllListeners();
  context.db.close();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("verbinding openen", () => {
  it("controleert het sessietoken uit de cookie", async () => {
    const peer = fakePeer("user");

    await ws.open(asPeer(peer));

    expect(findSessionUserMock).toHaveBeenLastCalledWith("valid");
    ws.close(asPeer(peer));
  });

  it("stuurt een ingelogde gebruiker eerst het peer-id en daarna de stand van locks en online gebruikers", async () => {
    const peer = fakePeer("user");

    await ws.open(asPeer(peer));

    // De volgorde van de standen hangt af van de volgorde van de gateways.
    expect(receivedTypes(peer)[0]).toBe("peer-connected");
    expect(receivedTypes(peer).toSorted()).toEqual([
      "editing-status",
      "online-users",
      "peer-connected",
    ]);
    ws.close(asPeer(peer));
  });

  it("accepteert een client zonder origin (geen browser) als ingelogde gebruiker", async () => {
    const peer = fakePeer("cli", { origin: "" });

    await ws.open(asPeer(peer));

    expect(receivedTypes(peer)).toContain("peer-connected");
    ws.close(asPeer(peer));
  });

  // Een bezoeker blijft verbonden en krijgt openbare berichten, maar is niet
  // ingelogd: hij krijgt geen peer-id en zijn lock-requests worden geweigerd.
  it.each([
    { visitor: "zonder cookie", options: { token: "" } },
    {
      visitor: "van een andere site",
      options: { origin: "https://evil.test" },
    },
    { visitor: "met een ongeldige origin", options: { origin: "not a url" } },
  ])("behandelt een bezoeker $visitor als anoniem", async ({ options }) => {
    const visitor = fakePeer("visitor", options);

    await ws.open(asPeer(visitor));
    sendJson(visitor, { type: "lockIssue", payload: { issueId: 1 } });

    expect(visitor.close).not.toHaveBeenCalled();
    expect(visitor.send).not.toHaveBeenCalled();
    // De sessie wordt dan niet eens gecontroleerd.
    expect(findSessionUserMock).not.toHaveBeenCalled();
    ws.close(asPeer(visitor));
  });

  it("behandelt een bezoeker met een ingetrokken sessie als anoniem", async () => {
    findSessionUserMock.mockReturnValueOnce(undefined);
    const visitor = fakePeer("expired");

    await ws.open(asPeer(visitor));
    sendJson(visitor, { type: "lockIssue", payload: { issueId: 1 } });

    expect(visitor.close).not.toHaveBeenCalled();
    expect(visitor.send).not.toHaveBeenCalled();
    ws.close(asPeer(visitor));
  });

  it("negeert een peer die sloot terwijl zijn sessie werd gecontroleerd", async () => {
    let finishVerification: (session: object) => void = () => {};
    getUserSessionMock.mockReturnValueOnce(
      new Promise((resolve) => (finishVerification = resolve)),
    );
    const peer = fakePeer("gone");

    const opening = ws.open(asPeer(peer));
    ws.close(asPeer(peer));
    finishVerification({ secure: { sessionToken: "valid" } });
    await opening;
    getEmitter().emit("issue:created", { id: 3, tags: [] });

    expect(peer.send).not.toHaveBeenCalled();
  });
});

describe("berichten van de client", () => {
  it("neemt bij een lock de gebruiker uit de cookie, niet uit het bericht", async () => {
    const peer = fakePeer("authorized");
    await connect(peer);

    sendJson(peer, {
      type: "lockIssue",
      payload: { issueId: 1, username: "forged" },
    });

    expect(lastMessage(peer).payload[1]).toMatchObject({
      username: testUser.username,
      peer: "authorized",
    });
    sendJson(peer, { type: "unlockIssue", payload: { issueId: 1 } });
    ws.close(asPeer(peer));
  });

  it.each([
    {
      message: "een onbekend berichttype",
      text: JSON.stringify({ type: "unknown" }),
    },
    { message: "een bericht dat geen JSON is", text: "not JSON" },
  ])("negeert $message", async ({ text }) => {
    const peer = fakePeer("user");
    await connect(peer);

    sendMessage(peer, text);

    expect(peer.send).not.toHaveBeenCalled();
    expect(peer.close).not.toHaveBeenCalled();
    ws.close(asPeer(peer));
  });

  it("houdt de verbinding open bij een socketfout", async () => {
    const peer = fakePeer("user");
    await connect(peer);

    ws.error(asPeer(peer), new Error("socket"));

    expect(peer.close).not.toHaveBeenCalled();
    ws.close(asPeer(peer));
  });
});

describe("openbare meldingen", () => {
  const user = fakePeer("user");
  const visitor = fakePeer("visitor", { token: "" });

  beforeAll(async () => {
    await ws.open(asPeer(user));
    await ws.open(asPeer(visitor));
  });

  afterAll(() => {
    ws.close(asPeer(user));
    ws.close(asPeer(visitor));
  });

  it.each(publicEvents)(
    "stuurt $event als $type naar ingelogde gebruikers en bezoekers",
    ({ event, type }) => {
      const payload = event.endsWith(":changed")
        ? {}
        : { id: 1, title: "Issue", ids: [1], tags: ["bike"] };

      getEmitter().emit(event, payload);

      expect(user.send).toHaveBeenLastCalledWith(wsMessage(type, payload));
      expect(visitor.send).toHaveBeenLastCalledWith(wsMessage(type, payload));
    },
  );

  it.each(["issue:created", "issue:modified"])(
    "laat interne tags bij $0 weg voor bezoekers, niet voor ingelogde gebruikers",
    (event) => {
      getEmitter().emit(event, { id: 1, tags: ["bike", "import"] });

      expect(lastMessage(user).payload.tags).toEqual(["bike", "import"]);
      expect(lastMessage(visitor).payload.tags).toEqual(["bike"]);
    },
  );
});

describe("meldingen over reacties", () => {
  const user = fakePeer("user");
  const visitor = fakePeer("visitor", { token: "" });

  beforeAll(async () => {
    await ws.open(asPeer(user));
    await ws.open(asPeer(visitor));
  });

  afterAll(() => {
    ws.close(asPeer(user));
    ws.close(asPeer(visitor));
  });

  beforeEach(() => {
    user.send.mockClear();
    visitor.send.mockClear();
  });

  it.each(commentEvents)(
    "stuurt $event als $type alleen naar ingelogde gebruikers",
    ({ event, type }) => {
      const payload = { id: 10, issue_id: 1, body: "Comment" };

      getEmitter().emit(event, payload);

      expect(user.send).toHaveBeenCalledWith(wsMessage(type, payload));
      expect(visitor.send).not.toHaveBeenCalled();
    },
  );
});

describe("verbinding sluiten", () => {
  it.each([
    { kind: "openbare melding", event: "issue:created" },
    { kind: "melding over een reactie", event: "comment:created" },
  ])("stuurt een gesloten peer geen $kind meer", async ({ event }) => {
    const closed = fakePeer("closed");
    const stillOpen = fakePeer("open");
    await connect(closed);
    await connect(stillOpen);

    ws.close(asPeer(closed));
    vi.advanceTimersByTime(CLEANUP_DELAY_MS);
    closed.send.mockClear();
    getEmitter().emit(event, { id: 2, issue_id: 1, tags: [] });

    expect(closed.send).not.toHaveBeenCalled();
    expect(stillOpen.send).toHaveBeenCalled();
    ws.close(asPeer(stillOpen));
  });

  it("meldt de andere ingelogde gebruikers dat de gebruiker offline is", async () => {
    const leaving = fakePeer("leaving");
    const staying = fakePeer("staying");
    await connect(leaving);
    await connect(staying);

    ws.close(asPeer(leaving));
    vi.advanceTimersByTime(CLEANUP_DELAY_MS);

    expect(lastMessage(staying).type).toBe("online-users");
    expect(
      lastMessage(staying).payload.map(
        (user: { peerId: string }) => user.peerId,
      ),
    ).not.toContain("leaving");
    ws.close(asPeer(staying));
    vi.advanceTimersByTime(CLEANUP_DELAY_MS);
  });
});
