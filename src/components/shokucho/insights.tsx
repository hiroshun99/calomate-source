import { useMemo, useState } from "react";
import { Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { coachNote } from "@/lib/nutrition/ai.functions";
import {
  MICRO_META,
  addDays,
  computeTargets,
  dayStateOf,
  fmt,
  fmtMacro,
  netCarbs,
  sumLogs,
  weightOn,
} from "@/lib/nutrition/calc";
import { useLedger } from "@/lib/nutrition/store";
import type { Nutrients } from "@/lib/nutrition/types";
import { useDailyAnalysis } from "@/lib/nutrition/use-daily-analysis";
import type { ConfirmedLedger } from "@/lib/nutrition/use-ledger-sync";
import { Btn, Shell, macroBreakdown, tr } from "./ui";

export function InsightsView({ date, confirmed }: { date: string; confirmed: ConfirmedLedger | null }) {
  const profile = useLedger((s) => s.profile);
  const logs = useLedger((s) => s.logs);
  const days = useLedger((s) => s.days);
  const weights = useLedger((s) => s.weights);
  const lang = profile.lang;
  const hide = profile.hideCalories || profile.hideMacros;
  const [range, setRange] = useState<7 | 30>(7);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const ask = coachNote;
  const analysis = useDailyAnalysis(confirmed?.logs === logs ? confirmed : null, date, range);
  const daily = analysis?.get(date);
  const localTotals = sumLogs(logs.filter((l) => l.date === date));
  const totals = daily
    ? { ...localTotals, kcal: daily.kcal, protein: daily.protein, fat: daily.fat, carbs: daily.carbs }
    : localTotals;
  const targets = computeTargets(profile, weights, dayStateOf(days, date), date);
  const pie = macroBreakdown(lang, totals).filter((d) => d.value > 0);
  const macroEnergy = pie.reduce((sum, item) => sum + item.value, 0);
  const series = useMemo(() => {
    const rows = [];
    for (let i = range - 1; i >= 0; i--) {
      const d = addDays(date, -i);
      const n = analysis?.get(d) ?? sumLogs(logs.filter((l) => l.date === d));
      const t = computeTargets(profile, weights, dayStateOf(days, d), d);
      rows.push({
        date: d.slice(5),
        kcal: Math.round(n.kcal),
        target: t.kcal,
        protein: Math.round(n.protein),
      });
    }
    return rows;
  }, [range, date, logs, profile, weights, days, analysis]);

  const shop = useMemo(() => {
    const map = new Map<string, { name: string; amount: number; ref: string }>();
    for (const log of logs) {
      if (log.date <= date || log.date > addDays(date, 7)) continue;
      const key = `${log.name}|${log.ref}`;
      const cur = map.get(key) ?? { name: log.name, amount: 0, ref: log.ref };
      cur.amount += log.amount;
      map.set(key, cur);
    }
    return [...map.values()];
  }, [logs, date]);

  const flat = stagnationText(weights, profile.goal, lang);

  async function comment() {
    setBusy(true);
    const kg = weightOn(weights, profile.weightKg, date);
    const summary = [
      `goal ${profile.goal}, diet ${profile.diet}, weight ${kg}kg`,
      `target kcal ${targets.kcal}, protein ${targets.protein}, fat ${targets.fat}, carbs ${targets.carbs}`,
      `eaten kcal ${Math.round(totals.kcal)}, P ${Math.round(totals.protein)}, F ${Math.round(totals.fat)}, C ${Math.round(totals.carbs)}, fiber ${Math.round(totals.fiber ?? 0)}, sodium ${Math.round(totals.sodium ?? 0)}, net carbs ${Math.round(netCarbs(totals))}`,
      `conditions ${profile.conditions.join(",") || "none"}`,
      flat ?? "",
    ].join("\n");
    try {
      const res = await ask({ data: { text: summary, lang } });
      setNote(res.ok ? res.text : res.error);
    } catch (error) {
      setNote(error instanceof Error ? error.message : tr(lang, "コメントを取得できませんでした", "Could not get a comment"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell>
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-xs text-muted">{date}</p>
          <h1 className="font-display text-3xl">{tr(lang, "分析", "Trends")}</h1>
        </div>
        <div className="segmented w-36" role="group" aria-label={tr(lang, "表示期間（日）", "Range in days")}>
          <Btn className="gap-1" aria-pressed={range === 7} variant={range === 7 ? "primary" : "quiet"} onClick={() => setRange(7)}>
            7<span aria-hidden="true">{tr(lang, "日", "days")}</span>
          </Btn>
          <Btn className="gap-1" aria-pressed={range === 30} variant={range === 30 ? "primary" : "quiet"} onClick={() => setRange(30)}>
            30<span aria-hidden="true">{tr(lang, "日", "days")}</span>
          </Btn>
        </div>
      </div>
      {flat ? <p className="mt-3 text-sm text-muted">{flat}</p> : null}
      <section className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-line bg-surface p-4">
          <h2 className="text-sm font-medium">{tr(lang, "エネルギーの推移", "Energy")}</h2>
          {hide ? null : (
            <div className="mt-2 flex flex-wrap items-end justify-between gap-2 text-sm text-muted">
              <p className="tabular-nums">
                <strong className="text-3xl font-bold text-ink">{fmt(totals.kcal, 0)}</strong> kcal
              </p>
              <p className="text-xs">{tr(lang, "目標", "Target")} {fmt(targets.kcal, 0)} kcal</p>
            </div>
          )}
          <div className="mt-3 h-48">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={series}>
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: "var(--color-muted)" }} axisLine={false} tickLine={false} />
                <YAxis hide={hide} tick={{ fontSize: 11, fill: "var(--color-muted)" }} axisLine={false} tickLine={false} width={32} />
                {hide ? null : <Tooltip contentStyle={tipStyle} />}
                <Line type="monotone" dataKey="kcal" stroke="var(--color-energy)" strokeWidth={2.5} dot={false} name={tr(lang, "摂取", "Eaten")} />
                <Line type="monotone" dataKey="target" stroke="var(--color-baseline)" strokeWidth={1.5} strokeDasharray="4 4" dot={false} name={tr(lang, "目標", "Target")} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="rounded-xl border border-line bg-surface p-4">
          <h2 className="text-sm font-medium">{tr(lang, "この日のPFC", "This day's split")}</h2>
          {pie.length === 0 ? (
            <p className="mt-6 text-sm text-muted">{tr(lang, "この日の記録がありません", "Nothing logged this day")}</p>
          ) : (
            <div className="mt-2 h-44">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={pie} dataKey="value" nameKey="name" innerRadius={51} outerRadius={72} paddingAngle={2} cornerRadius={4} stroke="none">
                    {pie.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  {hide ? null : <Tooltip contentStyle={tipStyle} />}
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
          <ul className="mt-2 space-y-1.5 text-xs text-muted">
            {pie.map((p) => (
              <li key={p.name} className="flex justify-between">
                <span className="flex items-center gap-2">
                  <i className="size-2.5 rounded-full" style={{ background: p.color }} />{p.name}
                </span>
                <span className="tabular-nums">{hide ? "–" : `${Math.round((p.value / macroEnergy) * 100)}%`}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="mt-4 rounded-xl border border-line bg-surface p-4">
        <h2 className="text-sm font-medium">{tr(lang, "微量栄養素", "Micronutrients")}</h2>
        <p className="mt-1 text-xs text-faint">
          {tr(lang, "成分データがある食品のみ集計しています。空欄は未計測です。", "Only foods with a value are counted. A blank is not zero.")}
        </p>
        <ul className="mt-3 flex flex-col gap-3">
          {MICRO_META.map((m) => {
            const value = totals[m.key as keyof Nutrients];
            const target = m.target(profile, targets);
            if (typeof value !== "number" && m.kind === "goal") {
              return (
                <li key={m.key} className="text-sm text-faint">
                  {lang === "ja" ? m.ja : m.en}
                  <span className="ml-2">{tr(lang, "データなし", "No data")}</span>
                </li>
              );
            }
            const n = typeof value === "number" ? value : 0;
            const pct = Math.min(100, (n / Math.max(1, target)) * 100);
            return (
              <li key={m.key}>
                <div className="flex justify-between text-sm">
                  <span>{lang === "ja" ? m.ja : m.en}</span>
                  <span className="tabular-nums text-muted">
                    {fmtMacro(n)} / {fmt(target, 0)} {m.unit}
                  </span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-line">
                  <div className={`h-full rounded-full ${m.kind === "limit" && n > target ? "bg-warn" : "bg-energy"}`} style={{ width: `${pct}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="mt-4 rounded-xl border border-line bg-surface p-4">
        <h2 className="text-sm font-medium">{tr(lang, "コメント", "Comment")}</h2>
        <p className="mt-1 text-xs text-muted">{tr(lang, "ボタンを押したときだけ送信します。診断ではありません。", "Sent only when you tap. Not a diagnosis.")}</p>
        <Btn className="mt-3" variant="primary" disabled={busy} onClick={() => void comment()}>
          {busy ? tr(lang, "作成中", "Writing") : tr(lang, "アドバイスを見る", "See advice")}
        </Btn>
        {note ? <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed">{note}</p> : null}
      </section>

      <section className="mt-4 rounded-xl border border-line bg-surface p-4">
        <h2 className="text-sm font-medium">{tr(lang, "買い物リスト", "Shopping list")}</h2>
        <p className="mt-1 text-xs text-muted">{tr(lang, "本日から7日以内の予定です。", "Meals planned in the next 7 days.")}</p>
        {shop.length === 0 ? (
          <p className="mt-3 text-sm text-muted">{tr(lang, "予定の食事はありません", "No meals planned ahead")}</p>
        ) : (
          <ul className="mt-3 text-sm">
            {shop.map((item) => (
              <li key={item.name + item.ref} className="flex justify-between border-b border-line py-2">
                <span>{item.name}</span>
                <span className="tabular-nums text-muted">
                  {item.ref === "serving" ? `${fmt(item.amount / 100, 1)}` : `${fmt(item.amount, 0)} g`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <div className="no-print mt-4">
        <Btn onClick={() => window.print()}>{tr(lang, "この画面を印刷", "Print this view")}</Btn>
      </div>
    </Shell>
  );
}

const tipStyle = {
  background: "var(--color-surface)",
  border: "1px solid var(--color-line)",
  borderRadius: 12,
  fontSize: 12,
};

function stagnationText(weights: { date: string; kg: number }[], goal: string, lang: "ja" | "en") {
  if (goal !== "cut" || weights.length < 4) return null;
  const sorted = [...weights].sort((a, b) => a.date.localeCompare(b.date));
  const last = sorted[sorted.length - 1];
  const window = sorted.filter((w) => {
    const span = (new Date(last.date).getTime() - new Date(w.date).getTime()) / 86400000;
    return span <= 21 && span >= 0;
  });
  if (window.length < 4) return null;
  const first = window[0];
  const span = Math.max(1, (new Date(last.date).getTime() - new Date(first.date).getTime()) / 86400000);
  if (span < 14) return null;
  const perWeek = ((last.kg - first.kg) / span) * 7;
  if (perWeek > -0.1) {
    return tr(
      lang,
      "この3週間、体重はほとんど変わっていません。目標の見直しと、記録漏れを確認してください。",
      "Weight has barely moved for three weeks. Recheck the target or missed logs.",
    );
  }
  return null;
}
