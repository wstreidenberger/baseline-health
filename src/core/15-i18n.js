/* ===================================================================
   BL.i18n / BL.t – Mehrsprachigkeit (PLAN-STUFE2 F8). Besitzer: C2. Läuft vor 20-config.js; benutzt nur BL, LS und window/document/navigator.
   Sprachen: de (Quelle), en (Rückfall), es, fr, it, pt-BR, nl, pl, ru, tr. Standard = Systemsprache, Einstellungen → Darstellung → Sprache wählt eine feste Sprache.

   Schlüssel
     Bestandscode:  der deutsche Quelltext selbst ("Alle Daten löschen …"). Fehlt eine Übersetzung, erscheint der deutsche Text.
     Neuer Code:    Namensraum-Schlüssel ("report.title"). Deutsch steht in src/i18n/de.json bzw. src/i18n/parts/<namensraum>.de.json.
   Rückfallkette von t(): gewählte Sprache -> en -> de -> der Schlüssel selbst. Fehlende Schlüssel werden gezählt (BL.i18n.missing()).
   Platzhalter {name}; Plural "{n, plural, one {# Eintrag} other {# Einträge}}" (Kategorien über Intl.PluralRules, "=0"/"=1" für Sonderfälle, "#" = n formatiert).

   BL.t(key, params?, lang?) -> string
   BL.i18n.lang() / resolve() / pref() / systemLang() / codes() / offered() / LANGS[{code,name,locale,status}]
   BL.i18n.setLang(code|"auto", {noReload?}) -> Promise   speichert config/ui.lang + localStorage "bl.lang", lädt danach die App neu (Module rendern ihre Vorlagen nur beim Start)
   BL.i18n.load(code) / register(code, map) / ready / isReady() / whenReady(fn)   Sprachdateien: nativ/Web "i18n/<code>.json" (nur die aktive Sprache plus en und de), Artifact: inline (de, en)
   BL.i18n.num(x, {d?, unit?}) / date(d, "short"|"short2"|"dm"|"long"|"weekday"|"monthday"|"datetime") / time(d) / rel(d) / dayName(i, style?)   Intl in der aktiven Sprache (i: 0 = Sonntag)
   BL.i18n.isoDayName(n, style?) (n: 1 = Montag … 7 = Sonntag)   BL.i18n.weekStart() 1 = Montag oder 7 = Sonntag nach Sprache   BL.i18n.list(array) „A, B und C“ (Intl.ListFormat)
   BL.i18n.apply(root)    übersetzt im Wurzelknoten alle Textknoten und Attribute (placeholder aria-label title alt data-title data-sheet-title), deren (Leerraum-normalisierter) Text ein bekannter
                          Quelltext-Schlüssel ist; data-i18n="schlüssel" und data-i18n-attr="attr:schlüssel;…" für Namensraum-Schlüssel. Überspringt code, pre, textarea, [data-no-i18n].
   BL.i18n.watch(root)    wie apply, dazu ein MutationObserver für später eingefügten Text (nur bei nicht-deutscher Sprache aktiv)
   BL.i18n.tn(key, fallback, params?, lang?)   wie t(), liefert fallback statt des Schlüssels, wenn nichts übersetzt ist (kein Eintrag in missing())
   BL.i18n.missing() / report()   fehlende Schlüssel der aktiven Sprache (Zähler / Markdown)
   BL.i18n.coachLine()    Satz für den Systemprompt ("Antworte auf Deutsch.")
   Ereignisse: "i18n:ready" (Sprachdateien geladen), "lang" (nach setLang), "lang:pending" (config/ui.lang weicht von der aktiven Sprache ab, Neuladen nötig)
   =================================================================== */
(function(){
  var DEFS = [
    {code:"de", name:"Deutsch", locale:"de-DE", deName:"Deutsch"},
    {code:"en", name:"English", locale:"en-US", deName:"Englisch"},
    {code:"es", name:"Español", locale:"es-ES", deName:"Spanisch"},
    {code:"fr", name:"Français", locale:"fr-FR", deName:"Französisch"},
    {code:"it", name:"Italiano", locale:"it-IT", deName:"Italienisch"},
    {code:"pt-BR", name:"Português (Brasil)", locale:"pt-BR", deName:"brasilianisches Portugiesisch"},
    {code:"nl", name:"Nederlands", locale:"nl-NL", deName:"Niederländisch"},
    {code:"pl", name:"Polski", locale:"pl-PL", deName:"Polnisch"},
    {code:"ru", name:"Русский", locale:"ru-RU", deName:"Russisch"},
    {code:"tr", name:"Türkçe", locale:"tr-TR", deName:"Türkisch"}
  ];
  /* Review-Status je Sprache: der Build ersetzt den Platzhalter durch src/i18n/status.json ({en:{status:"reviewed"}, es:{status:"machine"}, …}) */
  var INJECTED = "__BL_I18N_STATUS__";
  var STATUS = INJECTED && typeof INJECTED === "object" ? INJECTED : {};
  var LANGS = DEFS.map(function(d){
    var s = STATUS[d.code] && STATUS[d.code].status;
    return {code:d.code, name:d.name, locale:d.locale, deName:d.deName, status: s || (d.code === "de" ? "quelle" : d.code === "en" ? "reviewed" : "machine"), von: (STATUS[d.code] && STATUS[d.code].von) || "", t: (STATUS[d.code] && STATUS[d.code].t) || ""};
  });
  var ART = BL.target === "artifact";
  var maps = {}, loadP = {}, loadedFlag = {}, readyFlag = false, reloading = false, hintShown = false;
  var missingSet = {};

  function codes(){ return DEFS.map(function(d){ return d.code; }); }
  /* Im Artifact stecken nur de und en inline (Größe); die App bietet alle zehn an */
  function offered(){ return ART ? ["de", "en"] : codes(); }
  function defOf(code){ for(var i = 0; i < DEFS.length; i++) if(DEFS[i].code === code) return DEFS[i]; return null; }
  function localeOf(code){ var d = defOf(code || active); return d ? d.locale : "en-US"; }

  /* ---------- Auswahl der Sprache ---------- */
  function pref(){
    var p = LS.get("bl.lang");
    return p && (p === "auto" || codes().indexOf(p) >= 0) ? p : "auto";
  }
  /* Sprach-Tag des Systems (de-AT, pt-PT, en-GB …) -> angebotener Code oder null */
  function matchTag(tag){
    tag = String(tag || "").replace(/_/g, "-").trim();
    if(!tag) return null;
    var low = tag.toLowerCase(), off = offered(), i;
    for(i = 0; i < off.length; i++) if(off[i].toLowerCase() === low) return off[i];
    var base = low.split("-")[0];
    if(base === "pt") return off.indexOf("pt-BR") >= 0 ? "pt-BR" : null;   /* pt-PT -> pt-BR */
    for(i = 0; i < off.length; i++) if(off[i].toLowerCase().split("-")[0] === base) return off[i];
    return null;
  }
  function systemLang(){
    var list = [];
    try{
      if(typeof navigator !== "undefined"){
        if(navigator.languages && navigator.languages.length) list = Array.prototype.slice.call(navigator.languages);
        else if(navigator.language) list = [navigator.language];
      }
    }catch(e){}
    for(var i = 0; i < list.length; i++){ var m = matchTag(list[i]); if(m) return m; }
    return "en";
  }
  function resolve(p){
    p = p || pref();
    if(p !== "auto" && offered().indexOf(p) >= 0) return p;
    return systemLang();
  }
  var active = resolve();
  try{ if(typeof document !== "undefined" && document.documentElement) document.documentElement.setAttribute("lang", active); }catch(e){}

  /* ---------- Sprachdaten ---------- */
  function register(code, map){
    if(!code || !map || typeof map !== "object") return;
    var m = maps[code] = maps[code] || {};
    Object.keys(map).forEach(function(k){ if(typeof map[k] === "string") m[k] = map[k]; });
  }
  function load(code){
    if(loadP[code]) return loadP[code];
    var p;
    if(ART || typeof fetch !== "function") p = Promise.resolve({});
    else p = fetch("i18n/" + code + ".json").then(function(r){ if(!r.ok) throw new Error("HTTP " + r.status); return r.json(); });
    loadP[code] = p.then(function(map){ register(code, map); loadedFlag[code] = true; return maps[code] || {}; })
      .catch(function(e){ console.warn("Sprachdatei " + code + " nicht geladen", e); loadedFlag[code] = true; return maps[code] || {}; });
    return loadP[code];
  }
  function neededCodes(){ var l = ["de"]; if(active !== "de") l.push("en"); if(active !== "de" && active !== "en") l.push(active); return l; }
  var ready = ART ? Promise.resolve() : Promise.all(neededCodes().map(load)).then(function(){ readyFlag = true; try{ BL.emit("i18n:ready", active); }catch(e){} });
  if(ART) readyFlag = true;
  function isReady(){ return readyFlag; }
  function whenReady(fn){ if(readyFlag) fn(); else ready.then(fn); }

  /* ---------- Übersetzen ---------- */
  function lookup(key, code){ var m = maps[code]; return m && Object.prototype.hasOwnProperty.call(m, key) ? m[key] : undefined; }
  function isNamespaced(key){ return /^[a-z][a-z0-9_]*(\.[A-Za-z0-9_\-]+)+$/.test(key); }
  var nfCache = {}, prCache = {};
  function nf(locale, o){
    var k = locale + "|" + JSON.stringify(o || {});
    if(!nfCache[k]){ try{ nfCache[k] = new Intl.NumberFormat(locale, o); }catch(e){ nfCache[k] = new Intl.NumberFormat("en-US", o); } }
    return nfCache[k];
  }
  function pluralCat(locale, n){
    if(!prCache[locale]){ try{ prCache[locale] = new Intl.PluralRules(locale); }catch(e){ prCache[locale] = new Intl.PluralRules("en-US"); } }
    return prCache[locale].select(n);
  }
  /* Ersetzt {name} und {n, plural, …}; unbekannte Platzhalter bleiben stehen */
  function format(s, params, locale){
    if(s.indexOf("{") < 0) return s;
    params = params || {};
    var out = "", i = 0, n = s.length;
    while(i < n){
      var c = s.charAt(i);
      if(c !== "{"){ out += c; i++; continue; }
      var depth = 1, j = i + 1;
      while(j < n && depth > 0){ var cj = s.charAt(j); if(cj === "{") depth++; else if(cj === "}") depth--; j++; }
      if(depth !== 0){ out += s.slice(i); break; }
      var inner = s.slice(i + 1, j - 1), m = /^\s*([A-Za-z_]\w*)\s*,\s*plural\s*,([\s\S]*)$/.exec(inner);
      if(m){
        var num = Number(params[m[1]]), body = m[2], opts = {}, k = 0;
        while(k < body.length){
          var mm = /^\s*(=\d+|[a-z]+)\s*\{/.exec(body.slice(k)); if(!mm) break;
          var st = k + mm[0].length, d2 = 1, e = st;
          while(e < body.length && d2 > 0){ var ce = body.charAt(e); if(ce === "{") d2++; else if(ce === "}") d2--; e++; }
          opts[mm[1]] = body.slice(st, e - 1); k = e;
        }
        var pick = opts["=" + num] != null ? opts["=" + num] : (opts[pluralCat(locale, num)] != null ? opts[pluralCat(locale, num)] : opts.other);
        out += pick == null ? "" : format(pick, params, locale).split("#").join(nf(locale).format(isFinite(num) ? num : 0));
      } else if(/^[A-Za-z_]\w*$/.test(inner.trim())){
        var v = params[inner.trim()];
        out += v == null ? "{" + inner + "}" : String(v);
      } else out += "{" + inner + "}";
      i = j;
    }
    return out;
  }
  function miss(key, code){ var k = code + "\u0001" + key; missingSet[k] = (missingSet[k] || 0) + 1; }
  function t(key, params, lang){
    key = String(key == null ? "" : key);
    var code = lang || active, chain = code === "de" ? ["de"] : (code === "en" ? ["en", "de"] : [code, "en", "de"]), s, hit = -1;
    for(var i = 0; i < chain.length; i++){ s = lookup(key, chain[i]); if(s !== undefined){ hit = i; break; } }
    if(hit < 0){
      s = key;
      if(code !== "de" || isNamespaced(key)) miss(key, code);
    } else if(hit > 0) miss(key, code);
    return format(s, params, localeOf(code));
  }
  /* Wie t(), aber mit eigenem Rückfalltext statt des Schlüssels und ohne Eintrag in missing() (z. B. marker.<id>, solange nur der Katalogname vorliegt) */
  function tn(key, fallback, params, lang){
    key = String(key == null ? "" : key);
    var code = lang || active, chain = code === "de" ? ["de"] : (code === "en" ? ["en", "de"] : [code, "en", "de"]);
    for(var i = 0; i < chain.length; i++){ var s = lookup(key, chain[i]); if(s !== undefined) return format(s, params, localeOf(code)); }
    return fallback;
  }
  function missing(){
    var o = {};
    Object.keys(missingSet).forEach(function(k){ var p = k.split("\u0001"); if(p[0] === active) o[p[1]] = missingSet[k]; });
    return o;
  }
  function report(){
    var m = missing(), keys = Object.keys(m).sort();
    return "# Fehlende Übersetzungen (" + active + ")\n\n" + (keys.length ? keys.map(function(k){ return "- `" + k + "` (" + m[k] + "x)"; }).join("\n") : "Keine.") + "\n";
  }

  /* ---------- Zahlen, Datum, Zeit ---------- */
  function num(x, o){
    o = o || {};
    if(x == null || x === "" || !isFinite(Number(x))) return "–";
    var f = o.d != null ? {minimumFractionDigits: o.d, maximumFractionDigits: o.d} : {maximumFractionDigits: 2};
    var s = nf(localeOf(), f).format(Number(x));
    return o.unit ? s + " " + o.unit : s;
  }
  function toDate(d){
    if(d instanceof Date) return d;
    if(typeof d === "number") return new Date(d);
    var s = String(d == null ? "" : d), m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    return m ? new Date(+m[1], +m[2] - 1, +m[3], 12) : new Date(s);
  }
  var DSTYLE = {
    short: {day:"2-digit", month:"2-digit", year:"numeric"},
    long: {day:"numeric", month:"long", year:"numeric"},
    weekday: {weekday:"long"},
    monthday: {day:"numeric", month:"short"},
    dm: {day:"2-digit", month:"2-digit"},
    short2: {day:"2-digit", month:"2-digit", year:"2-digit"},
    datetime: {day:"2-digit", month:"2-digit", year:"numeric", hour:"2-digit", minute:"2-digit"}
  };
  /* Tempo 05.12.2026: Formatierer je Sprache und Stil wiederverwenden (vorher je Aufruf neu, Listen mit vielen Datumsangaben kosteten am Handy spürbar) */
  var dfCache = {};
  function dfOf(key, opts){ var loc = localeOf(), k = loc + "|" + key; return dfCache[k] || (dfCache[k] = new Intl.DateTimeFormat(loc, opts)); }
  function date(d, style){
    var x = toDate(d); if(isNaN(x.getTime())) return "";
    try{ var st = DSTYLE[style] ? style : "short"; return dfOf("d:" + st, DSTYLE[st]).format(x); }catch(e){ return x.toLocaleDateString(); }
  }
  function time(d){
    var x = toDate(d); if(isNaN(x.getTime())) return "";
    try{ return dfOf("t", {hour:"2-digit", minute:"2-digit"}).format(x); }catch(e){ return x.toLocaleTimeString(); }
  }
  /* "heute", "gestern", "vor 3 Tagen" (Kalendertage, lokale Zeit) */
  function rel(d){
    var x = toDate(d); if(isNaN(x.getTime())) return "";
    var n = new Date(), a = new Date(n.getFullYear(), n.getMonth(), n.getDate()), b = new Date(x.getFullYear(), x.getMonth(), x.getDate());
    var days = Math.round((b - a) / 864e5);
    try{
      var f = new Intl.RelativeTimeFormat(localeOf(), {numeric: "auto"});
      if(Math.abs(days) <= 31) return f.format(days, "day");
      return f.format(Math.round(days / 30), "month");
    }catch(e){ return date(x, "short"); }
  }
  function dayName(i, style){
    try{ return dfOf("w:" + (style || "long"), {weekday: style || "long"}).format(new Date(2023, 0, 1 + (((i % 7) + 7) % 7), 12)); }catch(e){ return String(i); }
  }

  function isoDayName(n, style){ return dayName(n % 7, style); }
  /* Wochenbeginn der Sprache: 1 = Montag, 7 = Sonntag (Intl-Wochendaten, sonst Montag; Englisch und Portugiesisch (Brasilien) beginnen mit Sonntag) */
  function weekStart(){
    try{
      var L = new Intl.Locale(localeOf()), wi = typeof L.getWeekInfo === "function" ? L.getWeekInfo() : L.weekInfo;
      if(wi && wi.firstDay >= 1 && wi.firstDay <= 7) return wi.firstDay;
    }catch(e){}
    var l = String(localeOf());
    return /^en-US|^en$|^pt-BR|^pt$/.test(l) ? 7 : 1;
  }
  function list(arr){
    arr = (arr || []).map(String);
    try{ return new Intl.ListFormat(localeOf(), {style: "long", type: "conjunction"}).format(arr); }catch(e){ return arr.join(", "); }
  }

  /* ---------- Vorlagen und Oberfläche übersetzen ---------- */
  var ATTRS = ["placeholder", "aria-label", "title", "alt", "data-sheet-title", "data-title"];
  var SKIP_SEL = "[data-no-i18n],code,pre,textarea,script,style,svg,noscript";
  function norm(s){ return String(s).replace(/\s+/g, " ").trim(); }
  function srcTranslate(s){
    if(active === "de") return undefined;
    var n = norm(s); if(!n || !/[A-Za-zÀ-ɏЀ-ӿ]/.test(n)) return undefined;
    var v = lookup(n, active);
    if(v === undefined && active !== "en") v = lookup(n, "en");
    return v === undefined || v === n ? undefined : v;
  }
  function inSkip(el){ try{ return !!(el && el.closest && el.closest(SKIP_SEL)); }catch(e){ return false; } }
  function xText(node){
    var v = node.nodeValue; if(!v || !v.trim()) return;
    if(inSkip(node.parentNode)) return;
    var tr = srcTranslate(v); if(tr === undefined) return;
    node.nodeValue = v.match(/^\s*/)[0] + tr + v.match(/\s*$/)[0];
  }
  function xAttr(el, name){
    var v = el.getAttribute(name); if(!v) return;
    var tr = srcTranslate(v); if(tr !== undefined) el.setAttribute(name, tr);
  }
  function xNamed(el){
    var k = el.getAttribute("data-i18n");
    if(k && !el.children.length){ var tv = t(k); if(tv && tv !== k) el.textContent = tv; }
    var spec = el.getAttribute("data-i18n-attr");
    if(spec) spec.split(";").forEach(function(p){
      var i = p.indexOf(":"); if(i < 1) return;
      var a = p.slice(0, i).trim(), key = p.slice(i + 1).trim(), tv = t(key);
      if(a && key && tv && tv !== key) el.setAttribute(a, tv);
    });
  }
  function apply(root){
    if(!root || typeof document === "undefined") return;
    try{
      if(root.querySelectorAll) Array.prototype.forEach.call(root.querySelectorAll("[data-i18n],[data-i18n-attr]"), xNamed);
      if(root.nodeType === 1 && (root.hasAttribute("data-i18n") || root.hasAttribute("data-i18n-attr"))) xNamed(root);
      if(active === "de") return;
      if(root.nodeType === 3){ xText(root); return; }
      if(root.nodeType === 1 && inSkip(root)) return;
      var w = document.createTreeWalker(root, 1 | 4), n, texts = [], els = [];
      if(root.nodeType === 1) els.push(root);
      while((n = w.nextNode())){ if(n.nodeType === 3) texts.push(n); else els.push(n); }
      texts.forEach(xText);
      els.forEach(function(el){
        for(var i = 0; i < ATTRS.length; i++) if(el.hasAttribute(ATTRS[i]) && !inSkip(el)) xAttr(el, ATTRS[i]);
      });
    }catch(e){ console.error("BL.i18n.apply", e); }
  }
  function watch(root){
    apply(root);
    if(!root || active === "de" || root.__i18nWatch || typeof MutationObserver === "undefined") return;
    root.__i18nWatch = true;
    new MutationObserver(function(recs){
      recs.forEach(function(r){
        if(r.type === "characterData") xText(r.target);
        else if(r.type === "attributes"){ if(r.target.nodeType === 1 && !inSkip(r.target)) xAttr(r.target, r.attributeName); }
        else Array.prototype.forEach.call(r.addedNodes || [], function(nd){ if(nd.nodeType === 3) xText(nd); else if(nd.nodeType === 1) apply(nd); });
      });
    }).observe(root, {childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS});
  }

  /* ---------- Sprache wechseln und mit config/ui abgleichen ---------- */
  function reload(){ try{ location.reload(); }catch(e){} }
  function setLang(code, o){
    o = o || {};
    code = String(code || "auto");
    if(code !== "auto" && offered().indexOf(code) < 0) return Promise.reject(new Error("Sprache nicht verfügbar: " + code));
    LS.set("bl.lang", code);
    reloading = true;
    var p = BL.config && BL.config.save ? BL.config.save({lang: code}) : Promise.resolve();
    return Promise.resolve(p).catch(function(){}).then(function(){
      try{ BL.emit("lang", resolve(code)); }catch(e){}
      if(!o.noReload) reload();
      else reloading = false;
      return resolve(code);
    });
  }
  /* Von core/20-config.js nach Laden und Speichern gerufen: config/ui.lang ist die Wahrheit, bl.lang der synchrone Zwischenspeicher fürs Starten */
  function syncConfig(p){
    if(typeof p !== "string") return;
    if(p !== "auto" && codes().indexOf(p) < 0) return;
    if(LS.get("bl.lang") !== p) LS.set("bl.lang", p);
    var want = resolve(p);
    if(want !== active && !reloading && !hintShown){
      hintShown = true;
      try{ BL.emit("lang:pending", want); }catch(e){}
      try{
        if(BL.ui && BL.ui.toast) BL.ui.toast(t("lang.reloadHint"), {action: {label: t("lang.reloadNow"), onTap: reload}, ms: 12000});
      }catch(e){}
    }
  }

  /* ---------- Coach ---------- */
  function coachLine(){
    var d = defOf(active) || DEFS[0];
    if(active === "de") return "Antworte auf Deutsch.";
    return "Antworte auf " + d.deName + " (" + d.name + "), auch in Titeln und Zeilen von Vorschlags- und Eintragskarten. Werkzeug-Eingaben (Kennungen, Marker-, Übungs- und Lebensmittelnamen wie vom Werkzeug geliefert) bleiben unverändert.";
  }

  BL.i18n = {
    LANGS: LANGS, codes: codes, offered: offered, lang: function(){ return active; }, resolve: resolve, pref: pref, systemLang: systemLang, locale: localeOf,
    langName: function(code){ var d = defOf(code); return d ? d.name : String(code); },
    status: function(code){ var l = LANGS.filter(function(x){ return x.code === code; })[0]; return l ? l.status : "machine"; },
    setLang: setLang, syncConfig: syncConfig, load: load, register: register, ready: ready, isReady: isReady, whenReady: whenReady,
    t: t, tn: tn, num: num, date: date, time: time, rel: rel, dayName: dayName, isoDayName: isoDayName, weekStart: weekStart, list: list,
    apply: apply, watch: watch, missing: missing, report: report, coachLine: coachLine
  };
  BL.t = t;
})();
