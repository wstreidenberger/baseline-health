/* W2 und K7: Schlaf je Nacht nach der Quellenregel des Gesundheits-Skills.
   Fitbit (google) immer; Withings nur ohne zeitlich überlappende Fitbit-Sitzung (dann als passive Messung gekennzeichnet);
   jede zeitliche Überschneidung zwischen den Quellen zählt als dieselbe Nacht; längste verbleibende Sitzung = Nacht, kürzere = Nickerchen;
   nie mitteln. get_body, Snapshot-Kachel und Ziele benutzen dieselbe Auswahl (BL.healthMap.pickSleep). Alle Daten sind synthetisch. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { grantConsent } from '../helpers/c-helpers.mjs';

const NOW = '2026-11-02T11:00:00Z';   /* Montag 12:00 Uhr in Berlin */

const MIN = 60000;
const ms = (iso) => Date.parse(iso);
/** Sitzung: datum = Aufwachtag, start als ISO (UTC), min = Schlafminuten, ende = start + min */
function sess(datum, startIso, min, src, extra = {}) {
  const start = ms(startIso);
  const hh = startIso.slice(11, 13) + startIso.slice(14, 16);
  const id = `${datum}_${hh}_${src}`;
  const base = { datum, start, ende: start + min * MIN, src, schlaf: min, tief: Math.round(min * 0.15), rem: Math.round(min * 0.2), leicht: Math.round(min * 0.6), wach: 5, sonst: 0,
    quelle: src === 'google' ? 'google-health' : 'withings-datei' };
  if (src === 'withings') base.geraet = 'withings';
  return [id, Object.assign(base, extra)];
}
const toMap = (list) => Object.fromEntries(list);

async function open(page) {
  await page.clock.setFixedTime(new Date(NOW));
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.snapshot && BL.storeAdmin && BL.tools && BL.healthMap && BL.goals);
  await page.evaluate(async () => { await BL.storeAdmin.clearAll(); });
  await grantConsent(page, true);   /* get_body ist nur mit der Freigabe für Körperdaten in der Werkzeugliste */
}

/* Szenarien je Aufwachtag */
const NIGHTS = [
  /* E 2026-10-29: nur Withings: Nacht 360 min und ein Nickerchen 30 min, getrennt, nie gemittelt oder addiert */
  sess('2026-10-29', '2026-10-28T22:00:00Z', 360, 'withings'),
  sess('2026-10-29', '2026-10-29T12:00:00Z', 30, 'withings'),
  /* A 2026-10-30: Withings (längere Sitzung, vollständig überlappend) gegen Fitbit: Fitbit gewinnt trotz kürzerer Dauer */
  sess('2026-10-30', '2026-10-29T22:30:00Z', 420, 'google'),
  sess('2026-10-30', '2026-10-29T22:10:00Z', 470, 'withings'),
  /* B 2026-10-31: Withings (länger) überlappt Fitbit nur teilweise (40 % der Fitbit-Sitzung): nach dem Skill dieselbe Nacht, Withings wird verworfen */
  sess('2026-10-31', '2026-10-30T22:30:00Z', 300, 'google'),
  sess('2026-10-31', '2026-10-31T00:30:00Z', 400, 'withings'),
  /* C 2026-11-01: nur Withings: passive Messung, gekennzeichnet */
  sess('2026-11-01', '2026-10-31T22:30:00Z', 400, 'withings'),
  /* D 2026-11-02: Fitbit-Nacht 400 min, Fitbit-Nickerchen 45 min, überlappende Withings-Sitzung 410 min wird verworfen */
  sess('2026-11-02', '2026-11-01T22:50:00Z', 400, 'google'),
  sess('2026-11-02', '2026-11-02T08:00:00Z', 45, 'google'),
  sess('2026-11-02', '2026-11-01T22:40:00Z', 410, 'withings')
];

test.describe('W2: Schlaf je Nacht nach der Quellenregel (get_body, Snapshot, Ziele)', () => {
  test('get_body: Fitbit gewinnt, Withings nur ohne Fitbit-Nacht (gekennzeichnet), Nickerchen getrennt, nichts gemittelt', async ({ page }) => {
    await open(page);
    await page.evaluate((m) => BL.storeAdmin.bulkSet('hc_schlaf', m), toMap(NIGHTS));
    const out = await page.evaluate(async () => { const t = BL.tools.list().find((x) => x.name === 'get_body'); return t.execute({ days: 14 }); });
    const by = Object.fromEntries(out.werte.map((d) => [d.datum, d]));
    // E: nur Withings, Nacht = längste Sitzung, Nickerchen separat
    expect(by['2026-10-29'].schlaf_min).toBe(360);
    expect(by['2026-10-29'].schlaf_quelle).toBe('withings (passive Messung)');
    expect(by['2026-10-29'].nickerchen_min).toBe(30);
    // A: Fitbit statt der längeren Withings-Sitzung (vor der Korrektur wurde 470 gewählt)
    expect(by['2026-10-30'].schlaf_min).toBe(420);
    expect(by['2026-10-30'].schlaf_quelle).toBe('fitbit');
    expect(by['2026-10-30'].nickerchen_min).toBeUndefined();
    // B: teilweise Überlappung genügt, Withings (400) wird verworfen, kein Nickerchen daraus
    expect(by['2026-10-31'].schlaf_min).toBe(300);
    expect(by['2026-10-31'].schlaf_quelle).toBe('fitbit');
    expect(by['2026-10-31'].nickerchen_min).toBeUndefined();
    // C: nur Withings: Quelle gekennzeichnet
    expect(by['2026-11-01'].schlaf_min).toBe(400);
    expect(by['2026-11-01'].schlaf_quelle).toBe('withings (passive Messung)');
    // D: Fitbit-Nacht plus Fitbit-Nickerchen getrennt; die überlappende Withings-Sitzung (410) zählt nicht
    expect(by['2026-11-02'].schlaf_min).toBe(400);
    expect(by['2026-11-02'].schlaf_quelle).toBe('fitbit');
    expect(by['2026-11-02'].nickerchen_min).toBe(45);
    // Tiefschlaf und REM stammen aus der gewählten Nacht (nicht aus einer anderen Sitzung)
    expect(by['2026-10-30'].tief_min).toBe(Math.round(420 * 0.15));
    expect(by['2026-10-30'].rem_min).toBe(Math.round(420 * 0.2));
    // die Beschreibung nennt die Quellenregel
    const desc = await page.evaluate(() => BL.tools.list().find((x) => x.name === 'get_body').description);
    expect(desc).toMatch(/Fitbit/);
    expect(desc).toMatch(/Withings/);
    expect(desc).toMatch(/Nickerchen/);
  });

  test('Snapshot-Kachel und Ziel-Fortschritt nutzen dieselbe Auswahl wie get_body (keine zweite Kopie der Regel)', async ({ page }) => {
    await open(page);
    await page.evaluate((m) => BL.storeAdmin.bulkSet('hc_schlaf', m), toMap(NIGHTS));
    const r = await page.evaluate(async () => {
      const body = await BL.tools.list().find((x) => x.name === 'get_body').execute({ days: 14 });
      const doc = await BL.snapshot.build();
      const tile = doc.koerper.find((t) => t.k === 'Schlaf');
      const cur = await BL.goals.current('koerperwert', 'schlaf_dauer');
      return { nights: body.werte.filter((d) => d.schlaf_min != null).map((d) => ({ d: d.datum, m: d.schlaf_min })), tile: tile && tile.v, cur };
    });
    // Ø der letzten 7 Tage (2026-10-27 bis 2026-11-02) aus denselben Nächten
    const mean = r.nights.reduce((a, n) => a + n.m, 0) / r.nights.length;
    expect(r.nights.map((n) => n.m)).toEqual([360, 420, 300, 400, 400]);
    expect(r.tile).toBe((Math.round(mean / 6) / 10).toFixed(1).replace('.', ','));
    expect(r.cur.stand).toBe('2026-11-02');
    // Ziel-Fortschritt (Ø der letzten Nächte, auf 0,1 h gerundet): aus denselben Nächten; mit der alten Regel (längste Sitzung gleich welcher Quelle) wären es 6,8 h
    expect(r.cur.wert).toBeCloseTo(Math.round(mean / 6) / 10, 3);
    expect(r.cur.wert).toBeCloseTo(6.3, 3);
    // gemeinsame Funktion ist die einzige Stelle der Regel
    const src = ['src/core/40-tools.js', 'src/core/50-goals.js', 'src/core/85-snapshot.js'].map((f) => fs.readFileSync(new URL('../../' + f, import.meta.url), 'utf8'));
    src.forEach((s) => expect(s).toContain('BL.healthMap.pickSleep('));
    expect(src[2]).not.toMatch(/SRC_RANK/);
  });

  test('pickSleep: Randfälle (Sitzungen ohne Zeitraum, Altlasten ohne Quelle, Dubletten, mehrere Fitbit-Sitzungen)', async ({ page }) => {
    await open(page);
    const r = await page.evaluate(() => {
      const P = BL.healthMap.pickSleep;
      const mk = (id, datum, start, min, src, extra) => Object.assign({ id, datum, start, ende: start == null ? null : start + min * 60000, schlaf: min, src, quelle: src === 'google' ? 'google-health' : 'withings-datei', geraet: src === 'withings' ? 'withings' : undefined }, extra || {});
      const H = 3600000, T0 = Date.UTC(2026, 9, 31, 22, 0);
      // 1) Withings ohne Zeitraum am selben Aufwachtag wie eine Fitbit-Nacht: gilt als dieselbe Nacht
      const a = P([mk('g1', '2026-11-01', T0, 400, 'google'), mk('w1', '2026-11-01', null, 480, 'withings')]);
      // 2) Eintrag ohne src (Altlast) wird ignoriert, nie als Nacht gewählt
      const b = P([mk('x1', '2026-11-01', T0, 500, undefined, { src: undefined, geraet: undefined }), mk('g2', '2026-11-01', T0, 300, 'google')]);
      // 3) dieselbe Sitzung doppelt (gleiche id) zählt einmal
      const c = P([mk('g3', '2026-11-01', T0, 360, 'google'), mk('g3', '2026-11-01', T0, 360, 'google')]);
      // 4) zwei Fitbit-Sitzungen am selben Tag, nicht überlappend: längste = Nacht, die andere Nickerchen (nicht addiert)
      const d = P([mk('g4', '2026-11-01', T0, 380, 'google'), mk('g5', '2026-11-01', T0 + 14 * H, 90, 'google'), mk('g6', '2026-11-01', T0 + 18 * H, 20, 'google')]);
      // 5) Fitbit-Kopien aus Gerät und Datei überlappen fast vollständig: eine Sitzung, Gerät vor Datei
      const e = P([mk('g7', '2026-11-01', T0, 400, 'google', { quelle: 'datei' }), mk('g8', '2026-11-01', T0 + 5 * 60000, 395, 'google', { quelle: 'google-health' })]);
      // 6) Leere und fehlerhafte Eingaben
      const f = [P([]), P(null), P([{ datum: '2026-11-01' }, null])];
      return {
        a: [a['2026-11-01'].nacht.id, a['2026-11-01'].naps.length, a['2026-11-01'].passiv],
        b: [b['2026-11-01'].nacht.id, b['2026-11-01'].naps.length],
        c: [Object.keys(c).length, c['2026-11-01'].nacht.schlaf, c['2026-11-01'].naps.length],
        d: [d['2026-11-01'].nacht.id, d['2026-11-01'].napMin, d['2026-11-01'].naps.length],
        e: [e['2026-11-01'].nacht.id, e['2026-11-01'].naps.length],
        f: f.map((x) => Object.keys(x).length)
      };
    });
    expect(r.a).toEqual(['g1', 0, false]);
    expect(r.b).toEqual(['g2', 0]);
    expect(r.c).toEqual([1, 360, 0]);
    expect(r.d).toEqual(['g4', 110, 2]);
    expect(r.e).toEqual(['g8', 0]);
    expect(r.f).toEqual([0, 0, 0]);
  });
});

/* ---------- K7: Überlappung = jede zeitliche Überschneidung (Skill), ohne echte Nächte zu verschlucken ---------- */
test.describe('K7: Überlappungsregel', () => {
  test('sleepOverlap und dedupeSleep: zwischen Quellen zählt jede Überschneidung, nur Berühren nicht; Kopien derselben Quelle ab 50 %', async ({ page }) => {
    await open(page);
    const r = await page.evaluate(() => {
      const M = BL.healthMap, T0 = Date.UTC(2026, 9, 31, 22, 0), MINUTE = 60000;
      const s = (id, a, min, src) => ({ id, datum: '2026-11-01', start: T0 + a * MINUTE, ende: T0 + (a + min) * MINUTE, schlaf: min, src, geraet: src === 'withings' ? 'withings' : undefined, quelle: src === 'google' ? 'google-health' : 'withings-datei' });
      const g = s('g', 0, 400, 'google');
      const out = {
        eineMinute: M.sleepOverlap(g, s('w', 399, 120, 'withings')),                  // 1 Minute Überschneidung, andere Quelle
        beruehren: M.sleepOverlap(g, s('w', 400, 120, 'withings')),                   // stoßen nur aneinander
        getrennt: M.sleepOverlap(g, s('w', 500, 60, 'withings')),
        dreissigProzentGleicheQuelle: M.sleepOverlap(s('g1', 0, 400, 'google'), s('g2', 330, 300, 'google')),   // 70 min = 23 % der kürzeren
        siebzigProzentGleicheQuelle: M.sleepOverlap(s('g1', 0, 400, 'google'), s('g2', 100, 300, 'google')),    // 300 min = 100 % der kürzeren
        ohneZeitraum: M.sleepOverlap(g, { datum: '2026-11-01', schlaf: 300, src: 'withings' }),
        symmetrisch: M.sleepOverlap(s('w', 399, 120, 'withings'), g)
      };
      // Teilüberlappung 40 %: seit 1.4 (Schlaf-Zusammenführung) bleiben beide Quellen gespeichert; die Wahl der Nacht trifft pickSleep, nicht dedupeSleep
      const dd = M.dedupeSleep([s('g', 0, 300, 'google'), s('w', 180, 400, 'withings')]);
      // echte getrennte Sitzungen bleiben beide erhalten (Nacht plus Nickerchen am Nachmittag, auch bei Withings)
      const dn = M.dedupeSleep([s('g', 0, 400, 'google'), s('n', 900, 45, 'withings')]);
      return { out, dd: dd.map((x) => x.id), dn: dn.map((x) => x.id) };
    });
    expect(r.out).toEqual({ eineMinute: true, beruehren: false, getrennt: false, dreissigProzentGleicheQuelle: false, siebzigProzentGleicheQuelle: true, ohneZeitraum: false, symmetrisch: true });
    expect(r.dd).toEqual(['g', 'w']);   // Withings bleibt neben Fitbit stehen (nur Kopien derselben Quelle entfallen)
    expect(r.dn).toEqual(['g', 'n']);
  });

  test('Echter Export (nur mit BL_REAL_EXPORT): keine Nacht wird sinnlos verworfen, Withings gewinnt nie gegen eine überlappende Fitbit-Sitzung; Ausgabe nur Zahlen', async ({ page }) => {
    const REAL = process.env.BL_REAL_EXPORT;
    test.skip(!REAL, 'BL_REAL_EXPORT nicht gesetzt');
    await open(page);
    const docs = JSON.parse(fs.readFileSync(REAL, 'utf8')).collections.hc_schlaf || {};
    const stats = await page.evaluate((all) => {
      const M = BL.healthMap, list = Object.keys(all).map((k) => Object.assign({ id: k }, all[k]));
      const picked = M.pickSleep(list), days = Object.keys(picked);
      let dual = 0, withingsWins = 0, withingsOverlapKept = 0, napsOver = 0, nightBelowNap = 0;
      const byDay = {}; list.forEach((r) => { (byDay[r.datum] = byDay[r.datum] || []).push(r); });
      days.forEach((d) => {
        const p = picked[d], g = (byDay[d] || []).filter((r) => r.src === 'google'), w = (byDay[d] || []).filter((r) => r.src === 'withings');
        if (g.length && w.length) dual++;
        if (p.passiv && g.some((x) => w.some((y) => M.sleepOverlap(x, y)))) withingsWins++;
        p.naps.forEach((n) => { if (n.schlaf > p.nacht.schlaf) nightBelowNap++; });
        if (p.naps.length) napsOver++;
        if (p.passiv && p.naps.some((n) => g.indexOf(n) >= 0 && M.sleepOverlap(n, p.nacht))) withingsOverlapKept++;
      });
      return { sitzungen: list.length, naechte: days.length, mitBeidenQuellen: dual, withingsGewinntTrotzFitbit: withingsWins, napsTage: napsOver, nachtKuerzerAlsNap: nightBelowNap, withingsUeberlappKept: withingsOverlapKept };
    }, docs);
    console.log('K7 real (nur Zahlen):', JSON.stringify(stats));
    expect(stats.withingsGewinntTrotzFitbit).toBe(0);
    expect(stats.nachtKuerzerAlsNap).toBe(0);
  });
});
