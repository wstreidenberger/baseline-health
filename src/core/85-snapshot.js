/* ===================================================================
   BL.snapshot – Übersichts-Snapshot aus den lokalen Daten (PLAN 4.5)
   Besitzer: WP-D. Schreibt snapshot/aktuell (Struktur wie im Plan, version 2, quelle 'app'); die Übersicht (ov) liest nur dieses Dokument.

   API
     BL.snapshot.build(opts?)      berechnet und schreibt den Snapshot; Promise<Doc>. opts.ifChanged:true schreibt nur, wenn sich der Inhalt
                                   geändert hat oder der Snapshot älter als 6 h ist (für automatische Auslöser).
     BL.snapshot.compute()         wie build, schreibt aber nichts (Tests, Vorschau)
     BL.snapshot.ensure(grund, maxAlterMs?)  baut, wenn kein Snapshot da ist, er veraltet ist oder eine andere Version hat (nur bei vorhandenen Nutzerdaten)
     BL.snapshot.schedule(grund)   verzögert (Entprellung), nur bei Änderung
     BL.snapshot.get()             liest das gespeicherte Dokument (oder null)
   Auslöser: Start (Snapshot fehlt oder älter als 6 h), nach Gesundheitsabruf (Ereignis 'health'), Import ('import', 'data:imported',
   'coach:imported'), geänderte Blutwerte/Ziele, Öffnen der Übersicht (älter als 10 min) und die Schaltfläche in der Übersicht.
   Jeder Bereich wird für sich berechnet: Scheitert einer, trägt er quellen.<k>.fehler, die übrigen bleiben intakt.
   Block heute (Redesign R1, Heute-Ansicht): {erholung:{score,band,empfehlung,datum}, schlaf:{datum,dauer_min,tief_min,ziel_min,delta_min,quelle,grund,tief}, training:{woche,ziel,plan,heute}}.
   schlaf (Version 4, Paket P3 / Plan 1.6: zusätzlich dauer_puls_min = Schlafdauer der Puls-Auswertung (pz_naechte.min.schlaf) derselben Nacht wie dauer_min, null ohne Puls-Nacht; puls_eingeschraenkt, puls_datum;
   dauer_min bleibt der Gerätewert. Im reinen pz_naechte-Rückfall ohne Gerätenacht ist dauer_puls_min = dauer_min. Die Wahl Gerät/Puls liegt in config/schlaf.dauer_quelle und wirkt nur in der Heute-Ansicht.)
   schlaf (Version 3, Paket T2; Ergänzung Paket E4): Dauer und Tiefschlaf der letzten Nacht kommen aus der Nachtwahl der Geräte (BL.healthMap.pickSleep über hc_schlaf); tief_min ist der Gerätewert (Methode M1),
   tief = {methode, wert, einheit, key, params, unsicher, experimentell, relativ} die in config/schlaf gewählte Methode (BL.sleepUi / BL.sleepDeep). Der Puls-Index aus pz_naechte fließt
   nur in Methode M7 ein und nie als Minuten in tief_min. pz_naechte dient nur als Rückfall für dauer_min, wenn hc_schlaf leer ist.
   EEG-Schicht (PLAN-EEG-SCHLAF 3.3): srcHeute liest zusätzlich eeg_sitzungen (100 Tage) und config/schlaf.eeg_kalibrierung und übergibt beides an BL.sleepUi.fromData. tief_min bleibt der Gerätewert
   (null bei einer reinen Muse-Nacht ohne Gerätenacht); neu schlaf.tief_eff_min = wirksamer Wert (Muse-Nacht, kalibrierter oder Gerätewert, gerundet) und schlaf.tief_quelle "geraet"|"eeg"|"kal"
   (Herkunft und Anzahl der Paare stehen in tief.params: tief_quelle, tief_geraet, kal_n). Neubau nach den Ereignissen "eeg" und "schlaf:config". hc_schlaf wird 100 Tage zurück gelesen, weil das
   Kalibrierfenster 90 Tage umfasst.
   Felder fehlen, wenn es keine Daten gibt; bei einem Berechnungsfehler steht heute.fehler. ensure() baut Snapshots anderer Version oder ohne heute einmal neu.
   Alles ist deterministisch (nur Daten und Uhrzeit), es gibt keinen Netzwerkzugriff.
   =================================================================== */
(function(){
  "use strict";

  var DOC = "snapshot/aktuell", VERSION = 4, MAX_AGE_MS = 6 * 3600e3, VIEW_AGE_MS = 10 * 60e3;
  var Z2_GOAL = 150;                       /* Minuten Zone 2 pro Woche (Standard der App) */

  /* ---------- Hilfsfunktionen ---------- */
  function p2(n){ return (n < 10 ? "0" : "") + n; }
  function ymd(d){ return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()); }
  function addDays(s, n){ var p = s.split("-"); return ymd(new Date(+p[0], +p[1] - 1, +p[2] + n, 12)); }
  function weekdayMo(s){ var p = s.split("-"); return (new Date(+p[0], +p[1] - 1, +p[2], 12).getDay() + 6) % 7; }   /* Montag = 0 */
  function dm(s){ return typeof s === "string" && s.length >= 10 ? s.slice(8, 10) + "." + s.slice(5, 7) + "." : ""; }
  function num(x){ return typeof x === "number" && isFinite(x) ? x : null; }
  function rnd(x, d){ var f = Math.pow(10, d || 0); return Math.round(x * f) / f; }
  function de(x, d){ if(x == null || !isFinite(x)) return "–"; d = d || 0; return Number(rnd(x, d)).toLocaleString("de-DE", {minimumFractionDigits: d, maximumFractionDigits: d}); }
  function sign(x, d){ var r = rnd(Math.abs(x), d || 0); return (x < 0 ? "−" : "+") + de(r, d || 0); }
  function mean(a){ return a.length ? a.reduce(function(s, v){ return s + v; }, 0) / a.length : null; }
  function rows(snap){ return (snap && snap.docs ? snap.docs : []).filter(function(d){ return d.exists !== false; }).map(function(d){ return Object.assign({id: d.id}, d.data()); }); }
  /* Tempo 05.12.2026: ohne tiefe Kopie, nur für reine Leser (verschachtelte Teile eingefroren) */
  function rowsLesen(snap){ return (snap && snap.docs ? snap.docs : []).filter(function(d){ return d.exists !== false; }).map(function(d){ return Object.assign({id: d.id}, typeof d.peek === "function" ? d.peek() : d.data()); }); }
  function msg(e){ return String((e && e.message) || e || "unbekannter Fehler").slice(0, 200); }

  /* alle Dokumente einer Collection; fehlt sie, kommt [] */
  var rowsKopie = rows;
  async function all(db, coll){ return rows(await db.collection(coll).get()); }
  /* Dokumente mit field >= cutoff (Bereichsabfrage; ältere Speicher ohne where: absteigend lesen und filtern) */
  async function recent(db, coll, field, cutoff, lim, lesen){
    var rows = lesen ? rowsLesen : rowsKopie;
    var c = db.collection(coll);
    var L = lim || 1500, out;
    try { out = rows(await c.where(field, ">=", cutoff).limit(L).get()); }
    catch(e){ return rows(await c.orderBy(field, "desc").limit(L).get()).filter(function(r){ return String(r[field] || "") >= cutoff; }); }
    /* Limit erreicht: ohne orderBy schneidet der Speicher nach Id aufsteigend ab und behielte die ÄLTESTEN Einträge – dann die neuesten holen (absteigend), Reihenfolge wie bisher nach Id */
    if(out.length >= L){ try { out = rows(await c.where(field, ">=", cutoff).orderBy(field, "desc").limit(L).get()).sort(function(a, b){ return a.id < b.id ? -1 : a.id > b.id ? 1 : 0; }); } catch(e){} }
    return out;
  }
  async function one(db, path){ var s = await db.doc(path).get(); return s && s.exists ? s.data() : null; }

  /* Ø über einen Datumsbereich [von, bis] einer Reihe {datum: Wert} */
  function win(ser, from, to){
    var v = [], d; for(d in ser){ if(d >= from && d <= to && ser[d] != null) v.push(ser[d]); }
    return {m: mean(v), n: v.length};
  }
  function sparkOf(ser, anchor, n, dec){
    var out = [], i, v; for(i = n - 1; i >= 0; i--){ v = ser[addDays(anchor, -i)]; out.push(v == null ? null : rnd(v, dec)); }
    return out;
  }
  function lastKey(ser, to){ var k = Object.keys(ser).filter(function(d){ return d <= to && ser[d] != null; }).sort(); return k.length ? k[k.length - 1] : null; }

  /* ---------- Körper & Schlaf (hc_tage, hc_schlaf, hc_blutdruck) ---------- */
  /* Schlaf je Nacht: gemeinsame Auswahl nach der Quellenregel des Skills (BL.healthMap.pickSleep): Fitbit immer, Withings nur ohne zeitlich
     überlappende Fitbit-Sitzung, die längste verbleibende Sitzung ist die Nacht, kein Mitteln */
  function sleepSeries(list){
    var pick = BL.healthMap.pickSleep(list), ser = {};
    Object.keys(pick).forEach(function(d){ ser[d] = pick[d].nacht.schlaf / 60; });
    return ser;
  }

  async function srcHc(db, ctx){
    var today = ctx.today, cutoff = addDays(today, -30);
    var res = await Promise.all([recent(db, "hc_tage", "datum", cutoff, 2500, true), recent(db, "hc_schlaf", "datum", cutoff, 400),
      recent(db, "hc_blutdruck", "datum", addDays(today, -90), 600), one(db, "hc_status/letzter_abruf").catch(function(){ return null; })]);
    var ser = {ruhepuls: {}, hrv: {}, gewicht: {}, schritte: {}}, newest = "", v;
    res[0].forEach(function(r){
      var f = r.felder || {}; if(!r.datum) return;
      if(r.datum > newest) newest = r.datum;
      if(r.typ === "Ruhepuls" && f.Ruheherzfrequenz && (v = num(f.Ruheherzfrequenz.avg)) != null) ser.ruhepuls[r.datum] = v;
      /* nur RMSSD; SDNN (anderer Wertebereich) wird nie dazugemischt */
      if(r.typ === "HRV" && f["HRV (Nacht, RMSSD)"] && (v = num(f["HRV (Nacht, RMSSD)"].avg)) != null) ser.hrv[r.datum] = v;
      if(r.typ === "Gewicht" && f.Gewicht && (v = num(f.Gewicht.avg)) != null) ser.gewicht[r.datum] = v;
      if(r.typ === "Schritte" && f.Schritte && (v = num(f.Schritte.sum)) != null) ser.schritte[r.datum] = Math.round(v);
    });
    ser.schlaf = sleepSeries(res[1]);
    res[1].forEach(function(r){ if(r.datum && r.datum > newest) newest = r.datum; });
    var bp = res[2].filter(function(r){ return num(r.sys) != null && num(r.dia) != null && r.datum; });
    bp.forEach(function(r){ if(r.datum > newest) newest = r.datum; });
    return {ser: ser, bp: bp, status: res[3], newest: newest, leer: !res[0].length && !res[1].length && !bp.length};
  }

  /* Kacheln: Ø 7 Tage gegen die Vorwoche, Verlauf 14 Tage. good = Richtung, die als Verbesserung gilt ("down"/"up"/"" = keine Wertung) */
  var TILE_DEF = [
    {k: "Ruhepuls", key: "ruhepuls", u: "bpm", dec: 0, flat: 1, good: "down"},
    {k: "HRV", key: "hrv", u: "ms", dec: 0, flat: 2, good: "up"},
    {k: "Schlaf", key: "schlaf", u: "h", dec: 1, flat: 0.1, good: "up"},
    {k: "Gewicht", key: "gewicht", u: "kg", dec: 1, flat: 0.1, good: null},          /* Wertung aus dem aktiven Gewichtsziel */
    {k: "Blutdruck"},
    {k: "Schritte", key: "schritte", u: "", dec: 0, flat: 250, good: "up", skipToday: true}   /* heute ist der Tag noch nicht vollständig */
  ];

  function tileOf(def, ser, today, goalDir){
    var anchor = def.skipToday ? addDays(today, -1) : today;
    var cur = win(ser, addDays(anchor, -6), anchor), prev = win(ser, addDays(anchor, -13), addDays(anchor, -7));
    var s = sparkOf(ser, anchor, 14, def.dec);
    if(!s.some(function(x){ return x != null; })) return null;
    var good = def.key === "gewicht" ? goalDir : def.good;
    var t = {k: def.k, v: "", u: def.u, d: "", dir: "", s: s};
    if(cur.m == null){
      var lk = lastKey(ser, anchor);
      t.v = de(ser[lk], def.dec); t.d = "letzter Wert " + dm(lk); return t;
    }
    t.v = de(cur.m, def.dec);
    if(prev.m == null){ t.d = "keine Vorwoche zum Vergleich"; return t; }
    var diff = cur.m - prev.m;
    if(Math.abs(diff) < def.flat || rnd(Math.abs(diff), def.dec) === 0){ t.d = "unverändert ggü. Vorwoche"; return t; }
    t.dir = diff > 0 ? "up" : "down";
    t.d = sign(diff, def.dec) + " ggü. Vorwoche";
    if(good) t.tone = t.dir === good ? "good" : "bad";
    return t;
  }

  function bpTile(bp, today){
    if(!bp.length) return null;
    var from = addDays(today, -6), cur = bp.filter(function(r){ return r.datum >= from && r.datum <= today; });
    var lastD = bp.map(function(r){ return r.datum; }).sort().pop(), use = cur.length ? cur : bp.filter(function(r){ return r.datum === lastD; });
    var sys = mean(use.map(function(r){ return r.sys; })), dia = mean(use.map(function(r){ return r.dia; }));
    var by = {}; bp.forEach(function(r){ (by[r.datum] = by[r.datum] || []).push(r.sys); });
    var ser = {}; Object.keys(by).forEach(function(d){ ser[d] = mean(by[d]); });
    return {k: "Blutdruck", v: de(sys, 0) + "/" + de(dia, 0), u: "mmHg", dir: "", s: sparkOf(ser, today, 14, 0),
      d: (use.length > 1 ? "Ø aus " + use.length + " Messungen · " : "") + "zuletzt " + dm(lastD),
      _sys: sys, _dia: dia, _n: use.length, _aktuell: cur.length > 0};
  }

  /* Signal: titel/text bleiben deutsch (Coach, Cloud, Snapshot-Format). Zusätzlich key (Namensraum signal.*, ".t" = Titel, ".x" = Text) und p (rohe Parameter)
     für die Anzeige in der Oberfläche; BL.snapshot.sigView übersetzt daraus in der aktiven Sprache. */
  function sig(sev, titel, text, quelle, key, p){
    var o = {titel: titel, text: text, sev: sev, quelle: quelle};
    if(key){ o.key = key; if(p) o.p = p; }
    return o;
  }
  /* Parameter-Hüllen: Zahl mit Nachkommastellen / mit Vorzeichen, Datum, Bereich */
  function N(v, d, signed){ var o = {v: rnd(v, d || 0), d: d || 0}; if(signed) o.s = 1; return o; }
  /* viaParts = true: auch in Deutsch aus den signal.*-Teilen bauen (Test: muss dem gespeicherten deutschen Text entsprechen) */
  function sigText(s, lang, viaParts){
    var a = lang || (BL.i18n && BL.i18n.lang ? BL.i18n.lang() : "de");
    if(!s || !s.key || (a === "de" && !viaParts)) return {titel: s && s.titel, text: s && s.text};
    var P = {}, loc = BL.i18n.locale(), p = s.p || {};
    Object.keys(p).forEach(function(k){
      var v = p[k];
      if(v && typeof v === "object" && v.v != null){
        var f = new Intl.NumberFormat(loc, {minimumFractionDigits: v.d || 0, maximumFractionDigits: v.d || 0, signDisplay: v.s ? "exceptZero" : "auto"}).format(v.v);
        P[k] = (v.q || "") + f;
      } else if(v && typeof v === "object" && v.dt) P[k] = BL.i18n.date(v.dt, "dm");
      else if(v && typeof v === "object" && ("lo" in v || "hi" in v)){
        var nf = function(x){ return BL.i18n.num(x); };
        P[k] = v.lo != null && v.hi != null ? nf(v.lo) + "–" + nf(v.hi) : v.hi != null ? "< " + nf(v.hi) : v.lo != null ? "> " + nf(v.lo) : "";
      } else if(k === "src") P[k] = BL.t("signal.src." + String(v).toLowerCase());
      else P[k] = v;
    });
    var tit = s.mid ? BL.i18n.tn("marker." + s.mid, s.titel) : BL.i18n.tn(s.key.replace(/^(signal\.(?:weight|stale))\..*$/, "$1") + ".t", s.titel, P);
    return {titel: tit, text: BL.i18n.tn(s.key + ".x", s.text, P)};
  }

  function hcSignals(h, ctx, tiles, goal){
    var today = ctx.today, out = [], Q = "Körper & Schlaf", S = h.ser;
    /* Name des Bereichs, in dem „Jetzt abrufen“ liegt, aus der Konfiguration (Standard „Körper“, vom Nutzer umbenennbar) */
    var bereichDe = "Körper", bereich = "Körper";   /* bereichDe: gespeicherter deutscher Text (Coach, Cloud); bereich: Anzeige in der aktiven Sprache */
    try{
      var km = BL.config.get().modules.koerper; if(km && km.label) bereichDe = bereich = km.label;
      if(BL.nav && BL.nav.labelOf) bereich = BL.nav.labelOf("koerper") || bereich;
    }catch(e){}
    var rhrC = win(S.ruhepuls, addDays(today, -6), today), rhrP = win(S.ruhepuls, addDays(today, -13), addDays(today, -7));
    if(rhrC.m != null && rhrP.m != null && rhrC.m >= rhrP.m + 4)
      out.push(sig("warn", "Ruhepuls erhöht", "Ø " + de(rhrC.m) + " bpm in den letzten 7 Tagen, " + de(rhrC.m - rhrP.m) + " mehr als in der Vorwoche (Ø " + de(rhrP.m) + ").", Q, "signal.rhr.up", {m: N(rhrC.m), diff: N(rhrC.m - rhrP.m), prev: N(rhrP.m)}));
    var hrvC = win(S.hrv, addDays(today, -6), today), hrvP = win(S.hrv, addDays(today, -13), addDays(today, -7));
    if(hrvC.m != null && hrvP.m != null && hrvC.m <= hrvP.m * 0.85)
      out.push(sig("warn", "HRV gesunken", "Ø " + de(hrvC.m) + " ms, " + de(100 - hrvC.m / hrvP.m * 100) + " % weniger als in der Vorwoche (Ø " + de(hrvP.m) + " ms).", Q, "signal.hrv.down", {m: N(hrvC.m), pct: N(100 - hrvC.m / hrvP.m * 100), prev: N(hrvP.m)}));
    var slC = win(S.schlaf, addDays(today, -6), today);
    if(slC.m != null && slC.n >= 3){
      if(slC.m < 6) out.push(sig("warn", "Wenig Schlaf", "Ø " + de(slC.m, 1) + " h in den letzten " + slC.n + " Nächten.", Q, "signal.sleep.low", {m: N(slC.m, 1), n: slC.n}));
      else if(slC.m >= 7) out.push(sig("ok", "Schlaf", "Ø " + de(slC.m, 1) + " h in den letzten " + slC.n + " Nächten, im Normalbereich.", Q, "signal.sleep.ok", {m: N(slC.m, 1), n: slC.n}));
    }
    var bp = tiles.bp;
    if(bp && bp._aktuell && (bp._sys >= 135 || bp._dia >= 85))
      out.push(sig("bad", "Blutdruck erhöht", "Ø " + de(bp._sys) + "/" + de(bp._dia) + " mmHg aus " + bp._n + " Messung" + (bp._n === 1 ? "" : "en") + " (Grenze 135/85). Kontrolliere ihn in Ruhe nach und sprich bei anhaltend hohen Werten mit deiner Ärztin oder deinem Arzt.", Q, "signal.bp.high", {sys: N(bp._sys), dia: N(bp._dia), n: bp._n}));
    /* Drive-Import ausgefallen? Der Import läuft täglich; ist die neueste Messung älter als 3 Tage, erscheint ein ruhiger Hinweis (verschwindet mit dem nächsten Wert).
       Nur, wenn der Import die Blutdruck-Quelle ist (hc_status bp_via "drive") und überhaupt Messungen vorliegen. */
    if(h.status && h.status.bp_via === "drive" && h.bp.length){
      var bpNew = h.bp.reduce(function(m, r){ return r.datum > m ? r.datum : m; }, "");
      if(bpNew && bpNew < addDays(today, -3))
        out.push(sig("warn", "Blutdruck nicht aktuell", "Die letzte Messung ist vom " + dm(bpNew) + ". Aus Google Drive kamen seitdem keine neuen Werte. Prüfe, ob Health Sync noch läuft.", Q, "signal.bp.stale", {dt: {dt: bpNew}}));
    }
    /* Gewichtstrend gegen das aktive Ziel */
    if(goal){
      var wC = win(S.gewicht, addDays(today, -6), today), wP = win(S.gewicht, addDays(today, -13), addDays(today, -7));
      if(wC.m != null && wP.m != null){
        var dw = wC.m - wP.m, zt = num(goal.ziel), ztxt = zt != null ? " Ziel: " + de(zt, 1) + " kg." : "";
        if(goal.richtung === "runter" || goal.richtung === "hoch"){
          var want = goal.richtung === "runter" ? -1 : 1;
          if(dw * want >= 0.05) out.push(sig("ok", "Gewicht", "Ø " + de(wC.m, 1) + " kg, " + sign(dw, 1) + " kg ggü. Vorwoche, Richtung Ziel." + ztxt, Q, "signal.weight.toward" + (zt != null ? ".z" : ""), {m: N(wC.m, 1), dw: N(dw, 1, true), z: zt != null ? N(zt, 1) : null}));
          else if(dw * want <= -0.2) out.push(sig("warn", "Gewicht", "Ø " + de(wC.m, 1) + " kg, " + sign(dw, 1) + " kg ggü. Vorwoche, entgegen der Zielrichtung." + ztxt, Q, "signal.weight.against" + (zt != null ? ".z" : ""), {m: N(wC.m, 1), dw: N(dw, 1, true), z: zt != null ? N(zt, 1) : null}));
        } else if(goal.richtung === "halten"){
          if(Math.abs(dw) > 0.5) out.push(sig("warn", "Gewicht", "Ø " + de(wC.m, 1) + " kg, " + sign(dw, 1) + " kg ggü. Vorwoche, obwohl das Gewicht gehalten werden soll.", Q, "signal.weight.holdwarn", {m: N(wC.m, 1), dw: N(dw, 1, true)}));
          else out.push(sig("ok", "Gewicht", "Ø " + de(wC.m, 1) + " kg, stabil gegenüber der Vorwoche.", Q, "signal.weight.hold", {m: N(wC.m, 1)}));
        }
      }
    }
    /* kein Abruf seit 2 Tagen (nur, wenn überhaupt Körperdaten da sind) */
    if(!h.leer){
      var t = h.status && num(h.status.t), age = t != null ? (ctx.now - t) / 864e5 : null;
      if(age != null && age >= 2) out.push(sig("warn", "Gesundheitsdaten nicht aktuell", "Letzter Abruf vor " + Math.floor(age) + " Tagen. Öffne „" + bereichDe + "“ und tippe auf „Jetzt abrufen“.", Q, "signal.stale.days", {n: Math.floor(age), b: bereich}));
      else if(age == null && h.newest && h.newest < addDays(today, -2)) out.push(sig("warn", "Gesundheitsdaten nicht aktuell", "Die neuesten Körperdaten sind vom " + dm(h.newest) + ".", Q, "signal.stale.date", {dt: {dt: h.newest}}));
    }
    return out;
  }

  /* ---------- Training (sessions, pz_tage) ---------- */
  /* Arbeitssatz wie im Trainingsmodul: ausgefüllt, nicht abgehakt-falsch, kein Aufwärmsatz (tag 'W'), keine Aufwärmübung */
  function workSets(e, katalog){ return BL.tlSaetze.arbeitssaetze(e, katalog); }      /* Zählregel wie im Trainingsmodul (core/84-tl-saetze.js) */
  function e1rm(z){ return z.reps === 1 ? z.kg : z.kg * (1 + z.reps / 30); }       /* Epley wie BL.goals.e1rm */
  function bestOf(sessions, from, to, katalog){
    var best = {};
    sessions.forEach(function(s){
      if(s.deload || s.fremd || s.date < from || s.date > to) return;      /* Deload und fremde Studios (anderes Gewichtsniveau) sind keine Referenz */
      (s.ex || []).forEach(function(e){
        workSets(e, katalog).forEach(function(z){
          if(!(typeof z.kg === "number" && z.kg > 0 && z.reps <= 20)) return;
          var v = e1rm(z); if(!best[e.name] || v > best[e.name]) best[e.name] = v;
        });
      });
    });
    return best;
  }

  async function srcTl(db, ctx){
    var today = ctx.today, from7 = addDays(today, -6);
    var res = await Promise.all([
      db.collection("sessions").orderBy("date", "desc").limit(150).get().then(rowsLesen),
      recent(db, "pz_tage", "datum", addDays(today, -30), 120).catch(function(){ return []; }),
      one(db, "config/plan").catch(function(){ return null; })]);
    var katalog = res[2] && res[2].catalog;
    var sess = res[0].filter(function(s){ return s && s.date && Array.isArray(s.ex) && s.finished && !s.fake; });
    var inWin = sess.filter(function(s){ return s.date >= from7 && s.date <= today; });
    var saetze = 0;
    inWin.forEach(function(s){ s.ex.forEach(function(e){ saetze += workSets(e, katalog).length; }); });
    /* Bestwerte: e1RM in den letzten 7 Tagen über dem besten früheren Wert derselben Übung */
    var neu = bestOf(sess, from7, today, katalog), alt = bestOf(sess, "0000-00-00", addDays(from7, -1), katalog), prs = [];
    Object.keys(neu).forEach(function(n){ if(alt[n] && neu[n] > alt[n] + 0.01) prs.push({n: n, g: neu[n] / alt[n]}); });
    prs = prs.sort(function(a, b){ return b.g - a.g || (a.n < b.n ? -1 : 1); }).slice(0, 3).map(function(x){ return x.n; });       /* die größten Sprünge, höchstens 3 */

    var pz = res[1].filter(function(r){ return r && r.datum && Array.isArray(r.z); }), z2 = 0, hart = 0, hartN = 0, z2Woche = 0, monday = addDays(today, -weekdayMo(today));
    pz.forEach(function(r){
      var a = num(r.z[1]) || 0, h = (num(r.z[2]) || 0) + (num(r.z[3]) || 0) + (num(r.z[4]) || 0);
      if(r.datum >= from7 && r.datum <= today){ z2 += a; hart += h; if(h >= 5) hartN++; }     /* Tag mit hoher Belastung: mindestens 5 Minuten in Zone 3–5 */
      if(r.datum >= monday && r.datum <= today) z2Woche += a;
    });
    var gr = pz.filter(function(r){ return Array.isArray(r.grenzen) && r.grenzen.length >= 3; }).sort(function(a, b){ return a.datum < b.datum ? -1 : 1; }).pop();
    var last = sess.length ? sess[0].date : null;      /* absteigend sortiert */
    var tr = {einheiten7: inWin.length, saetze7: saetze, zhart7: Math.round(hart), zhart_n: hartN, z2: Math.round(z2), z2ziel: Z2_GOAL,
      letzte: last ? {datum: last} : null, prs: prs};
    if(gr) tr.z2bereich = gr.grenzen[1] + "–" + (gr.grenzen[2] - 1);
    if(!pz.length) tr.puls = false;
    var out = [], Q = "Training";
    if(pz.length && weekdayMo(today) >= 3 && z2Woche < Z2_GOAL * 0.5)
      out.push(sig("warn", "Zone 2 unter der Hälfte", "Diese Woche erst " + Math.round(z2Woche) + " von " + Z2_GOAL + " Minuten Zone 2.", Q, "signal.z2.low", {n: Math.round(z2Woche), goal: Z2_GOAL}));
    if(sess.length && !inWin.length)
      out.push(sig("warn", "Keine Einheit seit 7 Tagen", "Die letzte Einheit war am " + dm(last) + ".", Q, "signal.nosession", {dt: {dt: last}}));
    return {tr: tr, signals: out, stand: last, leer: !sess.length && !pz.length};
  }

  /* ---------- Ernährung (aus er/script.js kopiert, Zeilen der Quelle jeweils im Kommentar) ---------- */
  /* er: TAG_DEFAULTS (Z. 35) */
  var TAG_DEFAULTS = {ziel_kcal: 1840, ziel_protein: 150, ziel_ballaststoffe: 30};
  /* er: NUTR (Z. 665), Referenzwerte DGE (Männer 25–<51 J.), EPA+DHA nach EFSA */
  var NUTR = [
    {k: "Vitamin D", u: "µg", ref: 20, rw: 20, rx: /^vitamin d(?:2|3)?(?![a-z0-9])/i},
    {k: "Jod", u: "µg", ref: 150, rw: 150, rx: /^jod/i},
    {k: "Zink", u: "mg", ref: 14, rw: 8, rx: /^zink/i},
    {k: "Vitamin E", u: "mg", ref: 8, rw: 8, rx: /^vitamin e(?![a-z0-9])/i},
    {k: "Eisen", u: "mg", ref: 11, rw: 16, rx: /^eisen/i},
    {k: "Magnesium", u: "mg", ref: 350, rw: 300, rx: /^magnesium/i},
    {k: "Calcium", u: "mg", ref: 950, rw: 950, rx: /^calcium/i},
    {k: "Kalium", u: "mg", ref: 4000, rw: 4000, rx: /^kalium/i},
    {k: "Selen", u: "µg", ref: 70, rw: 60, rx: /^selen/i},
    {k: "Folat", u: "µg", ref: 300, rw: 300, rx: /^fol(?:at|s[äa]e?ure)/i},
    {k: "Vitamin A", u: "µg", ref: 850, rw: 700, rx: /^vitamin a(?![a-z0-9])/i},
    {k: "Vitamin B2", u: "mg", ref: 1.4, rw: 1.1, rx: /^vitamin b2(?![0-9])|^riboflavin/i},
    {k: "Vitamin B12", u: "µg", ref: 4, rw: 4, rx: /^vitamin b12(?![0-9])|^cobalamin/i},
    {k: "Vitamin C", u: "mg", ref: 110, rw: 95, rx: /^vitamin c(?![a-z0-9])/i},
    {k: "Vitamin K", u: "µg", ref: 70, rw: 60, rx: /^vitamin k(?:1|2)?(?![a-z0-9])/i},
    {k: "EPA+DHA", u: "mg", ref: 250, rw: 250, rx: /^epa/i}
  ];
  /* er: CONV, IE, UNIT_RE, toNum, parseNutr (Z. 701–722) */
  var CONV = {"mg>µg": 1000, "g>mg": 1000, "µg>mg": 0.001, "mg>g": 0.001, "g>µg": 1e6, "µg>g": 1e-6};
  var IE = {"Vitamin D": ["µg", 1 / 40], "Vitamin E": ["mg", 0.67], "Vitamin A": ["µg", 0.3]};
  var UNIT_RE = /([\d.,]+)\s*(?:[–-]\s*([\d.,]+))?\s*(mg|µg|μg|mcg|g|IE|I\.E\.|IU)(?![A-Za-z])/i;
  function toNum(x){ x = x.trim(); if(/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(x)) x = x.replace(/\./g, ""); return parseFloat(x.replace(",", ".")); }
  function parseNutr(str){
    var out = {};
    String(str || "").split(";").forEach(function(part){
      var i = part.indexOf(":"); if(i < 0) return;
      var name = part.slice(0, i).trim(), val = part.slice(i + 1);
      var n = NUTR.find(function(n){ return n.rx.test(name); }); if(!n) return;
      var m = val.match(UNIT_RE); if(!m) return;
      var a = toNum(m[1]), b = m[2] ? toNum(m[2]) : a, v = (a + b) / 2, u = m[3].toLowerCase().replace("μ", "µ").replace("mcg", "µg");
      if(u === "ie" || u === "i.e." || u === "iu"){ var c = IE[n.k]; if(!c) return; v *= c[1]; if(c[0] !== n.u) v *= CONV[c[0] + ">" + n.u] || 1; }
      else if(u !== n.u) v *= CONV[u + ">" + n.u] || 1;
      if(!isNaN(v)) out[n.k] = (out[n.k] || 0) + v;
    });
    return out;
  }
  /* er: suppCounted (Z. 38): Supplement des Tages zählt nur, wenn sein sp_items-Eintrag aktiv ist; ohne sp_id zählt es immer */
  function suppCounted(s, spItems){ if(!s || !s.sp_id) return true; var it = spItems[s.sp_id]; return !!it && it.status === "aktiv"; }
  /* er: tagZiel (Z. 41) */
  /* Ziele aus dem Ernährungsprofil (P5), wenn der Beispieltag keine eigenen Ziele hat – gleiche Regel wie tagZiel in er/script.js */
  var profZ = null;
  function tagZiel(t, k){
    var v = t && num(t[k]);
    if(profZ && !(BL.nutri && BL.nutri.tagHasOwnTargets && BL.nutri.tagHasOwnTargets(t)) && profZ[k] != null) return profZ[k];
    return v === null || v === undefined ? TAG_DEFAULTS[k] : v;
  }
  async function readProfil(db){
    profZ = null;
    try{
      var d = await db.doc("config/ernaehrungsprofil").get(), x = d && d.exists ? d.data() : null;
      if(x && x.ziele && BL.nutri) profZ = BL.nutri.toTagZiele(x.ziele);
    }catch(e){ profZ = null; }
    try{ return BL.config.get().profile.geschlecht === "w"; }catch(e){ return false; }
  }

  async function srcEr(db, ctx){
    var res = await Promise.all([all(db, "lebensmittel"), all(db, "beispieltag"), all(db, "vorschlaege"), ctx.spItems(), one(db, "ernaehrung_log/" + ctx.today).catch(function(){ return null; })]);
    var fem = await readProfil(db);
    /* D3 T (S-1): Stand des heutigen Tages (kcal/Protein/Ballaststoffe oben sind die des Referenztags). Heute braucht ihn, solange das Modul Ernährung in der Sitzung nicht offen war */
    var heuteLog = res[4], heuteSumme = heuteLog && heuteLog.summe && typeof heuteLog.summe === "object" ? heuteLog.summe : null;
    var heute = {erfasst: !!heuteLog, uebernommen: !!(heuteLog && heuteLog.referenz), kcal: heuteSumme && num(heuteSumme.kcal) != null ? Math.round(num(heuteSumme.kcal)) : null};
    var lm = {}; res[0].forEach(function(f){ lm[f.id] = f; });
    var tage = res[1], vors = res[2], spItems = res[3].map;
    /* 2.41.3: Vorlage wie im Bereich Ernährung und in core/69-ernaehrung.js: das Ernährungsprotokoll von heute geht vor (Heute zeigte „Ziel 2.250 kcal“
       aus der ersten Vorlage, aktiv war „Standard 1500kcal“) */
    var pv = null;
    try{ if(BL.protokolle && !BL.protokolle.geladen() && BL.protokolle.ready) await Promise.race([BL.protokolle.ready(), new Promise(function(r){ setTimeout(r, 3000); })]); }catch(e){}
    try{ pv = BL.protokolle && BL.protokolle.geladen() ? BL.protokolle.vorlage(ctx.today) : null; }catch(e){ pv = null; }
    var activeId = (BL.LS && BL.LS.get("ernaehrung_activeTag")) || "standard";
    var byId = function(id){ return id ? tage.filter(function(t){ return t.id === id; })[0] || null : null; };
    var tag = byId(pv) || byId(activeId) || byId("standard") || tage.filter(function(t){ return String(t.name || "").trim().toLowerCase() === "standard"; })[0] || tage[0] || null;
    if(!tag) return {er: {kcal: null, protein: null, ballast: null, ziele: {kcal: tagZiel(null, "ziel_kcal"), protein: tagZiel(null, "ziel_protein"), ballast: tagZiel(null, "ziel_ballaststoffe")},
      check: [], supplements_inaktiv: [], offen: vors.filter(function(v){ return v.typ === "vorschlag" && (v.status || "offen") === "offen"; }).length, tag: "", heute: heute}, leer: true};
    /* er: dayItems (Z. 722) und macroSum (Z. 971): fehlende Werte zählen 0 */
    var items = [];
    (tag.mahlzeiten || []).forEach(function(m){ (m.items || []).forEach(function(it){ var f = lm[it.ref]; if(f) items.push({f: f, fac: num(it.f) || 0}); }); });
    var kcal = 0, prot = 0, ball = 0;
    items.forEach(function(x){ kcal += (num(x.f.kcal) || 0) * x.fac; prot += (num(x.f.protein_g) || 0) * x.fac; ball += (num(x.f.ballaststoffe_g) || 0) * x.fac; });
    /* er: renderCheck (Z. 758): Lebensmittel + gezählte Supplements des Tages + übernommene Vorschläge */
    var tot = {}, add = function(p, f){ Object.keys(p).forEach(function(k){ tot[k] = (tot[k] || 0) + p[k] * (f == null ? 1 : f); }); };
    items.forEach(function(x){ add(parseNutr(x.f.mikronaehrstoffe || x.f.mikro_richtwert || ""), x.fac); });
    (tag.supplements || []).filter(function(s){ return suppCounted(s, spItems); }).forEach(function(s){ add(parseNutr(s.text)); });
    var dayRefs = {}; items.forEach(function(x){ dayRefs[x.f.id] = true; });
    vors.filter(function(v){ return v.typ === "vorschlag" && v.status === "uebernommen" && !(v.lebensmittel_ref && dayRefs[v.lebensmittel_ref]) && (v.naehrstoffe_text || (v.lebensmittel_ref && v.tag_f)); })
      .forEach(function(v){
        if(v.naehrstoffe_text) add(parseNutr(v.naehrstoffe_text));
        else { var f = lm[v.lebensmittel_ref]; if(f) add(parseNutr(f.mikronaehrstoffe || f.mikro_richtwert || ""), v.tag_f); }
      });
    var zN = tag.naehrstoff_ziele || {};
    var check = NUTR.map(function(n0){
      var ov = num(zN[n0.k]), ref = ov !== null ? ov : (fem && n0.rw != null ? n0.rw : n0.ref), pct = (tot[n0.k] || 0) / ref * 100;
      return {k: n0.k, pct: Math.round(pct), st: pct >= 100 ? "ok" : pct >= 70 ? "lo" : "gap", _p: pct};
    }).sort(function(a, b){ return a._p - b._p; });
    check.forEach(function(c){ delete c._p; });
    var inakt = (tag.supplements || []).filter(function(s){ return !suppCounted(s, spItems); })
      .map(function(s){ var it = s.sp_id ? spItems[s.sp_id] : null; return {name: s.name || "?", status: it ? it.status || "ohne Status" : "nicht in Supplements"}; });
    return {er: {kcal: Math.round(kcal), protein: rnd(prot, 0), ballast: rnd(ball, 0),
      ziele: {kcal: tagZiel(tag, "ziel_kcal"), protein: tagZiel(tag, "ziel_protein"), ballast: tagZiel(tag, "ziel_ballaststoffe")},
      check: check, supplements_inaktiv: inakt, tag: tag.titel || tag.name || (tag.id === "standard" ? "Standard" : tag.id),
      offen: vors.filter(function(v){ return v.typ === "vorschlag" && (v.status || "offen") === "offen"; }).length, heute: heute}, leer: false};
  }

  /* ---------- Supplements (sp_items) ---------- */
  var ZEIT_ORDER = ["Morgens", "Mittags", "Pre-Workout", "Post Workout", "Sleep"];       /* Standardzeiten; Rückfall, falls BL.intake fehlt */
  function zeitenOf(it){
    var z = it && it.einnahmezeit; if(typeof z === "string") z = z.split(/[,;\/]/);
    if(!Array.isArray(z)) return [];
    return z.map(function(x){ return String(x).trim(); }).filter(Boolean);
  }
  function srcSp(items){
    var aktiv = items.filter(function(i){ return i.status === "aktiv"; }), g = {}, order = [];
    var put = function(z, it){
      if(!g[z]){ g[z] = []; order.push(z); }
      var e = {name: it.name || it.id, med: it.kategorie === "Medikament"}, wt = BL.intake && BL.intake.wochentageOf ? BL.intake.wochentageOf(it) : [];
      if(wt.length) e.wochentage = wt;   /* feste Einnahmetage (1 = Montag … 7 = Sonntag); fehlt = täglich */
      g[z].push(e);
    };
    aktiv.sort(function(a, b){ return String(a.name || "").localeCompare(String(b.name || ""), "de"); }).forEach(function(it){
      var zs = zeitenOf(it); if(!zs.length) zs = ["Ohne Einnahmezeit"];
      zs.forEach(function(z){ put(z, it); });
    });
    /* Reihenfolge wie im Einnahme-Log (BL.intake.orderZeiten): Standardzeiten, zusätzliche Zeiten einsortiert, „Ohne Einnahmezeit“ zuletzt */
    if(BL.intake && BL.intake.orderZeiten) order = BL.intake.orderZeiten(order);
    else order.sort(function(a, b){
      var ia = ZEIT_ORDER.indexOf(a), ib = ZEIT_ORDER.indexOf(b);
      if(ia < 0) ia = a === "Ohne Einnahmezeit" ? 99 : 50; if(ib < 0) ib = b === "Ohne Einnahmezeit" ? 99 : 50;
      return ia - ib;
    });
    return {sp: {gruppen: order.map(function(z){ return {zeit: z, items: g[z]}; }),
      unregelmaessig: items.filter(function(i){ return i.status === "unregelmaessig" || i.status === "unregelmäßig"; }).length}, leer: !items.length};
  }

  /* ---------- Blutwerte (werte, marker) ---------- */
  /* bw: refOf / status (Z. 35–41): Laborreferenz im Wert-Dokument hat Vorrang vor marker-Collection/Katalog */
  function refOf(m, w){
    var lab = !!w && (typeof w.ref_lo === "number" || typeof w.ref_hi === "number");
    return lab ? {lo: typeof w.ref_lo === "number" ? w.ref_lo : null, hi: typeof w.ref_hi === "number" ? w.ref_hi : null, unit: typeof w.einheit === "string" ? w.einheit : m.unit, quelle: w.ref_quelle || "Labor"}
               : {lo: m.lo == null ? null : m.lo, hi: m.hi == null ? null : m.hi, unit: m.unit, quelle: "Richtwert"};
  }
  function bwStatus(r, w){
    var v = w.wert;
    if(r.hi != null && v > r.hi && w.q !== "<") return "hi";
    if(r.lo != null && (v < r.lo || (w.q === "<" && v <= r.lo))) return "lo";
    if(r.lo == null && r.hi == null) return "";
    return "ok";
  }
  function dcm(x){ return String(x).replace(".", ","); }
  function refTxt(r){ return r.lo != null && r.hi != null ? dcm(r.lo) + "–" + dcm(r.hi) : r.hi != null ? "< " + dcm(r.hi) : r.lo != null ? "> " + dcm(r.lo) : ""; }

  async function srcBw(db, ctx){
    var res = await Promise.all([all(db, "werte"), all(db, "marker").catch(function(){ return []; })]);
    var cat = {}, order = {}, n = 0;
    (BL.data.bwCatalog || []).forEach(function(m){ cat[m.id] = m; order[m.id] = n++; });
    res[1].forEach(function(m){ if(m && m.id){ cat[m.id] = m; if(order[m.id] == null) order[m.id] = n++; } });
    var last = {}, latest = "";
    res[0].filter(function(w){ return w && w.marker && w.datum && num(w.wert) != null; }).forEach(function(w){
      if(w.datum > latest) latest = w.datum;
      var l = last[w.marker]; if(!l || w.datum > l.datum || (w.datum === l.datum && String(w.id).localeCompare(String(l.id), "de", {numeric: true}) > 0)) last[w.marker] = w;
    });
    var list = Object.keys(last).map(function(id){
      var m = cat[id] || {id: id, name: id, unit: "", lo: null, hi: null}, w = last[id], r = refOf(m, w), st = bwStatus(r, w);
      var dev = st === "hi" && r.hi ? (w.wert - r.hi) / Math.abs(r.hi) : st === "lo" && r.lo ? (r.lo - w.wert) / Math.abs(r.lo) : 0;
      var wd = String(w.wert).indexOf(".") >= 0 ? String(w.wert).split(".")[1].length : 0;
      return {o: order[id] == null ? 9999 : order[id], dev: dev, id: id, raw: {w: w.wert, d: wd, q: w.q || "", lo: r.lo, hi: r.hi}, row: {name: m.name || id, wert: (w.q || "") + dcm(w.wert), unit: r.unit || "", ref: refTxt(r), refq: r.quelle === "Richtwert" ? "Richtwert" : "Labor", st: st, datum: w.datum}};
    });
    /* außerhalb des Bereichs zuerst, sonst Katalogreihenfolge */
    list.sort(function(a, b){ var fa = a.row.st === "hi" || a.row.st === "lo" ? 0 : 1, fb = b.row.st === "hi" || b.row.st === "lo" ? 0 : 1; return fa - fb || a.o - b.o; });
    var out = [], Q = "Blutwerte", since = addDays(ctx.today, -180);
    list.filter(function(x){ return (x.row.st === "hi" || x.row.st === "lo") && x.row.datum >= since; })
      .sort(function(a, b){ return b.dev - a.dev; }).slice(0, 3).forEach(function(x){
        var sg = sig("warn", x.row.name, "Letzter Wert " + x.row.wert + " " + x.row.unit + " liegt " + (x.row.st === "hi" ? "über" : "unter") + " dem Referenzbereich (" + x.row.ref + ", " + x.row.refq + "), Abnahme am " + dm(x.row.datum), Q,
          "signal.bw." + x.row.st, {wert: {v: x.raw.w, d: x.raw.d, q: x.raw.q}, unit: x.row.unit, ref: {lo: x.raw.lo, hi: x.raw.hi}, src: x.row.refq, dt: {dt: x.row.datum}});
        if(x.id) sg.mid = x.id;
        out.push(sg);
      });
    return {blut: {letzte_abnahme: latest || null, rows: list.map(function(x){ return x.row; })}, signals: out, stand: latest || null, leer: !list.length};
  }

  /* ---------- Heute (Redesign R1): Erholungs-Score, letzte Nacht, Trainingswoche für die drei Ringe der Heute-Ansicht ---------- */
  var SCHLAF_ZIEL_MIN = 480;                /* Ring „Schlaf“: Dauer gegen 8 h */
  async function srcHeute(db, ctx){
    var today = ctx.today, monday = addDays(today, -weekdayMo(today));
    var res = await Promise.all([
      recent(db, "pz_erholung", "datum", addDays(today, -10), 40).catch(function(){ return []; }),
      recent(db, "pz_naechte", "datum", addDays(today, -30), 60).catch(function(){ return []; }),
      recent(db, "hc_schlaf", "datum", addDays(today, -100), 600).catch(function(){ return []; }),
      one(db, "config/plan").catch(function(){ return null; }),
      recent(db, "sessions", "date", addDays(today, -8) < monday ? addDays(today, -8) : monday, 80, true).catch(function(){ return []; }),
      one(db, "config/schlaf").catch(function(){ return null; }),
      one(db, "pz_kalibrierung/aktuell").catch(function(){ return null; }),
      recent(db, "eeg_sitzungen", "datum", addDays(today, -100), 200).catch(function(){ return []; })]);
    var out = {};
    /* Erholung: jüngster berechneter Score */
    var er = res[0].filter(function(r){ return r && r.datum && num(r.score) != null; }).sort(function(a, b){ return a.datum < b.datum ? 1 : -1; })[0];
    if(er) out.erholung = {score: Math.round(er.score), band: er.band === "gruen" || er.band === "gelb" || er.band === "rot" ? er.band : (er.score >= 67 ? "gruen" : er.score >= 34 ? "gelb" : "rot"),
      empfehlung: typeof er.empfehlung === "string" ? er.empfehlung.slice(0, 240) : "", datum: er.datum};
    /* Schlaf: Dauer und Tiefschlaf der letzten Nacht aus der Nachtwahl der Geräte (pickSleep über hc_schlaf); pz_naechte nur als Rückfall für die Dauer */
    var last = null, series = {}, su = null;
    if((res[2].length || res[7].length) && BL.sleepUi && BL.sleepDeep){   /* auch nur mit Muse-Nächten (ohne Gerätenacht) */
      var prof = {}; try{ prof = BL.measure && BL.measure.profile ? BL.measure.profile(today) : {}; }catch(e){ prof = {}; }
      su = BL.sleepUi.fromData({hc: res[2], pz: res[1], kal: res[6], methode: res[5] && res[5].tief_methode, profil: prof, today: today, eeg: res[7], eegKal: !(res[5] && res[5].eeg_kalibrierung === false)});
      su.nights.forEach(function(n){ series[n.datum] = n.nacht.schlaf; });
      if(su.last){
        var ln = su.last.nacht;
        last = {datum: su.last.datum, dauer: ln.schlaf, tief: num(ln.tief), tiefQuelle: ln.tief_quelle || "geraet", quelle: su.last.quelle, grund: su.last.grund,
          tiefGeraet: Object.prototype.hasOwnProperty.call(ln, "tief_geraet") ? num(ln.tief_geraet) : num(ln.tief)};   /* tief_geraet fehlt nur ohne EEG-Schicht */
      }
    } else if(res[2].length){
      var pk = BL.healthMap.pickSleep(res[2]), ds = Object.keys(pk).sort();
      ds.forEach(function(d){ series[d] = pk[d].nacht.schlaf; });
      if(ds.length){ var nl = pk[ds[ds.length - 1]].nacht; last = {datum: ds[ds.length - 1], dauer: nl.schlaf, tief: num(nl.tief)}; }
    }
    if(!last){
      var nights = res[1].filter(function(r){ return r && r.datum && r.min && num(r.min.schlaf) != null; }).sort(function(a, b){ return a.datum < b.datum ? 1 : -1; });
      if(nights.length){
        last = {datum: nights[0].datum, dauer: nights[0].min.schlaf, tief: null, fallback: true, eingeschraenkt: !!nights[0].eingeschraenkt};
        series = {}; nights.forEach(function(n){ series[n.datum] = n.min.schlaf; });
      }
    }
    if(last){
      var prev = Object.keys(series).filter(function(d){ return d < last.datum; }).sort().slice(-14).map(function(d){ return series[d]; });
      var tg = last.tiefGeraet !== undefined ? last.tiefGeraet : last.tief;   /* Gerätewert (bei Muse-Nacht ohne Gerätenacht: null) */
      out.schlaf = {datum: last.datum, dauer_min: Math.round(last.dauer), tief_min: tg == null ? null : Math.round(tg), ziel_min: SCHLAF_ZIEL_MIN,
        delta_min: prev.length >= 3 ? Math.round(last.dauer - mean(prev)) : null};
      if(last.tief != null){ out.schlaf.tief_eff_min = Math.round(last.tief); out.schlaf.tief_quelle = last.tiefQuelle || "geraet"; }
      if(last.quelle){ out.schlaf.quelle = last.quelle; out.schlaf.grund = last.grund; }
      if(su && su.last) out.schlaf.tief = BL.sleepUi.slim(su.tief);
      /* Puls-Dauer derselben Nacht (Plan 1.6, P3): pz_naechte mit gleichem Aufwachtag; im Rückfall ohne Gerätenacht ist der Wert die Dauer selbst */
      var pzN = last.fallback ? null : res[1].filter(function(n){ return n && n.datum === last.datum && n.min && num(n.min.schlaf) != null; })[0];
      out.schlaf.dauer_puls_min = last.fallback ? out.schlaf.dauer_min : (pzN ? Math.round(pzN.min.schlaf) : null);
      out.schlaf.puls_eingeschraenkt = last.fallback ? !!last.eingeschraenkt : !!(pzN && pzN.eingeschraenkt);
      out.schlaf.puls_datum = last.fallback ? last.datum : (pzN ? pzN.datum : null);
    }
    /* Training: Ring „n/Ziel · Einheiten · letzte 7 Tage“, Formel 1:1 aus tilesHtml() in src/modules/tl/script.js (Start-Kachel des Trainings),
       damit Heute und Training dasselbe Bild zeigen: rollierend 7 Tage; das 8-Tage-Fenster wird auf 7 umgerechnet (Maximum, rhythmusfest);
       ohne Training heute zählen die 8 Tage bis gestern; keine Schnellsätze, nur Einheiten mit ausgefüllten Sätzen; Ziel = Plan-Tage pro Woche, sonst 3,5. */
    var plan = res[3], all = res[4].filter(function(x){ return x && x.date; });
    function realS(x){ return !x.quick && (x.ex || []).some(function(e){ return (e.sets || []).some(function(z){ return BL.tlSaetze.ausgefuellt(z, e.name, plan && plan.catalog) && !(x.finished && z.done === false); }); }); }   /* wie okFor() im Trainingsmodul, auch Körpergewicht-Sätze ohne kg (core/84-tl-saetze.js) */
    var tdy = all.some(function(x){ return x.date === today && realS(x); }), cut7 = addDays(today, -6), cut8 = addDays(today, tdy ? -7 : -8);
    var n7 = all.filter(function(x){ return x.date >= cut7 && x.date <= today && realS(x); }).length, n8 = all.filter(function(x){ return x.date >= cut8 && x.date <= today && realS(x); }).length;
    var tage7 = Math.max(n7, Math.round(n8 * 7 / 8 * 2) / 2);
    var pm = plan && plan.meta, pt = pm && (+pm.tage_pro_woche || +(pm.antworten && pm.antworten.tage)), ziel = (pt >= 1 && pt <= 7) ? pt : 3.5;
    var hatPlan = !!(plan && Array.isArray(plan.blocks) && plan.blocks.some(function(b){ return (b.rotate || []).some(function(v){ return v && v.length; }); }));
    var fin = all.filter(function(x){ return x.finished && !x.fake && x.date >= monday; });
    out.training = {tage7: tage7, ziel: ziel, plan: hatPlan, heute: fin.some(function(x){ return x.date === today; }), woche: fin.length};
    return out;
  }

  /* ---------- Zusammenbau ---------- */
  function newCtx(db){
    var now = Date.now(), c = {now: now, today: ymd(new Date(now))}, sp = null;
    c.spItems = function(){
      if(!sp) sp = all(db, "sp_items").then(function(list){ var map = {}; list.forEach(function(i){ map[i.id] = i; }); return {list: list, map: map}; });
      return sp.then(function(r){ return {list: r.list, map: r.map}; });
    };
    return c;
  }

  async function compute(){
    var db = await BL.store("");
    if(!db) throw new Error("Datenbank nicht verfügbar");
    var ctx = newCtx(db), iso = new Date(ctx.now).toISOString();
    var doc = {erstellt: iso, version: VERSION, quelle: "app",
      quellen: {hc: {name: "Körper & Schlaf"}, tl: {name: "Training"}, er: {name: "Ernährung"}, sp: {name: "Supps & Meds"}, bw: {name: "Blutwerte"}},
      signale: [], koerper: []};
    var parts = {}, empty = {}, fail = function(k, e){ doc.quellen[k].fehler = msg(e); console.warn("Snapshot: Bereich " + k + " nicht berechnet", e); };

    /* aktives Gewichtsziel (für Wertung der Kachel und Signal) */
    var goal = null;
    try {
      goal = (await all(db, "ziele")).filter(function(g){ return g && g.typ === "gewicht" && (g.status || "aktiv") === "aktiv"; })
        .sort(function(a, b){ return String(a.deadline || "9999").localeCompare(String(b.deadline || "9999")); })[0] || null;
    } catch(e) {}

    var jobs = [
      ["hc", async function(){
        var h = await srcHc(db, ctx), goalDir = goal ? (goal.richtung === "runter" ? "down" : goal.richtung === "hoch" ? "up" : null) : null, tiles = {};
        TILE_DEF.forEach(function(def){
          var t = def.key ? tileOf(def, h.ser[def.key], ctx.today, goalDir) : bpTile(h.bp, ctx.today);
          if(def.k === "Blutdruck") tiles.bp = t; if(t) doc.koerper.push(t);
        });
        var sg = hcSignals(h, ctx, tiles, goal);
        doc.koerper.forEach(function(t){ Object.keys(t).forEach(function(k){ if(k.charAt(0) === "_") delete t[k]; }); });
        if(h.newest) doc.quellen.hc.stand = h.newest; else doc.quellen.hc.leer = true;
        empty.hc = h.leer; parts.hc = sg;
      }],
      ["tl", async function(){
        var r = await srcTl(db, ctx); doc.training = r.tr; parts.tl = r.signals;
        if(r.stand) doc.quellen.tl.stand = r.stand; else doc.quellen.tl.leer = true; empty.tl = r.leer;
      }],
      ["er", async function(){
        var r = await srcEr(db, ctx); doc.ernaehrung = r.er; parts.er = []; doc.quellen.er.stand = iso; empty.er = r.leer;
      }],
      ["sp", async function(){
        var items = (await ctx.spItems()).list, r = srcSp(items); doc.supplements = r.sp; parts.sp = []; doc.quellen.sp.stand = iso; empty.sp = r.leer;
        /* Einnahme-Log (C3): heute je Einnahmezeit true = Paket genommen, false = offen, null = kein Paket; Adhärenz in Prozent */
        if(BL.intake && BL.intake.snapshotBlock){
          try { var b = await BL.intake.snapshotBlock(db, ctx.today, items); doc.supplements.heute = b.heute; doc.supplements.adhaerenz = {t7: b.adhaerenz_7t, t30: b.adhaerenz_30t}; }
          catch(e){ console.warn("Snapshot: Einnahme-Log nicht berechnet", e); }
        }
      }],
      ["bw", async function(){
        var r = await srcBw(db, ctx); doc.blut = r.blut; parts.bw = r.signals;
        if(r.stand) doc.quellen.bw.stand = r.stand; else doc.quellen.bw.leer = true; empty.bw = r.leer;
      }]
    ];
    /* Befinden-Tagebuch (C3): eigener Lauf; eine Quelle erscheint nur, wenn Einträge vorliegen */
    var bfJob = (async function(){
      if(!(BL.wellbeing && BL.wellbeing.snapshotBlock)) return;
      var r = await BL.wellbeing.snapshotBlock(db, ctx.today);
      doc.befinden = r.block; parts.bf = r.signals;
      if(r.block.heute || r.block.n7 > 0) doc.quellen.bf = {name: BL.t ? BL.t("wb.quelle") : "Befinden", stand: iso};
    })().catch(function(e){ console.warn("Snapshot: Befinden nicht berechnet", e); });
    /* Longevity-Block (C5): Funktion BL.measure.snapshotBlock(db, ctx); fehlt sie, entfällt der Block */
    var lgJob = (async function(){
      if(!(BL.measure && BL.measure.snapshotBlock)) return;
      var r = await BL.measure.snapshotBlock(db, ctx);
      if(r) doc.longevity = r;
      /* hueften_cm und whr liefert BL.measure.snapshotBlock selbst (89-ext-longevity.js) */
    })().catch(function(e){ console.warn("Snapshot: Longevity nicht berechnet", e); });
    /* Heute-Block: eigener Lauf, ein Fehler hier ändert die Quellen nicht (nur heute.fehler) */
    var heuteJob = srcHeute(db, ctx).then(function(h){ doc.heute = h; }).catch(function(e){ doc.heute = {fehler: msg(e)}; console.warn("Snapshot: Heute-Block nicht berechnet", e); });
    await Promise.all(jobs.map(function(j){ return j[1]().catch(function(e){ fail(j[0], e); }); }).concat([heuteJob, bfJob, lgJob]));

    var sg = [].concat(parts.hc || [], parts.tl || [], parts.bw || [], parts.bf || []), rank = {bad: 0, warn: 1, ok: 2};
    doc.signale = sg.map(function(s, i){ return {s: s, i: i}; }).sort(function(a, b){ return rank[a.s.sev] - rank[b.s.sev] || a.i - b.i; }).map(function(x){ return x.s; });
    /* Paket A (A-11): leer zählt nur Quellen eingeschalteter Bereiche; Inhalte werden nicht gefiltert */
    var QBER = {hc: "health", er: "health", sp: "health", bw: "health", tl: "training"};
    doc.leer = ["hc", "tl", "er", "sp", "bw"].filter(function(k){ return !BL.bereiche || BL.bereiche.an(QBER[k]); }).every(function(k){ return empty[k] !== false; });
    return JSON.parse(JSON.stringify(doc));
  }

  /* Inhalt ohne Zeitstempel, um unveränderte Neuberechnungen nicht zu schreiben */
  function fingerprint(d){
    if(!d) return "";
    var c = JSON.parse(JSON.stringify(d)); delete c.erstellt;
    if(c.quellen){ if(c.quellen.er) delete c.quellen.er.stand; if(c.quellen.sp) delete c.quellen.sp.stand; }
    return JSON.stringify(sortKeys(c));
  }
  /* Schlüssel rekursiv sortiert (Arrays behalten ihre Reihenfolge): Die Teilberechnungen laufen asynchron, die Reihenfolge der Schlüssel im Dokument ist Zufall und darf den Vergleich nicht ändern */
  function sortKeys(x){
    if(Array.isArray(x)) return x.map(sortKeys);
    if(x && typeof x === "object"){ var o = {}; Object.keys(x).sort().forEach(function(k){ o[k] = sortKeys(x[k]); }); return o; }
    return x;
  }
  function ageMs(d){ var t = d && d.erstellt ? Date.parse(d.erstellt) : NaN; return isNaN(t) ? Infinity : Date.now() - t; }

  var cur = null, queued = null, timer = null;
  function noop(){}
  async function run(opts){
    var db = await BL.store("");
    if(!db) throw new Error("Datenbank nicht verfügbar");
    var doc = await compute();
    if(opts && opts.ifChanged){
      var old = await one(db, DOC).catch(function(){ return null; });
      if(old && old.version === VERSION && old.quelle === "app" && ageMs(old) < MAX_AGE_MS && fingerprint(old) === fingerprint(doc)) return old;
    }
    await db.doc(DOC).set(doc);
    try { BL.emit("snapshot", doc); } catch(e) {}
    return doc;
  }
  function build(opts){
    if(!cur){ cur = run(opts).finally(function(){ cur = null; }); return cur; }
    /* läuft schon einer: genau ein weiterer Lauf danach (die Daten können sich währenddessen geändert haben) */
    if(!queued) queued = cur.catch(noop).then(function(){ queued = null; return build(opts); });
    return queued;
  }
  function schedule(grund){
    clearTimeout(timer);
    timer = setTimeout(function(){
      hasData().then(function(ok){ return ok ? build({ifChanged: true, grund: grund}) : null; }).catch(function(e){ console.warn("Snapshot (" + grund + "):", e); });
    }, 1500);
  }
  async function get(){ var db = await BL.store(""); return db ? one(db, DOC) : null; }
  /* Gibt es Nutzerdaten? Konfiguration, Snapshot und Status-Dokumente zählen nicht (wie BL.backup.isFirstRun). Automatische Auslöser bauen
     bei leerer Datenbank nichts, damit der Erststart (Import-Assistent) unberührt bleibt; der Knopf in der Übersicht baut immer. */
  var NOISE = {config: 1, snapshot: 1, hc_status: 1, pz_status: 1, pz_kalibrierung: 1};
  async function hasData(){
    try {
      var A = BL.storeAdmin; if(!A || !A.listCollections) return true;
      if(A.ready) await A.ready();
      var names = await A.listCollections(), i;
      for(i = 0; i < names.length; i++){ if(!NOISE[names[i]] && await A.count(names[i]) > 0) return true; }
      return false;
    } catch(e){ return true; }
  }
  async function ensure(grund, maxAgeMs){
    if(!(await hasData())) return null;
    var old = await get().catch(function(){ return null; });
    if(old && old.version === VERSION && old.quelle === "app" && old.heute && ageMs(old) < (maxAgeMs == null ? MAX_AGE_MS : maxAgeMs)) return old;   /* ohne heute-Block (Snapshot vor dem Redesign) einmal neu bauen */
    return build({ifChanged: true, grund: grund});
  }

  BL.snapshot = {fingerprint: fingerprint, sigView: sigText, build: build, compute: compute, schedule: schedule, ensure: ensure, get: get, version: VERSION};

  ["health", "import", "imported", "data:imported", "coach:imported", "werte", "goals", "befinden", "intake", "injektion", "ernaehrungsprofil", "schlaf:config", "eeg", "bereiche:changed"].forEach(function(ev){ BL.on(ev, function(){ schedule(ev); }); });
  /* Training: nach Trainingsende und Planänderung Heute-Block neu bauen */
  BL.on("tl:session", function(s){ if(s && s.open === false) schedule("training"); });
  BL.on("plan", function(){ schedule("plan"); });
  var viewTimer = null;
  BL.on("view", function(t){
    if(t !== "uebersicht") return;
    clearTimeout(viewTimer);
    viewTimer = setTimeout(function(){ ensure("ansicht", VIEW_AGE_MS).catch(function(e){ console.warn("Snapshot (Ansicht):", e); }); }, 400);
  });
  /* Start: fehlt der Snapshot oder ist er älter als 6 h, neu berechnen (nach dem Aufbau der Oberfläche) */
  setTimeout(function(){
    if(BL.firstRun) return;                  /* Erststart: erst nach dem Import (BL.backup ruft build() danach selbst auf) */
    ensure("start").catch(function(e){ console.warn("Snapshot (Start):", e); });
  }, 1200);
})();
