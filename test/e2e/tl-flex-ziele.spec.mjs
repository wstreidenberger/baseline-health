/* Paket TF2, Schutz: Übungen ohne folge:"auf" rechnen ihre Ziele (kg, Wdh, Begründung, Drops, Vorermüdung, Live-Neuberechnung, Deload) exakt wie vor dem Paket.
   Synthetischer Katalog mit Historie; die erwarteten Werte stammen aus einem Lauf VOR der Änderung an recFor (Vorstand 52142a6). Läuft das Paket richtig, bleibt diese Datei unverändert grün. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { startTl, beginSession, jumpTo, readFocus, fillSet, rootEval } from '../helpers/tl-seed.mjs';
import { KATALOG, PLAN, SESSIONS } from '../helpers/tl-seed-daten.mjs';

const ERWARTET = new URL('./tl-flex-ziele.erwartet.json', import.meta.url);

async function alleUebungen(page) {
  const n = await rootEval(page, (r) => r.querySelectorAll('.segs [data-jump]').length);
  const out = [];
  for (let i = 0; i < n; i++) { await jumpTo(page, i); const f = await readFocus(page); f.sets.forEach((z) => { delete z.dropBtn; }); out.push(f); }   /* der Drop-Knopf ist kein Ziel (TF1 bietet ihn bei Körpergewicht an) */
  return out;
}

test.describe('TF2 Schutz: Ziele ohne aufsteigende Folge bleiben gleich', () => {
  test('Start, Vorermüdung, Live-Neuberechnung, Deload', async ({ page }) => {
    test.setTimeout(240000);
    const errors = await startTl(page, { plan: PLAN, sessions: SESSIONS });
    const got = {};
    /* Vorbereitung: Tageswerte je Übung */
    await page.evaluate(() => BL.nav.go('training'));
    await page.waitForTimeout(800);
    await beginSession(page);
    got.start = await alleUebungen(page);
    /* Vorermüdung: Pulldown breit komplett abhaken, dann Rudern vertikal mittel lesen */
    const namen = got.start.map((x) => x.name);
    const ip = namen.findIndex((x) => /Pulldown breit/.test(x));
    await jumpTo(page, ip);
    const n3 = got.start[ip].sets.length;
    for (let i = 0; i < n3; i++) { await fillSet(page, i, null, null); }
    await page.waitForTimeout(300);
    got.nachPulldown = await alleUebungen(page);
    /* Live: Satz 1 von Aufrechtes Rudern anders eintragen (ohne Haken), Satz 2+ folgt */
    const ia = namen.findIndex((x) => /Aufrechtes Rudern/.test(x));
    await jumpTo(page, ia);
    const rw = await readFocus(page); const i1 = rw.sets.findIndex((s) => s.tag === '1');
    await fillSet(page, i1, 25, 12, { tick: false });
    got.live = await readFocus(page); got.live.sets.forEach((z) => { delete z.dropBtn; });
    /* Deload */
    await startTl(page, { plan: PLAN, sessions: SESSIONS, extra: { 'config/deload': { active: { from: '2026-11-09', to: '2026-11-15', prevGoal: 'maingaining', minus: true }, last: '2026-11-09', snooze: null, t: 1 } } });
    await beginSession(page);
    got.deload = await alleUebungen(page);
    if (process.env.TF_SCHREIBEN) fs.writeFileSync(ERWARTET, JSON.stringify(got, null, 1) + '\n');
    else expect(got).toEqual(JSON.parse(fs.readFileSync(ERWARTET, 'utf8')));
    expect(errors).toEqual([]);
  });
});
