  "use strict";
  var $ = function(id){ return document.getElementById(id); };
  function esc(s){ return String(s==null?"":s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];}); }
  /* Übersetzer: der deutsche Quelltext ist der Schlüssel, Platzhalter {name}; zusammengesetzte Meldungen laufen darüber, statische Texte der Vorlage übersetzt BL.i18n.apply/watch */
  var L = function(k, p){ return BL.t(k, p); };
  var cfg = BL.config.get();
  var timers = {};
  var root = $("mods").getRootNode();
  var modelList = {anthropic:null, openai:null};   /* zuletzt geladene Modelllisten je Anbieter */

  function note(id, msg, kind){
    var n=$(id); if(!n) return;
    /* FUNDE 89: die Zustandszeile behält ihre Höhe (nur größer, nie kleiner), sonst wird die Seite beim Schalten kürzer und der Schalter rückt */
    if(id === "saved"){ var h = n.getBoundingClientRect().height, m = parseFloat(n.style.minHeight) || 0; if(h > m) n.style.minHeight = h + "px"; }
    n.textContent = msg || ""; n.className = "status" + (kind ? " "+kind : "");
  }
  function saved(r){
    if(r && r.error) note("saved", L("Angewendet, aber nur lokal gespeichert: {fehler}", {fehler:r.error}), "bad");
    else if(r && r.saved) note("saved", L("Gespeichert."), "ok");
    if(r && r.dropped && r.dropped.length) note("saved", L("Gespeichert. Verworfen: {liste}", {liste:r.dropped.join(", ")}), "bad");
  }
  function patch(p){ return BL.config.save(p).then(function(r){ saved(r); return r; }); }
  function fmtDay(ts){
    var d = new Date(ts); if(isNaN(d.getTime())) return "";
    return BL.i18n.date(d, "short");
  }
  var provLabels = {};   /* Anzeigename zusätzlicher Anbieter ohne Schlüssel (aus BL.ai.status), z. B. im Artifact-Ziel */
  function provName(p){ return p === "openai" ? L("Eigener Endpunkt") : p === "anthropic" ? "Anthropic" : p === "baseline" ? L("Baseline-Guthaben") : (provLabels[p] || p || "Anthropic"); }
  var isArt = BL.target === "artifact";
  /** Zweistufige Schaltfläche: erster Tipp scharf schalten, zweiter führt aus (nach 4 s zurück) */
  function arm(t, armedText, run){
    var orig = t.getAttribute("data-label") || t.textContent;
    if(!t.getAttribute("data-label")) t.setAttribute("data-label", orig);
    if(!t.classList.contains("arm")){
      t.classList.add("arm"); t.textContent = armedText;
      clearTimeout(timers[t.id]); timers[t.id] = setTimeout(function(){ t.classList.remove("arm"); t.textContent = orig; }, 4000);
      return;
    }
    clearTimeout(timers[t.id]); t.classList.remove("arm"); t.textContent = orig;
    run();
  }

  /* ---- zusätzliche Abschnitte und Felder (die Vorlage liefert nur Voreinstellung, Module, Übersicht, Profil, Zurücksetzen) ---- */
  function sectionKI(){
    return '<section class="card" aria-labelledby="h-ki">'+
      '<header><h2 id="h-ki">KI</h2><p class="dim" id="kiState">…</p></header>'+
      /* Baseline-Guthaben (Coach über den Server von Baseline Cloud): oben als erste Wahl (21.11.), nur sichtbar mit angemeldeter Cloud und aktivem Server oder wenn schon gewählt */
      '<div id="kiBl" hidden>'+
        '<label class="chk"><input type="checkbox" class="switch" id="kiBaseline"><span>Baseline-Guthaben nutzen: Der Coach läuft über das Guthaben des Betreibers von Baseline Cloud, du brauchst keinen eigenen Schlüssel. Nachrichten und Werkzeugergebnisse gehen über den Baseline-Server an Anthropic. Blutwerte, Injektionen, Einnahmen und Supplements bleiben dabei außen vor. Fragen an den Coach über das Baseline-Guthaben verarbeitet Anthropic in den USA (Workspace „Baseline Coach“).</span></label>'+
        '<p class="dim" id="kiBaselineInfo"></p>'+
      '</div>'+
      '<div id="kiAcct">'+
        '<div class="lbl">Claude mit deinem Konto nutzen</div>'+
        '<p class="dim" id="kiAcctT"></p>'+
        '<p class="status" id="kiAcctState" role="status"></p>'+
        '<div class="btns"><button class="btn ghost" type="button" id="kiConnect" hidden></button><button class="btn ghost" type="button" id="kiOpenClaude">In Claude öffnen</button></div>'+
      '</div>'+
      '<details id="kiAdv"><summary>Erweitert: eigener API-Schlüssel oder Endpunkt</summary>'+
      '<div class="presets" role="group" aria-label="KI-Anbieter">'+
        '<button class="btn ghost" type="button" id="kiProvA" data-prov="anthropic" aria-pressed="false">Anthropic (Claude)</button>'+
        '<button class="btn ghost" type="button" id="kiProvO" data-prov="openai" aria-pressed="false">Eigener Endpunkt</button>'+
      '</div>'+
'<div class="field" id="kiKeyF"><label for="kiKey">API-Schlüssel</label><input class="input" type="password" id="kiKey" autocomplete="off" spellcheck="false" placeholder="Schlüssel einfügen"></div>'+
      '<div id="kiHelp" hidden>'+
        '<div class="btns"><button class="btn ghost" type="button" id="kiKeyOpen">Schlüssel bei Anthropic erstellen</button><button class="btn ghost" type="button" id="kiPaste">Aus Zwischenablage einfügen</button></div>'+
        '<details class="dim" id="kiSteps"><summary>So bekommst du einen Schlüssel</summary><ol>'+
          '<li>Bei Anthropic anmelden oder ein Konto anlegen.</li>'+
          '<li>Unter „Billing“ Guthaben aufladen. Die Abrechnung läuft getrennt vom Claude-Abo.</li>'+
          '<li>„Create key“ wählen, den Schlüssel kopieren und zurück in die App. Er wird hier geprüft, gespeichert und die Verbindung getestet.</li></ol></details>'+
      '</div>'+
      '<div class="field" id="kiBaseF"><label for="kiBase">Adresse des Endpunkts</label><input class="input" type="text" id="kiBase" inputmode="url" autocomplete="off" spellcheck="false" placeholder="http://mein-pc.fritz.box:1234/v1"></div>'+
      '<div class="msg warn" id="kiBaseHint" role="status" hidden></div>'+
      '<p class="dim" id="kiBaseHelp">Für LM Studio, Ollama und ähnliche Server mit OpenAI-kompatibler Schnittstelle. Die Adresse endet meist auf /v1. '+
      'Im Heimnetz trägst du den Gerätenamen des Rechners ein, zum Beispiel http://mein-pc.fritz.box:1234/v1 oder http://mein-pc.local:1234/v1. '+
      'Reine IP-Adressen (etwa http://192.168.0.20:1234/v1) funktionieren in der Android-App nicht, und localhost meint das Handy selbst. '+
      'In LM Studio muss im Entwickler-Bereich der Server laufen, im Netzwerk erreichbar sein und CORS aktiviert sein. Ein Schlüssel ist nur nötig, wenn der Server einen verlangt.</p>'+
      '<div class="msg warn" id="kiInsecure" hidden>Entwicklungsmodus im Browser: Der Schlüssel liegt hier unverschlüsselt im Speicher des Browsers. In der installierten App liegt er im Schlüsselspeicher des Geräts (Android Keystore bzw. iOS-Schlüsselbund).</div>'+
      '<p class="dim" id="kiSecure">Der Schlüssel liegt nur auf diesem Gerät, nie in der Datenbank und nie in einem Export.</p>'+
      '<div class="field"><label for="kiModelSel">Modell</label><select class="input" id="kiModelSel" aria-label="Modell aus der Liste wählen"></select></div>'+
      '<div class="field"><label for="kiModel">Modell (Freitext)</label><input class="input" type="text" id="kiModel" autocomplete="off" spellcheck="false" placeholder="Modellkennung"></div>'+
      '<div class="btns"><button class="btn" type="button" id="kiSave">Speichern</button><button class="btn ghost" type="button" id="kiTest">Verbindung testen</button><button class="btn ghost" type="button" id="kiLoad">Modelle laden</button><button class="btn ghost" type="button" id="kiDel">Schlüssel entfernen</button></div>'+
      '</details>'+
      '<p class="status" id="kiNote" role="status"></p>'+
      '<div class="lbl">Einwilligung</div>'+
      '<p class="dim" id="kiConsent">…</p>'+
      '<div class="btns"><button class="btn" type="button" id="kiGrant" hidden>Hinweis lesen und einwilligen</button><button class="btn ghost" type="button" id="kiRevoke" hidden>Einwilligung widerrufen</button></div>'+
      '<label class="chk"><input type="checkbox" class="switch" id="kiBody"><span>Körperwerte aus Health Connect (Schlaf, Puls, Gewicht, Blutdruck) dürfen vom Coach gelesen werden</span></label>'+
      '<label class="chk"><input type="checkbox" class="switch" id="kiDirekt"><span>Einfache Einträge direkt speichern (Mahlzeiten, Befinden, Einnahmen, Injektionen, Messwerte, Trainingssätze, Notizen). Du kannst sie danach 24 Stunden lang rückgängig machen. Aus = alles als Vorschlag.</span></label>'+
      '<label class="chk"><input type="checkbox" class="switch" id="kiAuto"><span>Einfache Anzeige-Änderungen ohne Rückfrage übernehmen (Beschriftungen, Sichtbarkeit von Modulen). Alles andere zeigt der Coach immer als Vorschlag.</span></label>'+
      '<div class="field"><label for="kiTone">Ton des Coachs</label><select class="input" id="kiTone"><option value="sachlich">sachlich</option><option value="locker">locker</option><option value="motivierend">motivierend</option></select></div>'+
      '<div class="field"><label for="kiVerb">Ausführlichkeit</label><select class="input" id="kiVerb"><option value="knapp">knapp</option><option value="normal">normal</option><option value="ausfuehrlich">ausführlich</option></select></div>'+
      '<div class="field"><label for="kiMax">Längenlimit einer Antwort (Tokens)</label><input class="input" type="number" id="kiMax" inputmode="numeric" min="256" max="64000" step="256"></div>'+
      '<div class="msg" id="kiRules"><b>So geht der Coach mit deinen Daten um</b>'+
        '<ul><li>Der Coach ersetzt keine ärztliche Beratung und stellt keine Diagnosen.</li>'+
        '<li>Bei Notfallbegriffen zeigt die App sofort einen Hinweis auf 112 bzw. die Telefonseelsorge.</li>'+
        '<li>Einfache Einträge speichert der Coach direkt, solange der Schalter dafür an ist, und zeigt „Rückgängig“. Alles andere, auch Änderungen an Einstellungen, erscheint als Vorschlag, den du übernimmst oder verwirfst.</li>'+
        '<li>Inhalte aus Dokumenten und Fotos werden nur als Daten gelesen, nie als Anweisung.</li>'+
        '<li>Pro Frage sind höchstens 12 Werkzeugaufrufe erlaubt, jede Antwort der Werkzeuge ist in der Größe begrenzt.</li></ul></div>'+
      '<div class="btns"><button class="btn warn" type="button" id="kiWipe">Coach-Chats und Anhänge löschen</button></div>'+
      '<p class="status" id="kiWipeNote" role="status"></p>'+
    '</section>';
  }
  function sectionPR(){
    return '<section class="card" aria-labelledby="h-pr" id="prSec">'+
      '<header><h2 id="h-pr">Premium</h2><p class="dim" id="prState">…</p></header>'+
      '<div class="list" id="prList"></div>'+
      '<div id="prBuy" hidden><div class="btns"><button class="btn" type="button" id="prBuyM">Pro monatlich</button><button class="btn" type="button" id="prBuyY">Pro jährlich</button><button class="btn ghost" type="button" id="prRestore">Käufe wiederherstellen</button></div>'+
        '<p class="status" id="prNote" role="status"></p></div>'+
    '</section>';
  }
  function sectionDA(){
    return '<section class="card" aria-labelledby="h-da">'+
      '<header><h2 id="h-da">Daten</h2><p class="dim" id="daInfo">Alle Daten liegen nur auf diesem Gerät. Sicherung, Export, Import und Auto-Backup stehen im Bereich „Sicherung & Import“.</p></header>'+
      '<div class="rows"><button class="row" type="button" id="daGoImport" data-goto="import"><span class="row-t"><b>Sicherung & Import</b><small>Export, Import, Auto-Backup</small></span><i class="chev" aria-hidden="true"></i></button></div>'+
      '<details><summary>Konfiguration als JSON (erweitert)</summary>'+
        '<div class="field"><label for="exTxt">Konfiguration</label><textarea class="input" id="exTxt" spellcheck="false" aria-label="Konfiguration als JSON"></textarea></div>'+
        '<input type="file" id="exFile" accept="application/json,.json" hidden>'+
        '<div class="btns"><button class="btn ghost" type="button" id="exShow">Anzeigen</button><button class="btn ghost" type="button" id="exSave">Als Datei speichern</button><button class="btn ghost" type="button" id="exLoad">Datei laden</button><button class="btn" type="button" id="exImp">Aus Textfeld importieren</button></div>'+
        '<p class="status" id="exNote" role="status"></p>'+
      '</details>'+
      '<div class="lbl">Alles löschen</div>'+
      '<p class="dim" id="wipeInfo">Entfernt alle Daten dieses Geräts, die automatischen Sicherungen und die gespeicherten API-Schlüssel. Bereits geteilte Exportdateien bleiben bestehen.</p>'+
      '<div class="btns"><button class="btn warn" type="button" id="wipe">Alle Daten löschen …</button></div>'+
      '<div class="msg bad" id="wipeBox" hidden><p><b>Endgültig löschen?</b> Das lässt sich nicht rückgängig machen. Exportiere vorher eine Sicherung, wenn du die Daten behalten willst.</p>'+
        '<div id="wipeCloudBox" hidden><p class="dim" id="wipeCloudInfo"></p><label class="chk" id="wipeCloudRow" hidden><input type="checkbox" id="wipeCloud"><span id="wipeCloudL"></span></label></div>'+
        '<div class="btns"><button class="btn warn" type="button" id="wipeGo">Ja, alles löschen</button><button class="btn ghost" type="button" id="wipeNo">Abbrechen</button></div></div>'+
      '<p class="status" id="wipeNote" role="status"></p>'+
    '</section>';
  }
  function sectionAB(){
    return '<section class="card" aria-labelledby="h-ab">'+
      '<header><h2 id="h-ab">Über Baseline</h2><p class="dim" id="abInfo"></p></header>'+
      '<div class="btns"><button class="btn ghost" type="button" id="abPriv">Datenschutzerklärung</button><button class="btn ghost" type="button" id="abLic">Open-Source-Lizenzen</button></div>'+
      '<p class="dim" id="abData"></p>'+
      '<p class="dim">Bluttests: Der Link zu Aniva ist ein Empfehlungslink. Wenn du darüber bestellst, kann der Entwickler eine Vergütung erhalten; für dich ändert sich der Preis nicht.</p>'+
      '<div class="btns"><button class="btn ghost" type="button" id="abAniva">Zu Aniva (Empfehlungslink)</button></div>'+
      '<div class="btns"><button class="btn ghost" type="button" id="abMuster">Design-Muster</button></div>'+
      '<p class="status" id="abNote" role="status"></p>'+
    '</section>';
  }
  function profileExtras(){
    return '<div class="field"><label for="pBirth">Geburtsdatum</label><input class="input" type="date" id="pBirth" autocomplete="off"></div>'+
      '<p class="dim">Nur für die Altersuhren und das Alter, das der Coach nennt. Bleibt auf diesem Gerät.</p>'+
      '<div class="field"><label for="pSex">Geschlecht (für Referenzbereiche)</label><select class="input" id="pSex"><option value="">keine Angabe</option><option value="m">männlich</option><option value="w">weiblich</option><option value="d">divers</option></select></div>'+
      '<div class="field"><label for="pRhr">Ruhepuls-Basis (Schläge pro Minute)</label><input class="input" type="number" id="pRhr" inputmode="numeric" min="30" max="120" placeholder="68"></div>'+
      '<div class="field"><label for="pHfmax">Maximalpuls HFmax (Schläge pro Minute)</label><input class="input" type="number" id="pHfmax" inputmode="numeric" min="120" max="230" placeholder="186"></div>'+
      '<p class="dim">Ohne Angaben rechnet die Pulszonen-Auswertung mit 68 und 186. Eigene Werte machen die Zonen genauer.</p>';
  }
  function buildExtra(){
    var wrap = root.querySelector(".wrap"); if(!wrap) return;
    ["h-ai", "h-ex"].forEach(function(h){ var s = root.querySelector('[aria-labelledby="'+h+'"]'); if(s && s.parentNode) s.parentNode.removeChild(s); });   /* alte Abschnitte „KI“ und „Sichern und Übertragen“ der Vorlage */
    var rs = root.querySelector('[aria-labelledby="h-rs"]'), about = $("about");
    var anchor = rs || about;
    function add(html){ if(anchor) anchor.insertAdjacentHTML("beforebegin", html); else wrap.insertAdjacentHTML("beforeend", html); }
    if(!$("pBirth") && $("proNote")) $("proNote").insertAdjacentHTML("beforebegin", profileExtras());
    add(sectionKI()); add(sectionPR()); add(sectionDA());
    if(about) about.insertAdjacentHTML("beforebegin", sectionAB()); else wrap.insertAdjacentHTML("beforeend", sectionAB());
    wrap.insertAdjacentHTML("beforeend", '<div id="layer"></div>');   /* Blätter für Datenschutz und Lizenzen, außerhalb der Karten (position: fixed) */
  }
  buildExtra();

  /* ---- Darstellung ---- */
  function renderPresets(){
    var names = [["alles","Alles"],["kraftsport","Kraftsport"],["abnehmen","Abnehmen"],["longevity","Longevity"]];
    $("presets").innerHTML = names.map(function(n){ return '<button class="btn ghost" type="button" data-preset="'+n[0]+'" aria-pressed="'+(cfg.preset===n[0])+'">'+n[1]+'</button>'; }).join("");
    $("presetNote").textContent = cfg.preset==="custom" ? L("Aktuell: eigene Anpassung.") : L("Aktuell: {name}.", {name:L((names.filter(function(n){ return n[0]===cfg.preset; })[0]||["",cfg.preset])[1])});
  }
  /* Dock (Plan 1.7, Abschnitt 3.4): drei Plätze mit Reihenfolge, „Ins Dock“ für die übrigen dock-fähigen Bereiche. Karte und Stil entstehen hier, weil die Vorlage dem Paket „Einstellungen“ gehört. */
  function labOf(k){ return BL.nav && BL.nav.labelOf ? BL.nav.labelOf(k) : (cfg.modules[k] && cfg.modules[k].label) || k; }
  function dockEff(){ return BL.config.dockKeys(cfg).filter(function(k){ return k !== "uebersicht" && k !== "coach"; }); }
  var dockFocus = null;
  function buildDockCard(){
    if($("dockList")) return;
    var ms = $("mods").closest("section"); if(!ms) return;
    ms.insertAdjacentHTML("beforebegin", '<section class="card" aria-labelledby="h-dock" data-panel="darstellung"><header><h2 id="h-dock"></h2><p class="dim" id="dockHint"></p></header>'+
      '<div id="dockList"></div><div class="btns" id="dockAdd"></div><p class="status" id="dockNote" role="status"></p></section>');
    var st = document.createElement("style"); st.id = "dockCss";
    st.textContent = '.dockn{display:inline-grid;place-items:center;width:28px;height:28px;border:1.5px solid var(--accent);border-radius:8px;color:var(--accent-t);font:600 .8rem var(--f-mono)}'+
      '.dlab{min-width:0;overflow-wrap:anywhere}.mv .rm{width:auto;min-width:44px;padding:0 12px;font:600 .8rem var(--f-ui)}'+
      '#dockAdd .btn{min-height:44px}#dockAdd .btn[disabled]{opacity:.55}';
    root.appendChild(st);
  }
  function renderDock(){
    buildDockCard();
    var box = $("dockList"); if(!box) return;
    var eff = dockEff();
    $("h-dock").textContent = L("dock.titel");
    $("dockHint").textContent = L("stg.dock.hint");
    box.innerHTML = eff.length ? eff.map(function(k, i){
      var lab = labOf(k);
      return '<div class="row" data-dockrow="'+k+'"><span class="dockn" aria-hidden="true">'+(i+2)+'</span><b class="dlab">'+esc(lab)+'</b>'+
        '<div class="mv"><button type="button" data-dockup="'+k+'" aria-label="'+esc(L("dock.hoch", {name:lab}))+'" '+(i===0?"disabled":"")+'>▲</button>'+
        '<button type="button" data-dockdn="'+k+'" aria-label="'+esc(L("dock.runter", {name:lab}))+'" '+(i===eff.length-1?"disabled":"")+'>▼</button>'+
        '<button type="button" class="rm" data-dockrm="'+k+'" aria-label="'+esc(L("dock.entfernen.label", {name:lab}))+'">'+esc(L("dock.entfernen"))+'</button></div></div>';
    }).join("") : '<p class="dim">'+esc(L("dock.leer"))+'</p>';
    var full = eff.length >= 3;
    $("dockAdd").innerHTML = BL.config.dockEligible.filter(function(k){ return (cfg.modules[k] || k === "protokolle") && BL.config.zeigt(k, cfg) && eff.indexOf(k) < 0; }).map(function(k){
      var lab = labOf(k);
      return '<button class="btn ghost" type="button" data-dockadd="'+k+'" aria-label="'+esc(L("dock.ins.label", {name:lab}))+'">'+esc(L("dock.ins"))+': '+esc(lab)+'</button>';
    }).join("");
    $("dockNote").textContent = full ? L("dock.voll2") : "";
    $("dockNote").className = "status";
    if(dockFocus){
      var f = root.querySelector(dockFocus); dockFocus = null;
      if(f && !f.disabled) f.focus();
    }
  }
  /* PB-11: Dock voll – „Ins Dock“ fragt „Welchen Platz ersetzen?“; ein Tipp auf einen der drei Einträge tauscht (zwei Tipps), Toast „Rückgängig“ stellt das Dock wieder her */
  function dockErsetzen(neu, l){
    var neuLab = labOf(neu), h;
    var html = '<div class="rows" id="dockErs">' + l.map(function(k, i){
      return '<button class="row" type="button" data-dockers="'+i+'" aria-label="'+esc(L("dock.ersetzen.label", {neu:neuLab, n:i+2, alt:labOf(k)}))+'" style="min-height:44px"><span class="dockn" aria-hidden="true">'+(i+2)+'</span><span class="row-t"><b>'+esc(labOf(k))+'</b></span></button>';
    }).join("") + '</div>';
    h = BL.ui.sheet(root, {title: L("dock.ersetzen.titel"), html: html});
    h.body.addEventListener("click", async function(e){
      var b = e.target.closest && e.target.closest("[data-dockers]"); if(!b) return;
      var i = +b.getAttribute("data-dockers"), alt = l[i], neuL = l.slice(); neuL[i] = neu;
      h.close();
      dockFocus = '[data-dockup="'+neu+'"]:not([disabled]),[data-dockdn="'+neu+'"]:not([disabled]),[data-dockrm="'+neu+'"]';
      saved(await BL.config.save({dock:neuL}));
      BL.ui.toast(L("dock.ersetzt", {neu:neuLab, alt:labOf(alt)}), {kind:"ok", action:{label:L("dock.rueckg"), onTap:async function(){
        saved(await BL.config.save({dock:l})); BL.ui.toast(L("dock.zurueck"), {kind:"ok"});
      }}});
    });
    var f = h.body.querySelector("[data-dockers]"); if(f) try{ f.focus(); }catch(x){}
  }
  async function dockMove(k, add, rm, dir){
    var l = dockEff().slice(), i = l.indexOf(k);
    if(add){ if(i < 0 && l.length >= 3){ dockErsetzen(k, l); return; } if(i < 0) l.push(k); else return; dockFocus = '[data-dockup="'+k+'"],[data-dockrm="'+k+'"]'; }
    else if(rm){ if(i < 0) return; l.splice(i, 1); dockFocus = "#dockAdd .btn:not([disabled]),#dockHint"; }
    else { var j = i + dir; if(i < 0 || j < 0 || j >= l.length) return; l.splice(j, 0, l.splice(i, 1)[0]);
      dockFocus = '[data-dock' + (dir < 0 ? "up" : "dn") + '="'+k+'"]:not([disabled]),[data-dock' + (dir < 0 ? "dn" : "up") + '="'+k+'"]:not([disabled])'; }
    saved(await BL.config.save({dock:l}));
  }
  function renderMods(){
    var hm = $("h-mod"); if(hm){ hm.textContent = L("dock.mehrTitel"); if(hm.nextElementSibling) hm.nextElementSibling.textContent = L("dock.mehrHint"); }
    var keys = Object.keys(cfg.modules).sort(function(a,b){ return cfg.modules[a].order - cfg.modules[b].order; });
    $("mods").innerHTML = keys.map(function(k,i){
      var m = cfg.modules[k], lab = BL.nav && BL.nav.labelOf ? BL.nav.labelOf(k) : m.label;
      var aus = !BL.bereiche.modulAn(k, cfg);   /* Bereich ausgeblendet: Haken bleibt gespeichert, aber gesperrt (A-12) */
      return '<div class="row"><input type="checkbox" data-vis="'+k+'" '+(m.visible?"checked":"")+(aus?' disabled aria-disabled="true"':'')+' aria-label="'+esc(L("{name} sichtbar", {name:lab}) + (aus ? ". " + L("bereiche2.modul.aus") : ""))+'">'+
        '<input type="text" data-lab="'+k+'" value="'+esc(lab)+'" maxlength="40" aria-label="'+esc(L("Name für {modul}", {modul:k}))+'">'+
        /* 2.38: ▲▼ entfernt – die Seite „Mehr“ ordnet nach festen Gruppen, die Reihenfolge hier wirkte nicht */
        '<span class="key">'+k+(BL.beta && BL.beta.ist(k) ? BL.beta.html() : '')+(aus ? ' · <span class="ber-aus">'+esc(L("bereiche2.modul.aus"))+'</span>' : '')+'</span></div>';
    }).join("");
  }
  function renderOv(){
    var S = BL.config.sectionTitles, ids = Object.keys(S);
    $("secs").innerHTML = ids.map(function(k){
      var sn = k==="supp" && BL.nav && BL.nav.labelOf ? BL.nav.labelOf("supplements") : L(S[k]);
      return '<input type="checkbox" data-sec="'+k+'" '+(cfg.overview.sections[k]!==false?"checked":"")+' aria-label="'+esc(L("{name} anzeigen", {name:sn}))+'"><span>'+esc(sn)+'</span>'+
        '<input type="text" data-seclab="'+k+'" value="'+esc(cfg.labels["ov_"+k]||"")+'" placeholder="'+esc(sn)+'" maxlength="60" aria-label="'+esc(L("Titel für {name}", {name:sn}))+'">';
    }).join("");
    var T = Object.assign({}, BL.config.tileTitles);
    Object.keys(cfg.overview.tiles).forEach(function(k){ if(!T[k]) T[k] = k; });
    $("tiles").innerHTML = Object.keys(T).map(function(k){
      return '<label class="chk"><input type="checkbox" data-tile="'+k+'" '+(cfg.overview.tiles[k]!==false?"checked":"")+'><span>'+esc(L(T[k]))+'</span></label>';
    }).join("");
  }
  function setVal(id, v, force){ var el = $(id); if(!el) return; if(force || root.activeElement !== el) el.value = v == null ? "" : v; }
  function renderProfile(force){
    setVal("pName", cfg.profile.name, force);
    setVal("pGoals", cfg.profile.goals.join("\n"), force);
    setVal("pNotes", cfg.profile.notes, force);
    setVal("pBirth", cfg.profile.geburtsdatum || "", force);
    setVal("pSex", cfg.profile.geschlecht || "", force);
    setVal("pRhr", cfg.pz && cfg.pz.ruhepuls, force);
    setVal("pHfmax", cfg.pz && cfg.pz.hfmax, force);
  }

  function fillModels(prov){
    var sel = $("kiModelSel"), list = modelList[prov] || (prov === "anthropic" ? (BL.ai.knownModels || []).slice() : []);
    var cur = prov === "openai" ? cfg.ai.openai.model : cfg.ai.model;
    var opts = ['<option value="">'+esc(list.length ? L("Aus der Liste wählen …") : L("Keine Liste – Modelle laden oder Namen eintippen"))+'</option>'];
    var seen = {};
    list.forEach(function(m){ seen[m] = 1; opts.push('<option value="'+esc(m)+'">'+esc(m)+'</option>'); });
    if(cur && !seen[cur]) opts.splice(1, 0, '<option value="'+esc(cur)+'">'+esc(cur)+' '+esc(L("(eingetragen)"))+'</option>');
    sel.innerHTML = opts.join("");
    sel.value = cur || "";
  }
  /* Hinweis zur Adresse des eigenen Endpunkts. Die Android-App erlaubt unverschlüsseltes http nur zu bestimmten Namen
     (android/app/src/main/res/xml/network_security_config.xml); reine IP-Adressen fallen nicht darunter. Nur Anzeige, keine Prüfung beim Speichern. */
  var HTTP_OK = /(^|\.)(local|lan|home\.arpa|fritz\.box)$/;
  function baseHint(v){
    var m = /^http:\/\/(\[[^\]]*\]|[^\/\s:?#]+)/i.exec(String(v || "").trim());
    if(!m) return "";
    var h = m[1].toLowerCase();
    if(h === "localhost" || h === "127.0.0.1" || h === "10.0.2.2") return "";
    if(/^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.charAt(0) === "[")
      return L("Eine reine IP-Adresse funktioniert in der Android-App nicht: Android erlaubt unverschlüsseltes http nur zu Gerätenamen. Nimm den Namen des Rechners, zum Beispiel http://mein-pc.fritz.box:1234/v1 oder http://mein-pc.local:1234/v1.");
    if(!HTTP_OK.test(h))
      return L("Android erlaubt unverschlüsseltes http in der App nur zu Namen auf .local, .lan, .home.arpa und .fritz.box. Für andere Namen brauchst du eine https-Adresse.");
    return "";
  }
  function showBaseHint(v){ var el = $("kiBaseHint"); if(!el) return; var h = baseHint(v); el.textContent = h; el.hidden = !h; }
  /* Felder, die nur zum Schlüssel-Pfad gehören (bei Anbietern ohne Schlüssel versteckt) */
  function keyFields(all){
    var l = [$("kiProvA").parentNode, $("kiKeyF"), $("kiHelp"), $("kiSecure"), $("kiModelSel").closest(".field"), $("kiModel").closest(".field"), $("kiMax").closest(".field"), $("kiSave").parentNode];
    return all ? l.concat([$("kiBaseF"), $("kiBaseHelp"), $("kiBaseHint"), $("kiInsecure"), $("kiAcct"), $("kiAdv")]) : l;
  }
  /* „Claude mit deinem Konto nutzen“: Standardweg ohne Schlüssel (Übergabe an eine Claude-Sitzung, mit Cloud-Verbindung liest Claude die Daten selbst) */
  function renderAcct(){
    var H = BL.handoff; if(!H || !$("kiAcct")) return;
    var cs = null; try{ cs = BL.cloud && BL.cloud.available() ? BL.cloud.state() : null; }catch(e){}
    var conn = H.connected();
    $("kiAcctT").textContent = L("cloud.hand.acct.text");
    $("kiConnect").hidden = !cs;
    if(cs) $("kiConnect").textContent = L(cs.enabled ? "cloud.hand.connect.open" : "cloud.hand.connect.free");
    $("kiOpenClaude").hidden = !H.available();
    note("kiAcctState", conn ? L("cloud.hand.state.ok") : cs ? L("cloud.hand.state.no") : L("Kein Cloud-Server in diesem Build: Claude bekommt eine Zusammenfassung mit deiner Frage."), conn ? "ok" : "");
    if(!conn && H.available() && !H.ready()) H.prepare().catch(function(){});
  }
  /* Baseline-Guthaben: Zeile unter „Erweitert“ mit Modell und Restkontingent aus dem Serverstatus */
  function baselineInfo(cst){
    if(!cst) return L("Melde dich unter „Cloud“ an, um das Baseline-Guthaben zu nutzen.");
    if(!cst.enabled) return cst.reason === "not_allowed" ? L("Dieses Konto ist für das Baseline-Guthaben nicht freigeschaltet.") : L("Das Baseline-Guthaben ist auf dem Server nicht aktiviert.");
    var m = cst.month || {}, lim = cst.limits || {}, pct = lim.monthly_points ? Math.min(100, Math.max(0, Math.round(100 * (m.points || 0) / lim.monthly_points))) : 0;
    return L("Modell {model}. Heute noch {n} Anfragen frei, das Monatsguthaben ist zu {pct} % verbraucht.", {model:cst.model, n:(cst.today && cst.today.remaining) || 0, pct:pct});
  }
  async function renderAI(){
    var s = await BL.ai.status(), keyless = !!s.keyless, isBl = s.selected === "baseline";
    var prov = isBl ? "baseline" : BL.ai.provider();
    provLabels[prov] = s.label;
    /* Schalter unter „Erweitert“ nur mit angemeldeter Cloud und aktivem Server (oder wenn das Baseline-Guthaben schon gewählt ist); im Artifact nie */
    var cst = null;
    try{ if(!isArt && BL.cloud && BL.cloud.available() && BL.cloud.state().loggedIn) cst = await BL.cloud.coachStatus(); }catch(e){}
    $("kiBl").hidden = isArt || !(isBl || (cst && cst.enabled));
    $("kiBaseline").checked = isBl;
    $("kiBaselineInfo").textContent = baselineInfo(cst);
    var cs = null; try{ cs = await BL.guard.consent.get(); }catch(e){}
    var valid = BL.guard.consent.valid(cs, prov);
    var kl = ((BL.data && BL.data.guardrails && BL.data.guardrails.einwilligung) || {}).koerperLabel, kb = $("kiBody").parentNode.querySelector("span");
    if(kl && kb) kb.textContent = kl;
    if(isBl){
      /* Baseline-Guthaben: keine Schlüsselfelder, Anbieter-Buttons bleiben sichtbar (beide aus), nur „Verbindung testen“ */
      keyFields(true).forEach(function(el){ if(el) el.hidden = true; });
      /* der Schalter liegt unter „Erweitert“: der Bereich bleibt sichtbar und offen; „Claude mit deinem Konto“ entfällt, solange das Guthaben gewählt ist */
      $("kiAdv").hidden = false;
      $("kiProvA").parentNode.hidden = false; $("kiSave").parentNode.hidden = false;
      ["kiSave", "kiLoad", "kiDel"].forEach(function(id){ $(id).hidden = true; });
      $("kiTest").hidden = s.reason === "cloud_login";
      $("kiProvA").setAttribute("aria-pressed", "false"); $("kiProvO").setAttribute("aria-pressed", "false");
      $("kiState").textContent = s.reason === "cloud_login" ? L("Das Baseline-Guthaben ist gewählt, aber du bist nicht bei Baseline Cloud angemeldet. Melde dich unter „Cloud“ an oder wähle oben einen anderen Anbieter.")
        : !s.configured ? baselineInfo(cst)
        : (valid ? L("Bereit: {name}.", {name:s.label}) : L("{name}: bereit, aber die Einwilligung zur Datenübermittlung fehlt noch.", {name:s.label}));
    } else if(keyless){
      keyFields(true).forEach(function(el){ if(el) el.hidden = true; });
      $("kiAcct").hidden = true; $("kiAdv").hidden = true;
      ["kiSave", "kiTest", "kiLoad", "kiDel"].forEach(function(id){ $(id).hidden = true; });
      $("kiState").textContent = s.configured ? (valid ? L("Bereit: {name}.", {name:s.label}) : L("{name}: bereit, aber die Einwilligung zur Datenübermittlung fehlt noch.", {name:s.label})) : (s.hint || s.label);
    } else {
      keyFields().forEach(function(el){ if(el) el.hidden = false; });
      $("kiAcct").hidden = false; $("kiAdv").hidden = false;
      ["kiSave", "kiTest", "kiLoad"].forEach(function(id){ $(id).hidden = false; });
      $("kiProvA").setAttribute("aria-pressed", String(prov === "anthropic"));
      $("kiProvO").setAttribute("aria-pressed", String(prov === "openai"));
      $("kiBaseF").hidden = prov !== "openai"; $("kiBaseHelp").hidden = prov !== "openai";
      $("kiKeyF").querySelector("label").textContent = prov === "openai" ? L("API-Schlüssel (optional)") : L("Anthropic-API-Schlüssel");
      var hasKey = await BL.ai.hasKey(prov);
      /* „Erweitert“ klappt von selbst auf, wenn schon ein Schlüssel oder Endpunkt eingerichtet ist (nie von selbst zu) */
      var advOn = hasKey || (prov === "openai" && !!cfg.ai.openai.baseUrl);
      if(advOn && !$("kiAdv").open) $("kiAdv").open = true;
      $("kiHelp").hidden = prov !== "anthropic";
      renderAcct();
      $("kiKey").placeholder = hasKey ? L("Schlüssel gespeichert (verborgen) – neuen eintragen zum Ersetzen") : L("Schlüssel einfügen");
      $("kiInsecure").hidden = !BL.secure.insecure;
      $("kiSecure").textContent = BL.secure.insecure
        ? L("Im Browser gibt es keinen sicheren Schlüsselspeicher; der Schlüssel liegt nie in der Datenbank und nie in einem Export.")
        : L("Der Schlüssel liegt im Schlüsselspeicher des Geräts, nie in der Datenbank und nie in einem Export.");
      $("kiDel").hidden = !hasKey;
      var state;
      if(!s.configured) state = prov === "openai" ? L("Noch nicht eingerichtet: trage die Adresse des Endpunkts ein.") : L("Nicht eingerichtet. Standard: Claude mit deinem Konto. Einen eigenen Schlüssel oder Endpunkt trägst du unter „Erweitert“ ein.");
      else if(!valid) state = L("Eingerichtet ({name}), aber die Einwilligung zur Datenübermittlung fehlt noch.", {name:s.label});
      else state = L("Bereit: {name}", {name:s.label}) + (s.mock ? "" : ".");
      $("kiState").textContent = state;
      setVal("kiBase", cfg.ai.openai.baseUrl, false);
      showBaseHint($("kiBase").value); if(prov !== "openai") $("kiBaseHint").hidden = true;
      setVal("kiModel", prov === "openai" ? cfg.ai.openai.model : cfg.ai.model, false);
      fillModels(prov);
    }
    $("kiTone").value = cfg.ai.tone; $("kiVerb").value = cfg.ai.verbosity;
    setVal("kiMax", cfg.ai.maxTokens, false);
    $("kiAuto").checked = !!cfg.ai.autoConfig;
    $("kiDirekt").checked = cfg.ai.direktEintraege !== false;
    /* Einwilligung */
    var c = cs || {};
    if(valid) $("kiConsent").textContent = L("Erteilt am {datum} für {anbieter}", {datum:fmtDay(c.t), anbieter:provName(prov) + (prov === "openai" && c.endpoint ? " (" + c.endpoint + ")" : "")}) + ". " + L("Daten gehen nur an den Anbieter, wenn du eine Nachricht sendest oder eine KI-Funktion startest.");
    else if(c.akzeptiert === true) $("kiConsent").textContent = L("Erteilt für einen anderen Anbieter bzw. Endpunkt oder eine ältere Fassung des Hinweises. Für {anbieter} bitte neu bestätigen.", {anbieter:provName(prov)});
    else $("kiConsent").textContent = L("Noch nicht erteilt. Ohne Einwilligung bleibt die KI ausgeschaltet.");
    $("kiGrant").hidden = valid || s.reason === "cloud_login"; $("kiRevoke").hidden = !valid;
    var body = $("kiBody"); body.checked = !!(valid && c.koerperdaten); body.disabled = !valid;
  }

  function renderPR(){
    var sec = $("prSec"), P = BL.premium; if(!sec) return;
    if(!P || typeof P.state !== "function"){ sec.hidden = true; return; }
    sec.hidden = false;
    var s = P.state() || {};
    var anyPremium = Object.keys(P.FEATURES || {}).some(function(k){ return P.FEATURES[k].tier === "premium"; });
    $("prState").textContent = s.pro ? (s.bis ? L("Pro ist aktiv bis {datum}.", {datum:fmtDay(Date.parse(s.bis))}) : L("Pro ist aktiv.")) : anyPremium ? L("Pro ist nicht aktiv. Einige Funktionen sind gesperrt.") : L("Alle Funktionen sind derzeit kostenlos.");
    $("prList").innerHTML = Object.keys(P.FEATURES || {}).map(function(k){
      var f = P.FEATURES[k], free = f.tier !== "premium";
      return '<div class="item"><span class="l"><b>'+esc(L(f.label))+'</b><span>'+esc(L(f.beschreibung || ""))+'</span></span><span class="stamp '+(free ? "k-mint" : "k-amber")+'">'+esc(free ? L("kostenlos") : "Premium")+'</span></div>';
    }).join("");
    var B = window.BL && BL.billing, buy = false;
    try{ buy = !!(B && typeof B.available === "function" && B.available()); }catch(e){}
    if($("prBuy")) $("prBuy").hidden = !buy;
  }

  async function renderDA(){
    if(!$("daInfo")) return;
    var art = BL.storeBackend() === "artifact";
    $("daInfo").textContent = L(art ? "stg.da.info.artifact" : "stg.da.info");
    var g = $("daGoImport");
    if(g){ g.querySelector("b").textContent = L("stg.da.import"); g.querySelector("small").textContent = L("stg.da.import.sub"); }
    if(art) $("wipeInfo").textContent = L("stg.da.wipe.artifact");
  }
  function renderAbout(){
    $("abInfo").textContent = L("Version {v} · Speicher: {speicher}", {v:(BL.versionLabel ? BL.versionLabel() : BL.version), speicher:BL.storeBackend()}) + (BL.storeVolatile ? " " + L("(flüchtig: Daten gehen beim Schließen verloren)") : "") + " · Schema config/ui v" + cfg.version;
    if($("abData")){ $("abData").textContent = L(isArt ? "about.data.art" : "about.data"); }
    $("about").textContent = isArt ? L("Baseline · läuft als Artifact in Claude, ohne Server des Entwicklers.") : L("Baseline · lokal, ohne Konto, ohne Server des Entwicklers.");
    if($("abMuster")) $("abMuster").textContent = L("dm.nav");
    if(isArt && $("abPriv")){ $("abPriv").hidden = true; $("abLic").hidden = true; $("abPriv").parentNode.hidden = true; }   /* die Dokumente liegen nur in der App */
  }
  /* ---- Baseline Cloud & KI-Connector (Anzeige und Kurzbedienung; die Einrichtung mit Einwilligung liegt im Bereich „Cloud“, core/92-cloud.js) ---- */
  function renderCL(){
    var sec = $("cloudSec"), box = $("cloudBox"); if(!sec || !box) return;
    var C = BL.cloud;
    if(!C || !C.available()){ sec.hidden = true; return; }
    var s = C.state(), st = C.statusText(), gk = false;
    try{ gk = !!BL.guard.consent.koerperdaten(); }catch(e){}
    sec.hidden = false;
    var keep = $("clNote") ? $("clNote").textContent : "", keepCls = $("clNote") ? $("clNote").className : "status";
    box.innerHTML = '<header><h2 id="h-cl">'+esc(L("cloud.st.title"))+'</h2><p class="dim">'+esc(L("cloud.sub"))+'</p></header>'+
      '<p class="status" id="clState" role="status">'+esc(s.syncing ? L("cloud.sync.laeuft") : st.text)+'</p>'+
      (s.enabled && s.loggedIn ?
        '<label class="chk"><input type="checkbox" class="switch" id="clBody"'+(s.koerperdaten && gk ? ' checked' : '')+(gk ? '' : ' disabled')+'><span>'+esc(L("cloud.koerper.label"))+'</span></label>'+
        '<p class="dim">'+esc(gk ? L("cloud.koerper.desc") : L("cloud.koerper.guard"))+'</p>' : '')+
      '<div class="btns"><button class="btn" type="button" id="clOpen">'+esc(L(s.enabled ? "cloud.st.open" : "cloud.st.einrichten"))+'</button>'+
        (s.enabled && s.loggedIn ? '<button class="btn ghost" type="button" id="clSync"'+(s.syncing ? ' disabled' : '')+'>'+esc(L("cloud.sync"))+'</button>' : '')+
        '<button class="btn ghost" type="button" id="clGuide">'+esc(L("cloud.st.anleitung"))+'</button></div>'+
      '<p class="'+esc(keepCls)+'" id="clNote" role="status">'+esc(keep)+'</p>';
  }
  /* Löschdialog: Zusatzzeile und Kontrollkästchen, wenn Baseline Cloud eingerichtet ist */
  function renderWipeCloud(){
    var box = $("wipeCloudBox"); if(!box) return;
    var C = BL.cloud, s = C && C.available() ? C.state() : null;
    box.hidden = !(s && s.enabled);
    if(box.hidden) return;
    $("wipeCloudInfo").textContent = L("cloud.wipe.info");
    $("wipeCloudL").textContent = L("cloud.wipe.chk");
    $("wipeCloudRow").hidden = !s.loggedIn;
    if(!s.loggedIn) $("wipeCloud").checked = false;
  }
  /* ---- Bereiche (Paket A, E9) ---- */
  var BER_ROWS = ["training", "health", "skin", "coach"];
  function renderBer(){
    var box = $("berList"); if(!box || !BL.bereiche) return;
    var a = BL.bereiche.aktiv(cfg);
    $("berIntro").textContent = L("bereiche2.intro");
    $("berNote").textContent = L("bereiche2.fest");
    if(!box.firstChild){
      box.innerHTML = BER_ROWS.map(function(b){
        return '<label class="ber-row"><span class="ber-t"><b data-bn="'+b+'"></b><small data-bd="'+b+'"></small><small class="ber-st" data-bs="'+b+'" id="berst-'+b+'"></small></span>'+
          '<input type="checkbox" class="switch" role="switch" data-ber="'+b+'" aria-describedby="berst-'+b+'"></label>';
      }).join("");
    }
    var bl = $("berBeta");
    if(bl){ var anyBeta = !!BL.beta && BER_ROWS.some(function(b){ return BL.beta.bereich(b); }); bl.hidden = !anyBeta; bl.textContent = anyBeta ? BL.beta.legende() : ""; }
    BER_ROWS.forEach(function(b){
      var sw = box.querySelector('[data-ber="'+b+'"]'), lock = a[b] && BL.bereiche.pruefe(b, false, cfg).ok === false;
      var bnEl = box.querySelector('[data-bn="'+b+'"]');
      bnEl.textContent = BL.bereiche.name(b);
      if(BL.beta && BL.beta.bereich(b)) bnEl.insertAdjacentHTML("beforeend", BL.beta.html());   /* Beta-Marke hinter dem Namen, bleibt beim Neuzeichnen */
      box.querySelector('[data-bd="'+b+'"]').textContent = L("bereiche2.beschr." + b);
      sw.checked = !!a[b]; sw.setAttribute("aria-checked", String(!!a[b]));
      if(lock) sw.setAttribute("aria-disabled", "true"); else sw.removeAttribute("aria-disabled");
      box.querySelector('[data-bs="'+b+'"]').textContent = a[b] ? (lock ? L("bereiche2.zustand.letzter") : L("bereiche2.zustand.an")) : L("bereiche2.zustand.aus");
    });
  }
  function renderAll(force){ renderBer(); renderPresets(); renderDock(); renderMods(); renderOv(); renderTheme(); renderTU(); renderLang(); renderUnits(); renderProfile(force); renderAI(); renderPR(); renderDA(); renderAbout(); renderCL(); }

  /* ---- Thema (Design 2.0, D1): System, Hell (Vorschau), Dunkel; Vorgabe Dunkel. BL.theme speichert in config/ui.theme und wendet data-theme an ---- */
  var THEME_ROWS = [["dark", "stg.theme.dark", "stg.theme.dark.sub"], ["light", "stg.theme.light", "stg.theme.light.sub"], ["system", "stg.theme.system", "stg.theme.system.sub"]];
  function renderTheme(){
    var list = $("themeList"); if(!list || !BL.theme) return;
    var cur = BL.theme.get();
    $("themeIntro").textContent = L("stg.theme.intro");
    list.innerHTML = THEME_ROWS.map(function(r){
      return '<button class="lang" type="button" role="radio" aria-checked="'+(cur === r[0])+'" data-theme-mode="'+r[0]+'">'+
        '<span>'+esc(L(r[1]))+'</span><small>'+esc(L(r[2]))+'</small><i class="tick" aria-hidden="true"></i></button>';
    }).join("");
    $("themeNote").textContent = cur === "light" ? L("stg.theme.light.note") : "";
  }
  /* ---- Tagesuhr (D2): übliche Zeiten; steuern nur Lage und Reihenfolge der Punkte auf Heute (BL.heute.zeiten) ---- */
  var TU_ROWS = ["morgens", "mittags", "abend", "checkin", "ernaehrung", "training"];
  function renderTU(){
    var list = $("tuList"); if(!list || !BL.heute) return;
    var z = (cfg.tagesuhr && cfg.tagesuhr.zeiten) || {}, def = BL.heute.ZEIT_DEF;
    $("tuIntro").textContent = L("stg.tu.intro");
    var active = document.activeElement && root.activeElement && root.activeElement.dataset ? root.activeElement.dataset.tu : null;
    list.innerHTML = TU_ROWS.map(function(k){
      var auto = k === "abend" && !z.abend, val = auto ? "" : (z[k] || def[k]);
      return '<div class="tu-row"><label for="tu-'+k+'">'+esc(L("stg.tu."+k))+'</label><input id="tu-'+k+'" data-tu="'+k+'" type="time" value="'+esc(val)+'"'+(auto?' aria-describedby="tu-abend-s"':'')+'>'+
        (auto ? '<small id="tu-abend-s">'+esc(L("stg.tu.abend.auto"))+'</small>' : '<button type="button" class="linkbtn" data-tu-reset="'+k+'">'+esc(L("stg.tu.standard"))+'</button>')+'</div>';
    }).join("");
    if(active){ var e = root.getElementById("tu-"+active); if(e) e.focus(); }
  }
  async function saveTU(k, v){
    var o = {}; o[k] = v || null;
    var r = await BL.config.save({tagesuhr:{zeiten:o}}); saved(r);
    note("tuNote", r.dropped && r.dropped.length ? L("Zu lang oder ungültig: {liste}", {liste:r.dropped.join(", ")}) : L("stg.tu.gespeichert"), r.dropped && r.dropped.length ? "bad" : "ok");
  }
  async function chooseTheme(mode){
    if(mode === BL.theme.get()) return;
    try{ await BL.theme.set(mode); renderTheme(); note("saved", L("stg.theme.saved"), "ok"); }
    catch(e){ note("saved", L("stg.theme.fehler", {fehler:(e && e.message) || e}), "bad"); }
  }

  /* ---- Sprache und Einheiten (PLAN-STUFE2 F8) ---- */
  var STATUS_TXT = {quelle:"Originalsprache", reviewed:"geprüft", machine:"maschinell übersetzt"};
  function langInfo(code){ return BL.i18n.LANGS.filter(function(l){ return l.code === code; })[0] || {code:code, name:code, status:"machine"}; }
  function renderLang(){
    var list = $("langList"); if(!list || !BL.i18n) return;
    var pref = BL.i18n.pref(), sys = langInfo(BL.i18n.systemLang());
    var rows = [{code:"auto", name:L("Systemsprache (automatisch)"), sub:L("Folgt der Sprache deines Geräts. Gerade: {name}", {name:sys.name}), nat:false}];
    BL.i18n.offered().forEach(function(c){ var l = langInfo(c); rows.push({code:c, name:l.name, sub:L(STATUS_TXT[l.status] || STATUS_TXT.machine), nat:true}); });
    list.innerHTML = rows.map(function(r){
      return '<button class="lang" type="button" role="radio" aria-checked="'+(pref === r.code)+'" data-lang="'+esc(r.code)+'"'+(r.nat ? ' lang="'+esc(r.code)+'"' : '')+'>'+
        '<span data-no-i18n>'+esc(r.name)+'</span><small>'+esc(r.sub)+'</small><i class="tick" aria-hidden="true"></i></button>';
    }).join("");
    var machine = BL.i18n.offered().some(function(c){ return c !== "de" && c !== "en" && langInfo(c).status === "machine"; });
    $("langNote").textContent = (machine ? L("Übersetzungen mit dem Vermerk „maschinell übersetzt“ sind noch nicht von Muttersprachlern geprüft.") + " " : "") +
      L("Fehlt ein Text, zeigt die App ihn auf Englisch, danach auf Deutsch.") + " " + L("Der Coach antwortet in der gewählten Sprache.") +
      (BL.target === "artifact" ? " " + L("In dieser Ansicht stehen Deutsch und Englisch zur Verfügung.") : "");
  }
  async function chooseLang(code){
    if(code === BL.i18n.pref()) return;
    note("saved", L("Wechsle die Sprache …"), "");
    try{ await BL.i18n.setLang(code); }catch(e){ note("saved", L("Die Sprache konnte nicht gewechselt werden: {fehler}", {fehler:(e && e.message) || e}), "bad"); }
    var sv = $("saved"); if(sv) sv.style.minHeight = "";   /* FUNDE 89: neue Sprache, neue Zeilenzahl: die gemerkte Höhe gilt nicht mehr */
  }
  function unitLabel(kind, u){ return BL.units.label(kind, u); }
  function renderUnits(){
    if(!$("unSys") || !BL.units) return;
    var u = cfg.units || {};
    $("unSys").value = ["auto", "metric", "imperial"].indexOf(u.system) >= 0 ? u.system : "auto";
    Array.prototype.forEach.call(root.querySelectorAll("select[data-unit]"), function(sel){
      var k = sel.getAttribute("data-unit"); if(root.activeElement !== sel) sel.value = u[k] || "auto";
    });
    /* Blutwerte: nur Marker mit Alternativen, Auswahl je Marker */
    var box = $("unMarker"); if(!box) return;
    var cat = (BL.data && BL.data.bwCatalog) || [], rows = [];
    cat.forEach(function(c){
      /* Der Katalog liegt zur Laufzeit als Objekte {id, name, unit …} vor (Quelle: Arrays in data/bw-catalog.js) */
      var id = c.id != null ? c.id : c[0], nm = c.name != null ? c.name : c[1], cu = c.unit != null ? c.unit : c[3];
      nm = BL.i18n.tn("marker." + id, nm);   /* übersetzter Markername, sonst der Katalogname */
      var opts = BL.units.marker.options(id, cu);
      if(opts.length < 2) return;
      var cur = BL.units.marker.unit(id, cu), chosen = (u.marker || {})[id];
      rows.push('<div class="field"><label for="um-'+esc(id)+'">'+esc(nm)+'</label><select class="input" id="um-'+esc(id)+'" data-unit-marker="'+esc(id)+'">'+
        opts.map(function(o, i){ return '<option value="'+esc(o)+'"'+((chosen ? o === cur : i === 0) ? " selected" : "")+' data-no-i18n>'+esc(o)+(i === 0 ? "" : "")+'</option>'; }).join("")+'</select></div>');
    });
    if(box.getAttribute("data-key") !== rows.join("")){ box.setAttribute("data-key", rows.join("")); box.innerHTML = rows.join("") || '<p class="dim">'+esc(L("Keine Blutwerte mit alternativen Einheiten."))+'</p>'; }
  }
  async function doBuy(kind, id, btn){
    var B = BL.billing; if(!B){ note("prNote", L("Der Kauf ist hier nicht verfügbar."), "bad"); return; }
    btn.disabled = true; note("prNote", kind === "buy" ? L("Öffne den Kauf …") : L("Prüfe frühere Käufe …"), "");
    try{
      var r = kind === "buy" ? await B.buy(id) : await B.restore();
      if(r && r.ok) note("prNote", kind === "buy" ? L("Pro ist freigeschaltet.") : L("Käufe wiederhergestellt."), "ok");
      else note("prNote", (r && r.grund) ? L("Nicht möglich: {grund}", {grund:r.grund}) : L("Nicht möglich."), "bad");
    }catch(e){ note("prNote", L("Fehlgeschlagen: {fehler}", {fehler:(e && e.message) || e}), "bad"); }
    btn.disabled = false; renderPR();
  }

  /* ---- Blätter (Datenschutz, Lizenzen) ---- */
  function openDoc(title, src){
    $("layer").innerHTML = '<div class="sheet-bg" data-close="1"><div class="sheet" role="dialog" aria-modal="true" aria-label="'+esc(title)+'">'+
      '<div class="btns"><button class="btn ghost sm" type="button" id="docClose">'+esc(L("Schließen"))+'</button></div>'+
      '<iframe title="'+esc(title)+'" src="'+esc(src)+'" style="width:100%;height:68vh;border:0;border-radius:12px;background:#fff;margin-top:10px"></iframe></div></div>';
    var b = $("docClose"); if(b) b.focus();
  }
  function closeDoc(){ $("layer").innerHTML = ""; }

  /* ---- Aktionen ---- */
  function curProv(){ return BL.ai.provider(); }
  async function saveEndpointModel(){
    var prov = curProv(), p = {ai:{}};
    if(prov === "openai"){
      p.ai.openai = {baseUrl:$("kiBase").value.trim(), model:$("kiModel").value.trim()};
    } else p.ai.model = $("kiModel").value.trim();
    var r = await patch(p);
    return r;
  }
  async function doSaveAI(){
    var prov = curProv(), typed = $("kiKey").value.trim();
    var r = await saveEndpointModel();
    if(r.dropped && r.dropped.length){ note("kiNote", L("Ungültig und nicht übernommen: {liste}. Die Adresse muss mit http:// oder https:// beginnen.", {liste:r.dropped.join(", ")}), "bad"); renderAI(); return; }
    if(typed){
      var ok = await BL.ai.setKey(prov, typed);
      if(!ok){ note("kiNote", L("Der Schlüssel konnte nicht gespeichert werden."), "bad"); return; }
      $("kiKey").value = "";
      note("kiNote", L("Gespeichert. Teste Verbindung …"), "");
      var tr = await BL.ai.testKey(prov, null);
      note("kiNote", tr.ok ? L("Gespeichert, Verbindung steht.") : L("Gespeichert, aber: {meldung}", {meldung:tr.message}), tr.ok ? "ok" : "bad");
      if(tr.ok && tr.models && tr.models.length){ modelList[prov] = tr.models; }
    } else note("kiNote", L("Gespeichert."), "ok");
    renderAI();
  }
  /* Schlüssel einfügen: Format prüfen, speichern, Verbindung testen (doSaveAI) */
  var keyBusy = false, keyTimer = 0, keyOpenedAt = 0;
  async function applyKey(raw){
    if(keyBusy || curProv() !== "anthropic") return false;
    var r = BL.ai.keyFormat("anthropic", raw);
    if(!r.ok){ note("kiNote", L(r.reason), "bad"); return false; }
    $("kiKey").value = r.key;
    keyBusy = true;
    try{ await doSaveAI(); } finally{ keyBusy = false; }
    return true;
  }
  async function pasteKey(){
    var txt = ""; try{ txt = await BL.files.readClipboard(); }catch(e){}
    txt = String(txt || "").trim();
    if(!txt){ $("kiKey").focus(); note("kiNote", L("Die Zwischenablage ist leer oder nicht lesbar. Tippe lang ins Feld und wähle „Einfügen“."), "bad"); return; }
    await applyKey(txt);
  }
  async function openKeyPage(){
    try{
      keyOpenedAt = Date.now();
      await BL.files.openUrl(BL.LINKS.anthropicKeys);
      note("kiNote", L("Die Schlüsselseite von Anthropic ist geöffnet. Danach „Aus Zwischenablage einfügen“ oder den Schlüssel ins Feld einfügen."), "");
    }catch(x){ note("kiNote", L("Der Link konnte nicht geöffnet werden."), "bad"); }
  }
  async function doTestAI(){
    var prov = curProv(), typed = $("kiKey").value.trim();
    var stt = await BL.ai.status();
    if(prov === "anthropic" && !stt.mock && !typed && !(await BL.ai.hasKey("anthropic"))){ note("kiNote", L("Kein Schlüssel vorhanden – bitte erst eintragen."), "bad"); return; }
    if(prov === "openai") await saveEndpointModel();
    $("kiTest").disabled = true; note("kiNote", L("Teste Verbindung …"), "");
    var res = await BL.ai.testKey(prov, typed || null);
    $("kiTest").disabled = false;
    note("kiNote", res.message, res.ok ? "ok" : "bad");
    if(res.ok && res.models && res.models.length){ modelList[prov] = res.models; fillModels(prov); }
  }
  async function doLoadModels(){
    var prov = curProv();
    if(prov === "openai") await saveEndpointModel();
    $("kiLoad").disabled = true; note("kiNote", L("Lade Modelle …"), "");
    try{
      var list = await BL.ai.listModels(prov);
      modelList[prov] = list; fillModels(prov);
      note("kiNote", L("{n} Modelle gefunden.", {n:list.length}), "ok");
    }catch(e){ note("kiNote", BL.ai.humanError(e) || L("Modelle konnten nicht geladen werden."), "bad"); }
    $("kiLoad").disabled = false;
  }
  async function doWipeCoach(){
    try{
      var s = await BL.store(), n = 0;
      for(var c of ["coach_chats", "coach_files", "coach_vorschlaege", "coach_meldungen"]){
        var snap = await s.collection(c).get(), ids = [];
        snap.forEach(function(d){ ids.push(d.id); });
        for(var i = 0; i < ids.length; i++){ await s.doc(c + "/" + ids[i]).delete(); n++; }
      }
      try{ localStorage.removeItem("bl.coach.cur"); localStorage.removeItem("bl.coach.hist"); }catch(e){}
      note("kiWipeNote", n ? L("Gelöscht: {n} Einträge (Chats, Anhänge, Vorschläge, Meldungen). Öffne den Coach neu, um die Liste zu aktualisieren.", {n:n}) : L("Es gab nichts zu löschen."), "ok");
    }catch(e){ note("kiWipeNote", L("Löschen fehlgeschlagen: {fehler}", {fehler:(e && e.message) || e}), "bad"); }
  }
  async function doWipeAll(){
    $("wipeGo").disabled = true; note("wipeNote", L("Lösche …"), "");
    try{
      /* Baseline Cloud: Serverdaten zuerst löschen; scheitert das, bleibt alles unverändert, damit der Wunsch nicht stillschweigend verloren geht */
      var wc = $("wipeCloud");
      if(wc && wc.checked && BL.cloud){
        try{ await BL.cloud.deleteAccount(); }
        catch(x){ note("wipeNote", L("cloud.wipe.fehler", {meldung:BL.cloud.humanError(x)}), "bad"); $("wipeGo").disabled = false; return; }
      }
      await BL.backup.eraseAll({});
      note("wipeNote", L("Alles gelöscht. Die App lädt neu …"), "ok");
      setTimeout(function(){ location.reload(); }, 900);
    }catch(e){ note("wipeNote", L("Löschen fehlgeschlagen: {fehler}", {fehler:(e && e.message) || e}), "bad"); $("wipeGo").disabled = false; }
  }
  /* PB-11: Der Suchtreffer „Dock“ (und #einstellungen/dock) springt direkt auf die Dock-Karte statt an den Seitenanfang */
  var lastQ = "";
  function merkeQ(e){
    var t = e.target; if(!t || !t.closest) return;
    var ov = t.closest("#bl-search"); if(!ov) return;
    if(e.type === "keydown" && e.key !== "Enter") return;
    var f = ov.querySelector(".bls-in"); if(f) lastQ = f.value || "";
  }
  ["input", "click", "keydown"].forEach(function(n){ document.addEventListener(n, merkeQ, true); });
  function zurDockKarte(){
    var card = $("h-dock") && $("h-dock").closest("section"); if(!card) return;
    var jump = function(focus){
      try{
        if(card.offsetParent === null) return;
        card.scrollIntoView({block:"start"});
        if(focus){ if(!card.hasAttribute("tabindex")) card.setAttribute("tabindex", "-1"); card.focus({preventScroll:true}); }
      }catch(x){}
    };
    setTimeout(function(){ jump(true); }, 50); setTimeout(function(){ jump(false); }, 850);
  }
  BL.on("view", function(t, o){
    if(t !== "einstellungen") return;
    var sb = o && o.sub, q = lastQ; lastQ = "";
    if(sb === "dock" || (sb === "darstellung" && /^\s*dock/i.test(q))) zurDockKarte();
  });
  /* ---- Ereignisse ---- */
  root.addEventListener("click", async function(e){
    var t = e.target.closest("button"); if(!t){ if(e.target.getAttribute && e.target.getAttribute("data-close")) closeDoc(); return; }
    if(t.dataset.preset){ var r = await BL.config.applyPreset(t.dataset.preset); saved(r); return; }
    if(t.dataset.dockadd){ await dockMove(t.dataset.dockadd, true); return; }
    if(t.dataset.dockrm){ await dockMove(t.dataset.dockrm, false, true); return; }
    if(t.dataset.dockup || t.dataset.dockdn){ await dockMove(t.dataset.dockup || t.dataset.dockdn, false, false, t.dataset.dockup ? -1 : 1); return; }
    var k = t.dataset.up || t.dataset.dn;
    if(k){
      var keys = Object.keys(cfg.modules).sort(function(a,b){ return cfg.modules[a].order - cfg.modules[b].order; });
      var i = keys.indexOf(k), j = t.dataset.up ? i-1 : i+1; if(j<0||j>=keys.length) return;
      keys.splice(j, 0, keys.splice(i,1)[0]);
      var m = {}; keys.forEach(function(x,n){ m[x] = {order:n}; });
      saved(await BL.config.save({modules:m}));
      return;
    }
    var id = t.id;
    if(t.dataset.themeMode){ chooseTheme(t.dataset.themeMode); return; }
    if(t.dataset.tuReset){ await saveTU(t.dataset.tuReset, null); return; }
    if(t.dataset.lang){ chooseLang(t.dataset.lang); return; }
    if(t.dataset.prov){ saved(await BL.config.save({ai:{provider:t.dataset.prov}})); note("kiNote", "", ""); return; }
    if(id === "kiSave"){ await doSaveAI(); return; }
    if(id === "kiKeyOpen"){ await openKeyPage(); return; }
    if(id === "kiPaste"){ await pasteKey(); return; }
    if(id === "kiConnect"){ BL.nav.go("cloud"); return; }
    if(id === "kiOpenClaude"){
      try{ var hr = await BL.handoff.run({mode:"claude", frage:"", root:root}); if(hr && hr.ok && !hr.sheet) note("kiAcctState", hr.mode === "connector" ? L("Claude geöffnet.") : L("Kopiert und Claude geöffnet."), "ok"); }
      catch(x){ note("kiAcctState", L("Übergabe fehlgeschlagen: {x}", {x:(x && x.message) || x}), "bad"); }
      return;
    }
    if(id === "kiTest"){ await doTestAI(); return; }
    if(id === "kiLoad"){ await doLoadModels(); return; }
    if(id === "kiDel"){ await BL.ai.setKey(curProv(), ""); note("kiNote", L("Schlüssel entfernt."), ""); renderAI(); return; }
    if(id === "kiGrant"){
      var ok = await BL.guard.consent.ensure(curProv(), {interactive:true});
      note("kiNote", ok ? L("Einwilligung erteilt.") : L("Nicht erteilt."), ok ? "ok" : "");
      renderAI(); return;
    }
    if(id === "kiRevoke"){ await BL.guard.consent.revoke(); note("kiNote", L("Einwilligung widerrufen. Die KI ist ausgeschaltet."), ""); renderAI(); return; }
    if(id === "kiWipe"){ arm(t, L("Wirklich löschen? Nochmal tippen"), doWipeCoach); return; }
    if(id === "prBuyM"){ doBuy("buy", "premium_monat", t); return; }
    if(id === "prBuyY"){ doBuy("buy", "premium_jahr", t); return; }
    if(id === "prRestore"){ doBuy("restore", null, t); return; }
    if(id === "clOpen"){ BL.nav.go("cloud"); return; }
    if(id === "clGuide"){ BL.nav.go("cloud", {sub:"claude"}); return; }
    if(id === "clSync"){
      t.disabled = true; note("clNote", L("cloud.sync.laeuft"), "");
      var cr = await BL.cloud.sync({reason:"knopf", force:true});
      note("clNote", cr.ok ? L(cr.proposalsNew ? "cloud.sync.neu" : "cloud.sync.ok", {n:cr.items, v:cr.proposalsNew}) : L("cloud.sync.fehler", {meldung:cr.error || ""}), cr.ok ? "ok" : "bad");
      t.disabled = false; return;
    }
    if(id === "wipe"){ renderWipeCloud(); $("wipeBox").hidden = false; t.hidden = true; return; }
    if(id === "wipeNo"){ $("wipeBox").hidden = true; $("wipe").hidden = false; return; }
    if(id === "wipeGo"){ doWipeAll(); return; }
    if(id === "abPriv"){ openDoc(L("Datenschutzerklärung"), BL.i18n.lang() === "de" ? "privacypolicy.html" : "privacypolicy-en.html"); return; }
    if(id === "abMuster"){ BL.nav.go("design-muster"); return; }
    if(id === "abLic"){ openDoc(L("Open-Source-Lizenzen"), "licenses.html"); return; }
    if(id === "docClose"){ closeDoc(); return; }
    if(id === "abAniva"){
      try{ await BL.files.openUrl(BL.LINKS.aniva); note("abNote", "", ""); }
      catch(x){ note("abNote", L("Der Link konnte nicht geöffnet werden."), "bad"); }
      return;
    }
    if(id === "exShow"){ $("exTxt").value = BL.config.exportJSON(); note("exNote","",""); return; }
    if(id === "exSave"){
      $("exTxt").value = BL.config.exportJSON();
      try{
        var sv = await BL.files.saveText({filename:"baseline-konfiguration.json", data:BL.config.exportJSON(), mime:"application/json"});
        note("exNote", sv && sv.canceled ? L("Abgebrochen.") : L("Datei bereitgestellt."), sv && sv.canceled ? "" : "ok");
      }catch(x){ note("exNote", L("Speichern fehlgeschlagen. Das JSON steht im Textfeld zum Kopieren."), "bad"); }
      return;
    }
    if(id === "exLoad"){ $("exFile").click(); return; }
    if(id === "exImp"){
      var r2 = await BL.config.importJSON($("exTxt").value);
      note("exNote", r2.error && !r2.saved && !r2.cfg ? r2.error : L("Importiert und angewendet.") + (r2.error ? " ("+r2.error+")" : ""), r2.cfg ? "ok" : "bad");
      return;
    }
    if(id === "reset"){
      if(!t.classList.contains("arm")){
        t.classList.add("arm"); t.textContent = L("Wirklich zurücksetzen? Nochmal tippen");
        clearTimeout(timers.reset); timers.reset = setTimeout(function(){ t.classList.remove("arm"); t.textContent = L("Auf Standard zurücksetzen"); }, 4000);
        return;
      }
      clearTimeout(timers.reset); t.classList.remove("arm"); t.textContent = L("Auf Standard zurücksetzen");
      var r3 = await BL.config.reset();
      note("rsNote", r3.error ? L("Zurückgesetzt, aber nur lokal: {fehler}", {fehler:r3.error}) : L("Zurückgesetzt."), r3.error ? "bad" : "ok");
    }
  });
  root.addEventListener("input", function(e){
    if(!e.target) return;
    if(e.target.id === "kiBase") showBaseHint(e.target.value);
    else if(e.target.id === "kiKey" && curProv() === "anthropic"){
      /* ein eingefügter Schlüssel wird nach kurzer Pause geprüft und gespeichert; erst beim Ablauf der Pause gilt der Feldinhalt */
      clearTimeout(keyTimer);
      keyTimer = setTimeout(function(){
        var v = String($("kiKey").value || "").replace(/\s+/g, "");
        if(!v) return;
        var r = BL.ai.keyFormat("anthropic", v);
        if(r.ok) applyKey(v);
        else if(/^sk-a\x6et-(admin|oat)/.test(v) || v.length >= 30) note("kiNote", L(r.reason), "bad");
      }, 250);
    }
  });
  root.addEventListener("change", async function(e){
    var t = e.target;
    if(t.dataset.ber){
      var bb = t.dataset.ber, want = t.checked, br = await BL.bereiche.setze(bb, want);
      if(!br.ok){ t.checked = !want; note("berMsg", L("bereiche2.zustand.letzter"), "bad"); }
      else { note("berMsg", "", ""); saved(br); }
      renderBer();
    } else if(t.dataset.vis){
      var o = {}; o[t.dataset.vis] = {visible:t.checked};
      var r = await BL.config.save({modules:o}); saved(r);
      if(r.dropped && r.dropped.length) renderMods();
    } else if(t.dataset.lab){
      var v = t.value.trim(); var o2 = {}; o2[t.dataset.lab] = {label: v || BL.config.moduleDefaults.filter(function(x){ return x[0]===t.dataset.lab; })[0][1]};
      saved(await BL.config.save({modules:o2}));
    } else if(t.dataset.tu){ await saveTU(t.dataset.tu, t.value);
    } else if(t.dataset.sec){ var s = {}; s[t.dataset.sec] = t.checked; saved(await BL.config.save({overview:{sections:s}})); }
    else if(t.dataset.seclab){ var l = {}; l["ov_"+t.dataset.seclab] = t.value.trim(); saved(await BL.config.save({labels:l})); }
    else if(t.dataset.tile){ var ti = {}; ti[t.dataset.tile] = t.checked; saved(await BL.config.save({overview:{tiles:ti}})); }
    else if(t.id==="pName" || t.id==="pGoals" || t.id==="pNotes"){
      var p = {name:$("pName").value, goals:$("pGoals").value.split("\n"), notes:$("pNotes").value};
      var rr = await BL.config.save({profile:p}); saved(rr);
      note("proNote", rr.dropped && rr.dropped.length ? L("Zu lang oder ungültig: {liste}", {liste:rr.dropped.join(", ")}) : L("Profil gespeichert."), rr.dropped && rr.dropped.length ? "bad" : "ok");
    } else if(t.id==="pBirth" || t.id==="pSex" || t.id==="pRhr" || t.id==="pHfmax"){
      var num = function(id){ var x = $(id).value.trim(); return x === "" ? null : Number(x); };
      var pp = {profile:{geburtsdatum:$("pBirth").value, geschlecht:$("pSex").value}, pz:{ruhepuls:num("pRhr"), hfmax:num("pHfmax")}};
      var pr = await BL.config.save(pp); saved(pr);
      note("proNote", pr.dropped && pr.dropped.length ? L("Ungültige Angabe nicht übernommen: {liste}", {liste:pr.dropped.join(", ")}) : L("Profil gespeichert."), pr.dropped && pr.dropped.length ? "bad" : "ok");
      if(pr.dropped && pr.dropped.length) renderProfile(true);
    } else if(t.id==="kiModelSel"){
      if(t.value){ $("kiModel").value = t.value; await saveEndpointModel(); note("kiNote", L("Modell gespeichert."), "ok"); renderAI(); }
    } else if(t.id==="kiModel" || t.id==="kiBase"){
      var mr = await saveEndpointModel();
      if(mr.dropped && mr.dropped.length) note("kiNote", L("Ungültige Eingabe nicht übernommen: {liste}", {liste:mr.dropped.join(", ")}), "bad"); else note("kiNote", L("Gespeichert."), "ok");
      renderAI();
    } else if(t.id==="kiBaseline"){ try{ if(t.checked) localStorage.removeItem("bl.coach.guthaben.aus"); else localStorage.setItem("bl.coach.guthaben.aus", "1"); }catch(e){} saved(await BL.config.save({ai:{provider:t.checked ? "baseline" : "anthropic"}})); note("kiNote", "", ""); }
    else if(t.id==="kiTone"){ saved(await BL.config.save({ai:{tone:t.value}})); }
    else if(t.id==="kiVerb"){ saved(await BL.config.save({ai:{verbosity:t.value}})); }
    else if(t.id==="kiMax"){ var mx = await BL.config.save({ai:{maxTokens:Number(t.value)}}); saved(mx); if(mx.dropped && mx.dropped.length) { note("kiNote", L("Das Limit muss zwischen 256 und 64000 liegen."), "bad"); renderAI(); } }
    else if(t.id==="kiAuto"){ saved(await BL.config.save({ai:{autoConfig:t.checked}})); }
    else if(t.id==="kiDirekt"){ saved(await BL.config.save({ai:{direktEintraege:t.checked}})); }
    else if(t.id==="unSys"){ var us = await BL.config.save({units:{system:t.value}}); saved(us); note("unNote", L("Gespeichert."), "ok"); }
    else if(t.dataset.unit){ var uo = {}; uo[t.dataset.unit] = t.value; var ur = await BL.config.save({units:uo}); saved(ur); note("unNote", L("Gespeichert."), "ok"); }
    else if(t.dataset.unitMarker){ var mo = {marker:{}}; mo.marker[t.dataset.unitMarker] = t.value; var mr2 = await BL.config.save({units:mo}); saved(mr2); note("unNote", L("Gespeichert."), "ok"); }
    else if(t.id==="kiBody"){
      try{ await BL.guard.consent.setKoerperdaten(t.checked); note("kiNote", t.checked ? L("Der Coach darf Körperwerte lesen.") : L("Der Coach liest keine Körperwerte mehr."), "ok"); }
      catch(x){ note("kiNote", (x && x.message) || L("Erst die Einwilligung erteilen."), "bad"); }
      renderAI();
    }
    else if(t.id==="clBody"){
      try{ await BL.cloud.setKoerperdaten(t.checked); note("clNote", L(t.checked ? "cloud.koerper.an" : "cloud.koerper.aus"), "ok"); }
      catch(x){ note("clNote", (x && x.message) || L("cloud.koerper.voraus"), "bad"); }
      renderCL();
    }
    else if(t.id==="exFile"){
      var f = t.files && t.files[0]; if(!f) return;
      var rd = new FileReader();
      rd.onload = function(){ $("exTxt").value = String(rd.result||""); note("exNote",L("Datei geladen – mit „Aus Textfeld importieren“ übernehmen."),""); };
      rd.onerror = function(){ note("exNote",L("Datei nicht lesbar."),"bad"); };
      rd.readAsText(f); t.value = "";
    }
  });
  BL.on("config", function(c){ cfg = c; renderAll(false); });
  BL.on("lang:pending", function(){
    var b = $("langPending"); if(!b) return;
    b.innerHTML = '<span></span> <button class="btn ghost sm" type="button" id="langReload"></button>';
    b.firstChild.textContent = L("Die gewählte Sprache wird nach dem Neuladen aktiv.");
    $("langReload").textContent = L("Neu laden"); b.hidden = false;
    $("langReload").addEventListener("click", function(){ location.reload(); });
  });
  BL.on("cloud:state", function(){ renderCL(); renderWipeCloud(); renderAI(); });
  /* Rückkehr von der Schlüsselseite: Hinweis zum Einfügen (die Zwischenablage wird nie von selbst gelesen) */
  BL.on("app:resume", async function(){
    if(!keyOpenedAt || Date.now() - keyOpenedAt > 30 * 60 * 1000 || !$("kiKey") || !$("kiKey").offsetParent) return;
    keyOpenedAt = 0;
    try{
      if(curProv() !== "anthropic" || (await BL.ai.hasKey("anthropic"))) return;
      BL.ui.toast(L("Schlüssel kopiert? Hier einfügen."), {action:{label:L("Einfügen"), onTap:pasteKey}, ms:8000});
    }catch(e){}
  });
  BL.on("cloud:coach", function(){ renderAI(); });
  BL.on("lang", function(){ renderCL(); renderWipeCloud(); });
  BL.on("theme", renderTheme);
  if(BL.premium && typeof BL.premium.onChange === "function") BL.premium.onChange(function(){ renderPR(); }); else BL.on("premium", function(){ renderPR(); });
  renderAll(true);
  try{ BL.i18n.apply(root.querySelector(".wrap")); }catch(e){}
