/* =========================================================================================
   01-intl-cache.js – Tempo (05.12.2026): Zahlen-, Datums- und Vergleichsformate wiederverwenden.
   (1234.5).toLocaleString("de-DE", …), datum.toLocaleDateString(…) und "a".localeCompare("b", …) bauen bei JEDEM Aufruf
   intern ein neues Intl-Objekt. Listen mit Hunderten Zeilen (Ernährung, Körper, Verlauf) kosteten so am Handy 100–250 ms.
   Hier: dieselben Aufrufe mit zwischengespeichertem Intl.NumberFormat / Intl.DateTimeFormat / Intl.Collator.
   Sicherheit: Beim ersten Gebrauch eines Formats vergleicht der Code das Ergebnis mit dem Originalaufruf; weicht es ab
   (oder wirft etwas), nutzt dieses Format dauerhaft den Originalweg. Ergebnis also immer identisch zum Browser.
   ========================================================================================= */
(function(){
  if(typeof Intl === "undefined" || !Intl.NumberFormat || !Intl.DateTimeFormat) return;
  var MAX = 300;
  function keyOf(art, loc, opt){
    var k;
    try{ k = art + "|" + JSON.stringify(loc === undefined ? null : loc) + "|" + JSON.stringify(opt === undefined ? null : opt); }catch(e){ return null; }
    return k;
  }
  /* Ein Zwischenspeicher je Art: Schlüssel -> Formatierer oder false (= Original verwenden) */
  function cache(){ var m = new Map(); return {get: function(k){ return m.get(k); }, set: function(k, v){ if(m.size >= MAX) m.clear(); m.set(k, v); }}; }

  /* ---- Zahlen ---- */
  var numToLoc = Number.prototype.toLocaleString, NC = cache();
  Number.prototype.toLocaleString = function(loc, opt){
    if(arguments.length > 2) return numToLoc.apply(this, arguments);
    var k = keyOf("n", loc, opt), f = k && NC.get(k);
    if(f) { try{ return f.format(this.valueOf()); }catch(e){ return numToLoc.call(this, loc, opt); } }
    var orig = numToLoc.call(this, loc, opt);
    if(k && f === undefined){
      try{ var nf = new Intl.NumberFormat(loc, opt); NC.set(k, nf.format(this.valueOf()) === orig ? nf : false); }catch(e){ NC.set(k, false); }
    }
    return orig;
  };

  /* ---- Datum (ECMA-402 ToDateTimeOptions: Standardfelder ergänzen wie der Browser) ---- */
  var DATE_F = ["weekday", "year", "month", "day"], TIME_F = ["dayPeriod", "hour", "minute", "second", "fractionalSecondDigits"];
  function opts(opt, required, defaults){
    var o = {}, k;
    if(opt != null){ if(typeof opt !== "object") return null; for(k in opt) o[k] = opt[k]; }
    var need = true, i;
    if(required !== "time") for(i = 0; i < DATE_F.length; i++) if(o[DATE_F[i]] !== undefined) need = false;
    if(required !== "date") for(i = 0; i < TIME_F.length; i++) if(o[TIME_F[i]] !== undefined) need = false;
    if(o.dateStyle !== undefined || o.timeStyle !== undefined) need = false;
    if(need && (defaults === "date" || defaults === "all")){ o.year = "numeric"; o.month = "numeric"; o.day = "numeric"; }
    if(need && (defaults === "time" || defaults === "all")){ o.hour = "numeric"; o.minute = "numeric"; o.second = "numeric"; }
    return o;
  }
  function wrapDate(name, required, defaults){
    var orig = Date.prototype[name], DC = cache();
    if(typeof orig !== "function") return;
    Date.prototype[name] = function(loc, opt){
      if(arguments.length > 2) return orig.apply(this, arguments);
      var t = this.getTime();
      if(t !== t) return orig.call(this, loc, opt);          /* ungültiges Datum: Browser-Text */
      var k = keyOf(name, loc, opt), f = k && DC.get(k);
      if(f){ try{ return f.format(t); }catch(e){ return orig.call(this, loc, opt); } }
      var r = orig.call(this, loc, opt);
      if(k && f === undefined){
        try{ var o = opts(opt, required, defaults), df = o && new Intl.DateTimeFormat(loc, o); DC.set(k, df && df.format(t) === r ? df : false); }catch(e){ DC.set(k, false); }
      }
      return r;
    };
  }
  wrapDate("toLocaleDateString", "date", "date");
  wrapDate("toLocaleTimeString", "time", "time");
  wrapDate("toLocaleString", "any", "all");

  /* ---- Textvergleich (Sortieren) ---- */
  if(Intl.Collator){
    var lc = String.prototype.localeCompare, CC = cache();
    String.prototype.localeCompare = function(that, loc, opt){
      if(arguments.length > 3 || loc === undefined && opt === undefined) return lc.apply(this, arguments);
      var k = keyOf("c", loc, opt), f = k && CC.get(k), a = String(this), b = String(that);
      if(f){ try{ return f.compare(a, b); }catch(e){ return lc.call(a, b, loc, opt); } }
      var r = lc.call(a, b, loc, opt);
      if(k && f === undefined){ try{ var c = new Intl.Collator(loc, opt); CC.set(k, c.compare(a, b) === r ? c : false); }catch(e){ CC.set(k, false); } }
      return r;
    };
  }
})();
