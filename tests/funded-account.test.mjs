import assert from "node:assert/strict";
import test from "node:test";
import { startFundedAccount } from "../lib/account-history.ts";
import { buildLiveSchedule, buildSchedule, hitKey, liveProjection, payoutKey } from "../lib/calc.ts";

const today = "2026-12-10";
const makeState = () => ({
  startDate: "2026-12-08",
  tradingDayMode: "weekdays",
  accounts: [{
    id: "evaluation",
    firm: "Test firm",
    size: "50k",
    count: 3,
    cycles: 2,
    payout: 2000,
    rate: 0.9,
    minDay: 200,
    eval: { target: 1500, days: 3 },
    first: { target: 4000, days: 10 },
    remaining: { target: 2000, days: 10 },
  }],
  actuals: {
    "2026-12-08|evaluation": 500,
    "2026-12-09|evaluation": 500,
    "2026-12-10|evaluation": 700,
  },
  rests: {},
  payoutActuals: { "evaluation#1": 1234 },
});
const activePlan = (state) => ({
  ...state,
  accounts: state.accounts.filter((account) => !account.archived),
});

test("starting funded preserves evaluation history and opens an independent account today", () => {
  const state = makeState();
  const before = structuredClone(state);
  const next = startFundedAccount(state, "evaluation", today, "funded", 123);
  const [passed, funded] = next.accounts;

  assert.deepEqual(passed, {
    ...before.accounts[0], archived: true, archivedAt: 123, archivedReason: "passed",
  });
  assert.deepEqual(funded, {
    ...before.accounts[0],
    id: "funded", startDate: today, archived: false,
    archivedAt: undefined, archivedReason: undefined,
    eval: { target: 0, days: 0 },
  });
  assert.deepEqual(next.actuals, before.actuals);
  assert.deepEqual(next.rests, before.rests);
  assert.deepEqual(next.payoutActuals, before.payoutActuals);
  assert.equal(next.actuals[hitKey(today, "funded")], undefined);
  assert.equal(next.rests[hitKey(today, "funded")], undefined);
  assert.equal(next.payoutActuals[payoutKey("funded", 1)], undefined);
  assert.notEqual(funded.first, state.accounts[0].first);
  assert.notEqual(funded.remaining, state.accounts[0].remaining);
  assert.deepEqual(state, before, "funding must not mutate the evaluation or its logs");
});

test("the same-day funded session is tradable in both live and fixed schedules", () => {
  const state = activePlan(startFundedAccount(makeState(), "evaluation", today, "funded"));
  for (const schedule of [
    buildSchedule(state),
    buildLiveSchedule(state, state.actuals, state.rests),
  ]) {
    assert.equal(schedule.days[0].iso, today);
    const entries = schedule.byIso.get(today).entries;
    assert.equal(entries.length, 1);
    assert.equal(entries[0].accountId, "funded");
    assert.equal(entries[0].phase, "first");
    assert.equal(entries[0].perAccountTarget, 400);
    assert.equal(entries[0].dailyTarget, 1200);
    assert.equal(entries[0].rest, undefined);
    assert.equal(schedule.grandTakeHome, 10800);
  }

  const [live] = liveProjection(state, state.actuals, today, state.rests);
  assert.equal(live.started, true);
  assert.equal(live.phaseKey, "first");
  assert.equal(live.earnedInPhase, 0, "evaluation profit must not carry into funded profit");
  assert.equal(live.payoutNo, 1);
  assert.equal(live.dayInCycle, 1);
});

test("funded P&L accepts profit, zero, and loss independently of evaluation P&L", () => {
  const funded = activePlan(startFundedAccount(makeState(), "evaluation", today, "funded"));
  for (const amount of [450, 0, -125]) {
    const actuals = { ...funded.actuals, [hitKey(today, "funded")]: amount };
    const state = { ...funded, actuals };
    const [live] = liveProjection(state, actuals, today, state.rests);
    assert.equal(live.earnedInPhase, amount);
    assert.equal(live.remaining, 4000 - amount);
    assert.equal(actuals[hitKey(today, "evaluation")], 700);
    const schedule = buildLiveSchedule(state, actuals, state.rests);
    const [tomorrow] = liveProjection(state, actuals, "2026-12-11", state.rests);
    assert.equal(tomorrow.earnedInPhase, amount);
    assert.equal(schedule.byIso.get(today).entries[0].phase, "first");
  }
});

test("repeated funding and funding an already funded account do not create duplicates", () => {
  const state = startFundedAccount(makeState(), "evaluation", today, "funded");
  for (const id of ["evaluation", "funded", "missing"]) {
    assert.equal(startFundedAccount(state, id, today, "another-funded"), state);
  }
});

test("an evaluation rest day does not block the new funded session", () => {
  const state = makeState();
  delete state.actuals[hitKey(today, "evaluation")];
  state.rests[hitKey(today, "evaluation")] = true;
  const next = activePlan(startFundedAccount(state, "evaluation", today, "funded"));
  const schedule = buildLiveSchedule(next, next.actuals, next.rests);
  assert.equal(next.rests[hitKey(today, "evaluation")], true);
  assert.equal(schedule.byIso.get(today).entries[0].rest, undefined);
  assert.equal(schedule.byIso.get(today).entries[0].phase, "first");
});

test("funding cannot reuse an existing or permanently deleted account ID", () => {
  const state = { ...makeState(), deletedAccountIds: ["deleted"] };
  for (const id of ["evaluation", "deleted"]) {
    assert.equal(startFundedAccount(state, "evaluation", today, id), state);
  }
});
