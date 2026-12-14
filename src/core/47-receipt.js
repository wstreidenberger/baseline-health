/* ===================================================================
   BL.receipt – Einkaufs-Import (Paket P6, docs/ONBOARDING-PLAN.md F.3)
   Weg (b) „Einkauf per KI-Sitzung“: Prompt für eine Claude-Sitzung (Claude in Chrome liest REWE, Rückweg über propose_import), Knopf in Ernährung.
   Weg (a) „Bon-PDF einlesen“: PDF wählen, Text lokal lesen (pdf.js, nur App-Build, geladen beim ersten Import), Zeilen erkennen, Vorschau mit Häkchen und
   Basis-DB-Abgleich, erst „Übernehmen“ schreibt einkaeufe/* (über BL.importer.commit) und legt per BL.nutri.adopt fehlende lebensmittel/<id> an.
   Datenschutz: kein Netzwerk im PDF-Weg, die PDF bleibt im Arbeitsspeicher (nie gespeichert); es wird nur Text gelesen, Adressen und Nummern werden nicht übernommen.

   LAYOUTS (Annahmen, nicht an echten Belegen geprüft – vor Release mit echten PDFs prüfen):
     rewe_ebon       Artikelzeile „NAME   PREIS A|B“, Mengenzeile darunter „2 Stk x 1,29“ bzw. „0,456 kg x 2,99 EUR/kg“, Zeile „SUMME EUR …“ beendet die Positionen
     rewe_rechnung   GESCHÄTZT (kein Beispiel vorhanden): Tabellenzeilen „Kategorie | Artikel | Menge | Einzelpreis | Gesamtpreis“ (Spalten per Zahlenmuster erkannt)
     lidl_bon        EXPERIMENTELL: an einem Papierbon (11/2026) geprüft, der digitale Lidl-Plus-Bon ist ungeprüft. Menge in der Artikelzeile („Name 1,49 x 3 4,47 A“) oder
                     Gewicht in der Folgezeile, Rabattzeilen („Lidl Plus Rabatt“, „Preisvorteil“, „Rabatt …“) gehören zum Artikel davor, Artikelnummer im Namen = Nicht-Lebensmittel,
                     dazu die kleine Wortliste LIDL_NONFOOD (Gefrierbeutel, Folie, Backpapier, Kerze, Batterie, Servietten, Streichhölzer)
   Unbekanntes Layout liefert ok:false mit Hinweis, nie Müll.

   Schnittstelle (BL.receipt)
     register({typ, shop, quelleKey, quelleDe, experimentell, detect(text)->boolean, parse(text)->{…}})   Parser eintragen (Paket B1); detect/parse laufen die Eintragung der Reihe nach ab,
                             eingebaut sind REWE Rechnung, Lidl Bon, REWE eBon (in dieser Reihenfolge); gleiche typ ersetzt. Kaufland und Lidl Plus sind NICHT gebaut (erst mit echten Beispielbons).
     parsers()               -> [{typ, shop, experimentell}]
     detect(text)            -> typ des ersten passenden Parsers (eingebaut "rewe_ebon" | "rewe_rechnung" | "lidl_bon") oder null
     parse(text)             -> {ok, typ, shop, quelle, experimentell, datum, zeilen:[{name, menge, einheit:"Stück"|"kg"|"g", preis, gesamt, packung_g?, packung_ml?, packung_stk?, kategorie?}],
                                 summe, positionen_summe, ausgelassen:[{name, gesamt, grund}], hinweise:[Text], codes:[Schlüssel]}   (rein, deterministisch, ohne Netz)
     rows(res, datum?)       -> Zeilen im Format von propose_import (kind "einkaeufe")
     importText(text, {root?}) -> Promise<{ok, res, sheet?}>   Testhaken und Kern: parst und öffnet das Vorschau-Blatt
     fromFile(file, {root?}) -> Promise   file: Eintrag von BL.files.pickFiles({as:"blob"}), Blob oder File; liest die PDF lokal und ruft importText
     fromShared(file, {root?}) -> Promise   Teilen-Ziel (Android): file = {uri, name, mimeType} aus dem Ereignis "shareReceived" von Cap.ShareTarget (Kopie im App-Cache, wird nach dem Lesen gelöscht)
                                 oder ein Blob/File/{base64}; öffnet danach wie fromFile das Vorschau-Blatt
     pdfText(arrayBuffer)    -> Promise<string>   Textzeilen aus pdf.js (Zeilen nach y gruppiert, Spalten mit zwei Leerzeichen getrennt)
     kiPrompt() / kiStart(root)   Weg (b): Prompt-Text; Tippen öffnet Claude (verbunden) oder kopiert den Prompt
     assignSheet(root, einkauf) -> Promise<{ok, ref?, abbruch?}>   Suchblatt „Zuordnen“ für eine Zeile in einkaeufe/<id>: schreibt lebensmittel_ref und merkt die Zuordnung (BL.nutri.alias)
     pickFood(root, o)       -> Promise<{ref,name} | {basis:{id,name,score}} | {keine:true} | null>   Suchblatt (Vorschau-Blatt und Tab Einkäufe)
     available()             true im App-Build (nicht Artifact)
   =================================================================== */
BL.receipt = (function(){
  "use strict";
  var ART = BL.target === "artifact";

  /* ---------- kleine Helfer ---------- */
  function T(key, params, de){
    var s = key;
    try{ if(BL.t) s = BL.t(key, params); }catch(e){}
    if(s && s !== key) return s;
    s = String(de == null ? key : de);
    if(params) Object.keys(params).forEach(function(k){ s = s.split("{" + k + "}").join(String(params[k])); });
    return s;
  }
  function esc(s){ return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){ return {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]; }); }
  function r2(x){ return Math.round(x * 100) / 100; }
  function num(s){ return Number(String(s).replace(/\./g, "").replace(",", ".")); }
  function fmt(x){ return (Math.round(Number(x) * 100) / 100).toFixed(2).replace(".", ","); }
  function fmtQty(x){ return String(Math.round(Number(x) * 1000) / 1000).replace(".", ","); }
  function fold(s){
    s = String(s == null ? "" : s).toLowerCase().replace(/ß/g, "ss").replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue");
    try{ s = s.normalize("NFD").replace(/[̀-ͯ]/g, ""); }catch(e){}
    return s.replace(/[^a-z0-9]+/g, " ").trim();
  }
  function lastMoney(line){
    var m = String(line).match(/-?\d{1,5}(?:\.\d{3})*,\d{2}/g);
    return m ? num(m[m.length - 1]) : null;
  }
  function isoDate(d, mo, y){
    d = +d; mo = +mo; y = +y; if(y < 100) y += 2000;
    var t = new Date(Date.UTC(y, mo - 1, d));
    if(y < 2000 || y > 2100 || t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return null;
    return y + "-" + (mo < 10 ? "0" : "") + mo + "-" + (d < 10 ? "0" : "") + d;
  }
  /* GROSSBUCHSTABEN-Namen (Kassenbon) in Wortschreibung bringen, „500G“ -> „500g“; gemischte Schreibung bleibt */
  function niceName(s){
    s = String(s).replace(/\s+/g, " ").trim();
    if(s && s === s.toUpperCase() && /[A-ZÄÖÜ]{2}/.test(s)){
      s = s.toLowerCase().replace(/(^|[\s\-\/(])([a-zäöüß])/g, function(m, a, b){ return a + b.toUpperCase(); });
      s = s.replace(/(\d)\s?(G|Kg|Ml|L)\b/g, function(m, d, u){ return d + u.toLowerCase(); });
    }
    return s;
  }
  /* Packungsgröße aus dem Namen: letzte Angabe „500g“, „1,5 l“, „1kg“; „10er“ / „6 Stück“ -> Stückzahl */
  function packung(name){
    var o = {}, re = /(\d+(?:[.,]\d+)?)\s*(kg|g|ml|l)\b/gi, m, last = null;
    while((m = re.exec(name))) last = m;
    if(last){
      var v = Number(last[1].replace(",", ".")), u = last[2].toLowerCase();
      if(u === "g") o.packung_g = v; else if(u === "kg") o.packung_g = Math.round(v * 1000 * 1000) / 1000;
      else if(u === "ml") o.packung_ml = v; else o.packung_ml = Math.round(v * 1000 * 1000) / 1000;
    }
    var s = /(\d+)\s*(?:er\b|st(?:ück|k)\b)/i.exec(name);
    if(s && +s[1] > 1 && +s[1] <= 100) o.packung_stk = +s[1];
    return o;
  }

  /* ---------- Nicht-Lebensmittel, Pfand, Gebühren, Rabatte ---------- */
  var RC_NONFOOD = /pfand|leergut|tragetasche|t[üu]te\b|bonus|rabatt|gutschein|coupon|payback|tasche\b|einkaufstasche|liefergeb|servicegeb|lieferpauschale|mindermengen|trinkgeld|versandkosten|preisvorteil|taschent|toilettenpapier|k[üu]chenrolle|sp[üu]lmittel|waschmittel|m[üu]llbeutel|m[üu]llsack|zahnpasta|zahnb[üu]rste|shampoo|duschgel|batterie|blumenstrau|zeitschrift|kerze\b/i;
  var RC_NONFOOD_CAT = /^(haushalt|blumen|pflanzen|drogerie|kosmetik|k[öo]rperpflege|tierbedarf|tiernahrung|reinigung|waschen|garten|elektro|schreibwaren|zeitschriften|spielwaren|tabak|b[üu]robedarf)/i;
  /* Nur Lidl-Bon (lidl_bon): kleine, bewusst enge Wortliste für Nicht-Lebensmittel, die am Papierbon als Artikel stehen (Gefrierbeutel, Folie, Backpapier, Kerze, Batterie, Servietten, Streichhölzer).
     Bewusst keine allgemeinen Wörter wie „Beutel“ (Teebeutel, Kochbeutel Reis sind Lebensmittel). Erweitern nur mit einem echten Bon als Beleg. */
  var LIDL_NONFOOD = /gefrierbeut|frischhaltebeut|frischhaltefol|alufol|klarsichtfol|\bfolie\b|backpapier|kerze|batterie|servietten|streichh[öo]lz/i;
  function nonFoodReason(name, gesamt, kat, typ){
    if(gesamt < 0) return "rabatt";
    if(typ === "lidl_bon" && LIDL_NONFOOD.test(name)) return "nonfood";
    if(/-\d{6,}\s*$/.test(name)) return "nonfood"; /* Lidl-Artikelnummer am Namensende (Nicht-Lebensmittel) */
    if(/pfand|leergut/i.test(name)) return "pfand";
    if(/liefergeb|servicegeb|lieferpauschale|mindermengen|trinkgeld|versandkosten|tragetasche|t[üu]te\b|tasche\b/i.test(name)) return "gebuehr";
    if(RC_NONFOOD.test(name) || (typeof IM_NONFOOD !== "undefined" && IM_NONFOOD.test(name))) return "nonfood";
    if(kat && RC_NONFOOD_CAT.test(kat)) return "nonfood";
    return null;
  }

  /* ---------- Erkennung und Parser-Registrierung (B1) ---------- */
  var PARSERS = [];
  function parserOf(typ){
    for(var i = 0; i < PARSERS.length; i++) if(PARSERS[i].typ === typ) return PARSERS[i];
    return null;
  }
  /** Parser eintragen. -> typ. Ein vorhandener typ wird ersetzt (Reihenfolge bleibt), ein neuer kommt ans Ende. */
  function register(p){
    if(!p || typeof p.typ !== "string" || !p.typ || typeof p.detect !== "function" || typeof p.parse !== "function") throw new Error("BL.receipt.register: typ, detect und parse sind Pflicht");
    var e = {typ: p.typ, shop: String(p.shop == null ? "" : p.shop), quelleKey: String(p.quelleKey || ""), quelleDe: String(p.quelleDe || ""), experimentell: !!p.experimentell, detect: p.detect, parse: p.parse};
    var i = PARSERS.indexOf(parserOf(p.typ));
    if(i >= 0) PARSERS[i] = e; else PARSERS.push(e);
    return e.typ;
  }
  function parsers(){ return PARSERS.map(function(e){ return {typ: e.typ, shop: e.shop, experimentell: e.experimentell}; }); }
  function detect(text){
    var t = String(text == null ? "" : text);
    for(var i = 0; i < PARSERS.length; i++){
      var ok = false;
      try{ ok = !!PARSERS[i].detect(t); }catch(e){ ok = false; }
      if(ok) return PARSERS[i].typ;
    }
    return null;
  }

  function textLines(text){
    return String(text == null ? "" : text).replace(/\r/g, "").split("\n").map(function(l){ return l.replace(/[   ]/g, " ").replace(/\s+$/, ""); }).filter(function(l){ return l.trim(); });
  }
  function Ctx(typ){
    this.typ = typ; this.hints = []; this.codes = [];
  }
  Ctx.prototype.hint = function(code, params){
    this.codes.push(code);
    this.hints.push(T("rcpt.h." + code, params));
  };

  function finish(c, o){
    var src = parserOf(c.typ);
    return {ok: !!o.ok, typ: c.typ, shop: src ? src.shop : "", quelle: src ? T(src.quelleKey, null, src.quelleDe) : "", experimentell: !!(src && src.experimentell),
      datum: o.datum || "", zeilen: o.zeilen || [], summe: o.summe == null ? null : o.summe, positionen_summe: o.positionen_summe == null ? null : o.positionen_summe,
      ausgelassen: o.ausgelassen || [], hinweise: c.hints, codes: c.codes};
  }
  function fail(typ, code, params){
    var c = new Ctx(typ); c.hint(code, params);
    return finish(c, {ok: false});
  }

  /* gleiche Stückzeilen (Name und Einzelpreis) zusammenfassen; sonst würde der Importer die zweite als Dublette abwählen */
  function mergeItems(items, c){
    var out = [], idx = {}, merged = 0;
    items.forEach(function(it){
      var k = it.einheit === "Stück" ? fold(it.name) + "|" + it.preis : null;
      if(k && idx[k] !== undefined){
        var t = out[idx[k]]; t.menge += it.menge; t.gesamt = r2(t.gesamt + it.gesamt); merged++;
        if(it.rabatt != null || t.rabatt != null) t.rabatt = r2((t.rabatt || 0) + (it.rabatt || 0));
      }else{
        if(k) idx[k] = out.length;
        out.push(it);
      }
    });
    if(merged) c.hint("merged", {n: merged});
    return out;
  }
  function split(items, c){
    var keep = [], aus = [];
    items.forEach(function(it){
      var why = nonFoodReason(it.name, it.gesamt, it.kategorie, c && c.typ);
      if(why) aus.push({name: it.name, gesamt: it.gesamt, grund: why});
      else keep.push(it);
    });
    keep = mergeItems(keep, c);
    keep.forEach(function(it){
      var p = packung(it.name); Object.keys(p).forEach(function(k){ it[k] = p[k]; });
      it.menge = Math.round(it.menge * 1000) / 1000;
    });
    return {zeilen: keep, ausgelassen: aus};
  }

  /* ---------- Kassenbon (REWE eBon, Lidl) ---------- */
  var STOP = /^\s*(?:SUMME|Summe|zu zahlen|Zu zahlen|ZU ZAHLEN|Gesamtbetrag|GESAMTBETRAG)\b/;
  /* „Name Einzelpreis x Menge Gesamt Kennzeichen“ (Menge in derselben Zeile, Lidl und andere Papierbons) */
  var POSQ = /^(.*?\S)\s+(\d{1,4},\d{2})\s*(?:€|EUR)?\s*[x×]\s*(\d{1,3})\s+(-?\d{1,4},\d{2})\s*([ABCD*])\s*$/;
  /* Rabattzeile (nur Lidl): ohne Steuerkennzeichen, negativer Betrag; gehört zum Artikel davor */
  var RAB = /^\s*(Lidl Plus Rabatt|Preisvorteil|Rabatt\b.*?|Coupon\b.*?)\s+(-\d{1,4},\d{2})\s*([ABCD*])?\s*$/i;
  var POS = /^(.*?\S)\s+(-?\d{1,4},\d{2})\s*([ABCD*])\s*$/;
  var QTY = /^\s*(\d{1,3})\s*(?:Stk\.?|St\.?|Stück)?\s*[x×]\s*(\d{1,4},\d{2})\s*(?:EUR|€)?(?:\s+(-?\d{1,4},\d{2})\s*([ABCD*])?)?\s*$/i;
  var WGT = /^\s*(\d{1,3},\d{1,3})\s*kg\s*[x×]\s*(\d{1,4},\d{2})\s*(?:(?:EUR|€)\s*\/\s*kg)?(?:\s+(-?\d{1,4},\d{2})\s*([ABCD*])?)?\s*$/i;
  function findDate(text){
    var m = /(?:^|[^\d])(\d{2})\.(\d{2})\.(\d{4}|\d{2})(?!\d)/.exec(text);
    return m ? isoDate(m[1], m[2], m[3]) : null;
  }
  function parseBon(text, typ){
    var c = new Ctx(typ), L = textLines(text), items = [], pending = null, attach = -1, stopSum = null, stopped = false, sumAll = 0, i;
    for(i = 0; i < L.length; i++){
      var ln = L[i], q, m;
      if(STOP.test(ln)){ stopSum = lastMoney(ln); stopped = true; break; }
      if(typ === "lidl_bon" && (m = RAB.exec(ln))){
        if(!items.length){ c.hint("unlesbar", {zeile: ln.trim().slice(0, 60)}); continue; }
        var li = items[items.length - 1], rb = Math.abs(num(m[2]));
        li.rabatt = r2((li.rabatt || 0) + rb); li.gesamt = r2(li.gesamt - rb); sumAll -= rb;
        if(li.gesamt < 0){ c.hint("rabatt_minus", {name: li.name}); sumAll -= li.gesamt; li.gesamt = 0; }
        continue;
      }
      var wasPending = pending, wasAttach = attach; pending = null; attach = -1;
      q = WGT.exec(ln); var isW = !!q;
      if(!q) q = QTY.exec(ln);
      if(q){
        var menge = isW ? num(q[1]) : parseInt(q[1], 10), ep = num(q[2]), tot = q[3] != null ? num(q[3]) : null;
        if(tot != null && wasPending){
          items.push({name: wasPending, menge: menge, einheit: isW ? "kg" : "Stück", preis: ep, gesamt: tot});
          sumAll += tot;
        }else if(tot == null && wasAttach >= 0){
          var it = items[wasAttach];
          if(Math.abs(menge * ep - it.gesamt) <= (isW ? 0.02 : 0.015)){ it.menge = menge; it.einheit = isW ? "kg" : "Stück"; it.preis = ep; }
          else c.hint("menge", {name: it.name});
        }else{
          c.hint("unlesbar", {zeile: ln.trim().slice(0, 60)});
        }
        continue;
      }
      m = POSQ.exec(ln);
      if(m && /[A-Za-zÄÖÜäöüß]{2}/.test(m[1])){
        var pq = num(m[2]), qn = parseInt(m[3], 10), tt = num(m[4]);
        if(Math.abs(qn * pq - tt) > 0.015){ c.hint("menge", {name: m[1].trim()}); items.push({name: m[1].trim(), menge: 1, einheit: "Stück", preis: tt, gesamt: tt}); }
        else items.push({name: m[1].trim(), menge: qn, einheit: "Stück", preis: pq, gesamt: tt});
        sumAll += tt; attach = items.length - 1;
        continue;
      }
      m = POS.exec(ln);
      if(m && /[A-Za-zÄÖÜäöüß]{2}/.test(m[1])){
        var g = num(m[2]);
        items.push({name: m[1].trim(), menge: 1, einheit: "Stück", preis: g, gesamt: g});
        sumAll += g; attach = items.length - 1;
        continue;
      }
      if(/[A-Za-zÄÖÜäöüß]{3}/.test(ln) && ln.trim().length <= 60 && !/^[\s\-=*_.]+$/.test(ln)) pending = ln.trim();
    }
    if(!items.length) return fail(typ, "layout_bon");
    items.forEach(function(it){ it.name = niceName(it.name); });
    var sp = split(items, c);
    var datum = findDate(text);
    if(!datum) c.hint("kein_datum");
    sumAll = r2(sumAll);
    if(!stopped || stopSum == null) c.hint("keine_summe");
    else if(Math.abs(sumAll - stopSum) > 0.02) c.hint("summe", {positionen: fmt(sumAll), beleg: fmt(stopSum)});
    if(!sp.zeilen.length) c.hint("nur_nonfood");
    if(typ === "lidl_bon") c.hint("lidl_exp");
    return finish(c, {ok: sp.zeilen.length > 0, datum: datum, zeilen: sp.zeilen, summe: stopSum, positionen_summe: sumAll, ausgelassen: sp.ausgelassen});
  }

  /* ---------- Rechnung REWE (Online-Bestellung) – Layout geschätzt ---------- */
  /* Artikel Menge Einzelpreis Gesamtpreis, Preise mit oder ohne „€“, optional Steuersatz am Ende */
  var RECH = /^(.*?\S)\s+(\d{1,3}(?:,\d{1,3})?)\s+(\d{1,4},\d{2})\s*(?:€|EUR)?\s+(\d{1,5},\d{2})\s*(?:€|EUR)?(?:\s+\d{1,2}(?:,\d{1,2})?\s*%?)?(?:\s+[A-D])?\s*$/;
  var KAT_PREFIX = /^(Käse,\s*Eier\s*&\s*Molkerei|Obst\s*&\s*Gemüse|Fleisch\s*&\s*Fisch|Getränke|Tiefkühl|Haushalt|Drogerie|Tierbedarf|Blumen)\s+(?=\S)/i;
  var HEAD = /^\s*(?:Kategorie\b|Artikel\b|Bezeichnung\b|Pos\b)/i;
  var TOTALS = [/(?:Rechnungsbetrag|Gesamtbetrag|Endbetrag|Gesamtsumme|Zu zahlen)\b[^\d\-]*(-?\d{1,5},\d{2})/i, /\bSumme\b[^\d\-]*(-?\d{1,5},\d{2})\s*(?:€|EUR)?\s*$/i];
  function parseRechnung(text){
    var typ = "rewe_rechnung", c = new Ctx(typ), L = textLines(text), items = [], i, prev = null, sumAll = 0;
    for(i = 0; i < L.length; i++){
      var ln = L[i], m = RECH.exec(ln);
      if(m && !HEAD.test(ln)){
        var head = m[1], qty = num(m[2]), ep = num(m[3]), g = num(m[4]), kat = "", name = head;
        var cols = head.split(/\t| {2,}/).map(function(x){ return x.trim(); }).filter(Boolean);
        if(cols.length >= 2){ kat = cols[0]; name = cols.slice(1).join(" "); }
        else{ var kp = KAT_PREFIX.exec(head); if(kp){ kat = kp[1]; name = head.slice(kp[0].length); } }
        if(!/[A-Za-zÄÖÜäöüß]{2}/.test(name)) { prev = null; continue; }
        if(Math.abs(qty * ep - g) > 0.02){ c.hint("menge", {name: name}); qty = 1; ep = g; }
        prev = {name: name.trim(), menge: qty, einheit: "Stück", preis: ep, gesamt: g, kategorie: kat};
        if(!kat) delete prev.kategorie;
        items.push(prev); sumAll += g;
        continue;
      }
      /* umgebrochener Artikelname: Folgezeile ohne Preise, beginnt klein oder mit Ziffer */
      if(prev && !/\d,\d{2}/.test(ln) && /^\s*[a-zäöüß0-9]/.test(ln) && ln.trim().length <= 40 && !HEAD.test(ln)){ prev.name += " " + ln.trim(); continue; }
      prev = null;
    }
    if(!items.length) return fail(typ, "layout_rechnung");
    var sp = split(items, c);
    var dm = /(Rechnungsdatum|Lieferdatum|Bestelldatum)\s*:?\s*(\d{2})\.(\d{2})\.(\d{4}|\d{2})/i.exec(text), datum = dm ? isoDate(dm[2], dm[3], dm[4]) : null;
    if(!datum){ datum = findDate(text); }
    if(!datum) c.hint("kein_datum");
    var total = null, k, mm;
    for(k = 0; k < TOTALS.length && total == null; k++){
      for(i = L.length - 1; i >= 0; i--){
        if(/zwischensumme/i.test(L[i])) continue;
        mm = TOTALS[k].exec(L[i]);
        if(mm){ total = num(mm[1]); break; }
      }
    }
    sumAll = r2(sumAll);
    if(total == null) c.hint("keine_summe");
    else if(Math.abs(sumAll - total) > 0.02) c.hint("summe", {positionen: fmt(sumAll), beleg: fmt(total)});
    if(!sp.zeilen.length) c.hint("nur_nonfood");
    c.hint("rechnung_exp");
    return finish(c, {ok: sp.zeilen.length > 0, datum: datum, zeilen: sp.zeilen, summe: total, positionen_summe: sumAll, ausgelassen: sp.ausgelassen});
  }

  /* Ergebnis eines eingetragenen Parsers auf die feste Form bringen (fehlende Felder aus der Eintragung, Listen immer als Liste) */
  function complete(res, e){
    res = res && typeof res === "object" ? res : {};
    return {ok: !!res.ok, typ: res.typ || e.typ, shop: res.shop != null ? res.shop : e.shop, quelle: res.quelle || T(e.quelleKey, null, e.quelleDe),
      experimentell: res.experimentell != null ? !!res.experimentell : e.experimentell, datum: res.datum || "", zeilen: Array.isArray(res.zeilen) ? res.zeilen : [],
      summe: res.summe == null ? null : res.summe, positionen_summe: res.positionen_summe == null ? null : res.positionen_summe,
      ausgelassen: Array.isArray(res.ausgelassen) ? res.ausgelassen : [], hinweise: Array.isArray(res.hinweise) ? res.hinweise : [], codes: Array.isArray(res.codes) ? res.codes : []};
  }
  function parse(text){
    var t = String(text == null ? "" : text);
    if(!t.trim()) return fail(null, "leer");
    var typ = detect(t);
    if(!typ) return fail(null, "unbekannt");
    var e = parserOf(typ), res;
    try{ res = e.parse(t); }catch(err){ return fail(typ, "parser_fehler"); }
    return complete(res, e);
  }
  /* eingebaute Parser (Reihenfolge wie bisher: Rechnung vor den Bons) */
  register({typ: "rewe_rechnung", shop: "REWE", quelleKey: "rcpt.src.rechnung", quelleDe: "REWE Rechnung (PDF)",
    detect: function(t){ return /rewe/i.test(t) && /rechnung/i.test(t) && /rechnungs-?\s?(?:nummer|nr)|\bPN\d{6,}/i.test(t); },
    parse: function(t){ return parseRechnung(t); }});
  register({typ: "lidl_bon", shop: "Lidl", quelleKey: "rcpt.src.lidl", quelleDe: "Lidl Kassenbon (PDF)", experimentell: true,
    detect: function(t){ return /lidl/i.test(t) && /lidl\s*plus|kassenbon|lidl sagt danke|zu zahlen/i.test(t); },
    parse: function(t){ return parseBon(t, "lidl_bon"); }});
  register({typ: "rewe_ebon", shop: "REWE", quelleKey: "rcpt.src.ebon", quelleDe: "REWE eBon (PDF)",
    detect: function(t){ return /rewe/i.test(t) && /ebon|bon-?\s?nr|beleg-?\s?nr|\bSUMME\b/i.test(t); },
    parse: function(t){ return parseBon(t, "rewe_ebon"); }});
  /** Zeilen im Format von propose_import (kind "einkaeufe") */
  function rows(res, datum){
    return (res && res.zeilen || []).map(function(z){
      return {datum: datum || res.datum || "", shop: res.shop, artikel: z.name, menge: z.menge, einheit: z.einheit, gesamtpreis: z.gesamt};
    });
  }

  /* ---------- PDF-Text (pdf.js, nur App-Build, lokal) ---------- */
  var pdfjsP = null;
  function available(){ return !ART; }
  function loadPdfjs(){
    if(ART) return Promise.reject(new Error("pdf.js gibt es nur in der App"));
    if(pdfjsP) return pdfjsP;
    pdfjsP = import("./vendor/pdfjs/pdf.min.mjs").then(function(m){
      try{ m.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdfjs/pdf.worker.min.mjs", document.baseURI).href; }catch(e){}
      return m;
    }, function(e){ pdfjsP = null; throw e; });
    return pdfjsP;
  }
  /** Textstücke einer Seite zu Zeilen: nach y gruppiert (Toleranz 2 pt), nach x sortiert; große Lücken werden zu zwei Leerzeichen (Spaltentrenner) */
  function itemsToLines(items){
    var rows = [];
    items.forEach(function(it){
      if(!it || typeof it.str !== "string" || !it.str.trim() || !it.transform) return;
      var x = it.transform[4], y = it.transform[5], row = null, k;
      for(k = 0; k < rows.length; k++){ if(Math.abs(rows[k].y - y) <= 2){ row = rows[k]; break; } }
      if(!row){ row = {y: y, parts: []}; rows.push(row); }
      row.parts.push({x: x, w: it.width || 0, s: it.str, size: Math.abs(it.transform[0]) || 8});
    });
    rows.sort(function(a, b){ return b.y - a.y; });
    return rows.map(function(row){
      row.parts.sort(function(a, b){ return a.x - b.x; });
      var out = "", end = null;
      row.parts.forEach(function(p){
        if(end !== null){
          var gap = p.x - end;
          if(gap > p.size * 1.6) out = out.replace(/\s+$/, "") + "  ";
          else if(gap > p.size * 0.12 && !/\s$/.test(out) && !/^\s/.test(p.s)) out += " ";
        }
        out += p.s;
        end = p.x + p.w;
      });
      return out.replace(/\s+$/, "");
    }).filter(Boolean);
  }
  async function pdfText(buf){
    var pdfjs = await loadPdfjs();
    var task = pdfjs.getDocument({data: new Uint8Array(buf), isEvalSupported: false, disableFontFace: true, useSystemFonts: false, verbosity: 0});
    var doc = await task.promise, out = [], p;
    try{
      for(p = 1; p <= Math.min(doc.numPages, 8); p++){
        var page = await doc.getPage(p), tc = await page.getTextContent();
        out.push(itemsToLines(tc.items).join("\n"));
        try{ page.cleanup(); }catch(e){}
      }
    }finally{ try{ await doc.destroy(); }catch(e){} }
    return out.join("\n");
  }

  /* ---------- Weg (b): Einkauf per KI-Sitzung ---------- */
  function kiPrompt(){ return T("cloud.hand.prompt.einkauf"); }
  function openLink(url){ try{ (BL.files.openApp || BL.files.openUrl)(url).catch(function(){}); }catch(e){} }
  function toast(text, kind, ms){ try{ BL.ui.toast(text, {kind: kind, ms: ms || 7000}); }catch(e){} }
  /** Verbunden (Baseline Cloud angemeldet): Claude mit dem Prompt öffnen. Sonst: Prompt in die Zwischenablage und Hinweis. */
  async function kiStart(){
    var prompt = kiPrompt(), conn = false;
    try{ conn = !!(BL.handoff && BL.handoff.connected && BL.handoff.connected()); }catch(e){}
    if(conn && BL.cloud && BL.cloud.links){
      var url = BL.cloud.links.claudeNew(prompt);
      openLink(url);
      try{ var cs = BL.cloud.state(); if(cs && !cs.syncing) BL.cloud.sync({reason: "chat"}).catch(function(){}); }catch(e){}
      toast(T("cloud.hand.einkauf.toast"), "ok", 9000);
      return {ok: true, mode: "connector", url: url};
    }
    var ok = false;
    try{ ok = await BL.files.copyText(prompt); }catch(e){}
    toast(ok ? T("cloud.hand.einkauf.kopiert") : T("cloud.hand.einkauf.fehler"), ok ? "ok" : "bad", 9000);
    return {ok: ok, mode: "clipboard", copied: ok};
  }

  /* ---------- Weg (a): Vorschau-Blatt ---------- */
  var STYLE = "<style>.rc-h{display:grid;gap:8px}.rc-h label{display:grid;gap:4px;font-size:.85rem}.rc-list{margin:12px 0;display:grid;gap:2px}" +
    ".rc-row{display:grid;grid-template-columns:auto 1fr;gap:10px;align-items:start;padding:10px 4px;border-top:1px solid var(--line,rgba(128,128,128,.25));min-height:44px}" +
    ".rc-row:first-child{border-top:0}.rc-row input[type=checkbox]{width:22px;height:22px;margin:2px 0 0}.rc-t{display:grid;gap:2px;min-width:0}" +
    ".rc-t b{overflow-wrap:anywhere}.rc-t small{color:var(--muted,inherit);opacity:.8}.rc-b{display:flex;gap:8px;align-items:center;font-size:.85rem;margin-top:4px}" +
    ".rc-b input{width:20px;height:20px}.rc-act{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}.rc-aus{font-size:.85rem;opacity:.85}" +
    ".rc-gem{font-weight:600}.rc-pk{display:grid;gap:8px}.rc-res{display:grid;gap:2px;margin:8px 0}.rc-res button{text-align:left;display:grid;gap:2px;min-height:44px;padding:8px 10px}" +
    ".rc-res small{opacity:.8}.rc-h2{font-size:.8rem;opacity:.8;margin:6px 0 0}</style>";
  function rootOf(o){
    var r = o && o.root; if(r) return r;
    try{ r = BL.nav.root("er"); }catch(e){}
    return r || null;
  }
  function failSheet(root, res){
    var html = "<p>" + esc(T("rcpt.fail.text")) + "</p>" + (res.hinweise.length ? "<ul>" + res.hinweise.map(function(h){ return "<li>" + esc(h) + "</li>"; }).join("") + "</ul>" : "") +
      '<p class="note">' + esc(T("rcpt.fail.ki")) + "</p>";
    return BL.ui.sheet(root, {title: T("rcpt.fail.title"), html: html});
  }

  /* ---------- Suchblatt „Lebensmittel zuordnen“ (Vorschau-Blatt und Tab Einkäufe) ---------- */
  async function loadLmDocs(){
    var out = [];
    try{ var s = await BL.store(""), snap = await s.collection("lebensmittel").get(); (snap.docs || []).forEach(function(d){ if(d.exists !== false){ var x = d.data() || {}; x.id = d.id; out.push(x); } }); }catch(e){}
    return out;
  }
  /** o: {artikel, kandidaten:[{quelle,id,name,score}], eigene:[Lebensmittel-Dokumente], keine:Boolean (Knopf „Keine Zuordnung“)}
      -> {ref, name} (eigenes Lebensmittel) | {basis:{id, name, score}} | {keine:true} | null (abgebrochen) */
  function pickFood(root, o){
    o = o || {};
    return new Promise(function(resolve){
      var done = false, shown = [];
      function finish(v, h){ if(done) return; done = true; resolve(v); if(h) h.close(); }
      var h = BL.ui.sheet(root, {title: T("rcpt.pick.title"), onClose: function(){ if(!done){ done = true; resolve(null); } }, html: STYLE +
        '<div class="rc-pk"><p class="note">' + esc(T("rcpt.pick.for", {artikel: o.artikel || ""})) + '</p>' +
        '<label>' + esc(T("rcpt.pick.suche")) + '<input class="input" type="search" data-rc="q" autocomplete="off" aria-label="' + esc(T("rcpt.pick.suche")) + '"></label>' +
        '<div class="rc-h2" data-rc="rh"></div><div class="rc-res" data-rc="res"></div>' +
        (o.keine ? '<div class="rc-act"><button class="btn ghost" type="button" data-rc="keine">' + esc(T("rcpt.pick.keine")) + "</button></div>" : "") + "</div>"});
      var body = h.body, q = function(k){ return body.querySelector('[data-rc="' + k + '"]'); };
      function line(r){
        var jp = r.je_portion, kc = jp && jp.kcal != null ? " · " + fmtQty(jp.kcal) + " kcal" : "";
        return '<button class="btn ghost" type="button" data-rc-i="' + shown.indexOf(r) + '"><b>' + esc(r.name) + "</b><small>" + esc(T(r.quelle === "eigen" ? "rcpt.pick.eigen" : "rcpt.pick.basis")) + esc(kc) + "</small></button>";
      }
      function paint(){
        var term = q("q").value.trim(), list;
        if(term && BL.nutri && BL.nutri.search){ try{ list = BL.nutri.search(term, {eigene: o.eigene || [], limit: 12}); }catch(e){ list = []; } q("rh").textContent = list.length ? "" : T("rcpt.pick.nichts"); }
        else{ list = o.kandidaten || []; q("rh").textContent = list.length ? T("rcpt.pick.vorschlaege") : T("rcpt.pick.tippen"); }
        shown = list;
        q("res").innerHTML = list.map(line).join("");
      }
      body.addEventListener("input", function(e){ if(e.target.matches && e.target.matches('[data-rc="q"]')) paint(); });
      body.addEventListener("click", function(e){
        var b = e.target.closest && e.target.closest("[data-rc-i]");
        if(b){
          var r = shown[+b.getAttribute("data-rc-i")]; if(!r) return;
          if(r.quelle === "basis"){
            finish({basis: {id: r.id, name: r.name, score: null}}, h);
          }else finish({ref: r.id, name: r.name}, h);
          return;
        }
        if(e.target.closest && e.target.closest('[data-rc="keine"]')) finish({keine: true}, h);
      });
      paint();
    });
  }
  /** Tab Einkäufe, Knopf „Zuordnen“: Suchblatt für eine bestehende Zeile (einkaeufe/<id>); schreibt lebensmittel_ref und merkt die Zuordnung */
  async function assignSheet(root, ek){
    ek = ek || {};
    root = root || rootOf({});
    if(!root || !ek.id) return {ok: false, grund: "eingabe"};
    var lm = await loadLmDocs(), kand = [];
    try{ if(BL.nutri && BL.nutri.suggest) kand = BL.nutri.suggest(ek.artikel || "", {eigene: lm, limit: 3}); }catch(e){}
    var c = await pickFood(root, {artikel: ek.artikel, kandidaten: kand, eigene: lm, keine: false});
    if(!c || c.keine) return {ok: false, abbruch: true};
    var ref = c.ref;
    if(c.basis){
      var ad = await BL.nutri.adopt(c.basis.id);
      if(!ad || !ad.ok){ toast(T("rcpt.error", {meldung: (ad && ad.grund) || "?"}), "bad", 7000); return {ok: false, grund: ad && ad.grund}; }
      ref = ad.id;
    }
    var s = await BL.store("");
    await s.doc("einkaeufe/" + ek.id).update({lebensmittel_ref: ref});
    try{ await BL.nutri.alias.remember(ek.shop, ek.artikel, ref); }catch(e){ console.warn("Bon-Zuordnung nicht gemerkt", e); }
    toast(T("rcpt.zugeordnet", {artikel: ek.artikel}), "ok", 5000);
    return {ok: true, ref: ref};
  }

  async function openPreview(root, res){
    var today = new Date(), todayIso = isoDate(today.getDate(), today.getMonth() + 1, today.getFullYear());
    var st = {datum: res.datum || "", v: [], v0: [], on: {}, basis: {}, choice: {}};
    var h = BL.ui.sheet(root, {title: T("rcpt.sheet.title"), html: STYLE +
      '<div class="rc-h"><div class="note" data-rc="meta"></div><p class="note">' + esc(T("rcpt.privacy")) + '</p><label>' + esc(T("rcpt.date")) + '<input class="input" type="date" data-rc="date" max="' + todayIso + '" value="' + esc(st.datum) + '"></label></div>' +
      '<div data-rc="notes"></div><div class="rc-list" data-rc="list"></div><div class="rc-aus" data-rc="aus"></div>' +
      '<div class="rc-act"><button class="btn primary" type="button" data-rc="apply"></button><button class="btn ghost" type="button" data-rc="cancel">' + esc(T("rcpt.cancel")) + "</button></div>"});
    var body = h.body, q = function(k){ return body.querySelector('[data-rc="' + k + '"]'); };
    var busy = false;

    /* Zeile nach manueller Wahl herrichten (st.choice[i]) und mit einem vorhandenen eigenen Lebensmittel verknüpfen statt ein zweites anzulegen */
    function decorate(r, i){
      var c = st.choice[i];
      if(c){
        if(c.ref){ r.lebensmittel_ref = c.ref; r._manuell = true; delete r._basisVorschlag; delete r._aliasTreffer; delete r._refVorschlag; }
        else if(c.basis){ r.lebensmittel_ref = ""; r._manuell = true; r._basisVorschlag = c.basis; delete r._aliasTreffer; delete r._refVorschlag; }
        else if(c.keine){
          if(r._aliasTreffer) r._aliasEntfernt = true;
          r.lebensmittel_ref = ""; delete r._basisVorschlag; delete r._aliasTreffer; delete r._refVorschlag;
        }
      }
      if(r._basisVorschlag && !r.lebensmittel_ref){
        var bn = fold(r._basisVorschlag.name);
        Object.keys(st.lm || {}).some(function(id){
          var l = st.lm[id];
          if(l.basis_id === r._basisVorschlag.id || fold(l.name) === bn){ r.lebensmittel_ref = id; return true; }
          return false;
        });
      }
      if(r._basisVorschlag && !r.lebensmittel_ref) st.basis[i] = true; else delete st.basis[i];
      return r;
    }
    async function validate(){
      var v = await BL.importer.validate("einkaeufe", rows(res, st.datum), {});
      st.warn = v.warnungen || []; st.on = {}; st.basis = {};
      st.v0 = v.rows.map(function(r){ return JSON.parse(JSON.stringify(r)); });
      st.v = v.rows;
      st.v.forEach(function(r, i){
        st.on[i] = r._status === "neu";
        decorate(r, i);
      });
    }
    function refName(r){
      var lm = st.lm && st.lm[r.lebensmittel_ref]; return lm ? (lm.name || r.lebensmittel_ref) : r.lebensmittel_ref;
    }
    function paint(){
      var n = st.v.filter(function(r, i){ return st.on[i]; }).length, dupN = st.v.filter(function(r){ return r._status === "dublette"; }).length;
      q("meta").textContent = [res.quelle, st.datum || T("rcpt.nodate"), T("rcpt.n.zeilen", {n: res.zeilen.length}), res.summe != null ? T("rcpt.summe", {summe: fmt(res.summe)}) : ""].filter(Boolean).join(" · ");
      var notes = "";
      if(dupN) notes += '<p class="msg warn">' + esc(T("rcpt.dup.warn", {n: dupN, m: st.v.length, datum: st.datum, shop: res.shop})) + "</p>";
      res.hinweise.forEach(function(x){ notes += '<p class="note">' + esc(x) + "</p>"; });
      q("notes").innerHTML = notes;
      q("list").innerHTML = st.v.map(function(r, i){
        var z = res.zeilen[i] || {}, sub = fmtQty(r.menge) + " " + (r.einheit || "") + " · " + fmt(r.gesamtpreis) + " EUR";
        var extra = "";
        if(r._status === "dublette") extra += "<small>" + esc(T("rcpt.row.dublette")) + "</small>";
        if(r._status === "fehler") extra += "<small>" + esc(r._fehler || "") + "</small>";
        if(r.lebensmittel_ref) extra += r._aliasTreffer ? '<small class="rc-gem">' + esc(T("rcpt.row.gemerkt", {name: refName(r)})) + "</small>" : "<small>" + esc(T("rcpt.row.ref", {name: refName(r)})) + "</small>";
        var bas = "";
        if(r._basisVorschlag && !r.lebensmittel_ref){
          bas = '<label class="rc-b"><input type="checkbox" data-rc-basis="' + i + '"' + (st.basis[i] ? " checked" : "") + ">" +
            esc(r._basisVorschlag.score == null ? T("rcpt.row.basis.manuell", {name: r._basisVorschlag.name}) : T("rcpt.row.basis", {name: r._basisVorschlag.name, pct: Math.round(r._basisVorschlag.score * 100)})) + "</label>";
        }
        var wahl = "";
        if(r._status !== "fehler"){
          var leer = !r.lebensmittel_ref && !r._basisVorschlag;
          wahl = '<div><button class="btn ghost sm" type="button" data-rc-pick="' + i + '">' + esc(T(leer ? "rcpt.row.waehlen" : "rcpt.row.aendern")) + "</button></div>";
        }
        return '<div class="rc-row"><input type="checkbox" data-rc-on="' + i + '"' + (st.on[i] ? " checked" : "") + (r._status === "fehler" ? " disabled" : "") + ' aria-label="' + esc(r.artikel) + '">' +
          '<div class="rc-t"><b>' + esc(r.artikel) + "</b><small>" + esc(sub) + "</small>" + extra + bas + wahl + "</div></div>";
      }).join("");
      q("aus").textContent = res.ausgelassen.length ? T("rcpt.aus", {n: res.ausgelassen.length, liste: res.ausgelassen.slice(0, 6).map(function(a){ return a.name; }).join(", ")}) : "";
      var ap = q("apply");
      ap.textContent = n ? T("rcpt.apply", {n: n}) : T("rcpt.apply.none");
      ap.disabled = busy || !n || !st.datum;
    }
    async function loadLm(){
      st.lm = {};
      try{ var s = await BL.store(""), snap = await s.collection("lebensmittel").get(); (snap.docs || []).forEach(function(d){ if(d.exists !== false){ var x = d.data() || {}; st.lm[d.id] = {name: x.name, basis_id: x.basis_id}; } }); }catch(e){}
    }
    await loadLm(); st.lmDocs = await loadLmDocs(); await validate(); paint();
    body.addEventListener("click", async function(e){
      var pb = e.target.closest && e.target.closest("[data-rc-pick]");
      if(!pb) return;
      var i = +pb.getAttribute("data-rc-pick"), r = st.v[i]; if(!r) return;
      var c = await pickFood(root, {artikel: r.artikel, kandidaten: r._basisKandidaten || [], eigene: st.lmDocs, keine: true});
      if(!c) return;
      st.choice[i] = c;
      st.v[i] = decorate(JSON.parse(JSON.stringify(st.v0[i])), i);
      paint();
    });

    body.addEventListener("change", async function(e){
      var t = e.target;
      if(t.matches('[data-rc="date"]')){
        st.datum = t.value; await validate(); paint(); return;
      }
      var a = t.getAttribute && t.getAttribute("data-rc-on"), b = t.getAttribute && t.getAttribute("data-rc-basis");
      if(a != null){ st.on[a] = t.checked; paint(); }
      if(b != null){ st.basis[b] = t.checked; }
    });
    q("cancel").addEventListener("click", function(){ h.close(); });
    q("apply").addEventListener("click", async function(){
      if(busy) return;
      busy = true; paint();
      try{
        var picked = [];
        st.v.forEach(function(r, i){
          if(!st.on[i]) return;
          r._status = "neu";
          if(r._basisVorschlag && !r.lebensmittel_ref) r._basisUebernehmen = !!st.basis[i];
          picked.push(r);
        });
        var out = await BL.importer.commit("einkaeufe", picked, {quelle: res.quelle});
        h.close();
        toast(out.basis ? T("rcpt.done.basis", {n: out.geschrieben, m: out.basis}) : T("rcpt.done", {n: out.geschrieben}), "ok", 6000);
        st.result = out;
        state.last = out;
      }catch(err){
        busy = false; paint();
        toast(T("rcpt.error", {meldung: String((err && err.message) || err)}), "bad", 7000);
      }
    });
    return h;
  }
  var state = {last: null};

  /** Testhaken und Kern: Text parsen, Vorschau öffnen. Bei unbekanntem Layout erscheint ein Hinweisblatt, es wird nichts gespeichert. */
  async function importText(text, o){
    o = o || {};
    var res = parse(text), root = rootOf(o);
    if(!root) throw new Error("BL.receipt: kein Bereich zum Anzeigen (BL.nav.root('er'))");
    if(!res.ok){ var fs = failSheet(root, res); return {ok: false, res: res, sheet: fs}; }
    var sh = await openPreview(root, res);
    return {ok: true, res: res, sheet: sh};
  }
  async function toBuffer(file){
    if(file && file.blob && file.blob.arrayBuffer) return file.blob.arrayBuffer();
    if(file && file.arrayBuffer) return file.arrayBuffer();
    if(file && file.base64 && BL.files) return BL.files.base64ToBlob(file.base64, "application/pdf").arrayBuffer();
    if(file instanceof ArrayBuffer) return file;
    throw new Error("Datei nicht lesbar");
  }
  async function fromFile(file, o){
    o = o || {};
    var root = rootOf(o);
    if(!root) throw new Error("BL.receipt: kein Bereich zum Anzeigen");
    var text;
    try{ text = await pdfText(await toBuffer(file)); }
    catch(e){
      var c = new Ctx(null); c.hint("pdf_fehler", {meldung: String((e && e.message) || e).slice(0, 120)});
      var r0 = finish(c, {ok: false}); failSheet(root, r0);
      return {ok: false, res: r0};
    }
    return importText(text, o);
  }
  /** Knopf „Bon-PDF einlesen“: Dateiwahl (nur PDF), danach fromFile */
  async function pdfStart(root){
    if(ART) return {ok: false, reason: "artifact"};
    var list = await BL.files.pickFiles({types: ["application/pdf"], as: "blob"});
    if(!list || !list.length) return {ok: false, reason: "abbruch"};
    toast(T("rcpt.busy"), "", 3000);
    return fromFile(list[0], {root: root});
  }

  /* ---------- Teilen-Ziel (nur Android-App): PDF aus der REWE-App oder einer Dateien-App ---------- */
  function isPdfShared(f){ return !!f && (/pdf/i.test(String(f.mimeType || f.type || "")) || /\.pdf$/i.test(String(f.name || ""))); }
  /** Liest die vom Teilen-Plugin im App-Cache abgelegte Kopie und löscht sie sofort wieder (die PDF soll nicht liegen bleiben). */
  async function readSharedCopy(f){
    var C = window.Cap, path = String(f.uri || ""), data;
    if(!C || !C.Filesystem) throw new Error("Datei nicht lesbar");
    if(path.indexOf("file://") === 0) path = path.slice(7);
    try{ data = await C.Filesystem.readFile({path: path}); }
    finally{ try{ await C.Filesystem.deleteFile({path: path}); }catch(e){} }
    if(!data || typeof data.data !== "string") throw new Error("Datei nicht lesbar");
    return {base64: data.data};
  }
  async function fromShared(file, o){
    var src = file;
    if(file && typeof file.uri === "string" && !file.arrayBuffer && !file.base64) src = await readSharedCopy(file);
    return fromFile(src, o);
  }
  async function waitRoot(){
    var i, r;
    for(i = 0; i < 40; i++){ try{ r = BL.nav.root("er"); }catch(e){ r = null; } if(r) return r; await new Promise(function(res){ setTimeout(res, 100); }); }
    return null;
  }
  /** Ereignis "shareReceived": nur die erste PDF wird eingelesen; bei App-Sperre erst nach dem Entsperren. */
  async function onShared(ev){
    var files = (ev && ev.files) || [], pdfs = files.filter(isPdfShared);
    if(!pdfs.length){ toast(T("rcpt.share.keinpdf"), "bad"); return {ok: false, reason: "keine_pdf"}; }
    if(pdfs.length > 1) toast(T("rcpt.share.mehrere"), "", 5000);
    try{ if(BL.lock && BL.lock.gate) await BL.lock.gate(); }catch(e){}
    try{ BL.nav.go("ernaehrung"); }catch(e){}
    var root = await waitRoot();
    if(!root){ toast(T("rcpt.error", {meldung: "Bereich nicht verfügbar"}), "bad"); return {ok: false, reason: "root"}; }
    toast(T("rcpt.busy"), "", 3000);
    return fromShared(pdfs[0], {root: root});
  }
  var shareOn = false;
  function initShare(){
    var C = window.Cap;
    if(shareOn || ART || !C || !C.isNative || !C.ShareTarget || !C.ShareTarget.addListener) return;
    shareOn = true;
    try{
      C.ShareTarget.addListener("shareReceived", function(ev){
        onShared(ev).catch(function(e){ console.warn("Bon-PDF (Teilen)", e); toast(T("rcpt.error", {meldung: String((e && e.message) || e)}), "bad", 7000); });
      });
    }catch(e){ shareOn = false; }
  }

  /* ---------- Einträge in Ernährung (Slot Tab Einkäufe und Plus-Blatt) ---------- */
  var registered = false;
  function registerSlots(){
    if(registered || ART || !BL.ui || !BL.ui.ext) return;
    registered = true;
    ["ernaehrung:einkaeufe:actions", "ernaehrung:einkauf:quellen"].forEach(function(slot){
      BL.ui.ext.add(slot, {id: "rcpt-ki", bereich: "health", order: 60, icon: "coach", label: function(){ return T("rcpt.ki.label"); }, sub: function(){ return T("rcpt.ki.sub"); },
        onTap: function(root){ kiStart(root).catch(function(e){ console.warn("Einkauf per KI-Sitzung", e); }); }});
      BL.ui.ext.add(slot, {id: "rcpt-pdf", bereich: "health", order: 61, icon: "import", label: function(){ return T("rcpt.pdf.label"); }, sub: function(){ return T("rcpt.pdf.sub"); },
        onTap: function(root){ pdfStart(root).catch(function(e){ console.warn("Bon-PDF", e); toast(T("rcpt.error", {meldung: String((e && e.message) || e)}), "bad", 7000); }); }});
    });
  }
  try{
    BL.on("app:ready", registerSlots);
    BL.on("app:ready", initShare);
    if(BL.ui && BL.ui.ext) registerSlots();
  }catch(e){}

  return {
    available: available, register: register, parsers: parsers, detect: detect, parse: parse, assignSheet: assignSheet, pickFood: pickFood, rows: rows, importText: importText, fromFile: fromFile, fromShared: fromShared, onShared: onShared, initShare: initShare, pdfText: pdfText, itemsToLines: itemsToLines,
    kiPrompt: kiPrompt, kiStart: kiStart, pdfStart: pdfStart, packung: packung, last: function(){ return state.last; }
  };
})();
