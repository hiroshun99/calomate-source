import { useMemo, useState } from "react";
import { UserButton } from "@/lib/auth/gates";
import { useCurrentUser } from "@/lib/auth/use-current-user";
import {
  ACTIVITIES,
  addDays,
  computeTargets,
  csvEscape,
  dayStateOf,
  downloadText,
  fmt,
  localISO,
  logNutrients,
  streakEnding,
  sumLogs,
} from "@/lib/nutrition/calc";
import { CSV_TEMPLATE } from "@/lib/nutrition/foods";
import { foodsFromCsv } from "@/lib/nutrition/parse";
import { useLedger } from "@/lib/nutrition/store";
import type { Activity, Allergen, Condition, Diet, Goal, Lang, LifeStage, Sex } from "@/lib/nutrition/types";
import { Btn, Field, Shell, controlClass, tr } from "./ui";

const ALLERGENS: Allergen[] = ["gluten", "dairy", "egg", "soy", "peanut", "tree-nut", "shellfish", "fish", "sesame"];

export function MoreView() {
  const user = useCurrentUser();
  const profile = useLedger((s) => s.profile);
  const setProfile = useLedger((s) => s.setProfile);
  const logs = useLedger((s) => s.logs);
  const weights = useLedger((s) => s.weights);
  const days = useLedger((s) => s.days);
  const recipes = useLedger((s) => s.recipes);
  const journal = useLedger((s) => s.journal);
  const photos = useLedger((s) => s.photos);
  const customs = useLedger((s) => s.customs);
  const addCustoms = useLedger((s) => s.addCustoms);
  const addJournal = useLedger((s) => s.addJournal);
  const removeJournal = useLedger((s) => s.removeJournal);
  const resetAll = useLedger((s) => s.resetAll);
  const setFlash = useLedger((s) => s.setFlash);
  const lang = profile.lang;
  const today = localISO();
  const targets = computeTargets(profile, weights, dayStateOf(days, today), today);
  const [journalText, setJournalText] = useState("");
  const [armReset, setArmReset] = useState(false);
  const [csvNote, setCsvNote] = useState("");
  const [pct, setPct] = useState(false);

  const badges = useMemo(() => {
    const dates = new Set(logs.map((l) => l.date));
    const waterDays = Object.values(days).filter((d) => d.waterMl >= profile.waterGoal).length;
    return [
      [logs.length >= 1, tr(lang, "初回記録", "First log")],
      [streakEnding(dates, today) >= 7, tr(lang, "7日連続", "7-day streak")],
      [logs.length >= 30, tr(lang, "30件記録", "30 logs")],
      [recipes.length >= 1, tr(lang, "レシピ登録", "Recipe saved")],
      [weights.length >= 7, tr(lang, "体重7回", "Weight, 7 times")],
      [waterDays >= 1, tr(lang, "水分目標", "Water goal hit")],
      [photos.length >= 1, tr(lang, "比較写真", "Progress photo")],
    ] as [boolean, string][];
  }, [logs, days, profile.waterGoal, lang, today, recipes.length, weights.length, photos.length]);

  const challenges = useMemo(() => {
    let proteinDays = 0;
    let waterDays = 0;
    let logDays = 0;
    for (let i = 0; i < 7; i++) {
      const d = addDays(today, -i);
      const n = sumLogs(logs.filter((l) => l.date === d));
      const t = computeTargets(profile, weights, dayStateOf(days, d), d);
      if (logs.some((l) => l.date === d)) logDays += 1;
      if (n.protein >= t.protein * 0.9 && n.kcal > 0) proteinDays += 1;
      if ((days[d]?.waterMl ?? 0) >= profile.waterGoal) waterDays += 1;
    }
    return [
      [tr(lang, "記録した日", "Days logged"), logDays],
      [tr(lang, "たんぱく質を達成", "Protein days"), proteinDays],
      [tr(lang, "水分を達成", "Water days"), waterDays],
    ] as [string, number][];
  }, [today, logs, profile, weights, days, lang]);

  function exportLogs() {
    const header = ["date", "meal", "name", "amount", "unit", "kcal", "protein", "fat", "carbs", "fiber", "sodium"];
    const lines = logs.map((l) => {
      const n = logNutrients(l);
      return [l.date, l.meal, l.name, l.ref === "serving" ? l.amount / 100 : l.amount, l.ref, Math.round(n.kcal), n.protein.toFixed(1), n.fat.toFixed(1), n.carbs.toFixed(1), n.fiber ?? "", n.sodium ?? ""].map(csvEscape).join(",");
    });
    downloadText("calomate-meals.csv", [header.join(","), ...lines].join("\n"));
  }

  function exportWeights() {
    const lines = weights.map((w) => [w.date, w.kg, w.fat ?? "", w.muscle ?? ""].join(","));
    downloadText("calomate-weight.csv", ["date,kg,fat,muscle", ...lines].join("\n"));
  }

  return (
    <Shell>
      <h1 className="font-display text-3xl">{tr(lang, "設定", "Settings")}</h1>
      <p className="mt-2 text-sm text-muted">
        {tr(lang, "基礎代謝", "BMR")} {fmt(targets.bmr, 0)} · {tr(lang, "維持", "Maintenance")} {fmt(targets.tdee, 0)} · {tr(lang, "今日の目標", "Today")} {fmt(targets.kcal, 0)}
      </p>

      <section className="mt-6 rounded-xl border border-line bg-surface p-4">
        <h2 className="text-sm font-medium">{tr(lang, "アカウント", "Account")}</h2>
        <p className="mt-1 text-sm">{user?.primaryEmail ?? user?.displayName}</p>
        <p className="mt-1 text-xs text-muted">
          {tr(lang, "このデモの記録はアプリ終了時に消えます。写真の画像はブラウザに残ります。", "Sign in with the same account to keep your log on another device. Photos stay on the device that took them.")}
        </p>
        <div className="mt-3">
          <UserButton />
        </div>
      </section>

      <section className="mt-6 grid grid-cols-2 gap-3">
        <Field label={tr(lang, "言語", "Language")}>
          <select className={controlClass} value={lang} onChange={(e) => setProfile({ lang: e.target.value as Lang })}>
            <option value="ja">日本語</option>
            <option value="en">English</option>
          </select>
        </Field>
        <Field label={tr(lang, "目的", "Goal")}>
          <select className={controlClass} value={profile.goal} onChange={(e) => setProfile({ goal: e.target.value as Goal })}>
            <option value="cut">{tr(lang, "減量", "Lose")}</option>
            <option value="maintain">{tr(lang, "キープ", "Maintain")}</option>
            <option value="bulk">{tr(lang, "増量", "Gain")}</option>
          </select>
        </Field>
        <Field label={tr(lang, "性別", "Sex")}>
          <select className={controlClass} value={profile.sex} onChange={(e) => setProfile({ sex: e.target.value as Sex })}>
            <option value="female">{tr(lang, "女性", "Female")}</option>
            <option value="male">{tr(lang, "男性", "Male")}</option>
          </select>
        </Field>
        <Field label={tr(lang, "年齢", "Age")}>
          <input className={controlClass} type="number" value={profile.age} onChange={(e) => setProfile({ age: Number(e.target.value) })} />
        </Field>
        <Field label={tr(lang, "身長", "Height")}>
          <input className={controlClass} type="number" value={profile.heightCm} onChange={(e) => setProfile({ heightCm: Number(e.target.value) })} />
        </Field>
        <Field label={tr(lang, "活動量", "Activity")}>
          <select className={controlClass} value={profile.activity} onChange={(e) => setProfile({ activity: e.target.value as Activity })}>
            <option value="sedentary">{tr(lang, "ほとんど運動しない", "Sedentary")}</option>
            <option value="light">{tr(lang, "軽い運動", "Light")}</option>
            <option value="moderate">{tr(lang, "中程度の運動", "Moderate")}</option>
            <option value="active">{tr(lang, "活発", "Active")}</option>
            <option value="very">{tr(lang, "非常に活発", "Very active")}</option>
          </select>
        </Field>
        <Field label={tr(lang, "食事法", "Diet")}>
          <select className={controlClass} value={profile.diet} onChange={(e) => setProfile({ diet: e.target.value as Diet })}>
            <option value="standard">{tr(lang, "バランス", "Balanced")}</option>
            <option value="highprotein">{tr(lang, "高たんぱく", "High protein")}</option>
            <option value="lowcarb">{tr(lang, "低糖質", "Lower carb")}</option>
            <option value="keto">{tr(lang, "ケトジェニック", "Keto")}</option>
            <option value="vegan">{tr(lang, "ヴィーガン", "Vegan")}</option>
          </select>
        </Field>
        <Field label={tr(lang, "妊娠・授乳", "Life stage")}>
          <select className={controlClass} value={profile.life} onChange={(e) => setProfile({ life: e.target.value as LifeStage })}>
            <option value="none">{tr(lang, "指定なし", "None")}</option>
            <option value="pregnant">{tr(lang, "妊娠中 +300kcal", "Pregnant +300 kcal")}</option>
            <option value="lactating">{tr(lang, "授乳中 +450kcal", "Lactating +450 kcal")}</option>
          </select>
        </Field>
      </section>

      <section className="mt-6">
        <h2 className="text-sm font-medium">{tr(lang, "健康上の注意", "Health notes")}</h2>
        <div className="mt-2 flex flex-wrap gap-2">
          {(["diabetes", "kidney", "warfarin"] as Condition[]).map((c) => {
            const on = profile.conditions.includes(c);
            const label = c === "diabetes" ? tr(lang, "糖尿病（糖質）", "Diabetes") : c === "kidney" ? tr(lang, "腎臓（カリウム）", "Kidney") : tr(lang, "ビタミンKを一定に", "Vitamin K");
            return (
              <Btn
                key={c}
                variant={on ? "primary" : "quiet"}
                onClick={() =>
                  setProfile({
                    conditions: on ? profile.conditions.filter((x) => x !== c) : [...profile.conditions, c],
                  })
                }
              >
                {label}
              </Btn>
            );
          })}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {ALLERGENS.map((a) => {
            const on = profile.allergies.includes(a);
            return (
              <Btn
                key={a}
                variant={on ? "primary" : "quiet"}
                onClick={() =>
                  setProfile({
                    allergies: on ? profile.allergies.filter((x) => x !== a) : [...profile.allergies, a],
                  })
                }
              >
                {a}
              </Btn>
            );
          })}
        </div>
      </section>

      <section className="mt-6 rounded-xl border border-line bg-surface p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium">{tr(lang, "目標カロリー", "Calorie target")}</h2>
          <Btn variant={profile.macroMode === "custom" ? "primary" : "quiet"} onClick={() => setProfile({ macroMode: profile.macroMode === "custom" ? "auto" : "custom" })}>
            {profile.macroMode === "custom" ? tr(lang, "カスタム", "Custom") : tr(lang, "自動計算", "Auto")}
          </Btn>
        </div>
        {profile.macroMode === "custom" ? (
          <div className="mt-3 grid grid-cols-2 gap-3">
            <Btn onClick={() => setPct((v) => !v)}>{pct ? tr(lang, "％表示", "Percents") : tr(lang, "グラム表示", "Grams")}</Btn>
            <Field label="kcal">
              <input className={controlClass} type="number" value={profile.customKcal} onChange={(e) => setProfile({ customKcal: Number(e.target.value) })} />
            </Field>
            {pct ? (
              <>
                <PctField label="P%" kcal={profile.customKcal} grams={profile.customProtein} per={4} onGrams={(customProtein) => setProfile({ customProtein })} />
                <PctField label="F%" kcal={profile.customKcal} grams={profile.customFat} per={9} onGrams={(customFat) => setProfile({ customFat })} />
                <PctField label="C%" kcal={profile.customKcal} grams={profile.customCarb} per={4} onGrams={(customCarb) => setProfile({ customCarb })} />
              </>
            ) : (
              <>
                <Field label="P"><input className={controlClass} type="number" value={profile.customProtein} onChange={(e) => setProfile({ customProtein: Number(e.target.value) })} /></Field>
                <Field label="F"><input className={controlClass} type="number" value={profile.customFat} onChange={(e) => setProfile({ customFat: Number(e.target.value) })} /></Field>
                <Field label="C"><input className={controlClass} type="number" value={profile.customCarb} onChange={(e) => setProfile({ customCarb: Number(e.target.value) })} /></Field>
              </>
            )}
          </div>
        ) : null}
        <div className="mt-3 grid grid-cols-2 gap-3">
          <Field label={tr(lang, "トレーニング日の加算 kcal", "Training day extra kcal")}>
            <input className={controlClass} type="number" value={profile.trainBonus} onChange={(e) => setProfile({ trainBonus: Number(e.target.value) })} />
          </Field>
          <Field label={tr(lang, "水分 ml", "Water ml")}>
            <input className={controlClass} type="number" value={profile.waterGoal} onChange={(e) => setProfile({ waterGoal: Number(e.target.value) })} />
          </Field>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Btn variant={profile.adaptiveOn ? "primary" : "quiet"} onClick={() => setProfile({ adaptiveOn: !profile.adaptiveOn })}>
            {tr(lang, "体重の変化で調整", "Adjust from weight")}
          </Btn>
          <Btn variant={profile.addExercise ? "primary" : "quiet"} onClick={() => setProfile({ addExercise: !profile.addExercise })}>
            {tr(lang, "運動をカロリーに加算", "Add exercise")}
          </Btn>
          <Btn variant={profile.addSteps ? "primary" : "quiet"} onClick={() => setProfile({ addSteps: !profile.addSteps })}>
            {tr(lang, "歩数をカロリーに加算", "Add steps")}
          </Btn>
          <Btn variant={profile.hideCalories ? "primary" : "quiet"} onClick={() => setProfile({ hideCalories: !profile.hideCalories })}>
            {tr(lang, "カロリーを隠す", "Hide calories")}
          </Btn>
          <Btn variant={profile.hideMacros ? "primary" : "quiet"} onClick={() => setProfile({ hideMacros: !profile.hideMacros })}>
            {tr(lang, "PFCを隠す", "Hide macros")}
          </Btn>
        </div>
      </section>

      <section className="mt-6 rounded-xl border border-line bg-surface p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium">{tr(lang, "間欠的ファスティング", "Intermittent fasting")}</h2>
          <Btn variant={profile.ifOn ? "primary" : "quiet"} onClick={() => setProfile({ ifOn: !profile.ifOn })}>
            {profile.ifOn ? tr(lang, "オン", "On") : tr(lang, "オフ", "Off")}
          </Btn>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <Field label={tr(lang, "開始", "Start")}>
            <input className={controlClass} type="time" value={profile.ifStart} onChange={(e) => setProfile({ ifStart: e.target.value })} />
          </Field>
          <Field label={tr(lang, "終了", "End")}>
            <input className={controlClass} type="time" value={profile.ifEnd} onChange={(e) => setProfile({ ifEnd: e.target.value })} />
          </Field>
        </div>
      </section>

      <section className="mt-6">
        <h2 className="text-sm font-medium">{tr(lang, "7日間の達成", "7-day progress")}</h2>
        <ul className="mt-2 flex flex-col gap-2">
          {challenges.map(([label, n]) => (
            <li key={label}>
              <div className="flex justify-between text-sm">
                <span>{label}</span>
                <span className="tabular-nums">{n}/7</span>
              </div>
              <div className="mt-1 h-1.5 rounded-full bg-line">
                <div className="h-full rounded-full bg-accent" style={{ width: `${(n / 7) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
        <ul className="mt-4 flex flex-wrap gap-2">
          {badges.map(([on, label]) => (
            <li key={label} className={`rounded-md border px-2 py-1 text-xs ${on ? "border-accent bg-soft text-ink" : "border-line text-faint"}`}>
              {label}
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-6">
        <h2 className="text-sm font-medium">{tr(lang, "日記", "Journal")}</h2>
        <p className="mt-1 text-xs text-muted">{tr(lang, "日記もアカウントに保存されます。", "Your journal is saved with your account.")}</p>
        <form
          className="mt-2 flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!journalText.trim()) return;
            addJournal(today, journalText.trim());
            setJournalText("");
          }}
        >
          <textarea className={`${controlClass} h-24 py-2`} value={journalText} onChange={(e) => setJournalText(e.target.value)} />
          <div className="flex gap-2">
            <Btn type="submit" variant="primary">{tr(lang, "保存", "Save")}</Btn>
            <Btn
              onClick={() => {
                const text = logs
                  .filter((l) => l.date === today)
                  .map((l) => l.name)
                  .join(", ");
                void navigator.clipboard.writeText(`${today}\n${text}`);
                setFlash(tr(lang, "今日の食事をコピーしました", "Copied today's foods"));
              }}
            >
              {tr(lang, "今日の食事をコピー", "Copy today's meals")}
            </Btn>
          </div>
        </form>
        <ul className="mt-3 text-sm">
          {journal.map((j) => (
            <li key={j.id} className="border-b border-line py-2">
              <p className="text-xs text-muted">{j.date}</p>
              <p className="whitespace-pre-wrap">{j.text}</p>
              <button type="button" className="text-xs text-muted" onClick={() => removeJournal(j.id)}>{tr(lang, "削除", "Delete")}</button>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-6">
        <h2 className="text-sm font-medium">{tr(lang, "エクスポート / インポート", "Import and export")}</h2>
        <div className="mt-2 flex flex-wrap gap-2">
          <Btn onClick={exportLogs}>{tr(lang, "食事CSV", "Meals CSV")}</Btn>
          <Btn onClick={exportWeights}>{tr(lang, "体重CSV", "Weight CSV")}</Btn>
          <Btn onClick={() => downloadText("calomate-food-template.csv", CSV_TEMPLATE)}>{tr(lang, "食品CSVのひな形", "Food CSV template")}</Btn>
        </div>
        <input
          className={`${controlClass} mt-3`}
          type="file"
          accept=".csv,text/csv"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            void file.text().then((text) => {
              const parsed = foodsFromCsv(text);
              if (parsed.error) {
                setCsvNote(parsed.error);
                return;
              }
              addCustoms(parsed.foods);
              setCsvNote(tr(lang, `${parsed.foods.length}件を追加しました`, `Added ${parsed.foods.length} foods`));
            });
          }}
        />
        {csvNote ? <p className="mt-2 text-sm text-muted">{csvNote}</p> : null}
        <p className="mt-2 text-xs text-faint">
          {tr(lang, `マイ食品 ${customs.length}件。アミノ酸・脂肪酸まで記録するには、食品成分表をこのCSV形式で読み込んでください。`, `${customs.length} custom foods. To track amino and fatty acids, import a composition table in this CSV format.`)}
        </p>
      </section>

      <section className="mt-6 text-sm leading-relaxed text-muted">
        <h2 className="text-sm font-medium text-ink">{tr(lang, "現在できないこと", "Not available yet")}</h2>
        <ul className="mt-2 list-disc pl-5">
          <li>{tr(lang, "80種類以上の全成分。文部科学省の食品成分表などをCSVで追加してください。", "A full 80-nutrient library. Add the official composition table as CSV.")}</li>
          <li>{tr(lang, "スマート体重計や他アプリとの自動同期。", "Sync with smart scales and other apps.")}</li>
          <li>{tr(lang, "写真からの3D計測。比較写真のみ対応しています。", "3D body scans. Comparison photos only.")}</li>
          <li>{tr(lang, "友だち・チーム・コミュニティ。アカウント機能が必要です。", "Friends, teams, and a public community. Accounts are required.")}</li>
          <li>{tr(lang, "日本・マレーシアの全商品。バーコード検索は Open Food Facts に登録され、栄養表示がそろった商品に対応します。", "Every product sold in Japan or Malaysia. Barcode lookup requires a product with complete nutrition values in Open Food Facts.")}</li>
          <li>{tr(lang, "ホーム画面ウィジェット。", "A home-screen widget.")}</li>
          <li>{tr(lang, "歩数の自動取得。数値は手入力です。", "Automatic step counts. Enter them by hand.")}</li>
        </ul>
        <p className="mt-3 text-xs">
          {tr(lang, `運動の消費カロリーはMETの概算です（例: ウォーキング ${ACTIVITIES[0].met}）。医療上の判断には使えません。`, `Exercise calories use MET estimates (walk ${ACTIVITIES[0].met}). Not for medical decisions.`)}
        </p>
      </section>

      <div className="mt-8">
        <Btn
          onClick={() => {
            if (!armReset) {
              setArmReset(true);
              return;
            }
            resetAll();
            setFlash(tr(lang, "記録を削除しました", "Cleared this device"));
          }}
        >
          {armReset ? tr(lang, "削除する", "Delete") : tr(lang, "すべての記録を削除", "Clear all records")}
        </Btn>
      </div>
    </Shell>
  );
}

function PctField({
  label,
  kcal,
  grams,
  per,
  onGrams,
}: {
  label: string;
  kcal: number;
  grams: number;
  per: number;
  onGrams: (n: number) => void;
}) {
  const pct = kcal > 0 ? Math.round(((grams * per) / kcal) * 100) : 0;
  return (
    <Field label={label}>
      <input
        className={controlClass}
        type="number"
        value={pct}
        onChange={(e) => {
          const next = Number(e.target.value);
          onGrams(kcal > 0 ? Math.round((kcal * (next / 100)) / per) : 0);
        }}
      />
    </Field>
  );
}
