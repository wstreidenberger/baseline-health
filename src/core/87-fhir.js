/* ===================================================================
   BL.fhir – FHIR-R4-Export (PLAN-STUFE2 F10). Besitzer: C5.

   bundle({von, bis, stammdaten, lang}) -> Promise<Bundle>   Bundle vom Typ collection, liest nur lokale Daten
        von, bis    JJJJ-MM-TT, begrenzen die zeitbezogenen Daten (Standard: alles bis heute); die Medikationsliste ist nicht zeitgebunden
        stammdaten  true: Patient mit Name, Geburtsdatum, Geschlecht aus dem Profil; sonst gibt es keine Patient-Ressource und keine Angabe zur Person
        lang        Sprache der Beschriftungen (Standard: App-Sprache); die Codes sind unabhängig davon
   summary(bundle) -> {gesamt, je: {<resourceType>: n}, beobachtungen: {vital, labor, aktivitaet, ...}}   Zählung (für Anzeige und Tests)
   share({von, bis, stammdaten}) -> Promise   speichert baseline-fhir-<datum>.json über BL.files.saveText

   Inhalt: Observation je Tageswert (Gesundheitsdaten), Blutdruck (Panel mit Komponenten), Schlaf-Nacht, Glukose-Tagesmittel, Körpermessung, Fitnesstest und
   Laborwert (mit Referenzbereich), MedicationStatement je Eintrag der Medikations-/Supplementliste, MedicationAdministration je Injektion.
   Codes nur aus src/data/fhir-codes.js (LOINC aus dem Plan, sonst lokale Codes mit Text). Die Ressourcen beschreiben nur und deuten nichts (keine Interpretation).
   Befinden bleibt draußen (kein Standardcode). IDs sind deterministisch (urn:uuid aus Profil, Art und Dokument-ID): derselbe Bestand ergibt dieselben IDs.
   =================================================================== */
(function(){
  "use strict";
  var F = BL.fhir = {};

  /* ---------- Hilfen ---------- */
  function p2(n){ return (n < 10 ? "0" : "") + n; }
  function ymd(d){ d = d || new Date(); return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()); }
  function isYmd(s){ return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s); }
  function isNum(x){ return typeof x === "number" && isFinite(x); }
  function rowsOf(snap){ return (snap && snap.docs ? snap.docs : []).filter(function(d){ return d.exists !== false; }).map(function(d){ return Object.assign({id: d.id}, d.data()); }); }
  function db(){ return BL.store(""); }
  async function allDocs(d, coll){ try{ return rowsOf(await d.collection(coll).get()); }catch(e){ return []; } }
  async function between(d, coll, field, von, bis){
    var list;
    try{ list = rowsOf(await d.collection(coll).where(field, ">=", von).get()); }
    catch(e){ list = await allDocs(d, coll); }
    return list.filter(function(r){ var v = String(r[field] || ""); return v >= von && v <= bis; });
  }
  function cfgProfile(){ try{ var c = BL.config && BL.config.get ? BL.config.get() : null; return (c && c.profile) || {}; }catch(e){ return {}; } }
  function appLang(){ try{ return BL.i18n && BL.i18n.lang ? BL.i18n.lang() : "de"; }catch(e){ return "de"; } }
  function codes(){ return (BL.data && BL.data.fhirCodes) || {SYSTEM: {}, LOINC: {}, UNIT: {}, UCUM_MARKER: {}}; }

  /* Lokale Zeit mit Verschiebung, z. B. 2026-10-31T07:30:00+01:00 */
  function isoLocal(ms){
    var d = new Date(ms), off = -d.getTimezoneOffset(), a = Math.abs(off);
    return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()) + "T" + p2(d.getHours()) + ":" + p2(d.getMinutes()) + ":" + p2(d.getSeconds()) +
      (off >= 0 ? "+" : "-") + p2(Math.floor(a / 60)) + ":" + p2(a % 60);
  }
  /* Deterministische UUID (Form 8-4-4-4-12) aus einem Text: 128-Bit-Hash (cyrb128), Version- und Variantenbits gesetzt */
  function hash4(s){
    var h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762, i, k;
    for(i = 0; i < s.length; i++){
      k = s.charCodeAt(i);
      h1 = h2 ^ Math.imul(h1 ^ k, 597399067); h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
      h3 = h4 ^ Math.imul(h3 ^ k, 951274213); h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
    }
    h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067); h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
    h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213); h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
    return [(h1 ^ h2 ^ h3 ^ h4) >>> 0, (h2 ^ h1) >>> 0, (h3 ^ h1) >>> 0, (h4 ^ h1) >>> 0];
  }
  function uuid(seed){
    var hex = hash4(seed).map(function(x){ return ("00000000" + x.toString(16)).slice(-8); }).join("");
    return hex.slice(0, 8) + "-" + hex.slice(8, 12) + "-4" + hex.slice(13, 16) + "-" + "89ab".charAt(parseInt(hex.charAt(16), 16) & 3) + hex.slice(17, 20) + "-" + hex.slice(20, 32);
  }
  /* entfernt undefined, null, NaN und leere Felder rekursiv: das Bundle enthält nie "undefined" */
  function clean(o){
    if(Array.isArray(o)){ var a = o.map(clean).filter(function(x){ return x !== undefined; }); return a.length ? a : undefined; }
    if(o && typeof o === "object"){
      var out = {}, n = 0;
      Object.keys(o).forEach(function(k){ var v = clean(o[k]); if(v !== undefined){ out[k] = v; n++; } });
      return n ? out : undefined;
    }
    if(o === null || o === undefined) return undefined;
    if(typeof o === "number" && !isFinite(o)) return undefined;
    if(typeof o === "string" && o === "") return undefined;
    return o;
  }

  /* ---------- Tabellen: welches Feld wird zu welcher Observation ---------- */
  /* hc_tage: Typ -> Felder {feld, key (Beschriftung und Code), unit, kat, agg (avg|sum), loinc?} */
  var TAGE = {
    "Ruhepuls": [{feld: "Ruheherzfrequenz", key: "ruhepuls", unit: "/min", kat: "vital-signs", agg: "avg", loinc: "ruhepuls"}],
    "Gewicht": [{feld: "Gewicht", key: "gewicht", unit: "kg", kat: "vital-signs", agg: "avg", loinc: "gewicht"}, {feld: "Körperfettanteil", key: "kfa", unit: "%", kat: "vital-signs", agg: "avg", loinc: "kfa"}],
    "Größe": [{feld: "Größe (cm)", key: "groesse", unit: "cm", kat: "vital-signs", agg: "avg", loinc: "groesse"}],
    "SpO2": [{feld: "SpO2 (%)", key: "spo2", unit: "%", kat: "vital-signs", agg: "avg", loinc: "spo2"}],
    "Atmung": [{feld: "Atemfrequenz pro Minute", key: "atem", unit: "/min", kat: "vital-signs", agg: "avg", loinc: "atem"}],
    "VO2max": [{feld: "VO2max (ml/min/kg)", key: "vo2", unit: "mL/min/kg", kat: "activity", agg: "avg", loinc: "vo2"}],
    "HRV": [{feld: "HRV (SDNN)", key: "sdnn", unit: "ms", kat: "vital-signs", agg: "avg", loinc: "sdnn"}, {feld: "HRV (Nacht, RMSSD)", key: "hrv_rmssd", unit: "ms", kat: "vital-signs", agg: "avg"}],
    "Schritte": [{feld: "Schritte", key: "schritte", unit: "steps", kat: "activity", agg: "sum"}],
    "Verbrannte Energie": [{feld: "Gesamtkalorien", key: "energie_gesamt", unit: "kcal", kat: "activity", agg: "sum"}],
    "Hauttemperatur": [{feld: "Abweichung (°C)", key: "hauttemp", unit: "Cel", kat: "exam", agg: "avg"}]
  };
  /* koerper_messungen/<datum>: Feld -> Observation */
  var KOERPER = [
    ["gewicht_kg", "gewicht", "kg", "vital-signs", "gewicht"], ["koerperfett_pct", "kfa", "%", "vital-signs", "kfa"], ["groesse_cm", "groesse", "cm", "vital-signs", "groesse"],
    ["taille_cm", "taille", "cm", "exam"], ["fettfreie_masse_kg", "fettfreie_masse", "kg", "exam"], ["skelettmuskel_kg", "skelettmuskel", "kg", "exam"],
    ["appendikulaere_magermasse_kg", "alm", "kg", "exam"], ["fettmasse_kg", "fettmasse", "kg", "exam"], ["knochenmasse_kg", "knochenmasse", "kg", "exam"], ["bmd_gcm2", "bmd", "g/cm2", "exam"]
  ];
  /* dd_tests/<datum>: Feld -> Observation */
  var TESTS = [
    ["grip_l_kg", "griff_links", "kg"], ["grip_r_kg", "griff_rechts", "kg"], ["pushups", "liegestuetze", "reps"], ["sitrise", "sitrise", "score"], ["sitreach_cm", "sitreach", "cm"],
    ["oneleg_l", "einbein_links", "s"], ["oneleg_r", "einbein_rechts", "s"], ["reaction_ms", "reaktion", "ms"], ["waist_cm", "taille", "cm"]
  ];

  /* ---------- Bausteine ---------- */
  function ctxFor(lang, pid, withPatient, patientRef){
    var C = codes(), S = C.SYSTEM || {};
    var L = function(k, p){ try{ return BL.t ? BL.t(k, p, lang) : k; }catch(e){ return k; } };
    var ref = withPatient ? {reference: patientRef} : {display: L("fhir.subject")};
    function quantity(v, unitKey){
      var u = (C.UNIT || {})[unitKey];
      return u ? {value: v, unit: u[0], system: S.ucum, code: u[1]} : {value: v, unit: unitKey};
    }
    function cat(k){
      var disp = {"vital-signs": "Vital Signs", laboratory: "Laboratory", activity: "Activity", exam: "Exam"}[k] || k;
      return [{coding: [{system: S.kategorie, code: k, display: disp}]}];
    }
    function codeOf(key, loincKey, system, display){
      var l = loincKey && C.LOINC ? C.LOINC[loincKey] : null;
      if(l) return {coding: [{system: S.loinc, code: l.code, display: l.display}], text: display};
      return {coding: [{system: system || S.messwert, code: key, display: display}], text: display};
    }
    return {L: L, subject: ref, quantity: quantity, cat: cat, codeOf: codeOf, S: S, C: C, pid: pid, lang: lang};
  }
  function observation(x, seed, o){
    var r = {resourceType: "Observation", id: uuid("obs|" + x.pid + "|" + seed), status: "final", category: x.cat(o.kat), code: o.code};
    if(o.zeit && o.zeit.indexOf("/") > 0){ var pz = o.zeit.split("/"); r.effectivePeriod = {start: pz[0], end: pz[1]}; }
    else r.effectiveDateTime = o.zeit;
    if(o.wert != null) r.valueQuantity = o.wert;
    if(o.komp) r.component = o.komp;
    if(o.ref) r.referenceRange = o.ref;
    if(o.note && o.note.length) r.note = o.note.map(function(t){ return {text: t}; });
    r.subject = x.subject;
    return r;
  }
  var entryOf = function(r){ return {fullUrl: "urn:uuid:" + r.id, resource: r}; };

  /* ---------- Ressourcen je Quelle ---------- */
  function fromTage(x, rows){
    var out = [];
    rows.forEach(function(r){
      var defs = TAGE[r.typ], f = r.felder || {};
      if(!defs || !isYmd(r.datum)) return;
      defs.forEach(function(d){
        var s = f[d.feld]; if(!s) return;
        var v = d.agg === "sum" ? s.sum : s.avg;
        if(!isNum(v)) return;
        var label = x.L("fhir.l." + d.key), note = [];
        if(d.agg === "sum") note.push(x.L("fhir.note.summe"));
        else if(isNum(s.n) && s.n > 1) note.push(x.L("fhir.note.mittel", {n: s.n}));
        if(r.quelle === "manuell") note.push(x.L("fhir.note.manuell"));
        else if(r.datenquelle) note.push(x.L("fhir.note.quelle", {q: r.datenquelle}));
        if(r.methode) note.push(x.L("fhir.note.methode", {m: r.methode}));
        out.push(observation(x, "tag|" + r.id + "|" + d.key, {kat: d.kat, code: x.codeOf(d.key, d.loinc, null, label), zeit: r.datum, wert: x.quantity(v, d.unit), note: note}));
      });
    });
    return out;
  }
  function fromBlutdruck(x, rows){
    var out = [], C = x.C;
    rows.forEach(function(r){
      if(!isNum(r.sys) || !isNum(r.dia) || !isNum(r.t)) return;
      var when = isoLocal(r.t), note = r.quelle === "manuell" ? [x.L("fhir.note.manuell")] : [];
      var comp = [
        {code: x.codeOf("sys", "sys", null, x.L("fhir.l.sys")), valueQuantity: x.quantity(r.sys, "mmHg")},
        {code: x.codeOf("dia", "dia", null, x.L("fhir.l.dia")), valueQuantity: x.quantity(r.dia, "mmHg")}];
      out.push(observation(x, "bp|" + r.id, {kat: "vital-signs", code: x.codeOf("blutdruck", "blutdruck", null, x.L("fhir.l.blutdruck")), zeit: when, komp: comp, note: note}));
      if(isNum(r.puls) && r.puls > 0) out.push(observation(x, "bpp|" + r.id, {kat: "vital-signs", code: x.codeOf("puls", "puls", null, x.L("fhir.l.puls")), zeit: when, wert: x.quantity(r.puls, "/min"), note: note}));
    });
    return out;
  }
  function fromSchlaf(x, rows, von, bis){
    var out = [], list = [];
    try{
      if(BL.healthMap && BL.healthMap.pickSleep){ var pk = BL.healthMap.pickSleep(rows); Object.keys(pk).forEach(function(ds){ list.push(pk[ds].nacht); }); }
      else list = rows.filter(function(r){ return isNum(r.schlaf); });
    }catch(e){ list = rows.filter(function(r){ return isNum(r.schlaf); }); }
    list.forEach(function(r){
      if(!r || !isNum(r.schlaf) || !isYmd(r.datum) || r.datum < von || r.datum > bis) return;
      var comp = [["tief", "schlaf_tief"], ["rem", "schlaf_rem"], ["leicht", "schlaf_leicht"], ["wach", "schlaf_wach"]].filter(function(p){ return isNum(r[p[0]]); }).map(function(p){
        return {code: x.codeOf(p[1], null, null, x.L("fhir.l." + p[1])), valueQuantity: x.quantity(r[p[0]], "min")};
      });
      var zeit = isNum(r.start) && isNum(r.ende) ? isoLocal(r.start) + "/" + isoLocal(r.ende) : r.datum;
      out.push(observation(x, "sleep|" + (r.id || r.datum + "|" + r.start), {kat: "activity", code: x.codeOf("schlafdauer", null, null, x.L("fhir.l.schlafdauer")), zeit: zeit,
        wert: x.quantity(r.schlaf, "min"), komp: comp, note: r.datenquelle ? [x.L("fhir.note.quelle", {q: r.datenquelle})] : []}));
    });
    return out;
  }
  function fromGlukose(x, rows){
    var out = [];
    rows.forEach(function(r){
      var k = r.kennzahlen || {};
      if(!isYmd(r.datum) || !isNum(k.mittel)) return;
      out.push(observation(x, "glu|" + (r.id || r.datum), {kat: "laboratory", code: x.codeOf("glukose", "glukose", null, x.L("fhir.l.glukose")), zeit: r.datum, wert: x.quantity(k.mittel, "mg/dL"),
        note: [x.L("fhir.note.glukose", {n: r.n || (r.punkte ? r.punkte.length : 0)})]}));
    });
    return out;
  }
  function fromKoerper(x, rows){
    var out = [];
    rows.forEach(function(r){
      if(!isYmd(r.datum)) return;
      KOERPER.forEach(function(d){
        if(!isNum(r[d[0]])) return;
        var note = ["dexa", "bia", "waage", "manuell", "coach"].indexOf(r.quelle) >= 0 ? [x.L("fhir.note.messart", {q: x.L("fhir.q." + r.quelle)})] : [];
        out.push(observation(x, "km|" + r.id + "|" + d[1], {kat: d[3], code: x.codeOf(d[1], d[4], null, x.L("fhir.l." + d[1])), zeit: r.datum, wert: x.quantity(r[d[0]], d[2]), note: note}));
      });
      /* Viszeralfett: die Einheit steht im Dokument */
      if(isNum(r.viszeralfett_wert)){
        var ue = r.viszeralfett_einheit === "g" ? "g" : r.viszeralfett_einheit === "cm2" ? "cm2" : "";
        var q = ue === "g" ? x.quantity(r.viszeralfett_wert, "g") : ue === "cm2" ? {value: r.viszeralfett_wert, unit: "cm²", system: x.S.ucum, code: "cm2"} : {value: r.viszeralfett_wert, unit: "{level}", system: x.S.ucum, code: "{level}"};
        out.push(observation(x, "km|" + r.id + "|viszeral", {kat: "exam", code: x.codeOf("viszeralfett", null, null, x.L("fhir.l.viszeralfett")), zeit: r.datum, wert: q}));
      }
    });
    return out;
  }
  function fromTests(x, rows){
    var out = [];
    rows.forEach(function(r){
      if(!isYmd(r.datum)) return;
      TESTS.forEach(function(d){
        if(!isNum(r[d[0]])) return;
        out.push(observation(x, "dd|" + r.datum + "|" + d[1], {kat: "exam", code: x.codeOf(d[1], null, null, x.L("fhir.l." + d[1])), zeit: r.datum, wert: x.quantity(r[d[0]], d[2])}));
      });
    });
    return out;
  }
  function fromWerte(x, werte, markerDocs){
    var out = [], cat = {}, C = x.C, U = C.UCUM_MARKER || {};
    ((BL.data && BL.data.bwCatalog) || []).forEach(function(m){ cat[m.id] = m; });
    markerDocs.forEach(function(m){ if(m && m.id) cat[m.id] = m; });
    werte.forEach(function(w){
      if(!w || !w.marker || !isYmd(w.datum) || !isNum(w.wert)) return;
      var m = cat[w.marker] || {id: w.marker, name: w.marker, unit: "", lo: null, hi: null};
      var lab = isNum(w.ref_lo) || isNum(w.ref_hi);
      var unit = lab && typeof w.einheit === "string" && w.einheit ? w.einheit : (m.unit || "");
      var qty = function(v){
        var q = {value: v, unit: unit}, u = U[unit];
        if(u){ q.system = x.S.ucum; q.code = u; }
        return q;
      };
      var vq = qty(w.wert);
      if(w.q === "<" || w.q === ">") vq.comparator = w.q;
      var lo = lab ? (isNum(w.ref_lo) ? w.ref_lo : null) : (isNum(m.lo) ? m.lo : null), hi = lab ? (isNum(w.ref_hi) ? w.ref_hi : null) : (isNum(m.hi) ? m.hi : null);
      var ref = lo != null || hi != null ? [{low: lo != null ? qty(lo) : undefined, high: hi != null ? qty(hi) : undefined, text: lab ? (w.ref_quelle || x.L("fhir.ref.labor")) : x.L("fhir.ref.richtwert")}] : undefined;
      var name = m.name || w.marker, note = [];
      if(w.labor) note.push(x.L("fhir.note.labor", {l: w.labor}));
      if(w.notiz) note.push(w.notiz);
      out.push(observation(x, "lab|" + (w.id || w.marker + "|" + w.datum), {kat: "laboratory", code: {coding: [{system: x.S.marker, code: w.marker, display: name}], text: name}, zeit: w.datum, wert: vq, ref: ref, note: note}));
    });
    return out;
  }
  var MED_STATUS = {aktiv: "active", unregelmaessig: "active", "unregelmäßig": "active", pausiert: "on-hold", gestrichen: "stopped", geplant: "intended"};
  function seitOf(s){
    s = String(s || "").trim();
    var m;
    if(/^\d{4}-\d{2}-\d{2}$/.test(s) || /^\d{4}-\d{2}$/.test(s) || /^\d{4}$/.test(s)) return s;
    if((m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(s))) return m[3] + "-" + p2(+m[2]) + "-" + p2(+m[1]);
    if((m = /^(\d{1,2})\.(\d{4})$/.exec(s))) return m[2] + "-" + p2(+m[1]);
    if((m = /^(\d{1,2})\/(\d{4})$/.exec(s))) return m[2] + "-" + p2(+m[1]);
    return "";
  }
  function fromMedikation(x, items, kaeufe){
    var latest = {};
    kaeufe.forEach(function(k){ if(k.item && k.datum && (!latest[k.item] || k.datum > latest[k.item].datum)) latest[k.item] = k; });
    return items.filter(function(i){ return i && (i.name || i.id); }).map(function(i){
      var k = latest[i.id], name = String(i.name || i.id), marke = k && k.marke ? String(k.marke) : "", note = [];
      if(i.status === "unregelmaessig" || i.status === "unregelmäßig") note.push(x.L("fhir.note.unregelmaessig"));
      if(i.kategorie) note.push(x.L("fhir.note.kategorie", {k: i.kategorie}));
      var seit = seitOf(i.seit);
      var r = {resourceType: "MedicationStatement", id: uuid("med|" + x.pid + "|" + i.id), status: MED_STATUS[i.status] || "unknown",
        medicationCodeableConcept: {text: marke ? name + " (" + marke + ")" : name}, subject: x.subject,
        effectivePeriod: seit ? {start: seit} : undefined,
        dosage: i.dosierung ? [{text: String(i.dosierung)}] : undefined,
        reasonCode: i.zweck ? [{text: String(i.zweck)}] : undefined,
        note: note.map(function(t){ return {text: t}; })};
      return r;
    });
  }
  function fromInjektionen(x, rows){
    var out = [];
    rows.forEach(function(i){
      if(!i || !i.praeparat || !isYmd(i.datum)) return;
      var zt = /^([01]\d|2[0-3]):[0-5]\d$/.test(i.zeit || "") ? new Date(+i.datum.slice(0, 4), +i.datum.slice(5, 7) - 1, +i.datum.slice(8, 10), +i.zeit.slice(0, 2), +i.zeit.slice(3, 5), 0, 0).getTime() : null;
      var note = [];
      if(i.notiz) note.push(String(i.notiz));
      var dosage;
      if(isNum(i.dosis_mg)) dosage = {text: i.dosis_text || undefined, site: i.stelle ? {text: String(i.stelle)} : undefined, dose: {value: i.dosis_mg, unit: "mg", system: x.S.ucum, code: "mg"}};
      else { if(i.dosis_text) note.push(x.L("fhir.note.dosis", {d: i.dosis_text})); if(i.stelle) note.push(x.L("fhir.note.stelle", {s: i.stelle})); }
      out.push({resourceType: "MedicationAdministration", id: uuid("inj|" + x.pid + "|" + i.id), status: "completed", medicationCodeableConcept: {text: String(i.praeparat)},
        subject: x.subject, effectiveDateTime: zt != null ? isoLocal(zt) : i.datum, dosage: dosage, note: note.map(function(t){ return {text: t}; })});
    });
    return out;
  }
  function patientOf(x, p){
    var g = {m: "male", w: "female", d: "other"}[p.geschlecht];
    return {resourceType: "Patient", id: uuid("patient|" + x.pid), name: p.name ? [{text: String(p.name)}] : undefined, birthDate: isYmd(p.geburtsdatum) ? p.geburtsdatum : undefined, gender: g};
  }

  /* ---------- Öffentliche Funktionen ---------- */
  F.bundle = async function(o){
    o = o || {};
    var heute = ymd(), bis = isYmd(o.bis) ? o.bis : heute, von = isYmd(o.von) ? o.von : "0000-01-01";
    if(von > bis) throw new Error((BL.t ? BL.t("fhir.err.zeitraum") : "") || "von liegt nach bis");
    var d = await db();
    if(!d) throw new Error((BL.t ? BL.t("fhir.err.speicher") : "") || "Datenbank nicht verfügbar");
    var lang = o.lang || appLang(), pid = (BL.profileId || "main"), prof = cfgProfile();
    var patientId = uuid("patient|" + pid), withPatient = o.stammdaten === true;
    var x = ctxFor(lang, pid, withPatient, "urn:uuid:" + patientId);
    var res = await Promise.all([between(d, "hc_tage", "datum", von, bis), between(d, "hc_schlaf", "datum", von, bis), between(d, "hc_blutdruck", "datum", von, bis),
      between(d, "hc_glukose", "datum", von, bis), between(d, "koerper_messungen", "datum", von, bis), allDocs(d, "dd_tests"), between(d, "werte", "datum", von, bis), allDocs(d, "marker"),
      allDocs(d, "sp_items"), allDocs(d, "sp_kaeufe"), between(d, "injektionen", "datum", von, bis)]);
    var tests = res[5].map(function(r){ return Object.assign({}, r, {datum: r.datum || r.id}); }).filter(function(r){ return isYmd(r.datum) && r.datum >= von && r.datum <= bis; });
    var resources = [];
    if(withPatient) resources.push(patientOf(x, prof));
    [fromTage(x, res[0]), fromBlutdruck(x, res[2]), fromSchlaf(x, res[1], von, bis), fromGlukose(x, res[3]), fromKoerper(x, res[4]), fromTests(x, tests), fromWerte(x, res[6], res[7]),
      fromMedikation(x, res[8], res[9]), fromInjektionen(x, res[10])].forEach(function(l){ l.forEach(function(r){ resources.push(r); }); });
    /* stabile Reihenfolge: nach Art, dann ID */
    var rank = {Patient: 0, Observation: 1, MedicationStatement: 2, MedicationAdministration: 3};
    resources.sort(function(a, b){ return (rank[a.resourceType] - rank[b.resourceType]) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0); });
    var seen = {};
    resources = resources.filter(function(r){ if(seen[r.id]) return false; seen[r.id] = 1; return true; });
    var bundle = {resourceType: "Bundle", id: uuid("bundle|" + pid + "|" + von + "|" + bis + "|" + (withPatient ? 1 : 0)), type: "collection", timestamp: new Date().toISOString(),
      entry: resources.map(function(r){ return entryOf(clean(r)); })};
    return clean(bundle) || bundle;
  };
  F.summary = function(b){
    var je = {}, beo = {};
    ((b && b.entry) || []).forEach(function(e){
      var r = e.resource || {};
      je[r.resourceType] = (je[r.resourceType] || 0) + 1;
      if(r.resourceType === "Observation"){ var c = r.category && r.category[0] && r.category[0].coding && r.category[0].coding[0] ? r.category[0].coding[0].code : "andere"; beo[c] = (beo[c] || 0) + 1; }
    });
    return {gesamt: ((b && b.entry) || []).length, je: je, beobachtungen: beo};
  };
  F.share = async function(o){
    var b = await F.bundle(o);
    return BL.files.saveText({filename: "baseline-fhir-" + ymd() + ".json", data: JSON.stringify(b, null, 2), mime: "application/fhir+json"});
  };
})();
