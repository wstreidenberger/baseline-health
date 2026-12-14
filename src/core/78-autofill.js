/* ===================================================================
   Auto-Füllen (docs/PLAN-AUTOFUELLEN.md): Supplement-Einnahmen und Ernährungstage abgeschlossener Tage automatisch eintragen.
   BL.autofill   Konfiguration config/autofill (Collection config, keine neue Collection)
     load() / get() / set(bereich, patch) / setPkg(zeit, on)    Konfiguration lesen, aus dem Cache holen, schreiben ("sp" | "er": an, seit, vorlage, pakete)
     spAutoSlugs(items) / isSpAuto(zeit) / spAssumed(datum, zeit, items)   welche Pakete heute als angenommen gelten (synchron aus dem Cache)
     erActive() -> {an, vorlage, grund}     Ernährung: an? Vorlage? grund null | "keine_vorlage" | "keine_mahlzeiten" (Stand des letzten Laufs)
     noteDelete(coll, id, doc)              Tombstone, wenn ein automatisch angelegtes Dokument (quelle "auto") gelöscht wurde
     block(bereich, id) -> Promise<boolean> Tombstone ohne Bedingung (Tag verschoben, Tag abgelehnt); id = Datum (er) bzw. datum_slug (sp)
     run(reason) -> Promise<{sp, er, spTage, erTage, uebersprungen}>   seriell, idempotent (Mutex, Existenzprüfung); status() -> {laeuft, zuletzt, naechsterTag}
     pure = {normalize, defaultPkgOn, parseSeit, fensterTage, planSp, planEr, prune, msToMidnight}   rein, für Unit-Tests
   Schreiben: sp_log über BL.intake.autoFill (core/77-ext-log.js), ernaehrung_log über BL.toolsWrite.er.buildDayDoc (core/41-tools-write.js).
   Tagesgrenze ist die lokale Zeit; höchstens die letzten 30 abgeschlossenen Tage, nie der heutige Tag. Bestehende Dokumente werden nie überschrieben.
   Auslöser: app:ready (nach 1,5 s), app:resume (neuer Tag), data:imported, bereiche:changed (Gesundheit wieder an), set/setPkg, Timer auf die nächste Mitternacht.
   Gesundheit aus: run() schreibt und meldet nichts, Ergebnis mit grund "bereich"; config/autofill bleibt unberührt.
   Ereignis "autofill" (Nutzlast: das Dokument) nach jedem Schreiben und bei Änderung von außen.
   Ereignis "autofill:fertig" ({sp, er, spTage, erTage, uebersprungen, reason[, grund]}) nach jedem Lauf, auch bei Abbruch ("kein_lauf").
   Ernährungstage mit auswerten === false (Nutzer hat den Tag ausgeschlossen) oder mit geprueft ("Passt so") fasst das Auto-Füllen nie an, auch nicht bei basis "offen". Registriert den Schalter im Slot supplements:heute.
   Texte über BL.t (Namensraum auto.*).
   =================================================================== */
(function(){
  "use strict";
  var DOC_PATH = "config/autofill", WINDOW = 30, TOMB_DAYS = 31, TOMB_MAX = 120;
  var cfg = null, running = null, again = false, lastDay = null, timer = null, watchOff = null, wchain = Promise.resolve();
  var status = {zuletzt: null}, erState = {grund: null, vorlage: "standard"};

  /* ---------- Hilfen ---------- */
  function t(k, p){ try{ return BL.t ? BL.t(k, p) : k; }catch(e){ return k; } }
  /* Modulname aus der Konfiguration (eigener Name vor Standardname), sonst der Rückfalltext */
  function modName(k, fb){ try{ var l = BL.nav && BL.nav.labelOf ? BL.nav.labelOf(k) : ""; return l || fb; }catch(e){ return fb; } }
  function esc(s){ return BL.ui && BL.ui.esc ? BL.ui.esc(s) : String(s == null ? "" : s).replace(/[&<>"']/g, function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; }); }
  function p2(n){ return (n < 10 ? "0" : "") + n; }
  function ymd(d){ d = d || new Date(); return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()); }
  function isYmd(s){
    if(typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var y = +s.slice(0, 4), m = +s.slice(5, 7), d = +s.slice(8, 10), x = new Date(y, m - 1, d, 12);
    return x.getFullYear() === y && x.getMonth() === m - 1 && x.getDate() === d;
  }
  function addDays(s, n){ var p = s.split("-"); return ymd(new Date(+p[0], +p[1] - 1, +p[2] + n, 12)); }
  function isObj(x){ return !!x && typeof x === "object" && !Array.isArray(x); }
  function cl(x){ return JSON.parse(JSON.stringify(x)); }
  function has(o, k){ return Object.prototype.hasOwnProperty.call(o, k); }
  function tick(){ return new Promise(function(r){ setTimeout(r, 0); }); }
  function fdate(s){ try{ return BL.i18n && BL.i18n.date ? BL.i18n.date(s, "short") : s; }catch(e){ return s; } }
  async function store(){ try{ return await BL.store(""); }catch(e){ return null; } }
  function rowsOf(snap){ return (snap && snap.docs ? snap.docs : []).filter(function(d){ return d.exists !== false; }).map(function(d){ return Object.assign({id: d.id}, d.data()); }); }
  /* Dokumente ab einem Datum (Bereichsabfrage, sonst alle lesen und filtern) */
  async function since(d, coll, field, cutoff){
    try{ return rowsOf(await d.collection(coll).where(field, ">=", cutoff).get()); }
    catch(e){ return rowsOf(await d.collection(coll).get()).filter(function(r){ return String(r[field] || "") >= cutoff; }); }
  }
  /* Schreibvorgänge an config/autofill nacheinander (zwei schnelle Änderungen lesen sonst beide den alten Stand) */
  function wq(fn){ var r = wchain.then(fn, fn); wchain = r.catch(function(){}); return r; }

  /* ---------- Reine Funktionen ---------- */
  function normTomb(x){
    var seen = {}, out = [];
    (Array.isArray(x) ? x : []).forEach(function(s){ if(typeof s === "string" && /^\d{4}-\d{2}-\d{2}/.test(s) && s.length <= 80 && !has(seen, s)){ seen[s] = 1; out.push(s); } });
    return out.sort().slice(-TOMB_MAX);
  }
  /** Beliebige Eingabe -> gültiges Dokument (kaputte Dokumente ergeben das Standarddokument) */
  function normalize(raw){
    var r = isObj(raw) ? raw : {}, sp = isObj(r.sp) ? r.sp : {}, er = isObj(r.er) ? r.er : {}, pk = {};
    if(isObj(sp.pakete)) Object.keys(sp.pakete).forEach(function(k){ if(typeof sp.pakete[k] === "boolean") pk[k] = sp.pakete[k]; });
    return {v: 1,
      sp: {an: sp.an === true, seit: isYmd(sp.seit) ? sp.seit : null, pakete: pk, tomb: normTomb(sp.tomb)},
      er: {an: er.an === true, seit: isYmd(er.seit) ? er.seit : null, vorlage: typeof er.vorlage === "string" && er.vorlage.trim() ? er.vorlage.trim().slice(0, 60) : "standard", tomb: normTomb(er.tomb)}};
  }
  /** Trainingspakete bleiben standardmäßig aus (BL.intake.trainingKind: Slugs pre_workout, post_workout und Zeiten mit „training“ oder „workout“) */
  function defaultPkgOn(zeit){
    return !(BL.intake && BL.intake.trainingKind && BL.intake.trainingKind(zeit));
  }
  /** Freitext „seit“ eines Eintrags -> JJJJ-MM-TT oder null (JJJJ-MM-TT, JJJJ-MM, TT.MM.JJJJ, MM.JJJJ, MM/JJJJ, auch mit umgebendem Text) */
  function parseSeit(s){
    s = String(s == null ? "" : s);
    var m, y, mo, d;
    function ok(Y, M, D){ var x = Y + "-" + p2(M) + "-" + p2(D); return M >= 1 && M <= 12 && isYmd(x) ? x : null; }
    if((m = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s))) return ok(+m[1], +m[2], +m[3]);
    if((m = /(\d{4})-(\d{1,2})(?!\d)/.exec(s))) return ok(+m[1], +m[2], 1);
    if((m = /(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(s))) return ok(+m[3], +m[2], +m[1]);
    if((m = /(\d{1,2})[.\/](\d{4})/.exec(s))) return ok(+m[2], +m[1], 1);
    return null;
  }
  /** Abgeschlossene Tage von max(seit, heute-30) bis gestern, aufsteigend; leer ohne seit oder wenn seit nicht vor heute liegt */
  function fensterTage(seit, today, n){
    var out = [];
    if(!isYmd(seit) || !isYmd(today) || seit >= today) return out;
    var start = addDays(today, -(n || WINDOW));
    if(seit > start) start = seit;
    for(var d = start; d < today; d = addDays(d, 1)) out.push(d);
    return out;
  }
  function pkgOn(c, zeit){
    var slug = BL.intake.zeitSlug(zeit), v = has(c.sp.pakete, slug) ? c.sp.pakete[slug] : undefined;
    return v === true || (v === undefined && defaultPkgOn(zeit));
  }
  /** Plan für Supplements: [{datum, zeit, ids}] aufsteigend nach Tag; nie ein vorhandenes Dokument, nie ein Tombstone */
  function planSp(a){
    var c = a.cfg, out = [];
    if(!c || !c.sp.an || !BL.intake) return out;
    var items = a.items || [], logs = a.logs || [], days = fensterTage(c.sp.seit, a.today), have = {}, tomb = {}, zs = BL.intake.zeiten(items, logs);
    var done = tagPakete(logs);
    logs.forEach(function(l){ if(l && l.datum && l.zeit) have[l.datum + "|" + BL.intake.zeitSlug(l.zeit)] = 1; });
    c.sp.tomb.forEach(function(x){ tomb[x] = 1; });
    days.forEach(function(datum){
      var tag = [];
      zs.forEach(function(z){
        var slug = BL.intake.zeitSlug(z);
        if(!pkgOn(c, z) || have[datum + "|" + slug] || tomb[datum + "_" + slug]) return;
        /* der Tag wurde schon automatisch bearbeitet und dieses Paket war damals nicht dabei (später gewählt, neue Einnahmezeit): nicht rückwirkend eintragen */
        if(done[datum] && done[datum].indexOf(slug) < 0) return;
        var ids = BL.intake.pkgItems(items, z, datum).filter(function(it){ var s = parseSeit(it.seit); return !s || s <= datum; }).map(function(it){ return it.id; });
        if(ids.length){ var e = {datum: datum, zeit: z, ids: ids, pakete: tag}; tag.push(slug); out.push(e); }
      });
    });
    return out;
  }
  /* Pakete, die ein früherer Lauf je Tag eingeplant hat (Feld auto_pakete der Auto-Dokumente): {datum: [slug, …]}. Ein abgebrochener Lauf
     holt die eingeplanten, noch fehlenden Pakete nach; ein Paket, das nicht eingeplant war, kommt für diesen Tag nicht mehr dazu. */
  function tagPakete(logs){
    var m = {};
    (logs || []).forEach(function(l){ if(l && l.datum && l.quelle === "auto" && Array.isArray(l.auto_pakete)) m[l.datum] = (m[l.datum] || []).concat(l.auto_pakete); });
    return m;
  }
  function mealsOf(ref){ var E = BL.toolsWrite && BL.toolsWrite.er; return E && ref ? E.refMeals(ref) : []; }
  /** Plan für Ernährung: [{datum, modus: "neu" | "ergaenzen", vorhanden?}]; ergänzt wird nur ein Tag mit basis "offen" */
  function planEr(a){
    var c = a.cfg, out = [];
    if(!c || !c.er.an || !a.ref || !mealsOf(a.ref).length) return out;
    var by = {}, tomb = {};
    (a.logs || []).forEach(function(l){ var k = l && (l.datum || l.id); if(k) by[k] = l; });
    c.er.tomb.forEach(function(x){ tomb[x] = 1; });
    fensterTage(c.er.seit, a.today).forEach(function(datum){
      var l = by[datum];
      if(!l){ if(!tomb[datum]) out.push({datum: datum, modus: "neu"}); }
      else if(l.auswerten === false || l.geprueft) return;   /* ausgeschlossen oder vom Nutzer bestätigt ("Passt so"): nie ergänzen */
      else if(l.basis === "offen") out.push({datum: datum, modus: "ergaenzen", vorhanden: l});
    });
    return out;
  }
  /** Tombstones behalten, deren Datum (erste 10 Zeichen) höchstens 31 Tage zurückliegt, höchstens 120 */
  function prune(tomb, today){
    var cut = addDays(today, -TOMB_DAYS);
    return normTomb(tomb).filter(function(x){ return x.slice(0, 10) >= cut; });
  }
  /** Millisekunden bis zur nächsten lokalen Mitternacht plus 5 s Puffer */
  function msToMidnight(now){
    now = now || new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0).getTime() - now.getTime() + 5000;
  }

  /* ---------- Konfiguration ---------- */
  function same(a, b){ return JSON.stringify(a) === JSON.stringify(b); }
  function setCfg(n){
    var changed = !cfg || !same(cfg, n);
    cfg = n;
    if(changed){ try{ BL.emit("autofill", cl(cfg)); }catch(e){} }
    return changed;
  }
  async function load(d){
    d = d || await store();
    if(!d){ if(!cfg) cfg = normalize(null); return cl(cfg); }
    try{ var s = await d.doc(DOC_PATH).get(); setCfg(normalize(s && s.exists ? s.data() : null)); }catch(e){ if(!cfg) cfg = normalize(null); }
    return cl(cfg);
  }
  async function write(d, n){
    await d.doc(DOC_PATH).set(n);
    setCfg(n);
    return cl(n);
  }
  function set(bereich, patch){
    if(bereich !== "sp" && bereich !== "er") return Promise.reject(new Error("bereich muss sp oder er sein"));
    return wq(async function(){
      var d = await store(); if(!d){ var x = new Error(t("intake.err.speicher")); x.code = "no_store"; throw x; }   /* Text erscheint im Toast des Schalters */
      await load(d);
      var o = cl(cfg), b = o[bereich]; patch = patch || {};
      if(typeof patch.an === "boolean"){ if(patch.an && !b.an) b.seit = ymd(); b.an = patch.an; }   /* erneutes Einschalten: die Aus-Phase wird nicht nachgefüllt */
      if(isYmd(patch.seit)) b.seit = patch.seit;
      if(bereich === "er" && typeof patch.vorlage === "string" && patch.vorlage.trim()) b.vorlage = patch.vorlage.trim().slice(0, 60);
      if(bereich === "sp" && isObj(patch.pakete)) Object.keys(patch.pakete).forEach(function(k){ if(typeof patch.pakete[k] === "boolean") b.pakete[k] = patch.pakete[k]; });
      return write(d, normalize(o));
    }).then(function(r){ run("set"); snap(); return r; });
  }
  /* Heute-Tür (snapshot.supplements.heute) zeigt angenommene Pakete: nach einer Änderung des Schalters oder der Pakete neu berechnen (entprellt in 85-snapshot.js) */
  function snap(){ try{ if(BL.snapshot && BL.snapshot.schedule) BL.snapshot.schedule("autofill"); }catch(e){} }
  function setPkg(zeit, on){
    var o = {}; o[BL.intake.zeitSlug(zeit)] = !!on;
    return set("sp", {pakete: o});
  }
  /* Tombstone ohne Bedingung: der Tag/das Paket wird nie automatisch (wieder) angelegt */
  function block(bereich, id){
    var b = bereich === "sp" || bereich === "er" ? bereich : null;
    if(!b || !id) return Promise.resolve(false);
    return wq(async function(){
      var d = await store(); if(!d) return false;
      await load(d);
      var o = cl(cfg);
      if(o[b].tomb.indexOf(id) < 0) o[b].tomb.push(id);
      o[b].tomb = prune(o[b].tomb, ymd());
      await write(d, normalize(o));
      return true;
    });
  }
  function noteDelete(coll, id, doc){
    var b = coll === "sp_log" ? "sp" : coll === "ernaehrung_log" ? "er" : null;
    if(!b || !doc || doc.quelle !== "auto" || !id) return Promise.resolve(false);
    return block(b, id);
  }

  /* ---------- Lauf ---------- */
  async function runSp(d, today, out){
    var items = rowsOf(await d.collection("sp_items").get()), logs = await since(d, "sp_log", "datum", addDays(today, -(TOMB_DAYS)));
    var plan = planSp({cfg: cfg, items: items, logs: logs, today: today}), days = {};
    for(var i = 0; i < plan.length; i++){
      if(ruht()){ out.abbruch = true; break; }   /* NA-1: Gesundheit während des Laufs ausgeschaltet */
      var r = await BL.intake.autoFill({datum: plan[i].datum, zeit: plan[i].zeit, items: plan[i].ids, pakete: plan[i].pakete});
      if(r && r.geschrieben){ out.sp++; days[plan[i].datum] = 1; } else out.uebersprungen++;
      await tick();
    }
    out.spTage = Object.keys(days).length;
  }
  async function runEr(d, today, out){
    var E = BL.toolsWrite && BL.toolsWrite.er; if(!E) return;
    var vorlage = cfg.er.vorlage, ref = null, foods = [];
    erState = {grund: null, vorlage: vorlage};
    try{ ref = await E.loadRef(d, vorlage); }catch(e){ ref = null; }
    if(!ref) erState.grund = "keine_vorlage"; else if(!E.refMeals(ref).length) erState.grund = "keine_mahlzeiten";
    if(erState.grund) return;
    foods = await E.loadFoods(d);
    var logs = await since(d, "ernaehrung_log", "datum", addDays(today, -TOMB_DAYS));
    var plan = planEr({cfg: cfg, logs: logs, today: today, ref: ref}), path;
    for(var i = 0; i < plan.length; i++){
      var p = plan[i]; path = "ernaehrung_log/" + p.datum;
      if(ruht()){ out.abbruch = true; break; }   /* NA-1 */
      /* Protokolle: das Ernährungsprotokoll des Tages bestimmt die Vorlage (Trainingstag/Ruhetag, Wechsel); ohne Protokoll die Vorlage der Einstellung */
      var tagRef = ref, pv = null;
      try{ pv = BL.protokolle && BL.protokolle.geladen() ? BL.protokolle.vorlage(p.datum) : null; }catch(e){ pv = null; }
      if(pv && pv !== vorlage){ try{ tagRef = await E.loadRef(d, pv); }catch(e){ tagRef = null; } if(!tagRef || !E.refMeals(tagRef).length) tagRef = ref; }
      var snap = await d.doc(path).get(), cur = snap && snap.exists ? snap.data() : null;
      /* unmittelbar vor dem Schreiben erneut prüfen (gleichzeitiges Erfassen) */
      if((p.modus === "neu" && cur) || (p.modus === "ergaenzen" && (!cur || cur.basis !== "offen")) || (cur && (cur.auswerten === false || cur.geprueft))){ out.uebersprungen++; continue; }
      var doc = E.buildDayDoc({datum: p.datum, ref: tagRef, foods: foods, ausgelassen: [], extraFertig: cur ? (cur.extra || []) : [], notiz: cur ? cur.notiz : "", quelle: "auto"}).doc;
      if(cur) doc.extras_manuell = true;
      if(ruht()){ out.abbruch = true; break; }   /* NA-1: nach den Lesezugriffen, unmittelbar vor dem Schreiben */
      await d.doc(path).set(cl(doc));
      out.er++; out.erTage++;
      await tick();
    }
    if(out.er){ try{ BL.emit("ernaehrung_log:auto", {n: out.er}); }catch(e){} }
  }
  /* Paket A (B-1): Auto-Füllen gehört zu Gesundheit. Ist der Bereich aus, ruht es ganz: nichts schreiben, nichts melden, config/autofill nicht anfassen. */
  function ruht(){ try{ return !!(BL.bereiche && BL.bereiche.an && !BL.bereiche.an("health")); }catch(e){ return false; } }
  async function doRun(reason){
    var out = {sp: 0, er: 0, spTage: 0, erTage: 0, uebersprungen: 0};
    if(ruht()){ lastDay = null; return Object.assign(out, {grund: "bereich"}); }   /* lastDay leer: nach dem Wieder-Einschalten findet ein Lauf statt */
    if(BL.firstRun) return Object.assign(out, {grund: "kein_lauf"});
    var d = await store(); if(!d) return Object.assign(out, {grund: "kein_lauf"});
    await load(d);
    var today = ymd();
    var tp = {sp: prune(cfg.sp.tomb, today), er: prune(cfg.er.tomb, today)};
    if(tp.sp.length !== cfg.sp.tomb.length || tp.er.length !== cfg.er.tomb.length){
      await wq(async function(){ var o = cl(cfg); o.sp.tomb = prune(o.sp.tomb, today); o.er.tomb = prune(o.er.tomb, today); await write(d, normalize(o)); });
    }
    if(cfg.sp.an && BL.intake && BL.intake.autoFill) await runSp(d, today, out);
    if(cfg.er.an && !out.abbruch) await runEr(d, today, out);
    /* NA-1: Bereich während des Laufs ausgeschaltet: nichts mehr schreiben, nichts melden, nach dem Einschalten wieder laufen */
    if(out.abbruch || ruht()){ lastDay = null; delete out.abbruch; return Object.assign(out, {grund: "bereich"}); }
    lastDay = today;
    status.zuletzt = {t: Date.now(), sp: out.sp, er: out.er, reason: reason || ""};
    var n = out.spTage + out.erTage;
    if(n > 0 && !API.quiet && !BL.firstRun && BL.ui && BL.ui.toast){
      var b = []; if(out.spTage) b.push(modName("supplements", t("auto.bereich.sp"))); if(out.erTage) b.push(t("auto.bereich.er"));
      try{ BL.ui.toast(t("auto.toast", {n: n, bereiche: b.join(", ")}), {kind: "ok"}); }catch(e){}
    }
    return out;
  }
  function run(reason){
    if(running){ again = true; return running; }
    var p = running = doRun(reason).catch(function(e){ console.warn("autofill:", e); return {sp: 0, er: 0, spTage: 0, erTage: 0, uebersprungen: 0, grund: "fehler"}; }).then(function(r){
      running = null;
      try{ BL.emit("autofill:fertig", Object.assign({}, r, {reason: reason || ""})); }catch(e){}
      if(again){ again = false; run("nachlauf"); }
      return r;
    });
    return p;
  }
  /* Mitternachts-Timer: nach Ablauf läuft ein Lauf und der Timer wird für den nächsten Tag neu gestellt */
  function arm(){
    clearTimeout(timer);
    timer = setTimeout(function(){ run("tag"); arm(); }, msToMidnight());
  }

  /* ---------- Abfragen für die Oberfläche (synchron aus dem Cache) ---------- */
  function seitOk(b){ return !!b.seit && b.seit <= ymd(); }
  function spAutoSlugs(items){
    var c = cfg || normalize(null), out = [];
    if(ruht() || !c.sp.an || !seitOk(c.sp) || !BL.intake) return out;
    BL.intake.zeiten(items || [], []).forEach(function(z){ if(BL.intake.pkgItems(items || [], z).length && pkgOn(c, z)) out.push(BL.intake.zeitSlug(z)); });
    return out;
  }
  function isSpAuto(zeit){ var c = cfg || normalize(null); return !!(!ruht() && c.sp.an && seitOk(c.sp) && BL.intake && pkgOn(c, zeit)); }
  /** Würde die App dieses Paket an diesem Tag (heute oder abgeschlossen) automatisch eintragen? logs (optional): Log-Dokumente dieses Tages */
  function spAssumed(datum, zeit, items, logs){
    var c = cfg || normalize(null);
    /* älter als das Fenster (30 Tage): wird nie automatisch eingetragen, gilt also nicht als angenommen */
    if(ruht() || !c.sp.an || !c.sp.seit || !BL.intake || datum < c.sp.seit || datum > ymd() || datum < addDays(ymd(), -WINDOW) || !pkgOn(c, zeit)) return false;
    var slug = BL.intake.zeitSlug(zeit), done = tagPakete((logs || []).filter(function(l){ return l && l.datum === datum; }))[datum];
    /* automatisch bearbeiteter Tag, an dem dieses Paket nicht eingeplant war: wird nicht mehr eingetragen (wie planSp) */
    if(done && done.indexOf(slug) < 0) return false;
    return c.sp.tomb.indexOf(datum + "_" + slug) < 0;
  }
  function erActive(){ var c = cfg || normalize(null); return {an: c.er.an && !ruht(), vorlage: c.er.vorlage, grund: c.er.an && !ruht() ? erState.grund : null}; }

  /* Vorlagen für die Einstellungsseite: Liste der Beispieltage [{id, titel}] (Standard zuerst) */
  async function vorlagen(){
    var d = await store(); if(!d) return [];
    var all = [];
    try{ all = rowsOf(await d.collection("beispieltag").get()); }catch(e){ return []; }
    return all.map(function(x){ return {id: x.id, titel: String(x.name || x.titel || (x.id === "standard" ? t("Standard") : x.id))}; })
      .sort(function(a, b){ return (a.id === "standard" ? -1 : b.id === "standard" ? 1 : 0) || (a.titel < b.titel ? -1 : a.titel > b.titel ? 1 : 0); });
  }
  var API = BL.autofill = {
    quiet: false,
    load: function(){ return load(); },
    get: function(){ return cl(cfg || normalize(null)); },
    set: set, setPkg: setPkg, vorlagen: vorlagen, openPackagesSheet: function(root){ return packagesSheet(root); },
    spAutoSlugs: spAutoSlugs, isSpAuto: isSpAuto, spAssumed: spAssumed, erActive: erActive,
    noteDelete: noteDelete, block: block,
    run: run,
    status: function(){ return {laeuft: !!running, zuletzt: status.zuletzt, naechsterTag: addDays(ymd(), 1)}; },
    pure: {normalize: normalize, defaultPkgOn: defaultPkgOn, parseSeit: parseSeit, fensterTage: fensterTage, planSp: planSp, planEr: planEr, prune: prune, msToMidnight: msToMidnight}
  };

  /* ---------- Auslöser ---------- */
  function watchDoc(){
    if(watchOff) return;
    store().then(function(d){
      if(!d || watchOff) return;
      try{
        watchOff = d.doc(DOC_PATH).onSnapshot(function(s){
          var n = normalize(s && s.exists ? s.data() : null);
          if(cfg && !same(cfg, n)){ setCfg(n); setTimeout(function(){ run("extern"); }, 300); snap(); }
        }, function(){});
      }catch(e){ watchOff = null; }
    }).catch(function(){});
  }
  BL.on("app:ready", function(){
    load().then(function(){ watchDoc(); arm(); setTimeout(function(){ run("start"); }, 1500); }).catch(function(){});
  });
  BL.on("app:resume", function(){ if(cfg && (again || lastDay !== ymd())){ run("resume"); arm(); } });
  /* Gesundheit wieder an: ein Lauf holt die Tage der Pause nach (ab seit, höchstens 30 Tage) */
  BL.on("bereiche:changed", function(){ if(cfg && !ruht()) run("bereiche"); });
  BL.on("data:imported", function(){ setTimeout(function(){ load().then(function(){ run("import"); }); }, 2000); });
  /* Der Slot supplements:heute rendert neu, sobald sich die Konfiguration ändert */
  BL.on("autofill", function(){ try{ BL.emit("ext:supplements:heute", null); }catch(e){} });

  /* ---------- Schalter im Segment Heute der Supplements ---------- */
  var refocus = false;
  function packagesSheet(root){
    if(!BL.ui || !BL.intake) return null;
    return BL.ui.sheet(root, {title: t("auto.sp.pakete.title"), html: '<div id="afPk" class="af-pk"></div>', bind: function(body){
      var box = body.querySelector("#afPk");
      BL.intake.loadItems().then(function(items){
        var zs = BL.intake.zeiten(items, []).filter(function(z){ return BL.intake.pkgAlle(items, z).length; });
        if(!zs.length){ box.innerHTML = '<p class="small">' + esc(t("auto.sp.pakete.leer")) + "</p>"; return; }
        var c = cfg || normalize(null);
        box.innerHTML = zs.map(function(z){
          var tr = !defaultPkgOn(z);
          return '<label class="af-row"><span class="row-t"><b>' + esc(BL.intake.zeitLabel(z)) + "</b>" + (tr ? "<small>" + esc(t("auto.sp.pakete.training")) + "</small>" : "") + '</span><input type="checkbox" class="switch" data-zeit="' + esc(z) + '"' + (pkgOn(c, z) ? " checked" : "") + ' aria-label="' + esc(BL.intake.zeitLabel(z)) + '"></label>';
        }).join("");
      });
      box.addEventListener("change", function(e){
        var cb = e.target.closest && e.target.closest("[data-zeit]"); if(!cb) return;
        setPkg(cb.getAttribute("data-zeit"), cb.checked).catch(function(){ cb.checked = !cb.checked; });
      });
    }});
  }
  if(BL.ui && BL.ui.ext) BL.ui.ext.add("supplements:heute", {id: "autofill", bereich: "health", order: 10, html: function(){
    var c = cfg || normalize(null), an = c.sp.an;
    return '<section class="card sm af"><label class="af-row" for="afSp"><span class="row-t"><b>' + esc(t("auto.sp.title")) + "</b><small>" + esc(an ? t("auto.sp.sub.an", {datum: fdate(c.sp.seit || ymd())}) : t("auto.sp.sub.aus")) + '</small></span>' +
      '<input type="checkbox" class="switch" id="afSp" data-af="sp"' + (an ? " checked" : "") + "></label>" +
      (an ? '<button class="btn ghost sm" type="button" data-af-pakete>' + esc(t("auto.sp.pakete")) + "</button>" : "") + "</section>";
  }, bind: function(el, ctx){
    var sw = el.querySelector("#afSp"), pk = el.querySelector("[data-af-pakete]");
    if(refocus && sw){ refocus = false; try{ sw.focus({preventScroll: true}); }catch(e){} }
    if(sw) sw.addEventListener("change", function(){
      var on = sw.checked; refocus = true;
      set("sp", {an: on}).then(function(){ if(on && BL.ui.toast) BL.ui.toast(t("auto.sp.an.toast"), {kind: "ok"}); })
        .catch(function(e){ sw.checked = !on; refocus = false; if(BL.ui.toast) BL.ui.toast((e && e.message) || t("intake.err.speichern"), {kind: "bad"}); });
    });
    if(pk) pk.addEventListener("click", function(){ packagesSheet(ctx && ctx.root); });
  }});
})();
