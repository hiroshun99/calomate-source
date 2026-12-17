// 開発サーバーを通して既存の TypeScript 版と Java 版を比較する。
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const dir = mkdtempSync(join(tmpdir(), "calomate-"));
try {
  execFileSync(process.execPath, [
    require.resolve("typescript/bin/tsc"), "src/lib/nutrition/calc.ts",
    "--target", "es2022", "--module", "commonjs", "--skipLibCheck", "--outDir", dir,
  ], { stdio: "inherit" });
  const { sumLogs } = require(join(dir, "calc.js"));
  const { MICRO_KEYS } = require(join(dir, "types.js"));
  for (let count = 0; count < 30; count++) {
    const items = Array.from({ length: count }, (_, index) => ({
      amount: 0.7 + index * 12.5,
      per100: {
        kcal: 162, protein: 2.6, fat: 0.25, carbs: 37.2,
        ...Object.fromEntries(MICRO_KEYS.slice(0, index).map((key, n) => [key, n * 0.37])),
      },
    }));
    const response = await fetch("http://127.0.0.1:8080/api/nutrition/totals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items }),
      signal: AbortSignal.timeout(5000),
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), sumLogs(items), count + " 件の集計が不一致");
  }
  console.log("30 ケースで Java と TypeScript の集計が一致しました。");
} finally {
  rmSync(dir, { recursive: true, force: true });
}
