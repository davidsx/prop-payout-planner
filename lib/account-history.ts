import type { PlannerState } from "./calc";

/** Keep evaluation logs separate from a funded account, even on the same day. */
export function startFundedAccount(
  state: PlannerState,
  accountId: string,
  startDate: string,
  fundedId: string,
  archivedAt: number = Date.now(),
): PlannerState {
  const index = state.accounts.findIndex((account) => account.id === accountId);
  const evaluation = state.accounts[index];
  if (
    !evaluation || evaluation.archived || evaluation.eval.target <= 0 ||
    state.accounts.some((account) => account.id === fundedId) ||
    state.deletedAccountIds?.includes(fundedId)
  ) return state;

  const passed = {
    ...evaluation,
    archived: true,
    archivedAt,
    archivedReason: "passed" as const,
  };
  const funded = {
    ...evaluation,
    id: fundedId,
    startDate,
    archived: false,
    archivedAt: undefined,
    archivedReason: undefined,
    eval: { target: 0, days: 0 },
    first: { ...evaluation.first },
    remaining: { ...evaluation.remaining },
  };

  return {
    ...state,
    accounts: [
      ...state.accounts.slice(0, index),
      passed,
      funded,
      ...state.accounts.slice(index + 1),
    ],
  };
}

/** Remove only the specified accounts and their logs, including on stale saves. */
export function pruneDeletedAccounts(
  state: PlannerState,
  deletedAccountIds: readonly string[] = [],
): PlannerState {
  const deleted = new Set([...(state.deletedAccountIds || []), ...deletedAccountIds]);
  if (deleted.size === 0) return state;

  const keepDayLog = ([key]: [string, unknown]) =>
    !deleted.has(key.slice(key.lastIndexOf("|") + 1));
  const keepPayoutLog = ([key]: [string, unknown]) =>
    !deleted.has(key.slice(0, key.lastIndexOf("#")));

  return {
    ...state,
    deletedAccountIds: [...deleted],
    accounts: state.accounts.filter((account) => !deleted.has(account.id)),
    ...(state.actuals && { actuals: Object.fromEntries(Object.entries(state.actuals).filter(keepDayLog)) }),
    ...(state.rests && { rests: Object.fromEntries(Object.entries(state.rests).filter(keepDayLog)) }),
    ...(state.payoutActuals && {
      payoutActuals: Object.fromEntries(Object.entries(state.payoutActuals).filter(keepPayoutLog)),
    }),
  };
}
