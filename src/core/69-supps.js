/* ===================================================================
   BL.supps – reine Regeln für den Bereich Supps & Meds (Design 2.0, Stufe D3 Paket S, docs/PLAN-2.0-DESIGN-D3.md, „Bauplan Paket S“).
   Kein DOM, kein Zustand, getestet in test/unit/supps2.spec.mjs. Texte stehen nur als Schlüssel (sp2.*, src/i18n/parts/sp2.<sprache>.json);
   das Modul (src/modules/sp) setzt Zahlen und Namen ein. Sätze nennen nur Zahlen und Zustände, nie eine Empfehlung. Medizinische Texte (inj.*, intake.adh.*, auto.*) bleiben unberührt und stehen nur als Verweis.
   BL.supps.WOERTER_MAX                 6 (höchstens sechs Wörter im Antwort-Satz)
   BL.supps.woerter(text)               Anzahl Wörter
   BL.supps.erledigt(p)                 Paket gilt als erledigt: angenommen (Auto-Füllen) oder alle Einträge abgehakt
   BL.supps.stand(pakete, Z?)           aus BL.intake.heute().pakete -> {gesamt, genommen, angenommen, offen, naechstes}; „genommen“ = alle Einträge abgehakt, „angenommen“ = Auto-Füllen ohne Dokument, „offen“ = der Rest
   BL.supps.naechstes(pakete, Z?)       offenes Paket mit der frühesten üblichen Zeit (BL.heute.paketZeit), bei gleicher Zeit die Reihenfolge der Liste; ohne Z nur die Reihenfolge; sonst null
   BL.supps.satzHeute(inp)              inp {aktive, pakete, Z?} -> {art, key, p, unter: {key, p, anhang?} | null, aktion: "anlegen" | "nehmen" | null, naechstes}
                                        Reihenfolge: keine | keinpaket | offen | nichts | alles
   BL.supps.satzAktuell(inp)            inp {aktive, eintraege, kaeufe} -> {art, key, p, unter | null, aktion: "anlegen" | null}
   BL.supps.satzVerwalten(inp)          inp {eintraege, filter (Anzeigetext), treffer} -> {art, key, p, unter | null, aktion: "anlegen"}
   BL.supps.satzInj(inp)                inp {letzte: {praeparat, dosis, wann, stelle, stunden} | null} -> {art, key, p, unter: {raw} | {key}, aktion: "protokollieren"}
   BL.supps.uhrZeiten(cfg, starts)      übliche Zeiten wie Heute: BL.heute.zeiten(cfg, BL.heute.bettMedian(starts))
   BL.supps.marken(pakete, Z, groesse)  Marken der Tagesuhr (gebündelt wie auf Heute) -> [{zeit, n, zustand, pakete: [Paket]}]
   =================================================================== */
(function(){
  "use strict";
  var WORTER = 6;
  function woerter(t){ var s = String(t == null ? "" : t).trim(); return s ? s.split(/\s+/).length : 0; }
  function erledigt(p){ return !!p && (!!p.angenommen || (p.gesamt > 0 && p.genommen >= p.gesamt)); }
  function list(p){ return (Array.isArray(p) ? p : []).filter(function(x){ return x && x.gesamt > 0; }); }
  function minute(p, Z){ return Z && BL.heute && typeof BL.heute.paketZeit === "function" ? BL.heute.paketZeit(p.zeit, Z) : 0; }
  function naechstes(pakete, Z){
    var best = null, bm = Infinity;
    list(pakete).forEach(function(p){
      if(erledigt(p)) return;
      var m = minute(p, Z);
      if(best === null || m < bm){ best = p; bm = m; }
    });
    return best;
  }
  function stand(pakete, Z){
    var l = list(pakete), r = {gesamt: l.length, genommen: 0, angenommen: 0, offen: 0, naechstes: null};
    l.forEach(function(p){ if(p.angenommen) r.angenommen++; else if(erledigt(p)) r.genommen++; else r.offen++; });
    r.naechstes = naechstes(l, Z);
    return r;
  }
  function satzHeute(inp){
    inp = inp || {};
    var aktive = inp.aktive | 0, st = stand(inp.pakete, inp.Z);
    if(aktive <= 0) return {art: "keine", key: "sp2.he.keine", p: {}, unter: null, aktion: "anlegen", naechstes: null};
    if(st.gesamt === 0) return {art: "keinpaket", key: "sp2.he.keinpaket", p: {}, unter: {key: "sp2.he.keinpaket.unter", p: {n: aktive}}, aktion: null, naechstes: null};
    if(st.offen > 0){
      var nx = st.naechstes, k = nx ? Math.max(0, nx.gesamt - nx.genommen) : 0;
      return {art: "offen", key: "sp2.he.offen", p: {n: st.offen}, unter: nx ? {key: "sp2.he.offen.unter", p: {zeit: nx.label == null ? nx.zeit : nx.label, k: k}} : null, aktion: "nehmen", naechstes: nx};
    }
    if(st.angenommen > 0) return {art: "nichts", key: "sp2.he.nichts", p: {}, unter: {key: "sp2.he.nichts.unter", p: {n: st.angenommen}, anhang: "auto.sp.angenommen"}, aktion: null, naechstes: null};
    return {art: "alles", key: "sp2.he.alles", p: {}, unter: {key: "sp2.he.alles.unter", p: {m: st.gesamt}}, aktion: null, naechstes: null};
  }
  function satzAktuell(inp){
    inp = inp || {};
    var a = inp.aktive | 0, e = inp.eintraege | 0, k = inp.kaeufe | 0;
    var unter = e > 0 ? {key: "sp2.ak.unter", p: {x: e, y: k}} : null;
    if(a <= 0) return {art: "keine", key: "sp2.ak.keine", p: {}, unter: unter, aktion: "anlegen"};
    return {art: "aktiv", key: "sp2.ak.n", p: {n: a}, unter: unter, aktion: null};
  }
  function satzVerwalten(inp){
    inp = inp || {};
    var e = inp.eintraege | 0;
    if(e <= 0) return {art: "keine", key: "sp2.ve.keine", p: {}, unter: null, aktion: "anlegen"};
    return {art: "n", key: "sp2.ve.n", p: {n: e}, unter: {key: "sp2.ve.unter", p: {filter: inp.filter == null ? "" : String(inp.filter), n: inp.treffer | 0}}, aktion: "anlegen"};
  }
  function satzInj(inp){
    inp = inp || {};
    var l = inp.letzte;
    if(!l) return {art: "keine", key: "sp2.in.keine", p: {}, unter: {key: "inj.hero.leer"}, aktion: "protokollieren"};
    var h = typeof l.stunden === "number" && isFinite(l.stunden) ? Math.max(0, l.stunden) : 0;
    /* gleiche Rundung wie die bisherige Zeile (inj.ago.h unter 48 Stunden, sonst inj.ago.d) */
    var ago = h < 48 ? {key: "inj.ago.h", p: {n: Math.max(1, Math.round(h))}} : {key: "inj.ago.d", p: {n: Math.round(h / 24)}};
    var teile = [[l.praeparat, l.dosis].filter(Boolean).join(" · "), [l.wann, l.stelle].filter(Boolean).join(" · ")].filter(Boolean);
    return {art: "zuletzt", key: "sp2.in.zuletzt", p: {}, ago: ago, unter: {raw: teile.join(" · ")}, aktion: "protokollieren"};
  }
  function uhrZeiten(cfg, starts){ return BL.heute.zeiten(cfg, BL.heute.bettMedian(starts)); }
  function marken(pakete, Z, groesse){
    var pts = list(pakete).map(function(p){ return {zeit: minute(p, Z), paket: p}; });
    return BL.heute.buendeln(pts, groesse || 220).map(function(g){
      var ps = g.punkte.map(function(x){ return x.paket; });
      return {zeit: g.zeit, n: g.n, zustand: ps.every(erledigt) ? "erledigt" : "offen", pakete: ps};
    });
  }
  BL.supps = {WOERTER_MAX: WORTER, woerter: woerter, erledigt: erledigt, stand: stand, naechstes: naechstes, satzHeute: satzHeute, satzAktuell: satzAktuell, satzVerwalten: satzVerwalten, satzInj: satzInj, uhrZeiten: uhrZeiten, marken: marken};
})();
