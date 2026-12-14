/* Übungsdarstellung 2: X1 darf sich durch spätere Motor-Änderungen nicht ändern.
   Vergleich: SHA-256 der Einzelbilder (ohne den Stil-Block, der neue Klassen für spätere Geräte enthält) des Rumänischen Kreuzhebens
   gegen den Stand 74598a9 (von Opus am 12.11.2026 abgenommen): Start, Viertel, Mitte, Dreiviertel, Ende und 4 Fehlbilder, hell und dunkel. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const ctx = { console, JSON, Date, Math, localStorage: { getItem: () => null, setItem() {} } };
ctx.window = ctx; vm.createContext(ctx);
for (const f of ['exvis.js', 'exvis2.js']) vm.runInContext(read('src/data/' + f), ctx);
for (const f of fs.readdirSync(path.join(ROOT, 'src/data')).filter((x) => /^exvis2\..+\.js$/.test(x)).sort()) vm.runInContext(read('src/data/' + f), ctx);
const X = ctx.BL.exvis2, N = 'Rumänisches Kreuzheben Kurzhantel';
const sha = (s) => crypto.createHash('sha256').update(s.replace(/<style>[\s\S]*?<\/style>/g, '')).digest('hex');
const ref = JSON.parse(read('test/fixtures/exvis2-x1-74598a9.json'));

test('X1 unverändert: 18 Einzelbilder des Rumänischen Kreuzhebens sind identisch zu 74598a9', () => {
  const now = {};
  for (const th of ['dark', 'light']) {
    for (const u of [0, .25, .5, .75, 1]) now[th + '-u' + u] = sha(X.frameSvg(N, u, { marks: true, trace: true, theme: th }));
    X.data[N].fehler.forEach((e, i) => { now[th + '-f' + i] = sha(X.frameSvg(N, 0, { fehler: i, theme: th })); });
  }
  expect(Object.keys(now)).toHaveLength(18);
  expect(now).toEqual(ref);
});
