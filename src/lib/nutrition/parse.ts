import type { Food, LogItem, Meal, Nutrients, RefBasis } from "./types";
import { matchFood } from "./foods";
import { MICRO_KEYS } from "./types";

const UNIT =
  /(\d+(?:\.\d+)?)\s*(キログラム|kg|グラム|g|ml|mL|ミリリットル|個|枚|膳|杯|本|切れ)/i;

export type DraftItem = {
  name: string;
  amount: number;
  ref: RefBasis;
  per100: Nutrients;
  foodId?: string;
  note?: string;
};

export function amountFromChunk(chunk: string, food: Food | undefined) {
  const m = chunk.match(UNIT);
  if (!m) return food?.portion ?? 100;
  const n = Number(m[1]);
  const u = m[2].toLowerCase();
  if (u === "kg" || u === "キログラム") {
    return food?.ref === "serving" ? n * 100 : n * 1000;
  }
  if (u === "g" || u === "グラム" || u === "ml" || u === "ミリリットル") {
    return food?.ref === "serving" ? food.portion : n;
  }
  if (u === "膳" && food?.id === "rice") return 150 * n;
  return (food?.portion ?? 100) * n;
}

export function parseMealText(text: string, library: Food[], meal: Meal): DraftItem[] {
  const chunks = text
    .split(/[、,，.。と＆&+＋]|(?:\s+and\s+)/i)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  const items: DraftItem[] = [];
  for (const chunk of chunks) {
    const food = matchFood(chunk, library);
    if (!food) continue;
    items.push({
      name: food.name,
      amount: amountFromChunk(chunk, food),
      ref: food.ref,
      per100: food.nutrients,
      foodId: food.id,
      note: meal,
    });
  }
  return items;
}

export function interpretEdit(
  text: string,
  logs: LogItem[],
): { kind: "scale"; id: string; factor: number } | { kind: "grams"; id: string; amount: number } | { kind: "remove"; id: string } | { kind: "none" } {
  const t = text.trim();
  const times = t.match(/^(.+?)を\s*(\d+(?:\.\d+)?)\s*倍/);
  const half = t.match(/^(.+?)を半分/);
  const grams = t.match(/^(.+?)を\s*(\d+(?:\.\d+)?)\s*(?:g|グラム)/);
  const del = t.match(/^(.+?)を(?:削除|消して|やめて|抜いて)/);
  const name = (times || half || grams || del)?.[1]?.trim();
  if (!name) return { kind: "none" };
  const hit = [...logs].reverse().find((l) => l.name.includes(name) || name.includes(l.name.slice(0, Math.min(3, l.name.length))));
  if (!hit) return { kind: "none" };
  if (del) return { kind: "remove", id: hit.id };
  if (half) return { kind: "scale", id: hit.id, factor: 0.5 };
  if (times) return { kind: "scale", id: hit.id, factor: Number(times[2]) };
  if (grams) {
    const g = Number(grams[2]);
    return { kind: "grams", id: hit.id, amount: hit.ref === "serving" ? g : g };
  }
  return { kind: "none" };
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else q = false;
      } else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") {
      row.push(cell.trim());
      cell = "";
    } else if (c === "\n") {
      row.push(cell.trim());
      if (row.some((x) => x)) rows.push(row);
      row = [];
      cell = "";
    } else if (c !== "\r") cell += c;
  }
  row.push(cell.trim());
  if (row.some((x) => x)) rows.push(row);
  return rows;
}

const HEADER_MAP: Record<string, string> = {
  name: "name",
  名前: "name",
  食品名: "name",
  en: "en",
  category: "category",
  分類: "category",
  ref: "ref",
  portion: "portion",
  portion_label: "portion_label",
  kcal: "kcal",
  カロリー: "kcal",
  エネルギー: "kcal",
  protein: "protein",
  たんぱく質: "protein",
  タンパク質: "protein",
  fat: "fat",
  脂質: "fat",
  carbs: "carbs",
  炭水化物: "carbs",
  fiber: "fiber",
  食物繊維: "fiber",
  sugar: "sugar",
  糖質: "sugar",
  saturated_fat: "saturatedFat",
  飽和脂肪酸: "saturatedFat",
  sodium_mg: "sodium",
  ナトリウム: "sodium",
  cholesterol_mg: "cholesterol",
  コレステロール: "cholesterol",
  potassium_mg: "potassium",
  カリウム: "potassium",
  calcium_mg: "calcium",
  カルシウム: "calcium",
  iron_mg: "iron",
  鉄: "iron",
  magnesium_mg: "magnesium",
  マグネシウム: "magnesium",
  zinc_mg: "zinc",
  亜鉛: "zinc",
  phosphorus_mg: "phosphorus",
  リン: "phosphorus",
  vitamin_a_ug: "vitaminA",
  vitamin_c_mg: "vitaminC",
  vitamin_d_ug: "vitaminD",
  vitamin_e_mg: "vitaminE",
  vitamin_k_ug: "vitaminK",
  vitamin_b1_mg: "vitaminB1",
  vitamin_b2_mg: "vitaminB2",
  vitamin_b6_mg: "vitaminB6",
  vitamin_b12_ug: "vitaminB12",
  folate_ug: "folate",
  葉酸: "folate",
  allergens: "allergens",
  アレルゲン: "allergens",
  note: "note",
  メモ: "note",
};

export function foodsFromCsv(text: string): { foods: Food[]; error?: string } {
  const rows = parseCsv(text).filter((r) => r.some((c) => c) && !r[0].startsWith("#"));
  if (rows.length < 2) return { foods: [], error: "行が足りません" };
  const headers = rows[0].map((h) => HEADER_MAP[h.trim()] ?? h.trim());
  if (!headers.includes("name") || !headers.includes("kcal")) {
    return { foods: [], error: "name と kcal の列が必要です" };
  }
  const foods: Food[] = [];
  for (const row of rows.slice(1)) {
    const rec: Record<string, string> = {};
    headers.forEach((h, i) => {
      rec[h] = row[i] ?? "";
    });
    const kcal = Number(rec.kcal);
    if (!rec.name || !Number.isFinite(kcal)) continue;
    const nutrients: Nutrients = {
      kcal,
      protein: Number(rec.protein) || 0,
      fat: Number(rec.fat) || 0,
      carbs: Number(rec.carbs) || 0,
    };
    for (const key of MICRO_KEYS) {
      const raw = rec[key];
      if (raw !== undefined && raw !== "" && Number.isFinite(Number(raw))) {
        nutrients[key] = Number(raw);
      }
    }
    const allergens = (rec.allergens ?? "")
      .split(/[|;]/)
      .map((s) => s.trim())
      .filter(Boolean) as Food["allergens"];
    foods.push({
      id: `csv-${crypto.randomUUID()}`,
      name: rec.name,
      en: rec.en || rec.name,
      category: (rec.category as Food["category"]) || "staple",
      region: "jp",
      ref: rec.ref === "serving" ? "serving" : "100g",
      portion: Number(rec.portion) || 100,
      portionLabel: rec.portion_label || "100g",
      nutrients,
      allergens,
      tags: [],
      aliases: [],
      note: rec.note,
      origin: "custom",
    });
  }
  return { foods };
}
