/* ===================================================================
   Erinnerungen (PLAN-STUFE2 F3). Besitzer: C3.
   BL.notify   lokale Benachrichtigungen über window.Cap.LocalNotifications (@capacitor/local-notifications, Plugin kommt mit C4)
               Collection erinnerungen/{id} = {id, typ, titel, text, zeit:"HH:MM", tage:[1..7]|null (1 = Montag, null = täglich), aktiv, ziel, geplant_t, native_ids:[int], quelle, faellig?}
               config/erinnerungen = {berechtigung:"granted"|"denied"|null, kanal:true}
   Bewusst OHNE exakte Alarme: jede Benachrichtigung trägt isExactNotification:false (das Plugin öffnet sonst ab Version 8.3 die System-Einstellung „Alarme & Erinnerungen“),
   die Zustellung ist ungefähr (Text in den Einstellungen: bis zu 10 Minuten Abweichung). Texte der Benachrichtigungen bleiben allgemein (Sperrbildschirm).
   Ohne Plugin (Web, Artifact): available() ist false, plan() meldet reason "unavailable"; die Einstellungen zeigen „nur in der App“. Tests nutzen setMock() (Speicher statt Plugin).
   API: available() native() permission() request() plan(doc|id) cancel(doc|id) replan() pending() remove(id) save(felder) list() config() test()
        templates() addTemplate(key) computeSchedule(doc, ctx) bloodDue() setMock(opts|false) idFor(doc, tag)
   Ereignisse: "erinnerung" ({id, intern?}) nach Änderungen; ein Ereignis ohne intern (z. B. vom Coach) plant das Dokument neu.
   Tippen auf die Benachrichtigung öffnet BL.nav.go(extra.ziel). Profile: IDs und extra.profil enthalten das aktive Profil, Aufräumen berührt nur das eigene.
   =================================================================== */
(function(){
  "use strict";
  var CH = "baseline", ICON = "ic_stat_baseline", COLOR = "#FFB81F";
  var TYPES = ["einnahme", "injektion", "training", "checkin", "bluttest", "pflege", "test", "frei"];
  var ZIEL = {einnahme: "supplements:heute", injektion: "supplements:injektionen", training: "training", checkin: "checkin", bluttest: "blutwerte", pflege: "pflege:heute", test: "heute", frei: "heute"};
  /* Planungsrichtwerte je Kategorie in Tagen, wie im Blutwerte-Modul (src/modules/bw/script.js INT_DEFAULT); eigene Angaben stehen in config/bluttest */
  var INT_DEFAULT = {"Blutbild": 180, "Hormone": 90, "Schilddrüse": 180, "Lipide": 180, "Stoffwechsel": 180, "Niere & Leber": 180, "Eisen & Vitamine": 180, "Entzündung": 365, "Muskel & Pankreas": 365, "Sonstige": 365};
  var DAY = 864e5;

  /* ---------- Hilfen ---------- */
  function t(k, p){ try{ return BL.t ? BL.t(k, p) : k; }catch(e){ return k; } }
  function esc(s){ return BL.ui && BL.ui.esc ? BL.ui.esc(s) : String(s == null ? "" : s).replace(/[&<>"']/g, function(c){ return {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]; }); }
  function p2(n){ return (n < 10 ? "0" : "") + n; }
  function ymd(d){ d = d || new Date(); return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()); }
  function addDays(s, n){ var p = s.split("-"); return ymd(new Date(+p[0], +p[1] - 1, +p[2] + n, 12)); }
  function isHm(s){ return typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s); }
  function isYmd(s){ return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s); }
  function db(){ return BL.store(""); }
  function rowsOf(snap){ return (snap && snap.docs ? snap.docs : []).filter(function(d){ return d.exists !== false; }).map(function(d){ return Object.assign({id: d.id}, d.data()); }); }
  async function allDocs(d, coll){ return rowsOf(await d.collection(coll).get()); }
  async function oneDoc(d, path){ var s = await d.doc(path).get(); return s && s.exists ? s.data() : null; }
  var chain = Promise.resolve();
  function serial(fn){ var r = chain.then(fn, fn); chain = r.catch(function(){}); return r; }
  function clone(o){ return JSON.parse(JSON.stringify(o)); }
  /* stabiler 31-Bit-Hash (FNV-1a), Android erwartet eine positive 32-Bit-Zahl */
  function hash31(str){
    var h = 2166136261;
    for(var i = 0; i < str.length; i++){ h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 1) || 1;
  }
  function idFor(doc, tag){ return hash31(BL.profileId + "|" + (doc && doc.id ? doc.id : doc) + "|" + tag); }
  function cand(doc){ var out = [], i; for(i = 0; i <= 7; i++) out.push(idFor(doc, i)); return out; }   /* alle möglichen Kennungen eines Dokuments (täglich = 0, Wochentag 1 bis 7) */
  function weekdayCap(d){ return (d % 7) + 1; }   /* 1 = Montag … 7 = Sonntag  ->  Capacitor-Weekday (1 = Sonntag, 2 = Montag … 7 = Samstag) */
  function parseHm(z){ var m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(z || ""); return m ? {h: +m[1], m: +m[2]} : null; }
  function newId(){ return "e" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  /* ---------- Plugin oder Mock ---------- */
  var mock = null;
  function makeMock(o){
    o = o || {};
    var m = {perm: o.perm || "prompt", grant: o.grant !== false, pending: [], channels: [], handlers: [], scheduled: 0, canceled: 0};
    m.plugin = {
      checkPermissions: async function(){ return {display: m.perm}; },
      requestPermissions: async function(){ if(m.perm === "prompt" || m.perm === "prompt-with-rationale") m.perm = m.grant ? "granted" : "denied"; return {display: m.perm}; },
      createChannel: async function(c){ m.channels = m.channels.filter(function(x){ return x.id !== c.id; }).concat([clone(c)]); },
      schedule: async function(o2){
        (o2.notifications || []).forEach(function(n){
          var c = clone(n);
          if(n.schedule && n.schedule.at instanceof Date) c.schedule.at = n.schedule.at.toISOString();
          m.pending = m.pending.filter(function(x){ return x.id !== n.id; }).concat([c]); m.scheduled++;
        });
        return {notifications: (o2.notifications || []).map(function(n){ return {id: n.id}; })};
      },
      getPending: async function(){ return {notifications: clone(m.pending)}; },
      cancel: async function(o2){
        var ids = (o2.notifications || []).map(function(n){ return n.id; });
        var before = m.pending.length;
        m.pending = m.pending.filter(function(x){ return ids.indexOf(x.id) < 0; }); m.canceled += before - m.pending.length;
      },
      addListener: async function(ev, fn){ m.handlers.push({ev: ev, fn: fn}); return {remove: async function(){ m.handlers = m.handlers.filter(function(h){ return h.fn !== fn; }); }}; }
    };
    /* Antippen einer Benachrichtigung simulieren */
    m.tap = function(extra){ m.handlers.forEach(function(h){ if(h.ev === "localNotificationActionPerformed") h.fn({actionId: "tap", notification: {id: 1, extra: extra || {}}}); }); };
    return m;
  }
  function LN(){
    if(mock) return mock.plugin;
    var c = window.Cap;
    return c && c.isNative && c.LocalNotifications ? c.LocalNotifications : null;
  }
  function permState(r){ var s = r && r.display; return s === "granted" ? "granted" : s === "denied" ? "denied" : "prompt"; }

  var channelDone = false, listenerDone = false;
  async function ensureChannel(){
    var p = LN(); if(!p || channelDone) return;
    try{ await p.createChannel({id: CH, name: t("remind.channel.name"), description: t("remind.channel.desc"), importance: 3, vibration: true}); channelDone = true; }catch(e){ /* iOS kennt keine Kanäle */ channelDone = true; }
  }
  async function ensureListener(){
    var p = LN(); if(!p || listenerDone) return;
    listenerDone = true;
    try{
      await p.addListener("localNotificationActionPerformed", function(ev){
        var ex = ev && ev.notification && ev.notification.extra;
        if(ex && ex.ziel && BL.nav && BL.nav.go) try{ BL.nav.go(ex.ziel); }catch(e){}
      });
    }catch(e){ listenerDone = false; }
  }

  async function saveCfg(patch){
    try{
      var d = await db(); if(!d) return;
      var cur = (await oneDoc(d, "config/erinnerungen").catch(function(){ return null; })) || {};
      await d.doc("config/erinnerungen").set(Object.assign({kanal: true}, cur, patch));
    }catch(e){ /* Konfiguration ist nur eine Merkhilfe */ }
  }
  async function permission(){
    var p = LN(); if(!p) return "unavailable";
    try{ return permState(await p.checkPermissions()); }catch(e){ return "unavailable"; }
  }
  async function request(){
    var p = LN(); if(!p) return "unavailable";
    var s;
    try{ s = permState(await p.requestPermissions()); }catch(e){ s = "denied"; }
    await saveCfg({berechtigung: s === "granted" || s === "denied" ? s : null});
    return s;
  }

  /* ---------- Normalisieren ---------- */
  function normDays(x){
    if(!Array.isArray(x)) return null;
    var out = x.map(function(v){ return Math.round(Number(v)); }).filter(function(v, i, a){ return v >= 1 && v <= 7 && a.indexOf(v) === i; }).sort(function(a, b){ return a - b; });
    return out.length && out.length < 7 ? out : null;
  }
  /* Paket A (E13, A-12): Erinnerungen ausgeblendeter Bereiche pausieren (nicht planen, geplante abbrechen, nicht löschen) und laufen beim Einschalten wieder (bereiche:changed). */
  function bereichAn(typ){ try{ return !BL.bereiche || BL.bereiche.erinnerungAn(typ); }catch(e){ return true; } }
  function defaultTitle(typ){ return t("remind.typ." + (TYPES.indexOf(typ) >= 0 ? typ : "frei")); }
  function defaultBody(typ){ return t("remind.default." + (TYPES.indexOf(typ) >= 0 && typ !== "test" ? typ : "frei")); }
  function norm(d){
    d = d || {};
    var typ = TYPES.indexOf(d.typ) >= 0 ? d.typ : "frei";
    var o = {id: String(d.id || ""), typ: typ, titel: String(d.titel == null ? "" : d.titel).trim().slice(0, 60), text: String(d.text == null ? "" : d.text).trim().slice(0, 200),
      zeit: isHm(d.zeit) ? d.zeit : "08:00", tage: typ === "bluttest" ? null : normDays(d.tage), aktiv: d.aktiv !== false,
      ziel: String(d.ziel || ZIEL[typ]).trim().slice(0, 40), geplant_t: typeof d.geplant_t === "number" ? d.geplant_t : null,
      native_ids: Array.isArray(d.native_ids) ? d.native_ids.filter(function(n){ return typeof n === "number"; }) : [], quelle: d.quelle || "app"};
    if(!o.titel) o.titel = defaultTitle(typ);
    if(isYmd(d.faellig)) o.faellig = d.faellig;
    return o;
  }

  /* ---------- Bluttest: Fälligkeit aus letzter Messung und Planungsintervall (Kategorie mit dem frühesten Termin) ---------- */
  function calcBloodDue(werte, markerDocs, cfg, catalog){
    var catOf = {};
    (catalog || []).forEach(function(r){ if(Array.isArray(r)) catOf[r[0]] = r[2]; else if(r && r.id) catOf[r.id] = r.cat; });
    (markerDocs || []).forEach(function(m){ if(m && m.id && m.cat) catOf[m.id] = m.cat; });
    var last = {};
    (werte || []).forEach(function(w){
      if(!w || !isYmd(w.datum)) return;
      var cat = catOf[w.marker] || "Sonstige";
      if(!last[cat] || w.datum > last[cat]) last[cat] = w.datum;
    });
    var iv = cfg && cfg.intervalle || {}, best = null;
    Object.keys(last).forEach(function(cat){
      var v = iv[cat], days = typeof v === "number" && v >= 14 && v <= 1095 ? v : (INT_DEFAULT[cat] || 365);
      var due = addDays(last[cat], days);
      if(!best || due < best.faellig) best = {faellig: due, kategorie: cat, letzte: last[cat], intervall_tage: days};
    });
    return best;
  }
  async function bloodDue(){
    var d = await db(); if(!d) return null;
    var res = await Promise.all([allDocs(d, "werte").catch(function(){ return []; }), allDocs(d, "marker").catch(function(){ return []; }), oneDoc(d, "config/bluttest").catch(function(){ return null; })]);
    return calcBloodDue(res[0], res[1], res[2], BL.data && BL.data.bwCatalog);
  }

  /* Wochentage (1 = Montag … 7 = Sonntag), an denen mindestens ein aktiver Eintrag mit Einnahmezeit fällig ist (feste Wochentage, RM-1211 R2).
     null = keine Einschränkung (keine aktiven Einträge mit Einnahmezeit, kein Speicher, Fehler): die Erinnerung bleibt dann wie eingestellt. */
  async function einnahmeTage(){
    try{
      var d = await db(); if(!d || !BL.intake || !BL.intake.wochentageOf) return null;
      var items = (await allDocs(d, "sp_items")).filter(function(i){ return i && i.status === "aktiv" && BL.intake.zeitenOf(i).length; });
      if(!items.length) return null;
      var out = [];
      for(var w = 1; w <= 7; w++){
        var wt = items.some(function(i){ var l = BL.intake.wochentageOf(i); return !l.length || l.indexOf(w) >= 0; });
        if(wt) out.push(w);
      }
      return out;
    }catch(e){ return null; }
  }

  /* ---------- Planung (rein): Liste {tag, schedule} für ein Dokument ---------- */
  function computeSchedule(doc, ctx){
    ctx = ctx || {};
    var hm = parseHm(doc && doc.zeit); if(!hm || !doc || doc.aktiv === false) return [];
    var now = ctx.now instanceof Date ? ctx.now : new Date();
    if(doc.typ === "bluttest"){
      var b = ctx.blut; if(!b || !isYmd(b.faellig)) return [];
      var p = b.faellig.split("-"), at = new Date(+p[0], +p[1] - 1, +p[2], hm.h, hm.m, 0, 0);
      if(at.getTime() <= now.getTime()){
        /* überfällig: einmal erinnern (heute bzw. morgen zur Uhrzeit), danach nicht mehr für diesen Termin */
        if(doc.faellig === b.faellig && doc.geplant_t && doc.geplant_t >= at.getTime()) return [];
        at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hm.h, hm.m, 0, 0);
        if(at.getTime() <= now.getTime()) at = new Date(at.getTime() + DAY);
      }
      return [{tag: 0, schedule: {at: at}, faellig: b.faellig}];
    }
    var days = normDays(doc.tage);
    /* Einnahme-Erinnerung (RM-1211 R2): nur an Wochentagen, an denen mindestens ein Eintrag fällig ist (ctx.einnahmeTage, siehe einnahmeTage()); fehlt die Angabe, gilt keine Einschränkung */
    if(doc.typ === "einnahme" && Array.isArray(ctx.einnahmeTage)){
      var basis = days || [1, 2, 3, 4, 5, 6, 7], ok = basis.filter(function(d){ return ctx.einnahmeTage.indexOf(d) >= 0; });
      if(!ok.length) return [];
      days = ok.length === 7 ? null : ok;
    }
    if(!days) return [{tag: 0, schedule: {on: {hour: hm.h, minute: hm.m}}}];
    return days.map(function(d){ return {tag: d, schedule: {on: {weekday: weekdayCap(d), hour: hm.h, minute: hm.m}}}; });
  }
  function toNotification(doc, e){
    var sch = Object.assign({allowWhileIdle: true}, e.schedule);
    return {id: idFor(doc, e.tag), title: doc.titel || defaultTitle(doc.typ), body: doc.text || defaultBody(doc.typ), channelId: CH, smallIcon: ICON, iconColor: COLOR,
      isExactNotification: false, schedule: sch, extra: {ziel: doc.ziel || ZIEL[doc.typ] || "heute", erinnerung: doc.id, profil: BL.profileId}};
  }

  async function cancelIds(ids){
    var p = LN(); if(!p || !ids.length) return;
    try{ await p.cancel({notifications: ids.map(function(i){ return {id: i}; })}); }catch(e){ /* nicht geplant */ }
  }
  async function writeBack(doc, ids, extra){
    try{
      var d = await db(); if(!d || !doc.id) return;
      var cur = await oneDoc(d, "erinnerungen/" + doc.id); if(!cur) return;
      await d.doc("erinnerungen/" + doc.id).set(Object.assign({}, cur, {native_ids: ids, geplant_t: Date.now()}, extra || {}));
    }catch(e){ console.warn("Erinnerung: Planstand nicht gespeichert", e); }
  }

  /* Ein Dokument planen: alte Kennungen löschen, neu anlegen. Antwort {ok, ids, reason?, faellig?}; reason: unavailable | permission | inaktiv | bereich | keine_werte | fehler */
  async function planNow(docIn, ctx){
    var p = LN(); if(!p) return {ok: false, ids: [], reason: "unavailable"};
    var d = await db(), doc = typeof docIn === "string" ? null : docIn;
    if(!doc && d) doc = await oneDoc(d, "erinnerungen/" + docIn);
    if(!doc) return {ok: false, ids: [], reason: "fehler"};
    doc = norm(Object.assign({}, doc, {id: doc.id || (typeof docIn === "string" ? docIn : "")}));
    if(!doc.id) return {ok: false, ids: [], reason: "fehler"};
    await ensureChannel(); await ensureListener();
    await cancelIds(cand(doc));
    if(!doc.aktiv){ await writeBack(doc, []); return {ok: true, ids: [], reason: "inaktiv"}; }
    if(!bereichAn(doc.typ)){ await writeBack(doc, []); return {ok: true, ids: [], reason: "bereich"}; }   /* pausiert: das Dokument bleibt aktiv, es wird nur nichts geplant */
    var perm = (ctx && ctx.perm) || await permission();
    if(perm !== "granted"){ await writeBack(doc, []); return {ok: false, ids: [], reason: "permission"}; }
    var blut = null, stored = d ? await oneDoc(d, "erinnerungen/" + doc.id).catch(function(){ return null; }) : null;
    if(stored && stored.faellig && !doc.faellig) doc.faellig = stored.faellig;
    if(stored && stored.geplant_t && !doc.geplant_t) doc.geplant_t = stored.geplant_t;
    if(doc.typ === "bluttest") blut = (ctx && ctx.blut !== undefined) ? ctx.blut : await bloodDue();
    var et = doc.typ === "einnahme" ? ((ctx && ctx.einnahmeTage !== undefined) ? ctx.einnahmeTage : await einnahmeTage()) : null;
    var sched = computeSchedule(doc, {blut: blut, now: ctx && ctx.now, einnahmeTage: et});
    if(!sched.length){
      var r0 = doc.typ === "bluttest" && !blut ? "keine_werte" : "inaktiv";
      await writeBack(doc, [], doc.typ === "bluttest" && blut ? {faellig: blut.faellig} : null);
      return {ok: r0 !== "keine_werte", ids: [], reason: r0, faellig: blut && blut.faellig || null};
    }
    var list = sched.map(function(e){ return toNotification(doc, e); });
    try{ await p.schedule({notifications: list}); }
    catch(e){ console.warn("Erinnerung: Planung fehlgeschlagen", e); return {ok: false, ids: [], reason: "fehler"}; }
    var ids = list.map(function(n){ return n.id; });
    await writeBack(doc, ids, doc.typ === "bluttest" ? {faellig: sched[0].faellig} : null);
    return {ok: true, ids: ids, faellig: sched[0].faellig || null};
  }

  var notify = {
    TYPES: TYPES, CHANNEL: CH, ICON: ICON,
    available: function(){ return !!LN(); },
    native: function(){ return !!(window.Cap && window.Cap.isNative); },
    permission: permission,
    request: request,
    idFor: idFor,
    computeSchedule: computeSchedule,
    einnahmeTage: einnahmeTage,
    calcBloodDue: calcBloodDue,
    bloodDue: bloodDue,
    normalize: norm,
    defaultBody: defaultBody,
    /** Dokument (oder ID) planen; das gespeicherte Dokument bekommt native_ids und geplant_t. Wird auch vom Coach nach „Übernehmen“ gerufen. */
    plan: function(doc, ctx){ return serial(function(){ return planNow(doc, ctx); }); },
    cancel: function(docOrId){
      return serial(async function(){
        var d = typeof docOrId === "string" ? {id: docOrId} : docOrId;
        await cancelIds(cand(d));
        try{ var s = await db(); var cur = s && d.id ? await oneDoc(s, "erinnerungen/" + d.id) : null; if(cur) await s.doc("erinnerungen/" + d.id).set(Object.assign({}, cur, {native_ids: []})); }catch(e){}
        return true;
      });
    },
    /** Alle aktiven Erinnerungen neu planen, verwaiste Benachrichtigungen dieses Profils entfernen. Antwort {ok, erinnerungen, benachrichtigungen, reason?} */
    replan: function(){
      return serial(async function(){
        var p = LN(); if(!p) return {ok: false, reason: "unavailable", erinnerungen: 0, benachrichtigungen: 0};
        var d = await db(); if(!d) return {ok: false, reason: "fehler", erinnerungen: 0, benachrichtigungen: 0};
        var docs = (await allDocs(d, "erinnerungen")).map(norm).filter(function(x){ return x.id; });
        var perm = await permission();
        if(perm !== "unavailable") await saveCfg({berechtigung: perm === "granted" || perm === "denied" ? perm : null});
        var blut = docs.some(function(x){ return x.aktiv && x.typ === "bluttest" && bereichAn(x.typ); }) ? await bloodDue() : null;
        var etage = docs.some(function(x){ return x.aktiv && x.typ === "einnahme" && bereichAn(x.typ); }) ? await einnahmeTage() : null;
        var expected = {}, active = 0;
        for(var i = 0; i < docs.length; i++){
          var r = await planNow(docs[i], {perm: perm, blut: blut, einnahmeTage: etage});
          if(docs[i].aktiv && bereichAn(docs[i].typ)) active++;
          (r.ids || []).forEach(function(id){ expected[id] = 1; });
        }
        var n = Object.keys(expected).length;
        /* verwaiste Benachrichtigungen dieses Profils (Dokument gelöscht oder Tage geändert) */
        try{
          var pend = await p.getPending(), stale = [];
          ((pend && pend.notifications) || []).forEach(function(x){
            var ex = x.extra || {};
            if(ex.erinnerung && (ex.profil || "main") === BL.profileId && !expected[x.id]) stale.push(x.id);
          });
          if(stale.length) await cancelIds(stale);
        }catch(e){}
        return {ok: true, erinnerungen: active, benachrichtigungen: n, berechtigung: perm};
      });
    },
    /** Zurzeit geplante Benachrichtigungen (Plugin oder Mock) */
    pending: async function(){
      var p = LN(); if(!p) return [];
      try{ var r = await p.getPending(); return (r && r.notifications) || []; }catch(e){ return []; }
    },
    list: async function(){ var d = await db(); return d ? (await allDocs(d, "erinnerungen")).map(norm).filter(function(x){ return x.id; }).sort(function(a, b){ return a.zeit < b.zeit ? -1 : a.zeit > b.zeit ? 1 : a.titel.localeCompare(b.titel); }) : []; },
    config: async function(){ var d = await db(); return Object.assign({berechtigung: null, kanal: true}, d ? await oneDoc(d, "config/erinnerungen").catch(function(){ return null; }) : null); },
    /** Anlegen oder ändern ({id?, …Felder}); fragt beim ersten Einschalten die Berechtigung an, wenn opts.fragen. Antwort {doc, plan} */
    save: function(inp, opts){
      opts = opts || {};
      return (async function(){
        var s = await db(); if(!s) throw new Error(t("remind.err.speichern"));
        if(inp && inp.zeit != null && !isHm(inp.zeit)) throw new Error(t("remind.err.zeit"));
        var cur = inp && inp.id ? await oneDoc(s, "erinnerungen/" + inp.id) : null;
        var d = norm(Object.assign({}, cur || {}, inp || {}));
        if(!d.id) d.id = newId();
        if(!cur && inp && inp.titel == null) d.titel = defaultTitle(d.typ);
        await s.doc("erinnerungen/" + d.id).set(d);
        if(opts.fragen && d.aktiv && LN() && (await permission()) === "prompt") await request();
        var plan = await notify.plan(d);
        try{ BL.emit("erinnerung", {id: d.id, intern: true}); }catch(e){}
        return {doc: d, plan: plan};
      })();
    },
    remove: async function(id){
      await notify.cancel(id);
      var s = await db(); if(s) await s.doc("erinnerungen/" + id).delete();
      try{ BL.emit("erinnerung", {id: id, intern: true, entfernt: true}); }catch(e){}
    },
    /** Einmalige Test-Benachrichtigung in wenigen Sekunden (nicht gespeichert). true, wenn geplant */
    test: async function(){
      var p = LN(); if(!p) return false;
      await ensureChannel(); await ensureListener();
      var perm = await permission(); if(perm === "prompt") perm = await request();
      if(perm !== "granted") return false;
      try{
        await p.schedule({notifications: [{id: hash31(BL.profileId + "|test"), title: t("remind.test.titel"), body: t("remind.test.text"), channelId: CH, smallIcon: ICON, iconColor: COLOR, isExactNotification: false,
          schedule: {at: new Date(Date.now() + 5000), allowWhileIdle: true}, extra: {ziel: "einstellungen:ext-erinnerungen", erinnerung: "test", profil: BL.profileId}}]});
        return true;
      }catch(e){ return false; }
    },
    /** Tests und Entwicklung: Speicher statt Plugin. opts {perm: "prompt"|"granted"|"denied", grant: boolean}; false schaltet ab. Antwort das Mock-Objekt (pending, channels, tap(extra)) */
    setMock: function(opts){
      channelDone = false; listenerDone = false;
      mock = opts === false || opts === null ? null : makeMock(opts === true ? {} : opts);
      return mock;
    },
    mock: function(){ return mock; }
  };
  BL.notify = notify;

  /* =================================================================
     Vorlagen
     ================================================================= */
  var DEFAULT_TPL_DAYS = {1: [1], 2: [1, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 3, 5, 6], 6: [1, 2, 3, 4, 5, 6], 7: null};
  async function trainingDays(){
    try{
      var d = await db(), plan = d ? await oneDoc(d, "config/plan") : null, m = plan && plan.meta;
      var n = Math.round(Number(m && (m.tage_pro_woche || (m.antworten && m.antworten.tage)))) || (plan && Array.isArray(plan.days) ? plan.days.length : 0);
      if(n >= 1 && n <= 7) return DEFAULT_TPL_DAYS[n];
    }catch(e){}
    return DEFAULT_TPL_DAYS[3];
  }
  async function injectionDays(){
    try{
      var list = BL.injections && BL.injections.list ? await BL.injections.list(60) : [];
      if(list[0] && isYmd(list[0].datum)){ var p = list[0].datum.split("-"), w = new Date(+p[0], +p[1] - 1, +p[2], 12).getDay(); return [w === 0 ? 7 : w]; }
    }catch(e){}
    return [1];
  }
  var TEMPLATES = [
    {key: "einnahme_morgen", typ: "einnahme", zeit: "08:00"},
    {key: "injektion_7", typ: "injektion", zeit: "09:00"},
    {key: "training_plan", typ: "training", zeit: "17:30"},
    {key: "checkin_morgen", typ: "checkin", zeit: "07:30"},
    {key: "bluttest", typ: "bluttest", zeit: "09:00"},
    {key: "pflege_abend", typ: "pflege", zeit: "21:00"}
  ];
  /* Vorlagen nur für eingeschaltete Bereiche (E13) */
  notify.templates = function(){ return TEMPLATES.filter(function(x){ return bereichAn(x.typ); }).map(function(x){ return {key: x.key, typ: x.typ, zeit: x.zeit, label: t("remind.tpl." + x.key, {zeit: x.zeit})}; }); };
  /** Vorlage anlegen und planen; Antwort wie save() plus tpl */
  notify.addTemplate = async function(key, opts){
    var tp = TEMPLATES.filter(function(x){ return x.key === key; })[0]; if(!tp) throw new Error("Unbekannte Vorlage: " + key);
    var tage = null, hinweis = "";
    if(key === "training_plan"){ tage = await trainingDays(); hinweis = t("remind.tpl.hinweis.training"); }
    if(key === "injektion_7"){ tage = await injectionDays(); hinweis = t("remind.tpl.hinweis.injektion"); }
    var r = await notify.save({typ: tp.typ, titel: t("remind.tpl." + key + ".titel"), text: t("remind.tpl." + key + ".text"), zeit: tp.zeit, tage: tage, aktiv: true, ziel: ZIEL[tp.typ], quelle: "app"}, opts || {fragen: true});
    r.tpl = key; r.hinweis = hinweis;
    return r;
  };

  /* =================================================================
     Beobachter, Start, Neuplanung
     ================================================================= */
  var cache = {docs: [], on: false}, uiHooks = [];
  function watchDocs(){
    if(cache.on) return; cache.on = true;
    db().then(function(d){
      if(!d) return;
      d.collection("erinnerungen").onSnapshot(function(s){ cache.docs = rowsOf(s).map(norm).filter(function(x){ return x.id; }); uiHooks.slice().forEach(function(fn){ try{ fn(); }catch(e){} }); }, function(){});
    }).catch(function(){});
  }
  var lastReplan = 0;
  function maybeReplan(force){
    if(!LN()) return;
    if(!force && Date.now() - lastReplan < 10 * 60 * 1000) return;
    lastReplan = Date.now();
    notify.replan().catch(function(e){ console.warn("Erinnerungen: Neuplanung fehlgeschlagen", e); });
  }
  BL.on("app:ready", function(){ watchDocs(); setTimeout(function(){ maybeReplan(true); }, 3000); });
  BL.on("app:resume", function(){ maybeReplan(false); });
  BL.on("werte", function(){ if(LN()) setTimeout(function(){ maybeReplan(true); }, 1500); });
  BL.on("sp:items", function(){ if(LN()) setTimeout(function(){ maybeReplan(true); }, 1500); });   /* Einnahmetage oder Status eines Eintrags geändert: Einnahme-Erinnerungen neu planen */
  BL.on("bereiche:changed", function(){ if(LN()) setTimeout(function(){ maybeReplan(true); }, 200); try{ renderBody(); }catch(e){} });
  BL.on("erinnerung", function(ev){
    if(ev && ev.id && !ev.intern && !ev.entfernt && LN()) notify.plan(ev.id).catch(function(){});
  });

  /* =================================================================
     Einstellungen -> Erinnerungen (Slot settings:sections)
     ================================================================= */
  var CSS = "<style>" +
    ".rem{display:grid;gap:14px;min-width:0}" +
    ".rem>*{min-width:0}" +
    ".rem-item{display:grid;gap:10px;padding:12px 0;border-top:1px solid var(--line)}" +
    ".rem-item:first-child{border-top:0;padding-top:0}" +
    ".rem-h{display:flex;align-items:center;justify-content:space-between;gap:12px}" +
    ".rem-t{display:flex;flex-direction:column;gap:2px;min-width:0}" +
    ".rem-t b{font-weight:600;overflow-wrap:anywhere}" +
    ".rem-t small{font:var(--t-small);color:var(--g1)}" +
    ".rem-g{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,128px);gap:10px}" +
    ".rem-days{display:flex;flex-wrap:wrap;gap:8px}" +
    ".rem-days .chip{min-width:44px;min-height:44px;justify-content:center}" +
    ".rem .rows .row{width:100%}" +
    ".rem-item .btn{justify-self:start;min-height:44px}" +
    "</style>";
  var ui = {body: null, dirty: false};
  function subtitle(){ var n = cache.docs.filter(function(x){ return x.aktiv; }).length; return n ? t("remind.sub.n", {n: n}) : t("remind.sub.keine"); }
  function tageText(r){
    if(r.typ === "bluttest") return r.faellig ? t("remind.faellig", {datum: fdate(r.faellig)}) : t("remind.faellig.keine");
    var days = normDays(r.tage);
    return t("remind.zusammen", {zeit: r.zeit, tage: days ? days.map(function(d){ return t("remind.wd." + d); }).join(" ") : t("remind.taeglich")});
  }
  function fdate(s){ try{ return BL.i18n && BL.i18n.date ? BL.i18n.date(s, "short") : s; }catch(e){ return s; } }
  function itemHtml(r){
    var days = normDays(r.tage), id = esc(r.id), title = esc(r.titel);
    var chips = '<button type="button" class="chip" data-day="all" aria-pressed="' + (!days) + '">' + esc(t("remind.taeglich")) + "</button>" +
      [1, 2, 3, 4, 5, 6, 7].map(function(d){ return '<button type="button" class="chip" data-day="' + d + '" aria-pressed="' + (!!days && days.indexOf(d) >= 0) + '" data-fk="' + id + ":d" + d + '">' + esc(t("remind.wd." + d)) + "</button>"; }).join("");
    return '<div class="rem-item" data-id="' + id + '"><div class="rem-h"><div class="rem-t"><b>' + title + "</b><small>" + esc(t("remind.typ." + r.typ)) + " · " + esc(tageText(r)) + (bereichAn(r.typ) ? "" : " · " + esc(t("bereiche2.erinnerung.pause"))) + "</small></div>" +
      '<input type="checkbox" class="switch" data-f="aktiv" data-fk="' + id + ':aktiv" aria-label="' + esc(t("remind.aktiv", {titel: r.titel})) + '"' + (r.aktiv ? " checked" : "") + "></div>" +
      '<div class="rem-g"><div class="field"><label for="rt-' + id + '">' + esc(t("remind.titel")) + '</label><input id="rt-' + id + '" class="input" data-f="titel" data-fk="' + id + ':titel" maxlength="60" autocomplete="off" value="' + title + '"></div>' +
      '<div class="field"><label for="rz-' + id + '">' + esc(t("remind.zeit")) + '</label><input id="rz-' + id + '" class="input" type="time" data-f="zeit" data-fk="' + id + ':zeit" value="' + esc(r.zeit) + '"></div></div>' +
      (r.typ === "bluttest" ? '<p class="small">' + esc(t("remind.faellig.hinweis")) + "</p>" : '<div class="field"><span class="lbl">' + esc(t("remind.tage")) + '</span><div class="rem-days" role="group" aria-label="' + esc(t("remind.tage")) + '">' + chips + "</div></div>") +
      '<button type="button" class="btn ghost sm" data-del="' + id + '">' + esc(t("remind.loeschen")) + "</button></div>";
  }
  function renderBody(){
    var b = ui.body; if(!b || !b.isConnected) return;
    var list = cache.docs.slice().sort(function(a, c){ return a.zeit < c.zeit ? -1 : a.zeit > c.zeit ? 1 : a.titel.localeCompare(c.titel); });
    var root = b.getRootNode && b.getRootNode(), ae = root && root.activeElement, key = ae && b.contains(ae) ? ae.getAttribute("data-fk") : null;
    /* Während der Eingabe in einem Textfeld nicht neu zeichnen (Fokus und Einfügemarke bleiben); beim Verlassen folgt das nach */
    if(ae && b.contains(ae) && ae.tagName === "INPUT" && ae.type !== "checkbox"){ ui.dirty = true; return; }
    ui.dirty = false;
    var box = b.querySelector('[data-rem="list"]');
    box.innerHTML = list.length ? list.map(itemHtml).join("") : '<p class="small">' + esc(t("remind.leer")) + "</p>";
    var tpl = b.querySelector('[data-rem="tpl"]');
    tpl.innerHTML = notify.templates().map(function(x){ return '<button type="button" class="row" data-tpl="' + esc(x.key) + '"><span class="row-t"><b>' + esc(x.label) + '</b></span><i class="chev" aria-hidden="true"></i></button>'; }).join("");
    var ck = b.querySelector("[data-rem-checkin]"); if(ck && ck.closest(".rows")) ck.closest(".rows").hidden = !bereichAn("checkin");   /* Check-in gehört zu Gesundheit */
    b.querySelector('[data-rem="web"]').hidden = notify.available();
    b.querySelector("[data-rem-test]").hidden = !notify.available();
    renderPerm();
    if(key){ var el = b.querySelector('[data-fk="' + key.replace(/"/g, '\\"') + '"]'); if(el) try{ el.focus({preventScroll: true}); }catch(e){} }
  }
  async function renderPerm(){
    var b = ui.body; if(!b) return;
    var box = b.querySelector('[data-rem="perm"]'), p = await permission();
    if(!ui.body || ui.body !== b) return;
    if(p === "unavailable" || p === "granted"){ box.hidden = true; return; }
    box.hidden = false;
    box.querySelector("[data-rem-msg]").textContent = t("remind.perm." + p);
    box.querySelector("[data-rem-perm]").hidden = p === "denied";
  }
  function flash(text, kind){ try{ if(BL.ui && BL.ui.toast) BL.ui.toast(text, {kind: kind || "ok"}); }catch(e){} }
  function afterSave(r){
    if(r && r.plan && r.plan.reason === "permission") flash(t("remind.nichtGeplant"), "bad");
    renderPerm();
  }
  function bindSection(section){
    var b = section.querySelector(".rem"); if(!b) return;
    ui.body = b;
    if(b.__bound){ renderBody(); return; }
    b.__bound = true;
    b.addEventListener("change", async function(e){
      var f = e.target && e.target.getAttribute && e.target.getAttribute("data-f"), item = e.target.closest && e.target.closest("[data-id]");
      if(!f || !item) return;
      var id = item.getAttribute("data-id"), patch = {id: id};
      if(f === "aktiv") patch.aktiv = e.target.checked;
      else if(f === "zeit"){ if(!isHm(e.target.value)) return; patch.zeit = e.target.value; }
      else if(f === "titel"){ patch.titel = e.target.value; }
      try{ afterSave(await notify.save(patch, {fragen: f === "aktiv" && e.target.checked})); }catch(x){ flash((x && x.message) || t("remind.err.speichern"), "bad"); }
    });
    b.addEventListener("click", async function(e){
      var d = e.target.closest && e.target.closest("[data-day]");
      if(d){
        var id = d.closest("[data-id]").getAttribute("data-id"), cur = cache.docs.filter(function(x){ return x.id === id; })[0]; if(!cur) return;
        var v = d.getAttribute("data-day"), days = normDays(cur.tage) || [];
        if(v === "all") days = null;
        else { var n = +v, i = days.indexOf(n); if(i >= 0) days.splice(i, 1); else days.push(n); days = days.sort(function(a, c){ return a - c; }); }
        try{ afterSave(await notify.save({id: id, tage: days && days.length ? days : null})); }catch(x){ flash((x && x.message) || t("remind.err.speichern"), "bad"); }
        return;
      }
      var del = e.target.closest && e.target.closest("[data-del]");
      if(del){
        if(del.dataset.armed !== "1"){ del.dataset.armed = "1"; del.textContent = t("remind.wirklich"); setTimeout(function(){ if(del.isConnected){ del.dataset.armed = ""; del.textContent = t("remind.loeschen"); } }, 4000); return; }
        try{ await notify.remove(del.getAttribute("data-del")); flash(t("remind.geloescht")); }catch(x){ flash(t("remind.err.speichern"), "bad"); }
        return;
      }
      var tp = e.target.closest && e.target.closest("[data-tpl]");
      if(tp){
        try{ var r = await notify.addTemplate(tp.getAttribute("data-tpl"), {fragen: true}); flash(t("remind.angelegt")); if(r.hinweis) flash(r.hinweis); afterSave(r); }
        catch(x){ flash((x && x.message) || t("remind.err.speichern"), "bad"); }
        return;
      }
      if(e.target.closest && e.target.closest("[data-rem-perm]")){
        var s = await request(); flash(s === "granted" ? t("remind.perm.ok") : t("remind.perm.nein"), s === "granted" ? "ok" : "bad");
        if(s === "granted") maybeReplan(true);
        renderPerm(); return;
      }
      if(e.target.closest && e.target.closest("[data-rem-checkin]")){ BL.nav.go("checkin", {anpassen: true}); return; }
      if(e.target.closest && e.target.closest("[data-rem-test]")){
        var ok = await notify.test(); flash(ok ? t("remind.test.gesendet") : t("remind.test.nicht"), ok ? "ok" : "bad"); renderPerm();
      }
    });
    b.addEventListener("focusout", function(){ if(ui.dirty) setTimeout(renderBody, 0); });
    renderBody();
  }
  /* Beobachter der Collection: Liste und Untertitel der Startliste aktualisieren (einmal registriert) */
  function refreshSubtitle(){
    try{
      var r = BL.nav && BL.nav.root && BL.nav.root("st"), el = r && r.querySelector('[data-page="ext-erinnerungen"] small');
      if(el) el.textContent = subtitle();
    }catch(e){}
  }
  uiHooks.push(function(){ renderBody(); refreshSubtitle(); });
  /* Erlaubnis kann sich außerhalb ändern (Systemeinstellungen): beim Öffnen der Seite und beim Zurückkehren in die App neu lesen */
  BL.on("view", function(tok){ if(tok === "einstellungen") renderPerm(); });
  BL.on("app:resume", function(){ renderPerm(); });
  function sectionHtml(){
    return CSS + '<div class="rem"><p class="small">' + esc(t("remind.intro")) + "</p>" +
      '<div class="msg warn" data-rem="web" hidden>' + esc(t("remind.nurApp")) + "</div>" +
      '<div class="msg warn" data-rem="perm" hidden><span data-rem-msg></span> <button type="button" class="btn sm" data-rem-perm>' + esc(t("remind.perm.btn")) + "</button></div>" +
      '<div data-rem="list"></div>' +
      '<h3 class="sec-t">' + esc(t("remind.vorlagen")) + '</h3><div class="rows" data-rem="tpl"></div>' +
      '<button type="button" class="btn ghost wide" data-rem-test hidden>' + esc(t("remind.test.btn")) + "</button>" +
      '<p class="small">' + esc(t("remind.hinweis.privat")) + "</p>" +
      '<div class="rows"><button type="button" class="row" data-rem-checkin><span class="row-ic">' + BL.ui.icon("check") + '</span><span class="row-t"><b>' + esc(t("remind.checkin.zeile")) + "</b><small>" + esc(t("remind.checkin.sub")) + '</small></span><i class="chev" aria-hidden="true"></i></button></div></div>';
  }
  if(BL.ui && BL.ui.ext){
    BL.ui.ext.add("settings:sections", {id: "erinnerungen", group: "erfassung", order: 30, icon: "check", terms: ["Erinnerung", "Benachrichtigung", "Push", "Check-in", "Dimensionen", "Symptome"],
      titel: function(){ return t("remind.title"); },
      untertitel: subtitle,
      html: sectionHtml, bind: bindSection});
  }
})();
