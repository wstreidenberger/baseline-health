/* BF-Hinweis und AR-Hinweis: Hinweis zur Schulter an den alten Darstellungen „Butterfly“ und „Aufrechtes Rudern Kabel“ (BL.exvis, Blatt „Ablauf“).
   Bilder für die Sichtprüfung nur, wenn EXVIS_SHOTS auf einen Ordner außerhalb des Repos zeigt. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const SHOTS = process.env.EXVIS_SHOTS || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

/* Wortlaut fest nach BF-E2 (de) und BF-E3 (en); nicht aus dem Code gelesen */
const DE = {
  titel: 'Hinweis zur Schulter',
  text: 'Zum Pec Deck schreibt die Fachorganisation ACE (American Council on Exercise): Diese Übung soll man Kunden nur mit Vorsicht empfehlen. Sie bringt die Schulter in Abspreizung und Außendrehung (Abduktion und Außenrotation). ACE nennt das eine verletzliche Stellung für das Gelenk, vor allem für seine vorderen Strukturen. ACE rät Trainern, die Übung bei Kunden nicht einzusetzen, die eine Funktionsstörung der Schulter haben oder hatten. ACE beschreibt die Maschine mit Polstern, an denen die Ellbogen anliegen; das Bild hier zeigt Griffe.',
  quelle: 'Quelle: ACE Certified News, „What are the Top 3 Most Effective Chest Exercises?“, Abschnitt „Pec Deck“.',
};
/* Wortlaut fest nach AR-E2 (de) und AR-E3 (en) */
const AR_DE = {
  titel: 'Hinweis zur Schulter',
  text: 'Zum aufrechten Rudern schreibt die Fachorganisation ACE (American Council on Exercise): Der Griff von oben an der Stange dreht die Schultern nach innen (Innenrotation). Dadurch geht beim Heben der Ellbogen meist der Platz aus. Jedes Mal, wenn man in dieser Stellung Gewicht hebt, werden laut ACE Sehnen und Nerven eingeklemmt, und der Kopf des Oberarmknochens stößt oben an der Schulter gegen das Schultereckgelenk. ACE führt die Übung in einer Liste von Übungen, die möglicherweise nicht die sicherste Wahl sind, und nennt als Ersatz das Seitheben mit Kurzhanteln. ACE spricht von einer Stange im Griff von oben; einen Kabelzug nennt der Artikel nicht. Das Bild hier zeigt die Übung am Kabelzug.',
  quelle: 'Quelle: ACE Expert Article, „Train This, Not That: The Upper-body Edition“ (Shana Verstegen), Abschnitt „Upright row“.',
};
const AR_EN = {
  titel: 'Note on the shoulder',
  text: 'About the upright row, the American Council on Exercise (ACE), a professional body, writes that grabbing the bar in an overhand grip causes the shoulders to become internally rotated (turned inward). Because of this, you tend to run out of space while raising your elbows. According to ACE, every time you raise weight in this internally rotated position, tendons and nerves are pinched while the head of the humerus (upper arm bone) bangs up against the acromioclavicular joint at the top of the shoulder. ACE lists the exercise among those that may not be the safest option and names dumbbell lateral raises as a replacement. ACE refers to a bar in an overhand grip and does not mention a cable; the picture here shows the exercise on a cable machine.',
  quelle: 'Source: ACE expert article, “Train This, Not That: The Upper-body Edition” (Shana Verstegen), section “Upright row”.',
};
const EN = {
  titel: 'Note on the shoulder',
  text: 'About the pec deck, the American Council on Exercise (ACE), a professional body, writes that recommending this exercise to clients should be approached with caution. It places the shoulder in abduction and external rotation (arm out to the side and turned outward). ACE calls this a vulnerable position for the joint, especially its anterior (front) structures. ACE says fitness professionals should avoid using the exercise with clients who have a history of shoulder dysfunction. ACE describes the machine with pads that the elbows rest against; the picture here shows handles.',
  quelle: 'Source: ACE Certified News, “What are the Top 3 Most Effective Chest Exercises?”, section “Pec Deck”.',
};

/* H6: Wortlaut fest nach Bauplan H6 (docs/PLAN-EXVIS-2.md, Abschnitt „Texte“); nicht aus dem Code gelesen */
const BS_DE = {
  titel: 'Hinweis zum Knie',
  text: 'Zwei Fachorganisationen sehen den Beinstrecker unterschiedlich. ACE (American Council on Exercise) schreibt 2015 in einem Fachartikel für Trainer: Die Last liegt weit unten am Bein, nahe den Knöcheln. Das bringt ein sehr großes Drehmoment auf das Knie und kann möglicherweise Bänder und Knorpel im Knie verletzen. ACE nennt als Ersatz Kniebeugen. Die NSCA (National Strength and Conditioning Association) schreibt 2017 in ihrer Vierteljahresschrift für Personal Trainer: Für das vordere Kreuzband scheint der Beinstrecker nicht unsicherer zu sein als Gehen. Viele Einwände gegen die Übung bei gesunden Menschen aus Sorge um das vordere Kreuzband seien unbegründet. Bei Menschen mit Beschwerden sollen Übungsauswahl und Bewegungsumfang nach der Empfehlung einer Physiotherapeutin oder einer medizinischen Fachperson angepasst werden. Zum Knorpel sagt der NSCA-Artikel nichts.',
  quelle: 'Quellen: ACE Expert Article, „Train This, Not That: The Leg Edition“ (Shana Verstegen, 2015), Abschnitt „Seated Leg Extension“; NSCA Personal Training Quarterly 4 (4), „Are the Seated Leg Extension, Leg Curl, and Adduction Machine Exercises Non-Functional or Risky?“ (Andrew Vigotsky, Nick Tumminello, 2017).',
};
const BS_EN = {
  titel: 'Note on the knee',
  text: 'Two professional organizations see the leg extension differently. ACE (American Council on Exercise) wrote in 2015, in an expert article for trainers: The load is on the far end of the leg, near the ankles. This places a tremendous amount of torque on the knee and can potentially cause injury to ligaments and cartilage in the knee. ACE names squats as a replacement. The NSCA (National Strength and Conditioning Association) wrote in 2017, in its quarterly publication for personal trainers: Knee extensions do not appear to be any more unsafe for the ACL than walking. Many arguments against the exercise in healthy people out of concern for the ACL are unfounded. For people with symptoms, exercise selection and range of motion should be tailored as recommended by a physical therapist or medical professional. The NSCA article says nothing about cartilage.',
  quelle: 'Sources: ACE Expert Article, “Train This, Not That: The Leg Edition” (Shana Verstegen, 2015), section “Seated Leg Extension”; NSCA Personal Training Quarterly 4 (4), “Are the Seated Leg Extension, Leg Curl, and Adduction Machine Exercises Non-Functional or Risky?” (Andrew Vigotsky, Nick Tumminello, 2017).',
};
const AD_DE = {
  titel: 'Hinweis zum unteren Rücken',
  text: 'Zwei Fachorganisationen sehen die Adduktoren-Maschine unterschiedlich. ACE (American Council on Exercise) schreibt 2015 in einem Fachartikel für Trainer über die sitzenden Maschinen für Adduktoren und Abduktoren: Das Training im Sitzen hat im Alltag wenig Nutzen und kann den unteren Rücken übermäßig belasten. ACE nennt als Ersatz Step-ups und seitliches Gehen mit Band. Die NSCA (National Strength and Conditioning Association) schreibt 2017 in ihrer Vierteljahresschrift für Personal Trainer: Krafttraining kann das Risiko von Sport- und Überlastungsverletzungen senken. Übungen, die die Adduktoren kräftigen, seien deshalb im Krafttraining vertretbar. Der Artikel behandelt ausdrücklich die sitzende Adduktoren-Maschine. Zum unteren Rücken sagt der NSCA-Artikel nichts.',
  quelle: 'Quellen: ACE Expert Article, „Train This, Not That: The Leg Edition“ (Shana Verstegen, 2015), Abschnitt „Seated Hip Adduction/Abduction“; NSCA Personal Training Quarterly 4 (4), „Are the Seated Leg Extension, Leg Curl, and Adduction Machine Exercises Non-Functional or Risky?“ (Andrew Vigotsky, Nick Tumminello, 2017).',
};
const AD_EN = {
  titel: 'Note on the lower back',
  text: 'Two professional organizations see the adduction machine differently. ACE (American Council on Exercise) wrote in 2015, in an expert article for trainers, about the seated adduction and abduction machines: Training these movements from a seated position has little functional use in real life and can put an excessive strain on the lower back. ACE names step-ups and side band walks as replacements. The NSCA (National Strength and Conditioning Association) wrote in 2017, in its quarterly publication for personal trainers: Strength training can help reduce the risk of sports injury and overuse injury. Exercises that strengthen the adductors are therefore reasonable to include in a resistance training program. The article explicitly covers the seated hip adductor machine. The NSCA article says nothing about the lower back.',
  quelle: 'Sources: ACE Expert Article, “Train This, Not That: The Leg Edition” (Shana Verstegen, 2015), section “Seated Hip Adduction/Abduction”; NSCA Personal Training Quarterly 4 (4), “Are the Seated Leg Extension, Leg Curl, and Adduction Machine Exercises Non-Functional or Risky?” (Andrew Vigotsky, Nick Tumminello, 2017).',
};
const AB_DE = {
  titel: 'Hinweis zum unteren Rücken',
  text: 'Die Fachorganisation ACE (American Council on Exercise) schreibt 2015 in einem Fachartikel für Trainer über die sitzenden Maschinen für Adduktoren und Abduktoren: Das Training im Sitzen hat im Alltag wenig Nutzen und kann den unteren Rücken übermäßig belasten. ACE nennt als Ersatz Step-ups und seitliches Gehen mit Band. Ein Artikel der NSCA (National Strength and Conditioning Association) von 2017 kommt beim Beinstrecker und bei der Adduktoren-Maschine zu einem anderen Schluss als ACE. Die Abduktoren-Maschine behandelt er nicht.',
  quelle: 'Quellen: ACE Expert Article, „Train This, Not That: The Leg Edition“ (Shana Verstegen, 2015), Abschnitt „Seated Hip Adduction/Abduction“; NSCA Personal Training Quarterly 4 (4), „Are the Seated Leg Extension, Leg Curl, and Adduction Machine Exercises Non-Functional or Risky?“ (Andrew Vigotsky, Nick Tumminello, 2017).',
};
const AB_EN = {
  titel: 'Note on the lower back',
  text: 'The professional organization ACE (American Council on Exercise) wrote in 2015, in an expert article for trainers, about the seated adduction and abduction machines: Training these movements from a seated position has little functional use in real life and can put an excessive strain on the lower back. ACE names step-ups and side band walks as replacements. A 2017 article by the NSCA (National Strength and Conditioning Association) reaches a different conclusion than ACE on the leg extension and the adduction machine. It does not cover the abduction machine.',
  quelle: 'Sources: ACE Expert Article, “Train This, Not That: The Leg Edition” (Shana Verstegen, 2015), section “Seated Hip Adduction/Abduction”; NSCA Personal Training Quarterly 4 (4), “Are the Seated Leg Extension, Leg Curl, and Adduction Machine Exercises Non-Functional or Risky?” (Andrew Vigotsky, Nick Tumminello, 2017).',
};

async function prepare(page, name, { theme = 'dark', width = 390, lang = '' } = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.setViewportSize({ width, height: 844 });
  await page.addInitScript((th) => { try { localStorage.setItem('bl.theme', th); } catch (e) { /* egal */ } }, theme);
  if (lang) await page.addInitScript((l) => { try { localStorage.setItem('bl.lang', l); } catch (e) { /* egal */ } }, lang);
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && window.BL.exvis && window.BL.storeAdmin);
  await loadFixture(page, { reload: false });
  await page.evaluate(async (n) => {
    const db = await BL.store();
    const snap = await db.doc('config/plan').get(); const plan = snap.data();
    plan.catalog[n] = plan.catalog[n] || { grp: 'Brust', sets: 3, rest: 90, warm: 0, type: 'C', step: 2 };
    await db.doc('config/plan').set(plan);
    const d = new Date(); const p = (x) => String(x).padStart(2, '0');
    const today = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    await db.doc('sessions/bf-offen').set({ id: 'bf-offen', n: 99997, date: today, finished: false, variants: {}, idx: 0, mode: 'focus',
      ex: [{ grp: 'Brust', name: n, warmup: false, sets: [{ tag: '1', kg: 10, reps: 10 }] }], t: Date.now() });
    try { localStorage.removeItem('tl-cache'); localStorage.removeItem('tl-pend'); } catch (e) { /* egal */ }
  }, name);
  await page.goto('/index.html#training');
  await page.waitForFunction(() => window.BL && window.BL.nav && document.getElementById('dock'));
  return errors;
}
async function openSheet(page) {
  const btn = page.locator('.focus [data-exvis]').first();
  await expect(btn).toBeVisible({ timeout: 15000 });
  await btn.click();
  const sheet = page.locator('#sheet .sheet');
  await expect(sheet).toBeVisible();
  return sheet;
}
const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(700); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); } };

test.describe('BF-Hinweis: alte Butterfly-Darstellung', () => {
  test('BL.exvis.html("Butterfly"): Block mit Titel, Text und Quelle, zeichengenau (de)', async ({ page }) => {
    await page.goto('/index.html');
    await page.waitForFunction(() => window.BL && window.BL.exvis);
    const r = await page.evaluate(() => {
      const box = document.createElement('div'); box.innerHTML = BL.exvis.html('Butterfly', { grp: 'Brust' });
      const hw = box.querySelectorAll('[data-xv-hinweis]');
      const el = hw[0];
      return {
        n: hw.length, attr: el && el.getAttribute('data-xv-hinweis'), cls: el && el.className,
        kids: el ? Array.from(el.children).map((c) => ({ tag: c.tagName, nodes: c.childNodes.length, type: c.firstChild && c.firstChild.nodeType, text: c.textContent })) : [],
        hinweis: BL.exvis.resolve('Butterfly', { grp: 'Brust' }).hinweis,
        order: (() => { const x = box.querySelector('.xv'); return Array.from(x.children).map((c) => c.className || c.tagName); })(),
        note: BL.exvis.map['Butterfly'].n,
      };
    });
    expect(r.n).toBe(1);
    expect(r.attr).toBe('schulter');
    expect(r.cls).toBe('xv-hw');
    expect(r.kids.map((k) => k.text)).toEqual([DE.titel, DE.text, DE.quelle]);
    for (const k of r.kids) { expect(k.nodes, 'genau ein Textknoten').toBe(1); expect(k.type).toBe(3); }
    expect(r.hinweis).toEqual({ titel: DE.titel, text: DE.text, quelle: DE.quelle });
    /* Reihenfolge: Bühne, Hinweis, Körperkarte */
    const i = (c) => r.order.indexOf(c);
    expect(i('xv-stage')).toBeGreaterThanOrEqual(0);
    expect(i('xv-hw')).toBe(i('xv-stage') + 1);
    expect(i('xv-map')).toBeGreaterThan(i('xv-hw'));
    /* BF-E4: die Technikzeile bleibt zeichengleich */
    expect(r.note).toBe('Pec-Deck: Hände an den Griffen, die Arme bleiben waagerecht und bewegen sich im Bogen (Ansicht von oben).');
  });

  test('Von allen Namen tragen genau „Abduktoren“, „Adduktoren“, „Aufrechtes Rudern Kabel“, „Beinstrecker“ und „Butterfly“ einen Hinweis; Ersatzvorlage und unbekannter Name keinen', async ({ page }) => {
    await page.goto('/index.html');
    await page.waitForFunction(() => window.BL && window.BL.exvis);
    const r = await page.evaluate(() => {
      const mit = BL.exvis.names.filter((n) => BL.exvis.resolve(n, { grp: 'Brust' }).hinweis);
      const frei = (n, e) => { const h = BL.exvis.html(n, e); return { has: h.indexOf('data-xv-hinweis') >= 0, hinweis: BL.exvis.resolve(n, e).hinweis }; };
      /* BF-5 (a): das HTML selbst, als Elemente geprüft (die CSS-Regel im <style> zählt nicht) */
      const elem = (n, e) => { const box = document.createElement('div'); box.innerHTML = BL.exvis.html(n, e); return !!(box.querySelector('[data-xv-hinweis]') || box.querySelector('.xv-hw')); };
      const htmlMit = BL.exvis.names.filter((n) => elem(n, { grp: 'Brust' }));
      const fuenf = ['Abduktoren', 'Adduktoren', 'Aufrechtes Rudern Kabel', 'Beinstrecker', 'Butterfly'];
      const htmlGeprueft = BL.exvis.names.filter((n) => !fuenf.includes(n)).length;
      const htmlFrei = { ersatz: elem('Spezial Zug', { grp: 'Brust' }), unbekannt: elem('Gibt es nicht', {}), butterfly: elem('Butterfly', { grp: 'Brust' }) };
      return { mit, htmlMit, htmlGeprueft, htmlFrei, ersatz: frei('Spezial Zug', { grp: 'Brust' }), unbekannt: frei('Gibt es nicht', {}), anzahl: BL.exvis.names.length };
    });
    const fuenf = ['Abduktoren', 'Adduktoren', 'Aufrechtes Rudern Kabel', 'Beinstrecker', 'Butterfly'];
    expect([...r.mit].sort()).toEqual(fuenf);
    expect([...r.htmlMit].sort()).toEqual(fuenf);
    expect(r.htmlGeprueft).toBeGreaterThan(40);
    expect(r.htmlGeprueft).toBe(r.anzahl - 5);
    expect(r.htmlFrei).toEqual({ ersatz: false, unbekannt: false, butterfly: true });
    expect(r.anzahl).toBeGreaterThan(40);
    expect(r.ersatz).toEqual({ has: false, hinweis: null });
    expect(r.unbekannt).toEqual({ has: false, hinweis: null });
  });

  for (const theme of ['light', 'dark']) for (const width of [390, 320]) {
    test(`Blatt „Ablauf“, ${theme}, ${width} px: Block sichtbar über der Körperkarte, kein Querscrollen, Kontrast >= 4,5`, async ({ page }) => {
      const errors = await prepare(page, 'Butterfly', { theme, width });
      const sheet = await openSheet(page);
      const hw = sheet.locator('.xv-hw[data-xv-hinweis="schulter"]');
      await expect(hw).toHaveCount(1);
      await expect(hw).toBeVisible();
      await expect(hw.locator('b')).toHaveText(DE.titel);
      await expect(hw.locator('p')).toHaveText(DE.text);
      await expect(hw.locator('small')).toHaveText(DE.quelle);
      await expect(sheet.locator('.xv-tech li')).toHaveCount(3);
      await expect(sheet.locator('.xv-tech li').nth(2)).toHaveText('Pec-Deck: Hände an den Griffen, die Arme bleiben waagerecht und bewegen sich im Bogen (Ansicht von oben).');
      /* über der Körperkarte, unter der Bühne */
      const pos = await sheet.evaluate((sh) => {
        const y = (s) => sh.querySelector(s).getBoundingClientRect();
        return { stageBottom: y('.xv-stage').bottom, hwTop: y('.xv-hw').top, hwBottom: y('.xv-hw').bottom, mapTop: y('.xv-map').top };
      });
      expect(pos.hwTop).toBeGreaterThanOrEqual(pos.stageBottom - 1);
      expect(pos.mapTop).toBeGreaterThanOrEqual(pos.hwBottom - 1);
      /* kein Querscrollen, nichts ragt aus dem Blatt */
      const ov = await sheet.evaluate((sh) => {
        const out = { sheet: sh.scrollWidth - sh.clientWidth, doc: document.documentElement.scrollWidth - document.documentElement.clientWidth, wide: [] };
        const r = sh.getBoundingClientRect();
        sh.querySelectorAll('.xv-hw, .xv-hw *').forEach((e) => { const b = e.getBoundingClientRect(); if (b.width && (b.right > r.right + 1 || b.left < r.left - 1)) out.wide.push(e.tagName); });
        return out;
      });
      expect(ov.sheet).toBeLessThanOrEqual(0); expect(ov.doc).toBeLessThanOrEqual(0); expect(ov.wide).toEqual([]);
      /* Kontrast aus berechneten Farben (Hintergrund: Blockfläche über der nächsten deckenden Fläche) und Schriftgröße */
      const k = await hw.evaluate((el) => {
        const cv = document.createElement('canvas'); cv.width = cv.height = 1; const cx = cv.getContext('2d', { willReadFrequently: true });
        const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
        const over = (f, b) => [0, 1, 2].map((i) => f[i] * f[3] + b[i] * (1 - f[3])).concat([1]);
        let bg = [255, 255, 255, 1]; const chain = []; for (let e = el; e; e = e.parentElement) chain.unshift(e);
        let flaeche = bg; /* Fläche des Blatts hinter dem Block (ohne die Fläche des Blocks selbst) */
        for (const e of chain) { const c = rgba(getComputedStyle(e).backgroundColor); if (c[3] > 0) bg = over(c, bg); if (e !== el) flaeche = bg; }
        const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
        const ratio = (a, b) => { const l1 = lum(a), l2 = lum(b); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); };
        const out = {};
        for (const s of ['b', 'p', 'small']) { const n = el.querySelector(s); const cs = getComputedStyle(n); out[s] = { ratio: ratio(over(rgba(cs.color), bg), bg), px: parseFloat(cs.fontSize) }; }
        const cs = getComputedStyle(el); out.rand = { w: parseFloat(cs.borderLeftWidth), ratio: ratio(over(rgba(cs.borderLeftColor), flaeche), flaeche) };
        return out;
      });
      for (const s of ['b', 'p', 'small']) { expect(k[s].ratio, `Kontrast ${s}`).toBeGreaterThanOrEqual(4.5); expect(k[s].px, `Schrift ${s}`).toBeGreaterThanOrEqual(12.5); }
      expect(k.rand.w).toBeGreaterThanOrEqual(3);
      expect(k.rand.ratio, 'Kontrast linker Rand gegen die Blattfläche').toBeGreaterThanOrEqual(3);
      await shot(page, `butterfly-${theme}-${width}`);
      expect(errors).toEqual([]);
    });
  }

  test('Englisch, 390 px: Titel, Text und Quelle zeichengenau nach BF-E3, kein deutscher Rest im Block', async ({ page }) => {
    const errors = await prepare(page, 'Butterfly', { theme: 'light', width: 390, lang: 'en' });
    const sheet = await openSheet(page);
    const hw = sheet.locator('.xv-hw[data-xv-hinweis="schulter"]');
    await expect(hw).toBeVisible();
    await expect(hw.locator('b')).toHaveText(EN.titel);
    await expect(hw.locator('p')).toHaveText(EN.text);
    await expect(hw.locator('small')).toHaveText(EN.quelle);
    const txt = await hw.innerText();
    expect(txt).not.toMatch(/Hinweis|Fachorganisation|Quelle|Schulter|Übung|Griffe|Abschnitt/);
    await shot(page, 'butterfly-en-390');
    expect(errors).toEqual([]);
  });

  test('Neue Darstellung („Brustmaschine eng“) zeigt keinen Block', async ({ page }) => {
    const errors = await prepare(page, 'Brustmaschine eng');
    const sheet = await openSheet(page);
    await expect(sheet.locator('.xv2')).toHaveCount(1);
    await expect(sheet.locator('.xv-hw')).toHaveCount(0);
    await expect(sheet.locator('[data-xv-hinweis]')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  /* ---- AR-Hinweis: „Aufrechtes Rudern Kabel“ (AR-E4) ---- */
  test('BL.exvis.html("Aufrechtes Rudern Kabel"): Block mit Titel, Text und Quelle, zeichengenau (de); Technikzeilen unverändert', async ({ page }) => {
    await page.goto('/index.html');
    await page.waitForFunction(() => window.BL && window.BL.exvis);
    const r = await page.evaluate(() => {
      const box = document.createElement('div'); box.innerHTML = BL.exvis.html('Aufrechtes Rudern Kabel', { grp: 'Schultern' });
      const hw = box.querySelectorAll('[data-xv-hinweis]'); const el = hw[0];
      return {
        n: hw.length, attr: el && el.getAttribute('data-xv-hinweis'), cls: el && el.className,
        kids: el ? Array.from(el.children).map((c) => ({ tag: c.tagName, nodes: c.childNodes.length, type: c.firstChild && c.firstChild.nodeType, text: c.textContent })) : [],
        hinweis: BL.exvis.resolve('Aufrechtes Rudern Kabel', { grp: 'Schultern' }).hinweis,
        order: Array.from(box.querySelector('.xv').children).map((c) => c.className || c.tagName),
        entry: { t: BL.exvis.map['Aufrechtes Rudern Kabel'].t, g: BL.exvis.map['Aufrechtes Rudern Kabel'].g, n: BL.exvis.map['Aufrechtes Rudern Kabel'].n },
      };
    });
    expect(r.n).toBe(1);
    expect(r.attr).toBe('schulter');
    expect(r.cls).toBe('xv-hw');
    expect(r.kids.map((k) => k.text)).toEqual([AR_DE.titel, AR_DE.text, AR_DE.quelle]);
    for (const k of r.kids) { expect(k.nodes, 'genau ein Textknoten').toBe(1); expect(k.type).toBe(3); }
    expect(r.hinweis).toEqual({ titel: AR_DE.titel, text: AR_DE.text, quelle: AR_DE.quelle });
    const i = (c) => r.order.indexOf(c);
    expect(i('xv-stage')).toBeGreaterThanOrEqual(0);
    expect(i('xv-hw')).toBe(i('xv-stage') + 1);
    expect(i('xv-map')).toBeGreaterThan(i('xv-hw'));
    expect(r.entry).toEqual({ t: 'upright_row', g: 'Kabelzug', n: undefined });
  });

  for (const theme of ['light', 'dark']) for (const width of [390, 320]) {
    test(`AR: Blatt „Ablauf“, ${theme}, ${width} px: Block sichtbar unter dem Bild, über der Körperkarte, kein Querscrollen, Kontrast >= 4,5`, async ({ page }) => {
      const errors = await prepare(page, 'Aufrechtes Rudern Kabel', { theme, width });
      const sheet = await openSheet(page);
      const hw = sheet.locator('.xv-hw[data-xv-hinweis="schulter"]');
      await expect(hw).toHaveCount(1);
      await expect(hw).toBeVisible();
      await expect(hw.locator('b')).toHaveText(AR_DE.titel);
      await expect(hw.locator('p')).toHaveText(AR_DE.text);
      await expect(hw.locator('small')).toHaveText(AR_DE.quelle);
      const pos = await sheet.evaluate((sh) => {
        const y = (s) => sh.querySelector(s).getBoundingClientRect();
        return { stageBottom: y('.xv-stage').bottom, hwTop: y('.xv-hw').top, hwBottom: y('.xv-hw').bottom, mapTop: y('.xv-map').top };
      });
      expect(pos.hwTop).toBeGreaterThanOrEqual(pos.stageBottom - 1);
      expect(pos.mapTop).toBeGreaterThanOrEqual(pos.hwBottom - 1);
      const ov = await sheet.evaluate((sh) => {
        const out = { sheet: sh.scrollWidth - sh.clientWidth, doc: document.documentElement.scrollWidth - document.documentElement.clientWidth, wide: [] };
        const r = sh.getBoundingClientRect();
        sh.querySelectorAll('.xv-hw, .xv-hw *').forEach((e) => { const b = e.getBoundingClientRect(); if (b.width && (b.right > r.right + 1 || b.left < r.left - 1)) out.wide.push(e.tagName); });
        return out;
      });
      expect(ov.sheet).toBeLessThanOrEqual(0); expect(ov.doc).toBeLessThanOrEqual(0); expect(ov.wide).toEqual([]);
      const k = await hw.evaluate((el) => {
        const cv = document.createElement('canvas'); cv.width = cv.height = 1; const cx = cv.getContext('2d', { willReadFrequently: true });
        const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
        const over = (f, b) => [0, 1, 2].map((i) => f[i] * f[3] + b[i] * (1 - f[3])).concat([1]);
        let bg = [255, 255, 255, 1]; const chain = []; for (let e = el; e; e = e.parentElement) chain.unshift(e);
        let flaeche = bg;
        for (const e of chain) { const c = rgba(getComputedStyle(e).backgroundColor); if (c[3] > 0) bg = over(c, bg); if (e !== el) flaeche = bg; }
        const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
        const ratio = (a, b) => { const l1 = lum(a), l2 = lum(b); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); };
        const out = {};
        for (const s of ['b', 'p', 'small']) { const n = el.querySelector(s); const cs = getComputedStyle(n); out[s] = { ratio: ratio(over(rgba(cs.color), bg), bg), px: parseFloat(cs.fontSize) }; }
        const cs = getComputedStyle(el); out.rand = { w: parseFloat(cs.borderLeftWidth), ratio: ratio(over(rgba(cs.borderLeftColor), flaeche), flaeche) };
        return out;
      });
      for (const s of ['b', 'p', 'small']) { expect(k[s].ratio, `Kontrast ${s}`).toBeGreaterThanOrEqual(4.5); expect(k[s].px, `Schrift ${s}`).toBeGreaterThanOrEqual(12.5); }
      expect(k.rand.w).toBeGreaterThanOrEqual(3);
      expect(k.rand.ratio, 'Kontrast linker Rand gegen die Blattfläche').toBeGreaterThanOrEqual(3);
      await shot(page, `aufr-rudern-${theme}-${width}`);
      expect(errors).toEqual([]);
    });
  }

  test('AR Englisch, 390 px: Titel, Text und Quelle zeichengenau nach AR-E3, kein deutscher Rest im Block', async ({ page }) => {
    const errors = await prepare(page, 'Aufrechtes Rudern Kabel', { theme: 'light', width: 390, lang: 'en' });
    const sheet = await openSheet(page);
    const hw = sheet.locator('.xv-hw[data-xv-hinweis="schulter"]');
    await expect(hw).toBeVisible();
    await expect(hw.locator('b')).toHaveText(AR_EN.titel);
    await expect(hw.locator('p')).toHaveText(AR_EN.text);
    await expect(hw.locator('small')).toHaveText(AR_EN.quelle);
    const txt = await hw.innerText();
    expect(txt).not.toMatch(/Hinweis|Fachorganisation|Quelle|Schulter|Übung|Griffe|Abschnitt|Kabelzug|Stange|Ersatz/);
    await shot(page, 'aufr-rudern-en-390');
    expect(errors).toEqual([]);
  });

  /* ---- H6: Beinstrecker, Adduktoren, Abduktoren (ACE/NSCA) ---- */
  test('H6: BL.exvis.html("Beinstrecker"): Block mit Titel, Text und Quelle, zeichengenau (de); Reihenfolge Bühne, Hinweis, Körperkarte', async ({ page }) => {
    await page.goto('/index.html');
    await page.waitForFunction(() => window.BL && window.BL.exvis);
    const r = await page.evaluate(([n, g]) => {
      const box = document.createElement('div'); box.innerHTML = BL.exvis.html(n, { grp: g });
      const hw = box.querySelectorAll('[data-xv-hinweis]'); const el = hw[0];
      return {
        n: hw.length, cls: el && el.className,
        kids: el ? Array.from(el.children).map((c) => ({ tag: c.tagName, nodes: c.childNodes.length, type: c.firstChild && c.firstChild.nodeType, text: c.textContent })) : [],
        hinweis: BL.exvis.resolve(n, { grp: g }).hinweis,
        order: Array.from(box.querySelector('.xv').children).map((c) => c.className || c.tagName),
        entry: { t: BL.exvis.map[n].t, g: BL.exvis.map[n].g },
      };
    }, ['Beinstrecker', 'Beine']);
    expect(r.n).toBe(1);
    expect(r.cls).toBe('xv-hw');
    expect(r.kids.map((k) => k.tag)).toEqual(['B', 'P', 'SMALL']);
    expect(r.kids.map((k) => k.text)).toEqual([BS_DE.titel, BS_DE.text, BS_DE.quelle]);
    for (const k of r.kids) { expect(k.nodes, 'genau ein Textknoten').toBe(1); expect(k.type).toBe(3); }
    expect(r.hinweis).toEqual({ titel: BS_DE.titel, text: BS_DE.text, quelle: BS_DE.quelle });
    const i = (c) => r.order.indexOf(c);
    expect(i('xv-stage')).toBeGreaterThanOrEqual(0);
    expect(i('xv-hw')).toBe(i('xv-stage') + 1);
    expect(i('xv-map')).toBeGreaterThan(i('xv-hw'));
    expect(r.entry).toEqual({ t: 'leg_ext', g: 'Maschine' });
  });

  test('H6 Blatt „Ablauf“ (de), 390 px: Beinstrecker (seit X6a neue Darstellung): Titel, Text und Quelle sichtbar, Kasten unter der Bühne', async ({ page }) => {
    const errors = await prepare(page, 'Beinstrecker', { theme: 'light', width: 390 });
    const sheet = await openSheet(page);
    const hw = sheet.locator('.xv2-hw');   /* seit X6a (Freischaltung) zeigt das Blatt die neue Darstellung; der Kasten heißt dort xv2-hw */
    await expect(hw).toHaveCount(1);
    await expect(hw).toBeVisible();
    await expect(hw.locator('b')).toHaveText(BS_DE.titel);
    await expect(hw.locator('p')).toHaveText(BS_DE.text);
    await expect(hw.locator('small')).toHaveText(BS_DE.quelle);
    const pos = await sheet.evaluate((sh) => {
      const st = sh.querySelector('[data-x2="fig"]').getBoundingClientRect();
      return { figBottom: st.bottom, hwTop: sh.querySelector('.xv2-hw').getBoundingClientRect().top, over: sh.scrollWidth - sh.clientWidth };
    });
    expect(pos.hwTop).toBeGreaterThanOrEqual(pos.figBottom - 1);   /* Kasten unter der Bühne */
    expect(pos.over).toBeLessThanOrEqual(0);
    await shot(page, 'beinstrecker-de-390');
    expect(errors).toEqual([]);
  });

  test('H6 Englisch, 390 px: Beinstrecker: Titel, Text und Quelle zeichengenau nach Plan, kein deutscher Rest im Block', async ({ page }) => {
    const errors = await prepare(page, 'Beinstrecker', { theme: 'light', width: 390, lang: 'en' });
    const sheet = await openSheet(page);
    const hw = sheet.locator('.xv2-hw');   /* seit X6a (Freischaltung) zeigt das Blatt die neue Darstellung; der Kasten heißt dort xv2-hw */
    await expect(hw).toBeVisible();
    await expect(hw.locator('b')).toHaveText(BS_EN.titel);
    await expect(hw.locator('p')).toHaveText(BS_EN.text);
    await expect(hw.locator('small')).toHaveText(BS_EN.quelle);
    const txt = await hw.innerText();
    expect(txt).not.toMatch(/Hinweis|Fachorganisation|Quelle|Abschnitt|Rücken|Knie|Kniebeugen|Zwei /);
    await shot(page, 'beinstrecker-en-390');
    expect(errors).toEqual([]);
  });

  test('H6: BL.exvis.html("Adduktoren"): Block mit Titel, Text und Quelle, zeichengenau (de); Reihenfolge Bühne, Hinweis, Körperkarte', async ({ page }) => {
    await page.goto('/index.html');
    await page.waitForFunction(() => window.BL && window.BL.exvis);
    const r = await page.evaluate(([n, g]) => {
      const box = document.createElement('div'); box.innerHTML = BL.exvis.html(n, { grp: g });
      const hw = box.querySelectorAll('[data-xv-hinweis]'); const el = hw[0];
      return {
        n: hw.length, cls: el && el.className,
        kids: el ? Array.from(el.children).map((c) => ({ tag: c.tagName, nodes: c.childNodes.length, type: c.firstChild && c.firstChild.nodeType, text: c.textContent })) : [],
        hinweis: BL.exvis.resolve(n, { grp: g }).hinweis,
        order: Array.from(box.querySelector('.xv').children).map((c) => c.className || c.tagName),
        entry: { t: BL.exvis.map[n].t, g: BL.exvis.map[n].g },
      };
    }, ['Adduktoren', 'Beine']);
    expect(r.n).toBe(1);
    expect(r.cls).toBe('xv-hw');
    expect(r.kids.map((k) => k.tag)).toEqual(['B', 'P', 'SMALL']);
    expect(r.kids.map((k) => k.text)).toEqual([AD_DE.titel, AD_DE.text, AD_DE.quelle]);
    for (const k of r.kids) { expect(k.nodes, 'genau ein Textknoten').toBe(1); expect(k.type).toBe(3); }
    expect(r.hinweis).toEqual({ titel: AD_DE.titel, text: AD_DE.text, quelle: AD_DE.quelle });
    const i = (c) => r.order.indexOf(c);
    expect(i('xv-stage')).toBeGreaterThanOrEqual(0);
    expect(i('xv-hw')).toBe(i('xv-stage') + 1);
    expect(i('xv-map')).toBeGreaterThan(i('xv-hw'));
    expect(r.entry).toEqual({ t: 'add', g: 'Maschine' });
  });

  test('H6 Blatt „Ablauf“ (de), 390 px: Adduktoren: Titel, Text und Quelle sichtbar, Block unter der Bühne und über der Körperkarte', async ({ page }) => {
    const errors = await prepare(page, 'Adduktoren', { theme: 'light', width: 390 });
    const sheet = await openSheet(page);
    const hw = sheet.locator('.xv-hw');
    await expect(hw).toHaveCount(1);
    await expect(hw).toBeVisible();
    await expect(hw.locator('b')).toHaveText(AD_DE.titel);
    await expect(hw.locator('p')).toHaveText(AD_DE.text);
    await expect(hw.locator('small')).toHaveText(AD_DE.quelle);
    const pos = await sheet.evaluate((sh) => {
      const y = (s) => sh.querySelector(s).getBoundingClientRect();
      return { stageBottom: y('.xv-stage').bottom, hwTop: y('.xv-hw').top, hwBottom: y('.xv-hw').bottom, mapTop: y('.xv-map').top, over: sh.scrollWidth - sh.clientWidth };
    });
    expect(pos.hwTop).toBeGreaterThanOrEqual(pos.stageBottom - 1);
    expect(pos.mapTop).toBeGreaterThanOrEqual(pos.hwBottom - 1);
    expect(pos.over).toBeLessThanOrEqual(0);
    await shot(page, 'adduktoren-de-390');
    expect(errors).toEqual([]);
  });

  test('H6 Englisch, 390 px: Adduktoren: Titel, Text und Quelle zeichengenau nach Plan, kein deutscher Rest im Block', async ({ page }) => {
    const errors = await prepare(page, 'Adduktoren', { theme: 'light', width: 390, lang: 'en' });
    const sheet = await openSheet(page);
    const hw = sheet.locator('.xv-hw');
    await expect(hw).toBeVisible();
    await expect(hw.locator('b')).toHaveText(AD_EN.titel);
    await expect(hw.locator('p')).toHaveText(AD_EN.text);
    await expect(hw.locator('small')).toHaveText(AD_EN.quelle);
    const txt = await hw.innerText();
    expect(txt).not.toMatch(/Hinweis|Fachorganisation|Quelle|Abschnitt|Rücken|Knie|Kniebeugen|Zwei /);
    await shot(page, 'adduktoren-en-390');
    expect(errors).toEqual([]);
  });

  test('H6: BL.exvis.html("Abduktoren"): Block mit Titel, Text und Quelle, zeichengenau (de); Reihenfolge Bühne, Hinweis, Körperkarte', async ({ page }) => {
    await page.goto('/index.html');
    await page.waitForFunction(() => window.BL && window.BL.exvis);
    const r = await page.evaluate(([n, g]) => {
      const box = document.createElement('div'); box.innerHTML = BL.exvis.html(n, { grp: g });
      const hw = box.querySelectorAll('[data-xv-hinweis]'); const el = hw[0];
      return {
        n: hw.length, cls: el && el.className,
        kids: el ? Array.from(el.children).map((c) => ({ tag: c.tagName, nodes: c.childNodes.length, type: c.firstChild && c.firstChild.nodeType, text: c.textContent })) : [],
        hinweis: BL.exvis.resolve(n, { grp: g }).hinweis,
        order: Array.from(box.querySelector('.xv').children).map((c) => c.className || c.tagName),
        entry: { t: BL.exvis.map[n].t, g: BL.exvis.map[n].g },
      };
    }, ['Abduktoren', 'Beine']);
    expect(r.n).toBe(1);
    expect(r.cls).toBe('xv-hw');
    expect(r.kids.map((k) => k.tag)).toEqual(['B', 'P', 'SMALL']);
    expect(r.kids.map((k) => k.text)).toEqual([AB_DE.titel, AB_DE.text, AB_DE.quelle]);
    for (const k of r.kids) { expect(k.nodes, 'genau ein Textknoten').toBe(1); expect(k.type).toBe(3); }
    expect(r.hinweis).toEqual({ titel: AB_DE.titel, text: AB_DE.text, quelle: AB_DE.quelle });
    const i = (c) => r.order.indexOf(c);
    expect(i('xv-stage')).toBeGreaterThanOrEqual(0);
    expect(i('xv-hw')).toBe(i('xv-stage') + 1);
    expect(i('xv-map')).toBeGreaterThan(i('xv-hw'));
    expect(r.entry).toEqual({ t: 'abd', g: 'Maschine' });
  });

  test('H6 Blatt „Ablauf“ (de), 390 px: Abduktoren: Titel, Text und Quelle sichtbar, Block unter der Bühne und über der Körperkarte', async ({ page }) => {
    const errors = await prepare(page, 'Abduktoren', { theme: 'light', width: 390 });
    const sheet = await openSheet(page);
    const hw = sheet.locator('.xv-hw');
    await expect(hw).toHaveCount(1);
    await expect(hw).toBeVisible();
    await expect(hw.locator('b')).toHaveText(AB_DE.titel);
    await expect(hw.locator('p')).toHaveText(AB_DE.text);
    await expect(hw.locator('small')).toHaveText(AB_DE.quelle);
    const pos = await sheet.evaluate((sh) => {
      const y = (s) => sh.querySelector(s).getBoundingClientRect();
      return { stageBottom: y('.xv-stage').bottom, hwTop: y('.xv-hw').top, hwBottom: y('.xv-hw').bottom, mapTop: y('.xv-map').top, over: sh.scrollWidth - sh.clientWidth };
    });
    expect(pos.hwTop).toBeGreaterThanOrEqual(pos.stageBottom - 1);
    expect(pos.mapTop).toBeGreaterThanOrEqual(pos.hwBottom - 1);
    expect(pos.over).toBeLessThanOrEqual(0);
    await shot(page, 'abduktoren-de-390');
    expect(errors).toEqual([]);
  });

  test('H6 Englisch, 390 px: Abduktoren: Titel, Text und Quelle zeichengenau nach Plan, kein deutscher Rest im Block', async ({ page }) => {
    const errors = await prepare(page, 'Abduktoren', { theme: 'light', width: 390, lang: 'en' });
    const sheet = await openSheet(page);
    const hw = sheet.locator('.xv-hw');
    await expect(hw).toBeVisible();
    await expect(hw.locator('b')).toHaveText(AB_EN.titel);
    await expect(hw.locator('p')).toHaveText(AB_EN.text);
    await expect(hw.locator('small')).toHaveText(AB_EN.quelle);
    const txt = await hw.innerText();
    expect(txt).not.toMatch(/Hinweis|Fachorganisation|Quelle|Abschnitt|Rücken|Knie|Kniebeugen|Zwei /);
    await shot(page, 'abduktoren-en-390');
    expect(errors).toEqual([]);
  });

});
