import { useEffect, useState } from "react";
import { sumLogs } from "./calc";
import { MICRO_KEYS, type LogItem, type Nutrients } from "./types";

const keys = ["kcal", "protein", "fat", "carbs", ...MICRO_KEYS] as const;

function serialize(logs: LogItem[]) {
  return JSON.stringify({
    items: logs.map(({ amount, per100 }) => ({
      amount,
      per100: Object.fromEntries(keys.map((key) => [key, per100[key]])),
    })),
  });
}

export function useDailyTotals(logs: LogItem[]): Nutrients {
  const enabled = import.meta.env.VITE_NUTRITION_API === "true";
  const body = enabled && logs.length ? serialize(logs) : "";
  const [result, setResult] = useState<{ body: string; totals: Nutrients } | null>(null);

  useEffect(() => {
    if (!body) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    async function calculate() {
      try {
        const response = await fetch("/api/nutrition/totals", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "omit",
          body,
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(String(response.status));
        const totals: Nutrients = await response.json();
        if (![totals.kcal, totals.protein, totals.fat, totals.carbs, ...Object.values(totals)]
          .every((n) => Number.isFinite(n) && n >= 0)) throw new Error("Invalid totals");
        if (!controller.signal.aborted) setResult({ body, totals });
      } catch {
        // 通信できないときも、端末側の計算で記録を続けられる。
        if (import.meta.env.DEV && !controller.signal.aborted) {
          console.warn("栄養集計APIを利用できないため、端末で計算します。");
        }
      } finally {
        clearTimeout(timeout);
      }
    }
    void calculate();
    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [body]);

  // 食事の変更直後に以前の合計を表示しない。
  return result?.body === body ? result.totals : sumLogs(logs);
}
