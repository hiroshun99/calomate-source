import { createClientOnlyFn } from "@tanstack/react-start";
import { Camera, ImagePlus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { parseNutritionLabel, type LabelDraft } from "@/lib/nutrition/label-ocr-parser";
import type { Lang } from "@/lib/nutrition/types";
import { Btn, Field, controlClass, tr } from "./ui";

type ReadLanguage = "ja" | "ms" | "en";
const readLocal = createClientOnlyFn(async (
  file: File,
  language: ReadLanguage,
  options: { signal: AbortSignal; onProgress: (ratio: number) => void },
) => (await import("@/lib/nutrition/label-ocr.client")).recognizeNutritionLabel(file, language, options));

export function NutritionLabelCapture({ lang, onApply }: { lang: Lang; onApply: (value: LabelDraft) => void }) {
  const [readLanguage, setReadLanguage] = useState<ReadLanguage>(lang === "ja" ? "ja" : "en");
  const [imageUrl, setImageUrl] = useState<string>();
  const [drafts, setDrafts] = useState<LabelDraft[]>([]);
  const [selected, setSelected] = useState("");
  const [issue, setIssue] = useState<"photo" | "unread" | "engine">();
  const [progress, setProgress] = useState<number | null>(null);
  const active = useRef<AbortController>(null);
  const section = useRef<HTMLElement>(null);
  useEffect(() => { section.current?.scrollIntoView({ block: "start" }); }, []);

  useEffect(() => () => { active.current?.abort(); }, []);
  useEffect(() => () => { if (imageUrl) URL.revokeObjectURL(imageUrl); }, [imageUrl]);

  function reset() {
    active.current?.abort();
    active.current = null;
    setProgress(null);
    setIssue(undefined);
    setDrafts([]);
    setSelected("");
    setImageUrl(undefined);
  }

  async function read(file?: File) {
    if (!file) return;
    reset();
    if (!/^image\/(jpeg|png|webp|heic|heif|avif)$/i.test(file.type) || file.size === 0 || file.size > 16 * 1024 * 1024) {
      setIssue("photo");
      return;
    }
    const controller = new AbortController();
    active.current = controller;
    setImageUrl(URL.createObjectURL(file));
    setProgress(0);
    try {
      const result = await readLocal(file, readLanguage, {
        signal: controller.signal,
        onProgress: (ratio) => { if (!controller.signal.aborted) setProgress(ratio); },
      });
      if (controller.signal.aborted) return;
      const parsed = parseNutritionLabel(result.lines.filter((l) => l.words?.length));
      if (!parsed.columns.length) {
        setIssue("unread");
        return;
      }
      setDrafts(parsed.columns);
      if (!parsed.multiple && parsed.columns.length === 1) {
        setSelected(parsed.columns[0].basis);
        onApply(parsed.columns[0]);
      }
    } catch {
      if (!controller.signal.aborted) setIssue("engine");
    } finally {
      if (active.current === controller) {
        setProgress(null);
        active.current = null;
      }
    }
  }

  const current = drafts.find((draft) => draft.basis === selected);
  const basisText = (basis: LabelDraft["basis"]) => basis === "g" ? "100 g" : basis === "ml" ? "100 mL" : tr(lang, "1食分", "1 serving");
  const blank = "—";
  const v = current?.values;
  return (
    <section ref={section} className="mt-4 scroll-mt-4 rounded-lg border border-line bg-bg p-3 sm:p-4">
      <h3 className="text-sm font-semibold">{tr(lang, "栄養成分表示を撮る", "Photograph the nutrition label")}</h3>
      <p className="mt-1 text-xs text-muted">
        {tr(lang, "成分表を明るく写し、入力された小数点・単位を元の表示と照合してください。写真は端末内で処理し、初回のみ読み取り用データを取得します。", "Photograph the label in good light. Check the decimal points and units against the original. Images stay on this device; the first use downloads the reader.")}
      </p>
      <div className="mt-3">
        <Field label={tr(lang, "ラベルの言語", "Label language")}>
          <select className={controlClass} aria-label={tr(lang, "ラベルの言語", "Label language")} value={readLanguage} onChange={(e) => { reset(); setReadLanguage(e.target.value as ReadLanguage); }}>
            <option value="ja">{tr(lang, "日本語＋英語", "Japanese + English")}</option>
            <option value="ms">{tr(lang, "マレー語＋英語", "Malay + English")}</option>
            <option value="en">{tr(lang, "英語", "English")}</option>
          </select>
        </Field>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <label className="flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-accent px-2 text-sm text-accent-fg focus-within:ring-2 focus-within:ring-ink">
          <Camera size={17} aria-hidden="true" />
          {tr(lang, "写真を撮る", "Take photo")}
          <input
            type="file"
            className="sr-only"
            aria-label={tr(lang, "成分表を撮影", "Photograph label")}
            accept="image/*"
            capture="environment"
            onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ""; void read(f); }}
          />
        </label>
        <label className="flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-line bg-surface px-2 text-sm text-ink focus-within:ring-2 focus-within:ring-ink">
          <ImagePlus size={17} aria-hidden="true" />
          {tr(lang, "画像を選ぶ", "Choose image")}
          <input
            type="file"
            className="sr-only"
            aria-label={tr(lang, "成分表の画像を選ぶ", "Choose label image")}
            accept="image/*"
            onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ""; void read(f); }}
          />
        </label>
      </div>
      {imageUrl ? <img className="mt-3 max-h-64 w-full rounded-md object-contain" src={imageUrl} alt={tr(lang, "撮影した栄養成分表示", "Selected nutrition label")} /> : null}
      {progress !== null ? (
        <div className="mt-3 flex items-center justify-between gap-2">
          <p className="text-sm text-muted" role="status">
            {tr(lang, "成分表を読み取っています…", "Reading the label…")}{progress > 0 ? " " + Math.round(progress * 100) + "%" : ""}
          </p>
          <Btn onClick={reset}>{tr(lang, "中止", "Cancel")}</Btn>
        </div>
      ) : null}
      {issue ? (
        <p className="mt-3 text-sm text-muted" role="status">
          {issue === "photo"
            ? tr(lang, "JPEGやPNGなど、16MB以下の画像を選んでください。", "Choose a JPEG, PNG or other supported image under 16 MB.")
            : issue === "unread"
              ? tr(lang, "列や数値を確認できませんでした。単位と成分表全体が写るように撮り直すか、手入力してください。", "Could not verify the column or values. Retake the photo with the full label and units visible, or enter them manually.")
              : tr(lang, "読み取りを完了できませんでした。通信や画像形式を確認して再試行するか、手入力してください。", "Could not read this photo. Check your connection and file format, or enter the values manually.")}
        </p>
      ) : null}
      {drafts.length ? (
        <div className="mt-3 space-y-2">
          <Field label={tr(lang, "写真の表示列", "Label column")}>
            <select className={controlClass} value={selected} aria-label={tr(lang, "写真の表示列", "Label column")} onChange={(e) => setSelected(e.target.value)}>
              <option value="">{tr(lang, "パッケージを見て列を選ぶ", "Choose the matching column")}</option>
              {drafts.map(({ basis }) => <option value={basis} key={basis}>{basisText(basis)}</option>)}
            </select>
          </Field>
          {v && current ? (
            <>
              <p className="text-xs text-muted tabular-nums">
                {tr(lang, "候補：", "Read: ")}{v.kcal === undefined ? blank : String(v.kcal)} kcal · P {v.protein === undefined ? blank : String(v.protein)} / F {v.fat === undefined ? blank : String(v.fat)} / C {v.carbs === undefined ? blank : String(v.carbs)} g
              </p>
              {current.convertedFromKj ? <p className="text-xs text-muted">{tr(lang, "エネルギーの候補はkJからkcalに換算しています。", "The energy suggestion is converted from kJ to kcal.")}</p> : null}
              <Btn onClick={() => onApply(current)}>
                {tr(lang, "この列の空欄を入力", "Fill blank fields from this column")}
              </Btn>
            </>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
