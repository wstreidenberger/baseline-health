/* ===================================================================
   BL.ui.v2 – HTML-Helfer der Bauteile von Design 2.0 (Stufe D1, docs/PLAN-2.0-DESIGN-D1.md). Alle liefern HTML-Strings mit den Klassen bl2-* aus shell/components.css;
   Texte werden maskiert. Die Tagesuhr selbst ist BL.ui.dial (core/62-ui.js), ihre Rechnung BL.dialMath (core/61-dial-math.js).
   Bauteile: ringtimer (16, D3 T), next (2), row (3), week (15, D3 E), cmp (4), hint (5), tabs (6), dock (7), btn (8), acts (9), rings (10), fold (11), old (12), range (13, D3 K), chartAvg/chartEnd (14, D3 K).
   Reine Rechenhilfen (ohne DOM, getestet): cmpFrac(wert, max), cmpState(wert, schnitt, toleranz), rangeScale(wert, lo, hi, min, max), rangePos(wert, min, max), rangeState(wert, lo, hi), schnittAbw(wert, schnitt, anteil).
   Ereignisse verdrahtet der Aufrufer: die Helfer setzen data-act="<Name>" auf Tasten, der Aufrufer hört per Delegation.
   =================================================================== */
(function(){
  "use strict";
  var esc = BL.ui.esc, DM = BL.dialMath;
  function T(k, p){ return BL.t ? BL.t(k, p) : k; }
  function act(a){ return a ? ' data-act="' + esc(a) + '"' : ""; }
  /* nie „undefined“ oder „null“ in einen Text oder ein aria-label schreiben (D1-Abnahme H-4) */
  function S(x){ return x == null || (typeof x === "number" && !isFinite(x)) ? "" : String(x); }
  function cls(base, extra){ return base + (extra ? " " + extra : ""); }

  /* ---------- Rechenhilfen ---------- */
  function cmpFrac(v, max){
    if(typeof v !== "number" || !isFinite(v) || typeof max !== "number" || !isFinite(max) || max <= 0) return 0;
    return Math.max(0, Math.min(1, v / max));
  }
  /* "rahmen" (im Rahmen) oder "abweichend": Abstand zum Schnitt größer als die Toleranz (Vorgabe 25 %); ohne Schnitt "rahmen" */
  function cmpState(v, avg, tol){
    if(typeof v !== "number" || typeof avg !== "number" || !isFinite(v) || !isFinite(avg) || avg === 0) return "rahmen";
    return Math.abs(v - avg) / Math.abs(avg) > (tol == null ? 0.25 : tol) ? "abweichend" : "rahmen";
  }

  /* ---------- 2 Als-Nächstes-Karte ---------- */
  function next(o){
    o = o || {};
    return '<div class="bl2-next"><div class="bl2-next-t"><i>' + esc(o.k) + "</i><b>" + esc(o.titel) + "</b></div>" +
      (o.knopf ? '<button type="button" class="bl2-btn main"' + (o.knopfAria ? ' aria-label="' + esc(o.knopfAria) + '"' : "") + act(o.act) + ">" + esc(o.knopf) + "</button>" : "") + "</div>";
  }

  /* ---------- 3 Zeitliste-Zeile ---------- */
  function row(o){
    o = o || {};
    var dot = o.punkt === "ok" || o.punkt === "erledigt" ? "ok" : o.punkt === "nacht" ? "night" : "offen";
    var inner = '<time>' + esc(o.zeit) + '</time><em class="bl2-dot is-' + dot + '" aria-hidden="true"></em><b>' + esc(o.titel) + "</b><span>" + esc(o.wert) + "</span>";
    return o.tap || o.act ? '<button type="button" class="bl2-li"' + act(o.act) + ">" + inner + "</button>" : '<div class="bl2-li">' + inner + "</div>";
  }

  /* ---------- 4 Vergleichsbalken ---------- */
  function cmp(o){
    o = o || {};
    var max = typeof o.max === "number" && o.max > 0 ? o.max : Math.max(o.wert || 0, o.schnitt || 0, 1) * 1.25;
    /* zustand "keine" (D3 K): kein Urteil (z. B. ohne Schnitt oder unsicherer Wert); Balken neutral, kein „im Rahmen“ im aria-label */
    var state = o.zustand === "abweichend" ? "abweichend" : o.zustand === "rahmen" ? "rahmen" : o.zustand === "keine" ? "keine" : cmpState(o.wert, o.schnitt, o.toleranz);
    var farbe = o.farbe === "sun" ? " is-sun" : state === "abweichend" ? " is-dv" : "";
    var zustandTxt = state === "keine" ? "" : T(state === "abweichend" ? "ui2.cmp.abw" : "ui2.cmp.rahmen");
    var hasAvg = typeof o.schnitt === "number" && isFinite(o.schnitt), zl = o.vergleich === "ziel", vo = o.vergleich === "vor";   /* "vor": Zeitraum davor (D3 T) */   /* vergleich "ziel": gestrichelte Marke ist ein Ziel, kein Schnitt */
    var avgTxt = S(o.schnittText != null ? o.schnittText : o.schnitt);
    var aria = (S(o.name) ? S(o.name) + ": " : "") + [S(o.text != null ? o.text : o.wert), hasAvg ? T(zl ? "ui2.cmp.ziel" : vo ? "ui2.cmp.vor.aria" : "ui2.cmp.schnitt", {w: avgTxt}) : "", zustandTxt].filter(Boolean).join(", ");
    return '<div class="bl2-cmp" role="img" aria-label="' + esc(aria) + '"><b>' + esc(o.name) + '</b><div class="bl2-bar" aria-hidden="true">' +
      (hasAvg ? '<i class="avg" style="width:' + Math.round(cmpFrac(o.schnitt, max) * 1000) / 10 + '%"></i>' : "") +
      '<i class="now' + farbe + '" style="width:' + Math.round(cmpFrac(o.wert, max) * 1000) / 10 + '%"></i></div><span>' + esc(o.text != null ? o.text : o.wert) +
      (hasAvg ? " <small>" + esc(T(zl ? "ui2.cmp.ziel" : vo ? "ui2.cmp.vor" : "ui2.cmp.avg", {w: avgTxt})) + "</small>" : "") + "</span></div>";
  }

  /* ---------- 5 Hinweis-Zeile ---------- */
  function hint(o){
    o = o || {};
    var art = o.art === "crit" ? "crit" : "dv", inner = "<span>" + esc(o.text) + "</span>" + (o.zaehler ? '<span class="n">' + esc(o.zaehler) + "</span>" : "");
    return o.tap || o.act ? '<button type="button" class="bl2-hint is-' + art + '"' + act(o.act) + ">" + inner + "</button>" : '<div class="bl2-hint is-' + art + '" role="status">' + inner + "</div>";
  }

  /* ---------- 6 Reiter-Pillen (kompatibel zu BL.ui.panels: panels:true setzt data-panels / data-panel-for) ---------- */
  function tabs(o){
    o = o || {};
    var items = o.items || [];
    return '<div class="bl2-tabs" role="group" aria-label="' + esc(o.label || "") + '"' + (o.panels ? " data-panels" + (o.aktiv ? ' data-default="' + esc(o.aktiv) + '"' : "") : "") + ">" + items.map(function(it){
      return '<button type="button" class="bl2-tab" aria-pressed="' + (it.k === o.aktiv) + '"' + (o.panels ? ' data-panel-for="' + esc(it.k) + '"' : ' data-tab="' + esc(it.k) + '"') + ">" + esc(it.label) + "</button>";
    }).join("") + "</div>";
  }

  /* ---------- 7 Schwebendes Dock: der aktive Bereich mit Name, die übrigen nur als Symbol mit aria-label ---------- */
  function dock(o){
    o = o || {};
    return '<nav class="bl2-dock' + (o.fixed ? " is-fixed" : "") + '" aria-label="' + esc(o.label || "") + '">' + (o.items || []).map(function(it){
      var on = it.k === o.aktiv;
      return '<button type="button" class="bl2-dk' + (on ? " on" : "") + '"' + (on ? ' aria-current="page"' : ' aria-label="' + esc(it.label) + '"') + ' data-k="' + esc(it.k) + '">' + BL.ui.icon(it.icon || it.k) + (on ? "<span>" + esc(it.label) + "</span>" : "") + "</button>";
    }).join("") + "</nav>";
  }

  /* ---------- 8 Hauptknopf, Nebenknopf (art: main | side | big); pro Bildschirm genau ein Hauptknopf ---------- */
  function btn(o){
    o = o || {};
    var art = o.art === "side" || o.art === "big" ? o.art : "main";
    return '<button type="button" class="' + cls("bl2-btn", art) + '"' + act(o.act) + (o.disabled ? " disabled" : "") + ">" + (art === "big" ? "<span>" + esc(o.text) + "</span>" + (o.klein ? "<small>" + esc(o.klein) + "</small>" : "") : esc(o.text)) + "</button>";
  }

  /* ---------- 9 Aktionskacheln: Symbol + Wort, drei nebeneinander ---------- */
  function acts(list){
    return '<div class="bl2-acts">' + (list || []).slice(0, 3).map(function(a){
      return '<button type="button" class="bl2-act"' + act(a.act) + ">" + BL.ui.icon(a.icon) + "<span>" + esc(a.text) + "</span></button>";
    }).join("") + "</div>";
  }

  /* ---------- 10 Zielringe mit Vorschau: gepunktet = Vorschau (z. B. Standardtag), gefüllt = Stand ---------- */
  function rings(o){
    o = o || {};
    var list = (o.ringe || []).slice(0, 4), size = typeof o.groesse === "number" ? o.groesse : 310, svg = "", desc = [];
    list.forEach(function(r, i){
      var rad = 120 - 26 * i, art = r.art === "night" ? "night" : r.art === "sun" ? "sun" : r.art === "dv" ? "dv" : "ok";   /* dv: Abweichung (Abnahme D3 E: Kalorien über Ziel, vorher still zu „ok“) */
      svg += '<circle class="bl2-trk" cx="155" cy="155" r="' + rad + '" fill="none" stroke-width="22"/>';
      if(typeof r.vorschau === "number" && r.vorschau > 0) svg += '<path class="bl2-prev is-' + art + '" d="' + DM.fracPath(r.vorschau, rad) + '" fill="none" stroke-width="3" stroke-linecap="round" stroke-dasharray="2 7"/>';
      if(typeof r.wert === "number" && r.wert > 0) svg += '<path class="bl2-arc is-' + (art === "night" ? "schlaf" : art) + '" d="' + DM.fracPath(r.wert, rad) + '" fill="none" stroke-width="22" stroke-linecap="round"/>';
      desc.push((S(r.label) ? S(r.label) + ": " : "") + Math.round((r.wert || 0) * 100) + " %" + (r.vorschau ? ", " + T("ui2.rings.vorschau", {p: Math.round(r.vorschau * 100)}) : ""));
    });
    var m = o.mitte || {};
    return '<div class="bl2-dial bl2-rings" style="--dial:' + size + 'px"><svg class="bl2-dial-svg" viewBox="0 0 310 310" role="img" aria-label="' + esc(desc.join("; ")) + '">' + svg + "</svg>" +
      '<div class="bl2-dial-mid is-rings">' + (m.zahl != null ? '<span class="bl2-big">' + esc(m.zahl) + "</span>" : "") + (m.unter != null ? '<p class="bl2-sm">' + esc(m.unter) + "</p>" : "") + "</div></div>" +
      '<div class="bl2-key">' + list.map(function(r){ return '<span><i class="is-' + (r.art === "night" ? "night" : r.art === "sun" ? "sun" : r.art === "dv" ? "dv" : "ok") + '"></i>' + esc(r.legende || r.label) + "</span>"; }).join("") + "</div>";
  }

  /* ---------- 11 Faltzeile: Titel + Pfeil, öffnet Details ---------- */
  function fold(o){
    o = o || {};
    return '<details class="bl2-fold"' + (o.offen ? " open" : "") + "><summary><span>" + esc(o.titel) + '</span><i class="bl2-chev" aria-hidden="true"></i></summary><div class="bl2-fold-b">' + (o.html || "") + "</div></details>";
  }

  /* ---------- 12 Wert alt: grau, hohl, mit Datum ---------- */
  function old(o){
    o = o || {};
    var d = o.datum ? fdate(o.datum) : "";
    return '<span class="bl2-old" role="text" aria-label="' + esc((o.label ? S(o.label) + ": " : "") + S(o.wert) + (d ? ", " + T("ui2.old.stand", {datum: d}) : "")) + '"><i class="bl2-old-o" aria-hidden="true"></i><b>' + esc(o.wert) + "</b>" + (d ? "<small>" + esc(T("ui2.old.stand", {datum: d})) + "</small>" : "") + "</span>";
  }
  function fdate(s){ try{ return BL.i18n.date(s, "short"); }catch(e){ return String(s); } }

  /* ---------- 13 Bereichsbalken (D3 K): Referenz- oder Zielbereich als Band, der Wert als Punkt ----------
     o: {name, wert, lo?, hi?, min?, max?, text?, zustand?: "ok"|"dv"|"crit"|"neutral", alt?: Datum|true}
     lo oder hi fehlt = offenes Ende (z. B. „bis 5“). Zustand ohne Vorgabe: im Band = ok, sonst dv; "crit" nur, wenn der Aufrufer es setzt (die bestehende Logik kennt „kritisch“); "neutral" = Zielweg, keine Abweichung. */
  function isN(x){ return typeof x === "number" && isFinite(x); }
  function rangeState(v, lo, hi){
    if(!isN(v) || (!isN(lo) && !isN(hi))) return "neutral";
    if(isN(lo) && v < lo) return "dv";
    if(isN(hi) && v > hi) return "dv";
    return "ok";
  }
  function rangeScale(v, lo, hi, min, max){
    if(isN(min) && isN(max) && max > min) return {min: min, max: max};
    var base = isN(lo) && isN(hi) ? hi - lo : Math.abs(isN(hi) ? hi : isN(lo) ? lo : (isN(v) ? v : 1)) * 0.5;
    if(!(base > 0)) base = 1;
    var mn = (isN(lo) ? lo : (isN(hi) ? hi : v) - base) - base * 0.5, mx = (isN(hi) ? hi : (isN(lo) ? lo : v) + base) + base * 0.5;
    if(isN(v)){ var pad = (mx - mn) * 0.08; mn = Math.min(mn, v - pad); mx = Math.max(mx, v + pad); }
    return {min: mn, max: mx};
  }
  function rangePos(v, min, max){
    if(!isN(v) || !isN(min) || !isN(max) || max <= min) return 0;
    return Math.max(0, Math.min(1, (v - min) / (max - min)));
  }
  function range(o){
    o = o || {};
    var lo = isN(o.lo) ? o.lo : null, hi = isN(o.hi) ? o.hi : null, sc = rangeScale(o.wert, lo, hi, o.min, o.max);
    var z = o.zustand === "crit" || o.zustand === "dv" || o.zustand === "ok" || o.zustand === "neutral" ? o.zustand : rangeState(o.wert, lo, hi);
    var l = rangePos(lo != null ? lo : sc.min, sc.min, sc.max), r = rangePos(hi != null ? hi : sc.max, sc.min, sc.max);
    var bandTxt = lo != null && hi != null ? T("ui2.rng.bereich", {lo: S(o.loText != null ? o.loText : lo), hi: S(o.hiText != null ? o.hiText : hi)}) : lo != null ? T("ui2.rng.ab", {lo: S(o.loText != null ? o.loText : lo)}) : hi != null ? T("ui2.rng.bis", {hi: S(o.hiText != null ? o.hiText : hi)}) : "";
    var zTxt = z === "ok" ? T("ui2.rng.ok") : z === "dv" ? T("ui2.rng.dv") : z === "crit" ? T("ui2.rng.crit") : "";
    var d = o.alt && typeof o.alt === "string" ? fdate(o.alt) : "", old = !!o.alt, hasV = isN(o.wert), vTxt = o.text != null ? o.text : hasV ? o.wert : "–";   /* ohne Zahl: kein Punkt, „–“ (D3 K Abnahme) */
    var aria = (S(o.name) ? S(o.name) + ": " : "") + [S(vTxt), bandTxt, zTxt, d ? T("ui2.old.stand", {datum: d}) : (old ? T("ui2.rng.alt") : "")].filter(Boolean).join(", ");
    return '<div class="bl2-rng' + (old ? " is-old" : "") + '" role="img" aria-label="' + esc(aria) + '"><b>' + esc(o.name) + '</b><div class="bl2-rbar" aria-hidden="true">' +
      (bandTxt ? '<i class="band" style="left:' + Math.round(l * 1000) / 10 + "%;width:" + Math.round(Math.max(0.01, r - l) * 1000) / 10 + '%"></i>' : "") +
      (hasV ? '<i class="dot is-' + z + '" style="left:' + Math.round(rangePos(o.wert, sc.min, sc.max) * 1000) / 10 + '%"></i>' : "") + '</div><span>' + esc(vTxt) +
      (bandTxt ? " <small>" + esc(bandTxt) + "</small>" : "") + "</span></div>";
  }
  /* Abstand zum Schnitt als Anteil (wert - schnitt) / schnitt; null ohne Schnitt. Grundlage der Regel „wenig = mehr als 20 % unter dem eigenen Schnitt“ (D3 K Schlaf) */
  function schnittAbw(v, avg){ return isN(v) && isN(avg) && avg > 0 ? (v - avg) / avg : null; }

  /* ---------- 14 Diagramm-Regeln (D3 K): Schnittlinie gestrichelt in --ok, letzter Wert betont, Achsentext aus den Tokens (CSS .bl2-chart) ----------
     chartAvg liefert die Linie samt Beschriftung als SVG-Text, chartEnd den betonten Endpunkt; beide im Koordinatensystem des Diagramms des Aufrufers. */
  function numStr(o, keys){ keys.forEach(function(k){ if(typeof o[k] === "string" && o[k].trim() !== "" && isFinite(+o[k])) o[k] = +o[k]; }); return o; }   /* Koordinaten als Text (z. B. toFixed) zählen als Zahl (D3 K Abnahme) */
  function chartAvg(o){
    o = numStr(Object.assign({}, o), ["x1", "x2", "y"]);
    if(!isN(o.y) || !isN(o.x1) || !isN(o.x2)) return "";
    return '<line class="bl2-avgl" x1="' + o.x1 + '" x2="' + o.x2 + '" y1="' + o.y + '" y2="' + o.y + '"/>' + (o.text ? '<text class="bl2-avgt" x="' + (o.x2 - 2) + '" y="' + (o.y - 4) + '" text-anchor="end">' + esc(o.text) + "</text>" : "");
  }
  function chartEnd(o){
    o = numStr(Object.assign({}, o), ["x", "y", "r"]);
    if(!isN(o.x) || !isN(o.y)) return "";
    return '<circle class="bl2-end" cx="' + o.x + '" cy="' + o.y + '" r="' + (isN(o.r) ? o.r : 4.5) + '"/>' + (o.text ? '<text class="bl2-endt" x="' + o.x + '" y="' + (o.y - 9) + '" text-anchor="' + (o.anker || "middle") + '">' + esc(o.text) + "</text>" : "");
  }

  /* ---------- 15 Wochenleiste (D3 E): sieben Tage bis heute, erfasst (gefüllt), offen (gestrichelt), heute (Ring in Sonne), aus (Strich = Tag nicht ausgewertet) ----------
     o: {label, tage: [{datum, text (Kürzel), name (für Screenreader, z. B. „Montag, 09.11.“), zustand: erfasst|offen|heute|aus, erfasst?: boolean (nur heute)}], act}
     Jeder Tag ist eine Taste (data-d = Datum, data-act); aria-label „Name: Zustand“ mit Trenner. */
  function week(o){
    o = o || {};
    var z = {erfasst: 1, offen: 1, heute: 1, aus: 1};
    return '<div class="bl2-week" role="group" aria-label="' + esc(S(o.label)) + '">' + (o.tage || []).map(function(d){
      var st = z[d.zustand] ? d.zustand : "offen", nm = S(d.name) || S(d.text), txt = st === "heute" ? T(d.erfasst ? "ui2.week.heute.erfasst" : "ui2.week.heute") : T("ui2.week." + st);
      return '<button type="button" class="bl2-wd is-' + st + (st === "heute" && d.erfasst ? " is-gefuellt" : "") + '"' + (d.datum ? ' data-d="' + esc(d.datum) + '"' : "") + act(o.act) + ' aria-label="' + esc(nm ? nm + ": " + txt : txt) + '"><span>' + esc(S(d.text)) + '</span><i class="bl2-wp" aria-hidden="true"></i></button>';
    }).join("") + "</div>";
  }

  /* ---------- 16 Pausen-Ring (D3 T): kleiner Ring im Zeichenstil der Tagesuhr, Rest der Pause, Ziffern in der Mitte ----------
     o: {rest (Sekunden), total (Sekunden), text?, label?, groesse? (px), lauf?: boolean, innen?: boolean (kein role, wenn ein Knopf ihn umschließt)}
     Der Bogen zeigt den Rest (voll = ganze Pause, leer = abgelaufen). Rechnung: rtDash(rest, total, r) -> {frac, c, on, off}. */
  var RT_R = 20, RT_C = 2 * Math.PI * RT_R;
  function rtFrac(rest, total){ return isN(rest) && isN(total) && total > 0 ? Math.max(0, Math.min(1, rest / total)) : 0; }
  function rtDash(rest, total, r){ var rad = isN(r) && r > 0 ? r : RT_R, c = 2 * Math.PI * rad, f = rtFrac(rest, total); return {frac: f, c: Math.round(c * 100) / 100, on: Math.round(f * c * 100) / 100, off: Math.round((1 - f) * c * 100) / 100}; }
  function rtTime(sec){ sec = isN(sec) ? Math.max(0, Math.round(sec)) : 0; return Math.floor(sec / 60) + ":" + (sec % 60 < 10 ? "0" : "") + (sec % 60); }
  function ringtimer(o){
    o = o || {};
    var d = rtDash(o.rest, o.total), txt = o.text != null ? o.text : rtTime(o.rest), px = isN(o.groesse) ? o.groesse : 56;
    var lbl = o.label != null ? S(o.label) : T("ui2.rt.label", {t: rtTime(o.rest)});
    return '<span class="bl2-rt ' + (o.lauf ? "is-run" : "is-idle") + '" style="--rt:' + px + 'px"' + (o.innen ? "" : ' role="img" aria-label="' + esc(lbl) + '"') + '><svg class="bl2-rt-svg" viewBox="0 0 48 48" aria-hidden="true" focusable="false"><circle class="bl2-rt-trk" cx="24" cy="24" r="' + RT_R + '"/>' +
      '<circle class="bl2-rt-arc" cx="24" cy="24" r="' + RT_R + '" stroke-dasharray="' + d.on + " " + d.c + '"/></svg><span class="bl2-rt-t">' + esc(txt) + "</span></span>";
  }

  BL.ui.v2 = {ringtimer: ringtimer, rtDash: rtDash, rtFrac: rtFrac, rtTime: rtTime, week: week, range: range, rangeScale: rangeScale, rangePos: rangePos, rangeState: rangeState, schnittAbw: schnittAbw, chartAvg: chartAvg, chartEnd: chartEnd, cmpFrac: cmpFrac, cmpState: cmpState, next: next, row: row, cmp: cmp, hint: hint, tabs: tabs, dock: dock, btn: btn, acts: acts, rings: rings, fold: fold, old: old};
})();
