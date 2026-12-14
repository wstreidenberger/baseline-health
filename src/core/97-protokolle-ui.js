/* ===================================================================
   Protokolle – Oberfläche (Auftrag Nutzer 22.11.2026; Daten und Regeln: core/72-protokolle.js, Seite: src/modules/pt).
   BL.protokolle.ui
     wechselBlatt(root, bereich)        Sheet „Protokoll wechseln“: Reihen und Protokolle des Bereichs, ab heute | ab morgen | nur heute | ab Datum (bis optional)
     protokollBlatt(root, pid, opt)     Sheet „Protokoll bearbeiten“: Name, Inhalt je Bereich, Schritte, Kopie, Löschen, Versionen
     reiheBlatt(root, rid)              Sheet „Reihe bearbeiten“: Name, Wechselregel samt Angaben, Reihenfolge, Protokoll dazu
     neuBlatt(root, bereich)            Sheet „Neues Protokoll“: Kopie des aktuellen oder Vorlage
     schritteBlatt(root, datum, pid)    Sheet mit den Schritten eines Protokolls zum Abhaken (Auto-Haken aus den Daten sind fest)
     leiste(bereich)                    HTML der Protokoll-Leiste (Kopf der Bereiche Ernährung, Training, Supps, Haut, Körper)
   Registrierungen: Bereich „protokolle“ (Mehr, Suche), Karte „Protokolle heute“ auf Heute (heute:rows), Leiste in den Bereichen (beim Öffnen und bei Ereignis „protokolle“).
   Texte: Namensraum pk.* (src/i18n/parts/pk.<sprache>.json).
   =================================================================== */
(function(){
  "use strict";
  var P = function(){ return BL.protokolle; };
  var U = BL.util.day, ymd = U.ymd, addDays = U.addDays, isYmd = U.isYmd;
  function T(k, p){ try{ return BL.t ? BL.t(k, p) : k; }catch(e){ return k; } }
  function esc(s){ return BL.ui && BL.ui.esc ? BL.ui.esc(s) : String(s == null ? "" : s); }
  function toast(s, kind){ try{ BL.ui.toast(s, {kind: kind || "ok"}); }catch(e){} }
  function bname(b){ return T("pk.b." + b); }
  function ic(n){ try{ return BL.ui.icon(n); }catch(e){ return ""; } }
  /* Bereich der App -> Pane und Bereiche der Protokolle für die Leiste */
  var LEISTE = {er: ["ernaehrung"], tl: ["training"], sp: ["supplements", "injektion"], pf: ["pflege"], pz: ["messung"]};
  var TOKEN_PANE = {ernaehrung: "er", training: "tl", supplements: "sp", pflege: "pf", koerper: "pz"};

  var CSS = ".ptbar{display:flex;align-items:stretch;gap:6px;margin:0 0 12px;min-width:0}" +
    ".ptbar+.ptbar{margin-top:-6px}" +
    ".ptbar button{font:inherit;color:var(--ink);background:var(--surface);border:1.5px solid var(--line2);border-radius:12px;cursor:pointer;min-height:48px}" +
    ".ptbar .ptb-ar{flex:none;width:44px;font-size:1.2rem;color:var(--g1)}" +
    ".ptbar .ptb-main{flex:1;min-width:0;display:flex;flex-direction:column;align-items:flex-start;gap:1px;padding:6px 12px;text-align:left;border-color:var(--accent)}" +
    ".ptbar .ptb-main small{font:500 .72rem/1.2 var(--f-ui);color:var(--g1)}" +
    ".ptbar .ptb-main b{font-weight:650;font-size:.98rem;overflow-wrap:anywhere}" +
    ".ptbar .ptb-main span{font-size:.78rem;color:var(--g1)}" +
    ".ptbar.is-prev .ptb-main{border-style:dashed}" +
    ".ptbar .ptb-swap{flex:none;padding:0 12px;font-size:.8rem;font-weight:600;color:var(--accent-t)}";
  var SHEET_CSS = "<style>.pts{display:flex;flex-direction:column;gap:12px}.pts h3{margin:6px 0 0;font-size:.85rem;font-weight:600;color:var(--g1)}" +
    ".pts-l{display:flex;flex-direction:column;gap:6px}.pts-o{display:flex;align-items:center;gap:10px;padding:10px 12px;border:1.5px solid var(--line2);border-radius:12px;background:var(--surface);color:var(--ink);font:inherit;text-align:left;cursor:pointer;min-height:48px;width:100%}" +
    ".pts-o[aria-pressed=true]{border-color:var(--accent);background:var(--accent-l)}.pts-o b{flex:1;min-width:0;overflow-wrap:break-word;hyphens:auto}.pts-o small{color:var(--g1);font-size:.78rem}" +
    ".pts-o .ok{color:var(--ok);font-weight:700}.pts-chips{display:flex;flex-wrap:wrap;gap:6px}.pts-chips .chip{min-height:36px;font-size:.78rem}" +
    ".pts-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.pts-row>*{min-width:0}.pts-row>.btn{flex:0 0 auto;white-space:nowrap}.pts-row>.btn:not(.ghost):not(.danger){flex:1 1 100%}.pts input[type=text],.pts input[type=date],.pts input[type=number],.pts select{min-height:44px;padding:8px 10px;border:1.5px solid var(--line2);border-radius:10px;background:var(--surface2);color:var(--ink);font:inherit;max-width:100%}" +
    ".pts .full{width:100%}.pts-step{display:flex;gap:6px;align-items:center}.pts-step input{flex:1}.pts-note{font-size:.82rem;color:var(--g1);margin:0}" +
    ".pts-chk{display:flex;align-items:center;gap:10px;padding:8px 4px;border-bottom:1px solid var(--line)}.pts-chk input{width:22px;height:22px;flex:none}.pts-chk span{flex:1;min-width:0}" +
    ".pts-wt{display:grid;grid-template-columns:auto 1fr;gap:6px 10px;align-items:center}" +
    ".pts-step .srt-grip,.pts-o .srt-grip{margin-left:-8px}.pts-step{flex-wrap:wrap}.pts-step select{max-width:38%}.pts-step input{min-width:7rem}" +
    ".pts-del{margin-top:32px;padding-top:16px;border-top:1px solid var(--line)}</style>";

  /* ---------- Leiste ---------- */
  var vorschau = {};   /* bereich -> Index in der aktiven Reihe (Vorschau mit ‹ ›) */
  function leiste(bereich, tg){
    var pr = P(); if(!pr || !pr.geladen() || !pr.bereichAn(bereich)) return "";
    var heute = ymd(), list = pr.am(bereich, heute), e = list[0] || null, multi = !!pr.MULTI[bereich];
    var titel, unter, prev = false, swap = "", info = null, schritte = false;
    (tg && tg.bereiche || []).forEach(function(b){ if(b.bereich === bereich) info = b; });
    if(!e){
      if(bereich === "injektion" && !pr.reihenVon(bereich).length) return "";
      var akt = pr.aktiveReihen(bereich, heute);
      if(akt.length){ titel = akt.map(function(r){ return r.name; }).join(" · "); unter = info && info.naechster ? T("pk.h.frei.naechster", {datum: fdate(info.naechster)}) : T("pk.h.frei"); }
      else { titel = T("pk.bar.keins"); unter = T("pk.bar.keins.unter"); }
    } else if(e.protokoll.schritte && e.protokoll.schritte.length){
      schritte = true;
      var ge = 0, ok = 0; (info ? info.eintraege : []).forEach(function(x){ if(x.stand){ ge += x.stand.gesamt; ok += x.stand.erledigt; } });
      titel = list.map(function(x){ return x.protokoll.name; }).join(" · ");
      unter = ge ? T("pk.bar.stand", {ok: ok, n: ge}) : T("pk.bar.tippen");
    } else if(multi && list.length > 1){
      titel = list.map(function(x){ return x.protokoll.name; }).join(" · "); unter = pr.regelText(e.reihe);
    } else {
      var n = e.n, ix = e.index;
      if(e.reihe && n > 1 && typeof vorschau[bereich] === "number" && vorschau[bereich] !== ix){
        var pid = e.reihe.protokolle[vorschau[bereich]], vp = pr.protokoll(pid);
        if(vp){ prev = true; titel = vp.name; unter = T("pk.bar.vorschau", {i: vorschau[bereich] + 1, n: n}); swap = '<button type="button" class="ptb-swap" data-pt-swap="' + esc(pid) + '">' + esc(T("pk.bar.tauschen")) + "</button>"; }
      }
      if(!prev){ titel = e.protokoll.name; unter = (n > 1 ? T("pk.bar.tag", {i: ix + 1, n: n}) + " · " + pr.regelText(e.reihe) : T("pk.bar.tippen")) + (e.quelle === "tausch" ? " · " + T("pk.bar.getauscht") : ""); }
    }
    var arrows = e && !multi && !schritte && e.n > 1;
    if(schritte) swap = '<button type="button" class="ptb-swap" data-pt-wechsel>' + esc(T("pk.bar.wechseln")) + "</button>";
    return '<div class="ptbar' + (prev ? " is-prev" : "") + '" data-ptbar="' + bereich + '">' +
      (arrows ? '<button type="button" class="ptb-ar" data-pt-prev aria-label="' + esc(T("pk.bar.zurueck")) + '">‹</button>' : "") +
      '<button type="button" class="ptb-main" ' + (schritte ? 'data-pt-schritte="' + esc(e.protokoll.id) + '"' : "data-pt-open") + ' aria-label="' + esc(T("pk.bar.aria", {bereich: bname(bereich), name: titel})) + '"><small>' + esc(T("pk.bar.kopf", {bereich: bname(bereich)})) + "</small><b>" + esc(titel) + "</b><span>" + esc(unter || "") + "</span></button>" +
      swap + (arrows ? '<button type="button" class="ptb-ar" data-pt-next aria-label="' + esc(T("pk.bar.weiter")) + '">›</button>' : "") + "</div>";
  }
  function hostOf(root){
    if(!root) return null;
    for(var i = 0; i < root.children.length; i++){ var c = root.children[i]; if(c.tagName !== "STYLE" && c.tagName !== "TEMPLATE") return c; }
    return null;
  }
  function leisteMontieren(pane){
    var root = BL.nav.root(pane), host = hostOf(root); if(!host || !LEISTE[pane]) return;
    var box = root.querySelector("[data-ptbox]");
    if(!box){
      box = document.createElement("div"); box.setAttribute("data-ptbox", ""); box.style.minWidth = "0";
      var st = document.createElement("style"); st.textContent = CSS; root.insertBefore(st, root.firstChild);
      host.insertBefore(box, host.firstChild);
      box.addEventListener("click", function(ev){
        var bar = ev.target.closest("[data-ptbar]"); if(!bar) return;
        var b = bar.getAttribute("data-ptbar"), pr = P(), e = pr.eins(b, ymd());
        if(ev.target.closest("[data-pt-open]") || ev.target.closest("[data-pt-wechsel]")){ wechselBlatt(root, b); return; }
        var sch = ev.target.closest("[data-pt-schritte]"); if(sch){ var pl = pr.am(b, ymd()); if(pl.length > 1) BL.nav.go("protokolle"); else schritteBlatt(root, ymd(), sch.getAttribute("data-pt-schritte")); return; }
        var sw = ev.target.closest("[data-pt-swap]");
        if(sw){ pr.wechsel({bereich: b, protokoll: sw.getAttribute("data-pt-swap"), modus: "nurheute"}).then(function(){ delete vorschau[b]; toast(T("pk.toast.getauscht")); }).catch(fehler); return; }
        if(!e || !e.reihe) return;
        var n = e.n, cur = typeof vorschau[b] === "number" ? vorschau[b] : e.index;
        if(ev.target.closest("[data-pt-prev]")) cur = (cur - 1 + n) % n; else if(ev.target.closest("[data-pt-next]")) cur = (cur + 1) % n; else return;
        if(cur === e.index) delete vorschau[b]; else vorschau[b] = cur;
        leisteMontieren(pane);
      });
    }
    /* Begriffe angleichen: der Reiter „Plan“ in Training und Ernährung heißt „Protokoll“ */
    try{ var tab = pane === "er" ? root.querySelector('[data-tab="tag"]') : null; if(tab && tab.textContent !== T("pk.tab.protokoll")) tab.textContent = T("pk.tab.protokoll"); }catch(e){}
    var pr = P(); if(!pr || !pr.geladen()){ box.innerHTML = ""; return; }
    pr.tag(ymd()).then(function(tg){ box.innerHTML = LEISTE[pane].map(function(b){ return leiste(b, tg); }).join(""); }).catch(function(){ box.innerHTML = LEISTE[pane].map(function(b){ return leiste(b, null); }).join(""); });
  }
  /* Tempo 05.12.2026: nur der sichtbare Bereich. Ausgeblendete Bereiche bekommen ihre Leiste beim Öffnen ("view" unten); vorher hängte das jeden Bereich beim Start ein */
  function alleLeisten(){ var cp = null; try{ cp = BL.nav.currentPane(); }catch(e){} Object.keys(LEISTE).forEach(function(p){ try{ if(p === cp && BL.nav.root(p)) leisteMontieren(p); }catch(e){} }); }

  function fehler(e){ console.warn("protokolle", e); toast(T("pk.toast.fehler"), "bad"); }
  function sheet(root, title, html, bind){ return BL.ui.sheet(root, {title: title, focus: "title", html: SHEET_CSS + '<div class="pts">' + html + "</div>", bind: bind}); }
  function rootOf(root){ return root || BL.nav.root("pt") || BL.nav.root("ov"); }

  /* ---------- Wechsel-Blatt ---------- */
  function modusHtml(){
    return "<h3>" + esc(T("pk.w.wann")) + '</h3><div class="pts-chips" role="group">' +
      ["heute", "morgen", "nurheute", "datum"].map(function(m, i){ return '<button type="button" class="chip" data-modus="' + m + '" aria-pressed="' + (i === 0) + '">' + esc(T("pk.w.m." + m)) + "</button>"; }).join("") +
      '</div><div class="pts-row" data-datumbox hidden><label>' + esc(T("pk.w.ab")) + ' <input type="date" data-ab value="' + addDays(ymd(), 1) + '"></label><label>' + esc(T("pk.w.bis")) + ' <input type="date" data-bis></label></div>';
  }
  function modusLesen(body){
    var m = body.querySelector("[data-modus][aria-pressed=true]"), modus = m ? m.getAttribute("data-modus") : "heute";
    return {modus: modus, ab: (body.querySelector("[data-ab]") || {}).value, bis: (body.querySelector("[data-bis]") || {}).value || null};
  }
  function modusBinden(body){
    body.querySelectorAll("[data-modus]").forEach(function(b){ b.addEventListener("click", function(){
      body.querySelectorAll("[data-modus]").forEach(function(x){ x.setAttribute("aria-pressed", String(x === b)); });
      body.querySelector("[data-datumbox]").hidden = b.getAttribute("data-modus") !== "datum";
    }); });
  }
  function wechselBlatt(root, bereich){
    root = rootOf(root);
    var pr = P(), heute = ymd(), akt = pr.am(bereich, heute), aktIds = akt.map(function(x){ return x.protokoll.id; }), aktR = pr.aktiveReihen(bereich, heute).map(function(r){ return r.id; });
    var multi = !!pr.MULTI[bereich], reihen = pr.reihenVon(bereich), h = "";
    if(!reihen.length) h += '<p class="pts-note">' + esc(T("pk.w.leer")) + "</p>";
    if(multi){
      h += '<p class="pts-note">' + esc(T("pk.w.multi")) + '</p><div class="pts-l">';
      reihen.forEach(function(r){ var on = aktR.indexOf(r.id) >= 0;
        h += '<button type="button" class="pts-o" data-reihe="' + esc(r.id) + '" aria-pressed="' + on + '"><b>' + esc(r.name) + "</b><small>" + esc(pr.regelText(r)) + "</small>" + (on ? '<span class="ok">' + esc(T("pk.w.aktiv")) + "</span>" : "") + "</button>"; });
      h += "</div>";
    } else {
      /* Reihen mit einem Protokoll: eine gemeinsame Liste ohne Überschrift; nur Reihen mit mehreren Tagen bekommen eine */
      var einzeln = reihen.filter(function(r){ return (r.protokolle || []).length <= 1; }), mehr = reihen.filter(function(r){ return (r.protokolle || []).length > 1; });
      if(einzeln.length){
        h += '<div class="pts-l">';
        einzeln.forEach(function(r){ pr.protokolleVon(r).forEach(function(p){
          var on = aktIds.indexOf(p.id) >= 0 && aktR.indexOf(r.id) >= 0;
          h += '<button type="button" class="pts-o" data-reihe="' + esc(r.id) + '" data-proto="' + esc(p.id) + '" aria-pressed="' + on + '"><b>' + esc(p.name) + "</b><small>" + esc(on ? T("pk.w.aktiv") : pr.kurz(p)) + "</small></button>";
        }); });
        h += "</div>";
      }
      mehr.forEach(function(r){
        h += "<h3>" + esc(r.name) + " · " + esc(pr.regelText(r)) + '</h3><div class="pts-l">';
        pr.protokolleVon(r).forEach(function(p){
          var on = aktIds.indexOf(p.id) >= 0 && aktR.indexOf(r.id) >= 0;
          h += '<button type="button" class="pts-o" data-reihe="' + esc(r.id) + '" data-proto="' + esc(p.id) + '" aria-pressed="' + on + '"><b>' + esc(p.name) + "</b><small>" + esc(on ? T("pk.w.aktiv") : pr.kurz(p)) + "</small></button>";
        });
        h += "</div>";
      });
    }
    /* Nur ein einziges Protokoll (P-15): nichts zum Wechseln; „Neues Protokoll“ ist der Hauptknopf, „Ab wann“ entfällt */
    var nurEins = !multi && reihen.length === 1 && (reihen[0].protokolle || []).length <= 1;
    if(nurEins) h += '<p class="pts-note">' + esc(T("pk.w.nurEins")) + "</p>";
    else if(reihen.length) h += modusHtml();
    h += '<div class="pts-row">' + (reihen.length && !nurEins ? '<button type="button" class="btn" data-go>' + esc(T(multi ? "pk.w.speichern" : "pk.w.wechseln")) + "</button>" : "") +
      '<button type="button" class="btn' + (nurEins ? "" : " ghost sm") + '" data-neu>' + esc(T(nurEins ? "pk.w.neu1" : "pk.w.neu")) + '</button><button type="button" class="btn ghost sm" data-alle>' + esc(T("pk.w.alle")) + "</button></div>";
    var hd = sheet(root, T("pk.w.titel", {bereich: bname(bereich)}), h, function(body, handle){
      if(reihen.length && !nurEins) modusBinden(body);
      body.querySelectorAll(".pts-o").forEach(function(b){ b.addEventListener("click", function(){
        if(multi) b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true"));
        else body.querySelectorAll(".pts-o").forEach(function(x){ x.setAttribute("aria-pressed", String(x === b)); });
      }); });
      var go = body.querySelector("[data-go]");
      if(go) go.addEventListener("click", async function(){
        var m = modusLesen(body);
        try{
          if(multi){
            var sel = Array.prototype.map.call(body.querySelectorAll(".pts-o[aria-pressed=true]"), function(x){ return x.getAttribute("data-reihe"); });
            for(var i = 0; i < reihen.length; i++){
              var r = reihen[i], an = sel.indexOf(r.id) >= 0, war = aktR.indexOf(r.id) >= 0;
              if(an !== war) await pr.wechsel({bereich: bereich, reihe: r.id, modus: m.modus === "nurheute" ? "heute" : m.modus, ab: m.ab, bis: m.bis, an: an});
            }
          } else {
            var s = body.querySelector(".pts-o[aria-pressed=true]"); if(!s){ handle.close(); return; }
            await pr.wechsel({bereich: bereich, reihe: s.getAttribute("data-reihe"), protokoll: s.getAttribute("data-proto"), modus: m.modus, ab: m.ab, bis: m.bis});
          }
          delete vorschau[bereich];
          handle.close(); toast(T("pk.toast.gewechselt"));
        }catch(e){ fehler(e); }
      });
      body.querySelector("[data-neu]").addEventListener("click", function(){ handle.close(); neuBlatt(root, bereich); });
      body.querySelector("[data-alle]").addEventListener("click", function(){ handle.close(); BL.nav.go("protokolle:reihen"); });
    });
    return hd;
  }

  /* ---------- Neu-Blatt ---------- */
  function neuBlatt(root, bereich){
    root = rootOf(root);
    var pr = P(), e = pr.eins(bereich, ymd()), vorl = Object.keys(pr.VORLAGEN).filter(function(k){ return pr.VORLAGEN[k].bereich === bereich; });
    var h = '<label class="field"><span class="lbl">' + esc(T("pk.p.name")) + '</span><input type="text" data-name class="full" maxlength="60" placeholder="' + esc(T("pk.p.name.ph." + bereich)) + '"></label>';
    h += '<div class="pts-l">';
    if(e) h += '<button type="button" class="pts-o" data-art="kopie" aria-pressed="true"><b>' + esc(T("pk.n.kopie", {name: e.protokoll.name})) + "</b></button>";
    if(e && e.reihe) h += '<button type="button" class="pts-o" data-art="tag" aria-pressed="false"><b>' + esc(T("pk.n.tag", {reihe: e.reihe.name})) + "</b><small>" + esc(T("pk.n.tag.unter")) + "</small></button>";
    vorl.forEach(function(k, i){ h += '<button type="button" class="pts-o" data-art="v:' + k + '" aria-pressed="' + (!e && i === 0) + '"><b>' + esc(T(pr.VORLAGEN[k].name)) + "</b><small>" + esc(T("pk.n.vorlage")) + "</small></button>"; });
    if(!e && !vorl.length) h += '<button type="button" class="pts-o" data-art="leer" aria-pressed="true"><b>' + esc(T("pk.n.leer")) + "</b></button>";
    h += '</div><p class="pts-note">' + esc(T("pk.n.hinweis")) + '</p><div class="pts-row"><button type="button" class="btn" data-ok>' + esc(T("pk.n.anlegen")) + "</button></div>";
    sheet(root, T("pk.n.titel", {bereich: bname(bereich)}), h, function(body, handle){
      body.querySelectorAll(".pts-o").forEach(function(b){ b.addEventListener("click", function(){ body.querySelectorAll(".pts-o").forEach(function(x){ x.setAttribute("aria-pressed", String(x === b)); }); }); });
      body.querySelector("[data-ok]").addEventListener("click", async function(){
        var s = body.querySelector(".pts-o[aria-pressed=true]"), art = s ? s.getAttribute("data-art") : "leer", name = body.querySelector("[data-name]").value.trim();
        try{
          var neu = await anlegen(bereich, art, name, e);
          handle.close(); toast(T("pk.toast.angelegt", {name: neu.name}));
          /* Neuer Tag in einer Reihe (P-1): erst fragen, wie gewechselt wird; die Regel ändert sich nur durch die Wahl der Person */
          if(art === "tag" && e && e.reihe) reiheBlatt(root, e.reihe.id, {frage: true});
          else protokollBlatt(root, neu.id, {neu: true});
        }catch(err){ fehler(err); }
      });
    });
  }
  async function anlegen(bereich, art, name, e){
    var pr = P();
    if(art.indexOf("v:") === 0){ var r = await pr.ausVorlage(art.slice(2), name ? {name: name} : null); return pr.protokoll(r.protokolle[0]); }
    var basis = e ? e.protokoll : null;
    name = name || (basis ? T("pk.n.kopiename", {name: basis.name}) : T("pk.neu.name"));
    if(bereich === "training" && art === "kopie"){ var tr = await pr.trainingKopie(name); return pr.protokoll(tr.protokolle[0]); }
    var inhalt = basis ? JSON.parse(JSON.stringify(basis.inhalt || {})) : {};
    if(bereich === "ernaehrung" && basis && inhalt.beispieltag){ inhalt.beispieltag = await vorlageKopieren(inhalt.beispieltag, name); }
    var o = {bereich: bereich, name: name, inhalt: inhalt, schritte: basis ? JSON.parse(JSON.stringify(basis.schritte || [])).map(function(s){ delete s.id; return s; }) : []};
    if(art === "tag" && e && e.reihe) o.reihe = e.reihe.id;
    return pr.protokollSpeichern(o);
  }
  /* Ernährung: neues Protokoll = Kopie der Vorlage (beispieltag) unter neuem Namen; bearbeitet wird sie im Bereich Ernährung, Reiter Plan */
  async function vorlageKopieren(id, name){
    var d = await BL.store(""), s = await d.doc("beispieltag/" + id).get(); if(!s || !s.exists) return id;
    var data = JSON.parse(JSON.stringify(s.data())), nid = "pk_" + Date.now().toString(36);
    data.name = name; delete data.id;
    await d.doc("beispieltag/" + nid).set(data);
    return nid;
  }

  /* ---------- Protokoll bearbeiten ---------- */
  async function inhaltListe(bereich){
    var d = await BL.store(""), rows = function(s){ return (s && s.docs || []).filter(function(x){ return x.exists !== false; }).map(function(x){ return Object.assign({id: x.id}, x.data()); }); };
    if(bereich === "ernaehrung") return rows(await d.collection("beispieltag").get()).map(function(x){ return {id: x.id, name: x.name || (x.id === "standard" ? T("pk.k.standard") : x.id)}; });
    if(bereich === "supplements") return rows(await d.collection("sp_items").get()).filter(function(x){ return x.status === "aktiv"; }).map(function(x){ return {id: x.id, name: x.name || x.id, unter: (Array.isArray(x.einnahmezeit) ? x.einnahmezeit : [x.einnahmezeit]).filter(Boolean).join(", ")}; }).sort(function(a, b){ return String(a.name).localeCompare(String(b.name), "de"); });
    if(bereich === "pflege") return rows(await d.collection("pf_routinen").get()).filter(function(x){ return x.aktiv !== false; }).map(function(x){ return {id: x.id, name: x.name || x.id}; });
    return [];
  }
  function schritteHtml(p){
    var pr = P();
    return '<div class="pts-l" data-schritte>' + (p.schritte || []).map(function(s, i){ return schrittZeile(s, i); }).join("") + "</div>" +
      '<button type="button" class="btn ghost sm" data-addschritt>' + esc(T("pk.p.schritt.neu")) + "</button>" +
      '<p class="pts-note">' + esc(T("pk.p.schritt.auto")) + "</p>";
    function schrittZeile(s){
      return '<div class="pts-step" data-sid="' + esc(s.id || "") + '">' + BL.ui.sortableGrip() + '<select data-typ aria-label="' + esc(T("pk.p.schritt.typ")) + '">' + pr.SCHRITT_TYPEN.map(function(ty){ return '<option value="' + ty + '"' + (ty === s.typ ? " selected" : "") + ">" + esc(T("pk.t." + ty)) + "</option>"; }).join("") +
        '</select><input type="text" data-text maxlength="120" value="' + esc(s.text || "") + '" placeholder="' + esc(pr.schrittText({typ: s.typ})) + '" aria-label="' + esc(T("pk.p.schritt.text")) + '"><button type="button" class="btn ghost sm" data-del aria-label="' + esc(T("pk.p.schritt.weg")) + '">×</button></div>';
    }
  }
  /* Entwurf im Blatt: Eintrag im DOM verschieben (die Werte der Felder bleiben); gespeichert wird erst mit „Speichern“ */
  function domVerschieben(liste, sel, d){
    var all = Array.prototype.slice.call(liste.querySelectorAll(sel)), n = all[d.from]; if(!n) return;
    all.splice(d.from, 1);
    liste.insertBefore(n, all[d.to] || null);
  }
  function protokollBlatt(root, pid, opt){
    root = rootOf(root); opt = opt || {};
    var pr = P(), p = pr.protokoll(pid); if(!p) return;
    var b = p.bereich, r = pr.reihe(p.reihe);
    var h = '<label class="field"><span class="lbl">' + esc(T("pk.p.name")) + '</span><input type="text" data-name class="full" maxlength="60" value="' + esc(p.name) + '"></label>';
    h += '<p class="pts-note">' + esc(T("pk.p.info", {bereich: bname(b), reihe: r ? r.name : "–", v: p.version || 1})) + "</p>";
    h += '<div data-inhalt><p class="pts-note">' + esc(T("pk.lade")) + "</p></div>";
    h += '<div class="pts-row"><button type="button" class="btn" data-save>' + esc(T("pk.p.speichern")) + '</button><button type="button" class="btn ghost sm" data-reihe>' + esc(T("pk.p.reihe")) + '</button><button type="button" class="btn ghost sm" data-versionen>' + esc(T("pk.p.versionen")) + '</button></div>';
    h += '<div class="pts-row pts-del"><button type="button" class="btn danger sm" data-loeschen>' + esc(T("pk.p.loeschen")) + "</button></div>";
    sheet(root, T("pk.p.titel"), h, function(body, handle){
      var box = body.querySelector("[data-inhalt]"), liste = [];
      (async function(){
        var x = "";
        if(b === "ernaehrung"){
          liste = await inhaltListe(b);
          x = '<label class="field"><span class="lbl">' + esc(T("pk.p.vorlage")) + '</span><select data-vorlage class="full">' + liste.map(function(v){ return '<option value="' + esc(v.id) + '"' + (v.id === (p.inhalt || {}).beispieltag ? " selected" : "") + ">" + esc(v.name) + "</option>"; }).join("") + "</select></label>" +
            '<p class="pts-note">' + esc(T("pk.p.vorlage.hinweis")) + '</p><button type="button" class="btn ghost sm" data-goto="ernaehrung:plan">' + esc(T("pk.p.goto.ernaehrung")) + "</button>";
        } else if(b === "training"){
          x = '<p class="pts-note">' + esc(typeof (p.inhalt || {}).tag === "number" ? T("pk.p.training.tag", {n: p.inhalt.tag + 1}) : T("pk.p.training.plan")) + '</p><button type="button" class="btn ghost sm" data-goto="training:plan">' + esc(T("pk.p.goto.training")) + "</button>";
        } else if(b === "supplements" || b === "pflege"){
          liste = await inhaltListe(b);
          var ohne = (p.inhalt && p.inhalt.ohne) || [];
          x = '<p class="pts-note">' + esc(T("pk.p.auswahl." + b)) + "</p>" + (liste.length ? "" : '<p class="pts-note">' + esc(T("pk.p.auswahl.leer")) + "</p>") +
            liste.map(function(v){ return '<label class="pts-chk"><input type="checkbox" data-item="' + esc(v.id) + '"' + (ohne.indexOf(v.id) < 0 ? " checked" : "") + "><span>" + esc(v.name) + (v.unter ? ' <small class="pts-note">' + esc(v.unter) + "</small>" : "") + "</span></label>"; }).join("");
        } else x = schritteHtml(p);
        box.innerHTML = x;
        box.querySelectorAll("[data-goto]").forEach(function(g){ g.addEventListener("click", function(){ handle.close(); BL.nav.go(g.getAttribute("data-goto")); }); });
        var sl = box.querySelector("[data-schritte]");
        if(sl) BL.ui.sortable(sl, {item: ".pts-step", label: function(el){ var t = el.querySelector("[data-text]"); return (t && t.value.trim()) || T("pk.t." + el.querySelector("[data-typ]").value); }, onDrop: function(d){ domVerschieben(sl, ".pts-step", d); }});
        var add = box.querySelector("[data-addschritt]");
        if(add) add.addEventListener("click", function(){ var l = box.querySelector("[data-schritte]"), tmp = document.createElement("div"); tmp.innerHTML = schritteHtml({schritte: [{typ: "manuell", text: ""}]}); l.appendChild(tmp.querySelector(".pts-step")); });
        box.addEventListener("click", function(ev){ var del = ev.target.closest("[data-del]"); if(del) del.closest(".pts-step").remove(); });
      })().catch(fehler);
      body.querySelector("[data-save]").addEventListener("click", async function(){
        var o = JSON.parse(JSON.stringify(p)); o.name = body.querySelector("[data-name]").value.trim() || p.name; o.inhalt = o.inhalt || {};
        if(b === "ernaehrung"){ var sel = box.querySelector("[data-vorlage]"); if(sel) o.inhalt.beispieltag = sel.value; }
        if(b === "supplements" || b === "pflege"){ o.inhalt.ohne = Array.prototype.filter.call(box.querySelectorAll("[data-item]"), function(c){ return !c.checked; }).map(function(c){ return c.getAttribute("data-item"); }); }
        if(box.querySelector("[data-schritte]")) o.schritte = Array.prototype.map.call(box.querySelectorAll(".pts-step"), function(row){ return {id: row.getAttribute("data-sid") || undefined, typ: row.querySelector("[data-typ]").value, text: row.querySelector("[data-text]").value.trim()}; });
        try{ await pr.protokollSpeichern(o); handle.close(); toast(T("pk.toast.gespeichert")); }catch(e){ fehler(e); }
      });
      body.querySelector("[data-reihe]").addEventListener("click", function(){ handle.close(); if(p.reihe) reiheBlatt(root, p.reihe); });
      body.querySelector("[data-versionen]").addEventListener("click", async function(){
        var vs = await pr.versionen(p.id);
        BL.ui.info(root, SHEET_CSS + '<div class="pts"><div class="pts-l">' + vs.slice().reverse().map(function(v){ return '<div class="pts-o"><b>' + esc(T("pk.p.version", {v: v.version, ab: fdate(v.ab)})) + "</b><small>" + esc(v.name) + "</small></div>"; }).join("") + "</div></div>", T("pk.p.versionen"));
      });
      body.querySelector("[data-loeschen]").addEventListener("click", async function(){
        var snapP = JSON.parse(JSON.stringify(p)), snapR = p.reihe && pr.reihe(p.reihe) ? JSON.parse(JSON.stringify(pr.reihe(p.reihe))) : null;
        try{
          await pr.protokollLoeschen(p.id); handle.close();
          rueckgaengig(T("pk.toast.geloescht"), async function(){ await pr.protokollSpeichern(snapP); if(snapR){ snapR.archiviert = false; await pr.reiheSpeichern(snapR); } });
        }catch(e){ fehler(e); }
      });
    });
  }
  /* Meldung mit „Rückgängig“ (8 s): fn stellt den Stand vor dem Löschen wieder her */
  function rueckgaengig(text, fn){
    try{ BL.ui.toast(text, {kind: "ok", ms: 8000, action: {label: T("pk.toast.rueck"), onTap: function(){ Promise.resolve().then(fn).then(function(){ toast(T("pk.toast.wieder")); }).catch(fehler); }}}); }catch(e){ toast(text); }
  }
  function fdate(s){ try{ return BL.i18n && BL.i18n.date ? BL.i18n.date(s, "short") : s; }catch(e){ return s; } }

  /* ---------- Reihe bearbeiten ---------- */
  var WT = [1, 2, 3, 4, 5, 6, 7];
  function wtName(w){ try{ return BL.i18n && BL.i18n.isoDayName ? BL.i18n.isoDayName(w, "short") : String(w); }catch(e){ return String(w); } }
  function reiheBlatt(root, rid, opt){
    root = rootOf(root);
    var pr = P(), r = pr.reihe(rid); if(!r) return;
    var ps = pr.protokolleVon(r), g = r.regel || {art: "fest"};
    function optP(sel, mitKeins){ return (mitKeins ? '<option value="-1"' + (sel === -1 ? " selected" : "") + ">" + esc(T("pk.r.keins")) + "</option>" : "") + ps.map(function(p, i){ return '<option value="' + i + '"' + (sel === i ? " selected" : "") + ">" + esc(p.name) + "</option>"; }).join(""); }
    var h = '<label class="field"><span class="lbl">' + esc(T("pk.r.name")) + '</span><input type="text" data-name class="full" maxlength="60" value="' + esc(r.name) + '"></label>';
    h += "<h3>" + esc(T("pk.r.protokolle")) + '</h3><div class="pts-l" data-plist>' + ps.map(function(p, i){
      return '<div class="pts-o" data-pid="' + esc(p.id) + '">' + BL.ui.sortableGrip() + '<b><span data-nr>' + (i + 1) + ".</span> " + esc(p.name) + '</b><button type="button" class="btn ghost sm" data-edit>' + esc(T("pk.r.bearbeiten")) + "</button></div>"; }).join("") + "</div>";
    h += '<button type="button" class="btn ghost sm" data-addp>' + esc(T("pk.r.tagneu")) + "</button>";
    h += "<h3>" + esc(T(opt && opt.frage ? "pk.r.frage" : "pk.r.regel")) + "</h3>" + (opt && opt.frage ? '<p class="pts-note">' + esc(T("pk.r.frage.unter")) + "</p>" : "") + '<select data-art class="full">' + pr.REGELN.map(function(a){ return '<option value="' + a + '"' + (a === g.art ? " selected" : "") + ">" + esc(T("pk.r." + a)) + "</option>"; }).join("") + "</select>";
    h += '<p class="pts-note" data-regelinfo></p><p class="pts-note" data-festnote hidden></p><p class="pts-note" data-heutedran role="status" hidden></p>';
    h += '<div data-par="taeglich intervall erledigung"><label>' + esc(T("pk.r.start")) + ' <input type="date" data-start value="' + esc(g.start || ymd()) + '"></label></div>';
    h += '<div data-par="intervall"><label>' + esc(T("pk.r.n")) + ' <input type="number" min="1" max="365" data-n value="' + esc(g.n || 2) + '"></label></div>';
    h += '<div data-par="wochentage" class="pts-wt">' + WT.map(function(w){ var v = g.wt && typeof g.wt[String(w)] === "number" ? g.wt[String(w)] : 0; return "<span>" + esc(wtName(w)) + '</span><select data-wt="' + w + '">' + optP(v, true) + "</select>"; }).join("") + "</div>";
    h += '<div data-par="training" class="pts-wt"><span>' + esc(T("pk.r.trainingstag")) + '</span><select data-tr>' + optP(typeof g.training === "number" ? g.training : 0, true) + "</select><span>" + esc(T("pk.r.ruhetag")) + '</span><select data-ru>' + optP(typeof g.ruhe === "number" ? g.ruhe : (ps.length > 1 ? 1 : 0), true) + "</select></div>";
    h += '<div class="pts-row"><button type="button" class="btn" data-save>' + esc(T("pk.p.speichern")) + '</button><button type="button" class="btn ghost sm" data-aktiv>' + esc(T("pk.r.aktivieren")) + '</button></div>';
    h += '<div class="pts-row pts-del"><button type="button" class="btn danger sm" data-loeschen>' + esc(T("pk.r.loeschen")) + "</button></div>";
    sheet(root, T("pk.r.titel"), h, function(body, handle){
      var sel = body.querySelector("[data-art]");
      var plist = body.querySelector("[data-plist]");
      function zeilen(){ return plist.querySelectorAll("[data-pid]"); }
      function zeigen(){
        var a = sel.value; body.querySelectorAll("[data-par]").forEach(function(x){ x.hidden = x.getAttribute("data-par").split(" ").indexOf(a) < 0; }); body.querySelector("[data-regelinfo]").textContent = T("pk.r.info." + a);
        var fn = body.querySelector("[data-festnote]"), n = zeilen().length;
        fn.hidden = !(a === "fest" && n > 1); if(!fn.hidden) fn.textContent = n === 2 ? T("pk.r.fest.bleibt") : T("pk.r.fest.bleibt.n", {n: n});
        heuteDran();
      }
      /* Ändert die neue Reihenfolge, welcher Tag heute dran ist, steht das vor dem Speichern da */
      function heuteDran(){
        var el = body.querySelector("[data-heutedran]"); el.hidden = true;
        try{
          var o = lesen(), h = ymd(), ix0 = pr.pure.regelIndex(r, h, pr.CTX), ix1 = pr.pure.regelIndex(o, h, pr.CTX);
          var alt = ix0 >= 0 ? r.protokolle[ix0] : null, neu = ix1 >= 0 ? o.protokolle[ix1] : null;
          if(neu && alt !== neu){ var pn = pr.protokoll(neu); el.textContent = T("pk.r.heute.dran", {n: ix1 + 1, name: pn ? pn.name : ""}); el.hidden = false; }
        }catch(e){}
      }
      sel.addEventListener("change", zeigen);
      body.addEventListener("change", function(ev){ if(ev.target !== sel && ev.target.closest("[data-par]")) heuteDran(); });
      function lesen(){
        var o = JSON.parse(JSON.stringify(r)); o.name = body.querySelector("[data-name]").value.trim() || r.name;
        o.protokolle = Array.prototype.map.call(body.querySelectorAll("[data-pid]"), function(x){ return x.getAttribute("data-pid"); });
        var a = sel.value, ng = {art: a, start: body.querySelector("[data-start]").value || ymd()};
        if(a === "intervall") ng.n = +body.querySelector("[data-n]").value || 2;
        if(a === "wochentage"){ ng.wt = {}; WT.forEach(function(w){ ng.wt[String(w)] = +body.querySelector('[data-wt="' + w + '"]').value; }); }
        if(a === "training"){ ng.training = +body.querySelector("[data-tr]").value; ng.ruhe = +body.querySelector("[data-ru]").value; }
        if(a === "erledigung" && g.versatz) ng.versatz = g.versatz;
        o.regel = ng; return o;
      }
      BL.ui.sortable(plist, {item: "[data-pid]", label: function(el){ var b = el.querySelector("b"); return b ? b.textContent.replace(/^\d+\.\s*/, "") : ""; }, onDrop: function(d){
        domVerschieben(plist, "[data-pid]", d);
        Array.prototype.forEach.call(zeilen(), function(z, i){ var nr = z.querySelector("[data-nr]"); if(nr) nr.textContent = (i + 1) + "."; });
        zeigen();
      }});
      zeigen();
      plist.addEventListener("click", function(ev){
        var row = ev.target.closest("[data-pid]"); if(!row) return;
        if(ev.target.closest("[data-edit]")){ handle.close(); protokollBlatt(root, row.getAttribute("data-pid")); }
      });
      body.querySelector("[data-addp]").addEventListener("click", async function(){
        try{ var last = ps[ps.length - 1]; var o = lesen(); await pr.reiheSpeichern(o);
          var neu = await anlegen(r.bereich, "tag", T("pk.r.tagname", {reihe: o.name, n: o.protokolle.length + 1}), {protokoll: last || {inhalt: {}, schritte: []}, reihe: pr.reihe(r.id)});
          handle.close(); reiheBlatt(root, r.id, {frage: true}); }catch(e){ fehler(e); }
      });
      body.querySelector("[data-save]").addEventListener("click", async function(){ try{ await pr.reiheSpeichern(lesen()); handle.close(); toast(T("pk.toast.gespeichert")); }catch(e){ fehler(e); } });
      body.querySelector("[data-aktiv]").addEventListener("click", async function(){ try{ await pr.reiheSpeichern(lesen()); handle.close(); wechselBlatt(root, r.bereich); }catch(e){ fehler(e); } });
      body.querySelector("[data-loeschen]").addEventListener("click", async function(){
        var snapR = JSON.parse(JSON.stringify(r)), war = pr.aktiveReihen(r.bereich, ymd()).some(function(x){ return x.id === r.id; });
        try{
          await pr.reiheLoeschen(r.id); handle.close();
          rueckgaengig(T("pk.toast.geloescht"), async function(){ snapR.archiviert = false; await pr.reiheSpeichern(snapR); if(war) await pr.wechsel({bereich: r.bereich, reihe: r.id, modus: "heute", an: true}); });
        }catch(e){ fehler(e); }
      });
    });
  }

  /* ---------- Schritte abhaken ---------- */
  async function schritteBlatt(root, datum, pid){
    root = rootOf(root);
    var pr = P(), tg = await pr.tag(datum), e = null;
    tg.bereiche.forEach(function(b){ b.eintraege.forEach(function(x){ if(x.protokoll.id === pid) e = x; }); });
    if(!e) return;
    function html(x){
      return '<div class="pts-l">' + x.schritte.map(function(s){ return '<label class="pts-chk"><input type="checkbox" data-sid="' + esc(s.id) + '"' + (s.erledigt ? " checked" : "") + (s.auto ? " disabled" : "") + "><span>" + esc(s.text) + (s.auto ? ' <small class="pts-note">' + esc(T("pk.h.auto")) + "</small>" : "") + "</span></label>"; }).join("") +
        '</div><div class="pts-row"><button type="button" class="btn ghost sm" data-edit>' + esc(T("pk.r.bearbeiten")) + "</button>" + (e.protokoll.bereich === "messung" ? '<button type="button" class="btn ghost sm" data-go="koerper">' + esc(T("pk.h.goto.koerper")) + "</button>" : "") + "</div>";
    }
    sheet(root, e.protokoll.name, html(e), function(body, handle){
      body.addEventListener("change", function(ev){ var c = ev.target.closest("[data-sid]"); if(!c) return; pr.haken(tg.datum, pid, c.getAttribute("data-sid"), c.checked).catch(fehler); });
      body.querySelector("[data-edit]").addEventListener("click", function(){ handle.close(); protokollBlatt(root, pid); });
      var g = body.querySelector("[data-go]"); if(g) g.addEventListener("click", function(){ handle.close(); BL.nav.go(g.getAttribute("data-go")); });
    });
  }

  /* ---------- Heute: Karte „Protokolle heute“ ---------- */
  var heuteStand = null;
  function heuteLaden(){ var pr = P(); if(!pr || !pr.geladen()) return; pr.tag(ymd()).then(function(tg){ var sig = JSON.stringify(tg.bereiche.map(function(b){ return b.eintraege.map(function(e){ return [e.protokoll.id, e.stand]; }); })) + (tg.phase ? tg.phase.id : ""); if(heuteStand && heuteStand.sig === sig) return; heuteStand = {tg: tg, sig: sig}; try{ BL.emit("ext:heute:rows", null); }catch(e){} }).catch(function(){}); }
  function heuteHtml(){
    var tg = heuteStand && heuteStand.tg; if(!tg) return "";
    var chips = [], tot = 0, ok = 0;
    tg.bereiche.forEach(function(b){ b.eintraege.forEach(function(e){
      var st = e.stand, voll = st && st.gesamt > 0 && st.erledigt >= st.gesamt;
      if(st && st.gesamt){ tot += st.gesamt; ok += Math.min(st.erledigt, st.gesamt); }
      chips.push({key: b.bereich + "|" + e.protokoll.id, label: e.protokoll.name + (st && st.gesamt ? " " + st.erledigt + "/" + st.gesamt : ""), aria: T("pk.h.chip.aria", {bereich: bname(b.bereich), name: e.protokoll.name}), state: voll ? "voll" : st && st.erledigt ? "teil" : "offen"});
    }); });
    if(!chips.length) return "";
    return BL.ui.chipCard(Object.assign({title: tg.phase ? T("pk.h.titel.phase", {phase: tg.phase.name}) : T("pk.h.titel"), sum: tot ? ok + "/" + tot : "", groupLabel: T("pk.h.gruppe"), chips: chips, note: ""}, HEUTE_CARD)).html;
  }
  var HEUTE_CARD = {id: "protokolle", dataAttr: "data-pk", onTap: function(key, host){
    var i = String(key).indexOf("|"), b = key.slice(0, i), pid = key.slice(i + 1), p = P().protokoll(pid);
    if(p && p.schritte && p.schritte.length) schritteBlatt(BL.nav.root("ov"), ymd(), pid);
    else BL.nav.go(P().ZIEL[b] || "protokolle");
  }};

  /* ---------- Registrierungen ---------- */
  function reg(title){ try{ BL.nav.register({pane: "pt", token: "protokolle", tab: "protokolle", title: title, subs: [["heute", "pk.tab.heute"], ["reihen", "pk.tab.alle"], ["verlauf", "pk.tab.verlauf"]]}); }catch(e){ console.error("Bereich protokolle:", e); } }
  reg("Protokolle");
  if(BL.i18n && BL.i18n.whenReady) BL.i18n.whenReady(function(){ reg(T("pk.nav")); });
  if(BL.ui && BL.ui.ext){
    BL.ui.ext.add("heute:rows", {id: "protokolle", order: 35, when: function(){ return !!(heuteStand && heuteHtml()); }, html: function(){ return heuteHtml(); }, bind: function(el){ BL.ui.chipCard(HEUTE_CARD).bind(el); }});
    BL.ui.ext.add("profil:rows", {id: "protokolle", order: 19, icon: "protokolle", label: function(){ return T("pk.nav"); }, sub: function(){ var ph = P() && P().phaseAm(); return ph ? T("pk.mehr.phase", {phase: ph.name}) : T("pk.mehr.unter"); }, goto: "protokolle"});
  }
  if(BL.on){
    BL.on("view", function(token){ var k = String(token || "").split(/[:\/]/)[0], pane = TOKEN_PANE[k]; if(pane) setTimeout(function(){ leisteMontieren(pane); }, 0); if(k === "uebersicht") heuteLaden(); });
    var tm = null;
    function spaeter(){ clearTimeout(tm); tm = setTimeout(function(){ alleLeisten(); heuteLaden(); }, 80); }
    BL.on("protokolle", spaeter);
    ["autofill", "heute:tag", "care", "intake", "sp_plan", "plan", "tl:session"].forEach(function(ev){ BL.on(ev, spaeter); });
    BL.on("app:ready", function(){ var pr = P(); if(pr) pr.ready().then(spaeter); });
  }

  /* Punkte für die Zeitliste auf Heute (modules/ov buildItems): Protokolle mit Schritten (Messung, Routine, Injektion) */
  function punkte(){
    var tg = heuteStand && heuteStand.tg; if(!tg) return [];
    var out = [];
    tg.bereiche.forEach(function(b){ if(["messung", "routine", "injektion"].indexOf(b.bereich) < 0) return;
      b.eintraege.forEach(function(e){ if(!e.schritte || !e.schritte.length) return;
        out.push({pid: e.protokoll.id, bereich: b.bereich, name: e.protokoll.name, erledigt: e.stand ? e.stand.erledigt : 0, gesamt: e.stand ? e.stand.gesamt : 0, abend: /abend|schlaf|evening|night/i.test(e.protokoll.name)}); }); });
    return out;
  }
  BL.protokolle.ui = {punkte: punkte, wechselBlatt: wechselBlatt, protokollBlatt: protokollBlatt, reiheBlatt: reiheBlatt, neuBlatt: neuBlatt, schritteBlatt: schritteBlatt, leiste: leiste, leisteMontieren: leisteMontieren, fdate: fdate};
})();
