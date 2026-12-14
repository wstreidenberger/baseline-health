#!/usr/bin/env node
/* Ein-Befehl-Setup für Baseline Cloud (Cloudflare Worker "baseline-cloud").
   Aufruf:  npm run setup [-- Optionen]      oder   .\setup.ps1 / ./setup.sh
   Optionen:
     --domain <host>          Worker unter eigener Domain (Custom Domain) statt workers.dev
     --email off|cloudflare|resend|log   Anmeldung per E-Mail-Code (Standard: off; "log" gilt nur lokal)
     --email-from "Name <adresse>"       Absender (cloudflare: Adresse der onboardeten Domain; resend ohne Domain: Baseline <onboarding@resend.dev>)
     --email-allow a@x.de,b@y.de        E-Mail-Codes nur an diese Adressen
     --google-client-id <id>             Web-Client-ID aus der Google Cloud Console (kein Geheimnis)
     --google-json <datei>               von Google heruntergeladene client_secret_….json: liest Client-ID und Secret daraus
                                         (ohne Angabe sucht das Setup im Ordner Downloads nach einer passenden Datei und fragt nach)
     --coach off|allowlist|all           Coach-Guthaben (KI-Coach über das Anthropic-API-Guthaben des Betreibers; Standard: off)
     --coach-allow a@x.de,b@y.de         bei --coach allowlist: nur diese Konto-Adressen (Pflicht)
     --coach-model <id>                  Modell, das der Server erzwingt (Standard: claude-sonnet-5-5)
     --rotate                 Geheimnisse neu erzeugen bzw. neu abfragen (sonst bleiben vorhandene unberührt)
     --check                  nur Status anzeigen, nichts ändern
     --dry-run                nur die Befehle anzeigen, nichts ausführen und nichts schreiben
     --local                  lokale Entwicklung vorbereiten (.dev.vars, lokale Migrationen) statt Deploy
     --no-smoke               Rauchtest nach dem Deploy auslassen
   Die Schritte sind idempotent: Bereits Vorhandenes wird erkannt und übersprungen.
   Geheimnisse (GOOGLE_CLIENT_SECRET, RESEND_API_KEY, bei --coach ≠ off auch ANTHROPIC_API_KEY) werden verdeckt abgefragt, nur über stdin an wrangler übergeben,
   nie in Dateien geschrieben und nie ausgegeben. Konto-IDs landen in wrangler.deploy.toml (gitignored), nicht in wrangler.toml. */
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, "..");
/* BL_SETUP_WRANGLER und BL_SETUP_OUT dienen nur den Tests des Skripts (Attrappe statt wrangler, eigener Ausgabeordner) */
const WRANGLER = process.env.BL_SETUP_WRANGLER || path.join(ROOT, "node_modules", "wrangler", "bin", "wrangler.js");
const OUT = process.env.BL_SETUP_OUT || ROOT;
const TEMPLATE = path.join(ROOT, "wrangler.toml");
const DEPLOY_CFG = path.join(OUT, "wrangler.deploy.toml");
const STATE_FILE = path.join(OUT, ".setup-state.json");
const DEV_VARS = path.join(ROOT, ".dev.vars");
const DEV_VARS_EXAMPLE = path.join(ROOT, ".dev.vars.example");
export const WORKER = "baseline-cloud";
export const KV_TITLE = "baseline-cloud-OAUTH_KV";
export const DB_NAME = "baseline-cloud";
const TOTAL = 9;

/* ---------- Ausgabe ---------- */
const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (c, s) => (useColor ? `\x1b[${c}m${s}\x1b[0m` : s);
const green = (s) => paint("32", s), red = (s) => paint("31", s), yellow = (s) => paint("33", s), dim = (s) => paint("2", s), bold = (s) => paint("1", s);

/* ---------- Argumente ---------- */
export function parseArgs(argv) {
  const out = { flags: new Set(), values: {} };
  const valued = new Set(["domain", "email", "email-from", "email-allow", "google-client-id", "google-json", "coach", "coach-allow", "coach-model"]);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) throw new Error("Unbekanntes Argument: " + a);
    const eq = a.indexOf("=");
    const key = (eq > 0 ? a.slice(2, eq) : a.slice(2));
    if (valued.has(key)) {
      const val = eq > 0 ? a.slice(eq + 1) : argv[++i];
      if (val === undefined || (eq < 0 && val.startsWith("--"))) throw new Error("Für --" + key + " fehlt der Wert");
      out.values[key] = val;
    } else if (["rotate", "check", "dry-run", "local", "help", "no-smoke"].includes(key)) out.flags.add(key);
    else throw new Error("Unbekannte Option: --" + key);
  }
  return out;
}

/* ---------- wrangler.deploy.toml aus der Vorlage ---------- */
const tomlStr = (v) => '"' + String(v).replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
export function setVar(toml, key, value) {
  const re = new RegExp("^(" + key + "\\s*=\\s*).*$", "m");
  if (!re.test(toml)) throw new Error("Variable fehlt in wrangler.toml: " + key);
  return toml.replace(re, () => key + " = " + tomlStr(value));
}
/** Erzeugt die Deploy-Konfiguration: IDs einsetzen, Variablen setzen, optionale Blöcke (E-Mail-Binding, Custom Domain) anhängen */
export function renderDeployConfig(template, o) {
  let t = template;
  t = t.replace("__OAUTH_KV_ID__", o.kvId).replace("__D1_ID__", o.d1Id);
  t = setVar(t, "BASE_URL", o.baseUrl || "");
  t = setVar(t, "GOOGLE_CLIENT_ID", o.googleClientId || "");
  t = setVar(t, "EMAIL_MODE", o.emailMode || "off");
  t = setVar(t, "EMAIL_FROM", o.emailFrom || "");
  t = setVar(t, "EMAIL_ALLOWLIST", o.emailAllow || "");
  t = setVar(t, "DEV_MODE", "0");
  t = setVar(t, "COACH_MODE", o.coachMode || "off");
  t = setVar(t, "COACH_ALLOWLIST", o.coachAllow || "");
  t = setVar(t, "COACH_MODEL", o.coachModel || "claude-sonnet-5-5");
  if (o.domain) t = t.replace(/^workers_dev\s*=.*$/m, "workers_dev = false");
  let extra = "\n# ---- vom Setup ergänzt ----\n";
  if (o.emailMode === "cloudflare") extra += '\n[[send_email]]\nname = "EMAIL"\n';
  if (o.domain) extra += `\n[[routes]]\npattern = ${tomlStr(o.domain)}\ncustom_domain = true\n`;
  return t + (extra === "\n# ---- vom Setup ergänzt ----\n" ? "" : extra);
}

/** Google-Client-JSON (Download aus der Console) lesen: {clientId, secret, redirects} oder Fehler. Das Secret bleibt nur im Speicher. */
export function readGoogleJson(file) {
  const raw = JSON.parse(fs.readFileSync(file, "utf8"));
  const c = raw.web || raw.installed || raw;
  if (!c || typeof c.client_id !== "string" || !c.client_id.endsWith(".apps.googleusercontent.com")) throw new Error("keine Google-Client-Datei (client_id fehlt)");
  if (typeof c.client_secret !== "string" || !c.client_secret) throw new Error("client_secret fehlt in der Datei");
  return { clientId: c.client_id.trim(), secret: c.client_secret.trim(), redirects: Array.isArray(c.redirect_uris) ? c.redirect_uris : [] };
}
/** Neueste client_secret_*.json im Downloads-Ordner, deren Weiterleitung auf /login/google/callback zeigt */
export function findGoogleJson(dir = path.join(os.homedir(), "Downloads")) {
  let files = [];
  try { files = fs.readdirSync(dir).filter((f) => /^client_secret_.*\.json$/i.test(f)).map((f) => path.join(dir, f)); } catch { return null; }
  files.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  for (const f of files) {
    try { const g = readGoogleJson(f); if (g.redirects.some((u) => String(u).endsWith("/login/google/callback"))) return f; } catch { /* nächste Datei */ }
  }
  return null;
}

export function planFromOptions(args, state) {
  const v = args.values;
  const domain = (v.domain ?? state.domain ?? "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  let emailMode = (v.email ?? state.emailMode ?? "off").toLowerCase();
  if (!["off", "log", "cloudflare", "resend"].includes(emailMode)) throw new Error("--email muss off, cloudflare, resend oder log sein");
  const notes = [];
  if (emailMode === "log") { notes.push("E-Mail-Modus log funktioniert nur lokal (npm run dev). Auf dem Server bleibt die Anmeldung per E-Mail-Code aus (EMAIL_MODE=off)."); emailMode = "off"; }
  if (emailMode === "cloudflare" && !domain) notes.push("Cloudflare Email Service braucht eine onboardete Absenderdomain. Ohne Domain ist cloudflare nicht nutzbar; verwende Google-Login oder resend mit onboarding@resend.dev.");
  let emailFrom = v["email-from"] ?? state.emailFrom ?? "";
  if (!emailFrom && (emailMode === "cloudflare" || emailMode === "resend")) {
    const sender = domain ? domain.split(".").slice(-2).join(".") : "";
    emailFrom = sender ? "Baseline <login@" + sender + ">" : "Baseline <onboarding@resend.dev>";
    notes.push("Absender angenommen: " + emailFrom + (sender ? ". Passt das nicht zur onboardeten Absenderdomain, mit --email-from setzen." : ". Das gilt nur für Tests: onboarding@resend.dev sendet ausschließlich an die Adresse des Resend-Kontos."));
  }
  /* Coach-Guthaben: Standard aus; der Schlüssel selbst wird nie hier, sondern in Schritt 5 verdeckt abgefragt */
  const coachMode = (v.coach ?? state.coachMode ?? "off").toLowerCase();
  if (!["off", "allowlist", "all"].includes(coachMode)) throw new Error("--coach muss off, allowlist oder all sein");
  const coachAllow = (v["coach-allow"] ?? state.coachAllow ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
  if (coachAllow.some((a) => !/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(a))) throw new Error("--coach-allow: ungültige Adresse");
  if (coachMode === "allowlist" && !coachAllow.length) throw new Error("--coach allowlist braucht --coach-allow <adresse,…>");
  if (coachMode !== "allowlist" && v["coach-allow"]) notes.push("--coach-allow gilt nur bei --coach allowlist und wird ignoriert.");
  const coachModel = (v["coach-model"] ?? state.coachModel ?? "claude-sonnet-5-5").trim();
  if (!/^[A-Za-z0-9._-]{1,64}$/.test(coachModel)) throw new Error("--coach-model: ungültige Modell-ID");
  return {
    domain, emailMode, emailFrom,
    coachMode, coachAllow: coachMode === "allowlist" ? coachAllow.join(",") : "", coachModel,
    emailAllow: v["email-allow"] ?? state.emailAllow ?? "",
    googleClientId: (v["google-client-id"] ?? state.googleClientId ?? "").trim(),
    baseUrl: domain ? "https://" + domain : (state.baseUrl && !state.domain ? state.baseUrl : ""),
    notes,
  };
}

/* ---------- Prozesse ---------- */
const printCmd = (parts) => console.log(dim("      $ " + parts.join(" ")));

/** wrangler ausführen. capture=true: Ausgabe zurückgeben (und nicht anzeigen); sonst durchreichen (Browser-Login, Rückfragen). */
function wr(args, { capture = false, input, cwd = ROOT, env = {}, quiet = false } = {}) {
  const r = spawnSync(process.execPath, [WRANGLER, ...args], {
    cwd, encoding: "utf8", input, env: { ...process.env, ...env },
    stdio: capture ? ["pipe", "pipe", "pipe"] : input !== undefined ? ["pipe", "inherit", "inherit"] : "inherit",
    maxBuffer: 16 * 1024 * 1024,
  });
  if (r.error) throw r.error;
  return { status: r.status ?? 1, stdout: r.stdout || "", stderr: r.stderr || "" };
}
/** Stiller wrangler-Aufruf ohne Konfigurationsdatei (Arbeitsverzeichnis ist ein leeres Temp-Verzeichnis) */
function wrBare(args, opts = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bl-wr-"));
  try { return wr(args, { capture: true, cwd: dir, ...opts }); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
const json = (text) => { try { return JSON.parse(text.slice(text.search(/[[{]/))); } catch { return null; } };

/* ---------- Eingaben ---------- */
function ask(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => rl.question(question, (a) => { rl.close(); resolve(a.trim()); }));
}
/** Verdeckte Eingabe: nichts wird angezeigt, nichts protokolliert. */
function askHidden(question) {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    if (!stdin.isTTY) return reject(new Error("keine interaktive Eingabe verfügbar"));
    process.stdout.write(question);
    stdin.setRawMode(true); stdin.resume(); stdin.setEncoding("utf8");
    let buf = "";
    const finish = (err) => { stdin.setRawMode(false); stdin.pause(); stdin.removeListener("data", onData); process.stdout.write("\n"); err ? reject(err) : resolve(buf.trim()); };
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") return finish();
        if (ch === "\u0003") return finish(new Error("abgebrochen"));
        if (ch === "\u007f" || ch === "\b") buf = buf.slice(0, -1);
        else if (ch >= " ") buf += ch;
      }
    };
    stdin.on("data", onData);
  });
}
const interactive = () => !!(process.stdin.isTTY && process.stdout.isTTY);

/* ---------- Zustand ohne Geheimnisse ---------- */
const readState = () => { try { return JSON.parse(fs.readFileSync(STATE_FILE, "utf8")); } catch { return {}; } };
const writeState = (s) => fs.writeFileSync(STATE_FILE, JSON.stringify(s, null, 2) + "\n");

/* ---------- Schritte ---------- */
export async function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.flags.has("help")) { const src = fs.readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n"); console.log(src.slice(1, src.findIndex((l) => l.includes("*/")) + 1).join("\n").replace(/\s*\*\/$/, "")); return 0; }
  const dry = args.flags.has("dry-run");
  const check = args.flags.has("check");
  const rotate = args.flags.has("rotate");
  const state = readState();
  const plan = planFromOptions(args, state);
  const todos = [...plan.notes.map((n) => "Hinweis: " + n)];
  /* Google-Client aus der heruntergeladenen JSON-Datei: Client-ID in den Plan, Secret nur im Speicher */
  let googleSecret = "", googleJsonFile = "";
  if (!check) {
    let gj = args.values["google-json"] || "";
    if (!gj && !dry && !plan.googleClientId && interactive()) {
      const found = findGoogleJson();
      if (found) {
        const a = (await ask(`Google-Client-Datei gefunden: ${path.basename(found)} – verwenden? [J/n] `)).toLowerCase();
        if (["", "j", "ja", "y", "yes"].includes(a)) gj = found;
      }
    }
    if (gj) {
      try {
        const g = readGoogleJson(gj);
        plan.googleClientId = g.clientId;
        googleSecret = dry ? "" : g.secret;
        googleJsonFile = gj;
        console.log(dim(`  Google-Client aus ${path.basename(gj)} übernommen (Client-ID ${g.clientId.slice(0, 12)}…, Secret wird nicht angezeigt)`));
      } catch (e) { console.error(red("Google-Client-Datei unbrauchbar: " + e.message)); return 1; }
    }
  }
  const status = (n, name, st, extra = "") => {
    const label = st === "ok" ? green("OK") : st === "skip" ? dim("übersprungen") : st === "todo" ? yellow("TODO") : st === "dry" ? dim("angezeigt") : red("FEHLER");
    console.log(`${bold(`[${n}/${TOTAL}]`)} ${name} ... ${label}${extra ? "  " + extra : ""}`);
  };
  const fail = (n, name, msg) => { status(n, name, "fail"); console.error(red("      " + msg)); return 1; };

  console.log(bold("Baseline Cloud: Setup") + (dry ? dim("  (Trockenlauf: es wird nichts ausgeführt oder geschrieben)") : check ? dim("  (nur Status)") : ""));
  if (args.flags.has("local")) return localSetup(dry);

  if (!fs.existsSync(WRANGLER)) {
    console.error(red("wrangler ist nicht installiert. Zuerst im Ordner server ausführen: npm ci"));
    return dry ? 0 : 1;
  }
  console.log(dim(`  Worker: ${WORKER}   Adresse: ${plan.domain ? "https://" + plan.domain + " (eigene Domain)" : "workers.dev"}   E-Mail-Code: ${plan.emailMode}   Google-Login: ${plan.googleClientId ? "ja" : "noch ohne Client-ID"}   Coach-Guthaben: ${plan.coachMode}`));
  for (const n of plan.notes) console.log(yellow("  Hinweis: " + n));

  /* Sichtbare Angaben vorab erfragen, damit die Geheimnisse in Schritt 5 dazu passen */
  if (!dry && !check && interactive()) {
    if (!plan.googleClientId) plan.googleClientId = await ask("Google-Client-ID (aus der Google Cloud Console; Enter = vorerst ohne Google-Login): ");
    if ((plan.emailMode === "cloudflare" || plan.emailMode === "resend") && !plan.emailFrom) plan.emailFrom = await ask("Absender (z. B. Baseline <login@deine-domain.de>): ");
  }
  if ((plan.emailMode === "cloudflare" || plan.emailMode === "resend") && !plan.emailFrom) todos.push("EMAIL_FROM ist leer; ohne Absender wird kein E-Mail-Code gesendet.");

  const ids = { kv: dry ? "<KV_ID>" : "", d1: dry ? "<D1_ID>" : "" };
  const writeCfg = (baseUrl) => {
    if (dry || check) return;
    const toml = renderDeployConfig(fs.readFileSync(TEMPLATE, "utf8"), { kvId: ids.kv, d1Id: ids.d1, baseUrl: baseUrl ?? plan.baseUrl, googleClientId: plan.googleClientId, emailMode: plan.emailMode, emailFrom: plan.emailFrom, emailAllow: plan.emailAllow, domain: plan.domain, coachMode: plan.coachMode, coachAllow: plan.coachAllow, coachModel: plan.coachModel });
    fs.writeFileSync(DEPLOY_CFG, toml);
  };

  /* [1/9] Anmeldung */
  const N1 = "Cloudflare-Anmeldung";
  if (dry) {
    status(1, N1, "dry"); printCmd(["npx", "wrangler", "whoami", "--json"]); printCmd(["npx", "wrangler", "login", dim("   (nur wenn nicht angemeldet; Browser-Bestätigung)")]);
  } else {
    let who = wr(["whoami", "--json"], { capture: true });
    let loggedIn = who.status === 0;
    if (!loggedIn && !check) {
      console.log("      Nicht angemeldet. Der Browser öffnet sich; bitte die Anmeldung bei Cloudflare bestätigen.");
      wr(["login"]);
      who = wr(["whoami", "--json"], { capture: true });
      loggedIn = who.status === 0;
    }
    if (!loggedIn) {
      if (check) { status(1, N1, "todo", "nicht angemeldet (npx wrangler login)"); todos.push("Cloudflare: nicht angemeldet. Mit npm run setup oder npx wrangler login anmelden."); return finishCheckOffline(todos); }
      return fail(1, N1, "Anmeldung bei Cloudflare fehlgeschlagen.");
    }
    const info = json(who.stdout) || {};
    const accounts = Array.isArray(info.accounts) ? info.accounts : [];
    if (accounts.length > 1 && !process.env.CLOUDFLARE_ACCOUNT_ID) return fail(1, N1, `Mehrere Konten (${accounts.map((a) => a.name).join(", ")}). Bitte die Umgebungsvariable CLOUDFLARE_ACCOUNT_ID auf das gewünschte Konto setzen und neu starten.`);
    status(1, N1, "ok", info.email ? `angemeldet als ${info.email}${accounts.length === 1 ? " (" + accounts[0].name + ")" : ""}` : "");
  }

  /* [2/9] KV */
  const N2 = "KV-Namespace " + KV_TITLE;
  if (dry) {
    status(2, N2, "dry"); printCmd(["npx", "wrangler", "kv", "namespace", "list"]); printCmd(["npx", "wrangler", "kv", "namespace", "create", KV_TITLE, dim("   (nur wenn nicht vorhanden)")]);
  } else {
    const list = () => json(wr(["kv", "namespace", "list"], { capture: true }).stdout) || [];
    let ns = list().find((x) => x.title === KV_TITLE);
    if (!ns && !check) {
      const r = wrBare(["kv", "namespace", "create", KV_TITLE]);
      if (r.status !== 0) return fail(2, N2, "Anlegen fehlgeschlagen:\n" + (r.stderr || r.stdout).slice(-600));
      ns = list().find((x) => x.title === KV_TITLE);
      if (!ns) return fail(2, N2, "Namespace wurde angelegt, ist aber nicht auffindbar.");
      status(2, N2, "ok", "angelegt");
    } else if (ns) status(2, N2, "skip", "vorhanden");
    else { status(2, N2, "todo", "fehlt"); todos.push("KV-Namespace fehlt (npm run setup legt ihn an)."); }
    ids.kv = ns?.id || "";
  }

  /* [3/9] D1 */
  const N3 = "D1-Datenbank " + DB_NAME + " (EU)";
  if (dry) {
    status(3, N3, "dry"); printCmd(["npx", "wrangler", "d1", "list", "--json"]); printCmd(["npx", "wrangler", "d1", "create", DB_NAME, "--jurisdiction=eu", dim("   (nur wenn nicht vorhanden)")]);
    printCmd(["npx", "wrangler", "d1", "info", DB_NAME, "--json", dim("   (EU-Prüfung einer vorhandenen Datenbank)")]);
    console.log(dim("      schreibt wrangler.deploy.toml (Vorlage wrangler.toml + KV-/D1-ID + Variablen)"));
  } else {
    const list = () => json(wr(["d1", "list", "--json"], { capture: true }).stdout) || [];
    let db = list().find((x) => x.name === DB_NAME);
    let created = false;
    if (!db && !check) {
      const r = wrBare(["d1", "create", DB_NAME, "--jurisdiction=eu"]);
      if (r.status !== 0) return fail(3, N3, "Anlegen fehlgeschlagen:\n" + (r.stderr || r.stdout).slice(-600));
      db = list().find((x) => x.name === DB_NAME);
      if (!db) return fail(3, N3, "Datenbank wurde angelegt, ist aber nicht auffindbar.");
      created = true;
    }
    if (db) {
      ids.d1 = db.uuid || db.id;
      let note = created ? "angelegt mit Jurisdiktion eu" : "vorhanden";
      if (!created) {
        const info = json(wrBare(["d1", "info", DB_NAME, "--json"]).stdout) || {};
        const j = info.jurisdiction ?? info.Jurisdiction;
        if (j && String(j).toLowerCase() !== "eu") {
          console.log(yellow(`      WARNUNG: Die vorhandene Datenbank hat die Jurisdiktion "${j}", nicht eu. Sie enthält nur Konto- und Anmeldedaten (keine Gesundheitsinhalte). Für EU-Jurisdiktion: Datenbank sichern, löschen (npx wrangler d1 delete ${DB_NAME}) und das Setup erneut starten. Es wird nichts automatisch gelöscht.`));
          todos.push(`D1-Datenbank liegt nicht in der EU-Jurisdiktion (${j}).`);
          note += `, Jurisdiktion ${j}`;
        } else if (!j) note += ", Jurisdiktion nicht abfragbar (im Dashboard unter D1 > " + DB_NAME + " prüfen)";
        else note += ", Jurisdiktion eu";
      }
      status(3, N3, created ? "ok" : "skip", note);
    } else { status(3, N3, "todo", "fehlt"); todos.push("D1-Datenbank fehlt (npm run setup legt sie an)."); }
    if (!check && ids.kv && ids.d1) writeCfg();
    else if (!check) return fail(3, N3, "KV oder D1 nicht verfügbar; Abbruch vor dem Schreiben der Konfiguration.");
  }

  /* [4/9] Migrationen */
  const N4 = "Datenbank-Migrationen (remote)";
  if (dry) {
    status(4, N4, "dry"); printCmd(["npx", "wrangler", "d1", "migrations", "apply", DB_NAME, "--remote", "-c", "wrangler.deploy.toml"]);
  } else if (check) {
    if (!fs.existsSync(DEPLOY_CFG) || !ids.d1) status(4, N4, "skip", "noch nicht eingerichtet");
    else {
      const r = wr(["d1", "migrations", "list", DB_NAME, "--remote", "-c", DEPLOY_CFG], { capture: true });
      const open = /No migrations to apply/i.test(r.stdout + r.stderr);
      status(4, N4, open ? "ok" : "todo", open ? "alle angewendet" : "ausstehend");
      if (!open) todos.push("Datenbank-Migrationen sind nicht angewendet.");
    }
  } else {
    const r = wr(["d1", "migrations", "apply", DB_NAME, "--remote", "-c", DEPLOY_CFG]);
    if (r.status !== 0) return fail(4, N4, "Migrationen fehlgeschlagen.");
    status(4, N4, "ok");
  }

  /* [5/9] Geheimnisse */
  const N5 = "Geheimnisse (SESSION_SECRET, CODE_PEPPER" + (plan.googleClientId ? ", GOOGLE_CLIENT_SECRET" : "") + (plan.emailMode === "resend" ? ", RESEND_API_KEY" : "") + (plan.coachMode !== "off" ? ", ANTHROPIC_API_KEY" : "") + ")";
  const secretsNeeded = ["SESSION_SECRET", "CODE_PEPPER", ...(plan.googleClientId ? ["GOOGLE_CLIENT_SECRET"] : []), ...(plan.emailMode === "resend" ? ["RESEND_API_KEY"] : []), ...(plan.coachMode !== "off" ? ["ANTHROPIC_API_KEY"] : [])];
  if (dry) {
    status(5, N5, "dry");
    printCmd(["npx", "wrangler", "secret", "list", "--format", "json", "-c", "wrangler.deploy.toml"]);
    for (const s of secretsNeeded) printCmd([s === "SESSION_SECRET" || s === "CODE_PEPPER" ? "(zufälliger Wert, 32 Byte) |" : "(verdeckte Eingabe) |", "npx", "wrangler", "secret", "put", s, "-c", "wrangler.deploy.toml", dim("   (nur wenn fehlt oder --rotate)")]);
  } else if (check) {
    const r = fs.existsSync(DEPLOY_CFG) ? wr(["secret", "list", "--format", "json", "-c", DEPLOY_CFG], { capture: true }) : { status: 1, stdout: "" };
    const have = new Set((r.status === 0 ? json(r.stdout) || [] : []).map((x) => x.name));
    const missing = secretsNeeded.filter((s) => !have.has(s));
    status(5, N5, missing.length ? "todo" : "ok", missing.length ? "fehlt: " + missing.join(", ") : "alle gesetzt");
    if (missing.length) todos.push("Geheimnisse fehlen: " + missing.join(", "));
  } else {
    const r = wr(["secret", "list", "--format", "json", "-c", DEPLOY_CFG], { capture: true });
    const have = new Set((r.status === 0 ? json(r.stdout) || [] : []).map((x) => x.name));
    const missing = [];
    let setNow = 0;
    for (const s of secretsNeeded) {
      const fromJson = s === "GOOGLE_CLIENT_SECRET" && !!googleSecret;
      if (have.has(s) && !rotate && !fromJson) continue;
      let value;
      if (s === "SESSION_SECRET" || s === "CODE_PEPPER") value = randomBytes(32).toString("base64");
      else if (fromJson) { value = googleSecret; googleSecret = ""; }
      else {
        if (!interactive()) { missing.push(s); continue; }
        try { value = await askHidden(`${s} eingeben (die Eingabe bleibt unsichtbar): `); } catch (e) { return fail(5, N5, "Eingabe abgebrochen: " + e.message); }
        if (!value) { missing.push(s); continue; }
      }
      /* Wert nur über stdin an wrangler; nie als Argument, nie in Dateien, nie ausgegeben */
      const put = wr(["secret", "put", s, "-c", DEPLOY_CFG], { input: value + "\n" });
      value = "";
      if (put.status !== 0) return fail(5, N5, `Setzen von ${s} fehlgeschlagen.`);
      setNow++;
    }
    if (missing.length) { status(5, N5, "todo", "nicht gesetzt: " + missing.join(", ")); todos.push(`Noch setzen: ${missing.map((m) => `npx wrangler secret put ${m} -c wrangler.deploy.toml`).join(" und ")}`); }
    else status(5, N5, setNow ? "ok" : "skip", setNow ? `${setNow} gesetzt` : "alle vorhanden");
  }

  /* [6/9] Variablen und Bindings */
  const N6 = "Variablen und Bindings";
  if (dry) {
    status(6, N6, "dry");
    console.log(dim(`      GOOGLE_CLIENT_ID=${plan.googleClientId || "(Prompt, leer = kein Google-Login)"}  EMAIL_MODE=${plan.emailMode}  EMAIL_FROM=${plan.emailFrom || "-"}  EMAIL_ALLOWLIST=${plan.emailAllow || "-"}`));
    console.log(dim(`      COACH_MODE=${plan.coachMode}  COACH_ALLOWLIST=${plan.coachAllow || "-"}  COACH_MODEL=${plan.coachModel}`));
    if (plan.emailMode === "cloudflare") console.log(dim("      [[send_email]] name = \"EMAIL\" wird ergänzt"));
    if (plan.domain) console.log(dim(`      [[routes]] pattern = "${plan.domain}", custom_domain = true wird ergänzt (workers_dev = false)`));
  } else if (check) {
    status(6, N6, plan.googleClientId || plan.emailMode !== "off" ? "ok" : "todo", plan.googleClientId ? "Google-Login konfiguriert" : "kein Google-Client und kein E-Mail-Versand");
    if (!plan.googleClientId && plan.emailMode === "off") todos.push("Keine Anmeldeart eingerichtet: --google-client-id angeben oder --email nutzen.");
  } else {
    if (!plan.googleClientId && plan.emailMode === "off") todos.push("Keine Anmeldeart eingerichtet. Google-Client-ID nachtragen: npm run setup -- --google-client-id <id>");
    writeCfg();
    writeState({ domain: plan.domain, emailMode: plan.emailMode, emailFrom: plan.emailFrom, emailAllow: plan.emailAllow, googleClientId: plan.googleClientId, baseUrl: plan.baseUrl, coachMode: plan.coachMode, coachAllow: plan.coachAllow, coachModel: plan.coachModel });
    status(6, N6, "ok", "wrangler.deploy.toml geschrieben");
  }

  /* [7/9] Deploy */
  const N7 = "Deploy";
  let base = plan.baseUrl;
  if (dry) {
    status(7, N7, "dry"); printCmd(["npx", "wrangler", "deploy", "-c", "wrangler.deploy.toml"]);
    console.log(dim("      danach BASE_URL aus der Ausgabe eintragen und bei Änderung erneut deployen"));
  } else if (check) {
    status(7, N7, base ? "ok" : "todo", base ? base : "noch nicht deployt");
    if (!base) todos.push("Noch nicht deployt (npm run setup).");
  } else {
    const outFile = path.join(os.tmpdir(), "bl-deploy-" + process.pid + ".ndjson");
    const deploy = () => wr(["deploy", "-c", DEPLOY_CFG], { env: { WRANGLER_OUTPUT_FILE_PATH: outFile } });
    const targetUrl = () => {
      try {
        const lines = fs.readFileSync(outFile, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((e) => e.type === "deploy");
        const targets = (lines.at(-1)?.targets || []).map(String);
        const t = targets.find((x) => /\.workers\.dev/.test(x)) || targets[0] || "";
        return t ? (t.startsWith("http") ? t : "https://" + t).replace(/\/+$/, "") : "";
      } catch { return ""; } finally { try { fs.rmSync(outFile, { force: true }); } catch { /* egal */ } }
    };
    if (deploy().status !== 0) return fail(7, N7, "Deploy fehlgeschlagen.");
    const url = plan.domain ? "https://" + plan.domain : targetUrl();
    if (!url) return fail(7, N7, "Die Adresse des Workers ist aus der Ausgabe nicht ablesbar. Bitte BASE_URL in wrangler.deploy.toml selbst eintragen und erneut deployen.");
    base = url;
    if (base !== plan.baseUrl) {
      writeCfg(base);
      writeState({ ...readState(), baseUrl: base });
      console.log("      Adresse " + base + " in BASE_URL eingetragen; zweiter Deploy ...");
      if (deploy().status !== 0) return fail(7, N7, "Zweiter Deploy fehlgeschlagen.");
    }
    status(7, N7, "ok", base);
  }

  /* [8/9] Rauchtest */
  const N8 = "Rauchtest";
  if (dry) {
    status(8, N8, "dry"); printCmd(["node", "scripts/smoke.mjs", "<BASE_URL>"]);
  } else if (!base || args.flags.has("no-smoke")) status(8, N8, "skip", base ? "mit --no-smoke ausgelassen" : "keine Adresse bekannt");
  else {
    /* kurze Wartezeit nach dem Deploy: neue Versionen sind meist sofort, ein frisches workers.dev-Subdomain kann Sekunden brauchen */
    const { smoke } = await import("./smoke.mjs");
    let ok = false;
    for (let i = 0; i < (check ? 1 : 4) && !ok; i++) { if (i) await new Promise((r) => setTimeout(r, 4000)); ok = await smoke(base).catch(() => false); }
    status(8, N8, ok ? "ok" : "todo", ok ? "" : "nicht bestanden (Ausgabe oben)");
    if (!ok) todos.push("Rauchtest nicht bestanden: node scripts/smoke.mjs " + base);
  }

  /* [9/9] Abschluss */
  console.log(`${bold(`[9/${TOTAL}]`)} Zusammenfassung`);
  const B = base || "<BASE_URL>";
  console.log(`
      Connector-Adresse (Claude, ChatGPT):   ${bold(B + "/mcp")}
      Google-Redirect-URI (Google Console):  ${bold(B + "/login/google/callback")}
                                             http://127.0.0.1:8787/login/google/callback   (lokale Tests)
      Lösch-URL (Play Console):              ${bold(B + "/account/delete")}
      Datenschutz-URL:                       ${B}/privacy
      store/owner.json:                      "cloudUrl": "${B}"`);
  if (plan.emailMode === "off") todos.push("E-Mail-Code ist aus. Anmeldung läuft über Google. Für E-Mail-Codes: --email resend (Sandbox nur an die eigene Adresse) oder mit eigener Domain --domain und --email cloudflare|resend.");
  if (!dry && !plan.googleClientId) todos.push("Google-Client-ID fehlt: Anmeldung unmöglich, bis sie gesetzt ist (siehe README, Abschnitt Google).");
  if (!dry && googleJsonFile) todos.push(`Die Datei ${path.basename(googleJsonFile)} enthält das Google-Secret: jetzt löschen oder in den Passwortmanager verschieben (das Secret liegt nun als Worker-Geheimnis bei Cloudflare).`);
  if (plan.coachMode !== "off") {
    todos.push("Coach-Guthaben: den API-Schlüssel nur aus einem eigenen Workspace der Anthropic Console mit Spend-Limit (Empfehlung Testphase: 50 EUR/Monat) verwenden; er liegt nur als Worker-Geheimnis ANTHROPIC_API_KEY. Datenschutzerklärung und Data Safety vor Freischaltung für Dritte prüfen (docs/CLOUD.md).");
  }
  if (todos.length) { console.log("\n" + yellow("      Offen:")); for (const t of todos) console.log("        - " + t); }
  return 0;
}

function finishCheckOffline(todos) {
  console.log(dim("[2/9] bis [9/9] übersprungen (nicht angemeldet)"));
  for (const t of todos) console.log("      - " + t);
  return 0;
}

/** --local: lokale Entwicklung vorbereiten (kein Cloudflare-Konto nötig) */
function localSetup(dry) {
  console.log(bold("Lokale Entwicklung vorbereiten") + dim("  (kein Cloudflare-Konto nötig)"));
  const steps = [
    ["[1/3] .dev.vars aus .dev.vars.example anlegen (zufällige Entwicklungswerte)", () => {
      if (fs.existsSync(DEV_VARS)) return "vorhanden";
      let t = fs.readFileSync(DEV_VARS_EXAMPLE, "utf8");
      t = t.replace(/^SESSION_SECRET=.*$/m, "SESSION_SECRET=" + randomBytes(32).toString("base64url")).replace(/^CODE_PEPPER=.*$/m, "CODE_PEPPER=" + randomBytes(32).toString("base64url"));
      fs.writeFileSync(DEV_VARS, t);
      return "angelegt";
    }],
    ["[2/3] Lokale Datenbank-Migrationen", () => {
      const r = wr(["d1", "migrations", "apply", DB_NAME, "--local"], { capture: true });
      if (r.status !== 0) throw new Error((r.stderr || r.stdout).slice(-500));
      return "angewendet";
    }],
    ["[3/3] Hinweis", () => "Server starten: npm run dev   (http://127.0.0.1:8787)   Rauchtest: npm run smoke   Tests: npm test"],
  ];
  for (const [name, fn] of steps) {
    if (dry) { console.log(name + " ... " + dim("angezeigt")); continue; }
    try { console.log(name + " ... " + green("OK") + "  " + fn()); } catch (e) { console.log(name + " ... " + red("FEHLER") + "  " + e.message); return 1; }
  }
  if (dry) { printCmd(["npx", "wrangler", "d1", "migrations", "apply", DB_NAME, "--local"]); }
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().then((code) => process.exit(code), (e) => { console.error(red("Setup abgebrochen: " + (e instanceof Error ? e.message : e))); process.exit(1); });
}
