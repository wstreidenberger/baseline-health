  "use strict";
  /* Übersetzung: Fehler dürfen die Ansicht nie blockieren */
  var T = function(k, p){ try{ return BL.t(k, p); }catch(e){ return k; } };
  var $ = function(id){ return document.getElementById(id); };
  var G = BL.goals, esc = G.esc;
  var root = $("form").getRootNode();
  var editing = null;      /* Ziel-Dokument beim Bearbeiten, sonst null */
  var seq = 0, items = [], armId = null, armTimer = null, formStart = {dirty:false, datum:null};
  var actSheet = null;     /* offenes Aktions-Sheet einer Zielkarte */

  /* ---------- Karten ---------- */
  function statusChip(g){ return g.status==="aktiv" ? "" : '<span class="chip st">'+({erreicht:T("Erreicht"),pausiert:T("Pausiert"),verworfen:T("Verworfen")}[g.status]||g.status)+'</span>'; }
  function card(x){
    var g = x.g, p = x.p, dl = G.deadline(g, p), closed = g.status!=="aktiv";
    var h = '<article class="gcard'+(closed?" dim2":"")+'" data-id="'+esc(g.id)+'">'+
      '<div class="gtop"><h3>'+esc(g.titel)+'</h3><span>'+statusChip(g)+' <span class="chip">'+esc(T(G.typeLabels[g.typ]||g.typ))+'</span></span></div>';
    h += G.barHtml(g, p) + G.valsHtml(g, p);
    if(g.typ==="gewohnheit" && g.tracking==="manuell" && !closed){
      h += '<div class="cnt"><button type="button" data-act="minus" aria-label="'+T("eine weniger")+'">−</button><span class="num">'+T("Diese Woche: {aktuell} / {proWoche}", {aktuell: p.aktuell||0, proWoche: g.haeufigkeit.proWoche})+'</span><button type="button" data-act="plus" aria-label="'+T("eine mehr")+'">+</button></div>';
    }
    if(p.hinweis && !closed) h += '<div class="hint"><span>'+esc(T(p.hinweis))+'</span>'+(g.typ==="gewohnheit" ? "" : '<button class="btn sm" type="button" data-act="done">'+T("Als erreicht abschließen")+"</button>")+'</div>';
    if(dl) h += '<div class="gmeta'+(dl.overdue?" over":"")+'">'+T("Deadline {text}", {text: esc(dl.text)})+"</div>";
    if(g.typ!=="frei") h += '<div class="gmeta">'+G.quelle(p)+'</div>';
    if(g.notiz) h += '<div class="gnote">'+esc(g.notiz)+'</div>';
    /* Bearbeiten, Pausieren, Erreicht, Verwerfen, Löschen liegen im Aktions-Sheet (Tipp auf die Karte oder auf „Aktionen“) */
    h += '<div class="acts"><button class="btn ghost sm" type="button" data-act="menu" aria-haspopup="dialog" aria-label="'+T("Aktionen für {titel}", {titel: esc(g.titel)})+'">'+T("Aktionen")+"</button></div></article>";
    return h;
  }
  /** Inhalt des Aktions-Sheets: dieselben data-act-Werte und data-id wie früher an der Karte, damit ein Handler beides bedient */
  function actionsHtml(g){
    var h = '<div class="sacts" data-id="'+esc(g.id)+'"><div class="menu"><button type="button" data-act="edit">'+T("Bearbeiten")+"</button>";
    if(g.status==="aktiv") h += '<button type="button" data-act="pause">'+T("Pausieren")+'</button><button type="button" data-act="done">'+T("Als erreicht abschließen")+'</button><button type="button" data-act="drop">'+T("Verwerfen")+"</button>";
    else h += '<button type="button" data-act="activate">'+T("Wieder aktivieren")+"</button>";
    return ""+h+'</div><button class="btn warn wide" type="button" data-act="del">'+T("Löschen")+"</button></div>";
  }
  function closeActions(){ var h = actSheet; actSheet = null; if(h && !h.closed) h.close(); }
  function openActions(id){
    var x = items.filter(function(i){ return i.g.id===id; })[0]; if(!x) return;
    closeActions();
    actSheet = BL.ui.sheet(root, {title:x.g.titel, html:actionsHtml(x.g), cls:"zl-actions", onClose:function(h){ if(actSheet===h) actSheet = null; clearTimeout(armTimer); armId = null; }});
  }
  async function render(){
    var my = ++seq;
    var all;
    try{ all = await G.loadAll(); }catch(e){ $("active").innerHTML = '<div class="empty"><p>'+T("Ziele konnten nicht geladen werden: {e}", {e: esc((e&&e.message)||e)})+"</p></div>"; return; }
    if(my!==seq) return;
    items = all.items.sort(function(a,b){ return String(a.g.erstellt||"").localeCompare(String(b.g.erstellt||"")); });
    /* Paket A (E14): aktive Ziele eines ausgeblendeten Bereichs ruhen: eigene Gruppe, nicht in den aktiven Zielen */
    var ruh = items.filter(function(x){ return x.g.status==="aktiv" && x.ruht; });
    var act = items.filter(function(x){ return x.g.status==="aktiv" && !x.ruht; }), cl = items.filter(function(x){ return x.g.status!=="aktiv"; });
    $("ruhtBox").hidden = !ruh.length;
    if(ruh.length){
      $("ruhtSum").textContent = T("bereiche2.ziele.ruht", {n: ruh.length});
      $("ruhtNote").textContent = T("bereiche2.ziele.ruht.hinweis");
      $("ruht").innerHTML = ruh.map(function(x){ return card(x); }).join("");
    } else $("ruht").innerHTML = "";
    if(!items.length){
      $("active").innerHTML = '<div class="empty act"><p><b>'+T("Noch keine Ziele.")+'</b></p><p class="dim">'+T("Ein Ziel hat einen Messwert-Bezug (z. B. Gewicht, Ruhepuls, Kraft in einer Übung, ein Blutmarker oder „3× Training pro Woche“). Den Fortschritt rechnet die App automatisch aus deinen Daten; Start, Zielwert und Deadline legst du fest.")+'</p><button class="btn primary" type="button" data-act="new">'+T("Erstes Ziel anlegen")+"</button></div>";
    } else if(!act.length){
      $("active").innerHTML = '<div class="empty act"><p>'+T("Keine aktiven Ziele.")+'</p><button class="btn primary" type="button" data-act="new">'+T("Neues Ziel")+"</button></div>";
    } else $("active").innerHTML = act.map(card).join("");
    $("closed").innerHTML = cl.map(card).join("");
    /* eine Primäraktion: leer = „Erstes Ziel anlegen“ im Leerzustand, sonst „Neues Ziel“ in der Kopfzeile */
    $("newGoal").classList.toggle("primary", items.length>0); $("newGoal").classList.toggle("ghost", !items.length);
    $("gsub").textContent = items.length ? T("{n} aktiv", {n: act.length})+(cl.length ? " · "+T("{n} abgeschlossen oder pausiert", {n: cl.length}) : "") : T("Ziele mit Messgröße, Deadline und Fortschritt");
    try{ BL.ui.setContext(root, act.length ? T("{n} aktiv", {n: act.length}) : ""); }catch(e){}
    $("closedBox").hidden = !cl.length;
    $("closedSum").textContent = T("Abgeschlossen & pausiert ({length})", {length: cl.length});
    var c = BL.config.get(), free = (c.profile.goals||[]).filter(Boolean);
    $("migr").hidden = !(free.length && !items.length);
    if(!$("migr").hidden) $("migrTxt").textContent = T("Du hast Freitext-Ziele im Profil – jetzt strukturieren? ({x}{x2})", {x: free.slice(0,3).join("; "), x2: free.length>3?" …":""});
  }

  /* ---------- Formular ---------- */
  function setStartNote(t, bad){ var n = $("startNote"); n.textContent = t||""; n.className = "fnote"+(bad?" bad":""); }
  function fillMetrik(typ, sel){
    var box = $("rMetrik"), s = $("fMetrik");
    box.hidden = ["koerperwert","kraft","blutmarker"].indexOf(typ)<0;
    $("lMetrik").textContent = typ==="koerperwert" ? T("Körperwert") : typ==="kraft" ? T("Übung (aus dem Trainingslog)") : T("Marker");
    if(box.hidden){ s.innerHTML = ""; return Promise.resolve(); }
    if(typ==="koerperwert"){
      s.innerHTML = Object.keys(G.bodyMetrics).map(function(k){ return '<option value="'+k+'">'+esc(T(G.bodyMetrics[k].label))+' ('+esc(G.bodyMetrics[k].unit)+')</option>'; }).join("");
      if(sel) s.value = sel; return Promise.resolve();
    }
    s.innerHTML = '<option value="">'+T("lädt …")+"</option>";
    return G.knownMetrics(typ, G.context()).then(function(list){
      if(typ==="kraft") s.innerHTML = list.map(function(n){ return '<option value="'+esc(n)+'">'+esc(n)+'</option>'; }).join("") || ('<option value="">'+T("(keine Übungen gefunden)")+"</option>");
      else {
        list.sort(function(a,b){ return (b.hat_werte-a.hat_werte) || a.name.localeCompare(b.name, "de"); });
        s.innerHTML = list.map(function(m){ return '<option value="'+esc(m.id)+'">'+esc(m.name)+(m.unit?" ("+esc(m.unit)+")":"")+(m.hat_werte?"":" "+T("– noch ohne Messwert"))+'</option>'; }).join("");
      }
      if(sel) s.value = sel;
    }).catch(function(){ s.innerHTML = '<option value="">'+T("(nicht ladbar)")+"</option>"; });
  }
  function defaultUnit(typ, metrik){
    if(typ==="gewicht"||typ==="kraft") return "kg";
    if(typ==="koerperwert") return (G.bodyMetrics[metrik]||{}).unit||"";
    if(typ==="gewohnheit") return "×/Woche";
    return "";
  }
  function defaultDir(typ, metrik){
    if(typ==="gewicht" || (typ==="koerperwert" && metrik==="ruhepuls")) return "runter";
    if(typ==="blutmarker") return "halten";
    return "hoch";
  }
  async function prefillStart(){
    if(editing || formStart.dirty) return;
    var typ = $("fTyp").value, metrik = typ==="gewicht" ? "gewicht" : $("fMetrik").value;
    if(["gewicht","koerperwert","kraft","blutmarker"].indexOf(typ)<0){ setStartNote(""); return; }
    setStartNote(T("Lese aktuellen Wert …"));
    try{
      var cur = await G.current(typ, metrik);
      if(formStart.dirty || editing) return;
      if(cur){ $("fStart").value = G.num(cur.wert).replace(/\./g,""); formStart.datum = cur.stand; setStartNote(T("Start automatisch aus den Daten: {wert} ({quelle}, Stand {stand}). Du kannst ihn ändern.", {wert: G.num(cur.wert), quelle: cur.quelle, stand: G.fmtDate(cur.stand)})); }
      else { $("fStart").value = ""; formStart.datum = null; setStartNote(T("Kein aktueller Messwert gefunden – Start bitte selbst eintragen."), true); }
    }catch(e){ setStartNote(T("Wert nicht lesbar: {e}", {e: (e&&e.message)||e}), true); }
  }
  function syncTypeFields(){
    var typ = $("fTyp").value;
    $("rMess").hidden = ["gewicht","koerperwert","kraft","blutmarker"].indexOf(typ)<0;
    $("rHab").hidden = typ!=="gewohnheit";
    if(!editing) $("fRichtung").value = defaultDir(typ, $("fMetrik").value);
    $("fEinheit").value = defaultUnit(typ, $("fMetrik").value);
  }
  async function onTyp(){
    formStart = {dirty:false, datum:null}; $("fStart").value = ""; setStartNote("");
    var typ = $("fTyp").value;
    syncTypeFields();
    await fillMetrik(typ);
    $("fEinheit").value = typ==="blutmarker" ? blutUnit() : defaultUnit(typ, $("fMetrik").value);
    if(!editing) $("fRichtung").value = defaultDir(typ, $("fMetrik").value);
    prefillStart();
  }
  function blutUnit(){ var t = $("fMetrik").selectedOptions[0]; var m = t && /\(([^()]*)\)/.exec(t.textContent); return m ? m[1] : ""; }
  function onMetrik(){
    var typ = $("fTyp").value;
    $("fEinheit").value = typ==="blutmarker" ? blutUnit() : defaultUnit(typ, $("fMetrik").value);
    if(!editing) $("fRichtung").value = defaultDir(typ, $("fMetrik").value);
    formStart.dirty = false; prefillStart();
  }
  async function openForm(g){
    editing = g || null; formStart = {dirty:!!g, datum: g && g.startDatum};
    $("form").hidden = false; $("fMsg").textContent = ""; $("fMsg").className = "fnote"; setStartNote("");
    $("formTitle").textContent = g ? T("Ziel bearbeiten") : T("Neues Ziel");
    $("fTyp").disabled = !!g; $("fMetrik").disabled = !!g;
    if(g){
      $("fTyp").value = g.typ; $("fTitel").value = g.titel; syncTypeFields();
      await fillMetrik(g.typ, g.metrik);
      $("fRichtung").value = g.richtung; $("fEinheit").value = g.einheit||"";
      $("fStart").value = g.start==null ? "" : String(g.start).replace(".", ","); $("fZiel").value = g.ziel==null ? "" : String(g.ziel).replace(".", ",");
      $("fDeadline").value = g.deadline||""; $("fNotiz").value = g.notiz||"";
      if(g.typ==="gewohnheit"){ $("fFreq").value = g.haeufigkeit ? g.haeufigkeit.proWoche : 3; $("fTrack").value = g.tracking||"manuell"; }
    } else {
      $("fTyp").value = "gewicht"; $("fTitel").value = ""; $("fZiel").value = ""; $("fStart").value = ""; $("fDeadline").value = ""; $("fNotiz").value = ""; $("fFreq").value = 3; $("fTrack").value = "training";
      await onTyp();
    }
    $("form").scrollIntoView && $("form").scrollIntoView({block:"nearest"});
    $("fTitel").focus();
  }
  function closeForm(){ editing = null; $("form").hidden = true; }
  async function save(e){
    e.preventDefault();
    var msg = $("fMsg"); msg.className = "fnote"; msg.textContent = "";
    var typ = editing ? editing.typ : $("fTyp").value, doc = {titel:$("fTitel").value, notiz:$("fNotiz").value, deadline:$("fDeadline").value || null};
    var measurable = ["gewicht","koerperwert","kraft","blutmarker"].indexOf(typ)>=0;
    if(!editing) doc.typ = typ;
    if(measurable){
      var st = G.parseNum($("fStart").value), zi = G.parseNum($("fZiel").value);
      if(Number.isNaN(st) || Number.isNaN(zi)){ msg.className = "fnote bad"; msg.textContent = T("Start und Zielwert müssen Zahlen sein."); return; }
      if(zi==null){ msg.className = "fnote bad"; msg.textContent = T("Bitte einen Zielwert eintragen."); return; }
      doc.richtung = $("fRichtung").value; doc.einheit = $("fEinheit").value; doc.start = st; doc.ziel = zi;
      if(st!=null) doc.startDatum = (editing && editing.start===st) ? editing.startDatum : (formStart.datum || G.today());
      if(typ!=="gewicht") doc.metrik = $("fMetrik").value;
    } else if(typ==="gewohnheit"){
      doc.haeufigkeit = {proWoche: Number($("fFreq").value)}; doc.tracking = $("fTrack").value;
    }
    $("fSave").disabled = true;
    try{
      if(editing) await G.update(editing.id, doc); else await G.create(doc);
      closeForm();
    }catch(err){ msg.className = "fnote bad"; msg.textContent = (err && err.message) || T("Speichern fehlgeschlagen"); }
    finally{ $("fSave").disabled = false; }
    render();
  }

  /* ---------- Aktionen ---------- */
  async function setStatus(g, status){ try{ await G.update(g.id, {status:status}); }catch(e){ console.warn(e); } render(); }
  root.addEventListener("click", async function(e){
    var b = e.target.closest("button");
    if(!b){
      /* Tipp irgendwo auf die Karte (nicht auf Links oder Felder) öffnet das Aktions-Sheet */
      var cardEl = e.target.closest("article.gcard");
      if(cardEl && !e.target.closest("a,input,select,textarea,summary,.sheet")) openActions(cardEl.dataset.id);
      return;
    }
    if(b.id==="newGoal" || b.dataset.act==="new"){ openForm(null); return; }
    if(b.id==="fCancel"){ closeForm(); return; }
    if(b.id==="migrBtn"){
      var free = (BL.config.get().profile.goals||[]).filter(Boolean);
      var toCoach = function(){
        BL.nav.go("coach");
        BL.emit("coachprompt", T("Ich habe Freitext-Ziele in meinem Profil: {ziele}. Hilf mir, daraus strukturierte Ziele zu machen: Schau dir meine aktuellen Werte an, frag nach, was unklar ist (Zielwert, Deadline), und lege jedes Ziel erst nach meiner Bestätigung mit create_goal an.", {ziele: free.join("; ")}));
      };
      /* Gate „coach“ (BL.premium, Plan 7.5): bei gesperrtem Feature erscheint das Premium-Sheet statt des Coach */
      if(BL.premium && typeof BL.premium.gate==="function") BL.premium.gate("coach", toCoach); else toCoach();
      return;
    }
    var art = b.closest("[data-id]"); if(!art || !b.dataset.act) return;
    var x = items.filter(function(i){ return i.g.id===art.dataset.id; })[0]; if(!x) return;
    var g = x.g, a = b.dataset.act;
    if(a!=="del" && armId){ armId = null; }
    if(a==="menu"){ openActions(g.id); return; }
    if(a!=="plus" && a!=="minus" && a!=="del") closeActions();   /* Aktion aus dem Sheet: erst schließen, dann ausführen */
    if(a==="edit") openForm(g);
    else if(a==="pause") setStatus(g, "pausiert");
    else if(a==="done") setStatus(g, "erreicht");
    else if(a==="drop") setStatus(g, "verworfen");
    else if(a==="activate") setStatus(g, "aktiv");
    else if(a==="plus" || a==="minus"){ try{ await G.bump(g, a==="plus"?1:-1); }catch(err){ console.warn(err); } render(); }
    else if(a==="del"){
      /* zweistufig: erst „Wirklich löschen?“ (Knopf im Sheet ändert sich), dann löschen */
      if(armId!==g.id){
        armId = g.id; b.classList.add("arm"); b.textContent = T("Wirklich löschen? Nochmal tippen");
        clearTimeout(armTimer); armTimer = setTimeout(function(){ armId = null; if(b.isConnected){ b.classList.remove("arm"); b.textContent = T("Löschen"); } }, 4000);
        return;
      }
      clearTimeout(armTimer); armId = null; closeActions();
      try{ await G.remove(g.id); }catch(err){ console.warn(err); } render();
    }
  });
  $("form").addEventListener("submit", save);
  $("fTyp").addEventListener("change", onTyp);
  $("fMetrik").addEventListener("change", onMetrik);
  $("fStart").addEventListener("input", function(){ formStart.dirty = true; });

  BL.on("view", function(t){ if(t==="ziele") render(); });
  BL.on("goals", function(){ render(); });
  BL.on("config", function(){ render(); });
  render();
