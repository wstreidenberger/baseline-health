/* ===================================================================
   BL.dialMath – reine Rechenfunktionen der 24-Stunden-Uhr (Design 2.0, Bauteil 1 „Tagesuhr“). Kein DOM, kein Zustand, ohne BL-Abhängigkeit außer der Ablage.
   Regel: Mitternacht oben, Mittag unten, im Uhrzeigersinn. 1 Minute = 0,25 Grad, 1 Stunde = 15 Grad.
   Zeitangaben: "HH:MM", Minuten seit Mitternacht (Zahl), Date oder {h, m}. 24:00 und 1440 zählen als Ende des Tages (bleibt 1440 als Bogenende).
   Koordinatensystem wie das SVG der Uhr: viewBox 0 0 310 310, Mittelpunkt (155, 155), Spur bei Radius 120.
   BL.dialMath.toMin(t)                 Minuten seit Mitternacht (0 bis 1439; 1440 bleibt 1440) oder NaN
   BL.dialMath.hhmm(min)                "HH:MM"
   BL.dialMath.angle(t)                 Grad im Uhrzeigersinn ab oben (0 bis 360)
   BL.dialMath.point(t, r, c?)          {x, y} auf dem Kreis mit Radius r (auf 0,1 gerundet)
   BL.dialMath.span(von, bis)           Länge des Bogens in Minuten; über Mitternacht gerechnet (22:27 bis 05:35 = 428); gleiche Zeiten = 0; 00:00 bis 24:00 = 1440
   BL.dialMath.wraps(von, bis)          true, wenn der Bogen über Mitternacht läuft
   BL.dialMath.arcPath(von, bis, r, c?) SVG-Pfad des Bogens (immer im Uhrzeigersinn von von nach bis); leer bei Länge 0; ein ganzer Kreis als zwei Halbbögen
   BL.dialMath.arcLen(von, bis, r)      Länge des Bogens in SVG-Einheiten
   BL.dialMath.fracPath(frac, r, c?)    Bogen für einen Anteil 0 bis 1, beginnend oben (Zielringe)
   BL.dialMath.pct(t, r?)               {left, top} in Prozent der Uhr-Breite (für Marken als HTML-Tasten über dem SVG)
   =================================================================== */
(function(){
  "use strict";
  var DAY = 1440, C0 = 155, TWO_PI = Math.PI * 2;
  function r1(x){ return Math.round(x * 10) / 10; }
  function r2(x){ return Math.round(x * 100) / 100; }
  function toMin(t){
    var m = NaN;
    if(typeof t === "number") m = t;
    else if(t instanceof Date) m = t.getHours() * 60 + t.getMinutes();
    else if(t && typeof t === "object" && typeof t.h === "number") m = t.h * 60 + (t.m || 0);
    else if(typeof t === "string"){
      var x = /^(\d{1,2}):([0-5]\d)$/.exec(t.trim());
      if(x && +x[1] <= 24 && !(+x[1] === 24 && +x[2] > 0)) m = +x[1] * 60 + +x[2];
    }
    if(!isFinite(m)) return NaN;
    if(m === DAY) return DAY;
    m = m % DAY; if(m < 0) m += DAY;
    return m;
  }
  function hhmm(min){
    var m = toMin(min); if(isNaN(m)) return "";
    m = Math.round(m); if(m >= DAY) m = 0;   /* erst auf ganze Minuten runden: 1439,9 ergibt 00:00, nie „23:60“ */
    var h = Math.floor(m / 60), n = m % 60;
    return (h < 10 ? "0" : "") + h + ":" + (n < 10 ? "0" : "") + n;
  }
  function angle(t){ var m = toMin(t); return isNaN(m) ? NaN : r2(m * 360 / DAY); }
  function point(t, r, c){
    var a = angle(t); if(isNaN(a)) return null;
    var rad = a * Math.PI / 180; c = c == null ? C0 : c;
    return {x: r1(c + r * Math.sin(rad)), y: r1(c - r * Math.cos(rad))};
  }
  function span(von, bis){
    var a = toMin(von), b = toMin(bis);
    if(isNaN(a) || isNaN(b)) return 0;
    if(a === 0 && b === DAY) return DAY;
    if(a === DAY) a = 0;
    if(b === DAY) b = 0;
    var d = b - a; if(d < 0) d += DAY;
    return d;
  }
  function wraps(von, bis){
    var a = toMin(von), b = toMin(bis), s = span(von, bis);
    if(isNaN(a) || isNaN(b) || s === 0 || s === DAY || b === DAY) return false;   /* endet um 24:00 = endet an Mitternacht, läuft nicht darüber */
    return (b === DAY ? 0 : b) < (a === DAY ? 0 : a);
  }
  function arcPath(von, bis, r, c){
    var s = span(von, bis); if(s <= 0) return "";
    c = c == null ? C0 : c;
    var a0 = toMin(von); if(a0 === DAY) a0 = 0;
    var p0 = point(a0, r, c);
    if(s >= DAY){
      var p1 = point(a0 + DAY / 2, r, c);
      return "M" + p0.x + " " + p0.y + "A" + r + " " + r + " 0 1 1 " + p1.x + " " + p1.y + "A" + r + " " + r + " 0 1 1 " + p0.x + " " + p0.y;
    }
    var p2 = point(a0 + s, r, c);
    return "M" + p0.x + " " + p0.y + "A" + r + " " + r + " 0 " + (s > DAY / 2 ? 1 : 0) + " 1 " + p2.x + " " + p2.y;
  }
  function arcLen(von, bis, r){ return r1(span(von, bis) / DAY * TWO_PI * r); }
  function fracPath(frac, r, c){
    var f = typeof frac === "number" && isFinite(frac) ? Math.max(0, Math.min(1, frac)) : 0;
    return arcPath(0, f * DAY, r, c);
  }
  function pct(t, r){
    var p = point(t, r == null ? 120 : r, C0); if(!p) return null;
    return {left: r2(p.x / 310 * 100), top: r2(p.y / 310 * 100)};
  }
  BL.dialMath = {DAY: DAY, toMin: toMin, hhmm: hhmm, angle: angle, point: point, span: span, wraps: wraps, arcPath: arcPath, arcLen: arcLen, fracPath: fracPath, pct: pct};
})();
