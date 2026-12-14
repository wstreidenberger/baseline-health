/* ===================================================================
   BL.handoff – Übergabe an eine Claude-Sitzung (Standardweg, wenn in der App keine eigene KI eingerichtet ist)
   Zwei Wege, beide ohne Schlüssel in der App:
     - verbunden (Baseline Cloud angemeldet): Claude öffnet mit einer kurzen Frage und liest die Daten selbst über die Werkzeuge; die App stößt nur einen Sync an
     - nicht verbunden: die App kopiert Frage und Zusammenfassung der Daten (BL.cloud.exportForAI) in die Zwischenablage und öffnet Claude NUR mit der Frage und einem Hinweis.
       Die Daten stehen nie im Link, nur in der Zwischenablage. Beim ersten Mal erklärt ein Blatt, was wohin geht (Merker bl.handoff.ok).
   Import (Kassenbon, Blutbefund, Etiketten, Trainingsplan) ohne eigene KI geht NUR über die Cloud-Verbindung: Claude liest das Dokument und legt die Daten per propose_import
   als Vorschlag an; ohne Verbindung zeigt importOrCoach ein Blatt „Claude mit Baseline verbinden“. Im Artifact-Ziel gibt es nichts davon (available() false, mode() "none").
   Schnittstelle (BL.handoff):
     available()                      true im App-Build (nicht Artifact), wenn BL.cloud.exportForAI da ist
     mode()                           Promise<"key"|"connector"|"clipboard"|"none">
     connected()                      Cloud eingeschaltet und angemeldet
     prepare()                        Promise<{markdown, koerper, sections}> (Zwischenspeicher 2 Minuten)
     ready() / accepted()             Zwischenspeicher frisch / Erstblatt bestätigt
     buildPrompt(frage, md) / shortPrompt(frage) / urlFor(prompt, frage)
     run({mode:"claude"|"share", frage, root})  Promise<{ok, mode, url?, sheet?, copied?}>. Der Aufruf bis zum Öffnen läuft ohne await, solange der Zwischenspeicher frisch ist (Tippgeste).
     goConnector(frage) / importLaunch(kind) / importOrCoach(kind, fn, root) / connectSheet(root, kind) / importPrompt(kind)
   Ein Link zu Claude entsteht nur über BL.cloud.links.claudeNew (core/92-cloud.js).
   =================================================================== */
(function(){
  "use strict";
  var ART = BL.target === "artifact", OK_KEY = "bl.handoff.ok", TTL = 120000;
  var cache = null, inflight = null, dirty = true;

  function T(k, p){ try{ return BL.t(k, p); }catch(e){ return k; } }
  function esc(s){ return BL.ui && BL.ui.esc ? BL.ui.esc(s) : String(s == null ? "" : s); }
  function available(){ return !ART && !!(BL.cloud && BL.cloud.exportForAI); }
  function accepted(){ return BL.LS.get(OK_KEY) === "1"; }
  function invalidate(){ dirty = true; }

  /** Zusammenfassung der Daten erzeugen (Körperwerte nur, wenn der Körperdaten-Schalter der KI-Einwilligung an ist) */
  function prepare(){
    if(!available()) return Promise.reject(new Error("na"));
    if(inflight) return inflight;
    var stamp = dirty;
    inflight = BL.cloud.exportForAI({koerper: true}).then(function(ex){
      cache = {markdown: ex.markdown, koerper: !!ex.koerperdaten, sections: ex.sections || [], t: Date.now()};
      if(stamp) dirty = false;
      inflight = null;
      return cache;
    }, function(e){ inflight = null; throw e; });
    return inflight;
  }
  function ready(){ return !!(cache && !dirty && Date.now() - cache.t < TTL); }

  function preamble(){
    return T("Ich nutze die Gesundheits-App Baseline. Unten steht eine Zusammenfassung meiner selbst erfassten Daten; es sind keine ärztlichen Befunde. Bitte antworte als Wellness- und Informationsquelle: keine Diagnosen, keine Dosierungsempfehlungen für Medikamente.") +
      " " + (BL.i18n && BL.i18n.coachLine ? BL.i18n.coachLine() : "");
  }
  function question(q){
    q = String(q == null ? "" : q).trim();
    return q || T("Schau dir meine Daten an und sag mir, was dir auffällt und worauf ich in den nächsten zwei Wochen achten sollte.");
  }
  function buildPrompt(frage, markdown){
    return preamble() + "\n\n" + T("Meine Frage: {frage}", {frage: question(frage)}) + "\n\n---\n\n" + String(markdown || "");
  }
  function shortPrompt(frage){
    return preamble() + "\n\n" + T("Meine Frage: {frage}", {frage: question(frage)}) + "\n\n" +
      T("hand.short");
  }
  /* Der Link trägt immer nur Präambel, Frage und Hinweis (shortPrompt), nie die Zusammenfassung; prompt bleibt wegen der Signatur, wird nicht verwendet */
  function urlFor(prompt, frage){
    return BL.cloud.links.claudeNew(shortPrompt(frage));
  }

  /* ---------- Zustand der Cloud-Verbindung ---------- */
  function cloudState(){ try{ return BL.cloud && BL.cloud.available() ? BL.cloud.state() : null; }catch(e){ return null; } }
  function connected(){ var s = cloudState(); return !!(s && s.enabled && s.loggedIn); }
  /** "key": eigene KI in der App eingerichtet; "connector": Cloud angemeldet; "clipboard": Übergabe per Zwischenablage; "none": Artifact-Ziel */
  async function mode(){
    if(ART) return "none";
    var s = await BL.ai.status();
    if(s.configured) return "key";
    return connected() ? "connector" : "clipboard";
  }
  function openLink(url){ try{ (BL.files.openApp || BL.files.openUrl)(url).catch(function(){}); }catch(e){} }   /* Android: Claude-App übernimmt den Link, wenn installiert */
  function syncSoon(){ var s = cloudState(); if(s && !s.syncing) BL.cloud.sync({reason: "chat"}).catch(function(){}); }

  /** Verbunden: Claude mit kurzer Frage öffnen, die Daten liest Claude selbst; nebenbei Stand aktualisieren */
  /* Ob die Claude-App den vorbefüllten Text aus dem Link übernimmt, ist nicht garantiert: der kurze Auftrag liegt deshalb zusätzlich in der Zwischenablage (keine Gesundheitsdaten) */
  function backup(p){ try{ BL.files.copyText(p).catch(function(){}); }catch(e){} }
  function goConnector(frage){
    var p = T("cloud.hand.prompt.daten") + " " + question(frage), url = BL.cloud.links.claudeNew(p);
    backup(p);
    openLink(url);
    try{ BL.ui.toast(T("Kopiert. Falls der Text in Claude fehlt: lang drücken, „Einfügen“, dann „Senden“."), {kind: "ok", ms: 6000}); }catch(e){}
    syncSoon();
    return {ok: true, mode: "connector", url: url};
  }

  /** Synchroner Kern innerhalb der Tippgeste. mode "claude" | "share" */
  function go(md, frage, c){
    var prompt = buildPrompt(frage, c.markdown), r = {ok: true, mode: md, len: prompt.length};
    if(md === "share"){ BL.files.shareText({title: "Baseline", text: prompt}).catch(function(){}); return r; }
    /* nicht awaiten: das Fenster muss in derselben Tippgeste aufgehen */
    BL.files.copyText(prompt).then(function(ok){
      r.copied = ok;
      try{
        if(ok) BL.ui.toast(T("hand.toast.kopiert"), {kind: "ok", ms: 6000});
        else BL.ui.toast(T("hand.toast.fehler"), {kind: "bad", ms: 6000});
      }catch(e){}
    }, function(){ r.copied = false; });
    r.url = urlFor(prompt, frage);
    openLink(r.url);
    return r;
  }

  /** Einmaliges Infoblatt vor der ersten Übergabe per Zwischenablage */
  function infoSheet(root, c, doGo){
    var sec = (c.sections || []).map(function(s){ return "<li>" + esc(s) + "</li>"; }).join("");
    var body = c.koerper
      ? T("hand.info.koerper.ja")
      : T("hand.info.koerper.nein");
    var html = "<p>" + esc(T("hand.info.text")) + "</p>" +
      "<p><b>" + esc(T("hand.info.enthalten")) + "</b></p>" + (sec ? "<ul>" + sec + "</ul>" : "") +
      "<p>" + esc(body) + "</p>" +
      '<p class="note">' + esc(T("hand.info.regeln")) + "</p>" +
      '<div class="btns"><button class="btn primary" type="button" data-handoff="go">' + esc(T("hand.info.weiter")) + '</button><button class="btn ghost" type="button" data-handoff="cancel">' + esc(T("hand.info.abbrechen")) + "</button></div>";
    return BL.ui.sheet(root, {title: T("hand.info.titel"), html: html, bind: function(b, h){
      b.addEventListener("click", function(e){
        var t = e.target.closest && e.target.closest("[data-handoff]"); if(!t) return;
        if(t.getAttribute("data-handoff") === "cancel"){ h.close(); return; }
        BL.LS.set(OK_KEY, "1"); h.close(); doGo();
      });
    }});
  }

  /** run({mode, frage, root}): verbunden -> goConnector (kein Blatt, keine Zwischenablage); sonst Zwischenablage; beim ersten Mal erst das Infoblatt */
  async function run(o){
    o = o || {};
    var md = o.mode === "share" ? "share" : "claude";
    if(!available()) return {ok: false, reason: "na"};
    if(md !== "share" && connected()) return goConnector(o.frage);
    if(!accepted()){
      var c0 = ready() ? cache : await prepare();
      var root = o.root || (BL.nav && BL.nav.root ? BL.nav.root("co") : null);
      if(!root) return {ok: false, reason: "root"};
      infoSheet(root, c0, function(){ go(md, o.frage, ready() ? cache : c0); });
      return {ok: true, sheet: true};
    }
    var c = ready() ? cache : await prepare();
    return go(md, o.frage, c);
  }

  /* ---------- Import über die Claude-Sitzung (nur mit Cloud-Verbindung) ---------- */
  function was(kind){
    switch(kind){
      case "werte": return T("meinen Blutbefund");
      case "sp_items": return T("das Etikett eines Supplements oder Medikaments");
      case "lebensmittel": return T("ein Nährwert-Etikett");
      case "einkaeufe": return T("meinen Kassenbon");
      case "trainingsplan": return T("meinen Trainingsplan");
      case "hc_blutdruck": return T("meine Blutdruckliste");
      case "pf_produkte": return T("pfimp.was");
      default: return T("mein Dokument");
    }
  }
  function importPrompt(kind){ return T("cloud.hand.prompt.import", {was: was(kind), kind: kind}); }
  function importLaunch(kind){
    if(ART || !BL.importer || BL.importer.kinds.indexOf(kind) < 0) return {ok: false, reason: "na"};
    if(!connected()) return {ok: false, reason: "connector"};
    var p = importPrompt(kind), url = BL.cloud.links.claudeNew(p);
    backup(p);
    openLink(url);
    syncSoon();
    try{ BL.ui.toast(T("cloud.hand.import.toast"), {ms: 7000}); }catch(e){}
    return {ok: true, mode: "connector", url: url};
  }
  /** Mit eigener KI (oder im Artifact): fn läuft wie bisher. Sonst Claude-Sitzung öffnen oder erklären, wie man sie verbindet. */
  async function importOrCoach(kind, fn, root){
    var m = await mode();
    if(m === "key" || m === "none"){ if(typeof fn === "function") fn(); return {ok: true, mode: m}; }
    var r = importLaunch(kind);
    if(!r.ok && r.reason === "connector") connectSheet(root, kind);
    return r;
  }
  function connectSheet(root, kind){
    root = root || (BL.nav && BL.nav.root ? BL.nav.root("co") : null);
    if(!root) return null;
    var cs = cloudState();
    var html = "<p>" + esc(T("cloud.hand.import.text")) + "</p>" +
      (cs ? '<div class="btns"><button class="btn primary" type="button" data-handoff="connect">' + esc(T("cloud.hand.connect.free")) + "</button></div>"
          : '<p class="dim">' + esc(T("In diesem Build ist kein Cloud-Server hinterlegt. Alternativ: eigenen API-Schlüssel unter Einstellungen, KI & Cloud, Erweitert eintragen.")) + "</p>");
    return BL.ui.sheet(root, {title: T("cloud.hand.import.title"), html: html, bind: function(b, h){
      b.addEventListener("click", function(e){
        var t = e.target.closest && e.target.closest('[data-handoff="connect"]'); if(!t) return;
        h.close(); BL.nav.go("cloud");
      });
    }});
  }

  /* ---------- Ernährung „+“: Einkauf oder Bon einlesen ----------
     Ein Eintrag im „+“ von Ernährung; die Quelle wählt man im zweiten Blatt (Slot ernaehrung:einkauf:quellen: KI-Sitzung, Bon-PDF aus 47-receipt.js).
     Ohne weitere Quelle (Artifact, Web ohne Bon-Import) öffnet der Eintrag den Coach-Weg direkt. Er liegt im Kern, nicht in er/script.js: Module starten erst beim ersten Öffnen,
     die Suche (63-search.js) soll die Aktion „Einkauf oder Bon einlesen“ aber von Anfang an finden. */
  function einkaufCoach(root){
    var toCoach = function(){ BL.nav.go("coach", {prompt: T("Lies bitte meinen Einkauf bzw. Kassenbon in meine Einkäufe ein. Ich schicke dir gleich das Foto.")}); };
    if(BL.handoff && BL.handoff.importOrCoach) BL.handoff.importOrCoach("einkaeufe", toCoach, root); else toCoach();
  }
  function einkaufQuellen(root){
    return BL.ui.ext.list("ernaehrung:einkauf:quellen").filter(function(e){ try{ return typeof e.when === "function" ? e.when({root: root}) !== false : true; }catch(x){ return false; } });
  }
  function einkaufOeffnen(root){
    root = root || (BL.nav && BL.nav.root ? BL.nav.root("er") : null);
    if(!einkaufQuellen(root).length){ einkaufCoach(root); return; }
    BL.ui.menuSheet(root, {title: T("er.einkauf.quelle"), slot: "ernaehrung:einkauf:quellen", items: [
      {label: T("er.einkauf.coach"), icon: "coach", onTap: function(){ einkaufCoach(root); }}]});
  }
  if(BL.ui && BL.ui.ext) BL.ui.ext.add("ernaehrung:plus", {id: "einkauf", bereich: "health", order: 40, icon: "coach", label: function(){ return T("er.einkauf.label"); }, onTap: function(root){ einkaufOeffnen(root); }});

  BL.handoff = {
    available: available, accepted: accepted, prepare: prepare, ready: ready, buildPrompt: buildPrompt, shortPrompt: shortPrompt, urlFor: urlFor, run: run,
    mode: mode, connected: connected, goConnector: goConnector, importPrompt: importPrompt, importLaunch: importLaunch, importOrCoach: importOrCoach, connectSheet: connectSheet,
    canShare: function(){ return !!(BL.files && BL.files.canShare && BL.files.canShare()); },
    reset: function(){ BL.LS.del(OK_KEY); cache = null; dirty = true; }
  };

  ["snapshot", "consent", "data:imported", "lang", "profil:wechsel"].forEach(function(ev){ BL.on(ev, invalidate); });
})();
