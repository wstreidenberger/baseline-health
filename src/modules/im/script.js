/* Import-Screen (PLAN.md 6.3): Erststart (Sicherung einlesen oder leer starten, danach die Einrichtung #einrichtung, core/94-onboarding.js) und Datenverwaltung (Import, Export, Auto-Backup).
   Logik in BL.backup (core/90-backup.js), Dateiauswahl in BL.files (core/95-files.js). */
(function(){
  "use strict";
  var $ = function(id){ return document.getElementById(id); };
  var STAGES = ["s-wahl", "s-passwort", "s-vorschau", "s-lauf", "s-fertig"];
  /* Texte: der deutsche Text ist der Schlüssel (src/i18n/parts/im.<lang>.json), die Verschlüsselungstexte haben Schlüssel im Namensraum backup.* (parts/backup.*.json).
     BL.t liefert bei fehlender Übersetzung den Schlüssel, dann gilt der deutsche Text (de); Platzhalter {name}. */
  function T(k, p, de){
    var r = k;
    try{ if(BL.t) r = BL.t(k, p); }catch(e){}
    if(r && r !== k) return r;
    r = String(de == null ? k : de);
    if(p) Object.keys(p).forEach(function(x){ r = r.split("{" + x + "}").join(String(p[x])); });
    return r;
  }
  /* Bereichsnamen der Sammlungen; erst beim ersten Aufruf gebaut, damit die Sprachdateien geladen sind */
  var LABEL_MAP = null;
  function labels(){
    return LABEL_MAP || (LABEL_MAP = {
      config: T("Einstellungen und Pläne"), snapshot: T("Übersicht (Zusammenfassung)"), sessions: T("Trainingseinheiten"), feedback: T("Trainingsanalysen"),
      beispieltag: T("Beispieltage Ernährung"), lebensmittel: T("Lebensmittel"), einkaeufe: T("Einkäufe"), vorschlaege: T("Ernährungsvorschläge"), ernaehrung_log: T("Ernährungstage"),
      marker: T("Eigene Blutmarker"), werte: T("Blutwerte"), befunde: T("Befunde"), ziele: T("Ziele"), ziele_log: T("Ziel-Fortschritt"),
      rm_tasks: T("Roadmap-Aufgaben"), rm_comments: T("Roadmap-Kommentare"), sp_items: T("Supplements und Medikamente"), sp_kaeufe: T("Supplement-Käufe"),
      hc_tage: T("Gesundheitswerte je Tag"), hc_schlaf: T("Schlafnächte"), hc_blutdruck: T("Blutdruckmessungen"), hc_status: T("Abrufstatus"), hc_dateien: T("Importierte Dateien"),
      pz_roh: T("Pulsdaten der Nächte"), pz_tage: T("Pulszonen je Tag"), pz_naechte: T("Schlafphasen (berechnet)"), pz_erholung: T("Erholung"), pz_metriken: T("Nachtwerte"),
      pz_kontext: T("Körper-Notizen"), pz_dosis: T("Dosis-Einträge"), pz_status: T("Berechnungsstatus"), pz_kalibrierung: T("Kalibrierung"),
      fo_img: T("Fotos"), fo_meta: T("Foto-Daten"), coach_chats: T("Coach-Gespräche"), coach_files: T("Hochgeladene Dateien des Coachs"),
      coach_vorschlaege: T("Coach-Vorschläge"), coach_meldungen: T("Gemeldete Coach-Antworten"), importe: T("Importprotokolle")
    });
  }
  /* Meldungen aus core/90-backup.js und core/95-files.js (deutscher Text, ohne Schlüssel): hier für die Anzeige übersetzt */
  var CORE_MSG = null;
  function coreMsg(x){
    if(x == null) return x;
    x = String(x);
    if(!CORE_MSG) CORE_MSG = {};
    if(!Object.keys(CORE_MSG).length) [
      T("Die Datei ist leer."), T("Die Datei ist kein gültiges JSON."), T("Das ist kein Baseline-Export (Formatkennung fehlt)."), T("Die Versionsangabe im Export fehlt oder ist ungültig."),
      T("Dieser Export stammt aus einer neueren Version von Baseline. Bitte die App aktualisieren."), T("Der Export enthält keine Daten (collections fehlt)."), T("Der Export enthält keine Dokumente."),
      T("Der Export enthält keine importierbaren Dokumente."), T("In dieser Ansicht gibt es keine lokale Sicherheitskopie. Erstelle zuerst einen Export („Export erstellen“ in Mehr → Sicherung & Import) und starte das Ersetzen danach innerhalb von 15 Minuten."),
      T("Ungültiger Dateiname"), T("Sicherung nicht lesbar"), T("Datei nicht lesbar"), T("Zugriff verweigert. Erlaube ihn in den Android-Einstellungen unter Apps, Baseline, Berechtigungen.")
    ].forEach(function(v, i){ CORE_MSG[i] = v; });
    var SRC = ["Die Datei ist leer.", "Die Datei ist kein gültiges JSON.", "Das ist kein Baseline-Export (Formatkennung fehlt).", "Die Versionsangabe im Export fehlt oder ist ungültig.",
      "Dieser Export stammt aus einer neueren Version von Baseline. Bitte die App aktualisieren.", "Der Export enthält keine Daten (collections fehlt).", "Der Export enthält keine Dokumente.",
      "Der Export enthält keine importierbaren Dokumente.", "In dieser Ansicht gibt es keine lokale Sicherheitskopie. Erstelle zuerst einen Export („Export erstellen“ in Mehr → Sicherung & Import) und starte das Ersetzen danach innerhalb von 15 Minuten.",
      "Ungültiger Dateiname", "Sicherung nicht lesbar", "Datei nicht lesbar", "Zugriff verweigert. Erlaube ihn in den Android-Einstellungen unter Apps, Baseline, Berechtigungen."];
    var i = SRC.indexOf(x); if(i >= 0) return CORE_MSG[i];
    var m = /^(\d+) Einträge haben ein ungültiges Format und werden übersprungen\.$/.exec(x);
    if(m) return T("{nf} Einträge haben ein ungültiges Format und werden übersprungen.", {nf: fmtN(m[1]), n: Number(m[1])});
    m = /^Import abgebrochen: ([\s\S]*?)( Der vorherige Stand wurde wiederhergestellt\.)?$/.exec(x);
    if(m) return T("Import abgebrochen: {grund}", {grund: coreMsg(m[1])}) + (m[2] ? " " + T("Der vorherige Stand wurde wiederhergestellt.") : "");
    return x;
  }
  var S = {stage: "s-wahl", busy: false, parsed: null, firstRun: false, encText: null, encName: ""};

  function msg(t, kind){ var m = $("msg"); m.textContent = t || ""; m.className = "msg" + (kind ? " " + kind : ""); m.hidden = !t; }
  function go(id){ S.stage = id; STAGES.forEach(function(s){ $(s).hidden = s !== id; }); try{ window.scrollTo(0, 0); }catch(e){} }
  function el(tag, cls, text){ var e = document.createElement(tag); if(cls) e.className = cls; if(text != null) e.textContent = text; return e; }
  /* Zahlen und Datum in der Sprache der App (BL.i18n.locale()) */
  function fmtN(n){ return BL.i18n && BL.i18n.num ? BL.i18n.num(n, {d: 0}) : Number(n).toLocaleString("de-DE"); }
  function fmtDec(n, d){ return BL.i18n && BL.i18n.num ? BL.i18n.num(n, {d: d}) : Number(n).toFixed(d).replace(".", ","); }
  function fmtBytes(b){ return b >= 1048576 ? fmtDec(b / 1048576, 1) + " MB" : fmtN(Math.max(1, Math.round(b / 1024))) + " KB"; }
  function fmtDate(v){
    var d = new Date(v); if(isNaN(d)) return T("unbekannt");
    return BL.i18n && BL.i18n.date ? BL.i18n.date(d, "datetime") : d.toLocaleString("de-DE", {day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit"});
  }
  function label(c){
    var L = labels();
    if(L[c]) return L[c];
    var i = c.indexOf("/");   /* Unter-Sammlung, z. B. coach_chats/<id>/msgs: Nachrichten des Gesprächs */
    return i > 0 && L[c.slice(0, i)] ? T("{name} (Verlauf)", {name: L[c.slice(0, i)]}) : c;
  }
  function hasLabel(c){ return !!labels()[c]; }
  function sourceText(s){
    if(!s) return T("frühere Version");
    var m = /^baseline-app\/(.+)$/.exec(s); if(m) return T("Baseline {version}", {version: m[1]});
    if(s === "test-fixture") return T("Testdaten");
    return T("frühere Version");
  }
  function finish(){ try{ location.hash = "#uebersicht"; }catch(e){} location.reload(); }
  /* Erststart beendet (Import oder leer): Einrichtung anlegen (bei Import mit abgeleiteten Schritten), Erststart abschließen, mit #einrichtung neu laden (Plan D.5) */
  async function toSetup(quelle){
    try{ if(BL.onboarding) await BL.onboarding.start({quelle: quelle}); }catch(e){ console.error("Einrichtung:", e); }
    await BL.backup.markStarted();
    try{ location.hash = "#einrichtung"; }catch(e){}
    location.reload();
  }

  /* ---------- Einstieg ---------- */
  function enter(){
    if(S.busy || S.stage === "s-lauf" || S.stage === "s-fertig") return;
    S.parsed = null; S.encText = null;
    S.firstRun = !!BL.firstRun;
    msg("");
    $("c-leer").hidden = !S.firstRun;
    $("c-export").hidden = S.firstRun;
    $("c-pwauto").hidden = true; S.restoreName = null;
    $("l-pw").hidden = !(BL.crypto && BL.crypto.available && BL.crypto.available());
    go("s-wahl");
    if(!S.firstRun) refreshAuto();
  }

  /* ---------- Datei wählen und prüfen ---------- */
  $("btn-datei").onclick = async function(){
    if(S.busy) return;
    msg("");
    var files;
    try{ files = await BL.files.pickFiles({types: ["application/json", "text/plain"], as: "text"}); }
    catch(e){ msg(coreMsg(e && e.message) || T("Die Datei konnte nicht geöffnet werden."), "bad"); return; }
    if(!files.length) return;
    $("btn-datei").disabled = true; msg(T("Datei wird geprüft …"));
    await new Promise(function(r){ setTimeout(r, 20); });
    var p = BL.backup.parse(files[0].text);
    $("btn-datei").disabled = false;
    if(p.encrypted){   /* verschlüsselte Sicherung: Passwort abfragen, Text nur im Speicher halten */
      S.encText = files[0].text; S.encName = files[0].name;
      files[0].text = null;
      msg("");
      askPassword(p);
      return;
    }
    files[0].text = null;
    if(!p.ok){ msg(coreMsg(p.fehler), "bad"); return; }
    msg("");
    S.parsed = p;
    renderPreview(p, files[0].name);
  };

  /* ---------- verschlüsselte Datei: Passwort ---------- */
  function askPassword(p){
    var i = (p && p.info) || {}, meta = T("backup.enc.passwort", null, "Diese Sicherung ist mit einem Passwort verschlüsselt. Gib das Passwort ein, um sie zu öffnen.");
    if(i.exportedAt) meta += " " + T("backup.imp.erstellt", {datum: fmtDate(i.exportedAt)}, "Erstellt am {datum}.");
    $("pw-meta").textContent = meta;
    $("pwi-in").value = "";
    go("s-passwort");
    try{ $("pwi-in").focus(); }catch(e){}
  }
  async function openEncrypted(){
    if(S.busy || !S.encText) return;
    var pw = $("pwi-in").value;
    if(!pw){ msg(T("backup.err.empty_password", null, "Bitte ein Passwort eingeben."), "warn"); return; }
    S.busy = true; $("pwi-ok").disabled = true; msg(T("backup.imp.entschluesselt", null, "Datei wird entschlüsselt …"));
    var r;
    try{ r = await BL.backup.parseAsync(S.encText, {passwort: pw}); }
    catch(e){ r = {ok: false, fehler: (e && e.message) || String(e)}; }
    S.busy = false; $("pwi-ok").disabled = false;
    if(!r.ok){
      msg(coreMsg(r.fehler) || T("backup.err.bad_password", null, "Das Passwort ist falsch oder die Datei wurde verändert."), r.code === "bad_password" ? "bad" : "bad");
      $("pwi-in").value = ""; try{ $("pwi-in").focus(); }catch(e){}
      return;
    }
    $("pwi-in").value = ""; S.encText = null;
    msg("");
    S.parsed = r;
    renderPreview(r, S.encName);
  }
  $("pwi-ok").onclick = openEncrypted;
  $("pwi-in").onkeydown = function(ev){ if(ev.key === "Enter"){ ev.preventDefault(); openEncrypted(); } };
  $("pwi-abbruch").onclick = function(){ S.encText = null; $("pwi-in").value = ""; msg(""); go("s-wahl"); };

  function renderPreview(p, name){
    var info = p.info, rows = $("v-rows");
    rows.textContent = "";
    Object.keys(info.counts).sort(function(a, b){ return info.counts[b] - info.counts[a]; }).forEach(function(c){
      var tr = el("tr"), td = el("td", null, label(c));
      if(hasLabel(c)) td.appendChild(el("span", "tag", c));
      tr.appendChild(td); tr.appendChild(el("td", "n", fmtN(info.counts[c])));
      rows.appendChild(tr);
    });
    $("v-total").textContent = fmtN(info.total);
    $("v-titel").textContent = name || T("Inhalt der Datei");
    $("v-meta").textContent = T("Erstellt am {datum} · Quelle: {quelle} · Format {version}", {datum: info.exportedAt ? fmtDate(info.exportedAt) : T("unbekannt"), quelle: sourceText(info.source), version: info.version});
    var w = (p.warnungen || []).map(coreMsg);
    if(info.counts["config"] && p.data.collections.config && (p.data.collections.config.aktualisierung || p.data.collections.config.entitlements)) w.push(T("Kaufstatus und die frühere Cloud-Aktualisierung werden nicht übernommen."));
    $("v-warn").textContent = w.join(" "); $("v-warn").hidden = !w.length;
    $("c-modus").hidden = S.firstRun;
    $("opt-bestaetigt").checked = false;
    var radios = document.querySelectorAll("input[name=modus]");
    for(var i = 0; i < radios.length; i++) radios[i].checked = radios[i].value === "zusammenfuehren";
    if(BL.storeBackend() === "artifact" && !S.firstRun){   /* Datenbank ohne lokale Sicherheitskopie: Ersetzen verlangt vorher einen Export (90-backup.js) */
      var sm = document.querySelector("input[name=modus][value=ersetzen]").parentNode.querySelector("small");
      if(sm && sm.getAttribute("data-art") !== "1"){ sm.textContent += " " + T("Braucht vorher einen Export („Export erstellen“, Mehr → Sicherung & Import)."); sm.setAttribute("data-art", "1"); }
    }
    syncModus();
    go("s-vorschau");
  }

  function modus(){
    if(S.firstRun) return "ersetzen";
    var r = document.querySelector("input[name=modus]:checked");
    return r ? r.value : "zusammenfuehren";
  }
  function syncModus(){ $("l-bestaetigt").hidden = S.firstRun || modus() !== "ersetzen"; }
  Array.prototype.forEach.call(document.querySelectorAll("input[name=modus]"), function(r){ r.onchange = syncModus; });

  $("btn-zurueck").onclick = function(){ S.parsed = null; msg(""); go("s-wahl"); };

  /* ---------- Import ---------- */
  function progress(o){
    var pct = o.gesamtTotal ? Math.min(100, Math.round(o.gesamtDone / o.gesamtTotal * 100)) : 0;
    $("l-fill").style.width = pct + "%"; $("l-bar").setAttribute("aria-valuenow", String(pct));
    if(o.phase === "sichern"){ $("l-text").textContent = T("Vorhandene Daten werden vorsichtshalber gesichert …"); return; }
    if(o.phase === "zurueck"){ $("l-text").textContent = T("Vorheriger Stand wird wiederhergestellt …"); return; }
    $("l-text").textContent = T("Bereich {i} von {n}: {name} ({done} von {total})", {i: fmtN(o.collIndex), n: fmtN(o.collCount), name: label(o.coll), done: fmtN(o.done), total: fmtN(o.total)});
  }

  $("btn-import").onclick = async function(){
    if(S.busy || !S.parsed) return;
    var m = modus();
    if(m === "ersetzen" && !S.firstRun && !$("opt-bestaetigt").checked){ msg(T("Bitte bestätige zuerst, dass alle vorhandenen Daten gelöscht werden."), "warn"); return; }
    msg("");
    S.busy = true;
    $("l-titel").textContent = m === "ersetzen" ? T("Daten werden ersetzt") : T("Daten werden zusammengeführt");
    progress({phase: "schreiben", collIndex: 0, collCount: 0, coll: "", done: 0, total: 0, gesamtDone: 0, gesamtTotal: 0});
    go("s-lauf");
    var r;
    try{ r = await BL.backup.importJSON(S.parsed.data, {modus: m, onProgress: progress}); }
    catch(e){ r = {ok: false, fehler: T("Import fehlgeschlagen: {grund}", {grund: coreMsg((e && e.message) || e)})}; }
    S.busy = false; S.parsed = null;
    if(!r.ok){ renderFail(r.fehler); return; }
    renderDone(r);
  };

  var SICHERHEITSKOPIE_FEHLT = "In dieser Ansicht gibt es keine lokale Sicherheitskopie. Erstelle zuerst einen Export („Export erstellen“ in Mehr → Sicherung & Import) und starte das Ersetzen danach innerhalb von 15 Minuten.";
  function renderFail(text){
    $("f-eyebrow").textContent = T("Fehler");
    $("f-titel").textContent = T("Import nicht abgeschlossen");
    $("f-text").textContent = coreMsg(text) || T("Unbekannter Fehler.");
    $("f-liste").textContent = "";
    var brauchtExport = String(text).indexOf(SICHERHEITSKOPIE_FEHLT) >= 0;   /* Ersetzen im Artifact ohne frischen Export: der Knopf führt direkt zu „Export erstellen“ (gleiche Seite) */
    $("btn-weiter").textContent = brauchtExport ? T("Export erstellen") : T("Zurück");
    $("btn-weiter").onclick = function(){
      S.stage = "s-wahl"; enter();
      if(brauchtExport && !$("c-export").hidden){ var b = $("btn-export"); try{ b.scrollIntoView({block: "center"}); b.focus(); }catch(e){} }
    };
    go("s-fertig");
  }

  function renderDone(r){
    var colls = Object.keys(r.geschrieben), total = colls.reduce(function(s, c){ return s + r.geschrieben[c]; }, 0);
    $("f-eyebrow").textContent = T("Fertig");
    $("f-titel").textContent = T("Import abgeschlossen");
    var dp = {nf: fmtN(total), n: total, mf: fmtN(colls.length), m: colls.length, s: fmtDec((r.dauerMs || 0) / 1000, 1)};
    $("f-text").textContent = r.modus === "ersetzen" ? T("{nf} Einträge in {mf} Bereichen übernommen ({s} s).", dp) : T("{nf} Einträge in {mf} Bereichen zusammengeführt ({s} s).", dp);
    var list = $("f-liste"); list.textContent = "";
    colls.sort(function(a, b){ return r.geschrieben[b] - r.geschrieben[a]; }).forEach(function(c){
      var it = el("div", "item"); it.appendChild(el("span", null, label(c))); it.appendChild(el("b", null, fmtN(r.geschrieben[c]))); list.appendChild(it);
    });
    var notes = [];
    if(r.ignoriert && r.ignoriert.length) notes.push(T("Der Kaufstatus aus der Datei wurde nicht übernommen."));
    if(r.verworfen && r.verworfen.length) notes.push(T("Die frühere Cloud-Aktualisierung wird nicht mehr verwendet und wurde verworfen."));
    var skipped = Object.keys(r.uebersprungen || {}).reduce(function(s, c){ return s + r.uebersprungen[c]; }, 0);
    if(skipped) notes.push(T("{nf} Einträge mit ungültigem Format wurden übersprungen.", {nf: fmtN(skipped), n: skipped}));
    if(notes.length) msg(notes.join(" "), "warn");
    $("btn-weiter").textContent = S.firstRun ? T("Weiter") : T("Zur Übersicht");
    $("btn-weiter").onclick = function(){ if(S.firstRun) toSetup("import").catch(function(e){ msg(T("Die App konnte nicht eingerichtet werden: {grund}", {grund: coreMsg((e && e.message) || e)}), "bad"); }); else finish(); };
    go("s-fertig");
  }

  /* ---------- Leer starten ---------- */
  $("btn-leer").onclick = async function(){
    if(S.busy) return;
    S.busy = true; $("btn-leer").disabled = true;
    try{ await toSetup("erststart"); }
    catch(e){ msg(T("Die App konnte nicht eingerichtet werden: {grund}", {grund: coreMsg((e && e.message) || e)}), "bad"); S.busy = false; $("btn-leer").disabled = false; }
  };

  /* ---------- Export ---------- */
  $("opt-pw").onchange = function(){ $("pw-box").hidden = !$("opt-pw").checked; if($("opt-pw").checked) try{ $("pw-in").focus(); }catch(e){} };
  /* 1.9 (B4): Einstellungen → Daten & Sicherung führt nur noch hierher; die Premium-Schranke „export“ (bis 1.8 dort) gilt jetzt hier */
  $("btn-export").onclick = function(){
    if(S.busy) return;
    if(BL.premium && BL.premium.gate) BL.premium.gate("export", doExport); else doExport();
  };
  async function doExport(){
    if(S.busy) return;
    var pw = null;
    if($("opt-pw").checked){
      pw = $("pw-in").value;
      var chk = BL.crypto ? BL.crypto.checkPassword(pw) : {ok: pw.length >= 8};
      if(!chk.ok){ msg(T("backup.err.weak_password", null, "Das Passwort ist zu kurz (mindestens 8 Zeichen)."), "warn"); $("pw-in").focus(); return; }
      if(pw !== $("pw-in2").value){ msg(T("backup.exp.ungleich", null, "Die beiden Passwörter stimmen nicht überein."), "warn"); $("pw-in2").focus(); return; }
    }
    S.busy = true; $("btn-export").disabled = true; msg(T("Export wird erstellt …"));
    var info = $("export-info"); info.hidden = true;
    try{
      var r = await BL.backup.share({mitDateien: $("opt-dateien").checked, passwort: pw || undefined});
      if(r.canceled){ msg(T("Export abgebrochen."), "warn"); }
      else {
        msg("");
        var n = Object.keys(r.counts).reduce(function(s, c){ return s + r.counts[c]; }, 0);
        var ip = {datei: r.filename, nf: fmtN(n), n: n, mf: fmtN(Object.keys(r.counts).length), m: Object.keys(r.counts).length, groesse: fmtBytes(r.bytes)};
        info.textContent = (r.via === "download" ? T("{datei}: {nf} Einträge in {mf} Bereichen, {groesse}. Die Datei liegt in deinen Downloads.", ip) : T("{datei}: {nf} Einträge in {mf} Bereichen, {groesse}.", ip)) + (r.verschluesselt ? " " + T("backup.exp.verschluesselt", null, "Verschlüsselt mit deinem Passwort.") : "");
        info.hidden = false;
        $("pw-in").value = ""; $("pw-in2").value = "";
      }
    }catch(e){ msg(T("Export fehlgeschlagen: {grund}", {grund: (e && e.message) || e}), "bad"); }
    S.busy = false; $("btn-export").disabled = false;
  }

  /* ---------- Automatische Sicherung (nur in der App) ---------- */
  async function refreshAuto(){
    var card = $("c-auto");
    if(!BL.files.isNative()){ card.hidden = true; return; }
    card.hidden = false;
    var st;
    try{ st = await BL.backup.status(); }catch(e){ return; }
    var l = st.letztes, t = $("auto-text");
    var kopf = T("Baseline sichert einmal am Tag eine Kopie ohne Fotos im App-Speicher (die letzten {nf} bleiben). Beim Deinstallieren der App gehen diese Kopien verloren. Für ein echtes Backup nutze den Export.", {nf: fmtN(st.aufbewahrt), n: st.aufbewahrt});
    if(st.passwortGesetzt) kopf += " " + T("backup.auto.verschluesselt", null, "Die Sicherungen sind mit deinem Sicherungs-Passwort verschlüsselt (Einstellungen, Sicherheit).");
    t.textContent = kopf + " " + (l ? (l.ok ? T("Letzte Sicherung: {datum} ({groesse}).", {datum: fmtDate(l.t), groesse: fmtBytes(l.bytes)}) : T("Letzter Versuch fehlgeschlagen: {grund}.", {grund: coreMsg(l.fehler) || T("unbekannter Fehler")})) : T("Noch keine Sicherung vorhanden."));
    var list = $("auto-list"); list.textContent = "";
    st.dateien.forEach(function(f){
      var it = el("div", "item"), left = el("span", null, f.name), small = el("small", null, fmtBytes(f.size) + (f.mtime ? " · " + fmtDate(f.mtime) : ""));
      var b = el("button", "btn sm danger", T("Wiederherstellen")); b.type = "button";
      b.onclick = async function(){
        if(S.busy) return;
        if(!b.classList.contains("arm")){ b.classList.add("arm"); b.textContent = T("Wirklich ersetzen?"); setTimeout(function(){ b.classList.remove("arm"); b.textContent = T("Wiederherstellen"); }, 5000); return; }
        runRestore(f.name, null);
      };
      var w = el("div"); w.appendChild(left); w.appendChild(small);
      it.appendChild(w); it.appendChild(b); list.appendChild(it);
    });
  }
  /* Sicherung einspielen; ist sie verschlüsselt und das hinterlegte Passwort passt nicht, wird nach dem Passwort gefragt */
  async function runRestore(name, passwort){
    S.busy = true; $("l-titel").textContent = T("Sicherung wird eingespielt"); go("s-lauf");
    var r = await BL.backup.restoreBackup(name, {modus: "ersetzen", onProgress: progress, passwort: passwort || undefined});
    S.busy = false;
    if(r.ok){ renderDone(r); return; }
    if(r.encrypted && (r.code === "need_password" || r.code === "bad_password")){
      S.restoreName = name;
      go("s-wahl");
      $("pwauto-name").textContent = name + (r.code === "bad_password" && passwort ? " – " + (coreMsg(r.fehler) || "") : "");
      $("pwauto-in").value = ""; $("c-pwauto").hidden = false;
      try{ $("pwauto-in").focus(); }catch(e){}
      return;
    }
    renderFail(r.fehler);
  }
  $("pwauto-ok").onclick = function(){
    var pw = $("pwauto-in").value;
    if(!pw || S.busy || !S.restoreName) return;
    var n = S.restoreName; $("c-pwauto").hidden = true;
    runRestore(n, pw);
  };
  $("pwauto-abbruch").onclick = function(){ S.restoreName = null; $("pwauto-in").value = ""; $("c-pwauto").hidden = true; };
  $("btn-auto").onclick = async function(){
    $("btn-auto").disabled = true;
    var r = await BL.backup.autoBackup({force: true});
    $("btn-auto").disabled = false;
    msg(r.ok ? T("Sicherung erstellt.") : (r.grund === "leer" ? T("Es gibt noch keine Daten zum Sichern.") : T("Sicherung fehlgeschlagen: {grund}", {grund: (r.status && r.status.fehler) || r.grund || T("unbekannt")})), r.ok ? "ok" : "warn");
    refreshAuto();
  };

  BL.on("view", function(t){ if(t === "import") enter(); });
  enter();
})();
