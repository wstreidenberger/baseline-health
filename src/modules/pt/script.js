/* Protokolle (Token „protokolle“, Auftrag Nutzer 22.11.2026). Daten und Regeln: core/72-protokolle.js; Sheets: core/97-protokolle-ui.js (BL.protokolle.ui).
   Reiter: Heute (Phase und je Bereich das Protokoll des Tages mit Stand), Protokolle (Reihen je Bereich), Phasen, Verlauf (letzte 30 Tage).
   Texte: Namensraum pk.* (src/i18n/parts/pk.<sprache>.json). */
(function(){
  "use strict";
  var $ = function(id){ return document.getElementById(id); };
  var T = function(k, p){ return BL.t(k, p); };
  var esc = BL.ui.esc;
  function root(){ return BL.nav.root("pt"); }
  function P(){ return BL.protokolle; }
  function UI(){ return BL.protokolle.ui; }
  var U = BL.util.day, ymd = U.ymd, addDays = U.addDays;
  function ic(n){ try{ return BL.ui.icon(n); }catch(e){ return ""; } }
  function bname(b){ return T("pk.b." + b); }
  function fdate(s, st){ try{ return BL.i18n.date(s, st || "short"); }catch(e){ return s; } }

  function li(o){
    return '<button type="button" class="pt-li"' + (o.attr || "") + '><span class="pt-ic" aria-hidden="true">' + ic(o.icon) + '</span><span class="pt-t"><b>' + esc(o.titel) + "</b><small>" + esc(o.unter || "") + "</small></span>" +
      (o.wert != null ? '<span class="pt-v' + (o.ok ? " ok" : "") + '">' + esc(o.wert) + "</span>" : "") + "</button>";
  }

  /* ---------- Heute: eine Zeile je Bereich (2.31.0, „userfriendly“): Bereich, Protokoll, Stand in Worten, ein Knopf ---------- */
  function standText(b, e, tagInfo){
    var st = e.stand;
    if(b === "injektion" && st && st.gesamt === 1) return {txt: T(st.erledigt >= st.gesamt ? "pk.z.erledigt" : "pk.z.faellig"), ok: st.erledigt >= st.gesamt};
    if(!st || !st.gesamt) return {txt: "", ok: false};
    if(st.gesamt === 1) return {txt: T(st.erledigt ? "pk.z.erledigt" : "pk.z.offen"), ok: !!st.erledigt};
    return {txt: T("pk.z.von", {a: st.erledigt, b: st.gesamt}), ok: st.erledigt >= st.gesamt};
  }
  /* 2.35.0 (B5, Meldung Nutzer 22.11.): Stand („28 von 30“, „erledigt“) steht unter dem Titel statt in einer eigenen Spalte; so bleibt dem Namen die volle Breite */
  function zeile(o){
    return '<div class="pt-z"><button type="button" class="pt-li"' + o.attr + '><span class="pt-ic" aria-hidden="true">' + ic(o.icon) + '</span><span class="pt-t"><small class="pt-kopf">' + esc(o.kopf) + "</small><b>" + esc(o.titel) + "</b>" +
      (o.unter ? '<small>' + esc(o.unter) + "</small>" : "") + (o.wert ? '<span class="pt-v' + (o.ok ? " ok" : o.leer ? " leer" : "") + '">' + esc(o.wert) + "</span>" : "") + "</span></button>" +
      '<button type="button" class="btn ghost sm pt-k"' + o.kattr + ">" + esc(o.knopf) + "</button></div>";
  }
  async function renderHeute(){
    var pr = P(), heute = ymd(), tg = await pr.tag(heute), h = "", offen = 0, fertig = 0;
    h += '<section class="card pt-phase"><span class="pt-t"><small>' + esc(T("pk.h.phase")) + "</small><b>" + esc(tg.phase ? tg.phase.name : T("pk.h.keinephase")) + '</b></span><button type="button" class="btn ghost sm" data-act="phase">' + esc(T(tg.phase ? "pk.bar.wechseln" : "pk.h.phase.anlegen")) + "</button></section>";
    h += '<div class="pt-list">';
    tg.bereiche.forEach(function(b){
      var bb = b.bereich, wk = ' data-wechsel="' + bb + '"';
      if(!b.eintraege.length){
        if(!b.reihen){ h += zeile({icon: pr.ICON[bb], kopf: bname(bb), titel: T("pk.z.kein"), unter: T("pk.z.kein.unter." + bb), wert: "", attr: ' data-anlegen="' + bb + '"', kattr: ' data-anlegen="' + bb + '"', knopf: T("pk.btn.anlegen")}); return; }
        if(!b.aktiv){ h += zeile({icon: pr.ICON[bb], kopf: bname(bb), titel: T("pk.z.aus"), unter: T("pk.z.aus.unter", {n: b.reihen}), wert: "", attr: wk, kattr: wk, knopf: T("pk.btn.waehlen")}); return; }
        var n = b.naechster ? U.dayDiff(heute, b.naechster) : null;
        var name = (pr.aktiveReihen(bb, heute)[0] || {}).name || "";
        h += zeile({icon: pr.ICON[bb], kopf: bname(bb), titel: name, unter: "", wert: n != null ? T("pk.z.in", {n: n}) : T("pk.z.frei"), leer: true, attr: ' data-gehe="' + bb + '"', kattr: wk, knopf: T("pk.bar.wechseln")});
        return;
      }
      b.eintraege.forEach(function(e){
        var z = standText(bb, e); if(z.txt){ if(z.ok) fertig++; else offen++; }
        var unter = (e.n > 1 ? T("pk.bar.tag", {i: e.index + 1, n: e.n}) : "") + (e.quelle === "tausch" ? (e.n > 1 ? " · " : "") + T("pk.bar.getauscht") : "");
        var hatS = e.protokoll.schritte && e.protokoll.schritte.length;
        h += zeile({icon: pr.ICON[bb], kopf: bname(bb), titel: e.protokoll.name, unter: unter, wert: z.txt, ok: z.ok,
          attr: hatS ? ' data-open="' + esc(e.protokoll.id) + '" data-bereich="' + bb + '"' : ' data-gehe="' + bb + '"', kattr: wk, knopf: T("pk.bar.wechseln")});
      });
    });
    h += "</div>";
    h += '<p class="pt-note">' + esc(T("pk.h.hinweis2")) + "</p>";
    $("ptHeute").innerHTML = h;
    $("ptSatz").textContent = offen || fertig ? (offen ? T("pk.satz.offen", {n: offen}) : T("pk.satz.fertig")) : T("pk.satz.leer");
  }

  /* ---------- Protokolle (Reihen je Bereich) ---------- */
  function renderReihen(){
    var pr = P(), heute = ymd(), h = "";
    pr.BEREICHE.forEach(function(b){
      if(!pr.bereichAn(b)) return;
      var rs = pr.reihenVon(b), akt = pr.aktiveReihen(b, heute).map(function(r){ return r.id; });
      h += '<div class="pt-hrow"><h2 class="pt-h">' + esc(bname(b)) + '</h2><button type="button" class="btn ghost sm" data-neu="' + b + '" aria-label="' + esc(T("pk.l.neu.unter", {bereich: bname(b)})) + '">+ ' + esc(T("pk.btn.neu")) + "</button></div>";
      if(!rs.length){ h += '<p class="pt-note">' + esc(T("pk.w.leer")) + "</p>"; return; }
      h += '<div class="pt-list">';
      rs.forEach(function(r){
        var ps = pr.protokolleVon(r), on = akt.indexOf(r.id) >= 0;
        h += li({icon: pr.ICON[b], titel: r.name, unter: (ps.length > 1 ? T("pk.l.tage", {n: ps.length}) + " · " + pr.regelText(r) : pr.kurz(ps[0])) , wert: on ? T("pk.l.aktiv") : null, ok: on, attr: ' data-reihe="' + esc(r.id) + '"'});
      });
      h += "</div>";
    });
    $("ptReihen").innerHTML = h + '<h2 class="pt-h">' + esc(T("pk.tab.phasen")) + '</h2><div id="ptPhasen" class="pt-col"></div>';
  }

  /* ---------- Phasen ---------- */
  function renderPhasen(){
    var pr = P(), akt = pr.phaseAm(ymd()), h = '<p class="pt-note">' + esc(T("pk.ph.hinweis")) + '</p><div class="pt-list">';
    var ps = pr.phasen();
    ps.forEach(function(ph){
      var teile = Object.keys(ph.reihen).map(function(b){ return ph.reihen[b].map(function(id){ var r = pr.reihe(id); return r ? r.name : ""; }).filter(Boolean).join(", "); }).filter(Boolean);
      h += li({icon: "check", titel: ph.name, unter: teile.join(" · "), wert: akt && akt.id === ph.id ? T("pk.l.aktiv") : null, ok: akt && akt.id === ph.id, attr: ' data-phase="' + esc(ph.id) + '"'});
    });
    if(!ps.length) h += '<div class="pt-day"><span class="pt-note">' + esc(T("pk.ph.leer")) + "</span></div>";
    h += '</div><div class="pt-row"><button type="button" class="btn" data-act="phase-neu">' + esc(T("pk.ph.ausstand")) + "</button></div>";
    $("ptPhasen").innerHTML = h;
  }
  function phaseBlatt(id){
    var pr = P(), ph = pr.phase(id), r = root();
    if(!ph) return;
    var h = '<div class="pts"><label class="field"><span class="lbl">' + esc(T("pk.p.name")) + '</span><input type="text" data-name class="full" maxlength="60" value="' + esc(ph.name) + '"></label>';
    pr.BEREICHE.forEach(function(b){
      var rs = pr.reihenVon(b); if(!rs.length) return;
      var sel = ph.reihen[b] || [];
      if(pr.MULTI[b]) h += "<h3>" + esc(bname(b)) + "</h3>" + rs.map(function(x){ return '<label class="pts-chk"><input type="checkbox" data-b="' + b + '" value="' + esc(x.id) + '"' + (sel.indexOf(x.id) >= 0 ? " checked" : "") + "><span>" + esc(x.name) + "</span></label>"; }).join("");
      else h += '<label class="field"><span class="lbl">' + esc(bname(b)) + '</span><select data-b="' + b + '" class="full"><option value="">' + esc(T("pk.ph.unveraendert")) + "</option>" + rs.map(function(x){ return '<option value="' + esc(x.id) + '"' + (sel.indexOf(x.id) >= 0 ? " selected" : "") + ">" + esc(x.name) + "</option>"; }).join("") + "</select></label>";
    });
    h += "<h3>" + esc(T("pk.w.wann")) + '</h3><div class="pts-chips">' + ["heute", "morgen", "datum"].map(function(m, i){ return '<button type="button" class="chip" data-modus="' + m + '" aria-pressed="' + (i === 0) + '">' + esc(T("pk.w.m." + m)) + "</button>"; }).join("") +
      '</div><div class="pts-row" data-datumbox hidden><label>' + esc(T("pk.w.ab")) + ' <input type="date" data-ab value="' + addDays(ymd(), 1) + '"></label><label>' + esc(T("pk.w.bis")) + ' <input type="date" data-bis></label></div>';
    h += '<div class="pts-row"><button type="button" class="btn" data-aktiv>' + esc(T("pk.ph.aktivieren")) + '</button><button type="button" class="btn ghost sm" data-save>' + esc(T("pk.p.speichern")) + '</button><button type="button" class="btn danger sm" data-del>' + esc(T("pk.p.loeschen")) + "</button></div></div>";
    BL.ui.sheet(r, {title: T("pk.ph.titel"), focus: "title", html: SHEET_STYLE() + h, bind: function(body, handle){
      body.querySelectorAll("[data-modus]").forEach(function(b){ b.addEventListener("click", function(){ body.querySelectorAll("[data-modus]").forEach(function(x){ x.setAttribute("aria-pressed", String(x === b)); }); body.querySelector("[data-datumbox]").hidden = b.getAttribute("data-modus") !== "datum"; }); });
      function lesen(){
        var o = {id: ph.id, name: body.querySelector("[data-name]").value.trim() || ph.name, reihen: {}};
        body.querySelectorAll("select[data-b]").forEach(function(s){ if(s.value) o.reihen[s.getAttribute("data-b")] = [s.value]; });
        body.querySelectorAll("input[data-b]:checked").forEach(function(c){ var b = c.getAttribute("data-b"); (o.reihen[b] = o.reihen[b] || []).push(c.value); });
        return o;
      }
      body.querySelector("[data-save]").addEventListener("click", async function(){ try{ await pr.phaseSpeichern(lesen()); handle.close(); BL.ui.toast(T("pk.toast.gespeichert")); }catch(e){ BL.ui.toast(T("pk.toast.fehler"), {kind: "bad"}); } });
      body.querySelector("[data-aktiv]").addEventListener("click", async function(){
        var m = body.querySelector("[data-modus][aria-pressed=true]"), modus = m ? m.getAttribute("data-modus") : "heute";
        try{ await pr.phaseSpeichern(lesen()); await pr.phaseAktivieren(ph.id, {modus: modus, ab: body.querySelector("[data-ab]").value, bis: body.querySelector("[data-bis]").value || null}); handle.close(); BL.ui.toast(T("pk.toast.phase", {name: ph.name})); }
        catch(e){ BL.ui.toast(T("pk.toast.fehler"), {kind: "bad"}); }
      });
      var del = body.querySelector("[data-del]"), armed = false;
      del.addEventListener("click", async function(){ if(!armed){ armed = true; del.classList.add("arm"); del.textContent = T("pk.p.loeschen.sicher"); return; } await pr.phaseLoeschen(ph.id); handle.close(); });
    }});
  }
  function SHEET_STYLE(){ return "<style>.pts{display:flex;flex-direction:column;gap:12px}.pts h3{margin:6px 0 0;font:500 .72rem var(--f-mono);letter-spacing:.08em;text-transform:uppercase;color:var(--g1)}.pts-chips{display:flex;flex-wrap:wrap;gap:6px}.pts-chips .chip{min-height:36px}.pts-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.pts input[type=text],.pts input[type=date],.pts select{min-height:44px;padding:8px 10px;border:1.5px solid var(--line2);border-radius:10px;background:var(--surface2);color:var(--ink);font:inherit;max-width:100%}.pts .full{width:100%}.pts-chk{display:flex;gap:10px;align-items:center;padding:8px 4px;border-bottom:1px solid var(--line)}.pts-chk input{width:22px;height:22px}</style>"; }

  /* ---------- Verlauf: letzte 30 Tage ---------- */
  function renderVerlauf(){
    var pr = P(), heute = ymd(), h = '<div class="pt-list">';
    for(var i = 0; i < 30; i++){
      var d = addDays(heute, -i), ph = pr.phaseAm(d), zeilen = [];
      pr.BEREICHE.forEach(function(b){ if(!pr.bereichAn(b)) return; pr.am(b, d).forEach(function(e){ zeilen.push("<li>" + esc(e.protokoll.name) + " <span>· " + esc(bname(b)) + "</span></li>"); }); });
      h += '<div class="pt-day"><div class="pt-day-h"><b>' + esc(fdate(d, "medium")) + "</b>" + (ph ? '<span class="pt-chip' + (i === 0 ? " on" : "") + '">' + esc(ph.name) + "</span>" : "") + "</div>" +
        (zeilen.length ? "<ul>" + zeilen.join("") + "</ul>" : '<span class="pt-note">' + esc(T("pk.v.leer")) + "</span>") + "</div>";
    }
    h += "</div><p class=\"pt-note\">" + esc(T("pk.v.hinweis")) + "</p>";
    $("ptVerlauf").innerHTML = h;
  }

  var busy = false, again = false;
  var istBereit = false;
  async function render(){
    if(busy){ again = true; return; } busy = true;
    try{
      if(!istBereit){ var hz = $("ptHeute"); if(hz && !hz.innerHTML.trim()) hz.innerHTML = '<p class="pt-note pt-lade">' + esc(T("pk.h.lade")) + "</p>"; }
      await P().ready(); istBereit = true;
      var segs = root().querySelectorAll("#ptSeg [data-panel-for]"), keys = ["pk.tab.heute", "pk.tab.alle", "pk.tab.verlauf"];
      segs.forEach(function(b, i){ b.textContent = T(keys[i]); });
      await renderHeute(); renderReihen(); renderPhasen(); renderVerlauf();
    }catch(e){ console.error("protokolle", e); }
    busy = false; if(again){ again = false; render(); }
  }

  root().addEventListener("click", function(ev){
    var t;
    if((t = ev.target.closest("[data-open]"))){
      var p = P().protokoll(t.getAttribute("data-open"));
      if(p && p.schritte && p.schritte.length) UI().schritteBlatt(root(), ymd(), p.id); else BL.nav.go(P().ZIEL[t.getAttribute("data-bereich")]);
      return;
    }
    if((t = ev.target.closest("[data-anlegen]"))){
      var ba = t.getAttribute("data-anlegen");
      t.disabled = true;
      P().standardAnlegen(ba, {aktivieren: true}).then(function(r){
        if(r){ BL.ui.toast(T("pk.toast.angelegt", {name: r.name})); UI().wechselBlatt(root(), ba); }
        else UI().neuBlatt(root(), ba);
      }).catch(function(){ BL.ui.toast(T("pk.toast.fehler"), {kind: "bad"}); t.disabled = false; });
      return;
    }
    if((t = ev.target.closest("[data-gehe]"))){ BL.nav.go(P().ZIEL[t.getAttribute("data-gehe")]); return; }
    if((t = ev.target.closest("[data-wechsel]"))){ UI().wechselBlatt(root(), t.getAttribute("data-wechsel")); return; }
    if((t = ev.target.closest("[data-reihe]"))){
      var rr = P().reihe(t.getAttribute("data-reihe"));
      if(rr && (rr.protokolle || []).length === 1) UI().protokollBlatt(root(), rr.protokolle[0]); else UI().reiheBlatt(root(), t.getAttribute("data-reihe"));
      return;
    }
    if((t = ev.target.closest("[data-neu]"))){ UI().neuBlatt(root(), t.getAttribute("data-neu")); return; }
    if((t = ev.target.closest("[data-phase]"))){ phaseBlatt(t.getAttribute("data-phase")); return; }
    if((t = ev.target.closest("[data-act]"))){
      var a = t.getAttribute("data-act");
      if(a === "phase"){ var ph = P().phaseAm(ymd()); if(ph) phaseBlatt(ph.id); else BL.ui.panels(root(), "pt").select("reihen"); return; }
      if(a === "phase-neu"){ P().phaseAusStand(T("pk.ph.neuname", {datum: fdate(ymd())})).then(function(ph){ phaseBlatt(ph.id); }).catch(function(){ BL.ui.toast(T("pk.toast.fehler"), {kind: "bad"}); }); }
    }
  });
  BL.on("protokolle", render);
  BL.on("view", function(tok){ if(String(tok || "").split(/[:\/]/)[0] === "protokolle") render(); });
  if(BL.i18n && BL.i18n.whenReady) BL.i18n.whenReady(render);
  render();
})();
