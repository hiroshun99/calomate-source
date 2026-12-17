import type {
  DayState,
  Diet,
  ExerciseItem,
  Goal,
  Lang,
  LogItem,
  Meal,
  MicroKey,
  Nutrients,
  Profile,
  WeightPoint,
} from "./types";
import { MICRO_KEYS, emptyDay } from "./types";

export const MEAL_ORDER: Meal[] = ["breakfast", "lunch", "dinner", "snack"];

export function localISO(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function parseISODate(s: string) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

export function addDays(s: string, n: number) {
  const d = parseISODate(s);
  d.setDate(d.getDate() + n);
  return localISO(d);
}

export function daysBetween(a: string, b: string) {
  return Math.round((parseISODate(b).getTime() - parseISODate(a).getTime()) / 86400000);
}

export function formatDate(s: string, lang: Lang) {
  return parseISODate(s).toLocaleDateString(lang === "ja" ? "ja-JP" : "en-GB", {
    month: "long",
    day: "numeric",
    weekday: "short",
  });
}

export function scaleNutrients(per100: Nutrients, amount: number): Nutrients {
  const k = amount / 100;
  const out: Nutrients = {
    kcal: per100.kcal * k,
    protein: per100.protein * k,
    fat: per100.fat * k,
    carbs: per100.carbs * k,
  };
  for (const key of MICRO_KEYS) {
    const v = per100[key];
    if (typeof v === "number") out[key] = v * k;
  }
  return out;
}

export function sumNutrients(list: Nutrients[]): Nutrients {
  const acc: Nutrients = { kcal: 0, protein: 0, fat: 0, carbs: 0 };
  for (const n of list) {
    acc.kcal += n.kcal;
    acc.protein += n.protein;
    acc.fat += n.fat;
    acc.carbs += n.carbs;
    for (const key of MICRO_KEYS) {
      if (typeof n[key] === "number") acc[key] = (acc[key] ?? 0) + (n[key] as number);
    }
  }
  return acc;
}

export function divideNutrients(n: Nutrients, parts: number): Nutrients {
  const d = Math.max(parts, 1);
  const out: Nutrients = {
    kcal: n.kcal / d,
    protein: n.protein / d,
    fat: n.fat / d,
    carbs: n.carbs / d,
  };
  for (const key of MICRO_KEYS) {
    if (typeof n[key] === "number") out[key] = (n[key] as number) / d;
  }
  return out;
}

export function netCarbs(n: Nutrients) {
  return Math.max(0, n.carbs - (n.fiber ?? 0));
}

export function logNutrients(log: LogItem) {
  return scaleNutrients(log.per100, log.amount);
}

export function sumLogs(logs: LogItem[]) {
  return sumNutrients(logs.map(logNutrients));
}

export type Targets = {
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
  fiber: number;
  sodium: number;
  sugar: number;
  bmr: number;
  tdee: number;
  adaptive: number;
  adaptiveNote: string;
  floorApplied: boolean;
};

const ACTIVITY: Record<Profile["activity"], number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very: 1.9,
};

export function weightOn(weights: WeightPoint[], profileKg: number, date: string) {
  const past = weights.filter((w) => w.date <= date).sort((a, b) => (a.date < b.date ? 1 : -1));
  return past[0]?.kg ?? profileKg;
}

export function adaptiveAdjust(weights: WeightPoint[], goal: Goal, lang: Lang) {
  const sorted = [...weights].sort((a, b) => a.date.localeCompare(b.date));
  if (sorted.length < 4) return { delta: 0, note: "" };
  const last = sorted[sorted.length - 1];
  const window = sorted.filter((w) => daysBetween(w.date, last.date) <= 14);
  if (window.length < 4) return { delta: 0, note: "" };
  const first = window[0];
  const span = Math.max(1, daysBetween(first.date, last.date));
  if (span < 7) return { delta: 0, note: "" };
  const perWeek = ((last.kg - first.kg) / span) * 7;
  const ja = lang === "ja";
  if (goal === "cut") {
    if (perWeek > -0.1)
      return {
        delta: -120,
        note: ja
          ? "2週間ほとんど減っていないため、目標を120kcal下げています"
          : "Weight is flat over 2 weeks, so the target is 120 kcal lower",
      };
    if (perWeek < -0.8)
      return {
        delta: 100,
        note: ja
          ? "減量ペースが速いため、目標を100kcal上げています"
          : "Loss is fast, so 100 kcal was added back",
      };
  }
  if (goal === "bulk") {
    if (perWeek < 0.05)
      return {
        delta: 150,
        note: ja ? "増量ペースが遅いため、目標を150kcal上げています" : "Not gaining, so the target is 150 kcal higher",
      };
    if (perWeek > 0.5)
      return {
        delta: -100,
        note: ja ? "増量ペースが速いため、目標を100kcal下げています" : "Gain is fast, so the target is 100 kcal lower",
      };
  }
  if (goal === "maintain" && Math.abs(perWeek) > 0.3) {
    const delta = perWeek > 0 ? -100 : 100;
    return {
      delta,
      note: ja
        ? "キープの範囲から外れているため、目標を調整しています"
        : "Weight drifted from maintenance, so the target shifted",
    };
  }
  return { delta: 0, note: "" };
}

export function computeTargets(
  profile: Profile,
  weights: WeightPoint[],
  day: DayState,
  date: string,
): Targets {
  const kg = weightOn(weights, profile.weightKg, date);
  const bmr =
    10 * kg + 6.25 * profile.heightCm - 5 * profile.age + (profile.sex === "male" ? 5 : -161);
  let tdee = bmr * ACTIVITY[profile.activity];
  if (profile.goal === "cut") tdee *= 0.85;
  if (profile.goal === "bulk") tdee += 300;
  if (profile.life === "pregnant") tdee += 300;
  if (profile.life === "lactating") tdee += 450;
  const adaptive = profile.adaptiveOn
    ? adaptiveAdjust(weights, profile.goal, profile.lang)
    : { delta: 0, note: "" };
  tdee += adaptive.delta;
  if (day.training) tdee += profile.trainBonus;

  let kcal = Math.round(tdee);
  let protein = 0;
  let fat = 0;
  let carbs = 0;

  if (profile.macroMode === "custom") {
    kcal = profile.customKcal;
    if (day.training) kcal += profile.trainBonus;
    protein = profile.customProtein;
    fat = profile.customFat;
    carbs = profile.customCarb;
  } else {
    const perKg = profile.goal === "cut" || profile.diet === "highprotein" ? 1.8 : 1.6;
    protein = Math.round(kg * (profile.diet === "highprotein" ? 2.0 : perKg));
    if (day.training) protein += 20;
    if (profile.diet === "keto") {
      carbs = 40;
      fat = Math.max(0, (kcal - protein * 4 - carbs * 4) / 9);
    } else if (profile.diet === "lowcarb") {
      carbs = 100;
      fat = Math.max(0, (kcal - protein * 4 - carbs * 4) / 9);
    } else {
      fat = (kcal * 0.28) / 9;
      carbs = Math.max(0, (kcal - protein * 4 - fat * 9) / 4);
    }
    protein = Math.round(protein);
    fat = Math.round(fat);
    carbs = Math.round(carbs);
  }

  const floor = profile.sex === "male" ? 1500 : 1200;
  let floorApplied = false;
  if (profile.macroMode === "auto" && kcal < floor && profile.life === "none") {
    kcal = floor;
    floorApplied = true;
  }

  const fiber = profile.sex === "male" ? 21 : 18;
  const sodium = profile.conditions.includes("kidney") ? 2000 : 2300;
  const sugar = profile.conditions.includes("diabetes") ? 25 : 50;

  return {
    kcal: Math.round(kcal),
    protein,
    fat,
    carbs,
    fiber,
    sodium,
    sugar,
    bmr: Math.round(bmr),
    tdee: Math.round(bmr * ACTIVITY[profile.activity]),
    adaptive: adaptive.delta,
    adaptiveNote: adaptive.note,
    floorApplied,
  };
}

export function stepsKcal(steps: number, kg: number) {
  return Math.round(steps * 0.04 * (kg / 70));
}

export function metKcal(met: number, kg: number, minutes: number) {
  return Math.round(met * kg * (minutes / 60));
}

export function burnedKcal(
  profile: Profile,
  exercises: ExerciseItem[],
  day: DayState,
  kg: number,
) {
  const ex = profile.addExercise
    ? exercises.reduce((s, e) => s + e.kcal, 0)
    : 0;
  const st = profile.addSteps ? stepsKcal(day.steps, kg) : 0;
  return { exercise: ex, steps: st, total: ex + st };
}

export type MicroMeta = {
  key: MicroKey;
  ja: string;
  en: string;
  unit: string;
  kind: "goal" | "limit";
  target: (profile: Profile, targets: Targets) => number;
};

export const MICRO_META: MicroMeta[] = [
  { key: "fiber", ja: "食物繊維", en: "Fiber", unit: "g", kind: "goal", target: (_p, t) => t.fiber },
  { key: "sugar", ja: "糖質（総）", en: "Sugars", unit: "g", kind: "limit", target: (_p, t) => t.sugar },
  {
    key: "saturatedFat",
    ja: "飽和脂肪酸",
    en: "Saturated fat",
    unit: "g",
    kind: "limit",
    target: (_p, t) => Math.round((t.kcal * 0.1) / 9),
  },
  { key: "sodium", ja: "ナトリウム", en: "Sodium", unit: "mg", kind: "limit", target: (_p, t) => t.sodium },
  { key: "cholesterol", ja: "コレステロール", en: "Cholesterol", unit: "mg", kind: "limit", target: () => 300 },
  { key: "potassium", ja: "カリウム", en: "Potassium", unit: "mg", kind: "goal", target: (p) => (p.conditions.includes("kidney") ? 2000 : 2600) },
  { key: "calcium", ja: "カルシウム", en: "Calcium", unit: "mg", kind: "goal", target: () => 650 },
  { key: "iron", ja: "鉄", en: "Iron", unit: "mg", kind: "goal", target: (p) => (p.sex === "female" && p.life !== "none" ? 15 : p.sex === "female" ? 10.5 : 7.5) },
  { key: "magnesium", ja: "マグネシウム", en: "Magnesium", unit: "mg", kind: "goal", target: (p) => (p.sex === "male" ? 340 : 270) },
  { key: "zinc", ja: "亜鉛", en: "Zinc", unit: "mg", kind: "goal", target: (p) => (p.sex === "male" ? 11 : 8) },
  { key: "phosphorus", ja: "リン", en: "Phosphorus", unit: "mg", kind: "goal", target: () => 800 },
  { key: "vitaminA", ja: "ビタミンA", en: "Vitamin A", unit: "µg", kind: "goal", target: (p) => (p.sex === "male" ? 850 : 650) },
  { key: "vitaminC", ja: "ビタミンC", en: "Vitamin C", unit: "mg", kind: "goal", target: () => 100 },
  { key: "vitaminD", ja: "ビタミンD", en: "Vitamin D", unit: "µg", kind: "goal", target: () => 8.5 },
  { key: "vitaminE", ja: "ビタミンE", en: "Vitamin E", unit: "mg", kind: "goal", target: () => 6 },
  { key: "vitaminK", ja: "ビタミンK", en: "Vitamin K", unit: "µg", kind: "goal", target: () => 150 },
  { key: "vitaminB1", ja: "ビタミンB1", en: "Vitamin B1", unit: "mg", kind: "goal", target: (p) => (p.sex === "male" ? 1.4 : 1.1) },
  { key: "vitaminB2", ja: "ビタミンB2", en: "Vitamin B2", unit: "mg", kind: "goal", target: (p) => (p.sex === "male" ? 1.6 : 1.2) },
  { key: "vitaminB6", ja: "ビタミンB6", en: "Vitamin B6", unit: "mg", kind: "goal", target: () => 1.4 },
  { key: "vitaminB12", ja: "ビタミンB12", en: "Vitamin B12", unit: "µg", kind: "goal", target: () => 2.4 },
  { key: "folate", ja: "葉酸", en: "Folate", unit: "µg", kind: "goal", target: (p) => (p.life === "pregnant" ? 480 : 240) },
];

export type Warning = { tone: "warn" | "info"; text: string };

export function buildWarnings(
  profile: Profile,
  totals: Nutrients,
  targets: Targets,
  recentK: number[],
): Warning[] {
  const ja = profile.lang === "ja";
  const out: Warning[] = [];
  if (totals.kcal > targets.kcal * 1.1) {
    out.push({
      tone: "warn",
      text: ja ? "カロリーが目標を上回っています" : "Energy is above the target",
    });
  }
  if (totals.protein < targets.protein * 0.7 && totals.kcal > targets.kcal * 0.4) {
    out.push({
      tone: "info",
      text: ja ? "たんぱく質がまだ少ないです" : "Protein is still low",
    });
  }
  if ((totals.sodium ?? 0) > targets.sodium) {
    out.push({
      tone: "warn",
      text: ja ? "ナトリウムが目安を超えています" : "Sodium is over the guide",
    });
  }
  if ((totals.sugar ?? 0) > targets.sugar && profile.conditions.includes("diabetes")) {
    out.push({
      tone: "warn",
      text: ja
        ? "糖質が糖尿病の目安を超えています"
        : "Sugars are over the diabetes-aware guide",
    });
  }
  if ((totals.potassium ?? 0) > 3000 && profile.conditions.includes("kidney")) {
    out.push({
      tone: "warn",
      text: ja
        ? "カリウムが多めです。制限がある場合は医師に確認してください"
        : "Potassium is high. Confirm with your clinician if you have a renal diet",
    });
  }
  if (profile.conditions.includes("warfarin") && recentK.length >= 3 && typeof totals.vitaminK === "number") {
    const avg = recentK.reduce((s, n) => s + n, 0) / recentK.length;
    if (avg > 0 && Math.abs(totals.vitaminK - avg) / avg > 0.5) {
      out.push({
        tone: "warn",
        text: ja
          ? "ビタミンKが最近の平均から大きくずれています。ワーファリン服用中は量を急に変えないでください"
          : "Vitamin K shifted from your recent average. Keep it steady if you take warfarin",
      });
    }
  }
  if (profile.life === "pregnant" && (totals.folate ?? 0) < 240 && totals.kcal > 400) {
    out.push({
      tone: "info",
      text: ja
        ? "葉酸の記録が少なめです。妊娠中は医師の指示を優先してください"
        : "Logged folate is low. Follow your clinician during pregnancy",
    });
  }
  if (profile.diet === "keto" && netCarbs(totals) > 50) {
    out.push({
      tone: "info",
      text: ja ? "ネット炭水化物がケトの目安（50g）を超えています" : "Net carbs are above a typical keto cap (50 g)",
    });
  }
  return out.slice(0, 4);
}

export function dayScore(totals: Nutrients, targets: Targets, profile: Profile) {
  let score = 0;
  const ratio = targets.kcal > 0 ? totals.kcal / targets.kcal : 0;
  if (ratio >= 0.9 && ratio <= 1.1) score += 30;
  else if (ratio >= 0.75 && ratio <= 1.25) score += 16;
  const p = targets.protein > 0 ? Math.min(1, totals.protein / targets.protein) : 0;
  score += Math.round(p * 25);
  const fiber = totals.fiber ?? 0;
  score += Math.round(Math.min(1, fiber / Math.max(1, targets.fiber)) * 15);
  const sodium = totals.sodium ?? 0;
  if (sodium <= targets.sodium) score += 15;
  else if (sodium <= targets.sodium * 1.2) score += 8;
  const tracked = MICRO_META.filter((m) => m.kind === "goal" && typeof totals[m.key] === "number");
  if (tracked.length) {
    const hit = tracked.filter((m) => (totals[m.key] ?? 0) >= m.target(profile, targets) * 0.5).length;
    score += Math.round((hit / tracked.length) * 15);
  }
  return Math.max(0, Math.min(100, score));
}

export function streakEnding(dates: Set<string>, today: string) {
  let cursor = dates.has(today) ? today : addDays(today, -1);
  if (!dates.has(cursor)) return 0;
  let n = 0;
  while (dates.has(cursor)) {
    n += 1;
    cursor = addDays(cursor, -1);
    if (n > 400) break;
  }
  return n;
}

export function movingAverage(points: WeightPoint[], window = 7) {
  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
  return sorted.map((p, i) => {
    const slice = sorted.slice(Math.max(0, i - window + 1), i + 1);
    const ma = slice.reduce((s, x) => s + x.kg, 0) / slice.length;
    return { ...p, ma: Math.round(ma * 10) / 10, maReady: slice.length >= Math.min(window, 3) };
  });
}

export function dietAllows(diet: Diet, carbsPer100: number, tags: Array<"vegan" | "vegetarian">) {
  if (diet === "vegan" && !tags.includes("vegan")) return false;
  if (diet === "keto" && carbsPer100 > 12) return false;
  if (diet === "lowcarb" && carbsPer100 > 20) return false;
  return true;
}

export function dayStateOf(days: Record<string, DayState>, date: string) {
  return days[date] ?? emptyDay;
}

export function kcalWord(ratio: number, lang: Lang) {
  if (ratio < 0.85) return lang === "ja" ? "まだ余裕" : "Room left";
  if (ratio <= 1.1) return lang === "ja" ? "ちょうど" : "On target";
  return lang === "ja" ? "超え気味" : "Over";
}

export function fmt(n: number, digits = 0) {
  if (!Number.isFinite(n)) return "–";
  return n.toLocaleString("ja-JP", { maximumFractionDigits: digits, minimumFractionDigits: digits });
}

export function fmtMacro(n: number) {
  const digits = Math.abs(n) < 10 ? 1 : 0;
  return fmt(n, digits);
}

export function ifWindow(start: string, end: string, now: Date) {
  const toMin = (s: string) => {
    const [h, m] = s.split(":").map(Number);
    return (h || 0) * 60 + (m || 0);
  };
  const cur = now.getHours() * 60 + now.getMinutes();
  const s = toMin(start);
  const e = toMin(end);
  const eating = e === s ? true : e > s ? cur >= s && cur < e : cur >= s || cur < e;
  const endMin = eating ? e : s;
  let remain = endMin - cur;
  if (remain <= 0) remain += 24 * 60;
  return { eating, remainMin: remain };
}

export function formatRemain(min: number) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h <= 0) return `${m}分`;
  return `${h}時間${m}分`;
}

export const ACTIVITIES: { id: string; ja: string; en: string; met: number }[] = [
  { id: "walk", ja: "ウォーキング", en: "Walk", met: 3.5 },
  { id: "jog", ja: "ジョギング", en: "Jog", met: 8.3 },
  { id: "strength", ja: "筋トレ", en: "Strength", met: 6 },
  { id: "yoga", ja: "ヨガ", en: "Yoga", met: 2.5 },
  { id: "cycle", ja: "自転車", en: "Cycle", met: 7 },
  { id: "swim", ja: "水泳", en: "Swim", met: 8 },
  { id: "hiit", ja: "HIIT", en: "HIIT", met: 10 },
  { id: "stretch", ja: "ストレッチ", en: "Stretch", met: 2.3 },
];

export function csvEscape(v: string | number) {
  const s = String(v);
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function downloadText(filename: string, text: string) {
  const blob = new Blob(["\uFEFF" + text], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
