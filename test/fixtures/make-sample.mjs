#!/usr/bin/env node
/* ===================================================================
   make-sample.mjs – erzeugt den synthetischen Beispiel-Export test/fixtures/export-sample.json
   Format identisch zum Voll-Export der App (PLAN.md 6.2):
     {format:"baseline-export", version:1, exportedAt, source, collections:{<coll>:{<id>:<data>}}}
   Alle Inhalte sind frei erfunden („Testperson“), Zufallswerte stammen aus einem festen Seed (reproduzierbar).
   Es werden KEINE echten Daten gelesen. Die Rechenkerne für Pulszonen/Schlaf/Erholung (pz) werden aus dem
   unveränderten Modul-Code des Tags `split-v0` geladen, damit pz_* exakt das Format der App haben.

   Aufruf:  node test/fixtures/make-sample.mjs [--end JJJJ-MM-TT] [--out Datei] [--seed N]
   Standard: --end = heute (lokal), --out = test/fixtures/export-sample.json, --seed = 20261102
   Umgebung: BL_FIXTURE_END ersetzt --end. Mit `npm run fixtures` frisch zu „heute“ erzeugen, wenn die Daten
   für Bildschirmfotos aktuell wirken sollen; die eingecheckte Datei hat festen Stand (siehe info.end in config/fixture).
   =================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const args = process.argv.slice(2);
const argVal = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const TZ = 'Europe/Berlin';

/* ---------- Hilfsfunktionen ---------- */
const pad = (n) => String(n).padStart(2, '0');
const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const END = argVal('--end') || process.env.BL_FIXTURE_END || localToday();
if (!/^\d{4}-\d{2}-\d{2}$/.test(END)) { console.error('FEHLER: --end muss JJJJ-MM-TT sein'); process.exit(1); }
const OUT = path.resolve(argVal('--out') || path.join(ROOT, 'test/fixtures/export-sample.json'));
const SEED = Number(argVal('--seed') || 20261102);

function mulberry32(a) { return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const rnd = mulberry32(SEED);
const rr = (a, b) => a + rnd() * (b - a);
const ri = (a, b) => Math.floor(rr(a, b + 1));
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const gauss = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const round = (x, n = 1) => { const f = Math.pow(10, n); return Math.round(x * f) / f; };
const clip = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

const addDays = (s, n) => { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dow = (s) => new Date(s + 'T12:00:00Z').getUTCDay();   // 0 = So
const range = (a, b) => { const o = []; for (let d = a; d <= b; d = addDays(d, 1)) o.push(d); return o; };
const diffDays = (a, b) => Math.round((new Date(a + 'T12:00:00Z') - new Date(b + 'T12:00:00Z')) / 86400000);

const dtf = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
function offsetMin(utcMs) {
  const p = Object.fromEntries(dtf.formatToParts(new Date(utcMs)).map((x) => [x.type, x.value]));
  return (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - utcMs) / 60000;
}
/** lokale Berliner Zeit (Datum + Minuten seit Mitternacht, auch >1440 oder <0) -> Epoch-ms */
function localMs(date, minutes) {
  const [y, m, d] = date.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d, 0, 0, 0) + minutes * 60000;
  let t = guess - offsetMin(guess) * 60000;
  t = guess - offsetMin(t) * 60000;
  return t;
}
const ymdOf = (ms) => { const p = Object.fromEntries(dtf.formatToParts(new Date(ms)).map((x) => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}`; };
const hmsOf = (ms) => { const p = Object.fromEntries(dtf.formatToParts(new Date(ms)).map((x) => [x.type, x.value])); return `${p.hour}:${p.minute}:${p.second}`; };
const isoLocal = (ms) => new Date(ms).toISOString();
const slug = (s) => String(s).toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
const safeId = (s) => s.replace(/[^A-Za-z0-9_\-.~:@+]/g, '_').slice(0, 180);

const C = {};   // collections
const put = (coll, id, data) => { (C[coll] || (C[coll] = {}))[id] = data; };

/* ---------- pz-Rechenkern aus split-v0 ---------- */
function loadCore() {
  let src = null;
  try { src = execFileSync('git', ['show', 'split-v0:src/modules/pz/script.js'], { cwd: ROOT, maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] }).toString('utf8'); } catch { /* kein Tag */ }
  if (!src) src = fs.readFileSync(path.join(ROOT, 'src/modules/pz/script.js'), 'utf8');
  const a = src.indexOf('const CORE = (() => {');
  const b = src.indexOf('\n})();', a);
  if (a < 0 || b < 0) throw new Error('CORE nicht gefunden in pz/script.js');
  return vm.runInNewContext(src.slice(a + 'const CORE = '.length, b + 5));
}
const CORE = loadCore();

/* =====================================================================
   Zeitachsen
   ===================================================================== */
const D120 = range(addDays(END, -119), END);
const N_DAYS = 30, HIST_DAYS = 44;
const PZ_START = addDays(END, -(N_DAYS - 1));
const NOW_MS = localMs(END, 11 * 60 + 35);   // Stand „heute 11:35“

/* =====================================================================
   config/*
   ===================================================================== */
const MODULES = [['uebersicht', 'Übersicht'], ['ziele', 'Ziele'], ['koerper', 'Körper & Schlaf'], ['training', 'Training'], ['fotos', 'Fotos'], ['ernaehrung', 'Ernährung'], ['supplements', 'Supplements'], ['blutwerte', 'Blutwerte'], ['roadmap', 'Roadmap'], ['coach', 'Coach']];
const SECTIONS = ['signals', 'ziele', 'bioage', 'body', 'training', 'food', 'blood', 'supp'];
const TILES = ['ruhepuls', 'hrv', 'schlaf', 'gewicht', 'blutdruck', 'schritte'];
const TL_STD = { ziel: true, zuletzt: true, zielzeile: true, hints: true, erklaer: false, vorerm: true, analyse: true, analyseVoll: true, ki: true, ablauf: true, warm: true, krone: true, pause: true, dauer: true, banner: true, modusdoc: true };
put('config', 'ui', {
  version: 1, preset: 'alles',
  modules: Object.fromEntries(MODULES.map(([k, l], i) => [k, { visible: true, label: l, order: i }])),
  overview: { sections: Object.fromEntries(SECTIONS.map((k) => [k, true])), tiles: Object.fromEntries(TILES.map((k) => [k, true])) },
  labels: {},
  profile: { name: 'Testperson', goals: ['Muskelerhalt', 'Ausdauer verbessern', 'Blutwerte im Blick behalten'], notes: 'Synthetischer Testdatensatz – alle Inhalte sind erfunden.' },
  ai: { model: 'claude-sonnet-5-5' },
  tl: { preset: 'standard', show: TL_STD }
});
put('config', 'aktualisierung', { trigger_id: 'trig_testperson_0001', erstellt: isoLocal(NOW_MS - 20 * 86400000) });
put('config', 'entitlements', { pro: true, bis: null, quelle: 'manual' });
put('config', 'fixture', { info: 'synthetischer Testdatensatz', end: END, seed: SEED });

/* =====================================================================
   Training: Plan, Sessions
   ===================================================================== */
const GYM = {
  // name: [grp, sets, rest, warm, type, step, device, startKg]
  'Beinpresse': ['Beine', 3, 120, 2, 'C', 5, 'Beinpresse', 110],
  'Beinbeuger liegend': ['Beine', 2, 90, 1, 'I', 2.5, 'Beinbeuger', 35],
  'Beinstrecker': ['Beine', 2, 90, 1, 'I', 2.5, 'Beinstrecker', 40],
  'Rumänisches Kreuzheben Kurzhantel': ['Beine', 3, 120, 1, 'C', 2, 'Kurzhanteln', 22],
  'Pulldown breit': ['Rücken', 3, 120, 1, 'C', 2.5, 'Latzug', 55],
  'Rudern vertikal mittel': ['Rücken', 3, 120, 1, 'C', 2.5, 'Rudermaschine', 50],
  'Brustmaschine eng': ['Brust', 3, 120, 1, 'C', 2.5, 'Brustpresse', 45],
  'Kurzhantel Schrägbankdrücken': ['Brust', 3, 120, 1, 'C', 2, 'Kurzhanteln', 22],
  'Kurzhantel Seitheben': ['Schulter', 3, 60, 0, 'I', 1, 'Kurzhanteln', 8],
  'Facepull': ['Schulter', 2, 60, 0, 'I', 2.5, 'Kabelzug', 20],
  'Scaption Kabel': ['Schulter', 2, 60, 0, 'I', 1.25, 'Kabelzug', 5],
  'Bizeps Curl Kabel': ['Arme', 2, 60, 0, 'I', 2.5, 'Kabelzug', 20],
  'Trizeps Pushdown Seil': ['Arme', 2, 60, 0, 'I', 2.5, 'Kabelzug', 25],
  'Hammer Curl': ['Arme', 2, 60, 0, 'I', 2, 'Kurzhanteln', 12],
  'Trizeps Pushdown SZ': ['Arme', 2, 60, 0, 'I', 2.5, 'Kabelzug', 30]
};
const HOME = {
  'Klimmzug mit Band': ['Rücken', 'band', 3], 'Klimmzug': ['Rücken', 'bw', 3], 'Liegestütze': ['Brust', 'bw', 3], 'Kurzhantel Bankdrücken': ['Brust', 'db', 3],
  'Kurzhantel Schrägbankdrücken': null, 'Kurzhantel Rudern einarmig': ['Rücken', 'db', 3], 'Kurzhantel Reverse Flys': ['Schulter', 'db', 3], 'Kurzhantel Schulterdrücken': ['Schulter', 'db', 3],
  'Arnold Press': ['Schulter', 'db', 3], 'Kurzhantel Seitheben': null, 'Scaption Kurzhantel': ['Schulter', 'db', 3], 'Trizeps Überkopf Kurzhantel': ['Arme', 'db', 2],
  'Kurzhantel Bizeps Curl': ['Arme', 'db', 2], 'Hammer Curl': null, 'Kurzhantel Skull Crusher': ['Arme', 'db', 2], 'Goblet Squat': ['Beine', 'db', 3],
  'Rumänisches Kreuzheben Kurzhantel': null, 'Bulgarian Split Squat': ['Beine', 'db', 2], 'Hip Thrust Bank': ['Beine', 'db', 3], 'Crunch': ['Rumpf', 'bw', 3],
  'Beinheben liegend': ['Rumpf', 'bw', 3], 'Plank': ['Rumpf', 'time', 3], 'Seitstütz': ['Rumpf', 'time', 2]
};
const catalog = {};
for (const [n, [grp, sets, rest, warm, type, step, device]] of Object.entries(GYM)) catalog[n] = { grp, sets, rest, warm, type, step, device };
for (const [n, h] of Object.entries(HOME)) if (h && !catalog[n]) catalog[n] = { grp: h[0], sets: h[2], warm: 0, home: true, kind: h[1], ...(h[1] === 'db' ? { step: 2 } : {}) };
catalog['Crunch'].rest = 45; catalog['Plank'].rest = 45;
const blocks = [
  { grp: 'Beine', rotate: [['Beinpresse', 'Beinbeuger liegend'], ['Beinstrecker', 'Rumänisches Kreuzheben Kurzhantel']] },
  { grp: 'Rücken', rotate: [['Pulldown breit'], ['Rudern vertikal mittel']] },
  { grp: 'Brust', rotate: [['Brustmaschine eng'], ['Kurzhantel Schrägbankdrücken']] },
  { grp: 'Schulter', rotate: [['Kurzhantel Seitheben', 'Facepull'], ['Scaption Kabel']] },
  { grp: 'Arme', rotate: [['Bizeps Curl Kabel', 'Trizeps Pushdown Seil'], ['Hammer Curl', 'Trizeps Pushdown SZ']] },
  { grp: 'Rumpf', rotate: [['Crunch'], ['Plank']] }
];
const plan = { goal: 'maingaining', homeInit: 2, blocks, catalog, supersets: [['Bizeps Curl Kabel', 'Trizeps Pushdown Seil']], supersetsNo: [], t: NOW_MS - 12 * 86400000 };
put('config', 'plan', plan);
const planOld = JSON.parse(JSON.stringify(plan)); planOld.goal = 'erhalt'; planOld.blocks = planOld.blocks.slice(0, 5);
put('config', 'plan_backup', { plan: planOld, gesichert: isoLocal(NOW_MS - 12 * 86400000) });
put('config', 'fatigue', { v: 2, t: NOW_MS - 3 * 86400000, n: 9, pts: 21, sxx: 11.8, f: 0.034, novar: false });
put('config', 'deload', { active: null, last: addDays(END, -50), snooze: null, t: NOW_MS - 50 * 86400000 });
put('config', 'phasen', {
  items: [
    { id: 'ph1', typ: 'modus', ab: addDays(END, -70), goal: 'maingaining' },
    { id: 'ph2', typ: 'blut', datum: addDays(END, 24), zeit: '08:00' },
    { id: 'ph3', typ: 'urlaub', von: addDays(END, 60), bis: addDays(END, 67), label: 'Skiurlaub (Test)', ski: true, prepWochen: 6 }
  ], t: NOW_MS - 5 * 86400000
});

/* Sessions: drei bis vier Einheiten pro Woche über 8 Wochen */
const sessions = [];
{
  const days = range(addDays(END, -56), addDays(END, -1)).filter((d) => [1, 3, 5, 6].includes(dow(d)) && !(dow(d) === 6 && rnd() < 0.5));
  const load = {};
  Object.keys(GYM).forEach((n) => { load[n] = GYM[n][7]; });
  days.forEach((date, idx) => {
    const n = idx + 1;
    const variants = {}; const exList = [];
    blocks.forEach((b) => { const i = (idx + (b.grp.length % 2)) % b.rotate.length; variants[b.grp] = [i]; b.rotate[i].forEach((x) => exList.push(x)); });
    let t = localMs(date, ri(17 * 60, 18 * 60 + 30));
    const ex = exList.map((name) => {
      const c = catalog[name], home = !!c.home, kind = c.kind || 'kg';
      const sets = [];
      const mk = (tag, kg, reps, extra = {}) => { t += ri(110, 190) * 1000; return { tag, kg, reps, done: true, at: t, ...extra }; };
      if (kind === 'time') { for (let i = 1; i <= c.sets; i++) sets.push(mk(String(i), 0, ri(40, 70), { bw: true })); return { grp: c.grp, name, warmup: false, sets }; }
      if (kind === 'bw') { for (let i = 1; i <= c.sets; i++) sets.push(mk(String(i), 0, ri(12, 25), { bw: true })); return { grp: c.grp, name, warmup: false, sets }; }
      load[name] = (load[name] || 20) + (rnd() < 0.35 ? c.step || 2.5 : 0);
      const w = load[name], lo = c.type === 'I' ? 10 : 6, hi = c.type === 'I' ? 15 : 10;
      for (let i = 0; i < (c.warm || 0); i++) sets.push(mk('W', round(w * (0.5 + 0.2 * i), 1), ri(8, 12)));
      for (let i = 1; i <= c.sets; i++) sets.push(mk(String(i), w, clip(ri(lo, hi) - (i > 1 ? ri(0, 2) : 0), lo - 1, hi)));
      const e = { grp: c.grp, name, warmup: false, sets };
      if (rnd() < 0.6) { e.rir = ri(1, 3); e.joint = 0; e.energy = ri(3, 5); }
      return e;
    });
    sessions.push({ id: `${date}-${localMs(date, 17 * 60 + (idx % 6) * 7)}`, n, date, finished: true, variants, idx: 0, mode: 'focus', ex, t: t + 60000 });
  });
}
sessions.forEach((s) => put('sessions', s.id, s));
/* Bestandsdocs mit fake:true (alte Platzhalter-Einheiten, werden mit importiert) */
put('sessions', 'fake-0001', { id: 'fake-0001', n: 0, date: addDays(END, -200), finished: true, fake: true, variants: {}, idx: 0, mode: 'focus', ex: [{ grp: 'Brust', name: 'Kurzhantel Bankdrücken', warmup: false, sets: [{ tag: '1', kg: 20, reps: 10, done: true }, { tag: '2', kg: 20, reps: 9, done: true }] }], t: NOW_MS - 200 * 86400000 });
put('sessions', 'fake-0002', { id: 'fake-0002', n: 0, date: addDays(END, -199), finished: true, fake: true, variants: {}, idx: 0, mode: 'focus', ex: [{ grp: 'Beine', name: 'Goblet Squat', warmup: false, sets: [{ tag: '1', kg: 16, reps: 12, done: true }] }], t: NOW_MS - 199 * 86400000 });
/* =====================================================================
   Ziele
   ===================================================================== */
const weightSeries = {};
{
  let w = 82.4;
  D120.forEach((d, i) => { w += -0.012 + gauss() * 0.06; weightSeries[d] = round(w + gauss() * 0.25, 1); });
}
const wEnd = weightSeries[END];
const goals = [
  { id: 'g-gewicht', titel: 'Gewicht auf 78 kg', typ: 'gewicht', metrik: 'gewicht', richtung: 'runter', start: 82.4, startDatum: D120[0], ziel: 78, einheit: 'kg', deadline: addDays(END, 90), status: 'aktiv', notiz: 'Langsam, ca. 0,3 kg pro Woche.', erstellt: isoLocal(NOW_MS - 118 * 86400000), geaendert: isoLocal(NOW_MS - 30 * 86400000) },
  { id: 'g-kraft', titel: 'Beinpresse 140 kg', typ: 'kraft', metrik: 'Beinpresse', richtung: 'hoch', start: 110, startDatum: addDays(END, -56), ziel: 140, einheit: 'kg', deadline: addDays(END, 120), status: 'aktiv', notiz: '', erstellt: isoLocal(NOW_MS - 56 * 86400000), geaendert: isoLocal(NOW_MS - 56 * 86400000) },
  { id: 'g-ruhepuls', titel: 'Ruhepuls unter 55', typ: 'koerperwert', metrik: 'ruhepuls', richtung: 'runter', start: 60, startDatum: addDays(END, -90), ziel: 55, einheit: 'bpm', deadline: null, status: 'aktiv', notiz: '', erstellt: isoLocal(NOW_MS - 90 * 86400000), geaendert: isoLocal(NOW_MS - 90 * 86400000) },
  { id: 'g-schritte', titel: '8.000 Schritte pro Tag', typ: 'koerperwert', metrik: 'schritte', richtung: 'hoch', start: 6500, startDatum: addDays(END, -60), ziel: 8000, einheit: 'Schritte', deadline: null, status: 'aktiv', notiz: '', erstellt: isoLocal(NOW_MS - 60 * 86400000), geaendert: isoLocal(NOW_MS - 60 * 86400000) },
  { id: 'g-hk', titel: 'Hämatokrit im Zielbereich halten', typ: 'blutmarker', metrik: 'hk', richtung: 'halten', start: 46, startDatum: addDays(END, -120), ziel: 46, einheit: '%', deadline: null, status: 'aktiv', notiz: '', erstellt: isoLocal(NOW_MS - 120 * 86400000), geaendert: isoLocal(NOW_MS - 120 * 86400000) },
  { id: 'g-dehnen', titel: 'Dreimal pro Woche dehnen', typ: 'gewohnheit', metrik: '', richtung: 'hoch', start: null, startDatum: null, ziel: null, einheit: '×/Woche', deadline: null, status: 'aktiv', notiz: '', haeufigkeit: { proWoche: 3 }, tracking: 'manuell', erstellt: isoLocal(NOW_MS - 40 * 86400000), geaendert: isoLocal(NOW_MS - 40 * 86400000) },
  { id: 'g-frei', titel: 'Wanderung planen', typ: 'frei', metrik: '', richtung: 'halten', start: null, startDatum: null, ziel: null, einheit: '', deadline: addDays(END, 45), status: 'pausiert', notiz: 'Erst wenn das Wetter besser ist.', erstellt: isoLocal(NOW_MS - 30 * 86400000), geaendert: isoLocal(NOW_MS - 10 * 86400000) }
];
goals.forEach((g) => put('ziele', g.id, g));
{
  const gWeek = (iso) => { const d = new Date(iso + 'T12:00:00'), day = (d.getDay() + 6) % 7; d.setDate(d.getDate() - day + 3); const y = d.getFullYear(), jan4 = new Date(y, 0, 4, 12); const w = 1 + Math.round(((d - jan4) / 86400000 - 3 + ((jan4.getDay() + 6) % 7)) / 7); return `${y}-W${pad(w)}`; };
  [0, 1, 2].forEach((k) => { const kw = gWeek(addDays(END, -7 * k)); put('ziele_log', `g-dehnen_${kw}`, { goalId: 'g-dehnen', kw, done: ri(1, 3), geaendert: isoLocal(NOW_MS - 7 * k * 86400000) }); });
}

/* =====================================================================
   Blutwerte
   ===================================================================== */
const CATALOG = {
  hk: ['%', 40, 50], hb: ['g/dl', 13.5, 17.5], ery: ['/pl', 4.3, 5.8], mcv: ['fl', 80, 96], thr: ['/nl', 150, 400], leu: ['/nl', 4, 10], lym: ['/nl', 1, 4], neu: ['/nl', 1.8, 7.7],
  tt: ['nmol/l', 8.6, 29], shbg: ['nmol/l', 18, 54], e2: ['pmol/l', 41, 159], tsh: ['mU/l', 0.4, 4], ldl: ['mg/dl', 70, 116], hdl: ['mg/dl', 40, 80], tg: ['mg/dl', 40, 150], chol: ['mg/dl', 130, 200],
  glu: ['mg/dl', 70, 100], hba1c: ['mmol/mol', 20, 42], hsc: ['mg/l', 0.1, 1], krea: ['mg/dl', 0.7, 1.2], alt: ['U/l', 10, 50], ast: ['U/l', 10, 50], ggt: ['U/l', 10, 60], fer: ['ng/ml', 30, 400], vitd: ['ng/ml', 30, 60], b12: ['pg/ml', 300, 900]
};
const labs = ['Labor Beispiel Nord', 'Labor Beispiel Süd'];
const draws = [addDays(END, -112), addDays(END, -58), addDays(END, -9)];
let wn = 0;
draws.forEach((datum, di) => {
  const labor = labs[di % 2];
  Object.entries(CATALOG).forEach(([marker, [unit, lo, hi]]) => {
    wn++;
    let v = lo + (hi - lo) * rr(0.2, 0.8);
    if (marker === 'hk' && di === 2) v = 50.6;                  // erhöht
    if (marker === 'vitd' && di === 0) v = 22.4;                // niedrig
    if (marker === 'ldl' && di !== 1) v = 124;                  // erhöht
    const dec = hi < 5 ? 2 : hi < 100 ? 1 : 0;
    const doc = { marker, datum, wert: round(v, dec), q: '', labor, trt: '', notiz: '' };
    if (marker === 'hsc' && di === 1) { doc.wert = 0.3; doc.q = '<'; doc.notiz = 'unter Nachweisgrenze'; }
    if (di === 2 && ['tt', 'hk', 'ldl', 'fer'].includes(marker)) { doc.einheit = unit; doc.ref_lo = lo; doc.ref_hi = hi; doc.ref_quelle = 'Labor'; doc.notiz = `Ref. ${String(lo).replace('.', ',')}–${String(hi).replace('.', ',')} ${unit}`; }
    put('werte', `w${wn}`, doc);
  });
});
/* eigene Marker-Docs */
put('marker', 'bsg', { name: 'BSG', cat: 'Entzündung', unit: 'mm/h', lo: 0, hi: 15 });
put('marker', 'ck', { name: 'Kreatinkinase', cat: 'Muskel & Pankreas', unit: 'U/l', lo: 30, hi: 200 });
put('marker', 'na', { name: 'Natrium', cat: 'Elektrolyte', unit: 'mmol/l', lo: 135, hi: 145 });
put('marker', 'c_testmarker', { name: 'Testmarker', cat: 'Sonstige', unit: 'U/l', lo: null, hi: null });
[['bsg', 6, 'mm/h'], ['ck', 142, 'U/l'], ['na', 140, 'mmol/l']].forEach(([m, v]) => { wn++; put('werte', `w${wn}`, { marker: m, datum: draws[2], wert: v, q: '', labor: labs[0], trt: '', notiz: '' }); });
draws.forEach((datum, di) => put('befunde', `${datum}_${slug(labs[di % 2])}`, {
  datum, labor: labs[di % 2], kontext: `Abnahme nüchtern, ${di === 2 ? 'zwei Tage nach dem letzten Training' : 'Ruhetag'} (synthetischer Testbefund).`,
  ampel: { gruen: 22 - di, gelb: 3 + di, rot: di === 2 ? 2 : 1, grau: 1 },
  altersuhren: { bortz: { jahre: round(33.5 - di * 0.6, 1), hinweis: 'Testwert' }, pheno: { jahre: round(31.9 - di * 0.4, 1), hinweis: 'Testwert' } },
  bewertung: `## Gesamtbewertung\n\nAlle Werte sind frei erfunden. ${di === 2 ? 'Hämatokrit leicht erhöht, LDL erhöht.' : 'Keine Auffälligkeiten.'}\n`,
  link: ''
}));

/* =====================================================================
   Ernährung
   ===================================================================== */
// [id, name, kategorie, kcal, protein, fett, gesfett, kh, zucker, ballast, salz, mikro, quelle_typ]
const FOODS = [
  ['haferflocken', 'Haferflocken', 'Getreide', 372, 13.5, 7, 1.3, 58.7, 1.2, 10, 0.02, 'Magnesium: 140 mg; Eisen: 4,2 mg; Zink: 3,6 mg; Folat: 87 µg', 'Richtwert (USDA-Tabelle)'],
  ['skyr_natur', 'Skyr natur', 'Milchprodukt', 63, 11, 0.2, 0.1, 4, 4, 0, 0.1, 'Calcium: 120 mg; Jod: 12 µg; Vitamin B12: 0,7 µg', 'Etikett (Beispielhersteller)'],
  ['magerquark', 'Magerquark', 'Milchprodukt', 67, 12, 0.3, 0.2, 3.5, 3.5, 0, 0.1, 'Calcium: 110 mg; Vitamin B12: 0,8 µg', 'Etikett (Beispielhersteller)'],
  ['vollmilch', 'Vollmilch 3,5 %', 'Milchprodukt', 65, 3.4, 3.5, 2.3, 4.8, 4.8, 0, 0.1, 'Calcium: 120 mg; Jod: 10 µg; Vitamin B2: 0,18 mg', 'Etikett (Beispielhersteller)'],
  ['ei', 'Hühnerei (Größe M)', 'Protein', 143, 12.6, 9.9, 3.1, 0.7, 0.4, 0, 0.35, 'Vitamin B12: 1,1 µg; Vitamin D: 2,0 µg; Jod: 25 µg; Selen: 30 µg', 'Richtwert (USDA-Tabelle)'],
  ['banane', 'Banane', 'Obst', 89, 1.1, 0.3, 0.1, 20.4, 12.2, 2.6, 0, 'Kalium: 358 mg; Magnesium: 27 mg; Vitamin C: 8,7 mg', 'Richtwert (USDA-Tabelle)'],
  ['heidelbeeren', 'Heidelbeeren', 'Obst', 57, 0.7, 0.3, 0.1, 12.1, 9.7, 2.4, 0, 'Vitamin C: 9,7 mg; Vitamin K: 19 µg', 'Richtwert (USDA-Tabelle)'],
  ['apfel', 'Apfel', 'Obst', 52, 0.3, 0.2, 0, 11.4, 10.4, 2.4, 0, 'Vitamin C: 4,6 mg; Kalium: 107 mg', 'Richtwert (USDA-Tabelle)'],
  ['spinat', 'Blattspinat', 'Gemüse', 23, 2.9, 0.4, 0.1, 0.8, 0.4, 2.2, 0.2, 'Eisen: 2,7 mg; Folat: 194 µg; Vitamin K: 483 µg; Magnesium: 79 mg; Calcium: 99 mg', 'Richtwert (USDA-Tabelle)'],
  ['brokkoli', 'Brokkoli', 'Gemüse', 34, 2.8, 0.4, 0.1, 2.7, 1.7, 2.6, 0.03, 'Vitamin C: 89 mg; Vitamin K: 102 µg; Folat: 63 µg', 'Richtwert (USDA-Tabelle)'],
  ['tomaten', 'Tomaten', 'Gemüse', 18, 0.9, 0.2, 0, 2.6, 2.6, 1.2, 0.01, 'Vitamin C: 14 mg; Kalium: 237 mg', 'Richtwert (USDA-Tabelle)'],
  ['karotten', 'Karotten', 'Gemüse', 41, 0.9, 0.2, 0, 7.6, 4.7, 2.8, 0.2, 'Vitamin A: 835 µg; Kalium: 320 mg', 'Richtwert (USDA-Tabelle)'],
  ['linsen_rot', 'Rote Linsen (trocken)', 'Protein', 358, 24, 1.5, 0.2, 51, 2, 11, 0.02, 'Eisen: 7,5 mg; Folat: 479 µg; Zink: 4,8 mg; Magnesium: 90 mg', 'Etikett (Beispielhersteller)'],
  ['kichererbsen', 'Kichererbsen (Dose, abgetropft)', 'Protein', 139, 7.5, 2.8, 0.3, 17, 2.5, 6.5, 0.6, 'Eisen: 1,9 mg; Folat: 54 µg', 'Etikett (Beispielhersteller)'],
  ['tofu_natur', 'Tofu natur', 'Protein', 121, 12.5, 7.5, 1.1, 1.2, 0.5, 1, 0.01, 'Calcium: 350 mg; Eisen: 2,7 mg', 'Etikett (Beispielhersteller)'],
  ['mandeln', 'Mandeln', 'Nüsse/Samen', 579, 21.2, 49.9, 3.8, 9.1, 4.4, 12.5, 0.01, 'Magnesium: 270 mg; Vitamin E: 25 mg; Calcium: 269 mg', 'Richtwert (USDA-Tabelle)'],
  ['walnuesse', 'Walnüsse', 'Nüsse/Samen', 654, 15.2, 65.2, 6.1, 7, 2.6, 6.7, 0.01, 'Omega-3 (ALA): 9000 mg; Magnesium: 158 mg', 'Richtwert (USDA-Tabelle)'],
  ['leinsamen', 'Leinsamen geschrotet', 'Nüsse/Samen', 534, 18.3, 42.2, 3.7, 1.6, 1.5, 27.3, 0.03, 'Omega-3 (ALA): 22800 mg; Magnesium: 392 mg', 'Etikett (Beispielhersteller)'],
  ['olivenoel', 'Olivenöl', 'Fett/Öl', 884, 0, 100, 14, 0, 0, 0, 0, 'Vitamin E: 14 mg; Vitamin K: 60 µg', 'Richtwert (USDA-Tabelle)'],
  ['vollkornbrot', 'Vollkornbrot', 'Getreide', 215, 8, 1.5, 0.3, 38, 3, 8.5, 1.2, 'Magnesium: 80 mg; Zink: 2 mg', 'Etikett (Beispielhersteller)'],
  ['reis_vollkorn', 'Vollkornreis (gekocht)', 'Getreide', 123, 2.7, 1, 0.2, 25.6, 0.2, 1.6, 0, 'Magnesium: 39 mg', 'Richtwert (USDA-Tabelle)'],
  ['kartoffeln', 'Kartoffeln (gekocht)', 'Gemüse', 77, 2, 0.1, 0, 17, 0.8, 1.8, 0, 'Kalium: 379 mg; Vitamin C: 13 mg', 'Richtwert (USDA-Tabelle)'],
  ['proteinpulver', 'Proteinpulver Neutral', 'Protein', 385, 80, 5.5, 2.6, 6, 3, 1.5, '', '', 'Etikett (Beispielhersteller)'],
  ['hummus', 'Hummus', 'Sonstiges', 229, 7.4, 17, 2.4, 11, 0.6, 5.4, 1.2, 'Eisen: 2,4 mg; Folat: 83 µg', 'Etikett (Beispielhersteller)'],
  ['gouda', 'Gouda mittelalt', 'Milchprodukt', 356, 25, 27.4, 17.6, 2.2, 2.2, 0, 1.9, 'Calcium: 740 mg; Vitamin B12: 1,6 µg', 'Etikett (Beispielhersteller)'],
  ['schokolade_70', 'Zartbitterschokolade 70 %', 'Süßes/Snack', 570, 8, 42, 25, 33, 25, 11, 0.02, 'Magnesium: 230 mg; Eisen: 11 mg', 'Etikett (Beispielhersteller)'],
  ['haferdrink', 'Haferdrink ungesüßt', 'Getränk', 45, 0.5, 1.5, 0.2, 7.5, 3.5, 0.8, 0.1, 'Calcium: 120 mg; Vitamin D: 0,75 µg; Vitamin B12: 0,38 µg', 'Etikett (Beispielhersteller)']
];
FOODS.forEach(([id, name, kategorie, kcal, p, f, gf, kh, z, b, s, mikro, qt], i) => put('lebensmittel', id, {
  name, kategorie, portion: '100 g', kcal, protein_g: p, fett_g: f, ges_fett_g: gf, kh_g: kh, zucker_g: z, ballaststoffe_g: b, salz_g: s,
  mikronaehrstoffe: mikro, quelle_typ: qt, notiz: id === 'proteinpulver' ? 'Salz auf dem Etikett nicht deklariert.' : '', ...(i === 21 ? { pruefen: true } : {}), ...(id === 'gouda' ? { ausgeschlossen: true } : {})
}));
const foodById = Object.fromEntries(Object.entries(C.lebensmittel));
const MACROS = ['kcal', 'protein_g', 'fett_g', 'ges_fett_g', 'kh_g', 'zucker_g', 'ballaststoffe_g', 'salz_g'];
function macroSum(items) {
  const s = Object.fromEntries(MACROS.map((k) => [k, 0]));
  items.forEach((it) => { const f = foodById[it.ref]; if (!f) return; MACROS.forEach((k) => { if (typeof f[k] === 'number') s[k] += f[k] * (it.f || 0); }); });
  s.kcal = Math.round(s.kcal); MACROS.filter((k) => k !== 'kcal').forEach((k) => { s[k] = round(s[k], 1); });
  return s;
}
const meal = (slot, name, zeit, items) => ({ slot, name, zeit, items: items.map(([ref, f, label]) => ({ ref, f, label })) });
const STD_MEALS = [
  meal('smoothie', 'Morgen-Smoothie', '07:30', [['proteinpulver', 0.3, '30 g'], ['banane', 1.2, '120 g'], ['haferdrink', 2, '200 ml'], ['leinsamen', 0.1, '10 g']]),
  meal('fruehstueck', 'Frühstück', '09:30', [['haferflocken', 0.6, '60 g'], ['skyr_natur', 2.5, '250 g'], ['heidelbeeren', 1, '100 g'], ['walnuesse', 0.2, '20 g']]),
  meal('mittag', 'Mittagessen', '13:00', [['linsen_rot', 0.8, '80 g trocken'], ['spinat', 2, '200 g'], ['reis_vollkorn', 1.5, '150 g'], ['olivenoel', 0.1, '10 g']]),
  meal('abend', 'Abendessen', '19:00', [['ei', 1.8, '3 Eier'], ['vollkornbrot', 0.9, '90 g'], ['tomaten', 1.5, '150 g'], ['hummus', 0.5, '50 g']]),
  meal('snack_abend', 'Snack zum Abendessen', '20:30', [['apfel', 1.5, '150 g'], ['mandeln', 0.3, '30 g']])
];
const stdSum = macroSum(STD_MEALS.flatMap((m) => m.items));
put('beispieltag', 'standard', { titel: 'Standardtag', hinweis: 'Von der Testperson bestätigte Tagesstruktur (synthetisch).', mahlzeiten: STD_MEALS, supplements: [{ name: 'Vitamin D3', text: '1 Tablette zum Frühstück', notiz: '' }, { name: 'Magnesiumcitrat', text: '1 Kapsel abends', notiz: '' }], ziel_kcal: 2300, ziel_protein: 150, ziel_ges_fett: 25, ziel_ballaststoffe: 30, version: 1 });
put('beispieltag', 'blueprint', {
  titel: 'Blueprint-Modus', modus: 'blueprint', hinweis: 'Zweites Essensfenster, weniger Mahlzeiten (synthetisch).', essensfenster: '08:00–16:00',
  mahlzeiten: [STD_MEALS[1], STD_MEALS[2], meal('snack_mittag', 'Snack zum Mittagessen', '15:00', [['mandeln', 0.3, '30 g'], ['skyr_natur', 1.5, '150 g']])],
  supplements: [], ziel_kcal: 2000, ziel_protein: 140, ziel_ges_fett: 20, ziel_ballaststoffe: 35, naehrstoff_ziele: { 'Vitamin D': 20, Magnesium: 400 }, version: 1
});
/* Einkäufe */
{
  const shops = ['Supermarkt A', 'Markt B'];
  const buys = [['haferflocken', 'Haferflocken kernig 500 g', 1, 'Stk', 1.29], ['skyr_natur', 'Skyr natur 450 g', 2, 'Stk', 3.18], ['ei', 'Eier Größe M 10er', 1, 'Stk', 2.99], ['banane', 'Bananen', 1.1, 'kg', 1.65], ['spinat', 'Blattspinat TK 450 g', 2, 'Stk', 2.58], ['linsen_rot', 'Rote Linsen 500 g', 1, 'Stk', 2.19], ['vollkornbrot', 'Vollkornbrot 500 g', 1, 'Stk', 1.99], ['heidelbeeren', 'Heidelbeeren 250 g', 2, 'Stk', 4.38], ['tomaten', 'Tomaten Rispe', 0.6, 'kg', 2.1], ['hummus', 'Hummus 200 g', 1, 'Stk', 1.79]];
  [-4, -11, -18, -25, -32].forEach((off, k) => {
    const datum = addDays(END, off), shop = shops[k % 2];
    buys.slice(k % 3, k % 3 + 6).forEach(([ref, artikel, menge, einheit, preis], nr) => put('einkaeufe', `${datum}_${slug(shop)}_${nr + 1}`, { datum, shop, artikel, menge, einheit, gesamtpreis: preis, lebensmittel_ref: ref, notiz: '' }));
  });
}
/* Vorschläge */
put('vorschlaege', 'befund_jod', { typ: 'befund', titel: 'Jod liegt unter der Referenz', text: 'Der Standardtag deckt etwa 60 % des Jodbedarfs (synthetischer Befund).', reihenfolge: 1 });
put('vorschlaege', 'befund_protein', { typ: 'befund', titel: 'Proteinziel erreicht', text: 'Mit dem Standardtag werden die 150 g Protein knapp erreicht.', reihenfolge: 2 });
put('vorschlaege', 'v_skyr_jod', { typ: 'vorschlag', titel: 'Mehr Skyr zum Frühstück', prioritaet: 1, ziele: ['Jod', 'Protein'], grund: 'Skyr liefert Jod und Protein.', lebensmittel_ref: 'skyr_natur', ersetzt: '', menge_tipp: '+100 g', status: 'offen', luecke: 'Jod', tag_f: 1 });
put('vorschlaege', 'v_vollmilch_jod', { typ: 'vorschlag', titel: 'Ein Glas Milch am Abend', prioritaet: 2, ziele: ['Jod', 'Calcium'], grund: 'Milch enthält Jod und Calcium.', lebensmittel_ref: 'vollmilch', ersetzt: '', menge_tipp: '200 ml', status: 'probiere', luecke: 'Jod', tag_f: 2 });
put('vorschlaege', 'v_ei_jod', { typ: 'vorschlag', titel: 'Ein Ei mehr', prioritaet: 3, ziele: ['Jod'], grund: 'Eier enthalten Jod.', lebensmittel_ref: 'ei', ersetzt: '', menge_tipp: '1 Ei', status: 'abgelehnt', luecke: 'Jod', tag_f: 0.6 });
/* Ernährungslog: 12 Tage */
[1, 2, 3, 4, 6, 7, 8, 9, 11, 12, 13, 14].forEach((off, k) => {
  const datum = addDays(END, -off), skip = k % 4 === 3 ? ['snack_abend'] : [];
  const meals = STD_MEALS.filter((m) => !skip.includes(m.slot)).map((m) => ({ name: m.name, zeit: m.zeit, items: m.items.map((i) => ({ ...i })), slot: m.slot }));
  const extra = k % 5 === 2 ? [{ name: 'Stück Kuchen (geschätzt)', kcal: 320, protein_g: 4 }] : [];
  const sum = macroSum(meals.flatMap((m) => m.items));
  if (extra.length) { sum.kcal += 320; sum.protein_g = round(sum.protein_g + 4, 1); }
  put('ernaehrung_log', datum, { datum, referenz: 'standard', ausgelassen: skip, extra, mahlzeiten: meals, summe: sum, summe_hinweis: 'Aus Lebensmittel-DB berechnet. Salz ist Untergrenze (bei 1 Lebensmitteln nicht deklariert).', notiz: k === 5 ? 'Auswärts gegessen.' : '', quelle: 'app', erfasst: isoLocal(localMs(datum, 21 * 60)), referenz_version: 1 });
});

/* =====================================================================
   Supplements
   ===================================================================== */
const SP = [
  ['vitamin_d3_2000', 'Vitamin D3 2000 IE', 'Supplement', 'aktiv', '1 Tablette (2000 IE)', 'Tablette', ['Morgens'], 'Knochen, Immunsystem, Winter', 'Pro Tablette:\nVitamin D3, 50 µg\nHilfsstoffe, nicht deklariert', 'Test-Eintrag.'],
  ['magnesiumcitrat', 'Magnesiumcitrat', 'Supplement', 'aktiv', '1 Kapsel abends', 'Kapsel', ['Sleep'], 'Schlaf, Muskeln', 'Pro Kapsel:\nMagnesium, 150 mg\nHilfsstoffe, nicht deklariert', ''],
  ['omega3_algenoel', 'Omega-3 Algenöl', 'Supplement', 'aktiv', '2 Kapseln zum Frühstück', 'Kapsel', ['Morgens'], 'EPA und DHA', 'Pro 2 Kapseln:\nEPA, 250 mg\nDHA, 500 mg', ''],
  ['kreatin', 'Kreatin Monohydrat', 'Supplement', 'aktiv', '5 g täglich', 'Pulver', ['Post Workout'], 'Kraft', 'Pro 5 g:\nKreatin Monohydrat, 5000 mg', ''],
  ['zink_15', 'Zink 15 mg', 'Supplement', 'aktiv', '1 Tablette abends', 'Tablette', ['Sleep'], 'Immunsystem', 'Pro Tablette:\nZink, 15 mg', ''],
  ['b12_zahncreme', 'Vitamin B12 Zahncreme', 'Supplement', 'aktiv', 'morgens und abends', 'Zahncreme', ['Morgens', 'Sleep'], 'Vitamin B12', 'Pro Anwendung:\nVitamin B12, 50 µg', ''],
  ['koffein_200', 'Koffein 200 mg', 'Supplement', 'aktiv', '1 Tablette vor dem Training', 'Tablette', ['Pre-Workout'], 'Leistung', 'Pro Tablette:\nKoffein, 200 mg', ''],
  ['whey_neutral', 'Whey Protein neutral', 'Supplement', 'unregelmaessig', '30 g nach Bedarf', 'Pulver', [], 'Protein', 'Pro 30 g:\nProtein, 24 g', 'Wird nur noch gelegentlich genommen.'],
  ['ashwagandha', 'Ashwagandha', 'Supplement', 'pausiert', '1 Kapsel', 'Kapsel', [], 'Stress', 'Pro Kapsel:\nAshwagandha-Extrakt, 300 mg', 'Status unklar – bitte bestätigen'],
  ['medikament_beispiel_a', 'Beispielmedikament A 10 mg', 'Medikament', 'aktiv', '1 Tablette morgens', 'Tablette', ['Morgens'], 'Testeintrag', 'Pro Tablette:\nBeispielwirkstoff, 10 mg', 'Erfundenes Medikament für den Testdatensatz.'],
  ['medikament_beispiel_b', 'Beispielmedikament B', 'Medikament', 'geplant', 'noch offen', 'Spray', [], 'Testeintrag', '', ''],
  ['alter_eintrag', 'Alter Eintrag', 'Supplement', 'gestrichen', '', '', [], '', '', 'Nie angekommen.']
];
SP.forEach(([id, name, kategorie, status, dosierung, form, einnahmezeit, zweck, zutaten, notizen]) => put('sp_items', id, { name, kategorie, status, dosierung, form, seit: status === 'aktiv' ? '2026-03' : '', zweck, einnahmezeit, zutaten, notizen }));
[['vitamin_d3_2000', 'Shop A', 'Marke X', 'Vitamin D3 2000 IE, 180 Tabletten', 12.9, '180 Tabletten'], ['magnesiumcitrat', 'Shop B', 'Marke Y', 'Magnesiumcitrat, 120 Kapseln', 14.5, '120 Kapseln'], ['kreatin', 'Shop A', 'Marke Z', 'Kreatin Monohydrat 500 g', 16.9, '500 g'], ['omega3_algenoel', 'Shop B', 'Marke Y', 'Omega-3 Algenöl 60 Kapseln', 24.9, '60 Kapseln']]
  .forEach(([item, shop, marke, produkt, preis, pack], i) => put('sp_kaeufe', `k0${10 + i}_${item.slice(0, 8)}`, { item, datum: addDays(END, -20 - i * 25), shop, marke, produkt, preis, pack, notiz: '' }));

/* =====================================================================
   Roadmap
   ===================================================================== */
const RM = [
  ['Blutwerte importieren', 'Aktuelle Befunde in die App übertragen.', 'done', 'hoch', 'Phase 1', 'Testperson'], ['Trainingsplan überarbeiten', 'Rotation der Beinübungen prüfen.', 'doing', 'mittel', 'Phase 2', 'Testperson'],
  ['Schlafroutine testen', 'Zubettgehzeit eine Woche konstant halten.', 'doing', 'mittel', 'Phase 2', 'Testperson'], ['Ernährungsvorschläge sichten', '', 'next', 'niedrig', 'Phase 2', 'Claude'],
  ['Kalibrierung prüfen', 'Schlafphasen mit Gerät vergleichen.', 'review', 'mittel', 'Phase 2', 'Claude'], ['Urlaub vorbereiten', 'Skifit-Plan ab sechs Wochen vorher.', 'backlog', 'niedrig', 'Phase 3', ''],
  ['Wanderung planen', '', 'backlog', 'niedrig', 'Phase 3', 'Testperson'], ['Supplement-Etiketten erfassen', 'Fotos der Packungen.', 'next', 'hoch', 'Phase 2', 'Testperson'], ['Fotos-Vergleich einrichten', '', 'backlog', 'mittel', 'Phase 3', ''], ['App auf neuem Handy einrichten', 'Export importieren.', 'done', 'hoch', 'Phase 1', 'Testperson']
];
const rmOrder = {};
RM.forEach(([title, notes, status, prio, phase, who], i) => {
  rmOrder[status] = (rmOrder[status] || 0) + 1000;
  const id = `t${(i + 1).toString(36)}${slug(title).slice(0, 3)}`;
  put('rm_tasks', id, { created: isoLocal(NOW_MS - (40 - i) * 86400000), order: rmOrder[status], title, notes, status, prio, phase, who, updated: isoLocal(NOW_MS - (10 - i) * 86400000) });
});
const rmIds = Object.keys(C.rm_tasks);
put('rm_comments', 'c1a', { task: rmIds[1], by: 'Testperson', text: 'Nach der Pause weitermachen.', at: isoLocal(NOW_MS - 6 * 86400000) });
put('rm_comments', 'c2b', { task: rmIds[1], by: 'Claude', text: 'Vorschlag: zuerst die Beinblöcke vergleichen.', at: isoLocal(NOW_MS - 5 * 86400000) });
put('rm_comments', 'c3c', { task: rmIds[4], by: 'Claude', text: 'Kalibrierung ist eingefroren, bitte beobachten.', at: isoLocal(NOW_MS - 2 * 86400000) });

/* =====================================================================
   Health: hc_tage, hc_schlaf, hc_blutdruck, hc_status, hc_dateien
   ===================================================================== */
const one = (v) => ({ n: 1, sum: round(v, 2), min: round(v, 2), max: round(v, 2), avg: round(v, 2) });
const many = (vs) => { const s = vs.reduce((a, b) => a + b, 0); return { n: vs.length, sum: round(s, 2), min: Math.min(...vs), max: Math.max(...vs), avg: round(s / vs.length, 2) }; };
const ghDoc = (typ, datum, felder) => ({ id: safeId(typ + '__' + datum), typ, datum, felder, n: Math.max(...Object.values(felder).map((f) => f.n)), prio: 4, datenquelle: 'Google Health', quelle: 'google-health' });
const putHc = (doc) => put('hc_tage', doc.id, doc);
const met = {};   // pz_metriken-Quelle
const trainDays = new Set(sessions.map((s) => s.date));
const rhrBy = {}, hrvBy = {};
D120.forEach((d, i) => {
  const wk = dow(d), trained = trainDays.has(d);
  const rhr = round(58 - i * 0.012 + gauss() * 1.4 + (trained ? 0.3 : 0), 0);
  const hrv = round(clip(54 + Math.sin(i / 5) * 5 + gauss() * 5 - (trained ? 1.5 : 0), 28, 85), 0);
  const steps = Math.round(clip((wk === 0 || wk === 6 ? 9000 : 7800) + gauss() * 2200 + (trained ? 1500 : 0), 2500, 19000));
  const kcal = Math.round(2330 + steps * 0.02 + gauss() * 60);
  const atem = round(14.6 + gauss() * 0.6, 1), spmin = Math.round(clip(93.5 + gauss() * 1.5, 88, 97)), spavg = round(95.6 + gauss() * 0.5, 1);
  const haut = round(gauss() * 0.4, 1);
  rhrBy[d] = rhr; hrvBy[d] = hrv;
  if (i >= 30) {   // vor den letzten 90 Tagen kamen Puls-Werte aus Drive-CSV (Quelle „Health Sync“)
    putHc(ghDoc('Ruhepuls', d, { Ruheherzfrequenz: one(rhr) }));
    putHc(ghDoc('HRV', d, rnd() < 0.4 ? { 'HRV (Nacht, RMSSD)': one(hrv), 'Tiefschlaf-RMSSD': one(hrv + ri(3, 9)) } : { 'HRV (Nacht, RMSSD)': one(hrv) }));
  } else {
    putHc({ id: safeId('Puls__' + d), typ: 'Puls', datum: d, felder: { Puls: { n: 1440, sum: 1440 * 70, min: 48, max: ri(120, 165), avg: ri(66, 76) } }, n: 1440, prio: 2, datenquelle: 'Health Sync (Drive)', quelle: 'drive-test-0001' });
    putHc({ id: safeId('Ruhepuls__' + d), typ: 'Ruhepuls', datum: d, felder: { Ruheherzfrequenz: one(rhr) }, n: 1, prio: 2, datenquelle: 'Health Sync (Drive)', quelle: 'drive-test-0001' });
    putHc({ id: safeId('HRV__' + d), typ: 'HRV', datum: d, felder: { 'HRV (Nacht, RMSSD)': one(hrv + 6) }, n: 1, prio: 2, datenquelle: 'Health Sync (Drive)', quelle: 'drive-test-0001' });
  }
  putHc(ghDoc('Schritte', d, { Schritte: one(steps) }));
  putHc(ghDoc('Verbrannte Energie', d, { Gesamtkalorien: one(kcal) }));
  putHc(ghDoc('Atmung', d, { 'Atemfrequenz pro Minute': one(atem) }));
  putHc(ghDoc('SpO2', d, { 'SpO2 (%)': { n: 1, sum: spavg, avg: spavg, min: spmin, max: Math.min(99, spmin + ri(4, 6)) } }));
  putHc(ghDoc('Hauttemperatur', d, { 'Abweichung (°C)': one(haut) }));
  if (wk !== 3 || rnd() < 0.3) {
    const n = rnd() < 0.5 ? 2 : 1, ws = [], fs = [];
    for (let k = 0; k < n; k++) { ws.push(round(weightSeries[d] + gauss() * 0.1, 1)); fs.push(round(18.8 - i * 0.004 + gauss() * 0.2, 1)); }
    putHc(ghDoc('Gewicht', d, { Gewicht: many(ws), 'Körperfettanteil': many(fs) }));
  }
  if (i >= HIST_DAYS * 0 + (120 - HIST_DAYS)) met[d] = { datum: d, rhrFitbit: rhr, rmssd: hrv, atem, haut, spo2min: spmin };
});

/* Schlaf: Phasenfolge je Nacht */
function stageSeq(totalMin) {
  const seq = [];   // [{level, min}]
  let left = totalMin;
  const push = (level, min) => { min = Math.min(Math.round(min), left); if (min <= 0) return; seq.push({ level, min }); left -= min; };
  push('light', ri(12, 25));
  let cyc = 0;
  while (left > 0) {
    push('light', ri(20, 40));
    push('deep', cyc < 2 ? ri(25, 55) : ri(5, 20));
    push('light', ri(10, 25));
    push('rem', cyc < 2 ? ri(10, 25) : ri(20, 45));
    if (rnd() < 0.5) push('wake', ri(2, 9));
    cyc++;
  }
  return seq;
}
const nights = {};   // datum -> {start, ende, seq, session}
D120.forEach((d, i) => {
  const dur = Math.round(clip(435 + gauss() * 40, 300, 560));
  const bed = 22 * 60 + 50 + ri(-45, 50) + (dow(d) === 6 || dow(d) === 0 ? 30 : 0);   // Minuten ab Mitternacht des Vortags
  const startMs = localMs(addDays(d, -1), bed), endMs = startMs + (dur + 6) * 60000;
  const seq = stageSeq(dur);
  const sum = { deep: 0, rem: 0, light: 0, wake: 0 };
  seq.forEach((s) => { sum[s.level] += s.min; });
  const asleep = sum.deep + sum.rem + sum.light;
  const sess = {
    startTime: isoLocal(startMs), endTime: isoLocal(startMs + seq.reduce((a, s) => a + s.min, 0) * 60000), dateOfSleep: d, minutesAsleep: asleep, efficiency: null,
    source: { id: 'test-tracker', name: 'Testgerät' },
    levels: { summary: Object.fromEntries(Object.entries(sum).map(([k, m]) => [k, { minutes: m, count: seq.filter((s) => s.level === k).length }])), data: [] }
  };
  let t = startMs; seq.forEach((s) => { sess.levels.data.push({ dateTime: isoLocal(t), level: s.level, seconds: s.min * 60 }); t += s.min * 60000; });
  nights[d] = { start: startMs, ende: Date.parse(sess.endTime), seq, sess, sum, asleep };
  const hhmm = hmsOf(startMs).slice(0, 2) + hmsOf(startMs).slice(3, 5);
  const id = `${d}_${hhmm}_google`;
  put('hc_schlaf', id, { id, datum: d, start: startMs, ende: nights[d].ende, src: 'google', tief: sum.deep, rem: sum.rem, leicht: sum.light, wach: sum.wake, sonst: 0, schlaf: asleep, effizienz: null, quelle: 'google-health', geraet: 'fitbit' });
  if (i % 3 === 1) {   // passive Messung (Withings) parallel, leicht versetzt
    const ws = startMs + ri(-12, 12) * 60000, wd = Math.round(dur * rr(0.93, 1.04)), id2 = `${d}_${hmsOf(ws).slice(0, 2)}${hmsOf(ws).slice(3, 5)}_withings`;
    const wt = Math.round(wd * 0.14), wr = Math.round(wd * 0.22);
    put('hc_schlaf', id2, { id: id2, datum: d, start: ws, ende: ws + wd * 60000, src: 'withings', tief: wt, rem: wr, leicht: wd - wt - wr - 20, wach: 20, sonst: 0, schlaf: wd - 20, quelle: 'drive-test-0002' });
  }
});
/* Altlasten ohne src (werden von der Auswertung ignoriert) */
put('hc_schlaf', `${addDays(END, -110)}_2300_alt`, { datum: addDays(END, -110), start: localMs(addDays(END, -111), 23 * 60), ende: localMs(addDays(END, -110), 6 * 60 + 30), tief: 80, rem: 90, leicht: 200, wach: 20, sonst: 0, schlaf: 370, quelle: 'drive-test-0003' });

/* Blutdruck */
D120.slice(-75).forEach((d, i) => {
  if (i % 3 !== 0) return;
  const mins = 7 * 60 + ri(5, 55), t = localMs(d, mins), s = ri(0, 59);
  const hms = hmsOf(t + s * 1000).replace(/:/g, '');
  const id = `${d}T${hms}`;
  put('hc_blutdruck', id, { id, datum: d, zeit: hmsOf(t).slice(0, 5), t: t + s * 1000, sys: ri(110, 130), dia: ri(68, 84), puls: i % 2 ? ri(55, 66) : null, quelle: i % 2 ? 'drive-test-0004' : 'manuell' });
});
/* Status und Importprotokoll */
put('hc_status', 'letzter_abruf', { t: NOW_MS - 3600000, drive_t: NOW_MS - 86400000, ordner: 'Health Sync (Test)', via: 'Cloud-Task', dateien: 5, neu: 0, schlaf: 0, tage: 0, messungen: 0, fehler: [], gh_tage: 12, gh_schlaf: 2, gh_entfernt: 0, gh_typen: ['Ruhepuls', 'HRV', 'Schritte', 'Verbrannte Energie', 'Gewicht', 'Atmung', 'SpO2', 'Hauttemperatur', 'Schlaf'] });
[['drive-test-0001', 'Health Sync Puls 2026-07.csv', 'Puls', 31], ['drive-test-0002', 'Health Sync Schlaf 2026-07.csv', 'Schlaf', 28], ['drive-test-0003', 'Health Sync Schlaf 2026-06.csv', 'Schlaf', 30], ['drive-test-0004', 'Health Sync Blutdruck 2026-08.csv', 'Blutdruck', 12], ['drive-test-0005', 'Health Sync Gewicht 2026-08.csv', 'Gewicht', 40]]
  .forEach(([id, name, typ, n], i) => put('hc_dateien', id, { name, typ, modifiedTime: isoLocal(NOW_MS - (90 - i * 8) * 86400000), importiert: NOW_MS - (88 - i * 8) * 86400000, zeilen: n * 24, eintraege: n }));
put('hc_dateien', 'drive-test-0006', { name: 'Health Sync Puls 2026-06 (groß).csv', typ: 'Puls', modifiedTime: isoLocal(NOW_MS - 120 * 86400000), importiert: NOW_MS - 118 * 86400000, zeilen: 0, eintraege: 0, uebersprungen: 'größer als 10 MB' });

/* =====================================================================
   pz_*: Pulszonen, Nächte, Erholung (Pipeline wie pz/script.js run())
   ===================================================================== */
const dayPts = {};   // datum -> Punkte [{time, ts, value, min, max}]
{
  const first = addDays(PZ_START, -1);
  range(first, END).forEach((d) => {
    const pts = [];
    const nt = nights[d], ntNext = nights[addDays(d, 1)];
    const trained = trainDays.has(d), z2 = !trained && (dow(d) === 2 || dow(d) === 4 || (dow(d) === 0 && rnd() < 0.6));
    const workoutStart = trained ? ri(17 * 60 + 20, 18 * 60 + 10) : z2 ? ri(16 * 60, 17 * 60 + 30) : -1;
    const workoutLen = trained ? 62 : z2 ? ri(45, 75) : 0;
    const isToday = d === END;
    const endMin = isToday ? 11 * 60 + 30 : 1440;
    for (let m = 0; m < endMin; m++) {
      const ms = localMs(d, m);
      if (rnd() < 0.025) continue;   // Tragelücken
      let bpm;
      const inPrevNight = nt && ms >= nt.start && ms < nt.ende;
      const inNextNight = ntNext && ms >= ntNext.start && ms < ntNext.ende;
      const inNight = inPrevNight || inNextNight;
      if (inNight) {
        const nn = inPrevNight ? nt : ntNext, rel = (ms - nn.start) / 60000;
        let acc = 0, level = 'light'; for (const s of nn.seq) { acc += s.min; if (rel < acc) { level = s.level; break; } }
        bpm = level === 'deep' ? 51 + gauss() * 1.6 : level === 'rem' ? 57 + gauss() * 3 : level === 'wake' ? 72 + gauss() * 6 : 54 + gauss() * 2;
        bpm += (rel < 90 ? 4 - rel / 25 : 0);
      } else if (workoutStart >= 0 && m >= workoutStart && m < workoutStart + workoutLen) {
        const k = m - workoutStart;
        bpm = trained ? (k < 8 ? 100 + k * 3 : 112 + 14 * Math.abs(Math.sin(k / 3.2)) + gauss() * 6 + (k % 9 === 0 ? 22 : 0)) : (k < 6 ? 95 + k * 6 : 124 + gauss() * 4);
      } else if (m > (workoutStart + workoutLen) && m < (workoutStart + workoutLen + 12) && workoutStart >= 0) {
        bpm = 100 - (m - workoutStart - workoutLen) * 3 + gauss() * 3;
      } else {
        const walk = (m > 7 * 60 + 40 && m < 8 * 60 + 5) || (m > 12 * 60 + 15 && m < 12 * 60 + 40) || (m > 18 * 60 + 40 && m < 19 * 60 + 5);
        bpm = (walk ? 98 : 72) + gauss() * (walk ? 6 : 4);
      }
      bpm = Math.round(clip(bpm, 42, 188));
      const mn = bpm - ri(0, 3), mx = bpm + ri(0, 4);
      pts.push({ time: hmsOf(ms), ts: ms, value: bpm, min: mn, max: mx });
    }
    dayPts[d] = pts;
  });
}
const doneCutoff = ymdOf(NOW_MS - 2 * 3600e3);
const tageDocs = {}, rohDocs = {};
for (const d of range(PZ_START, END)) {
  const pts = dayPts[d];
  tageDocs[d] = { datum: d, alg: CORE.ALG_TAGE, ruhepuls: CORE.RHR_FIX, hfmax: CORE.HFMAX, ...CORE.zonesForDay(pts), vollstaendig: d < doneCutoff, t: NOW_MS };
  put('pz_tage', d, tageDocs[d]);
}
for (const d of range(PZ_START, END)) {
  const nt = nights[d]; if (!nt) continue;
  const st = nt.start, en = nt.ende, n = Math.max(0, Math.round((en - st) / 60000));
  const hr = new Array(n).fill(null), mn = new Array(n).fill(null), mx = new Array(n).fill(null), wk = new Array(n).fill(0);
  for (const p of [...(dayPts[addDays(d, -1)] || []), ...(dayPts[d] || [])]) {
    const i = Math.floor((p.ts - st) / 60000);
    if (i >= 0 && i < n) { hr[i] = p.value; mn[i] = p.min; mx[i] = p.max; }
  }
  for (const seg of nt.sess.levels.data) if (seg.level === 'wake') { const a = Math.floor((Date.parse(seg.dateTime) - st) / 60000), b = a + Math.round(seg.seconds / 60); for (let i = Math.max(0, a); i < Math.min(n, b); i++) wk[i] = 1; }
  if (hr.filter((x) => x != null).length < 60) continue;
  rohDocs[d] = { datum: d, start: st, ende: en, quelle: 'fitbit', hr, mn, mx, wk };
  put('pz_roh', d, rohDocs[d]);
}
/* Nächte */
const items = []; const statsHist = [];
for (const d of Object.keys(rohDocs).sort()) {
  const r = rohDocs[d], P = CORE.prepNight(r.hr, r.mn, r.mx, r.wk);
  const lim = !P.hasRange;
  items.push({ d, P, base: CORE.baseFrom(statsHist.slice(-28)), r, lim });
  if (!lim) statsHist.push(P.stats);
}
const cal = CORE.calibrate(items.filter((it) => !it.lim).map((it) => ({ P: it.P, base: it.base })));
const kal = cal ? { ...cal, alg: CORE.ALG, t: NOW_MS } : null;
if (kal) put('pz_kalibrierung', 'aktuell', kal);
const calib = kal || { cD: 0, cR: 0 };
const summary = (s) => { const sm = s.levels.summary; const m = (k) => (sm[k] && sm[k].minutes) || 0; return { start: Date.parse(s.startTime), ende: Date.parse(s.endTime), schlaf: s.minutesAsleep, tief: m('deep'), rem: m('rem'), leicht: m('light'), wach: m('wake') }; };
const nightsAll = {};
for (const it of items) {
  const r = CORE.stageNight(it.P, it.base, calib, it.r.start);
  const mid = it.r.start + (it.r.ende - it.r.start) / 2;
  const mm = Number(hmsOf(mid).slice(0, 2)) * 60 + Number(hmsOf(mid).slice(3, 5)); const mitte = mm < 720 ? mm + 1440 : mm;
  const doc = { datum: it.d, alg: CORE.ALG, start: it.r.start, ende: it.r.ende, quelle: it.r.quelle, ...r, mitte, eingeschraenkt: it.lim, kalibriert: !!kal, fitbit: summary(nights[it.d].sess), withings: null, t: NOW_MS };
  nightsAll[it.d] = doc; put('pz_naechte', it.d, doc);
}
/* Metriken (44 Tage) */
Object.values(met).forEach((m) => put('pz_metriken', m.datum, m));
/* Dosis (Anlass für „Anpassung nach Dosisänderung“) */
const dosisDatum = addDays(END, -33);
put('pz_dosis', `${dosisDatum}_beispielmittel`, { id: `${dosisDatum}_beispielmittel`, datum: dosisDatum, mittel: 'Beispielmittel', dosis: '5 mg', notiz: '', t: NOW_MS - 33 * 86400000 });
/* Erholung */
{
  const dosisTage = new Set(Object.values(C.pz_dosis).map((x) => x.datum));
  const row = (d) => {
    const m = met[d] || {}, n = nightsAll[d], prev = tageDocs[addDays(d, -1)];
    const ok = n && n.alg === CORE.ALG && !n.eingeschraenkt;
    return { datum: d, lnR: typeof m.rmssd === 'number' ? Math.log(m.rmssd) : null, rhrNacht: ok ? n.stats.p10 : null, tst: n ? n.min.schlaf : null, waso: n ? n.min.waso : null, mitte: n ? n.mitte : null,
      trimpVortag: prev && typeof prev.trimp === 'number' ? prev.trimp : null, haut: m.haut, atem: m.atem, spo2min: m.spo2min, rhrFitbit: m.rhrFitbit, dosisAenderung: dosisTage.has(d) };
  };
  const rows = range(addDays(PZ_START, -40), END).map(row);
  rows.forEach((r, i) => { if (r.datum >= PZ_START) put('pz_erholung', r.datum, { ...CORE.recovery(rows, i), alg: CORE.ALG, t: NOW_MS }); });
}
put('pz_status', 'letzter_lauf', { t: NOW_MS - 3600000, tage: Object.keys(C.pz_tage).length, naechte: Object.keys(C.pz_naechte).length, erholung: Object.keys(C.pz_erholung).length, metriken: Object.keys(C.pz_metriken).length, geladen: 31, fehler: [], dauerS: 48 });
put('pz_kontext', 'notiz1', { datum: addDays(END, -33), titel: 'Anpassung', text: 'Beispielmittel von 0 auf 5 mg (synthetischer Kontext-Eintrag).' });
put('pz_kontext', 'notiz2', { datum: addDays(END, -12), titel: 'Reise', text: 'Zwei Nächte auswärts, andere Schlafumgebung.' });

/* =====================================================================
   Snapshot (Format wie BL.snapshot.build(), PLAN 4.5)
   ===================================================================== */
{
  const avg = (a) => { const v = a.filter((x) => typeof x === 'number'); return v.length ? v.reduce((p, q) => p + q, 0) / v.length : null; };
  const last = (n) => D120.slice(-n), prev = D120.slice(-14, -7), cur = D120.slice(-7);
  const val = (typ, field, d) => { const x = C.hc_tage[safeId(typ + '__' + d)]; return x && x.felder[field] ? x.felder[field].avg : null; };
  const series = (typ, field, n = 14) => last(n).map((d) => val(typ, field, d));
  const tile = (k, typ, field, u, dec, better) => {
    const a = avg(cur.map((d) => val(typ, field, d))), b = avg(prev.map((d) => val(typ, field, d)));
    const diff = a != null && b != null ? a - b : null;
    return { k, v: a == null ? '–' : String(round(a, dec)).replace('.', ','), u, d: diff == null ? '' : `${diff >= 0 ? '+' : '−'}${String(round(Math.abs(diff), dec)).replace('.', ',')} ggü. Vorwoche`, dir: diff == null || Math.abs(diff) < 0.05 ? '' : diff > 0 ? 'up' : 'down', s: series(typ, field).map((x) => (x == null ? null : round(x, 1))) };
  };
  const sleepSeries = last(14).map((d) => { const s = nights[d]; return s ? round(s.asleep / 60, 1) : null; });
  const sleepAvg = avg(cur.map((d) => nights[d] && nights[d].asleep / 60));
  const sleepPrev = avg(prev.map((d) => nights[d] && nights[d].asleep / 60));
  const bps = Object.values(C.hc_blutdruck).sort((a, b) => a.t - b.t).slice(-7);
  const lastBp = bps[bps.length - 1];
  const koerper = [
    tile('Ruhepuls', 'Ruhepuls', 'Ruheherzfrequenz', 'bpm', 0), tile('HRV', 'HRV', 'HRV (Nacht, RMSSD)', 'ms', 0),
    { k: 'Schlaf', v: sleepAvg == null ? '–' : String(round(sleepAvg, 1)).replace('.', ','), u: 'h', d: sleepPrev == null ? '' : `${sleepAvg - sleepPrev >= 0 ? '+' : '−'}${String(round(Math.abs(sleepAvg - sleepPrev), 1)).replace('.', ',')} ggü. Vorwoche`, dir: sleepAvg > sleepPrev ? 'up' : 'down', s: sleepSeries },
    tile('Gewicht', 'Gewicht', 'Gewicht', 'kg', 1), { k: 'Blutdruck', v: lastBp ? `${lastBp.sys}/${lastBp.dia}` : '–', u: 'mmHg', d: lastBp ? `zuletzt ${lastBp.datum.slice(8)}.${lastBp.datum.slice(5, 7)}.` : '', dir: '', s: bps.map((b) => b.sys) },
    tile('Schritte', 'Schritte', 'Schritte', '', 0)
  ];
  const fin7 = sessions.filter((s) => s.date >= addDays(END, -6));
  const z2min = Object.values(C.pz_tage).filter((t) => t.datum >= addDays(END, -6)).reduce((a, t) => a + (t.z[1] || 0), 0);
  const hard = Object.values(C.pz_tage).filter((t) => t.datum >= addDays(END, -6)).map((t) => (t.z[2] || 0) + (t.z[3] || 0) + (t.z[4] || 0));
  const stdN = macroSum(STD_MEALS.flatMap((m) => m.items));
  const latestDraw = draws[2];
  const rowsBlood = Object.values(C.werte).filter((w) => w.datum === latestDraw).slice(0, 12).map((w) => {
    const cat = CATALOG[w.marker]; const lo = w.ref_lo ?? (cat ? cat[1] : null), hi = w.ref_hi ?? (cat ? cat[2] : null);
    return { name: w.marker.toUpperCase(), wert: String(w.wert).replace('.', ','), unit: cat ? cat[0] : '', ref: lo != null && hi != null ? `${String(lo).replace('.', ',')}–${String(hi).replace('.', ',')}` : '', refq: w.ref_quelle === 'Labor' ? 'Labor' : 'Richtwert', st: hi != null && w.wert > hi ? 'hi' : lo != null && w.wert < lo ? 'lo' : 'ok', datum: w.datum };
  });
  const aktiv = Object.values(C.sp_items).filter((i) => i.status === 'aktiv');
  const gruppen = ['Morgens', 'Mittags', 'Pre-Workout', 'Post Workout', 'Sleep'].map((zeit) => ({ zeit, items: aktiv.filter((i) => i.einnahmezeit.includes(zeit)).map((i) => ({ name: i.name, med: i.kategorie === 'Medikament' })) })).filter((g) => g.items.length);
  put('snapshot', 'aktuell', {
    erstellt: isoLocal(NOW_MS), version: 2, quelle: 'app',
    quellen: { hc: { name: 'Körper & Schlaf', stand: END }, tl: { name: 'Training', stand: sessions[sessions.length - 1].date }, er: { name: 'Ernährung', stand: isoLocal(NOW_MS) }, sp: { name: 'Supplements', stand: isoLocal(NOW_MS) }, bw: { name: 'Blutwerte', stand: latestDraw } },
    signale: [
      { titel: 'Hämatokrit', text: 'liegt über dem Referenzbereich der letzten Abnahme', sev: 'warn', quelle: 'Blutwerte' },
      { titel: 'Schlaf', text: 'Durchschnitt der letzten 7 Nächte im Normalbereich', sev: 'ok', quelle: 'Körper & Schlaf' }
    ],
    koerper,
    training: { einheiten7: fin7.length, saetze7: fin7.reduce((a, s) => a + s.ex.reduce((b, e) => b + e.sets.filter((z) => z.tag !== 'W').length, 0), 0), zhart7: hard.reduce((a, b) => a + b, 0), zhart_n: hard.filter((x) => x > 0).length, z2: z2min, z2ziel: 150, letzte: { datum: sessions[sessions.length - 1].date }, prs: ['Beinpresse'] },
    ernaehrung: { kcal: stdN.kcal, protein: Math.round(stdN.protein_g), ballast: Math.round(stdN.ballaststoffe_g), check: [{ k: 'Vitamin D', pct: 62, st: 'gap' }, { k: 'Jod', pct: 74, st: 'lo' }, { k: 'Magnesium', pct: 118, st: 'ok' }, { k: 'Eisen', pct: 109, st: 'ok' }], supplements_inaktiv: [{ name: 'Whey Protein neutral', status: 'unregelmaessig' }, { name: 'Ashwagandha', status: 'pausiert' }], offen: 1 },
    blut: { letzte_abnahme: latestDraw, rows: rowsBlood },
    supplements: { gruppen, unregelmaessig: 1 }
  });
}

/* =====================================================================
   Ausgabe
   ===================================================================== */
const out = { format: 'baseline-export', version: 1, exportedAt: isoLocal(NOW_MS), source: 'test-fixture', collections: C };
const json = JSON.stringify(out);
/* Sicherheitsnetz: nichts, was nach echten Daten aussieht */
if (new RegExp('"labor":"' + 'Ani' + 'va"').test(json) || /sk-ant-/.test(json)) { console.error('FEHLER: Fixture enthält verbotene Muster'); process.exit(1); }
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, json);
const counts = Object.fromEntries(Object.keys(C).sort().map((k) => [k, Object.keys(C[k]).length]));
console.log(`Fixture: ${path.relative(ROOT, OUT)} (${(json.length / 1024).toFixed(0)} KB, Stand ${END}, Seed ${SEED})`);
console.log(Object.entries(counts).map(([k, n]) => `${k} ${n}`).join(' · '));
