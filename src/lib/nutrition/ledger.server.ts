import { z } from "zod";
import type { LedgerSnapshot } from "./store";
import { ledgerSigningKeyPath, signLedgerRequest } from "./ledger-auth.server";

const revision = z.string().uuid();
const responseSchema = z.object({
  revision,
  metadata: z.record(z.string(), z.unknown()).nullable(),
  logs: z.array(z.record(z.string(), z.unknown())),
});

const amount = z.number().finite().nonnegative();
const totalsSchema = z.array(z.object({
  date: z.iso.date(),
  kcal: amount,
  protein: amount,
  fat: amount,
  carbs: amount,
}));

// Only the authenticated server function may choose an owner.
export function ledgerClient(owner: string) {
  const keyPath = ledgerSigningKeyPath();
  if (!keyPath) return null;
  const authorize = () => signLedgerRequest(owner, keyPath);
  const origin = process.env.CALOMATE_JAVA_ORIGIN?.trim() || "http://127.0.0.1:8090";
  const endpoint = new URL("/internal/v1/ledger", origin).toString();

  async function request(body?: string) {
    const token = await authorize();
    const response = await fetch(endpoint, {
      method: body ? "PUT" : "GET",
      body,
      headers: {
        Authorization: "Bearer " + token,
          "Content-Type": "application/json",
      },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok && !(body ? response.status === 409 : response.status === 404)) {
      throw new Error("Ledger service failed: " + response.status);
    }
    return response;
  }

  return {
    async dailyTotals(end: string, days: 7 | 30, revision: string) {
      const query = new URLSearchParams({ end, days: String(days), revision });
      const response = await fetch(`${endpoint}/daily-totals?${query}`, {
        headers: { Authorization: "Bearer " + await authorize() },
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(3000),
      });
      if (response.status === 409) return null;
      if (!response.ok) throw new Error("Daily totals unavailable: " + response.status);
      return totalsSchema.length(days).parse(await response.json());
    },
    async load() {
      const response = await request();
      if (response.status === 404) return null;
      return responseSchema.parse(await response.json());
    },
    async save({ logs, ...metadata }: LedgerSnapshot, version: string | null) {
      const response = await request(JSON.stringify({ revision: version, metadata, logs }));
      if (response.status === 409) return { conflict: true as const };
      const saved = z.object({ revision }).parse(await response.json());
      return { conflict: false as const, revision: saved.revision };
    },
  };
}
