/* Synthetischer Katalog und Historie für die Trainings-Tests von Paket TF. Fünf abgeschlossene Einheiten, alle Übungen in jeder Einheit. */
const D = ['2026-10-13', '2026-10-17', '2026-10-21', '2026-10-27', '2026-11-03'];

/* name: [Gruppe, Katalog-Felder, Historie je Einheit: {w:[[kg,reps]..], s:[[kg,reps,drops?]..], rir?}] */
const U = {
  'Aufrechtes Rudern Kabel': ['Schulter', { sets: 3, warm: 1, rest: 60, type: 'I', step: 2.5 }, [
    { w: [[10, 10]], s: [[17.5, 12], [17.5, 11], [15, 12]] }, { w: [[10, 10]], s: [[17.5, 13], [17.5, 12], [15, 13]] },
    { w: [[10, 10]], s: [[20, 10], [17.5, 12], [17.5, 12]] }, { w: [[10, 10]], s: [[20, 12], [17.5, 13], [17.5, 12]] }, { w: [[12.5, 10]], s: [[20, 14], [17.5, 13], [17.5, 13]] }]],
  'Facepull': ['Schulter', { sets: 2, warm: 0, rest: 60, type: 'I', step: 2.5, stack: [10, 15, 20, 25, 30, 35, 40, 45, 50] }, [
    { s: [[20, 13], [20, 12]] }, { s: [[20, 14], [20, 13]] }, { s: [[25, 11], [20, 14]] }, { s: [[25, 13], [20, 15]] }, { s: [[25, 15], [20, 15]] }]],
  'Scaption Kabel': ['Schulter', { sets: 2, warm: 0, rest: 60, type: 'I', step: 1.25 }, [
    { s: [[5, 11], [5, 10]], rir: 3 }, { s: [[5, 12], [5, 10]], rir: 3 }, { s: [[6.25, 10], [5, 11]], rir: 3 }, { s: [[6.25, 11], [5, 12]], rir: 3 }, { s: [[6.25, 12], [5, 12]], rir: 3 }]],
  'Kurzhantel Seitheben': ['Schulter', { sets: 2, warm: 0, rest: 60, type: 'I', step: 1, myo: true }, [
    { s: [[8, 15], [8, 5], [8, 4], [8, 3]] }, { s: [[8, 16], [8, 5], [8, 4], [8, 3]] }, { s: [[8, 17], [8, 5], [8, 4], [8, 4]] }, { s: [[8, 18], [8, 6], [8, 4], [8, 3]] }, { s: [[8, 19], [8, 5], [8, 4], [8, 3]] }]],
  'Pulldown breit': ['Rücken', { sets: 3, warm: 1, rest: 120, type: 'C', step: 2.5 }, [
    { w: [[30, 8]], s: [[52.5, 8], [50, 9], [50, 9]] }, { w: [[30, 8]], s: [[52.5, 9], [50, 9], [50, 9]] }, { w: [[30, 8]], s: [[55, 8], [50, 9], [50, 8]] },
    { w: [[30, 8]], s: [[55, 9], [50, 9], [50, 8]] }, { w: [[30, 8]], s: [[55, 10], [50, 9], [50, 9]] }]],
  'Rudern vertikal eng': ['Rücken', { sets: 3, warm: 3, rest: 120, type: 'C', step: 2.5 }, [
    { w: [[20, 10], [30, 5], [40, 3]], s: [[50, 8], [47.5, 8], [47.5, 8]] }, { w: [[20, 10], [30, 5], [40, 3]], s: [[50, 9], [47.5, 8], [47.5, 8]] },
    { w: [[20, 10], [30, 5], [40, 3]], s: [[50, 9], [47.5, 9], [47.5, 8]] }, { w: [[20, 10], [30, 5], [40, 3]], s: [[50, 10], [47.5, 9], [47.5, 9]] }, { w: [[20, 10], [30, 5], [40, 3]], s: [[52.5, 8], [50, 8], [50, 8]] }]],
  'Brustmaschine eng': ['Brust', { sets: 3, warm: 1, rest: 120, type: 'C', step: 2.5 }, [
    { w: [[25, 8]], s: [[50, 8], [47.5, 8], [47.5, 7]] }, { w: [[25, 8]], s: [[50, 9], [47.5, 8], [47.5, 8]] }, { w: [[25, 8]], s: [[42.5, 8], [40, 8], [40, 8]] },
    { w: [[25, 8]], s: [[42.5, 9], [40, 8], [40, 8]] }, { w: [[25, 8]], s: [[42.5, 9], [40, 9], [40, 8]] }]],
  'Beinpresse': ['Beine', { sets: 3, warm: 2, rest: 120, type: 'C', step: 5 }, [
    { w: [[60, 10], [90, 5]], s: [[120, 10], [115, 10], [115, 10]] }, { w: [[60, 10], [90, 5]], s: [[120, 11], [115, 10], [115, 10]] }, { w: [[60, 10], [90, 5]], s: [[125, 10], [120, 10], [120, 9]] },
    { w: [[60, 10], [90, 5]], s: [[125, 11], [120, 10], [120, 10]] }, { w: [[60, 10], [90, 5]], s: [[125, 12], [120, 11], [120, 10]] }]],
  'Beinstrecker': ['Beine', { sets: 2, warm: 1, rest: 90, type: 'I', step: 10 }, [
    { w: [[20, 8]], s: [[40, 14], [40, 13]] }, { w: [[20, 8]], s: [[40, 15], [40, 13]] }, { w: [[20, 8]], s: [[40, 15], [40, 14]] }, { w: [[20, 8]], s: [[40, 15], [40, 15]] }, { w: [[20, 8]], s: [[40, 15], [40, 15]] }]],
  'Beinbeuger liegend': ['Beine', { sets: 2, warm: 1, rest: 90, type: 'I', step: 2.5 }, [
    { w: [[15, 8]], s: [[30, 7], [27.5, 8]] }, { w: [[15, 8]], s: [[30, 7], [27.5, 8]] }, { w: [[15, 8]], s: [[30, 8], [27.5, 8]] }, { w: [[15, 8]], s: [[30, 8], [27.5, 9]] }, { w: [[15, 8]], s: [[30, 8], [27.5, 9]] }]],
  'Bizeps Curl Kabel': ['Arme', { sets: 2, warm: 0, rest: 60, type: 'I', step: 2.5, drop: 1 }, [
    { s: [[20, 11, [[15, 8]]], [20, 10, [[15, 7]]]] }, { s: [[20, 12, [[15, 9]]], [20, 10, [[15, 8]]]] }, { s: [[20, 12, [[15, 10]]], [20, 11, [[15, 8]]]] },
    { s: [[20, 13, [[15, 10]]], [20, 11, [[15, 9]]]] }, { s: [[20, 13, [[15, 11]]], [20, 12, [[15, 9]]]] }]],
  'Trizeps Pushdown Seil': ['Arme', { sets: 2, warm: 0, rest: 60, type: 'I', step: 2.5, drop: 2 }, [
    { s: [[25, 11, [[20, 8], [15, 8]]], [25, 10, [[20, 7], [15, 8]]]] }, { s: [[25, 12, [[20, 9], [15, 9]]], [25, 11, [[20, 8], [15, 8]]]] }, { s: [[25, 12, [[20, 10], [15, 10]]], [25, 11, [[20, 9], [15, 8]]]] },
    { s: [[25, 13, [[20, 10], [15, 10]]], [25, 12, [[20, 9], [15, 9]]]] }, { s: [[25, 13, [[20, 11], [15, 10]]], [25, 12, [[20, 10], [15, 9]]]] }]],
  'Hammer Curl': ['Arme', { sets: 2, warm: 0, rest: 60, type: 'I', step: 2, kind: 'db' }, [
    { s: [[14, 11], [14, 10]] }, { s: [[14, 12], [14, 10]] }, { s: [[14, 12], [14, 11]] }, { s: [[14, 13], [14, 11]] }, { s: [[14, 13], [14, 12]] }]],
  'Rückenstrecker': ['Rumpf', { sets: 3, warm: 0, rest: 60 }, [
    { s: [[0, 12], [0, 12], [0, 10]], bw: true }, { s: [[0, 13], [0, 12], [0, 11]], bw: true }, { s: [[0, 14], [0, 12], [0, 11]], bw: true }, { s: [[0, 15], [0, 13], [0, 12]], bw: true }, { s: [[0, 15], [0, 14], [0, 12]], bw: true }]],
  'Klimmzug mit Band': ['Rücken', { sets: 3, warm: 0, rest: 90, kind: 'band' }, [
    { s: [[0, 6, null, 'stark'], [0, 5, null, 'stark'], [0, 5, null, 'stark']], bw: true }, { s: [[0, 7, null, 'stark'], [0, 6, null, 'stark'], [0, 5, null, 'stark']], bw: true },
    { s: [[0, 7, null, 'stark'], [0, 6, null, 'stark'], [0, 6, null, 'stark']], bw: true }, { s: [[0, 8, null, 'mittel'], [0, 6, null, 'mittel'], [0, 5, null, 'mittel']], bw: true }, { s: [[0, 8, null, 'mittel'], [0, 7, null, 'mittel'], [0, 6, null, 'mittel']], bw: true }]],
  'Plank': ['Rumpf', { sets: 2, warm: 0, rest: 45, kind: 'time' }, [
    { s: [[0, 40], [0, 35]], bw: true }, { s: [[0, 45], [0, 40]], bw: true }, { s: [[0, 50], [0, 40]], bw: true }, { s: [[0, 55], [0, 45]], bw: true }, { s: [[0, 60], [0, 50]], bw: true }]]
};

export const KATALOG = {};
/* Seeds ohne stufenQ: ein step ohne Herkunft ist nur Vorgabe (wie in des Nutzers echten Plänen des Assistenten); Stufen-Auto darf Aufwärm- und Back-off-Sätze dadurch nicht verändern (ST-1) */
Object.entries(U).forEach(([n, [grp, c]]) => { KATALOG[n] = { grp, ...c }; });
const blk = (grp, namen) => ({ grp, rotate: [namen] });
export const PLAN = {
  goal: 'maingaining', homeInit: 2, catalog: KATALOG, supersets: [], supersetsNo: [], t: 1000,
  blocks: [blk('Beine', ['Beinpresse', 'Beinstrecker', 'Beinbeuger liegend']), blk('Rücken', ['Pulldown breit', 'Rudern vertikal eng', 'Klimmzug mit Band']),
    blk('Brust', ['Brustmaschine eng']), blk('Schulter', ['Aufrechtes Rudern Kabel', 'Facepull', 'Scaption Kabel', 'Kurzhantel Seitheben']),
    blk('Arme', ['Bizeps Curl Kabel', 'Trizeps Pushdown Seil', 'Hammer Curl']), blk('Rumpf', ['Rückenstrecker', 'Plank'])]
};

/* Historie (fünf Einheiten) für alle Übungen eines Plans, die in U vorkommen */
export function mkSessions(plan, ks = [0, 1, 2, 3, 4]) {
  return ks.map((k) => {
    const date = D[k];
  let t = Date.parse(date + 'T17:00:00+02:00');
  const ex = [];
  /* Rücken in der Historie: Rudern vor Pulldown (Anker ohne Vorermüdung), in der neuen Einheit steht Pulldown davor */
  plan.blocks.forEach((b) => (b.grp === 'Rücken' && plan === PLAN ? ['Rudern vertikal eng', 'Pulldown breit', 'Klimmzug mit Band'] : b.rotate[0]).forEach((name) => {
    const h = U[name][2][k], c = plan.catalog[name], sets = [];
    const mk = (tag, kg, reps, extra = {}) => { t += 150000; return { tag, kg, reps, done: true, at: t, ...extra }; };
    (h.w || []).forEach(([kg, r]) => sets.push(mk('W', kg, r)));
    h.s.forEach(([kg, r, dr, band], i) => {
      const mini = c.myo && i > 0, z = mk(mini ? String(i + 1) : String(i + 1), kg, r, (h.bw ? { bw: true } : {}));
      if (mini) z.mini = true;
      if (band) z.band = band;
      if (dr) z.drops = dr.map(([dk, dr2]) => ({ kg: dk, reps: dr2 }));
      sets.push(z);
    });
    const e = { grp: b.grp, name, warmup: false, sets };
    if (h.rir != null) { e.rir = h.rir; e.energy = 2; e.joint = 0; }
    ex.push(e);
  }));
  return { id: `${date}-${Date.parse(date + 'T17:00:00+02:00')}`, n: k + 1, date, finished: true, variants: {}, idx: 0, mode: 'focus', ex, t };
  });
}
export const SESSIONS = mkSessions(PLAN);

/* Kleiner Plan für einzelne Tests: namen = Übungen in Reihenfolge (eine Variante, ein Block je Gruppe), over = Katalog-Änderungen je Übung */
export function mkPlan(namen, over = {}, extra = {}) {
  const catalog = {}, blocks = [];
  namen.forEach((n) => { catalog[n] = { ...KATALOG[n], ...(over[n] || {}) }; const g = catalog[n].grp; let b = blocks.find((x) => x.grp === g); if (!b) blocks.push(b = { grp: g, rotate: [[]] }); b.rotate[0].push(n); });
  return { goal: 'maingaining', homeInit: 2, catalog, blocks, supersets: [], supersetsNo: [], t: 1000, ...extra };
}
