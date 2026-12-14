/* ===================================================================
   BL.ui – gemeinsame Oberflächen-Bausteine der Hülle und aller Module (Redesign R1/B0, PLAN-REDESIGN 6.1, PLAN-STUFE2 3.1)
   Besitzer: B1 Shell/Core. Läuft nach 60-nav.js; Module rufen BL.ui nur zur Laufzeit auf (nach dem Start ihres Bereichs).

   Kurzüberblick (Vertrag für B2–B4: /home/claude/plan/B0-DONE.md)

   BL.ui.panels(root, key)            Segmente binden: <div class="seg full" data-panels role="group"> mit Buttons [data-panel-for="x"] schaltet die
                                      Container [data-panel="x"] (hidden-Toggle, aria-pressed, Merken in localStorage "bl.seg.<key>"). Mehrere Gruppen:
                                      data-panels="<gruppe>" am Segment und data-panel-in="<gruppe>" an den Panels. Standard-Panel: data-default am Segment.
                                      Panels außerhalb des Shadow-Roots: Light-DOM-Hosts mit data-panel-host="<pane>:<panel>" (z. B. host-hc = "pz:daten").
                                      Rückgabe {select(name, gruppe?), current(gruppe?)}. Die Hülle ruft panels() nach start(<pane>) selbst auf (über wire()).
   BL.ui.wire(root, key)              panels() plus Auslöser ohne eigenen Code: <button data-sheet="<id>"> (auch a, role=button) öffnet das Element #id als Sheet
                                      (Titel aus data-sheet-title), [data-info="<id>"] öffnet es als „i“-Erklärung. Idempotent, von der Hülle gerufen.
   BL.ui.sheet(root, opts)            Bottom-Sheet im Shadow-Root des Moduls. opts: {title, html | node | nodes, bind(body, handle), onClose(), closeLabel}
                                      node/nodes werden VERSCHOBEN (IDs und Listener bleiben) und beim Schließen an die alte Stelle zurückgesetzt;
                                      ein hidden-Attribut wird im Sheet entfernt und danach wiederhergestellt. Rückgabe {el, bg, body, close(), setTitle(t), closed}.
                                      Escape, Klick auf den Hintergrund, „Schließen“ und die Android-Zurück-Taste (Ereignis "back") schließen das oberste Sheet.
   BL.ui.info(root, html|node, title?) „i“-Sheet („So wird gerechnet“); Rückgabe wie sheet().
   BL.ui.menuSheet(root, {title?, items?:[{label, icon?, onTap(root)}], slot?:"koerper:plus", ctx?})   „+“-Sheet: Zeilen aus items plus Einträge des Erweiterungspunkts slot
   BL.ui.closeAll()                   alle offenen Sheets schließen (die Hülle tut das bei jedem Bereichswechsel)
   BL.ui.setAction(root, spec)        Aktion(en) der App-Bar für den Bereich dieses Roots (bis zu zwei): spec = {icon:"plus"|"info"|"chats"|"mehr"|"einstellungen"…,
                                      text?:"Chats", label:"Beschriftung für Screenreader", onTap(), badge?} | [spec, spec] | null (entfernt). Bleibt gespeichert und
                                      erscheint bei jeder Rückkehr in den Bereich. root darf auch der Pane-Schlüssel ("tl") sein.
   BL.ui.setContext(root, text)       kurze Kontextzeile rechts neben dem Titel (z. B. „Stand 07:12“), gleiche Regeln wie setAction
   BL.ui.barState(pane)               {actions:[…], ctx} (von der Hülle gelesen)
   BL.ui.toast(text, opts?)           kurzer Hinweis im Light-DOM der Hülle. opts: {kind:"ok"|"bad", ms, action:{label,onTap}} -> {close()}
   BL.ui.icon(name, cls?)             Inline-SVG-String aus dem Symbolsatz der Hülle (Namen: heute ziele koerper abruf training ernaehrung supplements blutwerte
                                      coach fotos einstellungen mehr profil info plus zurueck chats import report experimente longevity check cloud reset premium sonne mond kalender tropfen hand kamera)
   BL.ui.ring({pct,size,tone,text,label})  HTML eines Rings (size sm|md|lg, tone mint|amber|coral|accent|none, pct 0 bis 100 oder null)
   BL.ui.esc(s)                       HTML-Maskierung
   BL.ui.dial(opts)                   Tagesuhr (Design 2.0): 24-Stunden-SVG mit Bögen, Marken als Tasten, Jetzt-Punkt und Mitte (Beschreibung am Bauteil unten); BL.ui.dialMath = reine Rechenfunktionen (core/61-dial-math.js)
   BL.ui.sortable(container, {item, handle?, label?, onDrop({from,to})}) -> {destroy()}   Liste per Ziehen oder ↑/↓ umordnen (Anleitung über der Funktion); BL.ui.sortableGrip(label?) = HTML des Griffs
   BL.ui.v2                           HTML-Helfer der übrigen Bauteile von Design 2.0 (core/63-ui-v2.js)
   BL.ui.ext.add(slot, {id, order=50, bereich?("training"|"health"|"skin"|"coach"; fehlt = übergreifend, ausgeblendeter Bereich = Eintrag entfällt), when?(ctx), html?(ctx), bind?(el,ctx), label?, sub?, icon?, goto?, onTap?(root,ctx)}) -> remove()
   BL.ui.ext.list(slot)               Einträge, sortiert nach order, dann id
   BL.ui.ext.render(slot, container, ctx, {as?}) -> Promise   leert container, je Eintrag <div class="ext" data-ext="<id>"> (display:contents), ruft bind.
                                      Einträge ohne html werden automatisch als .row bzw. .door gezeichnet (as: "row" | "door" | "raw"; Standard je Slot).
   BL.ui.ext.on(slot, fn) -> unsub    Ereignis "ext:<slot>" nach add(); der Gastgeber rendert dann neu
   BL.ui.settingsPages(root)          Einstellungen als Unterseiten (Startliste + section.card[data-panel]); von der Hülle nach start("st") gerufen

   Slots (Gastgeber rendert beim eigenen Rendern UND bei "ext:<slot>"): heute:rows, heute:doors (ov), profil:rows (pr), settings:sections (Einstellungen, in
   dieser Datei), koerper:plus / supplements:plus / blutwerte:plus / training:plus / ernaehrung:plus (+-Sheet des Bereichs, Eintrag {label, icon, onTap(root)}),
   koerper:erholung:rows (pz), blutwerte:overflow, blutwerte:detail (bw), coach:chips (co), supplements:heute (sp), ernaehrung:einkaeufe:actions (er rendert in #ekActions im Tab Einkäufe; Einträge {id, label, sub?, icon, onTap(root)}, P6 registriert dort
   „Einkauf per KI-Sitzung“ und „Bon-PDF einlesen“). Details: PLAN-STUFE2 3.1.
   =================================================================== */
(function(){
  "use strict";
  var doc = document, uid = 0;
  /* Übersetzen (core/15-i18n.js): Quelltext-Schlüssel (deutsch) oder Namensraum-Schlüssel; unbekannte Texte bleiben unverändert */
  function T(s, p){ return BL.t ? BL.t(s, p) : s; }

  function esc(s){ return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; }); }
  function arr(x){ return Array.prototype.slice.call(x || []); }
  function paneOf(root){
    if(typeof root === "string") return root;
    var h = root && root.host;
    return h && h.id ? h.id.replace(/^host-/, "") : null;
  }

  /* ---------- Symbole: Quelle ist der Inline-Sprite der Hülle (index.html), eine Stelle für alle ---------- */
  /* Ergänzende Symbole (Linien, 24er-Raster), falls der Sprite der Hülle sie nicht führt: sonne mond kalender tropfen hand kamera */
  var ICON_EXTRA = {
    sonne: '<circle cx="12" cy="12" r="4"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/>',
    mond: '<path d="M20 14.2A8.2 8.2 0 0 1 9.8 4a8.2 8.2 0 1 0 10.2 10.2z"/>',
    kalender: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    tropfen: '<path d="M12 3.5s6 6.2 6 10.4a6 6 0 0 1-12 0C6 9.7 12 3.5 12 3.5z"/>',
    hand: '<path d="M8 12V6.2a1.4 1.4 0 0 1 2.8 0V11M10.8 10.5V4.7a1.4 1.4 0 0 1 2.8 0V11M13.6 10.5V6a1.4 1.4 0 0 1 2.8 0v6M16.4 9.5a1.4 1.4 0 0 1 2.8 0V15a6 6 0 0 1-6 6h-1.1a6 6 0 0 1-4.7-2.3L4.4 14.7a1.5 1.5 0 0 1 2.3-1.9L8 14.2"/>',
    kamera: '<path d="M3.5 8.2h3.3l1.6-2.7h7.2l1.6 2.7h3.3v11.3h-17z"/><circle cx="12" cy="13.5" r="3.6"/>'
  };
  function icon(name, cls){
    var s = doc.getElementById("i-" + name), inner = s ? s.innerHTML : (ICON_EXTRA[name] || "");
    return '<svg class="ic' + (cls ? " " + cls : "") + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + inner + "</svg>";
  }

  /* ---------- Ring ---------- */
  function ring(o){
    o = o || {};
    var pct = typeof o.pct === "number" && isFinite(o.pct) ? Math.max(0, Math.min(100, o.pct)) : null;
    var tone = o.tone || (pct == null ? "none" : ""), size = o.size === "sm" || o.size === "lg" ? o.size : "md";
    var text = o.text == null ? "" : o.text;
    return '<span class="ring ' + size + (tone && tone !== "accent" ? " " + tone : "") + '" style="--p:' + (pct == null ? 0 : Math.round(pct * 10) / 10) + '" role="img" aria-label="' + esc(o.label || text) + '">' +
      '<svg viewBox="0 0 100 100" aria-hidden="true"><circle class="trk" cx="50" cy="50" r="45" pathLength="100"/><circle class="val" cx="50" cy="50" r="45" pathLength="100"/></svg>' +
      '<b class="rv">' + esc(text) + "</b></span>";
  }

  /* ---------- Sheets ---------- */
  var sheets = [];
  var FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"])';
  function visible(el){ return !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length); }
  function activeIn(root){ try{ return (root && root.activeElement) || doc.activeElement; }catch(e){ return null; } }

  function sheet(root, o){
    o = o || {};
    if(!root || !root.appendChild) throw new Error("BL.ui.sheet: root fehlt");
    var opener = activeIn(root), moved = [], closed = false;
    var bg = doc.createElement("div"); bg.className = "sheet-bg"; bg.setAttribute("data-ui-sheet", "");
    var sh = doc.createElement("div"); sh.className = "sheet" + (o.cls ? " " + o.cls : ""); sh.setAttribute("role", "dialog"); sh.setAttribute("aria-modal", "true"); sh.tabIndex = -1;
    var tid = "ui-sheet-t" + (++uid);
    sh.setAttribute("aria-labelledby", tid);
    sh.innerHTML = '<div class="sheet-h"><h2 id="' + tid + '"></h2><button class="sheet-x" type="button" data-sheet-close></button></div><div class="sheet-b"></div>';
    sh.querySelector("h2").textContent = o.title || "";
    sh.querySelector(".sheet-x").textContent = o.closeLabel || T("Schließen");
    var body = sh.querySelector(".sheet-b");
    if(o.html != null) body.innerHTML = o.html;
    var nodes = o.nodes ? arr(o.nodes) : (o.node ? [o.node] : []);
    nodes.forEach(function(n){
      if(!n || !n.parentNode) return;
      var ph = doc.createComment("ui-sheet"), was = n.hidden;
      n.parentNode.insertBefore(ph, n);
      body.appendChild(n);
      if(was) n.hidden = false;
      moved.push({n: n, ph: ph, hidden: was});
    });
    bg.appendChild(sh);

    var handle = {el: sh, bg: bg, body: body, closed: false,
      setTitle: function(t){ sh.querySelector("h2").textContent = t || ""; },
      close: function(){
        if(closed) return; closed = true; handle.closed = true;
        var i = sheets.indexOf(handle); if(i >= 0) sheets.splice(i, 1);
        doc.removeEventListener("keydown", orphanKey, true);
        moved.slice().reverse().forEach(function(m){
          if(m.ph.parentNode) m.ph.parentNode.replaceChild(m.n, m.ph);
          if(m.hidden) m.n.hidden = true;
        });
        if(bg.parentNode) bg.parentNode.removeChild(bg);
        try{ if(opener && opener.focus && opener.isConnected !== false) opener.focus(); }catch(e){}
        try{ if(typeof o.onClose === "function") o.onClose(handle); }catch(e){ console.error(e); }
        BL.emit("sheet:close", handle);
      }
    };
    bg.addEventListener("click", function(e){
      if(e.target === bg || (e.target.closest && e.target.closest("[data-sheet-close]"))) handle.close();
    });
    bg.addEventListener("keydown", function(e){
      if(e.key === "Escape"){ e.preventDefault(); e.stopPropagation(); handle.close(); return; }
      if(e.key !== "Tab") return;
      var f = arr(sh.querySelectorAll(FOCUSABLE)).filter(visible); if(!f.length){ e.preventDefault(); return; }
      var a = activeIn(root), i = f.indexOf(a), n = e.shiftKey ? i - 1 : i + 1;
      if(i < 0 || n < 0 || n >= f.length){ e.preventDefault(); f[n < 0 ? f.length - 1 : 0].focus(); }
    });
    /* Fokus verloren (Element durch Neuzeichnen ersetzt, Fokus auf body): Escape schließt das oberste Blatt trotzdem, Tab holt den Fokus zurück. Liegt der Fokus im Blatt, arbeitet der Handler oben. */
    function orphanKey(e){
      if(closed){ doc.removeEventListener("keydown", orphanKey, true); return; }
      if(sheets[sheets.length - 1] !== handle || e.defaultPrevented) return;
      var a = activeIn(root); if(a && a !== doc.body && a !== doc.documentElement) return;
      if(e.key === "Escape"){ e.preventDefault(); e.stopPropagation(); handle.close(); return; }
      if(e.key === "Tab"){ var f = arr(sh.querySelectorAll(FOCUSABLE)).filter(visible); if(f.length){ e.preventDefault(); (e.shiftKey ? f[f.length - 1] : f[0]).focus(); } }
    }
    doc.addEventListener("keydown", orphanKey, true);
    root.appendChild(bg);
    sheets.push(handle);
    if(typeof o.bind === "function"){ try{ o.bind(body, handle); }catch(e){ console.error(e); } }
    /* o.focus === "title": Start-Fokus auf dem Titel statt auf dem ersten Bedienelement (Blätter, die als Folge eines Knopfs aufgehen: Enter darf dort nichts schreiben). Ohne die Option bleibt es wie bisher. */
    /* 2.32.0: Auf Touch-Geräten nie ein Textfeld beim Öffnen fokussieren (die Bildschirmtastatur verdeckt sonst das Blatt, Meldung Nutzer 22.11.) */
    var erst = arr(body.querySelectorAll(FOCUSABLE)).filter(visible)[0], touch = false;
    try{ touch = !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches); }catch(e){}
    if(o.focus === "title" || (touch && erst && /^(INPUT|TEXTAREA|SELECT)$/.test(erst.tagName) && !/^(checkbox|radio|button|submit|range)$/i.test(erst.type || ""))){
      var hd = sh.querySelector("h2"); hd.tabIndex = -1;
      try{ hd.focus({preventScroll: true}); }catch(e){}
      return handle;
    }
    var first = arr(body.querySelectorAll(FOCUSABLE)).filter(visible)[0];
    try{ (first || sh).focus({preventScroll: true}); }catch(e){}
    return handle;
  }
  function info(root, content, title){
    var isNode = content && typeof content === "object" && content.nodeType;
    return sheet(root, {title: title || T("So wird gerechnet"), cls: "info-sheet", html: isNode ? null : content, node: isNode ? content : null});
  }
  /* „+“-Sheet und Aktionsmenüs: Zeilen aus items [{label, icon?, onTap(root)}] plus den Einträgen des Erweiterungspunkts slot (z. B. "koerper:plus").
     Ein Tipp schließt das Sheet und ruft danach onTap(root). Rückgabe wie sheet(). */
  function menuSheet(root, o){
    o = o || {};
    var ctx = o.ctx || {root: root}, items = (o.items || []).slice(), top = [];
    if(o.slot) sortedSlot(o.slot).forEach(function(e){
      var ok = true; try{ ok = typeof e.when === "function" ? e.when(ctx) !== false : true; }catch(x){ ok = false; }
      if(ok) (e.top ? top : items).push({label: T(val(e.label, ctx) || e.id), icon: e.icon, onTap: e.onTap});   /* top: Eintrag steht über den festen Zeilen des Bereichs (Essens-Codes) */
    });
    items = top.concat(items);
    var html = '<div class="menu">' + items.map(function(it, i){
      return '<button type="button" data-menu="' + i + '">' + (it.icon ? icon(it.icon) : "") + "<span>" + esc(T(it.label)) + "</span></button>";
    }).join("") + "</div>";
    return sheet(root, {title: o.title || T("Hinzufügen"), html: html, cls: "menu-sheet", bind: function(body, h){
      body.addEventListener("click", function(e){
        var b = e.target.closest && e.target.closest("[data-menu]"); if(!b) return;
        var it = items[+b.getAttribute("data-menu")]; h.close();
        try{ if(it && typeof it.onTap === "function") it.onTap(root); }catch(x){ console.error(x); }
      });
    }});
  }
  function closeAll(){ sheets.slice().reverse().forEach(function(h){ h.close(); }); }
  BL.on("back", function(ev){ var top = sheets[sheets.length - 1]; if(top && ev){ top.close(); ev.handled = true; } });

  /* ---------- Segmente und Panels ---------- */
  var wired = {};                        /* pane -> {root, key, groups} */
  function lsKey(key, g){ return "bl.seg." + key + (g ? "." + g : ""); }
  function panelsOf(st, g, firstG){
    return arr(st.root.querySelectorAll("[data-panel]")).filter(function(p){
      var pin = p.getAttribute("data-panel-in");
      return pin != null ? pin === g : g === firstG;
    });
  }
  function selectedOf(pane, g){ var st = wired[pane]; if(!st) return null; var grp = st.groups[g == null ? st.first : g]; return grp ? grp.current : null; }

  /* Light-DOM-Hosts, die als Panel eines Bereichs dienen (data-panel-host="pz:daten"): nur sichtbar, wenn dieser Bereich aktiv ist und das Segment gewählt ist */
  function syncHosts(){
    var cur = BL.nav && BL.nav.currentPane ? BL.nav.currentPane() : null;
    arr(doc.querySelectorAll("[data-panel-host]")).forEach(function(h){
      var pane = (h.id || "").replace(/^host-/, ""), p = (h.getAttribute("data-panel-host") || "").split(":");
      if(cur === pane) return;                              /* der Host ist selbst der aktive Bereich (z. B. abruf): die Hülle zeigt ihn */
      var on = cur === p[0] && selectedOf(p[0]) === p[1];
      h.hidden = !on;
      if(on && BL.nav && BL.nav.start) BL.nav.start(pane);
    });
  }

  function selectIn(st, name, g, opts){
    g = g == null ? st.first : g;
    var grp = st.groups[g]; if(!grp) return false;
    var btns = arr(grp.seg.querySelectorAll("button[data-panel-for]"));
    var btn = btns.filter(function(b){ return b.getAttribute("data-panel-for") === name; })[0]; if(!btn) return false;
    grp.current = name;
    btns.forEach(function(b){ var on = b === btn; b.setAttribute("aria-pressed", String(on)); b.classList.toggle("on", on); });
    panelsOf(st, g, st.first).forEach(function(p){ p.hidden = p.getAttribute("data-panel") !== name; });
    if(!opts || opts.save !== false) LS.set(lsKey(st.key, g === st.first ? "" : g), name);
    syncHosts();
    BL.emit("panel", {pane: st.key, group: g, panel: name});
    try{ grp.seg.dispatchEvent(new CustomEvent("panel", {detail: {panel: name, group: g}})); }catch(e){}
    return true;
  }
  function bindSeg(st, seg){
    if(seg.__blPanels) return; seg.__blPanels = true;
    var g = seg.getAttribute("data-panels") || "";
    if(st.groups[g]) return;
    if(st.first == null) st.first = g;
    var grp = st.groups[g] = {seg: seg, current: null, g: g};
    var btns = arr(seg.querySelectorAll("button[data-panel-for]"));
    seg.addEventListener("click", function(e){
      var b = e.target.closest && e.target.closest("button[data-panel-for]"); if(!b || !seg.contains(b)) return;
      selectIn(st, b.getAttribute("data-panel-for"), g);
    });
    var saved = LS.get(lsKey(st.key, g === st.first ? "" : g)), names = btns.map(function(b){ return b.getAttribute("data-panel-for"); });
    var start = names.indexOf(saved) >= 0 ? saved : (names.indexOf(seg.getAttribute("data-default")) >= 0 ? seg.getAttribute("data-default") : names[0]);
    if(start != null) selectIn(st, start, g, {save: false});
  }
  /* Mehrfacher Aufruf ist erlaubt: neu hinzugekommene Segmente (z. B. nach dem Rendern per innerHTML) werden gebunden, bekannte bleiben unberührt. */
  function panels(root, key){
    if(!root || !root.querySelectorAll) return null;
    key = key || paneOf(root) || "x";
    var st = wired[key] && wired[key].root === root ? wired[key] : null;
    if(!st){
      st = {root: root, key: key, groups: {}, first: null};
      st.api = {select: function(n, g){ return selectIn(st, n, g); }, current: function(g){ var grp = st.groups[g == null ? st.first : g]; return grp ? grp.current : null; }};
      wired[key] = st;
    }
    arr(root.querySelectorAll(".seg[data-panels]")).forEach(function(seg){ bindSeg(st, seg); });
    return st.api;
  }
  /* Sprung zu einem Segment per Hash/BL.nav.go(token, {sub}): #koerper/schlaf */
  BL.on("view:sub", function(ev){
    if(!ev || !ev.pane || !ev.sub) return;
    var st = wired[ev.pane]; if(!st) return;
    Object.keys(st.groups).some(function(g){ return st.api.select(ev.sub, g); });
  });
  BL.on("view", function(){ syncHosts(); });

  /* ---------- wire: Panels + Auslöser ohne eigenen Code + Einstellungen ---------- */
  function wire(root, key){
    if(!root || root.__blWired) return; root.__blWired = true;
    panels(root, key);
    root.addEventListener("click", function(e){
      /* nur Schaltflächen und Links (button/a/role=button): co/script.js trägt data-sheet an einem Overlay-div, das hier nichts auslösen darf */
      var t = e.target && e.target.closest ? e.target.closest("button[data-sheet],a[data-sheet],[role=button][data-sheet],[data-info]") : null;
      if(!t || !root.contains(t)) return;
      var isInfo = t.hasAttribute("data-info"), id = t.getAttribute(isInfo ? "data-info" : "data-sheet");
      var node = id && root.getElementById ? root.getElementById(id) : null; if(!node) return;
      e.preventDefault();
      var title = t.getAttribute("data-sheet-title") || node.getAttribute("data-title") || (isInfo ? T("So wird gerechnet") : (t.getAttribute("aria-label") || t.textContent.trim()));
      if(isInfo) info(root, node, title); else sheet(root, {title: title, node: node});
    });
    if(key === "st") settingsPages(root);
  }

  /* ---------- App-Bar: Aktionen und Kontextzeile je Bereich ---------- */
  var bar = {actions: {}, ctx: {}};
  function refreshBar(pane){ try{ if(BL.nav && BL.nav.currentPane && BL.nav.currentPane() === pane && BL.nav.renderBar) BL.nav.renderBar(); }catch(e){ console.error(e); } }
  function setAction(root, spec){
    var pane = paneOf(root); if(!pane) return;
    bar.actions[pane] = spec == null ? [] : (Array.isArray(spec) ? spec : [spec]).slice(0, 2);
    refreshBar(pane);
  }
  function setContext(root, text){
    var pane = paneOf(root); if(!pane) return;
    bar.ctx[pane] = text == null ? "" : String(text);
    refreshBar(pane);
  }
  function barState(pane){ return {actions: (bar.actions[pane] || []).slice(), ctx: bar.ctx[pane] || ""}; }

  /* ---------- Toast ---------- */
  function toast(text, o){
    o = o || {};
    var box = doc.getElementById("toasts"); if(!box) return null;
    var t = doc.createElement("div"); t.className = "toast" + (o.kind ? " " + o.kind : "");
    var sp = doc.createElement("span"); sp.textContent = T(String(text == null ? "" : text)); t.appendChild(sp);
    var timer = null;
    function close(){ clearTimeout(timer); if(t.parentNode) t.parentNode.removeChild(t); }
    if(o.action && o.action.label){
      var b = doc.createElement("button"); b.type = "button"; b.textContent = T(o.action.label);
      b.addEventListener("click", function(){ close(); try{ if(o.action.onTap) o.action.onTap(); }catch(e){ console.error(e); } });
      t.appendChild(b);
    }
    while(box.children.length >= 3) box.removeChild(box.firstChild);
    box.appendChild(t);
    timer = setTimeout(close, o.ms || (o.action ? 6000 : 3200));
    return {close: close};
  }

  /* ---------- Erweiterungspunkte ---------- */
  var slots = {};
  var AS = {"heute:doors": "door", "heute:rows": "row", "profil:rows": "row", "koerper:erholung:rows": "row"};
  /* Paket A (A-3): Einträge mit Feld bereich ("training", "health", "skin", "coach") entfallen in list() und render(), solange ihr Bereich ausgeblendet ist; ohne Feld gelten sie als übergreifend */
  function bereichAn(e){ try{ return !e.bereich || !BL.bereiche || BL.bereiche.an(e.bereich); }catch(x){ return true; } }
  function sortedSlot(slot){ return (slots[slot] || []).filter(bereichAn).sort(function(a, b){ return (a.order - b.order) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0); }); }
  function val(x, ctx){ return typeof x === "function" ? x(ctx) : x; }
  /* Beta-Marke (core/22-beta.js): zentral hinter dem Namen jeder Zeile und Tür, deren Sprungziel in BL.beta.LISTE steht */
  function betaMark(e){ try{ return e.goto && BL.beta && BL.beta.ist(e.goto) ? BL.beta.html() : ""; }catch(x){ return ""; } }
  function autoHtml(e, ctx, as){
    var label = esc(T(val(e.label, ctx))), sub = val(e.sub, ctx), v = val(e.value, ctx);
    if(typeof sub === "string") sub = T(sub);
    var tap = e.goto ? ' data-goto="' + esc(e.goto) + '"' : "";
    if(as === "door") return '<a class="door" href="#' + esc(e.goto || "") + '"' + tap + ' data-ext-tap><span class="eyebrow">' + label + betaMark(e) + '</span><b class="dv">' + esc(v == null ? "" : v) + '</b>' + (sub ? '<span class="dc">' + esc(sub) + "</span>" : "") + '<i class="chev" aria-hidden="true"></i></a>';
    return '<button class="row" type="button"' + tap + " data-ext-tap>" + (e.icon ? '<span class="row-ic">' + icon(e.icon) + "</span>" : "") + '<span class="row-t"><b>' + label + betaMark(e) + "</b>" + (sub ? "<small>" + esc(sub) + "</small>" : "") + "</span>" + (v != null && v !== "" ? '<span class="row-v">' + esc(v) + "</span>" : "") + '<i class="chev" aria-hidden="true"></i></button>';
  }
  var ext = {
    add: function(slot, e){
      if(!slot || !e || !e.id) throw new Error("BL.ui.ext.add: slot und id sind Pflicht");
      var list = slots[slot] = slots[slot] || [], entry = Object.assign({order: 50}, e), i = -1;
      list.forEach(function(x, k){ if(x.id === e.id) i = k; });
      if(i >= 0) list[i] = entry; else list.push(entry);
      BL.emit("ext:" + slot, entry);
      return function(){ var j = list.indexOf(entry); if(j >= 0){ list.splice(j, 1); BL.emit("ext:" + slot, null); } };
    },
    list: function(slot){ return sortedSlot(slot); },
    on: function(slot, fn){ return BL.on("ext:" + slot, fn); },
    render: function(slot, container, ctx, opts){
      if(!container) return Promise.resolve([]);
      ctx = ctx || {}; opts = opts || {};
      var as = opts.as || AS[slot] || "raw", seq = (container.__extSeq = (container.__extSeq || 0) + 1);
      /* 1.6.3: Höhe halten, bis die Einträge (asynchron) wieder da sind; sonst fällt der Block kurz auf 0 und die Seite springt */
      var hold = 0; try{ hold = container.offsetHeight || 0; }catch(x){}
      if(hold) container.style.minHeight = hold + "px";
      container.innerHTML = "";
      var jobs = [];
      sortedSlot(slot).forEach(function(e){
        var ok = true; try{ ok = typeof e.when === "function" ? e.when(ctx) !== false : true; }catch(x){ ok = false; }
        /* e.sec: Schlüssel eines Abschnitts der Heute-Ansicht (overview.sections); ist er ausgeschaltet, entfällt der Eintrag */
        try{ if(ok && e.sec && !BL.config.sectionOn(e.sec)) ok = false; }catch(x){}
        if(!ok) return;
        var el = doc.createElement("div"); el.className = "ext"; el.setAttribute("data-ext", e.id);
        container.appendChild(el);
        jobs.push(Promise.resolve().then(function(){ return e.html ? e.html(ctx) : autoHtml(e, ctx, as); }).then(function(h){
          if(container.__extSeq !== seq) return;
          if(h && typeof h === "object" && h.nodeType) el.appendChild(h); else el.innerHTML = h == null ? "" : String(h);
          var tapEl = el.querySelector("[data-ext-tap]");
          if(tapEl && typeof e.onTap === "function") tapEl.addEventListener("click", function(ev){ ev.preventDefault(); try{ e.onTap(ctx.root, ctx); }catch(x){ console.error(x); } });
          if(typeof e.bind === "function") e.bind(el, ctx);
        }).catch(function(x){ console.error("Erweiterung " + slot + "/" + e.id, x); if(el.parentNode) el.parentNode.removeChild(el); }));
      });
      var release = function(){ if(container.__extSeq === seq) container.style.minHeight = ""; };
      return Promise.all(jobs).then(function(r){ release(); return r; }, function(x){ release(); throw x; });
    }
  };

  /* ---------- Einstellungen: Startliste + Unterseiten ---------- */
  /* Gruppen der Startliste (Titel: stg.grp.<key>); Seiten tragen g = Gruppe und order; Erweiterungen (settings:sections) melden group und order selbst */
  var ST_GROUPS = ["anzeige", "erfassung", "konto", "sicher"];
  var ST_PAGES = [
    {k: "bereiche", g: "anzeige", order: 5, t: "stg.page.bereiche", s: "stg.page.bereiche.sub", ic: "einstellungen", heads: ["h-ber"],
      terms: ["Bereiche", "Training", "Gesundheit", "Haut", "Coach", "Ausblenden", "Einschalten"]},
    {k: "darstellung", g: "anzeige", order: 10, t: "stg.page.darstellung", s: "stg.page.darstellung.sub", ic: "heute", heads: ["h-theme", "h-tu", "h-pre", "h-mod", "h-ov"],
      terms: ["Dock", "Startseite", "Heute", "Tagesuhr", "Übliche Zeiten", "Module", "Voreinstellung", "Preset", "Kacheln", "Ring", "Reihenfolge"]},
    {k: "sprache", g: "anzeige", order: 30, t: "Sprache & Einheiten", s: "Systemsprache, Übersetzungen, Einheiten", ic: "einstellungen", heads: ["h-lang", "h-units"],
      terms: ["Sprache", "Einheiten", "metrisch", "imperial", "kg", "lb", "Blutzucker"]},
    {k: "profil", g: "konto", order: 10, t: "stg.page.profil", s: "Name, Ziele, Notizen, Körperwerte", ic: "profil", heads: ["h-pro"], terms: ["Name", "Ziele", "Notizen", "Coach"]},
    {k: "kicloud", g: "konto", order: 20, t: "KI & Cloud", s: "KI-Anbieter, Schlüssel, Connector", ic: "cloud", heads: ["h-ki"], terms: ["KI", "Claude", "OpenAI", "Schlüssel", "Connector", "Cloud", "Modell"]},
    {k: "premium", g: "konto", order: 30, t: "Premium", s: "Funktionen und Freischaltung", ic: "premium", heads: ["h-pr"], terms: ["Premium", "Pro", "Freischaltung", "Abo"]},
    {k: "daten", g: "sicher", order: 20, t: "Daten & Sicherung", s: "stg.page.daten.sub", ic: "import", heads: ["h-da", "h-rs"],
      terms: ["Konfiguration", "Konfiguration JSON", "Alles löschen", "Löschen", "Zurücksetzen", "Reset"]},
    {k: "ueber", g: "sicher", order: 30, t: "Über Baseline", s: function(){ return (BL.versionLabel ? BL.versionLabel() : BL.version || "") + " · " + T("stg.page.ueber.sub"); }, ic: "info", heads: ["h-ab"],
      terms: ["Version", "Datenschutz", "Lizenzen", "Build"]}
  ];
  var ALIAS = {ki: "kicloud", cloud: "kicloud", language: "sprache", lang: "sprache", einheiten: "sprache", units: "sprache",
    reset: "daten", startseite: "darstellung", dock: "darstellung", tiefschlaf: "ext-schlaf", schlaf: "ext-schlaf", autofill: "ext-autofill", training: "ext-tl",
    erinnerungen: "ext-erinnerungen", sicherheit: "ext-sicherheit"};
  /* 1.9: Die Seite „Gesundheitsdaten“ entfällt; Abruf-Einstellungen stehen im Bereich „Geräte & Gesundheitsdaten“ (Blatt „Weitere Aktionen“) */
  var REDIRECT = {gesund: "abruf", gesundheit: "abruf"};
  function stSub(x){ var u = ""; try{ u = typeof x === "function" ? x() : (x || ""); }catch(e){} return T(u); }
  function stEntries(){
    var rows = ST_PAGES.map(function(p){ return {k: p.k, g: p.g, order: p.order, t: T(p.t), s: stSub(p.s), ic: p.ic, terms: p.terms || []}; });
    ext.list("settings:sections").forEach(function(e){
      var g = ST_GROUPS.indexOf(e.group) >= 0 ? e.group : "sicher";
      rows.push({k: "ext-" + e.id, g: g, order: typeof e.order === "number" ? e.order : 90, t: T(val(e.titel, null) || e.id), s: stSub(e.untertitel), ic: e.icon || "einstellungen", terms: (e.terms || []).slice()});
    });
    rows.sort(function(a, b){ return (ST_GROUPS.indexOf(a.g) - ST_GROUPS.indexOf(b.g)) || (a.order - b.order) || (a.t < b.t ? -1 : a.t > b.t ? 1 : 0); });
    return rows;
  }
  /* Index für die Suche (BL.search): eine Zeile je Seite */
  function settingsIndex(){
    return stEntries().map(function(r){ return {k: r.k, titel: r.t, untertitel: r.s, gruppe: T("stg.grp." + r.g), terms: r.terms}; });
  }
  function settingsPages(root){
    if(!root || root.__stPages) return root && root.__stPages;
    var wrap = root.querySelector(".wrap"), list = root.getElementById("stList"), head = root.getElementById("stHead");
    if(!wrap || !list || !head) return null;
    var state = {open: null};
    root.__stPages = state;
    function tag(){
      ST_PAGES.forEach(function(p){
        p.heads.forEach(function(h){ var s = root.querySelector('[aria-labelledby="' + h + '"]'); if(s && !s.hasAttribute("data-panel")) s.setAttribute("data-panel", p.k); });
      });
      var ab = root.getElementById("about"); if(ab && !ab.hasAttribute("data-panel")) ab.setAttribute("data-panel", "ueber");
      var rs = root.querySelector('[aria-labelledby="h-rs"]'); if(rs) rs.setAttribute("data-panel", "daten");   /* „Zurücksetzen“ ist eine Karte in „Daten & Sicherung“ */
    }
    function extPages(){ return ext.list("settings:sections"); }
    function renderExt(){
      arr(wrap.querySelectorAll("[data-ext-page]")).forEach(function(n){ n.parentNode.removeChild(n); });
      var layer = root.getElementById("layer");
      extPages().forEach(function(e){
        var s = doc.createElement("section"); s.className = "card"; s.setAttribute("data-panel", "ext-" + e.id); s.setAttribute("data-ext-page", e.id);
        s.innerHTML = '<header><h2></h2></header><div class="ext-body"></div>';
        s.querySelector("h2").textContent = T(val(e.titel, null) || e.id);
        var b = s.querySelector(".ext-body");
        Promise.resolve().then(function(){ return e.html ? e.html() : ""; }).then(function(h){
          if(h && typeof h === "object" && h.nodeType) b.appendChild(h); else b.innerHTML = h == null ? "" : String(h);
          if(typeof e.bind === "function") e.bind(s);
        }).catch(function(x){ console.error("Einstellungen/" + e.id, x); });
        if(layer) wrap.insertBefore(s, layer); else wrap.appendChild(s);
      });
    }
    function renderList(){
      var rows = stEntries(), html = "";
      ST_GROUPS.forEach(function(g, gi){
        var part = rows.filter(function(r){ return r.g === g; });
        if(!part.length) return;
        html += '<p class="eyebrow grp-t" role="heading" aria-level="2">' + esc(T("stg.grp." + g)) + '</p><div class="rows" data-grp="' + g + '">' + part.map(function(r){
          return '<button class="row" type="button" data-page="' + esc(r.k) + '"><span class="row-ic">' + icon(r.ic) + '</span><span class="row-t"><b>' + esc(r.t) + "</b>" + (r.s ? "<small>" + esc(r.s) + "</small>" : "") + '</span><i class="chev" aria-hidden="true"></i></button>';
        }).join("") + "</div>";
      });
      list.innerHTML = html;
    }
    function titleOf(k){
      var p = ST_PAGES.filter(function(x){ return x.k === k; })[0];
      if(p) return T(p.t);
      var e = extPages().filter(function(x){ return "ext-" + x.id === k; })[0];
      return e ? T(val(e.titel, null) || e.id) : "";
    }
    var saved = root.getElementById("saved"), savedBox = saved && saved.closest("header");
    function show(k, o){
      var has = k && arr(wrap.querySelectorAll("[data-panel]")).some(function(n){ return n.getAttribute("data-panel") === k; });
      if(k && !has) k = null;
      state.open = k || null;
      arr(wrap.querySelectorAll("[data-panel]")).forEach(function(n){ if(n.getAttribute("data-panel") === k) n.removeAttribute("data-off"); else n.setAttribute("data-off", ""); });
      if(k){ list.setAttribute("data-off", ""); head.hidden = false; root.getElementById("stTitle").textContent = titleOf(k); }
      else { list.removeAttribute("data-off"); head.hidden = true; }
      if(savedBox) savedBox.hidden = !k || k === "ueber";
      try{
        var tgt = k && o && o.scrollTo && root.getElementById(o.scrollTo);
        if(tgt && tgt.scrollIntoView){
          /* nav.go setzt danach window.scrollTo(0, 0) und die Karten laufen noch durch die Eintrittsanimation: darum später und noch einmal; die Karte bekommt den Fokus (F-7, Abnahme 1.9.0) */
          var card = tgt.closest ? tgt.closest("section") : null;
          var jump = function(focus){
            try{
              if(!state.open || tgt.offsetParent === null) return;
              (card || tgt).scrollIntoView({block: "start"});
              if(focus && card){ if(!card.hasAttribute("tabindex")) card.setAttribute("tabindex", "-1"); card.focus({preventScroll: true}); }
            }catch(e){}
          };
          setTimeout(function(){ jump(true); }, 0); setTimeout(function(){ jump(false); }, 800);
        } else if(!(o && o.keep)) window.scrollTo(0, 0);   /* NA-2: Neuzeichnen aus bereiche:changed behält die Lage */
      }catch(e){}
    }
    state.show = show;
    tag(); renderExt(); renderList(); show(null);
    list.addEventListener("click", function(e){ var b = e.target.closest && e.target.closest("[data-page]"); if(b) show(b.getAttribute("data-page")); });
    root.getElementById("stBack").addEventListener("click", function(){ show(null); });
    ext.on("settings:sections", function(){ renderExt(); renderList(); show(state.open); });
    BL.on("lang", function(){ renderList(); });
    /* Paket A: Seiten ausgeblendeter Bereiche verschwinden sofort aus Liste und Suche (die Seite „Bereiche“ selbst bleibt offen) */
    BL.on("bereiche:changed", function(){ renderExt(); renderList(); show(state.open, {keep: true}); });
    /* Sprung auf eine Unterseite: BL.nav.go("einstellungen", {sub:"kicloud"}) bzw. Hash #einstellungen/kicloud; "ki" gilt als Kurzform */
    BL.on("view", function(t, o){ if(t === "einstellungen"){ var sb = o && o.sub; if(sb && REDIRECT[sb]){ BL.nav.go(REDIRECT[sb]); return; } if(sb) show(ALIAS[sb] || sb, sb === "reset" ? {scrollTo: "h-rs"} : null); else show(null); } });
    BL.on("back", function(ev){ if(ev && !ev.handled && state.open && BL.nav && BL.nav.currentPane && BL.nav.currentPane() === "st"){ show(null); ev.handled = true; } });
    /* Ring 3 der Heute-Ansicht (config.overview.ring3) */
    var r3 = root.getElementById("ring3");
    function syncRing3(){ if(!r3) return; var cur = (BL.config.get().overview || {}).ring3 || "training"; arr(r3.querySelectorAll("[data-ring3]")).forEach(function(b){ b.setAttribute("aria-pressed", String(b.getAttribute("data-ring3") === cur)); }); }
    if(r3){
      r3.addEventListener("click", function(e){ var b = e.target.closest && e.target.closest("[data-ring3]"); if(b) BL.config.save({overview: {ring3: b.getAttribute("data-ring3")}}); });
      syncRing3(); BL.on("config", syncRing3);
    }
    /* Modulliste: Dock-Platz am Eintrag anzeigen (die Liste zeichnet st/script.js bei jeder Änderung neu) */
    var mods = root.getElementById("mods");
    function markDock(){
      if(!mods) return;
      var keys = BL.config.dockKeys().filter(function(k){ return k !== "uebersicht" && k !== "coach"; });
      arr(mods.querySelectorAll(".row .key")).forEach(function(span){
        var old = span.querySelector(".dockpos"); if(old) old.parentNode.removeChild(old);
        var k = (span.firstChild && span.firstChild.nodeValue || "").trim(), i = keys.indexOf(k);
        if(i >= 0){ var d = doc.createElement("span"); d.className = "dockpos"; d.textContent = T("Dock") + " " + (i + 2); span.appendChild(d); }
      });
    }
    if(mods && window.MutationObserver){ new MutationObserver(markDock).observe(mods, {childList: true}); markDock(); BL.on("config", markDock); }
    return state;
  }

  /* ---------- Tagesuhr (Design 2.0, Bauteil 1) ----------
     BL.ui.dial(opts) -> Element (Marken als Tasten, Klick ruft opts.onMark(marke, ev) und löst "bl2:mark" aus); BL.ui.dialHtml(opts) -> HTML-String ohne Verdrahtung.
     opts: {boegen:[{von, bis, art, breit?, name?}], marken:[{zeit, zustand:"offen"|"erledigt"|"verpasst", name, ziel?}], jetzt?, mitte?:{satz?, zahl?, unter?},
            groesse?:310, alt?:true|"JJJJ-MM-TT", label?, onMark?}
     art: schlaf | leicht | ok | dv | crit | sun | old; alt?:true macht nur diesen Bogen grau und hohl. Marken: n (Zahl > 1) = gebündelte Marke mit Zähler. Rechnung (Winkel, Bögen über Mitternacht): BL.dialMath (core/61-dial-math.js).
     Marken: HTML-Tasten über dem SVG, Trefferfläche 44 x 44 px, aria-label "<Uhrzeit> Uhr, <Name>, <Zustand>", in Tab-Reihenfolge nach Uhrzeit.
     Zustand „Daten alt“ (alt): Bögen und Mitte grau und hohl, darunter das Datum. */
  var DM = BL.dialMath, ARC_ART = {schlaf: 1, leicht: 1, ok: 1, dv: 1, crit: 1, sun: 1, old: 1}, MARK_Z = {offen: 1, erledigt: 1, verpasst: 1};
  function dialText(v){ return esc(v == null ? "" : String(v)).replace(/\n/g, "<br>"); }
  function dialHtml(o){
    o = o || {};
    var size = typeof o.groesse === "number" && o.groesse >= 120 && o.groesse <= 640 ? Math.round(o.groesse) : 310;
    var old = !!o.alt, oldDate = typeof o.alt === "string" ? o.alt : "";
    var arcs = (o.boegen || []).filter(function(a){ return a && DM.span(a.von, a.bis) > 0; });
    var marks = (o.marken || []).filter(function(m){ return m && !isNaN(DM.toMin(m.zeit)); }).map(function(m){ return m; })
      .sort(function(a, b){ return (DM.toMin(a.zeit) % DM.DAY) - (DM.toMin(b.zeit) % DM.DAY); });
    var nowMin = o.jetzt == null ? NaN : DM.toMin(o.jetzt);
    var desc = [], svg = '<circle class="bl2-trk" cx="155" cy="155" r="120" fill="none" stroke-width="22"/>';
    arcs.forEach(function(a){
      var aold = old || !!a.alt;   /* a.alt: nur dieser Bogen ist alt (z. B. Nacht älter als gestern): grau und hohl */
      var art = aold ? "old" : (ARC_ART[a.art] ? a.art : "schlaf"), w = a.breit ? 34 : 22;
      var d = DM.arcPath(a.von, a.bis, 120);
      svg += '<path class="bl2-arc is-' + art + '" d="' + d + '" fill="none" stroke-width="' + w + '" stroke-linecap="round"/>';
      if(aold) svg += '<path class="bl2-hole" d="' + d + '" fill="none" stroke-width="' + (w - 6) + '" stroke-linecap="round"/>';   /* Daten alt: nur der Rand bleibt, der Bogen wirkt hohl */
      if(a.name) desc.push(T(a.alt ? "ui2.dial.bogen.alt" : "ui2.dial.bogen", {name: a.name, von: DM.hhmm(a.von), bis: DM.hhmm(a.bis)}));
    });
    [[0, 155, 14], [6, 300, 159], [12, 155, 306], [18, 10, 159]].forEach(function(h){   /* Stundenmarken 0/6/12/18: [Stunde, x, y] */
      svg += '<text class="bl2-hr" x="' + h[1] + '" y="' + h[2] + '" text-anchor="middle">' + h[0] + "</text>";
    });
    if(!isNaN(nowMin)){
      var pt = DM.point(nowMin, 120);
      svg += '<g class="bl2-now' + (old ? " is-old" : "") + '"><circle cx="' + pt.x + '" cy="' + pt.y + '" r="15"/><circle class="in" cx="' + pt.x + '" cy="' + pt.y + '" r="5"/></g>';
      desc.push(T("ui2.dial.jetzt", {zeit: DM.hhmm(nowMin)}));
    }
    var label = o.label ? String(o.label) : T("ui2.dial.label") + (desc.length ? ": " + desc.join(", ") : "");
    if(old && oldDate) label += ", " + T("ui2.old.stand", {datum: fdateShort(oldDate)});
    var mid = o.mitte || {}, unter = mid.unter;
    if(old && oldDate) unter = (unter != null && unter !== "" ? unter + "\n" : "") + T("ui2.old.stand", {datum: fdateShort(oldDate)});
    var midHtml = "";
    if(mid.satz != null && mid.satz !== "") midHtml += '<p class="bl2-say">' + dialText(mid.satz) + "</p>";
    if(mid.zahl != null && mid.zahl !== "") midHtml += '<span class="bl2-big">' + dialText(mid.zahl) + "</span>";
    if(unter != null && unter !== "") midHtml += '<p class="bl2-sm">' + dialText(unter) + "</p>";
    var btns = marks.map(function(m, i){
      var z = MARK_Z[m.zustand] ? m.zustand : "offen", p = DM.pct(m.zeit, 120);
      var cnt = typeof m.n === "number" && m.n > 1 ? Math.round(m.n) : 0;   /* gebündelte Marke (mehrere Punkte, die sich überdecken würden): Zähler in der Marke */
      var lab = T(m.name ? "ui2.dial.marke" : "ui2.dial.marke0", {zeit: DM.hhmm(m.zeit), name: m.name || "", zustand: T("ui2.dial.z." + z)});
      return '<button type="button" class="bl2-mark is-' + z + (cnt ? " has-n" : "") + '" style="left:' + p.left + "%;top:" + p.top + '%" aria-label="' + esc(lab) + '" data-i="' + i + '"' + (m.ziel ? ' data-ziel="' + esc(m.ziel) + '"' : "") + (cnt ? ' data-n="' + cnt + '"' : "") + '><i aria-hidden="true">' + (cnt ? cnt : "") + "</i></button>";
    }).join("");
    return '<div class="bl2-dial' + (old ? " is-old" : "") + '" style="--dial:' + size + 'px"><svg class="bl2-dial-svg" viewBox="0 0 310 310" role="img" aria-label="' + esc(label) + '">' + svg + "</svg>" +
      (midHtml ? '<div class="bl2-dial-mid">' + midHtml + "</div>" : "") + btns + "</div>";
  }
  function fdateShort(s){ try{ return BL.i18n.date(s, "short"); }catch(e){ return String(s); } }
  function dial(o){
    var box = doc.createElement("div"); box.innerHTML = dialHtml(o);
    var el = box.firstElementChild, marks = ((o && o.marken) || []).filter(function(m){ return m && !isNaN(DM.toMin(m.zeit)); })
      .sort(function(a, b){ return (DM.toMin(a.zeit) % DM.DAY) - (DM.toMin(b.zeit) % DM.DAY); });
    el.addEventListener("click", function(e){
      var b = e.target.closest && e.target.closest(".bl2-mark"); if(!b || !el.contains(b)) return;
      var m = marks[+b.getAttribute("data-i")]; if(!m) return;
      try{ if(o && typeof o.onMark === "function") o.onMark(m, e); }catch(x){ console.error("dial.onMark", x); }
      try{ el.dispatchEvent(new CustomEvent("bl2:mark", {bubbles: true, composed: true, detail: m})); }catch(x){}
    });
    return el;
  }

  /* ---------- Sortieren per Ziehen: BL.ui.sortable (Paket 2a, 23.11.2026) ----------
     NUTZUNGSANLEITUNG (gilt für Protokoll-Schritte, Reihen-Tage, später auch Pflege-Schritte)

       var s = BL.ui.sortable(container, {
         item:   ".schritt",                 // Selektor der Einträge (Pflicht); Nachkommen des Containers, gleiche Ebene
         handle: ".srt-grip",                // Selektor des Griffs im Eintrag (Standard ".srt-grip")
         label:  function(el, i){ return name; },   // Griff-Beschriftung für Screenreader; Text oder Funktion(Eintrag, Index) (Standard „Verschieben“)
         onDrop: function(d){ ... }          // d = {from, to}: alter und neuer Index. Pflicht.
       });
       ... s.destroy();                      // beim Schließen des Blatts

     1. Markup: Jeder Eintrag enthält den Griff. HTML dafür liefert BL.ui.sortableGrip(): '<div class="schritt">' + BL.ui.sortableGrip() + ... + '</div>'.
        Der Griff ist ein <button> mit 44×44 px und touch-action:none; ohne Griff am Eintrag passiert nichts.
     2. onDrop ändert NUR die eigene Datenliste (Standard: var x = liste.splice(d.from, 1)[0]; liste.splice(d.to, 0, x);) und zeichnet die Liste neu.
        Der Helfer verschiebt das DOM nicht selbst. d.to ist der Index NACH dem Herausnehmen, also die Endposition im Array.
        Wer dauerhaft speichert, zeigt einen Toast mit „Rückgängig“ (Regel Plan 2311); bei Blättern mit „Speichern“-Knopf reicht der Entwurf.
     3. Nach dem Neuzeichnen den Helfer NICHT neu anlegen, wenn der Container derselbe Knoten bleibt: die Bindung hängt am Container (Delegation).
        Ersetzt das Neuzeichnen den Container selbst, vorher destroy() und danach neu aufrufen.
     4. Verhalten: Zug beginnt nach 6 px, Einfügelinie zeigt die Zielstelle, Abbruch (pointercancel, Escape) verwirft ohne onDrop.
        Autoscroll läuft per Zeitgeber im nächsten scrollbaren Vorfahren (im Blatt .sheet, sonst die Seite), auch wenn der Finger ruht.
        Tastatur: Fokus auf dem Griff, ↑/↓ verschiebt um einen Platz (ruft onDrop) und hält den Fokus am Griff des verschobenen Eintrags.
     5. Der Container bekommt position:relative, falls er statisch ist (für die Einfügelinie). Kein Kombinieren, keine Zonen, nur eine Liste. */
  function sortableGrip(label){
    return '<button type="button" class="srt-grip" aria-label="' + esc(label || T("ui2.sort.griff")) + '"></button>';
  }
  function sortable(container, o){
    o = o || {};
    if(!container || !o.item || typeof o.onDrop !== "function") throw new Error("BL.ui.sortable: container, item und onDrop sind Pflicht");
    var itemSel = o.item, handleSel = o.handle || ".srt-grip", THRESH = 6, EDGE = 56, MAXV = 18;
    var st = null, raf = 0, dead = false, lineEl = null, justDragged = false;
    function items(){ return arr(container.querySelectorAll(itemSel)); }
    function labelOf(el, i){
      var l = typeof o.label === "function" ? o.label(el, i) : o.label;
      return l ? String(l) : T("ui2.sort.griff");
    }
    function itemOf(t){
      var h = t && t.closest ? t.closest(handleSel) : null; if(!h || !container.contains(h)) return null;
      var it = h.closest(itemSel); return it && container.contains(it) ? {item: it, handle: h} : null;
    }
    function scrollerOf(el){
      var n = el;
      while(n){
        n = n.parentNode;
        if(n && n.nodeType === 11 && n.host) n = n.host;
        if(!n || n.nodeType !== 1) break;
        var oy = ""; try{ oy = getComputedStyle(n).overflowY; }catch(e){}
        if((oy === "auto" || oy === "scroll") && n.scrollHeight > n.clientHeight + 1) return n;
      }
      return doc.scrollingElement || doc.documentElement;
    }
    function isDoc(s){ return s === doc.scrollingElement || s === doc.documentElement || s === doc.body; }
    function scrollTopOf(s){ return isDoc(s) ? (window.pageYOffset || s.scrollTop || 0) : s.scrollTop; }
    function view(s){
      var vh = window.innerHeight || doc.documentElement.clientHeight;
      if(isDoc(s)) return {top: 0, bottom: vh};
      var r = s.getBoundingClientRect(); return {top: Math.max(0, r.top), bottom: Math.min(vh, r.bottom)};
    }
    function target(){   /* Index unter den übrigen Einträgen, an dem der gezogene landet */
      var k = 0;
      st.others.forEach(function(el){ var r = el.getBoundingClientRect(); if(r.top + r.height / 2 < st.y) k++; });
      return k;
    }
    function paintLine(k){
      if(!lineEl){ lineEl = doc.createElement("div"); lineEl.className = "srt-line"; lineEl.setAttribute("aria-hidden", "true"); container.appendChild(lineEl); }
      var cr = container.getBoundingClientRect(), o2 = st.others, y;
      if(k === st.from || !o2.length){ lineEl.hidden = true; return; }
      if(k < o2.length) y = o2[k].getBoundingClientRect().top - 2; else y = o2[o2.length - 1].getBoundingClientRect().bottom + 1;
      lineEl.hidden = false; lineEl.style.top = (y - cr.top - container.clientTop) + "px";
    }
    function update(){
      if(!st || !st.on) return;
      st.item.style.transform = "translateY(" + (st.y - st.y0 + (scrollTopOf(st.scroller) - st.s0)) + "px)";
      st.to = target(); paintLine(st.to);
    }
    function tick(){
      raf = 0; if(!st || !st.on) return;
      var v = view(st.scroller), d = 0;
      if(st.y < v.top + EDGE) d = -Math.min(1.5, (v.top + EDGE - st.y) / EDGE) * MAXV;
      else if(st.y > v.bottom - EDGE) d = Math.min(1.5, (st.y - (v.bottom - EDGE)) / EDGE) * MAXV;
      if(d){
        var before = scrollTopOf(st.scroller);
        if(isDoc(st.scroller)) window.scrollBy(0, d); else st.scroller.scrollTop += d;
        if(scrollTopOf(st.scroller) !== before) update();
      }
      raf = requestAnimationFrame(tick);
    }
    function finish(drop){
      if(!st) return;
      var s = st; st = null;
      if(raf){ cancelAnimationFrame(raf); raf = 0; }
      try{ if(s.handle.hasPointerCapture && s.handle.hasPointerCapture(s.id)) s.handle.releasePointerCapture(s.id); }catch(e){}
      s.item.style.transform = ""; s.item.classList.remove("srt-drag");
      container.classList.remove("srt-active");
      if(lineEl && lineEl.parentNode) lineEl.parentNode.removeChild(lineEl);
      lineEl = null;
      doc.removeEventListener("keydown", escKey, true);
      if(s.on){ justDragged = true; setTimeout(function(){ justDragged = false; }, 60); }
      if(drop && s.on && s.to !== s.from){
        try{ o.onDrop({from: s.from, to: s.to}); }catch(e){ console.error("sortable.onDrop", e); }
      }
    }
    function escKey(e){ if(e.key === "Escape" && st){ e.preventDefault(); e.stopPropagation(); finish(false); } }
    function down(e){
      if(dead || st || (e.button != null && e.button > 0)) return;
      var hit = itemOf(e.target); if(!hit) return;
      var all = items(), from = all.indexOf(hit.item); if(from < 0) return;
      st = {item: hit.item, handle: hit.handle, id: e.pointerId, from: from, to: from, x0: e.clientX, y0: e.clientY, y: e.clientY, on: false,
        others: all.filter(function(el){ return el !== hit.item; }), scroller: scrollerOf(hit.item), s0: 0};
      st.s0 = scrollTopOf(st.scroller);
      try{ hit.handle.setPointerCapture(e.pointerId); }catch(x){}
    }
    function move(e){
      if(!st || e.pointerId !== st.id) return;
      st.y = e.clientY;
      if(!st.on){
        if(Math.abs(e.clientY - st.y0) < THRESH && Math.abs(e.clientX - st.x0) < THRESH) return;
        st.on = true; st.s0 = scrollTopOf(st.scroller);
        if(getComputedStyle(container).position === "static") container.style.position = "relative";
        container.classList.add("srt-active"); st.item.classList.add("srt-drag");
        doc.addEventListener("keydown", escKey, true);
        raf = requestAnimationFrame(tick);
      }
      e.preventDefault(); update();
    }
    function up(e){ if(st && e.pointerId === st.id) finish(true); }
    function cancel(e){ if(st && e.pointerId === st.id) finish(false); }
    function key(e){
      var hit = itemOf(e.target); if(!hit || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
      var all = items(), from = all.indexOf(hit.item), to = from + (e.key === "ArrowUp" ? -1 : 1);
      e.preventDefault();
      if(from < 0 || to < 0 || to >= all.length) return;
      try{ o.onDrop({from: from, to: to}); }catch(x){ console.error("sortable.onDrop", x); }
      requestAnimationFrame(function(){   /* Fokus an den Griff des verschobenen Eintrags (nach dem Neuzeichnen durch den Aufrufer) */
        var it = items()[to], g = it && it.querySelector(handleSel);
        try{ if(g) g.focus(); }catch(x){}
      });
    }
    function focusin(e){   /* Beschriftung erst beim Fokus setzen: der Aufrufer muss sie nicht kennen */
      var hit = itemOf(e.target); if(!hit) return;
      var all = items(), i = all.indexOf(hit.item);
      hit.handle.setAttribute("aria-label", T("ui2.sort.griff.mit", {name: labelOf(hit.item, i), pos: i + 1, n: all.length}));
    }
    function clickGuard(e){ if(justDragged && itemOf(e.target)){ e.preventDefault(); e.stopPropagation(); } }
    function noMenu(e){ if(itemOf(e.target)) e.preventDefault(); }
    container.addEventListener("pointerdown", down);
    container.addEventListener("pointermove", move);
    container.addEventListener("pointerup", up);
    container.addEventListener("pointercancel", cancel);
    container.addEventListener("lostpointercapture", cancel);
    container.addEventListener("keydown", key);
    container.addEventListener("focusin", focusin);
    container.addEventListener("click", clickGuard, true);
    container.addEventListener("contextmenu", noMenu);
    return {destroy: function(){
      dead = true; finish(false);
      container.removeEventListener("pointerdown", down); container.removeEventListener("pointermove", move);
      container.removeEventListener("pointerup", up); container.removeEventListener("pointercancel", cancel);
      container.removeEventListener("lostpointercapture", cancel); container.removeEventListener("keydown", key);
      container.removeEventListener("focusin", focusin); container.removeEventListener("click", clickGuard, true);
      container.removeEventListener("contextmenu", noMenu);
    }};
  }

  BL.ui = {version: 1, esc: esc, icon: icon, ring: ring, panels: panels, wire: wire, sheet: sheet, info: info, menuSheet: menuSheet, closeAll: closeAll,
    setAction: setAction, setContext: setContext, barState: barState, toast: toast, ext: ext, settingsPages: settingsPages, settingsIndex: settingsIndex, syncHosts: syncHosts, selected: selectedOf,
    dial: dial, dialHtml: dialHtml, dialMath: BL.dialMath, sortable: sortable, sortableGrip: sortableGrip};
})();
