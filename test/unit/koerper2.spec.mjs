/* Design 2.0, Stufe D3 K (docs/PLAN-2.0-DESIGN-D3.md): Satzregeln der Körper-Seiten (BL.koerper) und Bereichsbalken-Rechnung (BL.ui.v2). Ohne Browser. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
function env(files, pre = '') {
  const ctx = { console, JSON, Date, Math, Promise, setTimeout, clearTimeout, document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], documentElement: { getAttribute: () => null, setAttribute() {} } }, localStorage: { getItem: () => null, setItem() {}, removeItem() {} } };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(files.map(read).join('\n'), ctx, { filename: 'koerper2-vm.js' });
  return ctx;
}
const plain = (x) => JSON.parse(JSON.stringify(x));
const K = env(['src/core/00-head.js', 'src/core/68-koerper.js']).BL.koerper;

test.describe('Vergleichsbalken: Zustand folgt Wert gegen eigenen Schnitt (D3 K Auflage S-1)', () => {
  test('mehr als 20 % darunter = abweichend, sonst rahmen, ohne Zahl keine', () => {
    expect(K.balkenZustand(79, 100)).toBe('abweichend');
    expect(K.balkenZustand(80, 100)).toBe('rahmen');
    expect(K.balkenZustand(120, 100)).toBe('rahmen');
    expect(K.balkenZustand(null, 100)).toBe('keine');
    expect(K.balkenZustand(80, 0)).toBe('keine');
    expect(K.balkenZustand(NaN, 100)).toBe('keine');
  });
});

test.describe('Schlaf: Befund aus dem eigenen Schnitt', () => {
  const avg = { tief: 100, rem: 100, dauer: 400, wach: 20 };
  test('mehr als 20 % unter dem Schnitt = wenig, genau 20 % noch im Rahmen', () => {
    expect(K.schlafBefund({ tief: 79, rem: 100, dauer: 400 }, avg).befund).toBe('tief');
    expect(K.schlafBefund({ tief: 80, rem: 100, dauer: 400 }, avg).befund).toBe('rahmen');
  });
  test('Rangfolge: Tiefschlaf vor REM vor Dauer', () => {
    expect(K.schlafBefund({ tief: 50, rem: 50, dauer: 200 }, avg).befund).toBe('tief');
    expect(K.schlafBefund({ tief: 100, rem: 50, dauer: 200 }, avg).befund).toBe('rem');
    expect(K.schlafBefund({ tief: 100, rem: 100, dauer: 200 }, avg).befund).toBe('dauer');
  });
  test('unsicherer Tiefschlaf-Index wird nie als "wenig" bewertet (Sonderfall 1.6.2)', () => {
    const b = K.schlafBefund({ tief: 10, rem: 100, dauer: 400 }, avg, { tiefUnsicher: true });
    expect(b.tief).toBe('unsicher');
    expect(b.befund).toBe('unsicher');
    // REM-Index kommt aus demselben Puls: auch kein „wenig REM“ (Info-Blatt; D3 K Abnahme)
    const r = K.schlafBefund({ tief: 10, rem: 10, dauer: 400 }, avg, { tiefUnsicher: true });
    expect(r.rem).toBe('unsicher');
    expect(r.befund).toBe('unsicher');
    expect(K.schlafBefund({ tief: 10, rem: 10, dauer: 200 }, avg, { tiefUnsicher: true }).befund).toBe('dauer');
  });
  test('Phasen vom Fremdgerät: kein Urteil über Tief und REM', () => {
    const b = K.schlafBefund({ tief: 1, rem: 1, dauer: 400 }, avg, { phasenFremd: true });
    expect(['dauerok', 'keinschnitt']).toContain(b.befund);
  });
  test('ohne Schnitt kein Urteil', () => {
    expect(K.schlafBefund({ tief: 1, rem: 1, dauer: 1 }, null).befund).toBe('keinschnitt');
    expect(K.schnitte([{ dauer: 400 }, { dauer: 410 }])).toBeNull();
  });
  test('Schlüssel liegt im Namensraum koerper2', () => {
    expect(K.schlafBefund({ tief: 100, rem: 100, dauer: 400 }, avg).key).toMatch(/^koerper2\.sl\.b\./);
  });
});

test.describe('Sätze der Seiten', () => {
  test('Erholung nach Band', () => {
    expect(K.erholungSatz('gruen')).toBe('koerper2.er.gut');
    expect(K.erholungSatz('gelb')).toBe('koerper2.er.normal');
    expect(K.erholungSatz('rot')).toBe('koerper2.er.niedrig');
    expect(K.erholungSatz(null)).toBe('koerper2.er.keine');
  });
  test('Daten: nicht verfügbar, nicht verbunden, kein Abruf, alt (> 36 h), aktuell', () => {
    expect(K.datenSatz({ ok: false }).art).toBe('nicht');
    expect(K.datenSatz({ ok: true, verbunden: false }).art).toBe('unverbunden');
    expect(K.datenSatz({ ok: true, verbunden: true, stunden: null }).art).toBe('keiner');
    expect(plain(K.datenSatz({ ok: true, verbunden: true, stunden: 60, tage: 2 }))).toMatchObject({ art: 'alt', p: { n: 2 } });
    expect(K.datenSatz({ ok: true, verbunden: true, stunden: 36 }).art).toBe('aktuell');
  });
  test('Maße: leer, Wert, Rest bis Ziel, erreicht (runter und hoch)', () => {
    expect(K.masseSatz({}).art).toBe('leer');
    expect(K.masseSatz({ gewicht: 80 }).art).toBe('wert');
    expect(plain(K.masseSatz({ gewicht: 80.6, ziel: 78, richtung: 'runter' }))).toMatchObject({ art: 'rest', p: { rest: 2.6 } });
    expect(K.masseSatz({ gewicht: 77, ziel: 78, richtung: 'runter' }).art).toBe('erreicht');
    expect(plain(K.masseSatz({ gewicht: 70, ziel: 75, richtung: 'hoch' }))).toMatchObject({ art: 'rest', p: { rest: 5 } });
    expect(K.masseSatz({ gewicht: 80, ziel: 78, richtung: 'halten' }).art).toBe('wert');
  });
  test('alte Nacht: nur die neueste und nur älter als gestern', () => {
    expect(K.altNacht('2026-11-09', '2026-11-10', true)).toBe(false);
    expect(K.altNacht('2026-11-08', '2026-11-10', true)).toBe(true);
    expect(K.altNacht('2026-11-02', '2026-11-10', false)).toBe(false);
  });
});

test.describe('Bereichsbalken (bl2-range)', () => {
  const ctx = env(['src/core/00-head.js', 'src/core/61-dial-math.js']);
  ctx.BL.ui = { esc: (x) => String(x), icon: () => '' };
  vm.runInContext(read('src/core/63-ui-v2.js'), ctx);
  const V = ctx.BL.ui.v2;
  test('Zustand: im Band ok, außerhalb dv, ohne Band neutral', () => {
    expect(V.rangeState(5, 3, 8)).toBe('ok');
    expect(V.rangeState(2, 3, 8)).toBe('dv');
    expect(V.rangeState(9, null, 8)).toBe('dv');
    expect(V.rangeState(9, null, null)).toBe('neutral');
  });
  test('Position bleibt zwischen 0 und 1', () => {
    expect(V.rangePos(-5, 0, 10)).toBe(0);
    expect(V.rangePos(15, 0, 10)).toBe(1);
    expect(V.rangePos(5, 0, 10)).toBe(0.5);
  });
  test('Skala umfasst Band und Wert', () => {
    const s = V.rangeScale(20, 3, 8);
    expect(s.min).toBeLessThanOrEqual(3);
    expect(s.max).toBeGreaterThanOrEqual(20);
  });
  test('ohne Zahl kein Punkt und kein „NaN“; Koordinaten als Text zeichnen die Schnittlinie (D3 K Abnahme)', () => {
    for (const wert of [NaN, null, undefined]) {
      const h = V.range({ name: 'X', wert, lo: 1, hi: 2 });
      expect(h).not.toMatch(/NaN|undefined|null/);
      expect(h).not.toContain('class="dot');
      expect(h).toContain('–');
    }
    expect(V.range({ name: 'Y', wert: -4, lo: -2, hi: 2 })).toContain('dot is-dv');
    expect(V.chartAvg({ x1: 0, x2: 10, y: '5.0', text: 'Ø' })).toContain('bl2-avgl');
    expect(V.chartEnd({ x: '3', y: 4 })).toContain('bl2-end');
    expect(V.chartAvg({ x1: 0, x2: 10, y: 'abc' })).toBe('');
  });
  test('Abstand zum Schnitt', () => {
    expect(V.schnittAbw(80, 100)).toBeCloseTo(-0.2, 5);
    expect(V.schnittAbw(80, null)).toBeNull();
  });
});
