var PFX="pz_";

// Kern-Algorithmen v2: Pulszonen, Trainingslast, Schlaf-Zustandsmodell, Kalibrierung, Erholungs-Score.
// Reine Funktionen, im Browser (Seite) und in Node (Test) identisch.
const CORE = (() => {
  const ALG = 12;        // Nächte, Kalibrierung, Erholung (12: Nachtrahmen aus zusammengeführten Teilen, Lücken als „ohne Daten“)
  const ALG_TAGE = 10;   // Pulszonen der Tage
  const RHR_FIX = 68;          // Standardwert Ruhepuls für Zonen und TRIMP (fix, nicht der Tagesruhepuls); überschreibbar über config.pz.ruhepuls
  const HFMAX = 186;           // Standardwert maximale Herzfrequenz; überschreibbar über config.pz.hfmax
  const ZONE_PCT = [0.30, 0.40, 0.60, 0.75, 0.90];   // Untergrenzen Z1..Z5 als Anteil der HF-Reserve
  const ZIEL_TIEF = 75;        // Kalibrierziel: 30-Nächte-Schnitt Tiefschlaf-Index (min), Mitte des Plausibilitätsbands 55–100
  const ZIEL_REM = 0.22;       // Kalibrierziel REM-Anteil am Schlaf

  const isNum = x => typeof x === 'number' && Number.isFinite(x);
  const quant = (arr, q) => {
    const a = arr.filter(isNum).sort((x, y) => x - y);
    if (!a.length) return null;
    const pos = (a.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
    return a[lo] + (a[hi] - a[lo]) * (pos - lo);
  };
  const median = arr => quant(arr, 0.5);
  const mean = arr => { const a = arr.filter(isNum); return a.length ? a.reduce((p, q) => p + q, 0) / a.length : null; };
  const sd = arr => { const a = arr.filter(isNum); if (a.length < 2) return null; const m = mean(a); return Math.sqrt(a.reduce((p, q) => p + (q - m) * (q - m), 0) / (a.length - 1)); };
  const logit = p => Math.log(p / (1 - p));
  const clip = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const r1 = x => isNum(x) ? Math.round(x * 10) / 10 : null;
  const r2 = x => isNum(x) ? Math.round(x * 100) / 100 : null;

  // ---------- Zonen und Trainingslast ----------
  const zoneBounds = (rhr = RHR_FIX, hfmax = HFMAX) => ZONE_PCT.map(p => Math.round(rhr + p * (hfmax - rhr)));
  const zoneOf = (bpm, b) => bpm >= b[4] ? 5 : bpm >= b[3] ? 4 : bpm >= b[2] ? 3 : bpm >= b[1] ? 2 : bpm >= b[0] ? 1 : 0;

  // points: [{time:'HH:MM:SS', ts, value}] eines lokalen Tages in 1-min-Buckets
  function zonesForDay(points, rhr = RHR_FIX, hfmax = HFMAX) {
    const b = zoneBounds(rhr, hfmax);
    const z = [0, 0, 0, 0, 0, 0], stunden = {};
    const acc = Array.from({length: 288}, () => [0, 0]);
    let max = 0, trimp = 0;
    for (const p of points) {
      const k = zoneOf(p.value, b);
      z[k]++;
      const h = p.time.slice(0, 2), m = +p.time.slice(3, 5);
      (stunden[h] || (stunden[h] = [0, 0, 0, 0, 0, 0]))[k]++;
      const slot = (+h) * 12 + Math.floor(m / 5);
      if (slot >= 0 && slot < 288) { acc[slot][0] += p.value; acc[slot][1]++; }
      if (p.value > max) max = p.value;
      // Banister-TRIMP (Männer), nur Minuten ab Z1, damit Alltagspuls nicht als Training zählt
      const hrr = (p.value - rhr) / (hfmax - rhr);
      if (hrr >= ZONE_PCT[0]) trimp += hrr * 0.64 * Math.exp(1.92 * hrr);
    }
    const kurve5 = acc.map(a => a[1] ? Math.round(a[0] / a[1]) : null);
    return {grenzen: b, unter: z[0], z: z.slice(1), getragen: points.length, stunden, kurve5, maxMinute: max || null, trimp: r1(trimp)};
  }

  // ---------- Schlaf: Merkmale ----------
  const rollMedian = (a, w) => a.map((_, i) => median(a.slice(Math.max(0, i - w), i + w + 1)));
  const rollMean = (a, w) => a.map((_, i) => mean(a.slice(Math.max(0, i - w), i + w + 1)));

  // hrRaw, mnRaw, mxRaw: Minutenwerte (null = keine Daten) über das Schlaffenster; wakeDev: Wach laut Gerät (Bewegung)
  // nd: 1 = Minute ohne Phasendaten (Lücke zwischen Teilen der Nacht oder außerhalb der Phasenabschnitte): zählt als „ohne Daten“, nie als Schlaf; der Puls dort wird nicht gestuft
  function prepNight(hrRaw, mnRaw, mxRaw, wakeDev, nd) {
    const isNd = i => !!(nd && nd[i]);
    const n = hrRaw.length, hr = hrRaw.slice();
    for (let i = 0; i < n; i++) if (hr[i] == null) {           // Lücken <= 3 min linear füllen
      let j = i; while (j < n && hr[j] == null) j++;
      if (i > 0 && j < n && j - i <= 3) for (let k = i; k < j; k++) hr[k] = hr[i - 1] + (hr[j] - hr[i - 1]) * (k - i + 1) / (j - i + 1);
      i = j;
    }
    const s = rollMedian(hr, 2);                                 // 5-min-Median
    const rng = hrRaw.map((_, i) => (mxRaw && mnRaw && isNum(mxRaw[i]) && isNum(mnRaw[i])) ? mxRaw[i] - mnRaw[i] : null);
    // Nur echte Feinwerte nutzen: Kommen die Minuten aus einer Quelle mit einem Wert pro Minute (z. B. Withings-Matte), ist min = max
    const withData = rng.filter(isNum), hasRange = withData.length > 0 && withData.filter(x => x > 0).length >= 0.5 * withData.length;
    const stv = hasRange ? rollMean(rng, 2) : rng.map(() => null);   // Spannweite innerhalb der Minute, 5-min-Mittel (Kurzzeitvariabilität)
    const spike = hr.map((x, i) => {                             // Spitze >= 5 bpm über dem 5-min-Median
      if (s[i] == null) return null;
      const top = (mxRaw && isNum(mxRaw[i])) ? mxRaw[i] : x;
      return top != null && top - s[i] >= 5 ? 1 : 0;
    });
    const ins = spike.map((_, i) => { const w = spike.slice(Math.max(0, i - 2), i + 3).filter(isNum); return w.length ? w.reduce((p, q) => p + q, 0) : null; });
    const trend = rollMedian(s, 60);                            // 2-h-Trend (gleicht das nächtliche Absinken aus)
    const p50 = median(s.filter((x, i) => !isNd(i)));
    // Einschlafen/Aufwachen: Puls <= Nachtmedian + 8 für 5 min
    const calm = s.map(x => x != null && x <= p50 + 8);
    let onset = 0; while (onset < n - 5 && !calm.slice(onset, onset + 5).every(Boolean)) onset++;
    let offset = n - 1; while (offset > onset + 5 && !calm.slice(offset - 4, offset + 1).every(Boolean)) offset--;
    const inSleep = i => i >= onset && i <= offset;
    const sleepS = s.filter((x, i) => inSleep(i) && !isNd(i));
    const med = median(sleepS), sdv = sd(sleepS) || 3;
    const nodata = hrRaw.map((x, i) => (x == null && hr[i] == null) || isNd(i));
    const wake = s.map((x, i) => !inSleep(i) || nodata[i] || (x != null && (x - med) / sdv > 2.0) || !!(wakeDev && wakeDev[i]));
    const sel = (arr) => arr.filter((x, i) => inSleep(i) && !wake[i]);
    const stats = {
      med: r1(med), sd: r2(sdv), p10: r1(quant(sel(s), 0.10)),
      rngMed: r2(median(sel(stv))), rngSd: r2(sd(sel(stv))),
      insMean: r2(mean(sel(ins))), insSd: r2(sd(sel(ins))), insMed: r2(median(sel(ins))),
    };
    return {n, hr, s, trend, stv, ins, onset, offset, wake, nodata, stats, hasRange};
  }

  // Persönliche Referenz aus Vornächten (bis 28): Median der Kennzahlen
  function baseFrom(priorStats) {
    const pr = priorStats.filter(st => st && isNum(st.med) && isNum(st.sd));
    if (pr.length < 5) return null;
    const pick = k => median(pr.map(st => st[k]).filter(isNum));
    return {n: pr.length, med: pick('med'), sd: pick('sd'), rngMed: pick('rngMed'), rngSd: pick('rngSd'), insMean: pick('insMean'), insSd: pick('insSd'), insMed: pick('insMed')};
  }

  // ---------- Schlaf: Zustandsmodell (L, D, R, W) mit Vorwärts-Rückwärts-Glättung ----------
  const ST = ['L', 'D', 'R', 'W'];
  // Übergänge je Minute; kein direkter Wechsel Tief -> REM
  const TR = [
    [0.86, 0.06, 0.06, 0.02],   // aus Leicht
    [0.10, 0.88, 0.00, 0.02],   // aus Tief
    [0.09, 0.00, 0.89, 0.02],   // aus REM
    [0.25, 0.02, 0.03, 0.70],   // aus Wach
  ];

  // Gewichte der Stadien-Scores (Startwerte aus der Recherche, an eigenen Nächten nachjustiert)
  const W = {hP: -0.2, hN: -1.6, iD: -0.8, iR: 0.8, sR: 0.6};
  function emissions(P, base, calib) {
    const {n, s, trend, stv, ins, onset, offset, wake, stats} = P;
    const B = base || {med: stats.med, sd: stats.sd, rngMed: stats.rngMed, rngSd: stats.rngSd, insMean: stats.insMean, insSd: stats.insSd};
    const len = Math.max(1, offset - onset);
    const E = new Array(n);
    for (let i = 0; i < n; i++) {
      if (wake[i] || s[i] == null) { E[i] = [1e-4, 1e-4, 1e-4, 1]; continue; }
      const t = i - onset;
      const hrzP = (s[i] - B.med) / (B.sd || 3);
      const hrzN = trend[i] != null ? (s[i] - trend[i]) / (stats.sd || 3) : 0;   // Abweichung vom eigenen 2-h-Trend
      const insZ = isNum(ins[i]) && isNum(B.insSd) && B.insSd > 0 ? (ins[i] - B.insMean) / B.insSd : 0;
      const stvZ = isNum(stv[i]) && isNum(B.rngSd) && B.rngSd > 0 ? (stv[i] - B.rngMed) / B.rngSd : 0;
      const pD0 = t < 180 ? 0.30 : t < 360 ? 0.15 : 0.06;
      const pR0 = t < 60 ? 0.001 : 0.10 + 0.20 * Math.min(1, t / len);
      const sD = W.hP * clip(hrzP, -3, 3) + W.hN * clip(hrzN, -4, 4) + W.iD * clip(insZ, -3, 3) + logit(pD0) + calib.cD;
      const sR = W.iR * clip(insZ, -3, 3) + W.sR * clip(stvZ, -3, 3) + logit(pR0) + calib.cR;
      const eD = Math.exp(sD), eR = Math.exp(sR), tot = 1 + eD + eR;
      E[i] = [1 / tot, eD / tot, eR / tot, 1e-4];
    }
    return E;
  }

  function forwardBackward(E) {
    const n = E.length, K = 4;
    const a = Array.from({length: n}, () => new Array(K).fill(0)), b = Array.from({length: n}, () => new Array(K).fill(1));
    let init = [0.7, 0.05, 0.0, 0.25];
    for (let k = 0; k < K; k++) a[0][k] = init[k] * E[0][k];
    let z = a[0].reduce((p, q) => p + q, 0) || 1; for (let k = 0; k < K; k++) a[0][k] /= z;
    for (let i = 1; i < n; i++) {
      for (let k = 0; k < K; k++) { let sum = 0; for (let j = 0; j < K; j++) sum += a[i - 1][j] * TR[j][k]; a[i][k] = sum * E[i][k]; }
      z = a[i].reduce((p, q) => p + q, 0) || 1; for (let k = 0; k < K; k++) a[i][k] /= z;
    }
    for (let i = n - 2; i >= 0; i--) {
      for (let j = 0; j < K; j++) { let sum = 0; for (let k = 0; k < K; k++) sum += TR[j][k] * E[i + 1][k] * b[i + 1][k]; b[i][j] = sum; }
      z = b[i].reduce((p, q) => p + q, 0) || 1; for (let j = 0; j < K; j++) b[i][j] /= z;
    }
    return a.map((row, i) => { const p = row.map((x, k) => x * b[i][k]); const t = p.reduce((x, y) => x + y, 0) || 1; return p.map(x => x / t); });
  }

  // Index-Summen für die Kalibrierung (schnell, ohne Hypnogramm)
  function quick(P, base, calib) {
    const post = forwardBackward(emissions(P, base, calib));
    let d = 0, r = 0, sl = 0;
    post.forEach((p, i) => { if (!P.wake[i]) { d += p[1]; r += p[2]; sl++; } });
    return {d, r, sl};
  }

  // Kalibrierung: Achsenabschnitte so setzen, dass der Mehrnächte-Schnitt im Plausibilitätsband liegt; danach eingefroren
  // zielTief: Ziel des Mehrnächte-Schnitts (min); Standard ZIEL_TIEF, mit EEG-Nächten das persönliche Ziel (BL.sleepEeg.ziel, E1)
  function calibrate(items, zielTief = ZIEL_TIEF) {   // items: [{P, base}]
    if (items.length < 10) return null;
    const avgD = cD => mean(items.map(it => quick(it.P, it.base, {cD, cR: c.cR}).d));
    const avgR = cR => mean(items.map(it => { const q = quick(it.P, it.base, {cD: c.cD, cR}); return q.sl ? q.r / q.sl : null; }));
    const c = {cD: 0, cR: 0};
    const bisect = (f, target) => { let lo = -8, hi = 8; for (let k = 0; k < 22; k++) { const mid = (lo + hi) / 2; if (f(mid) < target) lo = mid; else hi = mid; } return (lo + hi) / 2; };
    for (let round = 0; round < 2; round++) { c.cD = bisect(avgD, zielTief); c.cR = bisect(avgR, ZIEL_REM); }
    return {cD: r2(c.cD), cR: r2(c.cR), n: items.length, zielTief, zielRem: ZIEL_REM};
  }

  function viterbi(E) {
    const n = E.length, K = 4, lt = TR.map(r => r.map(x => Math.log(x || 1e-12)));
    const dp = Array.from({length: n}, () => new Array(K).fill(-Infinity)), bk = Array.from({length: n}, () => new Array(K).fill(0));
    const init = [0.7, 0.05, 1e-6, 0.25];
    for (let k = 0; k < K; k++) dp[0][k] = Math.log(init[k]) + Math.log(E[0][k]);
    for (let i = 1; i < n; i++) for (let k = 0; k < K; k++) {
      let best = -Infinity, arg = 0;
      for (let j = 0; j < K; j++) { const v = dp[i - 1][j] + lt[j][k]; if (v > best) { best = v; arg = j; } }
      dp[i][k] = best + Math.log(E[i][k]); bk[i][k] = arg;
    }
    let k = dp[n - 1].indexOf(Math.max(...dp[n - 1])); const path = new Array(n);
    for (let i = n - 1; i >= 0; i--) { path[i] = k; k = bk[i][k]; }
    // Tiefschlaf-Episoden < 5 min als Leicht werten
    for (let i = 0; i < n;) { if (path[i] === 1) { let j = i; while (j < n && path[j] === 1) j++; if (j - i < 5) for (let q = i; q < j; q++) path[q] = 0; i = j; } else i++; }
    return path;
  }

  function stageNight(P, base, calib, startMs) {
    const E = emissions(P, base, calib), post = forwardBackward(E), path = viterbi(E);
    const n = P.n, B = base || P.stats;
    let tief = 0, rem = 0, leicht = 0, wach = 0, tief35 = 0, sicher = 0, moeglich = 0, erh = 0, waso = 0;
    const code = new Array(n);
    for (let i = 0; i < n; i++) {
      if (P.nodata[i]) { code[i] = 'N'; continue; }
      if (P.wake[i]) { wach++; if (i > P.onset && i < P.offset) waso++; code[i] = 'W'; continue; }
      const p = post[i];
      tief += p[1]; rem += p[2]; leicht += p[0];
      if (i - P.onset < 210) tief35 += p[1];
      if (p[1] >= 0.7) sicher++;
      if (p[1] >= 0.3) moeglich++;
      if (p[1] + 0.5 * p[0] >= 0.5 && isNum(P.ins[i]) && isNum(B.insMed) && P.ins[i] <= B.insMed) erh++;
      code[i] = ST[path[i]] === 'W' ? 'L' : ST[path[i]];
    }
    let segs = '', i = 0;
    while (i < n) { let j = i; while (j < n && code[j] === code[i]) j++; segs += (segs ? ',' : '') + code[i] + (j - i); i = j; }
    const kurve5 = [], pdeep5 = [];
    for (let k = 0; k < n; k += 5) {
      const h = P.hr.slice(k, k + 5).filter(isNum); kurve5.push(h.length ? Math.round(mean(h)) : null);
      const pd = post.slice(k, k + 5).map((p, q) => P.wake[k + q] ? 0 : p[1]); pdeep5.push(Math.round(100 * mean(pd)));
    }
    // Erholungs-Tiefpunkt: niedrigstes 10-min-Mittel des Pulses
    let tp = null;
    for (let k = P.onset; k + 10 <= P.offset; k++) { const m = mean(P.hr.slice(k, k + 10)); if (isNum(m) && (!tp || m < tp.bpm)) tp = {bpm: m, i: k + 5}; }
    const schlaf = n - wach - P.nodata.filter(Boolean).length;
    return {
      min: {fenster: n, schlaf, wach, waso, ohneDaten: P.nodata.filter(Boolean).length},
      idx: {tief: Math.round(tief), tief35: Math.round(tief35), tiefSicher: sicher, tiefMoeglich: moeglich, rem: Math.round(rem), leicht: Math.round(leicht), erholsam: erh},
      tiefpunkt: tp ? {bpm: r1(tp.bpm), t: startMs + tp.i * 60000, ersteHaelfte: tp.i < (P.onset + P.offset) / 2, vorAufwachenH: r1((P.offset - tp.i) / 60)} : null,
      einschlafMin: P.onset, aufwachMin: P.offset, stats: P.stats,
      basis: base ? {n: base.n, med: r1(base.med), sd: r2(base.sd)} : null,
      segs, kurve5, pdeep5,
    };
  }

  // ---------- Erholungs-Score ----------
  // tage: sortierte Liste {datum, lnR, rhrNacht, tst, waso, mitte, trimpVortag, haut, atem, spo2min, rhrFitbit, dosisAenderung}
  function recovery(tage, idx) {
    const d = tage[idx];
    const win = (from, to) => tage.slice(Math.max(0, idx + from), Math.max(0, idx + to + 1));
    const prior = win(-28, -1);
    const out = {datum: d.datum, z: {}, flags: [], status: []};
    const zScore = (x, arr) => { const m = mean(arr), s = sd(arr); return (isNum(x) && isNum(m) && isNum(s) && s > 0) ? (x - m) / s : null; };
    // HRV: 7-Tage-Mittel ln(RMSSD) gegen 28-Tage-Basis, kleinste relevante Änderung 0,5 SD
    const ln7 = mean(win(-6, 0).map(t => t.lnR));
    const lnBase = prior.map(t => t.lnR).filter(isNum);
    let zh = lnBase.length >= 14 && win(-6, 0).filter(t => isNum(t.lnR)).length >= 4 ? zScore(ln7, lnBase) : null;
    if (isNum(zh) && Math.abs(zh) < 0.5) zh = 0;
    out.z.hrv = r2(zh);
    // Nachtpuls (10. Perzentil im Schlaf), 3-Tage-Mittel, höher = schlechter
    const rhr3 = mean(win(-2, 0).map(t => t.rhrNacht));
    const rhrBase = prior.map(t => t.rhrNacht).filter(isNum);
    const zr = rhrBase.length >= 14 ? zScore(rhr3, rhrBase) : null;
    out.z.ruhepuls = isNum(zr) ? r2(-zr) : null;
    // Schlaf: Dauer (Ziel 8,5 h), Regelmäßigkeit (SD der Schlafmitte, 7 Tage), Wachzeit nach dem Einschlafen
    const parts = [];
    if (isNum(d.tst)) parts.push(d.tst >= 510 ? 0 : clip((d.tst - 510) / 60, -3, 0));
    const sdMid = arr => sd(arr.map(t => t.mitte));
    const reg7 = win(-6, 0).filter(t => isNum(t.mitte)).length >= 4 ? sdMid(win(-6, 0)) : null;
    const regBase = prior.map((_, k) => { const j = idx - 28 + k; return j >= 6 ? sdMid(tage.slice(j - 6, j + 1)) : null; }).filter(isNum);
    const zreg = regBase.length >= 10 ? zScore(reg7, regBase) : null; if (isNum(zreg)) parts.push(-zreg);
    const zw = zScore(d.waso, prior.map(t => t.waso).filter(isNum)); if (isNum(zw) && prior.filter(t => isNum(t.waso)).length >= 14) parts.push(-zw);
    out.z.schlaf = parts.length ? r2(mean(parts)) : null;
    // Trainingslast: akut (EWMA 7) zu chronisch (EWMA 28), Abzug erst über 1,3
    let a = null, c = null;
    for (let k = Math.max(0, idx - 60); k <= idx; k++) { const x = isNum(tage[k].trimpVortag) ? tage[k].trimpVortag : 0; a = a == null ? x : a + (x - a) * 2 / 8; c = c == null ? x : c + (x - c) * 2 / 29; }
    const tr28 = tage.slice(Math.max(0, idx - 27), idx + 1).filter(t => isNum(t.trimpVortag)).length;
    const acwr = c > 5 && tr28 >= 21 ? a / c : null;   // erst mit 3 von 4 Wochen Lastdaten
    out.acwr = r2(acwr);
    out.z.last = isNum(acwr) ? r2(acwr > 1.3 ? clip(-(acwr - 1.3) / 0.2, -3, 0) : 0) : null;
    // Zusammenführen
    const W = {hrv: 0.40, ruhepuls: 0.25, schlaf: 0.20, last: 0.15};
    let sw = 0, sv = 0;
    for (const [k, w] of Object.entries(W)) if (isNum(out.z[k])) { sw += w; sv += w * clip(out.z[k], -3, 3); }
    if (!isNum(out.z.hrv) && !isNum(out.z.ruhepuls)) { out.score = null; out.status.push('zu wenig Daten'); }
    else {
      const comp = sv / sw;
      out.score = Math.round(clip(50 + 15 * comp, 0, 100));
      out.band = out.score >= 67 ? 'gruen' : out.score >= 34 ? 'gelb' : 'rot';
      if (!isNum(out.z.hrv)) out.status.push('ohne HRV (eingeschränkt)');
    }
    if (lnBase.length < 14 || rhrBase.length < 14) out.status.push('vorläufig (Basis < 14 Nächte)');
    if (win(-6, 0).some(t => t.dosisAenderung)) out.status.push('Anpassung nach Dosisänderung');
    // HRV-Regel: 2 Tage in Folge unter Basis − 0,5 SD -> nur locker
    const below = k => { if (k < 6) return false; const l7 = mean(tage.slice(k - 6, k + 1).map(t => t.lnR)); const bs = tage.slice(Math.max(0, k - 28), k).map(t => t.lnR).filter(isNum); return bs.length >= 14 && isNum(l7) && l7 < mean(bs) - 0.5 * sd(bs); };
    out.empfehlung = below(idx) && below(idx - 1) ? 'Heute nur locker trainieren (Z1–Z2): HRV seit 2 Tagen unter deiner Basis.' : (out.band === 'rot' ? 'Erholung niedrig: Intensität reduzieren.' : out.band === 'gruen' ? 'Gut erholt: normales Training möglich.' : 'Im Normalbereich: Training wie geplant.');
    // Warnhinweise
    const hautB = mean(prior.map(t => t.haut)); if (isNum(d.haut) && isNum(hautB) && d.haut - hautB > 0.5) out.flags.push('Hauttemperatur +' + r1(d.haut - hautB) + ' °C über Basis');
    const atemB = mean(prior.map(t => t.atem)); if (isNum(d.atem) && isNum(atemB) && d.atem - atemB > 1.0) out.flags.push('Atemfrequenz +' + r1(d.atem - atemB) + '/min über Basis');
    const rhr3f = mean(win(-3, -1).map(t => t.rhrFitbit)); if (isNum(d.rhrFitbit) && isNum(rhr3f) && d.rhrFitbit - rhr3f > 5 && !win(-6, 0).some(t => t.dosisAenderung)) out.flags.push('Ruhepuls +' + Math.round(d.rhrFitbit - rhr3f) + ' bpm über den Vortagen');
    if (isNum(d.spo2min) && d.spo2min < 90) out.flags.push('SpO2-Minimum ' + d.spo2min + ' %: ärztlich abklären');
    out.basisN = Math.min(lnBase.length, rhrBase.length);
    return out;
  }

  return {W, ALG, ALG_TAGE, RHR_FIX, HFMAX, ZONE_PCT, ZIEL_TIEF, ZIEL_REM, zoneBounds, zonesForDay, prepNight, baseFrom, stageNight, calibrate, recovery, median, mean, sd, quant};
})();


(() => {
  const N_DAYS = 30, HIST_DAYS = 44, AUTO_MIN = 20;   // Zeitzone: die des Geräts (Intl ohne timeZone)
  const $ = id => document.getElementById(id);
  /* Übersetzung (Schlüssel = deutscher Text, Übersetzungen in src/i18n/parts/pz.<lang>.json); Fehler dürfen die Ansicht nie blockieren */
  const T = (k, p) => { try { return BL.t(k, p); } catch (e) { return k; } };
  const LOC = () => { try { return BL.i18n.locale(); } catch (e) { return 'de-DE'; } };
  /* Meldungen aus core/70-health.js kommen deutsch: bekannte Sätze werden übersetzt, alles andere bleibt unverändert */
  const coreT = s => {
    if (typeof s !== 'string' || !s) return s;
    const d = BL.i18n.tn(s, null); if (d != null) return d;
    const m = /^Abruf fehlgeschlagen \(([\s\S]*)\)$/.exec(s); if (m) return T('Abruf fehlgeschlagen ({grund})', {grund: m[1]});
    return s;
  };
  const ROOT = () => BL.nav.root('pz');
  const isNum = x => typeof x === 'number' && Number.isFinite(x);
  const ymdFmt = new Intl.DateTimeFormat('en-CA', {year: 'numeric', month: '2-digit', day: '2-digit'});
  const hmFmt = new Intl.DateTimeFormat(LOC(), {hour: '2-digit', minute: '2-digit', hourCycle: 'h23'});   // immer 24-Stunden-Uhr (localMinutes liest HH:MM)
  const ymd = ms => ymdFmt.format(new Date(ms));
  const hhmm = ms => hmFmt.format(new Date(ms));
  const addDays = (s, n) => { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const today = () => ymd(Date.now());
  const dow = s => new Date(s + 'T12:00:00Z').getUTCDay();
  const fmtDay = s => new Date(s + 'T12:00:00Z').toLocaleDateString(LOC(), {timeZone: 'UTC', weekday: 'short', day: '2-digit', month: '2-digit'});
  const fmtShort = s => { try { return BL.i18n.date(s, 'dm'); } catch (e) { return s.slice(8, 10) + '.' + s.slice(5, 7) + '.'; } };
  const hm = m => { if (!isNum(m)) return '–'; m = Math.round(m); return Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0'); };
  const sum = a => a.reduce((p, q) => p + (q || 0), 0);
  const avg = a => { const v = a.filter(isNum); return v.length ? sum(v) / v.length : null; };
  const de = (x, d = 1) => isNum(x) ? x.toLocaleString(LOC(), {maximumFractionDigits: d, minimumFractionDigits: d}) : '–';   // Zahl in der Sprache der App
  const el = (tag, attrs = {}, text) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (text != null) e.textContent = text; return e; };
  const localMinutes = ms => { const [h, m] = hhmm(ms).split(':').map(Number); return h * 60 + m; };

  const ZN = ['Z1', 'Z2', 'Z3', 'Z4', 'Z5'], ZCLS = ['z1', 'z2', 'z3', 'z4', 'z5'];
  const ZNAME = [T('sehr locker'), T('Grundlage'), T('zügig'), T('hart'), T('maximal')];
  const SK = [
    {name: T('Tiefschlaf-Index'), short: T('Tiefschlaf'), cls: 'sD', css: 'tief', v: n => phasen(n).tief},
    {name: T('REM-Index'), short: 'REM', cls: 'sR', css: 'rem', v: n => phasen(n).rem},
    {name: T('Leicht'), short: T('Leicht'), cls: 'sL', css: 'leicht', v: n => phasen(n).leicht},
    {name: T('Wach'), short: T('Wach'), cls: 'sW', css: 'wach', v: n => phasen(n).wach},
  ];
  /* 1.6.2: Der Puls-Index ist in eingeschränkten Nächten unzuverlässig (keine Fitbit-Sitzung, Lücken, zu wenige Pulswerte je Minute).
     Dann zeigen Kopfkarte und Diagramm die Phasen von Withings, sofern vorhanden; sonst bleibt der Index (markiert). */
  function indexUnsicher(n) { return !!(n && (n.eingeschraenkt || n.puls_duenn)); }
  function phasen(n) {
    const w = n && n.withings;
    if (indexUnsicher(n) && w && isNum(w.tief) && isNum(w.rem) && isNum(w.schlaf)) {
      return {quelle: 'withings', tief: w.tief, rem: w.rem, schlaf: w.schlaf, wach: isNum(w.wach) ? w.wach : n.min.wach,
        leicht: isNum(w.leicht) ? w.leicht : Math.max(0, w.schlaf - w.tief - w.rem)};
    }
    return {quelle: 'puls', tief: n.idx.tief, rem: n.idx.rem, schlaf: n.min.schlaf, wach: n.min.wach, leicht: Math.max(0, n.min.schlaf - n.idx.tief - n.idx.rem)};
  }
  function unsicherGrund(n) {
    if (n.puls_duenn) return T('zu wenige Pulswerte');
    if (n.grund === 'nur_withings') return T('keine Fitbit-Sitzung');
    if (n.grund && String(n.grund).indexOf('fitbit_unvollstaendig') === 0) return T('Fitbit-Nacht unvollständig');
    return T('eingeschränkt');
  }
  /* Texte des Rechenkerns (CORE.recovery) werden deutsch gespeichert; hier in die Sprache der App übersetzt (Zahlen aus dem Text gelesen und neu formatiert) */
  const REC_TXT = {
    'zu wenig Daten': T('zu wenig Daten'), 'ohne HRV (eingeschränkt)': T('ohne HRV (eingeschränkt)'), 'vorläufig (Basis < 14 Nächte)': T('vorläufig (Basis < 14 Nächte)'),
    'Anpassung nach Dosisänderung': T('Anpassung nach Dosisänderung'),
    'Heute nur locker trainieren (Z1–Z2): HRV seit 2 Tagen unter deiner Basis.': T('Heute nur locker trainieren (Z1–Z2): HRV seit 2 Tagen unter deiner Basis.'),
    'Erholung niedrig: Intensität reduzieren.': T('Erholung niedrig: Intensität reduzieren.'), 'Gut erholt: normales Training möglich.': T('Gut erholt: normales Training möglich.'),
    'Im Normalbereich: Training wie geplant.': T('Im Normalbereich: Training wie geplant.'),
  };
  const trRec = s => {
    if (typeof s !== 'string') return s;
    if (Object.prototype.hasOwnProperty.call(REC_TXT, s)) return REC_TXT[s];
    let m;
    if ((m = /^Hauttemperatur \+(-?[\d.]+) °C über Basis$/.exec(s))) return T('Hauttemperatur +{x} °C über Basis', {x: de(+m[1], 1)});
    if ((m = /^Atemfrequenz \+(-?[\d.]+)\/min über Basis$/.exec(s))) return T('Atemfrequenz +{x}/min über Basis', {x: de(+m[1], 1)});
    if ((m = /^Ruhepuls \+(\d+) bpm über den Vortagen$/.exec(s))) return T('Ruhepuls +{x} bpm über den Vortagen', {x: m[1]});
    if ((m = /^SpO2-Minimum (\d+) %: ärztlich abklären$/.exec(s))) return T('SpO2-Minimum {x} %: ärztlich abklären', {x: m[1]});
    return s;
  };

  let db = null, avail = {ok: false}, busy = false;
  const state = {tage: [], naechte: [], erholung: [], met: [], morgen: [], dosis: [], werte: null, marker: [], kalib: null, status: null, range: 14, selDay: null, selNight: null};
  try { const r = +localStorage.getItem('pz_range'); if (r === 7 || r === 14 || r === 30) state.range = r; } catch (e) {}

  const msg = (t, cls) => { const m = $('msg'); if (!t) { m.hidden = true; return; } m.textContent = t; m.className = 'msg ' + cls; m.hidden = false; };
  const progress = t => { $('status').textContent = t; };

  // ---------- Verbindung: Daten kommen von BL.health (Health Connect / Apple Health, PLAN.md 4.2) ----------
  const isFatal = e => BL.health.isFatal(e);
  const connErr = e => coreT(BL.health.humanError(e));
  const call = (tool, input) => BL.health.call(tool, input);
  function chunks(start, end, n) { const out = []; for (let a = start; a <= end; a = addDays(a, n)) { const b = addDays(a, n - 1); out.push([a, b < end ? b : end]); } return out; }
  async function pool(items, k, fn) {
    let i = 0, fatal = null;
    await Promise.all(Array.from({length: Math.min(k, items.length)}, async () => {
      while (i < items.length && !fatal) { const it = items[i++]; try { await fn(it); } catch (e) { fatal = e; } }
    }));
    if (fatal) throw fatal;
  }
  const ghDays = p => (p && Array.isArray(p.days) ? p.days : []).filter(d => d && d.dateTime && d.value);
  const listSleep = p => Array.isArray(p) ? p : (p && (p.sleep || p.sessions)) || [];
  // Withings-Sitzungen kommen über Health Connect mit Stadien im 1-min-Raster, Fitbit-Sitzungen mit zusammengefassten Abschnitten
  const isMinuteGrid = s => { const d = (s.levels && s.levels.data) || []; return d.length > 60 && d.every(x => x.seconds === 60); };
  // Die Fassade nennt das Gerät (geraet); nur ohne diese Angabe gilt die Minutenraster-Heuristik
  const isWithings = s => s.geraet ? s.geraet === 'withings' : isMinuteGrid(s);
  // Zusammenfassung einer (ggf. zusammengeführten) Sitzung in Dokumentform (BL.healthMap.sleepDocs / mergeSleep)
  function summary(d) {
    if (!d) return null;
    const stufen = (d.tief || 0) + (d.rem || 0) + (d.leicht || 0) > 0 || /[DRL]/.test(d.phasen || '');   // klassische Sitzungen ohne Schlafphasen haben keine Tief/REM/Leicht-Werte
    return {start: d.start, ende: d.ende, schlaf: isNum(d.schlaf) ? d.schlaf : null, tief: stufen ? d.tief : null, rem: stufen ? d.rem : null, leicht: stufen ? d.leicht : null, wach: d.wach || 0,
      bett_min: d.bett_min, daten_min: d.daten_min, ohneDaten_min: d.ohneDaten_min, phasen: d.phasen || '', teile: d.teile || 1, ohneDaten: d.ohneDaten_min || 0, luecke: d.luecke_min || 0};
  }
  // Minuten ohne Phasendaten als Lauflängen-Text („L120,N1,L40“, Form wie segs) für die eigene Fläche im Nachtdiagramm; leer, wenn es keine gibt
  const ndSegs = nd => {
    if (!Array.isArray(nd) || !nd.some(Boolean)) return '';
    const runs = []; let i = 0;
    while (i < nd.length) { let j = i; while (j < nd.length && !!nd[j] === !!nd[i]) j++; runs.push((nd[i] ? 'N' : 'L') + (j - i)); i = j; }
    return runs.join(',');
  };
  /* 1.6.3: Vergleich unabhängig von der Schlüsselreihenfolge. Die Artifact-Datenbank liefert Schlüssel sortiert zurück; mit JSON.stringify galt jedes Dokument
     als geändert, jeder Lauf schrieb alle 30 Nächte und Scores neu, und jede Schreibung zeichnete die Seite neu (Seite sprang). */
  const stable = v => Array.isArray(v) ? '[' + v.map(stable).join(',') + ']'
    : (v && typeof v === 'object') ? '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}'
    : JSON.stringify(v === undefined ? null : v);
  const strip = d => { if (!d) return ''; const {t, ...rest} = d; return stable(rest); };
  /* 1.6.3: Viele Schnappschüsse kurz nacheinander (ein Lauf schreibt Dutzende Dokumente) zeichnen nur einmal */
  const pendRender = new Set(); let pendTimer = 0;
  const soon = fn => { pendRender.add(fn); if (!pendTimer) pendTimer = setTimeout(() => { pendTimer = 0; const fs = [...pendRender]; pendRender.clear(); fs.forEach(f => { try { f(); } catch (e) { console.error(e); } }); }, 80); };
  // Ruhepuls-Basis und HFmax aus config.pz (Einstellungen), sonst die Standardwerte des Rechenkerns
  const cfgNum = (v, lo, hi, d) => { const x = Math.round(+v); return Number.isFinite(x) && x >= lo && x <= hi ? x : d; };
  const profil = () => { const c = ((BL.config && BL.config.get && BL.config.get()) || {}).pz || {}; return {rhr: cfgNum(c.ruhepuls, 30, 120, CORE.RHR_FIX), hfmax: cfgNum(c.hfmax, 120, 230, CORE.HFMAX)}; };
  async function putIfChanged(col, id, doc, old) { if (strip(doc) !== strip(old)) { await db.collection(col).doc(id).set(doc); return 1; } return 0; }

  async function run(force, auto) {
    if (busy || !db) return;
    busy = true; $('btnRun').disabled = true; msg('');
    const t0 = Date.now(), errs = [], hints = [], P = profil();
    try {
      avail = await BL.health.available();
      if (!avail.ok) { if (!auto) msg(coreT(avail.reason) || T('Gesundheitsdaten sind hier nicht verfügbar.'), 'warn'); return; }
      if (!(await BL.health.status()).verbunden) { if (!auto) msg(T('Noch nicht verbunden. Öffne „Datenabruf“ und tippe auf „Verbinden“.'), 'warn'); return; }
      const end = today(), start = addDays(end, -(N_DAYS - 1)), hist = addDays(end, -(HIST_DAYS - 1));
      const load = async col => { const o = {}; (await db.collection(col).get()).docs.forEach(d => { o[d.id] = d.data(); }); return o; };
      const [exDays, exNights, exRoh, exMet, exErh, dosisDocs] = await Promise.all(['tage', 'naechte', 'roh', 'metriken', 'erholung', 'dosis'].map(load));
      const kalDoc = (await db.collection('kalibrierung').get()).docs.find(d => d.id === 'aktuell');
      let kal = kalDoc ? kalDoc.data() : null;
      // Kalibrierziel: mit genug EEG-Nächten (Muse) das persönliche Ziel, sonst der Standard 75 min; Schalter aus Einstellungen -> Tiefschlaf (Standard an)
      let zielTief = CORE.ZIEL_TIEF, zielQuelle = 'standard', zielN = 0;
      try {
        const raw = BL.sleepEeg ? await BL.store() : null;
        if (raw) {
          const cs = await raw.doc('config/schlaf').get();   // direkt gelesen (wie BL.sleepUi.config): eeg_kalibrierung === false schaltet die ganze EEG-Schicht ab
          if (!(cs.exists && cs.data().eeg_kalibrierung === false)) {
            const docs = (await raw.collection('eeg_sitzungen').get()).docs.map(d => ({...d.data(), id: d.id}));
            const z = BL.sleepEeg.ziel(BL.sleepEeg.nights(docs), end);
            if (z) { zielTief = z.zielTief; zielQuelle = 'eeg'; zielN = z.n; }
          }
        }
      } catch (e) { /* ohne EEG-Nächte bleibt das Standardziel */ }

      // 1) Tageswerte: Ruhepuls, HRV, Atmung, Hauttemperatur, SpO2
      progress(T('Tageswerte holen …'));
      const metStart = Object.keys(exMet).filter(k => k >= hist).length >= HIST_DAYS - 8 ? addDays(end, -13) : hist;
      const met = {};
      const put = (d, k, v) => { if (!met[d]) met[d] = {...(exMet[d] || {datum: d})}; met[d][k] = v; };
      const tools = [
        ['get_heart_rate_range', p => ghDays(p).forEach(d => isNum(d.value.restingHeartRate) && put(d.dateTime, 'rhrFitbit', d.value.restingHeartRate))],
        ['get_hrv', p => ghDays(p).forEach(d => { if (isNum(d.value.dailyRmssd) && d.value.dailyRmssd > 0) put(d.dateTime, 'rmssd', d.value.dailyRmssd); if (isNum(d.value.deepRmssd) && d.value.deepRmssd > 0) put(d.dateTime, 'deepRmssd', d.value.deepRmssd); })],
        ['get_respiratory_rate', p => ghDays(p).forEach(d => isNum(d.value.breathingRate) && put(d.dateTime, 'atem', d.value.breathingRate))],
        ['get_skin_temperature', p => ghDays(p).forEach(d => isNum(d.value.nightlyRelative) && put(d.dateTime, 'haut', d.value.nightlyRelative))],
        ['get_spo2', p => ghDays(p).forEach(d => isNum(d.value.min) && put(d.dateTime, 'spo2min', d.value.min))],
      ];
      for (const [tool, fn] of tools) for (const [a, b] of chunks(metStart, end, 14)) {
        try { fn(await call(tool, {start: a, end: b})); }
        catch (e) { if (isFatal(e)) throw e; if (e && e.code === 'unsupported') { const hm2 = coreT(e.message); if (!hints.includes(hm2)) hints.push(hm2); break; } errs.push(tool.replace('get_', '') + ': ' + connErr(e)); }
      }
      let nMet = 0; for (const [d, doc] of Object.entries(met)) nMet += await putIfChanged('metriken', d, doc, exMet[d]);
      const allMet = {...exMet, ...met};

      // 2) Schlafsitzungen: je Quelle alle Sitzungen, Teile einer Nacht zusammenführen, Rahmen nach der Vollständigkeitsregel (BL.healthMap.pickSleep)
      progress(T('Schlafzeiten holen …'));
      const histStart = addDays(start, -28), rawS = [], seenS = new Set();
      for (const [a, b] of chunks(histStart, end, 14)) {
        const p = await call('get_sleep_range', {start: a, end: b});
        for (const s of listSleep(p)) {
          const st = Date.parse(s.startTime), en = Date.parse(s.endTime);
          if (!isNum(st) || !isNum(en) || en <= st) continue;
          const key = st + '|' + en + '|' + (isWithings(s) ? 'w' : 'g');
          if (seenS.has(key)) continue;
          seenS.add(key); rawS.push(s);
        }
      }
      const picks = BL.healthMap.pickSleep(BL.healthMap.sleepDocs(rawS, {quelle: 'google-health'}));
      const partsOf = nacht => {   // Rohsitzungen derselben Quelle, die zur (zusammengeführten) Nacht gehören
        const w = nacht.src === 'withings' || nacht.geraet === 'withings';
        return rawS.filter(s => isWithings(s) === w && Date.parse(s.startTime) >= nacht.start && Date.parse(s.endTime) <= nacht.ende);
      };

      // 3) Minutenpuls laden, wo Tage oder Nächte fehlen
      const dates = []; for (let d = start; d <= end; d = addDays(d, 1)) dates.push(d);
      const doneCutoff = ymd(Date.now() - 2 * 3600e3);
      const todoDays = dates.filter(d => force || !exDays[d] || exDays[d].alg !== CORE.ALG_TAGE || !exDays[d].vollstaendig || exDays[d].ruhepuls !== P.rhr || exDays[d].hfmax !== P.hfmax);
      const datesRoh = []; for (let d = histStart; d <= end; d = addDays(d, 1)) datesRoh.push(d);   // auch die Vornächte der Basis (einmal neu, wenn die Rohdaten noch ohne nd sind)
      const todoRoh = datesRoh.filter(d => { const pk = picks[d]; if (!pk || !pk.nacht) return false; const f = pk.nacht, r = exRoh[d]; return force || !r || !Array.isArray(r.mx) || !Array.isArray(r.nd) || r.start !== f.start || r.ende !== f.ende || r.quelle !== pk.quelle; });
      const need = new Set(todoDays); for (const d of todoRoh) { need.add(d); need.add(addDays(d, -1)); }
      const list = [...need].sort(), pts = {};
      let done = 0;
      progress(T('Minutenpuls laden … {done}/{total}', {done: 0, total: list.length}));
      await pool(list, 3, async d => {
        try {
          const p = await call('get_heart_rate_intraday', {date: d, detailLevel: '1min'});
          pts[d] = ((p && p.points) || []).filter(x => x && isNum(x.value) && x.value > 25 && x.value < 230 && isNum(x.ts) && typeof x.time === 'string');
        } catch (e) { if (isFatal(e)) throw e; errs.push(fmtDay(d) + ': ' + connErr(e)); }
        done++; progress(T('Minutenpuls laden … {done}/{total}', {done, total: list.length}));
      });

      progress(T('Rechnen …'));
      let nDays = 0, nNights = 0, nErh = 0;
      const daysAll = {...exDays};
      for (const d of todoDays) {
        if (!pts[d] || !pts[d].length) continue;
        const doc = {datum: d, alg: CORE.ALG_TAGE, ruhepuls: P.rhr, hfmax: P.hfmax, ...CORE.zonesForDay(pts[d], P.rhr, P.hfmax), vollstaendig: d < doneCutoff, t: Date.now()};
        daysAll[d] = doc;
        nDays += await putIfChanged('tage', d, doc, exDays[d]);
      }
      // 4) Rohdaten je Nacht (Puls, Min/Max je Minute, Wach laut Fitbit)
      const rohAll = {...exRoh};
      for (const d of todoRoh) {
        const pk = picks[d], f = pk.nacht, st = f.start, en = f.ende, n = Math.max(0, Math.round((en - st) / 60000));
        const hr = new Array(n).fill(null), mn = new Array(n).fill(null), mx = new Array(n).fill(null), wk = new Array(n).fill(0), cov = new Array(n).fill(0);
        for (const p of [...(pts[addDays(d, -1)] || []), ...(pts[d] || [])]) {
          const i = Math.floor((p.ts - st) / 60000);
          if (i >= 0 && i < n) { hr[i] = p.value; if (isNum(p.min)) mn[i] = p.min; if (isNum(p.max)) mx[i] = p.max; }
        }
        // Wach aus den wake-Segmenten aller Teile; nd = Minuten ohne Phasenabschnitt (Lücken zwischen Teilen, Anfang/Ende ohne Daten). Teile ohne Phasenliste zählen als abgedeckt (unbekannt, nicht „ohne Daten“).
        for (const part of partsOf(f)) {
          const data = (part.levels && part.levels.data) || [];
          if (!data.length) { const a = Math.floor((Date.parse(part.startTime) - st) / 60000), b = Math.ceil((Date.parse(part.endTime) - st) / 60000); for (let i = Math.max(0, a); i < Math.min(n, b); i++) cov[i] = 1; continue; }
          for (const seg of data) {
            const a = Math.floor((Date.parse(seg.dateTime) - st) / 60000), b = a + Math.round(seg.seconds / 60), isWake = seg.level === 'wake' || seg.level === 'awake';
            for (let i = Math.max(0, a); i < Math.min(n, b); i++) { cov[i] = 1; if (isWake) wk[i] = 1; }
          }
        }
        const nd = cov.map(c => c ? 0 : 1);
        if (hr.filter(x => x != null).length < 60) { errs.push(T('Nacht {tag}: zu wenig Pulsdaten', {tag: fmtDay(d)})); continue; }
        const doc = {datum: d, start: st, ende: en, quelle: pk.quelle, hr, mn, mx, wk, nd};
        rohAll[d] = doc;
        await db.collection('roh').doc(d).set(doc);
      }
      // 5) Nächte: persönliche Basis aus bis zu 28 Vornächten, Kalibrierung einmalig, dann eingefroren
      const nightDates = Object.keys(rohAll).filter(d => d >= addDays(start, -28)).sort();
      const items = [], statsHist = [];
      for (const d of nightDates) {
        const r = rohAll[d];
        const P = CORE.prepNight(r.hr, r.mn, r.mx, r.wk, r.nd);
        const pk = picks[d];
        // ohne Fitbit-Rahmen, ohne Feinwerte oder mit unvollständiger Fitbit-Nacht (auch ohne Withings zum Vergleich): eingeschränkt, nicht in Basis und Kalibrierung
        const base = CORE.baseFrom(statsHist.slice(-28));
        // 1.6.2: Ohne Fitbit-Schlafsitzung liefert die Uhr weniger Pulswerte je Minute und kaum Spannweite; das Modell liest das als Tiefschlaf.
        // Grenzen aus den eigenen Nächten: normal 1,7 bis 2,4 Spitzen je 5 min und Spannweite 7,6 bis 11,8 bpm; 08.11.2026: 1,1 und 2,2.
        const duenn = !!(base && P.stats && ((isNum(base.insMean) && base.insMean > 0 && isNum(P.stats.insMean) && P.stats.insMean < 0.6 * base.insMean)
          || (isNum(base.rngMed) && base.rngMed > 0 && isNum(P.stats.rngMed) && P.stats.rngMed < 0.5 * base.rngMed)));
        const lim = duenn || r.quelle === 'withings' || !P.hasRange || !!(pk && (pk.quelle === 'withings' || pk.unsicher));
        items.push({d, P, base, r, lim, duenn});
        if (!lim) statsHist.push(P.stats);
      }
      // ALG bleibt 12: neu kalibriert wird nur, wenn das Ziel um mehr als 5 min vom eingefrorenen abweicht
      if (!kal || kal.alg !== CORE.ALG || force || Math.abs((isNum(kal.zielTief) ? kal.zielTief : CORE.ZIEL_TIEF) - zielTief) > 5) {
        const c = CORE.calibrate(items.filter(it => !it.lim).map(it => ({P: it.P, base: it.base})), zielTief);
        if (c) { kal = {...c, alg: CORE.ALG, ziel_quelle: zielQuelle, ziel_n: zielN, t: Date.now()}; await db.collection('kalibrierung').doc('aktuell').set(kal); }
      }
      const calib = kal && kal.alg === CORE.ALG ? kal : {cD: 0, cR: 0};
      const nightsAll = {...exNights};
      for (const it of items) {
        if (it.d < start) continue;
        const r = CORE.stageNight(it.P, it.base, calib, it.r.start);
        const old = exNights[it.d] || {};
        const mid = it.r.start + (it.r.ende - it.r.start) / 2;
        let mitte = localMinutes(mid); if (mitte < 720) mitte += 1440;
        const pk = picks[it.d], nds = ndSegs(it.r.nd);
        const doc = {datum: it.d, alg: CORE.ALG, start: it.r.start, ende: it.r.ende, quelle: it.r.quelle, rahmen: pk ? pk.quelle : it.r.quelle, grund: pk ? pk.grund : (old.grund || null), ...r, mitte, eingeschraenkt: it.lim, kalibriert: !!(kal && kal.alg === CORE.ALG),
          fitbit: pk && pk.alt.fitbit ? summary(pk.alt.fitbit) : (old.fitbit || null), withings: pk && pk.alt.withings ? summary(pk.alt.withings) : (old.withings || null), t: Date.now()};
        if (nds) doc.ndSegs = nds;
        if (it.duenn) doc.puls_duenn = true;
        nightsAll[it.d] = doc;
        nNights += await putIfChanged('naechte', it.d, doc, exNights[it.d]);
      }
      // 6) Erholungs-Score je Morgen
      const dosisTage = new Set(Object.values(dosisDocs).map(x => x.datum));
      const row = d => {
        const m = allMet[d] || {}, n = nightsAll[d], prev = daysAll[addDays(d, -1)];
        const ok = n && n.alg === CORE.ALG && !n.eingeschraenkt;
        return {datum: d, lnR: isNum(m.rmssd) ? Math.log(m.rmssd) : null, rhrNacht: ok ? n.stats.p10 : null, tst: n && n.alg === CORE.ALG ? n.min.schlaf : null,
          waso: n && n.alg === CORE.ALG ? n.min.waso : null, mitte: n && n.alg === CORE.ALG ? n.mitte : null, trimpVortag: prev && isNum(prev.trimp) ? prev.trimp : null,
          haut: m.haut, atem: m.atem, spo2min: m.spo2min, rhrFitbit: m.rhrFitbit, dosisAenderung: dosisTage.has(d)};
      };
      const rows = []; for (let d = addDays(start, -40); d <= end; d = addDays(d, 1)) rows.push(row(d));
      for (let i = 0; i < rows.length; i++) {
        if (rows[i].datum < start) continue;
        const doc = {...CORE.recovery(rows, i), alg: CORE.ALG, t: Date.now()};
        nErh += await putIfChanged('erholung', rows[i].datum, doc, exErh[rows[i].datum]);
      }
      await db.collection('status').doc('letzter_lauf').set({t: Date.now(), tage: nDays, naechte: nNights, erholung: nErh, metriken: nMet, geladen: list.length, fehler: errs.slice(0, 6), hinweise: hints, dauerS: Math.round((Date.now() - t0) / 1000)});
      if (errs.length) msg(errs.slice(0, 3).join(' · '), 'warn');
    } catch (e) {
      const t = connErr(e);
      msg(t, 'bad');
      try { await db.collection('status').doc('letzter_lauf').set({t: Date.now(), tage: 0, naechte: 0, erholung: 0, geladen: 0, fehler: [t]}); } catch (e2) {}
    } finally { busy = false; $('btnRun').disabled = false; renderStatus(); }
  }

  // ---------- Diagramme ----------
  const niceMax = v => { if (v <= 10) return 10; const p = Math.pow(10, Math.floor(Math.log10(v))); const f = v / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p; };
  const tipEl = chart => { let t = chart.querySelector('.tip'); if (!t) { t = el('div', {class: 'tip'}); t.hidden = true; chart.appendChild(t); } return t; };
  function showTip(chart, x, y, title, rows) {
    const t = tipEl(chart); t.replaceChildren(el('div', {class: 't'}, title));
    for (const [cls, name, val] of rows) { const r = el('div', {class: 'r'}); const a = el('span'); if (cls) { const sw = el('span', {class: 'sw'}); sw.style.background = 'var(--' + cls + ')'; a.appendChild(sw); } a.appendChild(document.createTextNode(name)); r.append(a, el('span', {}, val)); t.appendChild(r); }
    t.hidden = false;
    const W = chart.clientWidth, tw = t.offsetWidth, th = t.offsetHeight;
    t.style.left = Math.max(0, Math.min(W - tw, x + 12)) + 'px';
    t.style.top = Math.max(0, y - th - 8) + 'px';
  }
  const hideTip = chart => { const t = chart.querySelector('.tip'); if (t) t.hidden = true; };

  // rows: [{key, label, vals:[...]}], classes: css-Klassen je Serie
  function barChart(chart, rows, classes, opts) {
    const W = Math.max(280, chart.clientWidth), H = opts.h || 220, m = {t: 10, r: 6, b: 24, l: 42};
    const iw = W - m.l - m.r, ih = H - m.t - m.b;
    const tot = rows.map(r => sum(r.vals));
    const top = Math.max(opts.floor || 10, ...tot);
    const ymax = opts.step ? Math.ceil(top / opts.step) * opts.step : niceMax(top);
    const nt = opts.step ? Math.max(1, Math.round(ymax / opts.step)) : 4, bw = iw / Math.max(1, rows.length), gap = Math.max(1, Math.min(6, bw * 0.28));
    const step = Math.max(1, Math.ceil(rows.length / Math.max(1, Math.floor(iw / 46))));
    let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="' + H + '" aria-hidden="true">';
    for (let k = 0; k <= nt; k++) { const v = ymax * k / nt, y = m.t + ih - ih * k / nt; s += '<line class="grid" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + y + '" y2="' + y + '"/><text x="' + (m.l - 6) + '" y="' + (y + 4) + '" text-anchor="end">' + opts.fmtY(v) + '</text>'; }
    rows.forEach((r, i) => {
      const x0 = m.l + i * bw; let y = m.t + ih;
      r.vals.forEach((v, k) => { if (!(v > 0)) return; const h = v / ymax * ih; y -= h; s += '<rect class="' + classes[k] + ' bar' + (r.key === opts.sel ? ' is-last' : '') + '" x="' + (x0 + gap / 2).toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + Math.max(1, bw - gap).toFixed(1) + '" height="' + h.toFixed(1) + '"/>'; });
      if (r.key === opts.sel) s += '<rect class="selmark" x="' + (x0 + gap / 2).toFixed(1) + '" y="' + (m.t + ih + 2) + '" width="' + Math.max(1, bw - gap).toFixed(1) + '" height="3"/>';
      if ((rows.length - 1 - i) % step === 0) s += '<text x="' + (x0 + bw / 2).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle"' + (r.key === opts.sel ? ' class="strong"' : '') + '>' + r.label + '</text>';
    });
    if (isNum(opts.avg) && opts.avg > 0 && opts.avg <= ymax) s += BL.ui.v2.chartAvg({x1: m.l, x2: W - m.r, y: +(m.t + ih - opts.avg / ymax * ih).toFixed(1), text: opts.avgText || ''});   // Schnittlinie (Diagramm-Regeln D3 K)
    s += '<rect class="hit" x="' + m.l + '" y="' + m.t + '" width="' + iw + '" height="' + (ih + 6) + '"/></svg>';
    chart.innerHTML = s;
    const svg = chart.querySelector('svg');
    const idx = ev => { const b = svg.getBoundingClientRect(); const x = (ev.clientX - b.left) * W / b.width; return Math.floor((x - m.l) / bw); };
    svg.addEventListener('pointermove', ev => {
      const i = idx(ev); if (i < 0 || i >= rows.length) { hideTip(chart); return; }
      const b = svg.getBoundingClientRect(), cb = chart.getBoundingClientRect();
      showTip(chart, ev.clientX - cb.left, ev.clientY - cb.top + (b.top - cb.top) * 0, opts.tipTitle(rows[i]), opts.tipRows(rows[i]));
    });
    svg.addEventListener('pointerleave', () => hideTip(chart));
    svg.addEventListener('click', ev => { const i = idx(ev); if (i >= 0 && i < rows.length) opts.onSelect(rows[i].key); });
    chart.onkeydown = ev => {
      if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
      ev.preventDefault();
      let i = rows.findIndex(r => r.key === opts.sel); if (i < 0) i = rows.length - 1;
      i = Math.max(0, Math.min(rows.length - 1, i + (ev.key === 'ArrowLeft' ? -1 : 1)));
      opts.onSelect(rows[i].key);
    };
  }

  function dayChart(chart, doc) {
    const W = Math.max(280, chart.clientWidth), H = 200, m = {t: 8, r: 6, b: 22, l: 42};
    const iw = W - m.l - m.r, ih = H - m.t - m.b;
    const k5 = doc.kurve5 || [], b = doc.grenzen;
    const vmax = Math.max(...k5.filter(isNum), b[1] + 10);
    const y0 = 40, y1 = Math.max(160, Math.ceil((vmax + 8) / 20) * 20);
    const Y = v => m.t + ih - (v - y0) / (y1 - y0) * ih, X = i => m.l + i / 288 * iw;
    let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="' + H + '" aria-hidden="true">';
    for (let k = 0; k < 5; k++) { const lo = b[k], hi = k < 4 ? b[k + 1] : y1; if (lo >= y1) continue; s += '<rect class="band ' + ZCLS[k] + '" x="' + m.l + '" width="' + iw + '" y="' + Y(Math.min(hi, y1)) + '" height="' + (Y(lo) - Y(Math.min(hi, y1))) + '"/>'; s += '<text x="' + (W - m.r - 4) + '" y="' + (Y(lo) - 3) + '" text-anchor="end">' + ZN[k] + ' ' + lo + '</text>'; }
    for (let v = y0; v <= y1; v += 20) s += '<text x="' + (m.l - 6) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + v + '</text>';
    for (let h = 0; h <= 24; h += 3) s += '<line class="grid" x1="' + X(h * 12) + '" x2="' + X(h * 12) + '" y1="' + m.t + '" y2="' + (m.t + ih) + '"/><text x="' + X(h * 12) + '" y="' + (H - 6) + '" text-anchor="middle">' + String(h).padStart(2, '0') + '</text>';
    let path = '', pen = false;
    k5.forEach((v, i) => { if (!isNum(v)) { pen = false; return; } path += (pen ? 'L' : 'M') + X(i + 0.5).toFixed(1) + ' ' + Y(Math.min(v, y1)).toFixed(1); pen = true; });
    s += '<path class="hrline" d="' + path + '"/><rect class="hit" x="' + m.l + '" y="' + m.t + '" width="' + iw + '" height="' + ih + '"/></svg>';
    chart.innerHTML = s;
    const svg = chart.querySelector('svg');
    svg.addEventListener('pointermove', ev => {
      const bb = svg.getBoundingClientRect(), cb = chart.getBoundingClientRect(); const x = (ev.clientX - bb.left) * W / bb.width;
      const i = Math.floor((x - m.l) / iw * 288); if (i < 0 || i >= 288) { hideTip(chart); return; }
      const h = Math.floor(i / 12), mi = (i % 12) * 5, v = k5[i];
      showTip(chart, ev.clientX - cb.left, ev.clientY - cb.top, String(h).padStart(2, '0') + ':' + String(mi).padStart(2, '0') + '–' + String(h + (mi === 55 ? 1 : 0)).padStart(2, '0') + ':' + String((mi + 5) % 60).padStart(2, '0'), [[null, T('Ø Puls'), isNum(v) ? v + ' bpm' : T('keine Daten')]]);
    });
    svg.addEventListener('pointerleave', () => hideTip(chart));
  }



  // Nacht: Puls, Tiefschlaf-Wahrscheinlichkeit und Hypnogramm
  const parseSegs = str => { const out = []; let pos = 0; for (const part of (str || '').split(',')) { if (!part) continue; const c = part[0], len = +part.slice(1); out.push({c, start: pos, len}); pos += len; } return out; };
  function nightChart(chart, n) {
    const W = Math.max(280, chart.clientWidth), m = {t: 8, r: 6, b: 22, l: 64};
    const hH = 110, pH = 46, lane = 15, lanes = [['W', T('Wach')], ['R', 'REM'], ['L', T('Leicht')], ['D', T('Tief')]];
    const top2 = m.t + hH + 8, top3 = top2 + pH + 10;
    const H = top3 + lanes.length * lane + m.b;
    const iw = W - m.l - m.r, N = n.min.fenster;
    const X = i => m.l + i / N * iw;
    const k5 = n.kurve5 || [], vals = k5.filter(isNum), pd = n.pdeep5 || [];
    const y0 = Math.floor((Math.min(...vals) - 4) / 5) * 5, y1 = Math.ceil((Math.max(...vals) + 4) / 5) * 5;
    const Y = v => m.t + hH - (v - y0) / Math.max(1, y1 - y0) * hH;
    let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="' + H + '" aria-hidden="true">';
    [y0, Math.round((y0 + y1) / 2), y1].forEach(v => { s += '<line class="grid" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + Y(v) + '" y2="' + Y(v) + '"/><text x="' + (m.l - 6) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + v + '</text>'; });
    // Tief-Wahrscheinlichkeit als Fläche
    s += '<text x="' + (m.l - 6) + '" y="' + (top2 + 10) + '" text-anchor="end">' + T('P(Tief)') + '</text><line class="grid" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + (top2 + pH) + '" y2="' + (top2 + pH) + '"/>';
    let area = 'M' + X(0).toFixed(1) + ' ' + (top2 + pH);
    pd.forEach((v, i) => { area += 'L' + X(i * 5 + 2.5).toFixed(1) + ' ' + (top2 + pH - (v || 0) / 100 * pH).toFixed(1); });
    area += 'L' + X(N).toFixed(1) + ' ' + (top2 + pH) + 'Z';
    s += '<path class="sD" style="opacity:.75" d="' + area + '"/>';
    for (const sg of parseSegs(n.ndSegs)) if (sg.c === 'N') s += '<rect class="nd" x="' + X(sg.start).toFixed(1) + '" y="' + m.t + '" width="' + Math.max(0.6, X(sg.start + sg.len) - X(sg.start)).toFixed(1) + '" height="' + (top3 + lanes.length * lane - m.t) + '"/>';   // Minuten ohne Phasendaten
    lanes.forEach(([c, name], li) => { s += '<text x="' + (m.l - 6) + '" y="' + (top3 + li * lane + 11) + '" text-anchor="end">' + name + '</text><line class="grid" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + (top3 + li * lane + lane) + '" y2="' + (top3 + li * lane + lane) + '"/>'; });
    for (const sg of parseSegs(n.segs)) {
      const x = X(sg.start), w = Math.max(0.6, X(sg.start + sg.len) - x);
      if (sg.c === 'N') { s += '<rect class="sN" x="' + x.toFixed(1) + '" y="' + top3 + '" width="' + w.toFixed(1) + '" height="' + (lanes.length * lane) + '"/>'; continue; }
      const li = lanes.findIndex(l => l[0] === sg.c); if (li < 0) continue;
      s += '<rect class="s' + sg.c + '" x="' + x.toFixed(1) + '" y="' + (top3 + li * lane + 2) + '" width="' + w.toFixed(1) + '" height="' + (lane - 4) + '"/>';
    }
    let path = '', pen = false;
    k5.forEach((v, i) => { if (!isNum(v)) { pen = false; return; } path += (pen ? 'L' : 'M') + X(i * 5 + 2.5).toFixed(1) + ' ' + Y(v).toFixed(1); pen = true; });
    s += '<path class="hrline" d="' + path + '"/>';
    if (n.tiefpunkt) { const i = (n.tiefpunkt.t - n.start) / 60000; s += '<circle cx="' + X(i).toFixed(1) + '" cy="' + Y(n.tiefpunkt.bpm).toFixed(1) + '" r="4" class="tpdot"/>'; }
    const firstHour = Math.ceil(n.start / 3600e3) * 3600e3, every = N > 600 ? 2 : 1;
    for (let t = firstHour, k = 0; t <= n.ende; t += 3600e3, k++) { if (k % every) continue; const i = (t - n.start) / 60000; s += '<line class="grid" x1="' + X(i) + '" x2="' + X(i) + '" y1="' + m.t + '" y2="' + (top3 + lanes.length * lane) + '"/><text x="' + X(i) + '" y="' + (H - 6) + '" text-anchor="middle">' + hhmm(t) + '</text>'; }
    s += '<rect class="hit" x="' + m.l + '" y="' + m.t + '" width="' + iw + '" height="' + (H - m.t - m.b) + '"/></svg>';
    chart.innerHTML = s;
    const svg = chart.querySelector('svg'), segs = parseSegs(n.segs);
    const nameOf = {W: T('Wach'), R: 'REM', L: T('Leicht'), D: T('Tief'), N: T('keine Daten')}, clsOf = {W: 'wach', R: 'rem', L: 'leicht', D: 'tief', N: 'nodata'};
    svg.addEventListener('pointermove', ev => {
      const bb = svg.getBoundingClientRect(), cb = chart.getBoundingClientRect(); const x = (ev.clientX - bb.left) * W / bb.width;
      const i = Math.floor((x - m.l) / iw * N); if (i < 0 || i >= N) { hideTip(chart); return; }
      const sg = segs.find(g => i >= g.start && i < g.start + g.len), k = Math.floor(i / 5);
      const rows = [];
      if (sg) rows.push([clsOf[sg.c], nameOf[sg.c], hm(sg.len) + ' h']);
      rows.push([null, T('P(Tief), 5 min'), isNum(pd[k]) ? pd[k] + ' %' : '–']);
      rows.push([null, T('Ø Puls, 5 min'), isNum(k5[k]) ? k5[k] + ' bpm' : '–']);
      showTip(chart, ev.clientX - cb.left, ev.clientY - cb.top, T('{zeit} Uhr', {zeit: hhmm(n.start + i * 60000)}), rows);
    });
    svg.addEventListener('pointerleave', () => hideTip(chart));
  }

  function scoreChart(chart, docs) {
    const W = Math.max(280, chart.clientWidth), H = 170, m = {t: 14, r: 6, b: 24, l: 34};
    const iw = W - m.l - m.r, ih = H - m.t - m.b, bw = iw / Math.max(1, docs.length), gap = Math.max(1, Math.min(6, bw * 0.28));
    const Y = v => m.t + ih - v / 100 * ih;
    const step = Math.max(1, Math.ceil(docs.length / Math.max(1, Math.floor(iw / 46))));
    let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="' + H + '" aria-hidden="true">';
    [0, 33, 67, 100].forEach(v => { s += '<line class="grid" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + Y(v) + '" y2="' + Y(v) + '"/><text x="' + (m.l - 6) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + v + '</text>'; });
    const lastIdx = docs.length - 1 - docs.slice().reverse().findIndex(d => isNum(d.score));
    docs.forEach((d, i) => {
      const x0 = m.l + i * bw;
      if (isNum(d.score)) s += '<rect class="b-' + d.band + (d.status && d.status.length ? ' prov' : '') + ' bar' + (i === lastIdx ? ' is-last' : '') + '" x="' + (x0 + gap / 2).toFixed(1) + '" y="' + Y(d.score).toFixed(1) + '" width="' + Math.max(1, bw - gap).toFixed(1) + '" height="' + (Y(0) - Y(d.score)).toFixed(1) + '"/>';
      if ((docs.length - 1 - i) % step === 0) s += '<text x="' + (x0 + bw / 2).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle"' + (i === lastIdx ? ' class="strong"' : '') + '>' + fmtShort(d.datum).slice(0, 6) + '</text>';
    });
    s += BL.ui.v2.chartAvg({x1: m.l, x2: W - m.r, y: +Y(50).toFixed(1), text: T('50 = dein üblicher Zustand')});   // Schnittlinie: 50 ist der eigene Normalzustand
    if (lastIdx >= 0 && docs[lastIdx]) { const d = docs[lastIdx]; s += '<text class="endt" x="' + (m.l + lastIdx * bw + bw / 2).toFixed(1) + '" y="' + (Y(d.score) - 4).toFixed(1) + '" text-anchor="' + (lastIdx > docs.length - 3 ? 'end' : 'middle') + '">' + d.score + '</text>'; }
    s += '<rect class="hit" x="' + m.l + '" y="' + m.t + '" width="' + iw + '" height="' + ih + '"/></svg>';
    chart.innerHTML = s;
    const svg = chart.querySelector('svg');
    svg.addEventListener('pointermove', ev => {
      const b = svg.getBoundingClientRect(), cb = chart.getBoundingClientRect(); const x = (ev.clientX - b.left) * W / b.width, i = Math.floor((x - m.l) / bw);
      if (i < 0 || i >= docs.length) { hideTip(chart); return; }
      const d = docs[i], z = d.z || {};
      showTip(chart, ev.clientX - cb.left, ev.clientY - cb.top, fmtDay(d.datum) + ': ' + (isNum(d.score) ? d.score : '–'), [[null, 'HRV', de(z.hrv, 2)], [null, T('Nachtpuls'), de(z.ruhepuls, 2)], [null, T('Schlaf'), de(z.schlaf, 2)], [null, T('Last'), de(z.last, 2)]]);
    });
    svg.addEventListener('pointerleave', () => hideTip(chart));
  }

  // ---------- Darstellung ----------
  const inRange = (arr, key) => { const from = addDays(today(), -(state.range - 1)); return arr.filter(x => x[key] >= from).sort((a, b) => a[key].localeCompare(b[key])); };
  function kpi(box, label, v, d) { const k = el('div', {class: 'kpi'}); k.append(el('div', {class: 'label'}, label), el('div', {class: 'v'}, v)); if (d) k.append(el('div', {class: 'd'}, d)); box.appendChild(k); }
  const BANDTXT = {gruen: T('gut erholt'), gelb: T('normal'), rot: T('niedrig')};

  // Mittel der Werte eines Tages-Schlüssels über ein Fenster von Tagen (inklusive), Zahl der Werte als zweites Ergebnis
  function winMean(map, d, from, to, min) {
    const v = []; for (let k = from; k <= to; k++) { const x = map[addDays(d, k)]; if (isNum(x)) v.push(x); }
    return v.length >= (min || 1) ? avg(v) : null;
  }
  // Vergleichszeilen der Erholung: HRV, Nachtpuls und Schlaf gegen die eigene Basis (28 Vortage). Der Zustand von HRV und Nachtpuls kommt aus dem z-Wert des Scores (0,5 SD = kleinste relevante Änderung, wie im Score; gleiche Größe wie der Balken), der von Schlaf aus der Dauer gegen den eigenen Schnitt (wie im Reiter Schlaf).
  function erholungCmp(last) {
    const V = BL.ui.v2, d = last.datum, z = last.z || {};
    const hrv = {}; state.met.forEach(m => { if (isNum(m.rmssd)) hrv[m.datum] = m.rmssd; });
    const nacht = {}, tst = {}; state.naechte.filter(n => n.alg === CORE.ALG && !n.eingeschraenkt && n.stats).forEach(n => { if (isNum(n.stats.p10)) nacht[n.datum] = n.stats.p10; });
    state.naechte.filter(n => n.alg === CORE.ALG && n.min).forEach(n => { if (isNum(n.min.schlaf)) tst[n.datum] = n.min.schlaf; });
    const zst = k => isNum(z[k]) ? (z[k] < -0.5 ? 'abweichend' : 'rahmen') : 'keine';
    const rows = [], fehlt = name => V.cmp({name, wert: 0, max: 1, text: T('fehlt'), zustand: 'keine'});
    const h7 = winMean(hrv, d, -6, 0, 4), hb = winMean(hrv, d, -28, -1, 14);
    rows.push(isNum(h7) && isNum(hb) ? V.cmp({name: 'HRV', wert: h7, schnitt: hb, text: Math.round(h7) + ' ms', schnittText: String(Math.round(hb)), zustand: zst('hrv')}) : fehlt('HRV'));
    const r3 = winMean(nacht, d, -2, 0, 1), rb = winMean(nacht, d, -28, -1, 14);
    rows.push(isNum(r3) && isNum(rb) ? V.cmp({name: T('Nachtpuls'), wert: r3, schnitt: rb, text: Math.round(r3) + ' bpm', schnittText: String(Math.round(rb)), zustand: zst('ruhepuls')}) : fehlt(T('Nachtpuls')));
    // Schlaf: Balken und Zustand kommen aus derselben Quelle wie der Reiter Schlaf (Dauer gegen den eigenen Schnitt, Regel „mehr als 20 % darunter“). Der z-Wert des Score-Teils „Schlaf“ (Dauer, Regelmäßigkeit, Wachzeit) färbt den Balken nicht (D3 K Auflage S-1).
    let t0 = tst[d], tb = winMean(tst, d, -28, -1, 14), szu = BL.koerper.balkenZustand(t0, tb);
    const all = allNights(), nacht1 = all.find(n => n.datum === d);
    if (nacht1) { const sv = schlafVergleich(nacht1, all); if (sv.avgs && isNum(sv.ph.schlaf) && isNum(sv.avgs.dauer)) { t0 = sv.ph.schlaf; tb = sv.avgs.dauer; szu = sv.bf.dauer === 'wenig' ? 'abweichend' : sv.bf.dauer === 'rahmen' ? 'rahmen' : 'keine'; } }
    rows.push(isNum(t0) && isNum(tb) ? V.cmp({name: T('Schlaf'), wert: t0, schnitt: tb, text: hm(t0) + ' h', schnittText: hm(tb), zustand: szu}) : fehlt(T('Schlaf')));
    return rows.join('');
  }

  function renderErholung() {
    const all = state.erholung.filter(d => d.alg === CORE.ALG).sort((a, b) => a.datum.localeCompare(b.datum));
    const docs = inRange(all, 'datum');
    const last = all.slice().reverse().find(d => isNum(d.score));
    const box = $('scoreBox');
    $('compRows').setAttribute('aria-label', T('koerper2.z.aria'));
    $('compRows').replaceChildren(); $('scoreFlags').replaceChildren(); $('scoreStatus').replaceChildren();
    $('fRechEb').innerHTML = $('mtScore') ? $('mtScore').innerHTML : '';
    if (!last) {
      $('scoreVal').textContent = '–'; $('scoreVal').setAttribute('aria-label', T('Erholungs-Score noch nicht berechnet')); $('scoreOf').textContent = '';
      $('scoreBand').textContent = T(BL.koerper.erholungSatz(null)); box.className = 'ehead'; $('scoreDate').textContent = T('Heute'); $('eCmp').replaceChildren();
      $('echart').replaceChildren(el('p', {class: 'bl2-empty'}, T('Noch kein Erholungs-Score. Er braucht mindestens 14 Nächte HRV und Nachtpuls; „Aktualisieren“ holt die Daten.')));
      $('scoreRec').classList.remove('is-locker');
      $('scoreRec').textContent = T('Noch kein Erholungs-Score. Er braucht mindestens 14 Nächte HRV und Nachtpuls; „Aktualisieren“ holt die Daten.'); return;
    }
    const alt = BL.koerper.tageszahl(last.datum, today()) > 1;   // Alt-Darstellung: Score älter als gestern, mit Datum
    $('scoreDate').textContent = last.datum === today() ? T('Heute') : alt ? T('koerper2.stand.alt', {datum: fmtDay(last.datum)}) : fmtDay(last.datum);
    $('scoreVal').textContent = String(last.score);
    $('scoreVal').setAttribute('aria-label', T('Erholungs-Score {score} von 100', {score: last.score}) + (BANDTXT[last.band] ? ', ' + BANDTXT[last.band] : ''));
    $('scoreOf').textContent = T('koerper2.er.von');
    // PA-11: Greift die HRV-Regel (wie auf Heute), sagt der Kopfsatz dasselbe wie die Empfehlung darunter
    const kopf = BL.koerper.erholungKopf(last.band, last.empfehlung), locker = kopf.key === 'koerper2.er.locker';
    $('scoreBand').textContent = T(kopf.key, kopf.p);
    $('scoreRec').classList.toggle('is-locker', locker);
    box.className = 'ehead band-' + last.band + (alt ? ' is-old' : '');
    for (const s of last.status || []) $('scoreStatus').appendChild(el('span', {class: 'chip'}, trRec(s)));
    const parts = [['hrv', 'HRV', 40], ['ruhepuls', T('Nachtpuls'), 25], ['schlaf', T('Schlaf'), 20], ['last', T('Trainingslast'), 15]];
    for (const [k, name, w] of parts) {
      const z = last.z[k], r = el('div', {class: 'comprow'});
      const bar = el('div', {class: 'zbar'}); const fill = el('span', {class: 'zfill ' + (isNum(z) ? (z >= 0 ? 'pos' : 'neg') : '')});
      if (isNum(z)) { const w2 = Math.min(50, Math.abs(z) / 3 * 50); fill.style.width = w2 + '%'; fill.style.left = z >= 0 ? '50%' : (50 - w2) + '%'; }
      bar.appendChild(fill);
      r.append(el('span', {}, name + ' · ' + w + ' %'), bar, el('span', {class: 'zword'}, T(BL.koerper.zWort(k, z))));   // PA-12: Worte statt z-Werte
      $('compRows').appendChild(r);
    }
    $('scoreRec').textContent = trRec(last.empfehlung) + (isNum(last.acwr) ? ' ' + T('Lastverhältnis akut/chronisch: {x}.', {x: de(last.acwr, 2)}) : '');
    for (const f of last.flags || []) $('scoreFlags').appendChild(el('li', {}, trRec(f)));
    $('eCmp').innerHTML = erholungCmp(last); $('eCmp').classList.toggle('is-old', alt);
    scoreChart($('echart'), docs);
  }

  function renderZones() {
    const days = inRange(state.tage.filter(d => d.alg === CORE.ALG_TAGE), 'datum');
    const chips = $('zchips'), kp = $('zkpis'), legend = $('zlegend');
    const open = $('zonenCard').open;
    { const td = state.tage.find(d => d.alg === CORE.ALG_TAGE && d.datum === today());   // Kurzwert der zugeklappten Karte: heutige Zonenminuten
      $('zonenSum').textContent = td ? T('pz.zonen.heute', {z2: td.z[1], gesamt: sum(td.z)}) : T('pz.zonen.leer'); }
    chips.replaceChildren(); kp.replaceChildren(); legend.replaceChildren();
    ZN.forEach((z, k) => { const sp = el('span'); const sw = el('span', {class: 'sw'}); sw.style.background = 'var(--' + ZCLS[k] + ')'; sp.append(sw, document.createTextNode(z + ' ' + ZNAME[k])); legend.appendChild(sp); });
    const PR = profil(), b = CORE.zoneBounds(PR.rhr, PR.hfmax);
    ZN.forEach((z, k) => { const c = el('span', {class: 'chip'}); const tag = el('b', {}, z); tag.style.background = 'var(--' + ZCLS[k] + ')'; c.append(tag, el('span', {class: 'num'}, k < 4 ? b[k] + '–' + (b[k + 1] - 1) + ' bpm' : T('ab {x} bpm', {x: b[k]}))); chips.appendChild(c); });
    const info = el('span', {class: 'chip'}); info.append(el('span', {class: 'muted'}, T('Ruhepuls fest {rhr} · HFmax {hfmax}', {rhr: PR.rhr, hfmax: PR.hfmax}))); chips.appendChild(info);
    if (!days.length) { if (open) $('zchart').replaceChildren(el('p', {class: 'bl2-empty'}, T('Noch keine Tage berechnet. „Aktualisieren“ holt den Minutenpuls der letzten 30 Tage.'))); else $('zchart').replaceChildren(); $('ztable').replaceChildren(); $('dchart').replaceChildren(); $('dFacts').replaceChildren(); return; }
    const t = today(), mon = addDays(t, -((dow(t) + 6) % 7)), pmon = addDays(mon, -7);
    const all = state.tage.filter(d => d.alg === CORE.ALG_TAGE);
    const wk = (from, to, f) => sum(all.filter(d => d.datum >= from && d.datum <= to).map(f));
    const z2 = d => d.z[1], z25 = d => d.z[1] + d.z[2] + d.z[3] + d.z[4];
    kpi(kp, T('Z2 diese Woche'), wk(mon, t, z2) + ' min', T('Vorwoche {x} min', {x: wk(pmon, addDays(mon, -1), z2)}));
    kpi(kp, T('Z2–Z5 diese Woche'), wk(mon, t, z25) + ' min', T('Vorwoche {x} min', {x: wk(pmon, addDays(mon, -1), z25)}));
    const full = days.filter(d => d.vollstaendig);
    kpi(kp, T('Ø Z1–Z5 pro Tag'), full.length ? Math.round(avg(full.map(d => sum(d.z)))) + ' min' : '–', T('{n} abgeschlossene Tage', {n: full.length}));
    kpi(kp, T('Trainingslast (TRIMP)'), Math.round(wk(mon, t, d => d.trimp || 0)) + '', T('diese Woche · Vorwoche {x}', {x: Math.round(wk(pmon, addDays(mon, -1), d => d.trimp || 0))}));
    if (!state.selDay || !days.some(d => d.datum === state.selDay)) state.selDay = days[days.length - 1].datum;
    const rows = days.map(d => ({key: d.datum, label: fmtShort(d.datum).slice(0, 6), vals: d.z, d}));
    if (open) barChart($('zchart'), rows, ZCLS, {   // zugeklappt hat das Diagramm keine Breite: der toggle-Hörer zeichnet beim Öffnen nach
      sel: state.selDay, floor: 30, fmtY: v => Math.round(v) + '',
      tipTitle: r => fmtDay(r.key) + (r.d.vollstaendig ? '' : ' ' + T('(läuft noch)')),
      tipRows: r => [...ZN.map((z, k) => [ZCLS[k], z, r.d.z[k] + ' min']), [null, 'TRIMP', de(r.d.trimp, 0)]],
      onSelect: k => { state.selDay = k; $('dDetails').open = true; renderZones(); },
    });
    const sel = days.find(d => d.datum === state.selDay);
    $('dTitle').textContent = T('Tagesverlauf {tag}', {tag: fmtDay(sel.datum)});   // Titel der zugeklappten Karte
    const f = $('dFacts'); f.replaceChildren();
    ZN.forEach((z, k) => { const sp = el('span'); sp.append(document.createTextNode(z + ' '), el('b', {}, String(sel.z[k]))); f.appendChild(sp); });
    const g = el('span'); g.append(document.createTextNode('TRIMP '), el('b', {}, de(sel.trimp, 0)), document.createTextNode(' · ' + T('getragen') + ' '), el('b', {}, hm(sel.getragen) + ' h')); f.appendChild(g);
    if (open) dayChart($('dchart'), sel);
    const tb = $('ztable'); tb.replaceChildren();
    const thead = el('thead'), hr = el('tr');
    [T('Tag'), ...ZN, 'Z1–Z5', 'Z2–Z5', 'TRIMP', T('getragen')].forEach(h => hr.appendChild(el('th', {scope: 'col'}, h)));
    thead.appendChild(hr); tb.appendChild(thead);
    const tbody = el('tbody');
    days.slice().reverse().forEach(d => {
      const tr = el('tr'); if (d.datum === state.selDay) tr.className = 'sel';
      tr.appendChild(el('td', {}, fmtDay(d.datum) + (d.vollstaendig ? '' : ' ·')));
      d.z.forEach(v => tr.appendChild(el('td', {}, String(v))));
      tr.append(el('td', {}, String(sum(d.z))), el('td', {}, String(z25(d))), el('td', {}, de(d.trimp, 0)), el('td', {}, hm(d.getragen)));
      tr.addEventListener('click', () => { state.selDay = d.datum; $('dDetails').open = true; renderZones(); $('dTitle').scrollIntoView({block: 'nearest', behavior: 'smooth'}); });
      tbody.appendChild(tr);
    });
    tb.appendChild(tbody);
  }

  // Kopfkarte „Letzte Nacht“: Dauer groß, Zeiten, Phasenbalken, Tiefschlaf-Index mit sicher/möglich
  function renderLastNight(n) {
    const box = $('nLast'); box.replaceChildren();
    if (!n) { box.hidden = true; return; }
    box.hidden = false;
    const segs = SK.map(s => ({s, v: Math.max(0, s.v(n))})), ph = phasen(n);
    const big = el('div', {class: 'big'}); big.append(document.createTextNode(hm(ph.schlaf)), el('small', {}, 'h'));
    const bar = el('div', {class: 'phasebar', role: 'img', 'aria-label': T('koerper2.sl.phasen', {tag: fmtDay(n.datum)})});
    segs.forEach(({s, v}) => { if (!v) return; const sp = el('span'); sp.style.flex = v + ' 0 0'; sp.style.background = 'var(--' + s.css + ')'; bar.appendChild(sp); });
    const leg = el('div', {class: 'phaselegend'});
    segs.forEach(({s, v}) => { const sp = el('span'); const sw = el('span', {class: 'sw'}); sw.style.background = 'var(--' + s.css + ')'; sp.append(sw, document.createTextNode(s.short + ' '), el('b', {}, hm(v))); leg.appendChild(sp); });
    box.append(el('div', {class: 'bl2-lbl'}, fmtDay(n.datum)), big,
      el('div', {class: 'when'}, T('{von} bis {bis}', {von: hhmm(n.start), bis: hhmm(n.ende)}) + (n.eingeschraenkt ? ' · ' + T('eingeschränkt') : '')), bar, leg,
      el('div', {class: 'idx'}, ph.quelle === 'withings'
        ? T('Puls-Index diese Nacht unzuverlässig ({grund}). Phasen von Withings.', {grund: unsicherGrund(n)})
        : indexUnsicher(n)
          ? T('Tiefschlaf-Index {tief} h, unzuverlässig ({grund})', {tief: hm(n.idx.tief), grund: unsicherGrund(n)})
          : T('Tiefschlaf-Index {tief} h (sicher {sicher} bis möglich {moeglich})', {tief: hm(n.idx.tief), sicher: hm(n.idx.tiefSicher), moeglich: hm(n.idx.tiefMoeglich)})));
  }
  // Rahmen der Nacht (Quelle der Zeiten) mit Grund; Nächte ohne Angabe (Bestand vor alg 12) zeigen nur die Einschränkung
  function rahmenText(n) {
    const fb = n.fitbit || {}, lue = fb.ohneDaten || 0;
    let t = '';
    if (n.rahmen === 'withings') {
      t = n.grund === 'nur_withings' ? T('Rahmen Withings (keine Fitbit-Sitzung)')
        : n.grund === 'fitbit_unvollstaendig_kurz' ? T('Rahmen Withings (Fitbit-Nacht zu kurz)')
        : T('Rahmen Withings (Fitbit-Nacht unvollständig: {min} min ohne Daten)', {min: lue});
    } else if (n.rahmen === 'fitbit') {
      t = (fb.teile || 1) > 1 ? T('Rahmen Fitbit ({n} Teile)', {n: fb.teile}) : T('Rahmen Fitbit');
      if (n.eingeschraenkt && n.grund === 'nur_fitbit' && lue > 60) t += ' · ' + T('unvollständig: {min} min ohne Daten, kein Withings zum Vergleich', {min: lue});
    }
    if (n.eingeschraenkt && n.rahmen !== 'withings' && !(n.grund === 'nur_fitbit' && lue > 60)) t += (t ? ' · ' : '') + T('eingeschränkt ({grund})', {grund: T('ohne Feinwerte')});
    if (n.puls_duenn) t += (t ? ' · ' : '') + T('Puls-Index unzuverlässig: zu wenige Pulswerte je Minute');
    return t ? ' · ' + t : (n.eingeschraenkt ? ' · ' + T('eingeschränkt') : '');
  }
  let lastNight = null;
  // Erweiterungspunkt unter der Kopfkarte (koerper:schlaf:rows); Einträge bekommen die letzte Nacht im Kontext
  function renderSchlafRows() {
    const c = $('schlafExt'); if (!c || !BL.ui || !BL.ui.ext) return;
    const done = () => { c.hidden = !c.children.length; };
    BL.ui.ext.render('koerper:schlaf:rows', c, {root: ROOT(), nacht: lastNight}, {as: 'row'}).then(done).catch(done);
  }
  // Köpfe: Schlaf-Kopf (Uhr, Befund, Vergleichsbalken) für die gewählte Nacht. Alle Nächte (ohne Zeitraum) liegen sortiert in `all`.
  const allNights = () => state.naechte.filter(n => n.alg === CORE.ALG && n.idx).sort((a, b) => a.datum.localeCompare(b.datum));
  const wnum = ph => ({tief: ph.tief, rem: ph.rem, dauer: ph.schlaf, wach: ph.wach});
  function schlafVergleich(sel, all) {
    const prior = all.filter(n => n.datum < sel.datum && !n.eingeschraenkt).slice(-30);   // bis zu 30 Nächte vor der gewählten, ohne eingeschränkte
    const avgs = BL.koerper.schnitte(prior.map(n => wnum(phasen(n))));
    const ph = phasen(sel), fremd = ph.quelle === 'withings';
    const bf = BL.koerper.schlafBefund(wnum(ph), avgs, {tiefUnsicher: indexUnsicher(sel) && !fremd, phasenFremd: fremd});
    return {ph, avgs, bf, fremd};
  }
  function renderSchlafKopf(sel, all) {
    const dial = $('sDial'), cmp = $('sCmp'), idx = sel ? all.findIndex(n => n.datum === sel.datum) : -1;
    $('sPrev').disabled = idx <= 0; $('sNext').disabled = !sel || idx >= all.length - 1;
    { const r = ROOT(), a = r && r.activeElement; if (a && a.disabled && (a === $('sPrev') || a === $('sNext'))) $('sNav').focus(); }   // Fokus bleibt in der Nachtwahl, wenn ein Pfeil am Ende abgeschaltet wird (D3 K Abnahme)
    if (!sel) {
      dial.replaceChildren(); cmp.replaceChildren(); $('sNavT').textContent = ''; $('sIdx').textContent = '';
      const w = el('div', {class: 'bl2-empty'}); w.append(el('h2', {class: 'bl2-say'}, T('koerper2.sl.leer.satz')), el('span', {}, T('koerper2.sl.leer'))); dial.appendChild(w); return;
    }
    const V = BL.ui.v2, {ph, avgs, bf, fremd} = schlafVergleich(sel, all);
    const alt = BL.koerper.altNacht(sel.datum, today(), idx === all.length - 1);   // nur die neueste Nacht kann „alt“ sein; ältere Nächte sind Verlauf
    const befund = T(bf.key), tag = T('Nacht zum {tag}', {tag: fmtDay(sel.datum)});
    $('sNavT').replaceChildren(el('span', {class: 'sr-only'}, tag + ', '), document.createTextNode(hhmm(sel.start) + ' – ' + hhmm(sel.ende) + (sel.eingeschraenkt ? ' · ' + T('eingeschränkt') : '')));   // Datum für Screenreader (Live-Region; D3 K Abnahme)
    const hw = dial.clientWidth || ((window.innerWidth || 375) - 32), size = hw >= 310 ? 310 : 280;
    const d = BL.ui.dial({boegen: [{von: localMinutes(sel.start), bis: localMinutes(sel.ende), art: 'schlaf', breit: true, name: T('Schlaf')}], groesse: size, alt: alt,
      label: tag + ': ' + T('koerper2.sl.dial', {dauer: hm(ph.schlaf), von: hhmm(sel.start), bis: hhmm(sel.ende), befund: befund}) + (alt ? ' (' + T('koerper2.alt') + ')' : ''),
      mitte: {zahl: hm(ph.schlaf), unter: T('koerper2.sl.unter', {befund: befund}) + '\n' + tag}});
    dial.replaceChildren(d);
    // Hinweis aus 1.6.2: Phasen von Withings bzw. unsicherer Tiefschlaf-Index
    $('sIdx').textContent = fremd ? T('Puls-Index diese Nacht unzuverlässig ({grund}). Phasen von Withings.', {grund: unsicherGrund(sel)}) : indexUnsicher(sel) ? T('Tiefschlaf-Index {tief} h, unzuverlässig ({grund})', {tief: hm(sel.idx.tief), grund: unsicherGrund(sel)}) : '';
    const max = Math.max(ph.schlaf || 0, avgs ? avgs.dauer : 0, 1) * 1.08, mm = v => hm(v) + ' h';
    const row = (name, v, a, zst, extra) => {
      const hasA = isNum(a) && zst !== 'ohne' && zst !== 'unsicher';
      return V.cmp(Object.assign({name, wert: v, max, text: (zst === 'unsicher' ? '~ ' : '') + hm(v), zustand: zst === 'wenig' ? 'abweichend' : zst === 'rahmen' ? 'rahmen' : 'keine'},
        hasA ? {schnitt: a, schnittText: hm(a)} : {}, extra || {}));
    };
    const A = avgs || {};
    cmp.innerHTML = row(T('Tiefschlaf'), ph.tief, A.tief, bf.tief) + row('REM', ph.rem, A.rem, bf.rem) + row(T('koerper2.sl.dauer'), ph.schlaf, A.dauer, bf.dauer) +
      row(T('Wach'), ph.wach, A.wach, 'ohne', {farbe: 'sun', schnitt: isNum(A.wach) && !fremd ? A.wach : undefined, schnittText: isNum(A.wach) ? hm(A.wach) : undefined});
    cmp.classList.toggle('is-old', alt);
    cmp.setAttribute('aria-label', avgs ? T('koerper2.sl.cmp.aria', {n: avgs.n}) : T('koerper2.sl.cmp.keine'));
  }
  function renderNights() {
    const all = allNights(), nights = inRange(all, 'datum');
    const kp = $('skpis'), legend = $('slegend');
    kp.replaceChildren(); legend.replaceChildren();
    lastNight = all[all.length - 1] || null;
    if (!state.selNight || !all.some(n => n.datum === state.selNight)) state.selNight = lastNight ? lastNight.datum : null;
    const sel = all.find(n => n.datum === state.selNight) || null;
    renderSchlafKopf(sel, all); renderLastNight(sel); renderSchlafRows();
    $('rahmenInfo').textContent = sel ? rahmenText(sel).replace(/^ · /, '') : ''; $('rahmenInfo').hidden = !$('rahmenInfo').textContent;
    SK.forEach(s => { const sp = el('span'); const sw = el('span', {class: 'sw'}); sw.style.background = 'var(--' + s.css + ')'; sp.append(sw, document.createTextNode(s.name)); legend.appendChild(sp); });
    if (!nights.length) { $('schart').replaceChildren(el('p', {class: 'bl2-empty'}, T('Noch keine Nächte berechnet.'))); $('stable').replaceChildren(); $('nchart').replaceChildren(); $('nFacts').replaceChildren(); $('nNote').textContent = ''; $('nTitle').textContent = T('Nacht im Detail'); return; }
    const full = nights.filter(n => !n.eingeschraenkt), a = f => avg(full.map(f));
    kpi(kp, T('Ø Tiefschlaf-Index'), hm(a(n => n.idx.tief)) + ' h', T('davon erste 3,5 h: {x} h', {x: hm(a(n => n.idx.tief35))}));
    kpi(kp, T('Ø REM-Index'), hm(a(n => n.idx.rem)) + ' h', T('{x} % des Schlafs', {x: Math.round(100 * a(n => n.idx.rem / Math.max(1, n.min.schlaf)))}));
    kpi(kp, T('Ø erholsam'), hm(a(n => n.idx.erholsam)) + ' h', T('{x} % des Schlafs', {x: Math.round(100 * a(n => n.idx.erholsam / Math.max(1, n.min.schlaf)))}));
    kpi(kp, T('Ø Schlaf'), hm(a(n => n.min.schlaf)) + ' h', T('{n} Nächte', {n: full.length}) + (full.length < nights.length ? ' (' + T('{n} eingeschränkt ausgelassen', {n: nights.length - full.length}) + ')' : '') + ' · ' + T('Tiefpunkt früh in {n}', {n: full.filter(n => n.tiefpunkt && n.tiefpunkt.ersteHaelfte).length}));
    const rows = nights.map(n => ({key: n.datum, label: fmtShort(n.datum).slice(0, 6) + (phasen(n).quelle === 'withings' ? '*' : ''), vals: SK.map(s => Math.max(0, s.v(n))), n}));
    if (rows.some(r => phasen(r.n).quelle === 'withings')) { const sp = el('span', {class: 'muted'}, T('* Phasen von Withings: Puls-Index dieser Nacht unzuverlässig')); legend.appendChild(sp); }
    const avgDauer = avg(full.map(n => phasen(n).schlaf));   // Schnittlinie: Ø Schlafdauer der gezeigten Nächte (ohne eingeschränkte)
    barChart($('schart'), rows, SK.map(s => s.cls), {
      sel: state.selNight, floor: 360, step: 120, fmtY: v => hm(v), avg: avgDauer, avgText: isNum(avgDauer) ? 'Ø ' + hm(avgDauer) : '',
      tipTitle: r => T('Nacht zum {tag}', {tag: fmtDay(r.key)}),
      tipRows: r => { const ph = phasen(r.n); return ph.quelle === 'withings'
        ? [[null, T('Schlaf'), hm(ph.schlaf) + ' h'], ['tief', T('Tief (Withings)'), hm(ph.tief) + ' h'], ['rem', T('REM (Withings)'), hm(ph.rem) + ' h'], ['wach', T('Wach'), hm(ph.wach) + ' h'], [null, T('Puls-Index'), T('unzuverlässig ({grund})', {grund: unsicherGrund(r.n)})]]
        : [[null, T('Schlaf'), hm(r.n.min.schlaf) + ' h'], ['tief', T('Tief-Index'), hm(r.n.idx.tief) + ' h'], ['tief', T('Tief erste 3,5 h'), hm(r.n.idx.tief35) + ' h'], ['rem', T('REM-Index'), hm(r.n.idx.rem) + ' h'], ['erh', T('Erholsam'), hm(r.n.idx.erholsam) + ' h'], ['wach', T('Wach'), hm(r.n.min.wach) + ' h']].concat(indexUnsicher(r.n) ? [[null, T('Puls-Index'), T('unzuverlässig ({grund})', {grund: unsicherGrund(r.n)})]] : []); },
      onSelect: k => { state.selNight = k; $('nDetails').open = true; renderNights(); },
    });
    const n = sel;
    $('nTitle').textContent = T('Nacht zum {tag}', {tag: fmtDay(n.datum)}) + ', ' + hhmm(n.start) + '–' + hhmm(n.ende);
    const f = $('nFacts'); f.replaceChildren();
    const tp = n.tiefpunkt;
    [[T('Tief-Index'), hm(n.idx.tief) + ' (' + hm(n.idx.tiefSicher) + '–' + hm(n.idx.tiefMoeglich) + ')'], [T('erste 3,5 h'), hm(n.idx.tief35)], ['REM', hm(n.idx.rem)], [T('erholsam'), hm(n.idx.erholsam)], [T('wach'), hm(n.min.wach)],
      [T('Tiefpunkt'), tp ? (tp.ersteHaelfte ? T('{bpm} bpm um {zeit}, früh', {bpm: de(tp.bpm, 0), zeit: hhmm(tp.t)}) : T('{bpm} bpm um {zeit}, spät', {bpm: de(tp.bpm, 0), zeit: hhmm(tp.t)})) : '–']].forEach(([k, v]) => { const sp = el('span'); sp.append(document.createTextNode(k + ' '), el('b', {}, v)); f.appendChild(sp); });
    nightChart($('nchart'), n);
    const fb = n.fitbit || {}, wi = n.withings;
    const fbTxt = isNum(fb.tief) ? T('Tief {tief}, REM {rem}, wach {wach}', {tief: hm(fb.tief), rem: hm(fb.rem), wach: hm(fb.wach)}) : T('ohne Schlafphasen, wach {wach}', {wach: hm(fb.wach)});
    $('nNote').textContent = (n.eingeschraenkt ? T('Diese Nacht zählt nicht für Basis und Kalibrierung; die Phasen sind unsicherer.') + ' ' : '') + T('Zum Vergleich – Fitbit: {x}', {x: fbTxt}) + ' · ' + (wi ? T('Withings: Tief {tief}, REM {rem}, wach {wach}', {tief: hm(wi.tief), rem: hm(wi.rem), wach: hm(wi.wach)}) : T('Withings: keine Sitzung')) +
      ' · ' + (n.basis ? T('Persönliche Basis: Nachtpuls {bpm} bpm aus {n} Vornächten', {bpm: de(n.basis.med, 1), n: n.basis.n}) : T('Persönliche Basis: noch zu wenige Vornächte')) + (n.kalibriert ? '' : ' · ' + T('noch unkalibriert'));
    const tb = $('stable'); tb.replaceChildren();
    const thead = el('thead'), hr = el('tr');
    [T('Nacht zum'), T('Zeit'), T('Teile'), T('Schlaf'), T('Tief-Index'), T('sicher–möglich'), T('Tief 3,5 h'), 'REM', T('erholsam'), T('Tiefpunkt'), T('Fitbit Tief'), T('Withings Tief')].forEach(h => hr.appendChild(el('th', {scope: 'col'}, h)));
    thead.appendChild(hr); tb.appendChild(thead);
    const tbody = el('tbody');
    nights.slice().reverse().forEach(x => {
      const tr = el('tr'); if (x.datum === state.selNight) tr.className = 'sel';
      tr.append(el('td', {}, fmtDay(x.datum)), el('td', {}, hhmm(x.start) + '–' + hhmm(x.ende)), el('td', {class: 'teile'}, x.fitbit && x.fitbit.teile ? String(x.fitbit.teile) : '–'), el('td', {}, hm(x.min.schlaf)), el('td', {}, hm(x.idx.tief)), el('td', {}, hm(x.idx.tiefSicher) + '–' + hm(x.idx.tiefMoeglich)),
        el('td', {}, hm(x.idx.tief35)), el('td', {}, hm(x.idx.rem)), el('td', {}, hm(x.idx.erholsam)), el('td', {}, x.tiefpunkt ? de(x.tiefpunkt.bpm, 0) + (x.tiefpunkt.ersteHaelfte ? ' ' + T('(früh)') : '') : '–'),
        el('td', {}, x.fitbit && isNum(x.fitbit.tief) ? hm(x.fitbit.tief) : '–'), el('td', {}, x.withings && isNum(x.withings.tief) ? hm(x.withings.tief) : '–'));
      if (x.eingeschraenkt) tr.classList.add('lim');
      tr.addEventListener('click', () => { state.selNight = x.datum; $('nDetails').open = true; renderNights(); $('nTitle').scrollIntoView({block: 'nearest', behavior: 'smooth'}); });
      tbody.appendChild(tr);
    });
    tb.appendChild(tbody);
  }

  // Rangkorrelation (Spearman) für den Abgleich mit dem Morgen-Check
  function spearman(x, y) {
    const p = x.map((v, i) => [v, y[i]]).filter(([a, b]) => isNum(a) && isNum(b)); if (p.length < 10) return null;
    const rank = a => { const s = a.map((v, i) => [v, i]).sort((u, w) => u[0] - w[0]); const r = new Array(a.length); let i = 0; while (i < s.length) { let j = i; while (j + 1 < s.length && s[j + 1][0] === s[i][0]) j++; for (let k = i; k <= j; k++) r[s[k][1]] = (i + j) / 2; i = j + 1; } return r; };
    const rx = rank(p.map(q => q[0])), ry = rank(p.map(q => q[1])), mx = avg(rx), my = avg(ry);
    let num = 0, dx = 0, dy = 0; rx.forEach((v, i) => { num += (v - mx) * (ry[i] - my); dx += (v - mx) ** 2; dy += (ry[i] - my) ** 2; });
    return {rho: num / Math.sqrt(dx * dy), n: p.length};
  }
  function renderMorgen() {
    // Der Morgen-Check wird im Check-in (Bereich ci) erfasst; hier nur der Abgleich mit Score und Schlafindex
    const t = today(), mine = state.morgen.find(m => m.datum === t);
    const byDate = Object.fromEntries(state.morgen.map(m => [m.datum, m]));
    const erh = Object.fromEntries(state.erholung.filter(e => e.alg === CORE.ALG).map(e => [e.datum, e]));
    const nts = Object.fromEntries(state.naechte.filter(n => n.alg === CORE.ALG && n.idx).map(n => [n.datum, n]));
    const ds = Object.keys(byDate);
    const r1 = spearman(ds.map(d => erh[d] && erh[d].score), ds.map(d => byDate[d].erholt));
    const r2 = spearman(ds.map(d => nts[d] && nts[d].idx.tief), ds.map(d => byDate[d].erholt));
    const r3 = spearman(ds.map(d => erh[d] && erh[d].score), ds.map(d => isNum(byDate[d].kss) ? -byDate[d].kss : null));
    let txt = T('{n} Einträge', {n: state.morgen.length}) + ' · ' + (mine ? T('heute gespeichert') : T('heute noch offen')) + '.';
    if (r1 || r2) txt += ' ' + T('Zusammenhang mit „Erholt“: Score ρ = {score}, Tiefschlaf-Index ρ = {tief}', {score: r1 ? de(r1.rho, 2) : '–', tief: r2 ? de(r2.rho, 2) : '–'}) + (r3 ? ', ' + T('Score vs. Wachheit ρ = {x}', {x: de(r3.rho, 2)}) : '') + ' ' + T('(ab etwa 0,3 brauchbar).');
    else txt += ' ' + T('Ab 10 Einträgen mit Score zeigt die Seite, ob die Zahlen zu deinem Befinden passen.');
    $('mInfo').textContent = txt;
    renderRows();
  }
  function renderDosis() {
    const tb = $('dtable'); tb.replaceChildren();
    const thead = el('thead'), hr = el('tr'); [T('Datum'), T('pz.dosis.mittel'), T('Dosis'), ''].forEach(h => hr.appendChild(el('th', {scope: 'col'}, h))); thead.appendChild(hr); tb.appendChild(thead);
    const tbody = el('tbody');
    state.dosis.slice().sort((a, b) => b.datum.localeCompare(a.datum)).forEach(d => {
      const tr = el('tr'); const btn = el('button', {type: 'button', class: 'btn ghost sm'}, T('Entfernen'));
      btn.addEventListener('click', async ev => { ev.stopPropagation(); if (btn.dataset.armed !== '1') { btn.dataset.armed = '1'; btn.textContent = T('Wirklich?'); setTimeout(() => { btn.dataset.armed = ''; btn.textContent = T('Entfernen'); }, 4000); return; } try { await db.collection('dosis').doc(d.id).delete(); } catch (e) { sheetMsg('dMsg', T('Löschen fehlgeschlagen.')); } });
      const td = el('td'); td.appendChild(btn);
      tr.append(el('td', {}, fmtDay(d.datum) + ' ' + d.datum.slice(0, 4)), el('td', {}, d.mittel), el('td', {}, d.dosis + (d.notiz ? ' · ' + d.notiz : '')), td);
      tbody.appendChild(tr);
    });
    if (!state.dosis.length) { const tr = el('tr'); const td = el('td', {colspan: '4'}, T('Noch keine Einträge.')); tr.appendChild(td); tbody.appendChild(tr); }
    tb.appendChild(tbody);
    renderRows();
  }
  // Kontext aus Blutwerten: live aus der Blutwerte-Datenbank (Collections werte/marker), nichts von Hand gepflegt.
  // Fest ist nur, WELCHE Marker für Schlaf/Erholung relevant sind und warum; Wert, Datum, Status und Bewertung kommen aus den Daten.
  const LAB_CTX = [
    ['fer', T('Eisenspeicher. Niedriges Ferritin geht mit unruhigem Schlaf (Restless Legs), weniger Tiefschlaf und Müdigkeit einher.')],
    ['vitd', T('Niedrige Werte gehen mit schlechterer Schlafqualität einher. Ohne Zufuhr fällt der Wert im Winter.')],
    ['hk', T('Steigt unter TRT. Hoher Hämatokrit kann Ruhepuls und nächtliche Atmung beeinflussen.')],
    ['hb', T('Sauerstofftransport. Steigt unter TRT, sinkt bei Eisenmangel.')],
    ['tsh', T('Schilddrüse. Über- oder Unterfunktion verändert Ruhepuls und HRV.')],
    ['tt', T('Testosteron. Verlauf unter TRT; Abstand zur Injektion beeinflusst den Wert.')],
    ['hsc', T('Entzündung. Erhöhtes CRP senkt die HRV und verfälscht Ferritin nach oben.')],
    ['b12', T('Nerven und Blutbildung. Bei vegetarischer Ernährung im Blick behalten.')],
  ];
  const labFmt = v => { const x = Number(v); return isFinite(x) ? new Intl.NumberFormat(LOC(), {maximumFractionDigits: 6, useGrouping: false}).format(x) : String(v); };
  const labDate = d => { if (!d) return ''; try { return BL.i18n.date(d, 'short2'); } catch (e) { return d.slice(8, 10) + '.' + d.slice(5, 7) + '.' + d.slice(2, 4); } };
  function labStatus(w, m) {
    if (w.ampel === 'rot') return 'hi';
    if (w.ampel === 'gelb') return 'offen';
    if (w.ampel === 'gruen') return 'ok';
    const lab = isNum(w.ref_lo) || isNum(w.ref_hi);
    const lo = lab ? (isNum(w.ref_lo) ? w.ref_lo : null) : m.lo, hi = lab ? (isNum(w.ref_hi) ? w.ref_hi : null) : m.hi;
    if (hi != null && w.wert > hi && w.q !== '<') return 'hi';
    if (lo != null && (w.wert < lo || (w.q === '<' && w.wert <= lo))) return 'hi';
    return lo != null || hi != null ? 'ok' : '';
  }
  function renderLabor() {
    const box = $('labList'); box.replaceChildren();
    const W = state.werte;
    if (!Array.isArray(W)) { box.appendChild(el('p', {class: 'bl2-empty'}, T('Blutwerte werden geladen …'))); $('labNote').textContent = ''; return; }
    const cat = {}; (BL.data.bwCatalog || []).forEach(m => { cat[m.id] = m; }); (state.marker || []).forEach(m => { if (m && m.id) cat[m.id] = m; });
    let letzte = '';
    for (const [id, warum] of LAB_CTX) {
      const m = cat[id] || {name: id, unit: ''};
      const ws = W.filter(w => w.marker === id && isNum(w.wert) && w.datum).sort((a, b) => a.datum.localeCompare(b.datum));
      const w = ws[ws.length - 1], prev = ws.length > 1 ? ws[ws.length - 2] : null;
      if (w && w.datum > letzte) letzte = w.datum;
      const st = w ? labStatus(w, m) : 'offen';
      const unit = w && typeof w.einheit === 'string' ? w.einheit : m.unit;
      const wert = w ? (w.q || '') + labFmt(w.wert) + ' ' + unit + ' (' + labDate(w.datum) + ')' : T('nie gemessen');
      // Kurzbewertung aus der Notiz („… · Bewertung rot: …“), sonst die Relevanz für Schlaf/Erholung
      const bew = w && typeof w.notiz === 'string' && /Bewertung\s/.test(w.notiz) ? w.notiz.replace(/^.*Bewertung\s+(rot|gelb|grün|gruen):?\s*/i, '') : '';
      const hin = (bew ? bew + '. ' : '') + (prev ? T('Vorher {wert} ({datum}).', {wert: (prev.q || '') + labFmt(prev.wert), datum: labDate(prev.datum)}) + ' ' : '') + (bew ? '' : warum);
      const r = el('div', {class: 'labrow ' + st});
      r.append(el('span', {class: 'labname'}, m.name), el('span', {class: 'num'}, wert), el('span', {class: 'muted'}, hin));
      box.appendChild(r);
    }
    $('labNote').textContent = (letzte ? T('Automatisch aus deiner Blutwerte-Datenbank, letzte Abnahme {datum}.', {datum: labDate(letzte)}) : T('Automatisch aus deiner Blutwerte-Datenbank.')) + ' ' + T('Blutwerte ändern sich über Wochen. Sie fließen deshalb nicht in den Tages-Score ein und dienen als Erklärung, wenn Trends abfallen.');
  }
  // Kurzer Stand über den Reitern (mit Alt-Kennzeichnung); der Technik-Text („… Tage Minutenpuls geladen …“) steht in „Quelle und Datenstand“ (D3 K)
  function renderStatus() {
    if (busy) return;
    const s = state.status, info = ROOT().querySelectorAll('.srcinfo');
    if (!s) { const t0 = avail.ok ? T('Noch nicht berechnet.') : (coreT(avail.reason) || T('Berechnen geht nur in der App auf dem Handy, mit verbundenen Gesundheitsdaten.')); $('status').textContent = t0; info.forEach(e => { e.textContent = t0; }); return; }
    const when = new Date(s.t).toLocaleString(LOC(), {day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'});
    const tag = ymd(s.t) === today() ? T('Stand heute {zeit}', {zeit: hhmm(s.t)}) : T('Stand {datum} {zeit}', {datum: fmtShort(ymd(s.t)), zeit: hhmm(s.t)});
    BL.ui.setContext(ROOT(), tag);
    const alt = Date.now() - s.t > 36 * 3600e3;   // wie die Daten-Seite und Heute: nach 36 Stunden gilt der Abruf als alt
    // PA-13: Der Stand steht schon in der Kopfzeile (setContext oben): hier nur die Warnung, wenn die Daten alt sind
    $('status').textContent = alt ? T('koerper2.alt.satz') : '';
    $('status').classList.toggle('is-old', alt);
    const k = state.kalib;
    const kz = $('kalZiel');
    if (kz) {
      const ok = k && k.alg === CORE.ALG && isNum(k.zielTief);
      kz.hidden = !ok;
      kz.textContent = !ok ? '' : k.ziel_quelle === 'eeg' ? T('pz.kalziel.eeg', {min: Math.round(k.zielTief), n: k.ziel_n}) : T('pz.kalziel.std', {min: Math.round(k.zielTief)});
    }
    const txt = T('Zuletzt berechnet {wann} · {geladen} Tage Minutenpuls geladen, {tage} Tage, {naechte} Nächte und {erholung} Scores neu', {wann: when, geladen: s.geladen || 0, tage: s.tage || 0, naechte: s.naechte || 0, erholung: s.erholung || 0}) +
      (k && k.alg === CORE.ALG ? ' · ' + T('kalibriert auf {n} Nächte', {n: k.n}) : ' · ' + T('noch nicht kalibriert')) + (s.fehler && s.fehler.length ? ' · ' + T('{n} Hinweis(e)', {n: s.fehler.length}) : '') + (s.hinweise && s.hinweise.length ? ' · ' + s.hinweise.map(coreT).join(' · ') : '');
    info.forEach(e => { e.textContent = txt; });
  }
  // Schlafdauer aus: Gerät | Puls (Radiogruppe, gleicher Speicher wie der Chip auf Heute und Einstellungen → Schlaf & Erholung)
  function renderDauerQuelle() {
    const box = $('sdQuelle'); if (!box) return;
    const q = BL.sleepUi && BL.sleepUi.dauerQuelle ? BL.sleepUi.dauerQuelle() : 'geraet';
    box.hidden = !(BL.sleepUi && BL.sleepUi.config);
    box.querySelectorAll('[data-dq]').forEach(b => {
      const on = b.dataset.dq === q, lbl = T(b.dataset.dq === 'puls' ? 'sd.dauer.puls.kurz' : 'sd.dauer.geraet.kurz');
      if (b.textContent !== lbl) b.textContent = lbl;
      b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1;
    });
  }
  async function setDauerQuelle(v) {
    if (!BL.sleepUi || !BL.sleepUi.config || v === BL.sleepUi.dauerQuelle()) return;
    try {
      const d = await BL.sleepUi.config.save({dauer_quelle: v});
      BL.ui.toast(T('sd.dauer.umgeschaltet', {quelle: BL.sleepUi.dauerLabel(d.dauer_quelle)}), {kind: 'ok'});
    } catch (e) { console.warn('Schlafdauer-Quelle:', e); }
    renderDauerQuelle();
  }
  $('sdQuelle').addEventListener('click', ev => { const b = ev.target.closest && ev.target.closest('[data-dq]'); if (b) setDauerQuelle(b.dataset.dq); });
  $('sdQuelle').addEventListener('keydown', ev => {   // Pfeiltasten wählen wie bei einer Radiogruppe und setzen den Fokus mit
    const keys = {ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1};
    if (!(ev.key in keys)) return;
    const bs = [...$('sdQuelle').querySelectorAll('[data-dq]')], i = bs.indexOf(ev.target.closest('[data-dq]')); if (i < 0) return;
    ev.preventDefault(); const nb = bs[(i + keys[ev.key] + bs.length) % bs.length];
    nb.focus(); setDauerQuelle(nb.dataset.dq);
  });
  BL.on('schlaf:config', renderDauerQuelle); BL.on('schlaf:dauer', renderDauerQuelle); BL.on('lang', renderDauerQuelle);
  const renderAll = () => { renderErholung(); renderZones(); renderNights(); renderMorgen(); renderDosis(); renderLabor(); renderDauerQuelle(); };

  // ---------- Sheets, Zeilen und Kopf-Aktion (Oberfläche der Hülle: BL.ui) ----------
  const sheets = {};
  function sheetMsg(id, t) { const m = $(id); m.textContent = t || ''; m.hidden = !t; }
  function openNode(key, nodeId, title, after) {
    if (sheets[key] && !sheets[key].closed) return sheets[key];
    sheets[key] = BL.ui.sheet(ROOT(), {title, node: $(nodeId), onClose: () => { delete sheets[key]; sheetMsg('dMsg', ''); }});
    if (after) after();
    return sheets[key];
  }
  const openMorgen = () => openNode('morgen', 'morgen', T('Abgleich Morgen-Check'), renderMorgen);
  const openDosis = () => openNode('dosis', 'medikation', T('Dosisänderung'), renderDosis);
  // Blutdruck gehört zu den Gerätedaten (hc, Panel „Daten“): dorthin wechseln und das Formular dort öffnen
  function openBp() { BL.nav.go('koerper', {sub: 'daten'}); BL.emit('hc:bp'); }
  function openPlus() {
    BL.ui.menuSheet(ROOT(), {title: T('Hinzufügen'), slot: 'koerper:plus', items: [
      {label: 'Blutdruck eintragen', icon: 'koerper', onTap: openBp}]});
  }
  function renderRows() { BL.ui.ext.render('koerper:erholung:rows', $('extRows'), {root: ROOT()}); }
  // Standardzeilen unter dem Hero; weitere Einträge kommen über denselben Erweiterungspunkt
  // Die Check-in-Zeile (Order 10) kommt aus src/core/77-ext-log.js; der Morgen-Check ist Teil des Check-ins. Hier bleibt der Abgleich mit Score und Schlafindex.
  BL.ui.ext.add('koerper:erholung:rows', {id: 'morgen-abgleich', order: 15, icon: 'check', when: () => state.morgen.length > 0, label: () => BL.t('wb.abgleich.row'),
    sub: () => BL.t('wb.abgleich.sub', {n: state.morgen.length}), onTap: openMorgen});
  BL.ui.ext.add('koerper:erholung:rows', {id: 'dosis', order: 20, icon: 'supplements', label: 'Dosisänderung',
    sub: () => { const l = state.dosis.slice().sort((a, b) => b.datum.localeCompare(a.datum))[0]; return l ? T('zuletzt {tag}', {tag: fmtDay(l.datum)}) : T('noch keine Einträge'); }, onTap: openDosis});
  BL.ui.ext.on('koerper:erholung:rows', renderRows);
  BL.ui.ext.on('koerper:schlaf:rows', renderSchlafRows);
  BL.ui.setAction(ROOT(), {icon: 'plus', label: 'Hinzufügen', onTap: openPlus});
  // Statuszeile und Aktualisieren gehören zu Erholung, Schlaf und Zonen, nicht zu den Gerätedaten (Panel „Daten“)
  BL.on('panel', e => {
    if (!e || e.pane !== 'pz') return;
    const host = e.panel === 'daten' || e.panel === 'masse';   // beide Panels sind Light-DOM-Hosts (hc, km) mit eigener Statuszeile und Hauptaktion
    $('statusBar').hidden = host; $('kalZiel').toggleAttribute('data-host', host);
    rollCheck();
    if (!host) setTimeout(renderAll, 0);   // Diagramme im jetzt sichtbaren Panel auf die echte Breite bringen
  });
  ['nDetails', 'dDetails', 'zonenCard', 'fVerlaufS', 'fVerlaufE'].forEach(id => $(id).addEventListener('toggle', () => { if ($(id).open) { renderZones(); renderNights(); renderErholung(); } }));
  // „So wird gerechnet“ und „So rechnet Baseline den Schlaf“: derselbe Text wie im Info-Blatt, hier als Faltzeile
  const renderHow = () => { const m = $('mtSchlaf'); if (m) $('fRechSb').innerHTML = m.innerHTML; const e = $('mtScore'); if (e) $('fRechEb').innerHTML = e.innerHTML; };
  BL.on('lang', () => setTimeout(renderHow, 0)); renderHow();
  // Wahl der Nacht: Pfeile und Wischen über die Uhr; die Wahl im Diagramm und in der Tabelle bleibt
  const stepNight = d => { const all = allNights(), i = all.findIndex(n => n.datum === state.selNight); const j = Math.max(0, Math.min(all.length - 1, (i < 0 ? all.length - 1 : i) + d)); if (all[j] && all[j].datum !== state.selNight) { state.selNight = all[j].datum; renderNights(); } };
  $('sPrev').addEventListener('click', () => stepNight(-1)); $('sNext').addEventListener('click', () => stepNight(1));
  { let x0 = null, y0 = null; const box = $('sDial');
    box.addEventListener('pointerdown', ev => { x0 = ev.clientX; y0 = ev.clientY; });
    box.addEventListener('pointerup', ev => { if (x0 == null) return; const dx = ev.clientX - x0, dy = ev.clientY - y0; x0 = y0 = null; if (Math.abs(dx) >= 40 && Math.abs(dx) > 1.5 * Math.abs(dy)) stepNight(dx < 0 ? 1 : -1); });   // nach links wischen = nächste Nacht
    box.addEventListener('pointercancel', () => { x0 = y0 = null; });
    $('sNav').addEventListener('keydown', ev => { if (ev.key === 'ArrowLeft') { ev.preventDefault(); stepNight(-1); } else if (ev.key === 'ArrowRight') { ev.preventDefault(); stepNight(1); } }); }
  // Tageswechsel und Rückkehr in die App: der Kopf zeigt die richtige Nacht (neueste) mit Alt-Kennzeichnung für den neuen Tag
  let rollDay = today();
  function rollCheck() { const t = today(); if (t === rollDay) return; rollDay = t; state.selNight = null; renderAll(); renderStatus(); }
  setInterval(rollCheck, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) rollCheck(); });
  window.addEventListener('focus', rollCheck); BL.on('app:resume', rollCheck);
  // Token koerper:zonen / #koerper/zonen: Erholung mit offener Zonen-Karte; koerper:erholung mit open:"dosis" öffnet das Dosis-Blatt (Suche)
  BL.on('view:sub', e => {
    if (!e || e.pane !== 'pz') return;
    if (e.sub === 'zonen') {
      BL.ui.panels(ROOT(), 'pz').select('erholung');
      const c = $('zonenCard'); c.open = true; renderZones();
      const sc = () => { try { c.scrollIntoView({block: 'start'}); } catch (x) {} };
      setTimeout(sc, 0); setTimeout(sc, 800);   // zweites Mal nach dem Aufbau der Diagramme und der Eintrittsanimation (die Karte rückt dabei um etwa 17 px)
    } else if (e.sub === 'erholung' && e.opts && e.opts.open === 'dosis') openDosis();
    else if (e.sub === 'masse' && e.opts && e.opts.add) setTimeout(() => BL.emit('km:add', e.opts.add), 0);   // km kennt das view:sub erst nach seinem ersten Start
  });

  function setRange(r) {
    state.range = r;
    document.querySelectorAll('[data-range]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.range === r)));
    try { localStorage.setItem('pz_range', String(r)); } catch (e) {}
    renderAll();
  }
  document.querySelectorAll('[data-range]').forEach(b => b.addEventListener('click', () => setRange(+b.dataset.range)));
  $('btnRun').addEventListener('click', () => { if (BL.premium) BL.premium.gate('health_sync', () => run(false)); else run(false); });
  try { $('mSub').textContent = BL.t('wb.abgleich.text'); $('mGo').textContent = BL.t('wb.abgleich.go'); } catch (e) {}
  $('mGo').addEventListener('click', () => { if (sheets.morgen) sheets.morgen.close(); BL.nav.go('checkin'); });
  $('dDate').value = today();
  $('dSave').addEventListener('click', async () => {
    if (!db) return;
    const datum = $('dDate').value, mittel = $('dMittel').value, dosis = $('dDose').value.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(datum) || !dosis) { sheetMsg('dMsg', T('Bitte Datum und Dosis angeben.')); return; }
    const id = datum + '_' + mittel.replace(/[^A-Za-z]/g, '');
    try { await db.collection('dosis').doc(id).set({id, datum, mittel, dosis, notiz: '', t: Date.now()}); $('dDose').value = ''; sheetMsg('dMsg', ''); BL.ui.toast(T('Dosisänderung gespeichert.'), {kind: 'ok'}); } catch (e) { sheetMsg('dMsg', T('Speichern fehlgeschlagen.')); }
  });
  setRange(state.range);
  let rt; new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(renderAll, 120); }).observe(document.querySelector('main'));

  (async () => {
    db = await BL.store(PFX);
    if (!db) { msg(T('Die Datenbank ist nicht verfügbar.'), 'bad'); progress(''); return; }
    avail = await BL.health.available();
    renderStatus();   // ohne Gerät bleibt der Knopf bedienbar: ein Klick erklärt, was fehlt
    BL.on('health', () => { BL.health.available().then(a => { avail = a; renderStatus(); }); });
    let first = true;
    db.collection('tage').onSnapshot(s => { state.tage = s.docs.map(d => d.data()).filter(d => d && d.datum && Array.isArray(d.z)); soon(renderZones); });
    db.collection('naechte').onSnapshot(s => { state.naechte = s.docs.map(d => d.data()).filter(d => d && d.datum && d.min); soon(renderNights); soon(renderMorgen); });
    db.collection('metriken').onSnapshot(s => { state.met = s.docs.map(d => d.data()).filter(d => d && d.datum); soon(renderErholung); });
    db.collection('erholung').onSnapshot(s => { state.erholung = s.docs.map(d => d.data()).filter(d => d && d.datum); soon(renderErholung); soon(renderMorgen); });
    db.collection('morgen').onSnapshot(s => { state.morgen = s.docs.map(d => d.data()).filter(d => d && d.datum); soon(renderMorgen); });
    db.collection('dosis').onSnapshot(s => { state.dosis = s.docs.map(d => ({...d.data(), id: d.id})).filter(d => d && d.datum); renderDosis(); });
    // Blutwerte liegen ohne Präfix (Blutwerte-Modul): eigene Verbindung ohne pz_
    BL.store().then(raw => {
      if (!raw) return;
      raw.collection('werte').onSnapshot(s => { state.werte = s.docs.map(d => d.data()).filter(Boolean); renderLabor(); }, () => {});
      raw.collection('marker').onSnapshot(s => { state.marker = s.docs.map(d => ({...d.data(), id: d.id})); renderLabor(); }, () => {});
    }).catch(() => {});
    db.collection('kalibrierung').onSnapshot(s => { const d = s.docs.find(x => x.id === 'aktuell'); state.kalib = d ? d.data() : null; renderStatus(); });
    db.collection('status').onSnapshot(s => {
      const d = s.docs.find(x => x.id === 'letzter_lauf'); state.status = d ? d.data() : null; renderStatus();
      if (first) { first = false; if (avail.ok && (!BL.premium || BL.premium.has('health_sync')) && (!state.status || Date.now() - state.status.t > AUTO_MIN * 60e3)) run(false, true); }
    });
  })();
})();

