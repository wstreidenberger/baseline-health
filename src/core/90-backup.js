/* ===================================================================
   BL.backup – Export, Import, Auto-Backup, Erststart-Erkennung
   Besitzer: WP-A (PLAN.md 6.2).

   Format (identisch zum Export der Artifact-Version):
     { format: "baseline-export", version: 1, exportedAt, source, app: {version, platform}, collections: { <coll>: { <id>: <daten> } } }
   Nie im Export: API-Schlüssel (liegen in BL.secure), config/entitlements (lokaler Kaufstatus), config/aktualisierung (Cloud-Trigger der alten Version).
   Beim Import: config/entitlements wird ignoriert, config/aktualisierung verworfen, config/cloud (Cloud-Einrichtung, Tokens liegen in BL.secure): ist sie lokal eingeschaltet, bleibt sie beim Ersetzen erhalten; sonst kommt sie mit
   enabled=false und ohne consent an und wird beim Zusammenführen ignoriert (die lokale bleibt). Einheiten mit fake:true in "sessions" sind Bestand und werden importiert.

   Artifact-Ziel: BL.storeAdmin kennt dort keine Collection-Liste der Datenbank, sondern prüft eine feste Liste (src/artifact/core/12-store-artifact.js, KNOWN);
   neue Collections müssen dort eingetragen werden, sonst fehlen sie im Export. Ersetzen verlangt dort einen Export-Download kurz vorher (keine lokale Sicherheitskopie).

   exportAll({mitDateien, ohneFotos, onProgress}) -> {json, counts, bytes}
   share({mitDateien, passwort?})                 -> {ok, via, filename, counts, bytes, verschluesselt} | {ok:false, canceled}
                                                     Mit passwort (mindestens 8 Zeichen) wird die Datei verschlüsselt (Format baseline-export-enc, core/91-crypto.js) und
                                                     heißt baseline-export-[profil-]<datum>.enc.json; ohne bleibt es der Klartext-Export. Zu kurzes Passwort: Error (code weak_password).
   parse(textOderObjekt)                          -> {ok, fehler?, info:{version, exportedAt, source, app, counts, total, hatDateien}, data, warnungen}
                                                     Verschlüsselte Datei: {ok:false, encrypted:true, fehler, info:{version, exportedAt, app, iterations}}  (parse ist synchron und entschlüsselt nie)
   parseAsync(textOderObjekt, {passwort})         -> Promise<wie parse>   entschlüsselt zuerst; bei Erfolg zusätzlich {entschluesselt:true, text}, sonst
                                                     {ok:false, encrypted:true, code:"need_password"|"bad_password"|"bad_format"|"unsupported"|"no_crypto", fehler}
   importJSON(textOderObjekt, {modus, passwort, onProgress}) -> {ok, modus, geschrieben:{coll:n}, uebersprungen:{coll:n}, ignoriert:[], verworfen:[], dauerMs}
                                                     Verschlüsselte Eingabe ohne/mit falschem Passwort: {ok:false, encrypted:true, code, fehler}, die Datenbank bleibt unberührt.
   isFirstRun()                                   -> Promise<boolean>   (config/ui fehlt und keine Nutzerdaten)
   autoBackup({force}) / status() / listBackups() / restoreBackup(name, {modus, passwort, onProgress})
                                                     Auto-Sicherung verschlüsselt, wenn in BL.secure ein Sicherungs-Passwort liegt (Schlüssel backupPw; Einstellungen -> Sicherheit);
                                                     Dateiname auto-[profil-]<datum>[.enc].json. Nach einer verschlüsselten Sicherung werden ältere Klartext-Sicherungen desselben Profils gelöscht.
   eraseAll({mitBackups, mitSchluesseln})         -> alles löschen inkl. Auto-Sicherungen und API-Schlüssel (Aufrufer lädt danach neu)
   =================================================================== */
(function(){
  "use strict";

  var FORMAT = "baseline-export", VERSION = 1;
  var IGNORIERT = ["config/entitlements"];       /* lokaler Kaufstatus, kommt nie aus einer Datei */
  var CLOUD_CFG = "config/cloud";                /* Cloud-Einrichtung: aus einer Datei nie eingeschaltet übernehmen (siehe importJSON) */
  var VERWORFEN = ["config/aktualisierung"];     /* Trigger-ID der alten Cloud-Aktualisierung */
  /* Collections, die die App selbst anlegt oder aus anderen Daten ableitet: zählen nicht als „Nutzerdaten“ für die Erststart-Erkennung */
  var RAUSCHEN = {config: 1, snapshot: 1, hc_status: 1, pz_status: 1, pz_kalibrierung: 1, pz_roh: 1, pz_tage: 1, pz_naechte: 1, pz_erholung: 1, pz_metriken: 1};
  var AUTO_KEEP = 5, AUTO_DIR = "backups", PREF_AUTO = "bl.autobackup";
  var LS_CACHES = ["bl.config.cache", "tl-cache", "tl-pend"];

  function cap(){ return window.Cap || null; }
  function native(){ var c = cap(); return !!(c && c.isNative); }
  function admin(){ return BL.storeAdmin; }
  function isObject(o){ return o !== null && typeof o === "object" && !Array.isArray(o); }
  function pad(n){ return (n < 10 ? "0" : "") + n; }
  function ymd(d){ d = d || new Date(); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function report(fn, o){ if(typeof fn === "function"){ try{ fn(o); }catch(e){} } }
  function platform(){ var c = cap(); return c && c.platform ? c.platform : "web"; }
  function validId(id, d){ return typeof id === "string" && id !== "" && id.indexOf("/") < 0 && isObject(d); }
  function t(k, p, de){
    var r = k;
    try{ if(BL.t) r = BL.t(k, p); }catch(e){}
    if(r && r !== k) return r;
    r = String(de == null ? k : de);
    if(p) Object.keys(p).forEach(function(x){ r = r.split("{" + x + "}").join(String(p[x])); });
    return r;
  }
  /* Dateiname-Teil des aktiven Profils (leer im Hauptprofil, dort bleiben die alten Namen) */
  function tag(){ try{ return (BL.profiles && BL.profiles.fileTag && BL.profiles.fileTag()) || ""; }catch(e){ return ""; } }
  function crypto_(){ return BL.crypto && BL.crypto.available && BL.crypto.available() ? BL.crypto : null; }
  function validColl(name){ var p = String(name).split("/"); return p.length % 2 === 1 && p.every(function(x){ return x !== ""; }); }
  function scrub(d){   /* Schlüssel gehören nicht in Dateien, auch wenn ein Konfigurationsfeld sie versehentlich enthielte */
    var bad = /(^|[._-])(api[_-]?key|secret|token|authorization)$/i, val = /^sk-[A-Za-z0-9_-]{16,}$/;
    (function walk(o){
      if(!o || typeof o !== "object") return;
      Object.keys(o).forEach(function(k){ if(bad.test(k) || (typeof o[k] === "string" && val.test(o[k]))) delete o[k]; else walk(o[k]); });
    })(d);
    return d;
  }

  /* ---------- Export ---------- */
  async function exportAll(opts){
    opts = opts || {};
    await admin().ready();
    var names = (await admin().listCollections()).slice().sort();
    var skipDocs = opts.alles ? {} : (function(){ var o = {}; IGNORIERT.concat(VERWORFEN).forEach(function(k){ o[k] = 1; }); return o; })();
    var parts = [], counts = {}, first = true, idx = 0, total = names.length;
    var head = JSON.stringify({format: FORMAT, version: VERSION, exportedAt: new Date().toISOString(), source: "baseline-app/" + BL.version, app: {version: BL.version, platform: platform()}});
    parts.push(head.slice(0, -1) + ',"collections":{');
    for(var i = 0; i < names.length; i++){
      var c = names[i];
      idx++;
      report(opts.onProgress, {phase: "lesen", coll: c, collIndex: idx, collCount: total});
      if(!opts.alles && c === "coach_files" && !opts.mitDateien) continue;
      if(!opts.alles && (c === "fo_img" || c === "pf_img") && opts.ohneFotos) continue;
      var docs = await admin().dump(c, {raw: true}), out = {}, n = 0;
      Object.keys(docs).forEach(function(id){
        if(skipDocs[c + "/" + id]) return;
        out[id] = c === "config" ? scrub(JSON.parse(JSON.stringify(docs[id]))) : docs[id];
        n++;
      });
      if(!n) continue;
      parts.push((first ? "" : ",") + JSON.stringify(c) + ":" + JSON.stringify(out));
      first = false; counts[c] = n;
    }
    parts.push("}}");
    var json = parts.join("");
    return {json: json, counts: counts, bytes: new Blob([json]).size};
  }

  async function share(opts){
    opts = opts || {};
    var pw = typeof opts.passwort === "string" && opts.passwort ? opts.passwort : null;
    if(pw && !crypto_()){ var e0 = new Error(t("backup.err.no_crypto", null, "Verschlüsselung ist in dieser Umgebung nicht verfügbar.")); e0.code = "no_crypto"; throw e0; }
    if(pw && !BL.crypto.checkPassword(pw).ok){ var e1 = new Error(t("backup.err.weak_password", null, "Das Passwort ist zu kurz (mindestens 8 Zeichen).")); e1.code = "weak_password"; throw e1; }
    var r = await exportAll(opts), name = ["baseline-export", tag(), ymd()].filter(Boolean).join("-") + (pw ? ".enc.json" : ".json"), json = r.json;
    if(pw){ json = await BL.crypto.encrypt(r.json, pw); r.json = null; }
    var s = await BL.files.saveText({filename: name, data: json, mime: "application/json"});
    if(s.ok) LS.set("bl.lastExport", new Date().toISOString());
    return {ok: !!s.ok, canceled: !!s.canceled, via: s.via, filename: name, counts: r.counts, bytes: pw ? new Blob([json]).size : r.bytes, verschluesselt: !!pw};
  }

  function lastExport(){ return LS.get("bl.lastExport") || null; }

  /* ---------- Prüfen ---------- */
  function fail(msg){ return {ok: false, fehler: msg}; }
  function parse(input){
    var data = input, warn = [];
    if(typeof input === "string"){
      var txt = input.replace(/^﻿/, "");
      if(!txt.trim()) return fail("Die Datei ist leer.");
      try{ data = JSON.parse(txt); }catch(e){ return fail("Die Datei ist kein gültiges JSON."); }
    }
    if(BL.crypto && BL.crypto.isEncrypted(data)){
      var h = BL.crypto.header(data) || {};
      return {ok: false, encrypted: true, code: "need_password", fehler: t("backup.enc.passwort", null, "Diese Sicherung ist mit einem Passwort verschlüsselt. Gib das Passwort ein, um sie zu öffnen."), info: {version: h.version || 1, exportedAt: h.exportedAt || null, app: h.app || null, iterations: h.iterations || null}};
    }
    if(!isObject(data) || data.format !== FORMAT) return fail("Das ist kein Baseline-Export (Formatkennung fehlt).");
    if(typeof data.version !== "number" || data.version < 1) return fail("Die Versionsangabe im Export fehlt oder ist ungültig.");
    if(data.version > VERSION) return fail("Dieser Export stammt aus einer neueren Version von Baseline. Bitte die App aktualisieren.");
    if(!isObject(data.collections)) return fail("Der Export enthält keine Daten (collections fehlt).");
    var counts = {}, total = 0, bad = 0;
    Object.keys(data.collections).forEach(function(c){
      var docs = data.collections[c];
      if(!validColl(c) || !isObject(docs)){ bad++; return; }
      var n = 0;
      Object.keys(docs).forEach(function(id){ if(validId(id, docs[id])) n++; else bad++; });
      if(n){ counts[c] = n; total += n; }
    });
    if(bad) warn.push(bad + " Einträge haben ein ungültiges Format und werden übersprungen.");
    if(!total) return fail("Der Export enthält keine Dokumente.");
    var info = {version: data.version, exportedAt: data.exportedAt || null, source: data.source || null, app: data.app || null, counts: counts, total: total, hatDateien: !!counts.coach_files};
    return {ok: true, info: info, data: data, warnungen: warn};
  }

  /** entschlüsselt, falls nötig -> {ok:true, text, encrypted} | {ok:false, encrypted:true, code, fehler, info?} */
  async function unwrap(input, passwort){
    if(!BL.crypto || !BL.crypto.isEncrypted(input)) return {ok: true, text: input, encrypted: false};
    var h = BL.crypto.header(input) || {}, info = {version: h.version || 1, exportedAt: h.exportedAt || null, app: h.app || null, iterations: h.iterations || null};
    if(!BL.crypto.available()) return {ok: false, encrypted: true, code: "no_crypto", fehler: t("backup.err.no_crypto", null, "Verschlüsselung ist in dieser Umgebung nicht verfügbar."), info: info};
    if(!passwort) return {ok: false, encrypted: true, code: "need_password", fehler: t("backup.enc.passwort", null, "Diese Sicherung ist mit einem Passwort verschlüsselt. Gib das Passwort ein, um sie zu öffnen."), info: info};
    try{ return {ok: true, text: await BL.crypto.decrypt(input, passwort), encrypted: true}; }
    catch(e){ return {ok: false, encrypted: true, code: (e && e.code) || "error", fehler: (e && e.message) || String(e), info: info}; }
  }
  async function parseAsync(input, opts){
    var u = await unwrap(input, opts && opts.passwort);
    if(!u.ok) return u;
    var p = parse(u.text);
    if(p.ok && u.encrypted){ p.entschluesselt = true; p.text = u.text; }
    return p;
  }

  /* ---------- Import ---------- */
  function cleanCaches(alsoOpen){
    LS_CACHES.forEach(function(k){ LS.del(k); });
    if(alsoOpen) LS.del("tl-open");
  }

  /** schreibt bereits geprüfte Collections; plan = [[coll, {id:daten}], ...] */
  async function writePlan(plan, onProgress, phase){
    var gesamt = plan.reduce(function(s, x){ return s + Object.keys(x[1]).length; }, 0), fertig = 0, geschrieben = {};
    for(var i = 0; i < plan.length; i++){
      var coll = plan[i][0], docs = plan[i][1], base = fertig;
      report(onProgress, {phase: phase || "schreiben", coll: coll, collIndex: i + 1, collCount: plan.length, done: 0, total: Object.keys(docs).length, gesamtDone: fertig, gesamtTotal: gesamt});
      var w = await admin().bulkSet(coll, docs, {onProgress: function(d, t){ report(onProgress, {phase: phase || "schreiben", coll: coll, collIndex: i + 1, collCount: plan.length, done: d, total: t, gesamtDone: base + d, gesamtTotal: gesamt}); }});
      fertig += Object.keys(docs).length; geschrieben[coll] = typeof w === "number" ? w : Object.keys(docs).length;   /* Artifact: übersprungene (zu große) Dokumente zählen nicht mit */
    }
    return geschrieben;
  }

  async function hasUserData(){
    var names = await admin().listCollections();
    for(var i = 0; i < names.length; i++){
      var n = await admin().count(names[i]);
      if(n > 0 && names[i] === "config" && await foundersOnly(n)) continue;
      if(n > 0) return true;
    }
    return false;
  }
  /* 2.30.0: der beim Erststart vorinstallierte Plan „Founders Training“ (core/44-founders.js) allein ist kein Nutzerbestand */
  async function foundersOnly(n){
    if(n !== 1) return false;
    try{ var p = await (await BL.store()).doc("config/plan").get(); var m = p.exists ? (p.data() || {}).meta : null; return !!(m && m.vorlage === "founders"); }catch(e){ return false; }
  }

  async function importJSON(input, opts){
    opts = opts || {};
    var modus = opts.modus === "zusammenfuehren" ? "zusammenfuehren" : "ersetzen", t0 = Date.now();
    var u = await unwrap(input, opts.passwort);   /* verschlüsselt und kein/falsches Passwort: Abbruch, bevor irgendetwas geschrieben wird */
    if(!u.ok) return u;
    input = u.text;
    var p = parse(input);
    if(!p.ok) return p;
    await admin().ready();

    /* Plan: gültige Dokumente, ohne ignorierte/verworfene; config zuletzt, damit ein Abbruch den Erststart-Bildschirm wieder auslöst */
    var src = p.data.collections, names = Object.keys(src).filter(function(c){ return validColl(c) && isObject(src[c]); });
    names.sort(function(a, b){ return (a === "config") - (b === "config") || (a < b ? -1 : a > b ? 1 : 0); });
    var plan = [], uebersprungen = {}, ignoriert = [], verworfen = [];
    var keepCloud = null, hatCloud = false;
    if(modus === "ersetzen"){
      try{ var lc = await (await BL.store()).doc(CLOUD_CFG).get(); if(lc.exists){ keepCloud = lc.data(); hatCloud = !!(keepCloud && keepCloud.enabled); } }catch(e){}
    }
    names.forEach(function(c){
      var docs = {}, n = 0, skipped = 0;
      Object.keys(src[c]).forEach(function(id){
        var key = c + "/" + id;
        if(!validId(id, src[c][id])){ skipped++; return; }
        if(IGNORIERT.indexOf(key) >= 0){ ignoriert.push(key); return; }
        if(VERWORFEN.indexOf(key) >= 0){ verworfen.push(key); return; }
        if(key === CLOUD_CFG){
          /* Cloud-Einrichtung gehört zum Gerät (Tokens liegen im sicheren Speicher und kommen nie aus einer Datei): beim Zusammenführen bleibt die lokale erhalten,
             beim Ersetzen kommt sie ausgeschaltet und ohne Einwilligung an – der Nutzer richtet sie auf diesem Gerät neu ein */
          if(modus === "zusammenfuehren" || hatCloud){ ignoriert.push(key); return; }   /* Ersetzen: eine eingerichtete lokale Cloud bleibt erhalten (2.44.1: sonst endete der Sync nach jedem Ersetzen still) */
          var cd = JSON.parse(JSON.stringify(src[c][id]));
          if(isObject(cd)){ cd.enabled = false; delete cd.consent; }
          docs[id] = cd; n++; return;
        }
        docs[id] = src[c][id]; n++;
      });
      if(skipped) uebersprungen[c] = skipped;
      if(n) plan.push([c, docs]);
    });

    if(!plan.length) return fail("Der Export enthält keine importierbaren Dokumente.");

    /* Sicherheitskopie des Bestands, falls beim Ersetzen etwas schiefgeht */
    var safety = null, keepEnt = null;
    if(modus === "ersetzen"){
      if(BL.storeBackend() === "artifact" && await hasUserData()){   /* clearAll löscht Dokument für Dokument; bricht der Tab ab, gibt es sonst keine Datei zum Zurückspielen (leere Datenbank: nichts zu verlieren) */
        var le = lastExport();
        if(!le || Date.now() - Date.parse(le) > 15 * 60e3) return fail("In dieser Ansicht gibt es keine lokale Sicherheitskopie. Erstelle zuerst einen Export („Export erstellen“ in Mehr → Sicherung & Import) und starte das Ersetzen danach innerhalb von 15 Minuten.");
      }
      var db = await BL.store();
      var ent = await db.doc("config/entitlements").get();
      if(ent.exists) keepEnt = ent.data();
      if(await hasUserData()){
        report(opts.onProgress, {phase: "sichern", coll: "", collIndex: 0, collCount: 0, done: 0, total: 0, gesamtDone: 0, gesamtTotal: 0});
        safety = (await exportAll({alles: true})).json;
        if(native()){
          try{   /* die Kopie auf der Platte nur verschlüsselt ablegen, wenn ein Sicherungs-Passwort hinterlegt ist (im Speicher bleibt sie für das Zurückspielen im Klartext) */
            var spw = await BL.secure.get(BL.secure.KEYS.backupPw), out = safety;
            if(spw && crypto_()) out = await BL.crypto.encrypt(safety, spw);
            await BL.files.writeText(AUTO_DIR + "/vor-import.json", out, "Data");
          }catch(e){}
        }
      }
    }

    var geschrieben;
    try{
      if(modus === "ersetzen"){
        await admin().clearAll();
        if(keepEnt) await admin().bulkSet("config", {entitlements: keepEnt});
        if(hatCloud) await admin().bulkSet("config", {cloud: keepCloud});
      }
      geschrieben = await writePlan(plan, opts.onProgress, "schreiben");
    }catch(e){
      var msg = (e && (e.message || e.code)) || "Unbekannter Fehler";
      var zurueck = false;
      if(safety){
        try{
          var old = parse(safety);
          await admin().clearAll();
          await writePlan(Object.keys(old.data.collections).map(function(c){ return [c, old.data.collections[c]]; }), null, "zurueck");
          zurueck = true;
        }catch(e2){}
      }
      cleanCaches(false);
      try{ await BL.config.load(); }catch(e3){}
      return {ok: false, fehler: "Import abgebrochen: " + msg + (zurueck ? " Der vorherige Stand wurde wiederhergestellt." : ""), zurueckgesetzt: zurueck};
    }
    if(safety && native()) BL.files.removeFile(AUTO_DIR + "/vor-import.json", "Data");

    cleanCaches(modus === "ersetzen");
    try{ await BL.config.load(); }catch(e){}
    var res = {ok: true, modus: modus, geschrieben: geschrieben, uebersprungen: uebersprungen, ignoriert: ignoriert, verworfen: verworfen, dauerMs: Date.now() - t0};
    BL.emit("data:imported", res);
    try{ if(BL.snapshot && BL.snapshot.build) await BL.snapshot.build(); }catch(e){ console.warn("Übersicht nach Import nicht aktualisiert", e); }
    res.dauerMs = Date.now() - t0;
    return res;
  }

  /* ---------- Erststart ---------- */
  async function isFirstRun(){
    try{
      await admin().ready();
      var db = await BL.store();
      if((await db.doc("config/ui").get()).exists) return false;
      var names = await admin().listCollections();
      for(var i = 0; i < names.length; i++){ if(!RAUSCHEN[names[i]] && await admin().count(names[i]) > 0) return false; }
      return true;
    }catch(e){ return false; }
  }

  /** stellt sicher, dass config/ui existiert (danach gilt der Erststart als abgeschlossen; Ereignis "firstrun:done") */
  async function markStarted(){
    var db = await BL.store();
    if(!(await db.doc("config/ui").get()).exists) await BL.config.reset();
    BL.firstRun = false;
    BL.emit("firstrun:done");
  }

  /* ---------- Auto-Backup (nur in der App) ---------- */
  async function prefGet(){
    try{
      if(native()){ var r = await cap().Preferences.get({key: PREF_AUTO}); return r && r.value ? JSON.parse(r.value) : null; }
    }catch(e){}
    return LS.getJSON(PREF_AUTO, null);
  }
  async function prefSet(o){
    var s = JSON.stringify(o);
    try{ if(native()){ await cap().Preferences.set({key: PREF_AUTO, value: s}); return; } }catch(e){}
    LS.set(PREF_AUTO, s);
  }
  async function listBackups(){
    var l = await BL.files.listDir(AUTO_DIR, "Data");
    return l.filter(function(f){ return /\.json$/.test(f.name); }).map(function(f){ f.verschluesselt = /\.enc\.json$/.test(f.name) || undefined; return f; }).sort(function(a, b){ return a.name < b.name ? 1 : -1; });
  }
  /** Dateiname-Muster der Auto-Sicherungen des aktiven Profils: auto-[profil-]<datum>[.enc].json */
  function autoRx(){ var g = tag().replace(/[^A-Za-z0-9-]/g, ""); return new RegExp("^auto-" + (g ? g + "-" : "") + "(\\d{4}-\\d{2}-\\d{2})(\\.enc)?\\.json$"); }
  async function status(){
    var pw = null; try{ pw = await BL.secure.get(BL.secure.KEYS.backupPw); }catch(e){}
    return {nativ: native(), letztes: await prefGet(), dateien: native() ? await listBackups() : [], aufbewahrt: AUTO_KEEP, passwortGesetzt: !!pw};
  }
  async function autoBackup(opts){
    opts = opts || {};
    if(!native()) return {ok: false, grund: "web"};
    var today = ymd(), st = await prefGet();
    if(!opts.force && st && st.ok && st.datum === today) return {ok: true, uebersprungen: true, status: st};
    try{
      if(!(await hasUserData())) return {ok: false, grund: "leer"};
      var pw = await BL.secure.get(BL.secure.KEYS.backupPw), enc = !!pw;
      if(enc && !crypto_()) throw new Error(t("backup.err.no_crypto", null, "Verschlüsselung ist in dieser Umgebung nicht verfügbar."));   /* nie stillschweigend im Klartext sichern, wenn ein Passwort gesetzt ist */
      var r = await exportAll({ohneFotos: true}), rx = autoRx(), name = ["auto", tag(), today].filter(Boolean).join("-") + (enc ? ".enc.json" : ".json");
      var json = enc ? await BL.crypto.encrypt(r.json, pw) : r.json;
      await BL.files.writeText(AUTO_DIR + "/" + name, json, "Data");
      var alle = (await listBackups()).filter(function(f){ return rx.test(f.name); });
      /* zu einem Datum nur eine Variante; nach einer verschlüsselten Sicherung verschwinden die älteren Klartext-Kopien desselben Profils */
      for(var j = 0; j < alle.length; j++){
        var m = rx.exec(alle[j].name), gleichesDatum = m[1] === today && alle[j].name !== name, klartext = !m[2];
        if(gleichesDatum || (enc && klartext)) await BL.files.removeFile(AUTO_DIR + "/" + alle[j].name, "Data");
      }
      alle = (await listBackups()).filter(function(f){ return rx.test(f.name); });
      for(var i = AUTO_KEEP; i < alle.length; i++) await BL.files.removeFile(AUTO_DIR + "/" + alle[i].name, "Data");
      st = {ok: true, datum: today, t: Date.now(), datei: name, bytes: enc ? new Blob([json]).size : r.bytes, ohneFotos: true, verschluesselt: enc};
    }catch(e){
      st = {ok: false, datum: today, t: Date.now(), fehler: String((e && e.message) || e)};
    }
    await prefSet(st);
    return {ok: !!st.ok, status: st};
  }
  async function restoreBackup(name, opts){
    opts = opts || {};
    if(!/^[A-Za-z0-9._-]+\.json$/.test(String(name || ""))) return {ok: false, fehler: "Ungültiger Dateiname"};
    var text;
    try{ text = await BL.files.readText(AUTO_DIR + "/" + name, "Data"); }catch(e){ return {ok: false, fehler: "Sicherung nicht lesbar"}; }
    var pw = opts.passwort || null;
    if(!pw && BL.crypto && BL.crypto.isEncrypted(text)){ try{ pw = await BL.secure.get(BL.secure.KEYS.backupPw); }catch(e){} }   /* zuerst das hinterlegte Sicherungs-Passwort versuchen */
    return importJSON(text, {modus: opts.modus || "ersetzen", passwort: pw, onProgress: opts.onProgress});
  }

  /* ---------- alles löschen ---------- */
  async function eraseAll(opts){
    opts = opts || {};
    await admin().clearAll();
    cleanCaches(true);
    LS.del("bl.lastExport"); LS.del("bl.handoff.ok"); LS.del(PREF_AUTO);
    /* API-Schlüssel liegen nicht im Store, gehören aber zu „alles löschen“ (Standard; mitSchluesseln:false lässt sie stehen). */
    if(opts.mitSchluesseln !== false && BL.secure && BL.secure.KEYS && BL.secure.del){
      for(var sk in BL.secure.KEYS){ try{ await BL.secure.del(BL.secure.KEYS[sk]); }catch(e){} }   /* auch App-PIN-Hash und Sicherungs-Passwort */
      try{ if(BL.lock && BL.lock.reset) BL.lock.reset(); }catch(e){}   /* Sperre ohne PIN würde sonst ohne Weg zum Entsperren stehen bleiben */
    }
    if(native()){
      try{ await cap().Preferences.remove({key: PREF_AUTO}); }catch(e){}
      if(opts.mitBackups !== false){ var l = await BL.files.listDir(AUTO_DIR, "Data"); for(var i = 0; i < l.length; i++) await BL.files.removeFile(AUTO_DIR + "/" + l[i].name, "Data"); }
    }
    BL.emit("data:erased");
    return {ok: true};
  }

  BL.backup = {
    FORMAT: FORMAT, VERSION: VERSION,
    exportAll: exportAll, share: share, lastExport: lastExport,
    parse: parse, parseAsync: parseAsync, importJSON: importJSON,
    isFirstRun: isFirstRun, markStarted: markStarted,
    autoBackup: autoBackup, status: status, listBackups: listBackups, restoreBackup: restoreBackup,
    eraseAll: eraseAll
  };
})();
