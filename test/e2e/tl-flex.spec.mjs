/* Paket TF (Training flexibel, docs/PLAN-TRAINING-FLEX-1511.md): E2E für TF1 bis TF5. Synthetische Daten (test/helpers/tl-seed-daten.mjs). */
import { test, expect } from '@playwright/test';
import { startTl, beginSession, jumpTo, readFocus, fillSet, rootEval, finishSession, dbSessions, dbPlan, tl } from '../helpers/tl-seed.mjs';
import { mkPlan, mkSessions } from '../helpers/tl-seed-daten.mjs';
import { openApp } from '../helpers/c-helpers.mjs';

test.describe('TF1 Drop ohne Gewicht (Körpergewicht)', () => {
  test('Rückenstrecker: Drop-Knopf, Drop ohne Gewicht bleibt nach dem Abschließen erhalten und zählt ½', async ({ page }) => {
    test.setTimeout(30000);
    const plan = mkPlan(['Rückenstrecker']);
    const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
    await beginSession(page);
    const f0 = await readFocus(page);
    expect(f0.name).toContain('Rückenstrecker');
    expect(f0.sets.every((s) => s.dropBtn)).toBe(true);
    await tl(page).locator('.focus .set').nth(0).locator('[data-drop]').click();
    const f1 = await readFocus(page);
    expect(f1.sets[0].drops).toHaveLength(1);
    expect(f1.sets[0].drops[0].kg[1]).toBe('0');
    await expect(tl(page).locator('.focus .set').nth(0).locator('.drop .field span').first()).toHaveText('Zusatz-kg');
    await tl(page).locator('.focus .set').nth(0).locator('[data-df="reps"]').fill('9');
    /* 27.11.: ab 15 Wdh schlägt das Ziel Zusatzgewicht vor; dieser Test prüft den Drop ohne Gewicht, darum kg 0 */
    await fillSet(page, 0, 0, 15);
    await fillSet(page, 1, 0, 13);
    await fillSet(page, 2, 0, 12);
    await finishSession(page);
    const ss = await dbSessions(page);
    const z = ss[0].ex[0].sets[0];
    expect(ss[0].finished).toBe(true);
    expect(z.drops).toEqual([{ kg: 0, reps: 9 }]);
    expect(ss[0].ex[0].sets[1].drops).toBeUndefined();
    /* Analyse: „ohne Gewicht“ im Satztext, ½ Satz je Drop (3 Arbeitssätze + ½) */
    const an = await page.evaluate(async (id) => (await (await BL.store('')).doc('feedback/' + id).get()).data().analysis.uebungen[0], ss[0].id);
    expect(an.saetze[0]).toContain('ohne Gewicht × 9');
    expect(an.hard).toBe(3.5);
    expect(errors).toEqual([]);
  });
});

test.describe('TF2 Satzfolge aufsteigend', () => {
  const NAME = 'Aufrechtes Rudern Kabel';
  const planAuf = (folge) => mkPlan([NAME], { [NAME]: folge ? { folge } : {} });
  test('Einstieg leichter als Satz 2, Zieltext, Live-Neuberechnung vom Top-Satz, Abschluss zählt den Einstieg als harten Satz', async ({ page }) => {
    test.setTimeout(120000);
    const plan = planAuf('auf');
    const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
    await beginSession(page);
    const f = await readFocus(page);
    const arb = f.sets.filter((s) => s.tag !== 'W');
    expect(arb).toHaveLength(3);
    const kg = (s) => parseFloat(s.kg[1].replace(',', '.'));
    expect(kg(arb[0])).toBeLessThan(kg(arb[1]));
    expect(arb[0].reps[1]).toBe('15');                         /* Obergrenze des Bereichs (Isolation 10–15) */
    expect(arb[1].kg[1]).toBe('20'); expect(arb[1].reps[1]).toBe('15');   /* Top-Satz wie ohne Folge: Bestwert 20×14 schlagen */
    expect(kg(arb[2])).toBeLessThanOrEqual(kg(arb[1]));      /* gerader Satz möglich */
    expect(f.aim).toMatch(/^Satz 1 \(Einstieg\): 17,5 kg × 15, 2 Wdh Reserve\. Satz 2: Bestwert 20×14 schlagen, Ziel 20 × 15\./);
    const warm = f.sets.find((s) => s.tag === 'W');
    expect(parseFloat(warm.kg[1].replace(',', '.'))).toBeLessThan(kg(arb[0]));      /* Aufwärmen rechnet vom Einstieg */
    /* Satz 1 eintragen ändert Satz 3 nicht; Satz 2 (Top) schon */
    const i1 = f.sets.findIndex((s) => s.tag === '1'), i2 = i1 + 1, i3 = i1 + 2;
    await fillSet(page, i1, 12.5, 15, { tick: false });
    const a = await readFocus(page);
    expect(a.sets[i3].kg[1]).toBe(f.sets[i3].kg[1]);
    await fillSet(page, i2, 25, 12, { tick: false });
    const b = await readFocus(page);
    expect(b.sets[i3].kg[1]).not.toBe(f.sets[i3].kg[1]);
    expect(b.sets[i3].sub).toContain('an Satz 2 angepasst');
    /* Abschließen: Einstieg ist ein harter Satz, Top-Satz bestimmt den Bestwert */
    await fillSet(page, i1, 15, 15); await fillSet(page, i2, 20, 15); await fillSet(page, i3, 17.5, 13);
    await finishSession(page);
    const ss = await dbSessions(page);
    const an = await page.evaluate(async (id) => (await (await BL.store('')).doc('feedback/' + id).get()).data().analysis.uebungen[0], ss[0].id);
    expect(an.hard).toBe(3);
    expect(an.top).toBe('20×15');
    expect(errors).toEqual([]);
  });
  test('ohne Einstellung gilt Top-Satz zuerst; Einstellung „Satzfolge“ im Plan speichert folge', async ({ page }) => {
    test.setTimeout(120000);
    const plan = planAuf(null);
    const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
    await beginSession(page);
    const f = await readFocus(page);
    expect(f.aim).not.toContain('Einstieg');
    const arb = f.sets.filter((s) => s.tag !== 'W');
    expect(arb[0].kg[1]).toBe('20');
    await page.evaluate(() => BL.nav.go('training', { sub: 'plan' }));
    await page.waitForTimeout(800);
    await tl(page).locator(`[data-catopen="${NAME}"]`).click();
    await tl(page).locator(`[data-cfolge="${NAME}"]`).selectOption('auf');
    await page.waitForTimeout(1500);
    expect((await dbPlan(page)).catalog[NAME].folge).toBe('auf');
    await tl(page).locator(`[data-cfolge="${NAME}"]`).selectOption('top');
    await page.waitForTimeout(1500);
    expect((await dbPlan(page)).catalog[NAME].folge).toBeUndefined();
    expect(errors).toEqual([]);
  });
});

const segs = (page) => rootEval(page, (r) => [...r.querySelectorAll('.segs button')].flatMap((b) => b.getAttribute('aria-label').split(' + ').map((n) => ({ n, vor: b.classList.contains('vor'), cur: b.classList.contains('cur') }))));   /* 2.36.0: Paar = ein Kästchen „A + B“ */

test.describe('TF3 Übung vorziehen', () => {
  const NAMEN = ['Beinpresse', 'Pulldown breit', 'Facepull', 'Bizeps Curl Kabel'];
  test('Vorziehen aus der Liste: Leiste und Liste zeigen das Zeichen, „Rückgängig“ stellt die Reihenfolge her, gespeicherte Reihenfolge folgt der Ausführung', async ({ page }) => {
    test.setTimeout(120000);
    const plan = mkPlan(NAMEN);
    const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
    await beginSession(page);
    expect((await segs(page)).map((x) => x.n)).toEqual(NAMEN.map((n) => n));
    await rootEval(page, (r) => r.querySelector('[data-mode]').click());
    await expect(tl(page).locator('.lrw')).toHaveCount(4);
    expect(await tl(page).locator('[data-pull]').count()).toBe(3);                       /* nur offene Übungen hinter der aktuellen */
    await tl(page).locator('[data-pull="2"]').click();
    await page.waitForTimeout(200);
    let sg = await segs(page);
    expect(sg.map((x) => x.n.replace(/, vorgezogen$/, ''))).toEqual(['Facepull', 'Beinpresse', 'Pulldown breit', 'Bizeps Curl Kabel']);
    expect(sg[0]).toMatchObject({ vor: true, cur: true });
    expect(sg[0].n).toContain('vorgezogen');
    expect(sg.filter((x) => x.vor)).toHaveLength(1);
    await expect(tl(page).locator('.toast')).toContainText('Facepull vorgezogen');
    await expect(tl(page).locator('#livepos, .pos').first()).toBeVisible();
    /* Rückgängig */
    await tl(page).locator('[data-undo]').click();
    await page.waitForTimeout(200);
    sg = await segs(page);
    expect(sg.map((x) => x.n)).toEqual(NAMEN);
    expect(sg.some((x) => x.vor)).toBe(false);
    /* Noch einmal; Facepull zuerst, dann ein Satz Beinpresse; zweite Übung vorziehen landet nach dem erledigten Satz direkt dahinter */
    await rootEval(page, (r) => r.querySelector('[data-mode]').click());      /* zurück zur Einzelansicht? (Liste -> Einzelansicht) */
    await page.waitForTimeout(100);
    await rootEval(page, (r) => { const b = r.querySelector('[data-mode]'); if (/Alle Übungen/.test(b.textContent)) b.click(); });
    await tl(page).locator('[data-pull="2"]').click();
    await page.waitForTimeout(200);
    expect((await readFocus(page)).name).toContain('Facepull');
    const f = await readFocus(page); const i1 = f.sets.findIndex((s) => s.tag === '1');
    await fillSet(page, i1, 25, 12);
    await jumpTo(page, 1);
    expect((await readFocus(page)).name).toContain('Beinpresse');
    const g = await readFocus(page); const j1 = g.sets.findIndex((s) => s.tag === '1');
    await fillSet(page, j1, 120, 10);
    /* Bizeps hinter der aktuellen (Beinpresse hat einen erledigten Satz): rückt direkt hinter Beinpresse */
    await tl(page).locator('details.more summary').click();
    await tl(page).locator('[data-pullsel]').selectOption({ label: 'Bizeps Curl Kabel' });
    await page.waitForTimeout(200);
    sg = await segs(page);
    expect(sg.map((x) => x.n.replace(/, vorgezogen$/, ''))).toEqual(['Facepull', 'Beinpresse', 'Bizeps Curl Kabel', 'Pulldown breit']);
    expect(sg.filter((x) => x.vor).map((x) => x.n.replace(/, vorgezogen$/, ''))).toEqual(['Facepull', 'Bizeps Curl Kabel']);
    expect(sg[2].cur).toBe(true);
    await finishSession(page);
    const ss = await dbSessions(page);
    expect(ss[0].ex.map((e) => e.name)).toEqual(['Facepull', 'Beinpresse']);
    expect(ss[0].ex[0].vor).toBe(true);
    expect(errors).toEqual([]);
  });
});

const timerRun = (page) => rootEval(page, (r) => r.getElementById('b-timer').classList.contains('run'));
const mehr = (page) => tl(page).locator('details.more summary').click();

test.describe('TF4 Paare in der Einheit', () => {
  const A = 'Bizeps Curl Kabel', B = 'Trizeps Pushdown Seil', C = 'Facepull';
  test('Zusammenpacken unter „Mehr“ (auch mit Dropsatz), A-Satz springt ohne Timer zu B, B-Satz startet die volle Pause und geht zurück zu A; tauschen und trennen mit Rückgängig', async ({ page }) => {
    test.setTimeout(120000);
    const plan = mkPlan([A, C, B], { [B]: { grp: 'Brust' } });      /* drei Blöcke: A, C, B in dieser Reihenfolge */
    const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
    await beginSession(page);
    expect((await segs(page)).map((x) => x.n)).toEqual([A, C, B]);
    await mehr(page);
    await tl(page).locator('[data-sspairsel]').selectOption({ label: B });
    await page.waitForTimeout(200);
    expect((await segs(page)).map((x) => x.n)).toEqual([A, B, C]);
    expect((await readFocus(page)).sstag).toBe(`Superset A mit ${B}`);
    await expect(tl(page).locator('.toast')).toContainText('zusammengepackt');
    /* A-Satz 1 mit Drop, kein Timer, Sprung zu B */
    const fa = await readFocus(page); const a1 = fa.sets.findIndex((s) => s.tag === '1');
    expect(fa.sets[a1].drops).toHaveLength(1);
    await tl(page).locator('.focus .set').nth(a1).locator('[data-df="reps"]').fill('9');
    await fillSet(page, a1, 22.5, 12);
    expect(await timerRun(page)).toBe(false);
    const fb = await readFocus(page);
    expect(fb.name).toContain(B); expect(fb.sstag).toBe(`Superset B mit ${A}`);
    /* B-Satz 1: volle Pause läuft, zurück zu A */
    const b1 = fb.sets.findIndex((s) => s.tag === '1');
    await fillSet(page, b1, 27.5, 12);
    expect(await timerRun(page)).toBe(true);
    expect((await readFocus(page)).name).toContain(A);
    /* Reihenfolge tauschen */
    await mehr(page);
    await tl(page).locator('[data-sswap]').click(); await page.waitForTimeout(200);
    expect((await segs(page)).map((x) => x.n)).toEqual([B, A, C]);
    await tl(page).locator('[data-undo]').click(); await page.waitForTimeout(200);
    expect((await segs(page)).map((x) => x.n)).toEqual([A, B, C]);
    /* Trennen und Rückgängig */
    await mehr(page);
    await tl(page).locator('[data-ssun]').click(); await page.waitForTimeout(200);
    expect((await readFocus(page)).sstag).toBeNull();
    await tl(page).locator('[data-undo]').click(); await page.waitForTimeout(200);
    expect((await readFocus(page)).sstag).toBe(`Superset A mit ${B}`);
    /* Facepull ist frei, A und B sind gepaart: keine weitere Auswahl */
    await jumpTo(page, 2);
    await mehr(page);
    expect(await tl(page).locator('[data-sspairsel]').count()).toBe(0);        /* A und B sind schon gepaart: keine Auswahl */
    expect(errors).toEqual([]);
  });
  test('Plan-Paar läuft ohne Übergangstimer; Myo-Übung ist paarbar (2.31.0)', async ({ page }) => {
    test.setTimeout(120000);
    const plan = mkPlan([A, B, 'Kurzhantel Seitheben', C], {}, { supersets: [[A, B]] });
    const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
    await beginSession(page);
    expect((await readFocus(page)).sstag).toBe(`Superset A mit ${B}`);       /* Plan-Paar mit Dropsatz-Übungen wird jetzt gepaart */
    expect((await readFocus(page)).rmeta).toBe('direkt zum Partner');
    await jumpTo(page, 2);
    expect((await readFocus(page)).name).toContain('Seitheben');
    await mehr(page);
    expect(await tl(page).locator('[data-sspairsel] option').allTextContents()).toContain(C);      /* Myo darf seit 2.31.0 ins Paar; A und B sind schon gepaart */
    expect(errors).toEqual([]);
  });
});

test.describe('TF5 Standard aus Einheiten lernen', () => {
  const NAME = 'Aufrechtes Rudern Kabel';
  /* Katalog sagt 2 Arbeitssätze; die Einheit macht 3 (Satz zusätzlich) */
  async function einheitMitDreiSaetzen(page) {
    await beginSession(page);
    await tl(page).locator('[data-addset]').click();
    const f = await readFocus(page);
    const arb = f.sets.map((s, i) => [s.tag, i]).filter(([t]) => t !== 'W').map(([, i]) => i);
    expect(arb).toHaveLength(3);
    for (const i of arb) await fillSet(page, i, 15, 12);
    await finishSession(page);
  }
  test('zweimal gleiche Abweichung: Katalog geändert, Hinweis, Protokoll; Rückgängig stellt den Plan zurück', async ({ page }) => {
    test.setTimeout(120000);
    const plan = mkPlan([NAME], { [NAME]: { sets: 2 } });
    const errors = await startTl(page, { plan, sessions: mkSessions(plan) });     /* Historie: 3 Arbeitssätze */
    await einheitMitDreiSaetzen(page);
    await expect(tl(page).locator('.toast')).toContainText('Ab jetzt Standard');
    await expect(tl(page).locator('.toast')).toContainText('3 Arbeitssätze');
    let p = await dbPlan(page);
    expect(p.catalog[NAME].sets).toBe(3);
    expect(p.lernLog).toHaveLength(1);
    expect(p.lernLog[0]).toMatchObject({ uebung: NAME, feld: 'sets', alt: 2, neu: 3 });
    await tl(page).locator('[data-undo]').click(); await page.waitForTimeout(1800);
    p = await dbPlan(page);
    expect(p.catalog[NAME].sets).toBe(2);
    expect(p.lernLog || []).toHaveLength(0);
    expect(errors).toEqual([]);
  });
  test('einmal abweichend: nichts geändert, kein Hinweis; Schalter „aus“ lernt nie', async ({ page }) => {
    test.setTimeout(120000);
    const plan = mkPlan([NAME], { [NAME]: { sets: 2 } });
    const ss = mkSessions(plan);
    const letzte = ss[ss.length - 1];                                               /* vorige Einheit: nur 2 Arbeitssätze */
    const arbIdx = letzte.ex[0].sets.map((z, i) => [z.tag, i]).filter(([t]) => t !== 'W').map(([, i]) => i);
    letzte.ex[0].sets.splice(arbIdx[arbIdx.length - 1], 1);
    const errors = await startTl(page, { plan, sessions: ss });
    await einheitMitDreiSaetzen(page);
    expect(await tl(page).locator('.toast').count()).toBe(0);
    const p = await dbPlan(page);
    expect(p.catalog[NAME].sets).toBe(2);
    expect(p.lernLog || []).toHaveLength(0);
    expect(errors).toEqual([]);
  });
  test('Schalter aus: auch zweimal gleich ändert den Plan nicht', async ({ page }) => {
    test.setTimeout(120000);
    const plan = mkPlan([NAME], { [NAME]: { sets: 2 } }, { lernen: false });
    const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
    await einheitMitDreiSaetzen(page);
    expect(await tl(page).locator('.toast').count()).toBe(0);
    expect((await dbPlan(page)).catalog[NAME].sets).toBe(2);
    expect(errors).toEqual([]);
  });
  test('Plan-Karte: Protokoll sichtbar, Schalter setzt plan.lernen', async ({ page }) => {
    test.setTimeout(120000);
    const lernLog = [{ t: 1, uebung: NAME, feld: 'sets', alt: 2, neu: 3 }, { t: 2, uebung: NAME, feld: 'drop', alt: '0', neu: '1/letzter' }];
    const plan = mkPlan([NAME], {}, { lernLog });
    const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
    await page.evaluate(() => BL.nav.go('training', { sub: 'plan' }));
    await page.waitForTimeout(800);
    await tl(page).locator('[data-pd="lern"] summary').click();
    await expect(tl(page).locator('#lernc')).toContainText('Aufrechtes Rudern Kabel: Sätze 2 → 3');
    await expect(tl(page).locator('#lernc')).toContainText('Drops keine → 1 am letzten Satz');
    await tl(page).locator('[data-lernen]').uncheck();
    await page.waitForTimeout(1800);
    expect((await dbPlan(page)).lernen).toBe(false);
    expect(errors).toEqual([]);
  });
});

test.describe('TF6 Werkzeug save_training_plan', () => {
  test('folge und dropAuf werden übernommen, ungültige Werte entfallen, lernen und lernLog des alten Plans bleiben', async ({ page }) => {
    test.setTimeout(60000);
    const errors = await openApp(page);
    const r = await page.evaluate(async () => {
      const t = BL.tools.list().find((x) => x.name === 'save_training_plan'), s = await BL.store();
      await s.doc('config/plan').set({ blocks: [{ grp: 'Beine', rotate: [['Goblet Squat']] }], catalog: { 'Goblet Squat': { grp: 'Beine', sets: 3, rest: 90, warm: false } }, lernen: false, lernLog: [{ t: 1, uebung: 'Goblet Squat', feld: 'sets', alt: 2, neu: 3 }], lernNein: [{ t: 2, uebung: 'Goblet Squat', feld: 'sets', wert: 4 }], supersetsOrd: [['Goblet Squat', 'Beinpresse']] });
      await t.execute({ plan: { blocks: [{ grp: 'Beine', rotate: [['Goblet Squat'], ['Beinpresse']] }], catalog: { 'Goblet Squat': { grp: 'Beine', sets: 3, rest: 90, warm: false, folge: 'auf', drop: 1, dropAuf: 'letzter' }, Beinpresse: { grp: 'Beine', sets: 3, rest: 90, warm: false, folge: 'quer', dropAuf: 'alle' } } } });
      return (await s.doc('config/plan').get()).data();
    });
    expect(r.catalog['Goblet Squat']).toMatchObject({ folge: 'auf', drop: 1, dropAuf: 'letzter' });
    expect(r.catalog.Beinpresse.folge).toBeUndefined();
    expect(r.catalog.Beinpresse.dropAuf).toBeUndefined();
    expect(r.lernen).toBe(false);
    expect(r.lernLog).toHaveLength(1);
    expect(r.lernNein).toHaveLength(1);
    expect(r.supersetsOrd).toEqual([['Goblet Squat', 'Beinpresse']]);
    expect(errors).toEqual([]);
  });
});

/* ---------- Auflagen der Abnahme TF (TF-1 bis TF-10), Fundstellen siehe docs/TESTREPORT.md ---------- */
const NAME = 'Aufrechtes Rudern Kabel';
const num = (t) => parseFloat(String(t).replace(',', '.'));
const arbeit = (f) => f.sets.filter((s) => s.tag !== 'W');

test.describe('Abnahme TF: Ziele und Drops', () => {
  test('TF-1: Backoff-Vorbild bei aufsteigender Folge nur unter Satz 3 ff. (Satz 3 = 20 × 13, nicht das Ziel des Top-Satzes)', async ({ page }) => {
    test.setTimeout(120000);
    const mk = (folge) => {
      const plan = mkPlan([NAME], { [NAME]: folge ? { folge } : {} });
      const ss = mkSessions(plan), last = ss[ss.length - 1].ex[0];
      last.sets = last.sets.filter((z) => z.tag === 'W').concat([[17.5, 15], [20, 14], [20, 12]].map(([kg, reps], i) => ({ tag: String(i + 1), kg, reps, done: true, at: 1 + i })));
      return { plan, ss };
    };
    const { plan, ss } = mk('auf');
    const errors = await startTl(page, { plan, sessions: ss });
    await beginSession(page);
    const f = await readFocus(page), a = arbeit(f);
    expect(num(a[0].kg[1])).toBeLessThan(num(a[1].kg[1]));                                  /* Einstieg, dann Top-Satz */
    expect(a[2].kg[1]).toBe('20');
    expect(a[2].reps[1]).toBe('13');                                                       /* Vorbild: Satz 3 der letzten Einheit (20 × 12) + 1, nicht der Top-Satz (20 × 14) */
    expect(errors).toEqual([]);
  });
  test('TF-5: bei aufsteigender Folge bekommt der Einstieg keine Drop-Zeile, Top-Satz schon', async ({ page }) => {
    test.setTimeout(120000);
    const B = 'Bizeps Curl Kabel';
    const plan = mkPlan([B], { [B]: { folge: 'auf' } });
    const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
    await beginSession(page);
    const f = await readFocus(page), a = arbeit(f);
    expect(a).toHaveLength(2);
    expect(a[0].drops).toHaveLength(0);
    expect(a[1].drops).toHaveLength(1);
    /* ohne Folge: beide Sätze mit Drop (wie bisher) */
    const plan2 = mkPlan([B], {});
    await startTl(page, { plan: plan2, sessions: mkSessions(plan2) });
    await beginSession(page);
    expect(arbeit(await readFocus(page)).map((s) => s.drops.length)).toEqual([1, 1]);
    expect(errors).toEqual([]);
  });
});

test.describe('Abnahme TF: Lernen aus Einheiten', () => {
  async function einheit(page, { sets = 3, warmFill = false } = {}) {
    await beginSession(page);
    const f = await readFocus(page);
    const idx = f.sets.map((s, i) => [s.tag, i]);
    for (const [t, i] of idx) { if (t === 'W') { if (warmFill) await fillSet(page, i, 10, 10); } else await fillSet(page, i, 15, 12); }
    await finishSession(page);
  }
  test('TF-3: Aufwärmzeile da, aber nicht ausgefüllt: e.wz wird gespeichert, kein „ohne Aufwärmsätze“', async ({ page }) => {
    test.setTimeout(120000);
    const plan = mkPlan([NAME], {});                                                       /* Katalog: 1 Aufwärmsatz, 3 Arbeitssätze */
    const ss = mkSessions(plan);
    ss.forEach((s) => { s.ex[0].sets = s.ex[0].sets.filter((z) => z.tag !== 'W'); });   /* Historie ohne Aufwärmsätze (alte Einheiten ohne wz) */
    const errors = await startTl(page, { plan, sessions: ss });
    await einheit(page);
    const saved = (await dbSessions(page))[0];
    expect(saved.ex[0].wz).toBe(1);
    expect(saved.ex[0].sets.some((z) => z.tag === 'W')).toBe(false);                       /* leere Zeile wurde entfernt, die Zahl blieb */
    expect(await tl(page).locator('.toast').count()).toBe(0);
    expect((await dbPlan(page)).catalog[NAME].warm).toBe(1);
    expect((await dbPlan(page)).lernLog || []).toHaveLength(0);
    expect(errors).toEqual([]);
  });
  test('TF-4: „Rückgängig“ legt den Wert in lernNein ab; Plankarte zeigt ihn mit „Wieder erlauben“; Handänderung hebt die Sperre auf', async ({ page }) => {
    test.setTimeout(120000);
    const plan = mkPlan([NAME], { [NAME]: { sets: 2 } });
    const errors = await startTl(page, { plan, sessions: mkSessions(plan) });                /* Historie: 3 Arbeitssätze */
    await beginSession(page);
    await tl(page).locator('[data-addset]').click();
    const f = await readFocus(page);
    for (const [i] of f.sets.map((s, i) => [i, s.tag]).filter(([, t]) => t !== 'W')) await fillSet(page, i, 15, 12);
    await finishSession(page);
    await expect(tl(page).locator('.toast')).toContainText('3 Arbeitssätze');
    await tl(page).locator('[data-undo]').click(); await page.waitForTimeout(1800);
    let p = await dbPlan(page);
    expect(p.catalog[NAME].sets).toBe(2);
    expect(p.lernNein).toHaveLength(1);
    expect(p.lernNein[0]).toMatchObject({ uebung: NAME, feld: 'sets', wert: 3 });
    expect(p.lernNein.length).toBeLessThanOrEqual(50);
    /* Plankarte */
    await page.evaluate(() => BL.nav.go('training', { sub: 'plan' }));
    await page.waitForTimeout(800);
    await tl(page).locator('[data-pd="lern"] summary').click();
    await expect(tl(page).locator('#lernc')).toContainText('Abgelehnt');
    await expect(tl(page).locator('#lernc')).toContainText(`${NAME}: Sätze 3`);
    /* Handänderung der Satzzahl hebt die Sperre auf */
    await tl(page).locator(`[data-catopen="${NAME}"]`).click();
    await tl(page).locator(`[data-cat="${NAME}|sets"]`).fill('4');
    await page.waitForTimeout(1800);
    p = await dbPlan(page);
    expect(p.catalog[NAME].sets).toBe(4);
    expect(p.lernNein).toBeUndefined();
    expect(errors).toEqual([]);
  });
  test('TF-4: „Wieder erlauben“ entfernt die Sperre', async ({ page }) => {
    test.setTimeout(60000);
    const plan = mkPlan([NAME], {}, { lernNein: [{ t: 5, uebung: NAME, feld: 'sets', wert: 3 }, { t: 6, uebung: NAME, feld: 'warm', wert: 0 }] });
    const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
    await page.evaluate(() => BL.nav.go('training', { sub: 'plan' }));
    await page.waitForTimeout(800);
    await tl(page).locator('[data-pd="lern"] summary').click();
    await expect(tl(page).locator('[data-lernfrei]')).toHaveCount(2);
    await tl(page).locator('[data-lernfrei="0"]').click();
    await page.waitForTimeout(1800);
    expect((await dbPlan(page)).lernNein).toEqual([{ t: 6, uebung: NAME, feld: 'warm', wert: 0 }]);
    expect(errors).toEqual([]);
  });
});

test.describe('Abnahme TF: Paare, Werkzeug, Oberfläche', () => {
  const P1 = 'Pulldown breit', R1 = 'Rudern vertikal eng', BR = 'Brustmaschine eng';
  test('TF-7: Plan-Paar mit dem später stehenden Eintrag zuerst: wie vor TF steht vorn, was im Plan früher steht; gelernt getauscht gilt die gelernte Reihenfolge', async ({ page }) => {
    test.setTimeout(120000);
    const plan = mkPlan([P1, R1, BR], {}, { supersets: [[BR, P1]] });                    /* Blöcke Rücken (Pulldown, Rudern), Brust */
    const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
    await beginSession(page);
    expect((await segs(page)).map((x) => x.n)).toEqual([P1, BR, R1]);
    expect((await readFocus(page)).sstag).toBe(`Superset A mit ${BR}`);
    /* gelernt getauscht (supersetsOrd) */
    const plan2 = mkPlan([P1, R1, BR], {}, { supersets: [[BR, P1]], supersetsOrd: [[BR, P1]] });
    await startTl(page, { plan: plan2, sessions: mkSessions(plan2) });
    await beginSession(page);
    expect((await segs(page)).map((x) => x.n)).toEqual([BR, P1, R1]);
    expect(errors).toEqual([]);
  });
  test('TF-8: get_training schreibt einen Drop ohne Gewicht als „Drop ohne Gewicht × 8“', async ({ page }) => {
    test.setTimeout(60000);
    const plan = mkPlan(['Rückenstrecker'], {});
    const ss = mkSessions(plan);
    ss[ss.length - 1].ex[0].sets[0].drops = [{ kg: 0, reps: 8 }];
    const errors = await startTl(page, { plan, sessions: ss });
    const out = await page.evaluate(async () => JSON.stringify(await BL.tools.list().find((x) => x.name === 'get_training').execute({})));
    expect(out).toContain('Drop ohne Gewicht × 8');
    expect(out).not.toContain('0x8');
    expect(errors).toEqual([]);
  });
  test('TF-10a/d: kein „Vorziehen“ am Partner der aktuellen Übung; Kennzeichen „vorgezogen“ in der Leiste mindestens 16 px', async ({ page }) => {
    test.setTimeout(120000);
    const A = 'Bizeps Curl Kabel', B = 'Trizeps Pushdown Seil', C = 'Facepull', D = 'Beinpresse';
    const plan = mkPlan([A, B, C, D], {}, { supersets: [[A, B]] });
    const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
    await beginSession(page);
    const names = (await segs(page)).map((x) => x.n);
    const iA = names.indexOf(A), iB = names.indexOf(B);
    await jumpTo(page, iA);
    await rootEval(page, (r) => { const b = r.querySelector('[data-mode]'); if (!/Alle Übungen/.test(b.textContent)) return; b.click(); });
    await page.waitForTimeout(200);
    await expect(tl(page).locator('.lrw').first()).toBeVisible();
    expect(await tl(page).locator(`[data-pull="${iB}"]`).count()).toBe(0);                   /* Partner der aktuellen Übung: Knopf täte nichts */
    expect(await tl(page).locator('[data-pull]').count()).toBeGreaterThan(0);
    /* eine andere Übung vorziehen: Kennzeichen in der Leiste */
    const other = names.findIndex((n, i) => i > iB);
    await tl(page).locator(`[data-pull="${other}"]`).click();
    await page.waitForTimeout(200);
    const box = await tl(page).locator('.segs button.vor .vorico').first().boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(16); expect(box.height).toBeGreaterThanOrEqual(16);
    expect(errors).toEqual([]);
  });
  test('TF-10b/c: Haken der Plankarte nicht abgeschnitten, Abstand zum Text; „keine“ statt „keiner“ (de und en)', async ({ page }) => {
    test.setTimeout(120000);
    const lernLog = [{ t: 1, uebung: NAME, feld: 'warm', alt: 1, neu: 0 }, { t: 2, uebung: NAME, feld: 'drop', alt: '1/alle', neu: '0' }];
    const plan = mkPlan([NAME], {}, { lernLog });
    const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
    await page.evaluate(() => BL.nav.go('training', { sub: 'plan' }));
    await page.waitForTimeout(800);
    await tl(page).locator('[data-pd="lern"] summary').click();
    await expect(tl(page).locator('#lernc')).toContainText('Aufwärmsätze 1 → keine');
    await expect(tl(page).locator('#lernc')).toContainText('Drops 1 je Satz → keine');
    await expect(tl(page).locator('#lernc')).not.toContainText('keiner');
    const g = await page.evaluate(() => { const c = BL.nav.root('tl').getElementById('lernc'), i = c.querySelector('input').getBoundingClientRect(), sp = c.querySelector('.cb span').getBoundingClientRect(), cr = c.getBoundingClientRect(), cx = (i.left + i.right) / 2; return { visLeft: cx - 11 - cr.left, gap: sp.left - (cx + 11) }; });
    expect(g.visLeft).toBeGreaterThanOrEqual(0);
    expect(g.gap).toBeGreaterThanOrEqual(8);
    expect(errors).toEqual([]);
  });
});
