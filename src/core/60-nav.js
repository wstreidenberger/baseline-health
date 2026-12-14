/* ===================================================================
   5. HÜLLE: App-Bar (Titel, Kontext, Aktionen, Profil-Knopf), Dock mit fünf Plätzen, Mini-Leiste, Shadow-Root je Modul, Routing
   Redesign R1 (PLAN-REDESIGN 4.1, 5.0, 6.2) und Plan 1.7: Dock = Heute + bis zu drei gewählte Bereiche (config/ui.dock) + Coach. Alles Übrige liegt unter Mehr (Token "profil"). App-Bar: Lupe (#ab-suche), höchstens eine Bereichs-Aktion, Mehr-Knopf.
   Token-Schreibweise: "training", "training:train" (Unteransicht) und Hash "#training/train". BL.nav.go(token, opts) reicht opts per BL.emit("view", token, opts) weiter.
   =================================================================== */
var D = document;
var PANES = {ov:{}, zl:{}, pz:{}, hc:{}, tl:{}, er:{}, sp:{}, pf:{}, bw:{}, co:{}, fo:{}, st:{}, im:{}, pr:{}};
/* Token (Hash) -> [Pane, Tab-Schlüssel]. Der Tab-Schlüssel ist der Modulschlüssel der Konfiguration (Sichtbarkeit, Dock-Markierung) oder "profil" (immer erlaubt, liegt unter Profil & Mehr). */
var VIEW = {uebersicht:["ov","uebersicht"], ziele:["zl","ziele"], koerper:["pz","koerper"], abruf:["hc","profil"], training:["tl","training"], ernaehrung:["er","ernaehrung"],
  supplements:["sp","supplements"], pflege:["pf","pflege"], blutwerte:["bw","blutwerte"], coach:["co","coach"], fotos:["fo","fotos"], einstellungen:["st","einstellungen"],
  "import":["im","profil"], profil:["pr","profil"]};
/* Titel für Ansichten, die kein Modul der Konfiguration sind */
var VIEW_TITLE = {"import":"Sicherung & Import", profil:"Mehr"};
/* Symbole der Dock-Plätze (Sprite in shell/index.html) und kurze Beschriftungen für lange Namen */
var NAV_ICON = {uebersicht:"heute", training:"training", koerper:"koerper", ernaehrung:"ernaehrung", supplements:"supplements", pflege:"pflege", blutwerte:"blutwerte", ziele:"ziele", coach:"coach", protokolle:"protokolle"};
var DOCK_SHORT = {"Körper & Schlaf":"Körper", "Einstellungen":"Einstell."};
/* Tabs, die ohne Eintrag in der Konfiguration immer erreichbar sind (BL.nav.register ergänzt hier nichts, "profil" deckt neue Bereiche ab) */
var ALWAYS_ALLOWED = {einstellungen:1, profil:1};
/* Breite Module (Raster, Tafeln) bekommen eine breitere Seitenspalte */
var WIDE = {ov:1, pz:1, er:1, sp:1, pf:1, bw:1};
var NARROW = {tl:1, pr:1};   /* Training und Profil: Handy-Spalte, auch am Rechner */
/* Zusatzangaben aus BL.nav.register (group für „Mehr“, subs für die Suche, hub ab Stufe B2) */
var META = {};
/* Reiter der Kernbereiche für die Suche (Schlüssel verifiziert am 07.11.2026); Labels = deutsche Quelltext-Schlüssel */
var SUBS = {
  koerper:      [["erholung","Erholung"],["schlaf","Schlaf"],["masse","km.seg.masse"],["daten","Daten"],["zonen","pz.zonen.karte"]],
  blutwerte:    [["werte","bw.tab.werte"],["altersuhren","bw.tab.altersuhren"],["report","bw.tab.report"]],
  training:     [["train","Start"],["hist","Verlauf"],["plan","Plan"]],   /* 2.37.0: „Plan“ statt „Protokoll“ (die Protokoll-Leiste steht schon oben) */
  ernaehrung:   [["heute","Heute"],["verlauf","Verlauf"],["plan","pk.tab.protokoll"],["lebensmittel","Lebensmittel"],["einkaeufe","Einkäufe"],["vorschlaege","Vorschläge"]],
  supplements:  [["heute","Heute"],["aktuell","Aktuell"],["verwalten","Verwalten"],["injektionen","Injektionen"]],
  pflege:       [["heute","Heute"],["routinen","pf.tab.routinen"],["produkte","pf.tab.produkte"],["verlauf","Verlauf"]],
  koerpermasse: [["masse","km.seg.masse"],["dexa","km.seg.dexa"]],
  checkin:      [["checkin","Check-in"],["verlauf","Verlauf"]],
  cloud:        [["cloud","Cloud"],["claude","Claude"],["chatgpt","ChatGPT"],["mehr","Mehr"]]
};
var cur = null, curSub = null, enterTimer = null, stack = [], booted = false, firstDone = true, pendingShow = null;
/* Übersetzen (core/15-i18n.js). Quelltext-Schlüssel: der deutsche Text; Namensraum-Schlüssel mit Rückfall auf den deutschen Text, solange die Sprachdateien laden.
   Bereiche, deren Skripte später Text einfügen, bekommen zusätzlich einen Beobachter (st, ov, pr gehören dem Hüllen-Agenten; andere Module übersetzen selbst über BL.t). */
var I18N_WATCH = {st:1, ov:1, pr:1};
function tt(s, p){ return BL.t ? BL.t(s, p) : s; }
function tn(key, fallback){
  if(BL.i18n && BL.i18n.tn) return BL.i18n.tn(key, fallback);   /* ohne Eintrag in der Liste der fehlenden Texte */
  var v = BL.t ? BL.t(key) : key; return v === key ? fallback : v;
}
var sess = {open:false, title:"", rest:null}, badges = {}, coachOpen = 0;

/* document-Ersatz für ein Modul: Abfragen laufen im Shadow-Root, Rest an das echte document */
function mkDoc(root, bodyEl){
  return {
    getElementById: function(id){ return root.getElementById(id); },
    querySelector: function(s){ return root.querySelector(s); },
    querySelectorAll: function(s){ return root.querySelectorAll(s); },
    elementFromPoint: function(x, y){ return root.elementFromPoint ? root.elementFromPoint(x, y) : D.elementFromPoint(x, y); },
    createElement: function(t, o){ return D.createElement(t, o); },
    createElementNS: function(n, t){ return D.createElementNS(n, t); },
    createTextNode: function(t){ return D.createTextNode(t); },
    createDocumentFragment: function(){ return D.createDocumentFragment(); },
    addEventListener: function(){ return D.addEventListener.apply(D, arguments); },
    removeEventListener: function(){ return D.removeEventListener.apply(D, arguments); },
    get activeElement(){ return root.activeElement; },
    get body(){ return bodyEl || D.body; },
    get documentElement(){ return D.documentElement; },
    get visibilityState(){ return D.visibilityState; },
    get hidden(){ return D.hidden; }
  };
}

function start(k){
  if(PANES[k] && !PANES[k].root) mount(k);   /* Tempo 05.12.2026: Bereiche werden erst beim ersten Gebrauch eingehängt */
  var p = PANES[k]; if(!p || p.started || !p.root) return; p.started = true;
  /* Vorlage übersetzen (Textknoten und Attribute, deren deutscher Text ein bekannter Schlüssel ist), bevor das Modulskript sie liest */
  try{ if(BL.i18n){ if(I18N_WATCH[k]) BL.i18n.watch(p.root); else BL.i18n.apply(p.root); } }catch(e){ console.error("Bereich " + k + ": Übersetzung der Vorlage", e); }
  /* Zweiter Parameter der Module („claude“): Capabilities des Artifacts gibt es nicht mehr; BL.compat meldet das einheitlich */
  var compat = BL.compat || {use: function(){ return Promise.reject({code:"capability_removed"}); }};
  try{ window.__panes[k](mkDoc(p.root, p.bodyEl), compat); }
  catch(e){ console.error("Bereich " + k + " konnte nicht starten", e); }
  /* Segmente (data-panels), data-sheet/data-info-Auslöser und Einstellungs-Unterseiten bindet die Hülle (core/62-ui.js) */
  try{ if(BL.ui && BL.ui.wire) BL.ui.wire(p.root, k); }catch(e){ console.error("Bereich " + k + ": Oberfläche konnte nicht gebunden werden", e); }
}
/* "training:train" / "training/train" -> ["training","train"] */
function split(spec){
  var s = String(spec == null ? "" : spec).replace(/^#/, ""), i = s.search(/[:\/]/);
  return i < 0 ? [s, null] : [s.slice(0, i), s.slice(i + 1) || null];
}
function moduleOf(token){ var v = VIEW[split(token)[0]]; return v ? v[1] : null; }
function paneOf(token){ var v = VIEW[split(token)[0]]; return v ? v[0] : null; }
function visibleKeys(){
  var c = BL.config.get();
  return Object.keys(c.modules).filter(function(k){ return BL.config.zeigt(k, c); }).sort(function(a,b){ return c.modules[a].order - c.modules[b].order; });
}
function isAllowed(token){
  var m = moduleOf(token); if(!m) return false;
  /* Paket A (E10): Sprungziele ausgeblendeter Bereiche sind nicht erlaubt, auch die immer erlaubten mit Reiter „profil“ (Check-in, EEG, Report …) */
  if(BL.bereiche && !BL.bereiche.tokenAn(token)) return false;
  if(ALWAYS_ALLOWED[m]) return true;
  var c = BL.config.get(); return BL.config.zeigt(m, c);
}
/* Bereich, der einen Sprung blockiert (Hinweis E10), sonst null. Nur Bereiche, die ausgeblendet sind; ein ausgeblendeter Haken eines Moduls bleibt stiller Rückfall wie bisher. */
function blockedArea(token){
  var m = moduleOf(token); if(!m || !BL.bereiche) return null;
  var b = BL.bereiche.vonToken(token) || BL.bereiche.vonModul(m);
  return b && !BL.bereiche.an(b) ? b : null;
}
function hintBlocked(b){
  try{
    if(!BL.ui || !BL.ui.toast) return;
    var name = BL.bereiche ? BL.bereiche.name(b) : b;
    BL.ui.toast(tn("bereiche.hinweis.aus", "{bereich} ist ausgeblendet. Einschalten unter Einstellungen, Bereiche.").replace("{bereich}", name),
      {action: {label: tn("bereiche.einschalten", "Einschalten"), onTap: function(){ BL.nav.go("einstellungen", {sub: "bereiche"}); }}, ms: 7000});
  }catch(e){ console.error(e); }
}
function dock(){ try{ return BL.config.dockKeys(); }catch(e){ return ["uebersicht"]; } }
function isRoot(token){ return dock().indexOf(moduleOf(token)) >= 0; }
function home(){ return dock()[0] || visibleKeys()[0] || "uebersicht"; }
/* Standardnamen der Module werden übersetzt (Schlüssel module.<k>); selbst vergebene Namen bleiben, wie sie sind */
function labelOf(k){
  var c = BL.config.get(), raw, def;
  if(k === "protokolle" && !c.modules[k]) return VIEW_TITLE[k] ? tt(VIEW_TITLE[k]) : tn("pk.nav", "Protokolle");
  if(k==="einstellungen"){ raw = (c.modules.einstellungen && c.modules.einstellungen.label) || "Einstellungen"; def = "Einstellungen"; }
  else { raw = (c.modules[k] && c.modules[k].label) || k; var d = (BL.config.moduleDefaults || []).filter(function(x){ return x[0] === k; })[0]; def = d ? d[1] : null; }
  return def != null && raw === def && BL.i18n && BL.i18n.isReady() ? tn("module." + k, raw) : raw;
}
/* Kurzform für das Dock (lange Namen in anderen Sprachen): module.<k>.short, sonst der volle Name */
/* Ein selbst vergebener Name hat Vorrang vor dem Kurznamen (1.7) */
function dockLabel(k, lbl){
  if(DOCK_SHORT[lbl]) return tt(DOCK_SHORT[lbl]);
  try{
    var c = BL.config.get(), raw = c.modules[k] && c.modules[k].label, d = (BL.config.moduleDefaults || []).filter(function(x){ return x[0] === k; })[0];
    if(raw && d && raw !== d[1]) return lbl;
  }catch(e){}
  return tn("module." + k + ".short", lbl);
}
function titleOf(token){
  token = split(token)[0];
  if(token === "import" && BL.firstRun && !firstDone) return tt("Daten importieren");
  if(token === "abruf") return tn("mehr.row.abruf", "Geräte & Gesundheitsdaten");   /* Name der Zeile in „Mehr“ gilt */
  if(VIEW_TITLE[token]) return tt(VIEW_TITLE[token]);
  var k = moduleOf(token); return k && k !== "profil" ? labelOf(k) : tt("Mehr");
}

/* ---------- App-Bar: Titel mit Marker-Sweep, Kontextzeile, Bereichs-Aktionen, Profil-Knopf ---------- */
function icon(name){ return (BL.ui && BL.ui.icon) ? BL.ui.icon(name) : ""; }
var barActs = [];
/* Titel auf Heute (D2): Wochentag und Datum in der Sprache der App, z. B. „Dienstag, 10. November“ */
function datumLang(){
  try{ var n = new Date(), I = BL.i18n; return new Intl.DateTimeFormat(I ? I.locale() : "de-DE", {weekday:"long", day:"numeric", month:"long"}).format(n); }catch(e){ return ""; }
}
function datumKurz(){
  try{
    var n = new Date();
    var I = BL.i18n;
    return I ? new Intl.DateTimeFormat(I.locale(), {weekday:"short"}).format(n).replace(".", "") + ", " + I.date(n, "monthday")
      : n.toLocaleDateString("de-DE", {weekday:"short"}).replace(".", "") + ", " + n.toLocaleDateString("de-DE", {day:"numeric", month:"short"});
  }catch(e){ return ""; }
}
/* Titel der App-Bar (NP-1): Umbruch nur an Wortgrenzen. Ist ein einzelnes Wort breiter als der Titel, wird die Schrift kleiner; reicht auch die kleinste Stufe nicht, endet der Titel mit Ellipse statt mitten im Wort zu brechen. */
var fitCv = null;
function fitTitle(){
  var h = D.getElementById("brand"); if(!h) return;
  var ab = D.querySelector(".appbar .ab-r");
  if(ab){   /* Knöpfe behalten ihren Platz, nur die Kontextzeile gibt nach */
    ab.style.minWidth = ""; var sum = 0, n = 0;
    Array.prototype.forEach.call(ab.children, function(k){ if(k.classList.contains("ctx") || !k.getClientRects().length) return; sum += Math.max(k.getBoundingClientRect().width, k.scrollWidth); n++; });
    if(sum) ab.style.minWidth = Math.ceil(sum + 8 * Math.max(0, n - 1)) + "px";
  }
  h.style.fontSize = ""; h.classList.remove("fit-clip");
  var txt = h.textContent || "", w = h.clientWidth; if(!txt || !w) return;
  try{
    fitCv = fitCv || D.createElement("canvas");
    var g = fitCv.getContext("2d"), cs = getComputedStyle(h), base = parseFloat(cs.fontSize) || 21.6, ls = parseFloat(cs.letterSpacing) || 0;
    var words = txt.split(/\s+/).filter(Boolean);
    function widest(px){
      g.font = cs.fontStyle + " " + cs.fontWeight + " " + px + "px " + cs.fontFamily;
      return words.reduce(function(m, x){ return Math.max(m, g.measureText(x).width + ls * (px / base) * x.length); }, 0);
    }
    var px = base, min = Math.max(13, base * 0.62);
    while(px > min && widest(px) > w - 8) px -= 0.5;
    if(px < base) h.style.fontSize = px + "px";
    if(widest(px) > w - 8) h.classList.add("fit-clip");
  }catch(e){}
}
function renderHead(animate){
  var c = BL.config.get(), nameEl = D.getElementById("brand-name"), h = D.getElementById("brand");
  if(nameEl) nameEl.textContent = (c.labels && c.labels.brand) || "Baseline";
  if(!h || !cur) return;
  var title = cur === "uebersicht" ? (datumLang() || titleOf(cur)) : titleOf(cur);
  h.classList.toggle("is-date", cur === "uebersicht");
  /* Seit D2 ohne Marker-Sweep: .mark ist nur noch der Rahmen des Titeltextes.
     Hat jemand den Inhalt von #brand überschrieben (Alt-Code setzte dort den Namen), wird er hier wiederhergestellt. */
  var m = h.querySelector(".mark");
  if(animate || !m || m.textContent !== title){
    h.textContent = ""; m = D.createElement("span"); m.className = "mark"; m.textContent = title; h.appendChild(m);
  }
  renderBack();
  try{ if(BL.beta) BL.beta.kopf(cur); }catch(e){ console.error(e); }   /* Beta-Marke vor fitTitle, damit der Titel mit ihr passt */
  renderBar();
}
/* 2.37.0 (M-2): „‹“ links in der App-Bar auf jeder Unterseite (nicht auf den Dock-Plätzen und nicht auf „Mehr“). Gleicher Weg wie die Android-Zurück-Taste (shell/boot.js): Blatt oder Einstellungs-Unterseite zuerst, dann eine Ebene zurück. Ohne pushState: im Artifact-Rahmen ungetestet. */
function renderBack(){
  var b = D.getElementById("ab-back"); if(!b) return;
  var show0 = !!cur && !isRoot(cur) && cur !== "profil";
  b.hidden = !show0;
  /* Platz in der App-Bar: auf Unterseiten ersetzt „‹“ die Lupe (Suche bleibt auf den Dock-Seiten und in „Mehr“), so bleibt der Titel einzeilig */
  var su = D.getElementById("ab-suche"); if(su) su.hidden = show0;
  if(!show0) return;
  var lbl = tn("nav.zurueck", "Zurück");
  b.setAttribute("aria-label", lbl);
  if(!b.firstChild) b.innerHTML = icon("zurueck");
}
/* Kontextzeile und Aktionen des aktuellen Bereichs (die Module setzen sie über BL.ui.setContext/setAction) */
function fitAll(){ fitTitle(); try{ if(BL.beta) BL.beta.titel(fitTitle); }catch(e){ console.error(e); } }   /* Beta-Marke (BM-1): nach fitTitle, nur mit Marke */
function renderBar(){ renderBar0(); fitAll(); }
window.addEventListener("resize", function(){ fitAll(); });
function renderBar0(){
  var ctxEl = D.getElementById("brand-mod"), box = D.getElementById("appbar-action");
  var pane = cur ? paneOf(cur) : null, st = (BL.ui && BL.ui.barState && pane) ? BL.ui.barState(pane) : {actions:[], ctx:""};
  if(ctxEl) ctxEl.textContent = st.ctx || "";
  if(!box) return;
  /* Regel (Plan 1.7, Nr. 4): neben Lupe und Mehr-Knopf höchstens eine Bereichs-Aktion; weitere Einträge gehören in deren Blatt.
     Abweichung vom Plan: Die Regel gilt, sobald die Suche (BL.search, Paket A2) im Build ist. Ohne Suche bleiben bis zu zwei Aktionen, damit Blutwerte
     („…“ mit CSV und Arzt-Report) in einem Zwischenstand ohne A2 nichts verliert. */
  var capActs = (BL.search && BL.search.open) ? 1 : 2;
  if(st.actions.length > capActs){ try{ console.warn("App-Bar: nur " + capActs + " Bereichs-Aktion(en) neben der Suche; Bereich " + pane); }catch(e){} }
  barActs = st.actions.slice(0, capActs);
  box.textContent = "";
  barActs.forEach(function(a, i){
    var b = D.createElement("button"); b.type = "button"; b.className = "ab-btn" + (a.text ? " txt" : ""); b.setAttribute("data-act", String(i));
    var lbl = tt(a.label || a.text || a.icon || "Aktion"); b.setAttribute("aria-label", lbl);
    if(a.text) b.textContent = tt(a.text); else b.innerHTML = icon(a.icon || "plus");
    if(a.badge){ var d = D.createElement("i"); d.className = "bdg"; b.appendChild(d); }
    box.appendChild(b);
  });
}
function profilInitial(){
  var name = "";
  try{
    var a = BL.profiles && BL.profiles.active && BL.profiles.active();
    name = typeof a === "string" ? a : (a && (a.name || a.title)) || "";
  }catch(e){}
  if(!name){ try{ name = (BL.config.get().profile.name || ""); }catch(e){} }
  var ch = Array.from(String(name).trim())[0];
  return ch && /\p{L}/u.test(ch) ? ch.toLocaleUpperCase(BL.i18n ? BL.i18n.locale() : "de-DE") : "";
}
function renderProfil(){
  var b = D.getElementById("ab-profil"); if(!b) return;
  b.setAttribute("data-tab", "profil");
  b.setAttribute("aria-label", tt("Mehr"));
  var sb = D.getElementById("ab-suche"); if(sb){ sb.setAttribute("aria-label", tn("dock.suche", "Suchen")); if(!sb.firstChild) sb.innerHTML = icon("suche"); }
  /* V5 (22.11.): Menü-Symbol statt Initiale, damit der Knopf als „Mehr“ erkennbar ist. Die Initiale des Profils bleibt als kleines Abzeichen (Profilwechsel). */
  var ini = profilInitial();
  b.innerHTML = icon("menue") + (ini ? '<i class="ab-ini" aria-hidden="true"></i>' : "");
  if(ini) b.querySelector(".ab-ini").textContent = ini;
  var tab = cur ? moduleOf(cur) : null;
  if(cur && dock().indexOf(tab) < 0) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
}

/* ---------- Dock: fünf feste Plätze ---------- */
function badgeOn(k){ return k === "training" ? (sess.open || !!badges.training) : k === "coach" ? (coachOpen > 0 || !!badges.coach) : !!badges[k]; }
function renderTabs(){
  var box = D.getElementById("tabs"); if(!box) return;
  var keys = dock(), sel = cur ? moduleOf(cur) : null;
  box.innerHTML = "";
  keys.forEach(function(k){
    var b = D.createElement("button"), lbl = labelOf(k);
    b.className = "dk"; b.type = "button"; b.setAttribute("role", "tab"); b.id = "tab-" + k; b.setAttribute("data-tab", k);
    b.setAttribute("aria-selected", String(k === sel)); b.tabIndex = (k === sel) ? 0 : -1; b.setAttribute("aria-label", lbl);
    b.innerHTML = icon(NAV_ICON[k] || "heute");
    var sp = D.createElement("span"); sp.textContent = dockLabel(k, lbl); b.appendChild(sp);
    if(badgeOn(k)){ var d = D.createElement("i"); d.className = "bdg"; d.setAttribute("aria-hidden", "true"); b.appendChild(d); b.setAttribute("aria-label", lbl + (k === "training" ? ", " + tt("Einheit offen") : k === "coach" ? ", " + tt("offene Vorschläge") : "")); }
    box.appendChild(b);
  });
  /* Roving-Tabindex: genau ein Eintrag ist per Tab erreichbar (aktiv, sonst der erste) */
  if(box.firstChild && !box.querySelector('[tabindex="0"]')) box.firstChild.tabIndex = 0;
  renderProfil();
}

/* ---------- Dock aus in der Einheit (D3 T): Training meldet per "tl:dock", ob eine Einheit angezeigt wird. Das Dock ist dann weg (display:none: nicht fokussierbar, für Screenreader weg),
   aber nur, solange der Bereich Training aktiv ist; jeder andere Weg (Suche, Link, Zurück, Hash) bringt es sofort wieder (show() ruft applyDock). ---------- */
var tlLive = false, restLast = 0, restMax = 0;
function applyDock(){
  var dk = D.getElementById("dock"); if(!dk) return;
  var off = !!tlLive && !!cur && paneOf(cur) === "tl";
  D.documentElement.toggleAttribute("data-tllive", off);     /* 2.38.0: schlanke App-Bar während einer laufenden Einheit (shell.css) */
  if(off){ dk.setAttribute("data-off", ""); dk.setAttribute("aria-hidden", "true"); dk.inert = true; D.documentElement.style.setProperty("--dockh", "0px"); }
  else if(dk.hasAttribute("data-off")){ dk.removeAttribute("data-off"); dk.removeAttribute("aria-hidden"); dk.inert = false; D.documentElement.style.setProperty("--dockh", Math.max(dk.offsetHeight, Math.round(window.innerHeight - dk.getBoundingClientRect().top)) + "px"); }
  renderMini();
}

/* ---------- Mini-Leiste: offene Trainingseinheit, solange ein anderer Bereich aktiv ist ---------- */
function mmss(sec){ sec = Math.max(0, Math.round(sec)); return Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0"); }
function renderMini(){
  var mb = D.getElementById("minibar"); if(!mb) return;
  var on = sess.open && !!cur && paneOf(cur) !== "tl";
  mb.hidden = !on;
  if(on){
    var t = D.getElementById("minibar-t");
    if(t){
      t.textContent = "";
      var b = D.createElement("b"); b.textContent = tt("Training läuft"); t.appendChild(b);
      var rest = typeof sess.rest === "number" ? tt("Pause") + " " + mmss(sess.rest) : (sess.rest ? String(sess.rest) : "");
      var more = [sess.title, rest].filter(Boolean).join(" · ");
      if(more){ var s = D.createElement("span"); s.textContent = " · " + more; t.appendChild(s); }
    }
    /* kleiner Pausen-Ring (bl2-ringtimer, D3 T) statt des Punkts, solange eine Pause läuft; Gesamtdauer = größter Rest dieser Pause */
    var dot = mb.querySelector(".mdot");
    if(dot){
      if(typeof sess.rest === "number" && sess.rest > 0 && BL.ui && BL.ui.v2 && BL.ui.v2.ringtimer){
        if(sess.rest > (restLast || 0) || !restMax) restMax = sess.rest;
        restLast = sess.rest;
        dot.className = "mdot rt"; dot.innerHTML = BL.ui.v2.ringtimer({rest: sess.rest, total: restMax, lauf: true, innen: true, groesse: 26, text: ""});
      } else { restLast = 0; restMax = 0; if(dot.className !== "mdot"){ dot.className = "mdot"; dot.innerHTML = ""; } }
    }
  }
  try{ D.documentElement.style.setProperty("--minih", on && mb.offsetHeight ? (mb.offsetHeight + 8) + "px" : "0px"); }catch(e){}
}

/* ---------- Ansicht wechseln ---------- */
function show(spec, opts){
  /* Solange die Sprachdateien laden (wenige Millisekunden beim Start), merkt sich die Hülle nur die letzte Anfrage: Module rendern ihre Vorlagen einmal und sollen sie gleich in der richtigen Sprache sehen */
  if(BL.i18n && !BL.i18n.isReady()){ pendingShow = [spec, opts]; return; }
  opts = opts || {};
  var sp = split(spec), token = sp[0], sub = opts.sub || sp[1] || null;
  var blocked = VIEW[token] ? blockedArea(token) : null;
  if(!VIEW[token] || !isAllowed(token)){ token = home(); sub = null; }
  var v = VIEW[token], prev = cur;
  if(BL.ui && BL.ui.closeAll) BL.ui.closeAll();
  /* Rückwärtsstapel: Dock-Plätze sind Wurzeln (Stapel leeren), alles andere merkt sich, woher man kam */
  if(!opts.back){
    if(isRoot(token)) stack = [];
    else if(prev && prev !== token && stack[stack.length - 1] !== prev){ stack.push(prev); if(stack.length > 12) stack.shift(); }
  }
  Object.keys(PANES).forEach(function(k){ var h = D.getElementById("host-" + k); if(h) h.hidden = (k !== v[0]); });
  cur = token; curSub = sub;
  renderTabs();
  renderHead(true);
  var app = D.getElementById("app"); if(app){ if(WIDE[v[0]]) app.setAttribute("data-wide", ""); else app.removeAttribute("data-wide"); if(NARROW[v[0]]) app.setAttribute("data-narrow", ""); else app.removeAttribute("data-narrow"); }
  try{ history.replaceState(null, "", "#" + token + (sub ? "/" + sub : "")); }catch(e){}
  /* Eintrittsanimation der Karten: einmal beim Öffnen eines Bereichs (components.css: :host([data-enter]) .card) */
  var host = D.getElementById("host-" + v[0]);
  if(host){ host.setAttribute("data-enter", ""); clearTimeout(enterTimer); enterTimer = setTimeout(function(){ host.removeAttribute("data-enter"); }, 900); }
  start(v[0]);
  applyDock();
  renderMini();
  opts = Object.assign({}, opts, {sub: sub});      /* sub auch dann gesetzt, wenn die Unteransicht im Token steckt ("training:train") */
  /* E10: Sprung in einen ausgeblendeten Bereich landet auf Heute und sagt es (kein stiller Fehlschlag) */
  if(blocked) hintBlocked(blocked);
  BL.emit("view", token, opts);
  if(sub) BL.emit("view:sub", {pane: v[0], token: token, sub: sub, opts: opts});
}

BL.nav = {
  render: function(){ renderTabs(); renderHead(false); renderMini(); if(cur && !isAllowed(cur)) show(cur); },
  renderBar: renderBar,
  /** BL.nav.go("training"), go("training:train"), go("koerper", {sub:"schlaf"}), go("coach", {prompt:"…"}); opts gehen als zweite Nutzlast an das Ereignis "view". */
  go: function(token, opts){ show(token, opts); window.scrollTo(0, 0); },
  /** Eine Ebene zurück: Stapel der zuletzt besuchten Ansichten, sonst Heute. false, wenn schon Heute (Aufrufer beendet die App). */
  back: function(){
    var t, n = 0;
    while(stack.length && n++ < 20){
      t = stack.pop();
      if(t !== cur && VIEW[t] && isAllowed(t)){ show(t, {back:true}); window.scrollTo(0, 0); return true; }
    }
    var h = home();
    if(cur && cur !== h && !(cur === "uebersicht" && h === "uebersicht")){ show(h, {back:true}); window.scrollTo(0, 0); return true; }
    return false;
  },
  /** Neuen Bereich anmelden (vor BL.boot() aus einer Kern-Datei oder danach): {pane, token, tab="profil", title, wide?}. Host (host-<pane>) und Vorlage (tpl-<pane>) müssen im Build existieren. */
  register: function(o){
    if(!o || !o.pane || !o.token) throw new Error("BL.nav.register: pane und token sind Pflicht");
    if(!PANES[o.pane]) PANES[o.pane] = {};
    VIEW[o.token] = [o.pane, o.tab || "profil"];
    if(o.title) VIEW_TITLE[o.token] = o.title;
    META[o.token] = {group: o.group || null, subs: Array.isArray(o.subs) ? o.subs : null, hub: o.hub || null};
    if(o.wide) WIDE[o.pane] = 1;
    if(booted) mount(o.pane);
  },
  /** Zusatzangaben eines Tokens aus BL.nav.register: {group, subs, hub} (leer, wenn nicht angegeben) */
  meta: function(token){ return META[split(token)[0]] || {group:null, subs:null, hub:null}; },
  /** Reiter eines Tokens für die Suche: [{sub, label}] (Kernmodule aus SUBS, sonst die Angabe von register); Labels sind deutsche Quelltext-Schlüssel */
  subs: function(token){
    var t = split(token)[0], m = moduleOf(t), list = SUBS[t] || SUBS[m] || (META[t] && META[t].subs) || [];
    return list.map(function(x){ return Array.isArray(x) ? {sub:x[0], label:x[1]} : {sub:x.sub, label:x.label}; });
  },
  /** Alle bekannten Tokens: [{token, pane, tab, title, allowed}] (Titel übersetzt) */
  tokens: function(){
    return Object.keys(VIEW).map(function(t){ return {token:t, pane:VIEW[t][0], tab:VIEW[t][1], title:titleOf(t), allowed:isAllowed(t)}; });
  },
  start: start,
  current: function(){ return cur; },
  currentSub: function(){ return curSub; },
  currentPane: function(){ return cur ? paneOf(cur) : null; },
  root: function(k){ if(booted && PANES[k] && !PANES[k].root) mount(k); return PANES[k] && PANES[k].root; },
  /** nur bereits eingehängte Bereiche (null = noch nie gebraucht; "pane:mount" meldet das Einhängen) */
  roots: function(){ var o = {}; Object.keys(PANES).forEach(function(k){ o[k] = PANES[k].root || null; }); return o; },
  moduleOf: moduleOf,
  dockKeys: dock,
  titleOf: titleOf,
  /** Anzeigename eines Moduls (Standardnamen übersetzt, selbst vergebene Namen unverändert) */
  labelOf: labelOf,
  /** Punkt am Dock-Eintrag (Modulschlüssel). "training" und "coach" setzt die Hülle selbst (tl:session, offene Coach-Vorschläge). */
  setBadge: function(k, on){ badges[k] = !!on; renderTabs(); },
  ALWAYS_ALLOWED: ALWAYS_ALLOWED
};

function mount(k){
  var p = PANES[k]; if(!p || p.root) return;
  var host = D.getElementById("host-" + k), tpl = D.getElementById("tpl-" + k); if(!host || !tpl) return;
  var root = host.attachShadow({mode:"open"});
  var comp = D.getElementById("tpl-comp"); if(comp) root.appendChild(comp.content.cloneNode(true));   /* gemeinsames Komponenten-CSS vor dem Modul-CSS (Reihenfolge wie vorher in einer Datei) */
  root.appendChild(tpl.content.cloneNode(true));
  p.root = root;
  p.bodyEl = root.querySelector(".bodyp") || null;
  try{ if(BL.ortLinks) BL.ortLinks.watch(root); }catch(e){}   /* B9: Orte in Hinweistexten werden Links (core/63-ortlinks.js) */
  root.addEventListener("click", function(e){
    var a = e.target.closest && e.target.closest("[data-goto]");
    if(a){ e.preventDefault(); BL.nav.go(a.getAttribute("data-goto")); }
  });
  if(booted){ try{ BL.emit("pane:mount", k); }catch(e){ console.error(e); } }
}

function refreshCoach(){
  try{
    if(!BL.guard || !BL.guard.proposals) return;
    BL.guard.proposals.list().then(function(l){
      var n = l.filter(function(p){ return p.status === "offen" && p.herkunft !== "cloud"; }).length;   /* Cloud-Vorschläge zeigt der Bereich „Cloud“ */
      if(n !== coachOpen){ coachOpen = n; renderTabs(); }
    }).catch(function(){});
  }catch(e){}
}

function boot(){
  /* Tempo 05.12.2026: nicht mehr alle 26 Bereiche beim Start einhängen (Vorlage kopieren, Orts-Links suchen: ~0,5 s am Handy), sondern beim ersten Öffnen (start, BL.nav.root) */
  booted = true;
  try{ if(BL.i18n && BL.i18n.isReady()) BL.i18n.apply(D.body); }catch(e){}   /* Hülle (App-Bar, Dock, Mini-Leiste) in der gewählten Sprache; wartet die Sprachdatei noch, übernimmt "i18n:ready" */
  D.addEventListener("click", function(e){
    var t = e.target; if(!t || !t.closest) return;
    var act = t.closest("#appbar-action [data-act]");
    if(act){ var a = barActs[+act.getAttribute("data-act")]; if(a && typeof a.onTap === "function"){ try{ a.onTap(); }catch(x){ console.error(x); } } return; }
    if(t.closest("#ab-back")){ var bev = {handled: false}; try{ BL.emit("back", bev); }catch(x){ console.error(x); } if(!bev.handled) BL.nav.back(); return; }
    if(t.closest("#ab-suche")){ if(BL.search && BL.search.open) BL.search.open({opener: t.closest("#ab-suche")}); return; }
    if(t.closest("#minibar")){ BL.nav.go("training", {sub:"train"}); return; }
    var b = t.closest("[data-tab]");
    if(b && !b.closest("[id^=host-]")){
      var k = b.getAttribute("data-tab");
      show(k); window.scrollTo(0, 0);
    }
  });
  D.addEventListener("keydown", function(e){
    /* Pfeiltasten in der Navigation (tablist) */
    var t = e.target;
    /* „/“ öffnet die Suche (nicht in Eingabefeldern, nicht mit Sondertasten) */
    if(e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && BL.search && BL.search.open){
      var tg = (t && t.tagName) || "", ed = t && (t.isContentEditable || tg === "INPUT" || tg === "TEXTAREA" || tg === "SELECT");
      var ae = D.activeElement; if(ae && ae.shadowRoot && ae.shadowRoot.activeElement){ var sa = ae.shadowRoot.activeElement; if(sa.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(sa.tagName)) ed = true; }
      if(!ed){ e.preventDefault(); BL.search.open({opener: D.getElementById("ab-suche")}); return; }
    }
    if((e.key === "ArrowLeft" || e.key === "ArrowRight") && t && t.classList && t.classList.contains("dk")){
      var all = Array.prototype.slice.call(D.querySelectorAll("#tabs .dk")), j = all.indexOf(t);
      var nx = all[(j + (e.key === "ArrowRight" ? 1 : all.length - 1)) % all.length]; if(nx){ e.preventDefault(); nx.focus(); }
    }
  });
  /* Höhe des Docks für feste Leisten und Scroll-Abstände in den Modulen (--dockh), Höhe der Mini-Leiste (--minih) */
  try{
    var dk = D.getElementById("dock"), mini = D.getElementById("minibar");
    /* schwebendes Dock (D2): --dockh = Abstand vom unteren Rand bis zur Oberkante des Docks, damit feste Leisten und Scroll-Abstände darüber bleiben */
    var setH = function(){ var r = dk.getBoundingClientRect(), h = dk.offsetHeight ? Math.max(dk.offsetHeight, Math.round(window.innerHeight - r.top)) : 0; D.documentElement.style.setProperty("--dockh", h + "px"); renderMini(); };
    setH(); if(window.ResizeObserver){ var ro = new ResizeObserver(setH); ro.observe(dk); if(mini) ro.observe(mini); } else window.addEventListener("resize", setH);
    /* 2.35.0 (B7, Meldung Nutzer 22.11.): Bildschirmtastatur offen (Touch-Gerät, Textfeld fokussiert) -> Klasse „kbd“ an <html>: Dock und Mini-Leiste aus,
       --dockh 0, Eingaben wie die des Coachs liegen direkt über der Tastatur, der Verlauf bleibt darüber scrollbar */
    var isField = function(el){ return !!el && (el.tagName === "TEXTAREA" || el.isContentEditable || (el.tagName === "INPUT" && !/^(button|checkbox|radio|range|submit|reset|file|color|image|hidden)$/i.test(el.type || ""))); };
    var deepActive = function(){ var a = D.activeElement; while(a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement; return a; };
    var coarse = function(){ try{ return window.matchMedia("(pointer:coarse)").matches; }catch(e){ return false; } };
    var kbdCheck = function(){
      var on = coarse() && isField(deepActive()), was = D.documentElement.classList.contains("kbd");
      if(on !== was){ D.documentElement.classList.toggle("kbd", on); setH(); }
    };
    D.addEventListener("focusin", kbdCheck);
    D.addEventListener("focusout", function(){ setTimeout(kbdCheck, 60); });
    BL.nav.kbdCheck = kbdCheck;
  }catch(e){}
  BL.on("config", function(){ renderHead(false); renderProfil(); });
  BL.on("profil:wechsel", function(){ renderProfil(); });
  BL.on("tl:dock", function(off){ tlLive = !!off; applyDock(); });
  BL.on("tl:session", function(s){
    sess = isObj(s) ? {open: !!s.open, title: s.title ? String(s.title) : "", rest: s.rest == null ? null : s.rest} : {open:false, title:"", rest:null};
    renderTabs(); renderMini();
  });
  BL.on("coach:proposal", function(){ refreshCoach(); });
  /* Hash-Navigation: #training, #training/train, #koerper/schlaf wechselt die Ansicht auch ohne Neuladen (Lesezeichen, Verknüpfungen, Tests) */
  window.addEventListener("hashchange", function(){
    var sp = split(location.hash || "");
    if(VIEW[sp[0]] && (sp[0] !== cur || sp[1] !== curSub)){ show(sp[0], {sub: sp[1]}); window.scrollTo(0, 0); }
  });
  var h0 = split(location.hash || "");
  BL.config.load().then(function(){ if(cur && !isAllowed(cur)) show(cur); renderTabs(); }).catch(function(e){ console.error(e); });
  show(VIEW[h0[0]] ? h0[0] : "uebersicht", {sub: VIEW[h0[0]] ? h0[1] : null});
  /* Trainings-Modul, Datenabruf und Pulszonen im Hintergrund starten: Training meldet die offene Einheit (Mini-Leiste, Heute), die beiden anderen aktualisieren sich selbst,
     wenn ihr Stand alt ist. Beim Erststart (Import-Screen aktiv) bleibt das Dock verborgen und alle Starts warten auf "firstrun:done". */
  var late = function(){
    setTimeout(function(){ start("tl"); }, 900);
    setTimeout(function(){ start("hc"); }, 1500);
    setTimeout(function(){ start("pz"); }, 4000);
    setTimeout(refreshCoach, 2500);
  };
  if(BL.firstRun){
    var dockEl = D.getElementById("dock"), bar = D.getElementById("appbar");
    firstDone = false;
    if(dockEl) dockEl.setAttribute("data-firstrun", "");
    if(bar) bar.setAttribute("data-firstrun", "");
    var once = false;
    BL.on("firstrun:done", function(){
      if(once) return; once = true; firstDone = true;
      if(dockEl) dockEl.removeAttribute("data-firstrun");
      if(bar) bar.removeAttribute("data-firstrun");
      renderHead(false); renderMini();
      late();
    });
  } else late();
}
BL.on("i18n:ready", function(){
  try{ if(BL.i18n) BL.i18n.apply(D.body); }catch(e){}
  if(booted){ renderTabs(); renderHead(false); renderMini(); }
  if(pendingShow){ var a = pendingShow; pendingShow = null; show(a[0], a[1]); }
});
BL.boot = boot;
