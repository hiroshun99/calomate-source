import type { ButtonHTMLAttributes, ReactNode } from "react";
import type { Lang, Nutrients } from "@/lib/nutrition/types";

export function tr(lang: Lang, ja: string, en: string) {
  return lang === "en" ? en : ja;
}

export function macroBreakdown(lang: Lang, total: Nutrients) {
  return [
    { name: tr(lang, "たんぱく質", "Protein"), grams: total.protein, value: total.protein * 4, color: "var(--color-protein)" },
    { name: tr(lang, "脂質", "Fat"), grams: total.fat, value: total.fat * 9, color: "var(--color-fat)" },
    { name: tr(lang, "炭水化物", "Carbs"), grams: total.carbs, value: total.carbs * 4, color: "var(--color-carbs)" },
  ];
}

export function Btn({
  variant = "quiet",
  className = "",
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "quiet" | "ghost" }) {
  const look =
    variant === "primary"
      ? "bg-accent text-accent-fg"
      : variant === "ghost"
        ? "bg-transparent text-ink"
        : "border border-line bg-surface text-ink";
  return (
    <button
      type={type}
      className={`morph-btn inline-flex min-h-11 items-center justify-center gap-2 px-3 text-sm font-medium transition-opacity duration-150 hover:opacity-90 active:scale-[0.98] disabled:opacity-40 ${look} ${className}`}
      {...props}
    />
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs text-muted">{label}</span>
      {children}
    </label>
  );
}

export const controlClass =
  "h-11 w-full rounded-md border border-line bg-surface px-3 text-sm outline-none";

export function Shell({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full max-w-5xl px-4 pt-6 pb-[calc(7rem+env(safe-area-inset-bottom))] lg:px-8 lg:pt-9">{children}</div>;
}

export function Ring({
  ratio,
  over,
  primary,
  secondary,
}: {
  ratio: number;
  over: boolean;
  primary: string;
  secondary: string;
}) {
  const r = 61;
  const c = 2 * Math.PI * r;
  const shown = Math.max(0, Math.min(1, ratio));
  return (
    <div className="relative aspect-square w-full max-w-40 shrink-0">
      <svg viewBox="0 0 140 140" className="h-full w-full" aria-hidden="true">
        <circle cx="70" cy="70" r={r} fill="none" stroke="var(--color-line)" strokeWidth="12" />
        <circle
          cx="70"
          cy="70"
          r={r}
          fill="none"
          stroke={over ? "var(--color-warn)" : "var(--color-energy)"}
          strokeWidth="12"
          strokeLinecap={shown ? "round" : "butt"}
          strokeDasharray={`${c * shown} ${c}`}
          transform="rotate(-90 70 70)"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className={`font-display leading-none tabular-nums text-ink ${primary.length > 5 ? "text-lg" : "text-[clamp(1.25rem,6.5vw,1.8rem)]"}`}>{primary}</span>
        <span className="mt-1 text-xs text-muted">{secondary}</span>
      </div>
    </div>
  );
}

export function Bar({
  label,
  value,
  max,
  hide,
  suffix,
  tone,
}: {
  label: string;
  value: number;
  max: number;
  hide?: boolean;
  suffix: string;
  tone: "protein" | "fat" | "carbs";
}) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted">{label}</p>
      <p className="my-1 text-xs tabular-nums text-muted">
        {hide ? "–" : (
          <>
            <strong className="mr-0.5 text-lg font-bold text-ink">{Math.round(value)}</strong>
            <span>/ {Math.round(max)} {suffix}</span>
          </>
        )}
      </p>
      <div className="h-1.5 overflow-hidden rounded-full bg-line">
        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: `var(--color-${tone})` }} />
      </div>
    </div>
  );
}
