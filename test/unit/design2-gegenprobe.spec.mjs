/* D1 Abnahme (Opus): Gegenprobe der Tagesuhr-Rechnung (BL.dialMath) gegen eine unabhängige Formel und Randfälle, die test/unit/design2.spec.mjs nicht abdeckt:
   jede Minute des Tages, Flag „großer Bogen“, Beginn = Ende, 24-h-Bogen, Zeiten außerhalb 0 bis 24, Bogen bis 24:00, Minutenbruchteile in hhmm. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ctx = { console, Math, Date, localStorage: { getItem: () => null, setItem: () => {} } };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(['src/core/00-head.js', 'src/core/61-dial-math.js'].map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n'), ctx);
const M = ctx.BL.dialMath;
/* unabhängige Formel: Winkel ab oben im Uhrzeigersinn, SVG-y nach unten */
const ref = (min, r = 120) => { const a = (min / 1440) * 2 * Math.PI; return { x: 155 + r * Math.sin(a), y: 155 - r * Math.cos(a) }; };

test.describe('Gegenprobe Tagesuhr (D1 Abnahme)', () => {
  test('jede Minute des Tages liegt auf der unabhängig gerechneten Stelle (Abweichung < 0,06)', () => {
    for (let m = 0; m < 1440; m++) {
      const p = M.point(m, 120), q = ref(m);
      expect(Math.abs(p.x - q.x) < 0.06 && Math.abs(p.y - q.y) < 0.06, `Minute ${m}`).toBe(true);
    }
  });
  test('Flag „großer Bogen“ genau dann, wenn der Bogen länger als 12 h ist (auch über Mitternacht)', () => {
    for (let a = 0; a < 1440; a += 37) for (let s = 1; s < 1440; s += 41) {
      const d = M.arcPath(a, (a + s) % 1440, 120);
      expect(d.match(/A120 120 0 (\d) 1/)[1], `${a}+${s}`).toBe(s > 720 ? '1' : '0');
    }
  });
  test('Randfälle: Beginn = Ende ist leer, 24 h nur als 00:00 bis 24:00, Zeiten außerhalb 0 bis 24 werden gefaltet', () => {
    expect(M.span('06:00', '06:00')).toBe(0);
    expect(M.arcPath('24:00', '24:00', 120)).toBe('');
    expect(M.span('00:00', '24:00')).toBe(1440);
    expect(M.span(-30, 30)).toBe(60);
    expect(M.span(1410, 1470)).toBe(60);
    expect(M.arcPath(-30, 30, 120)).toBe(M.arcPath(1410, 1470, 120));
    expect(M.angle(-360)).toBe(270);
    expect(M.angle(1440 + 360)).toBe(90);
  });
  test('Bogen bis 24:00 endet oben und läuft nicht über Mitternacht; Bogen ab 24:00 beginnt oben', () => {
    expect(M.span('22:00', '24:00')).toBe(120);
    expect(M.wraps('22:00', '24:00')).toBe(false);
    expect(M.arcPath('22:00', '24:00', 120).endsWith('155 35')).toBe(true);
    expect(M.arcPath('24:00', '02:00', 120).startsWith('M155 35')).toBe(true);
    expect(M.wraps('23:59', '00:00')).toBe(true);
  });
  test('hhmm rundet erst auf ganze Minuten: nie „xx:60“', () => {
    expect(M.hhmm(1439.9)).toBe('00:00');
    expect(M.hhmm(59.6)).toBe('01:00');
    expect(M.hhmm(1439.4)).toBe('23:59');
    for (let m = 0; m < 1440; m += 0.7) expect(M.hhmm(m)).toMatch(/^([01]\d|2[0-3]):[0-5]\d$/);
  });
});

test('Überschrift und aria-label „Thema“ (Einstellungen → Darstellung) sind in allen Sprachen übersetzt', () => {
  expect(fs.readFileSync(path.join(ROOT, 'src/modules/st/template.html'), 'utf8')).toMatch(/<h2 id="h-theme">Thema<\/h2>/);
  for (const l of ['en', 'es', 'fr', 'it', 'nl', 'pl', 'pt-BR', 'ru', 'tr']) {
    const o = JSON.parse(fs.readFileSync(path.join(ROOT, `src/i18n/${l}.json`), 'utf8'));
    expect(typeof o['Thema'] === 'string' && o['Thema'].length > 0, l).toBe(true);
  }
});
