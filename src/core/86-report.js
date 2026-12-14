/* ===================================================================
   BL.report – Arzt-Report: selbst erfasste Daten für das Gespräch mit der Ärztin oder dem Arzt (PLAN-STUFE2 F1). Besitzer: C5.

   Der Report beschreibt nur: Werte, Referenzbereiche mit Quelle, Verläufe, Mittelwerte. Er enthält keine Diagnose, keine Therapieaussage und keine
   Empfehlung. Die einzige KI-Funktion (fragenKI) formuliert optionale Fragen an den Arzt; sie sind als Fragen und als "von der KI formuliert" markiert.
   Jeder Text im Report kommt über BL.t(schluessel, params, sprache) aus dem Namensraum report.*; die Sprache des Reports ist unabhängig von der App-Sprache.

   BL.report.SECTIONS = ['stammdaten','medikation','injektionen','blutwerte','vital','training','befinden','ereignisse','fragen']
   collect({von, bis, abschnitte, stammdaten, lang, fragen}) -> Promise<ReportData>   liest nur lokale Daten; ein Abschnitt, der scheitert, trägt {fehler}
   html(data, lang?) -> string          vollständiges HTML-Dokument (helles Druck-Layout A4, Inline-CSS, Tabellen, SVG-Diagramme, keine Skripte)
   create({id?, von, bis, abschnitte, stammdaten, lang, fragen, titel, quelle}) -> Promise<{id, html, data}>   collect + html + Metadaten in reports/{id}
   toPdf(html, filename) -> Promise<{ok, via:'pdf'|'print'|'download', canceled?}>
        nativ: Cap.PdfGenerator.fromData -> BL.files.saveBase64 (Teilen-Dialog); Web: neues Fenster mit window.print(); Artifact oder blockiertes Fenster: HTML-Datei
   share(idOderHtml, {format:'pdf'|'html', filename?}) -> Promise
   fragenKI({data, lang}) -> Promise<string[]>   höchstens 8 Fragen, nur Fragen; wirft bei fehlender KI
   list() / get(id) / remove(id)          Metadaten der früheren Reports
   =================================================================== */
(function(){
  "use strict";
  var R = BL.report = {};
  var SECTIONS = ["stammdaten", "medikation", "injektionen", "blutwerte", "vital", "training", "befinden", "ereignisse", "fragen"];
  R.SECTIONS = SECTIONS.slice();
  /* Paket A (E14): Abschnitt „training“ gehört zu Training, alles andere zu Gesundheit (der Report selbst ist ein Gesundheits-Bereich) */
  R.sichtbar = function(){ return SECTIONS.filter(function(s){ try{ return s !== "training" || !BL.bereiche || BL.bereiche.an("training"); }catch(e){ return true; } }); };
  var MAX_CHARTS = 12, MAX_FRAGEN = 8;

  /* ---------- Hilfen ---------- */
  function p2(n){ return (n < 10 ? "0" : "") + n; }
  function ymd(d){ d = d || new Date(); return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()); }
  function addDays(s, n){ var p = s.split("-"); return ymd(new Date(+p[0], +p[1] - 1, +p[2] + n, 12)); }
  function dayDiff(a, b){ var pa = a.split("-"), pb = b.split("-"); return Math.round((Date.UTC(+pb[0], +pb[1] - 1, +pb[2]) - Date.UTC(+pa[0], +pa[1] - 1, +pa[2])) / 864e5); }
  function mondayOf(s){ var p = s.split("-"), dow = (new Date(+p[0], +p[1] - 1, +p[2], 12).getDay() + 6) % 7; return addDays(s, -dow); }
  function isYmd(s){ return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s); }
  function isNum(x){ return typeof x === "number" && isFinite(x); }
  function mean(a){ a = a.filter(isNum); if(!a.length) return null; var s = 0, i; for(i = 0; i < a.length; i++) s += a[i]; return s / a.length; }
  function esc(s){ return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){ return {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]; }); }
  function rowsOf(snap){ return (snap && snap.docs ? snap.docs : []).filter(function(d){ return d.exists !== false; }).map(function(d){ return Object.assign({id: d.id}, d.data()); }); }
  function db(){ return BL.store(""); }
  async function allDocs(d, coll){ try{ return rowsOf(await d.collection(coll).get()); }catch(e){ return []; } }
  async function between(d, coll, field, von, bis){
    var list;
    try{ list = rowsOf(await d.collection(coll).where(field, ">=", von).get()); }
    catch(e){ list = await allDocs(d, coll); }
    return list.filter(function(r){ var v = String(r[field] || ""); return v >= von && v <= bis; });
  }
  /* dd_tests/{datum}: das Datum ist die Dokument-ID (ältere Dokumente tragen kein Feld datum) */
  async function ddTests(d, von, bis){
    return (await allDocs(d, "dd_tests")).map(function(r){ return Object.assign({}, r, {datum: r.datum || r.id}); }).filter(function(r){ return isYmd(r.datum) && r.datum >= von && r.datum <= bis; });
  }
  async function oneDoc(d, path){ try{ var s = await d.doc(path).get(); return s && s.exists ? s.data() : null; }catch(e){ return null; } }
  function cfgProfile(){ try{ var c = BL.config && BL.config.get ? BL.config.get() : null; return (c && c.profile) || {}; }catch(e){ return {}; } }
  function appLang(){ try{ return BL.i18n && BL.i18n.lang ? BL.i18n.lang() : "de"; }catch(e){ return "de"; } }
  /* Markername in der Report-Sprache (Katalog-Übersetzung marker.<id>), Deutsch und eigene Marker unverändert */
  function mName(id, name, X){ if(!X || X.lang === "de" || !BL.i18n || !BL.i18n.tn) return name; try{ return BL.i18n.tn("marker." + id, name, null, X.lang); }catch(e){ return name; } }

  /* Sprache des Reports: Texte aus der Sprachdatei, Zahlen und Daten nach den Regeln der Sprache */
  function ctxLang(lang){
    var loc = lang;
    try{ if(BL.i18n && BL.i18n.locale) loc = BL.i18n.locale(lang) || lang; }catch(e){}
    var nf = {};
    function nfor(d){ return nf[d] || (nf[d] = new Intl.NumberFormat(loc, {minimumFractionDigits: d, maximumFractionDigits: d})); }
    var L = function(k, p){ try{ return BL.t ? BL.t(k, p, lang) : k; }catch(e){ return k; } };
    return {
      lang: lang, loc: loc, L: L,
      n: function(x, d){ return isNum(x) ? nfor(d == null ? 1 : d).format(x) : "–"; },
      date: function(s){
        if(!isYmd(s)) return s || "";
        try{ return new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10), 12).toLocaleDateString(loc, {year: "numeric", month: "2-digit", day: "2-digit"}); }catch(e){ return s; }
      },
      dm: function(s){
        if(!isYmd(s)) return s || "";
        try{ return new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10), 12).toLocaleDateString(loc, {day: "2-digit", month: "2-digit"}); }catch(e){ return s; }
      },
      month: function(s){
        try{ return new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, 1, 12).toLocaleDateString(loc, {year: "numeric", month: "2-digit"}); }catch(e){ return s; }
      }
    };
  }
  /* die Sprachdatei des Reports laden (die Rückfallkette der Übersetzung kennt en und de ohnehin) */
  async function preload(lang){
    try{ if(BL.i18n && BL.i18n.load && lang && lang !== appLang()) await BL.i18n.load(lang); }catch(e){}
  }

  /* ---------- Referenzen (eine Wahrheitsquelle mit bw: Laborreferenz im Wert hat Vorrang) ---------- */
  function refOf(m, w){
    var lab = !!w && (typeof w.ref_lo === "number" || typeof w.ref_hi === "number");
    return lab ? {lo: typeof w.ref_lo === "number" ? w.ref_lo : null, hi: typeof w.ref_hi === "number" ? w.ref_hi : null, unit: typeof w.einheit === "string" ? w.einheit : m.unit, quelle: w.ref_quelle || "Labor", labor: true}
               : {lo: m.lo == null ? null : m.lo, hi: m.hi == null ? null : m.hi, unit: m.unit, quelle: "Richtwert", labor: false};
  }
  function statusOf(r, w){
    var v = w.wert;
    if(r.hi != null && v > r.hi && w.q !== "<") return "hi";
    if(r.lo != null && (v < r.lo || (w.q === "<" && v <= r.lo))) return "lo";
    if(r.lo == null && r.hi == null) return "";
    return "ok";
  }

  /* ===================================================================
     collect
     =================================================================== */
  var COLLECT = {};

  /* Stammdaten: Name und Geburtsdatum nur auf ausdrücklichen Wunsch (stammdaten:true) */
  COLLECT.stammdaten = async function(d, c){
    var p = cfgProfile(), out = {geschlecht: p.geschlecht || "", groesse_cm: isNum(p.groesse_cm) ? p.groesse_cm : null, gewicht_akt: null, alter: null};
    if(isYmd(p.geburtsdatum)){
      var a = c.bis, y = +a.slice(0, 4) - +p.geburtsdatum.slice(0, 4);
      if(a.slice(5) < p.geburtsdatum.slice(5)) y--;
      if(y >= 0 && y < 130) out.alter = y;
    }
    if(c.stammdaten){ out.name = p.name || ""; out.geburtsdatum = p.geburtsdatum || ""; }
    var tage = await between(d, "hc_tage", "datum", addDays(c.bis, -400), c.bis), w = null, h = null;
    tage.forEach(function(r){
      if(r.typ === "Gewicht" && r.felder && r.felder.Gewicht && isNum(r.felder.Gewicht.avg) && (!w || r.datum > w.datum)) w = {wert: r.felder.Gewicht.avg, datum: r.datum};
      if(r.typ === "Größe" && r.felder && r.felder["Größe (cm)"] && isNum(r.felder["Größe (cm)"].avg) && (!h || r.datum > h.datum)) h = {wert: r.felder["Größe (cm)"].avg, datum: r.datum};
    });
    if(!w){
      var km = (await between(d, "koerper_messungen", "datum", addDays(c.bis, -400), c.bis)).filter(function(r){ return isNum(r.gewicht_kg); }).sort(function(x, y){ return x.datum < y.datum ? 1 : -1; })[0];
      if(km) w = {wert: km.gewicht_kg, datum: km.datum};
    }
    out.gewicht_akt = w;
    if(out.groesse_cm == null && h) out.groesse_cm = h.wert;
    return out;
  };

  /* Supplement-/Medikamentenliste. Kombipräparat = mehr als eine Wirkstoffzeile (Zeilen "Name, Menge" ohne Hilfsstoffe), wie im Bereich Supplements */
  function zutatenOf(txt){
    return String(txt || "").split("\n").map(function(l){ return l.trim(); }).filter(function(l){ return l.indexOf(",") > 0 && !/^hilfsstoff/i.test(l); }).map(function(l){
      var i = l.indexOf(","); return {name: l.slice(0, i).trim(), menge: l.slice(i + 1).trim()};
    });
  }
  COLLECT.medikation = async function(d, c){
    var res = await Promise.all([allDocs(d, "sp_items"), allDocs(d, "sp_kaeufe")]), kaeufe = {};
    res[1].forEach(function(k){ if(k.item && k.datum && (!kaeufe[k.item] || k.datum > kaeufe[k.item].datum)) kaeufe[k.item] = k; });
    var list = res[0].filter(function(i){ return i.status === "aktiv" || i.status === "unregelmaessig" || i.status === "unregelmäßig"; }).map(function(i){
      var z = zutatenOf(i.zutaten), k = kaeufe[i.id] || null;
      var o = {id: i.id, name: i.name || i.id, kategorie: i.kategorie === "Medikament" ? "Medikament" : "Supplement", status: i.status === "aktiv" ? "aktiv" : "unregelmaessig",
        dosierung: i.dosierung || "", form: i.form || "", seit: i.seit || "", zweck: i.zweck || "",
        einnahmezeit: Array.isArray(i.einnahmezeit) ? i.einnahmezeit : (typeof i.einnahmezeit === "string" && i.einnahmezeit ? i.einnahmezeit.split(/[,;\/]/).map(function(x){ return x.trim(); }) : []),
        marke: k ? k.marke || "" : "", produkt: k ? k.produkt || "" : "", kauf_datum: k ? k.datum : "", kombi: z.length > 1, zutaten: z.length > 1 ? z.slice(0, 10) : []};
      var wt = BL.intake && BL.intake.wochentageOf ? BL.intake.wochentageOf(i) : [];
      if(wt.length) o.wochentage = wt;
      return o;
    });
    list.sort(function(a, b){ return (a.kategorie === b.kategorie ? 0 : a.kategorie === "Medikament" ? -1 : 1) || String(a.name).localeCompare(String(b.name), "de"); });
    return {eintraege: list};
  };

  COLLECT.injektionen = async function(d, c){
    var inj = (await between(d, "injektionen", "datum", c.von, c.bis)).filter(function(i){ return i.praeparat; }).sort(function(a, b){ return (a.datum + (a.zeit || "")) < (b.datum + (b.zeit || "")) ? -1 : 1; });
    var by = {};
    inj.forEach(function(i){ (by[i.praeparat] || (by[i.praeparat] = [])).push(i); });
    var zusammen = Object.keys(by).map(function(p){
      var l = by[p], gaps = [], k;
      for(k = 1; k < l.length; k++) gaps.push(dayDiff(l[k - 1].datum, l[k].datum));
      return {praeparat: p, n: l.length, erste: l[0].datum, letzte: l[l.length - 1].datum, abstand_tage: gaps.length ? Math.round(mean(gaps) * 10) / 10 : null};
    });
    var dosis = (await between(d, "pz_dosis", "datum", c.von, c.bis)).sort(function(a, b){ return a.datum < b.datum ? -1 : 1; })
      .map(function(x){ return {datum: x.datum, mittel: x.mittel || "", dosis: x.dosis || "", notiz: x.notiz || ""}; });
    return {eintraege: inj.map(function(i){ return {datum: i.datum, zeit: i.zeit || "", praeparat: i.praeparat, dosis: i.dosis_text || (isNum(i.dosis_mg) ? i.dosis_mg + " mg" : ""), stelle: i.stelle || "", notiz: i.notiz || ""}; }),
      zusammen: zusammen, dosis: dosis};
  };

  /* Blutwerte: Abnahmen im Zeitraum; Diagramme (Verlauf über alle Abnahmen) für Marker mit mindestens einem Wert außerhalb im Zeitraum */
  COLLECT.blutwerte = async function(d, c){
    var res = await Promise.all([allDocs(d, "werte"), allDocs(d, "marker")]), cat = {}, order = {}, n = 0;
    ((BL.data && BL.data.bwCatalog) || []).forEach(function(m){ cat[m.id] = m; order[m.id] = n++; });
    res[1].forEach(function(m){ if(m && m.id){ cat[m.id] = m; if(order[m.id] == null) order[m.id] = n++; } });
    var all = res[0].filter(function(w){ return w && w.marker && isYmd(w.datum) && isNum(w.wert); });
    var inRange = all.filter(function(w){ return w.datum >= c.von && w.datum <= c.bis; });
    var mk = function(id){ return cat[id] || {id: id, name: id, cat: "", unit: "", lo: null, hi: null}; };
    var line = function(w){
      var m = mk(w.marker), r = refOf(m, w), st = statusOf(r, w);
      return {marker: w.marker, name: m.name || w.marker, cat: m.cat || "", wert: w.wert, q: w.q || "", einheit: r.unit || "", ref_lo: r.lo, ref_hi: r.hi, ref_quelle: r.labor ? (r.quelle || "Labor") : "Richtwert",
        labor_ref: r.labor, status: st, labor: w.labor || "", kontext: w.trt || "", notiz: w.notiz || "", o: order[w.marker] == null ? 9999 : order[w.marker]};
    };
    var byDate = {};
    inRange.forEach(function(w){ (byDate[w.datum] || (byDate[w.datum] = [])).push(line(w)); });
    var abnahmen = [];
    var dates = Object.keys(byDate).sort().reverse();
    for(var i = 0; i < dates.length; i++){
      var ds = dates[i], zeilen = byDate[ds].sort(function(a, b){ return a.o - b.o; }), labors = {};
      zeilen.forEach(function(z){ if(z.labor) labors[z.labor] = (labors[z.labor] || 0) + 1; });
      var labor = Object.keys(labors).sort(function(a, b){ return labors[b] - labors[a]; })[0] || "";
      var lage = null;
      try{ if(BL.injections && BL.injections.sinceLast) lage = await BL.injections.sinceLast(ds); }catch(e){ lage = null; }
      abnahmen.push({datum: ds, labor: labor, lage: lage ? {praeparat: lage.praeparat, stunden: lage.stunden, lage: lage.lage, ca: !!lage.ca} : null, zeilen: zeilen});
    }
    var out = {};
    inRange.forEach(function(w){ var l = line(w); if(l.status === "hi" || l.status === "lo") out[w.marker] = true; });
    var ids = Object.keys(out).sort(function(a, b){ return (order[a] == null ? 9999 : order[a]) - (order[b] == null ? 9999 : order[b]); });
    var charts = ids.slice(0, MAX_CHARTS).map(function(id){
      var m = mk(id), pts = all.filter(function(w){ return w.marker === id; }).sort(function(a, b){ return a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : 0; });
      var last = pts[pts.length - 1], r = refOf(m, last);
      return {marker: id, name: m.name || id, einheit: r.unit || "", ref_lo: r.lo, ref_hi: r.hi, ref_quelle: r.labor ? (r.quelle || "Labor") : "Richtwert",
        punkte: pts.map(function(w){ var l = line(w); return {datum: w.datum, wert: w.wert, q: w.q || "", status: l.status}; })};
    });
    var nAus = 0; abnahmen.forEach(function(a){ a.zeilen.forEach(function(z){ if(z.status === "hi" || z.status === "lo") nAus++; }); });
    return {abnahmen: abnahmen, diagramme: charts, auffaellig_marker: ids.length, auffaellig_werte: nAus, gekuerzt: ids.length > MAX_CHARTS};
  };

  /* Zeitachsen: Wochen (Montag) bis etwa 27 Wochen, darüber Monate */
  function periods(von, bis){
    var days = dayDiff(von, bis) + 1, weekly = days <= 190, list = [], seen = {}, d, key;
    for(d = von; d <= bis; d = addDays(d, 1)){
      key = weekly ? mondayOf(d) : d.slice(0, 7);
      if(!seen[key]){ seen[key] = true; list.push(key); }
    }
    return {weekly: weekly, keys: list, of: function(ds){ return weekly ? mondayOf(ds) : ds.slice(0, 7); }};
  }
  function seriesBlock(key, ser, per, o){
    var by = {}, vals = [];
    Object.keys(ser).forEach(function(ds){ var v = ser[ds]; if(!isNum(v)) return; vals.push(v); (by[per.of(ds)] || (by[per.of(ds)] = [])).push(v); });
    if(!vals.length) return null;
    var means = per.keys.map(function(k){ return by[k] ? mean(by[k]) : null; });
    return {key: key, einheit: o.einheit || "", dec: o.dec == null ? 1 : o.dec, n: vals.length, mittel: mean(vals), min: Math.min.apply(null, vals), max: Math.max.apply(null, vals),
      perioden: means, anzahl: per.keys.map(function(k){ return by[k] ? by[k].length : 0; })};
  }

  COLLECT.vital = async function(d, c){
    var res = await Promise.all([between(d, "hc_tage", "datum", c.von, c.bis), between(d, "hc_schlaf", "datum", addDays(c.von, -1), c.bis), between(d, "hc_blutdruck", "datum", c.von, c.bis),
      between(d, "hc_glukose", "datum", c.von, c.bis), between(d, "koerper_messungen", "datum", c.von, c.bis), ddTests(d, c.von, c.bis)]);
    var per = periods(c.von, c.bis), ser = {ruhepuls: {}, hrv: {}, gewicht: {}, schritte: {}, schlaf: {}, spo2: {}, vo2max: {}, glu: {}, kfa: {}};
    res[0].forEach(function(r){
      var f = r.felder || {}, v;
      if(r.typ === "Ruhepuls" && f.Ruheherzfrequenz && isNum(v = f.Ruheherzfrequenz.avg)) ser.ruhepuls[r.datum] = v;
      if(r.typ === "HRV" && f["HRV (Nacht, RMSSD)"] && isNum(v = f["HRV (Nacht, RMSSD)"].avg)) ser.hrv[r.datum] = v;
      if(r.typ === "Gewicht" && f.Gewicht && isNum(v = f.Gewicht.avg)) ser.gewicht[r.datum] = v;
      if(r.typ === "Gewicht" && f["Körperfettanteil"] && isNum(v = f["Körperfettanteil"].avg)) ser.kfa[r.datum] = v;
      if(r.typ === "Schritte" && f.Schritte && isNum(v = f.Schritte.sum)) ser.schritte[r.datum] = v;
      if(r.typ === "SpO2" && f["SpO2 (%)"] && isNum(v = f["SpO2 (%)"].avg)) ser.spo2[r.datum] = v;
      if(r.typ === "VO2max" && f["VO2max (ml/min/kg)"] && isNum(v = f["VO2max (ml/min/kg)"].avg)) ser.vo2max[r.datum] = v;
    });
    var pk = BL.healthMap.pickSleep(res[1]);
    Object.keys(pk).forEach(function(ds){ if(ds >= c.von && ds <= c.bis) ser.schlaf[ds] = pk[ds].nacht.schlaf / 60; });
    res[3].forEach(function(r){ if(r.kennzahlen && isNum(r.kennzahlen.mittel)) ser.glu[r.datum] = r.kennzahlen.mittel; });
    var defs = [["ruhepuls", "bpm", 0], ["hrv", "ms", 0], ["gewicht", "kg", 1], ["kfa", "%", 1], ["schritte", "", 0], ["schlaf", "h", 1], ["spo2", "%", 1], ["vo2max", "ml/min/kg", 1], ["glu", "mg/dl", 0]];
    var reihen = [];
    defs.forEach(function(x){ var b = seriesBlock(x[0], ser[x[0]], per, {einheit: x[1], dec: x[2]}); if(b) reihen.push(b); });
    /* Blutdruck: Wochen-/Monatsmittel aus Einzelmessungen */
    var bp = res[2].filter(function(r){ return isNum(r.sys) && isNum(r.dia) && r.datum; }), bpOut = null;
    if(bp.length){
      var by = {}; bp.forEach(function(r){ (by[per.of(r.datum)] || (by[per.of(r.datum)] = [])).push(r); });
      bpOut = {n: bp.length, sys: Math.round(mean(bp.map(function(r){ return r.sys; }))), dia: Math.round(mean(bp.map(function(r){ return r.dia; }))),
        sys_min: Math.min.apply(null, bp.map(function(r){ return r.sys; })), sys_max: Math.max.apply(null, bp.map(function(r){ return r.sys; })),
        dia_min: Math.min.apply(null, bp.map(function(r){ return r.dia; })), dia_max: Math.max.apply(null, bp.map(function(r){ return r.dia; })),
        perioden: per.keys.map(function(k){ var l = by[k]; return l ? {n: l.length, sys: mean(l.map(function(r){ return r.sys; })), dia: mean(l.map(function(r){ return r.dia; })), puls: mean(l.map(function(r){ return r.puls; })) } : null; })};
    }
    var hCm = cfgProfile().groesse_cm;
    var kz = res[4].sort(function(a, b){ return a.datum < b.datum ? -1 : 1; }).map(function(r){
      /* FFMI = Fettfreie Masse / Größe zum Quadrat (rechnerisch, nur wenn beide Angaben da sind) */
      var dv = BL.measure && BL.measure.derive ? BL.measure.derive(r, hCm) : {};
      return {datum: r.datum, quelle: r.quelle || "", gewicht_kg: r.gewicht_kg, koerperfett_pct: r.koerperfett_pct, fettfreie_masse_kg: r.fettfreie_masse_kg, skelettmuskel_kg: r.skelettmuskel_kg,
        viszeralfett_wert: r.viszeralfett_wert, viszeralfett_einheit: r.viszeralfett_einheit, bmd_gcm2: r.bmd_gcm2, t_score: r.t_score, taille_cm: r.taille_cm, ffmi: dv.ffmi == null ? null : dv.ffmi};
    });
    var grip = res[5].filter(function(r){ return isNum(r.grip_l_kg) || isNum(r.grip_r_kg); }).sort(function(a, b){ return a.datum < b.datum ? -1 : 1; })
      .map(function(r){ return {datum: r.datum, links: isNum(r.grip_l_kg) ? r.grip_l_kg : null, rechts: isNum(r.grip_r_kg) ? r.grip_r_kg : null}; });
    return {gran: per.weekly ? "woche" : "monat", perioden: per.keys, reihen: reihen, blutdruck: bpOut, koerper: kz, griffkraft: grip};
  };

  COLLECT.training = async function(d, c){
    var res = await Promise.all([between(d, "sessions", "date", c.von, c.bis), between(d, "pz_tage", "datum", c.von, c.bis), between(d, "hc_tage", "datum", c.von, c.bis), oneDoc(d, "config/plan")]);
    var per = periods(c.von, c.bis), ein = {}, saetze = {}, z2 = {}, tot = {ein: 0, saetze: 0, z2: 0}, steps = [];
    var katalog = res[3] && res[3].catalog;      /* Zählregel wie im Trainingsmodul (core/84-tl-saetze.js): auch Körpergewicht-Sätze ohne kg und ohne bw:true */
    res[0].filter(function(s){ return s.finished && !s.fake && !s.deload; }).forEach(function(s){
      var k = per.of(s.date), n = 0;
      (s.ex || []).forEach(function(e){ if(!e || e.skipped || e.warmup) return; n += BL.tlSaetze.arbeitssaetze(e, katalog).length; });
      ein[k] = (ein[k] || 0) + 1; saetze[k] = (saetze[k] || 0) + n; tot.ein++; tot.saetze += n;
    });
    var z2n = 0;
    res[1].forEach(function(r){ if(Array.isArray(r.z) && isNum(r.z[1])){ var k = per.of(r.datum); z2[k] = (z2[k] || 0) + r.z[1]; tot.z2 += r.z[1]; z2n++; } });
    res[2].forEach(function(r){ if(r.typ === "Schritte" && r.felder && r.felder.Schritte && isNum(r.felder.Schritte.sum)) steps.push(r.felder.Schritte.sum); });
    var wochen = Math.max(1, (dayDiff(c.von, c.bis) + 1) / 7);
    return {gran: per.weekly ? "woche" : "monat", perioden: per.keys.map(function(k){ return {key: k, einheiten: ein[k] || 0, saetze: saetze[k] || 0, z2_min: z2n ? Math.round(z2[k] || 0) : null}; }),
      einheiten: tot.ein, saetze: tot.saetze, einheiten_pro_woche: Math.round(tot.ein / wochen * 10) / 10, z2_min: z2n ? Math.round(tot.z2) : null, z2_pro_woche: z2n ? Math.round(tot.z2 / wochen) : null,
      schritte_mittel: steps.length ? Math.round(mean(steps)) : null};
  };

  COLLECT.befinden = async function(d, c){
    var docs = await between(d, "befinden", "datum", c.von, c.bis), cfg = null;
    try{ if(BL.wellbeing && BL.wellbeing.config) cfg = await BL.wellbeing.config(); }catch(e){}
    var dims = {}, tags = {}, order = [];
    var dimInfo = {}; ((cfg && cfg.dimensionen) || []).forEach(function(x){ dimInfo[x.key] = x; });
    docs.forEach(function(r){
      Object.keys(r.werte || {}).forEach(function(k){ if(isNum(r.werte[k])){ if(!dims[k]){ dims[k] = []; order.push(k); } dims[k].push(r.werte[k]); } });
      (r.symptome || []).forEach(function(s){ if(s && s.tag){ var t = String(s.tag); tags[t] = (tags[t] || 0) + 1; } });
    });
    return {tage: docs.length,
      dimensionen: order.map(function(k){ var i = dimInfo[k] || {}; return {key: k, label: i.label || "", invers: !!i.invers || k === "stress" || k === "schmerzen", n: dims[k].length, mittel: mean(dims[k])}; }),
      symptome: Object.keys(tags).sort(function(a, b){ return tags[b] - tags[a] || a.localeCompare(b, "de"); }).slice(0, 12).map(function(t){ return {tag: t, n: tags[t]}; })};
  };

  COLLECT.ereignisse = async function(d, c){
    var res = await Promise.all([allDocs(d, "experimente"), between(d, "notizen", "datum", c.von, c.bis), between(d, "pz_dosis", "datum", c.von, c.bis)]);
    var cat = null; try{ cat = BL.stats && BL.stats.catalog ? await BL.stats.catalog() : null; }catch(e){}
    var ex = res[0].filter(function(x){ return x.start && x.start <= c.bis && (!x.ende || x.ende >= c.von); }).sort(function(a, b){ return a.start < b.start ? -1 : 1; }).map(function(x){
      return {titel: x.titel || "", intervention: x.intervention || "", start: x.start, ende: x.ende || null, status: x.status || "", baseline_tage: x.baseline_tage || 14,
        ziele: (x.zielgroessen || []).map(function(z){ return BL.stats && BL.stats.labelOf ? BL.stats.labelOf(z, cat) : (z.label || z.key); }),
        stoerfaktoren: (x.stoerfaktoren || []).filter(function(s){ return s.datum >= c.von && s.datum <= c.bis; }).map(function(s){ return {datum: s.datum, art: s.art || "sonstiges", notiz: s.notiz || ""}; })};
    });
    var notes = res[1].sort(function(a, b){ return a.datum < b.datum ? -1 : 1; }).map(function(n){ return {datum: n.datum, text: n.text || "", bezug: n.bezug || ""}; });
    var dosis = res[2].sort(function(a, b){ return a.datum < b.datum ? -1 : 1; }).map(function(x){ return {datum: x.datum, mittel: x.mittel || "", dosis: x.dosis || "", notiz: x.notiz || ""}; });
    return {experimente: ex, notizen: notes, dosis: dosis};
  };

  R.collect = async function(o){
    o = o || {};
    var today = ymd(), bis = isYmd(o.bis) ? o.bis : today, von = isYmd(o.von) ? o.von : addDays(bis, -182);
    if(von > bis){ var t0 = von; von = bis; bis = t0; }
    var lang = o.lang || appLang();
    var vis = R.sichtbar();
    var secs = (Array.isArray(o.abschnitte) && o.abschnitte.length ? o.abschnitte : SECTIONS).filter(function(s){ return vis.indexOf(s) >= 0; });
    var data = {meta: {von: von, bis: bis, lang: lang, erstellt: today, t: Date.now(), version: BL.version, stammdaten: !!o.stammdaten, titel: o.titel || ""}, abschnitte: secs};
    var d = await db();
    var c = {von: von, bis: bis, today: today, lang: lang, stammdaten: !!o.stammdaten};
    for(var i = 0; i < secs.length; i++){
      var s = secs[i];
      if(s === "fragen"){
        data.fragen = (Array.isArray(o.fragen) ? o.fragen : []).map(function(f){ return typeof f === "string" ? {text: f, von: "nutzer"} : {text: String((f && f.text) || ""), von: f && f.von === "ki" ? "ki" : "nutzer"}; })
          .filter(function(f){ return f.text.trim(); }).slice(0, 20);
        continue;
      }
      try{ data[s] = d ? await COLLECT[s](d, c) : {fehler: "db"}; }
      catch(e){ console.warn("Report: Abschnitt " + s + " nicht gelesen", e); data[s] = {fehler: String((e && e.message) || e).slice(0, 160)}; }
    }
    return data;
  };

  /* ===================================================================
     SVG-Bausteine
     =================================================================== */
  function niceTicks(lo, hi){
    var span = hi - lo || Math.abs(hi) || 1, step = Math.pow(10, Math.floor(Math.log(span / 3) / Math.LN10)), m = span / 3 / step;
    step *= m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10;
    var out = [], v = Math.ceil(lo / step) * step;
    while(v <= hi + step * 1e-6 && out.length < 8){ out.push(Math.round(v / step) * step); v += step; }
    return out;
  }
  /* Verlauf eines Markers über alle Abnahmen mit Referenzband. pts: [{datum, wert, status}] */
  function lineChart(pts, o, X){
    var W = 560, H = 150, pl = 46, pr = 14, pt = 10, pb = 24, ys = pts.map(function(p){ return p.wert; });
    var lo = Math.min.apply(null, ys.concat(o.lo != null ? [o.lo] : [])), hi = Math.max.apply(null, ys.concat(o.hi != null ? [o.hi] : []));
    var span = (hi - lo) || Math.abs(hi) * 0.2 || 1; lo -= span * 0.12; hi += span * 0.12;
    var t0 = Date.parse(pts[0].datum + "T12:00:00"), t1 = Date.parse(pts[pts.length - 1].datum + "T12:00:00");
    var x = function(ds){ return pts.length < 2 || t1 === t0 ? (pl + (W - pl - pr) / 2) : pl + (Date.parse(ds + "T12:00:00") - t0) / (t1 - t0) * (W - pl - pr); };
    var y = function(v){ return pt + (hi - v) / (hi - lo) * (H - pt - pb); };
    var s = '<svg class="chart" viewBox="0 0 ' + W + " " + H + '" width="100%" role="img" aria-label="' + esc(o.alt) + '" xmlns="http://www.w3.org/2000/svg"><title>' + esc(o.alt) + "</title>";
    if(o.lo != null || o.hi != null){
      var by0 = y(o.hi != null ? o.hi : hi), by1 = y(o.lo != null ? o.lo : lo);
      s += '<rect x="' + pl + '" y="' + by0.toFixed(1) + '" width="' + (W - pl - pr) + '" height="' + Math.max(1, by1 - by0).toFixed(1) + '" fill="#e6efe3" stroke="#8fae88" stroke-width="0.8" stroke-dasharray="4 3"/>';
    }
    niceTicks(lo, hi).forEach(function(v){
      s += '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + y(v).toFixed(1) + '" y2="' + y(v).toFixed(1) + '" stroke="#e3e6eb" stroke-width="0.6"/>';
      s += '<text x="' + (pl - 5) + '" y="' + (y(v) + 3).toFixed(1) + '" text-anchor="end" font-size="9" fill="#555b66">' + esc(X.n(v, Math.abs(v) < 10 && v % 1 ? 1 : 0)) + "</text>";
    });
    s += '<polyline fill="none" stroke="#1f4e8c" stroke-width="1.6" points="' + pts.map(function(p){ return x(p.datum).toFixed(1) + "," + y(p.wert).toFixed(1); }).join(" ") + '"/>';
    pts.forEach(function(p, i){
      var out = p.status === "hi" || p.status === "lo", cx = x(p.datum), cy = y(p.wert);
      s += '<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="' + (out ? 4 : 3) + '" fill="' + (out ? "#9a1b1b" : "#1f4e8c") + '" stroke="#fff" stroke-width="1"/>';
      if(pts.length <= 8 || i === pts.length - 1 || i === 0){
        s += '<text x="' + cx.toFixed(1) + '" y="' + (cy - 7).toFixed(1) + '" text-anchor="middle" font-size="9" font-weight="' + (out ? "700" : "400") + '" fill="' + (out ? "#9a1b1b" : "#1a1d21") + '">' + esc((p.q || "") + X.n(p.wert, Math.abs(p.wert) < 10 && p.wert % 1 ? 1 : (p.wert % 1 ? 1 : 0))) + "</text>";
      }
    });
    s += '<text x="' + pl + '" y="' + (H - 6) + '" font-size="9" fill="#555b66">' + esc(X.date(pts[0].datum)) + "</text>";
    if(pts.length > 1) s += '<text x="' + (W - pr) + '" y="' + (H - 6) + '" text-anchor="end" font-size="9" fill="#555b66">' + esc(X.date(pts[pts.length - 1].datum)) + "</text>";
    return s + "</svg>";
  }
  function spark(vals){
    var v = vals.filter(isNum);
    if(v.length < 2) return "";
    var W = 110, H = 24, lo = Math.min.apply(null, v), hi = Math.max.apply(null, v), sp = (hi - lo) || 1, n = vals.length, pts = [];
    vals.forEach(function(x, i){ if(isNum(x)) pts.push((2 + i * (W - 4) / Math.max(1, n - 1)).toFixed(1) + "," + (H - 3 - (x - lo) / sp * (H - 6)).toFixed(1)); });
    return '<svg viewBox="0 0 ' + W + " " + H + '" width="' + W + '" height="' + H + '" role="img" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><polyline fill="none" stroke="#1f4e8c" stroke-width="1.4" points="' + pts.join(" ") + '"/></svg>';
  }

  /* ===================================================================
     HTML
     =================================================================== */
  var CSS = "@page{size:A4;margin:14mm 12mm 16mm 12mm}*{box-sizing:border-box}html{-webkit-print-color-adjust:exact;print-color-adjust:exact}" +
    "body{margin:0;background:#fff;color:#1a1d21;font:10pt/1.45 -apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif}" +
    ".page{max-width:186mm;margin:0 auto;padding:6mm 0 14mm}h1{font-size:19pt;line-height:1.2;margin:0 0 1.5mm}h2{font-size:12.5pt;margin:8mm 0 2mm;padding-bottom:1mm;border-bottom:1.5px solid #1a1d21;page-break-after:avoid}" +
    "h3{font-size:10.5pt;margin:4mm 0 1.5mm;page-break-after:avoid}p{margin:1.5mm 0}.sub{color:#3b414b;font-size:10pt}.small{font-size:8pt;color:#555b66}.box{border:1px solid #b8bec8;background:#f6f7f9;padding:2.4mm 3mm;margin:3mm 0;font-size:9pt}" +
    "table{width:100%;border-collapse:collapse;font-size:8.8pt;margin:1.5mm 0 3mm}th,td{text-align:left;padding:1.1mm 1.6mm;border-bottom:.5px solid #c9ced6;vertical-align:top}th{background:#eef0f4;font-weight:600}" +
    "tr{page-break-inside:avoid}td.n,th.n{text-align:right;font-variant-numeric:tabular-nums}td.n{white-space:nowrap}th{overflow-wrap:break-word;hyphens:auto}table.wide{font-size:7.8pt}table.wide th,table.wide td{padding:1mm 1.1mm;overflow-wrap:anywhere}.out{font-weight:700;color:#9a1b1b}.tag{display:inline-block;border:1px solid #8a919c;border-radius:2px;padding:0 1.2mm;font-size:7.5pt;margin-left:1mm;white-space:nowrap}" +
    ".chartbox{page-break-inside:avoid;margin:2mm 0 4mm}.chart{display:block;max-width:100%;height:auto}.cols{display:grid;grid-template-columns:1fr 1fr;gap:0 6mm}.kv td:first-child{width:38%;color:#3b414b}.fuss{margin-top:9mm;padding-top:2.5mm;border-top:1px solid #8a919c;font-size:8.3pt;color:#3b414b}" +
    ".lauf{position:fixed;left:0;right:0;bottom:0;font-size:7.5pt;color:#555b66;border-top:.5px solid #c9ced6;padding:1mm 0;background:#fff}@media screen{.lauf{display:none}body{background:#e9ecf1}.page{background:#fff;padding:10mm 12mm;margin:6mm auto;box-shadow:0 1px 6px rgba(0,0,0,.15)}}@media print{.page{padding-bottom:10mm}}";

  function table(head, rows, o){
    o = o || {};
    var cls = ((o.cls ? o.cls + " " : "") + (o.num && o.num.length >= 5 ? "wide" : "")).trim();    /* ab 5 Zahlenspalten kleinere Schrift, Kopfzeilen umbrechen: die Tabelle bleibt in der Seitenbreite (A4-PDF) */
    var s = "<table" + (cls ? ' class="' + cls + '"' : "") + "><thead><tr>" + head.map(function(h, i){ return "<th" + (o.num && o.num.indexOf(i) >= 0 ? ' class="n"' : "") + ">" + esc(h) + "</th>"; }).join("") + "</tr></thead><tbody>";
    rows.forEach(function(r){ s += "<tr>" + r.map(function(c, i){ return "<td" + (o.num && o.num.indexOf(i) >= 0 ? ' class="n"' : "") + ">" + (c == null ? "" : c) + "</td>"; }).join("") + "</tr>"; });
    return s + "</tbody></table>";
  }
  function refText(lo, hi, X){
    var n = function(v){ return X.n(v, v % 1 ? (Math.abs(v) < 10 ? 2 : 1) : 0); };
    if(lo != null && hi != null) return n(lo) + "–" + n(hi);
    if(hi != null) return "< " + n(hi);
    if(lo != null) return "> " + n(lo);
    return "";
  }
  function valText(w, X){ return esc((w.q || "") + X.n(w.wert, w.wert % 1 ? (Math.abs(w.wert) < 10 ? 2 : 1) : 0)); }
  function lageHtml(l, X){
    if(!l) return "";
    var L = X.L, h = l.stunden, zeit = h >= 48 ? L("report.lage.tage", {n: X.n(Math.round(h / 24 * 10) / 10, 1)}) : L("report.lage.std", {n: X.n(Math.round(h), 0)});
    return esc(L("report.lage.text", {praeparat: l.praeparat, zeit: zeit}) + (l.lage ? " (" + L("report.lage." + l.lage) + ")" : "") + (l.ca ? " " + L("report.lage.ca") : ""));
  }

  var SEC = {};

  SEC.stammdaten = function(s, X){
    var L = X.L, rows = [];
    if(s.name) rows.push([esc(L("report.sd.name")), esc(s.name)]);
    if(s.geburtsdatum) rows.push([esc(L("report.sd.geburtsdatum")), esc(X.date(s.geburtsdatum))]);
    if(s.alter != null) rows.push([esc(L("report.sd.alter")), esc(L("report.sd.jahre", {n: s.alter}))]);
    if(s.geschlecht) rows.push([esc(L("report.sd.geschlecht")), esc(L("report.sd.g." + s.geschlecht))]);
    if(s.groesse_cm != null) rows.push([esc(L("report.sd.groesse")), esc(X.n(s.groesse_cm, 0) + " cm")]);
    if(s.gewicht_akt) rows.push([esc(L("report.sd.gewicht")), esc(X.n(s.gewicht_akt.wert, 1) + " kg (" + X.date(s.gewicht_akt.datum) + ")")]);
    if(!rows.length) return '<p class="small">' + esc(L("report.leer")) + "</p>";
    return "<table class=\"kv\"><tbody>" + rows.map(function(r){ return "<tr><td>" + r[0] + "</td><td>" + r[1] + "</td></tr>"; }).join("") + "</tbody></table>";
  };

  SEC.medikation = function(s, X){
    var L = X.L, list = s.eintraege || [];
    if(!list.length) return '<p class="small">' + esc(L("report.med.leer")) + "</p>";
    var rows = list.map(function(i){
      var prod = (i.marke ? esc(i.marke) : "") + (i.marke && i.produkt ? ", " : "") + (i.produkt ? esc(i.produkt) : ""), dos = [i.dosierung, i.form].filter(Boolean).map(esc).join(", ");
      var kombi = i.kombi ? ' <span class="tag">' + esc(L("report.med.kombi")) + "</span>" : "";
      var zut = i.kombi ? '<div class="small">' + esc(L("report.med.enthaelt")) + ": " + i.zutaten.map(function(z){ return esc(z.name + (z.menge ? " " + z.menge : "")); }).join("; ") + "</div>" : "";
      return ["<strong>" + esc(i.name) + "</strong>" + kombi + zut, prod || "–", dos || "–", esc(i.seit || "–"), esc(i.zweck || "–"),
        esc(L("report.med.kat." + (i.kategorie === "Medikament" ? "med" : "supp")) + (i.status === "unregelmaessig" ? ", " + L("report.med.unregelmaessig") : ""))];
    });
    return table([L("report.med.name"), L("report.med.produkt"), L("report.med.dosierung"), L("report.med.seit"), L("report.med.zweck"), L("report.med.art")], rows) +
      '<p class="small">' + esc(L("report.med.hinweis")) + "</p>";
  };

  SEC.injektionen = function(s, X){
    var L = X.L, out = "";
    if(!s.eintraege.length && !s.dosis.length) return '<p class="small">' + esc(L("report.inj.leer")) + "</p>";
    if(s.zusammen.length){
      out += table([L("report.inj.praeparat"), L("report.inj.anzahl"), L("report.inj.erste"), L("report.inj.letzte"), L("report.inj.abstand")],
        s.zusammen.map(function(z){ return [esc(z.praeparat), esc(String(z.n)), esc(X.date(z.erste)), esc(X.date(z.letzte)), z.abstand_tage == null ? "–" : esc(L("report.inj.tage", {n: X.n(z.abstand_tage, 1)}))]; }), {num: [1]});
    }
    if(s.eintraege.length){
      out += "<h3>" + esc(L("report.inj.liste")) + "</h3>" + table([L("report.datum"), L("report.inj.praeparat"), L("report.inj.dosis"), L("report.inj.stelle"), L("report.notiz")],
        s.eintraege.map(function(i){ return [esc(X.date(i.datum) + (i.zeit ? " " + i.zeit : "")), esc(i.praeparat), esc(i.dosis || "–"), esc(i.stelle || "–"), esc(i.notiz || "")]; }));
    }
    if(s.dosis.length) out += "<h3>" + esc(L("report.inj.dosisaend")) + "</h3>" + doseTable(s.dosis, X);
    return out;
  };
  function doseTable(list, X){
    var L = X.L;
    return table([L("report.datum"), L("report.inj.mittel"), L("report.inj.dosis"), L("report.notiz")], list.map(function(x){ return [esc(X.date(x.datum)), esc(x.mittel), esc(x.dosis || "–"), esc(x.notiz || "")]; }));
  }

  SEC.blutwerte = function(s, X){
    var L = X.L, out = "";
    if(!s.abnahmen.length) return '<p class="small">' + esc(L("report.blut.leer")) + "</p>";
    var anyLage = false;
    s.abnahmen.forEach(function(a){
      if(a.lage) anyLage = true;
      out += '<h3>' + esc(L("report.blut.abnahme", {datum: X.date(a.datum)})) + (a.labor ? " · " + esc(a.labor) : "") + "</h3>";
      if(a.lage) out += '<p class="small">' + lageHtml(a.lage, X) + "</p>";
      out += table([L("report.blut.marker"), L("report.blut.wert"), L("report.blut.einheit"), L("report.blut.referenz"), L("report.blut.markierung")],
        a.zeilen.map(function(z){
          var flag = z.status === "hi" ? '<span class="out">' + esc(L("report.blut.ueber")) + "</span>" : z.status === "lo" ? '<span class="out">' + esc(L("report.blut.unter")) + "</span>" : "";
          var ref = refText(z.ref_lo, z.ref_hi, X);
          var name = esc(mName(z.marker, z.name, X)) + (z.kontext ? '<div class="small">' + esc(z.kontext) + "</div>" : "") + (z.notiz ? '<div class="small">' + esc(z.notiz) + "</div>" : "");
          return [name, '<span class="' + (flag ? "out" : "") + '">' + valText(z, X) + "</span>", esc(z.einheit), ref ? esc(ref) + ' <span class="small">(' + esc(z.labor_ref ? L("report.blut.q.labor") : L("report.blut.q.richtwert")) + ")</span>" : "–", flag];
        }), {num: [1]});
    });
    if(anyLage) out += '<p class="small">' + esc(L("report.lage.erkl")) + "</p>";
    if(s.diagramme.length){
      out += "<h3>" + esc(L("report.blut.verlauf")) + "</h3>" + '<p class="small">' + esc(L("report.blut.verlauf.erkl")) + "</p>";
      s.diagramme.forEach(function(c){
        var ref = refText(c.ref_lo, c.ref_hi, X);
        var cn = mName(c.marker, c.name, X);
        out += '<div class="chartbox"><strong>' + esc(cn) + "</strong> <span class=\"small\">" + esc(c.einheit) + (ref ? " · " + esc(L("report.blut.referenz")) + " " + esc(ref) + " (" + esc(c.ref_quelle === "Richtwert" ? L("report.blut.q.richtwert") : L("report.blut.q.labor")) + ")" : "") + "</span>" +
          lineChart(c.punkte, {lo: c.ref_lo, hi: c.ref_hi, alt: L("report.blut.chart.alt", {marker: cn})}, X) + "</div>";
      });
      if(s.gekuerzt) out += '<p class="small">' + esc(L("report.blut.gekuerzt", {n: s.auffaellig_marker, m: s.diagramme.length})) + "</p>";
    }
    return out;
  };

  /* Leere Perioden am Anfang und Ende weglassen (innen bleiben sie sichtbar). has(index) sagt, ob die Periode Werte hat; byObj: Liste von Objekten statt Schlüsseln */
  function trimRange(list, has){
    var a = 0, b = list.length - 1;
    while(a <= b && !has(a)) a++;
    while(b >= a && !has(b)) b--;
    return list.slice(a, b + 1);
  }
  var VKEY = {ruhepuls: "report.vital.ruhepuls", hrv: "report.vital.hrv", gewicht: "report.vital.gewicht", kfa: "report.vital.kfa", schritte: "report.vital.schritte", schlaf: "report.vital.schlaf", spo2: "report.vital.spo2", vo2max: "report.vital.vo2max", glu: "report.vital.glu"};
  function periodLabel(key, gran, X){ return gran === "woche" ? X.dm(key) : X.month(key + "-01"); }

  SEC.vital = function(s, X){
    var L = X.L, out = "";
    if(!s.reihen.length && !s.blutdruck && !s.koerper.length && !s.griffkraft.length) return '<p class="small">' + esc(L("report.vital.leer")) + "</p>";
    if(s.reihen.length || s.blutdruck){
      var sum = s.reihen.map(function(r){
        return [esc(L(VKEY[r.key])), esc(X.n(r.mittel, r.dec) + (r.einheit ? " " + r.einheit : "")), esc(X.n(r.min, r.dec) + "–" + X.n(r.max, r.dec)), esc(String(r.n)), spark(r.perioden)];
      });
      if(s.blutdruck) sum.push([esc(L("report.vital.bp")), esc(s.blutdruck.sys + "/" + s.blutdruck.dia + " mmHg"), esc(s.blutdruck.sys_min + "–" + s.blutdruck.sys_max + " / " + s.blutdruck.dia_min + "–" + s.blutdruck.dia_max), esc(String(s.blutdruck.n)),
        spark(s.blutdruck.perioden.map(function(p){ return p ? p.sys : null; }))]);
      out += table([L("report.vital.reihe"), L("report.vital.mittel"), L("report.vital.spanne"), L("report.vital.n"), L("report.vital.verlauf")], sum, {num: [1, 3]});
      out += '<p class="small">' + esc(L("report.vital.erkl")) + "</p>";
      /* Perioden-Tabelle: eine Zeile je Woche oder Monat */
      var cols = s.reihen.filter(function(r){ return ["ruhepuls", "hrv", "gewicht", "schritte", "schlaf"].indexOf(r.key) >= 0; }), head = [L(s.gran === "woche" ? "report.vital.woche" : "report.vital.monat")].concat(cols.map(function(r){ return L(VKEY[r.key]); }));
      if(s.blutdruck) head.push(L("report.vital.bp"));
      var has = function(i){ return cols.some(function(c){ return c.perioden[i] != null; }) || !!(s.blutdruck && s.blutdruck.perioden[i]); };
      var rows = trimRange(s.perioden, has).map(function(k){
        var i = s.perioden.indexOf(k), r = [esc(periodLabel(k, s.gran, X))];
        cols.forEach(function(c){ r.push(c.perioden[i] == null ? "–" : esc(X.n(c.perioden[i], c.dec))); });
        if(s.blutdruck){ var p = s.blutdruck.perioden[i]; r.push(p ? esc(Math.round(p.sys) + "/" + Math.round(p.dia)) : "–"); }
        return r;
      });
      var num = head.map(function(h, i){ return i; }).slice(1);
      out += "<h3>" + esc(L(s.gran === "woche" ? "report.vital.wochenmittel" : "report.vital.monatsmittel")) + "</h3>" + table(head, rows, {num: num});
    }
    if(s.koerper.length){
      out += "<h3>" + esc(L("report.vital.koerper")) + "</h3>" + table([L("report.datum"), L("report.vital.quelle"), L("report.vital.kfa"), L("report.vital.ffm"), L("report.vital.muskel"), L("report.vital.viszeral"), L("report.vital.taille")],
        s.koerper.map(function(k){
          return [esc(X.date(k.datum)), esc(k.quelle ? L("report.vital.q." + k.quelle) : "–"), k.koerperfett_pct == null ? "–" : esc(X.n(k.koerperfett_pct, 1) + " %"), k.fettfreie_masse_kg == null ? "–" : esc(X.n(k.fettfreie_masse_kg, 1) + " kg" + (k.ffmi != null ? " (FFMI " + X.n(k.ffmi, 1) + ")" : "")),
            k.skelettmuskel_kg == null ? "–" : esc(X.n(k.skelettmuskel_kg, 1) + " kg"), k.viszeralfett_wert == null ? "–" : esc(X.n(k.viszeralfett_wert, 1) + (k.viszeralfett_einheit ? " " + k.viszeralfett_einheit : "")), k.taille_cm == null ? "–" : esc(X.n(k.taille_cm, 1) + " cm")];
        }), {num: [2, 3, 4, 5, 6]});
    }
    if(s.griffkraft.length){
      out += "<h3>" + esc(L("report.vital.griff")) + "</h3>" + table([L("report.datum"), L("report.vital.links"), L("report.vital.rechts")],
        s.griffkraft.map(function(g){ return [esc(X.date(g.datum)), g.links == null ? "–" : esc(X.n(g.links, 1) + " kg"), g.rechts == null ? "–" : esc(X.n(g.rechts, 1) + " kg")]; }), {num: [1, 2]});
    }
    return out;
  };

  SEC.training = function(s, X){
    var L = X.L;
    if(!s.einheiten && s.z2_min == null && s.schritte_mittel == null) return '<p class="small">' + esc(L("report.training.leer")) + "</p>";
    var kv = [[L("report.training.einheiten"), String(s.einheiten) + " (" + L("report.training.proWoche", {n: X.n(s.einheiten_pro_woche, 1)}) + ")"], [L("report.training.saetze"), String(s.saetze)]];
    if(s.z2_min != null) kv.push([L("report.training.z2"), L("report.training.min", {n: X.n(s.z2_min, 0)}) + " (" + L("report.training.minProWoche", {n: X.n(s.z2_pro_woche, 0)}) + ")"]);
    if(s.schritte_mittel != null) kv.push([L("report.training.schritte"), X.n(s.schritte_mittel, 0)]);
    var out = '<table class="kv"><tbody>' + kv.map(function(r){ return "<tr><td>" + esc(r[0]) + "</td><td>" + esc(r[1]) + "</td></tr>"; }).join("") + "</tbody></table>";
    var showZ2 = s.z2_min != null, head = [L(s.gran === "woche" ? "report.vital.woche" : "report.vital.monat"), L("report.training.einheiten"), L("report.training.saetze")];
    if(showZ2) head.push(L("report.training.z2"));
    var act = function(i){ var p = s.perioden[i]; return p.einheiten > 0 || p.saetze > 0 || (p.z2_min != null && p.z2_min > 0); };
    out += table(head, trimRange(s.perioden, function(i){ return act(i); }, true).map(function(p){ var r = [esc(periodLabel(p.key, s.gran, X)), String(p.einheiten), String(p.saetze)]; if(showZ2) r.push(p.z2_min == null ? "–" : esc(String(p.z2_min))); return r; }), {num: showZ2 ? [1, 2, 3] : [1, 2]});
    return out + '<p class="small">' + esc(L("report.training.erkl")) + "</p>";
  };

  SEC.befinden = function(s, X){
    var L = X.L;
    if(!s.tage) return '<p class="small">' + esc(L("report.befinden.leer")) + "</p>";
    var out = '<p class="small">' + esc(L("report.befinden.tage", {n: s.tage})) + "</p>";
    out += table([L("report.befinden.dim"), L("report.befinden.mittel"), L("report.befinden.n"), L("report.befinden.skala")],
      s.dimensionen.map(function(d){
        var lab = d.label || L("wb.dim." + d.key);
        return [esc(lab), esc(X.n(d.mittel, 1)), esc(String(d.n)), esc(L(d.invers ? "wb.scale.inv" : "wb.scale.norm"))];
      }), {num: [1, 2]});
    if(s.symptome.length) out += "<h3>" + esc(L("report.befinden.symptome")) + "</h3>" + table([L("report.befinden.tag"), L("report.befinden.haeufig")], s.symptome.map(function(t){ return [esc(t.tag), esc(L("report.befinden.tage_n", {n: t.n}))]; }), {num: [1]});
    return out + '<p class="small">' + esc(L("report.befinden.erkl")) + "</p>";
  };

  SEC.ereignisse = function(s, X, data){
    var L = X.L, out = "";
    if(!s.experimente.length && !s.notizen.length && !(s.dosis.length && data.abschnitte.indexOf("injektionen") < 0)) return '<p class="small">' + esc(L("report.ereig.leer")) + "</p>";
    if(s.experimente.length){
      out += "<h3>" + esc(L("report.ereig.experimente")) + "</h3>" + table([L("report.ereig.titel"), L("report.ereig.zeitraum"), L("report.ereig.status"), L("report.ereig.ziele"), L("report.ereig.stoer")],
        s.experimente.map(function(e){
          var st = e.stoerfaktoren.map(function(f){ return esc(X.date(f.datum) + ": " + L("report.stoer." + f.art) + (f.notiz ? " (" + f.notiz + ")" : "")); }).join("<br>");
          return ["<strong>" + esc(e.titel) + "</strong>" + (e.intervention ? '<div class="small">' + esc(e.intervention) + "</div>" : ""), esc(X.date(e.start) + " – " + (e.ende ? X.date(e.ende) : L("report.ereig.offen"))),
            esc(L("report.ereig.s." + (e.status || "laeuft"))), esc(e.ziele.join(", ")), st || "–"];
        })) + '<p class="small">' + esc(L("report.ereig.erkl")) + "</p>";
    }
    if(s.notizen.length) out += "<h3>" + esc(L("report.ereig.notizen")) + "</h3>" + table([L("report.datum"), L("report.notiz")], s.notizen.map(function(n){ return [esc(X.date(n.datum)), esc(n.text) + (n.bezug ? ' <span class="small">(' + esc(n.bezug) + ")</span>" : "")]; }));
    if(s.dosis.length && data.abschnitte.indexOf("injektionen") < 0) out += "<h3>" + esc(L("report.inj.dosisaend")) + "</h3>" + doseTable(s.dosis, X);
    return out;
  };

  SEC.fragen = function(s, X){
    var L = X.L;
    if(!s.length) return "";
    var ki = s.some(function(f){ return f.von === "ki"; });
    return "<ol>" + s.map(function(f){ return "<li>" + esc(f.text) + (f.von === "ki" ? ' <span class="tag">' + esc(L("report.fragen.ki")) + "</span>" : "") + "</li>"; }).join("") + "</ol>" +
      (ki ? '<p class="small">' + esc(L("report.fragen.ki.erkl")) + "</p>" : "");
  };

  R.html = function(data, lang){
    lang = lang || (data && data.meta && data.meta.lang) || appLang();
    var X = ctxLang(lang), L = X.L, m = data.meta, titel = m.titel || L("report.titel");
    /* Die Literale für Dokumentkopf und Rumpf sind geteilt: der Artifact-Build prüft, dass das Fragment diese Zeichenfolgen nicht als Text enthält (test/artifact/build.spec.mjs) */
    var out = "<!" + 'doctype html><html lang="' + esc(lang) + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>' + esc(titel) + "</title><style>" + CSS + "</style></head><" + "body>";
    var fuss = L("report.fuss", {version: m.version || "", datum: X.date(m.erstellt)});
    out += '<div class="lauf">' + esc(L("report.fuss.kurz")) + "</div><main class=\"page\">";
    out += "<header><h1>" + esc(titel) + '</h1><div class="sub">' + esc(L("report.zeitraum", {von: X.date(m.von), bis: X.date(m.bis)})) + " · " + esc(L("report.erstellt", {datum: X.date(m.erstellt)})) + "</div>";
    out += '<div class="box"><strong>' + esc(L("report.hinweis.kopf")) + "</strong> " + esc(L("report.hinweis.text")) + "</div></header>";
    data.abschnitte.forEach(function(sec){
      var d = data[sec];
      if(sec === "fragen" && (!d || !d.length)) return;
      var body;
      if(d && d.fehler) body = '<p class="small">' + esc(L("report.fehler")) + "</p>";
      else body = SEC[sec](d, X, data);
      out += "<section><h2>" + esc(L("report.sec." + sec)) + "</h2>" + body + "</section>";
    });
    out += '<footer class="fuss">' + esc(fuss) + "</footer></main></body></html>";
    return out;
  };

  /* ===================================================================
     Metadaten reports/{id}
     =================================================================== */
  R.list = async function(){
    var d = await db(); if(!d) return [];
    return (await allDocs(d, "reports")).sort(function(a, b){ return (b.t || 0) - (a.t || 0); });
  };
  R.get = async function(id){ var d = await db(); return d ? oneDoc(d, "reports/" + id) : null; };
  R.remove = async function(id){ var d = await db(); if(d) await d.doc("reports/" + id).delete(); try{ BL.emit("report", {id: id, removed: true}); }catch(e){} };
  function uid(){ return BL.guard && BL.guard.id ? BL.guard.id() : Math.random().toString(36).slice(2, 8); }
  function filenameOf(meta, ext){ return "baseline-report-" + (meta.bis || ymd()) + "." + ext; }
  R.filename = filenameOf;

  R.create = async function(o){
    o = o || {};
    var lang = o.lang || o.sprache || appLang();
    await preload(lang);
    var data = await R.collect({von: o.von, bis: o.bis, abschnitte: o.abschnitte, stammdaten: o.stammdaten, lang: lang, fragen: o.fragen, titel: o.titel});
    var html = R.html(data, lang);
    var d = await db(), id = o.id || uid();
    if(d){
      var old = o.id ? await oneDoc(d, "reports/" + o.id) : null;
      var meta = Object.assign({}, old || {}, {id: id, t: Date.now(), von: data.meta.von, bis: data.meta.bis, abschnitte: data.abschnitte, sprache: lang, stammdaten: !!o.stammdaten,
        fragen: data.fragen || (old && old.fragen) || [], titel: o.titel || (old && old.titel) || "", quelle: (old && old.quelle) || o.quelle || "app", status: "erstellt"});
      await d.doc("reports/" + id).set(JSON.parse(JSON.stringify(meta)));
    }
    try{ BL.emit("report", {id: id}); }catch(e){}
    return {id: id, html: html, data: data};
  };

  /* ===================================================================
     PDF, Teilen
     =================================================================== */
  function pdfPlugin(){ var c = window.Cap; return c && c.isNative && c.PdfGenerator && typeof c.PdfGenerator.fromData === "function" ? c.PdfGenerator : null; }
  R.pdfAvailable = function(){ return !!pdfPlugin(); };
  R.toPdf = async function(html, filename){
    filename = filename || "baseline-report.pdf";
    var pg = pdfPlugin();
    if(pg){
      try{
        var r = await pg.fromData({data: html, documentSize: "A4", orientation: "portrait", type: "base64", fileName: filename.replace(/\.pdf$/i, "")});
        var b64 = r && (r.base64 || r.pdf || r.data);
        if(b64){
          var sv = await BL.files.saveBase64({filename: filename, data: b64, mime: "application/pdf"});
          return {ok: !!(sv && sv.ok !== false), via: "pdf", canceled: !!(sv && sv.canceled)};
        }
      }catch(e){ console.warn("Report: PDF-Erzeugung fehlgeschlagen, weiche auf HTML aus", e); }
    } else if(BL.target !== "artifact" && !(window.Cap && window.Cap.isNative)){
      /* Web: neues Fenster, dort der Druckdialog (als PDF speichern möglich) */
      try{
        var w = window.open("", "_blank");
        if(w && w.document){
          w.document.open(); w.document.write(html); w.document.close();
          setTimeout(function(){ try{ w.focus(); w.print(); }catch(e){} }, 400);
          return {ok: true, via: "print"};
        }
      }catch(e){ /* Fenster blockiert: Datei */ }
    }
    var f = await BL.files.saveText({filename: filename.replace(/\.pdf$/i, ".html"), data: html, mime: "text/html"});
    return {ok: !!(f && f.ok !== false), via: "download", canceled: !!(f && f.canceled)};
  };

  R.share = async function(what, o){
    o = o || {};
    var html = typeof what === "string" && /^\s*<!doc[t]ype html/i.test(what) ? what : null, meta = null;
    if(!html){
      var m = await R.get(String(what));
      if(!m) throw new Error("Report nicht gefunden");
      meta = m;
      var res = await R.create({id: m.id, von: m.von, bis: m.bis, abschnitte: m.abschnitte, stammdaten: m.stammdaten, lang: m.sprache, fragen: m.fragen, titel: m.titel});
      html = res.html;
    }
    var base = meta || {bis: o.bis || ymd()};
    if(o.format === "html"){
      var f = await BL.files.saveText({filename: o.filename || filenameOf(base, "html"), data: html, mime: "text/html"});
      return {ok: !!(f && f.ok !== false), via: "download", canceled: !!(f && f.canceled)};
    }
    return R.toPdf(html, o.filename || filenameOf(base, "pdf"));
  };

  /* ===================================================================
     Fragen an den Arzt (optional, KI)
     =================================================================== */
  function compactFacts(data, X){
    var L = X.L, lines = [];
    var b = data.blutwerte;
    if(b && b.abnahmen){
      b.abnahmen.slice(0, 3).forEach(function(a){
        var out = a.zeilen.filter(function(z){ return z.status === "hi" || z.status === "lo"; });
        if(out.length) lines.push("Abnahme " + a.datum + ", außerhalb des Referenzbereichs: " + out.map(function(z){ return z.name + " " + (z.q || "") + z.wert + " " + z.einheit + " (Referenz " + refText(z.ref_lo, z.ref_hi, X) + ", " + z.ref_quelle + ")"; }).join("; "));
        else lines.push("Abnahme " + a.datum + ": alle " + a.zeilen.length + " Werte im hinterlegten Referenzbereich");
      });
    }
    if(data.vital && data.vital.reihen) data.vital.reihen.forEach(function(r){
      var first = r.perioden.filter(isNum)[0], last = r.perioden.filter(isNum).slice(-1)[0];
      lines.push(L(VKEY[r.key]) + ": Mittel " + X.n(r.mittel, r.dec) + " " + r.einheit + ", Verlauf der Periodenmittel von " + X.n(first, r.dec) + " zu " + X.n(last, r.dec));
    });
    if(data.vital && data.vital.blutdruck) lines.push("Blutdruck: Mittel " + data.vital.blutdruck.sys + "/" + data.vital.blutdruck.dia + " mmHg bei " + data.vital.blutdruck.n + " Messungen");
    if(data.medikation && data.medikation.eintraege) lines.push("Aktive Liste: " + data.medikation.eintraege.slice(0, 25).map(function(i){ return i.name; }).join(", "));
    if(data.ereignisse && data.ereignisse.experimente) data.ereignisse.experimente.forEach(function(e){ lines.push("Selbstversuch: " + e.titel + " (" + e.start + (e.ende ? " bis " + e.ende : ", läuft") + ")"); });
    if(data.befinden && data.befinden.dimensionen) data.befinden.dimensionen.forEach(function(d){ lines.push("Befinden " + (d.label || d.key) + ": Mittel " + X.n(d.mittel, 1) + " von 5 an " + d.n + " Tagen"); });
    if(data.befinden && data.befinden.symptome && data.befinden.symptome.length) lines.push("Symptom-Tags: " + data.befinden.symptome.map(function(t){ return t.tag + " (" + t.n + ")"; }).join(", "));
    return lines.join("\n");
  }
  R.fragenKI = async function(o){
    o = o || {};
    var lang = o.lang || (o.data && o.data.meta && o.data.meta.lang) || appLang();
    await preload(lang);
    var X = ctxLang(lang), facts = compactFacts(o.data || {meta: {}, abschnitte: []}, X);
    var langName = BL.i18n && BL.i18n.langName ? BL.i18n.langName(lang) : lang;
    var system = "Du hilfst einer Person, ein Arztgespräch vorzubereiten. Formuliere ausschließlich Fragen, die die Person ihrer Ärztin oder ihrem Arzt stellen kann, aus Sicht der Person (ich, mein, meine). " +
      "Jede Zeile ist eine einzelne Frage und endet mit einem Fragezeichen. Keine Empfehlungen, keine Diagnosen, keine Therapie- oder Dosierungsvorschläge, keine Aussagen darüber, was die Werte bedeuten. " +
      "Beziehe dich nur auf die gelieferten Daten (Werte außerhalb des Referenzbereichs, auffällige Verläufe, laufende Selbstversuche, Befinden). Höchstens " + MAX_FRAGEN + " Fragen. " +
      "Antworte nur mit einer JSON-Liste von Zeichenketten in der Sprache " + langName + " (" + lang + "), ohne weiteren Text.";
    var r = await BL.ai.ask({purpose: "report", system: system, messages: [{role: "user", content: "Daten aus dem Zeitraum " + ((o.data && o.data.meta && o.data.meta.von) || "") + " bis " + ((o.data && o.data.meta && o.data.meta.bis) || "") + ":\n" + (facts || "(keine Daten)")}]});
    return R.parseFragen(r && r.text);
  };
  /* Antwort des Modells -> höchstens 8 Fragen, jede mit Fragezeichen am Ende (JSON-Liste oder Zeilen) */
  R.parseFragen = function(text){
    var s = String(text || "").trim(), list = null, m;
    m = s.match(/\[[\s\S]*\]/);
    if(m){ try{ var j = JSON.parse(m[0]); if(Array.isArray(j)) list = j; }catch(e){} }
    if(!list) list = s.split(/\n+/);
    return list.map(function(x){ return String(x == null ? "" : x).replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").replace(/^["„“]|["“”]$/g, "").trim(); })
      .filter(function(x){ return x.length > 5 && /\?\s*$/.test(x); }).slice(0, MAX_FRAGEN);
  };
})();
