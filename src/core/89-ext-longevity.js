/* ===================================================================
   Longevity-Messwerte und Registrierungen der Bereiche von C5 (PLAN-STUFE2 F1, F2, F6, F9). Besitzer: C5.

   BL.measure   Messwerte schreiben und lesen (eine Stelle für App-Formulare und Coach-Werkzeuge)
     ARTEN                        ['gewicht','koerperfett','blutdruck','griffkraft','vo2max','koerperzusammensetzung','groesse','taille','fitnesstest']
     paths(inp) -> string[]       Pfade, die save(inp) schreiben würde (für das Rückgängig-Journal); 'groesse' schreibt nichts (Konfiguration)
     save(inp) -> Promise<{pfad, pfade, doc, text}>   schreibt; wirft Error mit .code ('invalid_argument' | 'geraetewert' | 'vorschlag_noetig') und verständlichem Text
        inp: {art, datum?, zeit?, wert?, sys?, dia?, puls?, links_kg?, rechts_kg?, methode?, felder?, notiz?, quelle?}
        Formate: gewicht -> hc_tage/Gewicht__<datum>, vo2max -> hc_tage/VO2max__<datum> (beide nur ohne Gerätedokument, quelle 'manuell'),
        blutdruck -> hc_blutdruck/<datum>T<HHMM>00 (quelle 'manuell'), griffkraft und fitnesstest -> dd_tests/<datum> (Merge),
        koerperfett, taille, koerperzusammensetzung -> koerper_messungen/<datum> (Merge, Feld quelle: dexa|bia|waage|manuell|coach)
     remove({datum, keys?, dexa?}) -> Promise<{pfad, geloescht, doc}>   entfernt einzelne Schlüssel (oder alle DEXA-Werte) aus koerper_messungen/<datum>; bleibt kein Messwert übrig, wird das Dokument gelöscht
     DEXA_ALL_KEYS   alle Schlüssel eines DEXA-Scans (Gesamt, Regional, Knochen, Viszeralfett, Anbieter, Notiz, Methode)
     derive(doc, groesse_cm) -> {ffmi, almi, whtr}   aus Fettfreie Masse, Magermasse der Gliedmaßen und Taille; nur, wo die Eingaben da sind
     ratios(doc, groesse_cm) -> {whr, whtr}   Taille/Hüfte und Taille/Größe als reine Zahl (2 Stellen), null wo Eingaben fehlen; keine Bewertung
     UMFANG_KEYS / DEXA_REG_KEYS / range(key) -> [lo, hi]   Schlüssel der Körpermaße (Reihenfolge der Anzeige) und Bereichsprüfung (Bereich km, W-KM)
     profile(datum?) -> {alter, geschlecht, groesse_cm}
     latest(db?) -> Promise<{vo2max, griff, koerper, glukose}>   letzte Werte mit Datum
     snapshotBlock(db, ctx) -> Promise<Block|null>   Block longevity des Übersichts-Snapshots
   Die Einordnungen (Perzentil nach FRIEND-Tabelle) sind Vergleichswerte einer Normtabelle, keine Bewertung der Person.
   BL.baselinecheck   Schritte und Stand des Baseline-Checks (siehe unten)
   Registriert außerdem die Bereiche report, experimente, longevity, baselinecheck und ihre Einstiege (BL.ui.ext).
   =================================================================== */
(function(){
  "use strict";
  var M = BL.measure = {};
  var ARTEN = ["gewicht", "koerperfett", "blutdruck", "griffkraft", "vo2max", "koerperzusammensetzung", "groesse", "taille", "fitnesstest"];
  M.ARTEN = ARTEN.slice();
  /* Umfänge (cm) in Anzeigereihenfolge und regionale DEXA-Werte (W-KM); die zweite Kopie dieser Liste steht in src/core/41-tools-write.js (Coach-Fallback) */
  var UMFANG_KEYS = ["hals_cm", "schulter_cm", "brust_cm", "taille_cm", "bauch_cm", "hueften_cm", "oberarm_l_cm", "oberarm_r_cm", "unterarm_l_cm", "unterarm_r_cm", "oberschenkel_l_cm", "oberschenkel_r_cm", "wade_l_cm", "wade_r_cm"];
  var DEXA_REG_KEYS = ["fett_arme_kg", "fett_beine_kg", "fett_rumpf_kg", "mager_arme_kg", "mager_beine_kg", "mager_rumpf_kg", "fett_android_pct", "fett_gynoid_pct", "viszeralfett_kg"];
  var KZ_KEYS = ["gewicht_kg", "koerperfett_pct", "fettmasse_kg", "fettfreie_masse_kg", "skelettmuskel_kg", "appendikulaere_magermasse_kg", "viszeralfett_wert", "viszeralfett_einheit",
    "knochenmasse_kg", "bmd_gcm2", "t_score", "z_score", "groesse_cm", "taille_cm", "hals_cm", "schulter_cm", "brust_cm", "bauch_cm", "hueften_cm", "oberarm_l_cm", "oberarm_r_cm",
    "unterarm_l_cm", "unterarm_r_cm", "oberschenkel_l_cm", "oberschenkel_r_cm", "wade_l_cm", "wade_r_cm",
    "fett_arme_kg", "fett_beine_kg", "fett_rumpf_kg", "mager_arme_kg", "mager_beine_kg", "mager_rumpf_kg", "fett_android_pct", "fett_gynoid_pct", "viszeralfett_kg", "anbieter"];
  /* Bereichsprüfung je Schlüssel (nur für die Schlüssel von W-KM sowie Scores und Taille; ältere Schlüssel behalten ihre weite Prüfung) */
  function kzRange(k){
    if(UMFANG_KEYS.indexOf(k) >= 0) return [10, 250];
    if(k === "fett_android_pct" || k === "fett_gynoid_pct") return [0, 70];
    if(DEXA_REG_KEYS.indexOf(k) >= 0) return [0, 200];
    if(k === "t_score" || k === "z_score") return [-6, 6];
    return [-20, 100000];
  }
  var KZ_QUELLEN = ["dexa", "bia", "waage", "manuell", "coach"];
  var DD_KEYS = ["pushups", "sitrise", "sitreach_cm", "oneleg_l", "oneleg_r", "reaction_ms", "waist_cm", "height_cm", "grip_l_kg", "grip_r_kg"];

  /* ---------- Hilfen ---------- */
  function fdat(d){ try{ return BL.i18n.date(d, "short") || String(d); }catch(e){ return String(d); } }
  function T(k, p, fb){ try{ if(BL.t){ var x = BL.t(k, p); if(x && x !== k) return x; } }catch(e){} return fb ? fb.replace(/\{(\w+)\}/g, function(m, n){ return p && p[n] != null ? p[n] : m; }) : k; }
  function p2(n){ return (n < 10 ? "0" : "") + n; }
  function ymd(d){ d = d || new Date(); return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()); }
  function addDays(s, n){ var p = s.split("-"); return ymd(new Date(+p[0], +p[1] - 1, +p[2] + n, 12)); }
  function isYmd(s){
    if(typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var y = +s.slice(0, 4), m = +s.slice(5, 7), d = +s.slice(8, 10), x = new Date(y, m - 1, d, 12);
    return x.getFullYear() === y && x.getMonth() === m - 1 && x.getDate() === d;
  }
  function isHm(s){ return typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s); }
  function isNum(x){ return typeof x === "number" && isFinite(x); }
  function fail(code, msg){ var e = new Error(msg); e.code = code; return e; }
  function parse(v){ if(typeof v === "string") v = parseFloat(v.replace(",", ".")); return isNum(v) ? v : null; }
  function numIn(v, lo, hi, label){
    var x = parse(v);
    if(x == null || x < lo || x > hi) throw fail("invalid_argument", T("lg.err.bereich", {a: label, lo: lo, hi: hi}, "{a} muss eine Zahl von {lo} bis {hi} sein."));
    return x;
  }
  function optNum(v, lo, hi, label){ return v == null || v === "" ? null : numIn(v, lo, hi, label); }
  function chkDate(d){
    if(d == null || d === "") return ymd();
    if(!isYmd(d)) throw fail("invalid_argument", T("lg.err.datum", null, "Das Datum muss JJJJ-MM-TT sein."));
    if(d > ymd()) throw fail("invalid_argument", T("lg.err.zukunft", null, "Das Datum liegt in der Zukunft."));
    return d;
  }
  function r1(x){ return Math.round(x * 10) / 10; }
  function one(v){ var r = Math.round(v * 100) / 100; return {n: 1, sum: r, min: r, max: r, avg: r}; }
  function rowsOf(snap){ return (snap && snap.docs ? snap.docs : []).filter(function(d){ return d.exists !== false; }).map(function(d){ return Object.assign({id: d.id}, d.data()); }); }
  function db(){ return BL.store(""); }
  function clone(o){ return JSON.parse(JSON.stringify(o)); }

  /* ---------- Profil: Alter, Geschlecht, Größe ---------- */
  M.profile = function(datum){
    var p = {}; try{ p = BL.config.get().profile || {}; }catch(e){}
    var at = isYmd(datum) ? datum : ymd(), alter = null;
    if(isYmd(p.geburtsdatum)){
      alter = +at.slice(0, 4) - +p.geburtsdatum.slice(0, 4);
      if(at.slice(5) < p.geburtsdatum.slice(5)) alter--;
      if(alter < 0 || alter > 130) alter = null;
    }
    return {alter: alter, geschlecht: p.geschlecht === "m" || p.geschlecht === "w" ? p.geschlecht : (p.geschlecht || ""), groesse_cm: isNum(p.groesse_cm) ? p.groesse_cm : null};
  };

  /* ---------- abgeleitete Kennzahlen ---------- */
  M.derive = function(doc, groesse_cm){
    var h = isNum(doc && doc.groesse_cm) ? doc.groesse_cm : groesse_cm, out = {ffmi: null, almi: null, whtr: null};
    if(!doc) return out;
    if(isNum(h) && h > 0){
      var m2 = Math.pow(h / 100, 2);
      if(isNum(doc.fettfreie_masse_kg)) out.ffmi = r1(doc.fettfreie_masse_kg / m2);
      if(isNum(doc.appendikulaere_magermasse_kg)) out.almi = r1(doc.appendikulaere_magermasse_kg / m2);
      if(isNum(doc.taille_cm)) out.whtr = Math.round(doc.taille_cm / h * 100) / 100;
    }
    return out;
  };

  M.ratios = function(doc, groesse_cm){
    var out = {whr: null, whtr: null};
    if(!doc) return out;
    var h = isNum(doc.groesse_cm) ? doc.groesse_cm : groesse_cm;
    if(isNum(doc.taille_cm) && isNum(doc.hueften_cm) && doc.hueften_cm > 0) out.whr = Math.round(doc.taille_cm / doc.hueften_cm * 100) / 100;
    if(isNum(doc.taille_cm) && isNum(h) && h > 0) out.whtr = Math.round(doc.taille_cm / h * 100) / 100;
    return out;
  };

  /* ---------- Plan je Art ---------- */
  function plan(inp){
    inp = inp || {};
    var art = String(inp.art || ""), datum = chkDate(inp.datum), p = {art: art, datum: datum, path: null, kind: "", build: null};
    if(ARTEN.indexOf(art) < 0) throw fail("invalid_argument", T("lg.err.art", {x: ARTEN.join(", ")}, "art muss eine von {x} sein."));
    if(art === "gewicht"){
      var kg = numIn(inp.wert, 20, 400, "wert (kg)");
      p.path = "hc_tage/Gewicht__" + datum;
      p.build = function(ex){
        if(ex && ex.quelle !== "manuell") throw fail("geraetewert", T("lg.err.geraet", {d: datum}, "Für {d} gibt es schon einen Gerätewert (Waage oder Uhr). Nichts geschrieben."));
        var f = Object.assign({}, ex && ex.felder, {"Gewicht": one(r1(kg))});
        return {doc: {id: "Gewicht__" + datum, typ: "Gewicht", datum: datum, felder: f, n: 1, prio: 4, datenquelle: "manuell", quelle: "manuell"}, text: r1(kg) + " kg"};
      };
    } else if(art === "vo2max"){
      var v = numIn(inp.wert, 10, 100, "wert (ml/min/kg)"), me = inp.methode ? String(inp.methode).trim().slice(0, 40) : "";
      p.path = "hc_tage/VO2max__" + datum;
      p.build = function(ex){
        if(ex && ex.quelle !== "manuell") throw fail("geraetewert", T("lg.err.geraet", {d: datum}, "Für {d} gibt es schon einen Gerätewert (Waage oder Uhr). Nichts geschrieben."));
        var doc = {id: "VO2max__" + datum, typ: "VO2max", datum: datum, felder: {"VO2max (ml/min/kg)": one(r1(v))}, n: 1, prio: 4, datenquelle: "manuell", quelle: "manuell"};
        if(me) doc.methode = me;
        return {doc: doc, text: r1(v) + " ml/min/kg" + (me ? " (" + me + ")" : "")};
      };
    } else if(art === "blutdruck"){
      var sys = numIn(inp.sys, 60, 260, "sys"), dia = numIn(inp.dia, 30, 160, "dia"), pul = optNum(inp.puls, 25, 250, "puls");
      if(sys <= dia) throw fail("invalid_argument", T("lg.err.sysdia", null, "sys muss größer als dia sein."));
      var zeit = inp.zeit || (p2(new Date().getHours()) + ":" + p2(new Date().getMinutes()));
      if(!isHm(zeit)) throw fail("invalid_argument", T("lg.err.zeit", null, "Die Uhrzeit muss HH:MM sein."));
      var id = datum + "T" + zeit.replace(":", "") + "00";
      p.path = "hc_blutdruck/" + id;
      p.build = function(){
        var t = new Date(+datum.slice(0, 4), +datum.slice(5, 7) - 1, +datum.slice(8, 10), +zeit.slice(0, 2), +zeit.slice(3, 5), 0, 0).getTime();
        return {doc: {id: id, datum: datum, zeit: zeit, t: t, sys: Math.round(sys), dia: Math.round(dia), puls: pul == null ? null : Math.round(pul), quelle: "manuell"},
          text: Math.round(sys) + "/" + Math.round(dia) + (pul != null ? ", " + Math.round(pul) + " bpm" : "")};
      };
    } else if(art === "griffkraft" || art === "fitnesstest"){
      var upd = {};
      if(art === "griffkraft"){
        var l = optNum(inp.links_kg, 1, 150, "links_kg"), r = optNum(inp.rechts_kg, 1, 150, "rechts_kg");
        if(l == null && r == null) throw fail("invalid_argument", T("lg.err.griff", null, "links_kg und/oder rechts_kg angeben."));
        if(l != null) upd.grip_l_kg = l;
        if(r != null) upd.grip_r_kg = r;
      } else {
        var fe = inp.felder && typeof inp.felder === "object" ? inp.felder : {};
        Object.keys(fe).forEach(function(k){
          if(DD_KEYS.indexOf(k) < 0) throw fail("invalid_argument", T("lg.err.feld", {k: k, x: DD_KEYS.join(", ")}, "Unbekanntes Feld {k}. Erlaubt: {x}."));
          if(fe[k] != null && fe[k] !== "") upd[k] = numIn(fe[k], 0, 100000, k);
        });
        if(!Object.keys(upd).length) throw fail("invalid_argument", T("lg.err.leer", null, "Es wurde kein Wert angegeben."));
      }
      p.path = "dd_tests/" + datum;
      p.build = function(ex){
        var doc = Object.assign({}, ex || {}, upd, {datum: datum, erfasst: new Date().toISOString()});
        return {doc: doc, text: Object.keys(upd).map(function(k){ return k + " " + upd[k]; }).join(", ")};
      };
    } else if(art === "groesse"){
      p.kind = "vorschlag";
    } else {
      /* koerperfett, taille, koerperzusammensetzung -> koerper_messungen/<datum> (Merge) */
      var felder = {};
      if(art === "koerperfett") felder.koerperfett_pct = numIn(inp.wert, 2, 70, "wert (%)");
      else if(art === "taille") felder.taille_cm = numIn(inp.wert, 30, 250, "wert (cm)");
      else {
        var f2 = inp.felder && typeof inp.felder === "object" ? inp.felder : {};
        Object.keys(f2).forEach(function(k){
          if(KZ_KEYS.indexOf(k) < 0) throw fail("invalid_argument", T("lg.err.feld", {k: k, x: KZ_KEYS.join(", ")}, "Unbekanntes Feld {k}. Erlaubt: {x}."));
          if(f2[k] == null || f2[k] === "") return;
          if(k === "anbieter"){ felder[k] = String(f2[k]).trim().slice(0, 60); return; }
          if(k === "viszeralfett_einheit"){ if(["g", "cm2", "level"].indexOf(f2[k]) < 0) throw fail("invalid_argument", T("lg.err.einheit", null, "viszeralfett_einheit: g, cm2 oder level.")); felder[k] = f2[k]; }
          else { var rg = kzRange(k); felder[k] = numIn(f2[k], rg[0], rg[1], k); }
        });
        if(!Object.keys(felder).length) throw fail("invalid_argument", T("lg.err.leer", null, "Es wurde kein Wert angegeben."));
      }
      p.path = "koerper_messungen/" + datum;
      p.build = function(ex){
        var doc = Object.assign({}, ex || {}, felder, {datum: datum, t: Date.now()});
        var q = KZ_QUELLEN.indexOf(inp.quelle) >= 0 ? inp.quelle : null;
        if(inp.geraet && KZ_QUELLEN.indexOf(inp.geraet) >= 0) q = inp.geraet;
        /* Ein DEXA-Scan bleibt ein DEXA-Scan: spätere Umfänge oder Coach-Einträge am selben Tag überschreiben quelle dexa nicht (sonst fiele der Scan aus der DEXA-Liste) */
        if(ex && ex.quelle === "dexa") q = "dexa";
        if(q) doc.quelle = q; else if(!doc.quelle) doc.quelle = "manuell";
        if(inp.methode) doc.methode = String(inp.methode).slice(0, 40);
        if(inp.anbieter) doc.anbieter = String(inp.anbieter).trim().slice(0, 60);
        if(inp.notiz) doc.notiz = String(inp.notiz).slice(0, 300);
        return {doc: doc, text: Object.keys(felder).map(function(k){ return k + " " + felder[k]; }).join(", ")};
      };
    }
    return p;
  }

  M.UMFANG_KEYS = UMFANG_KEYS.slice();
  M.DEXA_REG_KEYS = DEXA_REG_KEYS.slice();
  /* Alle Schlüssel eines DEXA-Scans (Abschnitte Gesamt, Regional, Knochen des Moduls km) plus Zusatzfelder; Umfänge bleiben außen vor */
  var DEXA_ALL_KEYS = ["koerperfett_pct", "fettmasse_kg", "fettfreie_masse_kg", "appendikulaere_magermasse_kg", "gewicht_kg"].concat(DEXA_REG_KEYS,
    ["knochenmasse_kg", "bmd_gcm2", "t_score", "z_score", "viszeralfett_wert", "viszeralfett_einheit", "anbieter", "notiz", "methode"]);
  M.DEXA_ALL_KEYS = DEXA_ALL_KEYS.slice();
  M.range = function(k){ return kzRange(k).slice(); };
  /* Körperumfänge aus Text lesen (Arboleaf-App, Notiz, abgeschriebener Screenshot): „Hals 36,2cm“, „Linker Arm\n35,8cm“, „Rechter Obers… 57,3 cm“, „Left thigh 21.6 in“.
     Linker/Rechter Arm ist bei Arboleaf der Oberarm. Paarmaße ohne Seite werden übersprungen. Zoll werden in cm umgerechnet. Werte außerhalb 10–250 cm fallen weg; der erste Treffer je Feld gilt.
     -> {felder: {schluessel: cm}, n, zoll}. Schreibt nichts: der Aufrufer zeigt die Werte im Formular zur Prüfung. */
  var UM_PART = [
    ["unterarm", /^(unterarm|forearm)/], ["oberarm", /^(oberarm|upper ?arm|bizeps|biceps|arm)/], ["oberschenkel", /^(oberschenkel|obers|thigh)/],
    ["wade", /^(wade|waden|calf|calves)/], ["hals", /^(hals|neck)/], ["schulter", /^(schulter|shoulder)/], ["brust", /^(brust|chest)/],
    ["taille", /^(taille|waist)/], ["bauch", /^(bauch|abdomen|belly)/], ["hueften", /^(h(ü|ue|u)ft|hip)/]
  ];
  var UM_GAP = /(hals|neck|schulter|shoulder|brust|chest|taille|waist|bauch|belly|abdomen|h(ü|ue)ft|hip|arm|obers|thigh|wade|calf)/;
  var UM_PAIR = {oberarm: 1, unterarm: 1, oberschenkel: 1, wade: 1};
  M.parseUmfaenge = function(text){
    var out = {felder: {}, n: 0, zoll: false};
    var s = String(text == null ? "" : text).slice(0, 20000).toLowerCase().replace(/…|\.{2,}/g, " ").replace(/\r/g, "");
    var re = /(?<![a-zäöüß])(?:(linke[rnms]?|links|left|rechte[rnms]?|rechts|right)\s+)?((?:unterarm|forearm|oberarm|upper ?arm|bizeps|biceps|arm|oberschenkel|obers[a-zäöüß]*|thigh|waden?|calf|calves|hals|neck|schultern?|shoulders?|brust|chest|taille|waist|bauch|abdomen|belly|h(?:ü|ue|u)ften?|hips?))(?![a-zäöüß])(?:\s*\(?\s*(links|rechts|left|right|l|r)\b\)?)?([^\d\n]{0,24}\n?[^\d\n]{0,12}?)(\d{1,3}(?:[.,]\d{1,2})?)\s*(cm|in\b|inch|zoll|")?/g;
    var m, guard = 0, amb = false;
    while((m = re.exec(s)) && guard++ < 200){
      var word = m[2], part = null;
      for(var i = 0; i < UM_PART.length; i++){ if(UM_PART[i][1].test(word)){ part = UM_PART[i][0]; break; } }
      if(!part) continue;
      /* zwischen Name und Zahl steht ein anderer Name (Spalten-Layout „Hals Schulter / 36,2 110,7“): Zuordnung unsicher, beide überspringen statt falsch zuzuordnen */
      if(UM_GAP.test(m[4])){ re.lastIndex = m.index + m[0].indexOf(m[4]); amb = true; continue; }
      if(amb){ amb = false; continue; }
      var sideRaw = m[1] || m[3] || "", side = /^(link|left|l$)/.test(sideRaw) ? "l" : /^(recht|right|r$)/.test(sideRaw) ? "r" : "";
      var key;
      if(UM_PAIR[part]){ if(!side) continue; key = part + "_" + side + "_cm"; }
      else key = part + "_cm";
      var v = parseFloat(m[5].replace(",", "."));
      if(!isFinite(v)) continue;
      var unit = m[6] || "";
      if(unit && unit !== "cm"){ v = Math.round(v * 2.54 * 10) / 10; out.zoll = true; }
      var r = kzRange(key);
      if(v < r[0] || v > r[1]) continue;
      if(out.felder[key] == null){ out.felder[key] = v; out.n++; }
    }
    return out;
  };
  M.paths = function(inp){ var p = plan(inp); return p.path ? [p.path] : []; };
  M.save = async function(inp){
    var p = plan(inp);
    if(p.kind === "vorschlag") throw fail("vorschlag_noetig", T("lg.err.groesse", null, "Die Körpergröße ist Teil der Konfiguration und läuft über einen Vorschlag (set_config, profile.groesse_cm)."));
    var d = await db(); if(!d) throw fail("db", "Datenbank nicht verfügbar");
    var s = await d.doc(p.path).get(), ex = s && s.exists ? s.data() : null, b = p.build(ex);
    await d.doc(p.path).set(clone(b.doc));
    try{ BL.emit("messung", {art: p.art, datum: p.datum, pfad: p.path}); }catch(e){}
    try{ if(BL.snapshot && BL.snapshot.schedule) BL.snapshot.schedule("messung"); }catch(e){}
    return {pfad: p.path, pfade: [p.path], doc: b.doc, text: b.text};
  };

  /* Löschen: Schlüssel aus dem Tagesdokument entfernen; ohne Messwert-Rest verschwindet das Dokument */
  M.remove = async function(inp){
    inp = inp || {};
    var datum = String(inp.datum || "");
    if(!isYmd(datum)) throw fail("invalid_argument", T("lg.err.datum", null, "Das Datum muss JJJJ-MM-TT sein."));
    var path = "koerper_messungen/" + datum;
    var d = await db(); if(!d) throw fail("db", "Datenbank nicht verfügbar");
    var s = await d.doc(path).get(), ex = s && s.exists ? s.data() : null;
    if(!ex) return {pfad: path, geloescht: false, doc: null};
    var dexa = !!inp.dexa;
    var keys = dexa ? DEXA_ALL_KEYS : (Array.isArray(inp.keys) ? inp.keys : []).filter(function(k){ return KZ_KEYS.indexOf(k) >= 0; });
    var doc = clone(ex);
    keys.forEach(function(k){ delete doc[k]; });
    if(dexa) delete doc.quelle;
    var rest = KZ_KEYS.some(function(k){ return k !== "anbieter" && isNum(doc[k]); });
    var gone = !rest;
    if(gone) await d.doc(path).delete();
    else{
      if(dexa) doc.quelle = "manuell";
      else if(doc.quelle === "dexa" && !DEXA_ALL_KEYS.some(function(k){ return isNum(doc[k]); })) doc.quelle = "manuell";
      doc.t = Date.now();
      await d.doc(path).set(doc);
    }
    try{ BL.emit("messung", {art: "loeschen", datum: datum, pfad: path}); }catch(e){}
    try{ if(BL.snapshot && BL.snapshot.schedule) BL.snapshot.schedule("messung"); }catch(e){}
    return {pfad: path, geloescht: gone, doc: gone ? null : doc};
  };

  /* ---------- letzte Werte ---------- */
  function newest(list, pick){
    var best = null; list.forEach(function(r){ var d = r.datum || r.id; if(isYmd(d) && pick(r) && (!best || d > best.datum)) best = {datum: d, r: r}; });
    return best;
  }
  M.latest = async function(d, opts){
    d = d || await db(); opts = opts || {};
    var today = opts.today || ymd(), prof = M.profile(today);
    var res = await Promise.all([d.collection("hc_tage").where("typ", "==", "VO2max").get().then(rowsOf).catch(function(){ return []; }),
      d.collection("dd_tests").get().then(rowsOf).catch(function(){ return []; }), d.collection("koerper_messungen").get().then(rowsOf).catch(function(){ return []; }),
      d.collection("hc_glukose").get().then(rowsOf).catch(function(){ return []; }), d.collection("hc_tage").where("typ", "==", "Größe").get().then(rowsOf).catch(function(){ return []; })]);
    var out = {vo2max: null, griff: null, koerper: null, glukose: null, groesse_cm: prof.groesse_cm};
    var v = newest(res[0], function(r){ return r.felder && r.felder["VO2max (ml/min/kg)"] && isNum(r.felder["VO2max (ml/min/kg)"].avg); });
    if(v){
      var w = v.r.felder["VO2max (ml/min/kg)"].avg, pz = BL.vo2 ? BL.vo2.perzentil(w, M.profile(v.datum).alter, prof.geschlecht) : null;
      out.vo2max = {wert: r1(w), datum: v.datum, methode: v.r.methode || "", quelle: v.r.quelle || "", perzentil: pz ? {p: pz.p, grenze: pz.grenze, gruppe: pz.gruppe, quelle: pz.quelle} : null};
    }
    var g = newest(res[1], function(r){ return isNum(r.grip_l_kg) || isNum(r.grip_r_kg); });
    if(g) out.griff = {datum: g.datum, links: isNum(g.r.grip_l_kg) ? g.r.grip_l_kg : null, rechts: isNum(g.r.grip_r_kg) ? g.r.grip_r_kg : null};
    var h = newest(res[4], function(r){ return r.felder && r.felder["Größe (cm)"] && isNum(r.felder["Größe (cm)"].avg); });
    if(out.groesse_cm == null && h) out.groesse_cm = h.r.felder["Größe (cm)"].avg;
    var k = newest(res[2], function(r){ return isNum(r.koerperfett_pct) || isNum(r.fettfreie_masse_kg) || isNum(r.taille_cm) || isNum(r.gewicht_kg); });
    if(k){
      var dv = M.derive(k.r, out.groesse_cm), rt = M.ratios(k.r, out.groesse_cm);
      out.koerper = {datum: k.datum, koerperfett_pct: isNum(k.r.koerperfett_pct) ? k.r.koerperfett_pct : null, ffmi: dv.ffmi, almi: dv.almi, whtr: dv.whtr, taille_cm: isNum(k.r.taille_cm) ? k.r.taille_cm : null,
        gewicht_kg: isNum(k.r.gewicht_kg) ? k.r.gewicht_kg : null, quelle: k.r.quelle || ""};
      if(isNum(k.r.hueften_cm)){ out.koerper.hueften_cm = k.r.hueften_cm; if(rt.whr != null) out.koerper.whr = rt.whr; }   /* kleine Zusatzwerte für den Snapshot (Besitzer W-OV liest sie dort) */
    }
    var gl = res[3].filter(function(r){ return r.kennzahlen && isNum(r.kennzahlen.mittel); }).sort(function(a, b){ return (a.datum || a.id) < (b.datum || b.id) ? 1 : -1; });
    if(gl.length){
      var last = gl.slice(0, 14), avg = function(f){ var a = last.map(function(x){ return x.kennzahlen[f]; }).filter(isNum); return a.length ? r1(a.reduce(function(s, x){ return s + x; }, 0) / a.length) : null; };
      out.glukose = {datum: gl[0].datum || gl[0].id, tage: last.length, mittel: avg("mittel"), sd: avg("sd"), cv: avg("cv"), tir_70_180: avg("tir_70_180"), tir_70_140: avg("tir_70_140"), gmi: last.length >= 7 ? avg("gmi") : null};
    }
    return out;
  };
  M.snapshotBlock = async function(d, ctx){
    var x = await M.latest(d, {today: ctx && ctx.today});
    if(!x.vo2max && !x.griff && !x.koerper && !x.glukose) return null;
    return {stand: (ctx && ctx.today) || ymd(), vo2max: x.vo2max, griff: x.griff, koerper: x.koerper, glukose: x.glukose};
  };

  /* ===================================================================
     Baseline-Check (F9): Schritte und Stand in config/baselinecheck
       {gestartet: 'JJJJ-MM-TT'|null, schritte: {profil|blut|fitness|koerper|training: {status: 'offen'|'geplant'|'erledigt', datum?}},
        intervalle: {blut_monate: 6, fitness_monate: 3, koerper_monate: 3}}
     BL.baselinecheck.STEPS / STATUS / INTERVALLE      Konstanten
     normalize(doc) -> Doc               ergänzt Standardwerte, verwirft Ungültiges
     progress(doc) -> {done, total, next}   done = Schritte mit Status 'erledigt'; next = erster offener Schritt (oder null)
     load() -> Promise<Doc>              gespeicherter Stand; 'erledigt' wird zusätzlich aus vorhandenen Daten abgeleitet (Feld abgeleitet: true), ohne zu speichern
     save(patch) / setStep(key, status, {datum}) / start()   schreiben, melden das Ereignis 'baselinecheck'
     due(doc, heute?) -> {blut|fitness|koerper: {datum, faellig}}   nächste Messung = letztes Datum + Intervall
     addMonths(ymd, n) -> ymd
     remind(key, {datum?}) -> Promise<{ok, doc?, plan?, faellig?, grund?}>   legt die Erinnerung (BL.notify, Typ bluttest) an; nur für 'blut'
     =================================================================== */
  var BC = BL.baselinecheck = {};
  BC.STEPS = ["profil", "blut", "fitness", "koerper", "training"];
  BC.STATUS = ["offen", "geplant", "erledigt"];
  BC.INTERVALLE = {blut_monate: 6, fitness_monate: 3, koerper_monate: 3};
  var BC_ID = "baselinecheck_blut";
  BC.addMonths = function(s, n){
    var y = +s.slice(0, 4), m = +s.slice(5, 7) - 1 + n, d = +s.slice(8, 10);
    var last = new Date(y, m + 1, 0, 12).getDate();   /* kürzere Monate: auf den letzten Tag begrenzen */
    return ymd(new Date(y, m, Math.min(d, last), 12));
  };
  BC.normalize = function(doc){
    doc = doc && typeof doc === "object" ? doc : {};
    var out = {gestartet: isYmd(doc.gestartet) ? doc.gestartet : null, schritte: {}, intervalle: {}};
    BC.STEPS.forEach(function(k){
      var s0 = doc.schritte && doc.schritte[k] || {}, o = {status: BC.STATUS.indexOf(s0.status) >= 0 ? s0.status : "offen"};
      if(isYmd(s0.datum)) o.datum = s0.datum;
      if(s0.abgeleitet === true) o.abgeleitet = true;
      out.schritte[k] = o;
    });
    Object.keys(BC.INTERVALLE).forEach(function(k){
      var v = Math.round(Number(doc.intervalle && doc.intervalle[k]));
      out.intervalle[k] = v >= 1 && v <= 60 ? v : BC.INTERVALLE[k];
    });
    return out;
  };
  BC.progress = function(doc){
    var n = BC.normalize(doc), done = 0, next = null;
    BC.STEPS.forEach(function(k){ if(n.schritte[k].status === "erledigt") done++; else if(!next) next = k; });
    return {done: done, total: BC.STEPS.length, next: next};
  };
  BC.due = function(doc, heute){
    var n = BC.normalize(doc), t = isYmd(heute) ? heute : ymd(), out = {};
    ["blut", "fitness", "koerper"].forEach(function(k){
      var s0 = n.schritte[k], dt = s0.status === "erledigt" && s0.datum ? BC.addMonths(s0.datum, n.intervalle[k + "_monate"]) : null;
      out[k] = {datum: dt, faellig: !!dt && dt <= t};
    });
    return out;
  };
  /* Aus vorhandenen Daten: welche Schritte sind schon erledigt (mit Datum der letzten Messung, wo es eines gibt) */
  async function newestDatum(d, coll, field, filter){
    var rows = [];
    try{ var q = d.collection(coll); if(filter) q = q.where(filter[0], "==", filter[1]); rows = rowsOf(await q.orderBy(field, "desc").limit(1).get()); }
    catch(e){ try{ var q2 = d.collection(coll); if(filter) q2 = q2.where(filter[0], "==", filter[1]); rows = rowsOf(await q2.get()); }catch(e2){ rows = []; } }
    var best = null;
    rows.forEach(function(r){ var v = r[field] || r.datum || r.id; if(typeof v === "string" && isYmd(v.slice(0, 10)) && (!best || v.slice(0, 10) > best)) best = v.slice(0, 10); });
    return {vorhanden: rows.length > 0, datum: best};
  }
  BC.derive = async function(d){
    d = d || await db(); var out = {};
    if(!d) return out;
    var pf = M.profile();
    if(pf.alter != null && pf.geschlecht && isNum(pf.groesse_cm)) out.profil = {};
    var res = await Promise.all([newestDatum(d, "werte", "datum"), d.collection("dd_tests").get().then(rowsOf).catch(function(){ return []; }),
      newestDatum(d, "hc_tage", "datum", ["typ", "VO2max"]), newestDatum(d, "koerper_messungen", "datum"), newestDatum(d, "hc_tage", "datum", ["typ", "Gewicht"]), newestDatum(d, "sessions", "date")]);
    if(res[0].vorhanden) out.blut = res[0].datum ? {datum: res[0].datum} : {};
    var FK = ["pushups", "sitrise", "sitreach_cm", "oneleg_l", "oneleg_r", "reaction_ms", "grip_l_kg", "grip_r_kg"], fd = null;
    res[1].forEach(function(r){ if(FK.some(function(k){ return isNum(r[k]); })){ var v = r.datum || r.id; if(isYmd(v) && (!fd || v > fd)) fd = v; else if(!fd) fd = ""; } });
    if(res[2].vorhanden && res[2].datum && (!fd || res[2].datum > fd)) fd = res[2].datum;
    if(fd !== null) out.fitness = fd ? {datum: fd} : {};
    var kd = [res[3], res[4]].map(function(x){ return x.datum; }).filter(Boolean).sort().pop();
    if(res[3].vorhanden || res[4].vorhanden) out.koerper = kd ? {datum: kd} : {};
    if(res[5].vorhanden) out.training = res[5].datum ? {datum: res[5].datum} : {};
    return out;
  };
  async function bcRead(d){
    var s0 = null;
    try{ var x = await d.doc("config/baselinecheck").get(); s0 = x && x.exists ? x.data() : null; }catch(e){}
    return BC.normalize(s0);
  }
  BC.load = async function(){
    var d = await db(); if(!d) return BC.normalize(null);
    var st = await bcRead(d), dv = {};
    try{ dv = await BC.derive(d); }catch(e){ dv = {}; }
    BC.STEPS.forEach(function(k){
      var s0 = st.schritte[k], x = dv[k];
      if(!x) return;
      if(s0.status !== "erledigt") st.schritte[k] = x.datum ? {status: "erledigt", datum: x.datum, abgeleitet: true} : {status: "erledigt", abgeleitet: true};
      else if(!s0.datum && x.datum) s0.datum = x.datum;
    });
    return st;
  };
  BC.save = async function(patch){
    var d = await db(); if(!d) throw new Error(T("bc.err.speicher", null, "Die Datenbank ist nicht verfügbar."));
    var cur = await bcRead(d), n = Object.assign({}, cur, patch || {});
    if(patch && patch.schritte) n.schritte = Object.assign({}, cur.schritte, patch.schritte);
    if(patch && patch.intervalle) n.intervalle = Object.assign({}, cur.intervalle, patch.intervalle);
    n = BC.normalize(n);
    await d.doc("config/baselinecheck").set(n);
    try{ BL.emit("baselinecheck", {}); }catch(e){}
    return n;
  };
  BC.setStep = async function(key, status, o){
    if(BC.STEPS.indexOf(key) < 0) throw new Error("Schritt unbekannt: " + key);
    if(BC.STATUS.indexOf(status) < 0) throw new Error("Status unbekannt: " + status);
    o = o || {};
    var step = {status: status}, dt = o.datum != null ? o.datum : (status === "erledigt" ? ymd() : null);
    if(dt != null){ if(!isYmd(dt)) throw new Error(T("lg.err.datum", null, "Das Datum muss JJJJ-MM-TT sein.")); step.datum = dt; }
    var sp = {}; sp[key] = step;
    var d = await db(), cur = d ? await bcRead(d) : null;
    return BC.save({schritte: sp, gestartet: cur && cur.gestartet || ymd()});
  };
  BC.start = async function(){
    var d = await db(); if(!d) return null;
    var cur = await bcRead(d);
    return cur.gestartet ? cur : BC.save({gestartet: ymd()});
  };
  /* Erinnerung "Bluttest in n Monaten": Dokument erinnerungen/baselinecheck_blut (Typ bluttest). Die Planung von BL.notify richtet sich bei diesem Typ nach den
     Blutwerten (letzter Wert + Planungsintervall der Kategorie); ohne Werte bleibt das Dokument bestehen und wird geplant, sobald Werte da sind. */
  BC.remind = async function(key, o){
    o = o || {};
    if(key !== "blut") return {ok: false, grund: "nur_blut"};
    if(!BL.notify || !BL.notify.save) return {ok: false, grund: "nicht_verfuegbar"};
    var cur = await BC.load(), n = cur.intervalle.blut_monate, basis = isYmd(o.datum) ? o.datum : (cur.schritte.blut.datum || ymd());
    var faellig = BC.addMonths(basis, n);
    var r = await BL.notify.save({id: BC_ID, typ: "bluttest", titel: T("bc.erinnerung.titel", {n: n}, "Bluttest in {n} Monaten"), text: T("bc.erinnerung.text", null, "Zeit für den nächsten Bluttest."),
      zeit: "09:00", ziel: "baselinecheck", faellig: faellig, aktiv: true, quelle: "baselinecheck"}, {fragen: true});
    return {ok: true, doc: r && r.doc, plan: r && r.plan, faellig: faellig};
  };
  BC.reminder = async function(){
    if(!BL.notify || !BL.notify.list) return null;
    try{ return (await BL.notify.list()).filter(function(x){ return x.id === BC_ID; })[0] || null; }catch(e){ return null; }
  };

  /* ===================================================================
     Registrierungen: Bereiche und Einstiege
     =================================================================== */
  var AREAS = [["rp", "report", "report.nav", "Arzt-Report"], ["ex", "experimente", "exp.nav", "Experimente"], ["lg", "longevity", "lg.nav", "Longevity"], ["bc", "baselinecheck", "bc.nav", "Baseline-Check"], ["km", "koerpermasse", "km.row", "Körpermaße & DEXA", "koerper"]];
  function regAreas(translated){
    AREAS.forEach(function(a){ try{ BL.nav.register({pane: a[0], token: a[1], tab: "profil", title: translated ? T(a[2], null, a[3]) : a[3], hub: a[4] || undefined}); }catch(e){ console.error("Bereich " + a[1] + ":", e); } });
  }
  regAreas(false);
  if(BL.i18n && BL.i18n.whenReady) BL.i18n.whenReady(function(){ regAreas(true); });

  /* Zustand für die Untertitel der Zeilen (Profil, Heute) */
  var S = {reports: [], exps: [], bc: null, snap: null, km: null, ready: false}, timer = null;
  /* Datum der letzten Körpermaß- oder DEXA-Erfassung (Untertitel der Zeile in Profil & Mehr) */
  function kmLast(){
    return db().then(function(d){ return d ? d.collection("koerper_messungen").get() : null; }).then(function(snap){
      var best = null;
      rowsOf(snap).forEach(function(r){
        var dt = r.datum || r.id;
        if(!isYmd(dt) || (best && dt <= best)) return;
        if(UMFANG_KEYS.concat(DEXA_REG_KEYS).some(function(k){ return isNum(r[k]); }) || r.quelle === "dexa") best = dt;
      });
      return best;
    }).catch(function(){ return null; });
  }
  function refresh(){
    return Promise.all([BL.report.list().catch(function(){ return []; }), BL.experiments.list().catch(function(){ return []; }),
      BC.load().catch(function(){ return null; }), kmLast()]).then(function(r){
      S.reports = r[0]; S.exps = r[1]; S.bc = r[2]; S.km = r[3]; S.ready = true;
      try{ BL.emit("ext:profil:rows", null); BL.emit("ext:heute:rows", null); BL.emit("ext:heute:doors", null); }catch(e){}
    });
  }
  function later(){ clearTimeout(timer); timer = setTimeout(refresh, 80); }
  BL.on("app:ready", function(){ refresh(); });
  ["report", "experiment", "messung", "baselinecheck", "import", "data:imported"].forEach(function(ev){ BL.on(ev, later); });
  BL.on("view", function(tok){ if(tok === "profil" || tok === "uebersicht") later(); });

  function bcProgress(){ return BC.progress(S.bc); }

  BL.ui.ext.add("profil:rows", {id: "report", bereich: "health", order: 58, icon: "report", label: function(){ return T("report.ext.profil", null, "Arzt-Report"); },
    sub: function(){ var l = S.reports[0]; return l ? T("report.ext.profil.zuletzt", {datum: fdat(l.bis)}, "zuletzt {datum}") : T("report.ext.profil.keiner", null, "noch keiner erstellt"); }, goto: "report"});
  BL.ui.ext.add("profil:rows", {id: "experimente", order: 56, icon: "experimente", label: function(){ return T("exp.nav", null, "Experimente"); },
    sub: function(){ var run = S.exps.filter(function(x){ return BL.experiments.status(x) === "laeuft"; }).length; return run ? T("exp.row.laeuft", {n: run}, "{n} laufen") : T("exp.row.keine", null, "Selbstversuche und Zusammenhänge"); }, goto: "experimente"});
  BL.ui.ext.add("profil:rows", {id: "longevity", bereich: "health", order: 54, icon: "longevity", label: function(){ return T("lg.nav", null, "Longevity"); }, sub: function(){ return T("lg.row.sub", null, "VO2max, Griffkraft, Körperzusammensetzung, Glukose"); }, goto: "longevity"});
  BL.ui.ext.add("profil:rows", {id: "koerpermasse", bereich: "health", order: 68, icon: "koerper", label: function(){ return T("km.row", null, "Körpermaße & DEXA"); },
    sub: function(){ return S.km ? T("km.row.zuletzt", {datum: fdat(S.km)}, "zuletzt {datum}") : T("km.row.keine", null, "Umfänge und DEXA-Scans"); }, goto: "koerpermasse"});
  /* 1.9: eine Zeile „Baseline-Check & Einrichtung“ (die Einrichtung bleibt über Banner, Suche und Token erreichbar; 94-onboarding.js zieht seine Zeile zurück, solange dieser Bereich registriert ist) */
  BL.ui.ext.add("profil:rows", {id: "baselinecheck", bereich: "health", order: 60, icon: "check", label: function(){ return T("mehr.row.beide", null, "Baseline-Check & Einrichtung"); },
    sub: function(){
      var p = bcProgress(), o = null; try{ o = BL.onboarding && BL.onboarding.summary ? BL.onboarding.summary() : null; }catch(e){}
      if(!o) return T("bc.row.sub", {done: p.done, total: p.total}, "{done} von {total} Schritten");
      if(o.fertig) return T("mehr.row.beide.fertig", {a: p.done, b: p.total}, "Check {a} von {b} · Einrichtung abgeschlossen");
      return T("mehr.row.beide.sub", {a: p.done, b: p.total, c: o.done, d: o.total}, "Check {a} von {b} · Einrichtung {c} von {d}");
    }, goto: "baselinecheck"});

  /* Heute: Tür Longevity (Abschnitt "longevity" der Heute-Ansicht) mit der letzten VO2max.
     Die Tür erscheint erst, wenn der Snapshot einen Longevity-Block hat (mindestens eine Messung); eine leere Tür kostete eine ganze Kachelzeile
     und sprengte die Seitenhöhe der Heute-Ansicht (Abnahme R1: höchstens 2.000 px). Den Einstieg ohne Daten bietet "Profil & Mehr". */
  BL.ui.ext.add("heute:doors", {id: "longevity", bereich: "health", order: 70, sec: "longevity", goto: "longevity", label: function(){ return T("lg.door", null, "Longevity"); },
    when: function(ctx){ return !!(ctx && ctx.snapshot && ctx.snapshot.longevity); },
    value: function(ctx){ var l = ctx && ctx.snapshot && ctx.snapshot.longevity; return l && l.vo2max ? String(l.vo2max.wert).replace(".", ",") : "–"; },
    sub: function(ctx){ var l = ctx && ctx.snapshot && ctx.snapshot.longevity; return l && l.vo2max ? T("lg.door.vo2", null, "VO2max ml/min/kg") : T("lg.door.leer", null, "Noch keine Messung"); }});
  /* Heute: bei leerer Datenbank der Einstieg in den Baseline-Check, aber erst nach der Einrichtung (BL.onboarding.pending(): Einrichtung läuft noch; vorher zeigt der Banner den Weg) */
  BL.ui.ext.add("heute:rows", {id: "baselinecheck", bereich: "health", order: 20, when: function(ctx){ return !!(ctx && ctx.snapshot && ctx.snapshot.leer === true) && !(BL.onboarding && BL.onboarding.pending && BL.onboarding.pending()) && !(S.bc && S.bc.gestartet && bcProgress().done >= bcProgress().total); },
    html: function(){
      var p = bcProgress();
      return '<button class="row" type="button" data-ext-tap><span class="row-ic">' + BL.ui.icon("check") + '</span><span class="row-t"><b>' + BL.ui.esc(T("bc.heute", null, "Baseline-Check fortsetzen")) + "</b><small>" +
        BL.ui.esc(T("bc.row.sub", {done: p.done, total: p.total}, "{done} von {total} Schritten")) + '</small></span><i class="chev" aria-hidden="true"></i></button>';
    }, onTap: function(){ BL.nav.go("baselinecheck"); }});
  /* Körper: "+" -> Messwert eintragen */
  BL.ui.ext.add("koerper:plus", {id: "messwert", bereich: "health", order: 50, icon: "longevity", label: function(){ return T("lg.plus", null, "Messwert eintragen"); }, onTap: function(){ BL.nav.go("longevity", {sub: "messen"}); }});
  /* Körper: "+" -> Körpermaße eintragen (öffnet das Formular im Bereich Körpermaße & DEXA) */
  BL.ui.ext.add("koerper:plus", {id: "koerpermasse", bereich: "health", order: 52, icon: "koerper", label: function(){ return T("km.plus", null, "Körpermaße eintragen"); }, onTap: function(){ BL.nav.go("koerper", {sub: "masse", add: "masse"}); }});
  /* Blutwerte: Overflow -> Arzt-Report; Marker-Detail: Zeit seit der letzten Injektion je Abnahme */
  BL.ui.ext.add("blutwerte:overflow", {id: "report", bereich: "health", order: 60, icon: "report", label: function(){ return T("report.ext.blut", null, "Arzt-Report erstellen"); }, onTap: function(){ BL.nav.go("report", {abschnitte: ["blutwerte", "medikation", "injektionen", "fragen"]}); }});
  BL.ui.ext.add("blutwerte:detail", {id: "injektionsbezug", bereich: "health", order: 40, html: async function(ctx){
    if(!BL.injections || !BL.injections.sinceLast || !ctx || !ctx.werte || !ctx.werte.length) return "";
    var ws = ctx.werte.slice().sort(function(a, b){ return a.datum < b.datum ? 1 : -1; }).slice(0, 6), rows = [];
    for(var i = 0; i < ws.length; i++){
      var r = null; try{ r = await BL.injections.sinceLast(ws[i].datum); }catch(e){}
      if(r) rows.push('<tr><td>' + BL.ui.esc(ws[i].datum.split("-").reverse().join(".")) + "</td><td>" + BL.ui.esc(BL.injections.lageText(r)) + "</td></tr>");
    }
    if(!rows.length) return "";
    return '<h3 style="margin:12px 0 4px">' + BL.ui.esc(T("lg.detail.titel", null, "Zeit seit der letzten Injektion")) + "</h3><table><tbody>" + rows.join("") + '</tbody></table><p class="meta">' +
      BL.ui.esc(T("lg.detail.erkl", null, "Einteilung der App nach deinem eingestellten Abstand, keine medizinische Bewertung.")) + "</p>";
  }});
  /* Coach: Chip */
  BL.ui.ext.add("coach:chips", {id: "report", bereich: "health", order: 60, label: function(){ return T("report.ext.chip", null, "Arzt-Report vorbereiten"); }, prompt: function(){ return T("report.ext.chip.prompt", null, "Bereite einen Arzt-Report über die letzten 6 Monate vor."); }});
})();
