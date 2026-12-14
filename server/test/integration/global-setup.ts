/* Startet den Worker lokal mit `wrangler dev --local` (workerd, echte HTTP-Schnittstelle) für die End-zu-Ende-Tests.
   Datenbank, KV und Durable Objects liegen in einem frischen Temp-Verzeichnis und werden danach gelöscht. */
import { spawn, execFileSync, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { TestProject } from "vitest/node";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..", "..");
const wrangler = path.join(root, "node_modules", "wrangler", "bin", "wrangler.js");

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => { const p = (s.address() as net.AddressInfo).port; s.close(() => resolve(p)); });
  });
}

async function waitFor(url: string, child: ChildProcess, log: () => string, ms = 120000): Promise<void> {
  const until = Date.now() + ms;
  let exited: number | null = null;
  child.once("exit", (c) => { exited = c ?? -1; });
  while (Date.now() < until) {
    if (exited !== null) throw new Error("wrangler dev beendet (Code " + exited + "):\n" + log());
    try { const r = await fetch(url); if (r.ok) return; } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error("wrangler dev wurde nicht rechtzeitig bereit:\n" + log());
}

export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  if (process.env.E2E_BASE_URL) { project.provide("baseUrl", process.env.E2E_BASE_URL); return async () => {}; }
  const port = await freePort();
  const persist = fs.mkdtempSync(path.join(os.tmpdir(), "baseline-e2e-"));
  const env = { ...process.env, WRANGLER_SEND_METRICS: "false", WRANGLER_LOG: "warn", CI: "1", NO_COLOR: "1" };
  const common = ["--local", "--persist-to", persist];
  execFileSync(process.execPath, [wrangler, "d1", "migrations", "apply", "baseline-cloud", ...common], { cwd: root, env, stdio: "ignore" });
  let out = "";
  const child = spawn(process.execPath, [
    wrangler, "dev", ...common, "--port", String(port), "--ip", "127.0.0.1",
    "--var", "DEV_MODE:1", "--var", "EMAIL_MODE:log",
    "--var", "SESSION_SECRET:e2e-session-secret-0123456789abcdef0123456789",
    "--var", "CODE_PEPPER:e2e-code-pepper-0123456789abcdef0123456789",
  ], { cwd: root, env, stdio: ["ignore", "pipe", "pipe"], detached: true });
  child.stdout?.on("data", (d) => { out += String(d); if (out.length > 20000) out = out.slice(-10000); });
  child.stderr?.on("data", (d) => { out += String(d); if (out.length > 20000) out = out.slice(-10000); });
  const base = `http://127.0.0.1:${port}`;
  await waitFor(base + "/healthz", child, () => out);
  project.provide("baseUrl", base);
  return async () => {
    /* ganze Prozessgruppe beenden: wrangler startet workerd als Kindprozess */
    const kill = (sig: NodeJS.Signals) => { try { process.kill(-child.pid!, sig); } catch { /* schon beendet */ } };
    kill("SIGTERM");
    await new Promise((r) => setTimeout(r, 700));
    kill("SIGKILL");
    fs.rmSync(persist, { recursive: true, force: true });
  };
}

declare module "vitest" {
  export interface ProvidedContext { baseUrl: string }
}
