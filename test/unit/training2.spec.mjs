/* Design 2.0, Stufe D3 Paket T (docs/PLAN-2.0-DESIGN-D3.md, „Bauplan Paket T“): Satz-Regeln des Trainings (BL.training), Wochenwert, Schlüssel de/en. Ohne Browser. */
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
  vm.runInContext(files.map(read).join('\n'), ctx, { filename: 'training2-vm.js' });
  return ctx;
}
const plain = (x) => JSON.parse(JSON.stringify(x));
const Tr = env(['src/core/00-head.js', 'src/core/69-training.js']).BL.training;
const de = JSON.parse(read('src/i18n/parts/training2.de.json')), en = JSON.parse(read('src/i18n/parts/training2.en.json'));
const PLAN = { hatPlan: true, offen: null, heuteFertig: false, titel: 'Schultern, Bizeps, Trizeps', uebungen: 6, zyklus: null };

test.describe('Antwort-Satz Start (fünf Regeln in fester Reihenfolge)', () => {
  test('1 kein Plan und keine offene Einheit', () => {
    const r = Tr.startSatz({ hatPlan: false, offen: null });
    expect(r).toMatchObject({ art: 'keinplan', key: 'training2.st.keinplan', aktion: 'plan' });
    expect(r.unter.key).toBe('training2.st.unter.keinplan');
  });
  test('1b ohne Plan, aber mit offener Einheit gilt die offene Einheit', () => {
    expect(Tr.startSatz({ hatPlan: false, offen: { heute: true, erledigt: 1, gesamt: 3 } }).art).toBe('laeuft');
  });
  test('2 offene Einheit von heute: „Einheit läuft.“, n von m, Hauptaktion Fortsetzen', () => {
    const r = Tr.startSatz({ ...PLAN, offen: { heute: true, erledigt: 2, gesamt: 5 } });
    expect(plain(r)).toEqual({ art: 'laeuft', key: 'training2.st.laeuft', p: {}, unter: { key: 'training2.st.unter.laeuft', p: { done: 2, length: 5 } }, aktion: 'fortsetzen' });
  });
  test('3 offene Einheit von früher: „Einheit noch offen.“ mit Datum', () => {
    const r = Tr.startSatz({ ...PLAN, heuteFertig: true, offen: { heute: false, erledigt: 1, gesamt: 4, datum: 'gestern' } });
    expect(r.art).toBe('offen'); expect(r.key).toBe('training2.st.offen'); expect(plain(r.unter.p)).toEqual({ done: 1, length: 4, date: 'gestern' }); expect(r.aktion).toBe('fortsetzen');
  });
  test('4 heute schon trainiert: „Heute trainiert.“, Unterzeile „Als Nächstes“', () => {
    const r = Tr.startSatz({ ...PLAN, heuteFertig: true });
    expect(r.art).toBe('heute'); expect(r.key).toBe('training2.st.heute'); expect(plain(r.unter)).toEqual({ key: 'training2.st.unter.naechste', p: { titel: 'Schultern, Bizeps, Trizeps' } }); expect(r.aktion).toBe('starten');
  });
  test('5 sonst: „Als Nächstes: <Titel>.“ (höchstens sechs Wörter), Unterzeile mit Zyklus oder Rotation', () => {
    const r = Tr.startSatz({ ...PLAN, titel: 'Push', zyklus: { i: 2, k: 4 } });
    expect(plain(r)).toEqual({ art: 'naechste', key: 'training2.st.naechste', p: { titel: 'Push' }, unter: { key: 'training2.st.unter.zyklus', p: { n: 6, i: 2, k: 4 } }, aktion: 'starten' });
    expect(Tr.startSatz({ ...PLAN, titel: 'Brust Rücken' }).unter.key).toBe('training2.st.unter.rotation');
  });
  test('5b Satz länger als sechs Wörter: „Nächstes Training bereit.“, Titel in der Unterzeile', () => {
    const lang = Tr.startSatz({ ...PLAN, titel: 'Schultern, Bizeps, Trizeps und Waden' });   // 2 + 5 = 7 Wörter
    expect(lang.key).toBe('training2.st.bereit'); expect(lang.art).toBe('naechste-lang');
    expect(plain(lang.unter)).toEqual({ key: 'training2.st.unter.titelrotation', p: { titel: 'Schultern, Bizeps, Trizeps und Waden', n: 6 } });
    expect(Tr.startSatz({ ...PLAN, titel: 'Eins zwei drei vier', zyklus: { i: 1, k: 3 } }).key).toBe('training2.st.naechste');   // genau 6 Wörter bleiben
    expect(Tr.startSatz({ ...PLAN, titel: 'Eins zwei drei vier fünf', zyklus: { i: 1, k: 3 } }).unter.key).toBe('training2.st.unter.titelzyklus');
  });
  const fill = (t) => t.replace('{titel}', 'Push').replace(/\{\w+, plural, one \{[^}]*\} other \{([^}]*)\}\}/g, (m, o) => o.replace('#', '5'));
  test('Satz-Schlüssel haben immer ≤ 6 Wörter in de und en (mit Beispieltitel)', () => {
    for (const k of Object.keys(de).filter((x) => /^training2\.(st|vl|pl)\.[a-z]+$/.test(x))) {
      expect(Tr.woerter(fill(de[k])), k + ' de').toBeLessThanOrEqual(6);
      expect(Tr.woerter(fill(en[k])), k + ' en').toBeLessThanOrEqual(6);
    }
  });
});

test.describe('Wochenwert (7 Tage mit 8-Tage-Regel, bisherige Rechnung)', () => {
  test('zählt Einheiten der letzten 7 Tage und vergleicht mit dem Ziel', () => {
    const r = Tr.wocheWert({ daten: ['2026-11-10', '2026-11-08', '2026-11-05', '2026-11-01'], heute: '2026-11-10', ziel: 3 });
    expect(plain(r)).toEqual({ wert: 3, ziel: 3, erreicht: true });
  });
  test('8-Tage-Regel: Training jeden 2. Tag, die älteste Einheit fällt gerade aus dem 7-Tage-Fenster', () => {
    // heute 10.11. ohne Einheit heute: 8-Tage-Fenster ab 02.11.; 7-Tage-Fenster ab 04.11.
    const daten = ['2026-11-02', '2026-11-04', '2026-11-06', '2026-11-08'];
    const r = Tr.wocheWert({ daten, heute: '2026-11-10', ziel: 3.5 });
    expect(r.wert).toBe(Math.max(3, Math.round(4 * 7 / 8 * 2) / 2)); expect(r.wert).toBe(3.5); expect(r.erreicht).toBe(true);
  });
  test('ohne Einheiten 0, Ziel 3,5 als Vorgabe, kein Datum kein Absturz', () => {
    expect(plain(Tr.wocheWert({ daten: [], heute: '2026-11-10' }))).toEqual({ wert: 0, ziel: 3.5, erreicht: false });
    expect(Tr.wocheWert({}).wert).toBe(0);
  });
  test('Datumsrechnung über Monats- und Jahreswechsel', () => {
    expect(Tr.addTage('2026-03-01', -1)).toBe('2026-02-28'); expect(Tr.addTage('2026-12-31', 1)).toBe('2027-01-01');
  });
});

test.describe('Sätze Verlauf und Plan', () => {
  test('Verlauf: leer, sonst n Einheiten in t Tagen', () => {
    expect(Tr.verlaufSatz({ einheiten: 0, tage: 30 }).key).toBe('training2.vl.keiner');
    expect(plain(Tr.verlaufSatz({ einheiten: 0, tage: 7, hatEinheiten: true }))).toMatchObject({ key: 'training2.vl.einheiten', p: { n: 0, t: 7 } });
    const r = Tr.verlaufSatz({ einheiten: 5, tage: 30, saetze: 80, tonnen: '12,4 t' });
    expect(r.key).toBe('training2.vl.einheiten'); expect(plain(r.p)).toEqual({ n: 5, t: 30 }); expect(r.unter.key).toBe('training2.vl.unter');
  });
  test('Plan: Zyklus, Abläufe, kein Plan', () => {
    expect(Tr.planSatz({ hatPlan: false }).key).toBe('training2.pl.keinplan');
    expect(plain(Tr.planSatz({ hatPlan: true, zyklus: 4, modus: 'Aufbau', tage: 4 }))).toEqual({ art: 'zyklus', key: 'training2.pl.zyklus', p: { k: 4 }, unter: { key: 'training2.pl.unter.tage', p: { modus: 'Aufbau', tage: 4 } } });
    expect(plain(Tr.planSatz({ hatPlan: true, zyklus: 0, ablaeufe: 3, uebungen: 20, modus: 'Aufbau' }))).toMatchObject({ art: 'ablaeufe', key: 'training2.pl.ablaeufe', p: { n: 3, m: 20 }, unter: { key: 'training2.pl.unter.modus' } });
  });
});

test.describe('Schlüssel', () => {
  test('alle Schlüssel in de und en vorhanden, Platzhalter gleich', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(de).sort());
    const ph = (s) => (s.match(/\{[a-zA-Z]+/g) || []).sort().join(',');
    for (const k of Object.keys(de)) expect(ph(en[k]), k).toBe(ph(de[k]));
  });
  test('Quelltext nutzt nur vorhandene Schlüssel', () => {
    const src = read('src/core/69-training.js') + read('src/modules/tl/script.js');
    for (const m of src.matchAll(/["'](training2\.[a-z0-9.]+)["']/g)) expect(de[m[1]], m[1]).toBeTruthy();
  });
});

test.describe('Bauteil bl2-ringtimer (BL.ui.v2.ringtimer): Ring-Rechnung', () => {
  const ctx = env(['src/core/00-head.js', 'src/core/61-dial-math.js']);
  ctx.BL.ui = { esc: (x) => String(x).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'), icon: () => '' };
  ctx.BL.t = (k, p) => (k === 'ui2.rt.label' ? 'Pause, noch ' + p.t : k);
  vm.runInContext(read('src/core/63-ui-v2.js'), ctx);
  const V = ctx.BL.ui.v2;
  test('Anteil: Rest durch Gesamt, begrenzt auf 0 bis 1, ohne Zahlen 0', () => {
    expect(V.rtFrac(45, 90)).toBe(0.5); expect(V.rtFrac(90, 90)).toBe(1); expect(V.rtFrac(0, 90)).toBe(0);
    expect(V.rtFrac(120, 90)).toBe(1); expect(V.rtFrac(-5, 90)).toBe(0);
    expect(V.rtFrac(null, 90)).toBe(0); expect(V.rtFrac(30, 0)).toBe(0); expect(V.rtFrac(NaN, NaN)).toBe(0);
  });
  test('Bogenlänge: halber Rest = halber Umfang, Summe aus Bogen und Lücke = Umfang', () => {
    const d = V.rtDash(45, 90, 20);
    expect(d.c).toBeCloseTo(2 * Math.PI * 20, 1); expect(d.on).toBeCloseTo(d.c / 2, 1); expect(d.on + d.off).toBeCloseTo(d.c, 1);
    expect(V.rtDash(0, 90).on).toBe(0); expect(V.rtDash(90, 90).off).toBe(0);
  });
  test('Zeit als m:ss', () => { expect(V.rtTime(75)).toBe('1:15'); expect(V.rtTime(5)).toBe('0:05'); expect(V.rtTime(0)).toBe('0:00'); expect(V.rtTime(-3)).toBe('0:00'); expect(V.rtTime(null)).toBe('0:00'); });
  test('HTML: Ziffern, Zustand, role und aria-Name, kein „undefined“; innen ohne role', () => {
    const h = V.ringtimer({ rest: 45, total: 90, lauf: true });
    expect(h).toContain('bl2-rt is-run'); expect(h).toContain('>0:45<'); expect(h).toContain('role="img"'); expect(h).toContain('aria-label="Pause, noch 0:45"');
    expect(V.ringtimer({ rest: 90, total: 90 })).toContain('is-idle');
    expect(V.ringtimer({ rest: 10, total: 90, innen: true })).not.toContain('role=');
    expect(V.ringtimer({ rest: 10, total: 90, text: '<b>' })).toContain('&lt;b>');
    expect(V.ringtimer()).not.toMatch(/undefined|null|NaN/);
  });
});
