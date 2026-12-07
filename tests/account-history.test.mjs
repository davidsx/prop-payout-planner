import assert from "node:assert/strict";
import test from "node:test";
import { pruneDeletedAccounts } from "../lib/account-history.ts";

const makeState = () => ({
  name: "Test plan",
  startDate: "2026-12-01",
  tradingDayMode: "weekdays",
  accounts: [
    { id: "old", archived: true },
    { id: "active", startDate: "2026-12-01" },
    { id: "incoming", startDate: "2026-12-15" },
    { id: "old-copy" },
  ],
  actuals: {
    "2026-12-01|old": -100,
    "2026-12-01|active": 0,
    "2026-12-15|incoming": 75,
    "2026-12-01|old-copy": 50,
  },
  rests: { "2026-12-02|old": true, "2026-12-02|active": true },
  payoutActuals: { "old#1": 200, "active#1": 0, "old-copy#1": 100 },
  holidays: { "2026-12-25": true },
});

test("preserves the plan when no accounts have been permanently deleted", () => {
  const state = makeState();
  assert.equal(pruneDeletedAccounts(state), state);
});

test("removes exact account IDs and their logs while preserving active and incoming data", () => {
  const state = makeState();
  const before = structuredClone(state);
  const cleaned = pruneDeletedAccounts(state, ["old"]);
  assert.deepEqual(cleaned, {
    ...before,
    deletedAccountIds: ["old"],
    accounts: before.accounts.slice(1),
    actuals: {
      "2026-12-01|active": 0,
      "2026-12-15|incoming": 75,
      "2026-12-01|old-copy": 50,
    },
    rests: { "2026-12-02|active": true },
    payoutActuals: { "active#1": 0, "old-copy#1": 100 },
  });
  assert.deepEqual(state, before, "cleanup must not mutate the source plan");
});

test("reapplies server deletion IDs to a stale save even if the old account is active", () => {
  const stale = makeState();
  stale.accounts[0].archived = false;
  const cleaned = pruneDeletedAccounts(stale, ["old"]);
  assert.equal(cleaned.accounts.some(account => account.id === "old"), false);
  assert.equal("2026-12-01|old" in cleaned.actuals, false);
  assert.equal("old#1" in cleaned.payoutActuals, false);
});

test("combines existing and server deletion IDs without duplicates", () => {
  const state = { ...makeState(), deletedAccountIds: ["previous", "old"] };
  const cleaned = pruneDeletedAccounts(state, ["old", "remote"]);
  assert.deepEqual(cleaned.deletedAccountIds, ["previous", "old", "remote"]);
  assert.deepEqual(pruneDeletedAccounts(cleaned), cleaned);
});

test("keeps future account history and leaves absent log collections absent", () => {
  const state = {
    startDate: "2026-12-01",
    tradingDayMode: "weekdays",
    deletedAccountIds: ["old"],
    accounts: [
      { id: "old", archived: true },
      { id: "later-reset", archived: true, archivedReason: "reset" },
      { id: "later-breach", archived: true, archivedReason: "breached" },
      { id: "later-merge", archived: true, archivedReason: "merged" },
    ],
  };
  const cleaned = pruneDeletedAccounts(state);
  assert.deepEqual(cleaned.accounts, state.accounts.slice(1));
  assert.equal("actuals" in cleaned, false);
  assert.equal("rests" in cleaned, false);
  assert.equal("payoutActuals" in cleaned, false);
});
