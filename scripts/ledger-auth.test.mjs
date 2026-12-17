import assert from "node:assert/strict";
import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { exportPKCS8, generateKeyPair, jwtVerify } from "jose";
import { ledgerSigningKeyPath, signLedgerRequest } from "../src/lib/nutrition/ledger-auth.server.ts";

test("ledger upgrade cannot silently switch a legacy Java deployment back to SQL", () => {
  assert.equal(ledgerSigningKeyPath({}), undefined);
  assert.throws(() => ledgerSigningKeyPath({ CALOMATE_SERVICE_TOKEN: "legacy-placeholder" }));
  assert.equal(ledgerSigningKeyPath({
    CALOMATE_SERVICE_TOKEN: "legacy-placeholder",
    CALOMATE_AUTH_PRIVATE_KEY_PATH: "  /test/secret.pem  ",
  }), "/test/secret.pem");
});

test("ledger signer refuses shared development and invalid owners", async () => {
  for (const owner of ["", " ", "dev-user", "x".repeat(256)]) {
    await assert.rejects(signLedgerRequest(owner, "/unused"), /requires an authenticated account/);
  }
});

test("ledger signer binds its assertion to the account and target service", async () => {
  const dir = await mkdtemp(join(tmpdir(), "calomate-test-key-"));
  try {
    const { privateKey, publicKey } = await generateKeyPair("RS256", { extractable: true });
    const path = join(dir, "private.pem");
    await chmod(dir, 0o700);
    await writeFile(path, await exportPKCS8(privateKey), { mode: 0o600 });
    const { payload } = await jwtVerify(await signLedgerRequest("test-owner-1", path), publicKey, {
      algorithms: ["RS256"],
      issuer: "calomate-bff",
      audience: "calomate-ledger",
      subject: "test-owner-1",
    });
    assert.equal(payload.exp - payload.iat, 30);
    assert.deepEqual(Object.keys(payload).sort(), ["aud", "exp", "iat", "iss", "sub"]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
