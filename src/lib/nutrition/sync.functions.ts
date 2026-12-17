import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth/middleware";
import { getSql, persistPglite } from "@/lib/db";
import type { LedgerSnapshot } from "@/lib/nutrition/store";

const obj = z.record(z.string(), z.unknown());
const list = z.array(obj);

const ledgerSchema = z.object({
  onboarded: z.boolean(),
  profile: obj,
  logs: list,
  days: z.record(z.string(), obj),
  weights: list,
  measures: list,
  exercises: list,
  routines: list,
  recipes: list,
  templates: list,
  customs: list,
  journal: list,
  photos: list,
});

function parseLedger(value: unknown): LedgerSnapshot {
  return ledgerSchema.parse(
    typeof value === "string" ? JSON.parse(value) : value,
  ) as LedgerSnapshot;
}

export const loadLedger = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { ledgerClient } = await import("./ledger.server");
    const client = ledgerClient(context.userId);
    const saved = await client?.load();
    if (saved?.metadata) {
      return {
        snapshot: parseLedger({ ...saved.metadata, logs: saved.logs }),
        revision: saved.revision,
        analysisReady: true as const,
      };
    }
    // The previous SQL snapshot is a read-only import source in Java mode.
    const sql = await getSql();
    const rows = await sql<{ data: unknown }>`
      select data from shokucho_ledger where user_id = ${context.userId}
    `;
    let snapshot = rows.length ? parseLedger(rows[0].data) : null;
    if (saved) {
      const { emptySnapshot } = await import("./store");
      const previous = snapshot ?? emptySnapshot();
      const ids = new Set(saved.logs.map((row) => row.id));
      snapshot = parseLedger({
        ...previous,
        logs: [...previous.logs.filter((row) => !ids.has(row.id)), ...saved.logs],
      });
    }
    return {
      snapshot,
      revision: client ? (saved?.revision ?? null) : "legacy",
      analysisReady: false as const,
    };
  });

export const saveLedger = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const parsed = z
      .object({
        snapshot: ledgerSchema,
        expectedOwner: z.string(),
        revision: z.union([z.literal("legacy"), z.string().uuid(), z.null()]),
      })
      .parse(input);
    if (JSON.stringify(parsed.snapshot).length > 1_500_000) throw new Error("記録が大きすぎます");
    return parsed;
  })
  .handler(async ({ data, context }) => {
    if (data.expectedOwner !== context.userId) return { conflict: true as const };
    const { ledgerClient } = await import("./ledger.server");
    const client = ledgerClient(context.userId);
    if (client && data.revision !== "legacy") {
      return client.save(data.snapshot as LedgerSnapshot, data.revision);
    }
    if (client || data.revision !== "legacy") return { conflict: true as const };
    const sql = await getSql();
    const raw = JSON.stringify(data.snapshot);
    await sql`
      insert into shokucho_ledger (user_id, data, updated_at)
      values (${context.userId}, ${raw}::jsonb, now())
      on conflict (user_id) do update
      set data = excluded.data, updated_at = now()
    `;
    await persistPglite();
    return { conflict: false as const, revision: "legacy" };
  });

export const loadDailyAnalysis = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(
    z.object({
      end: z.iso.date(),
      days: z.union([z.literal(7), z.literal(30)]),
      revision: z.string().uuid(),
      expectedOwner: z.string(),
    }),
  )
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    // A response from a session changed in another tab is not for this view.
    if (data.expectedOwner !== context.userId) return null;
    const { ledgerClient } = await import("./ledger.server");
    return (await ledgerClient(context.userId)?.dailyTotals(data.end, data.days, data.revision)) ?? null;
  });
