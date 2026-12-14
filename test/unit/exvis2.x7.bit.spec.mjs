/* X7-E12: Nachweis „Bestand bit-gleich“ für alle 25 freigegebenen Datensätze. Rechnung wie X6d-3 (exvis2.x6d3.bit.spec.mjs). Sollwert am Stand f7bc3f5 (2.28.0), vor der ersten Änderung des Pakets nachgerechnet: 25 Datensätze, 1786 Teile.
   Die Einzelwerte von „Seitheben Maschine“ kommen erst mit der Freischaltung dazu und ändern die 25 alten nicht. Ohne Browser. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const SOLL = [
  ['Arnold Press','42a0bb7088ee63b2',72],
  ['Ausfallschritte','bb6bdbde2fc7ea21',70],
  ['Beinbeuger liegend','fad3e661872c2301',74],
  ['Beinpresse','928d6a6f6ab46bde',74],
  ['Beinstrecker','4e109d13f3ffdf47',72],
  ['Brustmaschine eng','836c94409c387aad',72],
  ['Bulgarian Split Squat','e63ffc7f99ca11e2',72],
  ['Glute Kickback','f87ef8079a798013',70],
  ['Glute Kickback|maschine','a8d9f28890f1d566',70],
  ['Goblet Squat','d639b24832f462ac',72],
  ['Hammer Curl','2e3f78495aa376da',70],
  ['Klimmzug','4155c8237bdbd55b',72],
  ['Klimmzug mit Band','bbc19414babac64e',72],
  ['Kurzhantel Bankdrücken','b179f3b8c1131861',72],
  ['Kurzhantel Rudern einarmig','099bab0b48797209',72],
  ['Kurzhantel Schrägbankdrücken','5e029a2f827f9294',72],
  ['Kurzhantel Schulterdrücken','1eabdd943750bcbf',72],
  ['Kurzhantel Seitheben','83ed3c9c18433b99',70],
  ['Liegestütze','3dfc08563edfd576',72],
  ['Pulldown breit','2b28122a4325d803',70],
  ['Rudern vertikal eng','f13eb53ca6aab74f',70],
  ['Rumänisches Kreuzheben Kurzhantel','caadf97e21947bce',74],
  ['Trizeps Pushdown','a902a9f9001dd526',70],
  ['Trizeps Pushdown Seil','32504865615cf4f5',70],
  ['Trizeps Überkopf Kurzhantel','20d58677b6a56e4b',70],
];
const GESAMT = '7124782b26b440457bd3ea4f66388c71a12863db705a3939bcb84a2cff6c57da';
function env() {
  const ctx = { console, JSON, Date, Math, localStorage: { getItem: () => null, setItem() {} } };
  ctx.window = ctx; vm.createContext(ctx);
  for (const f of ['exvis.js', 'exvis2.js']) vm.runInContext(read('src/data/' + f), ctx, { filename: f });
  for (const f of fs.readdirSync(path.join(ROOT, 'src/data')).filter((x) => /^exvis2\..+\.js$/.test(x)).sort()) vm.runInContext(read('src/data/' + f), ctx, { filename: f });
  return ctx.BL;
}
const X = env().exvis2, TXT = { de: JSON.parse(read('src/i18n/parts/exvis2.de.json')), en: JSON.parse(read('src/i18n/parts/exvis2.en.json')) };
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
function rechne(namen) {
  const all = [], einzel = {}; let n = 0;
  for (const name of namen) {
    const part = [];
    for (const lg of ['de', 'en']) { X.setTexts(TXT[lg]); part.push(X.html(name, {}, {}, {})); }
    part.push(JSON.stringify(X.check(name, TXT)));
    for (let i = 0; i <= 20; i++) { const u = i / 20; part.push(X.frameSvg(name, u, { marks: true, trace: true, theme: 'light' }), X.frameSvg(name, u, { marks: true, trace: true }), X.frameSvg(name, u, {})); }
    X.data[name].fehler.forEach((e, i) => part.push(X.frameSvg(name, 0, { fehler: i, theme: 'light' }), X.frameSvg(name, 0, { fehler: i })));
    n += part.length; const h = sha(part.join('\n')); all.push(name + ' ' + h); einzel[name] = [h.slice(0, 16), part.length];
  }
  return { n, einzel, gesamt: sha(all.join('\n')) };
}
test('Bestand bit-gleich (X7-E12): die 25 Datensätze des Stands 2.28.0 haben ihre Einzelwerte, 1786 Teile und den Gesamtwert', () => {
  const namen = SOLL.map((s) => s[0]).sort(); expect(namen).toHaveLength(25);
  for (const n of namen) expect(X.data[n] && X.data[n].abgenommen, n).toBe(true);
  const r = rechne(namen);
  for (const [n, h, k] of SOLL) expect(r.einzel[n], n).toEqual([h, k]);
  expect(r.n).toBe(1786); expect(r.gesamt).toBe(GESAMT);
});
