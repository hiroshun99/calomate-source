import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { generateKeyPairSync, randomUUID } from "node:crypto";
import { once } from "node:events";
import { access, cp, mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";

const root = new URL("../", import.meta.url);
const app = "http://127.0.0.1:8080";
const jar = new URL("backend/target/nutrition-0.1.0.jar", root);
const children = [];
let browser;

// Do not reuse running services or inherit the checkout's auth/database configuration.
async function checkPort(port) {
  const probe = createServer();
  probe.listen(port, "127.0.0.1");
  try {
    await once(probe, "listening");
  } catch (error) {
    throw new Error(`Port ${port} must be free for isolated QA.`, { cause: error });
  } finally {
    if (probe.listening) await new Promise((resolve) => probe.close(resolve));
  }
}

async function launch(command, args, cwd, env, ready) {
  const child = spawn(command, args, { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
  children.push(child);
  let log = "";
  let failure;
  const capture = (data) => { log = (log + data).slice(-12_000); };
  child.stdout.on("data", capture);
  child.stderr.on("data", capture);
  child.once("error", (error) => { failure = error; });
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline && child.exitCode === null && !failure) {
    if (ready.test(log)) return;
    await sleep(150);
  }
  throw new Error(`Local QA service did not start: ${command}\n${log}`, { cause: failure });
}

async function stop(child) {
  if (child.exitCode !== null || child.signalCode !== null || !child.pid) return;
  const closed = once(child, "close");
  child.kill();
  const exited = await Promise.race([closed.then(() => true), sleep(2500, false, { ref: false })]);
  if (!exited) {
    child.kill("SIGKILL");
    await closed;
  }
}

function account() {
  return { email: `qa-${randomUUID()}@example.invalid`, password: randomUUID() };
}

async function checkAnalysis() {
  browser = await chromium.launch({
    executablePath: process.env.CALOMATE_QA_CHROMIUM || undefined,
  });
  const context = await browser.newContext({
    viewport: { width: 393, height: 852 },
    locale: "ja-JP",
    timezoneId: "America/Los_Angeles",
  });
  await context.route("**/*", (route) => new URL(route.request().url()).origin === app
    ? route.continue()
    : route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(25_000);
  // In Los Angeles this UTC instant is still Nov 1, the DST transition day.
  await page.clock.setFixedTime(new Date("2026-11-02T02:30:00Z"));
  const button = (name) => page.getByRole("button", { name, exact: true });

  async function signup() {
    const user = account();
    await page.waitForURL(app + "/login");
    await page.waitForLoadState("networkidle");
    // The authenticated-state check must settle before the login form mounts.
    await button("登録済みの方はログイン").click();
    await button("はじめての方はアカウント登録").click();
    await page.locator("input[autocomplete=name]").fill("QA");
    await page.locator("input[type=email]").fill(user.email);
    await page.locator("input[type=password]").fill(user.password);
    const registered = page.waitForResponse((r) => r.url() === app + "/api/auth/sign-up/email");
    const newDocument = page.waitForResponse((r) =>
      r.url() === app + "/" && r.request().isNavigationRequest(),
    );
    await button("登録してはじめる").click();
    assert.equal((await registered).status(), 200);
    await newDocument;
    await page.waitForLoadState("networkidle");
    for (const name of ["次へ", "次へ", "はじめる"]) await button(name).click();
    await button("サンプルを入れる").waitFor();
  }

  function nextTotals(first, last, expectedCount) {
    return page.waitForResponse(async (r) => {
      if (r.request().method() !== "GET" || !r.ok() || !r.url().includes("/_serverFn/")) return false;
      if (r.headers()["cache-control"] !== "private, no-store") return false;
      const body = await r.text();
      return body.includes(first) && body.includes(last)
        && (body.match(/"date"/g) ?? []).length === expectedCount
        && body.includes('"kcal"') && body.includes('"protein"')
        && body.includes('"fat"') && body.includes('"carbs"');
    });
  }

  await page.goto(app);
  await signup();
  await button("サンプルを入れる").click();
  await page.getByRole("listitem").filter({ hasText: "白米ごはん" }).first().waitFor();
  const weekly = nextTotals("2026-10-26", "2026-11-01", 7);
  await button("分析").click();
  const weeklyResponse = await weekly;
  const weeklyUrl = weeklyResponse.url();
  const samplePayload = await weeklyResponse.text();
  await page.locator(".recharts-pie").waitFor();

  const monthly = nextTotals("2026-10-03", "2026-11-01", 30);
  await button("30").click();
  await monthly;

  // Simulated failure only on the discovered localhost analysis route.
  const isAnalysis = (url) => url.pathname === new URL(weeklyUrl).pathname;
  await page.route(isAnalysis, (route) => route.fulfill({ status: 503, body: "QA" }));
  const offline = page.waitForResponse((r) => isAnalysis(new URL(r.url())) && r.status() === 503);
  await button("7").click();
  await offline;
  await page.locator(".recharts-pie").waitFor();
  await page.unroute(isAnalysis);

  await button("設定").click();
  const logout = page.waitForResponse((r) => r.url() === app + "/api/auth/sign-out");
  // The client also performs a full redirect after logout. Do not interact
  // with the transient login form that can render before that load commits.
  const redirect = page.waitForResponse((r) =>
    r.url() === app + "/" && r.request().isNavigationRequest(),
  );
  const newDocument = page.waitForEvent("domcontentloaded");
  await button("Sign out").click();
  assert.equal((await logout).status(), 200);
  await Promise.all([redirect, newDocument]);
  await signup();
  const empty = nextTotals("2026-10-26", "2026-11-01", 7);
  await button("分析").click();
  const emptyResponse = await (await empty).text();
  assert.notEqual(emptyResponse, samplePayload, "The second account must not receive the first account's totals");
  await page.getByText("この日の記録がありません", { exact: true }).waitFor();
  assert.equal(await page.locator(".recharts-pie").count(), 0);
}

const sandbox = await mkdtemp(join(tmpdir(), "calomate-analysis-"));
try {
  await access(jar);
  await Promise.all([checkPort(8080), checkPort(8090)]);
  const checkout = join(sandbox, "app");
  const secrets = join(sandbox, "keys");
  await mkdir(checkout);
  await mkdir(secrets, { mode: 0o700 });
  for (const path of ["src", "public", "scripts", "migrations", "package.json", "tsconfig.json", "vite.config.ts"]) {
    await cp(new URL(path, root), join(checkout, path), { recursive: true });
  }
  await symlink(new URL("node_modules/", root), join(checkout, "node_modules"), "dir");
  await writeFile(join(checkout, "qa.vite.config.ts"), [
    'import config from "./vite.config";',
    'export default (env) => { const base = config(env); return { ...base, server: { ...base.server, watch: null }, cacheDir: ".qa-vite-cache" }; };',
  ].join("\n"));

  const { privateKey, publicKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
    publicKeyEncoding: { type: "spki", format: "pem" },
  });
  const privatePath = join(secrets, "private.pem");
  const publicPath = join(secrets, "public.pem");
  await writeFile(privatePath, privateKey, { mode: 0o600 });
  await writeFile(publicPath, publicKey, { mode: 0o600 });
  const env = { PATH: process.env.PATH ?? "", HOME: sandbox, TMPDIR: sandbox };
  const java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, "bin", "java") : "java";
  await launch(java, ["-jar", fileURLToPath(jar)], sandbox, {
    ...env,
    CALOMATE_DB_URL: "jdbc:h2:mem:analysis_qa",
    CALOMATE_AUTH_PUBLIC_KEY_PATH: publicPath,
  }, /Started NutritionApplication/);
  await launch(process.execPath, [
    join(checkout, "node_modules/vite/bin/vite.js"),
    "dev", "--config", "qa.vite.config.ts", "--host", "127.0.0.1", "--port", "8080", "--strictPort",
  ], checkout, {
    ...env,
    VITE_AUTH_ENABLED: "true",
    CALOMATE_AUTH_PRIVATE_KEY_PATH: privatePath,
  }, /Local:\s+http:\/\/127\.0\.0\.1:8080\//);
  await checkAnalysis();
  console.log("Analysis browser regression passed: 7/30 calendar days, Java totals, offline fallback, account isolation.");
} finally {
  await browser?.close();
  await Promise.all(children.map(stop));
  await rm(sandbox, { recursive: true, force: true });
}
