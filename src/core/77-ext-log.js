/* ===================================================================
   Einnahme-Log, Injektions-Log, Befindens-Tagebuch (PLAN-STUFE2 F3, F5). Besitzer: C3.
   BL.intake      Tagespakete abhaken, Adhärenz           Collection sp_log/{datum}_{zeitSlug}
   BL.injections  Injektions-Log, Rotation, Bezug Blutabnahme  Collection injektionen/{id}, Konfiguration config/injektion
   BL.wellbeing   Befinden, Symptome, Morgen-Check        Collection befinden/{datum}; pz_morgen/{datum} bleibt im Format des Körper-Bereichs
   Dazu die Registrierungen: Bereich checkin (BL.nav.register), Heute-Zeilen, „+“-Einträge, Profil-Zeilen, Zeile im Körper-Bereich.
   Die Funktionen nehmen das Eingabeobjekt, prüfen es und liefern {pfad, pfade, doc}; sie werfen Error (mit .code) bei ungültigen Eingaben.
   Coach-Werkzeuge (C1) rufen: log/paths/list/summary (intake), log/paths/list (injections), save/paths/list (wellbeing).
   Texte über BL.t (Namensräume intake.*, inj.*, wb.*); Datenwerte (Einnahmezeiten, Stellen, Symptom-Tags) stehen so in der DB, wie sie eingegeben wurden.
   =================================================================== */
(function(){
  "use strict";
  var DAY = 864e5;

  /* ---------- Hilfen ---------- */
  function t(k, p){ try{ return BL.t ? BL.t(k, p) : k; }catch(e){ return k; } }
  function esc(s){ return BL.ui && BL.ui.esc ? BL.ui.esc(s) : String(s == null ? "" : s).replace(/[&<>"']/g, function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; }); }
  function p2(n){ return (n < 10 ? "0" : "") + n; }
  var U = BL.util.day, ymd = U.ymd, isYmd = U.isYmd, addDays = U.addDays, dayDiff = U.dayDiff, atMs = U.atMs, slugify = U.slugify, isoWeekday = U.isoWeekday;   /* core/08-util-day.js */
  function hhmm(d){ d = d || new Date(); return p2(d.getHours()) + ":" + p2(d.getMinutes()); }
  function isHm(s){ return typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s); }
  function isNum(x){ return typeof x === "number" && isFinite(x); }
  function fail(code, msg){ var e = new Error(msg); e.code = code; return e; }
  function fdate(s, style){ try{ return BL.i18n && BL.i18n.date ? BL.i18n.date(s, style || "short") : s; }catch(e){ return s; } }
  function fnum(x, d){ try{ return BL.i18n && BL.i18n.num ? BL.i18n.num(x, d == null ? {} : {d: d}) : String(x); }catch(e){ return String(x); } }
  function checkDatum(d){
    if(d == null || d === "") return ymd();
    if(!isYmd(d)) throw fail("invalid_argument", t("wb.err.datum"));
    if(d > ymd()) throw fail("invalid_argument", t("wb.err.zukunft"));
    return d;
  }
  /* roher Store ohne Präfix: Collections mit Präfix schreibt man voll aus (sp_log, pz_morgen) */
  function db(){ return BL.store(""); }
  function rowsOf(snap){ return (snap && snap.docs ? snap.docs : []).filter(function(d){ return d.exists !== false; }).map(function(d){ return Object.assign({id: d.id}, d.data()); }); }
  async function allDocs(d, coll){ return rowsOf(await d.collection(coll).get()); }
  async function oneDoc(d, path){ var s = await d.doc(path).get(); return s && s.exists ? s.data() : null; }
  /* Dokumente ab einem Datum (Bereichsabfrage, sonst alle lesen und filtern) */
  async function since(d, coll, field, cutoff){
    try{ return rowsOf(await d.collection(coll).where(field, ">=", cutoff).get()); }
    catch(e){ return (await allDocs(d, coll)).filter(function(r){ return String(r[field] || "") >= cutoff; }); }
  }
  function watch(coll, fn){
    var off = null, dead = false;
    db().then(function(d){ if(dead || !d) return; off = d.collection(coll).onSnapshot(function(s){ fn(rowsOf(s)); }, function(){}); }).catch(function(){});
    return function(){ dead = true; if(off) off(); };
  }
  function norm(s){ return String(s == null ? "" : s).replace(/\s+/g, " ").trim().toLowerCase(); }
  /* Schreibende Funktionen laufen nacheinander: zwei schnelle Tipps lesen sonst beide den alten Tagesstand und überschreiben sich */
  var chain = Promise.resolve();
  function serial(fn){ var r = chain.then(fn, fn); chain = r.catch(function(){}); return r; }

  /* =================================================================
     Einnahme-Log: sp_log/{YYYY-MM-DD}_{zeitSlug} = {datum, zeit, items:{<sp_item-id>:true|false}, t, quelle}
     Paket = alle sp_items mit status "aktiv", deren einnahmezeit die Zeit enthält (Formate der Skills bleiben unverändert).
     Feste Wochentage (RM-1211 R2): sp_items/{id}.wochentage = [1..7] (1 = Montag … 7 = Sonntag); fehlt es, ist leer oder enthält nichts Gültiges, gilt der Eintrag täglich.
     „Paket am Tag X“ = pkgItems(items, zeit, datum): aktive Einträge mit der Zeit, die am lokalen Datum fällig sind (faellig). pkgAlle ignoriert die Wochentage (für Listen aller Einträge).
     ================================================================= */
  /* Die fünf Standardzeiten haben feste Slugs (bestehende sp_log-Dokumente bleiben gültig). Alle weiteren Zeiten, die bei mindestens einem aktiven Eintrag stehen,
     werden zu eigenen Paketen: Doc-ID {datum}_{slug des gespeicherten Textes}, Anzeige als gespeicherter Text. */
  var ZEITEN = ["Morgens", "Mittags", "Pre-Workout", "Post Workout", "Sleep"];
  var ZSLUG = {"Morgens": "morgens", "Mittags": "mittags", "Pre-Workout": "pre_workout", "Post Workout": "post_workout", "Sleep": "sleep"};
  var STD_SLUGS = ZEITEN.map(function(z){ return ZSLUG[z]; });
  var ZALIAS = {morgen: "Morgens", frueh: "Morgens", früh: "Morgens", mittag: "Mittags", abend: "Sleep", abends: "Sleep", schlaf: "Sleep", nacht: "Sleep", nachts: "Sleep",
    "pre-workout": "Pre-Workout", preworkout: "Pre-Workout", pre: "Pre-Workout", pre_workout: "Pre-Workout", "pre workout": "Pre-Workout",
    "post workout": "Post Workout", "post-workout": "Post Workout", postworkout: "Post Workout", post: "Post Workout", post_workout: "Post Workout"};
  var OHNE = "Ohne Einnahmezeit";
  function has(o, k){ return Object.prototype.hasOwnProperty.call(o, k); }
  function isStd(z){ return has(ZSLUG, z); }
  function hash36(s){ var h = 5381, i; for(i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); }
  var SLUGC = {};
  /* Stabiler Slug einer Einnahmezeit: Standardzeiten wie bisher; sonst klein, ä/ö/ü/ß -> ae/oe/ue/ss, Nicht-Alphanumerisches -> _ (nichts Lesbares übrig -> Hash).
     Ein Slug, der einem Standard-Slug gleicht (z. B. „pre workout“), bekommt das Präfix zeit_, damit nie ein Standardpaket überschrieben wird. */
  function zeitSlug(z){
    z = String(z == null ? "" : z).trim();
    if(isStd(z)) return ZSLUG[z];
    var k = "k" + z, s = SLUGC[k];
    if(s !== undefined) return s;
    s = slugify(z).slice(0, 60).replace(/_+$/, "");
    if(!s) s = "z" + hash36(z);
    if(STD_SLUGS.indexOf(s) >= 0) s = "zeit_" + s;
    SLUGC[k] = s;
    return s;
  }
  function cmpText(a, b){ return String(a).localeCompare(String(b), "de") || (a < b ? -1 : a > b ? 1 : 0); }
  /* Einsortierung zusätzlicher Zeiten: „morgen“/„früh“ -> direkt nach Morgens, „mittag“ -> nach Mittags, „abend“/„nacht“ -> vor Sleep, sonst am Ende */
  function anchorOf(z){
    var s = String(z).normalize("NFC").toLowerCase();
    if(/morgen|fr(ü|ue)h/.test(s)) return "m";
    if(/mittag/.test(s)) return "t";
    if(/abend|nacht/.test(s)) return "a";
    return "e";
  }
  /* Standardreihenfolge mit den übergebenen zusätzlichen Zeiten (Texte, ohne Standardzeiten) */
  function layout(extras){
    var g = {m: [], t: [], a: [], e: []};
    extras.slice().sort(cmpText).forEach(function(x){ g[anchorOf(x)].push(x); });
    return [ZEITEN[0]].concat(g.m, [ZEITEN[1]], g.t, [ZEITEN[2], ZEITEN[3]], g.a, [ZEITEN[4]], g.e);
  }
  /* Beliebige Liste von Einnahmezeiten (Standard, weitere, „Ohne Einnahmezeit“) in die Anzeigereihenfolge bringen; Duplikate fallen weg */
  function orderZeiten(list){
    var seen = {}, ex = [], ohne = false, out = [];
    (Array.isArray(list) ? list : []).forEach(function(x){
      x = String(x == null ? "" : x).trim(); if(!x || has(seen, x)) return;
      seen[x] = 1;
      if(x === OHNE) ohne = true; else if(!isStd(x)) ex.push(x);
    });
    layout(ex).forEach(function(z){ if(has(seen, z)) out.push(z); });
    if(ohne) out.push(OHNE);
    return out;
  }
  function zeitenOf(it){
    var z = it && it.einnahmezeit;
    if(typeof z === "string") z = z.split(/[,;\/]/);
    if(!Array.isArray(z)) return [];
    return z.map(function(x){ return String(x).trim(); }).filter(Boolean);
  }
  /* Feste Wochentage eines Eintrags: sortierte Liste 1..7 (1 = Montag); leer = täglich. Akzeptiert Zahlen und Zahl-Strings, Liste oder Text „1,4“; Ungültiges wird ignoriert,
     bleibt nichts Gültiges übrig oder sind alle sieben Tage gewählt, ist der Eintrag täglich. */
  function wochentageOf(it){
    var w = it && it.wochentage;
    if(typeof w === "string") w = w.split(/[,;\/\s]+/);
    if(!Array.isArray(w)) return [];
    var out = [];
    w.forEach(function(x){
      if(typeof x === "string" && !/^\s*\d+\s*$/.test(x)) return;
      if(typeof x !== "string" && typeof x !== "number") return;
      var n = Number(x);
      if(n === Math.floor(n) && n >= 1 && n <= 7 && out.indexOf(n) < 0) out.push(n);
    });
    out.sort(function(a, b){ return a - b; });
    return out.length === 7 ? [] : out;
  }
  /* Ist der Eintrag am lokalen Datum fällig? (ohne gültige Wochentage täglich; ungültiges Datum -> heute) */
  function faellig(it, datum){
    /* Protokolle (core/72-protokolle.js): schließt das Supplement-Protokoll des Tages den Eintrag aus, ist er an diesem Tag nicht fällig */
    try{ if(it && it.id && BL.protokolle && BL.protokolle.ausgeschlossen("supplements", it.id, isYmd(datum) ? datum : ymd())) return false; }catch(e){}
    var w = wochentageOf(it);
    if(!w.length) return true;
    return w.indexOf(isoWeekday(isYmd(datum) ? datum : ymd())) >= 0;
  }
  /* Nächster Einnahmetag ab `von` (JJJJ-MM-TT, inklusive); mit logs (sp_log-Dokumente) und genommen heute zählt `von` nicht mehr. null = Eintrag hat keine Wochentage (täglich) */
  function naechsteEinnahme(it, von, logs){
    var w = wochentageOf(it); if(!w.length) return null;
    if(!it || it.status !== "aktiv") return null;       /* pausiert oder archiviert: keine nächste Einnahme */
    von = isYmd(von) ? von : ymd();
    var z = zeitenOf(it);
    if(!z.length) return null;                           /* Wochentage gelten nur mit Einnahmezeit (sonst in keinem Paket) */
    var genommen = (logs || []).some(function(l){ return l && l.datum === von && l.items && l.items[it.id] === true && z.some(function(x){ return l.zeit && sameZeit(x, l.zeit); }); });
    var d = genommen ? addDays(von, 1) : von;
    for(var i = 0; i < 8; i++, d = addDays(d, 1)) if(w.indexOf(isoWeekday(d)) >= 0) return d;
    return null;
  }
  /* Anzeige der Wochentage: in der Reihenfolge der Sprache (Wochenbeginn), Kurzform ohne Punkt („Mo, Do“) oder Langform („Montag und Donnerstag“) */
  function tageSortiert(w){
    var start = BL.i18n && BL.i18n.weekStart ? BL.i18n.weekStart() : 1;
    return w.slice().sort(function(a, b){ return ((a - start + 7) % 7) - ((b - start + 7) % 7); });
  }
  function tagName(n, stil){
    try{ return BL.i18n.isoDayName(n, stil).replace(/\.$/, ""); }catch(e){ return String(n); }
  }
  function tageText(it, stil){
    var w = wochentageOf(it); if(!w.length) return "";
    var names = tageSortiert(w).map(function(n){ return tagName(n, stil === "lang" ? "long" : "short"); });
    if(stil === "lang"){ try{ return BL.i18n.list(names); }catch(e){} }
    return names.join(", ");
  }
  /* „Montag und Donnerstag, morgens“ (leer ohne feste Wochentage) */
  function rhythmusText(it){
    var tage = tageText(it, "lang"); if(!tage) return "";
    var zs = zeitenOf(it).map(function(z){ var l = zeitLabel(z); try{ return l.toLocaleLowerCase(BL.i18n.locale()); }catch(e){ return l.toLowerCase(); } });
    return zs.length ? tage + ", " + zs.join(", ") : tage;
  }
  /* „Nächste Einnahme: Mo 16.11.“ bzw. „… heute“ (leer ohne feste Wochentage) */
  function naechsteText(it, von, logs){
    var d = naechsteEinnahme(it, von, logs); if(!d) return "";
    if(d === (isYmd(von) ? von : ymd())) return t("intake.wt.heute");
    return t("intake.wt.naechste", {datum: tagName(isoWeekday(d), "short") + " " + fdate(d, "dm")});
  }
  /* Zusätzliche Zeiten (nicht Standard): bei aktiven Einträgen und in vorhandenen Log-Dokumenten (damit der Verlauf nach Pausieren bleibt).
     Schreibweisen, die denselben Slug ergeben, sind ein Paket; als Text gilt die häufigste, bei Gleichstand die alphabetisch erste. */
  function extraTexts(items, logs){
    var by = {};
    function add(x){
      x = String(x == null ? "" : x).trim(); if(!x || isStd(x)) return;
      var k = "k" + zeitSlug(x), b = by[k] || (by[k] = {});
      b["k" + x] = {text: x, n: (b["k" + x] ? b["k" + x].n : 0) + 1};
    }
    (items || []).forEach(function(it){ if(it && it.status === "aktiv") zeitenOf(it).forEach(add); });
    (logs || []).forEach(function(l){ if(l && l.zeit) add(l.zeit); });
    return Object.keys(by).map(function(k){
      var v = Object.keys(by[k]).map(function(j){ return by[k][j]; });
      v.sort(function(a, b){ return b.n - a.n || (a.text < b.text ? -1 : a.text > b.text ? 1 : 0); });
      return v[0].text;
    });
  }
  /* Alle Zeiten, für die es Pakete geben kann: Standardzeiten plus zusätzliche, in Anzeigereihenfolge */
  function zeitenList(items, logs){ return layout(extraTexts(items, logs)); }
  function zeitIndex(zs){ var idx = {}; zs.forEach(function(z, i){ idx["k" + zeitSlug(z)] = i; }); return function(z){ var i = idx["k" + zeitSlug(z)]; return i === undefined ? 99 : i; }; }
  function sameZeit(a, b){ return a === b || (!isStd(a) && !isStd(b) && zeitSlug(a) === zeitSlug(b)); }
  /* Eingabe -> Einnahmezeit: Standardzeit (Groß-/Kleinschreibung egal); mit items zusätzlich eine Zeit aus den aktiven Einträgen (Vorrang vor Synonymen);
     sonst Synonym (abend, pre workout …); unbekannt -> null */
  function normZeit(z, items){
    if(z == null) return null;
    var s = String(z).trim(), n = norm(s), i;
    if(!s) return null;
    for(i = 0; i < ZEITEN.length; i++) if(ZEITEN[i].toLowerCase() === n) return ZEITEN[i];
    if(items){
      var ex = extraTexts(items, null), sl = zeitSlug(s);
      for(i = 0; i < ex.length; i++) if(norm(ex[i]) === n) return ex[i];
      for(i = 0; i < ex.length; i++) if(zeitSlug(ex[i]) === sl) return ex[i];
    }
    return has(ZALIAS, n) ? ZALIAS[n] : null;
  }
  function zeitLabel(z){ return isStd(z) ? t("intake.zeit." + ZSLUG[z]) : String(z); }
  /* Fehlertext mit den möglichen Eingaben: Standardzeiten plus zusätzliche Zeiten, die ein aktiver Eintrag hat */
  function zeitFehler(items){
    var list = ZEITEN.concat(items ? extraTexts(items, null) : []);
    return fail("invalid_argument", t("intake.err.zeit", {zeiten: orderZeiten(list).join(", ")}));
  }
  function byKatName(a, b){ return String(a.kategorie || "").localeCompare(String(b.kategorie || "")) || String(a.name || "").localeCompare(String(b.name || "")); }
  /* Alle aktiven Einträge einer Zeit, unabhängig von den Wochentagen (Listen aller Einträge, Auswahl der Auto-Pakete) */
  function pkgAlle(items, zeit){ return items.filter(function(it){ return it && it.status === "aktiv" && zeitenOf(it).some(function(x){ return sameZeit(x, zeit); }); }).sort(byKatName); }
  /* Paket am Tag `datum` (lokal, Standard heute): die Einträge der Zeit, die an diesem Tag fällig sind */
  function pkgItems(items, zeit, datum){ var d = isYmd(datum) ? datum : ymd(); return pkgAlle(items, zeit).filter(function(it){ return faellig(it, d); }); }
  function intakeId(datum, zeit){ return datum + "_" + zeitSlug(zeit); }
  function logKey(l){ return l.datum + "|" + zeitSlug(l.zeit); }

  /* Trainingspakete (PLAN-TRAINING-EINNAHME): "pre" = vor dem Training (Slug pre_workout oder Text mit training/workout), "post" = danach (Slug post_workout oder „post“ im Text), sonst null.
     „nach“ gilt nicht als Merkmal („Nachmittags“). Bedingte Pakete zählen in Adhärenz, Raster und Heute-Stand nur an Tagen mit Log-Dokument. */
  function trainingKind(zeit){
    var z = String(zeit == null ? "" : zeit), slug = zeitSlug(z), s = z.normalize("NFC").toLowerCase();
    if(slug === "post_workout") return "post";
    if(slug === "pre_workout") return "pre";
    if(!/training|workout/.test(s)) return null;
    return /post/.test(s) ? "post" : "pre";
  }
  function isBedingt(z){ return trainingKind(z) !== null; }
  /* Kombipräparat = mehr als eine Wirkstoffzeile in den Zutaten („Zutat, Menge“; Kopfzeile ohne Komma und Hilfsstoffe zählen nicht) */
  function isKombi(it){ return String((it && it.zutaten) || "").split("\n").filter(function(l){ return l.indexOf(",") > 0 && !/^\s*hilfsstoff/i.test(l); }).length > 1; }
  /* Vorher-Pakete in Anzeigereihenfolge (aktive Einträge vorhanden) */
  function prePkgs(items){ return zeitenList(items, []).filter(function(z){ return trainingKind(z) === "pre" && pkgItems(items, z).length > 0; }); }
  /* Vorauswahl nach Uhrzeit: vormittags (vor 14 Uhr) Anker m, e, t, a; sonst a, e, t, m; der erste Kandidat mit dem besten Rang gewinnt */
  function pickPrePkg(zeiten, hour){
    var order = hour < 14 ? ["m", "e", "t", "a"] : ["a", "e", "t", "m"], best = null, bestR = 99;
    (zeiten || []).forEach(function(z){ var r = order.indexOf(anchorOf(z)); if(r < bestR){ best = z; bestR = r; } });
    return best;
  }
  function preStatus(items, logs, zeit, datum){
    var k = zeitSlug(zeit), log = (logs || []).filter(function(l){ return l && l.datum === datum && l.zeit && zeitSlug(l.zeit) === k; })[0] || null, ids = pkgItems(items, zeit).map(function(i){ return i.id; });
    return {log: log, voll: !!(log && log.items && ids.length && ids.every(function(id){ return log.items[id] === true; }))};
  }

  /* Eingabe -> Liste von sp_item-IDs (ID, Name genau, Name enthält eindeutig); unbekannt -> Fehler mit Hinweis */
  function resolveItems(list, items){
    var out = [];
    (Array.isArray(list) ? list : [list]).forEach(function(q){
      var s = String(q == null ? "" : q).trim(); if(!s) return;
      var low = s.toLowerCase();
      var hit = items.filter(function(i){ return i.id === s; })[0] || items.filter(function(i){ return String(i.name || "").toLowerCase() === low; })[0];
      if(!hit){
        var part = items.filter(function(i){ return String(i.name || "").toLowerCase().indexOf(low) >= 0; });
        if(part.length === 1) hit = part[0];
        else if(part.length > 1) throw fail("ambiguous", t("intake.err.mehrdeutig", {name: s, treffer: part.slice(0, 5).map(function(i){ return i.name || i.id; }).join(", ")}));
      }
      if(!hit) throw fail("not_found", t("intake.err.unbekannt", {name: s, bereich: (BL.nav && BL.nav.labelOf ? BL.nav.labelOf("supplements") : "Supps & Meds")}));
      if(out.indexOf(hit.id) < 0) out.push(hit.id);
    });
    return out;
  }

  /* Adhärenz (rein): genommen/geplant über die letzten `days` Tage inklusive heute.
     Geplant = Schlüssel des Log-Dokuments (Stand beim Eintragen), ohne Log-Dokument die aktiven Einträge der Zeit. Pakete ohne Log zählen ab dem ersten Logtag als nicht
     genommen. Heute zählt nur für Pakete, die schon ein Log-Dokument haben (der Abend ist am Morgen noch nicht verpasst).
     Bedingte Pakete (Pre-/Post-Workout, Zeiten mit Training/Workout) zählen nur an Tagen mit Log-Dokument. */
  function calcAdherence(items, logs, days, today){
    today = today || ymd();
    var m = {}, first = null;
    logs.forEach(function(l){ if(l && l.datum && l.zeit){ m[logKey(l)] = l; if(first === null || l.datum < first) first = l.datum; } });
    var res = {tage: 0, geplant: 0, genommen: 0, prozent: null, von: null}, auto = 0;
    if(first === null) return res;
    var start = addDays(today, -(days - 1)); if(start < first) start = first;
    res.von = start;
    var zs = zeitenList(items, logs), plan = {};
    /* geplant je Zeit und Wochentag (Einträge mit festen Wochentagen zählen nur an ihren Tagen) */
    function planOf(z, d){ var k = zeitSlug(z) + "|" + isoWeekday(d); return plan[k] || (plan[k] = pkgItems(items, z, d).map(function(i){ return i.id; })); }
    for(var d = start; d <= today; d = addDays(d, 1)){
      var counted = false;
      zs.forEach(function(z){
        var l = m[d + "|" + zeitSlug(z)], ids;
        if(l && l.items && typeof l.items === "object") ids = Object.keys(l.items);
        else if(d === today || isBedingt(z)) return;
        else ids = planOf(z, d);
        if(!ids.length) return;
        counted = true; res.geplant += ids.length;
        if(l && l.items) ids.forEach(function(id){ if(l.items[id] === true){ res.genommen++; if(l.quelle === "auto") auto++; } });
      });
      if(counted) res.tage++;
    }
    res.prozent = res.geplant ? Math.round(res.genommen / res.geplant * 100) : null;
    /* Auto-Füllen (PLAN-AUTOFUELLEN): Anteil der automatisch angenommenen Einträge; ohne Auto-Dokumente bleiben die Felder weg */
    if(auto > 0){ res.auto = auto; res.auto_prozent = res.geplant ? Math.round(auto / res.geplant * 100) : null; }
    return res;
  }
  /* Status je Zeit für einen Tag: [{zeit, gesamt, genommen, hatLog}] (nur Zeiten mit Paket oder Log) */
  function dayStatus(items, logs, datum, opts){
    var m = {}, aus = opts && opts.autoSlugs || [];
    logs.forEach(function(l){ if(l && l.datum === datum && l.zeit) m[zeitSlug(l.zeit)] = l; });
    var out = [];
    zeitenList(items, logs).forEach(function(z){
      var pk = pkgItems(items, z, datum), l = m[zeitSlug(z)], map = l && l.items || {};
      var n = pk.filter(function(i){ return map[i.id] === true; }).length;
      /* Auto-Paket ohne Dokument: gilt als angenommen (wird beim Tageswechsel eingetragen) */
      if(!l && pk.length && aus.indexOf(zeitSlug(z)) >= 0){ out.push({zeit: z, gesamt: pk.length, genommen: pk.length, hatLog: false, angenommen: true}); return; }
      if(pk.length || l) out.push({zeit: z, gesamt: pk.length, genommen: n, hatLog: !!l, bedingt: !l && isBedingt(z)});
    });
    return out;
  }
  /* Raster für den Verlauf: je Zeit eine Zeile, je Tag eine Zelle {datum, state: voll|teil|nichts|leer|offen, n, m} */
  function calcCells(items, logs, days, today, opts){
    today = today || ymd();
    var aus = opts && opts.autoSlugs || [];
    var m = {}, first = null, dates = [], i;
    logs.forEach(function(l){ if(l && l.datum && l.zeit){ m[logKey(l)] = l; if(first === null || l.datum < first) first = l.datum; } });
    for(i = days - 1; i >= 0; i--) dates.push(addDays(today, -i));
    var rows = [];
    zeitenList(items, logs).forEach(function(z){
      var zk = zeitSlug(z), pk = pkgAlle(items, z), any = logs.some(function(l){ return l && l.zeit && zeitSlug(l.zeit) === zk; });
      if(!pk.length && !any) return;
      rows.push({zeit: z, cells: dates.map(function(d){
        var l = m[d + "|" + zk], ids = l && l.items ? Object.keys(l.items) : pkgItems(items, z, d).map(function(x){ return x.id; });
        if(l){
          var n = ids.filter(function(id){ return l.items[id] === true; }).length, c = {datum: d, state: !ids.length ? "leer" : n === ids.length ? "voll" : n > 0 ? "teil" : "nichts", n: n, m: ids.length};
          if(l.quelle === "auto") c.auto = true;
          return c;
        }
        /* bedingtes Paket ohne Dokument: leer; nur heute mit Auto-Füllen an gilt es wie jedes Auto-Paket als angenommen (wie dayStatus und Snapshot) */
        if(first === null || d < first || !ids.length || (isBedingt(z) && !(d === today && aus.indexOf(zk) >= 0))) return {datum: d, state: "leer", n: 0, m: ids.length};
        if(d === today) return aus.indexOf(zk) >= 0 ? {datum: d, state: "offen", n: 0, m: ids.length, angenommen: true} : {datum: d, state: "offen", n: 0, m: ids.length};
        return {datum: d, state: "nichts", n: 0, m: ids.length};
      })});
    });
    return {tage: dates, zeiten: rows};
  }

  /* Pakete, die heute als angenommen gelten (Auto-Füllen an, Paket gewählt, ohne Dokument); BL.autofill ist optional und liest synchron aus seinem Cache */
  function autoSlugs(items){ try{ return BL.autofill && BL.autofill.spAutoSlugs ? BL.autofill.spAutoSlugs(items) : []; }catch(e){ return []; } }

  async function intakeLog(inp){
      inp = inp || {};
      var datum = checkDatum(inp.datum);
      var d = await db(); if(!d) throw fail("no_store", t("intake.err.speicher"));
      var items = await allDocs(d, "sp_items"), zeit = normZeit(inp.zeit, items);
      if(!zeit) throw zeitFehler(items);
      var pk = pkgItems(items, zeit, datum);
      var wanted = inp.items == null || (Array.isArray(inp.items) && !inp.items.length) ? pk.map(function(i){ return i.id; }) : resolveItems(inp.items, items);
      if(!wanted.length){
        /* Einträge mit dieser Zeit gibt es, aber keiner ist an diesem Tag fällig (feste Wochentage) */
        if(pkgAlle(items, zeit).length) throw fail("empty", t("intake.err.nichtFaellig", {zeit: zeitLabel(zeit), datum: fdate(datum, "short")}));
        throw fail("empty", t("intake.err.leer", {zeit: zeitLabel(zeit)}));
      }
      var id = intakeId(datum, zeit), ref = d.doc("sp_log/" + id), snap = await ref.get(), prev = snap.exists ? snap.data() : null;
      var map = Object.assign({}, prev && prev.items);
      /* vorbelegung: fehlendes Dokument eines Auto-Pakets startet mit „alles genommen“ (der Nutzer wählt nur die Ausnahme ab).
         "auto" (Coach, Connector): vorbelegen, wenn das Paket an diesem Tag als angenommen gilt (BL.autofill.spAssumed) */
      var vb = inp.vorbelegung === true;
      if(inp.vorbelegung === "auto" && !prev && BL.autofill && BL.autofill.spAssumed && BL.autofill.get().sp.an){
        var dl = (await since(d, "sp_log", "datum", datum)).filter(function(l){ return l.datum === datum; });
        vb = !!BL.autofill.spAssumed(datum, zeit, items, dl);
      }
      pk.forEach(function(i){ if(!(i.id in map)) map[i.id] = !prev && vb; });
      var val = inp.genommen !== false;
      wanted.forEach(function(i){ map[i] = val; });
      var doc = {datum: datum, zeit: zeit, items: map, t: Date.now(), quelle: inp.quelle || "app"};
      await ref.set(doc);
      try{ BL.emit("intake", {datum: datum, zeit: zeit, id: id}); }catch(e){}
      var byId = {}; items.forEach(function(i){ byId[i.id] = i; });
      return {pfad: "sp_log/" + id, pfade: ["sp_log/" + id], doc: doc, genommen: val,
        namen: wanted.map(function(i){ return byId[i] ? (byId[i].name || i) : i; }), zeit: zeit, datum: datum};
    }

  var intake = {
    /** Die fünf Standardzeiten (feste Reihenfolge); weitere Zeiten aus den Daten liefert zeiten(items, logs) */
    ZEITEN: ZEITEN,
    normZeit: normZeit,
    zeitLabel: zeitLabel,
    zeitSlug: zeitSlug,
    /** Standardzeiten plus jede weitere Zeit, die bei einem aktiven Eintrag (oder in einem Log-Dokument) steht, in Anzeigereihenfolge */
    zeiten: zeitenList,
    /** Beliebige Liste von Einnahmezeiten (auch „Ohne Einnahmezeit“) in dieselbe Reihenfolge bringen */
    orderZeiten: orderZeiten,
    /** Einnahmezeiten eines Eintrags (Liste oder String) */
    zeitenOf: zeitenOf,
    isStandard: isStd,
    docId: function(datum, zeit, items){ var z = normZeit(zeit, items); return z ? intakeId(datum, z) : null; },
    /** sp_items lesen (für Zeiten, die nicht zu den Standardzeiten gehören) */
    loadItems: async function(){ var d = await db(); return d ? await allDocs(d, "sp_items") : []; },
    pkgItems: pkgItems,
    pkgAlle: pkgAlle,
    /** Feste Wochentage (RM-1211 R2): wochentageOf(item) -> [1..7] oder [] (täglich); faellig(item, datum); naechsteEinnahme(item, von, logs?) -> JJJJ-MM-TT | null; tageText(item, stil) / rhythmusText(item) für die Anzeige */
    wochentageOf: wochentageOf,
    faellig: faellig,
    naechsteEinnahme: naechsteEinnahme,
    tageText: tageText,
    rhythmusText: rhythmusText,
    naechsteText: naechsteText,
    calcAdherence: calcAdherence,
    /** Trainingspakete: "pre" | "post" | null; Kombi-Kennzeichen; Zeit-Anker (m|t|a|e); Vorher-Pakete, Uhrzeit-Vorauswahl, Tagesstand (rein) */
    trainingKind: trainingKind,
    isKombi: isKombi,
    anchorOf: anchorOf,
    prePkgs: prePkgs,
    pickPrePkg: pickPrePkg,
    preStatus: preStatus,
    /** Daten für die Frage „Vor dem Training“: null = kein Vorher-Paket, sonst {datum, wahl, pakete:[{zeit, slug, label, voll, log, items:[{id, name, rx, kombi}]}]} */
    preTraining: async function(now){
      now = now || new Date();
      var datum = ymd(now), d = await db(); if(!d) return null;
      var items = await allDocs(d, "sp_items"), zs = prePkgs(items); if(!zs.length) return null;
      var logs = (await since(d, "sp_log", "datum", datum)).filter(function(l){ return l.datum === datum; });
      return {datum: datum, wahl: pickPrePkg(zs, now.getHours()), pakete: zs.map(function(z){
        var st = preStatus(items, logs, z, datum);
        return {zeit: z, slug: zeitSlug(z), label: zeitLabel(z), voll: st.voll, log: st.log && st.log.items ? Object.assign({}, st.log.items) : null,
          items: pkgItems(items, z).map(function(i){ return {id: i.id, name: i.name || i.id, rx: i.kategorie === "Medikament", kombi: isKombi(i)}; })};
      })};
    },
    dayStatus: dayStatus,
    calcCells: calcCells,
    /** Betroffene Dokumentpfade (für before() der direkten Coach-Werkzeuge) */
    paths: function(inp, items){
      inp = inp || {};
      var z = normZeit(inp.zeit, items); if(!z) throw zeitFehler(items);
      return ["sp_log/" + intakeId(checkDatum(inp.datum), z)];
    },
    /** Einnahme eintragen. {datum?, zeit, items?: string[] (IDs oder Namen; fehlt = ganzes Paket), genommen?: boolean (Standard true), quelle?} -> {pfad, pfade, doc, namen} */
    log: function(inp){ return serial(function(){ return intakeLog(inp); }); },
    /** Auto-Füllen (core/78-autofill.js): schreibt sp_log/{datum}_{slug} mit quelle "auto", nur wenn das Dokument noch fehlt. {datum, zeit, items: ids[]} -> {geschrieben, pfad?} */
    autoFill: function(inp){
      return serial(async function(){
        var datum = inp && inp.datum, zeit = inp && inp.zeit, ids = inp && Array.isArray(inp.items) ? inp.items : [];
        if(!isYmd(datum) || !zeit || !ids.length) return {geschrieben: false};
        var d = await db(); if(!d) return {geschrieben: false};
        var id = intakeId(datum, zeit), ref = d.doc("sp_log/" + id), snap = await ref.get();
        if(snap.exists) return {geschrieben: false};
        var map = {}; ids.forEach(function(i){ map[i] = true; });
        var doc = {datum: datum, zeit: zeit, items: map, t: Date.now(), quelle: "auto"};
        /* auto_pakete: alle für diesen Tag eingeplanten Pakete (78-autofill.js tagPakete); verhindert, dass später gewählte Pakete rückwirkend entstehen */
        if(Array.isArray(inp.pakete) && inp.pakete.length) doc.auto_pakete = inp.pakete.slice(0, 40).map(String);
        await ref.set(doc);
        try{ BL.emit("intake", {datum: datum, zeit: zeit, id: id, auto: true}); }catch(e){}
        return {geschrieben: true, pfad: "sp_log/" + id};
      });
    },
    setItem: function(datum, zeit, itemId, value){ return intake.log({datum: datum, zeit: zeit, items: [itemId], genommen: value}); },
    setPackage: function(datum, zeit, value){ return intake.log({datum: datum, zeit: zeit, genommen: value}); },
    /** Log-Dokumente der letzten `days` Tage (neueste zuerst) */
    list: async function(days){
      var d = await db(); if(!d) return [];
      var cutoff = addDays(ymd(), -((days || 30) - 1));
      var rows = await since(d, "sp_log", "datum", cutoff), ix = zeitIndex(zeitenList([], rows));
      return rows.sort(function(a, b){ return a.datum < b.datum ? 1 : a.datum > b.datum ? -1 : ix(a.zeit) - ix(b.zeit); });
    },
    adherence: async function(days){
      var d = await db(); if(!d) return calcAdherence([], [], days || 7);
      var res = await Promise.all([allDocs(d, "sp_items"), allDocs(d, "sp_log")]);
      return calcAdherence(res[0], res[1], days || 7);
    },
    /** Lesesicht für den Coach: Adhärenz und je Tag die Pakete mit Namen */
    summary: async function(days){
      days = Math.max(1, Math.min(90, days || 7));
      var d = await db(); if(!d) return {tage: []};
      var res = await Promise.all([allDocs(d, "sp_items"), allDocs(d, "sp_log")]), items = res[0], logs = res[1], byId = {};
      items.forEach(function(i){ byId[i.id] = i; });
      var a7 = calcAdherence(items, logs, 7), a30 = calcAdherence(items, logs, 30), out = [], ix = zeitIndex(zeitenList(items, logs)), anyAuto = false;
      for(var i = 0; i < days; i++){
        var dt = addDays(ymd(), -i), pk = [];
        logs.filter(function(l){ return l.datum === dt; }).sort(function(a, b){ return ix(a.zeit) - ix(b.zeit); }).forEach(function(l){
          var ids = Object.keys(l.items || {}), o = {zeit: l.zeit, genommen: ids.filter(function(k){ return l.items[k] === true; }).length, geplant: ids.length,
            offen: ids.filter(function(k){ return l.items[k] !== true; }).map(function(k){ return byId[k] ? (byId[k].name || k) : k; })};
          if(l.quelle === "auto"){ o.auto = true; anyAuto = true; }
          if(l.quelle === "training") o.quelle = "training";   /* beim Trainingsstart abgefragt (Beschreibung von get_intake) */
          pk.push(o);
        });
        if(pk.length) out.push({datum: dt, pakete: pk});
      }
      var res2 = {adhaerenz_7t: a7.prozent, adhaerenz_30t: a30.prozent, tage: out};
      /* Auto-Füllen: nur wenn im Zeitraum automatisch angenommene Einnahmen liegen (sonst unverändert für Bestandsnutzer) */
      if(anyAuto || a30.auto > 0){
        res2.automatisch_anteil_7t = a7.geplant ? (a7.auto_prozent || 0) : null;
        res2.automatisch_anteil_30t = a30.geplant ? (a30.auto_prozent || 0) : null;
        res2.hinweis = "Pakete mit auto:true wurden von der App automatisch als genommen angenommen (Auto-Füllen), nicht vom Nutzer bestätigt.";
      }
      return res2;
    },
    /** Block für den Snapshot (supplements.heute: je Zeit true = alles genommen, false = offen/teilweise, null = kein Paket oder bedingtes Trainingspaket ohne Eintrag) */
    snapshotBlock: async function(d, today, items){
      today = today || ymd();
      var logs = await since(d, "sp_log", "datum", addDays(today, -29)), st = dayStatus(items, logs, today, {autoSlugs: autoSlugs(items)}), heute = {};
      /* Standardzeiten immer (null = kein Paket); zusätzliche Zeiten nur mit Paket, in Anzeigereihenfolge */
      zeitenList(items, logs).forEach(function(z){
        var s = st.filter(function(x){ return x.zeit === z; })[0];
        if(!isStd(z) && (!s || !s.gesamt)) return;
        /* null = kein Paket oder bedingtes Paket ohne Eintrag heute (nichts offen, nichts vergessen) */
        heute[z] = !s || !s.gesamt || s.bedingt ? null : s.genommen >= s.gesamt;
      });
      return {heute: heute, adhaerenz_7t: calcAdherence(items, logs, 7, today).prozent, adhaerenz_30t: calcAdherence(items, logs, 30, today).prozent};
    },
    watch: function(fn){ return watch("sp_log", fn); }
  };
  BL.intake = intake;

  /* Sheet „Einnahme am {datum}“ (PLAN-AUTOFUELLEN P2): alle Pakete eines Tages (heute bis 29 Tage zurück) abhaken oder korrigieren.
     Ein Auto-Paket ohne Dokument ist vorbelegt (angenommen); jede Änderung schreibt das Dokument mit quelle "app" (die Korrektur zählt als bestätigt).
     Aufrufer: Supplements-Modul (Rasterzelle, „Vergangenen Tag korrigieren“). Markup wie die Heute-Pakete (pk-lab, pk-cb).
     opts: {zeit?, onClose?, ausHeute?}. ausHeute:true (Aufruf aus der Ansicht Heute, Paket 5): kein Datumsfeld (der Tag ist heute), keine Aufzählungspunkte,
     Titel „{Zeitfenster} · {n} Stück“ (n = Einträge des Pakets). Ohne die Option bleibt das Blatt, wie es war. */
  var adUid = 0;
  function openDaySheet(root, datum, opts){
    root = root || (BL.nav && BL.nav.root && BL.nav.root(BL.nav.currentPane()));
    if(!root || !BL.ui) return null;
    var today = ymd(), min = addDays(today, -29);
    if(!isYmd(datum)) datum = addDays(today, -1);
    if(datum > today) datum = today;
    if(datum < min) datum = min;
    var aus = !!(opts && opts.ausHeute);
    if(aus) datum = today;
    var uid = "ad" + (++adUid), st = {datum: datum, items: [], logs: []}, first = opts && opts.zeit ? zeitSlug(opts.zeit) : null, foldOpen = false;
    var html = (aus ? "" : '<div class="field"><label for="' + uid + 'D">' + esc(t("auto.sp.tag.datum")) + '</label><input id="' + uid + 'D" class="input" type="date" min="' + min + '" max="' + today + '" value="' + datum + '"></div>') +
      (aus ? '<style>.ad-aus .pk-list{list-style:none;margin:0;padding:0}.ad-aus .pk-list li+li{border-top:1px solid var(--tr)}.ad-aus .pk-lab{display:flex;flex-direction:row;align-items:center;gap:14px;min-height:52px;padding:4px 2px;cursor:pointer}.ad-aus .pk-cb{flex:none;width:24px;height:24px;margin:0;accent-color:var(--ink)}.ad-aus .pk-t{display:flex;flex-direction:column;min-width:0}</style>' : "") +
      '<div id="' + uid + 'L" class="pakete' + (aus ? " ad-aus" : "") + '"></div><div class="msg warn" id="' + uid + 'M" role="alert" hidden></div>';
    function sheetTitle(d){
      if(aus && first){
        var n = pkgItems(st.items, opts.zeit, d).length;
        return n ? t("intake.sheet.titelAus", {zeit: zeitLabel(opts.zeit), n: n}) : zeitLabel(opts.zeit);
      }
      return first ? t("intake.sheet.titelZeit", {datum: fdate(d, "short"), zeit: zeitLabel(opts.zeit)}) : t("auto.sp.tag.title", {datum: fdate(d, "short")});
    }
    return BL.ui.sheet(root, {title: sheetTitle(datum), onClose: opts && opts.onClose, html: html, bind: function(body, hd){
      var $ = function(x){ return body.querySelector("#" + uid + x); }, box = $("L"), msg = $("M");
      function assumed(z, lg){ return !lg && !!(BL.autofill && BL.autofill.spAssumed && BL.autofill.spAssumed(st.datum, z, st.items, st.logs)); }
      /* Fokus über das Neuzeichnen retten: draw() ersetzt die Liste, das fokussierte Element wäre sonst weg (Fokus auf body, Escape und Tab-Falle wirkungslos) */
      function focusKey(){
        try{
          var rn = box.getRootNode && box.getRootNode(), a = rn && rn.activeElement || document.activeElement;
          if(!a || !box.contains(a)) return null;
          if(a.classList.contains("pk-cb")) return {kind: "cb", z: a.getAttribute("data-z"), it: a.getAttribute("data-it")};
          if(a.hasAttribute("data-alles-z")) return {kind: "alles", z: a.getAttribute("data-alles-z")};
          if(a.tagName === "SUMMARY") return {kind: "sum"};
        }catch(e){}
        return null;
      }
      function sel(k, v){ return '[' + k + '="' + String(v).replace(/["\\]/g, "\\$&") + '"]'; }
      function restoreFocus(k){
        if(!k) return;
        var n = null;
        if(k.kind === "cb") n = box.querySelector(".pk-cb" + sel("data-z", k.z) + sel("data-it", k.it));
        if(!n && (k.kind === "cb" || k.kind === "alles")){
          /* „Alles genommen“ verschwindet, sobald das Paket voll ist: Fokus auf den ersten Haken desselben Pakets */
          n = k.kind === "alles" ? box.querySelector("[data-alles-z]" + sel("data-alles-z", k.z)) : null;
          if(!n) n = box.querySelector(".pk-cb" + sel("data-z", k.z));
        }
        if(!n && k.kind === "sum") n = box.querySelector("summary");
        if(!n) n = box.querySelector(".pk-cb");
        if(n){ try{ n.focus({preventScroll: true}); }catch(e){} }
      }
      function draw(){
        var fk = focusKey();
        var map = {};
        st.logs.forEach(function(l){ if(l.zeit) map[zeitSlug(l.zeit)] = l; });
        var parts = zeitenList(st.items, st.logs).map(function(z){
          var pk = pkgItems(st.items, z, st.datum); if(!pk.length) return null;
          var lg = map[zeitSlug(z)], an = assumed(z, lg), items = lg && lg.items || {}, got = pk.filter(function(i){ return an || items[i.id] === true; }).length;
          return {first: !first || zeitSlug(z) === first, html: '<section class="card paket" data-zeit="' + esc(z) + '"><header class="pk-h"><h3>' + esc(zeitLabel(z)) + '</h3><span class="pill ' + (an ? "auto" : got === pk.length ? "ok" : "open") + '">' + (an ? esc(t("auto.sp.tag.angenommen")) : got + "/" + pk.length) + "</span></header>" +
            '<ul class="pk-list">' + pk.map(function(i){
              return '<li><label class="pk-lab"><input type="checkbox" class="pk-cb" data-z="' + esc(z) + '" data-it="' + esc(i.id) + '"' + (an || items[i.id] === true ? " checked" : "") + '><span class="pk-t"><b>' + esc(i.name || i.id) + "</b></span></label></li>";
            }).join("") + "</ul>" + (got === pk.length && !an ? "" : '<button class="btn ghost wide" type="button" data-alles-z="' + esc(z) + '">' + esc(t("intake.alles")) + "</button>") + "</section>"};
        }).filter(Boolean);
        var main = parts.filter(function(x){ return x.first; }), rest = parts.filter(function(x){ return !x.first; });
        box.innerHTML = main.map(function(x){ return x.html; }).join("") + (rest.length ? '<details class="pk-fold"' + (foldOpen ? " open" : "") + "><summary>" + esc(t("intake.sheet.alle")) + "</summary>" + rest.map(function(x){ return x.html; }).join("") + "</details>" : "");
        restoreFocus(fk);
      }
      async function load(){
        try{
          var d = await db(); if(!d) throw fail("no_store", t("intake.err.speicher"));
          var r = await Promise.all([allDocs(d, "sp_items"), since(d, "sp_log", "datum", st.datum)]);
          st.items = r[0]; st.logs = r[1].filter(function(l){ return l.datum === st.datum; });
          msg.hidden = true; draw();
          if(aus) hd.setTitle(sheetTitle(st.datum));
        }catch(e){ msg.textContent = (e && e.message) || t("intake.err.speichern"); msg.hidden = false; }
      }
      async function write(z, ids, val){
        var lg = st.logs.filter(function(l){ return l.zeit && zeitSlug(l.zeit) === zeitSlug(z); })[0];
        try{ await intake.log({datum: st.datum, zeit: z, items: ids, genommen: val, vorbelegung: assumed(z, lg), quelle: "app"}); }
        catch(e){ msg.textContent = (e && e.message) || t("intake.err.speichern"); msg.hidden = false; }
        await load();
      }
      box.addEventListener("change", function(e){
        var cb = e.target.closest && e.target.closest(".pk-cb"); if(!cb) return;
        write(cb.getAttribute("data-z"), [cb.getAttribute("data-it")], cb.checked);
      });
      box.addEventListener("toggle", function(e){ if(e.target && e.target.classList && e.target.classList.contains("pk-fold")) foldOpen = e.target.open; }, true);
      box.addEventListener("click", function(e){
        var b = e.target.closest && e.target.closest("[data-alles-z]"); if(!b) return;
        write(b.getAttribute("data-alles-z"), null, true);
      });
      if($("D")) $("D").addEventListener("change", function(){
        var v = this.value;
        if(!isYmd(v) || v > today || v < min){ this.value = st.datum; return; }
        st.datum = v; hd.setTitle(sheetTitle(v)); load();
      });
      load();
    }});
  }
  intake.openDaySheet = openDaySheet;

  /* =================================================================
     Injektions-Log: injektionen/{id} = {id, t, datum, zeit:"HH:MM", praeparat, dosis_mg|null, dosis_text, stelle, notiz, item?, quelle}
     config/injektion = {praeparate:[{name, item?, dosis_standard_text, intervall_tage, stellen:[], relevant_fuer_blut}], stellen_standard:[…]}
     Die ID ist {datum}_{HHMM}_{präparat-slug} (bei Kollision _2, _3 …), damit „Rückgängig“ des Coach-Eintrags genau dieses Dokument trifft.
     ================================================================= */
  var SITE_KEYS = ["bauch_links", "bauch_rechts", "oberschenkel_links", "oberschenkel_rechts", "gesaess_links", "gesaess_rechts"];
  function defaultSites(){ return SITE_KEYS.map(function(k){ return t("inj.site." + k); }); }
  function normCfg(c){
    c = c || {};
    var stellen = Array.isArray(c.stellen_standard) ? c.stellen_standard.map(function(s){ return String(s).trim(); }).filter(Boolean) : [];
    if(!stellen.length) stellen = defaultSites();
    var pr = (Array.isArray(c.praeparate) ? c.praeparate : []).map(function(p){
      p = p || {};
      return {name: String(p.name || "").trim().slice(0, 60), item: p.item ? String(p.item) : null, dosis_standard_text: String(p.dosis_standard_text || "").trim().slice(0, 60),
        intervall_tage: isNum(p.intervall_tage) && p.intervall_tage > 0 ? p.intervall_tage : null,
        stellen: Array.isArray(p.stellen) ? p.stellen.map(function(s){ return String(s).trim(); }).filter(Boolean) : [], relevant_fuer_blut: !!p.relevant_fuer_blut};
    }).filter(function(p){ return p.name; });
    return {praeparate: pr, stellen_standard: stellen};
  }
  function findPrep(cfg, name){ var n = norm(name); return cfg.praeparate.filter(function(p){ return norm(p.name) === n; })[0] || null; }
  function injMs(i){ return atMs(i.datum, i.zeit || "12:00"); }
  function injDesc(a, b){ return injMs(b) - injMs(a) || (b.t || 0) - (a.t || 0); }
  function nextSite(cfg, name, injs, beforeMs){
    var p = findPrep(cfg, name), sites = p && p.stellen.length ? p.stellen : cfg.stellen_standard;
    if(!sites.length) return "";
    var last = injs.filter(function(i){ return norm(i.praeparat) === norm(name) && i.stelle && (beforeMs == null || injMs(i) <= beforeMs); }).sort(injDesc)[0];
    if(!last) return sites[0];
    var idx = sites.indexOf(last.stelle);
    if(idx < 0) idx = sites.map(norm).indexOf(norm(last.stelle));
    return sites[(idx + 1) % sites.length];
  }
  function fmtMg(x){ return String(Math.round(x * 100) / 100); }

  /* Bezug Blutabnahme (rein): letzte relevante Injektion vor der Abnahme. Spitze <= 24 h, Tal ab 75 % des Abstands (intervall_tage), sonst Mitte; ohne Abstand keine Kennzeichnung ab 24 h. */
  function calcSince(injs, cfg, datum, zeit){
    if(!isYmd(datum)) return null;
    var drawMs = atMs(datum, isHm(zeit) ? zeit : "12:00");
    var flagged = cfg.praeparate.filter(function(p){ return p.relevant_fuer_blut; }).map(function(p){ return norm(p.name); });
    var cand = injs.filter(function(i){ return i.datum && injMs(i) <= drawMs && (!flagged.length || flagged.indexOf(norm(i.praeparat)) >= 0); }).sort(injDesc);
    var last = cand[0]; if(!last) return null;
    var h = Math.round((drawMs - injMs(last)) / 36e5 * 10) / 10, prep = findPrep(cfg, last.praeparat), iv = prep && prep.intervall_tage || null;
    var lage = h <= 24 ? "spitze" : (iv ? (h >= 0.75 * iv * 24 ? "tal" : "mitte") : null);
    return {praeparat: last.praeparat, injektion_id: last.id, datum: last.datum, zeit: last.zeit || null, stunden: h, lage: lage, intervall_tage: iv, ca: !isHm(zeit)};
  }
  function lageText(r){
    if(!r) return "";
    var h = r.stunden >= 48 ? t("inj.since.tage", {n: fnum(Math.round(r.stunden / 24 * 10) / 10, 1)}) : t("inj.since.stunden", {n: fnum(Math.round(r.stunden), 0)});
    return t("inj.since.text", {praeparat: r.praeparat, zeit: h}) + (r.lage ? " · " + t("inj.lage." + r.lage) : "");
  }
  async function loadInjs(d){ return (await allDocs(d, "injektionen")).filter(function(i){ return i.datum && i.praeparat; }).sort(injDesc); }
  async function loadCfg(d){ return normCfg(await oneDoc(d, "config/injektion").catch(function(){ return null; })); }
  function rawCfg(cfg){ return {praeparate: cfg.praeparate, stellen_standard: cfg.stellen_standard}; }

  async function injPlan(inp){
    inp = inp || {};
    var d = await db(); if(!d) throw fail("no_store", t("intake.err.speicher"));
    var datum = checkDatum(inp.datum);
    var zeit = inp.zeit == null || inp.zeit === "" ? hhmm() : String(inp.zeit).trim();
    if(!isHm(zeit)) throw fail("invalid_argument", t("inj.err.zeit"));
    var name = String(inp.praeparat == null ? "" : inp.praeparat).trim().slice(0, 60);
    if(!name) throw fail("invalid_argument", t("inj.err.praeparat"));
    var res = await Promise.all([loadCfg(d), loadInjs(d)]), cfg = res[0], all = res[1];
    var prep = findPrep(cfg, name); if(prep) name = prep.name;
    var mg = inp.dosis_mg == null || inp.dosis_mg === "" ? null : Number(inp.dosis_mg);
    if(mg !== null && !(isFinite(mg) && mg > 0 && mg <= 10000)) throw fail("invalid_argument", t("inj.err.dosis"));
    var text = String(inp.dosis_text == null ? "" : inp.dosis_text).trim().slice(0, 60);
    if(!text && mg !== null) text = fmtMg(mg) + " mg";
    if(!text && mg === null && prep && prep.dosis_standard_text) text = prep.dosis_standard_text;
    var ms = atMs(datum, zeit), stelle = String(inp.stelle == null ? "" : inp.stelle).trim().slice(0, 40), vorgeschlagen = false;
    if(!stelle){ stelle = nextSite(cfg, name, all, ms); vorgeschlagen = !!stelle; }
    var base = datum + "_" + zeit.replace(":", "") + "_" + (slugify(name).slice(0, 30) || "inj"), id = base, n = 2;
    while(all.some(function(x){ return x.id === id; }) && n < 30) id = base + "_" + (n++);
    var doc = {id: id, t: Date.now(), datum: datum, zeit: zeit, praeparat: name, dosis_mg: mg, dosis_text: text, stelle: stelle,
      notiz: String(inp.notiz == null ? "" : inp.notiz).trim().slice(0, 300), quelle: inp.quelle || "app"};
    var item = inp.item || (prep && prep.item); if(item) doc.item = String(item);
    /* Dosisänderung gegenüber der vorigen Injektion desselben Präparats -> pz_dosis (der Körper-Bereich markiert danach 7 Tage als Anpassung) */
    var prev = all.filter(function(x){ return norm(x.praeparat) === norm(name) && injMs(x) <= ms; })[0], dosisPath = null, dosisDoc = null;
    if(prev && text && norm(text) !== norm(prev.dosis_text || "")){
      var did = datum + "_" + name.replace(/[^A-Za-z]/g, "");
      dosisPath = "pz_dosis/" + did;
      dosisDoc = {id: did, datum: datum, mittel: name, dosis: text, notiz: t("inj.pzNotiz"), t: Date.now()};
    }
    var newCfg = null;
    if(inp.addPraeparat && !prep){
      newCfg = rawCfg(cfg);
      newCfg.praeparate = cfg.praeparate.concat([{name: name, item: doc.item || null, dosis_standard_text: text, intervall_tage: isNum(Number(inp.intervall_tage)) && Number(inp.intervall_tage) > 0 ? Number(inp.intervall_tage) : 7,
        stellen: [], relevant_fuer_blut: !!inp.relevant_fuer_blut}]);
    }
    return {d: d, id: id, doc: doc, dosisPath: dosisPath, dosisDoc: dosisDoc, cfgPath: newCfg ? "config/injektion" : null, newCfg: newCfg, vorgeschlagen: vorgeschlagen};
  }

  /* Fälligkeit (rein): je Präparat mit eigenem Abstand die letzte Injektion plus Abstand */
  function calcDue(injs, cfg, today){
    var out = [];
    cfg.praeparate.forEach(function(p){
      if(!p.intervall_tage) return;
      var last = injs.filter(function(i){ return norm(i.praeparat) === norm(p.name); }).sort(injDesc)[0]; if(!last) return;
      var due = ymd(new Date(injMs(last) + p.intervall_tage * DAY)), n = dayDiff(today, due);
      out.push({praeparat: p.name, datum: due, in_tagen: n, ueberfaellig: n < 0, zuletzt: last.datum, zuletzt_zeit: last.zeit || null});
    });
    return out.sort(function(a, b){ return a.in_tagen - b.in_tagen; });
  }

  var injections = {
    SITE_KEYS: SITE_KEYS,
    defaultSites: defaultSites,
    normCfg: normCfg,
    calcSince: calcSince,
    lageText: lageText,
    nextSite: nextSite,
    config: async function(){ var d = await db(); return d ? loadCfg(d) : normCfg(null); },
    saveConfig: async function(cfg){
      var d = await db(), n = normCfg(cfg); await d.doc("config/injektion").set(rawCfg(n));
      try{ BL.emit("injektion", {config: true}); }catch(e){}
      return n;
    },
    list: async function(days){
      var d = await db(); if(!d) return [];
      var all = await loadInjs(d);
      if(!days) return all;
      var cutoff = addDays(ymd(), -(days - 1)); return all.filter(function(i){ return i.datum >= cutoff; });
    },
    /** Vorschlag für die nächste Stelle (Rotation innerhalb der Stellen des Präparats bzw. der Standardliste) */
    suggestSite: async function(praeparat){
      var d = await db(); if(!d) return "";
      var res = await Promise.all([loadCfg(d), loadInjs(d)]); return nextSite(res[0], praeparat, res[1]);
    },
    /** Betroffene Dokumentpfade (für before() von log_injection): Injektion, ggf. pz_dosis, ggf. config/injektion */
    paths: async function(inp){
      var p = await injPlan(inp), out = ["injektionen/" + p.id];
      if(p.dosisPath) out.push(p.dosisPath);
      if(p.cfgPath) out.push(p.cfgPath);
      return out;
    },
    /** Injektion eintragen. {praeparat, dosis_mg?, dosis_text?, stelle?, datum?, zeit?, notiz?, item?, quelle?, addPraeparat?, intervall_tage?} */
    log: function(inp){
      return serial(async function(){
        var p = await injPlan(inp), d = p.d, paths = ["injektionen/" + p.id];
        await d.doc("injektionen/" + p.id).set(p.doc);
        if(p.dosisPath){ await d.doc(p.dosisPath).set(p.dosisDoc); paths.push(p.dosisPath); }
        if(p.cfgPath){ await d.doc(p.cfgPath).set(p.newCfg); paths.push(p.cfgPath); }
        try{ BL.emit("injektion", {id: p.id}); }catch(e){}
        return {pfad: paths[0], pfade: paths, doc: p.doc, stelle: p.doc.stelle, stelle_vorgeschlagen: p.vorgeschlagen, dosis_geaendert: !!p.dosisPath};
      });
    },
    remove: async function(id){
      var d = await db(); await d.doc("injektionen/" + id).delete();
      try{ BL.emit("injektion", {id: id, entfernt: true}); }catch(e){}
    },
    /** Zeitlage einer Blutabnahme zur letzten Injektion: Promise<{praeparat, stunden, lage: spitze|mitte|tal|null, datum, zeit, intervall_tage, ca}|null>; datumIso "YYYY-MM-DD", zeit "HH:MM" optional (sonst 12:00, ca:true) */
    sinceLast: async function(datumIso, zeit){
      var d = await db(); if(!d) return null;
      var res = await Promise.all([loadCfg(d), loadInjs(d)]);
      return calcSince(res[1], res[0], datumIso, zeit);
    },
    calcDue: calcDue,
    /** Fälligkeit je Präparat mit Abstand: [{praeparat, datum, in_tagen, ueberfaellig, zuletzt}] (Abstand ist die eigene Angabe, keine Empfehlung) */
    nextDue: async function(){
      var d = await db(); if(!d) return [];
      var res = await Promise.all([loadCfg(d), loadInjs(d)]);
      return calcDue(res[1], res[0], ymd());
    },
    watch: function(fn){ return watch("injektionen", fn); }
  };
  BL.injections = injections;

  /* =================================================================
     Befindens-Tagebuch: befinden/{datum} = {datum, t, werte:{<dim>:1..5}, symptome:[{tag, staerke?, text?}], notiz, quelle}
     config/befinden = {dimensionen:[{key, label?, aktiv, invers}], tags:[…]}
     Morgen-Check bleibt im Format des Körper-Bereichs: pz_morgen/{datum} = {datum, kss (1-9), erholt (1-5), qualitaet (1-5), t}
     ================================================================= */
  var DIMS = [{key: "energie"}, {key: "stimmung"}, {key: "stress", invers: true}, {key: "libido"}, {key: "verdauung"}, {key: "haut"}, {key: "schlafgefuehl"}, {key: "schmerzen", invers: true}];
  var TAG_KEYS = ["kopfschmerz", "muedigkeit", "unruhe", "uebelkeit", "hautreizung", "gelenkschmerz", "schlafprobleme", "sonstiges"];
  function dimLabel(dim){ return dim.label || t("wb.dim." + dim.key); }
  function defaultTags(){ return TAG_KEYS.map(function(k){ return t("wb.tag." + k); }); }
  function normWbCfg(c){
    c = c || {};
    var saved = Array.isArray(c.dimensionen) ? c.dimensionen : [], dims = [], seen = {};
    DIMS.forEach(function(def){
      var s = saved.filter(function(x){ return x && x.key === def.key; })[0];
      dims.push({key: def.key, aktiv: s ? s.aktiv !== false : true, invers: !!def.invers, eigen: false});
      seen[def.key] = 1;
    });
    saved.forEach(function(x){
      if(!x || !x.key || seen[x.key] || !/^[a-z0-9_]{1,40}$/.test(x.key)) return;
      seen[x.key] = 1;
      dims.push({key: x.key, label: String(x.label || x.key).trim().slice(0, 30), aktiv: x.aktiv !== false, invers: !!x.invers, eigen: true});
    });
    var tags = Array.isArray(c.tags) ? c.tags.map(function(s){ return String(s).trim().slice(0, 40); }).filter(Boolean) : [];
    return {dimensionen: dims, tags: tags.length ? tags : defaultTags()};
  }
  function rawWbCfg(cfg){
    var defTags = defaultTags();
    return {dimensionen: cfg.dimensionen.map(function(x){ var o = {key: x.key, aktiv: !!x.aktiv, invers: !!x.invers}; if(x.eigen) o.label = x.label; return o; }),
      tags: JSON.stringify(cfg.tags) === JSON.stringify(defTags) ? [] : cfg.tags};
  }
  function intIn(x, lo, hi){ var n = Number(x); return isFinite(n) && n === Math.round(n) && n >= lo && n <= hi ? n : null; }

  function cleanWerte(w, validKeys){
    var out = {};
    if(w == null) return out;
    if(typeof w !== "object" || Array.isArray(w)) throw fail("invalid_argument", t("wb.err.werte"));
    Object.keys(w).forEach(function(k){
      if(w[k] === null) { out[k] = null; return; }
      if(validKeys && validKeys.indexOf(k) < 0) throw fail("invalid_argument", t("wb.err.dim", {key: k, gueltig: validKeys.join(", ")}));
      var v = intIn(w[k], 1, 5);
      if(v === null) throw fail("invalid_argument", t("wb.err.skala", {key: k}));
      out[k] = v;
    });
    return out;
  }
  function cleanSymptome(s){
    if(s == null) return [];
    if(!Array.isArray(s)) throw fail("invalid_argument", t("wb.err.symptome"));
    var out = [];
    s.forEach(function(x){
      if(typeof x === "string") x = {tag: x};
      if(!x || typeof x !== "object") return;
      var tag = String(x.tag == null ? "" : x.tag).trim().slice(0, 40); if(!tag) return;
      var o = {tag: tag};
      if(x.staerke != null && x.staerke !== ""){ var st = intIn(x.staerke, 1, 3); if(st === null) throw fail("invalid_argument", t("wb.err.staerke")); o.staerke = st; }
      var tx = String(x.text == null ? "" : x.text).trim().slice(0, 200); if(tx) o.text = tx;
      out.push(o);
    });
    return out;
  }
  function cleanMorgen(m){
    if(m == null) return null;
    if(typeof m !== "object" || Array.isArray(m)) throw fail("invalid_argument", t("wb.err.morgen"));
    var o = {};
    if(m.kss != null && m.kss !== ""){ o.kss = intIn(m.kss, 1, 9); if(o.kss === null) throw fail("invalid_argument", t("wb.err.kss")); }
    if(m.erholt != null && m.erholt !== ""){ o.erholt = intIn(m.erholt, 1, 5); if(o.erholt === null) throw fail("invalid_argument", t("wb.err.skala", {key: "erholt"})); }
    if(m.qualitaet != null && m.qualitaet !== ""){ o.qualitaet = intIn(m.qualitaet, 1, 5); if(o.qualitaet === null) throw fail("invalid_argument", t("wb.err.skala", {key: "qualitaet"})); }
    return Object.keys(o).length ? o : null;
  }
  function sameTag(a, b){ return norm(a.tag) === norm(b.tag); }

  async function wbWrite(inp, replace){
    inp = inp || {};
    var datum = checkDatum(inp.datum), d = await db(); if(!d) throw fail("no_store", t("intake.err.speicher"));
    var cfg = normWbCfg(await oneDoc(d, "config/befinden").catch(function(){ return null; }));
    var werte = cleanWerte(inp.werte, cfg.dimensionen.map(function(x){ return x.key; })), symptome = cleanSymptome(inp.symptome), morgen = cleanMorgen(inp.morgen);
    var notiz = inp.notiz == null ? null : String(inp.notiz).trim().slice(0, 600);
    var ref = d.doc("befinden/" + datum), snap = await ref.get(), prev = snap.exists ? snap.data() : null, paths = [], doc = null;
    var touched = Object.keys(werte).length || symptome.length || notiz !== null || replace;
    if(touched || (morgen && morgen.qualitaet != null)){
      var pw = Object.assign({}, !replace && prev && prev.werte), w = Object.assign({}, pw);
      Object.keys(werte).forEach(function(k){ if(werte[k] === null) delete w[k]; else w[k] = werte[k]; });
      if(replace){ w = {}; Object.keys(werte).forEach(function(k){ if(werte[k] !== null) w[k] = werte[k]; }); }
      var sy = replace ? symptome : (prev && Array.isArray(prev.symptome) ? prev.symptome.slice() : []);
      if(!replace) symptome.forEach(function(x){
        var i = sy.findIndex(function(y){ return sameTag(x, y); });
        if(i >= 0) sy[i] = Object.assign({}, sy[i], x, {tag: sy[i].tag}); else sy.push(x);   /* Schreibweise des vorhandenen Tags bleibt */
      });
      var nt = replace ? (notiz || "") : (prev && prev.notiz || "");
      if(!replace && notiz){ nt = nt && nt.indexOf(notiz) < 0 ? nt + " · " + notiz : (nt || notiz); }
      /* Schlafgefühl aus der Schlafqualität des Morgen-Checks vorbelegen, falls leer */
      if(morgen && morgen.qualitaet != null && w.schlafgefuehl == null && !(werte.schlafgefuehl === null)) w.schlafgefuehl = morgen.qualitaet;
      if(replace && !Object.keys(w).length && !sy.length && !nt){
        if(snap.exists) await ref.delete();
        paths.push("befinden/" + datum);
      } else if(Object.keys(w).length || sy.length || nt){
        doc = {datum: datum, t: Date.now(), werte: w, symptome: sy, notiz: nt, quelle: inp.quelle || (prev && prev.quelle) || "app"};
        await ref.set(doc);
        paths.push("befinden/" + datum);
      }
    }
    if(morgen){
      var mref = d.doc("pz_morgen/" + datum), ms = await mref.get(), pm = ms.exists ? ms.data() : {};
      var md = Object.assign({}, pm, morgen, {datum: datum, t: Date.now()});
      await mref.set(md); paths.push("pz_morgen/" + datum);
    }
    try{ BL.emit("befinden", {datum: datum}); }catch(e){}
    return {pfad: paths[0] || ("befinden/" + datum), pfade: paths, doc: doc};
  }

  function meanOf(a){ return a.length ? a.reduce(function(s, v){ return s + v; }, 0) / a.length : null; }
  function wbMeans(docs, from, to){
    var acc = {};
    docs.filter(function(x){ return x.datum >= from && x.datum <= to && x.werte; }).forEach(function(x){
      Object.keys(x.werte).forEach(function(k){ if(isNum(x.werte[k])) (acc[k] = acc[k] || []).push(x.werte[k]); });
    });
    var out = {};
    Object.keys(acc).forEach(function(k){ out[k] = {mittel: Math.round(meanOf(acc[k]) * 10) / 10, n: acc[k].length}; });
    return out;
  }

  var wellbeing = {
    DIMS: DIMS,
    dimLabel: dimLabel,
    defaultTags: defaultTags,
    normCfg: normWbCfg,
    config: async function(){ var d = await db(); return normWbCfg(d ? await oneDoc(d, "config/befinden").catch(function(){ return null; }) : null); },
    saveConfig: async function(cfg){
      var d = await db(), n = normWbCfg(cfg); await d.doc("config/befinden").set(rawWbCfg(n));
      try{ BL.emit("befinden", {config: true}); }catch(e){}
      return n;
    },
    /** Betroffene Dokumentpfade (für before() von log_wellbeing) */
    paths: function(inp){
      inp = inp || {};
      var datum = checkDatum(inp.datum), out = ["befinden/" + datum];
      if(inp.morgen && cleanMorgen(inp.morgen)) out.push("pz_morgen/" + datum);
      return out;
    },
    /** Eintragen mit Zusammenführen (vorhandene Werte bleiben): {datum?, werte?:{dim:1-5}, symptome?:[{tag, staerke?, text?}], notiz?, morgen?:{kss?, erholt?, qualitaet?}, quelle?} */
    save: function(inp){ return serial(function(){ return wbWrite(inp, false); }); },
    /** Tagesstand ersetzen (Formular im Check-in): werte/symptome/notiz vollständig; null-Werte löschen; leerer Tag löscht das Dokument */
    put: function(datum, inp){ return serial(function(){ return wbWrite(Object.assign({}, inp, {datum: datum}), true); }); },
    /** {befinden, morgen} eines Tages */
    get: async function(datum){
      var d = await db(); datum = checkDatum(datum);
      var res = await Promise.all([oneDoc(d, "befinden/" + datum).catch(function(){ return null; }), oneDoc(d, "pz_morgen/" + datum).catch(function(){ return null; })]);
      return {befinden: res[0], morgen: res[1]};
    },
    /** Dokumente der letzten `days` Tage, neueste zuerst */
    list: async function(days){
      var d = await db(); if(!d) return [];
      var cutoff = addDays(ymd(), -((days || 14) - 1));
      return (await since(d, "befinden", "datum", cutoff)).sort(function(a, b){ return a.datum < b.datum ? 1 : -1; });
    },
    means: wbMeans,
    checkedToday: async function(){
      var d = await db(); if(!d) return false;
      var today = ymd(), res = await Promise.all([oneDoc(d, "befinden/" + today).catch(function(){ return null; }), oneDoc(d, "pz_morgen/" + today).catch(function(){ return null; })]);
      return !!(res[0] || res[1]);
    },
    /** Block für den Snapshot: {heute, n7, mittel7:{dim:Mittel}} plus Hinweis (nur bei Energie-Mittel <= 2,5 aus mindestens 4 Einträgen) */
    snapshotBlock: async function(d, today){
      today = today || ymd();
      var docs = await since(d, "befinden", "datum", addDays(today, -13)), mp = wbMeans(docs, addDays(today, -6), today), mittel7 = {}, n7 = 0;
      Object.keys(mp).forEach(function(k){ mittel7[k] = mp[k].mittel; n7 = Math.max(n7, mp[k].n); });
      var block = {heute: docs.some(function(x){ return x.datum === today; }), n7: n7, mittel7: mittel7}, signals = [];
      if(mp.energie && mp.energie.n >= 4 && mp.energie.mittel <= 2.5)
        signals.push({titel: t("wb.signal.titel"), text: t("wb.signal.text", {mittel: fnum(mp.energie.mittel, 1), n: mp.energie.n}), sev: "warn", quelle: t("wb.quelle")});
      return {block: block, signals: signals};
    },
    watch: function(fn){ return watch("befinden", fn); }
  };
  BL.wellbeing = wellbeing;

  /* =================================================================
     Injektionsformular (Sheet) – wird vom Supplements-Bereich, vom Körper-Bereich (+) und vom Coach-Chip benutzt
     ================================================================= */
  var ijUid = 0;
  function openInjectionForm(root, opts){
    opts = opts || {};
    root = root || (BL.nav && BL.nav.root && BL.nav.root(BL.nav.currentPane()));
    if(!root || !BL.ui) return null;
    var uid = "ij" + (++ijUid), state = {cfg: null, injs: [], sel: "", stelle: "", vorschlag: ""};
    /* Stellen-Chips als erkennbare Knöpfe (PB-12): Rahmen und Fläche aus den Tokens, gewählt in Violett; gilt in jedem Bereich, der das Blatt öffnet */
    var chipCss = '<style>.inj-chip{appearance:none;display:inline-flex;align-items:center;gap:6px;min-height:44px;max-width:100%;padding:0 16px;border:1.5px solid var(--tr2);border-radius:999px;background:var(--sf2);color:var(--ink);font:600 .92rem/1.2 var(--f-ui);letter-spacing:0;text-transform:none;text-align:left;cursor:pointer}.inj-chip[aria-pressed="true"]{background:var(--night);border-color:var(--night);color:var(--night-ink)}.inj-chip:focus-visible{outline:3px solid var(--night-t);outline-offset:2px}</style>';
    var html = chipCss + '<div class="field"><label for="' + uid + 'P">' + esc(t("inj.form.praeparat")) + '</label><select id="' + uid + 'P" class="input"></select></div>' +
      '<div class="field" data-neu hidden><label for="' + uid + 'N">' + esc(t("inj.form.name")) + '</label><input id="' + uid + 'N" class="input" maxlength="60" autocomplete="off"></div>' +
      '<div class="field" data-neu hidden><label for="' + uid + 'I">' + esc(t("inj.form.intervall")) + '</label><input id="' + uid + 'I" class="input" type="number" min="1" max="365" inputmode="numeric" value="7"></div>' +
      '<div class="field"><label for="' + uid + 'D">' + esc(t("inj.form.dosis")) + '</label><input id="' + uid + 'D" class="input" maxlength="60" autocomplete="off" placeholder="' + esc(t("inj.form.dosisHint")) + '"></div>' +
      '<div class="field"><span class="lbl">' + esc(t("inj.form.stelle")) + '</span><div id="' + uid + 'S" role="group" aria-label="' + esc(t("inj.form.stelle")) + '" style="display:flex;flex-wrap:wrap;gap:10px"></div></div>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px"><div class="field"><label for="' + uid + 'Dt">' + esc(t("inj.form.datum")) + '</label><input id="' + uid + 'Dt" class="input" type="date"></div>' +
      '<div class="field"><label for="' + uid + 'Z">' + esc(t("inj.form.zeit")) + '</label><input id="' + uid + 'Z" class="input" type="time"></div></div>' +
      '<div class="field"><label for="' + uid + 'No">' + esc(t("inj.form.notiz")) + '</label><input id="' + uid + 'No" class="input" maxlength="300" autocomplete="off"></div>' +
      '<div class="msg warn" id="' + uid + 'M" role="alert" hidden></div>' +
      '<button class="btn primary wide" type="button" id="' + uid + 'Save">' + esc(t("inj.form.save")) + '</button>';
    var h = BL.ui.sheet(root, {title: t("inj.form.title"), html: html, bind: function(body){
      var $ = function(s){ return body.querySelector("#" + uid + s); };
      var sel = $("P"), chipsBox = $("S"), msg = $("M");
      function names(){ var n = state.cfg.praeparate.map(function(p){ return p.name; }); state.injs.forEach(function(i){ if(n.map(norm).indexOf(norm(i.praeparat)) < 0) n.push(i.praeparat); }); return n; }
      function curName(){ return sel.value === "__neu" ? $("N").value.trim() : sel.value; }
      function renderChips(){
        var p = state.cfg && findPrep(state.cfg, curName()), sites = p && p.stellen.length ? p.stellen : (state.cfg ? state.cfg.stellen_standard : []);
        chipsBox.innerHTML = sites.map(function(s, i){
          var on = s === state.stelle;
          return '<button type="button" class="inj-chip" data-site="' + i + '" aria-pressed="' + on + '">' + esc(s) + (s === state.vorschlag ? ' <span class="sr-only">(' + esc(t("inj.form.vorschlag")) + ')</span><span aria-hidden="true">*</span>' : "") + "</button>";
        }).join("") + (state.vorschlag ? '<p class="small" style="flex-basis:100%;margin:0">* ' + esc(t("inj.form.vorschlagHint")) + "</p>" : "");
        chipsBox.__sites = sites;
      }
      function onPrep(){
        var neu = sel.value === "__neu";
        body.querySelectorAll("[data-neu]").forEach(function(n){ n.hidden = !neu; });
        var p = neu ? null : findPrep(state.cfg, sel.value);
        if(p && p.dosis_standard_text) $("D").value = p.dosis_standard_text; else if(!$("D").dataset.touched) $("D").value = p ? "" : $("D").value;
        var nm = curName();
        state.vorschlag = nm ? nextSite(state.cfg, nm, state.injs) : "";
        state.stelle = state.vorschlag;
        renderChips();
      }
      Promise.all([db().then(loadCfg), db().then(loadInjs)]).then(function(r){
        state.cfg = r[0]; state.injs = r[1];
        var list = names(), pre = opts.praeparat && list.map(norm).indexOf(norm(opts.praeparat)) >= 0 ? list[list.map(norm).indexOf(norm(opts.praeparat))] : (state.injs[0] ? state.injs[0].praeparat : (list[0] || ""));
        sel.innerHTML = list.map(function(n){ return '<option value="' + esc(n) + '">' + esc(n) + "</option>"; }).join("") + '<option value="__neu">' + esc(t("inj.form.neu")) + "</option>";
        sel.value = list.length ? pre : "__neu";
        onPrep();
      }).catch(function(){ msg.textContent = t("inj.err.laden"); msg.hidden = false; });
      $("Dt").value = ymd(); $("Dt").max = ymd(); $("Z").value = hhmm();
      $("D").addEventListener("input", function(){ $("D").dataset.touched = "1"; });
      sel.addEventListener("change", function(){ $("D").dataset.touched = ""; onPrep(); });
      $("N").addEventListener("input", function(){ var nm = curName(); state.vorschlag = nm && state.cfg ? nextSite(state.cfg, nm, state.injs) : ""; state.stelle = state.vorschlag; renderChips(); });
      chipsBox.addEventListener("click", function(e){
        var b = e.target.closest && e.target.closest("[data-site]"); if(!b) return;
        var s = (chipsBox.__sites || [])[+b.getAttribute("data-site")]; state.stelle = state.stelle === s ? "" : s; renderChips();
      });
      $("Save").addEventListener("click", async function(){
        var btn = this, neu = sel.value === "__neu", name = curName();
        msg.hidden = true;
        if(!name){ msg.textContent = t("inj.err.praeparat"); msg.hidden = false; return; }
        btn.disabled = true;
        try{
          var r = await injections.log({praeparat: name, dosis_text: $("D").value, stelle: state.stelle, datum: $("Dt").value || ymd(), zeit: $("Z").value || hhmm(), notiz: $("No").value,
            addPraeparat: neu, intervall_tage: $("I").value, relevant_fuer_blut: neu && state.injs.length === 0 && !state.cfg.praeparate.length, quelle: "app"});
          h.close();
          if(BL.ui.toast) BL.ui.toast(t("inj.saved", {praeparat: r.doc.praeparat, stelle: r.doc.stelle || "–"}), {kind: "ok"});
          if(typeof opts.onSaved === "function") opts.onSaved(r);
        }catch(e){ msg.textContent = (e && e.message) || t("inj.err.speichern"); msg.hidden = false; btn.disabled = false; }
      });
    }});
    return h;
  }
  injections.openForm = openInjectionForm;

  /* Bearbeiten eines Präparats (Abstand, Standarddosis, Stellen, Relevanz für Blutwerte) */
  function openPrepSheet(root, name){
    root = root || (BL.nav && BL.nav.root && BL.nav.root(BL.nav.currentPane()));
    if(!root || !BL.ui) return null;
    var uid = "ip" + (++ijUid);
    var html = '<div class="field"><label for="' + uid + 'D">' + esc(t("inj.prep.dosis")) + '</label><input id="' + uid + 'D" class="input" maxlength="60" autocomplete="off"></div>' +
      '<div class="field"><label for="' + uid + 'I">' + esc(t("inj.prep.intervall")) + '</label><input id="' + uid + 'I" class="input" type="number" min="1" max="365" inputmode="numeric"></div>' +
      '<div class="field"><label for="' + uid + 'S">' + esc(t("inj.prep.stellen")) + '</label><textarea id="' + uid + 'S" class="input" rows="4"></textarea><span class="small">' + esc(t("inj.prep.stellenHint")) + '</span></div>' +
      '<label style="display:flex;align-items:center;gap:12px;min-height:48px"><input type="checkbox" id="' + uid + 'R"><span>' + esc(t("inj.prep.blut")) + '</span></label>' +
      '<div class="msg warn" id="' + uid + 'M" role="alert" hidden></div>' +
      '<button class="btn primary wide" type="button" id="' + uid + 'Save">' + esc(t("inj.prep.save")) + '</button>';
    return BL.ui.sheet(root, {title: name, html: html, bind: function(body, h){
      var $ = function(s){ return body.querySelector("#" + uid + s); };
      injections.config().then(function(cfg){
        var p = findPrep(cfg, name) || {name: name, dosis_standard_text: "", intervall_tage: null, stellen: [], relevant_fuer_blut: false};
        $("D").value = p.dosis_standard_text; $("I").value = p.intervall_tage || ""; $("S").value = p.stellen.join("\n"); $("R").checked = p.relevant_fuer_blut;
      });
      $("Save").addEventListener("click", async function(){
        var cfg = await injections.config(), p = findPrep(cfg, name);
        var np = {name: name, item: p && p.item || null, dosis_standard_text: $("D").value.trim(), intervall_tage: Number($("I").value) > 0 ? Number($("I").value) : null,
          stellen: $("S").value.split("\n").map(function(s){ return s.trim(); }).filter(Boolean), relevant_fuer_blut: $("R").checked};
        cfg.praeparate = p ? cfg.praeparate.map(function(x){ return x === p ? np : x; }) : cfg.praeparate.concat([np]);
        try{ await injections.saveConfig(cfg); h.close(); if(BL.ui.toast) BL.ui.toast(t("inj.prep.saved"), {kind: "ok"}); }
        catch(e){ var m = $("M"); m.textContent = t("inj.err.speichern"); m.hidden = false; }
      });
    }});
  }
  injections.openPrepSheet = openPrepSheet;

  /* =================================================================
     Registrierungen: Bereich checkin, Heute-Zeilen, „+“-Einträge, Profil-Zeilen, Zeile im Körper-Bereich
     Zustand für die Zeilen kommt aus Beobachtern auf sp_items, sp_log, befinden, pz_morgen (laufen ab "app:ready")
     ================================================================= */
  var W = {items: [], log: [], bef: [], morgen: []}, S = {sichtbar: [], training: false, checkin: false, ready: false}, timer = null, sessOpen = false;
  /* Chips auf Heute (PLAN-1.7 A5): je Paket mit Einträgen ein Chip. Trainingspakete (bedingt) nur mit Dokument heute, offener Einheit oder Auto-Füllen; ohne Dokument zählen sie sonst nicht */
  var lastSig = null;
  function recompute(force){
    var today = ymd(), st = dayStatus(W.items, W.log, today, {autoSlugs: autoSlugs(W.items)});
    S.training = sessOpen || W.log.some(function(l){ return l && l.datum === today && l.quelle === "training"; });
    S.sichtbar = st.filter(function(p){ return p.gesamt > 0 && (!p.bedingt || p.hatLog || p.angenommen || S.training); });
    S.checkin = W.bef.some(function(x){ return x.datum === today; }) || W.morgen.some(function(x){ return x.datum === today; });
    S.ready = true;
    /* Nur neu zeichnen, wenn sich Anzeige oder Zustand geändert haben: Jeder Schreibvorgang in sp_log (auch für andere Tage, Auto-Füllen) löst die Beobachter aus;
       ein Neuzeichnen ersetzt die Chips und verliert den Fokus (Testwackler heute-einnahme H2). force: Ansicht Heute öffnen. */
    var sig = JSON.stringify([today, S.sichtbar, S.training, S.checkin]);
    if(!force && sig === lastSig) return;
    lastSig = sig;
    try{ BL.emit("ext:heute:rows", null); BL.emit("ext:koerper:erholung:rows", null); BL.emit("ext:profil:rows", null); }catch(e){}
  }
  function later(){ clearTimeout(timer); timer = setTimeout(function(){ recompute(); }, 60); }
  var started = false;
  function startWatchers(){
    if(started) return; started = true;
    watch("sp_items", function(r){ W.items = r; later(); });
    watch("sp_log", function(r){ W.log = r; later(); });
    watch("befinden", function(r){ W.bef = r; later(); });
    watch("pz_morgen", function(r){ W.morgen = r; later(); });
    BL.on("view", function(tok){ if(tok === "uebersicht") recompute(true); });
  }
  BL.on("app:ready", startWatchers);
  BL.on("tl:session", function(m){ var o = !!(m && m.open); if(o !== sessOpen){ sessOpen = o; later(); } });
  BL.on("autofill", later);
  BL.on("heute:tag", function(){ recompute(true); });   /* Datumswechsel bei offener App (Heute, dayRoll): Pakete und Check-in für den neuen Tag neu bewerten */   /* Auto-Füllen ein/aus oder Pakete geändert: Heute-Zeile „Einnahme heute“ neu bewerten */

  function rowHtml(icon, title, sub, valHtml){
    return '<button class="row" type="button" data-ext-tap><span class="row-ic">' + BL.ui.icon(icon) + '</span><span class="row-t"><b>' + esc(title) + "</b><small>" + esc(sub) + "</small></span>" + (valHtml || "") + '<i class="chev" aria-hidden="true"></i></button>';
  }
  function checkinSub(){ return S.checkin ? t("wb.row.done") : t("wb.row.open"); }

  /* Bereich Check-in (Modul src/modules/ci) */
  function regCheckin(title){ try{ BL.nav.register({pane: "ci", token: "checkin", tab: "profil", title: title, hub: "koerper"}); }catch(e){ console.error("checkin:", e); } }
  regCheckin("Check-in");
  if(BL.i18n && BL.i18n.whenReady) BL.i18n.whenReady(function(){ regCheckin(t("wb.title")); });

  BL.ui.ext.add("heute:rows", {id: "checkin", bereich: "health", order: 40, html: function(){
    var dot = S.checkin ? '<span class="row-v" aria-hidden="true"><i style="display:inline-block;width:10px;height:10px;border-radius:50%;background:var(--mint)"></i></span><span class="sr-only">' + esc(t("wb.row.done")) + "</span>" : "";
    return rowHtml("check", t("wb.row.title"), checkinSub(), dot);
  }, onTap: function(){ BL.nav.go("checkin"); }});
  /* Stand für Heute als Tagesuhr (D2): sichtbare Pakete des Tages und Check-in-Status; Änderungen kommen als Ereignis "ext:heute:rows" */
  intake.heute = function(){
    return {ready: S.ready, checkin: !!S.checkin, pakete: S.sichtbar.map(function(p){ return {zeit: p.zeit, label: zeitLabel(p.zeit), gesamt: p.gesamt, genommen: p.genommen, angenommen: !!p.angenommen}; })};
  };
  function chipState(p){ return p.angenommen ? "auto" : p.genommen >= p.gesamt ? "voll" : p.genommen > 0 ? "teil" : "offen"; }
  var EINNAHME_CARD = {id: "einnahme", dataAttr: "data-zeit", onTap: function(zeit, host, back){ openDaySheet(host, ymd(), {zeit: zeit, onClose: back}); }};
  /* Karte „Einnahme heute“: auf Heute (Slot heute:rows) und im Ernährungsbereich, Reiter Heute (intake.karte, Auftrag 21.11.2026) */
  intake.karte = {when: function(){ return S.ready && S.sichtbar.length > 0; }, html: function(){ return einnahmeHtml(); }, bind: function(el){ BL.ui.chipCard(EINNAHME_CARD).bind(el); }};
  BL.ui.ext.add("heute:rows", {id: "einnahme", bereich: "health", order: 45, when: function(){ return S.sichtbar.length > 0; }, html: function(){ return einnahmeHtml(); }, bind: function(el){ BL.ui.chipCard(EINNAHME_CARD).bind(el); }});
  function einnahmeHtml(){
    var tot = S.sichtbar.reduce(function(a, p){ return a + p.gesamt; }, 0), n = S.sichtbar.reduce(function(a, p){ return a + p.genommen; }, 0), auto = S.sichtbar.some(function(p){ return p.angenommen; });
    var chips = S.sichtbar.map(function(p){
      var z = zeitLabel(p.zeit), st = chipState(p), a = st === "auto";
      var label = a ? t("intake.chip.auto", {zeit: z, m: p.gesamt}) : z + " " + p.genommen + "/" + p.gesamt;
      var aria = a ? t("intake.chip.aria.auto", {zeit: z, m: p.gesamt}) : t("intake.chip.aria", {zeit: z, n: p.genommen, m: p.gesamt});
      return {key: p.zeit, label: label, aria: aria, state: st};
    });
    return BL.ui.chipCard(Object.assign({title: t("intake.card.title"), sum: n + "/" + tot, groupLabel: t("intake.card.gruppe"), chips: chips, note: auto ? t("intake.card.autoNote") : ""}, EINNAHME_CARD)).html;
  }

  BL.ui.ext.add("koerper:erholung:rows", {id: "checkin", bereich: "health", order: 10, icon: "check", label: function(){ return t("wb.row.title"); }, sub: checkinSub, onTap: function(){ BL.nav.go("checkin"); }});
  BL.ui.ext.add("koerper:plus", {id: "checkin", bereich: "health", order: 30, icon: "check", label: function(){ return t("wb.plus"); }, onTap: function(){ BL.nav.go("checkin"); }});
  BL.ui.ext.add("supplements:plus", {id: "injektion", bereich: "health", order: 40, icon: "supplements", label: function(){ return t("inj.plus"); }, onTap: function(root){ openInjectionForm(root); }});
  BL.ui.ext.add("profil:rows", {id: "checkin", bereich: "health", order: 30, icon: "check", label: function(){ return t("wb.row.title"); }, sub: checkinSub, goto: "checkin"});
})();
