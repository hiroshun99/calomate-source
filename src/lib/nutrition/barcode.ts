import type { Nutrients } from "./types";

export type BarcodeBasis = "g" | "ml";
export type BarcodeProduct = {
  code: string;
  name: string;
  nameJa?: string;
  nameEn?: string;
  brand?: string;
  packSize?: string;
  basis: BarcodeBasis | null;
  nutrients: Nutrients;
};
export type BarcodeLookup =
  | { kind: "found"; product: BarcodeProduct }
  | { kind: "incomplete"; code: string; name?: string }
  | { kind: "invalid" | "missing" | "rateLimited" | "unavailable" };

// UPC-A and its zero-prefixed EAN-13 form identify the same item. Do not
// strip zeros from EAN-8 or infer what country sells a product from its prefix.
export function normalizeBarcode(input: unknown): string | null {
  if (typeof input !== "string" || input.length > 64) return null;
  const code = input
    .replace(/[０-９]/g, (digit) => String(digit.charCodeAt(0) - 0xff10))
    .replace(/[\s\-－]/g, "");
  if (!/^(?:\d{8}|\d{12}|\d{13})$/.test(code) || /^0+$/.test(code)) return null;
  let total = 0;
  for (let i = code.length - 2; i >= 0; i--) {
    total += Number(code[i]) * ((code.length - i) % 2 ? 1 : 3);
  }
  if ((10 - (total % 10)) % 10 !== Number(code.at(-1))) return null;
  return code.length === 12 ? "0" + code : code;
}

function object(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function text(value: unknown, max = 120) {
  return typeof value === "string" ? value.trim().slice(0, max) || undefined : undefined;
}

function numeric(value: unknown, max: number) {
  if (typeof value !== "number" && (typeof value !== "string" || !/^\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(value.trim()))) {
    return undefined;
  }
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 && n <= max ? n : undefined;
}

function getBasis(p: Record<string, unknown>): BarcodeBasis | null {
  // _100g in OFF means either 100 g or 100 mL. Use an explicit liquid basis
  // or a consistent unit on the record; never convert mL into g.
  if (p.nutrition_data_per === "100ml") return "ml";
  const recorded = text(p.product_quantity_unit)?.toLowerCase();
  const labelUnits = (value: unknown) => [...(text(value)?.toLowerCase() ?? "").matchAll(/(?:^|[0-9\s])(kg|g|ml|cl|dl|l)\b/g)].map((m) => m[1]);
  const units = [
    ...(recorded ? [recorded] : []),
    ...labelUnits(p.quantity),
    ...labelUnits(p.serving_size),
  ];
  const mass = units.some((unit) => ["kg", "g"].includes(unit));
  const volume = units.some((unit) => ["ml", "cl", "dl", "l"].includes(unit));
  return mass === volume ? null : volume ? "ml" : "g";
}

export function parseOpenFoodFacts(raw: unknown, code: string): BarcodeLookup {
  const body = object(raw);
  const p = object(body.product);
  if (normalizeBarcode(p.code ?? body.code) !== code || (body.status !== "success" && body.status !== "success_with_warnings")) {
    return { kind: "unavailable" };
  }
  const nameJa = text(p.product_name_ja);
  const nameEn = text(p.product_name_en);
  const name = text(p.product_name) ?? nameJa ?? nameEn ?? text(p.product_name_ms);
  const n = object(p.nutriments);
  const kJ = numeric(n["energy-kj_100g"], 4184) ?? numeric(n.energy_100g, 4184);
  const kcal = numeric(n["energy-kcal_100g"], 1000) ?? (kJ === undefined ? undefined : kJ / 4.184);
  const protein = numeric(n.proteins_100g, 100);
  const fat = numeric(n.fat_100g, 100);
  const carbs = numeric(n.carbohydrates_100g, 100);
  if (p.no_nutrition_data === "on" || !name || kcal === undefined || protein === undefined || fat === undefined || carbs === undefined) {
    return { kind: "incomplete", code, name };
  }
  const nutrients: Nutrients = { kcal, protein, fat, carbs };
  const optional = {
    fiber: numeric(n.fiber_100g, 100),
    sugar: numeric(n.sugars_100g, 100),
    saturatedFat: numeric(n["saturated-fat_100g"], 100),
  };
  for (const key of ["fiber", "sugar", "saturatedFat"] as const) {
    if (optional[key] !== undefined) nutrients[key] = optional[key];
  }
  const sodiumG = numeric(n.sodium_100g, 100);
  const saltG = numeric(n.salt_100g, 100);
  if (sodiumG !== undefined) nutrients.sodium = sodiumG * 1000;
  else if (saltG !== undefined) nutrients.sodium = (saltG / 2.5) * 1000;
  return {
    kind: "found",
    product: { code, name, nameJa, nameEn, brand: text(p.brands), packSize: text(p.quantity, 70), basis: getBasis(p), nutrients },
  };
}

export async function lookupPackagedFood(input: unknown, request: typeof fetch = fetch): Promise<BarcodeLookup> {
  const code = normalizeBarcode(input);
  if (!code) return { kind: "invalid" };
  const url = new URL(`https://world.openfoodfacts.org/api/v3/product/${code}.json`);
  url.searchParams.set("fields", [
    "code", "product_name", "product_name_ja", "product_name_en", "product_name_ms",
    "brands", "quantity", "product_quantity_unit", "serving_size", "nutrition_data_per", "no_nutrition_data", "nutriments",
  ].join(","));
  try {
    const response = await request(url, {
      redirect: "error",
      signal: AbortSignal.timeout(8500),
      headers: { "User-Agent": "Calomate/1.1 (https://hiroshun99.github.io/calomate-showcase/)", Accept: "application/json" },
    });
    if (response.status === 404) return { kind: "missing" };
    if (response.status === 429) return { kind: "rateLimited" };
    if (!response.ok) return { kind: "unavailable" };
    return parseOpenFoodFacts(await response.json(), code);
  } catch {
    return { kind: "unavailable" };
  }
}

// The ledger already represents a serving as amount/100. Treat 100 mL as
// one serving and encode the display unit in the source ID without a migration.
export const barcodeVolumeSuffix = ":100ml";
