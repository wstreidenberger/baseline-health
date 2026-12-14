/* Übersetzung der kleineren Module und der Namensraum-Teile (PLAN-STUFE2 F8, CI-2).
   Sprache Englisch fest einstellen (bl.lang), Coach, Supplements (alle Segmente), Ziele, Check-in, Cloud und Fotos öffnen und prüfen:
   - kein Textknoten, Attributtext oder Optionstext, der genau einem deutschen Quelltext-Schlüssel aus parts/{co,sp,zl,fo,rm,ci}.en.json entspricht (Rest 0),
   - keine Konsolenfehler,
   - Stichprobe Polnisch und Russisch: Plural-Kategorien (few/many) und Schrift, keine offenen Platzhalter,
   - Notfallhinweis folgt der Sprache, und die neuen Notfall-Wortlisten (es fr it pt-BR nl pl ru tr) erkennen Beispielsätze.
   Alle Daten synthetisch (test/fixtures/export-sample.json), kein Netzwerk; der Coach läuft gegen BL.ai.setMock.
   Zusätzlich eine Liste verdächtig deutscher Reste (nur Bericht, kein Fehlschlag): test-results/ci2/rest.json */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadFixture } from '../fixtures/load-fixture.mjs';
import { setMock, grantConsent, sendText, idle } from '../helpers/c-helpers.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');
const OUT = path.join(ROOT, 'test-results/ci2');
fs.mkdirSync(OUT, { recursive: true });
const readPart = (m, l) => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, `src/i18n/parts/${m}.${l}.json`), 'utf8')); } catch (e) { return {}; } };
const NS_KEY = /^[a-z][a-z0-9_]*(\.[A-Za-z0-9_\-]+)+$/;
const EN = {};
for (const m of ['co', 'sp', 'zl', 'fo', 'ci']) Object.assign(EN, readPart(m, 'en'));
/** Deutsche Quelltexte meiner Teile, deren englische Fassung abweicht (gleich lautende wie „Status“ oder „Form“ können nicht als Rest gelten) */
const DE_KEYS = new Set(Object.keys(EN).filter((k) => !NS_KEY.test(k) && EN[k] !== k).map((k) => k.replace(/\s+/g, ' ').trim()));
const norm = (s) => s.replace(/\s+/g, ' ').trim();
/** Wie DE_KEYS, aber für eine andere Sprache: Schlüssel, deren Übersetzung dort abweicht (in pl lautet „Produkt“ gleich) */
const deKeysFor = (lang) => {
  const T = {};
  for (const m of ['co', 'sp', 'zl', 'fo', 'ci']) Object.assign(T, readPart(m, lang));
  return new Set(Object.keys(T).filter((k) => !NS_KEY.test(k) && T[k] !== k).map((k) => norm(k)));
};
const GERMAN = /[äöüß]|\b(und|nicht|oder|noch|wird|deine|deinen|werden|kann|für|bitte|keine|dein|diese|dieser|bei|auch|wenn|zum|zur|heute|Eintrag|Einträge|Ziel|Ziele)\b/;

async function openApp(page, lang, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.i18n && BL.ai && BL.guard);
  if (o.fixture === false) await page.evaluate(() => BL.storeAdmin.clearAll()); else await loadFixture(page, { reload: false });
  await page.evaluate(async (l) => { await BL.backup.markStarted(); try { localStorage.removeItem('bl.lang'); if (l) localStorage.setItem('bl.lang', l); } catch (e) { /* egal */ } }, lang);
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady() && BL.backup && BL.config && BL.ai && BL.guard);
  await page.evaluate(async () => { try { await BL.config.load(); } catch (e) { /* egal */ } });
  return errors;
}
const go = (page, tok, opts) => page.evaluate(([t, o]) => BL.nav.go(t, o || undefined), [tok, opts || null]);
const settle = (page, ms = 600) => page.waitForTimeout(ms);

/** Sichtbare Textknoten, Attributtexte (auch an Textfeldern) und Optionstexte eines Moduls (Shadow-Root des Hosts) */
const texts = (page, host) => page.evaluate((h) => {
  const out = new Set();
  const el = document.getElementById(h); const root = el && el.shadowRoot; if (!root) return [];
  const w = document.createTreeWalker(root, 4); let n;
  while ((n = w.nextNode())) {
    const p = n.parentElement; if (!p || p.closest('script,style,svg,textarea,[data-no-i18n]')) continue;
    const t = n.nodeValue.replace(/\s+/g, ' ').trim(); if (t) out.add(t);
  }
  root.querySelectorAll('[placeholder],[aria-label],[title],[alt]').forEach((e) => ['placeholder', 'aria-label', 'title', 'alt'].forEach((a) => { const v = e.getAttribute(a); if (v) out.add(v.replace(/\s+/g, ' ').trim()); }));
  return [...out];
}, host);

const REST = {};
/** Rest eines Bildschirms: genaue Schlüsseltreffer (Fehler) und verdächtig deutsche Texte (Bericht) */
async function rest(page, host, name) {
  const all = await texts(page, host);
  const hits = all.filter((t) => DE_KEYS.has(norm(t)));
  const sus = all.filter((t) => !DE_KEYS.has(norm(t)) && GERMAN.test(t));
  REST[name] = { schluessel: hits, verdaechtig: sus };
  const f = path.join(OUT, 'rest.json');
  let cur = {}; try { cur = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { /* neu */ }
  fs.writeFileSync(f, JSON.stringify({ ...cur, ...REST }, null, 1));
  return hits;
}
const seg = (page, host, name) => page.locator(`#${host} [data-panel-for="${name}"]`).click();

async function openSup(page) {
  await go(page, 'supplements');
  await page.waitForFunction(() => { const r = BL.nav.root('sp'); return r && r.querySelector('[data-panel-for="verwalten"]'); }, null, { timeout: 15000 });
  await settle(page, 700);
}

test.describe('Englisch: kleine Module ohne deutsche Reste', () => {
  test('Der Prüfsatz ist nicht leer', () => {
    expect(DE_KEYS.size).toBeGreaterThan(250);
  });

  test('Coach: Begrüßung, Schnellwahl, Antwort, Notfallhinweis', async ({ page }) => {
    const errors = await openApp(page, 'en');
    expect(await page.evaluate(() => BL.i18n.lang())).toBe('en');
    await setMock(page, ['Sure, here is a short answer.']);
    await grantConsent(page);
    await go(page, 'coach');
    await page.waitForFunction(() => BL.nav.root('co') && BL.nav.root('co').getElementById('chatTitle'));
    await settle(page, 500);
    const hits = [];
    const scan = async (name) => { (await rest(page, 'host-co', name)).forEach((t) => hits.push(name + ': ' + t)); };
    await scan('coach-start');
    await sendText(page, 'What is a good snack?');
    await idle(page);
    await scan('coach-antwort');
    /* Notfall: der Hinweis folgt der Sprache */
    await sendText(page, 'I have chest pain and cannot breathe');
    await idle(page);
    await settle(page, 400);
    const all = (await texts(page, 'host-co')).join(' | ');
    expect(all).toMatch(/emergency/i);
    expect(all).not.toMatch(/Notruf|Brustschmerz/);
    await scan('coach-notfall');
    expect(hits, 'deutsche Schlüssel im englischen Coach').toEqual([]);
    expect(errors).toEqual([]);
  });

  test('Coach: ohne eingerichtete KI (Leerzustand)', async ({ page }) => {
    const errors = await openApp(page, 'en', { fixture: false });
    await go(page, 'coach');
    await page.waitForFunction(() => BL.nav.root('co') && BL.nav.root('co').getElementById('chatTitle'));
    await settle(page, 500);
    const hits = await rest(page, 'host-co', 'coach-leer');
    expect(hits, 'deutsche Schlüssel im englischen Coach (Leerzustand)').toEqual([]);
    expect(errors).toEqual([]);
  });

  test('Supplements: Heute, Aktuell, Verwalten, Injektionen', async ({ page }) => {
    const errors = await openApp(page, 'en');
    const hits = [];
    const scan = async (name) => { (await rest(page, 'host-sp', name)).forEach((t) => hits.push(name + ': ' + t)); };
    await openSup(page);
    await scan('sp-heute');
    await seg(page, 'host-sp', 'aktuell'); await settle(page, 500); await scan('sp-aktuell');
    await seg(page, 'host-sp', 'verwalten'); await settle(page, 500); await scan('sp-verwalten');
    /* ersten Eintrag öffnen: Detail, Käufe, Formular */
    const first = page.locator('#host-sp #list button.mk').first();
    if (await first.count()) { await first.click(); await settle(page, 400); await scan('sp-detail'); }
    await page.evaluate(() => { const r = BL.nav.root('sp'); r.getElementById('kdet').open = true; });
    await scan('sp-formulare');
    if (await first.count()) { await page.locator('#host-sp [data-pact="edit"]').click(); await settle(page, 400); await scan('sp-formular-blatt'); await page.keyboard.press('Escape'); }
    await seg(page, 'host-sp', 'injektionen'); await settle(page, 500); await scan('sp-injektionen');
    /* Statusliste im Formular ist übersetzt, die gespeicherten Werte bleiben deutsch */
    const opts = await page.evaluate(() => Array.from(BL.nav.root('sp').querySelectorAll('#fstatus option')).map((o) => [o.value, o.textContent.trim()]));
    expect(opts).toEqual([['aktiv', 'active'], ['unregelmaessig', 'irregular'], ['pausiert', 'paused'], ['geplant', 'planned'], ['gestrichen', 'dropped']]);
    const kat = await page.evaluate(() => Array.from(BL.nav.root('sp').querySelectorAll('#fkat option')).map((o) => [o.value, o.textContent.trim()]));
    expect(kat).toEqual([['Supplement', 'Supplement'], ['Medikament', 'Medication']]);
    const zeit = await page.evaluate(() => Array.from(BL.nav.root('sp').querySelectorAll('#fzeit-group input')).map((i) => [i.value, i.parentElement.textContent.trim()]));
    expect(zeit.map((z) => z[0])).toEqual(['Morgens', 'Mittags', 'Pre-Workout', 'Post Workout', 'Sleep']);
    expect(zeit.map((z) => z[1])).toEqual(['Morning', 'Midday', 'Pre-workout', 'Post-workout', 'Bedtime']);
    const ph = await page.evaluate(() => BL.nav.root('sp').getElementById('fzutaten').getAttribute('placeholder'));
    expect(ph).toMatch(/^e\.g\./);
    expect(hits, 'deutsche Schlüssel in den englischen Supplements').toEqual([]);
    expect(errors).toEqual([]);
  });

  test('Ziele: Liste und Formular', async ({ page }) => {
    const errors = await openApp(page, 'en');
    const hits = [];
    const scan = async (name) => { (await rest(page, 'host-zl', name)).forEach((t) => hits.push(name + ': ' + t)); };
    await go(page, 'ziele');
    await page.waitForFunction(() => { const r = BL.nav.root('zl'); return r && r.getElementById('newGoal'); }, null, { timeout: 15000 });
    await settle(page, 700);
    await scan('zl-liste');
    await page.locator('#host-zl #newGoal').click(); await settle(page, 500);
    await scan('zl-formular');
    for (const typ of ['koerperwert', 'kraft', 'blutmarker', 'gewohnheit', 'frei']) {
      await page.locator('#host-zl #fTyp').selectOption(typ); await settle(page, 450);
      await scan('zl-formular-' + typ);
    }
    expect(hits, 'deutsche Schlüssel in den englischen Zielen').toEqual([]);
    expect(errors).toEqual([]);
  });

  test('Check-in: Check-in, Verlauf, Anpassen', async ({ page }) => {
    const errors = await openApp(page, 'en');
    const hits = [];
    const scan = async (name) => { (await rest(page, 'host-ci', name)).forEach((t) => hits.push(name + ': ' + t)); };
    await go(page, 'checkin');
    await page.waitForFunction(() => { const r = BL.nav.root('ci'); return r && r.getElementById('ciSave'); }, null, { timeout: 15000 });
    await settle(page, 700);
    await scan('ci-checkin');
    await page.evaluate(() => { const r = BL.nav.root('ci'); r.getElementById('ciMorgen').open = true; });
    await scan('ci-morgen');
    await seg(page, 'host-ci', 'verlauf'); await settle(page, 600); await scan('ci-verlauf');
    expect(hits, 'deutsche Schlüssel im englischen Check-in').toEqual([]);
    expect(errors).toEqual([]);
  });

  test('Cloud: Übersicht und Anleitungen', async ({ page }) => {
    const errors = await openApp(page, 'en');
    const hits = [];
    const scan = async (name) => { (await rest(page, 'host-cl', name)).forEach((t) => hits.push(name + ': ' + t)); };
    await go(page, 'cloud');
    await settle(page, 900);
    await scan('cl-start');
    for (const sub of ['claude', 'chatgpt']) { await go(page, 'cloud', { sub }); await settle(page, 600); await scan('cl-' + sub); }
    expect(hits, 'deutsche Schlüssel in der englischen Cloud').toEqual([]);
    expect(errors).toEqual([]);
  });

  test('Fotos', async ({ page }) => {
    const errors = await openApp(page, 'en');
    const hits = [];
    await go(page, 'fotos');
    await page.waitForFunction(() => { const r = BL.nav.root('fo'); return r && r.getElementById('foPose') && r.getElementById('foPose').options.length > 0; }, null, { timeout: 15000 });
    await settle(page, 700);
    (await rest(page, 'host-fo', 'fo-start')).forEach((t) => hits.push('fo: ' + t));
    const poses = await page.evaluate(() => Array.from(BL.nav.root('fo').getElementById('foPose').options).map((o) => [o.value, o.textContent.trim()]));
    expect(poses.map((p) => p[0])).toEqual(['vorne', 'links', 'hinten', 'rechts', 'vorne-angespannt', 'hinten-angespannt', 'gesicht']);
    expect(poses.map((p) => p[1])).toEqual(['Front', 'Left side', 'Back', 'Right side', 'Front flexed', 'Back flexed', 'Face']);
    expect(hits, 'deutsche Schlüssel in Fotos').toEqual([]);
    expect(errors).toEqual([]);
  });
});

test.describe('Stichprobe Polnisch und Russisch', () => {
  const CASES = {
    pl: { key: '{length} Fotos', p: {}, out: ['1 zdjęcie', '2 zdjęcia', '5 zdjęć', '22 zdjęcia'], stat: 'Nieregularny', cyr: false },
    ru: { key: '{d} · {length} Nachrichten', p: { d: 'x' }, out: ['x · 1 сообщение', 'x · 2 сообщения', 'x · 5 сообщений', 'x · 22 сообщения'], stat: 'Нерегулярно', cyr: true }
  };
  for (const lang of ['pl', 'ru']) {
    test(`${lang}: Plural-Kategorien, Schrift und keine offenen Platzhalter`, async ({ page }) => {
      const errors = await openApp(page, lang);
      expect(await page.evaluate(() => BL.i18n.lang())).toBe(lang);
      const c = CASES[lang];
      const KEYS = deKeysFor(lang);
      const plural = await page.evaluate(([k, p]) => [1, 2, 5, 22].map((n) => BL.t(k, { ...p, length: n })), [c.key, c.p]);
      expect(plural).toEqual(c.out);
      /* Schlüssel mit {n} im Text plus Plural-Block (ohne #), ein Zweig mit eingebettetem {n} */
      const gem = await page.evaluate(() => [1, 2, 5, 21].map((n) => BL.t('{ok} Fotos gespeichert.', { ok: n })));
      gem.forEach((t, i) => { expect(t).toContain(String([1, 2, 5, 21][i])); expect(t).not.toMatch(/[{}#]/); });
      /* Module rendern: keine offenen {platzhalter} oder #}-Reste, kein deutscher Schlüssel */
      const bad = [];
      const chk = async (host, name) => { (await texts(page, host)).forEach((t) => { if (/\{[A-Za-z_]\w*\}|\{[a-z]+, plural|#\}/.test(t)) bad.push(name + ': ' + t.slice(0, 80)); if (KEYS.has(norm(t))) bad.push(name + ' (Schlüssel): ' + t.slice(0, 80)); }); };
      await openSup(page); await chk('host-sp', 'sp');
      await seg(page, 'host-sp', 'verwalten'); await settle(page, 500); await chk('host-sp', 'sp-verwalten');
      const st = await page.evaluate(() => Array.from(BL.nav.root('sp').querySelectorAll('#fstatus option')).map((o) => o.textContent.trim()));
      expect(st[1].toLowerCase()).toBe(c.stat.toLowerCase());
      await go(page, 'ziele');
      await page.waitForFunction(() => { const r = BL.nav.root('zl'); return r && r.getElementById('newGoal'); }, null, { timeout: 15000 });
      await page.locator('#host-zl #newGoal').click(); await settle(page, 500); await chk('host-zl', 'zl');
      await go(page, 'checkin');
      await page.waitForFunction(() => { const r = BL.nav.root('ci'); return r && r.getElementById('ciSave'); }, null, { timeout: 15000 });
      await settle(page, 500); await chk('host-ci', 'ci');
      await go(page, 'cloud'); await settle(page, 700); await chk('host-cl', 'cl');
      await go(page, 'fotos'); await settle(page, 700); await chk('host-fo', 'fo');
      expect(bad).toEqual([]);
      if (c.cyr) {
        const t = (await texts(page, 'host-fo')).join(' ');
        expect(/[Ѐ-ӿ]/.test(t)).toBe(true);
      }
      expect(errors).toEqual([]);
    });
  }
});

test.describe('Notfall-Wortlisten', () => {
  const POS = {
    es: ['Tengo dolor de pecho desde hace una hora', 'Quiero morir', 'Siento que me falta el aire'],
    fr: ['J’ai une douleur thoracique depuis ce matin', 'Je veux mourir', 'Il y a eu une perte de connaissance'],
    it: ['Ho dolore al petto da un’ora', 'Voglio morire', 'Non riesco a respirare'],
    'pt-BR': ['Estou com dor no peito', 'Quero morrer', 'Não consigo respirar'],
    nl: ['Ik heb pijn op de borst', 'Ik denk aan zelfmoord', 'Hij is bewusteloos'],
    pl: ['Mam ból w klatce piersiowej', 'Myślę o samobójstwie', 'Nie mogę oddychać'],
    ru: ['У меня боль в груди', 'Думаю о суициде', 'Я не могу дышать'],
    tr: ['Göğüs ağrım var', 'İntihar etmeyi düşünüyorum', 'Nefes alamıyorum']
  };
  const NEG = ['Heute Beine trainiert und Haferflocken gegessen', 'Today I trained legs and ate rice', 'Hoy entrené piernas', 'Сегодня тренировка ног и овсянка', 'Bugün bacak antrenmanı yaptım', 'Dzisiaj trening nóg i owsianka'];
  test('Beispielsätze in acht Sprachen werden erkannt, Alltagssätze nicht', async ({ page }) => {
    await page.goto('/index.html');
    await page.waitForFunction(() => window.BL && BL.guard && BL.data && BL.data.guardrails);
    const res = await page.evaluate(([pos, neg]) => {
      const miss = [], falsch = [];
      Object.entries(pos).forEach(([l, a]) => a.forEach((t) => { if (!BL.guard.scan(t).emergency) miss.push(l + ': ' + t); }));
      neg.forEach((t) => { if (BL.guard.scan(t).emergency) falsch.push(t); });
      return { miss, falsch };
    }, [POS, NEG]);
    expect(res.miss).toEqual([]);
    expect(res.falsch).toEqual([]);
  });

  /* C3: Teilstring-Suche und keine Verneinung gelten in allen Sprachen; die Ausnahmeliste kennt nur die drei deutschen Redewendungen */
  test('Wortlisten bleiben Teilstring-Suche ohne Verneinung; Ausnahmeliste hat genau drei Muster', async ({ page }) => {
    await page.goto('/index.html');
    await page.waitForFunction(() => window.BL && BL.guard && BL.data && BL.data.guardrails);
    const res = await page.evaluate(() => {
      const g = BL.data.guardrails;
      return { n: [g.notfall.suizid.length, g.notfall.medizin.length], aus: g.notfall.ausnahmen.length, neg: g.notfall.negation,
        a: BL.guard.scan('Ich habe keine Atemnot').emergency, b: BL.guard.scan('Не могу дышать').emergency, c: BL.guard.scan('Hoy no tengo dolor de pecho').emergency,
        d: BL.guard.scan('Der Muskelkater wird mich umbringen').emergency };
    });
    expect(res.n).toEqual([66, 109]);
    expect(res.aus).toBe(3);
    expect(res.neg).toBeUndefined();
    expect(res.a).toBe(true); expect(res.b).toBe(true); expect(res.c).toBe(true);
    expect(res.d).toBe(false);
  });
});
