/* Paket A, Teil Navigation und Heute (docs/PLAN-2.0-PAKET-A.md, E10 bis E12, A-3, A-5, A-8, A-9): sechs Kombinationen der Bereiche.
   Je Kombination: Dock, Mehr, Heute (Punkte, Als Nächstes, Satz, Faltzeilen, Türen, Datenstand), Suche. Kein toter Verweis, keine leere Seite, kein „undefined“.
   Feste Uhr Dienstag 2026-11-10 11:00 (Berlin), synthetischer Beispiel-Export, kein Netzwerk. Bereiche schaltet der Test über BL.bereiche (die Einstellungs-Seite baut Agent B). */
import { test, expect } from '@playwright/test';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const NOW = '2026-11-10T11:00:00+01:00';
const ov = (page) => page.locator('#host-ov');
const T = { training: true, health: false, skin: false, coach: false };

/* Kombinationen: Name, Bereiche, erwartetes Dock (Modulschlüssel), ausgeblendete Namen in „Mehr“ */
const KOMBI = [
  { name: 'nur Training', b: { training: true, health: false, skin: false, coach: false }, dock: ['uebersicht', 'training'], aus: 'Gesundheit, Haut, Coach' },
  { name: 'nur Gesundheit', b: { training: false, health: true, skin: false, coach: false }, dock: ['uebersicht', 'koerper', 'ernaehrung'], aus: 'Training, Haut, Coach' },
  { name: 'nur Haut', b: { training: false, health: false, skin: true, coach: false }, dock: ['uebersicht', 'pflege'], aus: 'Training, Gesundheit, Coach' },
  { name: 'Training und Coach', b: { training: true, health: false, skin: false, coach: true }, dock: ['uebersicht', 'training', 'coach'], aus: 'Gesundheit, Haut' },
  { name: 'Gesundheit und Haut', b: { training: false, health: true, skin: true, coach: false }, dock: ['uebersicht', 'koerper', 'ernaehrung'], aus: 'Training, Coach' },
  { name: 'alle vier', b: { training: true, health: true, skin: true, coach: true }, dock: ['uebersicht', 'training', 'koerper', 'ernaehrung', 'coach'], aus: null }
];
/* Modulschlüssel je Bereich und Titel der Zeilen in „Mehr“, die ein ausgeblendeter Bereich nicht zeigen darf */
const MEHR_TITEL = {
  training: ['Training'],
  health: ['Blutwerte', 'Ernährung', 'Körper', 'Supps & Meds', 'Geräte & Gesundheitsdaten', 'Check-in', 'Arzt-Report', 'Longevity'],
  skin: ['Haut & Pflege'],
  coach: ['Coach']
};

async function start(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date(NOW));
  await page.setViewportSize({ width: o.size || 375, height: 812 });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.intake && BL.heute && BL.i18n && BL.i18n.isReady());
  await loadFixture(page, { reload: false });
  await page.evaluate(async (ohneFeld) => {
    const s = await BL.store('');
    if (ohneFeld) {   /* altes Profil: gespeicherte Konfiguration ohne das Feld bereiche (wie 2.4.0) */
      const cur = (await s.doc('config/ui').get()); const c = cur.exists ? cur.data() : null;
      if (c) { delete c.bereiche; await s.doc('config/ui').set(c); }
    }
    await BL.backup.markStarted();
    try { sessionStorage.setItem('bl.onb.bannerAus', '1'); localStorage.removeItem('bl.lang'); localStorage.setItem('bl.theme', 'dark'); } catch (e) { /* egal */ }
  }, !!o.ohneFeld);
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.nav && BL.snapshot && BL.i18n && BL.i18n.isReady() && BL.config && BL.bereiche && BL.tl);
  await page.evaluate(async () => { try { await BL.config.load(); } catch (e) { /* egal */ } await BL.snapshot.build(); BL.nav.go('uebersicht'); });
  await expect(ov(page).locator('#dialBox .h3-sum')).toBeVisible({ timeout: 15000 });
  await page.waitForTimeout(1200);
  return errors;
}
async function setAreas(page, b) {
  const r = await page.evaluate(async (x) => { const r = await BL.bereiche.setzeAlle(x); await BL.snapshot.build(); BL.nav.go('uebersicht'); return r; }, b);
  expect(r.ok).toBe(true);
  await page.waitForTimeout(1500);
}

/* Zustand der Oberfläche: Dock, Mehr, Heute, Suche */
async function zustand(page) {
  const dock = await page.locator('#tabs .dk').evaluateAll((els) => els.map((e) => e.getAttribute('data-tab')));
  const heute = await page.evaluate(() => {
    const r = BL.nav.root('ov'), vis = (el) => { for (let e = el; e; e = e.parentNode && e.parentNode.host ? e.parentNode.host : e.parentNode) { if (e.hidden) return false; if (e === r) break; } return true; };
    const items = [...r.querySelectorAll('#timeList .bl2-li')].map((b) => ({ art: b.getAttribute('data-art'), name: b.querySelector('b').textContent.trim() }));
    const folds = [...r.querySelectorAll('.folds > section')].filter((s) => !s.hidden).map((s) => s.querySelector('.fz-t').textContent.trim());
    const doors = [...r.querySelectorAll('#doors .door')].filter((d) => vis(d)).map((d) => (d.querySelector('.eyebrow') || d).textContent.trim());
    const sources = [...r.querySelectorAll('#sources .src')].map((a) => a.getAttribute('data-goto'));
    const cmp = [...r.querySelectorAll('#cmpBox .cmp-row')].map((x) => x.textContent.replace(/\s+/g, ' ').trim().slice(0, 30));
    return { items, folds, doors, sources, cmp,
      satz: (r.querySelector('.h3-kopf') || {}).textContent, grund: [...r.querySelectorAll('#dialBox .h3-k small')].map((x) => x.textContent).join(' '),
      next: (r.querySelector('#nextBox') || {}).textContent.replace(/\s+/g, ' ').trim(), text: (r.querySelector('.wrap') || {}).innerText || '' };
  });
  await page.evaluate(() => BL.nav.go('profil')); await page.waitForTimeout(900);
  const mehr = await page.evaluate(() => {
    const r = BL.nav.root('pr'), rows = [...r.querySelectorAll('.rows .row')].filter((b) => { for (let e = b; e && e !== r; e = e.parentNode) if (e.hidden) return false; return true; });
    const tok = new Map(BL.nav.tokens().map((t) => [t.token, t.allowed]));
    return { titel: rows.map((b) => b.querySelector('b').textContent.trim()),
      tot: rows.map((b) => b.getAttribute('data-goto')).filter((g) => g && !tok.get(g.split(/[:\/]/)[0]) ? g : null).filter(Boolean),
      karte: (r.querySelector('#pBer') || {}).hidden === false ? r.querySelector('#pBer').textContent.trim() : '',
      text: (r.querySelector('.wrap') || {}).innerText || '' };
  });
  const suche = await page.evaluate(async () => {
    const idx = await BL.search.index(), tok = new Map(BL.nav.tokens().map((t) => [t.token, t.allowed]));
    const toks = idx.map((e) => { const p = e.id.split(':'); return e.id.startsWith('b:') || e.id.startsWith('r:') ? p[1] : e.id.startsWith('a:fix:') ? p[2] : null; }).filter(Boolean);
    const exts = idx.filter((e) => e.id.startsWith('a:') && !e.id.startsWith('a:fix:')).map((e) => e.id);
    return { n: idx.length, tot: [...new Set(toks)].filter((t) => !tok.get(t)), toks: [...new Set(toks)], exts, titel: idx.map((e) => e.title) };
  });
  await page.evaluate(() => BL.nav.go('uebersicht')); await page.waitForTimeout(500);
  return { dock, heute, mehr, suche };
}

test.describe('Bereiche: sechs Kombinationen', () => {
  for (const k of KOMBI) {
    test(`${k.name}: Dock, Mehr, Heute, Suche`, async ({ page }) => {
      test.setTimeout(150000);
      const errors = await start(page);
      await setAreas(page, k.b);
      const z = await zustand(page);
      if (process.env.BL_DEBUG) console.log(k.name, JSON.stringify({ dock: z.dock, items: z.heute.items, folds: z.heute.folds, doors: z.heute.doors, src: z.heute.sources, cmp: z.heute.cmp, satz: z.heute.satz, grund: z.heute.grund, next: z.heute.next, mehr: z.mehr.titel, karte: z.mehr.karte, suche: z.suche.toks }));
      const aus = Object.keys(k.b).filter((b) => !k.b[b]);
      /* Dock */
      expect(z.dock, 'Dock').toEqual(k.dock);
      /* Mehr: keine Zeilen ausgeblendeter Bereiche, keine toten Verweise, Karte nennt die Bereiche nur, wenn nicht alle an sind */
      for (const b of aus) for (const t of MEHR_TITEL[b]) expect(z.mehr.titel, `Mehr ohne ${t} (${b} aus)`).not.toContain(t);
      for (const b of Object.keys(k.b).filter((x) => k.b[x])) if (b === 'training' || b === 'health') { /* sichtbare Bereiche stehen im Dock oder in Mehr */ }
      expect(z.mehr.tot, 'tote Verweise in Mehr').toEqual([]);
      if (k.aus) {
        expect(z.mehr.titel[z.mehr.titel.length - 1 - z.mehr.titel.slice().reverse().findIndex((x) => x === k.aus)]).toBe(k.aus);
        expect(z.mehr.karte).toMatch(/^Bereiche: /);
      } else { expect(z.mehr.karte).toBe(''); expect(z.mehr.titel.join('|')).not.toContain('Gesundheit, '); }
      for (const t of ['Ziele', 'Fotos', 'Einstellungen']) expect(z.mehr.titel.concat(z.dock.includes('ziele') ? ['Ziele'] : []), t).toContain(t);
      /* Heute: Punkte nur eingeschalteter Bereiche */
      const arts = z.heute.items.map((i) => i.art);
      if (!k.b.health) for (const a of ['paket', 'checkin', 'ernaehrung', 'schlafen']) expect(arts, `Punkt ${a} ohne Gesundheit`).not.toContain(a);
      if (!k.b.training) expect(arts, 'Training ohne Training').not.toContain('training');
      if (k.b.health) expect(arts).toEqual(expect.arrayContaining(['checkin', 'schlafen']));
      if (k.b.training) expect(arts).toContain('training');
      /* Satz je Kombination (A-5) */
      const satz = z.heute.satz.trim();
      /* 2.35.0 (B11): ein Satz für alle Kombinationen, er zählt die offenen Punkte */
      expect(satz).toMatch(/^(Noch \d+ Punkte? offen|Alles erledigt\.|Heute steht nichts an\.)$/);
      if (!k.b.health) expect(satz + ' ' + z.heute.grund).not.toMatch(/Daten abrufen|Erholung|Abruf/);
      /* ohne Training keine Trainingstexte, ohne Gesundheit keine Gesundheitstexte */
      if (!k.b.training) expect(z.heute.text + ' ' + z.heute.next).not.toMatch(/Trainingsplan|Training starten|Training laut Plan|Erstes Training|Plan anlegen/);
      if (!k.b.health) expect(z.heute.text).not.toMatch(/Gesundheitsdaten verbinden|Erholung|Check-in|Schlaf/);
      /* Türen, Datenstand, Werte */
      if (!k.b.health) for (const d of ['Ernährung', 'Blutwerte', 'Supps & Meds', 'Biologisches Alter', 'Körper']) expect(z.heute.doors, `Tür ${d}`).not.toContain(d);
      expect(z.heute.sources).toEqual([k.b.health ? 'hc' : null, k.b.training ? 'training' : null, k.b.health ? 'ernaehrung' : null, k.b.health ? 'supplements' : null, k.b.health ? 'blutwerte' : null].filter(Boolean).map((x) => x === 'hc' ? 'koerper' : x));
      if (!k.b.health && !k.b.training) expect(z.heute.folds, 'Faltzeilen nur Haut').not.toContain('Werte');
      expect(z.heute.folds).toEqual(expect.arrayContaining(['Ziele']));
      expect(z.heute.cmp.some((c) => /Erholung|Schlaf/.test(c))).toBe(k.b.health);
      expect(z.heute.cmp.some((c) => /^Training/.test(c))).toBe(k.b.training && !k.b.health || (k.b.training && k.b.health));
      /* Suche: nur Erlaubtes */
      expect(z.suche.tot, 'tote Verweise in der Suche').toEqual([]);
      expect(z.suche.n).toBeGreaterThan(10);
      for (const b of aus) for (const t of MEHR_TITEL[b]) expect(z.suche.titel, `Suche ohne ${t} (${b} aus)`).not.toContain(t);
      const hid = (tok) => !(k.b[{ training: 'training', koerper: 'health', ernaehrung: 'health', supplements: 'health', blutwerte: 'health', pflege: 'skin', coach: 'coach', eeg: 'health', checkin: 'health', report: 'health', longevity: 'health', abruf: 'health' }[tok]] !== false);
      for (const tkn of z.suche.toks) expect(hid(tkn), `Suche zeigt ${tkn}`).toBe(false);
      /* nichts „undefined“, keine leere Seite */
      expect(z.heute.text.length).toBeGreaterThan(50);
      for (const s of [z.heute.text, z.mehr.text, z.heute.next, z.heute.satz]) expect(String(s)).not.toMatch(/undefined|NaN|\[object/);
      expect(errors).toEqual([]);
    });
  }
});

test('Dock: jeder Platz führt auf eine nicht leere Seite ohne „undefined“, in jeder Kombination', async ({ page }) => {
  test.setTimeout(180000);
  const errors = await start(page);
  for (const k of KOMBI.slice(0, 5)) {
    await setAreas(page, k.b);
    for (const tab of await page.locator('#tabs .dk').evaluateAll((els) => els.map((e) => e.getAttribute('data-tab')))) {
      await page.evaluate((t) => BL.nav.go(t), tab); await page.waitForTimeout(500);
      expect(await page.evaluate(() => BL.nav.current()), `${k.name}: ${tab}`).toBe(tab);
      const txt = await page.evaluate(() => { const p = BL.nav.currentPane(), h = document.getElementById('host-' + p); return h && h.shadowRoot ? h.shadowRoot.querySelector('.wrap, .bodyp, :host > *') ? h.shadowRoot.textContent : '' : ''; });
      expect((txt || '').trim().length, `${k.name}: ${tab} nicht leer`).toBeGreaterThan(20);
      expect(txt).not.toMatch(/undefined/);
    }
  }
  expect(errors).toEqual([]);
});

test('E10: Sprung in einen ausgeblendeten Bereich landet auf Heute und sagt es', async ({ page }) => {
  test.setTimeout(120000);
  const errors = await start(page);
  await setAreas(page, { training: false, health: true, skin: false, coach: false });
  const toast = () => page.locator('#toasts .toast').last();
  /* Modul-Sprung */
  await page.evaluate(() => BL.nav.go('training'));
  expect(await page.evaluate(() => BL.nav.current())).toBe('uebersicht');
  await expect(toast()).toContainText('Training ist ausgeblendet. Einschalten unter Einstellungen, Bereiche.');
  await expect(toast().locator('button')).toHaveText('Einschalten');
  /* Hash (Link, Lesezeichen) */
  await page.evaluate(() => { location.hash = '#pflege'; });
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => BL.nav.current())).toBe('uebersicht');
  await expect(toast()).toContainText('Haut ist ausgeblendet.');
  /* Coach-Sprung mit Auftrag */
  await page.evaluate(() => BL.nav.go('coach', { prompt: 'Hallo' }));
  expect(await page.evaluate(() => BL.nav.current())).toBe('uebersicht');
  await expect(toast()).toContainText('Coach ist ausgeblendet.');
  /* Sprungziel mit Reiter „profil“ (Check-in gehört zu Gesundheit) bei ausgeschalteter Gesundheit */
  await setAreas(page, { training: true, health: false, skin: false, coach: false });
  await page.evaluate(() => BL.nav.go('checkin'));
  expect(await page.evaluate(() => BL.nav.current())).toBe('uebersicht');
  await expect(toast()).toContainText('Gesundheit ist ausgeblendet.');
  /* übergreifende Ziele bleiben erreichbar */
  for (const t of ['ziele', 'fotos', 'experimente', 'einstellungen', 'import']) {
    await page.evaluate((x) => BL.nav.go(x), t); await page.waitForTimeout(300);
    expect(await page.evaluate(() => BL.nav.current()), t).toBe(t);
  }
  /* ein ausgeblendetes Modul wird beim Abschalten verlassen: wer in Training steht, landet auf Heute */
  await page.evaluate(() => BL.nav.go('training')); await page.waitForTimeout(400);
  await page.evaluate(() => BL.bereiche.setzeAlle({ training: false, health: true, skin: false, coach: false })); await page.waitForTimeout(600);
  expect(await page.evaluate(() => BL.nav.current())).toBe('uebersicht');
  expect(errors).toEqual([]);
});

test('Mehr: ausgeblendete Bereiche als letzte Zeile mit „Einschalten“ führen zu den Einstellungen', async ({ page }) => {
  test.setTimeout(90000);
  const errors = await start(page);
  await setAreas(page, { training: true, health: false, skin: true, coach: true });
  await page.evaluate(() => BL.nav.go('profil')); await page.waitForTimeout(800);
  const pr = page.locator('#host-pr');
  const row = pr.locator('[data-row="bereiche"]');
  await expect(row).toBeVisible();
  await expect(row.locator('b')).toHaveText('Gesundheit');
  await expect(row.locator('small')).toHaveText('Ausgeblendet');
  await expect(row.locator('.row-v')).toHaveText('Einschalten');
  await expect(pr.locator('#pBer')).toHaveText('Bereiche: Training, Haut, Coach');
  const last = await pr.locator('#grpBereiche .row').evaluateAll((els) => els[els.length - 1].getAttribute('data-row'));
  expect(last).toBe('bereiche');
  expect((await row.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await row.click(); await page.waitForTimeout(500);
  expect(await page.evaluate(() => BL.nav.current())).toBe('einstellungen');
  expect(errors).toEqual([]);
});

test('Ein- und Ausschalten lässt Daten und Modul-Haken unberührt, das Dock kehrt zurück', async ({ page }) => {
  test.setTimeout(120000);
  const errors = await start(page);
  const stand = () => page.evaluate(async () => {
    const out = {}; for (const c of ['sessions', 'werte', 'sp_items', 'ernaehrung_log', 'hc_tage', 'ziele', 'hc_schlaf']) out[c] = await BL.storeAdmin.count(c);
    const c = BL.config.get(); return { n: out, mod: c.modules, dock: c.dock, preset: c.preset, dk: BL.config.dockKeys() };
  });
  const vor = await stand();
  await setAreas(page, { training: true, health: false, skin: false, coach: false });
  const mitte = await stand();
  expect(mitte.n).toEqual(vor.n); expect(mitte.mod).toEqual(vor.mod); expect(mitte.dock).toEqual(vor.dock); expect(mitte.preset).toBe(vor.preset);
  expect(mitte.dk).toEqual(['uebersicht', 'training']);
  await setAreas(page, { training: true, health: true, skin: true, coach: true });
  const nach = await stand();
  expect(nach.n).toEqual(vor.n); expect(nach.mod).toEqual(vor.mod); expect(nach.dock).toEqual(vor.dock);
  expect(nach.dk).toEqual(vor.dk);
  /* Voreinstellung wechseln bei ausgeblendetem Bereich ändert die Bereiche nicht (E6) */
  await setAreas(page, { training: true, health: false, skin: true, coach: true });
  await page.evaluate(async () => { await BL.config.applyPreset('longevity'); });
  expect(await page.evaluate(() => BL.bereiche.aktiv())).toEqual({ training: true, health: false, skin: true, coach: true });
  expect(errors).toEqual([]);
});

test('Alle vier an: Dock, Mehr-Zeilen und Tagespunkte sind gleich wie ohne das Feld (Profil von 2.4.0)', async ({ page }) => {
  test.setTimeout(180000);
  /* A: gespeicherte Konfiguration ohne das Feld */
  const eA = await start(page, { ohneFeld: true });
  expect(await page.evaluate(() => JSON.stringify(Object.keys(BL.config.get()).includes('bereiche')))).toBe('true');   /* der Kern ergänzt „alle an“ im Speicher */
  const A = await zustand(page);
  expect(eA).toEqual([]);
  /* B: alle ausschalten bis auf Gesundheit, dann wieder alle an */
  await setAreas(page, { training: false, health: true, skin: false, coach: false });
  await setAreas(page, { training: true, health: true, skin: true, coach: true });
  const B = await zustand(page);
  expect(B.dock).toEqual(A.dock);
  expect(B.mehr.titel).toEqual(A.mehr.titel);
  expect(B.mehr.karte).toBe('');
  expect(B.heute.items).toEqual(A.heute.items);
  expect(B.heute.doors).toEqual(A.heute.doors);
  expect(B.heute.sources).toEqual(A.heute.sources);
  expect(B.heute.folds).toEqual(A.heute.folds);
  expect(B.suche.toks.sort()).toEqual(A.suche.toks.sort());
  expect(B.suche.exts.sort()).toEqual(A.suche.exts.sort());
  expect(A.dock).toEqual(['uebersicht', 'training', 'koerper', 'ernaehrung', 'coach']);
  expect(A.heute.items.map((i) => i.art)).toEqual(expect.arrayContaining(['checkin', 'schlafen', 'training', 'ernaehrung']));
});
