#!/usr/bin/env node
/* Attrappe für wrangler, nur für die Tests von scripts/setup.mjs (BL_SETUP_WRANGLER). Gibt vor, ein Cloudflare-Konto zu sein;
   der Zustand liegt in der Datei $FAKE_WR_STATE, jeder Aufruf wird in $FAKE_WR_LOG protokolliert (Argumente, nie Stdin). */
import fs from "node:fs";

const argv = process.argv.slice(2);
const stateFile = process.env.FAKE_WR_STATE;
const logFile = process.env.FAKE_WR_LOG;
const load = () => { try { return JSON.parse(fs.readFileSync(stateFile, "utf8")); } catch { return { loggedIn: process.env.FAKE_LOGGED_OUT !== "1", kv: [], d1: [], secrets: {}, deploys: [] }; } };
const save = (s) => fs.writeFileSync(stateFile, JSON.stringify(s));
fs.appendFileSync(logFile, argv.join(" ") + "\n");
const st = load();
const cfgPath = () => { const i = argv.indexOf("-c"); return i >= 0 ? argv[i + 1] : null; };
const out = (o) => process.stdout.write(typeof o === "string" ? o : JSON.stringify(o) + "\n");
const hex = (n) => Array.from({ length: n }, () => "0123456789abcdef"[Math.floor(Math.random() * 16)]).join("");
const stdin = () => { try { return fs.readFileSync(0, "utf8"); } catch { return ""; } };

const [a, b, c] = argv;
if (a === "whoami") {
  if (!st.loggedIn) { process.stderr.write("Not logged in.\n"); process.exit(1); }
  out({ loggedIn: true, email: "tester@example.test", accounts: [{ name: "Testkonto", id: "0123456789abcdef0123456789abcdef" }] });
} else if (a === "login") { st.loggedIn = true; save(st); out("Erfolgreich angemeldet.\n"); }
else if (a === "kv" && b === "namespace" && c === "list") out(st.kv);
else if (a === "kv" && b === "namespace" && c === "create") { st.kv.push({ id: hex(32), title: argv[3] }); save(st); out("Namespace angelegt\n"); }
else if (a === "d1" && b === "list") out(st.d1.map((d) => ({ uuid: d.uuid, name: d.name })));
else if (a === "d1" && b === "create") { st.d1.push({ uuid: "d1d1d1d1-0000-4000-8000-" + hex(12), name: argv[2], flags: argv.slice(3), jurisdiction: argv.includes("--jurisdiction=eu") ? "eu" : undefined }); save(st); out("Datenbank angelegt\n"); }
else if (a === "d1" && b === "info") { const d = st.d1.find((x) => x.name === argv[2]) || {}; out({ name: d.name, uuid: d.uuid, ...(process.env.FAKE_JURISDICTION ? { jurisdiction: process.env.FAKE_JURISDICTION } : d.jurisdiction ? { jurisdiction: d.jurisdiction } : {}) }); }
else if (a === "d1" && b === "migrations" && c === "apply") out("Migrationen angewendet\n");
else if (a === "d1" && b === "migrations" && c === "list") out("No migrations to apply!\n");
else if (a === "secret" && b === "list") { if (!st.deploys.length && !Object.keys(st.secrets).length) process.exit(1); out(Object.keys(st.secrets).map((name) => ({ name, type: "secret_text" }))); }
else if (a === "secret" && b === "put") { st.secrets[c] = stdin().replace(/\n$/, ""); save(st); out("Secret gesetzt\n"); }
else if (a === "deploy") {
  const cfg = fs.readFileSync(cfgPath(), "utf8");
  if (/__OAUTH_KV_ID__|__D1_ID__/.test(cfg)) { process.stderr.write("Platzhalter nicht ersetzt\n"); process.exit(1); }
  const domain = (cfg.match(/^pattern = "([^"]+)"/m) || [])[1];
  const target = domain ? "https://" + domain : "https://baseline-cloud.testkonto.workers.dev";
  st.deploys.push({ baseUrl: (cfg.match(/^BASE_URL = "([^"]*)"/m) || [])[1] ?? null });
  save(st);
  fs.appendFileSync(process.env.WRANGLER_OUTPUT_FILE_PATH, JSON.stringify({ type: "deploy", version: 1, worker_name: "baseline-cloud", targets: [target] }) + "\n");
  out("Deployed baseline-cloud\n");
} else { process.stderr.write("unbekannter Aufruf: " + argv.join(" ") + "\n"); process.exit(2); }
