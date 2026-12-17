import { barcodeVolumeSuffix } from "@/lib/nutrition/barcode";
import { useDailyTotals } from "@/lib/nutrition/use-daily-totals";
import { ChevronLeft, ChevronRight, Flame, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  MEAL_ORDER,
  addDays,
  buildWarnings,
  burnedKcal,
  computeTargets,
  dayScore,
  dayStateOf,
  dietAllows,
  fmt,
  fmtMacro,
  formatDate,
  formatRemain,
  ifWindow,
  kcalWord,
  logNutrients,
  netCarbs,
  streakEnding,
  weightOn,
} from "@/lib/nutrition/calc";
import { FOODS, foodTitle } from "@/lib/nutrition/foods";
import { interpretEdit } from "@/lib/nutrition/parse";
import { useLedger } from "@/lib/nutrition/store";
import type { Food, LogItem, Meal } from "@/lib/nutrition/types";
import type { LogMode } from "./log";
import { MorphAmount, MorphCard, MorphQuery, MorphSteps, Spark, bumpUsage, useUsage } from "./morph";
import { Bar, Btn, Ring, Shell, tr } from "./ui";

function useTick() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

export function TodayView({
  date,
  setDate,
  onLog,
}: {
  date: string;
  setDate: (d: string) => void;
  onLog: (mode: LogMode) => void;
}) {
  const profile = useLedger((s) => s.profile);
  const logs = useLedger((s) => s.logs);
  const days = useLedger((s) => s.days);
  const weights = useLedger((s) => s.weights);
  const exercises = useLedger((s) => s.exercises);
  const templates = useLedger((s) => s.templates);
  const customs = useLedger((s) => s.customs);
  const patchDay = useLedger((s) => s.patchDay);
  const removeLog = useLedger((s) => s.removeLog);
  const updateLog = useLedger((s) => s.updateLog);
  const applyTemplate = useLedger((s) => s.applyTemplate);
  const copyDate = useLedger((s) => s.copyDate);
  const saveTemplate = useLedger((s) => s.saveTemplate);
  const loadSample = useLedger((s) => s.loadSample);
  const setFlash = useLedger((s) => s.setFlash);
  const lang = profile.lang;
  const day = dayStateOf(days, date);
  const dayLogs = logs.filter((l) => l.date === date);
  const totals = useDailyTotals(dayLogs);
  const targets = computeTargets(profile, weights, day, date);
  const kg = weightOn(weights, profile.weightKg, date);
  const burn = burnedKcal(
    profile,
    exercises.filter((e) => e.date === date),
    day,
    kg,
  );
  const budget = targets.kcal + burn.total;
  const ratio = budget > 0 ? totals.kcal / budget : 0;
  const hideK = profile.hideCalories || profile.hideMacros;
  const dates = useMemo(() => new Set(logs.map((l) => l.date)), [logs]);
  const streak = streakEnding(dates, date);
  const recentK = logs
    .filter((l) => l.date < date && l.date >= addDays(date, -7))
    .reduce<Record<string, number>>((acc, l) => {
      const n = logNutrients(l).vitaminK;
      if (typeof n === "number") acc[l.date] = (acc[l.date] ?? 0) + n;
      return acc;
    }, {});
  const warnings = buildWarnings(profile, totals, targets, Object.values(recentK));
  const score = dayScore(totals, targets, profile);
  const [edit, setEdit] = useState("");
  const [setName, setSetName] = useState("");
  const [showSet, setShowSet] = useState(false);
  const mealLabel = (m: Meal) =>
    ({
      breakfast: tr(lang, "朝食", "Breakfast"),
      lunch: tr(lang, "昼食", "Lunch"),
      dinner: tr(lang, "夕食", "Dinner"),
      snack: tr(lang, "間食", "Snack"),
    })[m];

  const ideas = useMemo(() => {
    const left = budget - totals.kcal;
    if (left < 80) return [];
    const library = [...customs, ...FOODS].filter(
      (f) => !f.allergens.some((a) => profile.allergies.includes(a)),
    );
    return library
      .filter((f) =>
        dietAllows(profile.diet, f.nutrients.carbs - (f.nutrients.fiber ?? 0), f.tags),
      )
      .map((f) => ({
        f,
        kcal: (f.nutrients.kcal * f.portion) / 100,
        protein: (f.nutrients.protein * f.portion) / 100,
      }))
      .filter((x) => x.kcal >= 40 && x.kcal <= left)
      .sort((a, b) => b.protein / Math.max(1, b.kcal) - a.protein / Math.max(1, a.kcal))
      .slice(0, 24);
  }, [budget, totals.kcal, customs, profile.allergies, profile.diet]);

  const now = useTick();
  const fast = profile.ifOn ? ifWindow(profile.ifStart, profile.ifEnd, now) : null;
  const yesterday = addDays(date, -1);
  const [foodQuery, setFoodQuery] = useState("");
  const [chartOn, setChartOn] = useState(false);
  const [chartTouched, setChartTouched] = useState(false);
  const cardHits = useUsage("cards");
  const chartOpen = chartTouched ? chartOn : (cardHits.kcal ?? 0) >= 3;
  const series = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const d = addDays(date, i - 6);
      return logs.filter((l) => l.date === d).reduce((sum, l) => sum + logNutrients(l).kcal, 0);
    });
  }, [logs, date]);
  const mealGroups = useMemo(() => {
    const groups: { meals: Meal[]; rows: LogItem[] }[] = [];
    let empty: Meal[] = [];
    for (const meal of MEAL_ORDER) {
      const rows = dayLogs.filter((l) => l.meal === meal);
      if (rows.length === 0) {
        empty.push(meal);
      } else {
        if (empty.length) groups.push({ meals: empty, rows: [] });
        empty = [];
        groups.push({ meals: [meal], rows });
      }
    }
    if (empty.length) groups.push({ meals: empty, rows: [] });
    return groups;
  }, [dayLogs]);

  function addFood(f: Food) {
    useLedger.getState().addLogs([
      {
        date,
        meal: "snack",
        name: f.name,
        amount: f.portion,
        ref: f.ref,
        per100: f.nutrients,
        foodId: f.id,
        source: "search",
      },
    ]);
    setFlash(tr(lang, "間食に追加しました", "Added to snacks"));
  }

  function applyEdit() {
    const result = interpretEdit(edit, dayLogs);
    if (result.kind === "none") {
      setFlash(tr(lang, "食品が見つかりません", "Could not match a food"));
      return;
    }
    if (result.kind === "remove") removeLog(result.id);
    if (result.kind === "scale") {
      const log = dayLogs.find((l) => l.id === result.id);
      if (log) updateLog(log.id, { amount: Math.max(1, log.amount * result.factor) });
    }
    if (result.kind === "grams") updateLog(result.id, { amount: result.amount });
    setEdit("");
    setFlash(tr(lang, "更新しました", "Updated"));
  }

  return (
    <Shell>
      <header className="flex items-end justify-between gap-3">
        <div>
          <p className="text-xs text-muted">カロメイト</p>
          <h1 className="font-display text-3xl">{formatDate(date, lang)}</h1>
        </div>
        <p className="flex shrink-0 items-center gap-1 rounded-full bg-surface px-3 py-2 text-xs text-muted">
          <Flame size={15} aria-hidden="true" className="fill-energy text-energy" />
          {tr(lang, "連続記録", "Streak")}
          <strong className="ml-0.5 tabular-nums text-ink">{streak}{tr(lang, "日", " days")}</strong>
        </p>
      </header>
      <div className="mt-4 flex items-center gap-2">
        <Btn onClick={() => setDate(addDays(date, -1))} aria-label={tr(lang, "前日", "Previous day")}>
          <ChevronLeft size={18} />
        </Btn>
        <Btn onClick={() => setDate(addDays(date, 1))} aria-label={tr(lang, "翌日", "Next day")}>
          <ChevronRight size={18} />
        </Btn>
        <Btn
          className="ml-auto"
          aria-pressed={day.training}
          variant={day.training ? "primary" : "quiet"}
          onClick={() => patchDay(date, { training: !day.training })}
        >
          {day.training ? tr(lang, "トレーニング日", "Training day") : tr(lang, "休息日", "Rest day")}
        </Btn>
      </div>

      <section className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="order-2 min-w-0 lg:order-1">
          {fast ? (
            <p className="mb-4 rounded-lg border border-line bg-surface px-4 py-3 text-sm">
              {fast.eating
                ? tr(lang, "食事時間", "Eating window")
                : tr(lang, "ファスティング中", "Fasting")}
              <span className="ml-2 tabular-nums text-muted">
                {tr(lang, "残り", "Left")} {formatRemain(fast.remainMin)}
              </span>
              <span className="mt-1 block text-xs text-faint">
                {profile.ifStart} – {profile.ifEnd}
              </span>
            </p>
          ) : null}

          {templates.length ? (
            <div className="mb-4 flex gap-2 overflow-x-auto">
              {templates.map((t) => (
                <Btn
                  key={t.id}
                  onClick={() => {
                    const n = applyTemplate(t.id, date);
                    setFlash(tr(lang, `${n}件を追加しました`, `Added ${n} items`));
                  }}
                >
                  {t.name}
                </Btn>
              ))}
            </div>
          ) : null}

          {dayLogs.length === 0 ? (
            <div className="rounded-xl border border-line bg-surface p-5">
              <p className="font-display text-2xl">{tr(lang, "まだ記録がありません", "Nothing logged yet")}</p>
              <p className="mt-2 text-sm text-muted">
                {tr(
                  lang,
                  "検索・写真・テキストから記録できます。日付を先にすると、これからの食事も登録できます。",
                  "Log by search, photo, or text. Move the date forward to plan meals.",
                )}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Btn variant="primary" onClick={() => onLog("recipe")}>
                  {tr(lang, "自炊を作る", "Cook at home")}
                </Btn>
                <Btn onClick={() => onLog("search")}>
                  {tr(lang, "食品を探す", "Find a food")}
                </Btn>
                <Btn
                  onClick={() => {
                    if (loadSample(date)) setFlash(tr(lang, "サンプルを記録しました", "Loaded a sample day"));
                    else setFlash(tr(lang, "すでに記録があります", "This day already has logs"));
                  }}
                >
                  {tr(lang, "サンプルを入れる", "Load a sample")}
                </Btn>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {mealGroups.map((group) => {
                const key = group.meals.join("-");
                const label = group.meals.map(mealLabel).join("・");
                const empty = group.rows.length === 0;
                return (
                  <MorphCard key={key} id={`meal-${key}`} title={label} hint={empty ? tr(lang, "なし", "Empty") : String(group.rows.length)}>
                    {empty ? (
                      <p className="text-sm text-faint">{tr(lang, "まだ入っていません", "Nothing here yet")}</p>
                    ) : (
                      <ul>
                        {group.rows.map((row) => (
                          <LogRow
                            key={row.id}
                            row={row}
                            hideK={hideK}
                            onAmount={(amount) => updateLog(row.id, { amount })}
                            onRemove={() => removeLog(row.id)}
                            lang={lang}
                          />
                        ))}
                      </ul>
                    )}
                    {dates.has(yesterday) && group.meals.length === 1 ? (
                      <button
                        type="button"
                        className="mt-2 text-xs text-muted"
                        onClick={() => {
                          const n = copyDate(yesterday, date, group.meals[0]);
                          setFlash(
                            n
                              ? tr(lang, "昨日の食事をコピーしました", "Copied that meal from yesterday")
                              : tr(lang, "昨日の記録がありません", "Nothing in that meal yesterday"),
                          );
                        }}
                      >
                        {tr(lang, "昨日をコピー", "Copy yesterday")}
                      </button>
                    ) : null}
                  </MorphCard>
                );
              })}
            </div>
          )}

          <form
            className="mt-4"
            onSubmit={(e) => {
              e.preventDefault();
              applyEdit();
            }}
          >
            <MorphQuery
              id="edit"
              closedLabel={tr(lang, "文章で直す", "Edit in a sentence")}
              placeholder={tr(lang, "例: 卵を2倍、ごはんを削除", "e.g. double the egg, remove rice")}
              query={edit}
              onQuery={setEdit}
            >
              <Btn type="submit" variant="primary">
                {tr(lang, "反映", "Apply")}
              </Btn>
            </MorphQuery>
          </form>

          {ideas.length && (!fast || fast.eating) ? (
            <div className="mt-4">
              <MorphQuery
                id="suggest"
                closedLabel={tr(lang, "おすすめを探す", "Find a suggestion")}
                placeholder={tr(lang, "食品名で絞る", "Filter foods")}
                query={foodQuery}
                onQuery={setFoodQuery}
              >
                <ul className="flex flex-col gap-2">
                  {ideas
                    .filter(({ f }) => {
                      const q = foodQuery.trim();
                      if (!q) return true;
                      return foodTitle(f, lang).includes(q) || f.name.includes(q);
                    })
                    .slice(0, foodQuery.trim() ? 8 : 3)
                    .map(({ f, kcal, protein }) => (
                      <li key={f.id}>
                        <button
                          type="button"
                          onClick={() => addFood(f)}
                          className="morph-btn flex min-h-11 w-full items-center justify-between bg-bg px-3 text-left text-sm"
                        >
                          <span>{foodTitle(f, lang)}</span>
                          <span className="tabular-nums text-muted">
                            {hideK ? f.portionLabel : `${fmt(kcal, 0)} kcal · P ${fmtMacro(protein)}`}
                          </span>
                        </button>
                      </li>
                    ))}
                </ul>
              </MorphQuery>
            </div>
          ) : null}
        </div>

        <aside className="order-1 flex flex-col gap-3 lg:order-2">
          <MorphCard
            id="kcal"
            title={tr(lang, "今日の摂取", "Today")}
            hint={chartOpen ? tr(lang, "押して閉じる", "Tap to collapse") : tr(lang, "押すと推移", "Tap for the trend")}
          >
            <button
              type="button"
              aria-expanded={chartOpen}
              className={hideK ? "flex w-full justify-center" : "grid w-full grid-cols-2 items-center gap-4 rounded-lg text-left"}
              onClick={() => {
                bumpUsage("cards", "kcal");
                setChartTouched(true);
                setChartOn(!chartOpen);
              }}
            >
              <Ring
                ratio={ratio}
                over={ratio > 1}
                primary={hideK ? kcalWord(ratio, lang) : fmt(Math.round(budget - totals.kcal), 0)}
                secondary={hideK ? tr(lang, "今日の達成", "Today") : tr(lang, "残り kcal", "kcal left")}
              />
              {!hideK ? (
                <span className="grid gap-3 text-xs text-muted">
                  <span>
                    {tr(lang, "目標", "Target")}
                    <span className="block">
                      <strong className="text-xl font-bold tabular-nums text-ink">{fmt(budget, 0)}</strong> kcal
                    </span>
                  </span>
                  <span>
                    {tr(lang, "摂取量", "Eaten")}
                    <span className="block">
                      <strong className="text-xl font-bold tabular-nums text-ink">{fmt(totals.kcal, 0)}</strong> kcal
                    </span>
                  </span>
                </span>
              ) : null}
            </button>
            {chartOpen ? (
              <div className="morph-chart">
                <Spark values={series} />
                <p className="text-center text-xs text-muted">{tr(lang, "直近7日の摂取カロリー", "Calories over 7 days")}</p>
              </div>
            ) : null}
            {burn.total > 0 ? (
              <p className="mt-2 text-center text-xs text-muted">
                {tr(lang, "運動分を目標に加算", "Exercise added to your target")} +{fmt(burn.total, 0)}
              </p>
            ) : null}
            <div className="mt-5 grid grid-cols-3 gap-3 border-t border-line pt-4">
              <Bar tone="protein" label={tr(lang, "たんぱく質", "Protein")} value={totals.protein} max={targets.protein} suffix="g" hide={profile.hideMacros} />
              <Bar tone="fat" label={tr(lang, "脂質", "Fat")} value={totals.fat} max={targets.fat} suffix="g" hide={profile.hideMacros} />
              <Bar tone="carbs" label={tr(lang, "炭水化物", "Carbs")} value={totals.carbs} max={targets.carbs} suffix="g" hide={profile.hideMacros} />
            </div>
            <p className="mt-4 text-xs text-muted">
              {tr(lang, "スコア", "Score")} <span className="tabular-nums text-ink">{score}</span>
              <span className="mx-2 text-line">/</span>
              {tr(lang, "ネット炭水化物", "Net carbs")}{" "}
              <span className="tabular-nums text-ink">{profile.hideMacros ? "–" : fmtMacro(netCarbs(totals))}</span>
            </p>
            {targets.adaptiveNote ? <p className="mt-2 text-xs text-muted">{targets.adaptiveNote}</p> : null}
            {targets.floorApplied ? (
              <p className="mt-2 text-xs text-muted">
                {tr(lang, "最低カロリーで調整中", "Held at the minimum calorie target")}
              </p>
            ) : null}
          </MorphCard>
          {warnings.length ? (
            <ul className="flex flex-col gap-2">
              {warnings.map((w) => (
                <li key={w.text} className="morph morph-card py-2 text-sm">
                  {w.text}
                </li>
              ))}
            </ul>
          ) : null}
          <MorphCard id="water" title={tr(lang, "水分", "Water")} hint={`${day.waterMl} / ${profile.waterGoal} ml`}>
            <div className="h-1.5 overflow-hidden rounded-full bg-line">
              <div
                className="h-full rounded-full bg-carbs transition-all duration-500"
                style={{ width: `${Math.min(100, (day.waterMl / Math.max(1, profile.waterGoal)) * 100)}%` }}
              />
            </div>
            <div className="mt-3">
              <MorphSteps
                id="water"
                value={day.waterMl}
                max={profile.waterGoal}
                steps={[150, 200, 500]}
                onStep={(n) => patchDay(date, { waterMl: day.waterMl + n })}
                onSet={(n) => patchDay(date, { waterMl: n })}
              />
            </div>
          </MorphCard>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Btn className="col-span-2" variant="primary" onClick={() => onLog("recipe")}>
              {tr(lang, "自炊", "Home cooking")}
            </Btn>
            <Btn onClick={() => onLog("search")}>{tr(lang, "検索", "Search")}</Btn>
            <Btn onClick={() => onLog("code")}>{tr(lang, "バーコード", "Barcode")}</Btn>
            <Btn onClick={() => onLog("photo")}>{tr(lang, "写真", "Photo")}</Btn>
            <Btn onClick={() => onLog("text")}>{tr(lang, "テキスト・音声", "Text")}</Btn>
          </div>
          <div className="mt-3">
            {showSet ? (
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!setName.trim()) return;
                  const ok = saveTemplate(setName.trim(), date);
                  setFlash(ok ? tr(lang, "マイメニューに保存しました", "Saved to My Menu") : tr(lang, "記録がありません", "Nothing to save"));
                  if (ok) {
                    setSetName("");
                    setShowSet(false);
                  }
                }}
              >
                <input className="h-11 min-w-0 flex-1 rounded-md border border-line bg-surface px-3 text-sm outline-none" value={setName} onChange={(e) => setSetName(e.target.value)} placeholder={tr(lang, "メニュー名", "Menu name")} />
                <Btn type="submit" variant="primary">{tr(lang, "保存", "Save")}</Btn>
              </form>
            ) : (
              <Btn variant="ghost" onClick={() => setShowSet(true)}>
                {tr(lang, "マイメニューに保存", "Save as My Menu")}
              </Btn>
            )}
          </div>
        </aside>
      </section>
      <p className="mt-8 text-xs leading-relaxed text-faint">
        {tr(
          lang,
          "数値は成分表・公表値・推定の概算です。治療中の食事は医師または管理栄養士の指示を優先してください。",
          "Figures are estimates from food tables, published menus, or models. If you are in treatment, follow your clinician.",
        )}
      </p>
    </Shell>
  );
}

function LogRow({
  row,
  hideK,
  onAmount,
  onRemove,
  lang,
}: {
  row: LogItem;
  hideK: boolean;
  onAmount: (n: number) => void;
  onRemove: () => void;
  lang: "ja" | "en";
}) {
  const n = logNutrients(row);
  const isVolume = row.ref === "serving" && row.foodId?.endsWith(barcodeVolumeSuffix);
  const isServing = row.ref === "serving" && !isVolume;
  const shown = isServing ? row.amount / 100 : row.amount;
  return (
    <li className="flex min-w-0 items-center gap-2 border-t border-line py-2 first:border-t-0">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm">{row.name}</p>
        <p className="text-xs text-faint">
          {row.source === "photo" || row.source === "text"
            ? tr(lang, "推定", "Estimate")
            : row.source === "recipe"
              ? tr(lang, "自炊", "Dish")
              : ""}
        </p>
      </div>
      <MorphAmount
        value={shown}
        min={0}
        max={isVolume ? Math.max(shown, 1000) : isServing ? 12 : 800}
        step={isServing ? 0.5 : 1}
        unit={isVolume ? "mL" : isServing ? tr(lang, "人前", "srv") : "g"}
        label={row.name}
        onChange={(v) => onAmount(isServing ? v * 100 : v)}
      />
      {hideK ? null : <span className="w-14 text-right text-sm tabular-nums text-muted">{fmt(n.kcal, 0)}</span>}
      <button type="button" className="grid h-11 w-11 place-items-center text-muted" aria-label={tr(lang, "削除", "Remove")} onClick={onRemove}>
        <Trash2 size={16} />
      </button>
    </li>
  );
}
