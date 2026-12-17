export type LabelOCRWord = { text: string; x: number; endX: number; confidence: number };
export type LabelOCRLine = { text: string; words?: LabelOCRWord[] };
export type LabelBasis = "g" | "ml" | "serving";
export type LabelField = "kcal" | "protein" | "fat" | "carbs";
export type LabelDraft = { basis: LabelBasis; values: Partial<Record<LabelField, number>>; convertedFromKj: boolean };
export type LabelFormValues = Record<LabelField, string>;

type Mark = { start: number; end: number; x: number; endX: number; confidence: number };
type Row = { text: string; marks: Mark[] };
type Cell = { value: number; unit: "kcal" | "kj" | "g"; x?: number; uncertain?: true };
type Column = { basis: LabelBasis; x?: number };
const fields: LabelField[] = ["kcal", "protein", "fat", "carbs"];
const FIELDS: Array<[LabelField, RegExp]> = [
  ["kcal", /^(?:熱\s*量|エ\s*ネ\s*ル\s*ギ\s*ー|energy\b|tenaga\b)/i],
  ["protein", /^(?:た\s*ん\s*ぱ\s*く\s*質|蛋\s*白\s*質|タ\s*ン\s*パ\s*ク\s*質|protein\b)/i],
  ["fat", /^(?:脂\s*質|(?:total\s+)?fat\b|(?:jumlah\s+)?lemak\b)/i],
  ["carbs", /^(?:炭\s*水\s*化\s*物|(?:total\s+)?carbohydrates?\b|(?:jumlah\s+)?karbohidrat\b)/i],
];

function normalize(value: string) {
  return value.normalize("NFKC").replace(/[\u200b-\u200d\ufeff]/g, "").trim();
}

function row(raw: LabelOCRLine): Row {
  if (!raw.words?.length) return { text: normalize(raw.text), marks: [] };
  const marks: Mark[] = [];
  let text = "";
  for (const word of raw.words) {
    const s = normalize(word.text);
    if (!s) continue;
    if (text) text += " ";
    const start = text.length;
    text += s;
    marks.push({ start, end: text.length, x: word.x, endX: word.endX, confidence: word.confidence });
  }
  return { text, marks };
}

function span(r: Row, start: number, end: number) {
  const tokens = r.marks.filter((m) => m.start < end && m.end > start);
  if (!tokens.length || tokens.some((m) => !Number.isFinite(m.x + m.endX))) return undefined;
  const left = Math.min(...tokens.map((m) => m.x));
  const right = Math.max(...tokens.map((m) => m.endX));
  return { x: (left + right) / 2, confidence: Math.min(...tokens.map((m) => m.confidence)) };
}

function headers(r: Row): Column[] {
  if (/\b(?:servings?\s+per\s+(?:pack|container)|serving size|saiz\s+hidangan)\b|1\s*包\s*装\s*(?:の|あたりの)?\s*食\s*数|内容量/i.test(r.text)) return [];
  const out: Column[] = [];
  const sizePattern = /(?:^|[^\p{L}0-9.]|\b(?:per|setiap)\s*)(100\s*(ml|g))(?![\p{L}0-9])/giu;
  const servePattern = /(?:^|[^0-9])(?:[1一]\s*食(?:\s*分)?(?:\s*当\s*た\s*り|\s*あ\s*た\s*り)?|\b(?:per|setiap)\s+(?:serving|hidangan|sajian)\b)/giu;
  for (const m of r.text.matchAll(sizePattern)) {
    const at = m.index + m[0].length - m[1].length;
    const before = r.text.slice(0, at);
    const after = r.text.slice(m.index + m[0].length);
    // "1食(100g)当たり" and "Per Serving 100 mL" indicate a serving
    // size, not a separate 100 g/mL column.
    if (
      /(?:[1一]\s*食(?:\s*分)?|serving|hidangan|sajian)\s*(?:\(\s*)?$/i.test(before)
      || (/^\s*\)/.test(after) && /[1一]\s*食.{0,6}\(\s*$/.test(before))
    ) continue;
    const area = span(r, m.index, m.index + m[0].length);
    if (area && area.confidence < 70) continue;
    out.push({ basis: m[2].toLowerCase() === "ml" ? "ml" : "g", x: area?.x });
  }
  for (const m of r.text.matchAll(servePattern)) {
    const area = span(r, m.index, m.index + m[0].length);
    if (area && area.confidence < 70) continue;
    out.push({ basis: "serving", x: area?.x });
  }
  return out;
}

function identify(text: string) {
  for (const [field, pattern] of FIELDS) {
    const head = pattern.exec(text);
    if (!head) continue;
    let at = head[0].length;
    const second = pattern.exec(text.slice(at).replace(/^\s*\/\s*/, ""));
    const sep = /^\s*\/\s*/.exec(text.slice(at));
    if (second && sep) at += sep[0].length + second[0].length;
    if (/^\s*(?:from\b|of which\b|dari\b|saturated\b|trans\b|tepu\b|mono\w*|poly\w*|sugars?\b|gula\b|由来|飽和|糖類|脂肪酸)/iu.test(text.slice(at))) return undefined;
    return { field, at };
  }
  return undefined;
}

function cells(r: Row, at: number, field: LabelField): Cell[] {
  const tail = r.text.slice(at);
  const declared = /^\s*(?:\[|\()\s*(kcal|kj|g|mg)\s*(?:\]|\))/i.exec(tail);
  const start = declared?.[0].length ?? 0;
  const from = tail.slice(start);
  const out: Cell[] = [];
  for (const m of from.matchAll(/(^|[\s:/(|])(\d+(?:[.,]\d+)?)(?:\s*(kcal|kj|mg|g)(?![\p{L}0-9]))?(?=$|[\s,;)/|%])/giu)) {
    const index = m.index + m[1].length;
    const next = from.slice(m.index + m[0].length);
    if (/^\s*[%％]/.test(next)) continue;
    if (/[<>≤≥~≈.,+\u2212-]\s*$/.test(from.slice(0, index))) continue;
    const unit = (m[3] ?? declared?.[1] ?? "").toLowerCase();
    if (field === "kcal" ? !["kcal", "kj"].includes(unit) : unit !== "g") continue;
    const rawValue = m[2];
    // 1,234 kJ is routinely a thousands group. Elsewhere 1,234 could be
    // a decimal label and is not safe to auto-import.
    if (/,(\d{3})$/.test(rawValue) && unit !== "kj") continue;
    const value = Number(unit === "kj" && /^\d{1,3},\d{3}$/.test(rawValue)
      ? rawValue.replace(",", "")
      : rawValue.replace(",", "."));
    const limit = unit === "kj" ? 4184 : unit === "kcal" ? 1000 : 100;
    const pos = at + start + index;
    const area = span(r, pos, r.marks.length ? at + start + m.index + m[0].length : pos + rawValue.length);
    if (!Number.isFinite(value) || value > limit) continue;
    out.push({ value, unit: unit as Cell["unit"], x: area?.x, uncertain: area && area.confidence < 83 ? true : undefined });
  }
  return out;
}

export function parseNutritionLabel(lines: LabelOCRLine[]): { columns: LabelDraft[]; multiple?: boolean } {
  const rows = lines.slice(0, 140).map(row);
  const first = rows.findIndex((r) => identify(r.text));
  if (first < 1) return { columns: [] };
  const heading = rows.slice(0, first);
  const servingMasses = heading.flatMap((r) =>
    [...r.text.matchAll(/(?:[1一]\s*食\s*(?:分\s*)?|(?:per|setiap)\s+(?:serving|hidangan|sajian))\s*\(?\s*(\d+(?:[.,]\d+)?)\s*g\b/giu)]
      .map((m) => Number(m[1].replace(",", "."))),
  ).filter((value) => value > 0 && value <= 1000);
  const massPerServing = [...new Set(servingMasses)].length === 1 ? servingMasses[0] : undefined;
  const columns: Column[] = [];
  for (const r of heading) {
    for (const header of headers(r)) {
      const dup = columns.find((c) => c.basis === header.basis);
      if (!dup) columns.push(header);
      else if (dup.x === undefined || header.x === undefined || Math.abs(dup.x - header.x) > 55) return { columns: [] };
    }
  }
  if (!columns.length || (columns.length > 1 && columns.some((c) => c.x === undefined))) return { columns: [] };
  if (columns.length > 1) columns.sort((a, b) => a.x! - b.x!);
  const byColumn = columns.map(() => new Map<LabelField, Cell[]>());
  for (const r of rows.slice(first)) {
    const nutrient = identify(r.text);
    if (!nutrient) continue;
    const values = cells(r, nutrient.at, nutrient.field);
    if (columns.length === 1) {
      // Multiple numbers in the same unit could be an unread second
      // column. With no positional separation do not choose one.
      if (new Set(values.map((v) => v.unit)).size !== values.length) continue;
      const old = byColumn[0].get(nutrient.field) ?? [];
      byColumn[0].set(nutrient.field, [...old, ...values]);
      continue;
    }
    for (const value of values) {
      if (value.x === undefined) continue;
      const distances = columns
        .map((c, i) => ({ d: Math.abs(c.x! - value.x!), i }))
        .sort((a, b) => a.d - b.d);
      const [closest, next] = distances;
      if (!next || closest.d > 65 || next.d - closest.d < 18) continue;
      const old = byColumn[closest.i].get(nutrient.field) ?? [];
      byColumn[closest.i].set(nutrient.field, [...old, value]);
    }
  }
  return {
    multiple: columns.length > 1,
    columns: columns.map(({ basis }, i) => {
      const draft: LabelDraft = { basis, values: {}, convertedFromKj: false };
      for (const field of fields) {
        const values = byColumn[i].get(field) ?? [];
        if (!values.length || values.some((cell) => cell.uncertain)) continue;
        const unit = field === "kcal" ? values.some((v) => v.unit === "kcal") ? "kcal" : "kj" : "g";
        const used = [...new Set(values.filter((v) => v.unit === unit).map((v) => v.value))];
        if (used.length !== 1) continue;
        if (unit === "kj") {
          draft.convertedFromKj = true;
          draft.values.kcal = Math.round((used[0] / 4.184) * 10) / 10;
        } else draft.values[field] = used[0];
      }
      const mass = basis === "g" ? 100 : basis === "serving" ? massPerServing : undefined;
      const { kcal, protein = 0, fat = 0, carbs = 0 } = draft.values;
      // Decimal points can disappear with high OCR confidence. A clearly
      // impossible sum or fat/protein energy conflict needs manual review.
      // Don't use carbohydrate calories as a lower bound (fiber/polyols).
      if ((mass !== undefined && protein + fat + carbs > mass + 1)
        || (kcal !== undefined && 4 * protein + 9 * fat > kcal * 1.25 + 10)) {
        return { basis, values: {}, convertedFromKj: false };
      }
      return draft;
    }).filter((d) => Object.keys(d.values).length > 0),
  };
}

export function mergeNutritionLabel(
  current: { basis: LabelBasis | ""; values: LabelFormValues },
  draft: LabelDraft,
) {
  const conflict = current.basis ? draft.basis !== current.basis : fields.some((key) => current.values[key].trim() !== "");
  const values = { ...current.values };
  const filled: LabelField[] = [];
  if (!conflict) for (const field of fields) {
    const value = draft.values[field];
    if (values[field].trim() === "" && value !== undefined) {
      values[field] = String(value);
      filled.push(field);
    }
  }
  return { basis: conflict ? current.basis : draft.basis, values, filled, conflict };
}
