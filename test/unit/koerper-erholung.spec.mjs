/* Paket 5 (Bedienung 23.11.2026): Kopfsatz der Erholung folgt der HRV-Regel wie auf Heute; Bestandteile des Scores in Worten (PA-11, PA-12). Ohne Browser. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
function env(files) {
  const store = {};
  const ctx = { console, JSON, Date, Math, Promise, setTimeout, clearTimeout,
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
    document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], documentElement: { getAttribute: () => null, setAttribute: () => {} } } };
  ctx.window = ctx; vm.createContext(ctx);
  vm.runInContext(files.map(read).join('\n'), ctx, { filename: 'koerper-erholung-vm.js' });
  return ctx;
}
const plain = (x) => JSON.parse(JSON.stringify(x));
const B = env(['src/core/00-head.js', 'src/core/67-heute.js', 'src/core/68-koerper.js']).BL;
const EMP = 'Heute nur locker trainieren (Z1–Z2): HRV seit 3 Tagen unter deiner Basis.';

test.describe('Erholung: Kopfsatz und Worte der Bestandteile (PA-11, PA-12)', () => {
  test('HRV-Regel: Kopfsatz „Heute locker“ in jedem Band, sonst der Satz des Bandes', () => {
    expect(plain(B.koerper.erholungKopf('gelb', EMP))).toEqual({ key: 'koerper2.er.locker', p: { n: 3 } });
    expect(plain(B.koerper.erholungKopf('rot', EMP)).key).toBe('koerper2.er.locker');
    expect(plain(B.koerper.erholungKopf('gelb', 'Heute nur locker trainieren (Z1–Z2).')).p).toEqual({ n: 2 });
    expect(plain(B.koerper.erholungKopf('gelb', 'Im Normalbereich: Training wie geplant.'))).toEqual({ key: 'koerper2.er.normal', p: {} });
    expect(plain(B.koerper.erholungKopf('rot', 'Erholung niedrig: Intensität reduzieren.')).key).toBe('koerper2.er.niedrig');
    expect(plain(B.koerper.erholungKopf('gruen', ''))).toEqual({ key: 'koerper2.er.gut', p: {} });
  });
  test('dieselbe Regel wie Heute: lockerTage und satz stimmen überein', () => {
    expect(B.heute.lockerTage(EMP)).toBe(3);
    expect(B.heute.lockerTage('Gut erholt: normales Training möglich.')).toBeNull();
    const s = B.heute.satz({ gesundheit: true, training: true, band: 'gelb', score: 40, empfehlung: EMP });
    expect(s.art).toBe('locker'); expect(s.grund.p.n).toBe(3);
  });
  test('Worte der Bestandteile: Stufen, Last nur nach unten, ohne Wert „fehlt“', () => {
    expect(B.koerper.zWort('hrv', -1.2)).toBe('koerper2.z.hrv.sm');
    expect(B.koerper.zWort('hrv', -0.6)).toBe('koerper2.z.hrv.m');
    expect(B.koerper.zWort('hrv', 0.2)).toBe('koerper2.z.hrv.n');
    expect(B.koerper.zWort('hrv', 0.7)).toBe('koerper2.z.hrv.p');
    expect(B.koerper.zWort('hrv', 1.5)).toBe('koerper2.z.hrv.sp');
    expect(B.koerper.zWort('ruhepuls', -1.1)).toBe('koerper2.z.ruhepuls.sm');
    expect(B.koerper.zWort('last', 0)).toBe('koerper2.z.last.n');
    expect(B.koerper.zWort('last', -2)).toBe('koerper2.z.last.sm');
    expect(B.koerper.zWort('schlaf', null)).toBe('koerper2.z.keine');
  });
});
