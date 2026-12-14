/* Stufen-Auto, Abschnitt 9.2 des Plans: Coach-Werkzeug propose_geraetestufen (core/41-tools-write.js), Schutz eingetragener Stufen in planPrepare (core/40-tools.js, GL-7b),
   Rücksicherung (BL.tlStufen.behalten). Läuft gegen den Web-Build; nur synthetische Daten. */
import { test, expect } from '@playwright/test';
import { openApp } from '../helpers/c-helpers.mjs';

const PLAN = () => ({ goal: 'maingaining', homeInit: 2, t: 1000, blocks: [{ grp: 'Arme', rotate: [['Facepull', 'Bizeps Curl Kabel']] }, { grp: 'Brust', rotate: [['Butterfly']] }, { grp: 'Schultern', rotate: [['Kurzhantel Seitheben']] }],
  catalog: { Facepull: { grp: 'Schultern', sets: 2, rest: 60, warm: false, device: 'Foto vom 29.09.2026' }, 'Bizeps Curl Kabel': { grp: 'Arme', sets: 2, rest: 60, warm: false }, Butterfly: { grp: 'Brust', sets: 2, rest: 60, warm: false, step: 2.5 },
    'Kurzhantel Seitheben': { grp: 'Schultern', sets: 2, rest: 60, warm: false, kind: 'db' } } });
const tool = (page, fn, arg) => page.evaluate(async ({ fn, arg }) => { const t = BL.tools.list().find((x) => x.name === 'propose_geraetestufen'); const s = await BL.store(); return new Function('t', 's', 'arg', 'return (async()=>{' + fn + '})()')(t, s, arg); }, { fn, arg });

test('propose_geraetestufen: in der Werkzeugliste, Bereich training, mitAnhang, kein Handoff-Eintrag', async ({ page }) => {
  const errors = await openApp(page);
  const r = await page.evaluate(() => { const t = BL.tools.list().find((x) => x.name === 'propose_geraetestufen'); return t ? { m: t.mutates, a: t.mitAnhang, b: t.bereich, d: !!t.direct, n: BL.tools.list().length } : null; });
  expect(r).toMatchObject({ m: true, a: true, b: 'training', d: false });
  expect(r.n).toBeLessThanOrEqual(48);
  expect(errors).toEqual([]);
});

test('check: kein Treffer geht als Fehler mit ähnlichen Namen zurück; Übungen ohne Stufen nennt der Fehler', async ({ page }) => {
  const errors = await openApp(page);
  const r = await tool(page, `await s.doc('config/plan').set(arg);
    const out = {};
    try{ await t.check({ geraete: [{ uebungen: ['Facepulls Kabel', 'Bizeps Kabelzug'], stufen: [5, 10, 15] }] }); out.a = 'kein Fehler'; }catch(e){ out.a = e.message; }
    try{ await t.check({ geraete: [{ uebungen: ['Kurzhantel Seitheben'], stufen: [5, 10, 15] }] }); out.b = 'kein Fehler'; }catch(e){ out.b = e.message; }
    try{ await t.check({ geraete: [{ uebungen: ['Butterfly'], stufen: [5] }] }); out.c = 'kein Fehler'; }catch(e){ out.c = e.message; }
    try{ await t.check({ geraete: [] }); out.d = 'kein Fehler'; }catch(e){ out.d = e.message; }
    return out;`, PLAN());
  expect(r.a).toContain('Keine der Übungen steht im Plan'); expect(r.a).toContain('Facepull');
  expect(r.b).toContain('Ohne Gerätestufen'); expect(r.b).toContain('Kurzhantel Seitheben');
  expect(r.c).toContain('Mindestens zwei Gewichte');
  expect(r.d).toContain('geraete fehlt');
  expect(errors).toEqual([]);
});

test('preview: Zeilen, Warnungen, nicht zugeordnet, ausgelassene freie Übung, unverändert', async ({ page }) => {
  const errors = await openApp(page);
  const r = await tool(page, `const p = arg; p.catalog.Butterfly = { ...p.catalog.Butterfly, stack: [5, 10, 15, 20], stufenQ: 'hand' };
    await s.doc('config/plan').set(p);
    /* getippte Gewichte der letzten Einheiten: 12 liegt nicht auf den neuen Stufen */
    await s.doc('sessions/s1').set({ id: 's1', date: '2026-11-20', n: 1, finished: true, ex: [{ name: 'Facepull', sets: [{ tag: '1', kg: 12, reps: 10, done: true }, { tag: '2', kg: 10, reps: 10, done: true }] }] });
    const pv = await t.preview({ geraete: [
      { uebungen: ['Facepull', 'Bizeps Curl Kabel', 'Rudern Kabelzug'], stufen: [5, 10, 15, 20, 25], einheit: 'lb', geraet: 'Kabelzug', unsicher: 'Stufe 7 verdeckt' },
      { uebungen: ['Butterfly'], stufen: [5, 10, 15, 20] },
      { uebungen: ['Kurzhantel Seitheben', 'Butterfly'], von: 4.5, bis: 81, schritt: 4.5 } ] });
    return pv;`, PLAN());
  expect(r.titel).toMatch(/Gerätestufen: 3 Geräte/);
  const z = r.zeilen.join('\n');
  expect(z).toContain('Facepull, Bizeps Curl Kabel: 5 Stufen, 2,3–11,3 kg');         /* Pfund umgerechnet: 5 lb = 2,3 kg ... 25 lb = 11,3 kg */
  expect(z).toContain('Aus Pfund umgerechnet.'); expect(z).toContain('Stufe 7 verdeckt');
  expect(z).toMatch(/eingetragene Gewichte? passt?e?n? nicht|passen nicht|passt nicht/);
  expect(z).toContain('Butterfly: unverändert');
  expect(z).toContain('Butterfly: 4,5–81 kg in 4,5-kg-Schritten'); expect(z).toContain('Ersetzt die bisher eingetragenen Stufen.');
  expect(z).toContain('Nicht zugeordnet: Rudern Kabelzug'); expect(z).toContain('Kurzhantel Seitheben hat keine Gerätestufen');
  expect(errors).toEqual([]);
});

test('execute ohne Trainingsmodul: schreibt stufenQ coach, stufenG, device nur wo leer, log; config/plan_backup bleibt unberührt; Rückgängig im Plan möglich', async ({ page }) => {
  const errors = await openApp(page);
  const r = await tool(page, `await s.doc('config/plan').set(arg);
    await s.doc('config/plan_backup').set({ plan: { blocks: [] }, gesichert: 'x' });
    const out = await t.execute({ geraete: [{ uebungen: ['Facepull', 'Bizeps Curl Kabel'], von: 4.5, bis: 81, schritt: 4.5, geraet: 'Kabelzug' }, { uebungen: ['Butterfly'], stufen: [40.5, 45, 49.5, 63], zusatz: [2.5] }] });
    const p = (await s.doc('config/plan').get()).data(), bk = (await s.doc('config/plan_backup').get()).data();
    return { out, cat: p.catalog, stufen: p.stufen, t: p.t, bk, hasTl: !!(BL.tl && BL.tl.stufenSetzen) };`, PLAN());
  expect(r.hasTl).toBe(false);
  expect(r.out).toMatchObject({ ok: true, geraete: 2 });
  expect(r.cat.Facepull).toMatchObject({ step: 4.5, base: 4.5, max: 81, stufenQ: 'coach', stufenG: 'Kabelzug', device: 'Foto vom 29.09.2026' });   /* vorhandener device-Text bleibt */
  expect(r.cat['Bizeps Curl Kabel']).toMatchObject({ step: 4.5, max: 81, stufenQ: 'coach', stufenG: 'Kabelzug' });
  expect(r.cat['Bizeps Curl Kabel'].device).toBeUndefined();
  expect(r.cat.Butterfly).toMatchObject({ stack: [40.5, 45, 49.5, 63], addon: [2.5], stufenQ: 'coach' }); expect(r.cat.Butterfly.step).toBeUndefined();
  expect(r.stufen.g.Kabelzug.log[0]).toMatchObject({ q: 'coach' }); expect(r.stufen.g.Butterfly.log[0].vorher.step).toBe(2.5);
  expect(r.t).toBeGreaterThan(1000);
  expect(r.bk).toEqual({ plan: { blocks: [] }, gesichert: 'x' });
  expect(errors).toEqual([]);
});

test('planPrepare (GL-7b): Eintrag mit stufenQ behält seine Stufen bei einem Plan des Coachs; Vorschau nennt die Zeile; stufenQ/stufenG aus dem neuen Plan werden verworfen', async ({ page }) => {
  const errors = await openApp(page);
  const r = await tool(page, `const p = arg; p.catalog.Butterfly = { ...p.catalog.Butterfly, stack: [40, 45, 50], stufenQ: 'hand' }; p.catalog.Facepull.stufenG = 'Kabelzug'; p.catalog.Facepull.stufenQ = 'coach'; p.catalog.Facepull.step = 4.5;
    await s.doc('config/plan').set(p);
    const sp = BL.tools.list().find((x) => x.name === 'save_training_plan');
    const neu = { blocks: [{ grp: 'Brust', rotate: [['Butterfly']] }], catalog: { Butterfly: { grp: 'Brust', sets: 3, step: 2.5, stack: [1, 2, 3], stufenQ: 'frage', stufenG: 'Fremd' }, Facepull: { grp: 'Schultern', sets: 2, step: 4.5 } } };
    const pv = await sp.preview({ plan: neu });
    await sp.execute({ plan: neu });
    const d = (await s.doc('config/plan').get()).data();
    return { pv: pv.zeilen, b: d.catalog.Butterfly, f: d.catalog.Facepull };`, PLAN());
  expect(r.pv.join('\n')).toContain('Gerätestufen von Butterfly bleiben wie eingetragen.');
  expect(r.pv.join('\n')).not.toContain('Gerätestufen von Facepull');       /* gleicher step: keine Abweichung */
  expect(r.b).toMatchObject({ stack: [40, 45, 50], stufenQ: 'hand', sets: 3 }); expect(r.b.stufenG).toBeUndefined(); expect(r.b.step).toBe(2.5);
  expect(r.f).toMatchObject({ step: 4.5, stufenQ: 'coach', stufenG: 'Kabelzug' });
  expect(errors).toEqual([]);
});

test('Rücksicherung behält Stufen (behalten): Katalogfelder und plan.stufen des aktuellen Plans bleiben, der Rest kommt aus der Sicherung', async ({ page }) => {
  const errors = await openApp(page);
  const r = await page.evaluate(() => {
    const St = BL.tlStufen, kat = () => ({ A: { grp: 'Brust', stack: [10, 20], stufenQ: 'hand' }, B: { grp: 'Rücken', sets: 3 } });
    const aktuell = { t: 500, catalog: { ...kat(), A: { grp: 'Brust', stack: [5, 10, 15], stufenQ: 'coach' } }, stufen: { g: { A: { fest: [12], log: [{ t: 400, q: 'coach', vorher: {} }] } } } };
    return St.behalten({ t: 100, catalog: kat(), blocks: [] }, aktuell);
  });
  expect(r.catalog.A).toMatchObject({ stack: [5, 10, 15], stufenQ: 'coach' }); expect(r.stufen.g.A.fest).toEqual([12]); expect(r.catalog.B).toEqual({ grp: 'Rücken', sets: 3 });
  expect(errors).toEqual([]);
});

test('get_training nennt Stufen und Gruppe in der Katalog-Kurzform', async ({ page }) => {
  const errors = await openApp(page);
  const r = await tool(page, `const p = arg; p.catalog.Butterfly = { ...p.catalog.Butterfly, step: 4.5, base: 4.5, max: 81, stufenQ: 'hand' }; p.catalog.Facepull.stufenG = 'Kabelzug'; p.catalog['Bizeps Curl Kabel'].stack = [5, 10, 15]; p.catalog['Bizeps Curl Kabel'].stufenQ = 'coach';
    await s.doc('config/plan').set(p);
    const out = await BL.tools.list().find((x) => x.name === 'get_training').execute({});
    return out.plan ? out.plan.katalog : out;`, PLAN());
  expect(r.Butterfly).toContain('Stufen 4,5–81 in 4,5');
  expect(r['Bizeps Curl Kabel']).toContain('Stufen 3 (5–15) coach');
  expect(r.Facepull).toContain('Gerät Kabelzug');
  expect(errors).toEqual([]);
});

test('Foto Bauchmuskelmaschine (Nutzer, 22.11.): kg-Spalte als Liste oder als Raster ergibt dasselbe Raster 13,5–112,5 in 9er-Schritten (12 Stufen); lb-Spalte wird umgerechnet und weicht ab', async ({ page }) => {
  const errors = await openApp(page);
  const KG = [13.5, 22.5, 31.5, 40.5, 49.5, 58.5, 67.5, 76.5, 85.5, 94.5, 103.5, 112.5];
  const r = await tool(page, `const basis = { goal: 'x', t: 1000, blocks: [{ grp: 'Rumpf', rotate: [['Bauchmuskelmaschine']] }], catalog: { Bauchmuskelmaschine: { grp: 'Rumpf', sets: 2, rest: 40, warm: false } } };
    const lauf = async (g) => { await s.doc('config/plan').set(JSON.parse(JSON.stringify(basis))); await t.execute({ geraete: [g] });
      const p = (await s.doc('config/plan').get()).data(), c = p.catalog.Bauchmuskelmaschine; const pts = [];
      if (c.stack) pts.push(...c.stack); else for (let k = 0; c.base + k * c.step <= c.max + 1e-6; k++) pts.push(Math.round((c.base + k * c.step) * 100) / 100);
      return { c, pts, quelle: BL.tlStufen.optionen({ plan: p, name: 'Bauchmuskelmaschine', sessions: [] }).quelle }; };
    return { liste: await lauf({ uebungen: ['Bauchmuskelmaschine'], stufen: arg, einheit: 'kg' }),
      raster: await lauf({ uebungen: ['Bauchmuskelmaschine'], von: 13.5, bis: 112.5, schritt: 9, einheit: 'kg' }),
      lb: await lauf({ uebungen: ['Bauchmuskelmaschine'], von: 30, bis: 250, schritt: 20, einheit: 'lb' }) };`, KG);
  for (const k of ['liste', 'raster']) { expect(r[k].pts, k).toEqual(KG); expect(r[k].c.stufenQ, k).toBe('coach'); expect(['liste', 'raster'], k).toContain(r[k].quelle); }
  expect(r.lb.pts.length).toBe(12); expect(r.lb.pts[0]).toBeCloseTo(13.6, 1);   /* 30 lb = 13,6 kg; die gedruckte kg-Spalte ist gerundet, deshalb nimmt der Coach laut Beschreibung die kg-Spalte */
  expect(errors).toEqual([]);
});
