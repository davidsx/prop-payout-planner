"use client";

import { CSSProperties, useEffect, useRef, useState } from "react";
import {
  Account,
  ARCHIVE_REASON_LABEL,
  Currency,
  DEFAULT_CYCLES,
  accountTakeHome,
  accountTotalDays,
  cyclesOf,
  dailyBaseHit,
  moneyIn,
  newId,
  payoutTakeHome,
} from "@/lib/calc";

function parseNum(v: string): number {
  const n = Number(v.replace(/[^0-9.\-]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

/**
 * A numeric input you can clear and retype freely. While focused it holds
 * whatever you type (including empty); it commits the parsed number as you go
 * and normalizes the display on blur, so clearing no longer snaps to 0/1.
 */
function NumField({
  value,
  onCommit,
  className,
  style,
}: {
  value: number;
  onCommit: (n: number) => void;
  className?: string;
  style?: CSSProperties;
}) {
  const [text, setText] = useState(() => String(value));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(String(value));
  }, [value]);
  return (
    <input
      className={className}
      style={style}
      inputMode="decimal"
      value={text}
      onFocus={() => {
        focused.current = true;
      }}
      onChange={(e) => {
        const t = e.target.value;
        setText(t);
        if (t.trim() !== "") onCommit(parseNum(t));
      }}
      onBlur={(e) => {
        focused.current = false;
        setText(e.target.value.trim() === "" ? String(value) : String(parseNum(e.target.value)));
      }}
    />
  );
}

interface Props {
  accounts: Account[];
  onChange: (next: Account[]) => void;
  globalStart: string;
  /** Today (ISO) — the start date given to a reset account's fresh copy. */
  todayISO: string;
  /** Merge the given account ids into one; returns an error message or null. */
  onMerge?: (ids: string[]) => string | null;
  /** When true, the table is read-only (inputs and buttons are non-interactive). */
  locked?: boolean;
}

export default function AccountEditor({
  accounts,
  onChange,
  globalStart,
  todayISO,
  onMerge,
  locked = false,
}: Props) {
  const update = (id: string, mutate: (a: Account) => Account) =>
    onChange(accounts.map((a) => (a.id === id ? mutate({ ...a }) : a)));

  // Take-home columns can be shown in USD or HKD (click a header to toggle).
  const [ccy, setCcy] = useState<Currency>("USD");
  const toggleCcy = () => setCcy((c) => (c === "USD" ? "HKD" : "USD"));
  // Account history is collapsible.
  const [archOpen, setArchOpen] = useState(true);

  // Multi-select for merging.
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [mergeError, setMergeError] = useState<string | null>(null);
  const toggleSel = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const live = accounts.filter((a) => !a.archived);
  const archived = accounts.filter((a) => a.archived);
  const selectedLive = live.filter((a) => selected.has(a.id));

  const doMerge = () => {
    if (!onMerge) return;
    const err = onMerge(selectedLive.map((a) => a.id));
    if (err) setMergeError(err);
    else {
      setMergeError(null);
      setSelected(new Set());
    }
  };

  const addRow = () =>
    onChange([
      ...accounts,
      {
        id: newId(),
        firm: "New firm",
        size: "50k",
        count: 1,
        cycles: DEFAULT_CYCLES,
        payout: 2000,
        rate: 0.9,
        minDay: 200,
        eval: { target: 3000, days: 5 },
        first: { target: 4000, days: 10 },
        remaining: { target: 2000, days: 10 },
      },
    ]);

  const remove = (id: string) => onChange(accounts.filter((a) => a.id !== id));

  // Duplicate a row (fresh id, deep-copied phases) right after the original.
  const duplicate = (id: string) => {
    const idx = accounts.findIndex((a) => a.id === id);
    if (idx < 0) return;
    const a = accounts[idx];
    const copy: Account = {
      ...a,
      id: newId(),
      eval: { ...a.eval },
      first: { ...a.first },
      remaining: { ...a.remaining },
    };
    onChange([...accounts.slice(0, idx + 1), copy, ...accounts.slice(idx + 1)]);
  };

  // Reset: keep the old attempt as Reset and start the same config fresh today.
  const reset = (id: string) => {
    const idx = accounts.findIndex((a) => a.id === id);
    if (idx < 0) return;
    const a = accounts[idx];
    if (a.archived) return;
    const archivedRow: Account = {
      ...a, archived: true, archivedAt: Date.now(), archivedReason: "reset",
    };
    const fresh: Account = {
      ...a,
      id: newId(),
      startDate: todayISO,
      archived: false,
      archivedAt: undefined,
      archivedReason: undefined,
      eval: { ...a.eval },
      first: { ...a.first },
      remaining: { ...a.remaining },
    };
    onChange([...accounts.slice(0, idx), archivedRow, fresh, ...accounts.slice(idx + 1)]);
  };

  // A breached account keeps its history without creating a replacement.
  const breach = (id: string) =>
    onChange(
      accounts.map((a) =>
        a.id === id && !a.archived
          ? { ...a, archived: true, archivedAt: Date.now(), archivedReason: "breached" }
          : a,
      ),
    );

  const restore = (id: string) =>
    onChange(
      accounts.map((a) =>
        a.id === id
          ? { ...a, archived: false, archivedAt: undefined, archivedReason: undefined }
          : a,
      ),
    );

  const fmtDate = (ms?: number) =>
    ms ? new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "";

  const grandPerPayout = live.reduce((s, a) => s + payoutTakeHome(a), 0);
  const grandTotal = live.reduce((s, a) => s + accountTakeHome(a), 0);

  return (
    <>
    <div className="table-scroll">
      {/* `inert` on the body/footer makes every input/button inside
          non-interactive while locked, but keeps the values readable, the
          container scrollable, and the header currency toggle usable. */}
      <table className="editor">
        <thead>
          <tr className="groups">
            <th className="text sticky-col"></th>
            <th colSpan={9}></th>
            <th className="grp-eval" colSpan={3}>
              Eval target
            </th>
            <th className="grp-first" colSpan={3}>
              1st target
            </th>
            <th className="grp-remaining" colSpan={3}>
              Remaining target
            </th>
            <th colSpan={2}></th>
          </tr>
          <tr>
            <th className="text sticky-col">Prop firm</th>
            <th>Size</th>
            <th>Start</th>
            <th title="Parallel accounts running this identical config">Count</th>
            <th title="Total payout cycles: 1st target + Remaining re-hits">Cycle</th>
            <th>Payout</th>
            <th>Rate</th>
            <th title="One payout day = count × payout × rate. Click to switch USD / HKD">
              <button type="button" className="ccy-head" onClick={toggleCcy}>
                Take-home <span className="ccy-badge">{ccy}</span>
              </button>
            </th>
            <th title="All cycles = cycle × count × payout × rate. Click to switch USD / HKD">
              <button type="button" className="ccy-head" onClick={toggleCcy}>
                Total take-home <span className="ccy-badge">{ccy}</span>
              </button>
            </th>
            <th>Min day</th>
            <th className="grp-eval">Target</th>
            <th className="grp-eval">Days</th>
            <th className="grp-eval">Daily</th>
            <th className="grp-first">Target</th>
            <th className="grp-first">Days</th>
            <th className="grp-first">Daily</th>
            <th className="grp-remaining">Target</th>
            <th className="grp-remaining">Days</th>
            <th className="grp-remaining">Daily</th>
            <th>Days</th>
            <th></th>
          </tr>
        </thead>
        <tbody inert={locked}>
          {live.map((a) => (
            <tr key={a.id}>
              <td className="text sticky-col">
                <div className="firm-cell">
                  {onMerge && (
                    <input
                      type="checkbox"
                      className="merge-check"
                      title="Select to merge"
                      checked={selected.has(a.id)}
                      onChange={() => {
                        setMergeError(null);
                        toggleSel(a.id);
                      }}
                    />
                  )}
                  <input
                    className="text"
                    value={a.firm}
                    onChange={(e) => update(a.id, (x) => ((x.firm = e.target.value), x))}
                  />
                </div>
              </td>
              <td>
                <input
                  value={a.size}
                  style={{ width: 52, textAlign: "right" }}
                  onChange={(e) => update(a.id, (x) => ((x.size = e.target.value), x))}
                />
              </td>
              <td className="text">
                <input
                  type="date"
                  value={a.startDate || ""}
                  title={`Leave blank to use the global start (${globalStart})`}
                  style={{ width: 130, textAlign: "left" }}
                  onChange={(e) =>
                    update(a.id, (x) => ((x.startDate = e.target.value || undefined), x))
                  }
                />
              </td>
              <td>
                <NumField
                  value={a.count}
                  onCommit={(n) => update(a.id, (x) => ((x.count = n), x))}
                />
              </td>
              <td>
                <NumField
                  value={cyclesOf(a)}
                  onCommit={(n) => update(a.id, (x) => ((x.cycles = n), x))}
                />
              </td>
              <td>
                <NumField
                  className="wide"
                  value={a.payout}
                  onCommit={(n) => update(a.id, (x) => ((x.payout = n), x))}
                />
              </td>
              <td>
                <NumField
                  style={{ width: 48 }}
                  value={a.rate}
                  onCommit={(n) => update(a.id, (x) => ((x.rate = n), x))}
                />
              </td>
              <td className="derived">{moneyIn(payoutTakeHome(a), ccy)}</td>
              <td className="derived">{moneyIn(accountTakeHome(a), ccy)}</td>
              <td>
                <NumField
                  value={a.minDay}
                  onCommit={(n) => update(a.id, (x) => ((x.minDay = n), x))}
                />
              </td>

              {/* Eval */}
              <td>
                <NumField
                  className="wide"
                  value={a.eval.target}
                  onCommit={(n) => update(a.id, (x) => ((x.eval = { ...x.eval, target: n }), x))}
                />
              </td>
              <td>
                <NumField
                  style={{ width: 44 }}
                  value={a.eval.days}
                  onCommit={(n) => update(a.id, (x) => ((x.eval = { ...x.eval, days: n }), x))}
                />
              </td>
              <td className="derived">{dailyBaseHit(a.eval, a.minDay).toLocaleString()}</td>

              {/* First */}
              <td>
                <NumField
                  className="wide"
                  value={a.first.target}
                  onCommit={(n) => update(a.id, (x) => ((x.first = { ...x.first, target: n }), x))}
                />
              </td>
              <td>
                <NumField
                  style={{ width: 44 }}
                  value={a.first.days}
                  onCommit={(n) => update(a.id, (x) => ((x.first = { ...x.first, days: n }), x))}
                />
              </td>
              <td className="derived">{dailyBaseHit(a.first, a.minDay).toLocaleString()}</td>

              {/* Remaining */}
              <td>
                <NumField
                  className="wide"
                  value={a.remaining.target}
                  onCommit={(n) => update(a.id, (x) => ((x.remaining = { ...x.remaining, target: n }), x))}
                />
              </td>
              <td>
                <NumField
                  style={{ width: 44 }}
                  value={a.remaining.days}
                  onCommit={(n) => update(a.id, (x) => ((x.remaining = { ...x.remaining, days: n }), x))}
                />
              </td>
              <td className="derived">
                {dailyBaseHit(a.remaining, a.minDay).toLocaleString()}
              </td>

              <td className="muted">{accountTotalDays(a)}</td>
              <td>
                <div className="row-actions">
                  <button
                    className="btn"
                    title="Keep this attempt as Reset and start a fresh copy from today"
                    onClick={() => reset(a.id)}
                  >
                    ↺ Reset
                  </button>
                  <button
                    className="btn"
                    title="Mark this account as breached (keep its history, no replacement)"
                    onClick={() => breach(a.id)}
                  >
                    Breached
                  </button>
                  <button
                    className="btn icon dup"
                    title="Duplicate this account"
                    onClick={() => duplicate(a.id)}
                  >
                    ❐
                  </button>
                  <button
                    className="btn icon"
                    title="Remove row"
                    onClick={() => remove(a.id)}
                  >
                    ✕
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot inert={locked}>
          <tr>
            <td className="text sticky-col">Total</td>
            <td colSpan={6}></td>
            <td className="derived">{moneyIn(grandPerPayout, ccy)}</td>
            <td className="derived">{moneyIn(grandTotal, ccy)}</td>
            <td colSpan={12}></td>
          </tr>
        </tfoot>
      </table>
    </div>

    {onMerge && !locked && (selectedLive.length > 0 || mergeError) && (
      <div className="merge-bar">
        <button
          className="btn primary"
          onClick={doMerge}
          disabled={selectedLive.length < 2}
          title="Combine the selected accounts into one (same config, at a clean start)"
        >
          Merge {selectedLive.length || ""} selected
        </button>
        {selectedLive.length > 0 && (
          <button className="btn" onClick={() => { setSelected(new Set()); setMergeError(null); }}>
            Clear
          </button>
        )}
        {selectedLive.length === 1 && (
          <span className="hint">Select one more to merge.</span>
        )}
        {mergeError && <span className="merge-error">{mergeError}</span>}
      </div>
    )}

    {archived.length > 0 && (
      <div className="archived-list">
        <button
          type="button"
          className="archived-head"
          onClick={() => setArchOpen((v) => !v)}
          aria-expanded={archOpen}
        >
          <span className={`archived-caret${archOpen ? " open" : ""}`}>▸</span>
          Account history <span className="muted">({archived.length})</span>
        </button>
        {archOpen &&
          archived.map((a) => (
          <div className="archived-row" key={a.id}>
            <span className="archived-name">
              {a.firm} <span className="muted">{a.size}</span>
            </span>
            <span className={`history-reason ${a.archivedReason || "legacy"}`}>
              {a.archivedReason ? ARCHIVE_REASON_LABEL[a.archivedReason] : "Archived"}
            </span>
            <span className="muted archived-meta">
              started {a.startDate || globalStart}
              {a.archivedAt ? ` · ${fmtDate(a.archivedAt)}` : ""}
            </span>
            {!locked && (
              <span className="archived-actions">
                <button
                  className="btn icon"
                  title="Restore this account (make it active again)"
                  onClick={() => restore(a.id)}
                >
                  ↩
                </button>
                <button
                  className="btn icon"
                  title="Delete this archived record permanently"
                  onClick={() => remove(a.id)}
                >
                  ✕
                </button>
              </span>
            )}
          </div>
        ))}
      </div>
    )}
    </>
  );
}
