import { CalendarDays, ChartColumn, NotebookPen, Scale, SlidersHorizontal } from "lucide-react";
import { useEffect, useState } from "react";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { localISO } from "@/lib/nutrition/calc";
import { useLedger } from "@/lib/nutrition/store";
import { useLedgerSync } from "@/lib/nutrition/use-ledger-sync";
import type { Activity, Profile, Sex } from "@/lib/nutrition/types";
import { BodyView } from "./body";
import { InsightsView } from "./insights";
import { LogView, type LogMode } from "./log";
import { bootUsage, MorphNav } from "./morph";
import { MoreView } from "./more";
import { TodayView } from "./today";
import { Btn, Field, controlClass, tr } from "./ui";

type Tab = "today" | "log" | "insights" | "body" | "more";

export function App() {
  const { user } = useCurrentUserState();
  const userId = user?.id ?? null;
  const onboarded = useLedger((s) => s.onboarded);
  const profile = useLedger((s) => s.profile);
  const flash = useLedger((s) => s.flash);
  const [tab, setTab] = useState<Tab>("today");
  const [logMode, setLogMode] = useState<LogMode>("recipe");
  const [date, setDate] = useState(localISO);

  const sync = useLedgerSync(userId);

  useEffect(() => {
    if (!flash) return;
    const id = window.setTimeout(() => useLedger.getState().setFlash(null), 2400);
    return () => window.clearTimeout(id);
  }, [flash]);

  useEffect(() => {
    bootUsage();
  }, []);

  useEffect(() => {
    document.documentElement.lang = profile.lang === "en" ? "en" : "ja";
  }, [profile.lang]);

  if (sync.state === "load-error") {
    return (
      <main className="morph-app min-h-dvh px-5 pt-16 text-ink">
        <p className="mb-4">記録を読み込めませんでした。通信を確認してください。</p>
        <Btn onClick={sync.retry}>再試行</Btn>
      </main>
    );
  }

  if (sync.state === "loading") {
    return (
      <main className="morph-app min-h-dvh px-5 pt-16 text-ink">
        <p className="font-display text-3xl">カロメイト</p>
        <p className="mt-2 text-muted">食事とカロリーを記録</p>
      </main>
    );
  }

  if (!onboarded) return <Onboarding />;

  const lang = profile.lang;
  const items: { id: Tab; label: string; icon: typeof CalendarDays }[] = [
    { id: "today", label: tr(lang, "今日", "Today"), icon: CalendarDays },
    { id: "log", label: tr(lang, "記録", "Log"), icon: NotebookPen },
    { id: "insights", label: tr(lang, "分析", "Trends"), icon: ChartColumn },
    { id: "body", label: tr(lang, "体重", "Body"), icon: Scale },
    { id: "more", label: tr(lang, "設定", "Settings"), icon: SlidersHorizontal },
  ];

  return (
    <div className="morph-app min-h-dvh text-ink">
      {sync.state === "conflict" || sync.state === "save-error" ? (
        <p role="alert" className="sticky top-0 z-20 bg-surface px-4 py-2 text-sm">
          {sync.state === "conflict"
            ? tr(profile.lang, "記録が他の画面で更新されました。未保存の変更を控えてから再読み込みしてください。", "Records changed elsewhere. Copy unsaved changes before reloading.")
            : tr(profile.lang, "未保存の変更があります。5秒後に再試行します。", "Changes not saved. Retrying in 5 seconds.")}
        </p>
      ) : null}
      {flash ? (
        <div className="no-print pointer-events-none fixed inset-x-0 top-3 z-20 flex justify-center px-4">
          <p className="rounded-md border border-line bg-surface px-3 py-2 text-sm shadow-sm">{flash}</p>
        </div>
      ) : null}
      {tab === "today" ? (
        <TodayView
          date={date}
          setDate={setDate}
          onLog={(mode) => {
            setLogMode(mode);
            setTab("log");
          }}
        />
      ) : null}
      {tab === "log" ? <LogView date={date} mode={logMode} setMode={setLogMode} /> : null}
      {tab === "insights" ? <InsightsView date={date} confirmed={sync.confirmed} /> : null}
      {tab === "body" ? <BodyView date={date} /> : null}
      {tab === "more" ? <MoreView /> : null}
      <nav className="morph-dock no-print">
        <MorphNav
          items={items}
          active={tab}
          onPick={setTab}
        />
      </nav>
    </div>
  );
}

function Onboarding() {
  const finish = useLedger((s) => s.finishOnboarding);
  const [step, setStep] = useState(0);
  const [profile, setProfile] = useState<Profile>(useLedger.getState().profile);
  const lang = profile.lang;
  const patch = (p: Partial<Profile>) => setProfile((s) => ({ ...s, ...p }));

  return (
    <main className="morph-app mx-auto flex min-h-dvh w-full max-w-lg flex-col px-5 py-10">
      <p className="text-xs tracking-wide text-muted">カロメイト</p>
      <h1 className="mt-3 font-display text-3xl text-ink">
        {step === 0
          ? tr(lang, "目標を選択", "Choose a goal")
          : step === 1
            ? tr(lang, "基本設定", "Your details")
            : tr(lang, "食事スタイル", "Eating style")}
      </h1>
      <p className="mt-2 text-sm text-muted">
        {tr(lang, "記録はアカウントに保存され、別の端末でも続きます。", "Your log stays with this account on every device.")}
      </p>
      <div className="mt-8 flex flex-1 flex-col gap-4">
        {step === 0 ? (
          <Choice
            value={profile.goal}
            onChange={(goal) => patch({ goal })}
            options={[
              ["cut", tr(lang, "減量", "Lose"), tr(lang, "摂取カロリーを控えめに", "A lower calorie target")],
              ["maintain", tr(lang, "キープ", "Maintain"), tr(lang, "今の体重を維持", "Keep your current weight")],
              ["bulk", tr(lang, "増量", "Gain"), tr(lang, "摂取カロリーを多めに", "A higher calorie target")],
            ]}
          />
        ) : null}
        {step === 1 ? (
          <div className="grid grid-cols-2 gap-3">
            <Field label={tr(lang, "性別", "Sex")}>
              <select
                className={controlClass}
                value={profile.sex}
                onChange={(e) => patch({ sex: e.target.value as Sex })}
              >
                <option value="female">{tr(lang, "女性", "Female")}</option>
                <option value="male">{tr(lang, "男性", "Male")}</option>
              </select>
            </Field>
            <Field label={tr(lang, "年齢", "Age")}>
              <input
                className={controlClass}
                type="number"
                min={14}
                max={100}
                value={profile.age}
                onChange={(e) => patch({ age: Number(e.target.value) })}
              />
            </Field>
            <Field label={tr(lang, "身長 cm", "Height cm")}>
              <input
                className={controlClass}
                type="number"
                value={profile.heightCm}
                onChange={(e) => patch({ heightCm: Number(e.target.value) })}
              />
            </Field>
            <Field label={tr(lang, "体重 kg", "Weight kg")}>
              <input
                className={controlClass}
                type="number"
                step="0.1"
                value={profile.weightKg}
                onChange={(e) => patch({ weightKg: Number(e.target.value) })}
              />
            </Field>
            <div className="col-span-2">
              <Field label={tr(lang, "活動量", "Activity level")}>
                <select
                  className={controlClass}
                  value={profile.activity}
                  onChange={(e) => patch({ activity: e.target.value as Activity })}
                >
                  <option value="sedentary">{tr(lang, "ほとんど運動しない", "Sedentary")}</option>
                  <option value="light">{tr(lang, "軽い運動", "Light")}</option>
                  <option value="moderate">{tr(lang, "中程度の運動", "Moderate")}</option>
                  <option value="active">{tr(lang, "活発", "Active")}</option>
                  <option value="very">{tr(lang, "非常に活発", "Very active")}</option>
                </select>
              </Field>
            </div>
          </div>
        ) : null}
        {step === 2 ? (
          <Choice
            value={profile.diet}
            onChange={(diet) => patch({ diet })}
            options={[
              ["standard", tr(lang, "バランス", "Balanced"), tr(lang, "バランスよく摂取", "A balanced split")],
              ["highprotein", tr(lang, "高たんぱく", "High protein"), tr(lang, "たんぱく質を多めに", "Higher protein")],
              ["lowcarb", tr(lang, "低糖質", "Low carb"), tr(lang, "糖質を控えめに", "Lower carbs")],
              ["keto", tr(lang, "ケトジェニック", "Keto"), tr(lang, "糖質をかなり抑える", "Very low carb")],
              ["vegan", tr(lang, "ヴィーガン", "Vegan"), tr(lang, "動物性食品を除く", "No animal foods")],
            ]}
          />
        ) : null}
      </div>
      <div className="mt-6 flex gap-2">
        {step > 0 ? (
          <Btn className="flex-1" onClick={() => setStep((s) => s - 1)}>
            {tr(lang, "戻る", "Back")}
          </Btn>
        ) : (
          <Btn
            className="flex-1"
            onClick={() => patch({ lang: lang === "ja" ? "en" : "ja" })}
          >
            {lang === "ja" ? "English" : "日本語"}
          </Btn>
        )}
        <Btn
          variant="primary"
          className="flex-1"
          onClick={() => {
            if (step < 2) setStep((s) => s + 1);
            else finish(profile);
          }}
        >
          {step < 2 ? tr(lang, "次へ", "Next") : tr(lang, "はじめる", "Start")}
        </Btn>
      </div>
    </main>
  );
}

function Choice<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: [T, string, string][];
}) {
  return (
    <div className="flex flex-col gap-2">
      {options.map(([id, title, detail]) => {
        const on = value === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onChange(id)}
            className={`morph morph-card text-left ${on ? "is-hot border-accent" : ""}`}
          >
            <span className="block text-sm font-medium">{title}</span>
            <span className="mt-1 block text-xs text-muted">{detail}</span>
          </button>
        );
      })}
    </div>
  );
}
