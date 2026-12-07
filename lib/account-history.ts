import type { PlannerState } from "./calc";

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
