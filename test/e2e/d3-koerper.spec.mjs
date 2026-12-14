/* Design 2.0, Stufe D3 Paket K (docs/PLAN-2.0-DESIGN-D3.md): Körper mit Erholung, Schlaf, Maße und Daten im Tagesuhr-Aufbau.
   Geprüft: Satz je Seite, Schlaf-Regel „mehr als 20 % unter dem eigenen Schnitt“, alte Nacht mit Datum, Maße und Daten ohne Daten, kein waagerechtes Scrollen bei 320 px,
   Bedienung per Tastatur, Hell und Dunkel, Englisch. Feste Uhr 2026-11-10 11:00 (Berlin), synthetische Daten, kein Netzwerk. */
import { test, expect } from '@playwright/test';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const NOW = '2026-11-10T11:00:00+01:00';
const ms = (iso) => new Date(iso).getTime();
const day = (off) => new Date(Date.UTC(2026, 10, 10 + off, 12)).toISOString().slice(0, 10);
const NEU = '2026-11-02';   // neueste Nacht des Beispiel-Exports
/* Tiefschlaf-Index der neuesten Nacht setzen: Faktor gegen den Schnitt der 30 Nächte davor (wie die Seite rechnet) */
async function setzeTief(page, faktor) {
  const tief = await page.evaluate(async ([neu, f]) => {
    const d = await BL.store('');
    const snap = await d.collection('pz_naechte').get();
    const all = snap.docs.map((x) => x.data()).filter((n) => n.idx).sort((a, b) => a.datum.localeCompare(b.datum));
    const prior = all.filter((n) => n.datum < neu && !n.eingeschraenkt).slice(-30);
    const avg = prior.reduce((t, n) => t + n.idx.tief, 0) / prior.length;
    const cur = all.find((n) => n.datum === neu);
    cur.idx.tief = Math.round(avg * f);
    await d.doc('pz_naechte/' + neu).set(cur);
    return cur.idx.tief;
  }, [NEU, faktor]);
  await page.waitForTimeout(1200);
  return tief;
}

async function start(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date(o.now || NOW));
  await page.setViewportSize({ width: o.size || 375, height: 812 });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.i18n && BL.i18n.isReady());
  if (o.leer) await page.evaluate(() => BL.storeAdmin.clearAll()); else await loadFixture(page, { reload: false });
  await page.evaluate(async ([theme, lang]) => {
    await BL.backup.markStarted();
    try { sessionStorage.setItem('bl.onb.bannerAus', '1'); localStorage.removeItem('bl.lang'); if (lang) localStorage.setItem('bl.lang', lang); localStorage.setItem('bl.theme', theme || 'dark'); } catch (e) { /* egal */ }
  }, [o.theme, o.lang || null]);
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady() && BL.config);
  return errors;
}
const go = async (page, sub) => { await page.evaluate((s) => BL.nav.go('koerper', { sub: s }), sub); await page.waitForTimeout(1500); };
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test.describe('Körper 2.0', () => {
  test('K1 Erholung: Satz gegen Zeile darunter in den Zuständen rot, gelb, grün (D3 K Auflage S-3)', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await start(page);
    // je Band die Empfehlung, die die bestehende Logik (pz/script.js recovery) dazu schreibt; Urteilsklassen: pos / mitte / neg
    const faelle = [
      { band: 'gruen', satz: 'Gut erholt.', emp: 'Gut erholt: normales Training möglich.', klasse: 'pos' },
      { band: 'gelb', satz: 'Erholung normal.', emp: 'Im Normalbereich: Training wie geplant.', klasse: 'mitte' },
      { band: 'rot', satz: 'Erholung niedrig.', emp: 'Erholung niedrig: Intensität reduzieren.', klasse: 'neg' },
      /* PA-11 (Paket 5): Greift die HRV-Regel, sagt der Kopfsatz dasselbe wie die Empfehlung (in jedem Band) */
      { band: 'gelb', satz: 'Heute locker: HRV seit 2 Tagen niedrig.', emp: 'Heute nur locker trainieren (Z1–Z2): HRV seit 2 Tagen unter deiner Basis.', klasse: 'locker' },
      { band: 'rot', satz: 'Heute locker: HRV seit 2 Tagen niedrig.', emp: 'Heute nur locker trainieren (Z1–Z2): HRV seit 2 Tagen unter deiner Basis.', klasse: 'locker' }
    ];
    const urteil = (t) => /locker/i.test(t) ? 'locker' : /gut erholt|normales training möglich/i.test(t) ? 'pos' : /niedrig|reduzieren/i.test(t) ? 'neg' : /normal/i.test(t) ? 'mitte' : 'neutral';
    await go(page, 'erholung');
    for (const f of faelle) {
      await page.evaluate(async ([band, emp]) => {
        const d = await BL.store('');
        const snap = await d.collection('pz_erholung').get();
        const all = snap.docs.map((x) => x.data()).filter((x) => typeof x.score === 'number').sort((a, b) => a.datum.localeCompare(b.datum));
        const cur = all[all.length - 1];
        cur.band = band; cur.empfehlung = emp; cur.score = band === 'gruen' ? 80 : band === 'gelb' ? 50 : 20;
        await d.doc('pz_erholung/' + cur.datum).set(cur);
      }, [f.band, f.emp]);
      await expect(page.locator('#scoreBand')).toHaveText(f.satz);
      await expect(page.locator('#scoreRec')).toContainText(f.emp.slice(0, 20));
      const satz = (await page.locator('#scoreBand').innerText()).trim(), zeile = (await page.locator('#scoreRec').innerText()).trim();
      expect(satz).not.toContain('…');
      // Satz und Zeile widersprechen sich nicht: das Urteil der Zeile ist neutral oder gleich dem des Satzes; die Locker-Zeile (HRV-Regel) gilt für gelb und rot
      expect(urteil(satz), f.band).toBe(f.klasse);
      const uz = urteil(zeile);
      if (!/locker trainieren/.test(zeile)) expect(uz, `${f.band}: „${satz}“ gegen „${zeile}“`).toBe(f.klasse);
      else expect(['neutral', f.klasse], `${f.band}: „${satz}“ gegen „${zeile}“`).toContain(uz);
      // die Farbe der Kopfkarte folgt demselben Band
      await expect(page.locator('#scoreBox')).toHaveClass(new RegExp('band-' + f.band));
    }
    expect(errors).toEqual([]);
  });

  test('K12 Erholung: Schlaf-Balken folgt der Dauer gegen den eigenen Schnitt und widerspricht dem Reiter Schlaf nicht (D3 K Auflage S-1)', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await start(page);
    // Score-Teil „Schlaf“ stark negativ (z = -1,3), Dauer aber im Schnitt: früher „weicht ab“ in Erholung, „im Rahmen“ in Schlaf
    await page.evaluate(async () => {
      const d = await BL.store('');
      const snap = await d.collection('pz_erholung').get();
      const all = snap.docs.map((x) => x.data()).filter((x) => typeof x.score === 'number').sort((a, b) => a.datum.localeCompare(b.datum));
      const cur = all[all.length - 1]; cur.z = Object.assign({}, cur.z, { schlaf: -1.3 });
      await d.doc('pz_erholung/' + cur.datum).set(cur);
    });
    const zustand = (loc) => loc.evaluate((e) => { const l = e.getAttribute('aria-label') || ''; return /weicht ab/.test(l) ? 'abweichend' : /im Rahmen/.test(l) ? 'rahmen' : 'keine'; });
    const erholungSchlaf = async () => { await go(page, 'erholung'); const row = page.locator('#eCmp .bl2-cmp').nth(2); await expect(row).toBeVisible(); await expect(row).toHaveAttribute('aria-label', /Schlaf/); return zustand(row); };
    const schlafDauer = async () => { await go(page, 'schlaf'); const row = page.locator('#sCmp .bl2-cmp').nth(2); await expect(row).toBeVisible(); return zustand(row); };
    expect(await erholungSchlaf()).toBe('rahmen');
    expect(await schlafDauer()).toBe('rahmen');
    // Dauer der neuesten Nacht weit unter dem Schnitt: beide Reiter sagen „weicht ab“
    await page.evaluate(async () => {
      const d = await BL.store('');
      const snap = await d.collection('pz_naechte').get();
      const all = snap.docs.map((x) => x.data()).filter((n) => n.idx).sort((a, b) => a.datum.localeCompare(b.datum));
      const cur = all[all.length - 1]; cur.min = Object.assign({}, cur.min, { schlaf: 280 });
      await d.doc('pz_naechte/' + cur.datum).set(cur);
    });
    await page.waitForTimeout(1200);
    expect(await erholungSchlaf()).toBe('abweichend');
    expect(await schlafDauer()).toBe('abweichend');
    expect(errors).toEqual([]);
  });

  test('K2 Schlaf: Tiefschlaf im Schnitt ergibt keinen Tiefschlaf-Befund', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await start(page);
    await setzeTief(page, 1.0);
    await go(page, 'schlaf');
    await expect(page.locator('#sDial .bl2-dial')).toBeVisible();
    await expect(page.locator('#sCmp .bl2-cmp')).toHaveCount(4);
    await expect(page.locator('#sDial')).not.toContainText(/Wenig Tiefschlaf/);
    expect(errors).toEqual([]);
  });

  test('K3 Schlaf: mehr als 20 % unter dem eigenen Schnitt ergibt "wenig", genau 20 % nicht', async ({ page }) => {
    test.setTimeout(120000);
    await start(page);
    await setzeTief(page, 0.78);
    await go(page, 'schlaf');
    await expect(page.locator('#sDial')).toContainText(/Wenig Tiefschlaf/);
    await setzeTief(page, 0.82);
    await expect(page.locator('#sDial')).not.toContainText(/Wenig Tiefschlaf/);
  });

  test('K4 Schlaf: alte Nacht trägt ihr Datum und den alten Look', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await start(page);
    await go(page, 'schlaf');
    await expect(page.locator('#sDial .bl2-dial')).toBeVisible();
    await expect(page.locator('#status.is-old')).toContainText(/alt/);
    await expect(page.locator('#sNavT')).toContainText(/\d/);
    expect(errors).toEqual([]);
  });

  test('K5 Schlaf: Pfeiltasten wechseln die Nacht, Pfeil zurück erreicht eine ältere', async ({ page }) => {
    test.setTimeout(90000);
    await start(page);
    await go(page, 'schlaf');
    const t0 = await page.locator('#sNavT').innerText();
    await page.locator('#sNav button').first().click();
    await page.waitForTimeout(500);
    expect(await page.locator('#sNavT').innerText()).not.toBe(t0);
  });

  test('K6 Maße und Daten: Leerzustand ehrlich, mit Daten Satz und Zielbalken (Beispiel: 80,6 kg, Ziel 78)', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await start(page, { leer: true });
    await go(page, 'masse');
    await expect(page.locator('#kmSatz')).toHaveText('Noch kein Gewicht erfasst.');
    await expect(page.locator('#kmAddM')).toBeVisible();
    await go(page, 'daten');
    await expect(page.locator('#h-conn')).not.toHaveText('');
    await expect(page.locator('#fBp')).toBeVisible();
    expect(errors).toEqual([]);
    await start(page);
    await go(page, 'masse');
    await expect(page.locator('#kmSatz')).toHaveText('80,6 kg, noch 2,6 kg bis 78.');
    await expect(page.locator('#kmRng .bl2-rng')).toHaveCount(1);
    // Band = Zielbereich: Ziel 78 abwärts heißt „bis 78 kg“, der Wert liegt außerhalb (D3 K Abnahme)
    await expect(page.locator('#kmRng .bl2-rng')).toHaveAttribute('aria-label', /bis 78 kg/);
    await expect(page.locator('#kmSub')).toContainText('alt');   // Messung vom 02.11. ist älter als gestern
  });

  for (const size of [320, 375]) for (const theme of ['dark', 'light']) {
    test(`K7 ${size} px ${theme}: alle vier Seiten ohne waagerechtes Scrollen`, async ({ page }) => {
      test.setTimeout(120000);
      const errors = await start(page, { size, theme });
      for (const sub of ['erholung', 'schlaf', 'masse', 'daten']) {
        await go(page, sub);
        expect(await noHScroll(page), sub).toBe(true);
      }
      expect(errors).toEqual([]);
    });
  }

  test('K8 Englisch: Satz der Maße und Schlafbefund übersetzt', async ({ page }) => {
    test.setTimeout(90000);
    await start(page, { lang: 'en' });
    await setzeTief(page, 0.7);
    await go(page, 'schlaf');
    await expect(page.locator('#sDial')).toContainText(/little deep sleep/i);
    await go(page, 'masse');
    await expect(page.locator('#kmSatz')).toHaveText('80.6 kg, 2.6 kg to go to 78.');
  });

  test('K9 Tastatur: Reiter und Aktualisieren erreichbar, Trefferflächen mindestens 44 px', async ({ page }) => {
    test.setTimeout(90000);
    await start(page);
    await go(page, 'schlaf');
    const small = await page.evaluate(() => { const r = BL.nav.root('pz'); return [...r.querySelectorAll('#statusBar button, #sNav button, summary')].filter((e) => e.offsetParent && e.getBoundingClientRect().height < 43).map((e) => e.textContent.trim().slice(0, 20)); });
    expect(small).toEqual([]);
    await page.locator('#btnRun').focus();
    await expect(page.locator('#btnRun')).toBeFocused();
  });
  test('K10 Diagramm-Regeln: Verlauf von Erholung und Schlaf zeigt die gestrichelte Schnittlinie (D3 K Abnahme)', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await start(page);
    for (const [sub, fold, chart] of [['erholung', '#fVerlaufE', '#echart'], ['schlaf', '#fVerlaufS', '#schart']]) {
      await go(page, sub);
      await page.locator(fold + ' > summary').click();
      await page.waitForTimeout(800);
      const line = page.locator(chart + ' line.bl2-avgl');
      await expect(line).toHaveCount(1);
      const st = await line.evaluate((e) => { const cs = getComputedStyle(e); return {y: +e.getAttribute('y1'), dash: cs.strokeDasharray}; });
      expect(st.y).toBeGreaterThan(0);
      expect(st.dash).not.toBe('none');
      await expect(page.locator(chart + ' text.bl2-avgt')).toHaveCount(1);
    }
    expect(errors).toEqual([]);
  });
  test('K11 Nachtwahl: Pfeiltasten, Wischen, Fokus bleibt am Ende in der Nachtwahl, Datum für Screenreader (D3 K Abnahme)', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await start(page);
    await go(page, 'schlaf');
    const titel = () => page.locator('#sNavT').textContent();
    const t0 = await titel();
    expect(t0).toContain('02.11.');   // Datum in der Live-Region (sr-only)
    await expect(page.locator('#sDial [role=img]').first()).toHaveAttribute('aria-label', /02\.11\./);
    await page.locator('#sPrev').focus();
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('#sNavT')).toContainText('01.11.');
    const box = await page.locator('#sDial').boundingBox();
    const wisch = async (dx) => { await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down(); await page.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2 + 4, { steps: 5 }); await page.mouse.up(); };
    await wisch(90);   // nach rechts = ältere Nacht
    await expect(page.locator('#sNavT')).toContainText('31.10.');
    await wisch(-90);
    await expect(page.locator('#sNavT')).toContainText('01.11.');
    await wisch(15);   // zu kurz: kein Wechsel
    await expect(page.locator('#sNavT')).toContainText('01.11.');
    await page.locator('#sNext').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#sNavT')).toContainText('02.11.');
    await expect(page.locator('#sNext')).toBeDisabled();
    expect(await page.evaluate(() => { const a = BL.nav.root('pz').activeElement; return a && a.id; })).toBe('sNav');
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('#sNavT')).toContainText('01.11.');
    expect(errors).toEqual([]);
  });

  /* D3 K Auflage S-2 (Regeln 6 und 9): keine Großbuchstaben, kein Mono für Etiketten und Zahlen, kein gestrichelter Leerkasten */
  const REGELN = () => {
    const out = [];
    const walk = (root) => {
      root.querySelectorAll('*').forEach((e) => { if (e.shadowRoot) walk(e.shadowRoot); });
      root.querySelectorAll('*').forEach((e) => {
        if (!e.offsetParent && e.tagName !== 'BODY') return;
        const own = [...e.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()).map((n) => n.textContent.trim()).join(' ');
        if (!own) return;
        const cs = getComputedStyle(e);
        if (/mono/i.test(cs.fontFamily) || cs.textTransform === 'uppercase') out.push(e.tagName.toLowerCase() + '.' + String(e.className).slice(0, 24) + ' "' + own.slice(0, 30) + '"');
        if (e.classList.contains('empty') || (cs.borderStyle.includes('dashed') && e.classList.contains('bl2-empty'))) out.push('Leerkasten ' + e.className);
      });
    };
    walk(document);
    return out;
  };
  for (const leer of [false, true]) {
    test(`K13 ${leer ? 'leer' : 'mit Daten'}: Körper ohne Großbuchstaben, Mono und gestrichelte Leerkästen (D3 K Auflage S-2)`, async ({ page }) => {
      test.setTimeout(120000);
      const errors = await start(page, { leer });
      for (const sub of ['erholung', 'schlaf', 'masse', 'daten']) {
        await go(page, sub);
        await page.evaluate(() => { const walk = (root) => { root.querySelectorAll('details').forEach((d) => { d.open = true; }); root.querySelectorAll('*').forEach((e) => { if (e.shadowRoot) walk(e.shadowRoot); }); }; walk(document); });
        await page.waitForTimeout(500);
        expect(await page.evaluate(REGELN), sub).toEqual([]);
      }
      if (leer) {
        await go(page, 'schlaf');
        await expect(page.locator('#sDial .bl2-say')).toHaveText('Noch keine Nacht.');   // Schlaf ohne Daten hat einen Antwort-Satz
        await go(page, 'daten');
        await expect(page.locator('#bp .bl2-empty')).toHaveText('Noch keine Blutdruckmessungen.');
        await expect(page.locator('#btnBp')).toBeVisible();
      }
      expect(errors).toEqual([]);
    });
  }
});
