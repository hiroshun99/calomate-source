import { readFile } from "node:fs/promises";
import { importPKCS8, SignJWT } from "jose";

const issuer = "calomate-bff";
const audience = "calomate-ledger";
const algorithm = "RS256";
let cached: { path: string; key: Awaited<ReturnType<typeof importPKCS8>> } | undefined;

export function ledgerSigningKeyPath(env = process.env) {
  const path = env.CALOMATE_AUTH_PRIVATE_KEY_PATH?.trim();
  // Do not fork the ledger by silently going back to SQL after upgrading.
  if (!path && env.CALOMATE_SERVICE_TOKEN) {
    throw new Error("The Java ledger now requires CALOMATE_AUTH_PRIVATE_KEY_PATH");
  }
  return path;
}

// Only the server function, after authMiddleware, supplies the owner. This
// credential never crosses back to the browser or uses browser-provided IDs.
export async function signLedgerRequest(owner: string, path: string) {
  if (!owner.trim() || owner.length > 255 || owner === "dev-user") {
    throw new Error("The Java ledger requires an authenticated account");
  }
  const key = cached?.path === path
    ? cached.key
    : await importPKCS8(await readFile(path, "utf8"), algorithm);
  cached = { path, key };
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({})
    .setProtectedHeader({ alg: algorithm, typ: "JWT" })
    .setIssuer(issuer)
    .setAudience(audience)
    .setSubject(owner)
    .setIssuedAt(now)
    .setExpirationTime(now + 30)
    .sign(key);
}
