/* ===================================================================
   Haut & Pflege: Anbindung an Heute und Mehr (Plan 1.8, P3). Besitzer: P3.
   - Fällige Routinen als Tagespunkte der Uhr (ab 2.5.0, Teil A5; vorher Karte „Haut & Pflege heute“): BL.careExt.punkte() liefert sie an Heute (Modul ov).
     Eine Kombination (Routine, Slot) je Punkt; „Bei Bedarf“ ohne Log ergibt keinen Punkt. Tippen öffnet BL.care.openDaySheet mit der Kombination zuerst.
   - Zeile in Mehr (profil:rows, Gruppe bereiche, order 15): sichtbar, wenn das Modul sichtbar und nicht im Dock ist. Untertitel „n Routinen · heute m fällig“.
   Zustand aus BL.care.watch (ab app:ready), Neuberechnung bei Änderung von Daten, Trainings-Einheit, app:resume, Ansicht Heute und um Mitternacht.
   Kein Auto-Füllen, keine Weitergabe an den Coach. Texte: Namensraum care.heute.* / care.mehr.* (parts/care-heute.*.json).
   =================================================================== */
(function(){
  "use strict";
  var U = BL.util.day, ymd = U.ymd;
  function t(k, p){ try{ return BL.t ? BL.t(k, p) : k; }catch(e){ return k; } }
  var S = {rows: [], routinen: 0, faellig: 0, trainingNote: false, sig: ""}, snap = null, started = false, midTimer = null, sessOpen = false, finishedToday = false, sessOff = null;

  /* Name des Bereichs: Standard (übersetzt) oder der selbst vergebene Name */
  function modName(){ try{ return BL.nav.labelOf("pflege"); }catch(e){ return t("module.pflege"); } }
  /* 2.35.0 (B11): Tageszeit nur anhängen, wenn der Name sie nicht schon trägt (vorher „Gesicht morgens morgens“) */
  function nameOf(e){
    var n = e.routine.name || "", sl = e.slot ? BL.care.slotLabel(e.slot) : "";
    return sl && n.toLowerCase().indexOf(String(sl).toLowerCase()) < 0 ? (n ? n + " " : "") + sl : n;
  }
  function sessFinished(rows){
    var today = ymd();
    return (rows || []).some(function(d){ var s = d && (typeof d.peek === "function" ? d.peek() : typeof d.data === "function" ? d.data() : d); return s && s.date === today && !s.fake && (s.finished === true || s.quick === true); });
  }
  function watchSessions(){
    BL.store("").then(function(d){
      if(!d) return;
      d.collection("sessions").onSnapshot(function(s){ var f = sessFinished(s && s.docs || []); if(f !== finishedToday){ finishedToday = f; later(); } }, function(){});
    }).catch(function(){});
  }
  function compute(){
    var today = ymd(), st = [];
    if(snap && BL.care){
      try{ st = BL.care.dayStatus(snap.routinen, snap.logs, today, snap.ctx); }catch(e){ console.error("care-ext:", e); }
    }
    var rows = st.filter(function(e){ return !(e.bedarf && !e.hatLog); });
    S.rows = rows;
    S.routinen = snap ? snap.routinen.filter(function(r){ return r.aktiv !== false; }).length : 0;
    var ids = {}; rows.forEach(function(e){ ids[e.routine.id] = 1; });
    S.faellig = Object.keys(ids).length;   /* Routinen, nicht Chips */
    S.trainingNote = sessOpen && !finishedToday && rows.some(function(e){ return e.routine.rhythmus && e.routine.rhythmus.art === "ereignis" && e.routine.rhythmus.ereignis === "training"; });
    S.trainingAus = false;
    try{ S.trainingAus = !!(BL.bereiche && !BL.bereiche.an("training")) && rows.some(function(e){ return e.routine.rhythmus && e.routine.rhythmus.art === "ereignis" && e.routine.rhythmus.ereignis === "training"; }); }catch(e){}
    var sig = JSON.stringify([today, modName(), S.routinen, S.trainingNote, S.trainingAus, rows.map(function(e){ return [e.key, e.routine.name, e.gesamt, e.erledigt, e.uebersprungen]; })]);
    var changed = sig !== S.sig; S.sig = sig;
    return changed;
  }
  function recompute(force){
    var changed = compute();
    if(changed || force){ try{ BL.emit("ext:heute:rows", null); BL.emit("ext:profil:rows", null); }catch(e){} }
  }
  var timer = null;
  function later(){ clearTimeout(timer); timer = setTimeout(function(){ recompute(false); }, 60); }
  function arm(){
    clearTimeout(midTimer);
    midTimer = setTimeout(function(){ recompute(true); arm(); }, U.msToMidnight() + 5000);
  }

  /* Teil A5 (E17): Fällige Routinen sind Tagespunkte der Uhr (Modul ov, buildItems). Die frühere Karte „Haut & Pflege heute“ im Slot heute:rows entfällt.
     BL.careExt.punkte() -> [{key, routine, slot, name, gesamt, erledigt, uebersprungen, state, ereignis, hinweis}] (leer, wenn Haut aus oder Modul Pflege ausgeblendet).
     Zustand und Fälligkeit kommen unverändert aus BL.care.dayStatus; hier wird nichts neu gerechnet. */
  function punkte(){
    try{ if(BL.bereiche && !BL.bereiche.an("skin")) return []; }catch(e){}
    if(!modVisible()) return [];
    return S.rows.map(function(e){
      var tr = !!(e.routine.rhythmus && e.routine.rhythmus.art === "ereignis" && e.routine.rhythmus.ereignis === "training");
      return {key: e.key, routine: e.routine, slot: e.slot, name: nameOf(e), gesamt: e.gesamt, erledigt: e.erledigt, uebersprungen: !!e.uebersprungen, state: BL.care.chipState(e), ereignis: tr,
        hinweis: tr && S.trainingAus ? t("bereiche2.pflege.trainingAus") : tr && S.trainingNote ? t("care.heute.note.training") : ""};
    });
  }
  BL.careExt = {punkte: punkte};

  function cfg(){ try{ return BL.config.get(); }catch(e){ return null; } }
  function modVisible(){ var c = cfg(); return !!(c && c.modules && BL.config.zeigt("pflege", c)); }
  function inDock(){ try{ return BL.config.dockKeys().indexOf("pflege") >= 0; }catch(e){ return false; } }
  BL.ui.ext.add("profil:rows", {id: "pflege", bereich: "skin", group: "bereiche", order: 15, icon: "pflege", when: function(){ return modVisible() && !inDock(); },
    label: function(){ return BL.nav.labelOf("pflege"); },
    sub: function(){ return S.routinen ? t("care.mehr.sub", {n: S.routinen, m: S.faellig}) : t("care.mehr.sub.leer"); },
    goto: "pflege"});

  function start(){
    if(started) return; started = true;
    BL.care.watch(function(s){ snap = s; later(); });
    watchSessions();
    arm();
  }
  BL.on("app:ready", start);
  BL.on("tl:session", function(m){ var o = !!(m && m.open); if(o !== sessOpen){ sessOpen = o; later(); } });
  BL.on("app:resume", function(){ if(started){ recompute(false); arm(); } });
  BL.on("view", function(tok){ if(started && tok === "uebersicht") recompute(false); });
  BL.on("config", function(){ if(started) later(); });
})();
