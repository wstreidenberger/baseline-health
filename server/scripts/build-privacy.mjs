#!/usr/bin/env node
/* Erzeugt src/generated/privacy.ts: die Datenschutzerklärung (../store/privacy-de.html, privacy-en.html), die der Worker unter /privacy ausliefert.
   Eigentümerdaten kommen aus ../store/owner.json (gitignored) und landen nur in der erzeugten, ebenfalls gitignorierten Datei.
   Fehlt owner.json, bleiben sichtbare Marker stehen (wie beim App-Build); {{CLOUD_HOST}} und {{EMAIL_PROVIDER}} setzt der Worker zur Laufzeit. */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const store = path.resolve(here, "..", "..", "store");
const out = path.resolve(here, "..", "src", "generated", "privacy.ts");

let owner = null;
try { owner = JSON.parse(fs.readFileSync(path.join(store, "owner.json"), "utf8")); } catch { owner = null; }
const map = { name: ["{{OWNER_NAME}}", "[Name eintragen]"], address: ["{{OWNER_ADDRESS}}", "[Adresse eintragen]"], email: ["{{OWNER_EMAIL}}", "[E-Mail eintragen]"] };

function load(file, fallbackTitle, fallbackText) {
  let html;
  try { html = fs.readFileSync(path.join(store, file), "utf8"); }
  catch { return `<!doctype html><meta charset="utf-8"><title>${fallbackTitle}</title><body style="font-family:system-ui;max-width:40rem;margin:2rem auto;padding:0 1rem"><h1>${fallbackTitle}</h1><p>${fallbackText}</p></body>`; }
  for (const [k, [ph, marker]] of Object.entries(map)) html = html.split(ph).join(owner && owner[k] ? String(owner[k]) : marker);
  return html;
}

const de = load("privacy-de.html", "Datenschutzerklärung", "Die Datenschutzerklärung ist in der Baseline-App unter Einstellungen abrufbar.");
const en = load("privacy-en.html", "Privacy policy", "The privacy policy is available in the Baseline app under Settings.");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, `/* erzeugt von scripts/build-privacy.mjs, nicht einchecken */\nexport const PRIVACY_DE: string = ${JSON.stringify(de)};\nexport const PRIVACY_EN: string = ${JSON.stringify(en)};\n`);
if (!owner) console.warn("build-privacy: ../store/owner.json fehlt – Datenschutzerklärung enthält sichtbare Marker.");
console.log("build-privacy: " + path.relative(process.cwd(), out) + " geschrieben");
