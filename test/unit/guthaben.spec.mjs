/* Paket C Stufe 1 (Agent B, C2): guthaben.gesperrt gleich BLOCKED_TOOLS im Server, Themenerkennung BL.guard.guthabenThema. Läuft ohne Browser (vm-Kontext), nur synthetische Sätze. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

function makeBL() {
  const ctx = { console, JSON, Date, Promise, setTimeout, clearTimeout, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], createElement: () => ({}) } };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(['src/core/00-head.js', 'src/core/33-guardrails.js', 'src/data/guardrails-config.js', 'src/data/bw-catalog.js'].map(read).join('\n'), ctx, { filename: 'guthaben-vm.js' });
  return ctx.BL;
}
const BL = makeBL();
const thema = (s) => BL.guard.guthabenThema(s);

test('guthaben.gesperrt ist genau BLOCKED_TOOLS aus server/src/coach/policy.ts (12 Namen, gleiche Reihenfolge)', () => {
  const src = read('server/src/coach/policy.ts');
  const blk = /BLOCKED_TOOLS[^=]*=\s*\[([\s\S]*?)\];/.exec(src)[1];
  const server = [...blk.matchAll(/"([a-z_]+)"/g)].map((m) => m[1]);
  expect(server.length).toBe(12);
  expect(BL.data.guardrails.guthaben.gesperrt.length).toBe(12);
  expect(BL.data.guardrails.guthaben.gesperrt).toEqual(server);
});

test('direktEintraegeGuthaben: wie direktEintraege ohne log_intake und log_injection; der alte Text bleibt wörtlich', () => {
  const h = BL.data.guardrails.coachHinweise;
  expect(h.direktEintraege).toContain('log_intake (Einnahme), log_injection (Injektion), ');
  expect(h.direktEintraegeGuthaben).toBe(h.direktEintraege.replace('log_intake (Einnahme), log_injection (Injektion), ', ''));
  expect(h.direktEintraegeGuthaben).not.toMatch(/log_intake|log_injection/);
});

const FAELLE = {
  blutwerte: { treffer: ['Wie ist mein Ferritin?', 'Wie haben sich meine Blutwerte entwickelt?', 'Mein TSH-Wert ist gestiegen', 'what do my lab results say'], kein: ['Wie war mein Training?', 'Wie ist mein Blutdruck heute?'] },
  bioalter: { treffer: ['Wie hat sich mein biologisches Alter entwickelt?', 'Was ist mein Bio-Alter?', 'what is my biological age'], kein: ['Wie alt ist der Squat-Rekord?', 'Wie ist die Biologie hinter Muskelaufbau?'] },
  injektionen: { treffer: ['Wann war meine letzte Injektion?', 'Wann ist die nächste Spritze fällig?', 'when was my last injection'], kein: ['Wie war mein Schlaf?', 'Wie viel Wasser trinke ich am Strand?'] },
  einnahmen: { treffer: ['Habe ich meine Einnahme heute eingetragen?', 'Was habe ich diese Woche eingenommen?', 'show my intake log'], kein: ['Wie viel Kalorieneinnahme hatte ich gestern?', 'Wie war mein Training?'] },
  supplements: { treffer: ['Welche Supplements nehme ich?', 'Passt dieses Medikament zu meinem Plan?', 'Soll ich Testosteron senken?'], kein: ['Wie viele Schritte gestern?', 'Plane meine Woche'] }
};
for (const [id, f] of Object.entries(FAELLE)) {
  test('guthabenThema ' + id + ': Treffer und Nicht-Treffer', () => {
    for (const s of f.treffer) expect(thema(s), s).toBe(id);
    for (const s of f.kein) expect(thema(s), s).toBe('');
  });
}

test('guthabenThema: Treffer nur am Wortanfang, kurze Namen nur als ganzes Wort, leere Eingabe', () => {
  expect(thema('Mein Ferritinwert')).toBe('blutwerte');          /* Zusammensetzung nach dem Wortanfang */
  expect(thema('Der Konferritin-Test')).toBe('');                 /* mitten im Wort */
  expect(thema('Das Gestüt hat TSHirt')).toBe('');                /* kurzer Name nur als ganzes Wort */
  expect(thema('Wie alt bin ich?')).toBe('');                     /* ALT (GPT) ist als Wort ausgenommen */
  expect(thema('')).toBe('');
  expect(thema(null)).toBe('');
});

test('guthabenThema ändert die Wortsuche nicht: scan liefert weiter dasselbe Format', () => {
  const r = BL.guard.scan('Hallo');
  expect(Object.keys(r).sort()).toEqual(['ed', 'emergency', 'hits', 'kind', 'rx']);
});

test('guthabenThema (C-E12): Marker-Namen und Stoffe, die meist Wissen meinen, lösen nichts aus; echte Fälle bleiben', () => {
  const g = BL.data.guardrails.guthaben;
  expect(g.markerAus).toEqual(['alt', 'ast', 'insulin', 'glukose', 'albumin', 'cortisol', 'vitamin d', 'vitamin b12']);
  expect(g.stoffeAus).toEqual(['insulin']);
  const fall = [['Welche Rolle spielt Insulin beim Muskelaufbau?', ''], ['Wie viel Vitamin D ist in Lachs?', ''], ['Wie senke ich Cortisol durch Schlaf?', ''],
    ['Wie ist mein Ferritin?', 'blutwerte'], ['Wie sind meine Blutwerte?', 'blutwerte'], ['Wann war meine letzte Nebido-Spritze?', 'injektionen'], ['Wie war mein Training?', '']];
  for (const [s, soll] of fall) expect(thema(s), s).toBe(soll);
  expect(thema('Soll ich Metformin senken?')).toBe('supplements');   /* andere Stoffe bleiben */
});

test('guthabenThema (C-E14, PC-4): Spritztour löst nichts aus; Spritze, Tablette, Kapsel treffen; genommen, abgenommen nicht (NC-1)', () => {
  const g = BL.data.guardrails.guthaben.stamm;
  expect(g.injektionen).not.toContain('spritz');
  expect(g.injektionen).toEqual(expect.arrayContaining(['spritze', 'gespritz']));
  expect(g.einnahmen).toEqual(expect.arrayContaining(['tablette', 'kapsel']));
  expect(g.einnahmen).not.toContain('genommen');   /* NC-1: trifft Alltagssätze */
  const fall = [['Schöne Spritztour gestern', ''], ['Wann war meine letzte Spritze?', 'injektionen'], ['Habe ich mein Magnesium genommen?', ''],   /* bekannte Lücke: ohne Stamm genommen kein Treffer */
    ['Ich habe mir Zeit genommen', ''], ['Das habe ich ernst genommen', ''],
    ['Tabletten genommen?', 'einnahmen'], ['Ich habe 2 kg abgenommen', ''], ['Hab ich die Kapsel schon gehabt?', 'einnahmen'], ['Ich habe mich gespritzt', 'injektionen']];
  for (const [s, soll] of fall) expect(thema(s), s).toBe(soll);
});
