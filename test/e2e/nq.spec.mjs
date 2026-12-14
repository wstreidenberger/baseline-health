/* Ernährungs-Fragebogen (P4, docs/ONBOARDING-PLAN.md E, G.6): acht Fragen, Segmentbalken, Einzelwahl springt weiter, Mehrfachwahl braucht Weiter,
   ausgegraute Konzepte, Allergen-Chips, Abneigungs-Suche über die Basis-DB, Vorschau mit Zielen, Speichern nur nach „Übernehmen“,
   Beispieltag-Schalter (nie ohne Bestätigung), Ereignis, Vorbelegung, „Zurück zur Einrichtung“.
   Synthetische Daten, die Uhr steht fest auf 2026-11-01 12:00 (Europe/Berlin). Profil: m, 36 Jahre, 180 cm, 80 kg -> Grundumsatz 1.750. */
import { test, expect } from '@playwright/test';

const NOW = '2026-11-01T12:00:00+01:00';
const PROFIL = { geburtsdatum: '1990-05-05', geschlecht: 'm', groesse_cm: 180 };
const TAG = { name: 'Standard', mahlzeiten: [], ziel_kcal: 1840, ziel_protein: 150, ziel_ballaststoffe: 30, ziel_ges_fett: 20 };
const nq = (page) => page.locator('#host-nq');
const ready = (page) => page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.nutri && BL.onboarding && BL.config && BL.nav.current());
const getDoc = (page, path) => page.evaluate(async (p) => { const x = await (await BL.store('')).doc(p).get(); return x.exists ? x.data() : null; }, path);
const putDoc = (page, path, data) => page.evaluate(async ([p, d]) => { await (await BL.store('')).doc(p).set(d); }, [path, data]);

/** App öffnen, leere Datenbank, Profil, Gewicht 80 kg (hc_tage) und optional einen Beispieltag; Fragebogen öffnen */
async function start(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date(NOW));
  await page.goto('/index.html');
  await ready(page);
  await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async (p) => {
    await BL.backup.markStarted();
    await BL.config.save({ profile: p, pz: { ruhepuls: 55 } });
    await (await BL.store('')).doc('hc_tage/g1').set({ typ: 'Gewicht', datum: '2026-10-30', quelle: 'health', felder: { Gewicht: { avg: 80 } } });
    window.__ev = 0; BL.on('ernaehrungsprofil', () => { window.__ev++; });
  }, PROFIL);
  if (o.tag !== false) await putDoc(page, 'beispieltag/standard', o.tag || TAG);
  if (o.open !== false) await open(page, o.onb);
  return errors;
}
async function open(page, onb) {
  await page.evaluate((x) => BL.nav.go('ernaehrungsprofil', x ? { onb: true } : undefined), !!onb);
  await expect(nq(page).locator('.wz-bar')).toBeVisible();
}
const head = (page) => nq(page).locator('#nq-h');
const prog = (page) => nq(page).locator('.wz-prog');
const next = (page) => nq(page).locator('[data-nq-next]').click();
const skip = (page) => nq(page).locator('[data-nq-skip]').click();

test.describe('Ernährungs-Fragebogen', () => {
  test('acht Fragen mit Segmentbalken; Einzelwahl springt weiter, Mehrfachwahl braucht Weiter', async ({ page }) => {
    const errors = await start(page);
    await expect(nq(page).locator('.wz-bar i')).toHaveCount(8);
    await expect(nq(page).locator('.wz-bar i.on')).toHaveCount(1);
    await expect(prog(page)).toHaveText('Frage 1 von 8');
    await expect(head(page)).toHaveText('Wie isst du?');
    expect(await nq(page).locator('[data-nq-form]').count()).toBe(6);
    // Weiter ist ohne Antwort gesperrt, Einzelwahl springt sofort
    await expect(nq(page).locator('[data-nq-next]')).toBeDisabled();
    await nq(page).locator('[data-nq-form="vegetarisch"]').click();
    await expect(prog(page)).toHaveText('Frage 2 von 8');
    await expect(nq(page).locator('.wz-bar i.on')).toHaveCount(2);
    await expect(head(page)).toHaveText('Folgst du einem Konzept?');
    // Mehrfachwahl: bleibt auf der Frage, bis Weiter getippt wird
    await nq(page).locator('[data-nq-k="mediterran"]').click();
    await nq(page).locator('[data-nq-k="highprotein"]').click();
    await expect(prog(page)).toHaveText('Frage 2 von 8');
    await expect(nq(page).locator('[data-nq-k="mediterran"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(nq(page).locator('[data-nq-kstd]')).toHaveAttribute('aria-pressed', 'false');
    await next(page);
    await expect(prog(page)).toHaveText('Frage 3 von 8');
    // Zurück geht eine Frage zurück, Auswahl bleibt
    await nq(page).locator('[data-nq-back]').click();
    await expect(prog(page)).toHaveText('Frage 2 von 8');
    await expect(nq(page).locator('[data-nq-k="highprotein"]')).toHaveAttribute('aria-pressed', 'true');
    // Tippflächen mindestens 44 px
    const small = await nq(page).locator('.wz-opt, .nq-i, .btn, .nq-skip button').evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().height < 43.5).length);
    expect(small).toBe(0);
    expect(errors).toEqual([]);
  });

  test('Konzepte, die zur Form nicht passen, sind ausgegraut (vegan: carnivore, paleo); Studienlage klappt einzeln auf', async ({ page }) => {
    const errors = await start(page);
    await nq(page).locator('[data-nq-form="vegan"]').click();
    for (const k of ['carnivore', 'paleo']) {
      const t = nq(page).locator(`[data-nq-k="${k}"]`);
      await expect(t).toHaveAttribute('aria-disabled', 'true');
      await expect(t).toContainText('Passt nicht zu Vegan');
      await t.click({ force: true });
      await expect(t).toHaveAttribute('aria-pressed', 'false');
    }
    await expect(nq(page).locator('[data-nq-k="mediterran"]')).not.toHaveAttribute('aria-disabled', 'true');
    // Evidenzsatz erst nach Tippen, immer nur einer
    await expect(nq(page).locator('.nq-ev')).toHaveCount(0);
    await nq(page).locator('[data-nq-i="mediterran"]').click();
    await expect(nq(page).locator('.nq-ev')).toHaveCount(1);
    await expect(nq(page).locator('.nq-ev')).toContainText('PREDIMED');
    await nq(page).locator('[data-nq-i="keto"]').click();
    await expect(nq(page).locator('.nq-ev')).toHaveCount(1);
    await expect(nq(page).locator('.nq-ev')).not.toContainText('PREDIMED');
    await nq(page).locator('[data-nq-i="keto"]').click();
    await expect(nq(page).locator('.nq-ev')).toHaveCount(0);
    // Formwechsel entfernt unvereinbare Auswahl: Carnivore mit carnivor, dann zurück zu vegan
    await nq(page).locator('[data-nq-back]').click();
    await nq(page).locator('[data-nq-form="carnivor"]').click();
    await nq(page).locator('[data-nq-k="carnivore"]').click();
    await expect(nq(page).locator('[data-nq-k="carnivore"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(nq(page).locator('[data-nq-k="carnivore"]')).not.toHaveAttribute('aria-disabled', 'true');
    await expect(nq(page).getByText('schließt Lebensmittelgruppen aus')).toBeVisible();
    await nq(page).locator('[data-nq-back]').click();
    await nq(page).locator('[data-nq-form="vegan"]').click();
    await expect(nq(page).locator('[data-nq-k="carnivore"]')).toHaveAttribute('aria-pressed', 'false');
    expect(errors).toEqual([]);
  });

  test('Allergen-Chips: 14 EU-Allergene und 4 Unverträglichkeiten', async ({ page }) => {
    const errors = await start(page);
    await skip(page); await skip(page);
    await expect(prog(page)).toHaveText('Frage 3 von 8');
    await expect(nq(page).locator('[data-nq-alg]')).toHaveCount(14);
    await expect(nq(page).locator('[data-nq-unv]')).toHaveCount(4);
    await expect(nq(page).locator('[data-nq-next]')).toBeDisabled();
    await nq(page).locator('[data-nq-alg="milch"]').click();
    await nq(page).locator('[data-nq-unv="laktose"]').click();
    await expect(nq(page).locator('[data-nq-alg="milch"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(nq(page).locator('[data-nq-next]')).toBeEnabled();
    await nq(page).locator('[data-nq-none3]').click();
    await expect(nq(page).locator('[data-nq-alg="milch"]')).toHaveAttribute('aria-pressed', 'false');
    await expect(nq(page).locator('[data-nq-none3]')).toHaveAttribute('aria-pressed', 'true');
    expect(errors).toEqual([]);
  });

  test('Abneigungs-Suche findet Einträge der Basis-DB und nimmt Freitext; Essstörungs-Wörter werden nicht übernommen', async ({ page }) => {
    const errors = await start(page);
    await skip(page); await skip(page); await skip(page);
    await expect(prog(page)).toHaveText('Frage 4 von 8');
    await nq(page).locator('#nq-q').fill('skyr');
    await expect(nq(page).locator('.nq-hit', { hasText: 'Skyr natur' })).toBeVisible();
    await nq(page).locator('.nq-hit', { hasText: 'Skyr natur' }).click();
    await expect(nq(page).locator('[data-nq-rm]')).toHaveCount(1);
    await nq(page).locator('#nq-q').fill('Koriander');
    await nq(page).locator('#nq-q').press('Enter');
    await expect(nq(page).locator('[data-nq-rm]')).toHaveCount(2);
    await expect(nq(page).locator('[data-nq-rm]').nth(1)).toContainText('Koriander');
    // entfernen
    await nq(page).locator('[data-nq-rm]').nth(1).click();
    await expect(nq(page).locator('[data-nq-rm]')).toHaveCount(1);
    // Hinweis auf eine Essstörung: kein Eintrag, Hinweis statt Zahlen
    await nq(page).locator('#nq-q').fill('Bulimie');
    await nq(page).locator('#nq-q').press('Enter');
    await expect(nq(page).locator('[data-nq-rm]')).toHaveCount(1);
    await expect(nq(page).getByText('zeigt die App keine Zahlen')).toBeVisible();
    expect(errors).toEqual([]);
  });

  /* C3: Anker (^binge$, ^hungern): Wortteile in Alltagswörtern sind kein Hinweis auf eine Essstörung, echte Treffer weiter */
  test('Abneigung „Binge-Watching-Snacks“ wird übernommen, „Hungern“ löst den Hinweis aus', async ({ page }) => {
    const errors = await start(page);
    await skip(page); await skip(page); await skip(page);
    await nq(page).locator('#nq-q').fill('Binge-Watching-Snacks');
    await nq(page).locator('#nq-q').press('Enter');
    await expect(nq(page).locator('[data-nq-rm]')).toHaveCount(1);
    await expect(nq(page).getByText('zeigt die App keine Zahlen')).toHaveCount(0);
    await nq(page).locator('#nq-q').fill('Hungern');
    await nq(page).locator('#nq-q').press('Enter');
    await expect(nq(page).locator('[data-nq-rm]')).toHaveCount(1);
    await expect(nq(page).getByText('zeigt die App keine Zahlen')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('Vorschau: Ziele mit Formelhinweis; gespeichert wird erst nach „Übernehmen“; Beispieltag-Schalter an', async ({ page }) => {
    const errors = await start(page);
    await nq(page).locator('[data-nq-form="vegetarisch"]').click();
    await nq(page).locator('[data-nq-k="mediterran"]').click();
    await next(page);
    await nq(page).locator('[data-nq-alg="erdnuesse"]').click(); await next(page);
    await nq(page).locator('#nq-q').fill('skyr');
    await nq(page).locator('.nq-hit', { hasText: 'Skyr natur' }).click(); await next(page);
    await nq(page).locator('[data-nq-mahl="3"]').click(); await next(page);
    await nq(page).locator('[data-nq-kocht="ja"]').click();
    await nq(page).locator('[data-nq-laden="rewe"]').click();
    await nq(page).locator('#nq-budget').fill('300'); await next(page);
    await nq(page).locator('[data-nq-ziel="abnehmen"]').click();
    await nq(page).locator('[data-nq-akt="aktiv"]').click(); await next(page);
    await expect(prog(page)).toHaveText('Frage 8 von 8');
    await expect(nq(page).locator('.wz-bar i.on')).toHaveCount(8);
    const z = nq(page).locator('#nq-z');
    await expect(z).toBeVisible();
    await expect(z).toContainText('2.575');      // 1.750 x 1,7 - 400
    await expect(z).toContainText('160');        // 2,0 g/kg
    await expect(z).toContainText('Energie');
    await expect(nq(page).locator('.wz-p')).toContainText('Mifflin-St Jeor');
    await expect(nq(page).getByText('Berechnet mit 36 Jahren, 180 cm, 80 kg.')).toBeVisible();
    await expect(nq(page).locator('[data-nq-tag]')).toBeChecked();
    // bis hierhin ist nichts gespeichert
    expect(await getDoc(page, 'config/ernaehrungsprofil')).toBeNull();
    expect((await getDoc(page, 'beispieltag/standard')).ziel_kcal).toBe(1840);
    expect(await page.evaluate(() => window.__ev)).toBe(0);

    await nq(page).locator('[data-nq-ok]').click();
    await expect(nq(page).locator('#nq-h')).toHaveText('Ernährungsprofil gespeichert.');
    const p = await getDoc(page, 'config/ernaehrungsprofil');
    expect(p).toMatchObject({ v: 1, form: 'vegetarisch', ziel: 'abnehmen', aktivitaet: 'aktiv', mahlzeiten_pro_tag: 3, kocht: 'ja', laeden: ['rewe'], budget_monat: 300, uebernommen_in_beispieltag: true });
    expect(p.konzepte).toEqual(['mediterran']);
    expect(p.allergene).toEqual(['erdnuesse']);
    expect(p.abneigungen).toEqual([{ id: 'skyr', name: 'Skyr natur' }]);
    expect(p.ziele).toMatchObject({ kcal: 2575, protein_g: 160, formel: 'mifflin+pal' });
    const tag = await getDoc(page, 'beispieltag/standard');
    expect(tag).toMatchObject({ ziel_kcal: 2575, ziel_protein: 160, name: 'Standard' });
    expect(await page.evaluate(() => window.__ev)).toBeGreaterThan(0);
    // ohne Einrichtung: kein Knopf „Zurück zur Einrichtung“
    await expect(nq(page).locator('[data-nq-rueck]')).toHaveCount(0);
    await nq(page).locator('[data-nq-fertig]').click();
    expect(errors).toEqual([]);
  });

  test('Beispieltag mit eigenen Zielen: Schalter aus, Hinweis mit kcal, nichts wird ohne Bestätigung überschrieben', async ({ page }) => {
    const errors = await start(page, { tag: { ...TAG, ziel_kcal: 2100 } });
    for (let i = 0; i < 6; i++) await skip(page);
    await nq(page).locator('[data-nq-ziel="abnehmen"]').click(); await nq(page).locator('[data-nq-akt="aktiv"]').click(); await next(page);
    await expect(nq(page).locator('#nq-z')).toContainText('2.575');
    await expect(nq(page).locator('[data-nq-tag]')).not.toBeChecked();
    await expect(nq(page).locator('#nq-tagnote')).toContainText('Dein Beispieltag hat eigene Ziele (2.100 kcal). Überschreiben?');
    await nq(page).locator('[data-nq-ok]').click();
    await expect(nq(page).locator('#nq-h')).toHaveText('Ernährungsprofil gespeichert.');
    const p = await getDoc(page, 'config/ernaehrungsprofil');
    expect(p.uebernommen_in_beispieltag).toBe(false);
    expect(p.ziele.kcal).toBe(2575);
    expect((await getDoc(page, 'beispieltag/standard')).ziel_kcal).toBe(2100);

    // erneut öffnen, Schalter bewusst einschalten: jetzt wird überschrieben
    await open(page);
    for (let i = 0; i < 7; i++) await next(page);
    await expect(nq(page).locator('[data-nq-tag]')).not.toBeChecked();
    await nq(page).locator('[data-nq-tag]').check();
    await nq(page).locator('[data-nq-ok]').click();
    await expect(nq(page).locator('#nq-h')).toHaveText('Ernährungsprofil gespeichert.');
    expect((await getDoc(page, 'beispieltag/standard')).ziel_kcal).toBe(2575);
    expect((await getDoc(page, 'config/ernaehrungsprofil')).uebernommen_in_beispieltag).toBe(true);
    expect(errors).toEqual([]);
  });

  test('Vorbelegung beim zweiten Öffnen aus config/ernaehrungsprofil', async ({ page }) => {
    const errors = await start(page, { tag: false });
    await nq(page).locator('[data-nq-form="vegan"]').click();
    await nq(page).locator('[data-nq-k="if168"]').click(); await nq(page).locator('[data-nq-k="dash"]').click(); await next(page);
    await nq(page).locator('[data-nq-unv="histamin_hoch"]').click(); await next(page);
    await skip(page);
    // Essensfenster kommt aus dem Konzept 16:8
    await expect(nq(page).locator('#nq-von')).toHaveValue('12:00');
    await expect(nq(page).locator('#nq-bis')).toHaveValue('20:00');
    await next(page);
    await nq(page).locator('[data-nq-laden="lidl"]').click(); await next(page);
    await nq(page).locator('[data-nq-ziel="aufbauen"]').click(); await next(page);
    // ohne Beispieltag gibt es keinen Schalter
    await expect(nq(page).locator('[data-nq-tag]')).toHaveCount(0);
    await nq(page).locator('[data-nq-ok]').click();
    await expect(nq(page).locator('#nq-h')).toHaveText('Ernährungsprofil gespeichert.');
    expect(await getDoc(page, 'beispieltag/standard')).toBeNull();
    expect((await getDoc(page, 'config/ernaehrungsprofil')).essensfenster).toEqual(['12:00', '20:00']);

    await page.evaluate(() => BL.nav.go('uebersicht'));
    await open(page);
    await expect(nq(page).locator('[data-nq-form="vegan"]')).toHaveAttribute('aria-pressed', 'true');
    await next(page);
    await expect(nq(page).locator('[data-nq-k="if168"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(nq(page).locator('[data-nq-k="dash"]')).toHaveAttribute('aria-pressed', 'true');
    await next(page);
    await expect(nq(page).locator('[data-nq-unv="histamin_hoch"]')).toHaveAttribute('aria-pressed', 'true');
    await next(page); await next(page); await next(page);
    await expect(nq(page).locator('#nq-von')).toHaveCount(0);
    await expect(nq(page).locator('[data-nq-laden="lidl"]')).toHaveAttribute('aria-pressed', 'true');
    await next(page);
    await expect(nq(page).locator('[data-nq-ziel="aufbauen"]')).toHaveAttribute('aria-pressed', 'true');
    expect(errors).toEqual([]);
  });

  test('mit opts.onb: „Zurück zur Einrichtung“ und Schritt „Ernährung“ erledigt (auch nach „übersprungen“)', async ({ page }) => {
    const errors = await start(page, { open: false });
    await page.evaluate(async () => { await BL.onboarding.start({ quelle: 'update' }); await BL.onboarding.setStep('ernaehrung', 'uebersprungen'); });
    expect((await getDoc(page, 'config/onboarding')).schritte.ernaehrung.status).toBe('uebersprungen');
    await open(page, true);
    for (let i = 0; i < 7; i++) await skip(page);
    await expect(prog(page)).toHaveText('Frage 8 von 8');
    await nq(page).locator('[data-nq-ok]').click();
    await expect(nq(page).locator('[data-nq-rueck]')).toHaveText('Zurück zur Einrichtung');
    await expect.poll(async () => (await getDoc(page, 'config/onboarding')).schritte.ernaehrung.status).toBe('erledigt');
    // alles übersprungen: Standardprofil
    expect(await getDoc(page, 'config/ernaehrungsprofil')).toMatchObject({ form: 'omnivor', konzepte: ['dge'], allergene: [], abneigungen: [], ziel: 'halten', mahlzeiten_pro_tag: null, essensfenster: null });
    await nq(page).locator('[data-nq-rueck]').click();
    expect(await page.evaluate(() => BL.nav.current())).toBe('einrichtung');
    expect(errors).toEqual([]);
  });

  test('Abbrechen speichert nichts; Zurück-Taste geht eine Frage zurück', async ({ page }) => {
    const errors = await start(page);
    await nq(page).locator('[data-nq-form="vegan"]').click();
    await nq(page).locator('[data-nq-k="mind"]').click(); await next(page);
    await expect(prog(page)).toHaveText('Frage 3 von 8');
    const r = await page.evaluate(() => { const ev = { handled: false }; BL.emit('back', ev); return ev.handled; });
    expect(r).toBe(true);
    await expect(prog(page)).toHaveText('Frage 2 von 8');
    await nq(page).locator('[data-nq-cancel]').click();
    expect(await page.evaluate(() => BL.nav.current())).not.toBe('ernaehrungsprofil');
    expect(await getDoc(page, 'config/ernaehrungsprofil')).toBeNull();
    expect(await page.evaluate(() => window.__ev)).toBe(0);
    expect(errors).toEqual([]);
  });

  test('Hinweis auf eine Essstörung: Vorschau ohne Zahlen, Profil ohne Zielwerte, Beispieltag unverändert', async ({ page }) => {
    const errors = await start(page);
    await skip(page); await skip(page); await skip(page);
    await nq(page).locator('#nq-q').fill('Essstörung');
    await nq(page).locator('#nq-q').press('Enter');
    await next(page);
    await skip(page); await skip(page); await skip(page);
    await expect(prog(page)).toHaveText('Frage 8 von 8');
    await expect(nq(page).locator('#nq-z')).toHaveCount(0);
    await expect(nq(page).locator('[data-nq-tag]')).toHaveCount(0);
    await expect(nq(page).getByText('zeigt die App keine Zahlen').first()).toBeVisible();
    await nq(page).locator('[data-nq-ok]').click();
    await expect(nq(page).locator('#nq-h')).toHaveText('Ernährungsprofil gespeichert.');
    const p = await getDoc(page, 'config/ernaehrungsprofil');
    expect(p.ziele).toBeNull();
    expect(p.uebernommen_in_beispieltag).toBe(false);
    expect((await getDoc(page, 'beispieltag/standard')).ziel_kcal).toBe(1840);
    expect(errors).toEqual([]);
  });

  test('ohne Gewicht: Hinweis „Profil unvollständig“, Ziele bleiben Standard, kein Schalter', async ({ page }) => {
    const errors = await start(page);
    await page.evaluate(async () => { await (await BL.store('')).doc('hc_tage/g1').delete(); });
    for (let i = 0; i < 7; i++) await skip(page);
    await expect(nq(page).getByText('Profil unvollständig')).toBeVisible();
    await expect(nq(page).locator('[data-nq-tag]')).toHaveCount(0);
    await expect(nq(page).locator('#nq-z')).toContainText('1.840');
    expect(errors).toEqual([]);
  });

  test('prefers-reduced-motion: keine laufenden Animationen', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const errors = await start(page);
    await nq(page).locator('[data-nq-form="vegan"]').click();
    await page.waitForTimeout(200);
    const n = await page.evaluate(() => { const h = document.getElementById('host-nq'); return document.getAnimations().filter((a) => a.playState === 'running' && a.effect && a.effect.target && h.shadowRoot.contains(a.effect.target)).length; });
    expect(n).toBe(0);
    expect(errors).toEqual([]);
  });
});
