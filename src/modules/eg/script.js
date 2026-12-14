var PFX="";

/* EEG (Muse) (Token „eeg“): Sitzungen aus Mind-Monitor-CSV (Import mit Vorschau) oder von Hand, Liste, Verlaufslinie, Detail-Sheet.
   Collection eeg_sitzungen/<datum>T<HHMM>; es werden nur Zusammenfassungen gespeichert, keine Rohdaten.
   Bandleistungen sind Mittelwerte der App Mind Monitor (Bel, log10). Selbst erfasste Daten, keine ärztliche Bewertung; keine Normwerte.
   Schlafnächte (art "schlaf" mit Unterobjekt schlaf, Formular „Schlafnacht (Muse)“): Prüfung und Dokument kommen aus BL.eegNight (core/64-eeg.js), Vergleich mit Fitbit/Withings
   derselben Nacht im Detail-Sheet, Verlauf Tiefschlaf/Intensität. Die Muse-App hat keinen Export; die Werte stammen aus ihrer Zusammenfassung (Eingabe von Hand). */
(function(){
  "use strict";
  var $ = function(id){ return document.getElementById(id); };
  var T = function(k, p){ try{ return BL.t(k, p); }catch(e){ return k; } };
  var esc = function(s){ return BL.ui.esc(s); };
  function root(){ return BL.nav.root("eg"); }
  function p2(n){ return (n < 10 ? "0" : "") + n; }
  function ymd(d){ d = d || new Date(); return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()); }
  function hm(d){ d = d || new Date(); return p2(d.getHours()) + ":" + p2(d.getMinutes()); }
  function fdate(s){ try{ return BL.i18n.date(s, "short"); }catch(e){ return s; } }
  function num(x, d){ try{ return BL.i18n.num(x, {d: d == null ? 1 : d}); }catch(e){ return String(Math.round(x * 100) / 100); } }
  function isNum(x){ return typeof x === "number" && isFinite(x); }
  function r3(x){ return Math.round(x * 1000) / 1000; }

  var COLL = "eeg_sitzungen", MAX_BYTES = 50 * 1024 * 1024, GAP_MS = 10 * 60 * 1000, CHUNK = 2 * 1024 * 1024;
  var BANDS = ["delta", "theta", "alpha", "beta", "gamma"], SENS = ["tp9", "af7", "af8", "tp10"];
  var ARTEN = ["meditation", "neurofeedback", "schlaf", "sonstiges"], GERAETE = ["muse2", "muse_s", ""], POS = ["aufrecht", "links", "ruecken", "rechts", "bauch"];
  var S = {docs: [], db: null, nview: "tief"};

  /* ===================================================================
     Mind-Monitor-CSV: zeilenweiser Parser (Zustand, kein Vollständig-im-Speicher)
     =================================================================== */
  function makeParser(){
    var P = {delim: null, cols: null, error: "", sessions: [], cur: null, rows: 0};
    function splitLine(line){
      if(line.indexOf('"') < 0) return line.split(P.delim);
      var out = [], cur = "", q = false, i, c;
      for(i = 0; i < line.length; i++){
        c = line.charAt(i);
        if(c === '"'){ if(q && line.charAt(i + 1) === '"'){ cur += '"'; i++; } else q = !q; }
        else if(c === P.delim && !q){ out.push(cur); cur = ""; }
        else cur += c;
      }
      out.push(cur); return out;
    }
    function number(s){
      if(s == null) return NaN; s = String(s).trim(); if(s === "") return NaN;
      var v = Number(s); if(!isFinite(v) && s.indexOf(",") >= 0) v = Number(s.replace(",", "."));
      return isFinite(v) ? v : NaN;
    }
    function stamp(s){
      s = String(s || "").trim();
      var m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2}):(\d{2})(?:[.,](\d{1,3}))?/.exec(s), y, mo, d;
      if(m){ y = +m[1]; mo = +m[2]; d = +m[3]; }
      else{
        m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})[ T](\d{1,2}):(\d{2}):(\d{2})(?:[.,](\d{1,3}))?/.exec(s);
        if(!m) return NaN;
        d = +m[1]; mo = +m[2]; y = +m[3]; m = [m[0], y, mo, d, m[4], m[5], m[6], m[7]];
      }
      var ms = m[7] ? Math.round(+("0." + m[7]) * 1000) : 0;
      return new Date(y, mo - 1, d, +m[4], +m[5], +m[6], ms).getTime();
    }
    function header(line){
      var counts = {";": 0, ",": 0, "\t": 0}, ch;
      for(ch in counts) counts[ch] = line.split(ch).length - 1;
      P.delim = counts[";"] > counts[","] && counts[";"] >= counts["\t"] ? ";" : (counts["\t"] > counts[","] ? "\t" : ",");
      var names = splitLine(line).map(function(n){ return n.trim().replace(/^"|"$/g, "").toLowerCase(); });
      var idx = function(n){ return names.indexOf(n); };
      var c = {ts: idx("timestamp"), hb: idx("headbandon"), bands: {}, hsi: []}, any = false;
      BANDS.forEach(function(b){
        c.bands[b] = SENS.map(function(s){ return idx(b + "_" + s); }).filter(function(i){ return i >= 0; });
        if(c.bands[b].length) any = true;
      });
      SENS.forEach(function(s){ var i = idx("hsi_" + s); if(i >= 0) c.hsi.push(i); });
      if(c.ts < 0 || !any){ P.error = "format"; return; }
      P.cols = c;
    }
    function newSeg(t){ return {first: t, last: t, bandRows: 0, good: 0, sum: {}, n: {}}; }
    P.line = function(line){
      if(P.error) return;
      if(!line || !line.trim()) return;
      if(!P.cols){ header(line.charAt(0) === "﻿" ? line.slice(1) : line); return; }
      P.rows++;
      var f = splitLine(line), c = P.cols, t = stamp(f[c.ts]);
      if(!isFinite(t)) return;
      var s = P.cur;
      if(!s || t - s.last > GAP_MS){ if(s) P.sessions.push(s); s = P.cur = newSeg(t); }
      if(t < s.first) s.first = t; if(t > s.last) s.last = t;
      var means = {}, any = false;
      BANDS.forEach(function(b){
        var sum = 0, n = 0;
        c.bands[b].forEach(function(i){ var v = number(f[i]); if(isFinite(v)){ sum += v; n++; } });
        if(n){ means[b] = sum / n; any = true; }
      });
      if(!any) return;                                  /* Zeile ohne Bandwerte (RAW-, Marker-Zeile): zählt nur für die Dauer */
      s.bandRows++;
      var good = true, i;
      if(c.hb >= 0 && number(f[c.hb]) !== 1) good = false;
      for(i = 0; good && i < c.hsi.length; i++){ var h = number(f[c.hsi[i]]); if(!(h <= 2)) good = false; }
      if(!good) return;
      s.good++;
      BANDS.forEach(function(b){ if(b in means){ s.sum[b] = (s.sum[b] || 0) + means[b]; s.n[b] = (s.n[b] || 0) + 1; } });
    };
    P.finish = function(){
      if(P.cur){ P.sessions.push(P.cur); P.cur = null; }
      if(P.error) return {error: P.error, sessions: []};
      if(!P.cols) return {error: "format", sessions: []};
      var out = P.sessions.filter(function(s){ return s.bandRows > 0; }).map(function(s){
        var d = new Date(s.first), o = {
          t: s.first, datum: ymd(d), zeit: hm(d), dauer_min: Math.max(1, Math.round((s.last - s.first) / 60000)),
          zeilen: s.bandRows, gut: s.good, kontakt_pct: Math.round(s.good / s.bandRows * 100)
        };
        if(s.good){ o.baender = {}; BANDS.forEach(function(b){ if(s.n[b]) o.baender[b] = r3(s.sum[b] / s.n[b]); }); o.kennzahlen = kennzahlen(o.baender); }
        return o;
      });
      return {error: out.length ? "" : "leer", sessions: out};
    };
    return P;
  }
  /* Alpha/Theta und Beta/Alpha: Differenz der Bandmittel in Bel (= log10 des Leistungsverhältnisses) */
  function kennzahlen(b){
    var k = {};
    if(b && isNum(b.alpha) && isNum(b.theta)) k.alpha_theta = r3(b.alpha - b.theta);
    if(b && isNum(b.beta) && isNum(b.alpha)) k.beta_alpha = r3(b.beta - b.alpha);
    return Object.keys(k).length ? k : undefined;
  }
  function tick(){ return new Promise(function(r){ setTimeout(r, 0); }); }
  async function readLines(file, onLine, onProgress){
    var carry = "", parts, i;
    var feed = function(txt){ parts = (carry + txt).split(/\r\n|\n|\r/); carry = parts.pop(); for(i = 0; i < parts.length; i++) onLine(parts[i]); };
    if(file.blob){
      var size = file.blob.size, off = 0, dec = new TextDecoder("utf-8");
      while(off < size){
        var end = Math.min(size, off + CHUNK), buf = await file.blob.slice(off, end).arrayBuffer();
        feed(dec.decode(buf, {stream: end < size})); off = end;
        onProgress(size ? off / size : 1); await tick();
      }
    }else{
      var txt = String(file.text || ""), n = txt.length, o2 = 0;
      while(o2 < n){ feed(txt.slice(o2, o2 + CHUNK)); o2 += CHUNK; onProgress(Math.min(1, o2 / n)); await tick(); }
    }
    if(carry) onLine(carry);
  }

  /* ===================================================================
     Daten
     =================================================================== */
  async function load(){
    try{
      S.db = S.db || await BL.store("");
      S.docs = (await S.db.collection(COLL).get()).docs.map(function(x){ return Object.assign({id: x.id}, x.data()); })
        .sort(function(a, b){ return a.id < b.id ? 1 : -1; });
    }catch(e){ console.warn("EEG:", e); S.docs = []; }
  }
  function artL(a){ return ARTEN.indexOf(a) >= 0 ? T("eeg.art." + a) : (a || ""); }
  function gerL(g){ return g === "muse2" || g === "muse_s" ? T("eeg.geraet." + g) : ""; }
  function mins(d){ return T("eeg.min", {n: num(d, d % 1 ? 1 : 0)}); }
  function isNight(d){ return !!(BL.eegNight && BL.eegNight.isNight(d)); }
  function valueOf(d){
    if(isNight(d)) return T("eeg.n.wert", {tief: num(d.schlaf.tief, d.schlaf.tief % 1 ? 1 : 0)});
    if(d.muse && isNum(d.muse.ruhe_pct)) return T("eeg.wert.ruhe", {p: num(d.muse.ruhe_pct, 0)});
    if(d.kennzahlen && isNum(d.kennzahlen.alpha_theta)) return T("eeg.wert.at", {x: num(d.kennzahlen.alpha_theta, 2)});
    return "";
  }

  /* ===================================================================
     Liste und Verlauf
     =================================================================== */
  function chartSvg(pts, label){
    var W = 320, H = 100, L = 6, R = 6, Tp = 8, B = 18, vs = pts.map(function(p){ return p.v; });
    var lo = Math.min.apply(null, vs), hi = Math.max.apply(null, vs); if(lo === hi){ lo -= 1; hi += 1; }
    var pad = (hi - lo) * 0.1; lo -= pad; hi += pad;
    var n = pts.length, X = function(i){ return L + (W - L - R) * (n > 1 ? i / (n - 1) : 0.5); }, Y = function(v){ return Tp + (H - Tp - B) * (1 - (v - lo) / (hi - lo)); };
    var out = '<svg class="ee-ch" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(label) + '"><line class="ax" x1="' + L + '" y1="' + (H - B) + '" x2="' + (W - R) + '" y2="' + (H - B) + '"/>';
    out += '<polyline class="l1" points="' + pts.map(function(p, i){ return X(i).toFixed(1) + "," + Y(p.v).toFixed(1); }).join(" ") + '"/>';
    pts.forEach(function(p, i){ out += '<circle class="p1" cx="' + X(i).toFixed(1) + '" cy="' + Y(p.v).toFixed(1) + '" r="2.6"/>'; });
    out += '<text x="' + L + '" y="' + (H - 4) + '">' + esc(fdate(pts[0].d)) + '</text><text x="' + (W - R) + '" y="' + (H - 4) + '" text-anchor="end">' + esc(fdate(pts[n - 1].d)) + "</text></svg>";
    return out;
  }
  function renderNightChart(){
    var card = $("eeNightCard"), nights = S.docs.filter(isNight).sort(function(a, b){ return a.schlaf.aufwachtag < b.schlaf.aufwachtag ? -1 : (a.schlaf.aufwachtag > b.schlaf.aufwachtag ? 1 : (a.id < b.id ? -1 : 1)); }).slice(-30);
    var tief = nights.map(function(d){ return {d: d.schlaf.aufwachtag, v: d.schlaf.tief}; });
    var ints = nights.filter(function(d){ return isNum(d.schlaf.intensitaet); }).map(function(d){ return {d: d.schlaf.aufwachtag, v: d.schlaf.intensitaet}; });
    if(tief.length < 2){ card.hidden = true; card.innerHTML = ""; return; }
    if(S.nview === "int" && ints.length < 2) S.nview = "tief";
    var showInt = S.nview === "int", pts = showInt ? ints : tief;
    var title = T(showInt ? "eeg.chart.intens" : "eeg.chart.tief", {n: pts.length});
    var tabs = ints.length >= 2 ? '<div class="seg full ee-seg" role="group" aria-label="' + esc(T("eeg.chart.ansicht")) + '"><button type="button" data-nv="tief" aria-pressed="' + (showInt ? "false" : "true") + '">' + esc(T("eeg.chart.tab.tief")) +
      '</button><button type="button" data-nv="int" aria-pressed="' + (showInt ? "true" : "false") + '">' + esc(T("eeg.chart.tab.intens")) + "</button></div>" : "";
    card.hidden = false;
    card.innerHTML = "<h3>" + esc(title) + "</h3>" + tabs + chartSvg(pts, title);
  }
  function renderChart(){
    var card = $("eeChartCard"), asc = S.docs.filter(function(d){ return !isNight(d); }).sort(function(a, b){ return a.id < b.id ? -1 : 1; }).slice(-30);
    var ruhe = asc.filter(function(d){ return d.muse && isNum(d.muse.ruhe_pct); }).map(function(d){ return {d: d.datum, v: d.muse.ruhe_pct}; });
    var at = asc.filter(function(d){ return d.kennzahlen && isNum(d.kennzahlen.alpha_theta); }).map(function(d){ return {d: d.datum, v: d.kennzahlen.alpha_theta}; });
    var pts = ruhe.length >= 2 ? ruhe : (at.length >= 2 ? at : null);
    if(!asc.length){ card.hidden = true; card.innerHTML = ""; return; }
    card.hidden = false;
    if(!pts){ card.innerHTML = '<p class="ee-sub" data-ee="wenig">' + esc(T("eeg.chart.wenig")) + "</p>"; return; }
    var title = T(pts === ruhe ? "eeg.chart.ruhe" : "eeg.chart.at", {n: pts.length});
    card.innerHTML = '<h3>' + esc(title) + "</h3>" + chartSvg(pts, title);
  }
  function render(){
    var list = $("eeList"), empty = $("eeEmpty");
    $("eeHint").textContent = T("eeg.hinweis");
    renderChart(); renderNightChart();
    $("eeListT").hidden = !S.docs.length; $("eeListT").textContent = T("eeg.liste");
    if(!S.docs.length){
      list.innerHTML = ""; empty.hidden = false;
      empty.innerHTML = '<p>' + esc(T("eeg.leer")) + '</p><button type="button" class="btn primary" id="eeEmptyBtn">' + esc(T("eeg.leer.btn")) + "</button>";
      return;
    }
    empty.hidden = true; empty.innerHTML = "";
    list.innerHTML = S.docs.slice(0, 200).map(function(d){
      var sub = [artL(d.art), mins(d.dauer_min)], head = fdate(d.datum) + " " + (d.zeit || "");
      if(isNight(d)){
        var n = d.schlaf, tf = num(n.tief, n.tief % 1 ? 1 : 0);
        sub = [isNum(n.score) ? T("eeg.n.sub", {tief: tf, score: num(n.score, n.score % 1 ? 1 : 0)}) : T("eeg.n.sub.ohne", {tief: tf})]; head = fdate(n.aufwachtag);
      }
      if(gerL(d.geraet) && !isNight(d)) sub.push(gerL(d.geraet));
      return '<button type="button" class="row" data-id="' + esc(d.id) + '"><span class="row-ic">' + BL.ui.icon("longevity") + '</span><span class="row-t"><b>' + esc(head) +
        "</b><small>" + esc(sub.join(" · ")) + '</small></span><span class="row-v">' + esc(valueOf(d)) + '</span><i class="chev" aria-hidden="true"></i></button>';
    }).join("");
  }
  async function refresh(){ await load(); render(); }

  /* ===================================================================
     Detail
     =================================================================== */
  function kv(rows){ return '<dl class="ee-kv">' + rows.map(function(r){ return "<div><dt>" + esc(r[0]) + "</dt><dd>" + esc(r[1]) + "</dd></div>"; }).join("") + "</dl>"; }
  function hmm(ms){ var d = new Date(ms); return p2(d.getHours()) + ":" + p2(d.getMinutes()); }
  function m1(x){ return isNum(x) ? num(x, x % 1 ? 1 : 0) : "–"; }
  function qL(q){ return T("eeg.q." + (q === "mindmonitor" ? "mindmonitor" : (q === "coach" ? "coach" : "manuell"))); }
  /* Detail einer Schlafnacht: Nacht, Muse-Werte, Vergleich mit Fitbit/Withings (Differenz = Gerät minus Muse, Faktor = (Muse + C) / (Gerät + C)) */
  function nightHtml(d, cmp){
    var n = d.schlaf, NJ = BL.eegNight, C = (cmp && cmp.c) || NJ.K.C, html = '<div class="ee-form" data-ee="detail" data-ee-nacht="1">';
    var base = [[T("eeg.n.aufwachtag"), fdate(n.aufwachtag)], [T("eeg.n.zeitraum"), hmm(n.start) + "–" + hmm(n.ende)], [T("eeg.n.bett"), NJ.fmtHM(n.bett_min)], [T("eeg.n.schlaf"), NJ.fmtHM(n.schlaf_min)]];
    if(gerL(d.geraet)) base.push([T("eeg.f.geraet"), gerL(d.geraet)]);
    base.push([T("eeg.d.quelle"), qL(d.quelle)]);
    html += kv(base) + '<h3 class="ee-h">' + esc(T("eeg.n.phasen")) + "</h3>" + kv([[T("eeg.n.wach"), mins(n.wach)], [T("eeg.n.rem"), mins(n.rem)], [T("eeg.n.leicht"), mins(n.leicht)], [T("eeg.n.tief"), mins(n.tief)]]);
    var mv = [];
    if(isNum(n.hilfe_min)) mv.push([T("eeg.n.hilfe"), mins(n.hilfe_min)]);
    if(isNum(n.score)) mv.push([T("eeg.n.score"), num(n.score, n.score % 1 ? 1 : 0)]);
    if(isNum(n.intensitaet)) mv.push([T("eeg.n.intensitaet"), num(n.intensitaet, n.intensitaet % 1 ? 1 : 0)]);
    if(isNum(n.stille_pct)) mv.push([T("eeg.n.stille"), num(n.stille_pct, n.stille_pct % 1 ? 1 : 0) + " %"]);
    if(isNum(n.hf_mittel)) mv.push([T("eeg.n.hf_mittel"), num(n.hf_mittel, n.hf_mittel % 1 ? 1 : 0)]);
    if(isNum(n.hf_min)) mv.push([T("eeg.n.hf_min"), num(n.hf_min, n.hf_min % 1 ? 1 : 0)]);
    if(mv.length) html += '<h3 class="ee-h">' + esc(T("eeg.n.d.muse")) + "</h3>" + kv(mv);
    if(n.position){
      var pv = POS.filter(function(k){ return isNum(n.position[k]); }).map(function(k){ return [T("eeg.n.pos_" + k), mins(n.position[k])]; });
      if(pv.length) html += '<h3 class="ee-h">' + esc(T("eeg.n.pos")) + "</h3>" + kv(pv);
    }
    /* Vergleich */
    html += '<h3 class="ee-h">' + esc(T("eeg.n.v.titel")) + '</h3><div data-ee="vergleich">';
    if(!cmp || (!cmp.fitbit && !cmp.withings)) html += '<p class="ee-sub" data-ee="v-keine">' + esc(T("eeg.n.v.keine")) + "</p>";
    else{
      var cols = [["muse", T("eeg.n.v.muse"), {tief: n.tief, rem: n.rem, leicht: n.leicht, wach: n.wach, schlaf: n.schlaf_min, bett: n.bett_min}]];
      if(cmp.fitbit) cols.push(["fitbit", T("eeg.n.v.fitbit"), cmp.fitbit]);
      if(cmp.withings) cols.push(["withings", T("eeg.n.v.withings"), cmp.withings]);
      var rows = [["tief", "eeg.n.tief"], ["rem", "eeg.n.rem"], ["leicht", "eeg.n.leicht"], ["wach", "eeg.n.wach"], ["schlaf", "eeg.n.schlaf"], ["bett", "eeg.n.v.im_bett"]];
      html += '<div class="ee-tabwrap"><table class="ee-tab"><thead><tr><th scope="col"><span class="vh">' + esc(T("eeg.n.v.minuten")) + "</span></th>" + cols.map(function(c){ return '<th scope="col">' + esc(c[1]) + "</th>"; }).join("") + "</tr></thead><tbody>" +
        rows.map(function(r){ return '<tr data-r="' + r[0] + '"><th scope="row">' + esc(T(r[1])) + "</th>" + cols.map(function(c){ return '<td data-c="' + c[0] + '">' + esc(m1(c[2][r[0]])) + "</td>"; }).join("") + "</tr>"; }).join("") + "</tbody></table></div>";
      var dl = [];
      cols.slice(1).forEach(function(c){
        var g = c[2]; if(!isNum(g.tief)) return;
        var diff = Math.round((g.tief - n.tief) * 10) / 10, f = (n.tief + C) / (g.tief + C);
        dl.push([c[1], T("eeg.n.v.diff.zeile", {diff: (diff > 0 ? "+" : "") + num(diff, diff % 1 ? 1 : 0), faktor: num(f, 2)})]);
      });
      if(dl.length) html += '<p class="ee-sub">' + esc(T("eeg.n.v.diff")) + "</p>" + kv(dl) + '<p class="ee-sub">' + esc(T("eeg.n.v.faktor.info", {c: C})) + "</p>";
      if(cmp.kal){
        var kl = [];
        ["fitbit", "withings"].forEach(function(k){ var r = cmp.kal[k]; if(r) kl.push([T("eeg.n.v." + k), r.ein ? T("eeg.n.v.ein") : T("eeg.n.v.aus." + r.grund)]); });
        if(kl.length) html += '<h3 class="ee-h">' + esc(T("eeg.n.v.kal")) + "</h3>" + kv(kl).replace("<dl ", '<dl data-ee="kal" ') + '<p class="ee-sub">' + esc(T("eeg.n.v.kal.info")) + "</p>";
      }
    }
    html += '<p class="ee-sub">' + esc(T("eeg.n.v.ref")) + "</p></div>";
    return html;
  }
  async function openDetail(id){
    var d = S.docs.filter(function(x){ return x.id === id; })[0]; if(!d) return;
    var night = isNight(d), cmp = null;
    if(night){ try{ cmp = await BL.eegNight.compare(id, d, S.db); }catch(e){ console.warn("EEG-Vergleich:", e); } }
    var html = '<div class="ee-form" data-ee="detail">', g = [];
    var base = [[T("eeg.f.art"), artL(d.art)], [T("eeg.f.dauer"), mins(d.dauer_min)], [T("eeg.d.quelle"), T("eeg.q." + (d.quelle === "mindmonitor" ? "mindmonitor" : "manuell"))]];
    if(gerL(d.geraet)) base.push([T("eeg.f.geraet"), gerL(d.geraet)]);
    if(isNum(d.kontakt_pct)) base.push([T("eeg.d.kontakt"), num(d.kontakt_pct, 0) + " %"]);
    if(night) html = nightHtml(d, cmp);
    else html += kv(base);
    if(!night && d.muse){
      var m = d.muse; if(isNum(m.ruhe_pct)) g.push([T("eeg.f.ruhe"), num(m.ruhe_pct, 0)]); if(isNum(m.neutral_pct)) g.push([T("eeg.f.neutral"), num(m.neutral_pct, 0)]);
      if(isNum(m.aktiv_pct)) g.push([T("eeg.f.aktiv"), num(m.aktiv_pct, 0)]); if(isNum(m.erholungen)) g.push([T("eeg.f.erh"), num(m.erholungen, 0)]); if(isNum(m.voegel)) g.push([T("eeg.f.voegel"), num(m.voegel, 0)]);
      if(g.length) html += '<h3 class="ee-h">' + esc(T("eeg.d.muse")) + "</h3>" + kv(g);
    }
    if(!night && d.baender){
      var b = BANDS.filter(function(k){ return isNum(d.baender[k]); }).map(function(k){ return [k.charAt(0).toUpperCase() + k.slice(1), num(d.baender[k], 3)]; });
      if(b.length) html += '<h3 class="ee-h">' + esc(T("eeg.d.baender")) + "</h3>" + kv(b);
      var k = d.kennzahlen || {}, kr = [];
      if(isNum(k.alpha_theta)) kr.push([T("eeg.d.at"), num(k.alpha_theta, 3)]); if(isNum(k.beta_alpha)) kr.push([T("eeg.d.ba"), num(k.beta_alpha, 3)]);
      if(kr.length) html += kv(kr) + '<p class="ee-sub">' + esc(T("eeg.d.kz.info")) + "</p>";
    }
    if(d.notiz) html += '<h3 class="ee-h">' + esc(T("eeg.f.notiz")) + '</h3><p class="ee-sub" data-ee="notiz">' + esc(d.notiz) + "</p>";
    html += '<p class="note">' + esc(T(night ? "eeg.n.hinweis" : "eeg.hinweis")) + '</p><div id="eeDelBox"><button type="button" class="btn danger wide" id="eeDel">' + esc(T("eeg.del")) + "</button></div></div>";
    BL.ui.sheet(root(), {title: night ? T("eeg.n.titel") + " · " + fdate(d.schlaf.aufwachtag) : fdate(d.datum) + " " + (d.zeit || ""), html: html, bind: function(body, h){
      var box = body.querySelector("#eeDelBox");
      box.addEventListener("click", async function(e){
        var bt = e.target.closest && e.target.closest("button"); if(!bt) return;
        if(bt.id === "eeDel"){
          box.innerHTML = '<div class="ee-del"><p>' + esc(T(night ? "eeg.n.del.frage" : "eeg.del.frage")) + '</p><button type="button" class="btn danger wide" id="eeDelYes">' + esc(T("eeg.del.ja")) + '</button><button type="button" class="btn ghost wide" id="eeDelNo">' + esc(T("eeg.del.nein")) + "</button></div>";
        }else if(bt.id === "eeDelNo"){
          box.innerHTML = '<button type="button" class="btn danger wide" id="eeDel">' + esc(T("eeg.del")) + "</button>";
        }else if(bt.id === "eeDelYes"){
          try{ await S.db.collection(COLL).doc(id).delete(); }catch(x){ BL.ui.toast(T("eeg.err.speichern"), {kind: "bad"}); return; }
          h.close(); await refresh(); changed(); BL.ui.toast(T(night ? "eeg.n.del.done" : "eeg.del.done"), {kind: "ok"});
        }
      });
    }});
  }
  function changed(){ try{ BL.emit("eeg", {}); }catch(e){} }

  /* ===================================================================
     Formularhilfen
     =================================================================== */
  function fld(id, label, o){
    o = o || {};
    return '<div class="field"><label for="' + id + '">' + esc(label) + '</label><input id="' + id + '" class="input" type="' + (o.type || "number") + '"' +
      (o.type === "number" || !o.type ? (o.neg ? "" : ' inputmode="' + (o.step ? "decimal" : "numeric") + '"') + ' step="' + (o.step || "1") + '"' : "") + (o.min != null ? ' min="' + o.min + '"' : "") + (o.max != null ? ' max="' + o.max + '"' : "") +
      (o.val != null ? ' value="' + esc(o.val) + '"' : "") + "></div>";
  }
  function sel(id, label, opts, val){
    return '<div class="field"><label for="' + id + '">' + esc(label) + '</label><select id="' + id + '" class="input">' + opts.map(function(o){
      return '<option value="' + esc(o[0]) + '"' + (o[0] === val ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join("") + "</select></div>";
  }
  function artOpts(){ return ARTEN.map(function(a){ return [a, T("eeg.art." + a)]; }); }
  function gerOpts(){ return [["", T("eeg.geraet.unbekannt")], ["muse2", T("eeg.geraet.muse2")], ["muse_s", T("eeg.geraet.muse_s")]]; }

  /* ===================================================================
     Schlafnacht (Muse): Formular nach der Zusammenfassung der Muse-App
     =================================================================== */
  function tfld(id, label, val){
    return '<div class="field"><label for="' + id + '">' + esc(label) + '</label><input id="' + id + '" class="input" type="text" inputmode="decimal" autocomplete="off"' + (val != null ? ' value="' + esc(val) + '"' : "") + "></div>";
  }
  function lastGer(){ try{ var g = localStorage.getItem("bl.eeg.geraet"); if(g === "muse2" || g === "muse_s" || g === "") return g; }catch(e){} return "muse_s"; }
  function openNight(){
    var now = new Date(), NJ = BL.eegNight;
    var html = '<div class="ee-form" data-ee="nacht">' +
      '<p class="ee-sub">' + esc(T("eeg.n.info")) + "</p>" +
      fld("eeNTag", T("eeg.n.aufwachtag"), {type: "date", val: ymd(now), max: ymd(now)}) +
      '<div class="ee-2">' + fld("eeNStart", T("eeg.n.start"), {type: "time", val: "23:00"}) + fld("eeNEnde", T("eeg.n.ende"), {type: "time", val: "07:00"}) + "</div>" +
      '<p class="ee-vor" id="eeNBett" aria-live="polite"></p>' +
      '<fieldset><legend>' + esc(T("eeg.n.phasen")) + '</legend><div class="ee-2">' + tfld("eeNWach", T("eeg.n.wach")) + tfld("eeNRem", T("eeg.n.rem")) + tfld("eeNLeicht", T("eeg.n.leicht")) + tfld("eeNTief", T("eeg.n.tief")) + "</div>" +
      '<p class="ee-sub">' + esc(T("eeg.n.phasen.info")) + '</p><p class="ee-vor" id="eeNSchlaf" aria-live="polite"></p></fieldset>' +
      '<div class="msg warn" id="eeNHint" role="status" hidden></div>' +
      "<details id=\"eeNMehr\"><summary>" + esc(T("eeg.n.mehr")) + '</summary><div class="ee-2">' + tfld("eeNHilfe", T("eeg.n.hilfe")) + tfld("eeNScore", T("eeg.n.score")) + tfld("eeNInt", T("eeg.n.intensitaet")) + tfld("eeNStille", T("eeg.n.stille")) +
      tfld("eeNHfM", T("eeg.n.hf_mittel")) + tfld("eeNHfMin", T("eeg.n.hf_min")) + '</div><h3 class="ee-h">' + esc(T("eeg.n.pos")) + '</h3><div class="ee-2">' +
      POS.map(function(k){ return tfld("eeNPos_" + k, T("eeg.n.pos_" + k)); }).join("") + "</div></details>" +
      sel("eeNGer", T("eeg.f.geraet"), gerOpts(), lastGer()) +
      '<div class="field"><label for="eeNNote">' + esc(T("eeg.f.notiz")) + '</label><textarea id="eeNNote" class="input" rows="2" maxlength="500"></textarea></div>' +
      '<p class="note">' + esc(T("eeg.n.hinweis")) + '</p><div class="msg warn" id="eeNMsg" role="alert" hidden></div>' +
      '<button class="btn primary wide" type="button" id="eeNSave">' + esc(T("eeg.speichern")) + "</button></div>";
    BL.ui.sheet(root(), {title: T("eeg.n.titel"), html: html, bind: function(body, h){
      var q = function(id){ return body.querySelector("#" + id); }, v = function(id){ return q(id).value; };
      var msg = function(t){ var m = q("eeNMsg"); m.textContent = t || ""; m.hidden = !t; };
      function input(){
        return {tag: v("eeNTag"), start: v("eeNStart"), ende: v("eeNEnde"), wach: v("eeNWach"), rem: v("eeNRem"), leicht: v("eeNLeicht"), tief: v("eeNTief"), hilfe: v("eeNHilfe"), score: v("eeNScore"), intensitaet: v("eeNInt"),
          stille: v("eeNStille"), hf_mittel: v("eeNHfM"), hf_min: v("eeNHfMin"), geraet: v("eeNGer"), notiz: v("eeNNote"),
          pos: POS.reduce(function(o, k){ o[k] = v("eeNPos_" + k); return o; }, {})};
      }
      /* Vorschau: Zeit im Bett, Schlaf (REM + Leicht + Tief), Hinweis bei Abweichung */
      function preview(){
        var i = input(), z = NJ.zeiten(i.tag, i.start, i.ende);
        q("eeNBett").textContent = z && z.bett > 0 ? T("eeg.n.bett") + ": " + NJ.fmtHM(z.bett) : "";
        var r = NJ.dez(i.rem), l = NJ.dez(i.leicht), t = NJ.dez(i.tief), w = NJ.dez(i.wach), ok = [r, l, t].every(function(x){ return x != null && isFinite(x); });
        var sum = ok ? Math.round((r + l + t) * 10) / 10 : null;
        q("eeNSchlaf").textContent = ok ? T("eeg.n.schlaf") + ": " + NJ.fmtHM(sum) : "";
        var hint = q("eeNHint"), show = false;
        if(ok && z && z.bett > 0 && w != null && isFinite(w) && Math.abs(z.bett - (w + sum)) > NJ.K.ABW_MIN){ show = true; hint.textContent = T("eeg.n.hinweis.abw", {summe: NJ.fmtHM(w + sum), bett: NJ.fmtHM(z.bett)}); }
        hint.hidden = !show;
      }
      body.addEventListener("input", preview); body.addEventListener("change", preview); preview();
      q("eeNSave").addEventListener("click", async function(){
        msg("");
        var r = NJ.build(input());
        if(!r.ok){
          var keys = {tag: "eeg.n.err.tag", zeiten: "eeg.n.err.zeiten", zukunft: "eeg.err.zukunft", bett: "eeg.n.err.bett", phasen: "eeg.n.err.phasen", summe: "eeg.n.err.summe"};
          if(r.err === "bereich"){ q("eeNMehr").open = true; return msg(T("eeg.n.err.bereich", {f: T(r.f), min: r.min, max: r.max})); }
          return msg(T(keys[r.err] || "eeg.err.speichern"));
        }
        try{
          if(!S.db) S.db = await BL.store("");
          var ex = await S.db.collection(COLL).doc(r.id).get();
          if(ex.exists) return msg(T("eeg.err.belegt"));
          await S.db.collection(COLL).doc(r.id).set(r.doc);
        }catch(e){ return msg(T("eeg.err.speichern")); }
        try{ localStorage.setItem("bl.eeg.geraet", r.doc.geraet); }catch(e){}
        h.close(); await refresh(); changed(); BL.ui.toast(T("eeg.n.gespeichert"), {kind: "ok"});
      });
    }});
  }

  /* ===================================================================
     Manuelle Sitzung
     =================================================================== */
  function openManual(){
    var now = new Date();
    var html = '<div class="ee-form" data-ee="manuell">' +
      '<div class="ee-2">' + fld("eeD", T("eeg.f.datum"), {type: "date", val: ymd(now), max: ymd(now)}) + fld("eeZ", T("eeg.f.zeit"), {type: "time", val: hm(now)}) + "</div>" +
      '<div class="ee-2">' + fld("eeDur", T("eeg.f.dauer"), {min: 1, max: 1440, step: "any"}) + sel("eeArt", T("eeg.f.art"), artOpts(), "meditation") + "</div>" +
      sel("eeGer", T("eeg.f.geraet"), gerOpts(), "") +
      '<fieldset><legend>' + esc(T("eeg.f.muse")) + '</legend><div class="ee-2">' + fld("eeRuhe", T("eeg.f.ruhe"), {min: 0, max: 100, step: "any"}) + fld("eeNeu", T("eeg.f.neutral"), {min: 0, max: 100, step: "any"}) +
      fld("eeAkt", T("eeg.f.aktiv"), {min: 0, max: 100, step: "any"}) + fld("eeErh", T("eeg.f.erh"), {min: 0, max: 999}) + fld("eeVoe", T("eeg.f.voegel"), {min: 0, max: 999}) + "</div></fieldset>" +
      "<details><summary>" + esc(T("eeg.f.baender")) + '</summary><div class="ee-2">' + BANDS.map(function(b){ return fld("eeB_" + b, b.charAt(0).toUpperCase() + b.slice(1), {step: "any", neg: true}); }).join("") + "</div></details>" +
      '<div class="field"><label for="eeNote">' + esc(T("eeg.f.notiz")) + '</label><textarea id="eeNote" class="input" rows="2" maxlength="500"></textarea></div>' +
      '<p class="note">' + esc(T("eeg.hinweis")) + '</p><div class="msg warn" id="eeMsg" role="alert" hidden></div>' +
      '<button class="btn primary wide" type="button" id="eeSave">' + esc(T("eeg.speichern")) + "</button></div>";
    BL.ui.sheet(root(), {title: T("eeg.menu.manuell"), html: html, bind: function(body, h){
      var q = function(id){ return body.querySelector("#" + id); };
      var msg = function(t){ var m = q("eeMsg"); m.textContent = t || ""; m.hidden = !t; };
      q("eeSave").addEventListener("click", async function(){
        msg("");
        var datum = q("eeD").value, zeit = q("eeZ").value;
        if(!/^\d{4}-\d{2}-\d{2}$/.test(datum) || !/^\d{2}:\d{2}$/.test(zeit)) return msg(T("eeg.err.datum"));
        var dp = datum.split("-").map(Number), tp = zeit.split(":").map(Number), t = new Date(dp[0], dp[1] - 1, dp[2], tp[0], tp[1], 0).getTime();
        if(!isFinite(t)) return msg(T("eeg.err.datum"));
        if(t > Date.now() + 60000) return msg(T("eeg.err.zukunft"));
        var dur = Number(q("eeDur").value);
        if(q("eeDur").value === "" || !(dur >= 1 && dur <= 1440)) return msg(T("eeg.err.dauer"));
        dur = Math.round(dur * 10) / 10;
        var muse = {}, bad = "";
        [["eeRuhe", "ruhe_pct", "eeg.f.ruhe"], ["eeNeu", "neutral_pct", "eeg.f.neutral"], ["eeAkt", "aktiv_pct", "eeg.f.aktiv"]].forEach(function(f){
          var v = q(f[0]).value; if(v === "" || bad) return;
          var n = Number(v); if(!(n >= 0 && n <= 100)) bad = T("eeg.err.pct", {f: T(f[2])}); else muse[f[1]] = Math.round(n * 10) / 10;
        });
        [["eeErh", "erholungen", "eeg.f.erh"], ["eeVoe", "voegel", "eeg.f.voegel"]].forEach(function(f){
          var v = q(f[0]).value; if(v === "" || bad) return;
          var n = Number(v); if(!(Number.isInteger(n) && n >= 0 && n <= 999)) bad = T("eeg.err.zahl", {f: T(f[2])}); else muse[f[1]] = n;
        });
        var bnd = {};
        BANDS.forEach(function(b){
          var v = q("eeB_" + b).value; if(v === "" || bad) return;
          var n = Number(v); if(!(n >= -10 && n <= 10)) bad = T("eeg.err.band", {f: b.charAt(0).toUpperCase() + b.slice(1)}); else bnd[b] = r3(n);
        });
        if(bad) return msg(bad);
        var id = datum + "T" + zeit.replace(":", "");
        var doc = {datum: datum, zeit: zeit, t: t, dauer_min: dur, art: q("eeArt").value, quelle: "manuell", geraet: q("eeGer").value};
        if(Object.keys(muse).length) doc.muse = muse;
        if(Object.keys(bnd).length){ doc.baender = bnd; var kz = kennzahlen(bnd); if(kz) doc.kennzahlen = kz; }
        var note = q("eeNote").value.trim(); if(note) doc.notiz = note.slice(0, 500);
        try{
          if(!S.db) S.db = await BL.store("");
          var ex = await S.db.collection(COLL).doc(id).get();
          if(ex.exists) return msg(T("eeg.err.belegt"));
          await S.db.collection(COLL).doc(id).set(doc);
        }catch(e){ return msg(T("eeg.err.speichern")); }
        h.close(); await refresh(); changed(); BL.ui.toast(T("eeg.gespeichert"), {kind: "ok"});
      });
    }});
  }

  /* ===================================================================
     CSV-Import: Datei wählen, zeilenweise lesen, Vorschau, Übernehmen
     =================================================================== */
  function status(text, pct){
    var box = $("eeStatus"), pr = $("eeProg");
    box.classList.toggle("hidden", !text); $("eeStatusT").textContent = text || "";
    pr.hidden = pct == null; if(pct != null) pr.value = pct;
  }
  async function importCsv(){
    var files;
    try{ files = await BL.files.pickFiles({types: ["text/csv", "text/comma-separated-values", "application/vnd.ms-excel", "text/plain", ".csv"], as: "blob"}); }
    catch(e){ status(T("eeg.err.lesen", {e: (e && e.message) || ""})); return; }
    if(!files || !files.length) return;
    var f = files[0], size = f.size != null ? f.size : (f.blob ? f.blob.size : (f.text || "").length);
    if(size > MAX_BYTES){ status(T("eeg.err.gross")); return; }
    var P = makeParser();
    status(T("eeg.csv.lese", {name: f.name, p: 0}), 0);
    try{
      await readLines(f, P.line, function(p){ status(T("eeg.csv.lese", {name: f.name, p: Math.round(p * 100)}), Math.round(p * 100)); });
    }catch(e){ status(T("eeg.err.lesen", {e: (e && e.message) || ""})); return; }
    var r = P.finish();
    if(r.error){ status(T(r.error === "format" ? "eeg.err.format" : "eeg.err.leer")); return; }
    status("");
    await load();
    openPreview(f.name, r.sessions);
  }
  function openPreview(name, sess){
    var byId = {}; S.docs.forEach(function(d){ byId[d.id] = d; });
    var info = sess.map(function(s){
      var id = s.datum + "T" + s.zeit.replace(":", ""), ex = byId[id];
      var st = !s.gut ? "kein" : (ex && ex.quelle !== "mindmonitor" ? "belegt" : (ex ? "ersetzt" : ""));
      return {s: s, id: id, st: st, ok: st === "" || st === "ersetzt"};
    });
    var pick = info.map(function(x, i){
      var s = x.s, sub = T("eeg.csv.sub", {dauer: num(s.dauer_min, 0), k: num(s.kontakt_pct, 0)});
      if(s.kennzahlen && isNum(s.kennzahlen.alpha_theta)) sub += " · " + T("eeg.wert.at", {x: num(s.kennzahlen.alpha_theta, 2)});
      if(x.st) sub += " · " + T("eeg.csv." + x.st);
      return '<label class="ee-pick"><input type="checkbox" data-i="' + i + '"' + (x.ok ? " checked" : " disabled") + '><span><b>' + esc(fdate(s.datum) + " " + s.zeit) + "</b><small>" + esc(sub) + "</small></span></label>";
    }).join("");
    var html = '<div class="ee-form" data-ee="vorschau"><p class="ee-sub">' + esc(T("eeg.csv.fund", {name: name, n: sess.length})) + "</p>" +
      '<div class="ee-2">' + sel("eeCArt", T("eeg.csv.art"), artOpts(), "meditation") + sel("eeCGer", T("eeg.f.geraet"), gerOpts(), "") + "</div>" + pick +
      '<p class="note">' + esc(T("eeg.csv.info")) + '</p><p class="note">' + esc(T("eeg.hinweis")) + '</p><div class="msg warn" id="eeCMsg" role="alert" hidden></div>' +
      '<button class="btn primary wide" type="button" id="eeCGo"></button></div>';
    BL.ui.sheet(root(), {title: T("eeg.csv.titel"), html: html, bind: function(body, h){
      var go = body.querySelector("#eeCGo"), boxes = body.querySelectorAll("input[type=checkbox]");
      var chosen = function(){ return info.filter(function(x, i){ return boxes[i] && boxes[i].checked && !boxes[i].disabled; }); };
      var upd = function(){ go.textContent = T("eeg.csv.uebernehmen", {n: chosen().length}); };
      body.addEventListener("change", upd); upd();
      go.addEventListener("click", async function(){
        var sel2 = chosen(), m = body.querySelector("#eeCMsg");
        if(!sel2.length){ m.textContent = T("eeg.csv.nichts"); m.hidden = false; return; }
        var sels = body.querySelectorAll("select"), art = sels[0].value, ger = sels[1].value, n = 0;
        try{
          if(!S.db) S.db = await BL.store("");
          for(var i = 0; i < sel2.length; i++){
            var s = sel2[i].s, doc = {datum: s.datum, zeit: s.zeit, t: s.t, dauer_min: s.dauer_min, art: art, quelle: "mindmonitor", baender: s.baender, kontakt_pct: s.kontakt_pct, geraet: ger};
            if(s.kennzahlen) doc.kennzahlen = s.kennzahlen;
            await S.db.collection(COLL).doc(sel2[i].id).set(doc); n++;
          }
        }catch(e){ m.textContent = T("eeg.err.speichern"); m.hidden = false; return; }
        h.close(); await refresh(); changed(); BL.ui.toast(T("eeg.csv.erledigt", {n: n}), {kind: "ok"});
      });
    }});
  }

  /* ===================================================================
     „+“-Sheet, Ereignisse, Start
     =================================================================== */
  function openPlus(){
    BL.ui.menuSheet(root(), {title: T("eeg.plus.titel"), items: [
      {label: T("eeg.menu.manuell"), icon: "plus", onTap: openManual},
      {label: T("eeg.menu.csv"), icon: "import", onTap: importCsv},
      {label: T("eeg.menu.schlaf"), icon: "plus", onTap: openNight}]});
  }
  try{ BL.ui.setAction(root(), {icon: "plus", label: T("eeg.plus.titel"), onTap: openPlus}); }catch(e){ console.warn("eg: App-Bar", e); }
  $("eeList").addEventListener("click", function(e){ var b = e.target.closest && e.target.closest("[data-id]"); if(b) openDetail(b.getAttribute("data-id")); });
  $("eeNightCard").addEventListener("click", function(e){ var b = e.target.closest && e.target.closest("[data-nv]"); if(b){ S.nview = b.getAttribute("data-nv"); renderNightChart(); } });
  $("eeEmpty").addEventListener("click", function(e){ if(e.target.closest && e.target.closest("#eeEmptyBtn")) openPlus(); });
  refresh();
  BL.on("lang", function(){ render(); });
  BL.on("import", function(){ refresh(); });
  BL.on("data:imported", function(){ refresh(); });
  BL.on("view", function(tok, o){
    if(tok !== "eeg") return;
    refresh().then(function(){
      if(o && o.detail) openDetail(o.detail);
      else if(o && o.add === "schlaf") openNight();
      else if(o && o.add === "manuell") openManual();
      else if(o && o.add) openPlus();
    });
  });
})();
