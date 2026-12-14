/* X6d-3 (E10, GL-7): Nachweis „bestehende Blätter bit-gleich“. Rechnung wie X6c2-E11: je freigegebenem Datensatz SHA-256 über X.html (de, en), X.check (de, en),
   21 Stellungen in drei Darstellungen und jedes Fehlbild (hell, dunkel), ohne Vorschau. Sollwert am Arbeitsstand d772534 (2.24.0): 23 Datensätze, 1646 Teile.
   Die Einzelwerte (erste 16 Zeichen) gelten für diese 23 Datensätze weiter, auch wenn später weitere freigegeben werden. Ohne Browser. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const SOLL = [
  ["Arnold Press", '42a0bb7088ee63b2', 72],
  ["Ausfallschritte", 'bb6bdbde2fc7ea21', 70],
  ["Beinbeuger liegend", 'fad3e661872c2301', 74],
  ["Beinpresse", '928d6a6f6ab46bde', 74],
  ["Beinstrecker", '4e109d13f3ffdf47', 72],
  ["Brustmaschine eng", '836c94409c387aad', 72],
  ["Bulgarian Split Squat", 'e63ffc7f99ca11e2', 72],
  ["Goblet Squat", 'a85f884419f38b6d', 72],
  ["Hammer Curl", '51441b6e3536ddac', 70],
  ["Klimmzug", 'd95c182d7f4cef25', 72],
  ["Klimmzug mit Band", '71a88b9b5f18ce81', 72],
  ["Kurzhantel Bankdrücken", 'a026e8fa88a4007a', 72],
  ["Kurzhantel Rudern einarmig", '1d049866bf24da9b', 72],
  ["Kurzhantel Schrägbankdrücken", '05a615ccdcf6695b', 72],
  ["Kurzhantel Schulterdrücken", 'f7ad97881074bc34', 72],
  ["Kurzhantel Seitheben", '29949f1db8fbcd71', 70],
  ["Liegestütze", '61f30051dfba0164', 72],
  ["Pulldown breit", 'da7b9e2d91f71259', 70],
  ["Rudern vertikal eng", 'aee881d64a762837', 70],
  ["Rumänisches Kreuzheben Kurzhantel", 'aacb97b6ace1b3bd', 74],
  ["Trizeps Pushdown", 'd714852278686bbf', 70],
  ["Trizeps Pushdown Seil", '574c7527c57bc3b8', 70],
  ["Trizeps Überkopf Kurzhantel", 'a82cb4d4077960f3', 70],
];
const GESAMT = 'f24f90c4a57f8e519f8d14daef7eea3ce57fb8a4b03a2642d5de71b0f9f76bd5';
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
test('Bestand bit-gleich (E10): die 23 Datensätze des Stands 2.24.0 haben ihre Einzelwerte, 1646 Teile und den Gesamtwert', () => {
  const namen = SOLL.map((s) => s[0]).sort(); expect(namen).toHaveLength(23);
  for (const n of namen) expect(X.data[n] && X.data[n].abgenommen, n).toBe(true);
  const r = rechne(namen);
  for (const [n, h, k] of SOLL) expect(r.einzel[n], n).toEqual([h, k]);
  expect(r.n).toBe(1646); expect(r.gesamt).toBe(GESAMT);
});
