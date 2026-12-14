/* K5: Das Trainingsmodul zeichnet Zahnrad, Haken, Kreuz, Drop-Pfeil und Warnzeichen als Inline-SVG statt als Textzeichen,
   die Android je nach Schrift als Farb-Emoji darstellt. Geprüft wird die gezeichnete Oberfläche (nicht nur der Quelltext):
   kein emoji-fähiges Zeichen im Text, Symbole sichtbar, Tippflächen mindestens 44 px. Bilder: test-results/icons/. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { openApp } from '../helpers/c-helpers.mjs';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');
const OUT = path.join(ROOT, 'test-results/icons');
fs.mkdirSync(OUT, { recursive: true });
const EMOJI_PRONE = /[↔-↙↩↪⌚-⏿Ⓜ☀-➿⤴⤵⬀-⯿\u{1F000}-\u{1FFFF}️‍]/u;

async function prepare(page) {
  const errors = await openApp(page);
  await loadFixture(page, { reload: false });
  await page.evaluate(async () => {
    const db = await BL.store();
    const d = new Date(); const p = (x) => String(x).padStart(2, '0');
    const today = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    await db.doc('sessions/ico-offen').set({ id: 'ico-offen', n: 99998, date: today, finished: false, variants: {}, idx: 0, mode: 'focus',
      ex: [{ grp: 'Brust', name: 'Kurzhantel Bankdrücken', warmup: true, sets: [{ tag: '1', kg: 20, reps: 10, done: true }, { tag: '2', kg: 20, reps: 10 }] }], t: Date.now() });
    try { localStorage.removeItem('tl-cache'); localStorage.removeItem('tl-pend'); } catch (e) { /* egal */ }
  });
  await page.goto('/index.html#training');
  await page.waitForFunction(() => window.BL && window.BL.nav && document.getElementById('dock'));
  return errors;
}
const tl = (page) => page.locator('#host-tl');

test.describe('Symbole im Training ohne Emoji-Zeichen (K5)', () => {
  test('Kein Zahnrad mehr (Plan 1.9, B3): der Kopf zeigt nur die Reiter, der Reiter „Plan“ ist 44 px hoch', async ({ page }) => {
    const errors = await prepare(page);
    await tl(page).locator('#liveback').click();   /* die offene Einheit blendet die Reiter aus; ‹ führt zur Startansicht */
    const plan = tl(page).locator('#hnav [data-nav="plan"]');
    await expect(plan).toBeVisible({ timeout: 15000 });
    await expect(tl(page).locator('#gear')).toHaveCount(0);
    const r = await plan.evaluate((b) => { const a = b.getBoundingClientRect(); return { w: a.width, h: a.height }; });
    expect(r.w).toBeGreaterThanOrEqual(44); expect(r.h).toBeGreaterThanOrEqual(44);
    await tl(page).locator('header').screenshot({ path: path.join(OUT, 'kopf-ohne-zahnrad.png') });
    expect(errors).toEqual([]);
  });

  test('Satzzeilen: Haken, Drop-Pfeil und Kreuz sind SVG; im ganzen Modul steht kein emoji-fähiges Zeichen', async ({ page }) => {
    const errors = await prepare(page);
    await expect(tl(page).locator('.focus [data-chk]').first()).toBeVisible({ timeout: 15000 });
    for (const sel of ['[data-chk]', '[data-drop]', '[data-del]']) {
      const b = tl(page).locator('.focus ' + sel).first();
      /* 2.41.2: Satz löschen per Wischen; [data-del] bleibt nur für Vorleser (clip-path inset(50%), unsichtbar) */
      const vorleser = await b.evaluate((x) => { const c = getComputedStyle(x); return c.clipPath === 'inset(50%)' && parseFloat(c.opacity) === 0; });
      if (!vorleser) await expect(b, sel).toBeVisible();
      const r = await b.evaluate((x) => { const a = x.getBoundingClientRect(), s = x.querySelector('svg'); const sb = s && s.getBoundingClientRect(); return { text: x.textContent.trim(), svg: !!s, w: a.width, h: a.height, sw: sb && sb.width, sh: sb && sb.height }; });
      expect(r.svg, sel + ' enthält ein SVG').toBe(true);
      expect(r.text, sel + ' enthält kein Textzeichen').toBe('');
      if (vorleser) continue;
      expect(r.sw).toBeGreaterThan(10); expect(r.sh).toBeGreaterThan(10);
      expect(r.h, sel + ' Höhe').toBeGreaterThanOrEqual(44);
    }
    /* erledigter Satz: Haken sichtbar gefärbt (nicht transparent) */
    const done = tl(page).locator('.focus .set.on [data-chk] svg').first();
    await expect(done).toBeVisible();
    const stroke = await done.evaluate((s) => getComputedStyle(s).stroke);
    expect(stroke).not.toBe('none');
    expect(stroke).not.toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
    /* Aufwärmübung (Schalter) zeigt Haken als SVG */
    await expect(tl(page).locator('.wupill svg.ico')).toHaveCount(1);
    /* kein emoji-fähiges Zeichen im gezeichneten Text und in Beschriftungen */
    const bad = await tl(page).evaluate((root) => {
      const re = /[↔-↙↩↪⌚-⏿Ⓜ☀-➿⤴⤵⬀-⯿\u{1F000}-\u{1FFFF}️‍]/u;
      const rootEl = root.shadowRoot || root;
      const out = [];
      rootEl.querySelectorAll('*').forEach((el) => {
        const own = Array.from(el.childNodes).filter((n) => n.nodeType === 3).map((n) => n.nodeValue).join('');
        if (re.test(own)) out.push(el.tagName + ': ' + own.slice(0, 30));
        for (const a of ['aria-label', 'title', 'placeholder', 'value']) { const v = el.getAttribute && el.getAttribute(a); if (v && re.test(v)) out.push(el.tagName + '@' + a); }
      });
      return out;
    });
    expect(bad).toEqual([]);
    await tl(page).locator('.focus').first().screenshot({ path: path.join(OUT, 'satzzeilen.png') });
    expect(errors).toEqual([]);
  });

  test('Plan-Editor: Entfernen-Tasten sind SVG, Warnzeichen als SVG mit Textalternative', async ({ page }) => {
    const errors = await prepare(page);
    await tl(page).locator('#liveback').click();
    await tl(page).locator('#hnav [data-nav="plan"]').click();
    { const d = tl(page).locator('details[data-pd="cat"]'); if (!(await d.evaluate((e) => e.open))) await d.locator('> summary').click(); }   /* D3 S: Faltzeile „Übungen“ ist beim Öffnen offen */
    const rm = tl(page).locator('[data-rmit], [data-rmcat]').first();
    await expect(rm).toBeVisible({ timeout: 10000 });
    const info = await tl(page).locator('[data-rmit], [data-rmcat]').evaluateAll((bs) => bs.map((b) => ({ text: b.textContent.trim(), svg: !!b.querySelector('svg') })));
    expect(info.length).toBeGreaterThan(0);
    for (const i of info) { expect(i.svg).toBe(true); expect(i.text === '' || i.text === 'Löschen?').toBe(true); }
    /* Warnzeichen bei gemeldeten Gelenkbeschwerden: Funktion liefert SVG statt Zeichen */
    const src = fs.readFileSync(path.join(ROOT, 'src/modules/tl/script.js'), 'utf8');
    /* Textalternative bleibt erhalten, seit F8 über T() übersetzt (Schlüssel = deutscher Text) */
    expect(src).toMatch(/ico\('warn'\)\+'<span class="sr">(?:Gelenkbeschwerden gemeldet<\/span>|'\+T\("Gelenkbeschwerden gemeldet"\)\+"<\/span>)/);
    expect(EMOJI_PRONE.test(src)).toBe(false);
    await page.screenshot({ path: path.join(OUT, 'plan-editor.png') });
    expect(errors).toEqual([]);
  });
});
