"use client";

import { useState } from "react";
import { Currency, MonthSummary, money, moneyIn } from "@/lib/calc";

export default function MonthlySummary({ months }: { months: MonthSummary[] }) {
  // Take-home columns can be shown in USD or HKD (click a header to toggle).
  const [ccy, setCcy] = useState<Currency>("USD");
  if (months.length === 0) {
    return <p className="hint">No scheduled days yet — add an account or set phase days.</p>;
  }

  const totals = months.reduce(
    (acc, m) => {
      acc.tradingDays += m.tradingDays;
      acc.targetSum += m.targetSum;
      acc.payout += m.payout;
      return acc;
    },
    { tradingDays: 0, targetSum: 0, payout: 0 },
  );

  const toggleCcy = () => setCcy((c) => (c === "USD" ? "HKD" : "USD"));
  const ccyHead = (label: string) => (
    <th title="Click to switch USD / HKD">
      <button type="button" className="ccy-head" onClick={toggleCcy}>
        {label} <span className="ccy-badge">{ccy}</span>
      </button>
    </th>
  );

  let running = 0;

  return (
    <div className="daylist" style={{ marginTop: 0 }}>
      <table>
        <thead>
          <tr>
            <th className="text">Month</th>
            <th>Trading days</th>
            <th>Profit needed</th>
            {ccyHead("Take-home")}
            {ccyHead("Cumulative take-home")}
          </tr>
        </thead>
        <tbody>
          {months.map((m) => {
            running += m.payout;
            return (
              <tr key={m.key}>
                <td className="text">{m.label}</td>
                <td>{m.tradingDays}</td>
                <td>{money(m.targetSum)}</td>
                <td className="derived">{m.payout > 0 ? moneyIn(m.payout, ccy) : "—"}</td>
                <td>{moneyIn(running, ccy)}</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr>
            <td className="text">Total</td>
            <td>{totals.tradingDays}</td>
            <td>{money(totals.targetSum)}</td>
            <td className="derived">{moneyIn(totals.payout, ccy)}</td>
            <td>{moneyIn(totals.payout, ccy)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
