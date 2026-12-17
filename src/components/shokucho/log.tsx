import { Camera, ImagePlus, ScanBarcode } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  estimateMealPhoto,
  importRecipeUrl,
  interpretMeal,
} from "@/lib/nutrition/ai.functions";
import { fmt, fmtMacro, divideNutrients, scaleNutrients, sumNutrients } from "@/lib/nutrition/calc";
import { FOODS, foodTitle, searchFoods } from "@/lib/nutrition/foods";
import { parseMealText, type DraftItem } from "@/lib/nutrition/parse";
import { compressImage } from "@/lib/nutrition/photos";
import { useLedger } from "@/lib/nutrition/store";
import type { Food, Meal, MicroKey, Nutrients, RecipeItem } from "@/lib/nutrition/types";
import { MICRO_KEYS } from "@/lib/nutrition/types";
import { lookupBarcode } from "@/lib/nutrition/barcode.functions";
import { barcodeVolumeSuffix, normalizeBarcode, type BarcodeLookup, type BarcodeProduct } from "@/lib/nutrition/barcode";
import { mergeNutritionLabel, type LabelBasis, type LabelDraft, type LabelFormValues } from "@/lib/nutrition/label-ocr-parser";
import { NutritionLabelCapture } from "./nutrition-label-capture";
import { BarcodeCamera, type CameraIssue } from "./barcode-camera";
import { Btn, Field, Shell, controlClass, macroBreakdown, tr } from "./ui";

export type LogMode = "search" | "code" | "photo" | "text" | "recipe" | "sets";

const MODES: LogMode[] = ["recipe", "search", "code", "photo", "text", "sets"];

export function LogView({
  date,
  mode,
  setMode,
}: {
  date: string;
  mode: LogMode;
  setMode: (m: LogMode) => void;
}) {
  const lang = useLedger((s) => s.profile.lang);
  const labels: Record<LogMode, string> = {
    search: tr(lang, "検索", "Search"),
    code: tr(lang, "バーコード", "Barcode"),
    photo: tr(lang, "写真", "Photo"),
    text: tr(lang, "テキスト", "Text"),
    recipe: tr(lang, "自炊", "Cooking"),
    sets: tr(lang, "マイメニュー", "My Menu"),
  };
  return (
    <Shell>
      <p className="text-xs text-muted">{date}</p>
      <h1 className="font-display text-3xl">{tr(lang, "食事を追加", "Add food")}</h1>
      <div className="segmented meal-modes mt-4">
        {MODES.map((id) => (
          <Btn key={id} aria-pressed={mode === id} variant={mode === id ? "primary" : "quiet"} onClick={() => setMode(id)}>
            {labels[id]}
          </Btn>
        ))}
      </div>
      <div className="mt-5">
        {mode === "search" ? <SearchPane date={date} /> : null}
        {mode === "code" ? <CodePane date={date} /> : null}
        {mode === "photo" ? <PhotoPane date={date} /> : null}
        {mode === "text" ? <TextPane date={date} /> : null}
        {mode === "recipe" ? <RecipePane date={date} /> : null}
        {mode === "sets" ? <SetsPane date={date} /> : null}
      </div>
    </Shell>
  );
}

function useMeal() {
  const [meal, setMeal] = useState<Meal>("lunch");
  return { meal, setMeal };
}

function MealPick({ meal, setMeal }: { meal: Meal; setMeal: (m: Meal) => void }) {
  const lang = useLedger((s) => s.profile.lang);
  const labels: Record<Meal, string> = {
    breakfast: tr(lang, "朝食", "Breakfast"),
    lunch: tr(lang, "昼食", "Lunch"),
    dinner: tr(lang, "夕食", "Dinner"),
    snack: tr(lang, "間食", "Snack"),
  };
  return (
    <div className="segmented">
      {(Object.keys(labels) as Meal[]).map((id) => (
        <Btn key={id} aria-pressed={meal === id} variant={meal === id ? "primary" : "quiet"} onClick={() => setMeal(id)}>
          {labels[id]}
        </Btn>
      ))}
    </div>
  );
}

function SearchPane({ date }: { date: string }) {
  const profile = useLedger((s) => s.profile);
  const customs = useLedger((s) => s.customs);
  const logs = useLedger((s) => s.logs);
  const addLogs = useLedger((s) => s.addLogs);
  const addCustoms = useLedger((s) => s.addCustoms);
  const setFlash = useLedger((s) => s.setFlash);
  const lang = profile.lang;
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Food | null>(null);
  const [amount, setAmount] = useState(100);
  const { meal, setMeal } = useMeal();
  const [customOpen, setCustomOpen] = useState(false);
  const results = useMemo(
    () => searchFoods(q, customs, profile.allergies),
    [q, customs, profile.allergies],
  );
  const recent = useMemo(() => {
    const names: string[] = [];
    for (const log of [...logs].reverse()) {
      if (!names.includes(log.name)) names.push(log.name);
      if (names.length >= 6) break;
    }
    return names;
  }, [logs]);

  function choose(f: Food) {
    setPicked(f);
    setAmount(f.portion);
  }

  function commit() {
    if (!picked || amount <= 0) return;
    addLogs([
      {
        date,
        meal,
        name: picked.name,
        amount,
        ref: picked.ref,
        per100: picked.nutrients,
        foodId: picked.id,
        source: "search",
      },
    ]);
    setFlash(tr(lang, "記録しました", "Logged"));
    setPicked(null);
  }

  const preview = picked ? scaleNutrients(picked.nutrients, amount) : null;
  const caution = picked ? cautionFor(picked, profile.conditions, lang) : null;

  return (
    <div className="flex flex-col gap-4">
      <input
        className="morph-input"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={tr(lang, "鶏むね、おにぎり、ナシレマ", "chicken, rice ball, nasi lemak")}
        aria-label={tr(lang, "食品検索", "Search foods")}
      />
      {profile.allergies.length ? (
        <p className="text-xs text-muted">
          {tr(lang, "除外中", "Hiding")}: {profile.allergies.join(", ")}
        </p>
      ) : null}
      {!q && recent.length ? (
        <div className="flex flex-wrap gap-2">
          {recent.map((name) => (
            <Btn key={name} onClick={() => setQ(name)}>
              {name}
            </Btn>
          ))}
        </div>
      ) : null}
      <ul className="morph morph-card overflow-hidden p-0">
        {results.map((f) => (
          <li key={f.id} className="border-b border-line last:border-b-0">
            <button type="button" className="flex min-h-11 w-full items-center justify-between px-3 text-left text-sm" onClick={() => choose(f)}>
              <span>
                {foodTitle(f, lang)}
                <span className="ml-2 text-xs text-faint">{f.portionLabel}</span>
              </span>
              {profile.hideCalories ? null : (
                <span className="tabular-nums text-muted">
                  {fmt((f.nutrients.kcal * f.portion) / 100, 0)}
                </span>
              )}
            </button>
          </li>
        ))}
        {results.length === 0 ? (
          <li className="px-3 py-4 text-sm text-muted">{tr(lang, "該当する食品がありません。マイ食品として登録できます。", "No match. You can save it as a custom food.")}</li>
        ) : null}
      </ul>
      {picked && preview ? (
        <div className="rounded-xl border border-line bg-surface p-4">
          <p className="font-medium">{foodTitle(picked, lang)}</p>
          {picked.note ? <p className="mt-1 text-xs text-muted">{picked.note}</p> : null}
          {caution ? <p className="mt-1 text-xs text-warn">{caution}</p> : null}
          <div className="mt-3 grid grid-cols-2 gap-3">
            <Field label={picked.ref === "serving" ? tr(lang, "人前", "Servings") : tr(lang, "グラム", "Grams")}>
              <input
                className={controlClass}
                type="number"
                min={0}
                step={picked.ref === "serving" ? 0.5 : 1}
                value={picked.ref === "serving" ? amount / 100 : amount}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setAmount(picked.ref === "serving" ? v * 100 : v);
                }}
              />
            </Field>
            <div className="text-sm text-muted">
              <p className="tabular-nums">
                {profile.hideCalories ? "" : `${fmt(preview.kcal, 0)} kcal`}
              </p>
              {profile.hideMacros ? null : (
                <p className="tabular-nums">
                  P {fmtMacro(preview.protein)} / F {fmtMacro(preview.fat)} / C {fmtMacro(preview.carbs)}
                </p>
              )}
            </div>
          </div>
          <div className="mt-3">
            <MealPick meal={meal} setMeal={setMeal} />
          </div>
          <Btn className="mt-3 w-full" variant="primary" onClick={commit}>
            {tr(lang, "追加", "Add")}
          </Btn>
        </div>
      ) : null}
      <Btn variant="ghost" onClick={() => setCustomOpen((v) => !v)}>
        {tr(lang, "マイ食品", "Custom food")}
      </Btn>
      {customOpen ? (
        <CustomFoodForm
          onSave={(food) => {
            addCustoms([food]);
            choose(food);
            setCustomOpen(false);
            setFlash(tr(lang, "食品を登録しました", "Food saved"));
          }}
        />
      ) : null}
    </div>
  );
}

function cautionFor(food: Food, conditions: string[], lang: "ja" | "en") {
  const portionK = ((food.nutrients.vitaminK ?? 0) * food.portion) / 100;
  const portionPot = ((food.nutrients.potassium ?? 0) * food.portion) / 100;
  const portionCarb = ((food.nutrients.carbs ?? 0) * food.portion) / 100;
  if (conditions.includes("warfarin") && portionK > 80) {
    return tr(lang, "ビタミンKが多めです。摂取量を急に変えないでください。", "Higher in vitamin K. Keep the amount steady if you take warfarin.");
  }
  if (conditions.includes("kidney") && portionPot > 400) {
    return tr(lang, "カリウムが多めです。制限がある場合は医師に確認してください。", "Higher in potassium. Check with your doctor if you are restricted.");
  }
  if (conditions.includes("diabetes") && portionCarb > 40) {
    return tr(lang, "炭水化物が多めです。", "Higher in carbohydrate.");
  }
  return null;
}

function CustomFoodForm({ onSave }: { onSave: (food: Food) => void }) {
  const lang = useLedger((s) => s.profile.lang);
  const [name, setName] = useState("");
  const [kcal, setKcal] = useState(100);
  const [protein, setProtein] = useState(0);
  const [fat, setFat] = useState(0);
  const [carbs, setCarbs] = useState(0);
  const [fiber, setFiber] = useState(0);
  const [sodium, setSodium] = useState(0);
  return (
    <form
      className="grid grid-cols-2 gap-3 rounded-xl border border-line bg-surface p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        const nutrients: Nutrients = { kcal, protein, fat, carbs };
        if (fiber) nutrients.fiber = fiber;
        if (sodium) nutrients.sodium = sodium;
        onSave({
          id: `custom-${crypto.randomUUID()}`,
          name: name.trim(),
          en: name.trim(),
          category: "staple",
          region: "jp",
          ref: "100g",
          portion: 100,
          portionLabel: "100g",
          nutrients,
          allergens: [],
          tags: [],
          aliases: [],
          origin: "custom",
        });
      }}
    >
      <div className="col-span-2">
        <Field label={tr(lang, "名前（100gあたり）", "Name (per 100 g)")}>
          <input className={controlClass} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
      </div>
      {(
        [
          [tr(lang, "kcal", "kcal"), kcal, setKcal],
          [tr(lang, "たんぱく質", "Protein"), protein, setProtein],
          [tr(lang, "脂質", "Fat"), fat, setFat],
          [tr(lang, "炭水化物", "Carbs"), carbs, setCarbs],
          [tr(lang, "食物繊維", "Fiber"), fiber, setFiber],
          [tr(lang, "ナトリウム mg", "Sodium mg"), sodium, setSodium],
        ] as [string, number, (n: number) => void][]
      ).map(([label, value, set]) => (
        <Field key={label} label={label}>
          <input className={controlClass} type="number" value={value} onChange={(e) => set(Number(e.target.value))} />
        </Field>
      ))}
      <div className="col-span-2">
        <Btn type="submit" variant="primary" className="w-full">
          {tr(lang, "登録して追加", "Save and add")}
        </Btn>
      </div>
    </form>
  );
}

function CodePane({ date }: { date: string }) {
  const lang = useLedger((s) => s.profile.lang);
  const lookup = useServerFn(lookupBarcode);
  const [code, setCode] = useState("");
  const [camera, setCamera] = useState(false);
  const [issue, setIssue] = useState<CameraIssue>();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<BarcodeLookup>();
  const [manual, setManual] = useState(false);
  const [labelCapture, setLabelCapture] = useState(false);
  const generation = useRef(0);

  useEffect(() => () => { generation.current += 1; }, []);

  const lookupCode = useCallback(async (value: string) => {
    const seq = ++generation.current;
    setCamera(false);
    setManual(false);
    setLabelCapture(false);
    setIssue(undefined);
    setResult(undefined);
    const clean = normalizeBarcode(value);
    if (!clean) {
      setBusy(false);
      setResult({ kind: "invalid" });
      return;
    }
    setCode(clean);
    setBusy(true);
    try {
      const response = await lookup({ data: { code: clean } });
      if (generation.current === seq) setResult(response);
    } catch {
      if (generation.current === seq) setResult({ kind: "unavailable" });
    } finally {
      if (generation.current === seq) setBusy(false);
    }
  }, [lookup]);
  const closeCamera = useCallback((value?: CameraIssue) => {
    setCamera(false);
    setIssue(value);
  }, []);
  const scanned = useCallback((value: string) => {
    void lookupCode(value);
  }, [lookupCode]);

  function resetLookup() {
    generation.current += 1;
    setResult(undefined);
    setBusy(false);
    setIssue(undefined);
  }

  const found = result?.kind === "found" ? result.product : undefined;
  const note = issue === "denied"
    ? tr(lang, "カメラが許可されていません。ブラウザの設定を確認するか、番号を入力してください。", "Camera permission was denied. Check the browser settings or type the number.")
    : issue === "timeout"
      ? tr(lang, "読み取れませんでした。明るい所で再試行するか、番号を入力してください。", "No barcode read. Try again in better light or type the number.")
      : issue === "unavailable"
        ? tr(lang, "この環境ではカメラを開けません。番号でも検索できます。", "The camera isn't available here. You can type the number instead.")
        : result?.kind === "invalid"
          ? tr(lang, "番号を確認してください。8・12・13桁のJAN/EAN/UPCに対応しています。", "Check the number. JAN/EAN/UPC codes with 8, 12 or 13 digits are supported.")
          : result?.kind === "missing"
            ? tr(lang, "この商品は Open Food Facts で見つかりませんでした。", "This product is not listed in Open Food Facts.")
            : result?.kind === "incomplete"
              ? tr(lang, "この商品のカロリー・PFCの一部が未登録です。パッケージの表示を入力できます。", "Some nutrition values are missing. You can enter them from the package.")
              : result?.kind === "rateLimited"
                ? tr(lang, "検索が混み合っています。少し待って再試行するか、栄養表示を手入力してください。", "Lookup is busy. Wait and retry, or enter the nutrition label.")
                : result?.kind === "unavailable"
                  ? tr(lang, "商品データを取得できませんでした。通信を確認して再試行するか、栄養表示を手入力してください。", "Could not reach the product database. Check your connection and retry, or enter the nutrition label.")
                  : "";

  return (
    <div className="mx-auto grid max-w-2xl gap-4">
      <p role="status" className="sr-only">
        {found ? tr(lang, `商品が見つかりました：${found.name}`, `Product found: ${found.name}`) : ""}
      </p>
      {found && !manual ? <PackagedFoodRecord key={found.code} date={date} product={found} /> : null}
      <section className="rounded-xl border border-line bg-surface p-4">
        <h2 className="text-base">{tr(lang, "商品のバーコード", "Product barcode")}</h2>
        <p className="mt-1 text-sm text-muted">
          {tr(lang, "日本・マレーシアを含む商品データを検索します。カメラ映像は端末の外に送信しません。", "Search packaged foods including Japan and Malaysia. Camera video stays on your device.")}
        </p>
        <Btn
          className="mt-4 w-full"
          variant="primary"
          onClick={() => {
            if (camera) closeCamera();
            else {
              resetLookup();
              setManual(false);
              setLabelCapture(false);
              setCamera(true);
            }
          }}
        >
          <ScanBarcode size={19} aria-hidden="true" />
          {camera ? tr(lang, "カメラを閉じる", "Close camera") : tr(lang, "カメラでスキャン", "Scan with camera")}
        </Btn>
        {camera ? <BarcodeCamera lang={lang} onRead={scanned} onClose={closeCamera} /> : null}
        <form className="mt-4 flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); void lookupCode(code); }}>
          <div className="min-w-0 flex-1">
            <Field label={tr(lang, "バーコード番号", "Barcode number")}>
              <input
                className={controlClass}
                type="text"
                autoComplete="off"
                inputMode="numeric"
                maxLength={24}
                value={code}
                onChange={(e) => { resetLookup(); setCode(e.target.value); }}
                placeholder={tr(lang, "JAN / EAN / UPC", "JAN / EAN / UPC")}
              />
            </Field>
          </div>
          <Btn type="submit" disabled={busy}>{tr(lang, "番号で検索", "Look up by code")}</Btn>
        </form>
        {busy || note ? (
          <p className="mt-3 text-sm text-muted" role="status">
            {busy ? tr(lang, "商品を検索しています…", "Looking up the product…") : note}
          </p>
        ) : null}
        {result?.kind === "incomplete" ? (
          <p className="mt-2 text-xs text-muted">
            {result.name ? result.name + "・" : ""}
            <BarcodeSource code={result.code} lang={lang} />
          </p>
        ) : null}
      </section>
      <div className="grid gap-2 sm:grid-cols-2">
        <Btn
          aria-expanded={manual && labelCapture}
          onClick={() => {
            closeCamera();
            generation.current += 1;
            setBusy(false);
            setManual(true);
            setLabelCapture(!labelCapture);
          }}
        >
          <Camera size={17} aria-hidden="true" />{tr(lang, "成分表の写真から入力", "Read the nutrition label")}
        </Btn>
        <Btn aria-expanded={manual && !labelCapture} onClick={() => {
          if (!manual) {
            closeCamera();
            generation.current += 1;
            setBusy(false);
          }
          setManual(labelCapture || !manual);
          setLabelCapture(false);
        }}>
          {manual && !labelCapture ? tr(lang, "手入力を閉じる", "Close manual entry") : tr(lang, "栄養表示を手入力", "Enter nutrition label")}
        </Btn>
      </div>
      {manual ? <PackagedFoodRecord key={found?.code ?? code} date={date} labelCapture={labelCapture} manualName={
        found?.name ?? (result?.kind === "incomplete" ? result.name : undefined)
      } /> : null}
    </div>
  );
}

function BarcodeSource({ code, lang }: { code: string; lang: "ja" | "en" }) {
  return (
    <a className="underline underline-offset-2" href={`https://world.openfoodfacts.org/product/${code}`} target="_blank" rel="noreferrer">
      {tr(lang, "出典：Open Food Facts", "Source: Open Food Facts")}
    </a>
  );
}

type LabelEntry = {
  basis: LabelBasis | "";
  values: LabelFormValues;
  amount: string;
  amountEdited: boolean;
  feedback?: { conflict: boolean; filled: number; converted: boolean };
};

function PackagedFoodRecord({ date, product, manualName, labelCapture }: {
  date: string;
  product?: BarcodeProduct;
  manualName?: string;
  labelCapture?: boolean;
}) {
  const profile = useLedger((s) => s.profile);
  const addLogs = useLedger((s) => s.addLogs);
  const setFlash = useLedger((s) => s.setFlash);
  const { meal, setMeal } = useMeal();
  const lang = profile.lang;
  const [entry, setEntry] = useState<LabelEntry>({
    basis: product?.basis ?? "",
    values: { kcal: "", protein: "", fat: "", carbs: "" },
    amount: "100",
    amountEdited: false,
  });
  const { basis, amount, values: input, feedback } = entry;
  const [name, setName] = useState(manualName ?? "");
  function applyLabel(draft: LabelDraft) {
    setSaved(false);
    setEntry((current) => {
      const next = mergeNutritionLabel(current, draft);
      const converted = draft.convertedFromKj && next.filled.includes("kcal");
      return {
        ...current,
        basis: next.basis,
        values: next.values,
        amount: !current.amountEdited && !current.basis && next.basis === "serving" ? "1" : current.amount,
        feedback: { conflict: next.conflict, filled: next.filled.length, converted },
      };
    });
  }
  const [saved, setSaved] = useState(false);
  const productName = product
    ? (lang === "ja" ? product.nameJa : product.nameEn) ?? product.name
    : name.trim();
  const values = product?.nutrients ?? Object.fromEntries(
    Object.entries(input).map(([key, value]) => [key, value.trim() ? Number(value) : NaN]),
  ) as Nutrients;
  const fields = [
    ["kcal", tr(lang, "エネルギー (kcal)", "Energy (kcal)")],
    ["protein", tr(lang, "たんぱく質 (g)", "Protein (g)")],
    ["fat", tr(lang, "脂質 (g)", "Fat (g)")],
    ["carbs", tr(lang, "炭水化物 (g)", "Carbohydrates (g)")],
  ] as const;
  const quantity = Number(amount);
  const adjustedAmount = basis === "serving" ? 100 * quantity : quantity;
  const displayUnit = basis === "ml" ? "mL" : basis === "serving" ? tr(lang, "食分", "servings") : "g";
  const valid = Boolean(basis && productName && Number.isFinite(quantity) && quantity > 0 && adjustedAmount <= 10_000
    && fields.every(([key]) => Number.isFinite(values[key]) && values[key] >= 0 && values[key] <= (key === "kcal" ? 1000 : 100)));
  const preview = valid ? scaleNutrients(values, adjustedAmount) : undefined;

  return (
    <form
      className="rounded-xl border border-line bg-surface p-4"
      onChange={() => setSaved(false)}
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid || saved) return;
        addLogs([{
          date, meal,
          name: productName,
          amount: adjustedAmount,
          ref: basis === "g" ? "100g" : "serving",
          per100: values,
          foodId: (product ? `off-${product.code}` : "label") + (basis === "ml" ? barcodeVolumeSuffix : ""),
          source: product ? "barcode" : "custom",
        }]);
        setSaved(true);
        setFlash(tr(lang, "記録しました", "Logged"));
      }}
    >
      <h2 className="text-base">
        {product ? productName : tr(lang, "栄養表示から記録", "Log from the nutrition label")}
      </h2>
      {product?.brand || product?.packSize ? (
        <p className="mt-1 text-xs text-muted">{[product.brand, product.packSize].filter(Boolean).join(" · ")}</p>
      ) : null}
      {product ? (
        <p className="mt-2 text-xs text-muted">
          <BarcodeSource code={product.code} lang={lang} />・{product.code}
        </p>
      ) : null}
      {product ? (
        <dl className="mt-3 grid grid-cols-2 gap-2 rounded-lg bg-bg p-3 text-sm">
          {fields.map(([key, label]) => (
            <div key={key}>
              <dt className="text-xs text-muted">{label}</dt>
              <dd className="font-semibold tabular-nums">
                {(key === "kcal" ? profile.hideCalories : profile.hideMacros) ? "–" : fmt(values[key], key === "kcal" ? 0 : 1)}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      <p className="mt-2 text-sm text-muted">
        {tr(lang, "商品名・容量・調理前後の基準が、手元の栄養表示と合うか確認してください。", "Check the name, pack size and whether the label refers to the product as sold or prepared.")}
      </p>
      {!product ? (
        <div className="mt-3">
          <Field label={tr(lang, "商品名", "Product name")}>
            <input className={controlClass} required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
        </div>
      ) : null}
      {!product && labelCapture ? <NutritionLabelCapture lang={lang} onApply={applyLabel} /> : null}
      {feedback ? (
        <p role="status" className="mt-3 text-sm text-muted">
          {feedback.conflict
            ? tr(lang, "入力済みの基準や数値は変更していません。写真の列と入力欄の基準を合わせてから反映してください。", "Your existing basis and values were kept. Match the form's basis to the label column before filling.")
            : feedback.filled > 0
              ? tr(lang, "空欄の" + feedback.filled + "項目を入力しました。元の表示と照合してから記録してください。", "Filled " + feedback.filled + " blank fields. Verify them against the label before logging.")
              : tr(lang, "入力済みの項目は変更していません。", "Your existing values were kept.")}
          {feedback.converted ? tr(lang, " エネルギーはkJからkcalに換算しました。", " Energy was converted from kJ to kcal.") : null}
        </p>
      ) : null}
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label={tr(lang, "栄養表示の基準量", "Nutrition basis")}>
          <select className={controlClass} aria-label={tr(lang, "栄養表示の基準量", "Nutrition basis")} required value={basis} disabled={Boolean(product?.basis)} onChange={(e) => {
            const choice = e.target.value as LabelBasis | "";
            setEntry((current) => ({
              ...current,
              basis: choice,
              amount: !current.amountEdited && (choice === "serving" || current.basis === "serving") ? (choice === "serving" ? "1" : "100") : current.amount,
              feedback: undefined,
            }));
          }}>
            <option value="">{tr(lang, "ラベルで基準量を確認", "Check the label to choose")}</option>
            <option value="g">100 g</option>
            <option value="ml">100 mL</option>
            {product ? null : <option value="serving">{tr(lang, "1食分", "1 serving")}</option>}
          </select>
        </Field>
        <Field label={tr(lang, "食べた量", "Amount consumed") + (basis ? ` (${displayUnit})` : "")}>
          <input className={controlClass} type="number" inputMode="decimal" required min={0.1} max={10_000} step="any" value={amount} onChange={(e) => setEntry((current) => ({ ...current, amount: e.target.value, amountEdited: true }))} />
        </Field>
      </div>
      {!product ? (
        <div className="mt-3 grid grid-cols-2 gap-2">
          {fields.map(([key, label]) => (
            <Field label={label} key={key}>
              <input className={controlClass} type="number" required inputMode="decimal" min={0} max={key === "kcal" ? 1000 : 100} step="any"
                value={input[key]} onChange={(e) => setEntry((current) => ({...current, values: {...current.values, [key]: e.target.value}}))} />
            </Field>
          ))}
        </div>
      ) : null}
      {preview && (!profile.hideCalories || !profile.hideMacros) ? (
        <p className="mt-3 text-sm text-muted tabular-nums">
          {tr(lang, "記録する栄養値：", "To be logged: ")}
          {[
            profile.hideCalories ? null : `${fmt(preview.kcal, 0)} kcal`,
            profile.hideMacros ? null : `P ${fmtMacro(preview.protein)} / F ${fmtMacro(preview.fat)} / C ${fmtMacro(preview.carbs)} g`,
          ].filter(Boolean).join(" · ")}
        </p>
      ) : null}
      <div className="mt-3">
        <MealPick meal={meal} setMeal={(m) => { setSaved(false); setMeal(m); }} />
      </div>
      <Btn className="mt-3 w-full" variant="primary" type="submit" disabled={!valid || saved}>
        {saved ? tr(lang, "記録しました", "Logged") : tr(lang, "確認して記録", "Confirm and log")}
      </Btn>
    </form>
  );
}

function PhotoPane({ date }: { date: string }) {
  const lang = useLedger((s) => s.profile.lang);
  const estimate = estimateMealPhoto;
  const [hint, setHint] = useState("");
  const [image, setImage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [drafts, setDrafts] = useState<DraftItem[]>([]);
  const { meal, setMeal } = useMeal();

  async function onFile(file: File | undefined) {
    if (!file) return;
    setImage(await compressImage(file, 768, 0.7));
    setDrafts([]);
    setNote("");
  }

  async function run() {
    if (!image) return;
    setBusy(true);
    setNote("");
    try {
      const res = await estimate({ data: { image, lang, hint } });
      if (!res.ok) {
        setNote(res.error);
        return;
      }
      setDrafts(aiToDrafts(res.items));
      setNote(res.comment || (res.items.length ? "" : tr(lang, "品目を読み取れませんでした", "No items read")));
    } catch (error) {
      setNote(error instanceof Error ? error.message : tr(lang, "推定に失敗しました", "Estimate failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`mx-auto grid min-w-0 gap-4 lg:items-start ${drafts.length ? "lg:grid-cols-2" : "max-w-lg"}`}>
      <div>
        <label className="relative grid min-h-52 cursor-pointer place-items-center overflow-hidden rounded-xl bg-[#e4e6eb] text-muted focus-within:ring-2 focus-within:ring-ink">
          <input
            className="sr-only"
            type="file"
            accept="image/*"
            capture="environment"
            aria-label={tr(lang, "食事の写真を選択", "Select a meal photo")}
            onChange={(e) => void onFile(e.target.files?.[0])}
          />
          {image ? (
            <>
              <img src={image} alt={tr(lang, "選択した食事写真", "Selected meal photo")} className="max-h-96 w-full object-contain" />
              <span className="absolute top-3 right-3 flex items-center gap-1.5 rounded-full bg-black/65 px-3 py-2 text-xs text-white">
                <ImagePlus size={16} aria-hidden="true" />{tr(lang, "変更", "Change")}
              </span>
            </>
          ) : (
            <span className="flex flex-col items-center gap-2 pb-4 text-sm font-medium text-ink">
              <span className="grid size-14 place-items-center rounded-full bg-surface shadow-sm">
                <Camera size={26} aria-hidden="true" className="text-energy" />
              </span>
              {tr(lang, "食事の写真を選択", "Select a meal photo")}
            </span>
          )}
        </label>
        <div className="relative -mt-5 flex flex-col gap-3 rounded-xl bg-surface p-4">
          <p className="text-sm text-muted">
            {tr(lang, "写真からカロリーを推定します。内容を確認してから記録されます。", "Estimates calories from a photo. Nothing is logged until you confirm.")}
          </p>
          <input
            className={controlClass}
            value={hint}
            onChange={(e) => setHint(e.target.value)}
            aria-label={tr(lang, "食事のヒント（任意）", "Optional meal hint")}
            placeholder={tr(lang, "ヒント（任意）例: 定食、大盛", "Optional hint")}
          />
          <Btn variant="primary" disabled={!image || busy} onClick={() => void run()}>
            {busy ? tr(lang, "解析中", "Reading") : tr(lang, "カロリーを推定", "Estimate")}
          </Btn>
          {note ? <p role="status" className="text-sm text-muted">{note}</p> : null}
        </div>
      </div>
      <DraftList date={date} drafts={drafts} setDrafts={setDrafts} meal={meal} setMeal={setMeal} source="photo" />
    </div>
  );
}

function TextPane({ date }: { date: string }) {
  const lang = useLedger((s) => s.profile.lang);
  const customs = useLedger((s) => s.customs);
  const interpret = interpretMeal;
  const [text, setText] = useState("");
  const [drafts, setDrafts] = useState<DraftItem[]>([]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const { meal, setMeal } = useMeal();
  const library = useMemo(() => [...customs, ...FOODS], [customs]);

  function localParse() {
    const found = parseMealText(text, library, meal).map((d) => ({ ...d, note: undefined }));
    setDrafts(found);
    setNote(found.length ? "" : tr(lang, "登録食品に一致しませんでした。AIで解析できます。", "No library match. You can ask AI to interpret."));
  }

  function listen() {
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRec;
      webkitSpeechRecognition?: new () => SpeechRec;
    };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) {
      setNote(tr(lang, "このブラウザは音声入力に未対応です。", "This browser has no speech input."));
      return;
    }
    const rec = new Ctor();
    rec.lang = lang === "ja" ? "ja-JP" : "en-US";
    rec.interimResults = false;
    rec.onresult = (ev) => {
      const said = ev.results[0]?.[0]?.transcript ?? "";
      setText((t) => (t ? `${t} ${said}` : said));
      setListening(false);
    };
    rec.onerror = () => {
      setListening(false);
      setNote(tr(lang, "音声を取得できませんでした。", "Could not hear speech."));
    };
    rec.onend = () => setListening(false);
    setListening(true);
    rec.start();
  }

  async function ai() {
    setBusy(true);
    try {
      const res = await interpret({ data: { text, lang } });
      if (!res.ok) {
        setNote(res.error);
        return;
      }
      setDrafts(aiToDrafts(res.items));
      setNote(res.comment);
    } catch (error) {
      setNote(error instanceof Error ? error.message : tr(lang, "解析に失敗しました", "Could not interpret"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-3">
      <textarea
        className={`${controlClass} min-h-16 py-2 sm:h-28`}
        value={text}
        onChange={(e) => setText(e.target.value)}
        aria-label={tr(lang, "食事の内容", "Meal description")}
        placeholder={tr(lang, "鶏胸肉200gとご飯", "200 g chicken breast and rice")}
      />
      <div className="flex flex-wrap gap-2">
        <Btn onClick={listen}>{listening ? tr(lang, "認識中", "Listening") : tr(lang, "音声入力", "Voice")}</Btn>
        <Btn variant="primary" onClick={localParse}>{tr(lang, "食品データで入力", "Match foods")}</Btn>
        <Btn disabled={busy || text.trim().length < 2} onClick={() => void ai()}>
          {tr(lang, "AIで解析", "Interpret with AI")}
        </Btn>
      </div>
      {note ? <p className="text-sm text-muted">{note}</p> : null}
      <DraftList date={date} drafts={drafts} setDrafts={setDrafts} meal={meal} setMeal={setMeal} source="text" />
    </div>
  );
}

type SpeechRec = {
  lang: string;
  interimResults: boolean;
  start: () => void;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
};

function DraftList({
  date,
  drafts,
  setDrafts,
  meal,
  setMeal,
  source,
}: {
  date: string;
  drafts: DraftItem[];
  setDrafts: (d: DraftItem[]) => void;
  meal: Meal;
  setMeal: (m: Meal) => void;
  source: "photo" | "text" | "recipe";
}) {
  const { lang, hideCalories, hideMacros } = useLedger((s) => s.profile);
  const addLogs = useLedger((s) => s.addLogs);
  const setFlash = useLedger((s) => s.setFlash);
  if (!drafts.length) return null;
  const ready = drafts.filter((d) => d.amount > 0 && d.name.trim());
  const total = sumNutrients(ready.map((d) => scaleNutrients(d.per100, d.amount)));
  const split = macroBreakdown(lang, total);
  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <div className="mb-3 border-b border-line pb-3">
        <h2 className="text-sm">{tr(lang, "記録内容の確認", "Review your meal")}</h2>
        {hideCalories ? null : (
          <p className="mt-1 text-sm tabular-nums text-muted">
            <strong className="text-3xl font-bold text-ink">{fmt(total.kcal, 0)}</strong> kcal
          </p>
        )}
        {hideMacros ? null : (
          <>
            <div aria-hidden="true" className="mt-2 flex h-2.5 gap-0.5 overflow-hidden rounded-full">
              {split.filter((m) => m.value > 0).map((m) => (
                <span key={m.name} className="rounded-full" style={{ flexGrow: m.value, background: m.color }} />
              ))}
            </div>
            <div className="mt-2 grid grid-cols-3 gap-1 text-xs">
              {split.map((m) => (
                <div key={m.name}>
                  <p className="flex flex-wrap items-center gap-1 text-muted">
                    <i className="size-1.5 rounded-full" style={{ background: m.color }} />{m.name}
                  </p>
                  <p className="mt-1 font-semibold tabular-nums">{fmtMacro(m.grams)} g</p>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
      <ul className="flex flex-col gap-3">
        {drafts.map((d, i) => {
          const n = scaleNutrients(d.per100, d.amount);
          return (
            <li key={i} className="grid grid-cols-2 gap-x-2 gap-y-1">
              <input
                className={controlClass}
                aria-label={tr(lang, `食品名 ${i + 1}`, `Food ${i + 1}`)}
                value={d.name}
                onChange={(e) => {
                  const next = drafts.slice();
                  next[i] = { ...d, name: e.target.value };
                  setDrafts(next);
                }}
              />
              <input
                className={controlClass}
                type="number"
                aria-label={tr(lang, `分量 ${i + 1}`, `Amount ${i + 1}`)}
                value={Math.round(d.amount)}
                onChange={(e) => {
                  const next = drafts.slice();
                  next[i] = { ...d, amount: Number(e.target.value) };
                  setDrafts(next);
                }}
              />
              <p className="col-span-2 text-xs tabular-nums text-muted">
                {[
                  hideCalories ? null : `${fmt(n.kcal, 0)} kcal`,
                  hideMacros ? null : `P ${fmtMacro(n.protein)} F ${fmtMacro(n.fat)} C ${fmtMacro(n.carbs)}`,
                  d.note,
                ].filter(Boolean).join(" · ")}
              </p>
            </li>
          );
        })}
      </ul>
      <div className="mt-3">
        <MealPick meal={meal} setMeal={setMeal} />
      </div>
      <Btn
        className="mt-2 w-full"
        variant="primary"
        onClick={() => {
          addLogs(
            ready.map((d) => ({
              date,
              meal,
              name: d.name.trim(),
              amount: d.amount,
              ref: d.ref,
              per100: d.per100,
              foodId: d.foodId,
              source,
            })),
          );
          setDrafts([]);
          setFlash(tr(lang, "記録しました", "Logged"));
        }}
      >
        {tr(lang, "まとめて追加", "Log all")}
      </Btn>
    </div>
  );
}

function aiToDrafts(items: { name: string; grams: number; kcal: number; protein: number; fat: number; carbs: number; fiber?: number; sugar?: number; sodium?: number; confidence?: string }[]): DraftItem[] {
  return items.map((item) => {
    const g = item.grams || 100;
    const per100: Nutrients = {
      kcal: (item.kcal * 100) / g,
      protein: (item.protein * 100) / g,
      fat: (item.fat * 100) / g,
      carbs: (item.carbs * 100) / g,
    };
    if (item.fiber !== undefined) per100.fiber = (item.fiber * 100) / g;
    if (item.sugar !== undefined) per100.sugar = (item.sugar * 100) / g;
    if (item.sodium !== undefined) per100.sodium = (item.sodium * 100) / g;
    return { name: item.name, amount: g, ref: "100g", per100, note: item.confidence };
  });
}

const MICRO_LINE: Record<MicroKey, [string, string, string]> = {
  fiber: ["食物繊維", "Fiber", "g"],
  sugar: ["糖質", "Sugar", "g"],
  saturatedFat: ["飽和脂肪酸", "Saturated fat", "g"],
  sodium: ["ナトリウム", "Sodium", "mg"],
  cholesterol: ["コレステロール", "Cholesterol", "mg"],
  potassium: ["カリウム", "Potassium", "mg"],
  calcium: ["カルシウム", "Calcium", "mg"],
  iron: ["鉄", "Iron", "mg"],
  magnesium: ["マグネシウム", "Magnesium", "mg"],
  zinc: ["亜鉛", "Zinc", "mg"],
  phosphorus: ["リン", "Phosphorus", "mg"],
  vitaminA: ["ビタミンA", "Vitamin A", "µg"],
  vitaminC: ["ビタミンC", "Vitamin C", "mg"],
  vitaminD: ["ビタミンD", "Vitamin D", "µg"],
  vitaminE: ["ビタミンE", "Vitamin E", "mg"],
  vitaminK: ["ビタミンK", "Vitamin K", "µg"],
  vitaminB1: ["ビタミンB1", "Vitamin B1", "mg"],
  vitaminB2: ["ビタミンB2", "Vitamin B2", "mg"],
  vitaminB6: ["ビタミンB6", "Vitamin B6", "mg"],
  vitaminB12: ["ビタミンB12", "Vitamin B12", "µg"],
  folate: ["葉酸", "Folate", "µg"],
};

function dishTotals(items: RecipeItem[]) {
  return sumNutrients(items.map((item) => scaleNutrients(item.per100, item.amount)));
}

function NutrientLines({ n, lang }: { n: Nutrients; lang: "ja" | "en" }) {
  const rows: [string, string][] = [
    [tr(lang, "カロリー", "Calories"), `${fmt(n.kcal, 0)} kcal`],
    [tr(lang, "たんぱく質", "Protein"), `${fmtMacro(n.protein)} g`],
    [tr(lang, "脂質", "Fat"), `${fmtMacro(n.fat)} g`],
    [tr(lang, "炭水化物", "Carbs"), `${fmtMacro(n.carbs)} g`],
  ];
  if ((n.sodium ?? 0) > 0) {
    rows.push([tr(lang, "食塩相当量", "Salt"), `${fmt(((n.sodium ?? 0) * 2.54) / 1000, 1)} g`]);
  }
  for (const key of MICRO_KEYS) {
    const value = n[key];
    if (key === "sodium" || typeof value !== "number" || value <= 0) continue;
    const [ja, en, unit] = MICRO_LINE[key];
    const digits = unit === "g" ? 1 : value < 10 ? 2 : 0;
    rows.push([tr(lang, ja, en), `${fmt(value, digits)} ${unit}`]);
  }
  return (
    <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-2 border-b border-line py-1">
          <dt className="text-muted">{label}</dt>
          <dd className="tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function RecipePane({ date }: { date: string }) {
  const lang = useLedger((s) => s.profile.lang);
  const recipes = useLedger((s) => s.recipes);
  const saveRecipe = useLedger((s) => s.saveRecipe);
  const updateRecipe = useLedger((s) => s.updateRecipe);
  const removeRecipe = useLedger((s) => s.removeRecipe);
  const addLogs = useLedger((s) => s.addLogs);
  const customs = useLedger((s) => s.customs);
  const setFlash = useLedger((s) => s.setFlash);
  const importUrl = importRecipeUrl;
  const [name, setName] = useState("自炊A");
  const [servings, setServings] = useState(1);
  const [eaten, setEaten] = useState(1);
  const [q, setQ] = useState("");
  const [items, setItems] = useState<RecipeItem[]>([]);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const { meal, setMeal } = useMeal();
  const hits = searchFoods(q, customs, []).slice(0, 8);
  const total = dishTotals(items);
  const each = divideNutrients(total, servings);
  const title = name.trim() || "自炊A";

  function addFood(f: Food) {
    setItems((list) => [...list, { name: f.name, amount: f.portion, ref: f.ref, per100: f.nutrients }]);
    setQ("");
  }

  function setAmount(index: number, shown: number) {
    setItems((list) =>
      list.map((item, i) => {
        if (i !== index) return item;
        const amount = item.ref === "serving" ? shown * 100 : shown;
        return { ...item, amount: Number.isFinite(amount) ? Math.max(0, amount) : item.amount };
      }),
    );
  }

  function saveDish() {
    if (!items.length) return;
    const recipe = { name: title, servings: Math.max(1, servings), items };
    if (editing) updateRecipe(editing, recipe);
    else setEditing(saveRecipe(recipe));
    setFlash(tr(lang, "自炊を保存しました", "Home cooking saved"));
  }

  function logDish() {
    if (!items.length) return;
    addLogs([
      {
        date,
        meal,
        name: title,
        amount: Math.max(0.25, eaten) * 100,
        ref: "serving",
        per100: each,
        source: "recipe",
      },
    ]);
    setFlash(tr(lang, `${title}を記録しました`, `Logged ${title}`));
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted">
        {tr(lang, "材料を入れると、1品の栄養を計算します。", "Add ingredients to total one dish.")}
      </p>
      <div className="grid grid-cols-2 gap-3">
        <Field label={tr(lang, "自炊名", "Dish name")}>
          <input className={controlClass} value={name} onChange={(e) => setName(e.target.value)} placeholder="自炊A" />
        </Field>
        <Field label={tr(lang, "作った人分", "Servings made")}>
          <input
            className={controlClass}
            type="number"
            min={1}
            step={1}
            value={servings}
            onChange={(e) => setServings(Math.max(1, Number(e.target.value) || 1))}
          />
        </Field>
      </div>
      <Field label={tr(lang, "材料を追加", "Add an ingredient")}>
        <input
          className={controlClass}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={tr(lang, "鶏むね肉、ごはん、玉ねぎ", "chicken, rice, onion")}
        />
      </Field>
      {q.trim() ? (
        <ul className="overflow-hidden rounded-lg border border-line bg-surface">
          {hits.length ? (
            hits.map((f) => (
              <li key={f.id} className="border-b border-line last:border-b-0">
                <button type="button" className="flex min-h-11 w-full items-center justify-between px-3 text-left text-sm" onClick={() => addFood(f)}>
                  <span>{foodTitle(f, lang)}</span>
                  <span className="text-xs text-muted">{tr(lang, "追加", "Add")}</span>
                </button>
              </li>
            ))
          ) : (
            <li className="px-3 py-3 text-sm text-muted">{tr(lang, "該当する食品がありません", "No match")}</li>
          )}
        </ul>
      ) : null}

      <section className="rounded-xl border border-line bg-surface p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-medium">{title}</h2>
          {editing ? (
            <button
              type="button"
              className="text-xs text-muted"
              onClick={() => {
                setEditing(null);
                setName("自炊A");
                setItems([]);
                setServings(1);
                setEaten(1);
              }}
            >
              {tr(lang, "新しく作る", "New dish")}
            </button>
          ) : null}
        </div>
        {items.length ? (
          <ul className="mt-2">
            {items.map((item, i) => {
              const shown = item.ref === "serving" ? item.amount / 100 : item.amount;
              const part = scaleNutrients(item.per100, item.amount);
              return (
                <li key={`${item.name}-${i}`} className="flex items-center gap-2 border-b border-line py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">{item.name}</p>
                    <p className="text-xs tabular-nums text-faint">{fmt(part.kcal, 0)} kcal</p>
                  </div>
                  <input
                    className="h-10 w-16 rounded-md border border-line bg-bg px-2 text-right text-sm tabular-nums"
                    type="number"
                    min={0}
                    step={item.ref === "serving" ? 0.5 : 1}
                    value={Number(shown.toFixed(2))}
                    aria-label={item.name}
                    onChange={(e) => setAmount(i, Number(e.target.value))}
                  />
                  <span className="w-8 text-xs text-muted">{item.ref === "serving" ? tr(lang, "人前", "srv") : "g"}</span>
                  <button
                    type="button"
                    className="text-xs text-muted"
                    onClick={() => setItems(items.filter((_, j) => j !== i))}
                  >
                    {tr(lang, "削除", "Remove")}
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-muted">{tr(lang, "まだ材料がありません", "No ingredients yet")}</p>
        )}
      </section>

      <div className="grid gap-3 sm:grid-cols-2">
        <section className="rounded-xl border border-line bg-surface p-4">
          <h2 className="mb-2 text-sm font-medium">{tr(lang, "全体", "Whole dish")}</h2>
          <NutrientLines n={total} lang={lang} />
        </section>
        <section className="rounded-xl border border-line bg-surface p-4">
          <h2 className="mb-2 text-sm font-medium">{tr(lang, "1人分", "Per serving")}</h2>
          <NutrientLines n={each} lang={lang} />
        </section>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Field label={tr(lang, "食べた人分", "Servings eaten")}>
          <input
            className={controlClass}
            type="number"
            min={0.25}
            step={0.5}
            value={eaten}
            onChange={(e) => setEaten(Math.max(0.25, Number(e.target.value) || 1))}
          />
        </Field>
        <div className="flex items-end">
          <MealPick meal={meal} setMeal={setMeal} />
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Btn variant="primary" onClick={logDish} disabled={!items.length}>
          {tr(lang, "記録する", "Log")}
        </Btn>
        <Btn onClick={saveDish} disabled={!items.length}>
          {editing ? tr(lang, "上書き保存", "Update") : tr(lang, "自炊を保存", "Save dish")}
        </Btn>
      </div>
      <p className="text-xs text-faint">
        {tr(lang, "記録すると、材料をばらさず自炊名の1品として残ります。微量栄養素はデータがある材料だけ合計します。", "Logging keeps the dish as one item. Micronutrients add up only where an ingredient has a value.")}
      </p>

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setBusy(true);
          void importUrl({ data: { url, lang } })
            .then((res) => {
              if (!res.ok) {
                setNote(res.error);
                return;
              }
              if (res.title) setName(res.title);
              if ("servings" in res && typeof res.servings === "number" && res.servings >= 1) {
                setServings(res.servings);
              }
              setItems(
                res.items.map((item) => {
                  if ("per100" in item && item.per100) {
                    return {
                      name: item.name,
                      amount: "amount" in item && typeof item.amount === "number" ? item.amount : item.grams,
                      ref: "ref" in item && item.ref === "serving" ? "serving" : "100g",
                      per100: item.per100,
                    } as RecipeItem;
                  }
                  const draft = aiToDrafts([item])[0];
                  return { name: draft.name, amount: draft.amount, ref: draft.ref, per100: draft.per100 };
                }),
              );
              const missed = "missed" in res && Array.isArray(res.missed) ? res.missed : [];
              setNote(
                res.items.length
                  ? missed.length
                    ? tr(lang, `入れた材料のほか、次は見当たりません: ${missed.join("、")}`, `Added what matched. Skipped: ${missed.join(", ")}`)
                    : ""
                  : tr(lang, "材料が見つかりませんでした", "No ingredients found"),
              );
            })
            .catch((error: unknown) => {
              setNote(error instanceof Error ? error.message : tr(lang, "取得に失敗しました", "Import failed"));
            })
            .finally(() => setBusy(false));
        }}
      >
        <input className={controlClass} value={url} onChange={(e) => setUrl(e.target.value)} placeholder={tr(lang, "レシピURL（任意）", "Recipe URL, optional")} aria-label="recipe url" />
        <Btn type="submit" disabled={busy} className="shrink-0 whitespace-nowrap">
          {busy ? tr(lang, "取得中", "Loading") : tr(lang, "URLから材料", "From URL")}
        </Btn>
      </form>
      {note ? <p className="text-sm text-muted">{note}</p> : null}

      {recipes.length ? (
        <section>
          <h2 className="text-sm font-medium">{tr(lang, "保存した自炊", "Saved dishes")}</h2>
          <ul className="mt-2 flex flex-col gap-2">
            {recipes.map((recipe) => {
              const one = divideNutrients(dishTotals(recipe.items), recipe.servings);
              return (
                <li key={recipe.id} className="rounded-lg border border-line bg-surface p-3">
                  <p className="text-sm font-medium">{recipe.name}</p>
                  <p className="mt-1 text-xs text-muted">
                    {recipe.items.map((item) => item.name).join("、")}
                  </p>
                  <p className="mt-1 text-xs tabular-nums text-muted">
                    {tr(lang, "1人分", "Per serving")} {fmt(one.kcal, 0)} kcal · P {fmtMacro(one.protein)} / F {fmtMacro(one.fat)} / C {fmtMacro(one.carbs)}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Btn
                      variant="primary"
                      onClick={() => {
                        addLogs([
                          {
                            date,
                            meal,
                            name: recipe.name,
                            amount: 100,
                            ref: "serving",
                            per100: one,
                            source: "recipe",
                          },
                        ]);
                        setFlash(tr(lang, `${recipe.name}を1人分記録しました`, `Logged one serving of ${recipe.name}`));
                      }}
                    >
                      {tr(lang, "1人分を記録", "Log one serving")}
                    </Btn>
                    <Btn
                      onClick={() => {
                        setName(recipe.name);
                        setServings(recipe.servings);
                        setItems(recipe.items);
                        setEditing(recipe.id);
                      }}
                    >
                      {tr(lang, "材料を編集", "Edit ingredients")}
                    </Btn>
                    <Btn onClick={() => removeRecipe(recipe.id)}>{tr(lang, "削除", "Delete")}</Btn>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function SetsPane({ date }: { date: string }) {
  const lang = useLedger((s) => s.profile.lang);
  const templates = useLedger((s) => s.templates);
  const applyTemplate = useLedger((s) => s.applyTemplate);
  const removeTemplate = useLedger((s) => s.removeTemplate);
  const setFlash = useLedger((s) => s.setFlash);
  if (!templates.length) {
    return <p className="text-sm text-muted">{tr(lang, "今日の画面から、食べた内容をマイメニューとして保存できます。", "Save a logged day as My Menu from Today.")}</p>;
  }
  return (
    <ul className="flex flex-col gap-2">
      {templates.map((t) => (
        <li key={t.id} className="rounded-lg border border-line bg-surface p-3">
          <p className="text-sm font-medium">{t.name}</p>
          <p className="text-xs text-muted">{t.items.length} {tr(lang, "品", "items")}</p>
          <div className="mt-2 flex gap-2">
            <Btn
              variant="primary"
              onClick={() => {
                const n = applyTemplate(t.id, date);
                setFlash(tr(lang, `${n}品を入れました`, `Added ${n}`));
              }}
            >
              {tr(lang, "追加", "Add")}
            </Btn>
            <Btn onClick={() => removeTemplate(t.id)}>{tr(lang, "削除", "Delete")}</Btn>
          </div>
        </li>
      ))}
    </ul>
  );
}
