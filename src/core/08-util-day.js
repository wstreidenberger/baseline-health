/* ===================================================================
   BL.util.day – Datumshilfen (Plan 1.8, P1). Reine Funktionen, keine Abhängigkeit; läuft vor allen anderen Kerndateien.
   Datum ist immer ein lokaler Kalendertag "JJJJ-MM-TT". Rechnen über Kalenderfelder (Date.UTC bzw. Mittag-Konstruktor), damit Umstellungstage
   (23 oder 25 Stunden) kein Datum verschieben.
   ymd(d?)  isYmd(s)  addDays(s, n)  dayDiff(a, b) = b - a in Tagen  isoWeekday(s) 1 = Montag … 7 = Sonntag  atMs(datum, "HH:MM")  slugify(s)  msToMidnight(now?)
   Herausgelöst aus core/77-ext-log.js (gleiches Verhalten); 77 und core/82-care.js benutzen sie.
   =================================================================== */
(function(){
  "use strict";
  var DAY = 864e5;
  function p2(n){ return (n < 10 ? "0" : "") + n; }
  function ymd(d){ d = d || new Date(); return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()); }
  function isYmd(s){
    if(typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var y = +s.slice(0, 4), m = +s.slice(5, 7), d = +s.slice(8, 10), x = new Date(y, m - 1, d, 12);
    return x.getFullYear() === y && x.getMonth() === m - 1 && x.getDate() === d;
  }
  function addDays(s, n){ var p = s.split("-"); return ymd(new Date(+p[0], +p[1] - 1, +p[2] + n, 12)); }
  function dayDiff(a, b){ var pa = a.split("-"), pb = b.split("-"); return Math.round((Date.UTC(+pb[0], +pb[1] - 1, +pb[2]) - Date.UTC(+pa[0], +pa[1] - 1, +pa[2])) / DAY); }
  function isoWeekday(s){ var p = s.split("-"), w = new Date(+p[0], +p[1] - 1, +p[2], 12).getDay(); return w === 0 ? 7 : w; }
  function atMs(datum, zeit){ var p = datum.split("-"), z = (zeit || "12:00").split(":"); return new Date(+p[0], +p[1] - 1, +p[2], +z[0] || 0, +z[1] || 0, 0, 0).getTime(); }
  function slugify(s){
    return String(s == null ? "" : s).toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
      .normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  }
  /* Millisekunden bis zur nächsten lokalen Mitternacht */
  function msToMidnight(now){
    var n = now ? new Date(now) : new Date();
    return new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1, 0, 0, 0, 0).getTime() - n.getTime();
  }
  BL.util = BL.util || {};
  BL.util.day = {ymd: ymd, isYmd: isYmd, addDays: addDays, dayDiff: dayDiff, isoWeekday: isoWeekday, atMs: atMs, slugify: slugify, msToMidnight: msToMidnight};
})();
