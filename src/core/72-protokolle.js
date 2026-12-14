/* ===================================================================
   BL.protokolle – Protokolle für alle Bereiche (Auftrag Nutzer 22.11.2026, Konzept „Alles wird Protokoll“, docs/PLAN-PROTOKOLLE.md).
   Begriffe (fest):
     Protokoll  = ein Tag in einem Bereich (Inhalt, Schritte, Version). Beispiel „1500 kcal“, „Haut 1 · Retinol“, „Morgen-Messung“.
     Reihe      = ein oder mehrere Protokolle eines Bereichs plus Wechselregel. Ein einzelnes Protokoll ist eine Reihe mit 1 Tag.
     Phase      = optionales Bündel: je Bereich eine (Messung, Routine: mehrere) Reihe. Ein Tipp schaltet alle Bereiche um.
     Version    = jede Änderung an Name, Inhalt oder Schritten schreibt eine neue Version mit Datum (gleicher Tag: dieselbe Version).
   Bereiche: ernaehrung, training, supplements, pflege, messung, injektion, routine. Je Bereich ist genau eine Reihe aktiv, Messung und Routine erlauben mehrere.
   Wechselregeln (regel.art): fest | taeglich | erledigung | wochentage | training | intervall. Dazu „nur heute tauschen“ (pr_tausch).

   Collections (alle in KNOWN der Artifact-Version):
     pr_reihen/{id}     {id, bereich, name, protokolle: [pid], regel: {art, start, n, wt: {"1".."7": index | -1}, training, ruhe}, inhalt?: {plan}, t}
     pr_protokolle/{id} {id, bereich, reihe, name, inhalt: {…je Bereich}, schritte: [{id, typ, text, praeparat?}], version, ab, t}
     pr_versionen/{pid}_v0001  {pid, version, ab, name, inhalt, schritte, t}   (Verlauf der Versionen; unverändert außer am selben Tag)
     pr_aktiv/{bereich} {bereich, verlauf: [{ab, bis?, reihen: [rid], phase?}], t}   pr_aktiv/_phase {verlauf: [{ab, bis?, phase}]}
     pr_tausch/{datum}_{bereich}  {datum, bereich, protokoll}   nur dieser Tag
     pr_log/{datum}_{pid}  {datum, protokoll, version, schritte: {sid: true}, fertig, t}   Haken für Schritte ohne eigenes Log (Messung, Routine, Injektion)
     pr_phasen/{id}     {id, name, reihen: {bereich: [rid]}, t}
     pr_meta/stand      {migriert, version, angewendet: {training: rid}, t}
   Inhalt je Bereich:
     ernaehrung  {beispieltag: id}            Vorlage des Tages (Heute-Ring, „Wie Standard erfassen“, Auto-Füllen)
     training    {tag: index | null}          Zyklus-Tag des Plans (plan.cycle); der Plan selbst liegt an der Reihe (inhalt.plan, ohne Katalog)
     supplements {ohne: [sp_item-id]}         alle aktiven Einträge außer diesen sind an dem Tag fällig
     pflege      {ohne: [pf_routinen-id]}     alle aktiven Routinen außer diesen (deren eigener Rhythmus gilt weiter)
     messung, routine, injektion: Schritte; typ gewicht | blutdruck | morgen | checkin | masse | injektion | manuell (Auto-Haken aus den Daten des Tages)
   Synchron (aus dem Cache): am, eins, ausgeschlossen, vorlage, phaseAm, reihenVon, protokollVon. Asynchron: tag(datum), wechsel, phaseAktivieren, speichern, migrieren.
   Reine Funktionen (BL.protokolle.pure, getestet in test/unit/protokolle.spec.mjs): regelIndex, aktivAm, verlaufSetzen, nameErnaehrung, nameVorschlagPhase, naechsteVersion.
   Ereignis "protokolle" nach jeder Änderung am Cache. Texte: Namensraum pk.* (src/i18n/parts/pk.<sprache>.json).
   =================================================================== */
(function(){
  "use strict";
  var U = BL.util.day, ymd = U.ymd, isYmd = U.isYmd, addDays = U.addDays, dayDiff = U.dayDiff, isoWeekday = U.isoWeekday, slugify = U.slugify;
  var BEREICHE = ["ernaehrung", "training", "supplements", "pflege", "messung", "injektion", "routine"];
  var MULTI = {messung: 1, routine: 1};
  var REGELN = ["fest", "taeglich", "erledigung", "wochentage", "training", "intervall"];
  var SCHRITT_TYPEN = ["gewicht", "blutdruck", "morgen", "checkin", "masse", "injektion", "manuell"];
  var COLLS = ["pr_reihen", "pr_protokolle", "pr_aktiv", "pr_tausch", "pr_log", "pr_phasen", "pr_meta"];
  var MIG_VERSION = 3;   /* 2 (2.31.0): Migration in Schritten, setzt nach Abbruch fort und repariert fehlende Protokolle */
  /* 3 (2.33.1): Schritt injektion_sp – Injektionen aus Supplements (Form „Injektion“), wenn „injektionen“ leer ist */
  /* Bereich -> Ziel in der App (Token) und Symbol */
  var ZIEL = {ernaehrung: "ernaehrung", training: "training", supplements: "supplements", pflege: "pflege", messung: "koerper", injektion: "supplements:injektionen", routine: "protokolle"};
  var ICON = {ernaehrung: "ernaehrung", training: "training", supplements: "supplements", pflege: "pflege", messung: "koerper", injektion: "supplements", routine: "check"};
  /* Bereich -> Bereich der App (BL.bereiche): ausgeblendete Bereiche zeigen keine Protokolle */
  var APP_BEREICH = {ernaehrung: "health", training: "training", supplements: "health", pflege: "skin", messung: "health", injektion: "health", routine: null};

  function t(k, p){ try{ return BL.t ? BL.t(k, p) : k; }catch(e){ return k; } }
  function has(o, k){ return !!o && Object.prototype.hasOwnProperty.call(o, k); }
  function isObj(x){ return !!x && typeof x === "object" && !Array.isArray(x); }
  function cl(o){ return o === undefined ? undefined : JSON.parse(JSON.stringify(o)); }
  function rowsOf(snap){ return (snap && snap.docs ? snap.docs : []).filter(function(d){ return d.exists !== false; }).map(function(d){ return Object.assign({id: d.id}, d.data()); }); }
  function mod(a, n){ return ((a % n) + n) % n; }
  function fail(code, msg){ var e = new Error(msg || code); e.code = code; return e; }
  function neueId(prefix, name){ return (slugify ? slugify(String(name || prefix)) : String(prefix)).slice(0, 24).replace(/^-+|-+$/g, "") + "_" + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36); }
  function bereichAn(b){ var a = APP_BEREICH[b]; if(!a) return true; try{ return !(BL.bereiche && BL.bereiche.an) || BL.bereiche.an(a); }catch(e){ return true; } }

  /* =================================================================
     Reine Funktionen
     ================================================================= */
  /** Index des Protokolls einer Reihe an einem Tag (-1 = an diesem Tag keins). ctx: {training(datum) -> bool, erledigtTage(reihe) -> [datum], pos(reihe, datum) -> index|null} */
  function regelIndex(reihe, datum, ctx){
    var n = reihe && Array.isArray(reihe.protokolle) ? reihe.protokolle.length : 0;
    if(!n || !isYmd(datum)) return -1;
    var r = isObj(reihe.regel) ? reihe.regel : {art: "fest"}, start = isYmd(r.start) ? r.start : datum, ix;
    ctx = ctx || {};
    switch(r.art){
      case "taeglich": return mod(dayDiff(start, datum), n);
      case "wochentage":
        ix = isObj(r.wt) && has(r.wt, String(isoWeekday(datum))) ? r.wt[String(isoWeekday(datum))] : 0;
        return typeof ix === "number" && ix >= 0 && ix < n ? ix : -1;
      case "training":
        var tr = typeof ctx.training === "function" && ctx.training(datum) === true;
        ix = tr ? (typeof r.training === "number" ? r.training : 0) : (typeof r.ruhe === "number" ? r.ruhe : (n > 1 ? 1 : 0));
        return ix >= 0 && ix < n ? ix : -1;
      case "intervall":
        var k = Math.max(1, Math.min(365, Math.round(+r.n) || 2)), treffer = mod(dayDiff(start, datum), k) === 0;
        if(n >= 2) return treffer ? 1 : 0;
        return treffer ? 0 : -1;
      case "erledigung":
        if(typeof ctx.pos === "function"){ var p = ctx.pos(reihe, datum); if(typeof p === "number" && p >= 0) return mod(p, n); }
        var tage = typeof ctx.erledigtTage === "function" ? ctx.erledigtTage(reihe) || [] : [];
        var z = 0, seen = {};
        tage.forEach(function(d){ if(isYmd(d) && !seen[d] && d >= start && d < datum){ seen[d] = 1; z++; } });
        return mod(z + (Math.round(+r.versatz) || 0), n);
      default: return 0;
    }
  }
  /** Gültiger Eintrag eines Verlaufs an einem Tag: größtes ab <= datum, dessen bis (falls gesetzt) nicht vorbei ist. Einträge mit abgelaufenem bis fallen auf den früheren zurück. */
  function aktivAm(verlauf, datum){
    var list = (Array.isArray(verlauf) ? verlauf : []).filter(function(e){ return e && isYmd(e.ab) && e.ab <= datum && (!isYmd(e.bis) || e.bis >= datum); });
    list.sort(function(a, b){ return a.ab < b.ab ? 1 : a.ab > b.ab ? -1 : (b.seq || 0) - (a.seq || 0); });
    return list[0] || null;
  }
  /** Neuer Verlauf: Eintrag e ({ab, bis?, …}) einsetzen. Ein Eintrag ohne bis ersetzt alle späteren ohne bis und einen am selben Tag. */
  function verlaufSetzen(verlauf, e){
    var v = (Array.isArray(verlauf) ? verlauf : []).filter(function(x){ return x && isYmd(x.ab); }).map(cl), seq = 0;
    v.forEach(function(x){ seq = Math.max(seq, x.seq || 0); });
    if(!isYmd(e.bis)) v = v.filter(function(x){ return !(x.ab >= e.ab && !isYmd(x.bis)); });
    else v = v.filter(function(x){ return !(x.ab === e.ab && x.bis === e.bis); });
    var neu = cl(e); neu.seq = seq + 1;
    v.push(neu);
    v.sort(function(a, b){ return a.ab < b.ab ? -1 : a.ab > b.ab ? 1 : (a.seq || 0) - (b.seq || 0); });
    return v.slice(-200);
  }
  /** Name eines Ernährungsprotokolls: eigener Name der Vorlage, sonst „{kcal} kcal“, sonst „Standard“ */
  function nameErnaehrung(tag){
    var n = String(tag && tag.name || "").trim(), k = tag ? +tag.ziel_kcal : NaN;
    if(n && n.toLowerCase() !== "standard") return n.slice(0, 60);
    if(isFinite(k) && k > 0) return Math.round(k) + " kcal";
    return n || "Standard";
  }
  /** Name einer Phase aus dem Stand: Mittel + Dosis (letzte Injektion) und Ziel (Defizit = Cut, Aufbau = Bulk, Erhalt = Erhalt) */
  function nameVorschlagPhase(o){
    o = o || {}; var teile = [];
    var p = String(o.praeparat || "").trim();
    if(p){ var kurz = /retatrutid/i.test(p) ? "Reta" : /tirzepatid/i.test(p) ? "Tirze" : /semaglutid/i.test(p) ? "Sema" : p.split(/\s+/)[0];
      teile.push(kurz + (isFinite(+o.dosis_mg) && +o.dosis_mg > 0 ? " " + String(+o.dosis_mg).replace(".", ",") + " mg" : "")); }
    var z = String(o.ziel || "");
    if(/defizit|abnehm|cut|verlust/i.test(z)) teile.push("Cut"); else if(/aufbau|maingain|zunehm|bulk/i.test(z)) teile.push("Aufbau"); else if(/erhalt|halten/i.test(z)) teile.push("Erhalt");
    return teile.join(" ") || "Start";
  }
  /** Nächste Version eines Protokolls: gleicher Tag -> gleiche Nummer, sonst +1 */
  function naechsteVersion(alt, heute){ if(!alt || !alt.version) return {version: 1, ab: heute}; return alt.ab === heute ? {version: alt.version, ab: heute} : {version: alt.version + 1, ab: heute}; }
  function sigProtokoll(p){ return JSON.stringify([p.name || "", p.inhalt || {}, p.schritte || []]); }
  function vid(pid, n){ var s = String(n); while(s.length < 4) s = "0" + s; return pid + "_v" + s; }

  /* =================================================================
     Zustand (Cache) und Speicher
     ================================================================= */
  var C = {reihen: {}, protokolle: {}, aktiv: {}, tausch: {}, log: {}, phasen: {}, meta: null, sessions: [], sessOpen: false, geladen: false};
  var readyRes, readyP = new Promise(function(r){ readyRes = r; }), offs = [], started = false, emitTimer = null, sessSig = null;
  async function store(){ try{ return await BL.store(""); }catch(e){ return null; } }
  function meld(){ clearTimeout(emitTimer); emitTimer = setTimeout(function(){ try{ BL.emit("protokolle", null); }catch(e){} }, 30); }
  function setColl(c, rows){
    var m = {}; rows.forEach(function(r){ m[r.id] = r; });
    if(c === "pr_reihen") C.reihen = m; else if(c === "pr_protokolle") C.protokolle = m; else if(c === "pr_aktiv") C.aktiv = m;
    else if(c === "pr_tausch") C.tausch = m; else if(c === "pr_log") C.log = m; else if(c === "pr_phasen") C.phasen = m; else if(c === "pr_meta") C.meta = m.stand || null;
  }
  async function laden(){
    var d = await store(); if(!d) return false;
    var lesefehler = false;
    for(var i = 0; i < COLLS.length; i++){ try{ setColl(COLLS[i], rowsOf(await d.collection(COLLS[i]).get())); }catch(e){ setColl(COLLS[i], []); lesefehler = true; } }
    C.lesefehler = lesefehler;      /* 2.41.3: nach einem Update scheiterte das Lesen kurz; die Migration lief dann erneut und legte Protokolle doppelt an (26.11., 21:29) */
    try{ C.sessions = rowsOf(await d.collection("sessions").get()).filter(function(s){ return s && !s.fake && isYmd(s.date); }).map(function(s){ return {date: s.date, cycleIdx: s.cycleIdx, n: s.n, quick: !!s.quick}; }); }catch(e){ C.sessions = []; }
    C.geladen = true;
    return true;
  }
  function beobachten(d){
    COLLS.forEach(function(c){ try{ var first = true; offs.push(d.collection(c).onSnapshot(function(s){ if(first){ first = false; } setColl(c, rowsOf(s)); meld(); }, function(){})); }catch(e){} });
    /* Tempo 05.12.2026: nur lesen (peek statt Kopie) und nur melden, wenn sich Datum/Nummer/Zyklus einer Einheit ändert, nicht bei jedem Satz */
    try{ offs.push(d.collection("sessions").onSnapshot(function(s){
      var neu = (s && s.docs ? s.docs : []).filter(function(x){ return x.exists !== false; }).map(function(x){ return typeof x.peek === "function" ? x.peek() : x.data(); })
        .filter(function(x){ return x && !x.fake && isYmd(x.date); }).map(function(x){ return {date: x.date, cycleIdx: x.cycleIdx, n: x.n, quick: !!x.quick}; });
      var sig = JSON.stringify(neu); if(sig === sessSig) return; sessSig = sig;
      C.sessions = neu; meld();
    }, function(){})); }catch(e){}
  }
  async function start(){
    if(started) return readyP; started = true;
    var ok = await laden();
    if(ok){ try{ await migrieren(); }catch(e){ console.warn("protokolle: Migration", e); } }
    var d = await store(); if(d) beobachten(d);
    readyRes(true); meld();
    try{ await abgleichen(); }catch(e){ console.warn("protokolle: Abgleich", e); }
    return readyP;
  }

  /* ---------- Kontext der Regeln ---------- */
  function trainingAm(datum){
    if(datum === ymd() && C.sessOpen) return true;
    return C.sessions.some(function(s){ return s.date === datum && !s.quick; });
  }
  function erledigtTage(reihe){
    if(reihe.bereich === "training") return C.sessions.filter(function(s){ return !s.quick; }).map(function(s){ return s.date; });
    var ids = {}; (reihe.protokolle || []).forEach(function(p){ ids[p] = 1; });
    return Object.keys(C.log).map(function(k){ return C.log[k]; }).filter(function(l){ return l && l.fertig && ids[l.protokoll]; }).map(function(l){ return l.datum; });
  }
  /* Training mit Zyklus: der Trainingslog zählt selbst weiter (cycleIdx der letzten Einheit + 1) */
  function posTraining(reihe, datum){
    if(reihe.bereich !== "training") return null;
    var vor = C.sessions.filter(function(s){ return s.date < datum && s.cycleIdx != null && !s.quick; }).sort(function(a, b){ return a.date < b.date ? 1 : a.date > b.date ? -1 : (b.n || 0) - (a.n || 0); });
    var heute = C.sessions.filter(function(s){ return s.date === datum && s.cycleIdx != null && !s.quick; });
    if(heute.length) return +heute[0].cycleIdx;
    return vor.length ? +vor[0].cycleIdx + 1 : null;
  }
  var CTX = {training: trainingAm, erledigtTage: erledigtTage, pos: posTraining};

  /* ---------- Abfragen (synchron) ---------- */
  function reihenVon(bereich){ return Object.keys(C.reihen).map(function(k){ return C.reihen[k]; }).filter(function(r){ return r.bereich === bereich && !r.archiviert; }).sort(function(a, b){ return String(a.name).localeCompare(String(b.name), "de"); }); }
  function protokolleVon(reihe){ return (reihe && reihe.protokolle || []).map(function(id){ return C.protokolle[id]; }).filter(Boolean); }
  function aktiveReihen(bereich, datum){
    var e = aktivAm(C.aktiv[bereich] && C.aktiv[bereich].verlauf, datum);
    return e ? (e.reihen || []).map(function(id){ return C.reihen[id]; }).filter(Boolean) : [];
  }
  /** Protokolle eines Bereichs an einem Tag -> [{reihe, protokoll, index, n, quelle: "regel" | "tausch"}] */
  function am(bereich, datum){
    datum = isYmd(datum) ? datum : ymd();
    var out = [], tausch = C.tausch[datum + "_" + bereich];
    aktiveReihen(bereich, datum).forEach(function(r){
      var ps = r.protokolle || [], ix = regelIndex(r, datum, CTX), quelle = "regel";
      if(tausch && ps.indexOf(tausch.protokoll) >= 0){ ix = ps.indexOf(tausch.protokoll); quelle = "tausch"; }
      if(ix < 0) return;
      var p = C.protokolle[ps[ix]]; if(!p) return;
      out.push({reihe: r, protokoll: p, index: ix, n: ps.length, quelle: quelle});
    });
    if(tausch && !out.some(function(x){ return x.protokoll.id === tausch.protokoll; }) && C.protokolle[tausch.protokoll] && !MULTI[bereich]){
      var p2 = C.protokolle[tausch.protokoll], r2 = C.reihen[p2.reihe] || null;
      out = [{reihe: r2, protokoll: p2, index: r2 ? (r2.protokolle || []).indexOf(p2.id) : 0, n: r2 ? (r2.protokolle || []).length : 1, quelle: "tausch"}];
    }
    return out;
  }
  function eins(bereich, datum){ var a = am(bereich, datum); return a.length ? a[0] : null; }
  /** Eintrag (sp_item / Routine) an diesem Tag durch das Protokoll ausgeschlossen? Ohne Protokoll: nie. */
  function ausgeschlossen(bereich, id, datum){
    if(!C.geladen) return false;
    var e = eins(bereich, isYmd(datum) ? datum : ymd());
    var ohne = e && e.protokoll.inhalt && Array.isArray(e.protokoll.inhalt.ohne) ? e.protokoll.inhalt.ohne : null;
    return !!ohne && ohne.indexOf(id) >= 0;
  }
  /** Vorlage (beispieltag-id) der Ernährung an einem Tag oder null */
  function vorlage(datum){ var e = C.geladen ? eins("ernaehrung", isYmd(datum) ? datum : ymd()) : null; return e && e.protokoll.inhalt && e.protokoll.inhalt.beispieltag || null; }
  function phaseAm(datum){ var e = aktivAm(C.aktiv._phase && C.aktiv._phase.verlauf, isYmd(datum) ? datum : ymd()); return e && C.phasen[e.phase] || null; }

  /* =================================================================
     Stand eines Tages (asynchron): Schritte und Fortschritt je Protokoll
     ================================================================= */
  async function docAm(d, path){ try{ var s = await d.doc(path).get(); return s && s.exists ? s.data() : null; }catch(e){ return null; } }
  async function queryTag(d, coll, datum){
    try{ return rowsOf(await d.collection(coll).where("datum", "==", datum).get()); }
    catch(e){ try{ return rowsOf(await d.collection(coll).get()).filter(function(r){ return r.datum === datum; }); }catch(e2){ return []; } }
  }
  /* Auto-Haken eines Schritts aus den Daten des Tages (null = kein Auto-Wert, Haken von Hand) */
  async function autoWert(d, s, datum, cache){
    var k = s.typ;
    if(k === "gewicht"){
      if(!has(cache, "gew")){ var g = await docAm(d, "hc_tage/Gewicht__" + datum), km = await docAm(d, "koerper_messungen/" + datum); cache.gew = !!g || !!(km && (km.gewicht != null || km.gewicht_kg != null)); }
      return cache.gew;
    }
    if(k === "blutdruck"){
      if(!has(cache, "bp")){ var bp = []; try{ bp = rowsOf(await d.collection("hc_blutdruck").get()).filter(function(r){ return String(r.id).slice(0, 10) === datum || r.datum === datum; }); }catch(e){} cache.bp = bp.length > 0; }
      return cache.bp;
    }
    if(k === "morgen"){ if(!has(cache, "mo")) cache.mo = !!(await docAm(d, "pz_morgen/" + datum)); return cache.mo; }
    if(k === "checkin"){ if(!has(cache, "ci")) cache.ci = !!(await docAm(d, "befinden/" + datum)) || !!(await docAm(d, "pz_morgen/" + datum)); return cache.ci; }
    if(k === "masse"){ if(!has(cache, "km")) cache.km = !!(await docAm(d, "koerper_messungen/" + datum)); return cache.km; }
    if(k === "injektion" && s.sp){
      /* Injektion als Eintrag in Supplements (sp_items): Haken aus sp_log des Tages; an Tagen außerhalb von wt nicht fällig */
      if(s.wt && s.wt.length){ var wd = new Date(datum + "T12:00:00").getDay() || 7; if(s.wt.indexOf(wd) < 0) return "aus"; }
      if(!has(cache, "spl")) cache.spl = await queryTag(d, "sp_log", datum);
      return cache.spl.some(function(l){ return l && l.items && l.items[s.sp] === true; });
    }
    if(k === "injektion"){
      if(!has(cache, "inj")) cache.inj = await queryTag(d, "injektionen", datum);
      var p = String(s.praeparat || "").trim().toLowerCase();
      return cache.inj.some(function(i){ return !p || String(i.praeparat || "").toLowerCase().indexOf(p.split(/\s+/)[0]) >= 0; });
    }
    return null;
  }
  /* Stand eines Bereichs-Protokolls aus dessen eigenen Daten */
  async function standBereich(d, e, datum){
    var b = e.protokoll.bereich;
    if(b === "ernaehrung"){ var l = await docAm(d, "ernaehrung_log/" + datum); return {erledigt: l ? 1 : 0, gesamt: 1}; }
    if(b === "training"){ return {erledigt: C.sessions.some(function(s){ return s.date === datum; }) ? 1 : 0, gesamt: 1}; }
    if(b === "supplements" && datum === ymd() && BL.intake && typeof BL.intake.heute === "function"){
      var h = BL.intake.heute() || {}, ge = 0, ok = 0;
      (h.pakete || []).forEach(function(p){ ge += p.gesamt || 0; ok += p.angenommen ? (p.gesamt || 0) : (p.genommen || 0); });
      return {erledigt: ok, gesamt: ge};
    }
    if(b === "pflege" && BL.care && typeof BL.care.dayStatus === "function"){
      try{
        var rs = rowsOf(await d.collection("pf_routinen").get()), logs = await queryTag(d, "pf_log", datum);
        var st = BL.care.dayStatus(rs, logs, datum, {training: trainingAm}) || [], g2 = 0, o2 = 0;
        st.forEach(function(x){ g2 += x.gesamt || 0; o2 += x.erledigt || 0; });
        return {erledigt: o2, gesamt: g2};
      }catch(err){ return null; }
    }
    return null;
  }
  /** Tag: alle sichtbaren Bereiche mit ihren Protokollen, Schritten und Stand */
  async function tag(datum){
    await readyP;
    datum = isYmd(datum) ? datum : ymd();
    var d = await store(), cache = {}, out = [];
    for(var i = 0; i < BEREICHE.length; i++){
      var b = BEREICHE[i]; if(!bereichAn(b)) continue;
      var list = am(b, datum), eintraege = [];
      for(var j = 0; j < list.length; j++){
        var e = list[j], p = e.protokoll, log = C.log[datum + "_" + p.id] || null, schritte = [], stand = null;
        if(p.schritte && p.schritte.length){
          for(var k = 0; k < p.schritte.length; k++){
            var s = p.schritte[k], auto = d ? await autoWert(d, s, datum, cache) : null, hand = !!(log && log.schritte && log.schritte[s.id]);
            if(auto === "aus") continue;
            schritte.push({id: s.id, typ: s.typ, text: schrittText(s), auto: auto === true, erledigt: auto === true || hand});
          }
          stand = {erledigt: schritte.filter(function(x){ return x.erledigt; }).length, gesamt: schritte.length};
        } else if(d) stand = await standBereich(d, e, datum);
        eintraege.push({reihe: e.reihe, protokoll: p, index: e.index, n: e.n, quelle: e.quelle, schritte: schritte, stand: stand});
      }
      var naechster = null, aktivN = aktiveReihen(b, datum).length;
      if(!eintraege.length && aktivN){ for(var z = 1; z <= 60 && !naechster; z++){ var dz = addDays(datum, z); if(am(b, dz).length) naechster = dz; } }
      out.push({bereich: b, eintraege: eintraege, reihen: reihenVon(b).length, aktiv: aktivN, naechster: naechster});
    }
    return {datum: datum, phase: phaseAm(datum), bereiche: out};
  }
  function schrittText(s){ var x = String(s && s.text || "").trim(); return x || t("pk.s." + (s && s.typ || "manuell")); }

  /* =================================================================
     Schreiben (seriell)
     ================================================================= */
  var chain = Promise.resolve();
  function serial(fn){ var r = chain.then(fn, fn); chain = r.catch(function(){}); return r; }
  /* Schreiben mit zwei Wiederholungen (kurze Netz- oder Speicherfehler brechen sonst eine lange Migration ab) */
  function warte(ms){ return new Promise(function(r){ setTimeout(r, ms); }); }
  async function put(d, path, doc){
    var x = cl(doc), err = null;
    for(var i = 0; i < 3; i++){ try{ await d.doc(path).set(x); return; }catch(e){ err = e; if(i < 2) await warte(250 * (i + 1) * (i + 1)); } }
    throw err;
  }
  async function versionSchreiben(d, p){
    var heute = ymd(), alt = C.protokolle[p.id];
    if(alt && sigProtokoll(alt) === sigProtokoll(p) && alt.version) return p;
    var nv = naechsteVersion(alt, heute);
    p.version = nv.version; p.ab = nv.ab; p.t = Date.now();
    await put(d, "pr_versionen/" + vid(p.id, p.version), {pid: p.id, version: p.version, ab: p.ab, name: p.name, inhalt: p.inhalt || {}, schritte: p.schritte || [], t: p.t});
    return p;
  }
  function normProtokoll(p){
    var o = {id: String(p.id || neueId("p", p.name)), bereich: p.bereich, reihe: p.reihe || null, name: String(p.name || "").trim().slice(0, 60) || t("pk.neu.name"),
      inhalt: isObj(p.inhalt) ? cl(p.inhalt) : {}, schritte: [], version: p.version || 0, ab: p.ab || null, t: Date.now()};
    if(BEREICHE.indexOf(o.bereich) < 0) throw fail("invalid_argument", "bereich");
    (Array.isArray(p.schritte) ? p.schritte : []).slice(0, 30).forEach(function(s, i){
      if(!s) return; var typ = SCHRITT_TYPEN.indexOf(s.typ) >= 0 ? s.typ : "manuell";
      var x = {id: String(s.id || ("s" + (i + 1) + "_" + Date.now().toString(36))), typ: typ, text: String(s.text || "").slice(0, 120)};
      if(typ === "injektion" && s.praeparat) x.praeparat = String(s.praeparat).slice(0, 60);
      if(typ === "injektion" && s.sp) x.sp = String(s.sp).slice(0, 120);
      if(typ === "injektion" && Array.isArray(s.wt)) x.wt = s.wt.map(Number).filter(function(n){ return n >= 1 && n <= 7; }).slice(0, 7);
      o.schritte.push(x);
    });
    if(Array.isArray(o.inhalt.ohne)) o.inhalt.ohne = o.inhalt.ohne.map(String).slice(0, 300);
    return o;
  }
  function normReihe(r){
    var g = isObj(r.regel) ? r.regel : {}, art = REGELN.indexOf(g.art) >= 0 ? g.art : "fest";
    var o = {id: String(r.id || neueId("r", r.name)), bereich: r.bereich, name: String(r.name || "").trim().slice(0, 60) || t("pk.neu.reihe"),
      protokolle: (Array.isArray(r.protokolle) ? r.protokolle : []).map(String).slice(0, 14), regel: {art: art, start: isYmd(g.start) ? g.start : ymd()}, t: Date.now()};
    if(BEREICHE.indexOf(o.bereich) < 0) throw fail("invalid_argument", "bereich");
    if(art === "intervall") o.regel.n = Math.max(1, Math.min(365, Math.round(+g.n) || 2));
    if(art === "wochentage"){ o.regel.wt = {}; for(var w = 1; w <= 7; w++){ var v = isObj(g.wt) ? g.wt[String(w)] : 0; o.regel.wt[String(w)] = typeof v === "number" && v >= -1 && v < o.protokolle.length ? v : 0; } }
    if(art === "training"){ o.regel.training = typeof g.training === "number" ? g.training : 0; o.regel.ruhe = typeof g.ruhe === "number" ? g.ruhe : (o.protokolle.length > 1 ? 1 : 0); }
    if(art === "erledigung" && g.versatz) o.regel.versatz = Math.round(+g.versatz) || 0;
    if(isObj(r.inhalt)) o.inhalt = cl(r.inhalt);
    if(r.archiviert) o.archiviert = true;
    return o;
  }
  /** Protokoll speichern (neue Version bei Änderung). Ohne reihe: neue Reihe mit diesem einen Protokoll (Regel fest). -> Promise<protokoll> */
  function protokollSpeichern(p){
    return serial(async function(){
      var d = await store(); if(!d) throw fail("no_store");
      var o = normProtokoll(p);
      if(!o.reihe || !C.reihen[o.reihe]){
        var r = normReihe({bereich: o.bereich, name: o.name, protokolle: [o.id], regel: {art: "fest"}});
        o.reihe = r.id; await put(d, "pr_reihen/" + r.id, r); C.reihen[r.id] = r;
      } else if((C.reihen[o.reihe].protokolle || []).indexOf(o.id) < 0){
        var rr = cl(C.reihen[o.reihe]); rr.protokolle.push(o.id); rr = normReihe(rr); await put(d, "pr_reihen/" + rr.id, rr); C.reihen[rr.id] = rr;
      }
      await versionSchreiben(d, o);
      await put(d, "pr_protokolle/" + o.id, o); C.protokolle[o.id] = o; meld();
      return o;
    });
  }
  function reiheSpeichern(r){
    return serial(async function(){
      var d = await store(); if(!d) throw fail("no_store");
      var alt = r.id ? C.reihen[r.id] : null, o = normReihe(Object.assign({}, alt || {}, r));
      await put(d, "pr_reihen/" + o.id, o); C.reihen[o.id] = o; meld();
      return o;
    });
  }
  /** Protokoll aus der Reihe entfernen und löschen (Versionen und Logs bleiben für den Verlauf) */
  function protokollLoeschen(pid){
    return serial(async function(){
      var d = await store(), p = C.protokolle[pid]; if(!d || !p) return false;
      var r = C.reihen[p.reihe];
      if(r){ var rr = cl(r); rr.protokolle = rr.protokolle.filter(function(x){ return x !== pid; });
        if(!rr.protokolle.length){ rr.archiviert = true; }
        rr = normReihe(rr); await put(d, "pr_reihen/" + rr.id, rr); C.reihen[rr.id] = rr; }
      await d.doc("pr_protokolle/" + pid).delete(); delete C.protokolle[pid]; meld();
      return true;
    });
  }
  /** Reihe archivieren (verschwindet aus den Listen; Verlauf bleibt lesbar). Aktive Reihe: wird ab heute abgewählt. */
  function reiheLoeschen(rid){
    return serial(async function(){
      var d = await store(), r = C.reihen[rid]; if(!d || !r) return false;
      var o = cl(r); o.archiviert = true; await put(d, "pr_reihen/" + rid, o); C.reihen[rid] = o;
      var heute = ymd(), akt = aktiveReihen(r.bereich, heute).map(function(x){ return x.id; });
      if(akt.indexOf(rid) >= 0) await aktivSchreiben(d, r.bereich, {ab: heute, reihen: akt.filter(function(x){ return x !== rid; })});
      meld(); return true;
    });
  }
  async function aktivSchreiben(d, bereich, e){
    var doc = cl(C.aktiv[bereich] || {bereich: bereich, verlauf: []});
    doc.bereich = bereich; doc.verlauf = verlaufSetzen(doc.verlauf, e); doc.t = Date.now();
    await put(d, "pr_aktiv/" + bereich, doc); C.aktiv[bereich] = Object.assign({id: bereich}, doc);
  }
  /** Wechsel. o: {bereich, reihe, protokoll?, modus: "heute" | "morgen" | "nurheute" | "datum", ab?, bis?, an?: bool (Messung/Routine: an- oder abwählen)} */
  function wechsel(o){
    return serial(async function(){
      var d = await store(); if(!d) throw fail("no_store");
      var b = o.bereich, heute = ymd(), r = o.reihe ? C.reihen[o.reihe] : null, p = o.protokoll ? C.protokolle[o.protokoll] : null;
      if(!r && p) r = C.reihen[p.reihe];
      if(BEREICHE.indexOf(b) < 0 || (!r && o.an !== false)) throw fail("invalid_argument", "reihe");
      if(o.modus === "nurheute"){
        if(!p && r) p = C.protokolle[(r.protokolle || [])[0]];
        if(!p) throw fail("invalid_argument", "protokoll");
        var doc = {datum: heute, bereich: b, protokoll: p.id, t: Date.now()};
        await put(d, "pr_tausch/" + heute + "_" + b, doc); C.tausch[heute + "_" + b] = Object.assign({id: heute + "_" + b}, doc);
        meld(); return {ok: true, ab: heute, bis: heute};
      }
      var ab = o.modus === "morgen" ? addDays(heute, 1) : o.modus === "datum" && isYmd(o.ab) ? o.ab : heute;
      var bis = isYmd(o.bis) && o.bis >= ab ? o.bis : null;
      var reihen = aktiveReihen(b, ab).map(function(x){ return x.id; });
      if(MULTI[b]){ reihen = reihen.filter(function(x){ return !r || x !== r.id; }); if(o.an !== false && r) reihen.push(r.id); }
      else reihen = r ? [r.id] : [];
      var e = {ab: ab, reihen: reihen}; if(bis) e.bis = bis;
      await aktivSchreiben(d, b, e);
      /* gewähltes Protokoll einer Reihe mit Kalender-Regel: Start so legen, dass es am ersten Tag dran ist */
      if(r && p && (r.protokolle || []).indexOf(p.id) >= 0){
        var ix = r.protokolle.indexOf(p.id), rr = cl(r), cur = regelIndex(r, ab, CTX);
        if(cur !== ix){
          if(rr.regel.art === "taeglich" || rr.regel.art === "intervall"){ rr.regel.start = addDays(ab, rr.regel.art === "taeglich" ? -ix : (ix === 1 ? 0 : 1)); }
          else if(rr.regel.art === "erledigung" && rr.bereich !== "training"){ rr.regel.versatz = (Math.round(+rr.regel.versatz) || 0) + (ix - cur); }
          else if(ab === heute){ var td = {datum: heute, bereich: b, protokoll: p.id, t: Date.now()}; await put(d, "pr_tausch/" + heute + "_" + b, td); C.tausch[heute + "_" + b] = Object.assign({id: heute + "_" + b}, td); }
          rr = normReihe(rr); await put(d, "pr_reihen/" + rr.id, rr); C.reihen[rr.id] = rr;
        }
      }
      if(ab === heute && C.tausch[heute + "_" + b] && (!p || C.tausch[heute + "_" + b].protokoll !== p.id)){ await d.doc("pr_tausch/" + heute + "_" + b).delete(); delete C.tausch[heute + "_" + b]; }
      meld();
      setTimeout(function(){ abgleichen().catch(function(){}); }, 0);
      return {ok: true, ab: ab, bis: bis};
    });
  }
  /** Haken eines Schritts von Hand setzen oder lösen */
  function haken(datum, pid, sid, an){
    return serial(async function(){
      var d = await store(), p = C.protokolle[pid]; if(!d || !p) throw fail("not_found");
      datum = isYmd(datum) ? datum : ymd();
      var id = datum + "_" + pid, doc = cl(C.log[id]) || {datum: datum, protokoll: pid, schritte: {}};
      doc.version = p.version || 1; doc.schritte = isObj(doc.schritte) ? doc.schritte : {};
      if(an) doc.schritte[sid] = true; else delete doc.schritte[sid];
      var tg = await tag(datum), fertig = false;
      tg.bereiche.forEach(function(b){ b.eintraege.forEach(function(e){ if(e.protokoll.id === pid){ fertig = e.schritte.every(function(s){ return s.id === sid ? !!an || s.auto : s.erledigt; }); } }); });
      doc.fertig = fertig; doc.t = Date.now(); delete doc.id;
      await put(d, "pr_log/" + id, doc); C.log[id] = Object.assign({id: id}, doc); meld();
      return doc;
    });
  }

  /* ---------- Phasen ---------- */
  function phaseSpeichern(ph){
    return serial(async function(){
      var d = await store(); if(!d) throw fail("no_store");
      var o = {id: String(ph.id || neueId("ph", ph.name)), name: String(ph.name || "").trim().slice(0, 60) || t("pk.phase.neu"), reihen: {}, t: Date.now()};
      Object.keys(isObj(ph.reihen) ? ph.reihen : {}).forEach(function(b){
        if(BEREICHE.indexOf(b) < 0) return;
        var ids = (Array.isArray(ph.reihen[b]) ? ph.reihen[b] : [ph.reihen[b]]).map(String).filter(function(id){ return !!C.reihen[id]; });
        if(!MULTI[b]) ids = ids.slice(0, 1);
        if(ids.length) o.reihen[b] = ids;
      });
      await put(d, "pr_phasen/" + o.id, o); C.phasen[o.id] = o; meld();
      return o;
    });
  }
  /** Phase aus dem heutigen Stand: je Bereich die aktiven Reihen */
  function phaseAusStand(name){
    var heute = ymd(), r = {};
    BEREICHE.forEach(function(b){ var ids = aktiveReihen(b, heute).map(function(x){ return x.id; }); if(ids.length) r[b] = ids; });
    return phaseSpeichern({name: name, reihen: r});
  }
  /** Phase aktivieren: setzt für jeden Bereich der Phase die Reihen (gleiches ab/bis) und merkt die Phase im Verlauf */
  function phaseAktivieren(id, o){
    o = o || {};
    return serial(async function(){
      var d = await store(), ph = C.phasen[id]; if(!d || !ph) throw fail("not_found");
      var heute = ymd(), ab = o.modus === "morgen" ? addDays(heute, 1) : o.modus === "datum" && isYmd(o.ab) ? o.ab : heute, bis = isYmd(o.bis) && o.bis >= ab ? o.bis : null;
      for(var b in ph.reihen){ if(!has(ph.reihen, b)) continue; var e = {ab: ab, reihen: ph.reihen[b].filter(function(x){ return !!C.reihen[x]; }), phase: id}; if(bis) e.bis = bis; await aktivSchreiben(d, b, e); }
      var pe = {ab: ab, phase: id}; if(bis) pe.bis = bis;
      await aktivSchreiben(d, "_phase", pe);
      meld(); setTimeout(function(){ abgleichen().catch(function(){}); }, 0);
      return {ok: true, ab: ab, bis: bis};
    });
  }
  function phaseLoeschen(id){
    return serial(async function(){ var d = await store(); if(!d || !C.phasen[id]) return false; await d.doc("pr_phasen/" + id).delete(); delete C.phasen[id]; meld(); return true; });
  }

  /* =================================================================
     Vorlagen (Messung, Routine, Injektion)
     ================================================================= */
  var VORLAGEN = {
    morgen:   {bereich: "messung", name: "pk.v.morgen", schritte: [{id: "gewicht", typ: "gewicht"}, {id: "blutdruck", typ: "blutdruck"}, {id: "morgen", typ: "morgen"}]},
    abend:    {bereich: "messung", name: "pk.v.abend", schritte: [{id: "blutdruck", typ: "blutdruck"}]},
    woche:    {bereich: "messung", name: "pk.v.woche", regel: {art: "wochentage", wt: {"1": -1, "2": -1, "3": -1, "4": -1, "5": -1, "6": -1, "7": 0}},
               schritte: [{id: "gewicht", typ: "gewicht"}, {id: "masse", typ: "masse"}, {id: "fotos", typ: "manuell", text: "pk.s.fotos"}]},
    schlaf:   {bereich: "routine", name: "pk.v.schlaf", schritte: [{id: "bild", typ: "manuell", text: "pk.s.bildschirm"}, {id: "raum", typ: "manuell", text: "pk.s.raum"},
               {id: "licht", typ: "manuell", text: "pk.s.licht"}, {id: "bett", typ: "manuell", text: "pk.s.bett"}]},
    blut:     {bereich: "routine", name: "pk.v.blut", schritte: [{id: "nuechtern", typ: "manuell", text: "pk.s.nuechtern"}, {id: "kein_training", typ: "manuell", text: "pk.s.keintraining"},
               {id: "frueh", typ: "manuell", text: "pk.s.frueh"}, {id: "wasser", typ: "manuell", text: "pk.s.wasser"}]},
    checkin:  {bereich: "routine", name: "pk.v.checkin", schritte: [{id: "checkin", typ: "checkin"}]},
    injektion:{bereich: "injektion", name: "pk.v.injektion", regel: {art: "intervall", n: 7}, schritte: [{id: "inj", typ: "injektion"}]}
  };
  function textOf(k){ var v = t(k); return v === k ? "" : v; }
  /** Neue Reihe aus einer Vorlage (nicht aktiv). extra: {name, praeparat, start} */
  async function ausVorlage(key, extra){
    var v = VORLAGEN[key]; if(!v) throw fail("invalid_argument", "vorlage");
    extra = extra || {};
    var name = extra.name || textOf(v.name) || key;
    var schritte = extra.schritte ? cl(extra.schritte) : v.schritte.map(function(s){ var x = cl(s); if(x.text) x.text = textOf(x.text); if(x.typ === "injektion" && extra.praeparat) x.praeparat = extra.praeparat; return x; });
    var p = await protokollSpeichern({bereich: v.bereich, name: name, schritte: schritte});
    if(extra.regel || v.regel){ var r = cl(C.reihen[p.reihe]); r.regel = Object.assign({}, extra.regel || v.regel, {start: extra.start || ymd()}); r.name = name; await reiheSpeichern(r); }
    return C.reihen[p.reihe];
  }

  /* =================================================================
     Migration: bestehende Daten werden zu Protokollen (einmal; alte Daten bleiben unverändert)
     ================================================================= */
  /* Schritte je Bereich, jeder für sich wiederholbar: Was schon da ist, wird nicht doppelt angelegt.
     Fehlt ein Schritt (Seite während der Migration geschlossen, Schreibfehler), holt der nächste Start ihn nach.
     Fehler 2.29.0: Brach die erste Migration nach Ernährung ab, galt sie beim nächsten Start als fertig (Reihen vorhanden). */
  var MIG_SCHRITTE = ["reparatur", "ernaehrung", "training", "supplements", "pflege", "messung", "injektion", "routine", "phase", "injektion_sp"];
  function reihenAlle(b){ return Object.keys(C.reihen).map(function(k){ return C.reihen[k]; }).filter(function(r){ return r.bereich === b; }); }
  function aktivHat(b){ return !!(C.aktiv[b] && Array.isArray(C.aktiv[b].verlauf) && C.aktiv[b].verlauf.length); }
  async function metaSchreiben(d, extra){ var m = Object.assign({}, C.meta || {}, extra, {t: Date.now()}); await put(d, "pr_meta/stand", m); C.meta = m; }
  /** Reparatur: Reihen, die auf fehlende Protokolle zeigen (abgebrochenes Speichern), bekommen sie aus der letzten Version zurück */
  async function reparieren(d){
    var fehlt = [];
    Object.keys(C.reihen).forEach(function(k){ var r = C.reihen[k]; (r.protokolle || []).forEach(function(pid){ if(!C.protokolle[pid]) fehlt.push({r: r, pid: pid}); }); });
    var leer = Object.keys(C.reihen).map(function(k){ return C.reihen[k]; }).filter(function(r){ return !r.archiviert && !(r.protokolle || []).length; });
    if(!fehlt.length && !leer.length) return 0;
    var vs = []; try{ vs = rowsOf(await d.collection("pr_versionen").get()); }catch(e){}
    var n = 0, geaendert = {};
    for(var i = 0; i < fehlt.length; i++){
      var f = fehlt[i], v = vs.filter(function(x){ return x.pid === f.pid; }).sort(function(a, b){ return b.version - a.version; })[0];
      if(v){
        var p = {id: f.pid, bereich: f.r.bereich, reihe: f.r.id, name: v.name || f.r.name, inhalt: v.inhalt || {}, schritte: v.schritte || [], version: v.version, ab: v.ab, t: Date.now()};
        await put(d, "pr_protokolle/" + p.id, p); C.protokolle[p.id] = p; n++;
      } else { geaendert[f.r.id] = true; }
    }
    /* ohne Version: Verweis entfernen; leere Reihe mit eigenem Trainingsplan bekommt ein Protokoll */
    for(var rid in geaendert){ if(has(geaendert, rid)){ var rr = cl(C.reihen[rid]); rr.protokolle = rr.protokolle.filter(function(x){ return !!C.protokolle[x]; }); await put(d, "pr_reihen/" + rid, rr); C.reihen[rid] = rr; } }
    var leer2 = Object.keys(C.reihen).map(function(k){ return C.reihen[k]; }).filter(function(r){ return !r.archiviert && !(r.protokolle || []).length; });
    for(var j = 0; j < leer2.length; j++){
      var r2 = leer2[j];
      if(r2.bereich === "training"){ await protokollSpeichern({bereich: "training", reihe: r2.id, name: r2.name, inhalt: {tag: null}}); n++; }
      else { var ar = cl(r2); ar.archiviert = true; await put(d, "pr_reihen/" + ar.id, ar); C.reihen[ar.id] = ar; }
    }
    return n;
  }
  /** Standard-Protokoll eines Bereichs aus den vorhandenen Daten anlegen und aktivieren (Migration und Knopf „Anlegen“). -> Reihe oder null */
  async function standardAnlegen(b, opt){
    opt = opt || {};
    var d = await store(); if(!d) throw fail("no_store");
    var heute = ymd();
    async function all(c){ try{ return rowsOf(await d.collection(c).get()); }catch(e){ return []; } }
    async function aktivieren(rid){ if(!aktivHat(b) || opt.aktivieren) await aktivSchreiben(d, b, {ab: heute, reihen: [rid]}); }
    var vorhanden = reihenAlle(b), offen = vorhanden.filter(function(r){ return !r.archiviert; });
    if(b === "ernaehrung"){
      var tage = await all("beispieltag"), aktivTag = null;
      try{ aktivTag = localStorage.getItem("ernaehrung_activeTag"); }catch(e){}
      var tagRid = {};
      Object.keys(C.protokolle).forEach(function(k){ var p = C.protokolle[k]; if(p.bereich === "ernaehrung" && p.inhalt && p.inhalt.beispieltag) tagRid[p.inhalt.beispieltag] = p.reihe; });
      for(var i = 0; i < tage.length && !(opt.nurErgaenzen && vorhanden.length); i++){
        if(tagRid[tage[i].id]) continue;
        var p = await protokollSpeichern({bereich: "ernaehrung", name: nameErnaehrung(tage[i]), inhalt: {beispieltag: tage[i].id}});
        tagRid[tage[i].id] = p.reihe;
      }
      /* aktiv: gewählte Vorlage des Geräts, sonst die Vorlage der letzten Einträge (Fehler 2.29.0: ohne Gerätewahl wurde „Standard“ mit 2.405 kcal aktiv), sonst „standard“, sonst die erste */
      var logs = (await all("ernaehrung_log")).filter(function(x){ return x.referenz; }).sort(function(a, b2){ return String(a.datum || a.id) < String(b2.datum || b2.id) ? 1 : -1; });
      var letzteRef = (logs.filter(function(x){ return tage.some(function(tg){ return tg.id === x.referenz; }); })[0] || {}).referenz;
      var std = tage.filter(function(x){ return x.id === aktivTag; })[0] || tage.filter(function(x){ return x.id === letzteRef; })[0] || tage.filter(function(x){ return x.id === "standard"; })[0] || tage[0];
      var rid = std ? tagRid[std.id] : (offen[0] && offen[0].id);
      if(rid){ await aktivieren(rid); return C.reihen[rid]; }
      return null;
    }
    if(b === "training"){
      var plan = await docAm(d, "config/plan");
      var mitPlan = offen.filter(function(r){ return r.inhalt && r.inhalt.plan; })[0] || offen[0];
      if(mitPlan){
        /* vorhandene Reihe: aktuellen Plan übernehmen, damit der Abgleich nichts überschreibt */
        if(!aktivHat(b) || opt.aktivieren){
          if(plan && mitPlan.inhalt && mitPlan.inhalt.plan){ var mp = cl(mitPlan); mp.inhalt.plan = ohneKatalog(plan); await put(d, "pr_reihen/" + mp.id, mp); C.reihen[mp.id] = mp; }
          await aktivieren(mitPlan.id);
          await metaSchreiben(d, {angewendet: Object.assign({}, C.meta && C.meta.angewendet || {}, {training: mitPlan.id})});
        }
        return C.reihen[mitPlan.id];
      }
      if(!plan || !Array.isArray(plan.blocks) || !plan.blocks.length) return null;
      var pname = String(plan.name || "").trim() || (plan.meta && plan.meta.vorlage !== "founders" && plan.meta.erstellt ? t("pk.training.eigen") : "Founders Training");
      var tageZ = plan.cycle && Array.isArray(plan.cycle.days) ? plan.cycle.days : [];
      var reihe = normReihe({bereich: "training", name: pname, protokolle: [], regel: {art: tageZ.length > 1 ? "erledigung" : "fest"}, inhalt: {plan: ohneKatalog(plan)}});
      await put(d, "pr_reihen/" + reihe.id, reihe); C.reihen[reihe.id] = reihe;
      if(tageZ.length){
        for(var z = 0; z < tageZ.length; z++){
          var dn = String(tageZ[z] && tageZ[z].name || "").trim();
          await protokollSpeichern({bereich: "training", reihe: reihe.id, name: (pname.split(" ")[0]) + " " + (z + 1) + (dn ? " · " + dn : ""), inhalt: {tag: z}});
        }
      } else await protokollSpeichern({bereich: "training", reihe: reihe.id, name: pname, inhalt: {tag: null}});
      await aktivieren(reihe.id);
      await metaSchreiben(d, {angewendet: Object.assign({}, C.meta && C.meta.angewendet || {}, {training: reihe.id})});
      return C.reihen[reihe.id];
    }
    if(b === "supplements" || b === "pflege"){
      if(offen.length){ await aktivieren(offen[0].id); return offen[0]; }
      if(vorhanden.length && !opt.aktivieren) return null;   /* bewusst gelöscht: nicht neu anlegen */
      var quelle = b === "supplements" ? (await all("sp_items")).some(function(x){ return x.status === "aktiv"; }) : (await all("pf_routinen")).some(function(x){ return x.aktiv !== false; });
      if(!quelle && !opt.aktivieren) return null;
      var ps = await protokollSpeichern({bereich: b, name: t(b === "supplements" ? "pk.supps.basis" : "pk.haut.name"), inhalt: {ohne: []}});
      await aktivieren(ps.reihe); return C.reihen[ps.reihe];
    }
    if(b === "messung"){
      var rm = offen[0] || (vorhanden.length && !opt.aktivieren ? null : await ausVorlage("morgen"));
      if(!rm) return null;
      var seit = addDays(heute, -30), mess = !!opt.aktivieren;
      if(!mess){ try{
        mess = (await all("pz_morgen")).some(function(x){ return (x.datum || x.id) >= seit; }) || (await all("hc_blutdruck")).some(function(x){ return String(x.id).slice(0, 10) >= seit; }) ||
          (await all("hc_tage")).some(function(x){ return x.typ === "Gewicht" && x.datum >= seit; });
      }catch(e){} }
      if(mess) await aktivieren(rm.id);
      return rm;
    }
    if(b === "injektion"){
      if(offen.length){ await aktivieren(offen[0].id); return offen[0]; }
      if(vorhanden.length && !opt.aktivieren) return null;
      var inj = (await all("injektionen")).filter(function(x){ return isYmd(x.datum); }).sort(function(a, b2){ return a.datum < b2.datum ? 1 : -1; });
      var letzte = inj[0] || null;
      if(!letzte){
        /* Keine Einträge in „injektionen“: Injektionen, die als aktive Einträge in Supplements stehen (Form „Injektion“), werden ein Protokoll (Haken aus der Einnahme) */
        var spi = (await all("sp_items")).filter(function(x){ return x && x.status === "aktiv" && /injektion/i.test(String(x.form || "")); });
        if(spi.length){
          var kurzN = function(x){ return String(x.name || x.id).split(/\s*[(+,]/)[0].trim(); };
          var sch = spi.map(function(x, i){
            var wt = []; try{ wt = BL.intake && BL.intake.wochentageOf ? BL.intake.wochentageOf(x) || [] : (Array.isArray(x.wochentage) ? x.wochentage : []); }catch(e){}
            var o = {id: "inj" + (i + 1), typ: "injektion", text: String(x.name || x.id).slice(0, 120), praeparat: kurzN(x), sp: x.id};
            if(wt.length && wt.length < 7) o.wt = wt.map(Number);
            return o;
          });
          var rs = await ausVorlage("injektion", {name: spi.map(kurzN).join(" + ").slice(0, 60), schritte: sch, regel: {art: "taeglich"}});
          await aktivieren(rs.id);
          return rs;
        }
      }
      if(!letzte && !opt.aktivieren) return null;
      var dose = letzte && letzte.dosis_mg != null ? " " + String(letzte.dosis_mg).replace(".", ",") + " mg" : "";
      var ri = await ausVorlage("injektion", letzte ? {name: String(letzte.praeparat || t("pk.v.injektion")).split(/\s+/)[0] + dose, praeparat: letzte.praeparat, start: letzte.datum} : null);
      if(opt.aktivieren || dayDiff(letzte.datum, heute) <= 30) await aktivieren(ri.id);
      return ri;
    }
    if(b === "routine"){
      if(!vorhanden.length){ await ausVorlage("schlaf"); await ausVorlage("blut"); await ausVorlage("checkin"); }
      if(opt.aktivieren){ var r0 = reihenVon("routine")[0]; if(r0) await aktivieren(r0.id); return r0 || null; }
      return null;
    }
    return null;
  }
  async function migrieren(force){
    var d = await store(); if(!d || BL.firstRun && !force) return {neu: false};
    var m0 = C.meta || {};
    if(m0.migriert && (m0.version || 0) >= MIG_VERSION && !force) return {neu: false};
    /* 2.41.3: nie migrieren, wenn das Lesen gescheitert ist oder der Stand fehlt, obwohl schon Protokolle da sind (sonst doppelte Protokolle) */
    if(!force && (C.lesefehler || (!C.meta && Object.keys(C.protokolle || {}).length))) return {neu: false};
    /* v1: Stand 2.29.0 war „fertig“; gelöschte Ernährungs-Protokolle nicht neu anlegen, nur fehlende Bereiche ergänzen */
    var v1 = !!m0.migriert && (m0.version || 0) < 2 && !force;
    var fertig = force ? {} : Object.assign({}, m0.schritte || {}), out = {neu: true, bereiche: [], fehler: []}, heute = ymd();
    for(var i = 0; i < MIG_SCHRITTE.length; i++){
      var s = MIG_SCHRITTE[i];
      if(fertig[s] && s !== "reparatur") continue;
      try{
        if(s === "reparatur") await reparieren(d);
        else if(s === "injektion_sp"){
          if(!reihenAlle("injektion").some(function(r){ return !r.archiviert; })){ var vorI = aktivHat("injektion"); await standardAnlegen("injektion", {}); if(!vorI && aktivHat("injektion")) out.bereiche.push("injektion"); }
        }
        else if(s === "phase"){
          var aktiv = BEREICHE.filter(aktivHat);
          if(!Object.keys(C.phasen).length && aktiv.length >= 2 && !aktivHat("_phase")){
            var prof = await docAm(d, "config/ernaehrungsprofil"), plan = await docAm(d, "config/plan"), ziel = (prof && (prof.ziel || prof.ziel_typ)) || (plan && plan.goal) || "";
            var inj = []; try{ inj = rowsOf(await d.collection("injektionen").get()).filter(function(x){ return isYmd(x.datum); }).sort(function(a, b){ return a.datum < b.datum ? 1 : -1; }); }catch(e){}
            var ph = await phaseAusStand(nameVorschlagPhase({praeparat: inj[0] && inj[0].praeparat, dosis_mg: inj[0] && inj[0].dosis_mg, ziel: ziel}));
            await aktivSchreiben(d, "_phase", {ab: heute, phase: ph.id});
          }
        } else {
          var vor = aktivHat(s);
          await standardAnlegen(s, {nurErgaenzen: v1});
          if(!vor && aktivHat(s)) out.bereiche.push(s);
        }
        fertig[s] = Date.now();
        if(s !== "reparatur") await metaSchreiben(d, {schritte: fertig});
      }catch(e){ out.fehler.push(s); console.warn("protokolle: Migration " + s, e); }
    }
    var ok = !out.fehler.length;
    await metaSchreiben(d, ok ? {schritte: fertig, migriert: Date.now(), version: MIG_VERSION} : {schritte: fertig});
    meld();
    return out;
  }
  function ohneKatalog(plan){ var p = cl(plan) || {}; delete p.catalog; delete p.t; return p; }

  /* =================================================================
     Abgleich: Nebenwirkungen des Wechsels (Training: Plan tauschen), täglich und nach jedem Wechsel
     ================================================================= */
  async function abgleichen(){
    if(!C.geladen) return;
    var d = await store(); if(!d) return;
    var e = eins("training", ymd()); if(!e || !e.reihe) return;
    var ang = C.meta && C.meta.angewendet && C.meta.angewendet.training;
    if(ang === e.reihe.id) return;
    if(!e.reihe.inhalt || !e.reihe.inhalt.plan) return;   /* Reihe ohne eigenen Plan: Plan bleibt */
    var offen = false; try{ var lo = localStorage.getItem("tl-open"); offen = !!(lo && lo !== "null"); }catch(x){}
    if(offen || C.sessOpen) return;   /* nie mitten in einer Einheit tauschen */
    var cur = await docAm(d, "config/plan");
    /* aktuellen Plan in der bisherigen Reihe sichern (Änderungen im Plan-Editor gehen nicht verloren) */
    if(ang && C.reihen[ang] && cur){ var alt = cl(C.reihen[ang]); alt.inhalt = Object.assign({}, alt.inhalt || {}, {plan: ohneKatalog(cur)}); await put(d, "pr_reihen/" + ang, alt); C.reihen[ang] = alt; }
    if(cur) await put(d, "config/plan_backup", {plan: cur, gesichert: new Date().toISOString()});
    var neu = cl(e.reihe.inhalt.plan); neu.catalog = cur && cur.catalog ? cur.catalog : (neu.catalog || {}); neu.t = Date.now();
    if(!neu.name) neu.name = e.reihe.name;
    await put(d, "config/plan", neu);
    var meta = Object.assign({}, C.meta || {}); meta.angewendet = Object.assign({}, meta.angewendet || {}, {training: e.reihe.id}); meta.t = Date.now();
    await put(d, "pr_meta/stand", meta); C.meta = meta;
    try{ BL.emit("plan", neu); }catch(x){}
    meld();
  }
  /** Neue Trainings-Reihe als Kopie des aktuellen Plans (der Nutzer passt sie danach im Plan-Editor an) */
  async function trainingKopie(name){
    var d = await store(); if(!d) throw fail("no_store");
    var plan = await docAm(d, "config/plan"); if(!plan) throw fail("not_found", "plan");
    var r = await reiheSpeichern({bereich: "training", name: name, protokolle: [], regel: {art: "fest"}, inhalt: {plan: ohneKatalog(plan)}});
    var p = await protokollSpeichern({bereich: "training", reihe: r.id, name: name, inhalt: {tag: null}});
    return C.reihen[p.reihe];
  }

  /* ---------- Kurzbeschreibung eines Protokolls (für Listen) ---------- */
  function kurz(p){
    if(!p) return "";
    var i = p.inhalt || {};
    if(p.bereich === "ernaehrung") return i.beispieltag === "standard" ? t("pk.k.standard") : t("pk.k.vorlage");
    if(p.bereich === "training") return typeof i.tag === "number" ? t("pk.k.tag", {n: i.tag + 1}) : t("pk.k.plan");
    if(p.bereich === "supplements" || p.bereich === "pflege") return Array.isArray(i.ohne) && i.ohne.length ? t("pk.k.ohne", {n: i.ohne.length}) : t("pk.k.alle");
    return t("pk.k.schritte", {n: (p.schritte || []).length});
  }
  function regelText(r){
    if(!r || !r.regel) return "";
    var g = r.regel;
    if(g.art === "intervall") return t("pk.r.intervall.n", {n: g.n || 2});
    return t("pk.r." + g.art);
  }

  BL.protokolle = {
    BEREICHE: BEREICHE, MULTI: MULTI, REGELN: REGELN, SCHRITT_TYPEN: SCHRITT_TYPEN, VORLAGEN: VORLAGEN, ZIEL: ZIEL, ICON: ICON,
    ready: function(){ return readyP; }, geladen: function(){ return C.geladen; }, start: start,
    am: am, eins: eins, ausgeschlossen: ausgeschlossen, vorlage: vorlage, phaseAm: phaseAm,
    reihenVon: reihenVon, protokolleVon: protokolleVon, aktiveReihen: aktiveReihen,
    reihe: function(id){ return C.reihen[id] || null; }, protokoll: function(id){ return C.protokolle[id] || null; },
    phasen: function(){ return Object.keys(C.phasen).map(function(k){ return C.phasen[k]; }).sort(function(a, b){ return String(a.name).localeCompare(String(b.name), "de"); }); },
    phase: function(id){ return C.phasen[id] || null; },
    tag: tag, haken: haken, wechsel: wechsel, protokollSpeichern: protokollSpeichern, reiheSpeichern: reiheSpeichern, protokollLoeschen: protokollLoeschen, reiheLoeschen: reiheLoeschen,
    phaseSpeichern: phaseSpeichern, phaseAusStand: phaseAusStand, phaseAktivieren: phaseAktivieren, phaseLoeschen: phaseLoeschen,
    ausVorlage: ausVorlage, trainingKopie: trainingKopie, migrieren: migrieren, standardAnlegen: standardAnlegen, reparieren: function(){ return store().then(function(d){ return d ? reparieren(d) : 0; }); }, abgleichen: abgleichen,
    kurz: kurz, regelText: regelText, schrittText: schrittText, bereichAn: bereichAn,
    versionen: async function(pid){ var d = await store(); if(!d) return []; try{ return rowsOf(await d.collection("pr_versionen").get()).filter(function(v){ return v.pid === pid; }).sort(function(a, b){ return a.version - b.version; }); }catch(e){ return []; } },
    trainingAm: trainingAm, CTX: CTX,
    pure: {regelIndex: regelIndex, aktivAm: aktivAm, verlaufSetzen: verlaufSetzen, nameErnaehrung: nameErnaehrung, nameVorschlagPhase: nameVorschlagPhase, naechsteVersion: naechsteVersion}
  };

  if(BL.on){
    BL.on("app:ready", function(){ setTimeout(function(){ start().catch(function(e){ console.warn("protokolle", e); }); }, 600); });
    BL.on("tl:session", function(m){ var o = !!(m && m.open); if(o !== C.sessOpen){ C.sessOpen = o; meld(); if(!o) setTimeout(function(){ abgleichen().catch(function(){}); }, 500); } });
    BL.on("heute:tag", function(){ meld(); abgleichen().catch(function(){}); });
    BL.on("data:imported", function(){ laden().then(function(){ return migrieren(); }).then(meld).catch(function(){}); });
  }
})();
