/* Übungsdarstellung 2, X3c2-E10 (FUNDE 100): Regel zu Belegen. Jede Aussage der Abschnitte Punkte, Ablauf, Tiefe, Einstellung und Fehler trägt mindestens eine Quelle mit org:true
   (Belege "regel" und "bild" bleiben, abbruch.* und variante sind nicht Teil der Regel). Ausnahme nur über die Liste belegOhneOrg im Datensatz; eine Ausnahme auf Vorrat wird gemeldet. Ohne Browser. */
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
const TEXTE = { de, en };
const plain = (x) => JSON.parse(JSON.stringify(x));
function mutated(name, fn) {
  const orig = X.data[name]; X.data[name] = plain(orig); fn(X.data[name]);
  try { return X.check(name, TEXTE); } finally { X.data[name] = orig; }
}
const FREIGEGEBEN = Object.keys(X.data).filter((n) => X.data[n].abgenommen === true);
const BM = 'Brustmaschine eng', AP = 'Arnold Press';
/* BM: Quelle 3 (Hill Physicians) ist die einzige ohne Fachorganisation */
const OHNE_ORG = 3;

test('E10: alle zwanzig freigegebenen Übungen (seit X5d-2 mit „Trizeps Pushdown Seil“): X.check mit de und en ist leer', () => {
  expect(FREIGEGEBEN.length).toBe(28);   /* geändert mit der Freischaltung X7: vorher 25 */
  for (const n of FREIGEGEBEN) expect(X.check(n, TEXTE), n).toEqual([]);
});
test('E10: die Quellen-Annahme des Tests stimmt (BM: Index 3 ohne Fachorganisation, die anderen mit)', () => {
  expect(X.data[BM].quellen.map((q) => !!q.org)).toEqual([true, true, true, false]);
});
test('E10 Mutation: Beleg nur auf eine Quelle ohne Fachorganisation wird gemeldet (Punkt, Ablauf, Tiefe, Einstellung, Fehler)', () => {
  for (const id of ['punkt.1', 'ablauf.2', 'tiefe', 'einst', 'fehler.1']) {
    const v = mutated(BM, (x) => { x.belege[id] = [OHNE_ORG]; }).join('\n');
    expect(v, id).toContain('Fachorganisation');
    expect(v, id).toContain(id);
  }
});
test('E10: Belege "regel" und "bild" sowie abbruch.* und variante bleiben außerhalb der Regel', () => {
  expect(mutated(BM, (x) => { x.belege['punkt.1'] = 'bild'; })).toEqual([]);
  expect(mutated(BM, (x) => { x.belege['abbruch.3'] = [OHNE_ORG]; })).toEqual([]);
  expect(mutated(BM, (x) => { x.belege['abbruch.1'] = 'regel'; })).toEqual([]);
  const orig = X.data['Liegestütze'].belege.variante; expect(orig).toBeTruthy();
  expect(mutated('Liegestütze', (x) => { x.belege.variante = x.quellen.map((q, i) => i).filter((i) => !x.quellen[i].org); })).toEqual([]);   /* variante nur mit Quellen ohne Fachorganisation: erlaubt, falls es solche gibt */
});
test('E10: die Ausnahme-Liste belegOhneOrg wirkt, nur für den genannten Schlüssel', () => {
  expect(mutated(BM, (x) => { x.belege['fehler.2'] = [OHNE_ORG]; x.belegOhneOrg = ['fehler.2']; })).toEqual([]);
  const v = mutated(BM, (x) => { x.belege['fehler.2'] = [OHNE_ORG]; x.belege['fehler.1'] = [OHNE_ORG]; x.belegOhneOrg = ['fehler.2']; }).join('\n');
  expect(v).toContain('fehler.1'); expect(v).not.toMatch(/fehler\.2/);
});
test('E10: eine Ausnahme auf Vorrat wird gemeldet (Schlüssel gibt es nicht, Quelle mit org:true vorhanden, Beleg "bild" oder "regel", außerhalb der Regel, keine Liste)', () => {
  const m = (list) => mutated(BM, (x) => { x.belegOhneOrg = list; }).join('\n');
  expect(m(['fehler.9'])).toMatch(/belegOhneOrg.*fehler\.9/);          /* gibt es nicht */
  expect(m(['punkt.1'])).toMatch(/belegOhneOrg.*punkt\.1/);            /* trägt eine Quelle mit org:true */
  expect(m(['abbruch.1'])).toMatch(/belegOhneOrg.*abbruch\.1/);        /* nicht Teil der Regel */
  expect(m(['sub'])).toMatch(/belegOhneOrg.*sub/);                     /* kein Beleg-Schlüssel */
  expect(mutated(BM, (x) => { x.belege['punkt.1'] = 'bild'; x.belegOhneOrg = ['punkt.1']; }).join('\n')).toMatch(/belegOhneOrg.*punkt\.1/);   /* "bild": Regel gilt dort nicht */
  expect(mutated(BM, (x) => { x.belegOhneOrg = 'punkt.1'; }).join('\n')).toMatch(/belegOhneOrg muss eine Liste/);
  expect(mutated(BM, (x) => { x.belegOhneOrg = []; })).toEqual([]);
});
test('E10 Mutation: als Fachorganisation zählt nur org === true (org:"nein" wird gemeldet)', () => {
  const v = mutated(BM, (x) => { x.quellen.forEach((q) => { q.org = 'nein'; }); }).join('\n');
  expect(v).toContain('Fachorganisation');
  expect(v).toContain('punkt.1');
});
test('E10 Mutation: ein doppelter Eintrag in belegOhneOrg wird gemeldet', () => {
  const v = mutated(AP, (x) => { x.belegOhneOrg = ['punkt.4', 'punkt.5', 'ablauf.3', 'punkt.4']; }).join('\n');
  expect(v).toMatch(/belegOhneOrg.*punkt\.4.*(doppelt|mehrfach)/);
});
test('E10: Arnold Press trägt die Ausnahme für genau die drei Aussagen ohne Fachorganisation; ohne die Liste wären sie gemeldet; abweichung nennt sie (de und en)', () => {
  const d = X.data[AP];
  expect([...d.belegOhneOrg].sort()).toEqual(['ablauf.3', 'punkt.4', 'punkt.5']);
  const v = mutated(AP, (x) => { delete x.belegOhneOrg; }).join('\n');
  for (const id of ['punkt.4', 'punkt.5', 'ablauf.3']) expect(v).toContain(id);
  expect(de['exvis2.arnold.abweichung']).toMatch(/Ganz ohne Fachorganisation als Quelle/); expect(en["exvis2.arnold.abweichung"]).toMatch(/no source from a professional body/);
});
test('E10: außer Arnold Press, der Kickback-Maschine (X6d-3) und Seitheben stehend (X7) braucht kein freigegebener Datensatz eine Ausnahme-Liste', () => {
  const MA = 'Glute Kickback|maschine';   /* X6d-3: die Maschine stützt sich nur bei punkt.1, fehler.1 und fehler.2 auf Hersteller (GL-2) */
  const SH = 'Seitheben Maschine|stehend';   /* X7 GL-3: zum stehenden Gerät beschreibt kein Fachverband die Maschine; alle Sätze stützen sich auf Hersteller und Studios */
  for (const n of FREIGEGEBEN) if (n !== AP && n !== MA && n !== SH) expect(X.data[n].belegOhneOrg, n).toBeUndefined();
  expect(X.data[MA].belegOhneOrg).toEqual(['punkt.1', 'fehler.1', 'fehler.2']);
  expect(X.data[SH].belegOhneOrg).toEqual(['punkt.1', 'punkt.2', 'punkt.3', 'ablauf.1', 'ablauf.2', 'ablauf.3', 'tiefe', 'fehler.1', 'fehler.2']);
});
