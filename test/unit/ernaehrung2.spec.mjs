/* Design 2.0, Stufe D3 Paket E (docs/PLAN-2.0-DESIGN-D3.md): Satz-Regeln, Zielringe, Zielbalken und Wochenleiste der Ernährung (BL.ernaehrung). Ohne Browser. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
function env(files) {
  const ctx = { console, JSON, Date, Math, Promise, setTimeout, clearTimeout, document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], documentElement: { getAttribute: () => null, setAttribute() {} } }, localStorage: { getItem: () => null, setItem() {}, removeItem() {} } };
  ctx.window = ctx; vm.createContext(ctx);
  vm.runInContext(files.map(read).join('\n'), ctx, { filename: 'ernaehrung2-vm.js' });
  return ctx;
}
const plain = (x) => JSON.parse(JSON.stringify(x));
const E = env(['src/core/00-head.js', 'src/core/69-ernaehrung.js']).BL.ernaehrung;
const de = JSON.parse(read('src/i18n/parts/ernaehrung2.de.json')), en = JSON.parse(read('src/i18n/parts/ernaehrung2.en.json'));
const BASIS = { geladen: true, hatRef: true, refKcal: 2384, erfasst: true, ausgewertet: true, kcal: 2300, zKcal: 2300, protein: 150, zProtein: 150, fiber: 32, zFiber: 30 };

test.describe('Antwort-Satz Heute', () => {
  test('Reihenfolge der Regeln', () => {
    expect(E.heuteSatz({ geladen: false }).art).toBe('lade');
    expect(E.heuteSatz({ geladen: true, hatRef: false, erfasst: false }).art).toBe('keinstandard');
    expect(E.heuteSatz({ ...BASIS, ausgewertet: false }).art).toBe('nichtausgewertet');
    expect(E.heuteSatz({ ...BASIS, erfasst: false, kcal: null }).art).toBe('leer');
    expect(E.heuteSatz(BASIS).art).toBe('ziel');
  });
  test('leerer Tag: Vorschau aus dem Standardtag, ohne Mahlzeiten ein eigener Satz', () => {
    const r = E.heuteSatz({ ...BASIS, erfasst: false });
    expect(r.key).toBe('ernaehrung2.he.leer');
    expect(plain(r.unter)).toEqual({ key: 'ernaehrung2.he.unter.vorschau', p: { kcal: 2384 } });
    expect(E.heuteSatz({ ...BASIS, erfasst: false, refKcal: 0 }).unter.key).toBe('ernaehrung2.he.unter.refleer');
    expect(E.heuteSatz({ ...BASIS, erfasst: false, refKcal: null }).unter.key).toBe('ernaehrung2.he.unter.refleer');
  });
  test('über dem Kalorienziel erst ab 105 % (bestehende Grenze), genau 105 % ist im Ziel', () => {
    expect(E.heuteSatz({ ...BASIS, kcal: 2415 }).art).toBe('ziel');
    expect(E.heuteSatz({ ...BASIS, kcal: 2416 }).art).toBe('ueber');
  });
  test('Protein und Ballaststoffe unter Ziel: Rest aus den gerundeten Zahlen wie die Legende (S-5), Protein vor Ballaststoffen', () => {
    expect(plain(E.heuteSatz({ ...BASIS, protein: 137.2 }))).toMatchObject({ art: 'protein', p: { n: 13 } });
    expect(plain(E.heuteSatz({ ...BASIS, fiber: 24.5 }))).toMatchObject({ art: 'fiber', p: { n: 5 } });   // Legende zeigt 25 von 30 g: Rest 5 (vorher 6 aus 5,5 nach oben gerundet)
    expect(E.heuteSatz({ ...BASIS, protein: 100, fiber: 10 }).art).toBe('protein');
    expect(E.heuteSatz({ ...BASIS, protein: 150 }).art).toBe('ziel');   // genau Ziel: erreicht
  });
  test('S-5 Rundung: gerundeter Stand gleich Ziel gilt als erreicht, Rest = gerundetes Ziel minus gerundeter Stand (wie die Legende)', () => {
    const legende = (v, z) => Math.round(z) - Math.round(v);       // was die Legende „v von z g“ rechnerisch zeigt
    expect(E.heuteSatz({ ...BASIS, protein: 149.6 }).art).toBe('ziel');          // „150 von 150 g“, kein „Noch 1 g Protein offen.“
    expect(E.heuteSatz({ ...BASIS, protein: 149.4 })).toMatchObject({ art: 'protein', p: { n: 1 } });   // „149 von 150 g“
    expect(E.heuteSatz({ ...BASIS, fiber: 29.6 }).art).toBe('ziel');
    expect(E.heuteSatz({ ...BASIS, protein: 137.2 }).p.n).toBe(legende(137.2, 150));
    expect(E.heuteSatz({ ...BASIS, protein: 149.5 }).art).toBe('ziel');          // 149,5 zeigt die Legende als 150
    expect(E.heuteSatz({ ...BASIS, protein: 100, zProtein: 149.6 })).toMatchObject({ art: 'protein', p: { n: 50 } });   // Ziel 149,6 wird als 150 gezeigt
    // Kalorien: die Grenze „über Ziel“ gilt für die gerundete Zahl
    expect(E.heuteSatz({ ...BASIS, kcal: 2415.4 }).art).toBe('ziel');
    expect(E.heuteSatz({ ...BASIS, kcal: 2415.6 }).art).toBe('ueber');
    expect(E.heuteZustand('protein', 149.6, 150)).toBe('rahmen');
    expect(E.zustand('protein', 149.6, 150)).toBe('abweichend');                  // der rohe Zustand (Balken im Verlauf) bleibt
  });
  test('über Ziel gewinnt vor Protein; fehlende Zahlen ergeben keinen Satz mit NaN', () => {
    expect(E.heuteSatz({ ...BASIS, kcal: 3000, protein: 10 }).art).toBe('ueber');
    const r = E.heuteSatz({ ...BASIS, kcal: null, protein: null, fiber: null });
    expect(r.art).toBe('erfasst');
    expect(JSON.stringify(plain(r))).not.toMatch(/NaN|undefined|null,"p"/);
    expect(E.heuteSatz({ ...BASIS, zKcal: null, zProtein: null, zFiber: null }).art).toBe('erfasst');
  });
  test('Unterzeile nennt Stand und Ziel gerundet', () => {
    expect(plain(E.heuteSatz({ ...BASIS, kcal: 1234.6 }).unter)).toEqual({ key: 'ernaehrung2.he.unter.stand', p: { kcal: 1235, z: 2300 } });
  });
  test('alle Schlüssel stehen in de und en, Sätze höchstens 6 Wörter', () => {
    const keys = new Set();
    for (const i of [{ geladen: false }, { geladen: true, hatRef: false }, { ...BASIS, ausgewertet: false }, { ...BASIS, erfasst: false }, { ...BASIS, erfasst: false, refKcal: 0 }, { ...BASIS, kcal: 3000 }, { ...BASIS, protein: 1 }, { ...BASIS, fiber: 1 }, BASIS, { ...BASIS, kcal: null, protein: null, fiber: null }]) {
      const r = E.heuteSatz(i); keys.add(r.key); if (r.unter) keys.add(r.unter.key);
      expect(de[r.key].replace(/\{[^}]+\}/g, 'X').split(/\s+/).length, r.key).toBeLessThanOrEqual(6);
    }
    for (const k of keys) { expect(de[k], k).toBeTruthy(); expect(en[k], k).toBeTruthy(); }
  });
});

test.describe('Satz Verlauf', () => {
  test('n von 7 Tagen, Unterzeile mit Ø', () => {
    expect(plain(E.verlaufSatz({ erfasst: 5, kcal: 2140.4, protein: 138.2 }))).toEqual({ art: 'erfasst', key: 'ernaehrung2.vl.erfasst', p: { n: 5, m: 7 }, unter: { key: 'ernaehrung2.vl.unter', p: { kcal: 2140, protein: 138 } } });
    expect(E.verlaufSatz({ erfasst: 3, kcal: 2000, protein: null }).unter.key).toBe('ernaehrung2.vl.unter.kcal');
    expect(E.verlaufSatz({ erfasst: 3 }).unter).toBeNull();
    expect(plain(E.verlaufSatz({ erfasst: 1, aus: 4, kcal: 1490 }))).toMatchObject({ key: 'ernaehrung2.vl.erfasst.aus', p: { n: 1, m: 7, k: 4 } });      /* Rechenprüfung 03.12. */
  });
  test('S-2: Satz und Unterzeile gelten fest für 7 Tage, auch wenn der Zeitraum 14 oder 30 gewählt ist (inp.tage wird ignoriert)', () => {
    expect(E.WOCHE).toBe(7);
    for (const tage of [7, 14, 30, undefined]) expect(plain(E.verlaufSatz({ erfasst: 4, tage, kcal: 2000, protein: 120 })).p).toEqual({ n: 4, m: 7 });
  });
  test('S-3: leer = noch gar kein Tag im Log; mit älteren Tagen aber ohne Tag in 7 Tagen steht „0 von 7“', () => {
    expect(E.verlaufSatz({ erfasst: 0 }).key).toBe('ernaehrung2.vl.keiner');
    expect(E.verlaufSatz({ erfasst: 0, gesamt: 0 }).key).toBe('ernaehrung2.vl.keiner');
    expect(E.verlaufSatz({}).art).toBe('keiner');
    const r = plain(E.verlaufSatz({ erfasst: 0, gesamt: 12 }));
    expect(r).toMatchObject({ art: 'erfasst', p: { n: 0, m: 7 }, unter: null });
  });
});

test.describe('S-4 Sätze in Plan und Lebensmittel', () => {
  test('Plan: Standardtag mit kcal, andere Vorlage mit Name, lange Namen nur als Name, ohne Mahlzeiten ein Hinweis', () => {
    expect(plain(E.planSatz({ istStandard: true, name: 'Standard', kcal: 2384.2 }))).toEqual({ art: 'standard', key: 'ernaehrung2.pl.satz.standard', p: { kcal: 2384 } });
    expect(plain(E.planSatz({ istStandard: false, name: 'Defizit', kcal: 1900 }))).toEqual({ art: 'vorlage', key: 'ernaehrung2.pl.satz.vorlage', p: { name: 'Defizit', kcal: 1900 } });
    expect(E.planSatz({ istStandard: false, name: 'Aufbau mit viel Protein', kcal: 2800 }).art).toBe('vorlage');   // 4 + 2 = 6 Wörter: noch erlaubt
    expect(plain(E.planSatz({ istStandard: false, name: 'Aufbau mit viel Protein plus', kcal: 2800 }))).toMatchObject({ art: 'name', p: { name: 'Aufbau mit viel Protein plus' } });   // 5 + 2 > 6
    expect(E.planSatz({ istStandard: false, name: 'Wochenende zu zweit', kcal: 2800 }).art).toBe('vorlage');                                  // 3 + 2 = 5
    expect(E.planSatz({ istStandard: true, name: 'Standard', kcal: 0 }).art).toBe('leer');
    expect(E.planSatz({ istStandard: true, kcal: null }).art).toBe('leer');
    expect(E.planSatz({ istStandard: false, name: '', kcal: 1800 }).art).toBe('standard');
  });
  test('Lebensmittel: „n Lebensmittel.“ (Einzahl in de und en), leer, lädt', () => {
    expect(plain(E.lebensmittelSatz({ geladen: true, n: 8 }))).toEqual({ art: 'anzahl', key: 'ernaehrung2.lm.satz', p: { n: 8 } });
    expect(E.lebensmittelSatz({ geladen: true, n: 1 }).key).toBe('ernaehrung2.lm.satz');
    expect(E.lebensmittelSatz({ geladen: true, n: 0 }).key).toBe('ernaehrung2.lm.keine');
    expect(E.lebensmittelSatz({ geladen: false, n: 8 }).key).toBe('ernaehrung2.he.lade');
    expect(E.lebensmittelSatz({}).art).toBe('lade');
  });
  test('Texte: de und en, Einzahl und Mehrzahl, höchstens 6 Wörter', () => {
    const fmt = (m, p) => m.replace(/\{(\w+), plural, one \{([^}]*)\} other \{([^}]*)\}\}/g, (_, k, one, other) => (+p[k] === 1 ? one : other).replace('#', p[k])).replace(/\{(\w+)\}/g, (_, k) => p[k]);
    expect(fmt(de['ernaehrung2.lm.satz'], { n: 1 })).toBe('1 Lebensmittel.');
    expect(fmt(de['ernaehrung2.lm.satz'], { n: 8 })).toBe('8 Lebensmittel.');
    expect(fmt(en['ernaehrung2.lm.satz'], { n: 1 })).toBe('1 food.');
    expect(fmt(en['ernaehrung2.lm.satz'], { n: 8 })).toBe('8 foods.');
    expect(fmt(de['ernaehrung2.pl.satz.standard'], { kcal: '2.384' })).toBe('Standardtag: 2.384 kcal.');
    expect(fmt(en['ernaehrung2.pl.satz.standard'], { kcal: '2,384' })).toBe('Standard day: 2,384 kcal.');
    expect(fmt(de['ernaehrung2.pl.satz.vorlage'], { name: 'Defizit', kcal: '1.900' })).toBe('Defizit: 1.900 kcal.');
    for (const k of ['ernaehrung2.pl.satz.standard', 'ernaehrung2.pl.satz.vorlage', 'ernaehrung2.pl.satz.leer', 'ernaehrung2.lm.satz', 'ernaehrung2.lm.keine', 'ernaehrung2.vl.keiner', 'ernaehrung2.vl.erfasst']) {
      for (const L of [de, en]) { expect(L[k], k).toBeTruthy(); expect(L[k].replace(/\{[^}]+\}/g, 'X').split(/\s+/).length, k).toBeLessThanOrEqual(7); }
    }
  });
  test('S-2 Hinweis-Zeile „n Tage zu prüfen“ (Einzahl), de und en', () => {
    const fmt = (m, n) => m.replace(/\{n, plural, one \{([^}]*)\} other \{([^}]*)\}\}/, (_, one, other) => (n === 1 ? one : other).replace('#', n));
    expect(fmt(de['ernaehrung2.he.offen'], 1)).toBe('1 Tag zu prüfen');
    expect(fmt(de['ernaehrung2.he.offen'], 4)).toBe('4 Tage zu prüfen');
    expect(fmt(en['ernaehrung2.he.offen'], 1)).toBe('1 day to check');
    expect(fmt(en['ernaehrung2.he.offen'], 4)).toBe('4 days to check');
  });
});

test.describe('Zielringe und Zielbalken', () => {
  test('leerer Tag: Vorschau gegen Ziel, kein Stand; erfasster Tag: Stand, keine Vorschau; bei Überschreitung höchstens 1', () => {
    const ref = { kcal: 2384, protein: 138, fiber: 31 };
    expect(plain(E.ringe({ erfasst: false, zKcal: 2300, zProtein: 150, zFiber: 30, ref }))).toEqual({ kcal: { wert: 0, vorschau: 1 }, protein: { wert: 0, vorschau: 0.92 }, fiber: { wert: 0, vorschau: 1 } });
    expect(plain(E.ringe({ erfasst: true, kcal: 1150, protein: 75, fiber: 0, zKcal: 2300, zProtein: 150, zFiber: 30, ref })).kcal).toEqual({ wert: 0.5, vorschau: 0 });
    expect(E.anteil(5, 0)).toBe(0); expect(E.anteil(null, 10)).toBe(0); expect(E.anteil(NaN, 10)).toBe(0);
  });
  test('Zustand: Kalorien über 105 %, Protein und Ballaststoffe unter Ziel; ohne Zahl keiner', () => {
    expect(E.zustand('kcal', 2400, 2300)).toBe('rahmen'); expect(E.zustand('kcal', 2416, 2300)).toBe('abweichend');
    expect(E.zustand('protein', 149, 150)).toBe('abweichend'); expect(E.zustand('protein', 150, 150)).toBe('rahmen');
    expect(E.zustand('fiber', 40, 30)).toBe('rahmen');
    expect(E.zustand('protein', null, 150)).toBe('keine'); expect(E.zustand('protein', 1, 0)).toBe('keine'); expect(E.zustand('kcal', 1, NaN)).toBe('keine');
  });
  test('Mittelwert ignoriert Nichtzahlen', () => { expect(E.mittel([1, null, 3, 'x', NaN])).toBe(2); expect(E.mittel([])).toBeNull(); });
});

test.describe('Wochenleiste', () => {
  const logs = new Set(['2026-11-05', '2026-11-07', '2026-11-08']);
  test('sieben Tage bis heute: erfasst, offen, heute, ausgeschlossen', () => {
    const w = E.woche('2026-11-10', (d) => logs.has(d) || d === '2026-11-06', (d) => d !== '2026-11-06');
    expect(w.map((x) => x.datum)).toEqual(['2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08', '2026-11-09', '2026-11-10']);
    expect(w.map((x) => x.zustand)).toEqual(['offen', 'erfasst', 'aus', 'erfasst', 'erfasst', 'offen', 'heute']);
    expect(w[6].erfasst).toBe(false);
    expect(w[0].tag).toBe(3);   // 04.11.2026 ist ein Mittwoch
  });
  test('Monatswechsel und heute erfasst', () => {
    const w = E.woche('2026-11-02', (d) => d === '2026-11-02', null, 5);
    expect(w.map((x) => x.datum)).toEqual(['2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01', '2026-11-02']);
    expect(w[4]).toMatchObject({ zustand: 'heute', erfasst: true });
    expect(E.addTage('2026-03-01', -1)).toBe('2026-02-28');
  });
});

test.describe('Bauteil bl2-week (BL.ui.v2.week)', () => {
  const ctx = env(['src/core/00-head.js', 'src/core/61-dial-math.js']);
  ctx.BL.ui = { esc: (x) => String(x).replace(/&/g, '&amp;').replace(/"/g, '&quot;'), icon: () => '' };
  ctx.BL.t = (k, p) => (de[k] || ({ 'ui2.week.erfasst': 'erfasst', 'ui2.week.offen': 'offen', 'ui2.week.heute': 'heute, offen', 'ui2.week.heute.erfasst': 'heute, erfasst', 'ui2.week.aus': 'nicht ausgewertet' })[k] || k);
  vm.runInContext(read('src/core/63-ui-v2.js'), ctx);
  const V = ctx.BL.ui.v2;
  const tage = [{ datum: '2026-11-08', text: 'So', name: 'Sonntag, 08.11.', zustand: 'erfasst' }, { datum: '2026-11-09', text: 'Mo', name: 'Montag, 09.11.', zustand: 'offen' }, { datum: '2026-11-10', text: 'Di', name: 'Dienstag, 10.11.', zustand: 'heute', erfasst: true }, { datum: '2026-11-07', text: 'Sa', zustand: 'aus' }];
  test('eine Taste je Tag mit Zustand und aria-Name mit Trenner', () => {
    const h = V.week({ label: 'Woche', tage, act: 'tag' });
    expect((h.match(/<button/g) || []).length).toBe(4);
    expect(h).toContain('class="bl2-wd is-erfasst"');
    expect(h).toContain('class="bl2-wd is-heute is-gefuellt"');
    expect(h).toContain('aria-label="Sonntag, 08.11.: erfasst"');
    expect(h).toContain('aria-label="Dienstag, 10.11.: heute, erfasst"');
    expect(h).toContain('aria-label="Sa: nicht ausgewertet"');   // ohne Namen: Kürzel
    expect(h).toContain('data-d="2026-11-09"'); expect(h).toContain('data-act="tag"');
  });
  test('unbekannter Zustand wird offen, fehlende Felder ergeben kein „undefined“', () => {
    const h = V.week({ tage: [{ text: 'Mo', zustand: 'xyz' }, {}] });
    expect(h).not.toMatch(/undefined|null|NaN/);
    expect(h).toContain('is-offen');
    expect(V.week()).toContain('bl2-week');
  });
});
