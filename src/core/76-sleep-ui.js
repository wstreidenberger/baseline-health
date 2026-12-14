/* ===================================================================
   BL.sleepUi – Oberfläche zum Tiefschlaf (Paket T2, Plan 1.4, Abschnitt 5). Läuft nach 74-sleep-deep.js (BL.sleepDeep) und vor 85-snapshot.js.
   Rechnet nichts selbst: die Kennzahlen kommen aus BL.sleepDeep.compute, die Nachtwahl aus BL.healthMap.pickSleep.

   Dokument config/schlaf = {v:2, tief_methode:"m1"|…|"m7", eeg_kalibrierung:boolean, dauer_quelle:"geraet"|"puls"}; fehlt es, gilt "m2" (Anteil am Schlaf %, Nutzerentscheidung) und eeg_kalibrierung = true
   (ein v1-Dokument ohne das Feld liest ebenfalls true; Paket E4, PLAN-EEG-SCHLAF 2.2).
   BL.sleepUi.DEFAULT / IDS
   (dauer_quelle = Quelle der Schlafdauer auf Heute, Paket P3 / Plan 1.6; fehlend oder ungültig = "geraet".)
   BL.sleepUi.config.load() -> Promise<{v:2, tief_methode, eeg_kalibrierung, dauer_quelle}>   immer gültig (Standard bei fehlendem oder ungültigem Dokument)
   BL.sleepUi.config.save({tief_methode?, eeg_kalibrierung?, dauer_quelle?}) -> Promise<doc>   mergt in das gespeicherte Dokument, prüft Methode gegen BL.sleepDeep.METHODS, schreibt config/schlaf v2,
                                                    Ereignis "schlaf:config"
   BL.sleepUi.fromData({hc, pz, kal, methode, profil, today, eeg, eegKal}) -> {methode, ctx, last, tief, nights, alle(), eegNights, eegKal, eegEin}   rein; hc = hc_schlaf-Dokumente,
                                                    pz = pz_naechte, kal = pz_kalibrierung/aktuell, eeg = eeg_sitzungen-Dokumente (optional), eegKal = Schalter (Standard true).
                                                    Ablauf: pickSleep -> BL.sleepEeg.nights -> calibrateAll -> apply -> compute (E1, src/core/73-sleep-eeg.js).
                                                    eegKal:{fitbit, withings} = Ergebnis von calibrateAll (unabhängig vom Schalter), eegEin = Schalter; ctx.today = Aufwachtag der letzten Nacht
   BL.sleepUi.load(db?, today?) -> Promise<fromData-Ergebnis>   liest config/schlaf, hc_schlaf und eeg_sitzungen (je 100 Tage, wegen des 90-Tage-Fensters der Kalibrierung), pz_naechte (30 Tage), pz_kalibrierung/aktuell, Profil
   BL.sleepUi.slim(result) -> {methode, wert, einheit, key, params, unsicher, experimentell, relativ}   Form im Snapshot (snapshot/aktuell.heute.schlaf.tief)
   BL.sleepUi.text(result) -> string   kurzer Text („Tief 7,9 %“, „~ Tief 47 min (exp.)“); Zahlen in der Sprache der App. Mit Zusatz „ · EEG“ (Muse-Nacht)
                                                    bzw. „ · EEG-kal. (n = 5)“ (aus EEG-Nächten kalibriert), wenn params.tief_quelle es meldet
   BL.sleepUi.heuteText(result, quelle?) -> {text, aria}   für die Heute-Ansicht (Zusatz „passiv“ bei Withings)
   BL.sleepUi.methodName(id)
   BL.sleepUi.dauerQuelle() -> "geraet"|"puls"   synchron aus dem Cache (Heute-Ansicht); BL.sleepUi.toggleDauer() -> Promise<"geraet"|"puls">   schaltet um und speichert
   BL.sleepUi.dauerLabel(q) -> Kurztext der Quelle („Gerät“ / „Puls“); Ereignisse: "schlaf:config" (nach jedem Speichern) und "schlaf:dauer" (Cache beim Laden geändert)
   BL.sleepUi.openEegInfo(root) / eegInfoHtml(res)   „i“-Sheet der EEG-Kalibrierung (Berechnung, Grenzen, Quellen, Paarliste je Gerät mit Ausschlussgründen)
   Erweiterungspunkte: settings:sections {id:"schlaf"} (Einstellungen -> Tiefschlaf: Methodenwahl, Schalter und Status der EEG-Kalibrierung, „i“-Sheets) und koerper:schlaf:rows {id:"tiefschlaf"}
   (Zeile im Schlaf-Panel; Tipp öffnet die Tabelle aller Methoden für die letzte Nacht).
   Texte: Namensraum sd.* (src/i18n/parts/sd.{de,en}.json). MDR-Regel: keine Diagnose, keine Empfehlung, „Einordnung nach Normtabelle (Quelle)“. Die Spanne der Kalibrierung
   ist die Spanne der Faktoren (Quartile), nie ein Konfidenzintervall; die Muse ist „Referenz“, nie „wahrer Tiefschlaf“.
   =================================================================== */
(function(){
  "use strict";
  var doc = document;
  var DOC = "config/schlaf", DEFAULT = "m2", IDS = ["m1", "m2", "m3", "m4", "m5", "m6", "m7"], DAY = 86400000;
  var ZIEL_TIEF = 75;                                   /* Zielwert der Kalibrierung (pz), Anzeige im Sheet zu M7 */

  function T(k, p){ return BL.t ? BL.t(k, p) : k; }
  function esc(s){ return BL.ui && BL.ui.esc ? BL.ui.esc(s) : String(s == null ? "" : s).replace(/[&<>"']/g, function(c){ return {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]; }); }
  function isNum(x){ return typeof x === "number" && isFinite(x); }
  function p2(n){ return (n < 10 ? "0" : "") + n; }
  function ymd(d){ return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()); }
  function addDays(s, n){ var p = s.split("-"); return ymd(new Date(+p[0], +p[1] - 1, +p[2] + n, 12)); }
  function nf(x, d){ return BL.i18n && BL.i18n.num ? BL.i18n.num(x, {d: d}) : String(x); }
  function sgn(x, d){ var a = Math.abs(x), z = Math.round(a * Math.pow(10, d || 0)) === 0; return (z ? "±" : x < 0 ? "−" : "+") + nf(a, d || 0); }
  function methodInfo(id){ var m = null; ((BL.sleepDeep && BL.sleepDeep.METHODS) || []).forEach(function(x){ if(x.id === id) m = x; }); return m; }
  function valid(id){ return IDS.indexOf(id) >= 0 && !!methodInfo(id); }
  function name(id){ return T("sd.name." + id); }
  function dateTxt(s){ try{ return BL.i18n.date(s, "short"); }catch(e){ return s; } }

  /* ---------- config/schlaf ---------- */
  var cache = {methode: DEFAULT, eeg: true, eegN: null, dauer: "geraet"};
  var config = {
    load: async function(){
      var db = await BL.store(""), d = null;
      try{ var s = db ? await db.doc(DOC).get() : null; d = s && s.exists ? s.data() : null; }catch(e){ d = null; }
      var m = d && valid(d.tief_methode) ? d.tief_methode : DEFAULT, e = !(d && d.eeg_kalibrierung === false);   /* v1-Dokument: Feld fehlt -> an */
      var q = d && d.dauer_quelle === "puls" ? "puls" : "geraet", changed = cache.dauer !== q;
      cache.methode = m; cache.eeg = e; cache.dauer = q;
      if(changed) BL.emit("schlaf:dauer", q);   /* Heute zeichnet die Schlaf-Kachel neu (Cache war noch der Standard) */
      return {v: 2, tief_methode: m, eeg_kalibrierung: e, dauer_quelle: q};
    },
    save: async function(patch){
      patch = patch || {};
      var hasM = Object.prototype.hasOwnProperty.call(patch, "tief_methode"), hasE = Object.prototype.hasOwnProperty.call(patch, "eeg_kalibrierung"), hasD = Object.prototype.hasOwnProperty.call(patch, "dauer_quelle");
      if(hasM && !valid(patch.tief_methode)) throw new Error("config/schlaf: unbekannte Methode " + patch.tief_methode);
      if(hasE && typeof patch.eeg_kalibrierung !== "boolean") throw new Error("config/schlaf: eeg_kalibrierung muss true oder false sein");
      if(hasD && patch.dauer_quelle !== "geraet" && patch.dauer_quelle !== "puls") throw new Error("config/schlaf: dauer_quelle muss geraet oder puls sein");
      if(!hasM && !hasE && !hasD) throw new Error("config/schlaf: nichts zu speichern");
      var db = await BL.store(""); if(!db) throw new Error("Datenbank nicht verfügbar");
      var cur = await config.load();
      var d = {v: 2, tief_methode: hasM ? patch.tief_methode : cur.tief_methode, eeg_kalibrierung: hasE ? patch.eeg_kalibrierung : cur.eeg_kalibrierung, dauer_quelle: hasD ? patch.dauer_quelle : cur.dauer_quelle};
      await db.doc(DOC).set(d);
      cache.methode = d.tief_methode; cache.eeg = d.eeg_kalibrierung; cache.dauer = d.dauer_quelle;
      BL.emit("schlaf:config", d);
      return d;
    }
  };

  /* ---------- Rechnen: reine Zusammenführung der Eingaben ---------- */
  function fromData(o){
    o = o || {};
    var methode = valid(o.methode) ? o.methode : DEFAULT, today = o.today || ymd(new Date());
    var pk = {}; try{ pk = BL.healthMap.pickSleep(Array.isArray(o.hc) ? o.hc : []); }catch(e){ pk = {}; }
    var nights = Object.keys(pk).sort().map(function(d){ return pk[d]; }).filter(function(n){ return n && n.nacht && n.datum <= today; });
    /* EEG-Schicht vor compute (Plan 1.4): Muse-Nächte, Kalibrierung je Gerät, apply liefert flache Kopien; der Schalter steuert nur apply, die Kalibrierung wird immer gerechnet (Status, Sheet) */
    var ein = o.eegKal !== false, eegNights = {}, eegKal = {fitbit: null, withings: null};
    if(BL.sleepEeg){
      try{
        eegNights = BL.sleepEeg.nights(Array.isArray(o.eeg) ? o.eeg : []);
        eegKal = BL.sleepEeg.calibrateAll(eegNights, nights, today);
        nights = BL.sleepEeg.apply(nights, eegNights, eegKal, {ein: ein}).filter(function(n){ return n && n.nacht && n.datum <= today; });
      }catch(e){ console.warn("EEG-Kalibrierung:", e); }
    }
    var last = nights.length ? nights[nights.length - 1] : null;
    var ctx = {nights: nights, pz: {naechte: Array.isArray(o.pz) ? o.pz : [], kalibrierung: o.kal || null}, profil: o.profil || {}, today: last ? last.datum : today};
    var tief = BL.sleepDeep.compute(methode, ctx);
    return {methode: methode, ctx: ctx, last: last, tief: tief, nights: nights, eegNights: eegNights, eegKal: eegKal, eegEin: ein, alle: function(){ return IDS.map(function(m){ return BL.sleepDeep.compute(m, ctx); }); }};
  }
  /* Lesen wie der Snapshot: Bereichsabfrage mit Rückfall auf Sortieren */
  async function recent(db, coll, field, cutoff, lim){
    var c = db.collection(coll);
    function rows(snap){ return (snap && snap.docs ? snap.docs : []).filter(function(d){ return d.exists !== false; }).map(function(d){ return Object.assign({id: d.id}, d.data()); }); }
    var L = lim || 400, out;
    try{ out = rows(await c.where(field, ">=", cutoff).limit(L).get()); }
    catch(e){ return rows(await c.orderBy(field, "desc").limit(L).get()).filter(function(r){ return String(r[field] || "") >= cutoff; }); }
    /* Limit erreicht: ohne orderBy schneidet der Speicher nach Id aufsteigend ab und behielte die ÄLTESTEN Einträge – dann die neuesten holen (absteigend), Reihenfolge wie bisher nach Id */
    if(out.length >= L){ try{ out = rows(await c.where(field, ">=", cutoff).orderBy(field, "desc").limit(L).get()).sort(function(a, b){ return a.id < b.id ? -1 : a.id > b.id ? 1 : 0; }); }catch(e){} }
    return out;
  }
  async function load(db, today){
    db = db || await BL.store("");
    today = today || ymd(new Date());
    if(!db) return fromData({today: today});
    var cutoff = addDays(today, -30), far = addDays(today, -100);   /* Kalibrierfenster 90 Tage: Geräte- und Muse-Nächte so weit zurück laden */
    var res = await Promise.all([
      config.load().catch(function(){ return {tief_methode: DEFAULT, eeg_kalibrierung: true, dauer_quelle: "geraet"}; }),
      recent(db, "hc_schlaf", "datum", far, 600).catch(function(){ return []; }),
      recent(db, "pz_naechte", "datum", cutoff, 60).catch(function(){ return []; }),
      db.doc("pz_kalibrierung/aktuell").get().then(function(s){ return s && s.exists ? s.data() : null; }).catch(function(){ return null; }),
      recent(db, "eeg_sitzungen", "datum", far, 200).catch(function(){ return []; })]);
    var prof = {}; try{ prof = BL.measure && BL.measure.profile ? BL.measure.profile(today) : {}; }catch(e){ prof = {}; }
    var r = fromData({hc: res[1], pz: res[2], kal: res[3], methode: res[0].tief_methode, profil: prof, today: today, eeg: res[4], eegKal: res[0].eeg_kalibrierung !== false});
    cacheEeg(r);
    return r;
  }
  function slim(r){
    if(!r) return null;
    return {methode: r.methode, wert: isNum(r.wert) ? r.wert : null, einheit: r.einheit || null, key: r.key, params: JSON.parse(JSON.stringify(r.params || {})),
      unsicher: !!r.unsicher, experimentell: !!r.experimentell, relativ: !!r.relativ};
  }

  /* ---------- Texte ---------- */
  var DEC = {m1: 0, m2: 1, m3: 0, m4: 0, m5: 1, m6: 0, m7: 0}, SIGNED = {m3: 1, m6: 1, m7: 1};
  function textParams(r){
    var p = Object.assign({}, r.params || {}), id = r.methode, w = r.wert;
    p.wert = isNum(w) ? (SIGNED[id] ? sgn(w, DEC[id]) : nf(w, DEC[id])) : "–";
    if(id === "m5" && p.lage) p.lage = T("sd.lage." + p.lage);
    ["n", "n14", "n28"].forEach(function(k){ if(isNum(p[k])) p[k] = String(p[k]); });
    return p;
  }
  /* Zusatz nach dem Methodentext: Muse-Nacht („EEG“) bzw. aus EEG-Nächten kalibriert („EEG-kal. (n = 5)“); sonst nichts */
  function eegZusatz(r){
    var p = r && r.params ? r.params : {};
    if(p.tief_quelle === "eeg") return " · " + T("sd.eeg.quelle");
    if(p.tief_quelle === "kal") return " · " + T("sd.eeg.kal", {n: String(isNum(p.kal_n) ? p.kal_n : 0)});
    return "";
  }
  function text(r){
    if(!r) return "";
    var s = T(r.key || ("sd." + r.methode), textParams(r));
    if(r.experimentell) s += " (" + T("sd.exp.kurz") + ")";
    return (r.unsicher ? "~ " : "") + s + eegZusatz(r);
  }
  function heuteText(r, quelle){
    var s = text(r);
    if(quelle === "withings") s += " · " + T("sd.passiv");
    return {text: s, aria: T("sd.heute.aria", {methode: name(r.methode), text: s})};
  }

  /* ---------- Schlafdauer auf Heute: Quelle Gerät oder Puls ---------- */
  function dauerQuelle(){ return cache.dauer === "puls" ? "puls" : "geraet"; }
  function dauerLabel(q){ return T(q === "puls" ? "sd.dauer.puls.kurz" : "sd.dauer.geraet.kurz"); }
  async function toggleDauer(){
    var cur = await config.load(), next = cur.dauer_quelle === "puls" ? "geraet" : "puls";
    var d = await config.save({dauer_quelle: next});
    return d.dauer_quelle;
  }

  /* ---------- EEG-Kalibrierung: Hilfsfunktionen, Status, „i“-Sheet ---------- */
  var DEVS = ["fitbit", "withings"];
  function devName(d){ return T("sd.dev." + d); }
  function mn(x){ return nf(x, Math.round(x) === x ? 0 : 1); }
  function fk(x){ return nf(x, 2); }
  function nEegNights(res){ return Object.keys(res.eegNights || {}).length; }
  /* Zeile unter dem Text: wie der Tiefschlaf der letzten Nacht entstanden ist (nur bei Muse-Nacht oder Kalibrierung) */
  function eegLine(res){
    var l = res && res.last, n = l && l.nacht; if(!n) return "";
    var g = isNum(n.tief_geraet) ? mn(n.tief_geraet) : "–";
    if(n.tief_quelle === "eeg") return T(isNum(n.tief_geraet) ? "sd.eeg.i.live.eeg" : "sd.eeg.i.live.eeg_nur", {tief: mn(n.tief), geraet: g});
    if(n.tief_quelle === "kal" && n.kal) return T("sd.eeg.i.live.kal", {geraet: g, tief: mn(n.tief), lo: mn(isNum(n.tief_lo) ? n.tief_lo : n.tief), hi: mn(isNum(n.tief_hi) ? n.tief_hi : n.tief),
      faktor: fk(n.kal.faktor), n: String(n.kal.n), quelle: devName(l.quelle)});
    return "";
  }
  /* Statuszeile je Gerät: keine EEG-Nacht / noch n von 3 / Faktor mit Spanne */
  function statusText(dev, res){
    var k = res.eegKal && res.eegKal[dev], name = devName(dev);
    if(!nEegNights(res)) return T("sd.eeg.status.keine", {geraet: name});
    if(!k || !k.ok) return T("sd.eeg.status.zuwenig", {geraet: name, n: String(k ? k.n : 0), soll: String(BL.sleepEeg.K.N_MIN)});
    return T(k.unsicher ? "sd.eeg.status.ok_unsicher" : "sd.eeg.status.ok", {geraet: name, faktor: fk(k.faktor), lo: fk(k.lo), hi: fk(k.hi), n: String(k.n)});
  }
  /* n der Kalibrierung für den Untertitel: das Gerät der letzten Nacht, sonst das erste mit Faktor */
  function cacheEeg(res){
    var n = null;
    if(res && res.eegEin && res.eegKal){
      var q = res.last && res.last.quelle, k = q && res.eegKal[q];
      if(!(k && k.ok)) k = (res.eegKal.fitbit && res.eegKal.fitbit.ok) ? res.eegKal.fitbit : (res.eegKal.withings && res.eegKal.withings.ok) ? res.eegKal.withings : null;
      n = k ? k.n : null;
    }
    cache.eegN = n;
  }
  /* Quellenzeilen aus BL.data.sleepNorms (eeg = Referenzgerät, geraete = Geräte gegen PSG); Kurzbezeichnung der Studie fest, Zahlen aus den Daten */
  var CITE = {"10.1093/sleepadvances/zpaf089": "Lanthier 2025", "10.1080/07420528.2017.1413578": "de Zambotti 2018", "10.2196/77033": "Stefanos 2026", "10.1093/sleepadvances/zpag006": "Searles 2026",
    "10.3390/s24206532": "Robbins 2024", "10.1371/journal.pone.0275287": "Dong 2022"};
  function sourceLines(){
    var N = (BL.data && BL.data.sleepNorms) || {}, out = [];
    (N.eeg || []).forEach(function(e){
      out.push(T("sd.eeg.i.q.eeg", {studie: CITE[e.quelle] || e.quelle, geraet: e.geraet, kappa: nf(e.kappa, 2), n3: sgn(e.n3_diff_min, 0), lo: nf(e.genauigkeit_min, 0), hi: nf(e.genauigkeit_max, 0), n: String(e.n), doi: e.quelle}));
    });
    (N.geraete || []).forEach(function(g){
      if(!isNum(g.tief_diff_min) || !CITE[g.quelle]) return;
      out.push(T(g.unsicher_vorzeichen ? "sd.eeg.i.q.geraet_unsicher" : "sd.eeg.i.q.geraet", {studie: CITE[g.quelle], geraet: g.geraet, diff: sgn(g.tief_diff_min, 1), n: String(g.n), doi: g.quelle}));
    });
    return out;
  }
  function pairsHtml(dev, res){
    var k = res.eegKal && res.eegKal[dev], name = devName(dev);
    var h = "<h4>" + esc(name) + '</h4><p class="sd-live" data-sd-eeg-status-i="' + dev + '">' + esc(statusText(dev, res)) + "</p>";
    var paare = k && k.paare ? k.paare : [];
    if(!paare.length) h += '<p class="small">' + esc(T("sd.eeg.i.keine_paare")) + "</p>";
    else h += '<ul class="sd-pairs" data-sd-pairs="' + dev + '">' + paare.map(function(p){
      return '<li data-sd-pair="' + esc(p.datum) + '"' + (p.ausgeschlossen ? ' data-sd-ex="' + esc(p.ausgeschlossen) + '"' : "") + "><b>" + esc(dateTxt(p.datum)) + "</b><span>" + esc(T("sd.eeg.i.p.eeg", {v: mn(p.eeg)})) + "</span><span>" +
        esc(T("sd.eeg.i.p.geraet", {geraet: name, v: mn(p.geraet)})) + "</span><span>" + esc(T("sd.eeg.i.p.faktor", {v: fk(p.faktor)})) + "</span><span>" + esc(T("sd.eeg.i.p.gewicht", {v: fk(p.w)})) + "</span>" +
        (p.ausgeschlossen ? '<span class="pill warn">' + esc(T("sd.eeg.i.ausgeschlossen." + p.ausgeschlossen)) + "</span>" : "") + "</li>";
    }).join("") + "</ul>";
    var ex = k && k.ausgeschlossen ? k.ausgeschlossen : {}, parts = [];
    [["ueberlappung", "sd.eeg.i.ausgeschlossen.ueberlappung"], ["luecke", "sd.eeg.i.ausgeschlossen.luecke"], ["keinWert", "sd.eeg.i.ausgeschlossen.keinWert"], ["alt", "sd.eeg.i.ausgeschlossen.alt"]].forEach(function(x){
      if(isNum(ex[x[0]]) && ex[x[0]] > 0) parts.push(T(x[1]) + ": " + ex[x[0]]);
    });
    if(parts.length) h += '<p class="small" data-sd-ex-count="' + dev + '">' + esc(T("sd.eeg.i.nicht_gepaart", {liste: parts.join("; ")})) + "</p>";
    return h;
  }
  var EEG_CSS = "<style>.sd-pairs{list-style:none;margin:0;padding:0;display:grid;gap:6px}.sd-pairs li{display:flex;flex-wrap:wrap;gap:2px 10px;align-items:baseline;padding:6px 0;border-top:1px solid var(--line);min-width:0}" +
    ".sd-pairs li:first-child{border-top:0}.sd-pairs li>*{min-width:0;overflow-wrap:anywhere}.sd-pairs li[data-sd-ex]{color:var(--ink2)}.sd-info h4{font:600 .9rem var(--f-ui);margin:8px 0 0}.sd-info ul.sd-q{margin:0;padding-left:18px;display:grid;gap:6px}" +
    ".sd-info ul.sd-q li{overflow-wrap:anywhere;line-height:1.45;font-size:.85rem}</style>";
  function eegInfoHtml(res){
    var s = STYLE + EEG_CSS + '<div class="sd-info" data-sd-eeg-info>';
    s += "<p>" + esc(T("sd.eeg.i.einleitung")) + "</p>";
    if(!res.eegEin) s += '<p class="sd-live">' + esc(T("sd.eeg.aus")) + "</p>";
    s += "<h3>" + esc(T("sd.i.h.berechnung")) + "</h3><p>" + esc(T("sd.eeg.i.berechnung")) + "</p><p>" + esc(T("sd.eeg.i.spanne")) + "</p>";
    s += "<h3>" + esc(T("sd.eeg.i.h.wirkung")) + "</h3><p>" + esc(T("sd.eeg.i.wirkung")) + "</p><p>" + esc(T("sd.eeg.i.m7")) + "</p>";
    s += "<h3>" + esc(T("sd.i.h.fuer_wen")) + "</h3><p>" + esc(T("sd.eeg.i.fuer_wen")) + "</p>";
    s += "<h3>" + esc(T("sd.eeg.i.h.paare")) + "</h3>" + DEVS.map(function(d){ return pairsHtml(d, res); }).join("");
    s += "<h3>" + esc(T("sd.i.h.grenzen")) + "</h3><p>" + esc(T("sd.eeg.i.grenzen")) + "</p>";
    s += "<h3>" + esc(T("sd.i.h.quellen")) + '</h3><ul class="sd-q sd-doi" data-sd-eeg-quellen>' + sourceLines().map(function(l){ return "<li>" + esc(l) + "</li>"; }).join("") + "</ul>";
    s += '<p class="small">' + esc(T("sd.eeg.i.hinweis")) + "</p><p class=\"small\">" + esc(T("sd.mdr")) + "</p></div>";
    return s;
  }
  async function openEegInfo(root){
    if(!BL.ui) return null;
    var res = await load();
    return BL.ui.info(root, eegInfoHtml(res), T("sd.eeg.titel") + " · " + T("sd.info"));
  }

  /* ---------- „i“-Sheet je Methode ---------- */
  function rowInfo(res){   /* Zeile der Normtabelle für Alter und Geschlecht (nur zur Anzeige im Sheet) */
    var p = res.ctx && res.ctx.profil ? res.ctx.profil : {};
    try{ return BL.sleepDeep.normBand(p.alter, p.geschlecht); }catch(e){ return null; }
  }
  function liveLine(m, res){
    var r = BL.sleepDeep.compute(m, res.ctx), p = r.params || {}, prof = res.ctx.profil || {};
    if(!res.last) return {kind: "keine", text: T("sd.keine_nacht")};
    var d = null;
    if(m === "m1" && r.wert != null) d = T("sd.m1.d", {tief: nf(p.tief, 0), quelle: T("sd.quelle." + (p.quelle || "fitbit"))});
    else if(m === "m2" && r.wert != null) d = T("sd.m2.d", {tief: nf(p.tief, 0), schlaf: nf(p.schlaf, 0), wert: nf(r.wert, 1)});
    else if(m === "m3" && r.wert != null){
      var q = {tief: nf(p.tief, 0), med14: nf(p.med14, 0), iqr14: nf(p.iqr14, 0), med28: p.med28 == null ? "–" : nf(p.med28, 0), trend: p.trend_woche == null ? "–" : sgn(p.trend_woche, 1), n14: String(p.n14)};
      d = T(p.trend_woche == null ? "sd.m3.d.kurz" : "sd.m3.d", q);
    }
    else if(m === "m4" && r.wert != null) d = T("sd.m4.d", {tief35: nf(p.tief35, 0), tief: nf(p.tief, 0)}) + (r.details && r.details.einschraenkung ? " " + T(r.details.einschraenkung) : "");
    else if(m === "m5"){
      if(r.key === "sd.m5") d = T("sd.m5.d.band", {quelle: p.quelle, lo: nf(p.lo, 0), hi: nf(p.hi, 0), lage: T("sd.lage." + p.lage)});
      else if(r.key === "sd.m5.nur_mittel"){ var row = rowInfo(res) || {}; d = T("sd.m5.d.tabelle", {mittel: nf(p.mittel, 1), sem: p.sem == null ? "–" : nf(p.sem, 1), von: row.von, bis: row.bis, quelle: p.quelle}); }
      else if(r.key === "sd.m5.kein_band") d = T("sd.m5.d.kein_band", {alter: String(prof.alter), geschlecht: prof.geschlecht === "m" ? T("sd.geschlecht.m") : prof.geschlecht === "w" ? T("sd.geschlecht.w") : T("sd.geschlecht.leer")});
      else if(r.key === "sd.m5.kein_alter") d = T("sd.m5.d.kein_alter");
    }
    else if(m === "m6" && r.wert != null) d = T("sd.m6.d", {fitbit: nf(p.fitbit, 0), withings: nf(p.withings, 0), diff: sgn(p.diff, 0), med14: p.med14 == null ? "–" : sgn(p.med14, 0), n: String(p.n)});
    else if(m === "m7" && r.wert != null) d = T("sd.m7.d", {idx: nf(p.idx, 0), basis: nf(p.basis, 0), n: String(p.n), ziel: String(isNum(p.zielTief) ? p.zielTief : ZIEL_TIEF)});
    if(d) return {kind: "ok", text: T("sd.i.letzte", {text: (r.unsicher ? "~ " : "") + d})};
    return {kind: "keine", text: T("sd.i.keine", {text: T(r.key, textParams(r))})};
  }
  var STYLE = "<style>.sd-info{display:grid;gap:10px;min-width:0}.sd-info h3{font:600 .95rem var(--f-ui);margin:6px 0 0}.sd-info p{margin:0;overflow-wrap:anywhere;line-height:1.5}" +
    ".sd-info .sd-live{font-weight:600}.sd-info .sd-doi{font-family:var(--f-mono);font-size:.8rem;color:var(--ink2)}.sd-info .msg{display:grid;gap:4px}</style>";
  function infoHtml(m, res){
    var live = liveLine(m, res), mi = methodInfo(m) || {}, s = STYLE + '<div class="sd-info" data-sd-info-body="' + esc(m) + '">';
    s += '<p class="sd-live">' + esc(live.text) + "</p>";
    var el = (m === "m1" || m === "m2" || m === "m3" || m === "m5") ? eegLine(res) : "";
    if(el) s += "<p>" + esc(el) + "</p>";
    var badges = [];
    if(mi.experimentell) badges.push('<span class="pill warn">' + esc(T("sd.badge.exp")) + "</span>");
    if(mi.relativ) badges.push('<span class="pill">' + esc(T("sd.badge.rel")) + "</span>");
    if(badges.length) s += "<p>" + badges.join(" ") + "</p>";
    var ziel = isNum(res.ctx.pz.kalibrierung && res.ctx.pz.kalibrierung.zielTief) ? res.ctx.pz.kalibrierung.zielTief : ZIEL_TIEF;
    s += "<h3>" + esc(T("sd.i.h.berechnung")) + "</h3><p>" + esc(T("sd.i." + m + ".berechnung")) + "</p>";
    s += "<h3>" + esc(T("sd.i.h.fuer_wen")) + "</h3><p>" + esc(T("sd.i." + m + ".fuer_wen", {ziel: String(ziel)})) + "</p>";
    s += "<h3>" + esc(T("sd.i.h.evidenz")) + "</h3><p>" + esc(T("sd.i." + m + ".evidenz")) + "</p><p>" + esc(T("sd.i.evidenz.allg")) + "</p>";
    if(m === "m5") s += '<div class="msg warn" role="note" data-sd-widerspruch><b>' + esc(T("sd.m5.widerspruch.titel")) + "</b><span>" + esc(T("sd.m5.widerspruch")) + "</span></div>";
    s += "<h3>" + esc(T("sd.i.h.grenzen")) + "</h3><p>" + esc(T("sd.i." + m + ".grenzen")) + "</p><p>" + esc(T("sd.i.grenzen.allg")) + "</p>";
    if(m === "m6") s += "<p>" + esc(T("sd.i.grenzen.beide")) + "</p>";
    s += "<h3>" + esc(T("sd.i.h.quellen")) + '</h3><p class="sd-doi">' + esc(T("sd.i." + m + ".quellen")) + "</p>";
    s += '<p class="small">' + esc(T("sd.mdr")) + "</p></div>";
    return s;
  }
  async function openInfo(root, m){
    if(!valid(m) || !BL.ui) return null;
    var res = await load();
    return BL.ui.info(root, infoHtml(m, res), name(m) + " · " + T("sd.info"));
  }

  /* ---------- Tabelle aller Methoden für die letzte Nacht ---------- */
  /* Zeile über der Tabelle: woher der Tiefschlafwert der letzten Nacht stammt (nur wenn EEG-Nächte da sind) */
  function quelleZeile(res){
    var l = res.last, n = l && l.nacht; if(!n || !nEegNights(res)) return null;
    var g = isNum(n.tief_geraet) ? mn(n.tief_geraet) : "–", dev = devName(l.quelle === "withings" ? "withings" : "fitbit");
    if(n.tief_quelle === "eeg") return isNum(n.tief_geraet) ? {art: "eeg", text: T("sd.alle.quelle.eeg", {tief: mn(n.tief), geraet: g, dev: dev})} : {art: "eeg_nur", text: T("sd.alle.quelle.eeg_nur", {tief: mn(n.tief)})};
    if(n.tief_quelle === "kal" && n.kal) return {art: "kal", text: T("sd.alle.quelle.kal", {geraet: g, tief: mn(n.tief), dev: dev, n: String(n.kal.n), lo: mn(isNum(n.tief_lo) ? n.tief_lo : n.tief), hi: mn(isNum(n.tief_hi) ? n.tief_hi : n.tief)})};
    return {art: "geraet", text: T(res.eegEin ? "sd.alle.quelle.geraet" : "sd.alle.quelle.aus", {geraet: g, tief: g})};
  }
  function allHtml(res){
    if(!res.last) return '<p class="small">' + esc(T("sd.alle.leer")) + "</p>";
    var l = res.last, qz = quelleZeile(res), rows = res.alle().map(function(r){
      var mi = methodInfo(r.methode) || {}, badge = mi.experimentell ? ' <span class="pill warn">' + esc(T("sd.badge.exp")) + "</span>" : mi.relativ ? ' <span class="pill">' + esc(T("sd.badge.rel")) + "</span>" : "";
      return '<tr data-sd-row="' + esc(r.methode) + '"><td><b>' + esc(name(r.methode)) + "</b>" + badge + "</td><td>" + esc(text(r)) + '</td><td><button type="button" class="btn ghost sm" data-info="sd-' + esc(r.methode) + '" data-sd-i="' + esc(r.methode) + '" aria-label="' + esc(T("sd.info.aria", {methode: name(r.methode)})) + '">i</button></td></tr>';
    }).join("");
    return '<style>.sd-all{display:grid;gap:10px;min-width:0}.sd-all td{overflow-wrap:anywhere}.sd-all .btn{min-width:44px;min-height:44px}</style><div class="sd-all"><p class="small">' +
      esc(T("sd.alle.nacht", {datum: dateTxt(l.datum), quelle: T("sd.quelle." + l.quelle)})) + '</p>' + (qz ? '<p class="small" data-sd-quelle="' + esc(qz.art) + '"><b>' + esc(qz.text) + "</b></p>" : "") + '<table class="table"><thead><tr><th>' + esc(T("sd.alle.methode")) + "</th><th>" + esc(T("sd.alle.wert")) + "</th><th></th></tr></thead><tbody>" +
      rows + '</tbody></table><p class="small">' + esc(T("sd.alle.hinweis")) + '</p><p class="small">' + esc(T("sd.mdr")) + "</p></div>";
  }
  async function openAll(root){
    if(!BL.ui) return;
    var res = await load();
    BL.ui.sheet(root, {title: T("sd.alle.titel"), html: allHtml(res), bind: function(body){
      body.addEventListener("click", function(e){
        var b = e.target.closest && e.target.closest("[data-sd-i]"); if(!b) return;
        e.preventDefault(); openInfo(root, b.getAttribute("data-sd-i")).catch(function(x){ console.error(x); });
      });
    }});
  }

  /* ---------- Einstellungen -> Tiefschlaf ---------- */
  var SECTION_CSS = "<style>.sd{display:grid;gap:14px;min-width:0}.sd>*{min-width:0}.sd-list{display:grid;gap:0}" +
    ".sd-opt{display:flex;align-items:center;gap:8px;padding:10px 0;border-top:1px solid var(--line)}.sd-opt:first-child{border-top:0}" +
    ".sd-lab{display:flex;align-items:flex-start;gap:14px;flex:1;min-width:0;cursor:pointer;padding:2px 0}.sd-lab input{margin-top:2px}" +
    ".sd-t{display:flex;flex-direction:column;gap:3px;min-width:0}.sd-t b{font-weight:600;overflow-wrap:anywhere}.sd-t small{font:var(--t-small);color:var(--g1);overflow-wrap:anywhere}" +
    ".sd-pills{display:flex;flex-wrap:wrap;gap:6px}.sd-opt .btn{flex:none;min-width:44px;min-height:44px}" +
    ".sd-eeg{display:grid;gap:8px;padding-top:12px;border-top:1px solid var(--line)}.sd-eeg h3{font:600 .95rem var(--f-ui);margin:0}.sd-eeg-sw{display:flex;align-items:center;gap:12px;min-height:44px;cursor:pointer;flex:1;min-width:0}" +
    ".sd-eeg-sw input.switch{margin-left:auto}.sd-eeg-top{display:flex;align-items:center;gap:8px}.sd-eeg-top .btn{flex:none;min-width:44px;min-height:44px}" +
    ".sd-dauer{display:grid;gap:4px;padding-bottom:12px;border-bottom:1px solid var(--line)}.sd-dauer h3{font:600 .95rem var(--f-ui);margin:0}.sd-dauer .sd-opt{min-height:44px}" +
    ".sd-eeg-st{list-style:none;margin:0;padding:0;display:grid;gap:4px}.sd-eeg-st li{font:var(--t-small);color:var(--g1);overflow-wrap:anywhere;line-height:1.45}</style>";
  function sectionHtml(){
    var items = IDS.map(function(id){
      var mi = methodInfo(id) || {}, pills = "";
      if(id === DEFAULT) pills += '<span class="pill ok">' + esc(T("sd.standard")) + "</span>";
      if(mi.experimentell) pills += '<span class="pill warn">' + esc(T("sd.badge.exp")) + "</span>";
      if(mi.relativ) pills += '<span class="pill">' + esc(T("sd.badge.rel")) + "</span>";
      return '<div class="sd-opt" data-sd-opt="' + id + '"><label class="sd-lab"><input type="radio" name="sd-methode" value="' + id + '"' + (id === cache.methode ? " checked" : "") + '><span class="sd-t"><b>' + esc(name(id)) + "</b>" +
        (pills ? '<span class="sd-pills">' + pills + "</span>" : "") + "<small>" + esc(T("sd.kurz." + id)) + '</small></span></label><button type="button" class="btn ghost sm" data-info="sd-' + id + '" data-sd-i="' + id + '" aria-label="' + esc(T("sd.info.aria", {methode: name(id)})) + '">i</button></div>';
    }).join("");
    return SECTION_CSS + '<div class="sd">' + dauerBlock() + '<p class="small">' + esc(T("sd.intro")) + '</p><div class="sd-list" role="radiogroup" aria-label="' + esc(T("sd.waehle")) + '">' + items + "</div>" + eegBlock() +
      '<p class="small">' + esc(T("sd.mdr")) + "</p></div>";
  }
  /* Block „Schlafdauer auf Heute“: zwei Radios (Gerät / Puls), gleicher Stand wie der Chip auf Heute */
  function dauerBlock(){
    var q = dauerQuelle();
    function opt(v){
      return '<div class="sd-opt" data-sd-dauer-opt="' + v + '"><label class="sd-lab"><input type="radio" name="sd-dauer" value="' + v + '"' + (q === v ? " checked" : "") + '><span class="sd-t"><b>' + esc(T("sd.dauer." + v)) + "</b></span></label></div>";
    }
    return '<div class="sd-dauer" data-sd-dauer><h3>' + esc(T("sd.dauer.titel")) + '</h3><div class="sd-list" role="radiogroup" aria-label="' + esc(T("sd.dauer.titel")) + '">' + opt("geraet") + opt("puls") + '</div><p class="small">' + esc(T("sd.dauer.sub")) + "</p></div>";
  }
  /* Radios an den Cache angleichen (Chip auf Heute oder Laden) */
  function syncDauer(b){
    var q = dauerQuelle(), r = b && b.querySelector('input[name="sd-dauer"][value="' + q + '"]'); if(r) r.checked = true;
  }
  /* Block „EEG-Kalibrierung (Muse)“: Schalter (Standard an), Status je Gerät (wird in bindSection gefüllt), „i“ */
  function eegBlock(){
    if(!BL.sleepEeg) return "";
    return '<div class="sd-eeg" data-sd-eeg><h3>' + esc(T("sd.eeg.titel")) + '</h3><div class="sd-eeg-top"><label class="sd-eeg-sw"><span class="sd-t"><b>' + esc(T("sd.eeg.schalter")) + "</b><small>" + esc(T("sd.eeg.schalter.sub")) +
      '</small></span><input type="checkbox" class="switch" data-sd-eeg-switch' + (cache.eeg ? " checked" : "") + '></label><button type="button" class="btn ghost sm" data-sd-eeg-i data-info="sd-eeg" aria-label="' + esc(T("sd.eeg.info.aria")) + '">i</button></div>' +
      '<p class="small" data-sd-eeg-aus hidden>' + esc(T("sd.eeg.aus")) + '</p><ul class="sd-eeg-st" data-sd-eeg-status aria-live="polite"><li>' + esc(T("sd.eeg.lade")) + "</li></ul></div>";
  }
  function subtitle(){
    var m = name(cache.methode);
    return cache.eeg && isNum(cache.eegN) ? T("sd.eeg.sub", {methode: m, n: String(cache.eegN)}) : T("sd.sub", {methode: m});
  }
  /* Status und Untertitel neu rechnen (Schalter, Ereignisse eeg / health / import) */
  async function refreshEeg(section){
    var res = await load();   /* load() füllt cache.eegN */
    refreshSubtitle();
    var st = section && section.querySelector("[data-sd-eeg-status]");
    if(st){
      st.innerHTML = DEVS.map(function(d){ return '<li data-sd-eeg-dev="' + d + '">' + esc(statusText(d, res)) + "</li>"; }).join("");
      var sw = section.querySelector("[data-sd-eeg-switch]"); if(sw) sw.checked = !!res.eegEin;
      var aus = section.querySelector("[data-sd-eeg-aus]"); if(aus) aus.hidden = !!res.eegEin;
    }
    return res;
  }
  function refreshSubtitle(){
    try{
      var r = BL.nav && BL.nav.root && BL.nav.root("st"), el = r && r.querySelector('[data-page="ext-schlaf"] small');
      if(el) el.textContent = subtitle();
    }catch(e){}
  }
  function bindSection(section){
    var b = section.querySelector(".sd"); if(!b) return;
    var root = section.getRootNode();
    config.load().then(function(c){
      var r = b.querySelector('input[name="sd-methode"][value="' + c.tief_methode + '"]'); if(r) r.checked = true;
      syncDauer(b);
      refreshSubtitle();
    }).catch(function(){});
    var offs = [], again = function(){
      if(!b.isConnected){ offs.forEach(function(f){ f(); }); offs = []; return; }   /* Abschnitt nicht mehr im Dokument: Hörer abmelden */
      refreshEeg(b).catch(function(x){ console.warn("EEG-Status:", x); });
    };
    refreshEeg(b).catch(function(x){ console.warn("EEG-Status:", x); });
    ["eeg", "schlaf:config", "health", "imported", "data:imported"].forEach(function(ev){ offs.push(BL.on(ev, again)); });
    offs.push(BL.on("schlaf:config", function(){ if(b.isConnected) syncDauer(b); refreshSubtitle(); }));
    b.addEventListener("change", function(e){
      var sw = e.target && e.target.matches && e.target.matches("[data-sd-eeg-switch]") ? e.target : null;
      if(sw){
        config.save({eeg_kalibrierung: !!sw.checked}).then(function(){
          try{ BL.ui.toast(T("sd.gespeichert"), {kind: "ok"}); }catch(x){}
        }).catch(function(x){ console.error(x); sw.checked = !sw.checked; try{ BL.ui.toast(T("sd.fehler"), {kind: "bad"}); }catch(y){} });
        return;
      }
      var dq = e.target && e.target.matches && e.target.matches('input[name="sd-dauer"]') ? e.target : null;
      if(dq){
        config.save({dauer_quelle: dq.value}).then(function(){
          refreshSubtitle();
          try{ BL.ui.toast(T("sd.dauer.gespeichert"), {kind: "ok"}); }catch(x){}
        }).catch(function(x){ console.error(x); syncDauer(b); try{ BL.ui.toast(T("sd.fehler"), {kind: "bad"}); }catch(y){} });
        return;
      }
      var r = e.target && e.target.matches && e.target.matches('input[name="sd-methode"]') ? e.target : null; if(!r) return;
      config.save({tief_methode: r.value}).then(function(){
        refreshSubtitle();
        try{ BL.ui.toast(T("sd.gespeichert"), {kind: "ok"}); }catch(x){}
      }).catch(function(x){ console.error(x); try{ BL.ui.toast(T("sd.fehler"), {kind: "bad"}); }catch(y){} });
    });
    b.addEventListener("click", function(e){
      var ei = e.target.closest && e.target.closest("[data-sd-eeg-i]");
      if(ei){ e.preventDefault(); openEegInfo(root).catch(function(x){ console.error(x); }); return; }
      var i = e.target.closest && e.target.closest("[data-sd-i]"); if(!i) return;
      e.preventDefault(); openInfo(root, i.getAttribute("data-sd-i")).catch(function(x){ console.error(x); });
    });
  }

  /* ---------- Zeile im Schlaf-Panel ---------- */
  async function rowHtml(){
    var res = await load(), r = res.tief, l = res.last;
    var sub = l ? text(r) + (l.quelle === "withings" ? " · " + T("sd.passiv") : "") : T("sd.row.leer");
    var ic = BL.ui && BL.ui.icon ? '<span class="row-ic">' + BL.ui.icon("koerper") + "</span>" : "";
    return '<button class="row" type="button" data-ext-tap data-sd-row-tap>' + ic + '<span class="row-t"><b>' + esc(T("sd.row.titel", {methode: name(res.methode)})) + "</b><small>" + esc(sub) + '</small></span><i class="chev" aria-hidden="true"></i></button>';
  }

  BL.sleepUi = {DEFAULT: DEFAULT, IDS: IDS.slice(), config: config, dauerQuelle: dauerQuelle, dauerLabel: dauerLabel, toggleDauer: toggleDauer, fromData: fromData, load: load, slim: slim, text: text, heuteText: heuteText, methodName: name,
    openInfo: openInfo, openAll: openAll, infoHtml: infoHtml, openEegInfo: openEegInfo, eegInfoHtml: eegInfoHtml};

  if(BL.ui && BL.ui.ext){
    BL.ui.ext.add("settings:sections", {id: "schlaf", bereich: "health", group: "erfassung", order: 10, icon: "koerper", terms: ["Tiefschlaf", "Schlafdauer", "Gerät", "Puls", "EEG", "Muse", "Kalibrierung"],
      titel: function(){ return T("sd.page.title"); }, untertitel: subtitle, html: sectionHtml, bind: bindSection});
    BL.ui.ext.add("koerper:schlaf:rows", {id: "tiefschlaf", bereich: "health", order: 10, html: rowHtml, onTap: function(root){ openAll(root).catch(function(x){ console.error(x); }); }});
  }
  /* Methode gewechselt oder neue Gesundheitsdaten: Zeile im Schlaf-Panel neu zeichnen lassen (pz hört auf ext:koerper:schlaf:rows) */
  BL.on("schlaf:config", function(){ BL.emit("ext:koerper:schlaf:rows", null); });
  /* Neue Muse-Nacht, Import oder Gesundheitsdaten: Zeile im Schlaf-Panel und Untertitel neu aufbauen (Snapshot hört selbst auf "eeg") */
  BL.on("eeg", function(){ BL.emit("ext:koerper:schlaf:rows", null); });
  BL.on("app:ready", function(){ config.load().then(function(){ return BL.sleepEeg ? load().catch(function(){}) : null; }).then(refreshSubtitle).catch(function(){}); });
})();
