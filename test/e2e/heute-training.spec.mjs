/* W-OV: Heute zeigt für das Training dasselbe Bild wie die Start-Kachel im Training (Ring „n/Ziel“, Einheiten, letzte 7 Tage).
   Synthetische Daten; Bilder nach test-results/wov/. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../..');
const OUT = path.join(ROOT, 'test-results/wov');
fs.mkdirSync(OUT, { recursive: true });
const NOW = '2026-11-05T11:00:00Z';          /* Donnerstag */
const TODAY = '2026-11-05';
const pad = (n) => String(n).padStart(2, '0');
const day = (off) => { const d = new Date(Date.UTC(2026, 10, 5 + off, 12)); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
const sess = (off, n, extra = {}) => ({ [`s${n}`]: { id: `s${n}`, n, date: day(off), finished: true, ex: [{ grp: 'Beine', name: 'Beinpresse', warmup: false, sets: [{ tag: '1', kg: 100, reps: 8, done: true }, { tag: '2', kg: 100, reps: 7, done: true }] }], ...extra } });
const PLAN = (tage) => ({ meta: { tage_pro_woche: tage }, blocks: [{ key: 'beine', grp: 'Beine', rotate: [['Beinpresse'], ['Goblet Squat']] }], catalog: { Beinpresse: { grp: 'Beine', sets: 2, warm: false, rest: 40 }, 'Goblet Squat': { grp: 'Beine', sets: 2, warm: false, rest: 40 } } });

async function open(page, { plan, sessions }) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await page.clock.setFixedTime(new Date(NOW));
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.snapshot && BL.storeAdmin && BL.nav && BL.backup);
  await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async ([p, s]) => { if (p) await BL.storeAdmin.bulkSet('config', { plan: p }); await BL.storeAdmin.bulkSet('sessions', s); await BL.backup.markStarted(); }, [plan, sessions]);
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.snapshot && BL.nav && BL.tl);
  return errors;
}
/* D2: Heute zeigt das Training als Vergleichszeile (dritte Zeile in „Werte“) statt als Ring; Zahl „n/Ziel“ und Zeilenuntertitel bleiben gleich */
const ringOf = (page, sel) => page.evaluate((s) => {
  if (s.pane === 'ov') {
    const row = BL.nav.root('ov').querySelectorAll('#cmpBox .cmp-row')[2];
    const sp = row.querySelector('.bl2-cmp > span');
    const text = sp.firstChild.textContent.replace(/\s+/g, '');
    return { text, cls: sp.querySelector('small') ? 'ziel' : 'none', aria: row.querySelector('.bl2-cmp').getAttribute('aria-label'), sub: row.querySelector('.cmp-sub').textContent };
  }
  if (s.pane === 'tl') {            /* D3 T: die Start-Kachel mit Ring ist der Vergleichsbalken „Einheiten, letzte 7 Tage“ */
    const c = BL.nav.root('tl').querySelector('.tl-cmp .bl2-cmp');
    if (!c) return null;
    const sp = c.querySelector('span'), z = sp.querySelector('small');
    return { text: sp.firstChild.textContent.replace(/\s+/g, '') + '/' + (z ? z.textContent.replace(/[^0-9,.]/g, '') : ''), cls: 'ziel', aria: c.getAttribute('aria-label'), name: c.querySelector('b').textContent };
  }
  const el = BL.nav.root('tl').querySelector('.tile .ring');
  return el ? { text: el.textContent.replace(/\s+/g, ''), cls: [...el.classList].filter((c) => /mint|accent|amber|coral|none/.test(c)).join(' '), aria: el.getAttribute('aria-label'), p: el.style.getPropertyValue('--p') } : null;
}, sel);

test.describe('Heute-Training = Training-Kachel', () => {
  test('Ring, Zahl und Beschriftung stimmen mit der Start-Kachel im Training überein (Plan, Einheiten an Tag -1, -3, -6, -9)', async ({ page }) => {
    const errors = await open(page, { plan: PLAN(4), sessions: { ...sess(-1, 1), ...sess(-3, 2), ...sess(-6, 3), ...sess(-9, 4), ...sess(-2, 5, { quick: true }) } });
    await page.evaluate(() => BL.snapshot.build());
    await page.evaluate(() => BL.nav.go('uebersicht'));
    await page.waitForTimeout(900);
    await page.screenshot({ path: path.join(OUT, 'heute-nachher.png') });
    const heute = await ringOf(page, { pane: 'ov' });
    const sub = heute.sub;
    await page.evaluate(() => BL.nav.go('training', { sub: 'home' }));
    await page.waitForTimeout(900);
    await page.screenshot({ path: path.join(OUT, 'training-kachel.png') });
    const tl = await ringOf(page, { pane: 'tl' });
    const tsub = tl && tl.name.replace(/^Einheiten, /, '');
    expect(tl).toBeTruthy();
    expect(tl.text).toBe('3/4');
    expect(heute.text).toBe('3');
    expect(heute.aria).toContain('Ziel 4');
    expect(sub).toBe(tsub);
    expect(sub).toBe('Einheiten pro Woche');
    const snap = (await page.evaluate(() => BL.snapshot.get())).heute.training;
    expect(snap).toMatchObject({ tage7: 3, ziel: 4, plan: true });
    expect(errors).toEqual([]);
  });

  test('Ziel erreicht: mint', async ({ page }) => {
    const errors = await open(page, { plan: PLAN(2), sessions: { ...sess(-1, 1), ...sess(-4, 2) } });
    await page.evaluate(() => BL.snapshot.build());
    await page.evaluate(() => BL.nav.go('uebersicht')); await page.waitForTimeout(700);
    const a = await ringOf(page, { pane: 'ov' });
    expect(a.text).toBe('2'); expect(a.aria).toContain('Ziel 2'); expect(a.aria).not.toMatch(/abweichend/);
    expect(errors).toEqual([]);
  });

  test('ohne Plan: grauer Ring mit Zahl und „kein Wochenziel“', async ({ page }) => {
    const errors = await open(page, { plan: null, sessions: { ...sess(-1, 1), ...sess(-4, 2) } });
    await page.evaluate(() => BL.snapshot.build());
    await page.evaluate(() => BL.nav.go('uebersicht')); await page.waitForTimeout(900);
    const b = await ringOf(page, { pane: 'ov' });
    expect(b.cls).toContain('none'); expect(b.text).toBe('2');
    expect(b.sub).toBe('kein Wochenziel');
    await page.screenshot({ path: path.join(OUT, 'heute-ohne-plan.png') });
    expect(errors).toEqual([]);
  });

  test('Einheit abschließen: Snapshot wird neu gebaut (tl:session open:false)', async ({ page }) => {
    const errors = await open(page, { plan: PLAN(3), sessions: { ...sess(-1, 1) } });
    await page.evaluate(() => BL.snapshot.build());
    const t0 = (await page.evaluate(() => BL.snapshot.get())).heute.training.tage7;
    expect(t0).toBe(1);
    await page.evaluate(async () => { const s = await BL.store(''); await s.doc('sessions/s9').set({ id: 's9', n: 9, date: '2026-11-05', finished: true, ex: [{ grp: 'Beine', name: 'Beinpresse', sets: [{ tag: '1', kg: 90, reps: 8, done: true }] }] }); BL.emit('tl:session', { open: false }); });
    await expect.poll(async () => (await page.evaluate(() => BL.snapshot.get())).heute.training.tage7, { timeout: 8000 }).toBe(2);
    expect(errors).toEqual([]);
  });
});
