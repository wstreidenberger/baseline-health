/* ===================================================================
   Ernährung: Nachfrage bei leeren und unvollständigen Tagen, „Tag nicht auswerten“ (docs/PLAN-1.6-ANTWORTEN.md Abschnitt 7)
   BL.erCheck
     zaehlt(doc) -> boolean                 false bei doc.auswerten === false; sonst true (zentraler Filter, synchron, rein)
     filter(list) -> list                   list.filter(zaehlt)
     pure = {schwelle, tage, refKcal(ref, foods), bewerten({logs, refs, foods, tomb, today, cfgVorlage, jeErfasst}) -> [Eintrag]}
     pruefen(reason) -> Promise<Eintrag[]>  liest den Speicher, rechnet, setzt den Stand, sendet "er:check" ({n})
     state() -> {t, eintraege}              Stand der letzten Prüfung (nur im Arbeitsspeicher)
     antwort(datum, art) -> Promise<boolean>   art: "ok" (geprueft) | "aus" (auswerten:false, bei leerem Tag Tombstone) | "vorlage" (Tag nach Vorlage schreiben) | "doch" (auswerten:true)
   Eintrag: {datum, art: "leer" | "wenig", kcal, soll, anteil, referenz, vorlage, basis}
   Geprüft werden die letzten 7 abgeschlossenen Tage (heute-7 bis heute-1, lokale Zeit), nie heute. Nie gefragt werden Tage mit quelle "auto",
   mit geprueft oder mit auswerten:false sowie leere Tage mit Tombstone (config/autofill.er.tomb). Schwelle: unter 70 % der Mahlzeiten-kcal der Vorlage.
   Leere Tage werden nur gefragt, wenn es überhaupt schon einen erfassten Tag und eine Vorlage mit Mahlzeiten gibt.
   Vorlage eines Tages: die des Dokuments (wenn sie Mahlzeiten hat), sonst die des Auto-Füllens (config/autofill.er.vorlage), sonst die erste mit Mahlzeiten, sonst nicht prüfbar (keine Frage).
   Ist das Auto-Füllen für Ernährung an, wird erst nach dem ersten Lauf der Sitzung (Ereignis autofill:fertig) geprüft: keine Karte für Tage, die das Auto-Füllen gleich füllt.
   Leere Tage bekommen kein „Passt so“ (ein leerer Tag zählte sonst wie 0 kcal); Antworten: Nach Vorlage erfassen, Erfassen, Nicht auswerten.
   Auslöser: Ereignis autofill:fertig (Hauptweg), Ansicht Heute, Änderungen an ernaehrung_log, ernaehrung_log:auto.
   Leser von ernaehrung_log müssen zaehlt() beachten (Drift-Test test/unit/er-check.spec.mjs).
   Sammelkarte im Slot ernaehrung:verlauf:rows (seit D3 E im Reiter Verlauf der Ernährung; Heute zeigt nur die Zeile „n Tage offen“) (höchstens 3 Zeilen, Rest hinter „Alle zeigen“; nur bei sichtbarem Bereich Ernährung); Texte über BL.t (Namensraum erchk.*).
   =================================================================== */
(function(){
  "use strict";
  var SCHWELLE = 0.7, TAGE = 7;
  var state = {t: 0, eintraege: []}, running = null, again = false, deb = {}, watchOff = null, lastKey = "", afDone = false;

  /* ---------- Hilfen ---------- */
  function t(k, p){ try{ return BL.t ? BL.t(k, p) : k; }catch(e){ return k; } }
  function esc(s){ return BL.ui && BL.ui.esc ? BL.ui.esc(s) : String(s == null ? "" : s).replace(/[&<>"']/g, function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; }); }
  function p2(n){ return (n < 10 ? "0" : "") + n; }
  function ymd(d){ d = d || new Date(); return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()); }
  function addDays(s, n){ var p = s.split("-"); return ymd(new Date(+p[0], +p[1] - 1, +p[2] + n, 12)); }
  function isObj(x){ return !!x && typeof x === "object" && !Array.isArray(x); }
  function num(x){ return typeof x === "number" && isFinite(x) ? x : (typeof x === "string" && x.trim() !== "" && isFinite(+x) ? +x : null); }
  function E(){ return BL.toolsWrite && BL.toolsWrite.er; }
  async function store(){ try{ return await BL.store(""); }catch(e){ return null; } }
  function rowsOf(snap){ return (snap && snap.docs ? snap.docs : []).filter(function(d){ return d.exists !== false; }).map(function(d){ return Object.assign({id: d.id}, d.data()); }); }
  async function since(d, coll, field, cutoff){
    try{ return rowsOf(await d.collection(coll).where(field, ">=", cutoff).get()); }
    catch(e){ return rowsOf(await d.collection(coll).get()).filter(function(r){ return String(r[field] || "") >= cutoff; }); }
  }
  function later(key, ms, fn){ clearTimeout(deb[key]); deb[key] = setTimeout(fn, ms); }

  /* ---------- Filter ---------- */
  function zaehlt(doc){ return !(doc && doc.auswerten === false); }
  function filter(list){ return (Array.isArray(list) ? list : []).filter(zaehlt); }

  /* ---------- Reine Funktionen ---------- */
  /** Summe der kcal aller Mahlzeiten mit Lebensmitteln einer Vorlage; null ohne solche Mahlzeiten */
  function refKcal(ref, foods){
    var er = E(); if(!er || !ref) return null;
    var ms = er.refMeals(ref); if(!ms.length) return null;
    var items = ms.reduce(function(a, m){ return a.concat(m.items); }, []);
    return er.macroSum(items, foods || []).sum.kcal;
  }
  function refName(ref, id){ return (ref && (ref.titel || ref.name)) || id || ""; }
  /** Rückfall der Vorlage: die gewählte des Auto-Füllens, sonst „standard“, sonst die erste (nach Id) mit Mahlzeiten; null, wenn keine Mahlzeiten hat */
  function pickRef(refs, cfgVorlage){
    refs = refs || {};
    var er = E(), has = function(r){ return !!r && (!er || er.refMeals(r).length > 0); };
    if(cfgVorlage && has(refs[cfgVorlage])) return refs[cfgVorlage];
    if(has(refs.standard)) return refs.standard;
    var k = Object.keys(refs).sort().filter(function(x){ return has(refs[x]); })[0];
    return k ? refs[k] : null;
  }
  function itemsOf(doc){ var er = E(); return er && er.itemsOf ? er.itemsOf(doc) : []; }
  /** Tage heute-7 … heute-1 prüfen. refs: {id: Vorlage}, tomb: Liste der Tombstones, jeErfasst: gibt es überhaupt schon einen erfassten Tag (Rückfall: logs nicht leer) */
  function bewerten(a){
    var out = [], er = E(); if(!er) return out;
    var today = a.today, logs = a.logs || [], refs = a.refs || {}, foods = a.foods || [], tomb = {}, by = {};
    (a.tomb || []).forEach(function(x){ tomb[String(x).slice(0, 10)] = 1; });
    logs.forEach(function(l){ var k = l && (l.datum || l.id); if(k) by[k] = l; });
    var jeErfasst = typeof a.jeErfasst === "boolean" ? a.jeErfasst : logs.length > 0;
    var vorl = pickRef(refs, a.cfgVorlage), vorlHat = !!(vorl && er.refMeals(vorl).length);
    for(var i = TAGE; i >= 1; i--){
      var datum = addDays(today, -i), doc = by[datum];
      if(!doc){
        if(!tomb[datum] && jeErfasst && vorlHat) out.push({datum: datum, art: "leer", kcal: 0, soll: refKcal(vorl, foods), anteil: 0, referenz: vorl.id || "", vorlage: refName(vorl, vorl.id), basis: false});
        continue;
      }
      if(doc.quelle === "auto" || doc.geprueft || doc.auswerten === false) continue;
      var ref = (refs[doc.referenz] && er.refMeals(refs[doc.referenz]).length ? refs[doc.referenz] : null) || pickRef(refs, a.cfgVorlage), soll = refKcal(ref, foods);   /* Rückfall: Vorlage des Tages, dann die des Auto-Füllens, dann die erste mit Mahlzeiten */
      if(soll === null || soll <= 0) continue;   /* Vorlage fehlt oder hat keine kcal: nicht prüfbar, keine Frage */
      var kcal = isObj(doc.summe) ? num(doc.summe.kcal) : null;
      if(kcal === null) kcal = er.macroSum(itemsOf(doc), foods).sum.kcal;
      if(kcal * 10 < soll * 7) out.push({datum: datum, art: "wenig", kcal: Math.round(kcal), soll: Math.round(soll), anteil: kcal / soll, referenz: ref.id || "", vorlage: refName(ref, ref.id), basis: doc.basis === "offen"});
    }
    return out;
  }

  /* ---------- Prüfung gegen den Speicher ---------- */
  async function doPruefen(reason){
    if(BL.firstRun || !E()) return null;
    /* Auto-Füllen an: erst nach dessen erstem Lauf der Sitzung fragen, sonst erscheint kurz eine Karte für einen Tag, den das Auto-Füllen gleich füllt */
    var af = null; try{ af = BL.autofill && BL.autofill.get ? BL.autofill.get().er : null; }catch(e){}
    if(af && af.an && !afDone) return null;
    var d = await store(); if(!d) return null;
    var today = ymd(), cut = addDays(today, -(TAGE + 1));
    var logs = await since(d, "ernaehrung_log", "datum", cut), refs = {};
    rowsOf(await d.collection("beispieltag").get()).forEach(function(r){ refs[r.id] = r; });
    var jeErfasst = logs.length > 0;
    if(!jeErfasst){ try{ jeErfasst = rowsOf(await d.collection("ernaehrung_log").limit(1).get()).length > 0; }catch(e){ jeErfasst = false; } }
    var cfg = BL.autofill && BL.autofill.get ? BL.autofill.get().er : {tomb: [], vorlage: "standard"};
    /* Lebensmittel nur laden, wenn ein Tag überhaupt bewertet wird (Vorlagen-kcal und Summen brauchen sie) */
    var foods = [], cand = logs.some(function(l){ return l && l.datum >= addDays(today, -TAGE) && l.datum < today && l.quelle !== "auto" && !l.geprueft && l.auswerten !== false; });
    if(cand) foods = await E().loadFoods(d);
    return bewerten({logs: logs, refs: refs, foods: foods, tomb: cfg.tomb, today: today, cfgVorlage: cfg.vorlage, jeErfasst: jeErfasst});
  }
  function pruefen(reason){
    if(running){ again = true; return running; }
    var p = running = doPruefen(reason).catch(function(e){ console.warn("erCheck:", e); return null; }).then(function(r){
      running = null;
      if(r){
        var key = JSON.stringify(r.map(function(x){ return [x.datum, x.art, x.kcal]; }));
        state = {t: Date.now(), eintraege: r};
        if(key !== lastKey){ lastKey = key; try{ BL.emit("er:check", {n: r.length}); }catch(e){} try{ BL.emit("ext:ernaehrung:verlauf:rows", null); }catch(e){} }
      }
      if(again){ again = false; pruefen("nachlauf"); }
      return state.eintraege;
    });
    return p;
  }

  /* ---------- Antworten ---------- */
  function toast(k, p, kind){ try{ if(BL.ui && BL.ui.toast) BL.ui.toast(t(k, p), {kind: kind || "ok"}); }catch(e){} }
  async function antwort(datum, art){
    try{
      var d = await store(); if(!d) throw new Error("kein Speicher");
      var path = "ernaehrung_log/" + datum, iso = new Date().toISOString(), snap = await d.doc(path).get(), cur = snap && snap.exists ? snap.data() : null;
      var vorlageName = "";
      if(art === "ok"){ if(!cur) return false; await d.doc(path).update({geprueft: iso}); }
      else if(art === "doch"){ if(!cur) return false; await d.doc(path).update({auswerten: true}); }
      else if(art === "aus"){
        if(cur) await d.doc(path).update({auswerten: false});
        else if(BL.autofill && BL.autofill.block) await BL.autofill.block("er", datum);
      } else if(art === "vorlage"){
        if(cur) return false;   /* der Tag wurde inzwischen erfasst: nichts überschreiben */
        var er = E(), refs = {};
        rowsOf(await d.collection("beispieltag").get()).forEach(function(r){ refs[r.id] = r; });
        var ref = pickRef(refs, BL.autofill && BL.autofill.get ? BL.autofill.get().er.vorlage : "standard");
        if(!ref || !er.refMeals(ref).length) throw new Error("keine Vorlage");
        var foods = await er.loadFoods(d);
        var b = er.buildDayDoc({datum: datum, ref: ref, foods: foods, ausgelassen: [], extraFertig: [], notiz: "", quelle: "app", extraFelder: {geprueft: iso}});
        await d.doc(path).set(JSON.parse(JSON.stringify(b.doc)));
        vorlageName = refName(ref, ref.id);
      } else return false;
      toast("erchk.toast." + art, {vorlage: vorlageName});
      await pruefen("antwort");
      return true;
    }catch(e){
      console.warn("erCheck antwort:", e);
      toast("erchk.toast.fehler", null, "bad");
      return false;
    }
  }

  var API = BL.erCheck = {
    zaehlt: zaehlt, filter: filter,
    pure: {schwelle: SCHWELLE, tage: TAGE, refKcal: refKcal, bewerten: bewerten},
    pruefen: pruefen, antwort: antwort,
    state: function(){ return {t: state.t, eintraege: state.eintraege.map(function(x){ return Object.assign({}, x); })}; }
  };

  /* ---------- Auslöser ---------- */
  BL.on("autofill:fertig", function(){ afDone = true; later("af", 50, function(){ pruefen("autofill"); }); });
  BL.on("ernaehrung_log:auto", function(){ later("auto", 50, function(){ pruefen("auto"); }); });
  BL.on("view", function(tok){ if(tok === "uebersicht") later("view", 300, function(){ pruefen("heute"); }); });
  function watch(){
    if(watchOff) return;
    store().then(function(d){
      if(!d || watchOff) return;
      try{ watchOff = d.collection("ernaehrung_log").onSnapshot(function(){ later("snap", 500, function(){ pruefen("snapshot"); }); }, function(){}); }
      catch(e){ watchOff = null; }
    }).catch(function(){});
  }
  BL.on("app:ready", function(){ watch(); });

  /* ---------- Sammelkarte auf Heute ---------- */
  /* Kompakt: höchstens 3 Zeilen (neueste zuerst), je Zeile ein Hauptknopf und „⋯“ für die übrigen Antworten; der Rest steht hinter „Alle zeigen“.
     Alle Knöpfe mindestens 44 px hoch; bei 7 offenen Tagen höchstens 400 px (375 px Breite), auch bei 320 px (Test test/e2e/er-check.spec.mjs). */
  var MAX_ROWS = 3;
  var CSS = ".erchk .fold-h{margin-bottom:1px}.erchk .fold-b{gap:0}.erchk .fold-b>p.small{margin:0 0 4px}.erchk .btn,.erchk-sheet .btn{min-height:44px}" +
    ".erchk-row{display:grid;grid-template-columns:minmax(0,1fr) auto 44px;align-items:center;gap:6px;padding:4px 0;border-top:1px solid var(--line)}" +
    ".erchk-d{display:grid;gap:0;min-width:0}.erchk-d b{font-size:.9rem}.erchk-d .small{line-height:1.3}" +
    ".erchk-main{padding:8px 12px}.erchk-more{min-width:44px;padding:0;font-size:1.1rem}" +
    ".erchk-rest{display:flex;align-items:center;justify-content:space-between;gap:8px;border-top:1px solid var(--line)}" +
    ".erchk-btns{display:flex;flex-wrap:wrap;gap:6px}.erchk-sheet .erchk-row.voll{grid-template-columns:minmax(0,1fr);gap:4px;padding:8px 0}.erchk .fuss{margin:4px 0 0}";
  function dateText(d){
    var loc = "de-DE"; try{ if(BL.i18n && BL.i18n.locale) loc = BL.i18n.locale(); }catch(e){}
    try{ return new Date(d + "T12:00:00").toLocaleDateString(loc, {weekday: "short", day: "2-digit", month: "2-digit"}).replace(/\s+/g, " "); }catch(e){ return d; }
  }
  function standText(x){
    return x.art === "leer" ? t("erchk.row.leer") : t("erchk.row.kurz", {kcal: x.kcal, pct: Math.round(x.anteil * 100)}) + (x.basis ? " · " + t("erchk.row.basis") : "");
  }
  /** Antworten eines Eintrags: Hauptantwort (Nachtragen bzw. Erfassen) und die übrigen */
  function actionsOf(x){
    return x.art === "leer"
      ? {main: ["nachtragen", "erchk.btn.erfassen"], rest: [["vorlage", "erchk.btn.vorlage"], ["aus", "erchk.btn.aus"]]}
      : {main: ["nachtragen", "erchk.btn.nachtragen"], rest: [["ok", "erchk.btn.ok"], ["aus", "erchk.btn.aus"]]};
  }
  function btn(act, k, cls){ return '<button type="button" class="btn ghost sm' + (cls ? " " + cls : "") + '" data-act="' + act + '">' + esc(t(k)) + "</button>"; }
  function rowHtml(x){
    var a = actionsOf(x);
    return '<div class="erchk-row" data-d="' + esc(x.datum) + '"><div class="erchk-d"><b>' + esc(dateText(x.datum)) + '</b><span class="small">' + esc(standText(x)) + "</span></div>" +
      btn(a.main[0], a.main[1], "erchk-main") +
      '<button type="button" class="btn ghost sm erchk-more" data-act="mehr" aria-haspopup="dialog" aria-label="' + esc(t("erchk.btn.mehr")) + '">⋯</button></div>';
  }
  function fullRowHtml(x){
    var a = actionsOf(x);
    return '<div class="erchk-row voll" data-d="' + esc(x.datum) + '"><div class="erchk-d"><b>' + esc(dateText(x.datum)) + '</b><span class="small">' + esc(standText(x)) + "</span></div>" +
      '<div class="erchk-btns">' + btn(a.main[0], a.main[1]) + a.rest.map(function(r){ return btn(r[0], r[1]); }).join("") + "</div></div>";
  }
  /** neueste zuerst */
  function sorted(){ return state.eintraege.slice().sort(function(a, b){ return a.datum < b.datum ? 1 : a.datum > b.datum ? -1 : 0; }); }
  function vorlageKopf(l){
    var names = {}; l.forEach(function(x){ if(x.vorlage) names[x.vorlage] = 1; });
    var k = Object.keys(names);
    return k.length === 1 ? t("erchk.card.kopf", {vorlage: k[0]}) : t("erchk.card.kopf.mix");
  }
  /** Kurzwert im Kopf der Karte (F-9): nach Art der offenen Tage, z. B. „1 leer, 2 unvollständig“ (der Titel nennt die Zahl der Tage schon) */
  function sumText(l){
    var leer = l.filter(function(x){ return x.art === "leer"; }).length, wenig = l.length - leer, p = [];
    if(leer) p.push(t("erchk.sum.leer", {n: leer}).replace(/ /g, "\u00a0"));
    if(wenig) p.push(t("erchk.sum.wenig", {n: wenig}).replace(/ /g, "\u00a0"));
    return p.join(", ");
  }
  function cardHtml(){
    var l = sorted(), art = BL.target === "artifact", show = l.slice(0, MAX_ROWS), rest = l.length - show.length;
    return "<style>" + CSS + '</style><section class="card sm erchk" data-fold="er-check" data-fold-sum="' + esc(sumText(l)) + '"><header class="fold-h"><b class="erchk-titel" tabindex="-1">' + esc(t("erchk.card.titel", {n: l.length})) + '</b></header><div class="fold-b"><p class="small">' + esc(vorlageKopf(l)) + "</p>" +
      show.map(rowHtml).join("") +
      (rest > 0 ? '<div class="erchk-rest"><span class="small">' + esc(t("erchk.card.rest", {n: rest})) + '</span><button type="button" class="btn ghost sm" data-act="alle">' + esc(t("erchk.btn.alle")) + "</button></div>" : "") +
      '<p class="small fuss">' + esc(t(art ? "erchk.card.getrennt.art" : "erchk.card.getrennt.app")) + "</p></div></section>";
  }
  function sheetOpen(root, title, html, onTap){
    if(!root || !BL.ui || !BL.ui.sheet) return null;
    var h = BL.ui.sheet(root, {title: title, cls: "erchk-sheet", html: "<style>" + CSS + "</style>" + html});
    h.body.addEventListener("click", function(e){
      var b = e.target.closest && e.target.closest("[data-act]"), row = b && b.closest("[data-d]"); if(!b || !row) return;
      h.close(); onTap(row.getAttribute("data-d"), b.getAttribute("data-act"), b, root);
    });
    return h;
  }
  /* Fokus nach einer Antwort (N-3): Die Karte wird neu gezeichnet, der Auslöser (Knopf in der Zeile oder im Blatt) verschwindet.
     Der Fokus geht auf die Zeile mit gleichem Index (die nächste) oder, wenn keine mehr da ist, auf den Kartentitel; ohne Karte auf die erste Überschrift der Seite. */
  var focusIdx = null, focusTimer = null;
  function focusAfter(el){
    if(focusIdx === null) return;
    var rows = el.querySelectorAll(".erchk-row"), row = rows[Math.min(focusIdx, rows.length - 1)];
    var target = (row && row.querySelector("button:not([disabled])")) || el.querySelector(".erchk-titel");
    try{ if(target) target.focus({preventScroll: true}); }catch(e){}
  }
  function tap(datum, act, b, root){
    if(act === "nachtragen"){ BL.nav.go("ernaehrung:verlauf", {bearbeiten: datum, geprueft: true}); return; }
    if(b) b.disabled = true;
    var idx = sorted().map(function(x){ return x.datum; }).indexOf(datum);
    focusIdx = idx < 0 ? 0 : idx;
    clearTimeout(focusTimer);
    antwort(datum, act).then(function(ok){
      if(!ok){ focusIdx = null; if(b){ b.disabled = false; try{ b.focus({preventScroll: true}); }catch(e){} } return; }
      /* Neuzeichnen abwarten (bindCard setzt den Fokus); ist die Karte weg, bekommt die erste Überschrift der Seite den Fokus */
      focusTimer = setTimeout(function(){
        focusIdx = null;
        try{
          root = root || (b && b.getRootNode && b.getRootNode()); var live = root && root.querySelector && root.querySelector('[data-ext="er-check"] .erchk');
          var a = root && root.activeElement;
          if(!live && (!a || a === root.body || a.tagName === "BODY")){ var hd = Array.prototype.filter.call(root.querySelectorAll("h1,h2"), function(h){ return h.getClientRects().length > 0; })[0]; if(hd){ if(!hd.hasAttribute("tabindex")) hd.setAttribute("tabindex", "-1"); hd.focus({preventScroll: true}); } }
        }catch(e){}
      }, 500);
    });
  }
  function bindCard(el){
    focusAfter(el);
    el.addEventListener("click", function(e){
      var b = e.target.closest && e.target.closest("[data-act]"); if(!b) return;
      var act = b.getAttribute("data-act"), root = el.getRootNode(), row = b.closest("[data-d]"), datum = row && row.getAttribute("data-d");
      if(act === "alle"){
        sheetOpen(root, t("erchk.card.titel", {n: state.eintraege.length}), '<p class="small">' + esc(t("erchk.card.sub")) + "</p>" + sorted().map(fullRowHtml).join(""), tap);
        return;
      }
      if(!datum) return;
      if(act === "mehr"){
        var x = state.eintraege.filter(function(y){ return y.datum === datum; })[0]; if(!x) return;
        sheetOpen(root, dateText(datum), '<div data-d="' + esc(datum) + '"><p class="small">' + esc(standText(x)) + '</p><div class="erchk-btns">' + actionsOf(x).rest.map(function(r){ return btn(r[0], r[1]); }).join("") + "</div></div>", tap);
        return;
      }
      tap(datum, act, b, root);
    });
  }
  /* Die Karte erscheint nur, wenn der Bereich Ernährung sichtbar ist (sonst führt „Nachtragen“ in einen ausgeblendeten Bereich) */
  function ernVisible(){ try{ var c = BL.config.get(); return !c.modules.ernaehrung || BL.config.zeigt("ernaehrung", c); }catch(e){ return true; } }
  if(BL.ui && BL.ui.ext) BL.ui.ext.add("ernaehrung:verlauf:rows", {id: "er-check", bereich: "health", order: 10, when: function(){ return state.eintraege.length > 0 && ernVisible(); }, html: cardHtml, bind: bindCard});
})();
