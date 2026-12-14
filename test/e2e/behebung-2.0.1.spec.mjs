/* 2.0.1 (Hotfix Dip-Maschine): In abgeschlossenen Einheiten zählen nur ausgeführte Sätze. Ein Satz mit ausdrücklich done:false
   (eingetippt bzw. vorbelegt, aber nicht abgehakt) ist keine Leistung: nicht „zuletzt“, nicht Ziel-Basis, nicht Bestwert, nicht Volumen.
   Alte Sätze ohne Feld done zählen weiter. Alle Daten synthetisch. */
import { test, expect } from '@playwright/test';

const NOW = '2026-11-11T09:00:00Z';
const tl = (page) => page.locator('#host-tl');
const settle = (page, ms = 500) => page.waitForTimeout(ms);

const CAT = {
  'Dip-Maschine': { grp: 'Brust', sets: 2, warm: false, rest: 40, myo: true },
  Facepull: { grp: 'Schulter', sets: 3, warm: false, rest: 40, myo: true },
  Butterfly: { grp: 'Brust', sets: 2, warm: false, rest: 40 }
};
const PLAN = { blocks: [{ grp: 'Brust', rotate: [['Dip-Maschine']] }], catalog: CAT, t: 1 };

/* Myo-Eintrag: Aktivierung + Mini-Sätze; done=undefined lässt das Feld weg (Altdaten) */
const myo = (name, grp, kg, act, minis, done = true) => {
  const set = (o) => (done === undefined ? o : { ...o, done });
  return { grp, name, sets: [set({ tag: '1', kg, reps: act }), ...minis.map((r, i) => set({ tag: String(i + 2), kg, reps: r, mini: true }))] };
};
const sess = (n, date, ex, extra = {}) => ({ [`s${n}`]: { id: `s${n}`, n, date, finished: true, ex, ...extra } });
/* Echter Fall: 03.11., 05.11. 59 × 15, 07.11. 59 × 13 (davor 54 kg) */
const GOOD = (done = true) => ({
  ...sess(1, '2026-11-01', [myo('Dip-Maschine', 'Brust', 54, 18, [6, 6, 5], done)]),
  ...sess(2, '2026-11-03', [myo('Dip-Maschine', 'Brust', 59, 15, [5, 5, 5], done)]),
  ...sess(3, '2026-11-05', [myo('Dip-Maschine', 'Brust', 59, 15, [5, 5, 4], done)]),
  ...sess(4, '2026-11-07', [myo('Dip-Maschine', 'Brust', 59, 13, [5, 4, 4], done)])
});
/* 09.11.: Dip-Maschine ohne Aktivierungssatz, drei nicht abgehakte Mini-Sätze mit dem Facepull-Gewicht (fremdNo wie in den echten Daten) */
const BAD = sess(5, '2026-11-09', [
  myo('Facepull', 'Schulter', 24.9, 20, [5, 5, 6]),
  { grp: 'Brust', name: 'Dip-Maschine', sets: [1, 2, 3].map((i) => ({ tag: String(i + 1), done: false, kg: 24.9, mini: true, reps: 5 })) }
], { fremdNo: true });

async function open(page, sessions) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date(NOW));
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui);
  await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async ([p, s]) => { await BL.storeAdmin.bulkSet('config', { plan: p }); await BL.storeAdmin.bulkSet('sessions', s); await BL.backup.markStarted(); }, [PLAN, sessions]);
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.nav && BL.tl && BL.config);
  await page.evaluate(async () => { try { await BL.config.load(); } catch (e) { /* egal */ } await BL.config.save({ tl: { vorfrage: false } }); });
  return errors;
}
async function openTraining(page, sub) {
  await page.evaluate((s) => BL.nav.go('training', { sub: s }), sub);
  await page.waitForFunction(() => { const r = BL.nav.root('tl'); return r && r.getElementById('view') && r.getElementById('view').children.length > 0 && !/Lädt/.test(r.getElementById('view').textContent); }, null, { timeout: 15000 });
  await settle(page, 400);
}
/* Einheit starten und Dip-Maschine zeigen: Platzhalter und Unterzeilen (zuletzt / Ziel) der Aktivierung und des ersten Mini-Satzes */
async function startDip(page) {
  await openTraining(page, 'home');
  await tl(page).locator('.hero-action [data-go="train"]').click();
  await expect(tl(page).locator('#b-start')).toBeVisible();
  await tl(page).locator('#b-start').click();
  await expect(tl(page).locator('.focus')).toBeVisible({ timeout: 10000 });
  await expect(tl(page).locator('.focus .exname')).toContainText('Dip-Maschine');
  const rows = tl(page).locator('.focus .set:not(.w)');
  const act = rows.nth(0), mini = rows.nth(1);
  return {
    actKg: await act.locator('[data-f="kg"]').getAttribute('placeholder'),
    actReps: await act.locator('[data-f="reps"]').getAttribute('placeholder'),
    miniKg: await mini.locator('[data-f="kg"]').getAttribute('placeholder'),
    subs: await tl(page).locator('.focus .set:not(.w) .sub').allInnerTexts(),
    aim: await tl(page).locator('#aim-txt').innerText()
  };
}
const histText = (page, sel) => tl(page).locator(sel).first().textContent();

test.describe('2.0.1: nicht abgehakte Sätze zählen nicht', () => {
  test('(a) Echter Fall: nicht abgehakte Mini-Sätze 24,9 × 5 vom 09.11. ändern Ziel und „zuletzt“ nicht – Basis bleibt 59 kg', async ({ page }) => {
    const errors = await open(page, { ...GOOD(), ...BAD });
    const d = await startDip(page);
    expect(d.actKg).toBe('59');
    expect(d.actReps).toBe('14');                             /* 59 × 13 am 07.11. -> 1 Wdh mehr */
    expect(d.miniKg).toBe('59');
    expect(d.subs.join(' | ')).toContain('zuletzt 59 × 13');
    expect(d.subs.join(' | ')).toContain('Ziel 59 × 14');
    expect(d.subs.join(' | ')).not.toContain('24,9');
    expect(d.aim).toContain('59 kg × 14');
    /* Verlauf: Übungszeile mit Bestwert und letztem Mal; die Einheit vom 09.11. zählt für Dip-Maschine 0 Sätze */
    await page.evaluate(() => BL.nav.go('training', { sub: 'hist' }));
    await settle(page, 600);
    const row = await histText(page, '[data-hex="Dip-Maschine"]');
    expect(row).toContain('PR 59×15');
    expect(row).toContain('zuletzt 7. Nov: 59×13');
    expect(row).not.toContain('24,9');
    /* Coach-Werkzeug get_training: die nicht abgehakten Sätze der abgeschlossenen Einheit erscheinen nicht */
    const gt = await page.evaluate(async () => { const t = BL.tools.list().find((x) => x.name === 'get_training'); return t.execute({ days: 30 }); });
    const s9 = gt.sessions.find((x) => x.datum === '2026-11-09');
    expect(s9.uebungen.find((u) => u.startsWith('Dip-Maschine'))).toBe('Dip-Maschine ');
    expect(errors).toEqual([]);
  });

  test('(b) Altdaten ohne Feld done zählen weiter (Ziel, zuletzt, Bestwert)', async ({ page }) => {
    const errors = await open(page, { ...GOOD(undefined), ...sess(6, '2026-11-09', [myo('Dip-Maschine', 'Brust', 61, 12, [4, 4, 4], undefined)]) });
    const d = await startDip(page);
    expect(d.actKg).toBe('61');
    expect(d.actReps).toBe('13');
    expect(d.subs.join(' | ')).toContain('zuletzt 61 × 12');
    await page.evaluate(() => BL.nav.go('training', { sub: 'hist' }));
    await settle(page, 600);
    const row = await histText(page, '[data-hex="Dip-Maschine"]');
    expect(row).toContain('PR 61×12');
    expect(row).toContain('zuletzt 9. Nov: 61×12');
    expect(errors).toEqual([]);
  });

  test('(c) Bestwert, Volumen, Satzzahl, Übungsliste und CSV-Export ignorieren nicht abgehakte Sätze', async ({ page }) => {
    /* Referenz ohne die nicht abgehakten Sätze */
    const ref = { ...GOOD(), ...sess(5, '2026-11-09', [myo('Facepull', 'Schulter', 24.9, 20, [5, 5, 6])]) };
    const bad = { ...GOOD(), ...sess(5, '2026-11-09', [
      myo('Facepull', 'Schulter', 24.9, 20, [5, 5, 6]),
      { grp: 'Brust', name: 'Dip-Maschine', sets: [{ tag: '1', kg: 90, reps: 12, done: false }, { tag: '2', kg: 90, reps: 5, mini: true, done: false }] },
      { grp: 'Brust', name: 'Butterfly', sets: [{ tag: '1', kg: 41, reps: 10, done: false }, { tag: '2', kg: 41, reps: 10, done: false }] }
    ]) };
    const read = async (sessions) => {
      const errors = await open(page, sessions);
      await openTraining(page, 'hist');
      await page.evaluate(() => { const d = BL.nav.root('tl').querySelector('details[data-pd="vol"]'); if (d && !d.open) d.open = true; }); await page.waitForTimeout(150);   /* 2.42.0: Wochenvolumen wird erst beim Aufklappen gebaut */
      const vol = await page.evaluate(() => { const o = {}; BL.nav.root('tl').querySelectorAll('.vol').forEach((r) => { o[r.querySelector('b').textContent] = r.querySelector('span').firstChild.textContent.trim();   /* D3 T: bl2-cmp (Name in b, Wert in span) */ }); return o; });
      const rows = await tl(page).locator('.srow small').allTextContents();
      const dip = await histText(page, '[data-hex="Dip-Maschine"]');
      const butterfly = await tl(page).locator('[data-hex="Butterfly"]').count();
      const csv = await page.evaluate(async () => { let out = ''; const o = BL.files.saveText; BL.files.saveText = async (x) => { out = x.data; }; try { BL.nav.root('tl').querySelector('[data-export="csv"]').click(); await new Promise((r) => setTimeout(r, 300)); } finally { BL.files.saveText = o; } return out; });
      return { errors, vol, rows, dip, butterfly, csv };
    };
    const a = await read(ref);
    const b = await read(bad);
    expect(b.dip).toContain('PR 59×15');                     /* 90 × 12 nicht abgehakt: kein Bestwert */
    expect(b.dip).not.toContain('90');
    expect(b.vol).toEqual(a.vol);                              /* Wochenvolumen gleich wie ohne die nicht abgehakten Sätze */
    expect(Number(String(a.vol.Brust).replace(',', '.'))).toBeGreaterThan(0);
    expect(b.rows).toEqual(a.rows);                            /* Satzzahl und Schwerpunkt der Einheiten gleich */
    expect(b.butterfly).toBe(0);                               /* Übung ohne ausgeführten Satz erscheint nicht in der Übungsliste */
    expect(b.csv).not.toContain('Butterfly');
    expect(b.csv).toContain('Facepull');
    expect(a.errors).toEqual([]);
    expect(b.errors).toEqual([]);
  });

  test('(d) Offene Einheit unverändert: eingetippte, nicht abgehakte Werte bleiben sichtbar; Abschluss-Nachfrage nennt nicht abgehakte Sätze', async ({ page }) => {
    const errors = await open(page, GOOD());
    await startDip(page);
    const act = tl(page).locator('.focus .set:not(.w)').nth(0);
    await act.locator('[data-f="kg"]').fill('59');
    await act.locator('[data-f="reps"]').fill('14');
    await expect(tl(page).locator('.segs button.cur')).toHaveCount(1);
    await tl(page).locator('[data-mode]').click();
    await expect(tl(page).locator('.lrow').first()).toContainText('59×14');      /* Listenansicht der offenen Einheit zeigt den eingetippten Wert */
    await tl(page).locator('#b-finish').click();
    await expect(tl(page).locator('.finish-sheet')).toBeVisible();              /* 0 von 1 Sätzen abgehakt -> Nachfrage */
    await expect(tl(page).locator('.finish-sheet')).toContainText('0 von 1');
    expect(errors).toEqual([]);
  });
});
