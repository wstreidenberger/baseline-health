/* Design-Muster (Token „design-muster“): zeigt alle zwölf Bauteile von Design 2.0 mit Beispieldaten in beiden Themen (Dunkel und Hell).
   Beispieldaten sind erfunden; die Seite liest und schreibt keine Nutzerdaten. Bauteile: BL.ui.dial (Tagesuhr), BL.ui.v2.* (übrige), CSS bl2-* in shell/components.css.
   Texte: Namensraum dm.* (src/i18n/parts/dm.*.json). Erreichbar nur über die Suche und Einstellungen -> Über Baseline. */
(function(){
  "use strict";
  var $ = function(id){ return document.getElementById(id); };
  var T = function(k, p){ return BL.t(k, p); };
  var esc = BL.ui.esc, V = BL.ui.v2;
  function root(){ return BL.nav.root("dm"); }

  function lbl(n, key, sub){ return '<div class="bl2-lbl"><b>' + n + "</b><span>" + esc(T(key)) + (sub ? " · " + esc(T(sub)) : "") + "</span></div>"; }

  /* Beispiel „Heute“: Schlaf 22:27 bis 05:35 (über Mitternacht), jetzt 11:00, offene und erledigte Punkte */
  function dialOpts(){
    return {
      boegen: [{von: "22:27", bis: "05:35", art: "schlaf", name: T("dm.s.schlaf")}],
      marken: [
        {zeit: "08:00", zustand: "erledigt", name: T("dm.s.supp.m"), ziel: "supplements"},
        {zeit: "09:30", zustand: "verpasst", name: T("dm.s.wasser"), ziel: "ernaehrung"},
        {zeit: "13:00", zustand: "offen", name: T("dm.s.essen"), ziel: "ernaehrung"},
        {zeit: "17:00", zustand: "offen", name: T("dm.s.training"), ziel: "training"},
        {zeit: "19:30", zustand: "offen", name: T("dm.s.supp.a"), ziel: "supplements"}
      ],
      jetzt: "11:00",
      mitte: {satz: T("dm.s.satz"), unter: T("dm.s.unter")},
      onMark: function(m){ BL.ui.toast(T("dm.toast", {zeit: BL.dialMath.hhmm(m.zeit), name: m.name})); }
    };
  }
  function specimen(){
    var h = "";
    h += '<div class="dm-c">' + lbl(1, "dm.c1") + '<div data-dial></div></div>';
    h += '<div class="dm-c">' + lbl(1, "dm.c1.alt") + BL.ui.dialHtml({
      boegen: [{von: "22:27", bis: "05:35", art: "schlaf", name: T("dm.s.schlaf"), breit: true}], jetzt: "11:00", alt: "2026-11-02",
      mitte: {zahl: "6:53", unter: T("dm.s.alt.unter")}, marken: []
    }) + "</div>";
    h += '<div class="dm-c">' + lbl(2, "dm.c2") + V.next({k: T("dm.s.next.k"), titel: T("dm.s.supp.m"), knopf: T("dm.s.next.knopf"), act: "demo"}) + "</div>";
    h += '<div class="dm-c">' + lbl(3, "dm.c3") + '<div class="dm-list">' +
      V.row({zeit: "13:00", punkt: "offen", titel: T("dm.s.essen"), wert: "2.300 kcal"}) +
      V.row({zeit: "17:00", punkt: "offen", titel: T("dm.s.training"), wert: T("dm.s.zone"), tap: true, act: "demo"}) +
      V.row({zeit: "19:30", punkt: "ok", titel: T("dm.s.supp.a"), wert: "3"}) +
      V.row({zeit: "22:30", punkt: "nacht", titel: T("dm.s.schlafen"), wert: T("dm.s.zuletzt")}) + "</div></div>";
    h += '<div class="dm-c">' + lbl(4, "dm.c4", "dm.c4.sub") + '<div class="dm-col">' +
      V.cmp({name: T("dm.s.tief"), wert: 42, schnitt: 71, max: 100, text: "0:42", schnittText: "1:11"}) +
      V.cmp({name: "REM", wert: 68, schnitt: 84, max: 100, text: "1:08", schnittText: "1:24", zustand: "abweichend"}) +
      V.cmp({name: T("dm.s.dauer"), wert: 413, schnitt: 406, max: 500, text: "6:53", schnittText: "6:46"}) +
      V.cmp({name: T("dm.s.wach"), wert: 15, schnitt: null, max: 100, text: "0:15", farbe: "sun"}) + "</div></div>";
    h += '<div class="dm-c">' + lbl(5, "dm.c5") + '<div class="dm-col">' +
      V.hint({art: "dv", text: T("dm.s.hint.dv"), zaehler: "+3", tap: true, act: "demo"}) +
      V.hint({art: "crit", text: T("dm.s.hint.crit"), zaehler: "1"}) + "</div></div>";
    h += '<div class="dm-c">' + lbl(6, "dm.c6") + V.tabs({label: T("dm.c6"), aktiv: "schlaf", items: [{k: "erholung", label: T("dm.s.tab.erholung")}, {k: "schlaf", label: T("dm.s.tab.schlaf")}, {k: "masse", label: T("dm.s.tab.masse")}, {k: "daten", label: T("dm.s.tab.daten")}]}) + "</div>";
    h += '<div class="dm-c">' + lbl(7, "dm.c7") + '<div class="dm-dockbox">' + V.dock({label: T("dm.c7"), aktiv: "heute", items: [
      {k: "heute", icon: "heute", label: T("dm.s.dock.heute")}, {k: "training", icon: "training", label: T("dm.s.dock.training")}, {k: "koerper", icon: "koerper", label: T("dm.s.dock.koerper")},
      {k: "ernaehrung", icon: "ernaehrung", label: T("dm.s.dock.ernaehrung")}, {k: "coach", icon: "coach", label: T("dm.s.dock.coach")}]}) + "</div></div>";
    h += '<div class="dm-c">' + lbl(8, "dm.c8") + '<div class="dm-row">' + V.btn({art: "main", text: T("dm.s.btn.main"), act: "demo"}) + V.btn({art: "side", text: T("dm.s.btn.side"), act: "demo"}) + "</div>" +
      V.btn({art: "big", text: T("dm.s.btn.big"), klein: T("dm.s.btn.big.klein"), act: "demo"}) + "</div>";
    h += '<div class="dm-c">' + lbl(9, "dm.c9") + V.acts([{icon: "fotos", text: T("dm.s.act.foto"), act: "demo"}, {icon: "plus", text: T("dm.s.act.schnell"), act: "demo"}, {icon: "ernaehrung", text: T("dm.s.act.abw"), act: "demo"}]) + "</div>";
    h += '<div class="dm-c">' + lbl(10, "dm.c10") + V.rings({ringe: [
      {label: "kcal", wert: 0.62, vorschau: 1, art: "ok", legende: T("dm.s.ring.kcal")}, {label: T("dm.s.protein"), wert: 0.4, vorschau: 0.92, art: "night", legende: T("dm.s.ring.protein")}],
      mitte: {zahl: "1.430", unter: T("dm.s.ring.unter")}}) + "</div>";
    h += '<div class="dm-c">' + lbl(11, "dm.c11") + V.fold({titel: T("dm.s.fold1"), html: esc(T("dm.s.fold.text"))}) + V.fold({titel: T("dm.s.fold2"), html: esc(T("dm.s.fold.text")), offen: true}) + "</div>";
    h += '<div class="dm-c">' + lbl(12, "dm.c12") + '<div class="dm-row">' + V.old({label: T("dm.s.dauer"), wert: "6:53 h", datum: "2026-11-02"}) + V.old({label: T("dm.s.gewicht"), wert: "78,4 kg", datum: "2026-10-27"}) + "</div></div>";
    h += '<div class="dm-c">' + lbl(13, "dm.c13", "dm.c13.sub") + '<div class="dm-col">' +
      V.range({name: T("dm.s.gewicht"), wert: 80.6, lo: null, hi: 78, min: 74, max: 84, text: "80,6 kg", zustand: "neutral", hiText: "78"}) +
      V.range({name: T("dm.s.puls"), wert: 62, lo: 50, hi: 70, text: "62 bpm"}) +
      V.range({name: T("dm.s.druck"), wert: 150, lo: 90, hi: 129, text: "150", zustand: "dv"}) +
      V.range({name: T("dm.s.druck"), wert: 148, lo: 90, hi: 129, text: "148", alt: "2026-10-27"}) + "</div></div>";
    h += '<div class="dm-c">' + lbl(14, "dm.c14", "dm.c14.sub") + '<svg class="bl2-chart" viewBox="0 0 300 120" width="100%" role="img" aria-label="' + esc(T("dm.c14")) + '">' +
      '<line class="grid" x1="30" x2="294" y1="100" y2="100"/><text x="26" y="104" text-anchor="end">0</text>' +
      [40, 62, 38, 70, 55, 48, 66].map(function(v, i){ var x = 40 + i * 36, y = 100 - v; return '<rect class="bar' + (i === 6 ? " is-last" : "") + '" x="' + x + '" y="' + y + '" width="26" height="' + v + '" rx="3" fill="var(--night)"/>'; }).join("") +
      V.chartAvg({x1: 30, x2: 294, y: 100 - 54, text: "Ø 54"}) + V.chartEnd({x: 249, y: 34, text: "66"}) + "</svg></div>";
    h += '<div class="dm-c">' + lbl(15, "dm.c15", "dm.c15.sub") + V.week({label: T("dm.c15"), act: "demo", tage: [
      {datum: "2026-11-04", text: T("dm.s.wd.mi"), name: T("dm.s.wd.mi.n"), zustand: "erfasst"}, {datum: "2026-11-05", text: T("dm.s.wd.do"), name: T("dm.s.wd.do.n"), zustand: "erfasst"},
      {datum: "2026-11-06", text: T("dm.s.wd.fr"), name: T("dm.s.wd.fr.n"), zustand: "offen"}, {datum: "2026-11-07", text: T("dm.s.wd.sa"), name: T("dm.s.wd.sa.n"), zustand: "aus"},
      {datum: "2026-11-08", text: T("dm.s.wd.so"), name: T("dm.s.wd.so.n"), zustand: "erfasst"}, {datum: "2026-11-09", text: T("dm.s.wd.mo"), name: T("dm.s.wd.mo.n"), zustand: "offen"},
      {datum: "2026-11-10", text: T("dm.s.wd.di"), name: T("dm.s.wd.di.n"), zustand: "heute", erfasst: false}]}) + "</div>";
    h += '<div class="dm-c">' + lbl(16, "dm.c16", "dm.c16.sub") + '<div style="display:flex;gap:18px;align-items:center;flex-wrap:wrap">' + V.ringtimer({rest: 45, total: 90, lauf: true, label: T("dm.c16.lauf")}) + V.ringtimer({rest: 90, total: 90, label: T("dm.c16.bereit")}) + V.ringtimer({rest: 0, total: 90, lauf: true, label: T("dm.c16.aus")}) + "</div></div>";
    if(BL.beta) h += '<div class="dm-c">' + lbl(17, "beta.dm.titel", "beta.dm.sub") + '<div class="dm-row" data-beta-muster><span>' + esc(T("beta.name")) + "</span>" + BL.beta.html() + BL.beta.knopfHtml() + "</div></div>";
    return h;
  }

  function render(){
    var r = root(); if(!r) return;
    $("dmIntro").textContent = T("dm.intro");
    $("dmHDark").textContent = T("dm.dark");
    $("dmHLight").textContent = T("dm.light");
    ["Dark", "Light"].forEach(function(n){
      var box = $("dm" + n); if(!box) return;
      box.innerHTML = specimen();
      var ph = box.querySelector("[data-dial]"); if(ph) ph.replaceWith(BL.ui.dial(dialOpts()));   /* Element mit Klick-Verdrahtung statt HTML-String */
      if(BL.beta) BL.beta.binde(box, r);
    });
  }
  root().addEventListener("click", function(e){
    var t = e.target.closest && e.target.closest(".bl2-tab");
    if(t){ Array.prototype.forEach.call(t.parentNode.children, function(b){ b.setAttribute("aria-pressed", String(b === t)); }); return; }
    var a = e.target.closest && e.target.closest("[data-act=demo]");
    if(a) BL.ui.toast(T("dm.toast.demo"));
  });
  BL.on("view", function(tok){ if(tok === "design-muster") render(); });
  BL.on("lang", render);
  render();
})();
