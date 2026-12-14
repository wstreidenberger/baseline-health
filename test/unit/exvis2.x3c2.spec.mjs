/* Übungsdarstellung 2, Paket X3c-2: Butterfly. Stand dieses Laufs: ungebaut (docs/design-2.0/BELEGE-EXVIS2.md, „Butterfly: ungebaut“; FORTSCHRITT-EXVIS2.md, „Paket X3c-2“).
   Dieser Test hält den Zustand fest und prüft, dass die Draufsicht für den späteren Datensatz bereitsteht. Kommt der Datensatz (neue Datei src/data/exvis2.x3c2.js), ersetzt ihn der Test nach dem Muster von exvis2.x3c.spec.mjs (Konstante FREI = false). */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
function env() {
  const ctx = { console, JSON, Date, Math, localStorage: { getItem: () => null, setItem() {} } };
  ctx.window = ctx; vm.createContext(ctx);
  for (const f of ['exvis.js', 'exvis2.js']) vm.runInContext(read('src/data/' + f), ctx, { filename: f });
  for (const f of fs.readdirSync(path.join(ROOT, 'src/data')).filter((x) => /^exvis2\..+\.js$/.test(x)).sort()) vm.runInContext(read('src/data/' + f), ctx, { filename: f });
  return ctx.BL;
}
const BL = env(), X = BL.exvis2;
const de = JSON.parse(read('src/i18n/parts/exvis2.de.json')), en = JSON.parse(read('src/i18n/parts/exvis2.en.json'));

test('X3c2: Butterfly ist ungebaut (kein Datensatz, keine Texte), die App zeigt die alte Darstellung; die Draufsicht steht bereit', () => {
  expect(X.data['Butterfly']).toBeUndefined();
  expect(X.has('Butterfly')).toBe(false); X.preview = true; try { expect(X.has('Butterfly')).toBe(false); } finally { X.preview = false; }
  expect(Object.keys(de).filter((k) => k.startsWith('exvis2.butterfly.'))).toEqual([]); expect(Object.keys(en).filter((k) => k.startsWith('exvis2.butterfly.'))).toEqual([]);
  expect(X.views.oben).toBe(true); expect(X.gears.sitz_oben).toBeTruthy(); expect(X.gears.hebel_oben).toBeTruthy(); expect(X.muscles.brust_o).toBeTruthy();
  expect(fs.existsSync(path.join(ROOT, 'src/data/exvis2.x3c2.js'))).toBe(false);
});
