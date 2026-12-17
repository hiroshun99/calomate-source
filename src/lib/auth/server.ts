import { randomBytes } from "node:crypto";
import { betterAuth } from "better-auth";
import { getPglite } from "@/lib/db";
import { pgliteDialect } from "./pglite-dialect";

const baseURL = new URL(process.env.BETTER_AUTH_URL ?? "http://127.0.0.1:8080");
if (baseURL.protocol !== "http:" || !["localhost", "127.0.0.1", "[::1]"].includes(baseURL.hostname)) {
  throw new Error("The public demo only supports a local loopback origin.");
}
const local = globalThis as typeof globalThis & { calomateDemoSecret?: string };
const secret = process.env.BETTER_AUTH_SECRET?.trim()
  || (local.calomateDemoSecret ??= randomBytes(32).toString("hex"));

export const auth = betterAuth({
  appName: "Calomate Local Demo",
  database: { dialect: pgliteDialect(getPglite), type: "postgres" },
  baseURL: baseURL.origin,
  trustedOrigins: [baseURL.origin],
  secret,
  emailAndPassword: { enabled: true },
});
