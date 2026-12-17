import { useEffect, useState } from "react";
import { addDays } from "./calc";
import { loadDailyAnalysis } from "./sync.functions";
import type { ConfirmedLedger } from "./use-ledger-sync";

type DailyTotals = {
  date: string;
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
};

export function useDailyAnalysis(confirmed: ConfirmedLedger | null, end: string, days: 7 | 30) {
  const owner = confirmed?.owner;
  const revision = confirmed?.revision;
  const key = owner && revision ? JSON.stringify([owner, revision, end, days]) : null;
  const [result, setResult] = useState<{ key: string; rows: Map<string, DailyTotals> } | null>(null);

  useEffect(() => {
    if (!key || !owner || !revision) return;
    let active = true;
    void loadDailyAnalysis({ data: { end, days, revision, expectedOwner: owner } })
      .then((rows) => {
        if (!active || !rows || rows.length !== days) return;
        if (rows.some((row, i) => row.date !== addDays(end, i - days + 1))) return;
        setResult({ key, rows: new Map(rows.map((row) => [row.date, row])) });
      })
      .catch(() => {
        // Continue to render the current local snapshot if the analysis API is unavailable.
      });
    return () => { active = false; };
  }, [owner, revision, key, end, days]);

  return result?.key === key ? result.rows : null;
}
