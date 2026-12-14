/* ===================================================================
   BL.toolsWrite – Coach-Werkzeuge zum Eintragen (PLAN-STUFE2 F0/F11). Besitzer: C1.
   Direkte Werkzeuge (mutates + direct + before): log_day, log_meal, log_wellbeing, log_intake, log_injection, log_measurement, log_set, log_session, add_note, log_eeg_night (Muse-Schlafnacht, PLAN-EEG-SCHLAF 3.4).
     Sie schreiben sofort; BL.guard.wrapTools (33-guardrails.js) sichert vorher die betroffenen Dokumente und legt ein Journal an, der Nutzer kann bis 24 h zurücknehmen.
     before(input) nennt die Dokumentpfade (und darf die Eingabe mit _id/_sid ergänzen, damit execute dieselben Ids nimmt). Mit Anhang, über den Connector
     oder bei ausgeschaltetem Schalter wird daraus eine Vorschlagskarte; execute läuft dann erst nach „Übernehmen“ (ohne before, deshalb ohne _id).
   Vorschläge (mutates, nie direkt): propose_change, propose_delete (Allowlist-Collections), propose_experiment, propose_report, propose_reminder, propose_nutrition_profile (P2: Ernährungsprofil, Ziele berechnet BL.nutri), propose_geraetestufen (Stufen-Auto: Gewichtsstufen aus Text oder Foto, mitAnhang).
   Lesend: get_wellbeing, get_intake, get_injections, get_experiments, get_experiment, get_longevity, get_measurements, get_reminders, get_notes.
   Die Funktionen von C3 (BL.intake/injections/wellbeing) und C5 (BL.measure) werden zur Laufzeit gesucht; fehlen sie, meldet das Werkzeug das als Fehler.
   =================================================================== */
(function(){
  "use strict";
  /* Text über BL.t mit deutschem Rückfall (Schlüssel stehen in src/i18n/parts/coach.*.json) */
  function tr(key, params, de){
    var s = key;
    try{ if(BL.t) s = BL.t(key, params); }catch(e){}
    if(s && s !== key) return s;
    s = String(de == null ? key : de);
    if(params) Object.keys(params).forEach(function(k){ s = s.split("{" + k + "}").join(String(params[k])); });
    return s;
  }
  function today(){ return isoDaysAgo(0); }
  function fail(msg){ return new Error(msg); }
  function isYmd(s){ return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s + "T12:00:00")) && new Date(s + "T12:00:00").toISOString().slice(0, 10) === s; }
  /** Datum prüfen (Standard heute): gültiges JJJJ-MM-TT, nicht in der Zukunft, nicht vor 2000 */
  function chkDate(d){
    if(d == null || d === "") return today();
    if(!isYmd(d)) throw fail("Datum muss JJJJ-MM-TT sein, z. B. " + today());
    if(d > today()) throw fail("Das Datum liegt in der Zukunft.");
    if(d < "2000-01-01") throw fail("Das Datum liegt zu weit zurück.");
    return d;
  }
  function nowHm(){ var d = new Date(); return pad2(d.getHours()) + ":" + pad2(d.getMinutes()); }
  function isHm(s){ return typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s); }
  function numIn(v, lo, hi, label){
    var n = typeof v === "string" ? Number(String(v).replace(",", ".")) : v;
    if(typeof n !== "number" || !isFinite(n) || n < lo || n > hi) throw fail(label + " muss eine Zahl zwischen " + lo + " und " + hi + " sein.");
    return n;
  }
  function optNum(v, lo, hi, label){ return v == null || v === "" ? null : numIn(v, lo, hi, label); }
  function txt(v, max){ return String(v == null ? "" : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, max); }
  function dShort(iso){ return iso.slice(8, 10) + "." + iso.slice(5, 7) + "."; }
  function fold(s){
    s = String(s == null ? "" : s).toLowerCase().replace(/ß/g, "ss").replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue");
    try{ s = s.normalize("NFD").replace(/[̀-ͯ]/g, ""); }catch(e){}
    return s.replace(/[^a-z0-9]+/g, " ").trim();
  }
  function slug(s){ return fold(s).replace(/ /g, "_"); }
  function uid(){ return BL.guard && BL.guard.id ? BL.guard.id() : Math.random().toString(36).slice(2, 8); }
  async function db(){ return need(""); }
  async function getDoc(path){ var s = await db(), snap = await s.doc(path).get(); return snap.exists ? snap.data() : null; }
  function need2(obj, name){ if(!obj) throw fail(name + " ist in dieser App-Version noch nicht verfügbar."); return obj; }
  function oneLine(o){ try{ return JSON.stringify(o); }catch(e){ return String(o); } }

  /* ---------- Ernährung: Referenztag, Lebensmittel, Summen (Logik wie im Ernährungsmodul, er/script.js: macroSum/summeWarn/collectVl) ---------- */
  var MACRO_KEYS = ["kcal", "protein_g", "fett_g", "ges_fett_g", "kh_g", "zucker_g", "ballaststoffe_g", "salz_g"];
  var MACRO_SHORT = {kcal: "Energie", protein_g: "Protein", fett_g: "Fett", ges_fett_g: "Ges. Fett", kh_g: "KH", zucker_g: "Zucker", ballaststoffe_g: "Ballaststoffe", salz_g: "Salz"};
  function nnum(x){ return typeof x === "number" && isFinite(x) ? x : null; }
  function mealKey(m, i){ return (m && m.slot) || slug(String((m && m.name) || "")) || ("m" + (i == null ? 0 : i)); }
  function refMeals(t){ return (t && Array.isArray(t.mahlzeiten) ? t.mahlzeiten : []).filter(function(m){ return m && Array.isArray(m.items) && m.items.length; }); }
  function macroSum(items, foods){
    var sum = {}, missing = {}, unknown = [], nameOnly = 0, byId = {};
    foods.forEach(function(f){ byId[f.id] = f; });
    MACRO_KEYS.forEach(function(k){ sum[k] = 0; missing[k] = 0; });
    (items || []).forEach(function(it){
      var f = byId[it && it.ref];
      if(!f){ if(it && it.ref) unknown.push(it.ref); else if(it) nameOnly++; return; }
      var fac = nnum(it.f) || 0;
      MACRO_KEYS.forEach(function(k){ var v = nnum(f[k]); if(v === null) missing[k]++; else sum[k] += v * fac; });
    });
    sum.kcal = Math.round(sum.kcal);
    MACRO_KEYS.filter(function(k){ return k !== "kcal"; }).forEach(function(k){ sum[k] = Math.round(sum[k] * 10) / 10; });
    return {sum: sum, missing: missing, unknown: unknown, nameOnly: nameOnly};
  }
  function summeHinweis(r){
    var parts = ["Aus Lebensmittel-DB berechnet."];
    MACRO_KEYS.filter(function(k){ return r.missing[k] > 0; }).forEach(function(k){ parts.push(MACRO_SHORT[k] + " ist Untergrenze (bei " + r.missing[k] + " Lebensmitteln nicht deklariert)."); });
    if(r.unknown.length) parts.push(r.unknown.length + " Lebensmittel nicht in der Datenbank, als 0 gezählt: " + r.unknown.filter(function(x, i, a){ return a.indexOf(x) === i; }).join(", ") + ".");
    if(r.nameOnly) parts.push(r.nameOnly + " Eintrag/Einträge nur mit Namen (ohne Nährwerte), als 0 gezählt.");
    return parts.join(" ");
  }
  async function loadFoods(s){ return rows(await s.collection("lebensmittel").get()); }
  async function loadRef(s, id){
    var all = rows(await s.collection("beispieltag").get());
    if(id){
      var hit = all.filter(function(t){ return t.id === id || fold(t.titel) === fold(id); })[0];
      if(!hit) throw fail("Referenztag „" + id + "“ nicht gefunden. Vorhanden: " + (all.map(function(t){ return t.id; }).join(", ") || "keiner") + ".");
      return hit;
    }
    return all.filter(function(t){ return t.id === "standard"; })[0] || all[0] || null;
  }
  /** Eintrag {ref?, name?, f?, menge_text?} -> Eintrag im Format des Ernährungslogs ({ref,f,label} oder {name}) */
  function resolveItem(raw, foods){
    if(!isObj(raw)) throw fail("Jeder Eintrag braucht ref oder name.");
    var label = txt(raw.menge_text, 80), f = raw.f == null || raw.f === "" ? 1 : numIn(raw.f, 0.01, 50, "f (Portionen)");
    var byId = {}; foods.forEach(function(x){ byId[x.id] = x; });
    var ref = raw.ref ? String(raw.ref) : "";
    if(ref){
      if(!byId[ref]) throw fail("Lebensmittel „" + ref + "“ nicht in der Datenbank. " + similar(raw.name || ref, foods));
      return label ? {ref: ref, f: f, label: label} : {ref: ref, f: f};
    }
    var nm = txt(raw.name, 120); if(!nm) throw fail("Jeder Eintrag braucht ref oder name.");
    var q = fold(nm);
    var exact = foods.filter(function(x){ return fold(x.name) === q || x.id === q.replace(/ /g, "_"); });
    var hit = exact.length === 1 ? exact[0] : null;
    if(!hit && !exact.length){
      var part = foods.filter(function(x){ var n = fold(x.name); return q.length >= 3 && (n.indexOf(q) >= 0 || q.indexOf(n) >= 0 && n.length >= 4); });
      if(part.length === 1) hit = part[0];
      else if(part.length > 1) throw fail("„" + nm + "“ ist nicht eindeutig: " + part.slice(0, 6).map(function(x){ return x.name + " (ref " + x.id + ")"; }).join("; ") + ". Bitte ref angeben.");
    }
    if(hit) return label ? {ref: hit.id, f: f, label: label} : {ref: hit.id, f: f};
    return label ? {name: nm, label: label} : {name: nm};     /* unbekanntes Lebensmittel: nur als Name (ohne Nährwerte), das steht im summe_hinweis */
  }
  function similar(q, foods){
    var n = fold(q).split(" ")[0]; if(!n) return "";
    var c = foods.filter(function(x){ return fold(x.name).indexOf(n) >= 0; }).slice(0, 5).map(function(x){ return x.name + " (ref " + x.id + ")"; });
    return c.length ? "Ähnlich: " + c.join("; ") + "." : "";
  }
  function itemsOf(log){
    var out = [];
    ((log && log.mahlzeiten) || []).forEach(function(m){ ((m && m.items) || []).forEach(function(it){ out.push(it); }); });
    ((log && log.extra) || []).forEach(function(it){ out.push(it); });
    return out;
  }
  function itemList(items, foods){
    var by = {}; foods.forEach(function(x){ by[x.id] = x; });
    return items.map(function(it){ var n = it.ref && by[it.ref] ? by[it.ref].name : (it.name || it.ref || "?"); return (it.label ? it.label + " " : "") + n; });
  }
  function sumLine(sum){ return Math.round(sum.kcal) + " kcal, " + sum.protein_g + " g Protein, " + sum.ballaststoffe_g + " g Ballaststoffe"; }

  var T = {};     /* Werkzeugtabelle name -> Werkzeug */

  T.log_day = {name: "log_day", direct: true, mutates: true,
    description: "Trägt einen ganzen Ernährungstag ein (Tage mit auswerten:false gelten als nicht auswertbar): übernimmt die Mahlzeiten des Referenztags (Standard „standard“, siehe get_nutrition) abzüglich der ausgelassenen Mahlzeiten, dazu optionale Extras. Summen werden aus der Lebensmittel-Datenbank berechnet. Existiert für das Datum schon ein Tageslog, wird nichts überschrieben (dann log_meal oder propose_change). Automatisch gefüllte Tage (quelle auto) gelten als angenommen, nicht bestätigt; korrigieren per propose_change. Wird sofort gespeichert; der Nutzer kann bis 24 Stunden rückgängig machen.",
    inputSchema: {type: "object", properties: {
      datum: {type: "string", description: "JJJJ-MM-TT, Standard heute"},
      referenz: {type: "string", description: "Id des Referenztags, Standard standard"},
      ausgelassen: {type: "array", items: {type: "string"}, description: "Mahlzeiten des Referenztags, die an diesem Tag nicht stattfanden (Schlüssel oder Name)"},
      extra: {type: "array", items: {type: "object"}, description: "Zusätzlich Gegessenes: {ref? (Lebensmittel-Id), name?, f? (Portionen, Standard 1), menge_text?}"},
      notiz: {type: "string"}}},
    before: function(inp){ inp.datum = chkDate(inp.datum); return ["ernaehrung_log/" + inp.datum]; },
    preview: async function(inp){
      var r = await dayBuild(inp, true);
      return {titel: tr("coach.pv.tag", {d: dShort(r.doc.datum)}, "Ernährungstag {d}"), zeilen: r.lines, kind: "eintrag"};
    },
    execute: async function(inp){
      var r = await dayBuild(inp, false), s = await db();
      await s.doc("ernaehrung_log/" + r.doc.datum).set(clone(r.doc));
      return cap({ok: true, pfad: "ernaehrung_log/" + r.doc.datum, zusammenfassung: r.lines.join("; ")});
    }};
  /** Tagesdokument aus Referenztag, Lebensmitteln und Angaben bauen (rein, keine Store-Zugriffe; wirft bei unbekannter Mahlzeit). Auch für Auto-Füllen (core/78-autofill.js).
      {datum, ref, foods, ausgelassen?: string[], extra?: [{ref?, name?, f?, menge_text?}] (Rohform) oder extraFertig?: fertige Einträge, notiz?, quelle, extraFelder?: {geprueft?, auswerten?}} -> {doc, r (macroSum)}
      Wer ein Tagesdokument vollständig neu baut, muss die Marker auswerten und geprueft des vorhandenen Tages selbst weiterreichen (extraFelder); log_day schreibt nur, wenn kein Dokument existiert, log_meal klont das vorhandene. */
  function buildDayDoc(inp){
    var ref = inp.ref, foods = inp.foods || [];
    var all = refMeals(ref), skip = {}, want = Array.isArray(inp.ausgelassen) ? inp.ausgelassen : [];
    want.forEach(function(w){
      var hit = all.filter(function(m, i){ return mealKey(m, i) === w || fold(m.name) === fold(w) || m.slot === w; })[0];
      if(!hit) throw fail("Mahlzeit „" + w + "“ gibt es im Referenztag nicht. Vorhanden: " + all.map(function(m, i){ return mealKey(m, i) + " (" + (m.name || "") + ")"; }).join(", ") + ".");
      skip[mealKey(hit, all.indexOf(hit))] = 1;
    });
    var meals = [], ausgelassen = [];
    all.forEach(function(m, i){
      var k = mealKey(m, i);
      if(skip[k]){ ausgelassen.push(k); return; }
      var o = {name: String(m.name || k), zeit: String(m.zeit || ""), items: clone(m.items)};
      if(m.slot) o.slot = m.slot;
      meals.push(o);
    });
    var extra = Array.isArray(inp.extraFertig) ? clone(inp.extraFertig) : (Array.isArray(inp.extra) ? inp.extra : []).slice(0, 30).map(function(e){ return resolveItem(e, foods); });
    var r = macroSum(meals.reduce(function(a, m){ return a.concat(m.items); }, []).concat(extra), foods);
    var doc = {datum: inp.datum, referenz: ref.id, ausgelassen: ausgelassen, extra: extra, mahlzeiten: meals, summe: r.sum, summe_hinweis: summeHinweis(r), notiz: txt(inp.notiz, 500), quelle: inp.quelle || "coach", erfasst: new Date().toISOString()};
    var rv = nnum(ref.version); if(rv !== null) doc.referenz_version = rv;
    /* Marker des Tages (core/79-er-check.js): nur diese zwei Felder reicht der Aufrufer durch */
    if(isObj(inp.extraFelder)){
      if(typeof inp.extraFelder.geprueft === "string" && inp.extraFelder.geprueft) doc.geprueft = inp.extraFelder.geprueft.slice(0, 40);
      if(typeof inp.extraFelder.auswerten === "boolean") doc.auswerten = inp.extraFelder.auswerten;
    }
    return {doc: doc, r: r};
  }
  async function dayBuild(inp, forPreview){
    var s = await db(), datum = chkDate(inp.datum);
    var ex = await s.doc("ernaehrung_log/" + datum).get();
    if(ex.exists && !forPreview) throw fail("Für " + datum + " gibt es schon einen Tageseintrag. Ergänze mit log_meal oder ändere ihn per propose_change (Vorschlag).");
    var foods = await loadFoods(s), ref = await loadRef(s, inp.referenz ? String(inp.referenz) : "");
    if(!ref) throw fail("Es gibt noch keinen Referenztag (Ernährung, Beispieltag). Lege zuerst einen an oder nutze log_meal.");
    var b = buildDayDoc({datum: datum, ref: ref, foods: foods, ausgelassen: inp.ausgelassen, extra: inp.extra, notiz: inp.notiz, quelle: "coach"});
    var doc = b.doc, meals = doc.mahlzeiten, ausgelassen = doc.ausgelassen, extra = doc.extra, r = b.r;
    var lines = [tr("coach.pv.mahlzeiten", {n: meals.length, ref: ref.id}, "{n} Mahlzeiten aus dem Referenztag „{ref}“")];
    if(ausgelassen.length) lines.push(tr("coach.pv.ausgelassen", {x: ausgelassen.join(", ")}, "Ausgelassen: {x}"));
    if(extra.length) lines.push(tr("coach.pv.extra", {x: itemList(extra, foods).join(", ")}, "Extra: {x}"));
    lines.push(tr("coach.pv.summe", {x: sumLine(r.sum)}, "Summe: {x}"));
    if(ex.exists) lines.push(tr("coach.pv.vorhanden", null, "Für dieses Datum gibt es schon einen Eintrag, er wird nicht überschrieben."));
    return {doc: doc, lines: lines};
  }

  T.log_meal = {name: "log_meal", direct: true, mutates: true,
    description: "Ergänzt eine Mahlzeit oder einzelne Lebensmittel im Ernährungslog des Tages (Extras). Gibt es für das Datum noch kein Log, wird eines ohne Referenzmahlzeiten angelegt. Lebensmittel per ref (Id aus der Lebensmittel-Datenbank) oder name; unbekannte Namen werden nur als Text ohne Nährwerte gespeichert. Wird sofort gespeichert; der Nutzer kann bis 24 Stunden rückgängig machen.",
    inputSchema: {type: "object", properties: {
      datum: {type: "string", description: "JJJJ-MM-TT, Standard heute"},
      items: {type: "array", items: {type: "object"}, description: "[{ref? oder name?, f? (Portionen, Standard 1), menge_text? (z. B. 150 g)}], höchstens 20"},
      mahlzeit: {type: "string", description: "optional, z. B. Frühstück (wird dem Eintrag vorangestellt)"}}, required: ["items"]},
    before: function(inp){ inp.datum = chkDate(inp.datum); return ["ernaehrung_log/" + inp.datum]; },
    preview: async function(inp){
      var r = await mealBuild(inp);
      return {titel: tr("coach.pv.mahlzeit", {d: dShort(r.doc.datum)}, "Mahlzeit {d}"), zeilen: r.lines, kind: "eintrag"};
    },
    execute: async function(inp){
      var r = await mealBuild(inp), s = await db();
      await s.doc("ernaehrung_log/" + r.doc.datum).set(clone(r.doc));
      return cap({ok: true, pfad: "ernaehrung_log/" + r.doc.datum, zusammenfassung: r.lines.join("; ")});
    }};
  async function mealBuild(inp){
    var s = await db(), datum = chkDate(inp.datum), foods = await loadFoods(s);
    var items = Array.isArray(inp.items) ? inp.items : [];
    if(!items.length) throw fail("items fehlt: mindestens ein Lebensmittel angeben.");
    if(items.length > 20) throw fail("Höchstens 20 Lebensmittel je Aufruf.");
    var mz = txt(inp.mahlzeit, 40);
    var add = items.map(function(e){
      var it = resolveItem(e, foods);
      if(mz) it.label = it.label ? mz + " · " + it.label : mz;
      return it;
    });
    var snap = await s.doc("ernaehrung_log/" + datum).get(), doc;
    if(snap.exists){
      doc = clone(snap.data());
      doc.extra = (Array.isArray(doc.extra) ? doc.extra : []).concat(add);
    } else {
      var ref = await loadRef(s, ""), keys = ref ? refMeals(ref).map(function(m, i){ return mealKey(m, i); }) : [];
      doc = {datum: datum, referenz: ref ? ref.id : "", ausgelassen: keys, extra: add, mahlzeiten: [], notiz: "", quelle: "coach", erfasst: new Date().toISOString(), basis: "offen"};   /* basis offen: die Mahlzeiten der Vorlage fehlen noch (Auto-Füllen ergänzt sie) */
      var rv = ref ? nnum(ref.version) : null; if(rv !== null) doc.referenz_version = rv;
    }
    var r = macroSum(itemsOf(doc), foods);
    doc.summe = r.sum; doc.summe_hinweis = summeHinweis(r);
    var lines = [tr("coach.pv.extra", {x: itemList(add, foods).join(", ")}, "Extra: {x}"), tr("coach.pv.tagessumme", {x: sumLine(r.sum)}, "Tagessumme danach: {x}")];
    if(snap.exists) lines.push(tr("coach.pv.ergaenzt", null, "Ergänzt den vorhandenen Tageseintrag."));
    return {doc: doc, lines: lines};
  }

  /* ---------- Befinden, Einnahme, Injektion (Funktionen von C3 in 77-ext-log.js) ---------- */
  var DIM_DE = {energie: "Energie", stimmung: "Stimmung", stress: "Stress", libido: "Libido", verdauung: "Verdauung", haut: "Haut", schlafgefuehl: "Schlafgefühl", schmerzen: "Schmerzen"};
  var WB_DESC = "werte: {energie|stimmung|stress|libido|verdauung|haut|schlafgefuehl|schmerzen: 1-5} (1 = schlecht/niedrig, 5 = sehr gut/hoch; bei stress und schmerzen 1 = keine). symptome: [{tag, staerke? 1-3, text?}]. morgen: {kss? 1-9, erholt? 1-5, qualitaet? 1-5} (Morgen-Check, Schlafqualität).";
  T.log_wellbeing = {name: "log_wellbeing", direct: true, mutates: true,
    description: "Trägt das Befinden eines Tages ein (Befindens-Tagebuch) und mergt in ein vorhandenes Tagesdokument: vorhandene Werte bleiben. Nur Werte eintragen, die der Nutzer genannt hat; fehlt etwas, frage nach. Selbst erfasste Werte, keine Bewertung. " + WB_DESC + " Wird sofort gespeichert; der Nutzer kann bis 24 Stunden rückgängig machen.",
    inputSchema: {type: "object", properties: {
      datum: {type: "string", description: "JJJJ-MM-TT, Standard heute"},
      werte: {type: "object", description: "Dimension: 1-5"},
      symptome: {type: "array", items: {type: "object"}},
      notiz: {type: "string"},
      morgen: {type: "object", description: "{kss?, erholt?, qualitaet?}"}}},
    before: function(inp){ inp.datum = chkDate(inp.datum); return need2(BL.wellbeing, "Das Befindens-Tagebuch").paths(inp); },
    preview: function(inp){
      var w = isObj(inp.werte) ? inp.werte : {}, parts = Object.keys(w).map(function(k){ return tr("wb.dim." + k, null, DIM_DE[k] || k) + " " + w[k]; });
      var lines = [];
      if(parts.length) lines.push(parts.join(", "));
      if(Array.isArray(inp.symptome) && inp.symptome.length) lines.push(tr("coach.pv.symptome", {x: inp.symptome.map(function(x){ return x && x.tag ? x.tag : ""; }).filter(Boolean).join(", ")}, "Symptome: {x}"));
      if(isObj(inp.morgen)) lines.push(tr("coach.pv.morgen", {x: Object.keys(inp.morgen).map(function(k){ return k + " " + inp.morgen[k]; }).join(", ")}, "Morgen-Check: {x}"));
      if(inp.notiz) lines.push(tr("coach.pv.notiz", {x: txt(inp.notiz, 120)}, "Notiz: {x}"));
      return {titel: tr("coach.pv.befinden", {d: dShort(chkDate(inp.datum))}, "Befinden {d}"), zeilen: lines, kind: "eintrag"};
    },
    execute: async function(inp){
      var r = await need2(BL.wellbeing, "Das Befindens-Tagebuch").save(Object.assign({}, inp, {quelle: "coach"}));
      return cap({ok: true, pfad: (r && r.pfad) || "befinden/" + chkDate(inp.datum), zusammenfassung: oneLine(r && r.doc ? {werte: r.doc.werte, symptome: r.doc.symptome} : {})});
    }};

  T.log_intake = {name: "log_intake", direct: true, mutates: true,
    description: "Trägt eine Supplement-/Medikamenten-Einnahme ab: ein Einnahmepaket (zeit: Morgens, Mittags, Pre-Workout, Post Workout, Sleep oder eine weitere Einnahmezeit, die bei einem aktiven Eintrag steht, z. B. „Training abends“ – siehe zeiten in get_supplements) komplett oder einzelne Einträge daraus (items: Namen oder Ids aus get_supplements). Einträge mit festen Einnahmetagen (wochentage in get_supplements) gehören nur an diesen Tagen zum Paket. genommen=false markiert als nicht genommen. Wird sofort gespeichert; der Nutzer kann bis 24 Stunden rückgängig machen.",
    inputSchema: {type: "object", properties: {
      datum: {type: "string", description: "JJJJ-MM-TT, Standard heute"},
      zeit: {type: "string", description: "Morgens, Mittags, Pre-Workout, Post Workout, Sleep oder eine weitere Einnahmezeit eines aktiven Eintrags (Text wie gespeichert)"},
      items: {type: "array", items: {type: "string"}, description: "Namen oder Ids; ohne Angabe das ganze Paket"},
      genommen: {type: "boolean", description: "Standard true"}}, required: ["zeit"]},
    before: async function(inp){
      inp.datum = chkDate(inp.datum);
      var I = need2(BL.intake, "Das Einnahme-Log");
      return I.paths(inp, await I.loadItems());
    },
    preview: function(inp){
      var lines = [tr("coach.pv.paket", {z: inp.zeit, x: Array.isArray(inp.items) && inp.items.length ? inp.items.join(", ") : tr("coach.pv.alle", null, "alles aus dem Paket")}, "{z}: {x}")];
      if(inp.genommen === false) lines.push(tr("coach.pv.nichtgenommen", null, "als nicht genommen markiert"));
      return {titel: tr("coach.pv.einnahme", {d: dShort(chkDate(inp.datum))}, "Einnahme {d}"), zeilen: lines, kind: "eintrag"};
    },
    execute: async function(inp){
      /* vorbelegung "auto": bei Auto-Füllen bleiben nicht genannte Einträge eines angenommenen Pakets genommen (sonst stünden sie als vergessen da) */
      var r = await need2(BL.intake, "Das Einnahme-Log").log(Object.assign({}, inp, {quelle: "coach", vorbelegung: "auto"}));
      return cap({ok: true, pfad: r && r.pfad, zusammenfassung: (r && r.zeit ? r.zeit + ": " : "") + ((r && r.namen) || []).join(", ") + (r && r.genommen === false ? " (nicht genommen)" : " (genommen)")});
    }};

  T.log_injection = {name: "log_injection", direct: true, mutates: true,
    description: "Protokolliert eine Injektion (Präparat, Dosis, Stelle, Zeit). Ohne stelle nimmt die App den Rotationsvorschlag (nächste Stelle nach der letzten desselben Präparats) und nennt ihn im Ergebnis. Weicht die Dosis von der letzten Injektion ab, markiert die App das für den Körper-Bereich. Nur Angaben eintragen, die der Nutzer genannt hat. Wird sofort gespeichert; der Nutzer kann bis 24 Stunden rückgängig machen.",
    inputSchema: {type: "object", properties: {
      praeparat: {type: "string"}, dosis_mg: {type: "number"}, dosis_text: {type: "string", description: "z. B. 250 mg"}, stelle: {type: "string"},
      datum: {type: "string", description: "JJJJ-MM-TT, Standard heute"}, zeit: {type: "string", description: "HH:MM, Standard jetzt"}, notiz: {type: "string"}}, required: ["praeparat"]},
    before: async function(inp){
      inp.datum = chkDate(inp.datum);
      if(!inp.zeit) inp.zeit = nowHm();
      if(!isHm(inp.zeit)) throw fail("zeit muss HH:MM sein.");
      return need2(BL.injections, "Das Injektions-Log").paths(inp);
    },
    preview: function(inp){
      var lines = [txt(inp.praeparat, 60) + (inp.dosis_text ? ", " + txt(inp.dosis_text, 40) : inp.dosis_mg ? ", " + inp.dosis_mg + " mg" : "")];
      lines.push(inp.stelle ? tr("coach.pv.stelle", {x: txt(inp.stelle, 40)}, "Stelle: {x}") : tr("coach.pv.stelle_auto", null, "Stelle: Rotationsvorschlag der App"));
      if(inp.zeit) lines.push(tr("coach.pv.uhr", {x: inp.zeit}, "Uhrzeit: {x}"));
      return {titel: tr("coach.pv.injektion", {d: dShort(chkDate(inp.datum))}, "Injektion {d}"), zeilen: lines, kind: "eintrag"};
    },
    execute: async function(inp){
      var r = await need2(BL.injections, "Das Injektions-Log").log(Object.assign({}, inp, {quelle: "coach"}));
      var d = (r && r.doc) || {};
      return cap({ok: true, pfad: r && r.pfad, zusammenfassung: [d.praeparat, d.dosis_text, d.stelle ? "Stelle " + d.stelle + (r.stelle_vorgeschlagen ? " (Rotationsvorschlag)" : "") : "", d.zeit].filter(Boolean).join(", "), dosis_geaendert: !!(r && r.dosis_geaendert)});
    }};

  /* ---------- Messwerte (C5: BL.measure; ohne sie schreibt dieser Fallback dieselben Formate selbst) ---------- */
  var ART_DE = {gewicht: "Gewicht", koerperfett: "Körperfett", blutdruck: "Blutdruck", griffkraft: "Griffkraft", vo2max: "VO2max", koerperzusammensetzung: "Körperzusammensetzung", groesse: "Körpergröße", taille: "Taillenumfang"};
  var KZ_KEYS = ["gewicht_kg", "koerperfett_pct", "fettmasse_kg", "fettfreie_masse_kg", "skelettmuskel_kg", "appendikulaere_magermasse_kg", "viszeralfett_wert", "viszeralfett_einheit", "knochenmasse_kg", "bmd_gcm2", "t_score", "z_score", "groesse_cm", "taille_cm", "hals_cm", "schulter_cm", "brust_cm", "bauch_cm", "hueften_cm", "oberarm_l_cm", "oberarm_r_cm",
    "unterarm_l_cm", "unterarm_r_cm", "oberschenkel_l_cm", "oberschenkel_r_cm", "wade_l_cm", "wade_r_cm",
    "fett_arme_kg", "fett_beine_kg", "fett_rumpf_kg", "mager_arme_kg", "mager_beine_kg", "mager_rumpf_kg", "fett_android_pct", "fett_gynoid_pct", "viszeralfett_kg", "anbieter"];
  /* Bereichsprüfung der Schlüssel von W-KM (zweite Kopie der Liste in src/core/89-ext-longevity.js); ältere Schlüssel behalten die weite Prüfung */
  function kzRange(k){
    if(/_cm$/.test(k) && k !== "groesse_cm") return [10, 250];
    if(k === "fett_android_pct" || k === "fett_gynoid_pct") return [0, 70];
    if(/^(fett|mager)_(arme|beine|rumpf)_kg$/.test(k) || k === "viszeralfett_kg") return [0, 200];
    if(k === "t_score" || k === "z_score") return [-6, 6];
    return [-20, 100000];
  }
  function one(v){ var r = Math.round(v * 100) / 100; return {n: 1, sum: r, min: r, max: r, avg: r}; }
  function mPlan(inp){
    var art = String(inp.art || ""), datum = chkDate(inp.datum), p = {art: art, datum: datum, path: null, kind: "", build: null};
    if(!ART_DE[art]) throw fail("art muss eine von " + Object.keys(ART_DE).join(", ") + " sein.");
    if(art === "gewicht"){
      var kg = numIn(inp.wert, 20, 400, "wert (kg)");
      p.path = "hc_tage/Gewicht__" + datum;
      p.build = function(ex){
        if(ex && ex.quelle !== "manuell") return {skip: "Für " + datum + " gibt es schon einen Gerätewert (Waage/Uhr). Nichts geschrieben."};
        var f = Object.assign({}, ex && ex.felder, {"Gewicht": one(Math.round(kg * 10) / 10)});
        return {doc: {id: "Gewicht__" + datum, typ: "Gewicht", datum: datum, felder: f, n: 1, prio: 4, datenquelle: "manuell", quelle: "manuell"}, text: kg + " kg"};
      };
    } else if(art === "vo2max"){
      var v = numIn(inp.wert, 10, 100, "wert (ml/min/kg)"), me = txt(inp.methode, 40);
      p.path = "hc_tage/VO2max__" + datum;
      p.build = function(ex){
        if(ex && ex.quelle !== "manuell") return {skip: "Für " + datum + " gibt es schon einen Gerätewert. Nichts geschrieben."};
        var doc = {id: "VO2max__" + datum, typ: "VO2max", datum: datum, felder: {"VO2max (ml/min/kg)": one(v)}, n: 1, prio: 4, datenquelle: "manuell", quelle: "manuell"};
        if(me) doc.methode = me;
        return {doc: doc, text: v + " ml/min/kg" + (me ? " (" + me + ")" : "")};
      };
    } else if(art === "blutdruck"){
      var sys = numIn(inp.sys, 60, 260, "sys"), dia = numIn(inp.dia, 30, 160, "dia"), pul = optNum(inp.puls, 25, 250, "puls");
      if(sys <= dia) throw fail("sys muss größer als dia sein.");
      var zeit = inp.zeit || nowHm(); if(!isHm(zeit)) throw fail("zeit muss HH:MM sein.");
      var id = datum + "T" + zeit.replace(":", "") + "00";
      p.path = "hc_blutdruck/" + id;
      p.build = function(){
        var t = new Date(datum + "T" + zeit + ":00").getTime();
        return {doc: {id: id, datum: datum, zeit: zeit, t: t, sys: Math.round(sys), dia: Math.round(dia), puls: pul == null ? null : Math.round(pul), quelle: "manuell"}, text: Math.round(sys) + "/" + Math.round(dia) + (pul != null ? ", Puls " + Math.round(pul) : "")};
      };
    } else if(art === "griffkraft"){
      var l = optNum(inp.links_kg, 1, 150, "links_kg"), r = optNum(inp.rechts_kg, 1, 150, "rechts_kg");
      if(l == null && r == null) throw fail("links_kg und/oder rechts_kg angeben.");
      p.path = "dd_tests/" + datum;
      p.build = function(ex){
        var doc = Object.assign({}, ex || {}, {datum: datum});
        if(l != null) doc.grip_l_kg = l;
        if(r != null) doc.grip_r_kg = r;
        return {doc: doc, text: (l != null ? "links " + l + " kg" : "") + (l != null && r != null ? ", " : "") + (r != null ? "rechts " + r + " kg" : "")};
      };
    } else if(art === "groesse"){
      p.kind = "vorschlag";
    } else {
      /* koerperfett, koerperzusammensetzung, taille -> koerper_messungen/<datum> (Merge) */
      var felder = {};
      if(art === "koerperfett") felder.koerperfett_pct = numIn(inp.wert, 2, 70, "wert (%)");
      else if(art === "taille") felder.taille_cm = numIn(inp.wert, 30, 250, "wert (cm)");
      else {
        var fe = isObj(inp.felder) ? inp.felder : {};
        Object.keys(fe).forEach(function(k){
          if(KZ_KEYS.indexOf(k) < 0) throw fail("Unbekanntes Feld „" + k + "“. Erlaubt: " + KZ_KEYS.join(", ") + ".");
          if(k === "viszeralfett_einheit"){ if(["g", "cm2", "level"].indexOf(fe[k]) < 0) throw fail("viszeralfett_einheit: g, cm2 oder level."); felder[k] = fe[k]; }
          else if(k === "anbieter") felder[k] = txt(fe[k], 60);
          else { var rg = kzRange(k); felder[k] = numIn(fe[k], rg[0], rg[1], k); }
        });
        if(!Object.keys(felder).length) throw fail("felder fehlt (z. B. {koerperfett_pct, fettfreie_masse_kg}).");
      }
      p.path = "koerper_messungen/" + datum;
      p.build = function(ex){
        var doc = Object.assign({}, ex || {}, felder, {datum: datum, t: Date.now()});
        if(inp.quelle === "dexa") doc.quelle = "dexa"; else if(!doc.quelle) doc.quelle = "coach";
        if(inp.methode) doc.methode = txt(inp.methode, 40);
        if(inp.anbieter) doc.anbieter = txt(inp.anbieter, 60);
        if(inp.notiz) doc.notiz = txt(inp.notiz, 300);
        return {doc: doc, text: Object.keys(felder).map(function(k){ return k + " " + felder[k]; }).join(", ")};
      };
    }
    return p;
  }
  T.log_measurement = {name: "log_measurement", direct: true, mutates: true,
    description: "Trägt einen Messwert ein: art gewicht (wert kg), koerperfett (wert %), blutdruck (sys, dia, puls?), griffkraft (links_kg und/oder rechts_kg), vo2max (wert, methode?), koerperzusammensetzung (felder: {koerperfett_pct, fettfreie_masse_kg, skelettmuskel_kg, …}; Körperumfänge in cm 10–250: hals_cm, schulter_cm, brust_cm, taille_cm, bauch_cm, hueften_cm, oberarm_l_cm, oberarm_r_cm, unterarm_l_cm, unterarm_r_cm, oberschenkel_l_cm, oberschenkel_r_cm, wade_l_cm, wade_r_cm; DEXA regional in kg: fett_arme_kg, fett_beine_kg, fett_rumpf_kg, mager_arme_kg, mager_beine_kg, mager_rumpf_kg, viszeralfett_kg; fett_android_pct, fett_gynoid_pct in % 0–70; Knochen: knochenmasse_kg, bmd_gcm2, t_score, z_score als reine Zahlen von −6 bis 6; optional anbieter als Text; bei einem DEXA-Scan zusätzlich quelle dexa), taille (wert cm). Die Körpergröße ist Konfiguration: dafür set_config nutzen. Gerätewerte (Waage, Uhr) werden nicht überschrieben. Selbst erfasste Werte, keine Bewertung. Wird sofort gespeichert; der Nutzer kann bis 24 Stunden rückgängig machen.",
    inputSchema: {type: "object", properties: {
      art: {type: "string", enum: Object.keys(ART_DE)}, datum: {type: "string", description: "JJJJ-MM-TT, Standard heute"}, zeit: {type: "string", description: "HH:MM (Blutdruck), Standard jetzt"},
      wert: {type: "number"}, sys: {type: "number"}, dia: {type: "number"}, puls: {type: "number"}, links_kg: {type: "number"}, rechts_kg: {type: "number"},
      methode: {type: "string"}, felder: {type: "object"}, anbieter: {type: "string", description: "Anbieter bzw. Praxis des Scans oder Messgeräts (höchstens 60 Zeichen)"}, quelle: {type: "string", enum: ["dexa"], description: "nur bei Werten aus einem DEXA-Befund: dexa"}, notiz: {type: "string"}}, required: ["art"]},
    before: async function(inp){
      inp.datum = chkDate(inp.datum);
      if(inp.art === "blutdruck" && !inp.zeit) inp.zeit = nowHm();
      if(BL.measure && typeof BL.measure.save === "function" && typeof BL.measure.paths === "function") return BL.measure.paths(inp);
      var p = mPlan(inp);
      return p.path ? [p.path] : [];
    },
    preview: function(inp){
      var p = mPlan(inp);
      if(p.kind === "vorschlag") return {titel: tr("coach.pv.messung", {a: ART_DE.groesse}, "Messwert: {a}"), zeilen: [tr("coach.pv.groesse", null, "Die Körpergröße ist Konfiguration und läuft über einen Vorschlag (set_config).")], kind: "eintrag"};
      var b = p.build(null);
      return {titel: tr("coach.pv.messung", {a: tr("coach.art." + p.art, null, ART_DE[p.art])}, "Messwert: {a}") + " " + dShort(p.datum), zeilen: [b.skip || b.text], kind: "eintrag"};
    },
    execute: async function(inp){
      if(BL.measure && typeof BL.measure.save === "function" && typeof BL.measure.paths === "function"){
        var rs = await BL.measure.save(Object.assign({}, inp, {quelle: inp.quelle === "dexa" ? "dexa" : "coach"}));   /* quelle dexa (DEXA-Befund) durchreichen, sonst coach */
        return cap({ok: true, pfad: rs && rs.pfad, zusammenfassung: oneLine(rs && rs.doc ? rs.doc : {})});
      }
      var p = mPlan(inp);
      if(p.kind === "vorschlag") return {status: "vorschlag_noetig", hinweis: "Die Körpergröße ist Teil der Konfiguration. Nutze set_config mit patch {profile:{groesse_cm: Zahl}} (Vorschlag mit Bestätigung)."};
      var s = await db(), ex = await getDoc(p.path), b = p.build(ex);
      if(b.skip) return {status: "nichts_geschrieben", hinweis: b.skip};
      await s.doc(p.path).set(clone(b.doc));
      return cap({ok: true, pfad: p.path, zusammenfassung: tr("coach.art." + p.art, null, ART_DE[p.art]) + " " + p.datum + ": " + b.text});
    }};

  /* ---------- Training: Sätze und Einheiten (Format: tl/script.js quickSave und startSession) ---------- */
  var BANDS = ["leicht", "mittel", "stark", "extra stark"];
  async function planCatalog(){
    var pd = await getDoc("config/plan");
    if(!pd || !isObj(pd.catalog) || !Object.keys(pd.catalog).length) throw fail("Es gibt noch keinen Trainingsplan mit Übungskatalog (config/plan). Der Nutzer legt ihn zuerst an.");
    return pd.catalog;
  }
  function pickEx(name, catalog){
    var q = fold(name), names = Object.keys(catalog);
    if(!q) throw fail("uebung fehlt.");
    var exact = names.filter(function(n){ return n === name; })[0] || names.filter(function(n){ return fold(n) === q; })[0];
    if(exact) return exact;
    var part = names.filter(function(n){ var f = fold(n); return f.indexOf(q) >= 0 || (f.length >= 4 && q.indexOf(f) >= 0); });
    if(part.length === 1) return part[0];
    var words = q.split(" ").filter(function(w){ return w.length >= 3; });
    var near = (part.length ? part : names.filter(function(n){ var f = fold(n); return words.some(function(w){ return f.indexOf(w) >= 0; }); })).slice(0, 8);
    throw fail("Übung „" + name + "“ " + (part.length > 1 ? "ist nicht eindeutig" : "steht nicht im Übungskatalog des Plans") + (near.length ? ". Meinst du: " + near.join(", ") : ". Verfügbar sind u. a.: " + names.slice(0, 10).join(", ")) + "?");
  }
  function mkSet(catalog, name, tag, s){
    var c = catalog[name] || {}, kind = c.kind || "kg", bw = kind === "bw" || kind === "band" || kind === "time";
    var reps = s.wdh != null ? s.wdh : s.sekunden;
    reps = Math.round(numIn(reps, 1, kind === "time" ? 3600 : 1000, kind === "time" ? "sekunden" : "wdh"));
    var kg = optNum(s.kg, 0, 1000, "kg");
    if((kind === "kg" || kind === "db") && !(kg > 0)) throw fail("Für „" + name + "“ ist kg nötig (Zahl größer 0).");
    var band = null;
    if(kind === "band"){ band = s.band == null || s.band === "" ? "mittel" : String(s.band); if(BANDS.indexOf(band) < 0) throw fail("band muss eine von " + BANDS.join(", ") + " sein."); }
    var z = {tag: String(tag), kg: kg || 0, reps: reps, band: band, bw: bw, done: true, t: Date.now()};
    if(s.partials != null && s.partials !== "" && kind !== "time"){ var pz = Math.round(numIn(s.partials, 0, 30, "partials")); if(pz > 0) z.part = pz; }      /* 2.42.0: Partials nach dem Versagen, zählen nicht als Wdh */
    return z;
  }
  function setTxt(z){ return (z.kg > 0 ? z.kg + "×" : "") + z.reps + (z.part > 0 ? " + " + z.part + " Partials" : "") + (z.band ? " (" + z.band + ")" : ""); }

  T.log_set = {name: "log_set", direct: true, mutates: true,
    description: "Trägt einen einzelnen Trainingssatz ein (Schnellsatz des Tages, zählt zum Volumen, keine volle Einheit). uebung muss im Übungskatalog des Plans stehen (get_training). Bei Kurzhantel/Gewichtsübungen kg angeben; bei Zeitübungen sekunden statt wdh; bei Bandübungen band (leicht, mittel, stark, extra stark). Partials (Teilwiederholungen nach dem Versagen, z. B. „8 + 3“ oder „8 und 3 Partials“) getrennt in partials, nie zu wdh addieren. Wird sofort gespeichert; der Nutzer kann bis 24 Stunden rückgängig machen.",
    inputSchema: {type: "object", properties: {
      uebung: {type: "string"}, kg: {type: "number"}, wdh: {type: "integer"}, partials: {type: "integer", description: "Partials nach dem Versagen (0–30), nicht in wdh enthalten"}, sekunden: {type: "integer"}, band: {type: "string", enum: BANDS},
      datum: {type: "string", description: "JJJJ-MM-TT, Standard heute"}}, required: ["uebung"]},
    before: function(inp){ inp.datum = chkDate(inp.datum); return ["sessions/" + inp.datum + "-quick"]; },
    preview: async function(inp){
      var cat = await planCatalog(), name = pickEx(inp.uebung, cat), z = mkSet(cat, name, "1", inp);
      return {titel: tr("coach.pv.satz", {d: dShort(chkDate(inp.datum))}, "Trainingssatz {d}"), zeilen: [name + ": " + setTxt(z)], kind: "eintrag"};
    },
    execute: async function(inp){
      var cat = await planCatalog(), name = pickEx(inp.uebung, cat), datum = chkDate(inp.datum), id = datum + "-quick", s = await db();
      var ex = await getDoc("sessions/" + id), q = ex ? clone(ex) : {id: id, n: 0, date: datum, finished: true, loc: "home", quick: true, ex: []};
      if(!Array.isArray(q.ex)) q.ex = [];
      var e = q.ex.filter(function(x){ return x && x.name === name; })[0];
      if(!e){ e = {grp: (cat[name] && cat[name].grp) || "Sonstiges", name: name, sets: []}; q.ex.push(e); }
      var z = mkSet(cat, name, e.sets.length + 1, inp);
      e.sets.push(z); q.t = Date.now(); if(!q.quelle) q.quelle = "coach";
      await s.doc("sessions/" + id).set(q);
      return cap({ok: true, pfad: "sessions/" + id, zusammenfassung: name + ": " + setTxt(z) + " (Satz " + e.sets.length + " heute)"});
    }};

  T.log_session = {name: "log_session", direct: true, mutates: true,
    description: "Trägt eine abgeschlossene Trainingseinheit nach (z. B. vom Nutzer berichtet): uebungen mit saetze je Übung. Übungen müssen im Übungskatalog des Plans stehen (get_training). Nur Angaben des Nutzers eintragen, keine Werte erfinden. Partials („8 + 3“, „8 und 3 Partials“) getrennt in partials, nie zu wdh addieren. Wird sofort gespeichert; der Nutzer kann bis 24 Stunden rückgängig machen.",
    inputSchema: {type: "object", properties: {
      datum: {type: "string", description: "JJJJ-MM-TT, Standard heute"},
      uebungen: {type: "array", items: {type: "object", properties: {name: {type: "string"}, saetze: {type: "array", items: {type: "object", properties: {kg: {type: "number"}, wdh: {type: "integer"}, partials: {type: "integer", description: "Partials nach dem Versagen (0–30), nicht in wdh enthalten"}, sekunden: {type: "integer"}, band: {type: "string"}}}}}, required: ["name", "saetze"]}, description: "höchstens 15 Übungen mit je höchstens 12 Sätzen"},
      loc: {type: "string", enum: ["gym", "home"]}, notiz: {type: "string"}}, required: ["uebungen"]},
    before: function(inp){ inp.datum = chkDate(inp.datum); if(!inp._sid) inp._sid = inp.datum + "-" + Date.now(); return ["sessions/" + inp._sid]; },
    preview: async function(inp){
      var b = await sessBuild(inp);
      return {titel: tr("coach.pv.einheit", {d: dShort(b.date)}, "Trainingseinheit {d}"), zeilen: b.ex.map(function(e){ return e.name + ": " + e.sets.map(setTxt).join(", "); }), kind: "eintrag"};
    },
    execute: async function(inp){
      var b = await sessBuild(inp), s = await db(), id = inp._sid && String(inp._sid).indexOf(b.date + "-") === 0 ? String(inp._sid) : b.date + "-" + Date.now();
      var max = 0;
      try{ var top = await s.collection("sessions").orderBy("n", "desc").limit(1).get(); if(top.docs.length) max = Number(top.docs[0].data().n) || 0; }catch(e){}
      var doc = {id: id, n: max + 1, date: b.date, finished: true, loc: inp.loc === "home" ? "home" : "gym", variants: {}, idx: 0, mode: "focus", ex: b.ex, t: Date.now(), quelle: "coach"};
      if(inp.notiz) doc.notiz = txt(inp.notiz, 500);
      await s.doc("sessions/" + id).set(doc);
      return cap({ok: true, pfad: "sessions/" + id, zusammenfassung: b.ex.length + " Übungen, " + b.ex.reduce(function(a, e){ return a + e.sets.length; }, 0) + " Sätze (Einheit " + doc.n + ")"});
    }};
  async function sessBuild(inp){
    var date = chkDate(inp.datum), cat = await planCatalog(), list = Array.isArray(inp.uebungen) ? inp.uebungen : [];
    if(!list.length) throw fail("uebungen fehlt.");
    if(list.length > 15) throw fail("Höchstens 15 Übungen je Einheit.");
    var ex = list.map(function(u){
      if(!isObj(u) || !Array.isArray(u.saetze) || !u.saetze.length) throw fail("Jede Übung braucht name und saetze.");
      if(u.saetze.length > 12) throw fail("Höchstens 12 Sätze je Übung.");
      var name = pickEx(u.name, cat);
      return {grp: (cat[name] && cat[name].grp) || "Sonstiges", name: name, sets: u.saetze.map(function(z, i){ return mkSet(cat, name, i + 1, isObj(z) ? z : {}); })};
    });
    return {date: date, ex: ex};
  }

  T.add_note = {name: "add_note", direct: true, mutates: true,
    description: "Speichert eine kurze Notiz des Nutzers im Notizbuch der App (z. B. Ereignis, Beobachtung, Reise, Krankheit). bezug nennt optional, worauf sich die Notiz bezieht (z. B. ein Experiment). Wird sofort gespeichert; der Nutzer kann bis 24 Stunden rückgängig machen.",
    inputSchema: {type: "object", properties: {text: {type: "string"}, datum: {type: "string", description: "JJJJ-MM-TT, Standard heute"}, bezug: {type: "string"}}, required: ["text"]},
    before: function(inp){ inp.datum = chkDate(inp.datum); if(!inp._id) inp._id = uid(); return ["notizen/" + inp._id]; },
    preview: function(inp){ return {titel: tr("coach.pv.notiz_t", {d: dShort(chkDate(inp.datum))}, "Notiz {d}"), zeilen: [txt(inp.text, 300)], kind: "eintrag"}; },
    execute: async function(inp){
      var text = txt(inp.text, 2000); if(!text) throw fail("text fehlt.");
      var id = inp._id && /^[a-z0-9]{3,12}$/.test(String(inp._id)) ? String(inp._id) : uid(), s = await db(), datum = chkDate(inp.datum);
      var doc = {id: id, datum: datum, t: Date.now(), text: text, bezug: txt(inp.bezug, 120), quelle: "coach"};
      await s.doc("notizen/" + id).set(doc);
      return cap({ok: true, pfad: "notizen/" + id, zusammenfassung: text.slice(0, 120)});
    }};

  /* ---------- Schlafnacht des EEG-Stirnbands Muse (PLAN-EEG-SCHLAF 3.4): Dokument eeg_sitzungen/<startdatum>T<HHMM>, Modell wie Plan 1.2 ----------
     Beim Laden wird nichts aus BL.sleepEeg oder dem DOM benutzt (gen-defs lädt diese Datei in einer leeren VM). */
  var EEG_POS = ["aufrecht", "links", "ruecken", "rechts", "bauch"];
  var EEG_POS_DE = {aufrecht: "Aufrecht", links: "Links", ruecken: "Rücken", rechts: "Rechts", bauch: "Bauch"};
  function eegNum(v, lo, hi, label){
    var n = typeof v === "string" ? Number(String(v).replace(",", ".")) : v;
    if(typeof n !== "number" || !isFinite(n) || n < lo || n > hi) throw fail(tr("coach.eeg.err.bereich", {f: label, lo: lo, hi: hi}, "{f} muss eine Zahl zwischen {lo} und {hi} sein."));
    return Math.round(n * 10) / 10;
  }
  function eegOpt(v, lo, hi, label){ return v == null || v === "" ? null : eegNum(v, lo, hi, label); }
  function eegMust(v, lo, hi, label){
    if(v == null || v === "") throw fail(tr("coach.eeg.err.fehlt", {f: label}, "{f} fehlt: den Wert aus der Muse-App ablesen oder beim Nutzer nachfragen, nichts schätzen."));
    return eegNum(v, lo, hi, label);
  }
  function eegDec(n){ return String(n).replace(".", tr("coach.eeg.dezimal", null, ",")); }
  function eegHm(min){ var m = Math.round(min); return Math.floor(m / 60) + " h " + (m % 60) + " min"; }
  function eegLocal(ymd, hm){ var a = ymd.split("-"), b = hm.split(":"); return new Date(+a[0], +a[1] - 1, +a[2], +b[0], +b[1], 0, 0); }
  function eegDay(ymd, delta){ var a = ymd.split("-"), d = new Date(+a[0], +a[1] - 1, +a[2] + delta, 12, 0, 0); return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()); }
  /** Eingabe prüfen und das Dokument bauen (Plausibilität wie Plan 1.2); wirft deutsche Fehler, hinweise = Hinweise ohne Abbruch */
  function eegBuild(inp){
    inp = inp || {};
    var wake = chkDate(inp.datum);
    if(!isHm(inp.start)) throw fail(tr("coach.eeg.err.start", null, "start muss HH:MM sein (Uhrzeit des Einschlafens, z. B. 23:15)."));
    if(!isHm(inp.ende)) throw fail(tr("coach.eeg.err.ende", null, "ende muss HH:MM sein (Uhrzeit des Aufwachens, z. B. 07:00)."));
    var startDay = Number(inp.start.slice(0, 2)) >= 12 ? eegDay(wake, -1) : wake;
    var t0 = eegLocal(startDay, inp.start).getTime(), t1 = eegLocal(wake, inp.ende).getTime();
    if(!(t1 > t0)) throw fail(tr("coach.eeg.err.zeiten", null, "ende muss nach start liegen. datum ist der Aufwachtag, also das Datum des Endes."));
    if(t1 > Date.now() + 60000) throw fail(tr("coach.eeg.err.zukunft", null, "Das Ende liegt in der Zukunft. datum ist der Aufwachtag (Datum des Endes); prüfe datum und ende."));   /* wie das Formular (64-eeg.js) */
    var bett = Math.round((t1 - t0) / 60000);
    if(bett < 60 || bett > 960) throw fail(tr("coach.eeg.err.bett", null, "Die Zeit im Bett muss zwischen 1 und 16 Stunden liegen. Prüfe start, ende und datum (Aufwachtag)."));
    var tief = eegMust(inp.tief_min, 0, 900, "tief_min"), rem = eegMust(inp.rem_min, 0, 900, "rem_min"),
      leicht = eegMust(inp.leicht_min, 0, 900, "leicht_min"), wach = eegMust(inp.wach_min, 0, 900, "wach_min");
    var schlaf = Math.round((rem + leicht + tief) * 10) / 10;
    if(tief + rem + leicht < 60) throw fail(tr("coach.eeg.err.summe", null, "Tief + REM + Leicht ergeben weniger als 60 Minuten. Prüfe die Werte oder frage nach."));
    var hinweise = [], diffRoh = Math.abs(bett - (wach + schlaf)), diff = Math.round(diffRoh);
    if(diffRoh > 15) hinweise.push(tr("coach.eeg.abweichung", {n: diff}, "Zeit im Bett und Wach + Schlaf weichen um {n} min ab (die Muse-App rundet und zählt die Schlafhilfe teils mit); bitte die Werte noch einmal gegen die Muse-App prüfen."));
    var sc = {aufwachtag: wake, start: t0, ende: t1, bett_min: bett, schlaf_min: schlaf, tief: tief, rem: rem, leicht: leicht, wach: wach};
    var hilfe = eegOpt(inp.schlafhilfe_min, 0, 960, "schlafhilfe_min"), score = eegOpt(inp.score, 0, 100, "score"), inten = eegOpt(inp.intensitaet, 0, 100, "intensitaet"),
      stille = eegOpt(inp.stille_pct, 0, 100, "stille_pct"), hfm = eegOpt(inp.hf_mittel, 30, 200, "hf_mittel"), hfn = eegOpt(inp.hf_min, 30, 200, "hf_min");
    if(hilfe != null) sc.hilfe_min = hilfe;
    if(score != null) sc.score = score;
    if(inten != null) sc.intensitaet = inten;
    if(stille != null) sc.stille_pct = stille;
    if(hfm != null) sc.hf_mittel = hfm;
    if(hfn != null) sc.hf_min = hfn;
    if(inp.position != null){
      if(!isObj(inp.position)) throw fail(tr("coach.eeg.err.pos", null, "position muss ein Objekt mit aufrecht, links, ruecken, rechts, bauch (Minuten) sein."));
      var pos = {};
      Object.keys(inp.position).forEach(function(k){
        if(EEG_POS.indexOf(k) < 0) throw fail(tr("coach.eeg.err.pos", null, "position muss ein Objekt mit aufrecht, links, ruecken, rechts, bauch (Minuten) sein."));
        var v = eegOpt(inp.position[k], 0, 960, "position." + k); if(v != null) pos[k] = v;
      });
      if(Object.keys(pos).length) sc.position = pos;
    }
    var geraet = inp.geraet == null || inp.geraet === "" ? "" : String(inp.geraet);
    if(geraet && geraet !== "muse_s" && geraet !== "muse2") throw fail(tr("coach.eeg.err.geraet", null, "geraet muss muse_s oder muse2 sein."));
    var id = startDay + "T" + inp.start.slice(0, 2) + inp.start.slice(3, 5);
    var doc = {datum: startDay, zeit: inp.start, t: t0, dauer_min: bett, art: "schlaf", quelle: "coach", geraet: geraet};
    if(inp.notiz) doc.notiz = txt(inp.notiz, 500);   /* wie das Formular */
    doc.schlaf = sc;
    return {id: id, path: "eeg_sitzungen/" + id, doc: doc, wake: wake, hinweise: hinweise};
  }
  T.log_eeg_night = {name: "log_eeg_night", direct: true, mutates: true,
    description: "Trägt eine Schlafnacht des EEG-Stirnbands Muse (Zusammenfassung der Muse-App) ein: datum = Aufwachtag, also das Datum des Endes (JJJJ-MM-TT, Standard heute), start und ende als Uhrzeit HH:MM (Einschlafen bzw. Aufwachen), Phasen in Minuten (tief_min, rem_min, leicht_min, wach_min), optional schlafhilfe_min, score (0-100), intensitaet (Tiefschlafintensität 0-100), stille_pct, hf_mittel und hf_min (Herzfrequenz in bpm), position {aufrecht, links, ruecken, rechts, bauch} in Minuten, geraet (muse_s oder muse2) und notiz. Nur Werte eintragen, die der Nutzer genannt hat oder die auf einem Screenshot der Muse-App zu lesen sind; nichts schätzen, bei fehlenden Phasen nachfragen. Zeigt die App Minuten mit Sekunden, wird auf eine Nachkommastelle umgerechnet (57 min 32 s sind 57,5 min). Die Nacht dient als Referenz für den Tiefschlaf der Geräte (Kalibrierung in Einstellungen > Tiefschlaf). Selbst erfasste Werte, keine Bewertung. Wird sofort gespeichert; der Nutzer kann bis 24 Stunden rückgängig machen.",
    inputSchema: {type: "object", properties: {
      datum: {type: "string", description: "Aufwachtag (Datum des Endes) JJJJ-MM-TT, Standard heute"}, start: {type: "string", description: "HH:MM, Einschlafzeit laut Muse-App"}, ende: {type: "string", description: "HH:MM, Aufwachzeit laut Muse-App"},
      tief_min: {type: "number", description: "Tiefschlaf in Minuten (Dezimal erlaubt)"}, rem_min: {type: "number", description: "REM in Minuten"}, leicht_min: {type: "number", description: "Leichtschlaf in Minuten"}, wach_min: {type: "number", description: "Wach in Minuten"},
      schlafhilfe_min: {type: "number"}, score: {type: "number", description: "Schlaf-Score 0-100"}, intensitaet: {type: "number", description: "Tiefschlafintensität 0-100"}, stille_pct: {type: "number", description: "Stille in %"},
      hf_mittel: {type: "number", description: "Herzfrequenz Mittel in bpm"}, hf_min: {type: "number", description: "Herzfrequenz Minimum in bpm"},
      position: {type: "object", description: "Schlafpositionen in Minuten", properties: {aufrecht: {type: "number"}, links: {type: "number"}, ruecken: {type: "number"}, rechts: {type: "number"}, bauch: {type: "number"}}},
      geraet: {type: "string", enum: ["muse_s", "muse2"]}, notiz: {type: "string"}}, required: ["start", "ende", "tief_min", "rem_min", "leicht_min", "wach_min"]},
    before: function(inp){ var b = eegBuild(inp); return [b.path]; },
    preview: function(inp){
      var b = eegBuild(inp), sc = b.doc.schlaf, lines = [
        tr("coach.pv.eeg_zeit", {a: b.doc.zeit, e: inp.ende, h: eegHm(sc.bett_min)}, "{a}-{e}, Bett {h}"),
        tr("coach.pv.eeg_phasen", {t: eegDec(sc.tief), r: eegDec(sc.rem), l: eegDec(sc.leicht), w: eegDec(sc.wach)}, "Tief {t} · REM {r} · Leicht {l} · Wach {w} min")];
      var extra = [];
      if(sc.score != null) extra.push(tr("coach.pv.eeg_score", {x: eegDec(sc.score)}, "Score {x}"));
      if(sc.intensitaet != null) extra.push(tr("coach.pv.eeg_intens", {x: eegDec(sc.intensitaet)}, "Intensität {x}"));
      if(sc.hilfe_min != null) extra.push(tr("coach.pv.eeg_hilfe", {x: eegDec(sc.hilfe_min)}, "Schlafhilfe {x} min"));
      if(sc.stille_pct != null) extra.push(tr("coach.pv.eeg_stille", {x: eegDec(sc.stille_pct)}, "Stille {x} %"));
      if(sc.hf_mittel != null || sc.hf_min != null) extra.push(tr("coach.pv.eeg_hf", {m: sc.hf_mittel != null ? eegDec(sc.hf_mittel) : "-", n: sc.hf_min != null ? eegDec(sc.hf_min) : "-"}, "Herzfrequenz Ø {m} / min {n} bpm"));
      if(extra.length) lines.push(extra.join(" · "));
      if(sc.position) lines.push(tr("coach.pv.eeg_pos", {x: Object.keys(sc.position).map(function(k){ return tr("coach.eeg.pos." + k, null, EEG_POS_DE[k]) + " " + eegDec(sc.position[k]); }).join(", ")}, "Positionen (min): {x}"));
      b.hinweise.forEach(function(h){ lines.push(h); });
      return {titel: tr("coach.pv.eeg", {d: dShort(b.wake)}, "EEG-Schlafnacht {d}"), zeilen: lines, kind: "eintrag"};
    },
    execute: async function(inp){
      var b = eegBuild(inp), s = await db(), ex = await getDoc(b.path);
      if(ex) return {status: "nichts_geschrieben", hinweis: tr("coach.eeg.belegt", null, "Für diese Startzeit gibt es schon eine EEG-Sitzung. Lösche sie in der App unter EEG (Muse) und trage die Nacht neu ein.")};
      await s.doc(b.path).set(clone(b.doc));
      try{ BL.emit("eeg", {}); }catch(e){}
      var sc = b.doc.schlaf, out = {ok: true, pfad: b.path,
        zusammenfassung: dShort(b.wake) + " " + b.doc.zeit + "-" + inp.ende + ", Bett " + eegHm(sc.bett_min) + ": Tief " + eegDec(sc.tief) + ", REM " + eegDec(sc.rem) + ", Leicht " + eegDec(sc.leicht) + ", Wach " + eegDec(sc.wach) + " min" + (sc.score != null ? ", Score " + eegDec(sc.score) : "") + (sc.intensitaet != null ? ", Intensität " + eegDec(sc.intensitaet) : "")};
      if(b.hinweise.length) out.hinweis = b.hinweise.join(" ");
      return cap(out);
    }};

  /* ---------- Änderungen und Löschungen als Vorschlag (propose_change / propose_delete) ---------- */
  var ALLOW = {befinden: 1, injektionen: 1, sp_log: 1, ernaehrung_log: 1, notizen: 1, koerper_messungen: 1, hc_blutdruck: "manuell", hc_tage: "manuell", dd_tests: 1, experimente: 1, erinnerungen: 1, sessions: "quick", pz_morgen: 1};
  var PROTECTED = ["id", "quelle", "__proto__", "constructor", "prototype"];
  function splitPath(path){
    var m = /^([a-z0-9_]+)\/([^\/\s]{1,120})$/.exec(String(path || ""));
    if(!m) throw fail("path muss die Form sammlung/id haben, z. B. befinden/" + today() + ".");
    if(!ALLOW[m[1]]) throw fail("Die Sammlung „" + m[1] + "“ darf der Coach nicht ändern. Erlaubt: " + Object.keys(ALLOW).join(", ") + ".");
    return {coll: m[1], id: m[2]};
  }
  function allowDoc(p, data){
    var rule = ALLOW[p.coll];
    if(rule === "manuell" && (!data || data.quelle !== "manuell")) throw fail("In " + p.coll + " darf nur ein von Hand eingetragener Wert (quelle manuell) geändert werden, keine Gerätedaten.");
    if(rule === "quick" && (!data || data.quick !== true)) throw fail("In sessions darf nur ein Schnellsatz-Eintrag (quick) geändert werden, keine volle Trainingseinheit.");
  }
  async function readTarget(path){
    var p = splitPath(path), data = await getDoc(path);
    if(!data) throw fail("Das Dokument " + path + " gibt es nicht.");
    allowDoc(p, data);
    return {p: p, data: data};
  }
  function chkPatch(patch){
    if(!isObj(patch) || !Object.keys(patch).length) throw fail("patch muss ein Objekt mit mindestens einem Feld sein.");
    if(Object.keys(patch).length > 40) throw fail("Höchstens 40 Felder je Änderung.");
    Object.keys(patch).forEach(function(k){ if(PROTECTED.indexOf(k) >= 0) throw fail("Das Feld „" + k + "“ lässt sich nicht ändern."); });
    var s = ""; try{ s = JSON.stringify(patch); }catch(e){ throw fail("patch ist nicht speicherbar."); }
    if(s.length > 20000) throw fail("patch ist zu groß.");
  }
  /* Marker des Ernährungstags (core/79-er-check.js): auswerten boolean, geprueft Text (ISO) oder boolean */
  function chkErPatch(path, patch){
    if(!/^ernaehrung_log\//.test(String(path || ""))) return;
    if("auswerten" in patch && typeof patch.auswerten !== "boolean") throw fail("auswerten muss true oder false sein.");
    if("geprueft" in patch && typeof patch.geprueft !== "boolean" && typeof patch.geprueft !== "string") throw fail("geprueft muss ein Zeitstempel (Text) oder true/false sein.");
  }
  function docLines(d, max){
    return Object.keys(d || {}).filter(function(k){ return k !== "vorher"; }).slice(0, max || 14).map(function(k){
      var v = d[k]; v = typeof v === "object" && v !== null ? oneLine(v) : String(v);
      return k + ": " + (v.length > 90 ? v.slice(0, 87) + "..." : v);
    });
  }
  T.propose_change = {name: "propose_change", mutates: true,
    description: "Schlägt die Änderung eines vorhandenen Eintrags vor (Korrektur): path sammlung/id, patch = Felder, die ersetzt werden (oberste Ebene; verschachtelte Objekte vollständig angeben). Erlaubt: " + Object.keys(ALLOW).join(", ") + " (hc_blutdruck, hc_tage nur von Hand eingetragen, sessions nur Schnellsätze). Der Nutzer sieht die Änderung als Karte und bestätigt. Lies den Eintrag vorher (get_*), erfinde keine Werte. Ernährungstag: patch {auswerten: false} schließt einen unvollständig erfassten Tag aus allen Auswertungen aus.",
    inputSchema: {type: "object", properties: {path: {type: "string", description: "z. B. befinden/2026-11-02"}, patch: {type: "object"}}, required: ["path", "patch"]},
    check: async function(inp){ chkPatch(inp.patch); chkErPatch(inp.path, inp.patch); await readTarget(inp.path); },
    touches: function(inp){ return [String(inp.path)]; },
    preview: async function(inp){
      chkPatch(inp.patch); chkErPatch(inp.path, inp.patch);
      var t = await readTarget(inp.path), next = Object.assign({}, t.data, inp.patch), lines = cfgDiffLines(t.data, next);
      return {titel: tr("coach.pv.aendern", {p: inp.path}, "Eintrag ändern: {p}"), zeilen: lines.length ? lines.slice(0, 40) : [tr("coach.pv.keine_aenderung", null, "Keine Änderung gegenüber dem aktuellen Stand.")], kind: "aendern"};
    },
    execute: async function(inp){
      chkPatch(inp.patch); chkErPatch(inp.path, inp.patch);
      var t = await readTarget(inp.path), s = await db();
      await s.doc(inp.path).update(clone(inp.patch));
      return cap({ok: true, pfad: inp.path, geaendert: Object.keys(inp.patch)});
    }};
  T.propose_delete = {name: "propose_delete", mutates: true,
    description: "Schlägt vor, einen vorhandenen Eintrag zu löschen: path sammlung/id. Erlaubt: " + Object.keys(ALLOW).join(", ") + " (hc_blutdruck, hc_tage nur von Hand eingetragen, sessions nur Schnellsätze). Der Nutzer sieht den Eintrag als Karte und bestätigt. Zum Zurücknehmen eines gerade vom Coach angelegten Eintrags verweise auf „Rückgängig“ in der Karte.",
    inputSchema: {type: "object", properties: {path: {type: "string", description: "z. B. notizen/ab12cd"}}, required: ["path"]},
    check: async function(inp){ await readTarget(inp.path); },
    touches: function(inp){ return [String(inp.path)]; },
    preview: async function(inp){
      var t = await readTarget(inp.path);
      return {titel: tr("coach.pv.loeschen", {p: inp.path}, "Eintrag löschen: {p}"), zeilen: docLines(t.data), kind: "loeschen"};
    },
    execute: async function(inp){
      var s = await db(), t = await readTarget(inp.path); await s.doc(inp.path).delete();
      try{ if(BL.autofill && BL.autofill.noteDelete) await BL.autofill.noteDelete(t.p.coll, t.p.id, t.data); }catch(e){ console.warn("autofill:", e); }
      return cap({ok: true, pfad: inp.path, geloescht: true});
    }};

  /* ---------- Vorschläge für Experiment, Report, Erinnerung (Formate: PLAN-STUFE2 F1, F2, F3) ---------- */
  var EXP_Q = ["hc_tage", "hc_schlaf", "pz_erholung", "pz_tage", "befinden", "hc_blutdruck", "ernaehrung_log", "sessions", "hc_glukose", "pf_werte"];
  function expDoc(inp){
    var titel = txt(inp.titel, 80); if(!titel) throw fail("titel fehlt.");
    var start = chkDate0(inp.start, "start"), ende = inp.ende == null || inp.ende === "" ? null : chkDate0(inp.ende, "ende");
    if(ende && ende < start) throw fail("ende liegt vor start.");
    var bt = inp.baseline_tage == null ? 14 : Math.round(numIn(inp.baseline_tage, 3, 90, "baseline_tage"));
    var zg = (Array.isArray(inp.zielgroessen) ? inp.zielgroessen : []).slice(0, 8).map(function(z){
      if(!isObj(z) || EXP_Q.indexOf(z.quelle) < 0 || !z.key) throw fail("Jede Zielgröße braucht quelle (" + EXP_Q.join(", ") + ") und key.");
      return {quelle: z.quelle, key: txt(z.key, 60), label: txt(z.label || z.key, 60), richtung: ["hoch", "runter", "egal"].indexOf(z.richtung) >= 0 ? z.richtung : "egal"};
    });
    if(!zg.length) throw fail("Mindestens eine Zielgröße (zielgroessen) angeben.");
    var now = Date.now();
    return {titel: titel, hypothese: txt(inp.hypothese, 400), intervention: txt(inp.intervention, 400), start: start, ende: ende, baseline_tage: bt, zielgroessen: zg, stoerfaktoren: [],
      status: start > today() ? "geplant" : "laeuft", notiz: "", erstellt: now, geaendert: now, auswertung: null, quelle: "coach"};
  }
  function chkDate0(d, label){ if(!isYmd(d)) throw fail(label + " muss JJJJ-MM-TT sein."); return d; }
  T.propose_experiment = {name: "propose_experiment", mutates: true,
    description: "Schlägt ein Selbstversuch-Experiment (N-of-1) vor: titel, hypothese, intervention, start (JJJJ-MM-TT), ende?, zielgroessen [{quelle: " + EXP_Q.join("|") + ", key, richtung: hoch|runter|egal}] (Quelle pf_werte: key = <routineId>.<schrittId> eines Zahlen-Schritts in Haut & Pflege, z. B. eine wöchentliche Zählung; Auswertung ab 2 Werten je Zeitraum), baseline_tage? (Standard 14). Der Nutzer bestätigt als Karte. Die spätere Auswertung ist beschreibend und kein Beleg für Ursache und Wirkung.",
    inputSchema: {type: "object", properties: {titel: {type: "string"}, hypothese: {type: "string"}, intervention: {type: "string"}, start: {type: "string"}, ende: {type: "string"},
      zielgroessen: {type: "array", items: {type: "object", properties: {quelle: {type: "string", enum: EXP_Q}, key: {type: "string"}, label: {type: "string"}, richtung: {type: "string", enum: ["hoch", "runter", "egal"]}}, required: ["quelle", "key"]}},
      baseline_tage: {type: "integer"}}, required: ["titel", "intervention", "start", "zielgroessen"]},
    check: function(inp){ expDoc(inp); },
    touches: function(inp){ return []; },
    preview: function(inp){
      var d = expDoc(inp);
      return {titel: tr("coach.pv.experiment", {t: d.titel}, "Experiment anlegen: {t}"), zeilen: [d.intervention, tr("coach.pv.zeitraum", {a: d.start, b: d.ende || "offen"}, "Zeitraum: {a} bis {b}"), tr("coach.pv.ziele", {x: d.zielgroessen.map(function(z){ return z.label; }).join(", ")}, "Zielgrößen: {x}"), tr("coach.pv.baseline", {n: d.baseline_tage}, "Baseline: {n} Tage vor dem Start")], kind: "experiment"};
    },
    execute: async function(inp){
      var d = expDoc(inp), id = uid(), s = await db();
      d.id = id;
      await s.doc("experimente/" + id).set(d);
      try{ BL.emit("experiment", {id: id}); }catch(e){}
      return cap({ok: true, pfad: "experimente/" + id, id: id});
    }};

  var REPORT_SECTIONS = ["stammdaten", "medikation", "injektionen", "blutwerte", "vital", "training", "befinden", "ereignisse", "fragen"];
  function reportMeta(inp){
    var von = chkDate0(inp.von, "von"), bis = chkDate0(inp.bis, "bis");
    if(bis < von) throw fail("bis liegt vor von.");
    var ab = Array.isArray(inp.abschnitte) && inp.abschnitte.length ? inp.abschnitte.filter(function(a){ return REPORT_SECTIONS.indexOf(a) >= 0; }) : REPORT_SECTIONS.filter(function(a){ return a !== "stammdaten"; });
    if(!ab.length) throw fail("abschnitte: erlaubt sind " + REPORT_SECTIONS.join(", ") + ".");
    var fr = (Array.isArray(inp.fragen) ? inp.fragen : []).slice(0, 8).map(function(x){ return {text: txt(x, 300), von: "nutzer"}; }).filter(function(x){ return x.text; });
    return {von: von, bis: bis, abschnitte: ab, sprache: txt(inp.sprache, 5) || (BL.i18n && BL.i18n.lang ? BL.i18n.lang() : "de"), stammdaten: ab.indexOf("stammdaten") >= 0, fragen: fr,
      titel: "Arzt-Report " + von + " bis " + bis, status: "entwurf", quelle: "coach"};
  }
  T.propose_report = {name: "propose_report", mutates: true,
    description: "Schlägt einen Arzt-Report (PDF zum Teilen) für einen Zeitraum vor: von, bis (JJJJ-MM-TT), abschnitte? (" + REPORT_SECTIONS.join(", ") + "), sprache?, fragen? (Fragen des Nutzers an den Arzt). Der Report beschreibt selbst erfasste Daten, ohne ärztliche Bewertung. Der Nutzer bestätigt als Karte, danach öffnet die App den Report.",
    inputSchema: {type: "object", properties: {von: {type: "string"}, bis: {type: "string"}, abschnitte: {type: "array", items: {type: "string", enum: REPORT_SECTIONS}}, sprache: {type: "string"}, fragen: {type: "array", items: {type: "string"}}}, required: ["von", "bis"]},
    check: function(inp){ reportMeta(inp); },
    touches: function(inp){ return []; },
    preview: function(inp){
      var m = reportMeta(inp);
      return {titel: tr("coach.pv.report", null, "Arzt-Report vorbereiten"), zeilen: [tr("coach.pv.zeitraum", {a: m.von, b: m.bis}, "Zeitraum: {a} bis {b}"), tr("coach.pv.abschnitte", {x: m.abschnitte.join(", ")}, "Abschnitte: {x}")].concat(m.fragen.map(function(f){ return "? " + f.text; })), kind: "report"};
    },
    execute: async function(inp){
      var m = reportMeta(inp), id = uid(), s = await db();
      m.id = id; m.t = Date.now();
      await s.doc("reports/" + id).set(m);
      try{ BL.emit("report", {id: id}); }catch(e){}
      try{ if(BL.nav && BL.nav.go) BL.nav.go("report", {id: id}); }catch(e){}
      return cap({ok: true, pfad: "reports/" + id, id: id, hinweis: "Der Report wurde als Entwurf angelegt und in der App geöffnet."});
    }};

  var REM_TYPES = ["einnahme", "injektion", "training", "checkin", "bluttest", "frei"];
  var REM_ZIEL = {einnahme: "supplements", injektion: "supplements", training: "training", checkin: "checkin", bluttest: "blutwerte", frei: "heute"};
  function remDoc(inp){
    var typ = String(inp.typ || ""); if(REM_TYPES.indexOf(typ) < 0) throw fail("typ muss einer von " + REM_TYPES.join(", ") + " sein.");
    var zeit = inp.zeit; if(!isHm(zeit)) throw fail("zeit muss HH:MM sein.");
    var tage = null;
    if(inp.tage != null){
      if(!Array.isArray(inp.tage)) throw fail("tage muss eine Liste von Wochentagen (1 = Montag bis 7 = Sonntag) sein.");
      tage = inp.tage.map(function(x){ return Math.round(Number(x)); }).filter(function(x, i, a){ return x >= 1 && x <= 7 && a.indexOf(x) === i; });
      if(!tage.length) tage = null;
    }
    var titel = txt(inp.titel, 60); if(!titel) throw fail("titel fehlt.");
    return {typ: typ, titel: titel, text: txt(inp.text, 200), zeit: zeit, tage: tage, aktiv: true, ziel: txt(inp.ziel, 30) || REM_ZIEL[typ], geplant_t: null, native_ids: [], quelle: "coach"};
  }
  T.propose_reminder = {name: "propose_reminder", mutates: true,
    description: "Schlägt eine Erinnerung vor: typ (" + REM_TYPES.join(", ") + "), titel, zeit (HH:MM), tage? (Wochentage 1 = Montag bis 7 = Sonntag; ohne Angabe täglich), text?, ziel? (Bereich, der beim Tippen öffnet). Der Nutzer bestätigt als Karte. Die Zustellung ist nur etwa zur Zeit (bis zu 10 Minuten Abweichung) und nur in der installierten App möglich.",
    inputSchema: {type: "object", properties: {typ: {type: "string", enum: REM_TYPES}, titel: {type: "string"}, zeit: {type: "string"}, tage: {type: "array", items: {type: "integer"}}, text: {type: "string"}, ziel: {type: "string"}}, required: ["typ", "titel", "zeit"]},
    check: function(inp){ remDoc(inp); },
    touches: function(inp){ return []; },
    preview: function(inp){
      var d = remDoc(inp), WD = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
      return {titel: tr("coach.pv.erinnerung", {t: d.titel}, "Erinnerung anlegen: {t}"), zeilen: [tr("coach.pv.zeit", {z: d.zeit, t: d.tage ? d.tage.map(function(x){ return WD[x - 1]; }).join(", ") : tr("coach.pv.taeglich", null, "täglich")}, "{z} Uhr, {t}")].concat(d.text ? [d.text] : []), kind: "erinnerung"};
    },
    execute: async function(inp){
      var d = remDoc(inp), id = uid(), s = await db();
      d.id = id;
      await s.doc("erinnerungen/" + id).set(d);
      var geplant = false;
      try{ if(BL.notify && BL.notify.plan){ await BL.notify.plan(d); geplant = true; } }catch(e){}
      try{ BL.emit("erinnerung", {id: id}); }catch(e){}
      return cap({ok: true, pfad: "erinnerungen/" + id, id: id, benachrichtigung_geplant: geplant});
    }};

  /* ---------- Ernährungsprofil (Paket P2, docs/ONBOARDING-PLAN.md E.5/E.6): nur Vorschlag, nie direkt ----------
     Die Schlüssellisten stehen hier noch einmal, weil diese Datei auch ohne BL.nutri geladen wird (Erzeugung von server/src/tools/defs.json);
     test/unit/nutri.spec.mjs vergleicht sie mit BL.nutri. Zielwerte gibt das Modell nie vor: sie werden mit BL.nutri.targets berechnet und in der Karte gezeigt. */
  var NQ_FORMS = ["omnivor", "flexitarisch", "pescetarisch", "vegetarisch", "vegan", "carnivor"];
  var NQ_KONZEPTE = ["dge", "phd", "mediterran", "mind", "dash", "blueprint", "optimix", "basisch", "paleo", "lowcarb", "keto", "carnivore", "if168", "if1410", "tre_early", "highprotein", "wfpb", "okinawa", "nordic"];
  var NQ_ALLERGENE = ["gluten", "krebstiere", "eier", "fisch", "erdnuesse", "soja", "milch", "schalenfruechte", "sellerie", "senf", "sesam", "sulfite", "lupinen", "weichtiere"];
  var NQ_UNVERTR = ["laktose", "fruktose_hoch", "histamin_hoch", "zoeliakie"];
  var NQ_ZIELE = ["halten", "abnehmen", "aufbauen"];
  var NQ_AKT = ["sitzend", "leicht", "aktiv", "sehr"];
  var NQ_KOCHT = ["ja", "manchmal", "nein"];
  var NQ_LAEDEN = ["rewe", "lidl", "aldi", "edeka", "bio", "wochenmarkt", "online", "sonstiges"];
  var NQ_FORM_DE = {omnivor: "Omnivor", flexitarisch: "Flexitarisch", pescetarisch: "Pescetarisch", vegetarisch: "Vegetarisch", vegan: "Vegan", carnivor: "Carnivor"};
  var NQ_ZIEL_DE = {halten: "Gewicht halten", abnehmen: "Abnehmen", aufbauen: "Aufbauen"};
  var NQ_AKT_DE = {sitzend: "Sitzend", leicht: "Leicht aktiv", aktiv: "Aktiv", sehr: "Sehr aktiv"};
  function nqEnum(v, list, label){ if(list.indexOf(v) < 0) throw fail(label + " muss einer von " + list.join(", ") + " sein."); return v; }
  function nqList(v, list, label){
    if(!Array.isArray(v)) throw fail(label + " muss eine Liste sein.");
    var out = []; v.forEach(function(x){ nqEnum(x, list, label); if(out.indexOf(x) < 0) out.push(x); });
    return out;
  }
  /** Prüft die Eingabe und gibt nur die gesetzten Felder zurück (Teilprofil) */
  function nqPatch(inp){
    inp = inp || {};
    var o = {};
    if(inp.form != null) o.form = nqEnum(inp.form, NQ_FORMS, "form");
    if(inp.konzepte != null){ o.konzepte = nqList(inp.konzepte, NQ_KONZEPTE, "konzepte"); if(!o.konzepte.length) o.konzepte = ["dge"]; }
    if(inp.allergene != null) o.allergene = nqList(inp.allergene, NQ_ALLERGENE, "allergene");
    if(inp.unvertraeglichkeiten != null) o.unvertraeglichkeiten = nqList(inp.unvertraeglichkeiten, NQ_UNVERTR, "unvertraeglichkeiten");
    if(inp.abneigungen != null){
      if(!Array.isArray(inp.abneigungen)) throw fail("abneigungen muss eine Liste von Namen sein.");
      var seen = {}; o.abneigungen = [];
      inp.abneigungen.forEach(function(a){ var n = txt(typeof a === "object" && a ? a.name : a, 60); if(n && !seen[fold(n)] && o.abneigungen.length < 40){ seen[fold(n)] = 1; o.abneigungen.push({name: n}); } });
    }
    if(inp.mahlzeiten_pro_tag != null) o.mahlzeiten_pro_tag = Math.round(numIn(inp.mahlzeiten_pro_tag, 1, 8, "mahlzeiten_pro_tag"));
    if(inp.essensfenster != null){
      if(Array.isArray(inp.essensfenster) && !inp.essensfenster.length) o.essensfenster = null;
      else { if(!Array.isArray(inp.essensfenster) || inp.essensfenster.length !== 2 || !isHm(inp.essensfenster[0]) || !isHm(inp.essensfenster[1])) throw fail("essensfenster muss [von, bis] im Format HH:MM sein (leere Liste = kein festes Fenster)."); o.essensfenster = [inp.essensfenster[0], inp.essensfenster[1]]; }
    }
    if(inp.kocht != null) o.kocht = nqEnum(inp.kocht, NQ_KOCHT, "kocht");
    if(inp.laeden != null) o.laeden = nqList(inp.laeden, NQ_LAEDEN, "laeden");
    if(inp.budget_monat != null) o.budget_monat = numIn(inp.budget_monat, 0, 10000, "budget_monat");
    if(inp.ziel != null) o.ziel = nqEnum(inp.ziel, NQ_ZIELE, "ziel");
    if(inp.aktivitaet != null) o.aktivitaet = nqEnum(inp.aktivitaet, NQ_AKT, "aktivitaet");
    if(!Object.keys(o).length) throw fail("Mindestens ein Feld angeben (" + Object.keys(NQ_SCHEMA).join(", ") + ").");
    return o;
  }
  var NQ_SCHEMA = {
    form: {type: "string", enum: NQ_FORMS, description: "Ernährungsform"},
    konzepte: {type: "array", items: {type: "string", enum: NQ_KONZEPTE}, description: "Konzepte, denen der Nutzer folgt (Mehrfachwahl); leer = dge. Nur Konzepte, die der Nutzer genannt hat"},
    allergene: {type: "array", items: {type: "string", enum: NQ_ALLERGENE}, description: "Allergien (EU-Allergene)"},
    unvertraeglichkeiten: {type: "array", items: {type: "string", enum: NQ_UNVERTR}, description: "Unverträglichkeiten"},
    abneigungen: {type: "array", items: {type: "string"}, description: "Lebensmittel, die der Nutzer nicht mag (Namen)"},
    mahlzeiten_pro_tag: {type: "integer", description: "Mahlzeiten pro Tag (1 bis 8)"},
    essensfenster: {type: "array", items: {type: "string"}, description: "[von, bis] als HH:MM; leere Liste = kein festes Fenster"},
    kocht: {type: "string", enum: NQ_KOCHT, description: "kocht der Nutzer selbst"},
    laeden: {type: "array", items: {type: "string", enum: NQ_LAEDEN}, description: "Einkaufsorte"},
    budget_monat: {type: "number", description: "Budget pro Monat in Euro, optional"},
    ziel: {type: "string", enum: NQ_ZIELE, description: "Zielrichtung (halten, abnehmen, aufbauen); kein Zielgewicht"},
    aktivitaet: {type: "string", enum: NQ_AKT, description: "Aktivität im Alltag ohne Training"}
  };
  async function nqCurrent(){ try{ return BL.nutri && BL.nutri.profil ? await BL.nutri.profil.load() : null; }catch(e){ return null; } }
  /* Vorabprüfung: Aufzählungen, Vereinbarkeit von Konzept und Form, optimiX nur für Minderjährige (bei bekanntem Alter) */
  async function nqValidate(c){
    var p = nqPatch(c);
    if(p.konzepte && BL.nutri){
      var cur = p.form ? null : await nqCurrent(), form = p.form || (cur && cur.form) || "omnivor", alter = null;
      try{ alter = BL.nutri.ageOf(BL.config.get().profile.geburtsdatum); }catch(e){}
      p.konzepte.forEach(function(k){
        if(BL.nutri.compat(k, form) === "nein") throw fail("Das Konzept " + k + " passt nicht zur Ernährungsform " + form + ".");
        if(k === "optimix" && alter !== null && alter >= 18) throw fail("optimix ist für Kinder und Jugendliche gedacht; das Profil gehört einer erwachsenen Person.");
      });
    }
    return p;
  }
  async function nqMerge(inp){
    var p = await nqValidate(inp), cur = await nqCurrent(), merged = Object.assign({}, cur || {}, p);
    var neu = !cur || ["form", "konzepte", "ziel", "aktivitaet"].some(function(k){ return p[k] !== undefined; });
    if(neu){ merged.ziele = null; merged.uebernommen_in_beispieltag = false; }
    return {patch: p, cur: cur, merged: merged, neu: neu};
  }
  T.propose_nutrition_profile = {name: "propose_nutrition_profile", mutates: true,
    description: "Schlägt das Ernährungsprofil des Nutzers vor (config/ernaehrungsprofil), damit er den Fragebogen nicht von Hand ausfüllen muss: form, konzepte, allergene, unvertraeglichkeiten, abneigungen, mahlzeiten_pro_tag, essensfenster, kocht, laeden, budget_monat, ziel, aktivitaet. Nur Angaben, die der Nutzer genannt hat; fehlt etwas, frag nach. Nur die gesetzten Felder ändern sich. Zielwerte (kcal, Protein, Ballaststoffe) gibst du nicht vor: die App berechnet sie aus Profil, Gewicht und Ziel und zeigt sie in der Karte; ein Zielgewicht gibt es nicht. Die App bildet die gewählte Leitlinie ab, sie empfiehlt keine Ernährungsweise; empfiehl selbst keine. Bei Hinweisen auf eine Essstörung rufst du dieses Werkzeug nicht auf. Der Nutzer bestätigt als Karte; der Beispieltag bleibt unverändert.",
    inputSchema: {type: "object", properties: NQ_SCHEMA},
    check: function(inp){ return VALIDATE.propose_nutrition_profile(Object.assign({}, inp)); },
    touches: function(){ return ["config/ernaehrungsprofil"]; },
    preview: async function(inp){
      var m = await nqMerge(inp), p = m.patch, d = BL.nutri.profil.normalize(m.merged), L = [];
      if(p.form) L.push(tr("nq.pv.form", {x: tr("nq.form." + p.form, null, NQ_FORM_DE[p.form])}, "Ernährungsform: {x}"));
      if(p.konzepte) L.push(tr("nq.pv.konzepte", {x: p.konzepte.map(function(k){ return tr("nq.k." + k, null, k); }).join(", ")}, "Konzepte: {x}"));
      if(p.allergene) L.push(tr("nq.pv.allergene", {x: p.allergene.length ? p.allergene.map(function(k){ return tr("nq.alg." + k, null, k); }).join(", ") : tr("nq.keine", null, "Keine")}, "Allergien: {x}"));
      if(p.unvertraeglichkeiten) L.push(tr("nq.pv.unvertraeglichkeiten", {x: p.unvertraeglichkeiten.length ? p.unvertraeglichkeiten.map(function(k){ return tr("nq.alg." + k, null, k); }).join(", ") : tr("nq.keine", null, "Keine")}, "Unverträglichkeiten: {x}"));
      if(p.abneigungen) L.push(tr("nq.pv.abneigungen", {x: p.abneigungen.length ? p.abneigungen.map(function(a){ return a.name; }).join(", ") : tr("nq.keine", null, "Keine")}, "Mag ich nicht: {x}"));
      if(p.mahlzeiten_pro_tag) L.push(tr("nq.pv.mahlzeiten", {n: p.mahlzeiten_pro_tag}, "Mahlzeiten pro Tag: {n}"));
      if(p.essensfenster !== undefined) L.push(p.essensfenster ? tr("nq.pv.fenster", {von: p.essensfenster[0], bis: p.essensfenster[1]}, "Essensfenster: {von} bis {bis} Uhr") : tr("nq.q5.kein", null, "Kein festes Fenster"));
      if(p.kocht) L.push(tr("nq.pv.kocht", {x: tr("nq.q6." + p.kocht, null, p.kocht)}, "Kocht selbst: {x}"));
      if(p.laeden) L.push(tr("nq.pv.laeden", {x: p.laeden.join(", ") || "-"}, "Einkaufsorte: {x}"));
      if(p.budget_monat !== undefined) L.push(tr("nq.pv.budget", {n: p.budget_monat}, "Budget pro Monat: {n} Euro"));
      if(p.ziel) L.push(tr("nq.pv.ziel", {x: tr("nq.q7." + p.ziel, null, NQ_ZIEL_DE[p.ziel])}, "Ziel: {x}"));
      if(p.aktivitaet) L.push(tr("nq.pv.aktivitaet", {x: tr("nq.akt." + p.aktivitaet, null, NQ_AKT_DE[p.aktivitaet])}, "Alltag: {x}"));
      if(m.neu){
        var z = await BL.nutri.profil.compute(d), parts = [];
        if(z.kcal !== null) parts.push(z.kcal + " kcal");
        if(z.protein_g !== null) parts.push(z.protein_g + " g " + tr("nq.pv.protein", null, "Protein"));
        if(z.ballaststoffe_g !== null) parts.push(z.ballaststoffe_g + " g " + tr("nq.pv.ballast", null, "Ballaststoffe"));
        if(z.kh_g !== undefined) parts.push(z.kh_g + " g " + tr("nq.pv.kh", null, "Kohlenhydrate"));
        L.push(tr("nq.pv.ziele", {x: parts.join(", ")}, "Berechnete Zielwerte: {x}"));
        if(z.hinweise.indexOf("profil_unvollstaendig") >= 0) L.push(tr("nq.q8.unvoll", null, "Profil unvollständig: Alter, Größe oder Gewicht fehlen. Ziele bleiben Standard."));
        if(z.hinweise.indexOf("restriktiv") >= 0) L.push(tr("nq.hinweis.restriktiv", null, "Dieses Konzept schließt Lebensmittelgruppen aus. Baseline prüft nur deine Zufuhr; über Eignung entscheidest du, bei Vorerkrankungen mit ärztlicher Begleitung."));
        if(z.schranken.length) L.push(tr("nq.pv.schranke", null, "Die Zielwerte halten die Untergrenzen der App ein (Grundumsatz, Mindestmenge, höchstens 500 kcal Defizit)."));
      }
      L.push(tr("nq.pv.beispieltag", null, "Dein Beispieltag wird nicht verändert."));
      return {titel: tr("nq.pv.titel", null, "Ernährungsprofil speichern"), zeilen: L.slice(0, 20), kind: "ernaehrungsprofil"};
    },
    execute: async function(inp){
      var m = await nqMerge(inp), d = BL.nutri.profil.normalize(m.merged);
      var saved = await BL.nutri.profil.save(d, {ziele: m.neu || !d.ziele});
      return cap({ok: true, pfad: "config/ernaehrungsprofil", ziele: saved.ziele || undefined, hinweis: "Das Profil ist gespeichert. Der Beispieltag wurde nicht verändert; das übernimmt der Nutzer im Fragebogen."});
    }};

  /* ---------- lesende Werkzeuge ---------- */
  function daysIn(inp, def, max){ var n = Math.round(Number(inp && inp.days)); return Math.max(1, Math.min(max || 120, isFinite(n) && n > 0 ? n : def)); }
  var R = {};
  R.get_wellbeing = {name: "get_wellbeing", koerper: true,
    description: "Befindens-Tagebuch der letzten N Tage (Standard 14): je Tag Werte (1-5), Symptome, Notiz, dazu 7-Tage-Mittel je Dimension. Selbst erfasste Werte, keine Bewertung.",
    inputSchema: {type: "object", properties: {days: {type: "integer"}}},
    execute: async function(inp){
      var days = daysIn(inp, 14, 90), s = await db(), list = await recent(s, "befinden", "datum", isoDaysAgo(days - 1), 200);
      list.sort(function(a, b){ return a.datum < b.datum ? 1 : -1; });
      var morgen = await recent(s, "pz_morgen", "datum", isoDaysAgo(days - 1), 120).catch(function(){ return []; });
      var out = {tage: days, anzahl: list.length, eintraege: list.slice(0, 40).map(function(x){ return {datum: x.datum, werte: x.werte, symptome: x.symptome && x.symptome.length ? x.symptome : undefined, notiz: x.notiz || undefined}; }),
        morgen_check: morgen.slice(0, 14).map(function(m){ return {datum: m.datum, kss: m.kss, erholt: m.erholt, qualitaet: m.qualitaet}; })};
      if(BL.wellbeing && BL.wellbeing.means){ try{ out.mittel_7_tage = BL.wellbeing.means(list, isoDaysAgo(6), isoDaysAgo(0)); }catch(e){} }
      return cap(out);
    }};
  R.get_intake = {name: "get_intake",
    description: "Einnahme-Log der letzten N Tage (Standard 7): je Tag die Pakete mit genommen/geplant und offenen Einträgen, dazu Adhärenz (Anteil genommener Einträge) über 7 und 30 Tage. auto:true = von der App automatisch als genommen angenommen (Auto-Füllen), nicht vom Nutzer bestätigt; automatisch_anteil_* nennt den Anteil. Trainingspakete (Pre-/Post-Workout, Zeiten mit Training) zählen nur an Tagen mit Eintrag; quelle training = beim Trainingsstart abgefragt.",
    inputSchema: {type: "object", properties: {days: {type: "integer"}}},
    execute: async function(inp){ return cap(await need2(BL.intake, "Das Einnahme-Log").summary(daysIn(inp, 7, 60))); }};
  R.get_injections = {name: "get_injections",
    description: "Injektions-Log der letzten N Tage (Standard 30): Präparat, Dosis, Stelle, Zeit; dazu die nächste Fälligkeit je Präparat, falls ein Abstand eingestellt ist.",
    inputSchema: {type: "object", properties: {days: {type: "integer"}}},
    execute: async function(inp){
      var days = daysIn(inp, 30, 365), s = await db(), list = await recent(s, "injektionen", "datum", isoDaysAgo(days - 1), 200);
      list.sort(function(a, b){ return (b.datum + (b.zeit || "")) < (a.datum + (a.zeit || "")) ? -1 : 1; });
      var out = {tage: days, anzahl: list.length, injektionen: list.slice(0, 40).map(function(x){ return {datum: x.datum, zeit: x.zeit, praeparat: x.praeparat, dosis: x.dosis_text || (x.dosis_mg != null ? x.dosis_mg + " mg" : undefined), stelle: x.stelle || undefined, notiz: x.notiz || undefined}; })};
      try{ if(BL.injections && BL.injections.nextDue) out.faellig = await BL.injections.nextDue(); }catch(e){}
      return cap(out);
    }};
  R.get_experiments = {name: "get_experiments",
    description: "Liste der Experimente (Selbstversuche) mit Status, Zeitraum und Zielgrößen. Optional nach status filtern (geplant, laeuft, beendet).",
    inputSchema: {type: "object", properties: {status: {type: "string", enum: ["geplant", "laeuft", "beendet"]}}},
    execute: async function(inp){
      var s = await db(), list = rows(await s.collection("experimente").get());
      if(inp && inp.status) list = list.filter(function(x){ return x.status === inp.status; });
      list.sort(function(a, b){ return String(b.start || "") < String(a.start || "") ? -1 : 1; });
      return cap({anzahl: list.length, experimente: list.slice(0, 20).map(function(x){ return {id: x.id, titel: x.titel, status: x.status, start: x.start, ende: x.ende, intervention: x.intervention, zielgroessen: (x.zielgroessen || []).map(function(z){ return z.label || z.key; }), stoerfaktoren: (x.stoerfaktoren || []).length}; })});
    }};
  R.get_experiment = {name: "get_experiment",
    description: "Ein Experiment im Detail (id aus get_experiments). Mit auswerten=true wird der Vorher-Nachher-Vergleich berechnet (beschreibend, mit Konfidenzintervall und Fallzahl; bei Pflege-Zählungen mit weniger als 7 Werten je Zeitraum nur Mittelwerte, siehe hinweis_text; kein Beleg für Ursache und Wirkung), ohne zu speichern.",
    inputSchema: {type: "object", properties: {id: {type: "string"}, auswerten: {type: "boolean"}}, required: ["id"]},
    execute: async function(inp){
      var d = await getDoc("experimente/" + String(inp.id || ""));
      if(!d) throw fail("Experiment " + inp.id + " nicht gefunden.");
      var out = {id: inp.id, experiment: d};
      if(inp.auswerten){
        var ev = BL.experiments && (BL.experiments.evaluate || BL.experiments.auswerten);
        if(typeof ev === "function"){ try{ out.auswertung_berechnet = await ev.call(BL.experiments, inp.id); }catch(e){ out.auswertung_fehler = (e && e.message) || String(e); } }
        else out.hinweis = "Die Auswertung ist in dieser App-Version noch nicht verfügbar; gespeichert ist " + (d.auswertung ? "eine frühere Auswertung." : "keine Auswertung.");
      }
      return cap(out);
    }};
  R.get_longevity = {name: "get_longevity", koerper: true,
    description: "Longevity-Marker kompakt: letzte VO2max, Griffkraft, Körperzusammensetzung und Glukose-Kennzahlen mit Datum und Quelle. Selbst erfasste oder vom Gerät gemessene Werte, keine Bewertung.",
    inputSchema: {type: "object", properties: {}},
    execute: async function(){
      var s = await db(), last = function(arr, f){ return arr.filter(f).sort(function(a, b){ return String(b.datum || b.id) < String(a.datum || a.id) ? -1 : 1; })[0] || null; };
      var res = await Promise.all([s.collection("hc_tage").where("typ", "==", "VO2max").get().then(rows).catch(function(){ return []; }), s.collection("dd_tests").get().then(rows).catch(function(){ return []; }),
        s.collection("koerper_messungen").get().then(rows).catch(function(){ return []; }), s.collection("hc_glukose").get().then(rows).catch(function(){ return []; })]);
      var v = last(res[0], function(){ return true; }), g = last(res[1], function(x){ return x.grip_l_kg != null || x.grip_r_kg != null; }), k = last(res[2], function(){ return true; }), gl = last(res[3], function(){ return true; });
      var vf = v && v.felder && v.felder["VO2max (ml/min/kg)"];
      return cap({vo2max: v ? {datum: v.datum, wert: vf ? vf.avg : null, methode: v.methode || undefined, quelle: v.quelle} : null,
        griffkraft: g ? {datum: g.datum || g.id, links_kg: g.grip_l_kg, rechts_kg: g.grip_r_kg} : null, koerperzusammensetzung: k, glukose: gl ? {datum: gl.datum, kennzahlen: gl.kennzahlen} : null});
    }};
  /* get_measurements: Blutdruck und Gewicht als kompakte Zeilen (format 2), alle anderen Arten als Objekte. Die Ausgabe bleibt immer gültiges JSON:
     passt sie nicht ins Limit, fallen die ältesten Zeilen weg (gezeigt < anzahl), nie ein abgeschnittener String. */
  var Q_KURZ = {"health-connect": "hc", "google-health": "gh", "healthkit": "hk", "manuell": "man", "mock": "mock"};
  var Q_LANG = {hc: "health-connect", gh: "google-health", hk: "healthkit", man: "manuell", mock: "Testdaten", drive: "Datei-Import (Google Drive)"};
  function quelleKurz(q){
    q = String(q == null ? "" : q);
    if(Q_KURZ[q]) return Q_KURZ[q];
    return /^[A-Za-z0-9_-]{20,}$/.test(q) ? "drive" : q.slice(0, 12);
  }
  /* Ortszeit mit Sekunden: aus der Dokument-ID JJJJ-MM-TTTHHMMSS (dieselbe Ortszeit, in der das Dokument entstand), sonst aus r.t, sonst die Minute aus r.zeit */
  function zeitMitSek(r){
    var m = /^(\d{4}-\d{2}-\d{2})T(\d{2})(\d{2})(\d{2})$/.exec(String(r.id || ""));
    if(m && m[1] === r.datum) return m[1] + "T" + m[2] + ":" + m[3] + ":" + m[4];
    var d = typeof r.t === "number" && isFinite(r.t) ? new Date(r.t) : null;
    if(d) return r.datum + "T" + pad2(d.getHours()) + ":" + pad2(d.getMinutes()) + ":" + pad2(d.getSeconds());
    return r.datum + "T" + (/^\d{2}:\d{2}$/.test(String(r.zeit || "")) ? r.zeit : "00:00") + ":00";
  }
  function fitRows(out, limit){
    var w = out.werte;
    function mark(){ out.gezeigt = w.length; if(w.length < out.anzahl) out.hinweis_gekuerzt = "nur die neuesten " + w.length + " von " + out.anzahl; }
    mark();
    while(w.length && JSON.stringify(out).length > limit){ w.pop(); mark(); }
    return out;
  }
  R.get_measurements = {name: "get_measurements", koerper: true,
    description: "Messwerte einer Art der letzten N Tage (Standard 90): art gewicht, blutdruck, griffkraft, vo2max, koerperzusammensetzung oder taille. Selbst erfasste oder vom Gerät gemessene Werte, keine Bewertung. "+
      "Blutdruck und Gewicht kommen kompakt (format 2): felder nennt die Spalten, werte sind Zeilen als Listen, quellen löst die Kurzquellen auf, zeit ist die Ortszeit JJJJ-MM-TTTHH:MM:SS (mit Sekunden), neueste zuerst; gezeigt kleiner als anzahl heißt, die ältesten fehlen (hinweis_gekuerzt). Ältere App-Versionen liefern stattdessen Objekte mit datum und zeit.",
    inputSchema: {type: "object", properties: {art: {type: "string", enum: ["gewicht", "blutdruck", "griffkraft", "vo2max", "koerperzusammensetzung", "taille"]}, days: {type: "integer"}}, required: ["art"]},
    execute: async function(inp, ctx){
      var days = daysIn(inp, 90, 365), cutoff = isoDaysAgo(days - 1), art = String(inp.art || ""), s = await db(), out = [], compact = null;
      var limit = ctx && ctx.cloud ? 20000 : TOOL_CAP;
      if(art === "gewicht"){
        out = (await recent(s, "hc_tage", "datum", cutoff, 1500)).filter(function(r){ return r.typ === "Gewicht" && r.felder && r.felder.Gewicht; }).map(function(r){ return {datum: r.datum, wert: r.felder.Gewicht.avg, quelle: r.quelle}; });
        out.sort(function(a, b){ return a.datum < b.datum ? 1 : a.datum > b.datum ? -1 : 0; });
        compact = {felder: ["datum", "wert", "quelle"], hinweis: "wert in kg (Tageswert), neueste zuerst", rows: out.map(function(r){ return [r.datum, r.wert, quelleKurz(r.quelle)]; })};
      } else if(art === "vo2max"){
        out = (await recent(s, "hc_tage", "datum", cutoff, 1500)).filter(function(r){ return r.typ === "VO2max" && r.felder && r.felder["VO2max (ml/min/kg)"]; }).map(function(r){ return {datum: r.datum, wert: r.felder["VO2max (ml/min/kg)"].avg, quelle: r.quelle}; });
      } else if(art === "blutdruck"){
        var bp = (await recent(s, "hc_blutdruck", "datum", cutoff, 800)).map(function(r){ return {z: zeitMitSek(r), sys: r.sys, dia: r.dia, puls: r.puls == null ? null : r.puls, q: quelleKurz(r.quelle)}; });
        bp.sort(function(a, b){ return a.z < b.z ? 1 : a.z > b.z ? -1 : 0; });
        out = bp;
        compact = {felder: ["zeit", "sys", "dia", "puls", "quelle"], hinweis: "zeit = Ortszeit des Geräts JJJJ-MM-TTTHH:MM:SS (mit Sekunden), neueste zuerst; puls null = nicht gemessen",
          rows: bp.map(function(r){ return [r.z, r.sys, r.dia, r.puls, r.q]; })};
      } else if(art === "griffkraft"){
        out = (await recent(s, "dd_tests", "datum", cutoff, 200)).filter(function(r){ return r.grip_l_kg != null || r.grip_r_kg != null; }).map(function(r){ return {datum: r.datum, links_kg: r.grip_l_kg, rechts_kg: r.grip_r_kg}; });
      } else if(art === "koerperzusammensetzung" || art === "taille"){
        out = (await recent(s, "koerper_messungen", "datum", cutoff, 200)).filter(function(r){ return art === "taille" ? r.taille_cm != null : true; });
      } else throw fail("art muss gewicht, blutdruck, griffkraft, vo2max, koerperzusammensetzung oder taille sein.");
      if(!compact) out.sort(function(a, b){ return a.datum < b.datum ? 1 : a.datum > b.datum ? -1 : 0; });
      if(compact){
        var used = {}; compact.rows.forEach(function(r){ used[r[r.length - 1]] = 1; });
        var qn = {}; Object.keys(used).forEach(function(k){ if(Q_LANG[k]) qn[k] = Q_LANG[k]; });
        return fitRows({art: art, tage: days, anzahl: out.length, gezeigt: 0, format: 2, felder: compact.felder, quellen: qn, hinweis: compact.hinweis, werte: compact.rows}, limit);
      }
      return fitRows({art: art, tage: days, anzahl: out.length, gezeigt: 0, werte: out}, limit);
    }};
  R.get_reminders = {name: "get_reminders",
    description: "Die Erinnerungen der App (Typ, Titel, Zeit, Wochentage, aktiv).",
    inputSchema: {type: "object", properties: {}},
    execute: async function(){
      var s = await db(), list = rows(await s.collection("erinnerungen").get()).filter(function(x){ return x.typ !== "pflege"; });   /* Pflegedaten sieht der Coach nicht (Entscheidung 10.6) */
      return cap({anzahl: list.length, erinnerungen: list.slice(0, 30).map(function(x){ return {id: x.id, typ: x.typ, titel: x.titel, zeit: x.zeit, tage: x.tage || "täglich", aktiv: x.aktiv !== false}; })});
    }};
  R.get_notes = {name: "get_notes",
    description: "Notizen aus dem Notizbuch der letzten N Tage (Standard 30), neueste zuerst.",
    inputSchema: {type: "object", properties: {days: {type: "integer"}}},
    execute: async function(inp){
      var days = daysIn(inp, 30, 365), s = await db(), list = await recent(s, "notizen", "datum", isoDaysAgo(days - 1), 200);
      list.sort(function(a, b){ return (b.t || 0) - (a.t || 0); });
      return cap({tage: days, anzahl: list.length, notizen: list.slice(0, 40).map(function(x){ return {id: x.id, datum: x.datum, text: x.text, bezug: x.bezug || undefined}; })});
    }};

  /* ---------- Protokolle (core/72-protokolle.js, 22.11.2026): lesen und Wechsel vorschlagen ---------- */
  var PK_BEREICHE = ["ernaehrung", "training", "supplements", "pflege", "messung", "injektion", "routine"];
  function pkFind(list, x){ x = String(x == null ? "" : x).trim().toLowerCase(); if(!x) return null; return list.filter(function(o){ return o.id === x || String(o.name || "").trim().toLowerCase() === x; })[0] || list.filter(function(o){ return String(o.name || "").toLowerCase().indexOf(x) >= 0; })[0] || null; }
  function pkZiel(inp){
    var P = BL.protokolle; if(!P || !P.geladen()) throw fail("Protokolle sind noch nicht geladen.");
    var modus = ["heute", "morgen", "nurheute", "datum"].indexOf(inp.modus) >= 0 ? inp.modus : (isYmd(inp.ab) ? "datum" : "heute");
    if(modus === "datum" && !isYmd(inp.ab)) throw fail("ab muss JJJJ-MM-TT sein.");
    if(inp.phase){ var ph = pkFind(P.phasen(), inp.phase); if(!ph) throw fail("Phase nicht gefunden: " + inp.phase); return {phase: ph, modus: modus, ab: inp.ab || null}; }
    if(PK_BEREICHE.indexOf(inp.bereich) < 0) throw fail("bereich muss einer von " + PK_BEREICHE.join(", ") + " sein.");
    var reihen = P.reihenVon(inp.bereich), r = inp.reihe ? pkFind(reihen, inp.reihe) : null, pr = null;
    if(inp.protokoll){ var alle = []; reihen.forEach(function(x){ alle = alle.concat(P.protokolleVon(x)); }); pr = pkFind(alle, inp.protokoll); if(!pr) throw fail("Protokoll nicht gefunden: " + inp.protokoll); if(!r) r = P.reihe(pr.reihe); }
    if(!r) throw fail("Reihe oder Protokoll angeben (Name aus get_protocols).");
    return {bereich: inp.bereich, reihe: r, protokoll: pr, modus: modus, ab: inp.ab || null};
  }
  R.get_protocols = {name: "get_protocols",
    description: "Protokolle der App: je Bereich (ernaehrung, training, supplements, pflege, messung, injektion, routine) das Protokoll von heute mit Stand und Schritten, alle Reihen (Protokolle mit Wechselregel) und die Phasen (Bündel über alle Bereiche) samt aktiver Phase.",
    inputSchema: {type: "object", properties: {datum: {type: "string", description: "JJJJ-MM-TT, Standard heute"}}},
    execute: async function(inp){
      var P = BL.protokolle; if(!P) throw fail("Protokolle fehlen in dieser Version.");
      var datum = inp && isYmd(inp.datum) ? inp.datum : today(), tg = await P.tag(datum);
      return cap({datum: datum, phase: tg.phase ? tg.phase.name : null,
        heute: tg.bereiche.map(function(b){ return {bereich: b.bereich, protokolle: b.eintraege.map(function(e){ return {name: e.protokoll.name, reihe: e.reihe ? e.reihe.name : null, tag: e.n > 1 ? (e.index + 1) + "/" + e.n : undefined, getauscht: e.quelle === "tausch" || undefined,
          stand: e.stand || undefined, schritte: e.schritte.length ? e.schritte.map(function(s){ return {text: s.text, erledigt: s.erledigt}; }) : undefined}; }), naechster: b.naechster || undefined}; }),
        reihen: PK_BEREICHE.map(function(b){ return {bereich: b, reihen: P.reihenVon(b).map(function(r){ return {name: r.name, regel: r.regel && r.regel.art, protokolle: P.protokolleVon(r).map(function(p){ return p.name; })}; })}; }),
        phasen: P.phasen().map(function(ph){ return {name: ph.name, bereiche: Object.keys(ph.reihen)}; })});
    }};
  T.propose_protocol_switch = {name: "propose_protocol_switch", mutates: true,
    description: "Schlägt einen Wechsel des Protokolls vor (der Nutzer bestätigt in der App): entweder phase (Name einer Phase, stellt alle Bereiche um) oder bereich plus reihe und/oder protokoll (Namen aus get_protocols). modus: heute | morgen | nurheute | datum (dann ab: JJJJ-MM-TT).",
    inputSchema: {type: "object", properties: {phase: {type: "string"}, bereich: {type: "string", enum: PK_BEREICHE}, reihe: {type: "string"}, protokoll: {type: "string"}, modus: {type: "string", enum: ["heute", "morgen", "nurheute", "datum"]}, ab: {type: "string"}}},
    check: function(inp){ pkZiel(inp || {}); },
    touches: function(){ return []; },
    preview: function(inp){
      var z = pkZiel(inp || {}), wann = z.modus === "datum" ? tr("pk.coach.ab", {d: z.ab}, "ab {d}") : tr("pk.w.m." + z.modus, null, z.modus);
      if(z.phase) return {titel: tr("pk.coach.phase", {name: z.phase.name}, "Phase „{name}“ aktivieren"), zeilen: [wann], kind: "protokoll"};
      return {titel: tr("pk.coach.wechsel", {name: z.protokoll ? z.protokoll.name : z.reihe.name}, "Protokoll „{name}“ aktivieren"), zeilen: [tr("pk.b." + z.bereich, null, z.bereich) + " · " + wann], kind: "protokoll"};
    },
    execute: async function(inp){
      var z = pkZiel(inp || {}), P = BL.protokolle, r;
      if(z.phase) r = await P.phaseAktivieren(z.phase.id, {modus: z.modus === "nurheute" ? "heute" : z.modus, ab: z.ab});
      else r = await P.wechsel({bereich: z.bereich, reihe: z.reihe.id, protokoll: z.protokoll ? z.protokoll.id : null, modus: z.modus, ab: z.ab});
      return cap({ok: true, ab: r.ab, bis: r.bis || undefined});
    }};

  /* ---------- propose_geraetestufen (Stufen-Auto, docs/PLAN-STUFEN-AUTO.md Abschnitt 6) ----------
     Gewichtsstufen von Geräten aus Text oder Foto der Beschriftung, als Vorschlagskarte. Eigenes, nicht medizinisches Werkzeug (nicht auf der Sperrliste des Servers);
     mitAnhang:true erlaubt es in gdWrapTools auch bei Fotos und Dateien in der Anfrage (nur Zahlen und Übungsnamen aus dem Plan, Karte, erst „Übernehmen“ schreibt).
     Geschrieben wird über BL.tl.stufenSetzen (das laufende Trainingsmodul ist der eine Schreiber des Plans), sonst direkt in config/plan (ohne config/plan_backup). */
  var STF_GERAETE = 30, STF_UEB = 12;
  function stfFehlerText(k){ return k === "lb" ? tr("stufen.err.lb", null, "Mehr als 60 Stufen in Pfund: bitte jede Stufe einzeln angeben.") : tr("stufen.err.zahl", null, "Mindestens zwei Gewichte zwischen 0 und 1000 kg angeben."); }
  function stfFmt(v){ var r = Math.round(v * 100) / 100; return String(r).replace(".", ","); }
  function stfAehnlich(name, kat){
    var f = fold(name), ws = f.split(" ").filter(function(w){ return w.length >= 4; }), out = [];
    Object.keys(kat).forEach(function(n){
      var g = fold(n); if(!g) return;
      if(g.indexOf(f) >= 0 || (f.length >= 4 && f.indexOf(g) >= 0) || ws.some(function(w){ return g.indexOf(w) >= 0; })) out.push(n);
    });
    return out.slice(0, 4);
  }
  function stfName(x, kat){
    var n = txt(x, 80); if(!n) return null;
    if(Object.prototype.hasOwnProperty.call(kat, n) && kat[n] && typeof kat[n] === "object") return {name: n};
    var f = fold(n), hit = Object.keys(kat).filter(function(k){ return fold(k) === f; });
    if(hit.length === 1) return {name: hit[0]};
    return {nicht: n, aehnlich: stfAehnlich(n, kat)};
  }
  function stfRasterListe(st){
    var o = [], b = st.base || 0; for(var k = 0; b + k * st.step <= st.max + 1e-6 && k < 400; k++){ var v = Math.round((b + k * st.step) * 100) / 100; if(v > 0) o.push(v); }
    return o;
  }
  /* gleich dem Bestand: dieselben Gewichte (Liste gegen Liste, Raster gegen Raster mit bis), unabhängig von der Speicherform */
  function stfListeVon(c){
    if(c.stack && c.stack.length) return BL.tlStufen.stackListe(c);
    if(c.step && c.max != null) return stfRasterListe({step: c.step, base: c.base, max: c.max});
    return null;
  }
  function stfGleich(c, liste){ var a = stfListeVon(c); return !!a && JSON.stringify(a) === JSON.stringify(liste); }
  async function stfBuild(inp){
    if(!BL.tlStufen) throw fail("Gerätestufen sind in dieser App-Version noch nicht verfügbar.");
    if(!inp || !Array.isArray(inp.geraete) || !inp.geraete.length) throw fail("geraete fehlt: mindestens ein Gerät mit uebungen und stufen (oder von, bis, schritt).");
    if(inp.geraete.length > STF_GERAETE) throw fail("Höchstens " + STF_GERAETE + " Geräte je Aufruf.");
    var plan = await getDoc("config/plan"), kat = (plan && plan.catalog) || null;
    if(!kat || !Object.keys(kat).length) throw fail("Es gibt noch keinen Trainingsplan mit Übungen.");
    var sessions = [];
    try{ var s = await db(); (await s.collection("sessions").orderBy("date", "desc").limit(5).get()).forEach(function(d){ var x = d.data(); if(x && x.ex) sessions.push(x); }); }catch(e){}
    var zeilen = [], nicht = [], frei = [], treffer = 0;
    inp.geraete.forEach(function(g, i){
      if(!g || typeof g !== "object") throw fail("Gerät " + (i + 1) + ": Objekt erwartet.");
      if(!Array.isArray(g.uebungen) || !g.uebungen.length || g.uebungen.length > STF_UEB) throw fail("Gerät " + (i + 1) + ": uebungen muss 1 bis " + STF_UEB + " Namen enthalten.");
      if(g.einheit != null && g.einheit !== "kg" && g.einheit !== "lb") throw fail("Gerät " + (i + 1) + ": einheit ist 'kg' oder 'lb'.");
      var r = BL.tlStufen.lies({stufen: g.stufen, von: g.von, bis: g.bis, schritt: g.schritt, zusatz: g.zusatz, einheit: g.einheit, geraet: g.geraet});
      if(r.fehler) throw fail("Gerät " + (i + 1) + ": " + stfFehlerText(r.fehler));
      var namen = [];
      g.uebungen.forEach(function(x){
        var m = stfName(x, kat);
        if(!m) return;
        if(m.nicht){ nicht.push({x: m.nicht, l: m.aehnlich}); return; }
        if(BL.tlStufen.frei(m.name, kat)){ if(frei.indexOf(m.name) < 0) frei.push(m.name); return; }
        BL.tlStufen.mitglieder(BL.tlStufen.schluessel(m.name, kat), kat).forEach(function(n){ if(kat[n] && namen.indexOf(n) < 0) namen.push(n); });
        if(namen.indexOf(m.name) < 0) namen.push(m.name);
      });
      if(!namen.length) return;
      treffer++;
      var st = {};
      if(r.stack){ st.stack = r.stack; if(r.addon) st.addon = r.addon; } else { st.step = r.step; if(r.base) st.base = r.base; st.max = r.max; }
      var warn = [];
      if(r.warn.indexOf("lb") >= 0) warn.push(tr("stufen.pv.warn.lb", null, "Aus Pfund umgerechnet."));
            var liste = st.stack ? BL.tlStufen.stackListe({stack: st.stack, addon: st.addon}) : stfRasterListe(st), bad = [];
      var gleich = namen.every(function(n){ return stfGleich(kat[n], liste); });
      if(!gleich && namen.some(function(n){ var c = kat[n]; return (c.stack && c.stack.length) || (c.step && c.stufenQ); })) warn.push(tr("stufen.pv.warn.ersetzt", null, "Ersetzt die bisher eingetragenen Stufen."));
      BL.tlStufen.werte(BL.tlStufen.schluessel(namen[0], kat), sessions, kat, []).forEach(function(w){ if(w.beleg >= 1 && !liste.some(function(v){ return Math.abs(v - w.kg) <= 0.1; })) bad.push(w.kg); });
      if(bad.length) warn.push(tr("stufen.pv.warn.passt", {n: bad.length, l: bad.map(stfFmt).join(", ")}, bad.length + " eingetragene Gewichte passen nicht: " + bad.map(stfFmt).join(", ")));
      if(typeof g.unsicher === "string" && txt(g.unsicher, 200)) warn.push(txt(g.unsicher, 200));
      var geraet = r.geraet || "", gruppe = namen.length > 1 ? (geraet || namen[0]).slice(0, 40) : "";
      var device = (geraet && namen.every(function(n){ return !kat[n].device; })) ? geraet : "";
      zeilen.push({namen: namen, st: st, liste: liste, gleich: gleich, warn: warn, gruppe: gruppe, device: device});
    });
    if(!treffer){
      var msg = "Keine der Übungen steht im Plan oder hat Gerätestufen."
        + (nicht.length ? " Nicht gefunden: " + nicht.map(function(n){ return n.x + (n.l.length ? " (ähnlich: " + n.l.join(", ") + ")" : ""); }).join("; ") + "." : "")
        + (frei.length ? " Ohne Gerätestufen (freies Gewicht, Band, Körpergewicht, Zeit): " + frei.join(", ") + "." : "")
        + " Namen genau wie in get_training angeben.";
      throw fail(msg);
    }
    return {zeilen: zeilen, nicht: nicht, frei: frei, quelle: txt(inp.quelle, 80)};
  }
  /* 2.35.0 (B3, Meldung Nutzer 22.11.): eigenes Lebensmittel anlegen (Text oder Foto eines Nährwert-Etiketts). Vorschlag mit derselben Importkarte wie
     propose_import kind „lebensmittel“, erst „Übernehmen“ schreibt lebensmittel/<id>. Eigener Name, weil propose_import im Baseline-Guthaben gesperrt ist
     (server/src/coach/policy.ts); dieses Werkzeug berührt nur Nährwerte (kein Gesundheitsbezug) und braucht keinen Server-Deploy. */
  function lmImport(inp){
    var o = isObj(inp) ? inp : {}, row = {};
    ["name", "kategorie", "portion", "mikronaehrstoffe", "notiz", "quelle_typ"].forEach(function(k){ if(o[k] != null) row[k] = o[k]; });
    ["kcal", "protein_g", "fett_g", "ges_fett_g", "kh_g", "zucker_g", "ballaststoffe_g", "salz_g"].forEach(function(k){ if(o[k] != null) row[k] = o[k]; });
    if(!row.quelle_typ) row.quelle_typ = o.vom_foto ? "Etikett (Foto)" : "Annahme: Angabe im Chat";
    if(!BL.importer) throw fail("Import ist in dieser Ansicht nicht verfügbar.");
    return {kind: "lebensmittel", rows: [row], quelle: txt(o.name, 80)};
  }
  T.propose_lebensmittel = {name: "propose_lebensmittel", mutates: true, mitAnhang: true,
    description: "Legt ein neues eigenes Lebensmittel unter „Meine Lebensmittel“ an, aus einem Foto des Nährwert-Etiketts oder aus Angaben des Nutzers. Der Nutzer bestätigt den Vorschlag als Karte, erst dann wird gespeichert. Werte je portion wie gedruckt (meist 100 g); nicht deklarierte Werte weglassen (nie 0 erfinden). Danach kann log_meal das Lebensmittel eintragen.",
    inputSchema: {type: "object", properties: {
      name: {type: "string", maxLength: 120, description: "Produktname wie auf der Packung, mit Marke"},
      kategorie: {type: "string", enum: ["Gemüse", "Obst", "Protein", "Milchprodukt", "Getreide", "Nüsse/Samen", "Fett/Öl", "Getränk", "Sonstiges"]},
      portion: {type: "string", maxLength: 40, description: "Bezugsmenge der Werte, z. B. 100 g oder 100 ml"},
      kcal: {type: "number"}, protein_g: {type: "number"}, fett_g: {type: "number"}, ges_fett_g: {type: "number"},
      kh_g: {type: "number"}, zucker_g: {type: "number"}, ballaststoffe_g: {type: "number"}, salz_g: {type: "number"},
      mikronaehrstoffe: {type: "string", maxLength: 600, description: "Stoff: Menge Einheit; …"},
      notiz: {type: "string", maxLength: 400},
      vom_foto: {type: "boolean", description: "true, wenn die Werte von einem Etikett-Foto stammen"}
    }, required: ["name"]},
    preview: async function(inp){ return BL.importer.preview(lmImport(inp)); },
    execute: async function(inp){ return BL.importer.applyInput(lmImport(inp)); }
  };
  T.propose_geraetestufen = {name: "propose_geraetestufen", mutates: true, mitAnhang: true,
    description: "Schlägt die Gewichtsstufen von Trainingsgeräten vor, gelesen aus einem Text des Nutzers oder einem Foto der Gerätebeschriftung. Der Nutzer bestätigt den Vorschlag als Karte, erst dann wird gespeichert. Lies vorher get_training (Übungsnamen). geraete = eine Zeile je Gerät: uebungen = alle Übungen des Plans an diesem Gerät (Namen genau wie im Plan; bei Unsicherheit die wahrscheinlichste eintragen, nicht nachfragen: der Nutzer sieht die Zuordnung in der Karte), entweder stufen = jede beschriftete Stufe in gedruckter Reihenfolge oder von, bis, schritt bei gleichmäßigem Stapel, zusatz = Zusatzgewichte, einheit 'kg' oder 'lb' (nicht selbst umrechnen; stehen kg und lb nebeneinander, kg nehmen), geraet = kurze Bezeichnung. Nichts schätzen und nichts ergänzen; Verdecktes oder Unleserliches in unsicher nennen.",
    inputSchema: {type: "object", properties: {
      geraete: {type: "array", minItems: 1, maxItems: STF_GERAETE, items: {type: "object", properties: {
        uebungen: {type: "array", minItems: 1, maxItems: STF_UEB, items: {type: "string"}, description: "Übungen des Plans an diesem Gerät, Namen genau wie im Plan"},
        stufen: {type: "array", items: {type: "number"}, description: "jede beschriftete Stufe in gedruckter Reihenfolge (2 bis 60 Zahlen)"},
        von: {type: "number"}, bis: {type: "number"}, schritt: {type: "number"},
        zusatz: {type: "array", items: {type: "number"}, description: "Zusatzgewichte am Stapel"},
        einheit: {type: "string", enum: ["kg", "lb"]},
        geraet: {type: "string", maxLength: 40, description: "kurze Bezeichnung des Geräts, z. B. Kabelzug"},
        unsicher: {type: "string", maxLength: 200, description: "was verdeckt oder unleserlich war"}
      }, required: ["uebungen"]}},
      quelle: {type: "string", maxLength: 80, description: "z. B. Foto vom 22.11."}
    }, required: ["geraete"]},
    check: async function(inp){ await stfBuild(inp); },
    touches: function(){ return ["config/plan"]; },
    preview: async function(inp){
      var b = await stfBuild(inp), L = [];
      b.zeilen.forEach(function(z){
        var nm = z.namen.join(", "), st = z.st;
        if(z.gleich) L.push(tr("stufen.pv.gleich", {name: nm}, nm + ": unverändert"));
        else if(st.stack) L.push(tr("stufen.pv.liste", {name: nm, n: z.liste.length, a: stfFmt(z.liste[0]), b: stfFmt(z.liste[z.liste.length - 1])}, nm + ": " + z.liste.length + " Stufen, " + stfFmt(z.liste[0]) + "–" + stfFmt(z.liste[z.liste.length - 1]) + " kg"));
        else L.push(tr("stufen.pv.raster", {name: nm, a: stfFmt(st.base || st.step), b: stfFmt(st.max), s: stfFmt(st.step)}, nm + ": " + stfFmt(st.base || st.step) + "–" + stfFmt(st.max) + " kg in " + stfFmt(st.step) + "-kg-Schritten"));
        z.warn.forEach(function(w){ L.push("– " + w); });
      });
      b.nicht.forEach(function(n){ L.push(tr("stufen.pv.ohne", {x: n.x, l: n.l.join(", ") || "-"}, "Nicht zugeordnet: " + n.x + " (ähnlich: " + (n.l.join(", ") || "-") + ")")); });
      b.frei.forEach(function(x){ L.push(tr("stufen.pv.frei", {x: x}, x + " hat keine Gerätestufen (freies Gewicht, Band, Körpergewicht oder Zeit).")); });
      var n = b.zeilen.length;
      return {titel: tr("stufen.pv.titel", {n: n}, "Gerätestufen: " + n + (n === 1 ? " Gerät" : " Geräte")), zeilen: L.slice(0, 40), kind: "stufen"};
    },
    execute: async function(inp){
      var b = await stfBuild(inp), todo = b.zeilen.filter(function(z){ return !z.gleich; }), zeilen = todo.map(function(z){
        var st = Object.assign({}, z.st); if(z.device) st.device = z.device;
        return {namen: z.namen, stufen: st, geraet: z.gruppe};
      });
      var n = todo.length, hinweis = tr("stufen.pv.fertig", {n: n}, "Stufen für " + n + (n === 1 ? " Gerät" : " Geräte") + " gespeichert. Zurücknehmen: Training, +, Gerätestufen.");
      if(!n) return {ok: true, geraete: 0, hinweis: tr("stufen.pv.gleich", {name: ""}, "unverändert")};
      var done = false;
      if(BL.tl && typeof BL.tl.stufenSetzen === "function"){ try{ done = (await BL.tl.stufenSetzen(zeilen, "coach")) === true; }catch(e){ done = false; } }
      if(!done){
        var p = await getDoc("config/plan"); if(!p || !p.catalog) throw fail("Es gibt noch keinen Trainingsplan.");
        var t = Date.now();
        zeilen.forEach(function(z){ if(z.geraet) p = BL.tlStufen.gruppe(p, z.namen, z.geraet, t); p = BL.tlStufen.setze(p, z.namen, z.stufen, "coach", t); });
        p.t = Date.now();
        var s = await db(); await s.doc("config/plan").set(p);
        try{ BL.emit("plan", p); }catch(e){}
      }
      return {ok: true, geraete: n, hinweis: hinweis};
    }};

  var DIRECT = ["log_day", "log_meal", "log_wellbeing", "log_intake", "log_injection", "log_measurement", "log_set", "log_session", "add_note", "log_eeg_night"];
  var PROPOSE = ["propose_change", "propose_delete", "propose_experiment", "propose_report", "propose_reminder", "propose_nutrition_profile", "propose_geraetestufen", "propose_protocol_switch", "propose_lebensmittel"];
  var READ = ["get_wellbeing", "get_intake", "get_injections", "get_experiments", "get_experiment", "get_longevity", "get_measurements", "get_reminders", "get_notes", "get_protocols"];

  /* Vorabprüfung (tool.check, aufgerufen von BL.guard.wrapTools vor Direkteintrag UND vor der Vorschlagskarte): dieselbe Validierung wie before/preview,
     damit ein Tippfehler des Modells (unbekannte Übung, falsches Datum, fehlendes Gewicht) als Werkzeugfehler zurückgeht und keine kaputte Karte entsteht.
     Arbeitet auf einer Kopie der Eingabe (before ergänzt private Felder wie _id/_sid). */
  var VALIDATE = {
    log_day: function(c){ return dayBuild(c, false); },
    log_meal: function(c){ return mealBuild(c); },
    log_set: function(c){ return T.log_set.preview(c); },
    log_session: function(c){ return sessBuild(c); },
    log_measurement: function(c){ return T.log_measurement.preview(c); },
    add_note: function(c){ if(!txt(c.text, 2000)) throw fail("text fehlt."); },
    log_eeg_night: function(c){ return T.log_eeg_night.preview(c); },
    propose_nutrition_profile: function(c){ return nqValidate(c); }
  };
  DIRECT.forEach(function(n){
    T[n].check = async function(inp){
      var c = Object.assign({}, inp);
      await T[n].before(c);
      if(VALIDATE[n]) await VALIDATE[n](c);
    };
  });

  BL.toolsWrite = {
    DIRECT: DIRECT, PROPOSE: PROPOSE, READ: READ, ALLOW: Object.keys(ALLOW),
    /** Alle Werkzeuge dieser Datei; die Reihenfolge ist die im Coach (Lesen zuletzt) */
    list: function(){ return DIRECT.map(function(n){ return T[n]; }).concat(PROPOSE.map(function(n){ return T[n]; })).concat(READ.map(function(n){ return R[n]; })); },
    tool: function(name){ return T[name] || R[name] || null; },
    /** Ernährungs-Bausteine für Auto-Füllen (core/78-autofill.js): keine zweite Kopie der Rechenlogik */
    er: {buildDayDoc: buildDayDoc, loadFoods: loadFoods, loadRef: loadRef, refMeals: refMeals, mealKey: mealKey, macroSum: macroSum, summeHinweis: summeHinweis, itemsOf: itemsOf}
  };
})();
