import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { sign, verify } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, statSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

test("development key initialization preserves the key pair and separates public/private files", (t) => {
  const work = mkdtempSync(join(tmpdir(), "calomate-keys-test-"));
  t.after(() => rmSync(work, { recursive: true, force: true }));
  const script = fileURLToPath(new URL("./create-dev-keys.mjs", import.meta.url));
  const privatePath = join(work, "private.pem");
  const publicPath = join(work, "public.pem");
  const run = () => execFileSync(process.execPath, [script, privatePath, publicPath]);

  run();
  const privateKey = readFileSync(privatePath);
  const publicKey = readFileSync(publicPath);
  assert.match(privateKey.toString(), /^-----BEGIN PRIVATE KEY-----/);
  assert.match(publicKey.toString(), /^-----BEGIN PUBLIC KEY-----/);
  if (process.platform !== "win32") assert.equal(statSync(privatePath).mode & 0o777, 0o600);
  const message = Buffer.from("development fixture");
  assert.ok(verify("sha256", message, publicKey, sign("sha256", message, privateKey)));

  unlinkSync(publicPath);
  run();
  assert.deepEqual(readFileSync(privatePath), privateKey);
  assert.deepEqual(readFileSync(publicPath), publicKey);
});
