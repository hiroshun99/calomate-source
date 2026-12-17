import { createPrivateKey, createPublicKey, generateKeyPairSync } from "node:crypto";
import { readFileSync, writeFileSync, chownSync, chmodSync, renameSync } from "node:fs";

const [privatePath, publicPath] = process.argv.slice(2);
if (!privatePath || !publicPath || privatePath === publicPath) {
  throw new Error("Expected separate private and public paths");
}

function writeKey(path, pem) {
  const staging = `${path}.${process.pid}.tmp`;
  writeFileSync(staging, pem, { mode: 0o600 });
  chmodSync(staging, 0o600);
  // Both application containers run as uid 1000; do not make the key world-readable.
  if (process.getuid?.() === 0) chownSync(staging, 1000, 1000);
  renameSync(staging, path);
}

let key;
try {
  key = createPrivateKey(readFileSync(privatePath));
} catch (err) {
  if (err.code !== "ENOENT") throw err;
  key = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
  writeKey(privatePath, key.export({ type: "pkcs8", format: "pem" }));
}
writeKey(publicPath, createPublicKey(key).export({ type: "spki", format: "pem" }));
