import { lookupPackagedFood, normalizeBarcode, type BarcodeLookup } from "./barcode";

const cache = new Map<string, { result: BarcodeLookup; until: number }>();
const pending = new Map<string, Promise<BarcodeLookup>>();
let requests: number[] = [];

export async function lookupBarcodeCached(input: string): Promise<BarcodeLookup> {
  const code = normalizeBarcode(input);
  if (!code) return { kind: "invalid" };
  const now = Date.now();
  const saved = cache.get(code);
  if (saved && saved.until > now) return saved.result;
  cache.delete(code);
  const existing = pending.get(code);
  if (existing) return existing;
  // Local per-instance guard. 429 is still handled for shared provider limits.
  requests = requests.filter((ts) => now - ts < 60_000);
  if (requests.length >= 70 || pending.size >= 8) return { kind: "rateLimited" };
  requests.push(now);
  const promise = lookupPackagedFood(code);
  pending.set(code, promise);
  try {
    const result = await promise;
    if (result.kind === "found" || result.kind === "incomplete" || result.kind === "missing") {
      if (cache.size >= 128) cache.delete(cache.keys().next().value!);
      cache.set(code, { result, until: Date.now() + (result.kind === "found" ? 15 : 2) * 60_000 });
    }
    return result;
  } finally {
    pending.delete(code);
  }
}
