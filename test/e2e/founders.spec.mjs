/* Founders Training (2.30.0): neue App-Instanz startet mit vorinstalliertem Plan; vorhandene Daten bleiben unangetastet. */
import { test, expect } from '@playwright/test';

const ready = (page) => page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.founders && BL.backup && BL.nav.current());
const plan = (page) => page.evaluate(async () => { const x = await (await BL.store()).doc('config/plan').get(); return x.exists ? JSON.parse(JSON.stringify(x.data())) : null; });

test.describe('Founders Training', () => {
  test('F1 Erststart: config/plan ist Founders Training, ohne Gerätestufen, alle Übungen im Katalog', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/index.html');
    await ready(page);
    expect(await page.evaluate(() => BL.firstRun)).toBe(true);
    const p = await plan(page);
    expect(p).not.toBeNull();
    expect(p.name).toBe('Founders Training');
    expect(p.meta.vorlage).toBe('founders');
    expect(p.blocks.length).toBe(7);
    const names = new Set(p.blocks.flatMap((b) => b.rotate.flat()));
    for (const n of names) expect(p.catalog[n], n).toBeTruthy();
    for (const [n, c] of Object.entries(p.catalog)) {
      for (const k of ['stack', 'step', 'addon', 'base', 'max', 'device']) expect(c[k], n + '.' + k).toBeUndefined();
    }
    expect(p.catalog['Aufrechtes Rudern Kabel'].folge).toBe('auf');
    expect(p.catalog['Trizeps Pushdown Seil'].drop).toBe(1);
    expect(errors).toEqual([]);
  });

  test('F2 seed überschreibt keinen vorhandenen Plan und nichts bei vorhandenen Einheiten', async ({ page }) => {
    await page.goto('/index.html');
    await ready(page);
    const r = await page.evaluate(async () => {
      const d = await BL.store();
      await d.doc('config/plan').set({ blocks: [], catalog: {}, eigen: 1 });
      const a = await BL.founders.seed();
      const p1 = (await d.doc('config/plan').get()).data();
      await d.doc('config/plan').delete();
      await d.doc('sessions/s1').set({ id: 's1', date: '2026-11-01', ex: [] });
      const b = await BL.founders.seed();
      const p2 = await d.doc('config/plan').get();
      await d.doc('sessions/s1').delete();
      const c = await BL.founders.seed();
      return { a, eigen: p1.eigen, b, p2: p2.exists, c };
    });
    expect(r).toEqual({ a: false, eigen: 1, b: false, p2: false, c: true });
  });

  test('F3 Trainingslog zeigt den Plannamen im Reiter Plan (seit 2.37.0 wieder „Plan“)', async ({ page }) => {
    await page.goto('/index.html');
    await ready(page);
    await page.evaluate(() => BL.backup.markStarted());
    await page.goto('/index.html#training');
    await expect(page.getByRole('button', { name: /Training starten/ })).toBeVisible({ timeout: 15000 });
    await page.getByRole('button', { name: 'Plan', exact: true }).click();
    await page.waitForFunction(() => BL.nav.root('tl').querySelector('.tl-pname'), null, { timeout: 5000 });
    expect(await page.evaluate(() => BL.nav.root('tl').querySelector('.tl-pname').textContent)).toBe('Founders Training');
  });
});
