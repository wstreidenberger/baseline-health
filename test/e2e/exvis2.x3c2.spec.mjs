/* Übungsdarstellung 2, Paket X3c-2: Ansicht „oben“ im gebauten Programm. Butterfly ist ungebaut (FORTSCHRITT-EXVIS2.md, Paket X3c-2); die Ansicht wird deshalb mit dem Prüfdatensatz „Probe oben“
   geprüft, der erst im Test in die Seite geladen wird (kein Inhalt der App). Bilder nur, wenn EXVIS2_SHOTS auf einen Ordner außerhalb des Repos zeigt. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const SHOTS = process.env.EXVIS2_SHOTS || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const SD = { ab: 90, hz: 30, fx: 0, fz: 0 }, SE = { ab: 90, hz: 96.5, fx: 0, fz: 0 };
const PN = 'Probe oben';
const PROBE = {
  texte: 'exvis2.probe', ansicht: 'oben', vb: [55, 22, 190, 112], vbErr: [55, 22, 190, 112],
  geraet: [{ t: 'boden', x: [0, 10], fern: 'frei' }, { t: 'sitz_oben', x0: 0 }, { t: 'hebel_oben', ziel: 'E', r: 31, padl: 26, dick: 9 }],
  stand: 'gestuetzt', hzMin: 0, ellbogenGleich: true,
  keys: [{ u: 0, p: SD }, { u: 1, p: SE }], takt: [2400, 500, 2400, 700],
  phasen: { ruhe: [{ bis: .02, k: 'start' }, { bis: .98, k: 'mitte' }, { bis: 1.01, k: 'ende' }], lauf: ['auf', 'halten', 'ab', 'oben'], knoepfe: [{ u: 0, k: 'start' }, { u: .5, k: 'mitte' }, { u: 1, k: 'ende' }] },
  steigt: 'auf', muskeln: ['brust_o'], werte: ['ellbogenabstand', 'ellbogen'], legende: ['muskeln', 'weg.griff'], fuehrung: { ruecken: false, blick: false, weg: 'G' },
  punkte: [
    { ort: { j: 'sp4', von: [0, -10], nach: [-60, -22], ziel: 'sp4' } }, { ort: { j: 're.E', von: [-6, 2], nach: [-32, 4], ziel: 're.E' } },
    { ort: { j: 'li.E', von: [6, 2], nach: [32, 4], ziel: 'li.E' } }, { ort: { j: 're.A', von: [-8, 8], nach: [-52, 20], ziel: 're.A' } }
  ],
  ablauf: [{ a: false }, { a: false }, { a: false }], tiefe: true, einstellung: true,
  fehler: [
    { pose: { ab: 90, hz: 70, fx: 0, fz: 0 }, mark: { ring: { j: 're.E', r: 16 } }, gelenk: 're_hz', ref: 1 },
    { pose: { ab: 90, hz: 96.5, fx: 0, fz: 0, li: { hz: 60 } }, mark: { ring: { j: 'li.E', r: 16 } }, gelenk: 'li_hz', ref: 1 }
  ],
  abbruch: { n: 4, note: false },
  belege: { 'punkt.1': [0], 'punkt.2': [0], 'punkt.3': [0], 'punkt.4': [0], 'ablauf.1': [0], 'ablauf.2': [0], 'ablauf.3': [0], tiefe: [0], einst: [0], 'fehler.1': [0], 'fehler.2': [0], 'abbruch.1': 'regel', 'abbruch.2': 'regel', 'abbruch.3': 'regel', 'abbruch.4': 'regel' },
  quellen: [{ url: 'https://example.org/a', org: true }, { url: 'https://example.org/b', org: false }], hinweis: 'geraet', abgenommen: false
};
const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(400); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); } };

async function prepare(page, { theme = 'dark', width = 390 } = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.setViewportSize({ width, height: 844 });
  await page.addInitScript((th) => { try { localStorage.setItem('bl.theme', th); } catch (e) { /* egal */ } }, theme);
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && window.BL.exvis2);
  return errors;
}
async function mount(page, theme) {
  await page.evaluate(({ n, d }) => {
    const X = BL.exvis2; X.registerData(n, d);
    const el = document.createElement('div'); el.id = 'x3c2-probe'; el.style.cssText = 'position:fixed;inset:0;overflow:auto;background:var(--bg);padding:16px;z-index:99999';
    el.innerHTML = X.html(n, {}, {}); document.body.appendChild(el); X.bind(el);
  }, { n: PN, d: PROBE });
  return page.locator('#x3c2-probe');
}

test('Butterfly ist ungebaut: kein Datensatz, die App zeigt die alte Darstellung; die Ansicht „oben“ ist geladen', async ({ page }) => {
  const errors = await prepare(page);
  const r = await page.evaluate(() => ({ has: BL.exvis2.has('Butterfly'), data: !!BL.exvis2.data['Butterfly'], views: BL.exvis2.views, planned: BL.exvis2.plannedViews, gear: ['sitz_oben', 'hebel_oben'].map((g) => !!BL.exvis2.gears[g]), mus: !!BL.exvis2.muscles.brust_o }));
  expect(r.has).toBe(false); expect(r.data).toBe(false); expect(r.views).toEqual({ seite: true, front: true, oben: true }); expect(r.planned).toEqual([]); expect(r.gear).toEqual([true, true]); expect(r.mus).toBe(true);
  expect(errors).toEqual([]);
});
for (const theme of ['dark', 'light']) {
  test(`${theme}, 360 px: Probe in der Draufsicht: Regler bewegt die Figur, Phasenknöpfe, kein Überlauf`, async ({ page }) => {
    const errors = await prepare(page, { theme, width: 360 });
    const box = await mount(page, theme);
    const x = box.locator('.xv2'); await expect(x).toHaveCount(1);
    await expect(box.locator('[data-x2="fig"]')).toHaveAttribute('role', 'img');
    const before = await box.locator('[data-x2="fig"]').innerHTML();
    await box.locator('[data-x2="scrub"]').fill('100');
    await expect(x).toHaveAttribute('data-u', '1');
    expect(await box.locator('[data-x2="fig"]').innerHTML()).not.toBe(before);
    expect(await x.evaluate((e) => e.classList.contains('is-light'))).toBe(theme === 'light');
    const ov = await box.evaluate((b) => ({ doc: document.documentElement.scrollWidth - document.documentElement.clientWidth, el: b.scrollWidth - b.clientWidth }));
    expect(ov.doc).toBeLessThanOrEqual(0); expect(ov.el).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });
  test(`${theme}, 390 px: Bilder der Probe für die Sichtprüfung (nur mit EXVIS2_SHOTS)`, async ({ page }) => {
    test.skip(!SHOTS, 'EXVIS2_SHOTS nicht gesetzt');
    const errors = await prepare(page, { theme, width: 390 });
    const box = await mount(page, theme);
    await shot(page, `oben-${theme}-390-start`);
    await box.locator('[data-x2="ph"]').nth(1).click(); await shot(page, `oben-${theme}-390-mitte`);
    await box.locator('[data-x2="ph"]').nth(2).click(); await shot(page, `oben-${theme}-390-ende`);
    const errs = box.locator('.xv2-err'), n = await errs.count();
    for (let i = 0; i < n; i++) { await errs.nth(i).scrollIntoViewIfNeeded(); await shot(page, `oben-${theme}-390-fehler${i + 1}`); }
    expect(errors).toEqual([]);
  });
}
