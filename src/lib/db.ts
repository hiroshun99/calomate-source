import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const globals = globalThis as typeof globalThis & { calomateLocalDb?: Promise<PGlite> };

export function getPglite() {
  return globals.calomateLocalDb ??= (async () => {
    const pg = new PGlite();
    for (const file of ["0001_auth.sql", "0002_ledger.sql"]) {
      await pg.exec(await readFile(resolve("migrations", file), "utf8"));
    }
    return pg;
  })().catch((error) => {
    globals.calomateLocalDb = undefined;
    throw error;
  });
}

export async function getSql() {
  const pg = await getPglite();
  return async <T = Record<string, unknown>>(strings: TemplateStringsArray, ...params: unknown[]) => {
    const sql = strings.reduce((text, part, index) => text + (index ? "$" + index : "") + part, "");
    return (await pg.query<T>(sql, params)).rows;
  };
}

// Compatibility hook with the existing ledger flow. Local demo data is ephemeral.
export function persistPglite(): Promise<void> {
  return Promise.resolve();
}
