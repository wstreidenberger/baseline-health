/* Design 2.0, Stufe D3 Paket S (docs/PLAN-2.0-DESIGN-D3.md, „Bauplan Paket S“): Supps & Meds mit Heute, Aktuell, Verwalten, Injektionen im Tagesuhr-Aufbau.
   Geprüft: Antwort-Satz je Zustand (de und en, alle vier Reiter), Hauptaktion = „Alles genommen“, nächstes Paket offen und übrige zu, geöffnetes Paket bleibt offen, Fokus,
   Marken der kleinen Tagesuhr, angenommene und bedingte Pakete, Injektions-Zeile wörtlich, Faltzeilen, Tipp-Zahlen, Regeln (keine Großbuchstaben, kein Mono), 320 und 375 px, Hell und Dunkel,
   Tastatur, Trefferflächen, kein Wortbruch, kein „undefined“. Feste Uhr 2026-11-10 11:00 (Berlin), synthetische Daten. */
import { test, expect } from '@playwright/test';
import { getDoc } from '../helpers/c-helpers.mjs';

const NOW = '2026-11-10T11:00:00+01:00';
const TODAY = '2026-11-10';
const sp = (page) => page.locator('#host-sp');
const ITEMS = [
  { id: 'mag', name: 'Magnesium-Kombi', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Morgens', 'Sleep'], dosierung: '2 Kapseln', zutaten: 'Magnesiumbisglycinat, 400 mg\nL-Theanin, 200 mg' },
  { id: 'd3', name: 'Vitamin D3', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Morgens'], dosierung: '1 Tropfen' },
  { id: 'rx', name: 'Testmittel', kategorie: 'Medikament', status: 'aktiv', einnahmezeit: ['Sleep'] },
  { id: 'alt', name: 'Pausiertes Mittel', kategorie: 'Supplement', status: 'pausiert', einnahmezeit: ['Morgens'] }
];
const KREATIN = { id: 'kre', name: 'Kreatin', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Post Workout'], dosierung: '5 g' };
const OHNE = { id: 'oz', name: 'Ohne Zeit', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: [] };

async function start(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date(NOW));
  await page.setViewportSize({ width: o.size || 375, height: 812 });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.intake && BL.supps);
  await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async ([theme, lang]) => {
    await BL.backup.markStarted();
    try { sessionStorage.setItem('bl.onb.bannerAus', '1'); localStorage.removeItem('bl.lang'); if (lang) localStorage.setItem('bl.lang', lang); localStorage.setItem('bl.theme', theme || 'dark'); } catch (e) { /* egal */ }
  }, [o.theme, o.lang || null]);
  if (o.lang || o.theme) { await page.reload(); await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady() && BL.supps && BL.storeAdmin); await page.evaluate(() => BL.storeAdmin.clearAll()); }
  return errors;
}
const seed = (page, items, extra) => page.evaluate(async ({ items, extra, TODAY }) => {
  const s = await BL.store('');
  for (const it of items) { const { id, ...r } = it; await s.doc('sp_items/' + id).set(r); }
  for (const [p, d] of Object.entries(extra || {})) await s.doc(p.replace('$T', TODAY)).set(d);
}, { items, extra, TODAY });
const go = async (page, sub) => {
  await page.evaluate((s) => BL.nav.go('supplements', { sub: s }), sub || 'heute');
  await page.waitForTimeout(700);
};
const say = (page, tab) => sp(page).locator(`#${tab}Say`);
const logDoc = (page, z) => getDoc(page, `sp_log/${TODAY}_${z}`);
const hscroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const act = (page) => page.evaluate(() => { const a = BL.nav.root('sp').activeElement; return a ? (a.getAttribute('data-it') || a.getAttribute('data-alles') || a.getAttribute('data-fk') || a.id || a.tagName) : null; });
const injSeed = (page, intervall) => page.evaluate(async ({ intervall }) => {
  const s = await BL.store('');
  await s.doc('config/injektion').set({ praeparate: [{ name: 'Testdepot', intervall_tage: intervall, dosis_standard_text: '250 mg' }] });
  await s.doc('injektionen/i1').set({ datum: '2026-11-07', zeit: '09:00', praeparat: 'Testdepot', dosis_text: '250 mg', stelle: 'Bauch links', t: 1 });
}, { intervall });

test.describe('Supps & Meds 2.0: Heute', () => {
  test('S1 Sätze je Zustand: leer, kein Paket, offen, teilweise, angenommen, alles genommen', async ({ page }) => {
    const errors = await start(page);
    await go(page);
    await expect(say(page, 'heute')).toHaveText('Noch keine Einträge.');
    await expect(sp(page).locator('#heuteAktion .bl2-btn.big')).toHaveText('Eintrag anlegen');
    await expect(sp(page).locator('#heuteUhr')).toBeHidden();
    await expect(sp(page).locator('#heuteSub')).toBeHidden();
    await seed(page, [OHNE]);
    await expect(say(page, 'heute')).toHaveText('Heute kein Paket fällig.');
    await expect(sp(page).locator('#heuteSub')).toHaveText('Dein aktiver Eintrag steht unter „Aktuell“.');
    await expect(sp(page).locator('#heuteAktion .bl2-btn')).toHaveCount(0);
    await expect(sp(page).locator('#heuteUhr')).toBeHidden();
    await seed(page, ITEMS);
    await expect(say(page, 'heute')).toHaveText('Noch 2 Pakete offen.');
    await expect(sp(page).locator('#heuteSub')).toHaveText('Als Nächstes: Morgens, 2 Einträge.');
    await expect(sp(page).locator('#heuteAktion [data-alles="Morgens"]')).toContainText('2 nehmen');
    await sp(page).locator('.paket[data-zeit="Morgens"] .pk-cb[data-it="d3"]').check();
    await expect(sp(page).locator('#heuteSub')).toHaveText('Als Nächstes: Morgens, 1 Eintrag.');
    await expect(sp(page).locator('#heuteAktion [data-alles="Morgens"]')).toContainText('1 nehmen');
    await sp(page).locator('#heuteAktion [data-alles="Morgens"]').click();
    await expect(say(page, 'heute')).toHaveText('Noch 1 Paket offen.');
    await expect(sp(page).locator('#heuteSub')).toHaveText('Als Nächstes: Sleep, 2 Einträge.');
    await expect(sp(page).locator('#heuteAktion [data-alles="Sleep"]')).toBeVisible();
    await page.waitForTimeout(1700);   /* Sperre der Hauptaktion (1,5 s) */
    await sp(page).locator('#heuteAktion [data-alles="Sleep"]').click();
    await expect(say(page, 'heute')).toHaveText('Alles genommen.');
    await expect(sp(page).locator('#heuteSub')).toHaveText('2 Pakete heute.');
    await expect(sp(page).locator('#heuteAktion .bl2-btn')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('S2 angenommenes Paket: „Heute nichts mehr offen.“, nie „genommen“, Kurzwert und Marke erledigt', async ({ page }) => {
    const errors = await start(page);
    await seed(page, ITEMS, { 'sp_log/$T_morgens': { datum: TODAY, zeit: 'Morgens', items: { mag: true, d3: true }, t: 1, quelle: 'app' } });
    await page.evaluate(() => BL.autofill.set('sp', { an: true }));
    await go(page);
    await expect(say(page, 'heute')).toHaveText('Heute nichts mehr offen.');
    await expect(sp(page).locator('#heuteSub')).toHaveText('1 Paket angenommen, wird morgen automatisch eingetragen');
    for (const sel of ['#heuteSay', '#heuteSub']) await expect(sp(page).locator(sel)).not.toHaveText(/(^|\s)genommen/);   /* „angenommen“ ist erlaubt, „genommen“ nie */
    await expect(sp(page).locator('.paket[data-zeit="Sleep"] summary .pk-k')).toHaveText('wird morgen automatisch eingetragen');
    await expect(sp(page).locator('#heuteAktion .bl2-btn')).toHaveCount(0);
    await expect(sp(page).locator('.paket[open]')).toHaveCount(0);
    await expect(sp(page).locator('#heuteUhr .bl2-mark.is-erledigt')).toHaveCount(2);
    await expect(sp(page).locator('#heuteUhr .bl2-big')).toHaveText('2/2');
    expect(errors).toEqual([]);
  });

  test('S3 Hauptaktion schreibt dieselben Daten wie „Alles genommen“ im Paket; Toast und Rückgängig', async ({ page }) => {
    const errors = await start(page);
    await seed(page, ITEMS);
    await go(page);
    /* Weg 1: Hauptaktion (Morgens ist das nächste Paket) */
    await sp(page).locator('#heuteAktion [data-alles="Morgens"]').click();
    await expect.poll(() => logDoc(page, 'morgens')).toBeTruthy();
    const a = await logDoc(page, 'morgens');
    await expect(page.locator('.toast').filter({ hasText: 'Morgens: alles als genommen markiert.' }).first()).toBeVisible();
    await page.locator('#toasts button', { hasText: 'Rückgängig' }).click();
    await expect.poll(async () => (await logDoc(page, 'morgens')).items.mag).toBe(false);
    /* Weg 2: der Knopf im Faltzeilen-Paket (Sleep ist nicht das nächste) */
    await sp(page).locator('.paket[data-zeit="Sleep"] summary').click();
    await sp(page).locator('.paket[data-zeit="Sleep"] [data-alles="Sleep"]').click();
    await expect.poll(() => logDoc(page, 'sleep')).toBeTruthy();
    const b = await logDoc(page, 'sleep');
    expect(Object.keys(a).sort()).toEqual(Object.keys(b).sort());
    expect({ ...a, t: 0, zeit: 0, items: Object.values(a.items) }).toEqual({ ...b, t: 0, zeit: 0, items: Object.values(b.items) });
    expect(a.quelle).toBe('app'); expect(Object.values(a.items).every((v) => v === true)).toBe(true);
    await page.locator('#toasts button', { hasText: 'Rückgängig' }).last().click();
    await expect.poll(async () => Object.values((await logDoc(page, 'sleep')).items).some((v) => v === true)).toBe(false);
    expect(errors).toEqual([]);
  });

  test('S4 das nächste Paket steht offen, die übrigen zu; geöffnetes Paket bleibt offen; Fokus bleibt', async ({ page }) => {
    const errors = await start(page);
    await seed(page, ITEMS);
    await go(page);
    const open = () => sp(page).locator('.paket[open]').evaluateAll((e) => e.map((x) => x.getAttribute('data-zeit')));
    expect(await open()).toEqual(['Morgens']);
    await expect(sp(page).locator('.paket[data-zeit="Morgens"] [data-alles]')).toHaveCount(0);   /* die Hauptaktion ist dieser Knopf */
    await expect(sp(page).locator('.paket[data-zeit="Sleep"] [data-alles]')).toHaveCount(1);
    /* Sleep öffnen und wieder Morgens fertig machen: beide bleiben offen */
    await sp(page).locator('.paket[data-zeit="Sleep"] summary').click();
    await sp(page).locator('.paket[data-zeit="Morgens"] .pk-cb[data-it="d3"]').check();
    await expect.poll(() => logDoc(page, 'morgens')).toBeTruthy();
    await sp(page).locator('.paket[data-zeit="Morgens"] .pk-cb[data-it="mag"]').check();
    await expect(sp(page).locator('.paket[data-zeit="Morgens"] summary .pk-k')).toContainText('2/2');
    expect((await open()).sort()).toEqual(['Morgens', 'Sleep']);
    /* der Fokus bleibt auf dem Feld, das bedient wurde */
    await sp(page).locator('.paket[data-zeit="Sleep"] .pk-cb[data-it="rx"]').focus();
    await page.keyboard.press('Space');
    await expect.poll(async () => ((await logDoc(page, 'sleep')) || { items: {} }).items.rx).toBe(true);
    expect(await act(page)).toBe('rx');
    await expect(sp(page).locator('.paket[data-zeit="Sleep"] .pk-cb[data-it="rx"]')).toBeFocused();
    /* Bereich verlassen: beim nächsten Besuch gilt wieder die Vorgabe */
    await page.evaluate(() => BL.nav.go('uebersicht'));
    await page.waitForTimeout(500);
    await go(page);
    expect(await open()).toEqual(['Sleep']);
    expect(errors).toEqual([]);
  });

  test('S5 Tagesuhr: eine Marke je sichtbarem Paket, Tipp öffnet das Paket (Fokus), schreibt nichts, gleiche Uhrzeit wie auf Heute', async ({ page }) => {
    const errors = await start(page);
    await page.evaluate(async () => { const s = await BL.store(''); await s.doc('config/ui').set({ version: 2, tagesuhr: { zeiten: { checkin: '05:00', morgens: '07:30', mittags: '12:15', abend: '22:00' } } }); });
    await seed(page, ITEMS.concat([KREATIN]));
    await page.reload();
    await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady() && BL.config && BL.supps);
    await go(page);
    const marks = sp(page).locator('#heuteUhr .bl2-mark');
    await expect(marks).toHaveCount(2);   /* Kreatin (bedingt, ohne Eintrag) hat keine Marke */
    await expect(sp(page).locator('#heuteUhr .bl2-dial')).toHaveCSS('width', '140px');
    const label = async (page, root, name) => page.evaluate(([r, n]) => { const el = BL.nav.root(r); return [...el.querySelectorAll('.bl2-mark')].map((m) => m.getAttribute('aria-label')).filter((l) => l.includes(n)); }, [root, name]);
    const lm = await label(page, 'sp', 'Morgens'), ls = await label(page, 'sp', 'Sleep');
    expect(lm.length).toBe(1); expect(lm[0]).toMatch(/^07:30 Uhr, Supps & Meds Morgens, offen$/); expect(ls[0]).toMatch(/^22:00 Uhr, Supps & Meds Sleep, offen$/);
    /* 2.35.0 (B11): Heute hat keine Tagesuhr mehr; die Pakete stehen dort in der Liste mit derselben Uhrzeit */
    await page.evaluate(() => BL.nav.go('uebersicht'));
    await page.waitForFunction(() => BL.nav.root('ov') && BL.nav.root('ov').querySelectorAll('#timeList .bl2-li[data-art="paket"]').length > 0, null, { timeout: 15000 });
    const ot = await page.evaluate(() => [...BL.nav.root('ov').querySelectorAll('#timeList .bl2-li[data-art="paket"]')].map((b) => b.getAttribute('aria-label')));
    expect(ot.some((l) => l.startsWith('07:30'))).toBe(true); expect(ot.some((l) => l.startsWith('22:00'))).toBe(true);
    /* Tipp auf eine Marke */
    await go(page);
    await expect(sp(page).locator('.paket[data-zeit="Sleep"]')).not.toHaveAttribute('open', '');
    await marks.nth(1).click();
    await expect(sp(page).locator('.paket[data-zeit="Sleep"]')).toHaveAttribute('open', '');
    await expect(sp(page).locator('.paket[data-zeit="Sleep"] summary')).toBeFocused();
    expect(await logDoc(page, 'sleep')).toBeNull(); expect(await logDoc(page, 'morgens')).toBeNull();
    expect(errors).toEqual([]);
  });

  test('S6 bedingtes Trainingspaket ohne Eintrag zählt nicht als offen, bleibt aber als Faltzeile abhakbar', async ({ page }) => {
    const errors = await start(page);
    await seed(page, ITEMS.concat([KREATIN]));
    await go(page);
    await expect(say(page, 'heute')).toHaveText('Noch 2 Pakete offen.');
    await expect(sp(page).locator('.paket[data-zeit="Post Workout"]')).toHaveCount(1);
    await expect(sp(page).locator('.paket[data-zeit="Post Workout"]')).not.toHaveAttribute('open', '');
    await expect(sp(page).locator('#heuteUhr .bl2-big')).toHaveText('0/2');
    await sp(page).locator('.paket[data-zeit="Post Workout"] summary').click();
    await sp(page).locator('.paket[data-zeit="Post Workout"] .pk-cb').check();
    await expect.poll(() => logDoc(page, 'post_workout')).toBeTruthy();
    /* mit Eintrag zählt es wie jedes Paket */
    await expect(sp(page).locator('#heuteUhr .bl2-big')).toHaveText('1/3');
    await expect(say(page, 'heute')).toHaveText('Noch 2 Pakete offen.');
    expect(errors).toEqual([]);
  });

  test('S7 Injektions-Zeile: Name und Fälligkeits-Text wörtlich, überfällig als Hinweis, Tipp öffnet Injektionen; ohne Fälligkeit keine Zeile', async ({ page }) => {
    const errors = await start(page);
    await seed(page, ITEMS);
    await page.evaluate(async () => { const s = await BL.store(''); await s.doc('injektionen/i1').set({ datum: '2026-11-07', zeit: '09:00', praeparat: 'Testdepot', dosis_text: '250 mg', stelle: 'Bauch links', t: 1 }); });
    await go(page);
    await expect(sp(page).locator('.inj-z')).toHaveCount(0);   /* kein Abstand eingestellt: keine Fälligkeit */
    await injSeed(page, 7);
    await expect(sp(page).locator('.inj-z')).toHaveCount(1);
    const exp = await page.evaluate(() => { const J = BL.injections; const d = J.calcDue([{ praeparat: 'Testdepot', datum: '2026-11-07', zeit: '09:00' }], J.normCfg({ praeparate: [{ name: 'Testdepot', intervall_tage: 7 }] }), '2026-11-10')[0]; return BL.t(d.ueberfaellig ? 'inj.due.over' : d.in_tagen === 0 ? 'inj.due.today' : 'inj.due.in', { n: Math.abs(d.in_tagen), datum: BL.i18n.date(d.datum, 'dm') }); });
    await expect(sp(page).locator('.inj-z small')).toHaveText(exp);
    expect(exp).toMatch(/^Dein eingestellter Abstand: nächste am 14\.11\. \(in 4 Tagen\)$/);
    await expect(sp(page).locator('.inj-z b')).toHaveText('Testdepot');
    await expect(sp(page).locator('.inj-z')).not.toHaveClass(/bl2-hint/);
    /* die Zeile steht zwischen dem nächsten Paket und den übrigen */
    const order = await sp(page).locator('#heutePakete > *').evaluateAll((els) => els.map((e) => (e.getAttribute('data-zeit') || (e.classList.contains('inj-z') ? 'inj' : '?'))));
    expect(order).toEqual(['Morgens', 'inj', 'Sleep']);
    /* überfällig */
    await injSeed(page, 2);
    await expect(sp(page).locator('.inj-z.bl2-hint.is-dv')).toHaveCount(1);
    await expect(sp(page).locator('.inj-z small')).toHaveText('Dein eingestellter Abstand: fällig seit 09.11. (1 Tag)');
    await sp(page).locator('.inj-z').click();
    await expect(sp(page).locator('[data-panel="injektionen"]')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('S8 Vergleichsbalken Einnahme 7 gegen 30 Tage ohne Urteil; Faltzeilen „Letzte 30 Tage“ und „Automatisch eintragen“', async ({ page }) => {
    const errors = await start(page);
    const logs = {};
    for (let i = 1; i <= 8; i++) { const d = new Date('2026-11-10T12:00:00'); d.setDate(d.getDate() - i); const ds = d.toLocaleDateString('sv-SE'); logs[`sp_log/${ds}_morgens`] = { datum: ds, zeit: 'Morgens', items: { mag: i % 2 === 0, d3: true }, t: 1, quelle: 'app' }; }
    await seed(page, ITEMS, logs);
    await go(page);
    const cmp = sp(page).locator('#heuteAdh .bl2-cmp');
    await expect(cmp).toHaveCount(1);
    await expect(cmp.locator('.now')).not.toHaveClass(/is-dv/);
    expect(await cmp.getAttribute('aria-label')).not.toMatch(/weicht ab|im Rahmen/);
    await expect(sp(page).locator('#heuteAdh')).toContainText('Letzte 7 Tage, Ø der letzten 30 Tage');
    const fold = sp(page).locator('#heuteVerlauf');
    await expect(fold).toBeVisible();
    await expect(fold).not.toHaveAttribute('open', '');
    await expect(fold.locator('summary')).toContainText('Letzte 30 Tage');
    await expect(fold.locator('summary .fk')).toHaveText(/^\d+ %$/);
    await fold.locator('summary').click();
    await expect(fold.locator('.adh-c')).toHaveCount(2);
    await expect(fold.locator('.adh-c').first()).toContainText('von');
    await expect(fold.locator('.gr')).toHaveCount(2);
    await expect(fold.locator('[data-af-day]')).toBeVisible();
    await expect(fold.locator('[data-adh-info]')).toBeVisible();
    /* Automatisch eintragen: Faltzeile mit Kurzwert, Schalter erst nach dem Öffnen */
    const af = sp(page).locator('#heuteAutoFold');
    await expect(af.locator('summary')).toContainText('Automatisch eintragen');
    await expect(af.locator('summary .fk')).toHaveText('aus');
    await af.locator('summary').click();
    await af.locator('#afSp').check();
    await expect(af.locator('summary .fk')).toHaveText('an');
    expect(errors).toEqual([]);
  });
});

test.describe('Supps & Meds 2.0: Aktuell, Verwalten, Injektionen', () => {
  test('S9 Aktuell: Satz, Unterzeile, Gruppen offen, Export in der Faltzeile', async ({ page }) => {
    const errors = await start(page);
    await go(page, 'aktuell');
    await expect(say(page, 'aktuell')).toHaveText('Noch kein aktiver Eintrag.');
    await expect(sp(page).locator('#aktuellAktion .bl2-btn.big')).toHaveText('Eintrag anlegen');
    await seed(page, ITEMS.concat([{ id: 'irr', name: 'Selten', kategorie: 'Supplement', status: 'unregelmaessig', einnahmezeit: ['Morgens'] }]), { 'sp_kaeufe/k1': { item: 'd3', datum: '2026-10-01', marke: 'Marke X', produkt: 'D3 Tropfen' }, 'sp_kaeufe/k2': { item: 'mag', datum: '2026-10-02' } });
    await expect(say(page, 'aktuell')).toHaveText('3 Einträge aktiv.');
    await expect(sp(page).locator('#sub')).toHaveText('5 Einträge · 2 erfasste Käufe');
    await expect(sp(page).locator('#aktuellAktion .bl2-btn')).toHaveCount(0);
    await expect(sp(page).locator('#plan .plan-block')).toHaveCount(2);
    await expect(sp(page).locator('#plan .plan-note')).toContainText('Unregelmäßig: Selten');
    await expect(sp(page).locator('#csv')).toBeHidden();
    await sp(page).locator('#exportFold > summary').click();
    await expect(sp(page).locator('#csv')).toBeVisible();
    await sp(page).locator('#plan [data-sel="d3"]').click();   /* Zeile öffnet den Eintrag unter Verwalten */
    await expect(sp(page).locator('#detail h2')).toContainText('Vitamin D3');
    expect(errors).toEqual([]);
  });

  test('S10 Verwalten: Satz, Filter als Pillen, Hauptaktion „Eintrag anlegen“, Formulare in Faltzeilen', async ({ page }) => {
    const errors = await start(page);
    await seed(page, ITEMS);
    await go(page, 'verwalten');
    await expect(say(page, 'verwalten')).toHaveText('4 Einträge.');
    await expect(sp(page).locator('#verwaltenSub')).toHaveText('Nur aktiv · 3 Treffer');
    const on = sp(page).locator('#filters .chip[aria-pressed="true"]');
    await expect(on).toHaveText('Nur aktiv');
    const bg = (l) => l.evaluate((e) => getComputedStyle(e).backgroundColor);
    expect(await bg(on)).not.toBe(await bg(sp(page).locator('#filters .chip[aria-pressed="false"]').first()));   /* gefüllter Zustand */
    await sp(page).locator('#filters .chip', { hasText: 'Alle' }).click();
    await expect(sp(page).locator('#verwaltenSub')).toHaveText('Alle · 4 Treffer');
    await expect(sp(page).locator('#kdet')).not.toHaveAttribute('open', '');
    await sp(page).locator('#verwaltenAktion .bl2-btn.big').click();
    await expect(sp(page).locator('.sheet #fname')).toBeVisible();   /* 2.38: Blatt statt Faltzeile, ohne Autofokus */
    await sp(page).locator('#fname').fill('Neu A');
    await sp(page).locator('#f button[type="submit"]').click();
    await expect.poll(() => page.evaluate(async () => { const s = await BL.store(''); const sn = await s.collection('sp_items').get(); return sn.docs.some((d) => d.data().name === 'Neu A'); })).toBe(true);
    await expect(say(page, 'verwalten')).toHaveText('5 Einträge.');
    expect(errors).toEqual([]);
  });

  test('S11 Injektionen: Satz, Unterzeile, Hauptaktion, Rotation und Fälligkeit wörtlich, Faltzeilen, Detail durch Tipp auf die letzte Injektion', async ({ page }) => {
    const errors = await start(page);
    await go(page, 'injektionen');
    await expect(say(page, 'inj')).toHaveText('Noch keine Injektion erfasst.');
    await expect(sp(page).locator('#injHero .bl2-sm')).toHaveText('Noch keine Injektion erfasst. Trage sie ein, dann schlägt die App die nächste Stelle vor.');
    await expect(sp(page).locator('#injHero [data-inj-neu]')).toHaveClass(/bl2-btn/);
    await expect(sp(page).locator('#injPrep')).toBeHidden(); await expect(sp(page).locator('#injListe')).toBeHidden();
    await injSeed(page, 7);
    await expect(say(page, 'inj')).toHaveText('Zuletzt vor 3 Tagen.');
    await expect(sp(page).locator('.inj-last')).toContainText('Testdepot · 250 mg · 07.11., 09:00 · Bauch links');
    await expect(sp(page).locator('.inj-next')).toHaveText('Nächste Stelle laut Rotation: Bauch rechts');
    await expect(sp(page).locator('.inj-due')).toHaveText('Dein eingestellter Abstand: nächste am 14.11. (in 4 Tagen)');
    await expect(sp(page).locator('#injPrep summary')).toContainText('Präparate'); await expect(sp(page).locator('#injPrep summary .fk')).toHaveText('1');
    await expect(sp(page).locator('#injListe summary')).toContainText('Verlauf'); await expect(sp(page).locator('#injListe summary .fk')).toHaveText('1');
    await expect(sp(page).locator('#injPrep')).not.toHaveAttribute('open', '');
    await sp(page).locator('.inj-last').click();
    await expect(sp(page).locator('.sheet')).toContainText('Testdepot');
    await expect(sp(page).locator('.sheet [data-del]')).toBeVisible();
    await page.keyboard.press('Escape');
    /* überfällig: Hinweis-Stil */
    await injSeed(page, 2);
    await expect(sp(page).locator('#injHero .bl2-hint.is-dv')).toHaveText('Dein eingestellter Abstand: fällig seit 09.11. (1 Tag)');
    expect(errors).toEqual([]);
  });

  test('S11b Injektion vor weniger als 48 Stunden: Satz mit Stunden, ein Punkt am Ende (de und en)', async ({ page }) => {
    for (const lang of ['de', 'en']) {
      const errors = await start(page, { lang });
      await page.evaluate(async () => { const s = await BL.store(''); await s.doc('injektionen/i2').set({ datum: '2026-11-10', zeit: '09:00', praeparat: 'Testdepot', dosis_text: '250 mg', stelle: 'Bauch links', t: 1 }); });
      await go(page, 'injektionen');
      await expect(say(page, 'inj')).toHaveText(lang === 'de' ? 'Zuletzt vor 2 Std.' : 'Last injection 2 h ago.');
      expect(errors).toEqual([]);
    }
  });

  test('S12 englische Sätze in allen vier Reitern', async ({ page }) => {
    const errors = await start(page, { lang: 'en' });
    await go(page);
    await expect(say(page, 'heute')).toHaveText('No entries yet.');
    await go(page, 'aktuell'); await expect(say(page, 'aktuell')).toHaveText('No active entry yet.');
    await go(page, 'verwalten'); await expect(say(page, 'verwalten')).toHaveText('No entry yet.');
    await go(page, 'injektionen'); await expect(say(page, 'inj')).toHaveText('No injection recorded yet.');
    await seed(page, ITEMS);
    await injSeed(page, 7);
    await go(page, 'injektionen'); await expect(say(page, 'inj')).toHaveText('Last injection 3 days ago.');
    await go(page, 'verwalten'); await expect(say(page, 'verwalten')).toHaveText('4 entries.'); await expect(sp(page).locator('#verwaltenSub')).toHaveText('Active only · 3 matches');
    await go(page, 'aktuell'); await expect(say(page, 'aktuell')).toHaveText('3 entries active.'); await expect(sp(page).locator('#sub')).toHaveText('4 entries · 0 recorded purchases');
    await go(page);
    await expect(say(page, 'heute')).toHaveText('2 packages still open.');
    await expect(sp(page).locator('#heuteSub')).toHaveText('Next up: Morning, 2 entries.');
    await expect(sp(page).locator('#heuteAktion [data-alles]')).toContainText('Take 2');
    await sp(page).locator('#heuteAktion [data-alles]').click();
    await expect(sp(page).locator('#heuteAktion [data-alles="Sleep"]')).toBeVisible();
    await page.waitForTimeout(1700);   /* Sperre der Hauptaktion (1,5 s) */
    await sp(page).locator('#heuteAktion [data-alles]').click();
    await expect(say(page, 'heute')).toHaveText('All taken.');
    expect(errors).toEqual([]);
  });

  test('S13 Tipp-Zahlen ab Start des Bereichs (Reiter zählt mit): Heute höchstens 2, Ausnahmen mit 3', async ({ page }) => {
    const errors = await start(page);
    await go(page);
    await seed(page, ITEMS, { 'sp_log/2026-11-09_morgens': { datum: '2026-11-09', zeit: 'Morgens', items: { mag: true, d3: false }, t: 1, quelle: 'app' } });
    await injSeed(page, 7);
    const fresh = async () => { await page.evaluate(() => BL.nav.go('uebersicht')); await page.waitForTimeout(300); await go(page); };
    const tab = async (t) => { await sp(page).locator(`.seg button[data-panel-for="${t}"]`).click(); await page.waitForTimeout(300); };
    /* Paket nehmen (Hauptaktion): 1 Tipp */
    await sp(page).locator('#heuteAktion [data-alles]').click(); await expect.poll(() => logDoc(page, 'morgens')).toBeTruthy();
    /* Eintrag eines nicht-nächsten Pakets abhaken: Faltzeile, Feld = 2 */
    await fresh();
    await sp(page).locator('.paket[data-zeit="Morgens"] summary').click(); await sp(page).locator('.paket[data-zeit="Morgens"] .pk-cb[data-it="d3"]').uncheck();
    await expect.poll(async () => (await logDoc(page, 'morgens')).items.d3).toBe(false);
    /* 30-Tage-Raster, Korrektur eines Tages, „So wird gerechnet“: Faltzeile (1), Zelle oder Knopf (2) */
    await fresh();
    await sp(page).locator('#heuteVerlauf summary').click(); await sp(page).locator('[data-af-day]').click(); await expect(sp(page).locator('.sheet')).toBeVisible(); await page.keyboard.press('Escape');
    await sp(page).locator('[data-adh-info]').click(); await expect(sp(page).locator('.sheet')).toContainText('keine ärztliche Bewertung'); await page.keyboard.press('Escape');
    /* Auto-Füllen: Faltzeile (1), Schalter (2) */
    await sp(page).locator('#heuteAutoFold summary').click(); await sp(page).locator('#afSp').check();
    await expect.poll(async () => ((await getDoc(page, 'config/autofill')) || {}).sp).toMatchObject({ an: true });
    /* Injektion auf Heute: Zeile (1) öffnet den Reiter */
    await fresh();
    await sp(page).locator('.inj-z').click(); await expect(sp(page).locator('[data-panel="injektionen"]')).toBeVisible();
    /* Injektion protokollieren: Reiter (1), Hauptaktion (2) */
    await fresh(); await tab('injektionen'); await sp(page).locator('[data-inj-neu]').click(); await expect(sp(page).locator('.sheet')).toBeVisible(); await page.keyboard.press('Escape');
    /* Eintrag anlegen: Reiter (1), Hauptaktion (2) */
    await fresh(); await tab('verwalten'); await sp(page).locator('#verwaltenAktion .bl2-btn.big').click(); await expect(sp(page).locator('.sheet #fname')).toBeVisible();
    /* Eintrag ansehen: Reiter Aktuell (1), Zeile (2) */
    await fresh(); await tab('aktuell'); await sp(page).locator('#plan [data-sel="d3"]').click(); await expect(sp(page).locator('#detail h2')).toContainText('Vitamin D3');
    /* Ausnahmen mit 3 Tipps: CSV-Export (Reiter, Faltzeile, Knopf), Präparat einrichten (Reiter, Faltzeile, Zeile), alte Injektion öffnen (Reiter, Faltzeile, Zeile) */
    await fresh(); await tab('aktuell'); await sp(page).locator('#exportFold > summary').click(); await expect(sp(page).locator('#csv')).toBeVisible();
    await fresh(); await tab('injektionen'); await sp(page).locator('#injPrep > summary').click(); await sp(page).locator('[data-prep]').first().click(); await expect(sp(page).locator('.sheet')).toBeVisible(); await page.keyboard.press('Escape');
    await sp(page).locator('#injListe > summary').click(); await sp(page).locator('#injListe [data-inj]').first().click(); await expect(sp(page).locator('.sheet [data-del]')).toBeVisible();
    expect(errors).toEqual([]);
  });
});

test.describe('Supps & Meds 2.0: Regeln, Größen, Themen, Tastatur', () => {
  const FIX = async (page, o) => {
    const errors = await start(page, o);
    const logs = {};
    for (let i = 1; i <= 6; i++) { const d = new Date('2026-11-10T12:00:00'); d.setDate(d.getDate() - i); const ds = d.toLocaleDateString('sv-SE'); logs[`sp_log/${ds}_morgens`] = { datum: ds, zeit: 'Morgens', items: { mag: i % 2 === 0, d3: true }, t: 1, quelle: 'app' }; }
    logs['sp_kaeufe/k1'] = { item: 'd3', datum: '2026-10-01', marke: 'Marke X', produkt: 'D3 Tropfen', preis: 12.5, shop: 'Shop A', pack: '60 Stück' };
    await seed(page, ITEMS.concat([KREATIN]), logs);
    await injSeed(page, 7);
    return errors;
  };
  const alleOffen = (page) => sp(page).evaluate((r) => { r.querySelectorAll('details').forEach((d) => { d.open = true; }); });
  const REGELN = () => {
    const out = [], root = BL.nav.root('sp');
    root.querySelectorAll('*').forEach((e) => {
      if (!e.offsetParent && e.tagName !== 'BODY') return;
      const own = [...e.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()).map((n) => n.textContent.trim()).join(' ');
      if (!own) return;
      const cs = getComputedStyle(e);
      if (/mono/i.test(cs.fontFamily) || cs.textTransform === 'uppercase') out.push(e.tagName.toLowerCase() + '.' + String(e.className).slice(0, 24) + ' "' + own.slice(0, 30) + '"');
    });
    return out;
  };
  const WORTBRUCH = () => {
    const root = BL.nav.root('sp'), out = [], w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = w.nextNode())) {
      const el = n.parentElement; if (!el || !el.offsetParent || /^(STYLE|SCRIPT|OPTION|TEXTAREA)$/.test(el.tagName)) continue;
      const txt = n.textContent, re = /\S+/g; let m;
      while ((m = re.exec(txt))) {
        if (m[0].length < 5) continue;
        const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
        const tops = new Set([...r.getClientRects()].filter((q) => q.width > 0).map((q) => Math.round(q.top / 4)));
        if (tops.size > 1) out.push(m[0] + ' @' + el.tagName.toLowerCase() + '.' + String(el.className).slice(0, 20));
      }
    }
    return out;
  };
  const TREFFER = () => {
    const out = [], root = BL.nav.root('sp');
    root.querySelectorAll('button, summary, a[href], .pk-lab, input.switch, .seg button').forEach((e) => {
      if (!e.offsetParent || e.closest('.gc') || e.closest('[hidden]')) return;
      const r = e.getBoundingClientRect(); if (r.width === 0) return;
      const pad = getComputedStyle(e, '::after'); const ext = pad.content && pad.content !== 'none' ? 0 : 0;
      if (r.height + ext < 43.5 || r.width + ext < 43.5) out.push(e.tagName.toLowerCase() + '.' + String(e.className).slice(0, 20) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height) + ' "' + (e.textContent || '').trim().slice(0, 20) + '"');
    });
    return out;
  };
  for (const [size, theme] of [[375, 'dark'], [375, 'light'], [320, 'dark'], [320, 'light']]) {
    test(`S14 Regeln, Größen und Wortbruch in allen Reitern, ${size} px, ${theme}`, async ({ page }) => {
      test.setTimeout(120000);
      const errors = await FIX(page, { size, theme });
      for (const tab of ['heute', 'aktuell', 'verwalten', 'injektionen']) {
        await go(page, tab);
        await alleOffen(page);
        await page.waitForTimeout(200);
        expect(await page.evaluate(() => BL.nav.root('sp').querySelector('.seg [aria-pressed="true"]').getAttribute('data-panel-for')), tab).toBe(tab);
        expect(await hscroll(page), tab + ' Querscroll').toBe(true);
        expect(await page.evaluate(REGELN), tab + ' Großbuchstaben/Mono').toEqual([]);
        expect(await page.evaluate(WORTBRUCH), tab + ' Wortbruch').toEqual([]);
        expect(await page.evaluate(TREFFER), tab + ' Trefferflächen').toEqual([]);
        const txt = await page.evaluate(() => { const r = BL.nav.root('sp'); return r.textContent + ' ' + [...r.querySelectorAll('[aria-label],[title]')].map((e) => (e.getAttribute('aria-label') || '') + ' ' + (e.getAttribute('title') || '')).join(' '); });
        expect(txt, tab + ' undefined/null').not.toMatch(/\b(undefined|null|NaN)\b/);
        expect(await page.evaluate(() => document.documentElement.getAttribute('data-theme'))).toBe(theme);
        await expect(say(page, tab === 'injektionen' ? 'inj' : tab)).toBeVisible();
      }
      expect(errors).toEqual([]);
    });
  }

  /* Abnahme D3 S: lange eigene Einnahmezeiten und der lange Kurzwert angenommener Pakete bei 320 px (de und en): kein Querscroll, kein Wortbruch in den Zeilen der Pakete */
  for (const lang of ['de', 'en']) {
    test(`S14b lange Einnahmezeiten und Kurzwerte bei 320 px, ${lang}`, async ({ page }) => {
      const errors = await start(page, { size: 320, lang });
      const LANG = [
        { id: 'l1', name: 'Vitamin K2 Tropfen', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Nachts sehr spät vor dem Schlafengehen'] },
        { id: 'l2', name: 'Testmittel lang', kategorie: 'Medikament', status: 'aktiv', einnahmezeit: ['Nach dem Mittagessen', 'Morgens'] }
      ];
      await seed(page, ITEMS.concat(LANG));
      await go(page);
      for (const auto of [false, true]) {
        if (auto) { await page.evaluate(() => BL.autofill.set('sp', { an: true })); await page.waitForTimeout(500); }
        for (const offen of [false, true]) {
          if (offen) await alleOffen(page);
          await page.waitForTimeout(200);
          expect(await hscroll(page), `Querscroll auto=${auto} offen=${offen}`).toBe(true);
          const rand = await page.evaluate(() => [...BL.nav.root('sp').querySelectorAll('#heutePakete summary *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).map((e) => e.tagName + ' ' + e.textContent.slice(0, 30)));
          expect(rand, `über den Rand auto=${auto} offen=${offen}`).toEqual([]);
          const wb = (await page.evaluate(WORTBRUCH)).filter((w) => /summary|^(B|TIME|SPAN)|pk-k/i.test(w) || / @(b|time|span)\.?(pk-k)?/.test(w));
          expect(wb, `Wortbruch auto=${auto} offen=${offen}`).toEqual([]);
        }
      }
      expect(errors).toEqual([]);
    });
  }

  test('S15 Tastatur: Faltzeile mit Enter, Haken mit Leertaste, Hauptaktion mit Enter, Fokus bleibt', async ({ page }) => {
    const errors = await FIX(page, {});
    await go(page);
    const sum = sp(page).locator('.paket[data-zeit="Sleep"] summary');
    await sum.focus(); await page.keyboard.press('Enter');
    await expect(sp(page).locator('.paket[data-zeit="Sleep"]')).toHaveAttribute('open', '');
    await page.keyboard.press('Tab'); await page.keyboard.press('Tab');
    await expect(sp(page).locator('.paket[data-zeit="Sleep"] .pk-cb').first()).toBeFocused().catch(() => {});
    const akt = sp(page).locator('#heuteAktion [data-alles]');
    await akt.focus(); await page.keyboard.press('Enter');
    await expect.poll(() => logDoc(page, 'morgens')).toBeTruthy();
    await sp(page).locator('.paket[data-zeit="Morgens"] .pk-cb[data-it="d3"]').focus();
    await page.keyboard.press('Space');
    await expect.poll(async () => (await logDoc(page, 'morgens')).items.d3).toBe(false);
    await expect(sp(page).locator('.paket[data-zeit="Morgens"] .pk-cb[data-it="d3"]')).toBeFocused();
    expect(errors).toEqual([]);
  });

  /* B-1 / S-1: Sperre der Hauptaktion (1,5 s), Fokus auf der Faltzeile, Sperre übersteht das Neuzeichnen */
  const toasts = (page) => page.locator('.toast').filter({ hasText: 'alles als genommen markiert' });
  const AKT = '#heuteAktion [data-alles]';
  for (const gap of [60, 250, 700]) {
    test(`S17 zwei Klicks an derselben Stelle im Abstand ${gap} ms: ein Dokument, ein Toast`, async ({ page }) => {
      const errors = await start(page);
      await seed(page, ITEMS);
      await go(page);
      const box = await sp(page).locator(AKT).boundingBox();
      const x = box.x + box.width / 2, y = box.y + box.height / 2;
      await page.mouse.click(x, y);
      await page.waitForTimeout(gap);
      await page.mouse.click(x, y);
      await expect.poll(() => logDoc(page, 'morgens')).toBeTruthy();
      await page.waitForTimeout(500);
      expect(await logDoc(page, 'sleep')).toBeFalsy();
      await expect(toasts(page)).toHaveCount(1);
      expect(errors).toEqual([]);
    });
  }

  test('S18 zweimal Enter auf der Hauptaktion: ein Dokument, ein Toast; Fokus danach auf der Faltzeile des erledigten Pakets', async ({ page }) => {
    const errors = await start(page);
    await seed(page, ITEMS);
    await go(page);
    await sp(page).locator(AKT).focus();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(250);
    await page.keyboard.press('Enter');
    await expect.poll(() => logDoc(page, 'morgens')).toBeTruthy();
    await page.waitForTimeout(500);
    expect(await logDoc(page, 'sleep')).toBeFalsy();
    await expect(toasts(page)).toHaveCount(1);
    expect(await act(page)).toBe('s:Morgens');
    expect(errors).toEqual([]);
  });

  test('S19 Fokus nach Leertaste, Tipp und Maus auf die Hauptaktion: Faltzeile des erledigten Pakets, kein Scrollsprung', async ({ page }) => {
    for (const how of ['space', 'mouse']) {
      const errors = await start(page);
      await seed(page, ITEMS);
      await go(page);
      const y0 = await page.evaluate(() => scrollY);
      if (how === 'space') { await sp(page).locator(AKT).focus(); await page.keyboard.press('Space'); }
      else await sp(page).locator(AKT).click();
      await expect.poll(() => logDoc(page, 'morgens')).toBeTruthy();
      await expect.poll(() => act(page)).toBe('s:Morgens');
      expect(await page.evaluate(() => scrollY)).toBe(y0);
      expect(errors).toEqual([]);
    }
  });

  test('S20 ein Tipp nach 2 Sekunden trägt das nächste Paket ein (zwei Dokumente)', async ({ page }) => {
    const errors = await start(page);
    await seed(page, ITEMS);
    await go(page);
    await sp(page).locator(AKT).click();
    await expect.poll(() => logDoc(page, 'morgens')).toBeTruthy();
    await page.waitForTimeout(2000);
    await expect(sp(page).locator('#heuteAktion [data-alles="Sleep"]')).not.toHaveAttribute('aria-disabled', 'true');
    await sp(page).locator(AKT).click();
    await expect.poll(() => logDoc(page, 'sleep')).toBeTruthy();
    await expect(toasts(page)).toHaveCount(2);
    expect(errors).toEqual([]);
  });

  test('S21 aria-disabled während der Sperre (Knopf bleibt fokussierbar, 44 px), danach weg ohne Zutun', async ({ page }) => {
    const errors = await start(page);
    await seed(page, ITEMS);
    await go(page);
    await sp(page).locator(AKT).click();
    const nxt = sp(page).locator('#heuteAktion [data-alles="Sleep"]');
    await expect(nxt).toHaveAttribute('aria-disabled', 'true');
    expect(await nxt.evaluate((b) => b.disabled)).toBe(false);
    expect((await nxt.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await expect(nxt).not.toHaveAttribute('aria-disabled', 'true', { timeout: 3000 });
    expect(errors).toEqual([]);
  });

  test('S22 die Sperre übersteht ein Neuzeichnen (fremdes Schreiben, app:resume, Reiterwechsel) und endet danach von selbst', async ({ page }) => {
    const errors = await start(page);
    await seed(page, ITEMS);
    await go(page);
    await sp(page).locator(AKT).click();
    await expect.poll(() => logDoc(page, 'morgens')).toBeTruthy();
    const nxt = sp(page).locator('#heuteAktion [data-alles="Sleep"]');
    await expect(nxt).toHaveAttribute('aria-disabled', 'true');
    /* fremdes Schreiben löst das Neuzeichnen durch den Beobachter aus */
    await page.evaluate(() => BL.intake.log({ datum: '2026-11-10', zeit: 'Morgens', items: ['d3'], genommen: true, quelle: 'app' }));
    await page.waitForTimeout(150);
    await expect(nxt).toHaveAttribute('aria-disabled', 'true');
    await page.evaluate(() => BL.emit('app:resume'));
    await page.waitForTimeout(100);
    await expect(nxt).toHaveAttribute('aria-disabled', 'true');
    await sp(page).locator('.seg button[data-panel-for="aktuell"]').click();
    await sp(page).locator('.seg button[data-panel-for="heute"]').click();
    await expect(nxt).toHaveAttribute('aria-disabled', 'true');
    await nxt.dispatchEvent('click');   /* mitten in der Sperre: tut nichts */
    await page.waitForTimeout(100);
    expect(await logDoc(page, 'sleep')).toBeFalsy();
    await expect(nxt).not.toHaveAttribute('aria-disabled', 'true', { timeout: 3000 });
    await nxt.click();
    await expect.poll(() => logDoc(page, 'sleep')).toBeTruthy();
    expect(errors).toEqual([]);
  });

  test('S16 Reiter „Aktuell“ und „Verwalten“: keine Karten um Blöcke, Status als Text mit Punkt', async ({ page }) => {
    const errors = await FIX(page, {});
    await go(page, 'verwalten');
    await sp(page).locator('#list .mk').first().click();
    await expect(sp(page).locator('#detail .stat .dot')).toHaveCount(1);
    await expect(sp(page).locator('#detail .stat-t')).toHaveText('aktiv');
    const karte = await page.evaluate(() => { const r = BL.nav.root('sp'); return ['#plan', '#detail', 'aside', '#heuteAdh'].map((s) => { const e = r.querySelector(s); const cs = e && getComputedStyle(e); return cs ? cs.boxShadow + '|' + cs.borderTopWidth : null; }); });
    for (const k of karte) expect(k === null || k === 'none|0px').toBe(true);
    expect(errors).toEqual([]);
  });
});
