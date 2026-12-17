import type { Allergen, Category, Food, Nutrients, Region } from "./types";

type Extra = Omit<Nutrients, "kcal" | "protein" | "fat" | "carbs">;

function food(i: {
  id: string;
  name: string;
  en: string;
  category: Category;
  region?: Region;
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
  portion: number;
  portionLabel: string;
  ref?: "100g" | "serving";
  allergens?: Allergen[];
  tags?: Array<"vegan" | "vegetarian">;
  aliases?: string[];
  brand?: string;
  note?: string;
  origin?: Food["origin"];
  extra?: Extra;
}): Food {
  return {
    id: i.id,
    name: i.name,
    en: i.en,
    category: i.category,
    region: i.region ?? "jp",
    ref: i.ref ?? "100g",
    portion: i.portion,
    portionLabel: i.portionLabel,
    nutrients: {
      kcal: i.kcal,
      protein: i.protein,
      fat: i.fat,
      carbs: i.carbs,
      ...i.extra,
    },
    allergens: i.allergens ?? [],
    tags: i.tags ?? [],
    aliases: i.aliases ?? [],
    brand: i.brand,
    note: i.note,
    origin: i.origin ?? (i.ref === "serving" ? "chain" : "table"),
  };
}

// Synthetic figures for the public demo. Not product or clinical data.
export const FOODS: Food[] = [
  food({"id": "rice", "name": "白米ごはん", "en": "Cooked white rice", "category": "staple", "kcal": 160, "protein": 3, "fat": 0, "carbs": 37, "portion": 150, "portionLabel": "150 g", "aliases": ["白米", "ごはん", "rice"], "allergens": [], "note": "サンプル値 / Demo values"}),
  food({"id": "egg", "name": "鶏卵 全卵", "en": "Egg", "category": "protein", "kcal": 143, "protein": 12, "fat": 10, "carbs": 1, "portion": 100, "portionLabel": "100 g", "aliases": ["鶏卵", "たまご", "卵"], "allergens": ["egg"], "note": "サンプル値 / Demo values"}),
  food({"id": "natto", "name": "納豆", "en": "Natto", "category": "protein", "kcal": 190, "protein": 16, "fat": 10, "carbs": 13, "portion": 40, "portionLabel": "40 g", "aliases": ["納豆"], "allergens": ["soy"], "note": "サンプル値 / Demo values"}),
  food({"id": "miso-soup", "name": "味噌汁", "en": "Miso soup", "category": "staple", "kcal": 33, "protein": 2, "fat": 1, "carbs": 4, "portion": 150, "portionLabel": "150 g", "aliases": ["みそ汁"], "allergens": ["soy"], "note": "サンプル値 / Demo values"}),
  food({"id": "chicken-breast", "name": "鶏むね肉", "en": "Chicken breast", "category": "protein", "kcal": 108, "protein": 22, "fat": 2, "carbs": 0, "portion": 120, "portionLabel": "120 g", "aliases": ["鶏胸肉", "鶏むね肉", "chicken"], "allergens": [], "note": "サンプル値 / Demo values"}),
  food({"id": "broccoli", "name": "ブロッコリー", "en": "Broccoli", "category": "veg", "kcal": 30, "protein": 3, "fat": 0, "carbs": 4, "portion": 80, "portionLabel": "80 g", "aliases": ["ブロッコリー"], "allergens": [], "note": "サンプル値 / Demo values"}),
  food({"id": "yogurt", "name": "ヨーグルト", "en": "Yogurt", "category": "dairy", "kcal": 63, "protein": 4, "fat": 3, "carbs": 5, "portion": 100, "portionLabel": "100 g", "aliases": ["ヨーグルト"], "allergens": ["dairy"], "note": "サンプル値 / Demo values"}),
  food({"id": "salmon", "name": "鮭", "en": "Salmon", "category": "protein", "kcal": 130, "protein": 21, "fat": 5, "carbs": 0, "portion": 80, "portionLabel": "80 g", "aliases": ["生鮭", "サーモン"], "allergens": ["fish"], "note": "サンプル値 / Demo values"}),
  food({"id": "spinach", "name": "ほうれん草", "en": "Spinach", "category": "veg", "kcal": 18, "protein": 2, "fat": 0, "carbs": 3, "portion": 80, "portionLabel": "80 g", "aliases": ["ホウレンソウ"], "allergens": [], "note": "サンプル値 / Demo values"}),
  food({"id": "nasi-goreng", "name": "ナシゴレン", "en": "Nasi goreng", "category": "sea", "kcal": 170, "protein": 5, "fat": 6, "carbs": 24, "portion": 180, "portionLabel": "180 g", "aliases": ["ナシゴレン"], "allergens": ["egg", "soy"], "note": "サンプル値 / Demo values"}),
];

export function foodTitle(f: Food, lang: "ja" | "en") {
  return lang === "en" ? f.en : f.name;
}

function norm(s: string) {
  return s.toLowerCase().replace(/\s+/g, "").replace(/[（）()・]/g, "");
}

export function searchFoods(
  query: string,
  extra: Food[],
  blocked: Allergen[],
): Food[] {
  const q = norm(query.trim());
  const all = [...extra, ...FOODS];
  const filtered = all.filter((f) => !f.allergens.some((a) => blocked.includes(a)));
  if (!q) return filtered.slice(0, 12);
  const hits = filtered.filter((f) => {
    const blob = norm([f.name, f.en, f.brand ?? "", ...f.aliases].join(" "));
    return blob.includes(q) || q.includes(norm(f.name));
  });
  hits.sort((a, b) => {
    const as = norm(a.name).startsWith(q) ? 0 : 1;
    const bs = norm(b.name).startsWith(q) ? 0 : 1;
    if (as !== bs) return as - bs;
    return b.name.length - a.name.length;
  });
  return hits.slice(0, 30);
}

export function matchFood(chunk: string, library: Food[]): Food | undefined {
  const cleaned = norm(chunk.replace(/\d+(?:\.\d+)?\s*(キログラム|kg|グラム|g|ml|ミリリットル|個|枚|膳|杯|本|切れ)/gi, ""));
  if (!cleaned) return undefined;
  let best: Food | undefined;
  let bestLen = 0;
  for (const f of library) {
    const names = [f.name, f.en, ...f.aliases];
    for (const name of names) {
      const n = norm(name);
      if (n.length < 2) continue;
      if (cleaned.includes(n) || n.includes(cleaned)) {
        if (n.length > bestLen) {
          best = f;
          bestLen = n.length;
        }
      }
    }
  }
  return best;
}

export const CSV_TEMPLATE = [
  "name,en,category,ref,portion,portion_label,kcal,protein,fat,carbs,fiber,sugar,saturated_fat,sodium_mg,cholesterol_mg,potassium_mg,calcium_mg,iron_mg,magnesium_mg,zinc_mg,phosphorus_mg,vitamin_a_ug,vitamin_c_mg,vitamin_d_ug,vitamin_e_mg,vitamin_k_ug,vitamin_b1_mg,vitamin_b2_mg,vitamin_b6_mg,vitamin_b12_ug,folate_ug,allergens,barcode,note",
  "サンプル食品,Demo food,staple,100g,150,例,160,3,0,37,0.3,,,,,,,1,,,,,,,,,,,,,",
].join("\n");
