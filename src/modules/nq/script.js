/* Ernährungs-Fragebogen (Paket P4, docs/ONBOARDING-PLAN.md E). Bereich "ernaehrungsprofil" (Pane nq, registriert in core/94-onboarding.js).
   Acht Fragen im Stil des Plan-Assistenten (tl): Segmentbalken, Einzelwahl springt weiter, Mehrfachwahl braucht Weiter, jede Frage hat „Keine Angabe“.
   Gespeichert wird erst bei „Übernehmen“ (BL.nutri.profil.save). Die Logik (Konzepte, Zielwerte, Suche) liegt in BL.nutri (core/46-nutrigen.js), hier nur die Oberfläche.
   Beispieltag-Ziele (beispieltag/standard) werden nur mit eingeschaltetem Schalter geschrieben; der Schalter ist aus, wenn der Beispieltag eigene Ziele hat. */
(function(){
"use strict";
var T = function(k, p){ try{ return BL.t(k, p); }catch(e){ return k; } };
var $ = function(id){ return document.getElementById(id); };
var N = BL.nutri;
var NQ = 8;                                   /* Fragen; Frage 8 ist die Vorschau */

function esc(s){ return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){ return {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]; }); }
var ICO = {x: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>', back: '<path d="M14.5 6l-6 6 6 6"/>'};
function ico(n){ return '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + ICO[n] + "</svg>"; }
function fmt(n){ try{ return Number(n).toLocaleString((BL.i18n && BL.i18n.locale && BL.i18n.locale()) || "de-DE"); }catch(e){ return String(n); } }
function pad(n){ return (n < 10 ? "0" : "") + n; }
function hm(min){ return pad(Math.floor(min / 60)) + ":" + pad(min % 60); }
function validHm(x){ return typeof x === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(x); }

var FORMS = N.FORMS, ALG = N.ALLERGENE, UNV = N.UNVERTRAEGLICHKEITEN, LADEN = N.LAEDEN, ZIELE = N.ZIELE, AKT = N.AKTIVITAET, KOCHT = N.KOCHT;
var MAHL = [2, 3, 4, 5];

function blank(){
  return {form: null, konzepte: [], allergene: [], unv: [], neg: [], mahl: null, fenster: null, keinFenster: false,
    kocht: null, laeden: [], budget: "", ziel: null, akt: null};
}
var S = {step: 0, a: blank(), ans: {}, optOnb: false, loaded: false, gen: 0, loadGen: 0,
  open: null, q: "", hits: [], eigene: [], tagDoc: null, tag: null, tagOn: false, tagTouched: false,
  calc: null, busy: false, saved: null, err: null, ed: false, winAuto: false, winTouched: false};

function visible(){ try{ return BL.nav.current() === "ernaehrungsprofil"; }catch(e){ return false; } }
function isOnb(){ var o = false; try{ o = !!(BL.onboarding && BL.onboarding.active && BL.onboarding.active()); }catch(e){} return S.optOnb || o; }
function alter(){ try{ var p = BL.config.get().profile || {}; return typeof p.alter === "number" ? p.alter : N.ageOf(p.geburtsdatum); }catch(e){ return null; } }
function form(){ return S.a.form || "omnivor"; }
function has(a, x){ return a.indexOf(x) >= 0; }
function toggle(a, x){ var i = a.indexOf(x); if(i >= 0) a.splice(i, 1); else a.push(x); }

/* ---------- Daten ---------- */
function docOf(){
  var a = S.a;
  return {form: form(), konzepte: a.konzepte.slice(), allergene: a.allergene.slice(), unvertraeglichkeiten: a.unv.slice(), abneigungen: a.neg.map(function(n){ return n.id ? {id: n.id, name: n.name} : {name: n.name}; }),
    mahlzeiten_pro_tag: a.mahl, essensfenster: !a.keinFenster && validHm(a.fenster && a.fenster[0]) && validHm(a.fenster && a.fenster[1]) ? [a.fenster[0], a.fenster[1]] : null,
    kocht: a.kocht, laeden: a.laeden.slice(), budget_monat: a.budget === "" ? null : Number(a.budget), ziel: a.ziel || "halten", aktivitaet: a.akt};
}
function fromProfile(p){
  var a = blank();
  a.form = p.form; a.konzepte = p.konzepte.filter(function(k){ return k !== "dge"; });
  a.allergene = p.allergene.slice(); a.unv = p.unvertraeglichkeiten.slice(); a.neg = p.abneigungen.map(function(n){ return {id: n.id, name: n.name}; });
  a.mahl = p.mahlzeiten_pro_tag; a.fenster = p.essensfenster ? p.essensfenster.slice() : null; a.keinFenster = !p.essensfenster;
  a.kocht = p.kocht; a.laeden = p.laeden.slice(); a.budget = p.budget_monat === null ? "" : String(p.budget_monat);
  a.ziel = p.ziel; a.akt = p.aktivitaet;
  return a;
}
async function store(){ try{ return await BL.store(""); }catch(e){ return null; } }

async function open(opts){
  var g = ++S.loadGen;
  S.optOnb = !!(opts && opts.onb);
  S.step = 0; S.a = blank(); S.ans = {}; S.open = null; S.q = ""; S.hits = []; S.tagDoc = null; S.tag = null; S.tagOn = false; S.tagTouched = false;
  S.calc = null; S.busy = false; S.saved = null; S.err = null; S.ed = false; S.winAuto = false; S.winTouched = false; S.eigene = []; S.loaded = false;
  var prof = null, tagDoc = null, eig = [];
  try{ prof = await N.profil.load(); }catch(e){}
  try{
    var s = await store();
    if(s){
      var tr = await s.doc("beispieltag/standard").get(); if(tr.exists) tagDoc = tr.data();
      var all = await s.collection("lebensmittel").get();
      (all.docs || []).forEach(function(d){ if(d.exists === false) return; var x = d.data() || {}; if(x.name) eig.push(Object.assign({}, x, {id: d.id})); });
    }
  }catch(e){}
  if(g !== S.loadGen) return;
  S.eigene = eig; S.tagDoc = tagDoc;
  if(prof){
    S.a = fromProfile(prof);
    for(var i = 0; i < NQ - 1; i++) S.ans[i] = true;               /* vorhandenes Profil: alle Fragen gelten als beantwortet */
    S.winTouched = true;
  } else if(tagDoc){
    /* Vorbelegung aus dem Beispieltag: Essensfenster und Modus Blueprint */
    var w = tagDoc.essensfenster;
    if(Array.isArray(w) && w.length === 2 && validHm(w[0]) && validHm(w[1])){ S.a.fenster = [w[0], w[1]]; S.winTouched = true; }
    if(tagDoc.modus === "blueprint") S.a.konzepte = ["blueprint"];
  }
  S.loaded = true;
  render(true);
}

/* ---------- Essensfenster aus den Konzepten (16:8 -> 12:00 bis 20:00) ---------- */
function autoWindow(){
  if(S.winTouched || S.a.keinFenster) return;
  if(S.a.fenster && !S.winAuto) return;
  var f = N.rules(form(), S.a.konzepte).fenster || {}, h = f.fenster_h || null, endMin = 20 * 60;
  S.a.fenster = null; S.winAuto = false;
  if(!h && !f.ende_max) return;
  if(f.ende_max){ var m = /^(\d\d):(\d\d)$/.exec(f.ende_max); if(m) endMin = Math.min(endMin, (+m[1] - 1) * 60 + (+m[2])); }
  if(!h) h = 8;
  var st = endMin - h * 60;
  if(st >= 0){ S.a.fenster = [hm(st), hm(endMin)]; S.winAuto = true; }
}

/* ---------- Bausteine ---------- */
function wzOpt(attr, label, small, on, dis){
  return '<button type="button" class="wz-opt" ' + attr + ' aria-pressed="' + (!!on) + '"' + (dis ? ' aria-disabled="true"' : "") + "><span>" + label + "</span>" + (small ? "<small>" + small + "</small>" : "") + "</button>";
}
function chip(attr, label, on, x){ return '<button type="button" class="nq-ch" ' + attr + ' aria-pressed="' + (!!on) + '">' + esc(label) + (x ? ico("x") : "") + "</button>"; }
function head(i){ return '<h2 class="wz-h" id="nq-h" tabindex="-1">' + esc(T("nq.q" + i + ".h")) + '</h2><p class="wz-p">' + esc(T("nq.q" + i + ".p")) + "</p>"; }
function formLabel(f){ return N.formName(f); }
function valid(i){
  var a = S.a;
  if(i === 0) return !!a.form || !!S.ans[0];
  if(i === 2) return !!(a.allergene.length || a.unv.length || S.ans[2]);
  if(i === 3) return !!(a.neg.length || S.ans[3]);
  return true;
}

/* ---------- Fragen ---------- */
function q1(){
  var h = head(1);
  FORMS.forEach(function(f){ h += wzOpt('data-nq-form="' + f + '"', esc(formLabel(f)), esc(T("nq.form." + f + ".s")), S.a.form === f); });
  return h + wzOpt("data-nq-formwn", esc(T("nq.weiss_nicht")), esc(T("nq.q1.wn")), false);
}
function evidence(key, kern, ev){
  return '<div class="nq-ev" role="region"><p>' + esc(kern) + "</p><p><b>" + esc(T("nq.q2.ev")) + "</b><br>" + esc(ev) + "</p></div>";
}
function infoBtn(key, name){
  return '<button type="button" class="nq-i" data-nq-i="' + key + '" aria-expanded="' + (S.open === key) + '" aria-label="' + esc(T("nq.q2.info", {x: name})) + '">i</button>';
}
function q2(){
  var f = form(), list = N.concepts({form: f, alter: alter()}).filter(function(c){ return c.key !== "dge"; }), ks = S.a.konzepte;
  var h = head(2), std = ks.length === 0;
  h += '<div class="nq-k">' + wzOpt("data-nq-kstd", esc(T("nq.q2.std")), esc(T("nq.q2.std.s")), std) + infoBtn("dge", T("nq.k.dge")) + "</div>";
  if(S.open === "dge") h += evidence("dge", T("nq.k.dge.kern"), T("nq.k.dge.ev"));
  var restr = false;
  list.forEach(function(c){
    var on = has(ks, c.key), dis = c.vereinbar === "nein", sm = "";
    if(dis) sm = esc(T("nq.q2.unvereinbar", {form: formLabel(f)}));
    else if(c.vereinbar === "eingeschraenkt") sm = esc(T("nq.q2.eingeschraenkt", {form: formLabel(f)}));
    if(on && c.restriktiv) restr = true;
    h += '<div class="nq-k">' + wzOpt('data-nq-k="' + c.key + '"', esc(c.name), sm, on && !dis, dis) + infoBtn(c.key, c.name) + "</div>";
    if(S.open === c.key) h += evidence(c.key, c.kern, c.ev);
  });
  N.conflicts(f, ks).filter(function(x){ return x.art === "konzept"; }).slice(0, 3).forEach(function(x){
    h += '<p class="note nq-note">' + esc(T("nq.q2.widerspruch", {a: T("nq.k." + x.a), b: T("nq.k." + x.b)})) + "</p>";
  });
  if(restr) h += '<p class="note nq-note">' + esc(T("nq.hinweis.restriktiv")) + "</p>";
  return h;
}
function q3(){
  var a = S.a, none = a.allergene.length === 0 && a.unv.length === 0 && !!S.ans[2];
  var h = head(3) + '<div class="nq-chips">' + chip("data-nq-none3", T("nq.keine"), none) + "</div>";
  h += '<p class="nq-sub">' + esc(T("nq.q3.eu")) + '</p><div class="nq-chips">' + ALG.map(function(k){ return chip('data-nq-alg="' + k + '"', T("nq.alg." + k), has(a.allergene, k)); }).join("") + "</div>";
  h += '<p class="nq-sub">' + esc(T("nq.q3.unv")) + '</p><div class="nq-chips">' + UNV.map(function(k){ return chip('data-nq-unv="' + k + '"', T("nq.alg." + k), has(a.unv, k)); }).join("") + "</div>";
  return h;
}
function hitsHtml(){
  var q = S.q.trim(), h = "";
  S.hits = [];
  if(q.length < 1) return "";
  var chosen = S.a.neg.map(function(n){ return N.fold(n.name); });
  N.search(q, {limit: 6, eigene: S.eigene}).forEach(function(r){
    if(has(chosen, N.fold(r.name))) return;
    S.hits.push({name: r.name, id: r.id, kat: r.kat || ""});
  });
  S.hits.forEach(function(x, i){ h += '<button type="button" class="nq-hit" data-nq-hit="' + i + '"><span>' + esc(x.name) + "</span>" + (x.kat ? "<small>" + esc(x.kat) + "</small>" : "") + "</button>"; });
  var exact = S.hits.some(function(x){ return N.fold(x.name) === N.fold(q); });
  if(q.length >= 2 && !exact && !has(chosen, N.fold(q))) h += '<button type="button" class="nq-hit" data-nq-free>' + esc(T("nq.q4.frei", {x: q})) + "</button>";
  return h;
}
function q4(){
  var a = S.a, h = head(4);
  h += '<div class="nq-search"><input type="search" class="input" id="nq-q" data-nq-q value="' + esc(S.q) + '" placeholder="' + esc(T("nq.q4.such")) + '" aria-label="' + esc(T("nq.q4.such.label")) + '" autocomplete="off" enterkeyhint="done"></div>';
  h += '<div class="nq-hits" id="nq-hits">' + hitsHtml() + "</div>";
  if(a.neg.length){
    h += '<p class="nq-sub">' + esc(T("nq.q4.liste")) + '</p><div class="nq-chips">' + a.neg.map(function(n, i){
      return '<button type="button" class="nq-ch" data-nq-rm="' + i + '" aria-pressed="true" aria-label="' + esc(T("nq.q4.entfernen", {x: n.name})) + '">' + esc(n.name) + ico("x") + "</button>";
    }).join("") + "</div>";
  }
  if(S.ed) h += '<p class="note nq-note">' + esc(T("nq.q8.ed")) + "</p>";
  return h + wzOpt("data-nq-none4", esc(T("nq.q4.nichts")), "", a.neg.length === 0 && !!S.ans[3]);
}
function q5(){
  var a = S.a, h = head(5);
  h += '<p class="nq-sub">' + esc(T("nq.q5.mahl")) + '</p><div class="wz-grid g4">' + MAHL.map(function(n){
    return wzOpt('data-nq-mahl="' + n + '"', n === 5 ? "5+" : String(n), "", a.mahl === n);
  }).join("") + "</div>";
  h += '<p class="nq-sub">' + esc(T("nq.q5.fenster")) + "</p>" + wzOpt("data-nq-nofenster", esc(T("nq.q5.kein")), "", a.keinFenster);
  h += '<div class="nq-times"><div class="field"><label for="nq-von">' + esc(T("nq.q5.von")) + '</label><input type="time" class="input" id="nq-von" data-nq-t="0" value="' + esc(a.fenster ? a.fenster[0] : "") + '"></div>' +
    '<div class="field"><label for="nq-bis">' + esc(T("nq.q5.bis")) + '</label><input type="time" class="input" id="nq-bis" data-nq-t="1" value="' + esc(a.fenster ? a.fenster[1] : "") + '"></div></div>';
  if(S.winAuto) h += '<p class="note nq-note">' + esc(T("nq.q5.konzept")) + "</p>";
  return h;
}
function q6(){
  var a = S.a, h = head(6);
  h += '<p class="nq-sub">' + esc(T("nq.q6.kocht")) + '</p><div class="wz-grid g3">' + KOCHT.map(function(k){ return wzOpt('data-nq-kocht="' + k + '"', esc(T("nq.q6." + k)), "", a.kocht === k); }).join("") + "</div>";
  h += '<p class="nq-sub">' + esc(T("nq.q6.laeden")) + '</p><div class="nq-chips">' + LADEN.map(function(k){ return chip('data-nq-laden="' + k + '"', T("nq.laden." + k), has(a.laeden, k)); }).join("") + "</div>";
  h += '<p class="nq-sub">' + esc(T("nq.q6.budget")) + '</p><div class="nq-budget"><input type="text" inputmode="numeric" class="input" id="nq-budget" data-nq-budget value="' + esc(a.budget) + '" placeholder="' + esc(T("nq.q6.budget.ph")) + '" aria-label="' + esc(T("nq.q6.budget")) + '" maxlength="5" autocomplete="off"><span class="note">' + esc(T("nq.q6.euro")) + "</span></div>";
  return h;
}
function q7(){
  var a = S.a, h = head(7);
  h += ZIELE.map(function(k){ return wzOpt('data-nq-ziel="' + k + '"', esc(T("nq.q7." + k)), esc(T("nq.q7." + k + ".s")), a.ziel === k); }).join("");
  h += '<p class="nq-sub">' + esc(T("nq.q7.akt")) + "</p>" + AKT.map(function(k){ return wzOpt('data-nq-akt="' + k + '"', esc(T("nq.akt." + k)), esc(T("nq.akt." + k + ".s")), a.akt === k); }).join("");
  return h + '<p class="note nq-note">' + esc(T("nq.q7.training")) + " " + esc(T("nq.q7.akt.std")) + "</p>";
}

/* ---------- Vorschau (Frage 8) ---------- */
var HINT = {restriktiv: "nq.hinweis.restriktiv", optimix_erwachsene: "nq.hinweis.optimix", optimix: "nq.hinweis.optimix", basisch_evidenz: "nq.hinweis.basisch", widerspruch: "nq.hinweis.widerspruch",
  kcal_faktor_ignoriert: "nq.hinweis.kcal_faktor", fleisch_max_2x_woche: "nq.hinweis.flex", highprotein_vegan: "nq.hinweis.highprotein_vegan", profil_unvollstaendig: "nq.q8.unvoll"};
function fullCalc(){ return !!(S.calc && !S.calc.ed && S.calc.formel === "mifflin+pal" && typeof S.calc.kcal === "number"); }
function tagAvail(){ return !S.ed && fullCalc() && !!S.tagDoc; }
function defaultTagOn(){ return tagAvail() && !N.tagHasOwnTargets(S.tagDoc); }
function summaryLines(){
  var a = S.a, o = [];
  o.push(T("nq.pv.form", {x: formLabel(form())}));
  if(a.konzepte.length) o.push(T("nq.pv.konzepte", {x: a.konzepte.map(function(k){ return T("nq.k." + k); }).join(", ")}));
  if(a.allergene.length) o.push(T("nq.pv.allergene", {x: a.allergene.map(function(k){ return T("nq.alg." + k); }).join(", ")}));
  if(a.unv.length) o.push(T("nq.pv.unvertraeglichkeiten", {x: a.unv.map(function(k){ return T("nq.alg." + k); }).join(", ")}));
  if(a.neg.length) o.push(T("nq.pv.abneigungen", {x: a.neg.map(function(n){ return n.name; }).join(", ")}));
  if(a.mahl) o.push(T("nq.pv.mahlzeiten", {n: a.mahl}));
  var d = docOf();
  if(d.essensfenster) o.push(T("nq.pv.fenster", {von: d.essensfenster[0], bis: d.essensfenster[1]}));
  if(a.kocht) o.push(T("nq.pv.kocht", {x: T("nq.q6." + a.kocht)}));
  if(a.laeden.length) o.push(T("nq.pv.laeden", {x: a.laeden.map(function(k){ return T("nq.laden." + k); }).join(", ")}));
  if(a.budget !== "") o.push(T("nq.pv.budget", {n: a.budget}));
  if(a.ziel) o.push(T("nq.pv.ziel", {x: T("nq.q7." + a.ziel)}));
  if(a.akt) o.push(T("nq.pv.aktivitaet", {x: T("nq.akt." + a.akt)}));
  return o;
}
function q8(){
  var h = head(8), c = S.calc;
  if(S.ed){
    h = '<h2 class="wz-h" id="nq-h" tabindex="-1">' + esc(T("nq.q8.h")) + "</h2>" + '<p class="note nq-note">' + esc(T("nq.q8.ed")) + "</p>";
  } else if(!c){
    return h + '<p class="note nq-note" role="status">' + esc(T("nq.q8.rechnet")) + "</p>";
  } else {
    var rows = [];
    if(typeof c.kcal === "number") rows.push([T("nq.z.kcal"), fmt(c.kcal), "kcal"]);
    if(typeof c.protein_g === "number") rows.push([T("nq.z.protein"), fmt(c.protein_g), "g"]);
    if(typeof c.ballaststoffe_g === "number") rows.push([T("nq.z.ballast"), fmt(c.ballaststoffe_g), "g"]);
    if(typeof c.ges_fett_g === "number") rows.push([T("nq.z.gesfett"), fmt(c.ges_fett_g), "g"]);
    if(typeof c.kh_g === "number") rows.push([T("nq.z.kh"), fmt(c.kh_g), "g"]);
    h += '<div class="nq-z" id="nq-z">' + rows.map(function(r){ return "<div><span>" + esc(r[0]) + "</span><b>" + esc(r[1]) + " <small>" + esc(r[2]) + "</small></b></div>"; }).join("") + "</div>";
    var e = c.eingaben || {}, inp = [];
    if(typeof e.alter === "number") inp.push(T("nq.q8.in.alter", {n: e.alter}));
    if(typeof e.groesse_cm === "number") inp.push(T("nq.q8.in.cm", {n: fmt(e.groesse_cm)}));
    if(typeof e.gewicht_kg === "number") inp.push(T("nq.q8.in.kg", {n: fmt(Math.round(e.gewicht_kg * 10) / 10)}));
    if(inp.length && c.formel === "mifflin+pal") h += '<p class="note nq-note">' + esc(T("nq.q8.basis", {x: inp.join(", ")})) + "</p>";
    var seen = {}, notes = [];
    (c.hinweise || []).concat(N.rules(form(), S.a.konzepte).hinweise || []).forEach(function(id){ var k = HINT[id]; if(k && !seen[k]){ seen[k] = 1; notes.push(T(k)); } });
    (c.schranken || []).forEach(function(s){
      if(s.id === "protein_max_2_2") notes.push(T("nq.sch.protein", {n: fmt(s.wert)}));
      else if(s.id === "bmi_unter_18_5") notes.push(T("nq.sch.bmi"));
      else if(s.id === "max_defizit_500") notes.push(T("nq.sch.defizit"));
      else if(s.id === "min_grundumsatz_1_2" || s.id === "min_absolut") notes.push(T("nq.sch.minimum", {n: fmt(s.wert)}));
    });
    h += '<div class="nq-notes">' + notes.map(function(n){ return '<p class="note nq-note">' + esc(n) + "</p>"; }).join("") + "</div>";
    if(tagAvail()){
      var own = N.tagHasOwnTargets(S.tagDoc), kc = typeof S.tagDoc.ziel_kcal === "number" ? S.tagDoc.ziel_kcal : N.TAG_DEFAULTS.ziel_kcal;
      h += '<label class="nq-sw"><span>' + esc(T("nq.q8.tag")) + '</span><input type="checkbox" class="switch" id="nq-tag" data-nq-tag' + (S.tagOn ? " checked" : "") + "></label>";
      if(own) h += '<p class="note nq-note" id="nq-tagnote">' + esc(T("nq.q8.tag.eigen", {kcal: fmt(kc)})) + "</p>";
    } else h += '<p class="note nq-note">' + esc(T("nq.q8.tag.aus")) + "</p>";
  }
  h += '<p class="nq-sub">' + esc(T("nq.q8.angaben")) + '</p><ul class="nq-list">' + summaryLines().map(function(l){ return "<li>" + esc(l) + "</li>"; }).join("") + "</ul>";
  if(S.err) h += '<p class="nq-err" role="alert">' + esc(S.err) + "</p>";
  return h;
}

/* ---------- Rahmen ---------- */
function topHtml(){
  var st = S.step;
  return '<div class="wz-top"><button type="button" class="lback" data-nq-cancel aria-label="' + esc(T("nq.abbrechen.label")) + '">' + ico("x") + "<span>" + esc(T("nq.abbrechen")) + '</span></button><span class="wz-prog" role="status">' + esc(T("nq.frage", {i: st + 1, n: NQ})) + "</span></div>" +
    '<div class="wz-bar" role="progressbar" aria-label="' + esc(T("nq.balken")) + '" aria-valuemin="1" aria-valuemax="' + NQ + '" aria-valuenow="' + (st + 1) + '">' +
    "12345678".split("").map(function(x, i){ return '<i class="' + (i <= st ? "on" : "") + '"></i>'; }).join("") + "</div>";
}
function footHtml(){
  var st = S.step, h = '<div class="wz-foot"><div class="row2">';
  if(st < NQ - 1){
    h += '<button type="button" class="btn ghost" data-nq-back>' + esc(st === 0 ? T("nq.abbrechen") : T("nq.zurueck")) + "</button>";
    h += '<button type="button" class="btn ' + (st >= 1 ? "primary" : "ghost") + '" data-nq-next' + (valid(st) ? "" : " disabled") + ">" + esc(T("nq.weiter")) + "</button></div>";
    h += '<div class="nq-skip"><button type="button" data-nq-skip>' + esc(T("nq.keine_angabe")) + "</button></div>";
  } else {
    h += '<button type="button" class="btn ghost" data-nq-back>' + esc(T("nq.zurueck")) + "</button>";
    h += '<button type="button" class="btn primary" data-nq-ok' + (S.busy || (!S.calc && !S.ed) ? " disabled" : "") + ">" + esc(S.busy ? T("nq.q8.busy") : T("nq.q8.ok")) + "</button></div>";
  }
  return h + "</div>";
}
function savedHtml(){
  var onb = isOnb(), h = '<div class="nq-ok nq-in"><svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="29"/><path d="M19 33l9 9 17-19"/></svg><h2 class="wz-h" id="nq-h" tabindex="-1" style="margin:0">' + esc(T("nq.gespeichert")) + '</h2><p class="wz-p">' + esc(T("nq.gespeichert.p")) + "</p></div>";
  if(S.err) h += '<p class="nq-err" role="alert">' + esc(S.err) + "</p>";
  h += '<div class="wz-foot"><div class="row2">';
  if(onb) h += '<button type="button" class="btn primary" data-nq-rueck>' + esc(T("nq.rueck")) + '</button><button type="button" class="btn ghost" data-nq-fertig>' + esc(T("nq.fertig")) + "</button>";
  else h += '<button type="button" class="btn primary" data-nq-fertig>' + esc(T("nq.fertig")) + "</button>";
  return h + "</div></div>";
}
function render(anim){
  var v = $("view"); if(!v) return;
  if(!S.loaded){ v.innerHTML = ""; return; }
  if(S.saved){ v.innerHTML = '<div class="wz">' + savedHtml() + "</div>"; focusHead(); return; }
  var body = [q1, q2, q3, q4, q5, q6, q7, q8][S.step]();
  v.innerHTML = '<div class="wz">' + topHtml() + '<div class="' + (anim ? "nq-in" : "") + '">' + body + "</div>" + footHtml() + "</div>";
  if(anim) focusHead();
}
function focusHead(){ var h = $("nq-h"); if(h){ try{ h.focus({preventScroll: true}); }catch(e){} } }

/* ---------- Ablauf ---------- */
function go(i){
  S.step = Math.max(0, Math.min(NQ - 1, i)); S.open = null; S.q = ""; S.hits = []; S.err = null;
  if(S.step === 4) autoWindow();
  render(true); window.scrollTo(0, 0);
  if(S.step === NQ - 1) preview();
}
function next(){ if(valid(S.step)) go(S.step + 1); }
function skip(){
  var a = S.a;
  switch(S.step){
    case 0: a.form = null; break;
    case 1: a.konzepte = []; break;
    case 2: a.allergene = []; a.unv = []; break;
    case 3: a.neg = []; break;
    case 4: a.mahl = null; a.fenster = null; a.keinFenster = false; S.winTouched = true; S.winAuto = false; break;
    case 5: a.kocht = null; a.laeden = []; a.budget = ""; break;
    case 6: a.ziel = null; a.akt = null; break;
  }
  S.ans[S.step] = true; go(S.step + 1);
}
function leave(){
  if(isOnb()){ BL.nav.go("einrichtung"); return; }
  if(!BL.nav.back()) BL.nav.go("uebersicht");
}
function setForm(f){
  S.a.form = f; S.ans[0] = true;
  S.a.konzepte = S.a.konzepte.filter(function(k){ return N.compat(k, f) !== "nein"; });   /* unvereinbare Konzepte fallen weg */
}
async function preview(){
  var g = ++S.gen; S.calc = null; S.err = null;
  var c = null;
  if(!S.ed){ try{ c = await N.profil.compute(N.profil.normalize(docOf())); }catch(e){ c = null; } }
  if(g !== S.gen || S.step !== NQ - 1) return;
  S.calc = S.ed ? {ed: true} : (c || {formel: "standard", hinweise: ["profil_unvollstaendig"], schranken: []});
  if(!S.tagTouched) S.tagOn = defaultTagOn();
  render(false);
}
function addNeg(name, id){
  name = String(name || "").trim().slice(0, 60); if(!name) return;
  var res = null; try{ res = BL.guard && BL.guard.scan ? BL.guard.scan(name) : null; }catch(e){}
  S.q = "";
  if(res && res.ed){ S.ed = true; S.ans[3] = true; render(false); return; }   /* Hinweis statt Eintrag, spätere Vorschau ohne Zahlen */
  var fn = N.fold(name);
  if(S.a.neg.length < 60 && !S.a.neg.some(function(n){ return N.fold(n.name) === fn; })) S.a.neg.push(id ? {id: id, name: name} : {name: name});
  S.ans[3] = true;
  render(false);
  var inp = $("nq-q"); if(inp){ try{ inp.focus({preventScroll: true}); }catch(e){} }
}
async function apply(){
  if(S.busy || (!S.calc && !S.ed)) return;
  S.busy = true; S.err = null; render(false);
  var saved = null;
  try{
    var doc = docOf(), withTag = S.tagOn && tagAvail(), c = S.calc;
    doc.uebernommen_in_beispieltag = withTag;
    if(!S.ed){
      doc.ziele = {kcal: c.kcal, protein_g: c.protein_g, ballaststoffe_g: c.ballaststoffe_g, ges_fett_g: c.ges_fett_g, salz_g: c.salz_g, formel: c.formel};
      if(typeof c.kh_g === "number") doc.ziele.kh_g = c.kh_g;
    }
    saved = S.ed ? await N.profil.save(doc, {ziele: false}) : await N.profil.save(doc);
    if(withTag){
      try{
        var s = await store(), ref = s && s.doc("beispieltag/standard"), r = ref && await ref.get();
        if(!r || !r.exists) throw new Error("kein Beispieltag");
        await ref.update(N.toTagZiele(saved.ziele));
      }catch(e){
        console.error("Ernährungsprofil: Beispieltag", e);
        S.err = T("nq.err.tag");
        try{ await N.profil.save(Object.assign({}, saved, {uebernommen_in_beispieltag: false})); }catch(e2){}
      }
    }
    /* Einrichtung: den Schritt auch dann abhaken, wenn er schon auf „übersprungen“ stand (das Ereignis ändert nur offene Schritte) */
    if(isOnb() && BL.onboarding){ try{ if(await BL.onboarding.exists()) await BL.onboarding.setStep("ernaehrung", "erledigt"); }catch(e){ console.error("Einrichtung:", e); } }
    S.saved = saved;
  }catch(e){
    S.err = T("nq.err.speichern", {grund: String((e && e.message) || e)});
  }
  S.busy = false; render(true);
}

/* ---------- Ereignisse ---------- */
var V = $("view");
V.addEventListener("click", function(ev){
  var t, el = ev.target; if(!el || !el.closest) return;
  if(el.closest("[data-nq-cancel]")){ leave(); return; }
  if(S.saved){
    if(el.closest("[data-nq-rueck]")){ BL.nav.go("einrichtung"); return; }
    if(el.closest("[data-nq-fertig]")){ leave2(); return; }
    return;
  }
  if(el.closest("[data-nq-back]")){ if(S.step === 0) leave(); else go(S.step - 1); return; }
  if(el.closest("[data-nq-next]")){ next(); return; }
  if(el.closest("[data-nq-skip]")){ skip(); return; }
  if(el.closest("[data-nq-ok]")){ apply(); return; }
  if((t = el.closest("[data-nq-form]"))){ setForm(t.getAttribute("data-nq-form")); go(1); return; }
  if(el.closest("[data-nq-formwn]")){ setForm("omnivor"); go(1); return; }
  if((t = el.closest("[data-nq-i]"))){ var k = t.getAttribute("data-nq-i"); S.open = S.open === k ? null : k; render(false); return; }
  if(el.closest("[data-nq-kstd]")){ S.a.konzepte = []; S.ans[1] = true; render(false); return; }
  if((t = el.closest("[data-nq-k]"))){
    if(t.getAttribute("aria-disabled") === "true") return;
    toggle(S.a.konzepte, t.getAttribute("data-nq-k")); S.ans[1] = true; render(false); return;
  }
  if(el.closest("[data-nq-none3]")){ S.a.allergene = []; S.a.unv = []; S.ans[2] = true; render(false); return; }
  if((t = el.closest("[data-nq-alg]"))){ toggle(S.a.allergene, t.getAttribute("data-nq-alg")); S.ans[2] = true; render(false); return; }
  if((t = el.closest("[data-nq-unv]"))){ toggle(S.a.unv, t.getAttribute("data-nq-unv")); S.ans[2] = true; render(false); return; }
  if((t = el.closest("[data-nq-hit]"))){ var h = S.hits[+t.getAttribute("data-nq-hit")]; if(h) addNeg(h.name, h.id); return; }
  if(el.closest("[data-nq-free]")){ addNeg(S.q); return; }
  if((t = el.closest("[data-nq-rm]"))){ S.a.neg.splice(+t.getAttribute("data-nq-rm"), 1); S.ans[3] = true; render(false); return; }
  if(el.closest("[data-nq-none4]")){ S.a.neg = []; S.ans[3] = true; render(false); return; }
  if((t = el.closest("[data-nq-mahl]"))){ var n = +t.getAttribute("data-nq-mahl"); S.a.mahl = S.a.mahl === n ? null : n; render(false); return; }
  if(el.closest("[data-nq-nofenster]")){ S.a.keinFenster = !S.a.keinFenster; if(S.a.keinFenster){ S.a.fenster = null; S.winAuto = false; } S.winTouched = true; render(false); return; }
  if((t = el.closest("[data-nq-kocht]"))){ var kc = t.getAttribute("data-nq-kocht"); S.a.kocht = S.a.kocht === kc ? null : kc; render(false); return; }
  if((t = el.closest("[data-nq-laden]"))){ toggle(S.a.laeden, t.getAttribute("data-nq-laden")); render(false); return; }
  if((t = el.closest("[data-nq-ziel]"))){ var z = t.getAttribute("data-nq-ziel"); S.a.ziel = S.a.ziel === z ? null : z; render(false); return; }
  if((t = el.closest("[data-nq-akt]"))){ var ak = t.getAttribute("data-nq-akt"); S.a.akt = S.a.akt === ak ? null : ak; render(false); return; }
});
function leave2(){ if(!BL.nav.back()) BL.nav.go("uebersicht"); }
V.addEventListener("input", function(ev){
  var el = ev.target; if(!el || !el.getAttribute) return;
  if(el.hasAttribute("data-nq-q")){ S.q = el.value; var b = $("nq-hits"); if(b) b.innerHTML = hitsHtml(); return; }
  if(el.hasAttribute("data-nq-budget")){
    var d = el.value.replace(/[^\d]/g, "").slice(0, 5);
    if(d !== el.value) el.value = d;
    S.a.budget = d;
  }
});
V.addEventListener("change", function(ev){
  var el = ev.target; if(!el || !el.getAttribute) return;
  if(el.hasAttribute("data-nq-t")){
    var i = +el.getAttribute("data-nq-t"), f = S.a.fenster ? S.a.fenster.slice() : ["", ""];
    f[i] = el.value; S.a.fenster = f; S.a.keinFenster = false; S.winTouched = true; S.winAuto = false; render(false);
    return;
  }
  if(el.hasAttribute("data-nq-tag")){ S.tagOn = !!el.checked; S.tagTouched = true; }
});
V.addEventListener("keydown", function(ev){
  var el = ev.target; if(!el || !el.hasAttribute || ev.key !== "Enter") return;
  if(el.hasAttribute("data-nq-q")){
    ev.preventDefault();
    var q = S.q.trim(); if(!q) return;
    var hit = S.hits.filter(function(x){ return N.fold(x.name) === N.fold(q); })[0];
    addNeg(hit ? hit.name : q, hit ? hit.id : null);
  } else if(el.hasAttribute("data-nq-budget")){ ev.preventDefault(); next(); }
});

/* Zurück-Taste: eine Frage zurück; auf Frage 1 und nach dem Speichern verlässt BL.nav.back() den Bereich */
BL.on("back", function(ev){
  if(!ev || ev.handled || !visible() || S.saved || S.step === 0) return;
  go(S.step - 1); ev.handled = true;
});
BL.on("view", function(tok, opts){ if(tok === "ernaehrungsprofil") open(opts); });
["lang", "i18n:ready"].forEach(function(e){ BL.on(e, function(){ if(visible() && S.loaded) render(false); }); });
})();
