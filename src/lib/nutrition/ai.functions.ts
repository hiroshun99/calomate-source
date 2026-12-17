import type { Lang, Nutrients } from "./types";

type Input<T> = { data: T & { lang: Lang } };
type Failure = { ok: false; error: string };
type Item = {
  name: string;
  grams: number;
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
  fiber?: number;
  sugar?: number;
  sodium?: number;
  confidence?: string;
  amount?: number;
  ref?: "serving" | "100g";
  per100?: Nutrients;
};
type MealResult = Failure | { ok: true; items: Item[]; comment: string };

function disabled(lang: Lang): Failure {
  return { ok: false, error: lang === "ja" ? "この公開版では外部AI・URL取り込みを省いています。" : "External AI and URL imports are not included in this public demo." };
}

// Intentionally stay in the caller's browser. Do not send label or meal
// images, free text, or arbitrary URLs to another service in this sample.
export async function estimateMealPhoto({ data }: Input<{ image: string; hint: string }>): Promise<MealResult> {
  return disabled(data.lang);
}
export async function interpretMeal({ data }: Input<{ text: string }>): Promise<MealResult> {
  return disabled(data.lang);
}
export async function coachNote({ data }: Input<{ text: string }>): Promise<Failure | { ok: true; text: string }> {
  return disabled(data.lang);
}
export async function importRecipeUrl({ data }: Input<{ url: string }>): Promise<Failure | {
  ok: true; title: string; items: Item[]; servings?: number; missed?: string[];
}> {
  return disabled(data.lang);
}
