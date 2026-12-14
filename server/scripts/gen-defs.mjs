#!/usr/bin/env node
/* Erzeugt src/tools/defs.json aus den App-Quellen (src/core/40-tools.js, 41-tools-write.js, 50-goals.js, 34-importer.js).
   Nur zur Entwicklung: der Server liest zur Laufzeit keine App-Quellen, nur defs.json.
   Aufruf:  node scripts/gen-defs.mjs           schreibt src/tools/defs.json
            node scripts/gen-defs.mjs --check   vergleicht mit der vorhandenen Datei (Exit 1 bei Abweichung)
   Die Lese-Tools übernehmen Beschreibung und Schema wörtlich aus der App (der Guardrail-Zusatz kommt erst zur Laufzeit dazu);
   die propose_*-Tools bekommen einen festen Vorsatz und verweisen mit "appTool" auf das App-Werkzeug.
   Stufe 2: 41-tools-write.js wird in einer leeren VM geladen (BL.toolsWrite.list()); daraus kommen die neuen Lese-Werkzeuge und die Eingaben
   von propose_entry (eine Art je direktem log_*-Werkzeug, "entries" in defs.json). Fehlt für ein direktes App-Werkzeug eine Art, bricht die Erzeugung ab. */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..", "..");
const out = path.resolve(here, "..", "src", "tools", "defs.json");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");

/* Konstante "var NAME = <Ausdruck>;" als Wert holen */
function constant(src, name, ctx = {}) {
  const m = src.match(new RegExp("\\nvar " + name + "\\s*=\\s*([\\s\\S]*?[\"\\]]);\\n"));
  if (!m) throw new Error("Konstante nicht gefunden: " + name);
  return vm.runInNewContext(m[1], ctx);
}
/* Objekt-Literal ab Position i (zeigt auf "{") mit Klammerzählung unter Beachtung von Strings herauslösen */
function balanced(src, i) {
  let depth = 0, q = null;
  for (let k = i; k < src.length; k++) {
    const c = src[k];
    if (q) { if (c === "\\") k++; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'" || c === "`") { q = c; continue; }
    if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return src.slice(i, k + 1);
  }
  throw new Error("Klammer nicht geschlossen");
}
/* Beschreibung (Ausdruck bis ",\n  inputSchema:") und Schema (Objekt-Literal) eines Werkzeugs holen */
function toolSection(src, name, from = 0) {
  const at = src.indexOf('name:"' + name + '"', from);
  if (at < 0) throw new Error("Werkzeug nicht gefunden: " + name);
  const d0 = src.indexOf("description:", at) + "description:".length;
  const d1 = src.indexOf("inputSchema:", d0);
  const description = src.slice(d0, d1).replace(/,\s*$/, "");
  const s0 = src.indexOf("{", d1);
  return [null, description, balanced(src, s0)];
}

const tools = read("src/core/40-tools.js");
const goals = read("src/core/50-goals.js");
const importer = read("src/core/34-importer.js");

const SCHEMA_TEXT = constant(tools, "SCHEMA_TEXT");
const PLAN_DOC = constant(tools, "PLAN_DOC");
const GOAL_DOC = constant(goals, "GOAL_DOC");
const IM_KINDS = constant(importer, "IM_KINDS");
const helpMatch = importer.match(/function imHelp\(\)\{\s*return ([\s\S]*?);\n\}/);
if (!helpMatch) throw new Error("imHelp nicht gefunden");
const IM_HELP = vm.runInNewContext(helpMatch[1]);
const ctx = { SCHEMA_TEXT, PLAN_DOC, GOAL_DOC, BL: { importer: { help: () => IM_HELP, kinds: IM_KINDS } } };

function appTool(src, name) {
  const m = toolSection(src, name);
  const description = vm.runInNewContext(m[1], ctx);
  const inputSchema = vm.runInNewContext("(" + m[2] + ")", ctx);
  return { description, inputSchema };
}

const PREFIX = "VORSCHLAG (wird nicht sofort gespeichert; der Nutzer bestätigt in der Baseline-App unter Einstellungen > Cloud & KI-Connector > Vorschläge): ";
const read_ = (name, variants) => ({ name, ...appTool(tools, name), mutates: false, appTool: name, variants });
const readG = (name, variants) => ({ name, ...appTool(goals, name), mutates: false, appTool: name, variants });
/* In den Beschreibungen der Vorschlags-Tools heißen die App-Werkzeuge hier propose_* */
const RENAME = { set_config: "propose_config", save_training_plan: "propose_training_plan", create_goal: "propose_goal", update_goal: "propose_goal_update" };
const rename = (text) => Object.entries(RENAME).reduce((t, [a, b]) => t.split(a).join(b), text);
const prop = (name, app, src) => {
  const t = appTool(src, app);
  return { name, descriptionPrefix: PREFIX, description: PREFIX + rename(t.description), inputSchema: t.inputSchema, mutates: true, appTool: app, variants: [] };
};

/* propose_import hat sein Schema in proposeImportTool(); dort steht es als Objekt mit BL.importer.kinds.slice() */
const imp = (() => {
  const from = tools.indexOf("function proposeImportTool()");
  const m = toolSection(tools, "propose_import", from);
  const ctx2 = { ...ctx, BL: { importer: { help: () => IM_HELP, kinds: { slice: () => IM_KINDS.slice() } } } };
  return { description: vm.runInNewContext(m[1], ctx2), inputSchema: vm.runInNewContext("(" + m[2] + ")", ctx2) };
})();

/* ---------- Stufe 2: Werkzeuge aus 41-tools-write.js (läuft ohne App-Laufzeit; BL wird nur beim Laden beschrieben) ---------- */
const writeBox = { BL: {} };
vm.runInNewContext(read("src/core/41-tools-write.js"), writeBox);
const TW = writeBox.BL.toolsWrite;
if (!TW || typeof TW.tool !== "function") throw new Error("BL.toolsWrite fehlt in 41-tools-write.js");
function writeTool(name) {
  const t = TW.tool(name);
  if (!t) throw new Error("Werkzeug nicht gefunden (41-tools-write.js): " + name);
  return { description: t.description, inputSchema: JSON.parse(JSON.stringify(t.inputSchema)), koerper: !!t.koerper };
}
const readW = (name, variants) => {
  const t = writeTool(name);
  const d = { name, description: t.description, inputSchema: t.inputSchema, mutates: false, appTool: name, variants };
  if (t.koerper) d.koerper = true;
  return d;
};

/* propose_entry: eine Art je direktem log_*-Werkzeug; Reihenfolge = Häufigkeit (bei gekürzten Beschreibungen fallen die letzten zuerst weg) */
const ENTRY_ARTS = [
  ["wellbeing", "log_wellbeing"], ["intake", "log_intake"], ["injection", "log_injection"], ["measurement", "log_measurement"],
  ["note", "add_note"], ["meal", "log_meal"], ["set", "log_set"], ["day", "log_day"], ["session", "log_session"],
  ["eeg_night", "log_eeg_night"],
];
for (const n of TW.DIRECT) if (!ENTRY_ARTS.some((a) => a[1] === n)) throw new Error("Direktes App-Werkzeug ohne Art in propose_entry: " + n + " (ENTRY_ARTS in gen-defs.mjs ergänzen)");
for (const [, n] of ENTRY_ARTS) if (!TW.DIRECT.includes(n)) throw new Error("Art verweist auf ein Werkzeug, das nicht (mehr) direkt ist: " + n);
/* Drift: Vorschläge einer Art kommen nur in der App an, wenn ihr Werkzeug in CLOUD_TOOLS (src/core/92-cloud.js) steht – sonst bleiben sie auf dem Server „offen“ */
{
  const m = read("src/core/92-cloud.js").match(/var CLOUD_TOOLS = \[([^\]]*)\]/);
  if (!m) throw new Error("CLOUD_TOOLS in src/core/92-cloud.js nicht gefunden");
  const cloudTools = [...m[1].matchAll(/"([a-z_]+)"/g)].map((x) => x[1]);
  for (const [art, n] of ENTRY_ARTS) if (!cloudTools.includes(n)) throw new Error("Art " + art + ": Werkzeug " + n + " fehlt in CLOUD_TOOLS (src/core/92-cloud.js)");
}

/* Beschreibung einer Art: App-Text ohne den Satz zum Sofort-Speichern (der Connector legt nur Vorschläge an) und mit Connector-Namen.
   Sätze, die schon in der Einleitung oder im Zusatz stehen, entfallen (kürzere Beschreibung). */
const DROP = [
  /\s*Wird sofort gespeichert; der Nutzer kann bis 24 Stunden rückgängig machen\./,
  /\s*Nur Werte eintragen, die der Nutzer genannt hat; fehlt etwas, frage nach\./,
  /\s*Nur Angaben eintragen, die der Nutzer genannt hat\./,
  /\s*Nur Angaben des Nutzers eintragen, keine Werte erfinden\./,
];
function entryText(desc) {
  let t = desc;
  for (const re of DROP) t = t.replace(re, "");
  for (const [art, app] of ENTRY_ARTS) t = t.split(app).join("art " + art);
  t = t.split("propose_change").join("eine Korrektur in der App");
  return rename(t);
}
const TYPE_HINT = { number: "Zahl", integer: "ganze Zahl", boolean: "true|false", array: "Liste", object: "Objekt" };
/* Form von Listenelementen mit eigenen Feldern, z. B. [{name*, saetze* [{kg, wdh}]}] */
function shape(p) {
  const it = p.type === "array" ? p.items : p;
  if (!it || !it.properties) return "";
  const req = new Set(it.required || []);
  const inner = Object.entries(it.properties).map(([k, q]) => k + (req.has(k) ? "*" : "") + (shape(q) ? " " + shape(q) : "")).join(", ");
  return p.type === "array" ? "[{" + inner + "}]" : "{" + inner + "}";
}
function fieldList(schema) {
  const req = new Set(schema.required || []);
  return Object.entries(schema.properties || {}).filter(([k]) => k !== "datum").map(([k, p]) => {
    const hint = p.enum ? p.enum.join("|") : TYPE_HINT[p.type];
    return k + (req.has(k) ? "*" : "") + (hint ? " (" + hint + ")" : "") + (shape(p) ? " " + shape(p) : "") + (p.description ? " - " + p.description : "");
  }).join("; ");
}
/* Hinweise, die der App-Text nicht hergibt */
const ENTRY_HINTS = {
  eeg_night: "datum ist der Aufwachtag (Datum des Endes); start und ende als HH:MM; Werte nur aus dem Screenshot bzw. von den Angaben des Nutzers, nichts schätzen.",
  measurement: "Achtung: input hat hier ein eigenes Feld art (die Messart), z. B. art \"measurement\" mit input {art:\"gewicht\", wert:81.2}.",
};
const entries = {};
const entryLines = ENTRY_ARTS.map(([art, appName]) => {
  const t = writeTool(appName);
  entries[art] = { appTool: appName, inputSchema: t.inputSchema };
  return "- " + art + ": " + entryText(t.description) + (ENTRY_HINTS[art] ? " " + ENTRY_HINTS[art] : "") + " Felder: " + fieldList(t.inputSchema) + ".";
});
const ENTRY_INTRO = "VORSCHLAG (wird nicht sofort gespeichert; der Nutzer übernimmt oder verwirft ihn in der Baseline-App unter Einstellungen > Cloud & KI-Connector > Vorschläge): " +
  "Schlägt einen einfachen Eintrag für das Tagebuch der App vor. art wählt die Eintragsart, input enthält die Felder dazu (* = Pflicht; datum JJJJ-MM-TT, Standard heute). " +
  "Nur Angaben eintragen, die der Nutzer genannt hat; fehlt etwas, frage nach. Arten:\n";
const proposeEntryDef = {
  name: "propose_entry",
  descriptionPrefix: PREFIX,
  description: ENTRY_INTRO + entryLines.join("\n"),
  inputSchema: {
    type: "object",
    properties: {
      art: { type: "string", enum: ENTRY_ARTS.map((a) => a[0]), description: "Eintragsart" },
      input: { type: "object", description: "Felder der gewählten Art (siehe Beschreibung); nur die genannten Felder" },
    },
    required: ["art", "input"],
  },
  mutates: true,
  appTool: null,
  variants: [],
  entries,
};

/* propose_nutrition_profile (P2): Vorschlags-Werkzeug aus 41-tools-write.js, gleicher Name in der App und im Connector */
const nutriProfileDef = (() => {
  const t = writeTool("propose_nutrition_profile");
  return { name: "propose_nutrition_profile", descriptionPrefix: PREFIX, description: PREFIX + rename(t.description), inputSchema: t.inputSchema, mutates: true, appTool: "propose_nutrition_profile", variants: [] };
})();

const statusDef = {
  name: "get_sync_status",
  description: "Zeigt, wann die Baseline-App zuletzt Daten übertragen hat (Stand und Alter in Minuten), ob Körperwerte freigegeben sind und welche Auswertungen verfügbar sind. Zuerst aufrufen, wenn die Aktualität der Daten wichtig ist.",
  inputSchema: { type: "object", properties: {} },
  mutates: false, appTool: null, variants: [],
};
const proposalsDef = {
  name: "get_proposals",
  description: "Listet die Vorschläge, die über diesen Connector angelegt wurden, mit Status (offen, uebernommen, verworfen, abgeholt). Der Inhalt der Vorschläge wird nicht zurückgegeben.",
  inputSchema: { type: "object", properties: { status: { type: "string", enum: ["offen", "uebernommen", "verworfen", "abgeholt", "alle"], description: "Filter, Standard alle" } } },
  mutates: false, appTool: null, variants: [],
};

const defs = [
  statusDef,
  read_("get_profile", ["-"]),
  read_("get_config", ["-"]),
  read_("get_training", ["days=7", "days=14", "days=28", "days=60", "days=120"]),
  read_("get_training_sessions", ["days=14"]),
  { ...read_("get_body", ["days=7", "days=14", "days=30", "days=60"]), koerper: true },
  read_("get_blood_latest", ["-"]),
  read_("get_bio_age", ["-"]),
  read_("get_nutrition", ["-"]),
  read_("get_supplements", ["alle=0", "alle=1"]),
  readG("get_goals", ["alle=0", "alle=1"]),
  readW("get_wellbeing", ["days=14", "days=30"]),
  readW("get_intake", ["days=30"]),
  readW("get_injections", ["days=90"]),
  readW("get_measurements", ["art=gewicht", "art=blutdruck", "art=griffkraft", "art=vo2max", "art=kz", "art=taille"]),
  readW("get_longevity", ["-"]),
  readW("get_experiments", ["-"]),
  readW("get_notes", ["days=30"]),
  proposalsDef,
  prop("propose_config", "set_config", tools),
  prop("propose_training_plan", "save_training_plan", tools),
  prop("propose_goal", "create_goal", goals),
  prop("propose_goal_update", "update_goal", goals),
  { name: "propose_import", descriptionPrefix: PREFIX, description: PREFIX + rename(imp.description), inputSchema: imp.inputSchema, mutates: true, appTool: "propose_import", variants: [] },
  nutriProfileDef,
  proposeEntryDef,
];

const json = JSON.stringify(defs, null, 2) + "\n";
if (process.argv.includes("--check")) {
  const cur = fs.existsSync(out) ? fs.readFileSync(out, "utf8") : "";
  if (cur !== json) { console.error("defs.json weicht von den App-Quellen ab. Neu erzeugen: node scripts/gen-defs.mjs"); process.exit(1); }
  console.log("defs.json stimmt mit den App-Quellen überein (" + defs.length + " Werkzeuge).");
} else {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, json);
  console.log("geschrieben: " + path.relative(process.cwd(), out) + " (" + defs.length + " Werkzeuge)");
}
