// Bewerkingslocks op de websocketserver.
// Opzet: helpers/realtime.
import { describe, expect, it, vi } from "vitest";
import { admin } from "../helpers/server";
import { removePeer } from "../../server/realtime/peers";
import {
  context,
  setupRealtime,
  LOCK_IDLE_TIMEOUT_MS,
  LOCK_CHECK_INTERVAL_MS,
  LOCK_CLEANUP_DELAY_MS,
  peerA,
  peerB,
  asPeer,
  sendLockMessage,
  lockIssue,
  unlockIssue,
  lastMessage,
  lockOwnersSeenBy,
} from "../helpers/realtime";

vi.mock("../../server/utils/db", () => ({ getDb: () => context.db }));

setupRealtime();

describe("bewerkingslocks", () => {
  it("stuurt een nieuwe peer alleen zelf de huidige locks", () => {
    context.locks.initializeLockForPeer(asPeer(peerA));

    expect(lastMessage(peerA)).toEqual({ type: "editing-status", payload: {} });
    expect(peerB.send).not.toHaveBeenCalled();
  });

  it("neemt de naam van de lockhouder uit de geverifieerde sessie, niet uit het bericht", () => {
    sendLockMessage(peerA, {
      type: "lockIssue",
      payload: { issueId: 1, username: "forged" },
    });

    expect(lastMessage(peerA).payload[1]).toMatchObject({
      username: admin.username,
      displayName: admin.name,
      peer: "a",
    });
  });

  it("laat elke ingelogde gebruiker een nieuwe lock zien", () => {
    expect(lockIssue(peerA, 1)).toBe(true);

    expect(lockOwnersSeenBy(peerA)).toEqual({ 1: "a" });
    expect(lockOwnersSeenBy(peerB)).toEqual({ 1: "a" });
  });

  it("accepteert ook een issue-id buiten de payload (oud berichtformaat)", () => {
    expect(sendLockMessage(peerA, { type: "lockIssue", issueId: 1 })).toBe(
      true,
    );

    expect(lockOwnersSeenBy(peerA)).toEqual({ 1: "a" });
  });

  it("geeft een lock vrij als de houder het issue ontgrendelt", () => {
    lockIssue(peerA, 1);

    expect(unlockIssue(peerA, 1)).toBe(true);

    expect(lockOwnersSeenBy(peerB)).toEqual({});
  });

  it.each([{ type: "lockIssue" }, { type: "unlockIssue" }])(
    "weigert $type door een andere peer en stuurt die de bestaande lock",
    ({ type }) => {
      lockIssue(peerA, 1);

      expect(sendLockMessage(peerB, { type, payload: { issueId: 1 } })).toBe(
        false,
      );

      expect(lockOwnersSeenBy(peerB)).toEqual({ 1: "a" });
    },
  );

  it("weigert lockIssue van een bezoeker zonder geverifieerde gebruiker", () => {
    const message = { type: "lockIssue", payload: { issueId: 1 } };

    expect(
      context.locks.handleLockMessage(asPeer(peerA), message, undefined),
    ).toBe(false);
  });

  it("weigert een lockbericht zonder issue-id", () => {
    expect(sendLockMessage(peerB, { type: "lockIssue" })).toBe(false);
  });

  it("laat berichten van een ander onderwerp liggen voor een andere gateway", () => {
    expect(sendLockMessage(peerB, { type: "unknown" })).toBe(false);
  });

  it("geeft de locks van een peer vrij kort nadat de verbinding sluit", () => {
    lockIssue(peerB, 2);
    removePeer(asPeer(peerB));

    context.locks.cleanupLockForPeer(asPeer(peerB));
    vi.advanceTimersByTime(LOCK_CLEANUP_DELAY_MS);

    expect(lockOwnersSeenBy(peerA)).toEqual({});
  });

  it("laat een andere peer een lock overnemen die langer dan 15 minuten stil is", () => {
    lockIssue(peerA, 3);
    vi.advanceTimersByTime(LOCK_IDLE_TIMEOUT_MS + 1);

    expect(lockIssue(peerB, 3)).toBe(true);

    expect(lockOwnersSeenBy(peerB)).toEqual({ 3: "b" });
  });

  it("ruimt stille locks periodiek op en meldt dat aan iedereen", () => {
    lockIssue(peerA, 3);
    peerB.send.mockClear();

    // De controle die na de time-out valt, ruimt de lock op.
    vi.advanceTimersByTime(LOCK_IDLE_TIMEOUT_MS + LOCK_CHECK_INTERVAL_MS);

    expect(lastMessage(peerB)).toEqual({ type: "editing-status", payload: {} });
  });
});
