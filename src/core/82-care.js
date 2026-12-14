/* ===================================================================
   Haut & Pflege: Daten und Logik (Plan 1.8, P1; Vertrag in docs/PLAN-1.8-PFLEGE.md Abschnitt 11). Besitzer: P1.
   BL.care   Produkte, Routinen, Fälligkeit, Erledigt-Log, Tages-Blatt
   Collections (alle in KNOWN): pf_produkte/{id}, pf_img/{produktId}, pf_routinen/{id}, pf_log/{datum}_{routine}[_{slot}]
   Reine Funktionen (ohne Speicher): normProdukt, normRoutine, isDue, dueList, dayStatus, chipState, calcCells, rowStats, logId, keyOf, parseKey, rhythmusText, Labels.
   Fälligkeit liest zusätzlich ctx.logs (Liste von pf_log-Dokumenten), wenn der Rhythmus es braucht (Intervall ab letzter Erledigung, Bedarf);
   dayStatus und calcCells setzen ctx.logs selbst, isDue/dueList nur, wenn der Aufrufer es im ctx mitgibt.
   Schreibende Funktionen laufen nacheinander (serial), werfen Error mit .code ("invalid_argument", "not_found", "too_large", "no_store") und .feld, und melden BL.emit("care", {datum, routine, slot, id}).
   Kein Auto-Füllen (Entscheidung 07.11.2026), keine Verknüpfung mit Supps & Meds, keine Bewertung von Inhaltsstoffen. Texte: Namensraum care.* (parts/care.*.json).
   Zahlen-Schritt (RM-1211 R1): schritte[i].zahl = {label, min (0), max (999), richtung ("runter" | "hoch"), ampel?: [a, b]}; pf_log/{…}.werte = {<schrittId>: ganze Zahl}.
   Ampel: zwei Grenzen a <= b teilen die ganzen Zahlen in drei Bänder: bis a, a+1 bis b, über b. Richtung "runter" (weniger ist besser, Standard): grün, gelb, rot; "hoch": rot, gelb, grün.
   Ein Zahlen-Schritt gilt als erledigt, sobald ein Wert gespeichert ist (die Zahl 0 ist ein Wert); log({werte: {id: null}}) löscht den Wert und macht den Schritt wieder offen.
   Reine Hilfen: normZahl, ampelOf, zahlNext, zahlVerlauf, zahlTage, zahlStepper (Markup für Karte und Tages-Blatt).
   =================================================================== */
(function(){
  "use strict";
  var U = BL.util.day, ymd = U.ymd, isYmd = U.isYmd, addDays = U.addDays, dayDiff = U.dayDiff, isoWeekday = U.isoWeekday, slugify = U.slugify;
  var STELLEN = ["gesicht", "koerper", "haare", "zaehne", "sonstiges"];
  var TYPEN = ["creme", "serum", "reiniger", "sonnenschutz", "shampoo", "spuelung", "zahnpasta", "deo", "oel", "sonstiges"];
  var SLOTS = ["morgens", "abends"];
  var RHYTHMEN = ["taeglich", "wochentage", "intervall", "ereignis"];
  var EREIGNISSE = ["training", "bedarf"];
  var STATUS = ["aktiv", "pausiert", "archiviert"];
  var INCI_QUELLEN = ["foto_ki", "manuell", "leer"];
  var MAX_SCHRITTE = 20, MAX_INCI = 150, MAX_BILD = 240 * 1024, MAX_THUMB = 12 * 1024, MAX_TAGE_ZURUECK = 365;

  /* ---------- Hilfen ---------- */
  function t(k, p){ try{ return BL.t ? BL.t(k, p) : k; }catch(e){ return k; } }
  function esc(s){ return BL.ui && BL.ui.esc ? BL.ui.esc(s) : String(s == null ? "" : s).replace(/[&<>"']/g, function(c){ return {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]; }); }
  function fail(code, msg, feld){ var e = new Error(msg || code); e.code = code; if(feld) e.feld = feld; return e; }
  function bad(feld, key, p){ return fail("invalid_argument", t(key, p), feld); }
  function str(x, max){ var s = x == null ? "" : String(x).replace(/\s+/g, " ").trim(); return max && s.length > max ? s.slice(0, max).trim() : s; }
  function isObj(x){ return !!x && typeof x === "object" && !Array.isArray(x); }
  /* Name des Bereichs (Standard übersetzt oder selbst vergeben) */
  function modName(){ try{ return BL.nav.labelOf("pflege"); }catch(e){ return t("module.pflege"); } }
  function fdate(s, style){ try{ return BL.i18n && BL.i18n.date ? BL.i18n.date(s, style || "short") : s; }catch(e){ return s; } }
  function db(){ return BL.store(""); }
  function rowsOf(snap){ return (snap && snap.docs ? snap.docs : []).filter(function(d){ return d.exists !== false; }).map(function(d){ return Object.assign({id: d.id}, d.data()); }); }
  async function allDocs(d, coll){ return rowsOf(await d.collection(coll).get()); }
  async function oneDoc(d, path){ var s = await d.doc(path).get(); return s && s.exists ? s.data() : null; }
  var chain = Promise.resolve();
  function serial(fn){ var r = chain.then(fn, fn); chain = r.catch(function(){}); return r; }
  var ALNUM = "abcdefghijklmnopqrstuvwxyz0123456789";
  function rnd(n){ var s = ""; while(s.length < n) s += ALNUM.charAt(Math.floor(Math.random() * ALNUM.length)); return s; }
  function uniq(a){ return a.filter(function(x, i){ return a.indexOf(x) === i; }); }
  function inList(list, x){ return list.indexOf(x) >= 0; }
  function sortSlots(a){ return SLOTS.filter(function(s){ return a.indexOf(s) >= 0; }); }

  /* ---------- Labels ---------- */
  function stelleLabel(k){ return inList(STELLEN, k) ? t("care.stelle." + k) : String(k == null ? "" : k); }
  function typLabel(k){ return inList(TYPEN, k) ? t("care.typ." + k) : String(k == null ? "" : k); }
  function slotLabel(k){ return inList(SLOTS, k) ? t("care.slot." + k) : ""; }
  function slotsText(slots){
    slots = sortSlots(slots || []);
    return !slots.length ? "" : slots.length === 2 ? t("care.slot.beide") : slotLabel(slots[0]);
  }
  function rhythmusText(r){
    var h = r && r.rhythmus || {}, st = slotsText(h.slots), out;
    if(h.art === "taeglich") out = st ? t("care.rh.taeglich.s", {slots: st}) : t("care.rh.taeglich");
    else if(h.art === "wochentage"){
      var tage = (h.tage || []).slice().sort(function(a, b){ return a - b; }).map(function(d){ return t("care.wtag." + d); }).join(", ");
      out = st ? t("care.rh.wochentage.s", {tage: tage, slots: st}) : tage;
    } else if(h.art === "intervall"){
      out = h.anker === "start" ? t("care.rh.intervall.start", {n: h.alle_tage, datum: fdate(startOf(r), "dm")}) : t("care.rh.intervall.letzte", {n: h.alle_tage});
      if(st) out += " " + st;
    } else if(h.art === "ereignis") out = t("care.rh.ereignis." + (h.ereignis === "training" ? "training" : "bedarf"));
    else out = "";
    return out;
  }

  /* ---------- Normalisierung ---------- */
  function splitList(x){
    if(Array.isArray(x)) return x;
    return String(x == null ? "" : x).split(/[\n\r,;]+/);
  }
  /* Produkt (Collection pf_produkte). Kein Feld sp_item (Entscheidung 07.11.2026). */
  function normProdukt(doc){
    doc = isObj(doc) ? doc : {};
    var name = str(doc.name, 120);
    if(!name) throw bad("name", "care.err.produktName");
    var stellen = [];
    (Array.isArray(doc.stellen) ? doc.stellen : []).forEach(function(s){
      if(!inList(STELLEN, s)) throw bad("stellen", "care.err.stelle", {stelle: String(s)});
      if(stellen.indexOf(s) < 0) stellen.push(s);
    });
    if(!stellen.length) throw bad("stellen", "care.err.stelleLeer");
    stellen = STELLEN.filter(function(s){ return stellen.indexOf(s) >= 0; });
    var inci = splitList(doc.inci).map(function(x){ return str(x, 80); }).filter(Boolean).slice(0, MAX_INCI);
    var quelle = inList(INCI_QUELLEN, doc.inci_quelle) ? doc.inci_quelle : "manuell";
    if(!inci.length) quelle = "leer"; else if(quelle === "leer") quelle = "manuell";
    var thumb = null;
    if(typeof doc.thumb === "string" && /^data:image\//.test(doc.thumb)){
      if(doc.thumb.length > MAX_THUMB) throw fail("too_large", t("care.err.thumb"), "thumb");
      thumb = doc.thumb;
    }
    var ts = isFinite(doc.t) && typeof doc.t === "number" ? doc.t : Date.now();
    return {name: name, marke: str(doc.marke, 60), typ: inList(TYPEN, doc.typ) ? doc.typ : "sonstiges", stellen: stellen, inci: inci, inci_quelle: quelle,
      rx: doc.rx === true, status: inList(STATUS, doc.status) ? doc.status : "aktiv", thumb: thumb, hat_bild: doc.hat_bild === true,
      notiz: String(doc.notiz == null ? "" : doc.notiz).trim().slice(0, 1000), erstellt: typeof doc.erstellt === "string" && doc.erstellt ? doc.erstellt : new Date(ts).toISOString(),
      t: ts, quelle: doc.quelle === "import" ? "import" : "app"};
  }
  function normRhythmus(h){
    if(!isObj(h) || !inList(RHYTHMEN, h.art)) throw bad("rhythmus", "care.err.rhythmus");
    var slots = [];
    (Array.isArray(h.slots) ? h.slots : []).forEach(function(s){
      if(!inList(SLOTS, s)) throw bad("rhythmus", "care.err.slot", {slot: String(s)});
      if(slots.indexOf(s) < 0) slots.push(s);
    });
    slots = sortSlots(slots);
    if(h.art === "taeglich") return {art: "taeglich", slots: slots};
    if(h.art === "wochentage"){
      var tage = uniq((Array.isArray(h.tage) ? h.tage : []).map(Number)).filter(function(x){ return x === Math.floor(x) && x >= 1 && x <= 7; });
      if(!tage.length || tage.length !== uniq(h.tage.map(Number)).length) throw bad("rhythmus", "care.err.tage");
      return {art: "wochentage", tage: tage.sort(function(a, b){ return a - b; }), slots: slots};
    }
    if(h.art === "intervall"){
      var n = Number(h.alle_tage);
      if(!(n === Math.floor(n) && n >= 2 && n <= 365)) throw bad("rhythmus", "care.err.alleTage");
      return {art: "intervall", alle_tage: n, anker: h.anker === "start" ? "start" : "letzte", slots: slots};
    }
    if(!inList(EREIGNISSE, h.ereignis)) throw bad("rhythmus", "care.err.ereignis");
    return {art: "ereignis", ereignis: h.ereignis, slots: slots};
  }
  /* Zahl eines Schritts (RM-1211 R1). null/undefined/false = kein Zahlen-Schritt (Rückgabe null). Ungültiges wirft einen Fehler mit Feld „schritte“. */
  function intOrNull(x){
    if(x == null || x === "") return null;
    var n = typeof x === "number" ? x : (typeof x === "string" && /^\s*-?\d+\s*$/.test(x) ? Number(x) : NaN);
    return isFinite(n) && n === Math.floor(n) ? n : NaN;
  }
  function normZahl(z){
    if(z == null || z === false) return null;
    if(!isObj(z)) throw bad("schritte", "care.err.zahl");
    var label = str(z.label, 80);
    if(!label) throw bad("schritte", "care.err.zahlLabel");
    var mn = z.min == null || z.min === "" ? 0 : intOrNull(z.min), mx = z.max == null || z.max === "" ? 999 : intOrNull(z.max);
    if(mn !== mn || mx !== mx || mn === null || mx === null || mn < -99999 || mx > 99999 || mn >= mx) throw bad("schritte", "care.err.zahlGrenzen");
    var richtung = z.richtung == null || z.richtung === "" ? "runter" : z.richtung;
    if(richtung !== "runter" && richtung !== "hoch") throw bad("schritte", "care.err.zahlRichtung");
    var out = {label: label, min: mn, max: mx, richtung: richtung};
    if(z.ampel != null){
      var a = Array.isArray(z.ampel) && z.ampel.length === 2 ? [intOrNull(z.ampel[0]), intOrNull(z.ampel[1])] : null;
      if(!a || a[0] === null || a[1] === null || a[0] !== a[0] || a[1] !== a[1] || a[0] > a[1]) throw bad("schritte", "care.err.zahlAmpel");
      out.ampel = a;
    }
    return out;
  }
  /* Ampel-Stufe eines Werts: "gruen" | "gelb" | "rot"; null ohne Ampel oder ohne Wert. Bänder: bis a (3), a+1 bis b (4 bis 10), über b (11). */
  function ampelOf(zahl, v){
    if(!zahl || !Array.isArray(zahl.ampel) || typeof v !== "number" || !isFinite(v)) return null;
    var a = zahl.ampel[0], b = zahl.ampel[1], band = v <= a ? 0 : v <= b ? 1 : 2;
    return (zahl.richtung === "hoch" ? ["rot", "gelb", "gruen"] : ["gruen", "gelb", "rot"])[band];
  }
  /* Plus/Minus: Ausgangswert cur (Zahl oder null/leer); dir +1 oder -1. Leer + Plus -> min + 1 (erster Strich), leer + Minus -> min (Null zählen); immer in min..max */
  function zahlNext(zahl, cur, dir){
    var mn = zahl && typeof zahl.min === "number" ? zahl.min : 0, mx = zahl && typeof zahl.max === "number" ? zahl.max : 999, v;
    if(typeof cur !== "number" || !isFinite(cur)) v = dir > 0 ? mn + 1 : mn;
    else v = cur + (dir > 0 ? 1 : -1);
    return Math.max(mn, Math.min(mx, v));
  }
  /* Wert eines Schritts aus einem Log-Dokument (Zahl oder null) */
  function wertOf(l, stepId){ var w = l && isObj(l.werte) ? l.werte[stepId] : null; return typeof w === "number" && isFinite(w) ? w : null; }
  /* Werte eines Zahlen-Schritts je Tag: {datum: Zahl}; mehrere Einträge am Tag (Morgens/Abends): der zuletzt gespeicherte gilt */
  function zahlTage(routineId, stepId, logs){
    var out = {}, tt = {};
    (logs || []).forEach(function(l){
      if(!l || l.routine !== routineId || !isYmd(l.datum) || l.uebersprungen === true) return;
      var w = wertOf(l, stepId); if(w === null) return;
      var t = typeof l.t === "number" ? l.t : 0;
      if(!(l.datum in out) || t >= tt[l.datum]){ out[l.datum] = w; tt[l.datum] = t; }
    });
    return out;
  }
  /* Verlauf eines Zahlen-Schritts: {zahl, n, punkte (alt -> neu, höchstens `max`, Standard 12), letzte (neu -> alt), mittel4 (Mittel der letzten 4 Einträge, eine Nachkommastelle) | null} */
  function zahlVerlauf(routine, stepId, logs, opts){
    var st = (routine && routine.schritte || []).filter(function(x){ return x.id === stepId; })[0], zahl = st && st.zahl || null;
    var tage = zahlTage(routine && routine.id, stepId, logs), ds = Object.keys(tage).sort(), max = opts && opts.max > 0 ? opts.max : 12;
    var alle = ds.map(function(d){ return {datum: d, wert: tage[d], stufe: ampelOf(zahl, tage[d])}; });
    var last4 = alle.slice(-4), mittel = last4.length ? Math.round(last4.reduce(function(a, p){ return a + p.wert; }, 0) / last4.length * 10) / 10 : null;
    var punkte = alle.slice(-max);
    return {zahl: zahl, n: alle.length, punkte: punkte, letzte: punkte.slice().reverse(), mittel4: mittel, mittel4_n: last4.length};
  }
  function istZahl(r, stepId){ var st = (r && r.schritte || []).filter(function(x){ return x.id === stepId; })[0]; return !!(st && st.zahl); }

  /* Eingabe-Markup für einen Zahlen-Schritt (Karte in Haut & Pflege und Tages-Blatt): <li class="cz"> mit Beschriftung, Einstufung als Text (Pill mit Wort, nie Farbe allein),
     Minus / Feld / Plus (je 44 px) und „Wert löschen“. o: {key, step, wert (Zahl|null), aus (Boolean: Eintrag ausgelassen)}. Styles: .cz* in shell/components.css.
     Ereignisse behandelt zahlEvent: Klick auf [data-zact], Änderung am [data-zin]. */
  var czUid = 0;
  function ampelText(stufe){ return stufe ? t("care.zahl." + stufe) : ""; }
  function zahlHtml(o){
    var s = o.step || {}, z = s.zahl || {}, v = typeof o.wert === "number" && isFinite(o.wert) && !o.aus ? o.wert : null, id = "cz" + (++czUid), stufe = ampelOf(z, v);
    var dis = o.aus ? " disabled" : "", at = ' data-zk="' + esc(o.key) + '" data-zs="' + esc(s.id) + '"';
    var pill = v === null ? '<span class="cz-st">' + esc(t("care.zahl.leer")) + "</span>" : (stufe ? '<span class="pill ' + (stufe === "gruen" ? "ok" : stufe === "gelb" ? "warn" : "bad") + ' cz-st">' + esc(ampelText(stufe)) + "</span>" : "");
    return '<li class="cz"><div class="cz-top"><span class="cz-lab" id="' + id + 'L">' + esc(z.label || s.text || "") + "</span>" + pill + "</div>" +
      '<div class="cz-ctl"><button type="button" class="cz-b" data-zact="-1"' + at + dis + ' aria-label="' + esc(t("care.zahl.minus", {label: z.label || ""})) + '">&minus;</button>' +
      '<input class="input cz-n" id="' + id + '" type="text" inputmode="' + (z.min < 0 ? "text" : "numeric") + '" autocomplete="off" enterkeyhint="done" data-zin' + at + ' data-min="' + z.min + '" data-max="' + z.max + '" value="' + (v === null ? "" : v) + '" placeholder="&ndash;" aria-labelledby="' + id + 'L"' + dis + ">" +
      '<button type="button" class="cz-b" data-zact="1"' + at + dis + ' aria-label="' + esc(t("care.zahl.plus", {label: z.label || ""})) + '">+</button>' +
      (v === null ? "" : '<button type="button" class="cz-x" data-zact="clear"' + at + dis + ' aria-label="' + esc(t("care.zahl.loeschen", {label: z.label || ""})) + '">' + esc(t("care.zahl.loeschenKurz")) + "</button>") + "</div>" +
      (s.hinweis ? '<small class="cz-h">' + esc(s.hinweis) + "</small>" : "") + "</li>";
  }
  /* Ereignis aus der Zahlen-Eingabe lesen: {key, st, wert (Zahl|null), el, ungueltig?: true, min, max} oder null, wenn das Ereignis nicht zu einem Zahlenfeld gehört.
     Klick auf Minus/Plus setzt das Feld sofort (mehrere Taps hintereinander zählen weiter), „clear“ leert es. */
  function zahlEvent(e){
    var b = e.target && e.target.closest && e.target.closest("[data-zact]"), inp;
    if(e.type === "click" && b){
      var row = b.closest(".cz"); inp = row && row.querySelector("[data-zin]"); if(!inp) return null;
      var z = {min: Number(inp.getAttribute("data-min")), max: Number(inp.getAttribute("data-max"))}, act = b.getAttribute("data-zact"), w;
      if(act === "clear") w = null;
      else { var cur = /^-?\d+$/.test(inp.value.trim()) ? Number(inp.value.trim()) : null; w = zahlNext(z, cur, act === "1" ? 1 : -1); }
      inp.value = w === null ? "" : String(w);
      return {key: b.getAttribute("data-zk"), st: b.getAttribute("data-zs"), wert: w, el: inp};
    }
    inp = e.target && e.target.closest && e.target.closest("[data-zin]");
    if(e.type === "change" && inp){
      var raw = inp.value.trim(), mn = Number(inp.getAttribute("data-min")), mx = Number(inp.getAttribute("data-max")), out = {key: inp.getAttribute("data-zk"), st: inp.getAttribute("data-zs"), el: inp, min: mn, max: mx};
      if(raw === "") out.wert = null;
      else if(/^-?\d+$/.test(raw) && Number(raw) >= mn && Number(raw) <= mx) out.wert = Number(raw);
      else { out.wert = null; out.ungueltig = true; }
      return out;
    }
    return null;
  }

  /* Routine (Collection pf_routinen). seit darf nicht nach heute liegen; Schritt-IDs bleiben, fehlende oder doppelte werden vergeben. */
  function normRoutine(doc){
    doc = isObj(doc) ? doc : {};
    var name = str(doc.name, 60);
    if(!name) throw bad("name", "care.err.routineName");
    var stellen = [];
    (Array.isArray(doc.stellen) ? doc.stellen : []).forEach(function(s){
      if(!inList(STELLEN, s)) throw bad("stellen", "care.err.stelle", {stelle: String(s)});
      if(stellen.indexOf(s) < 0) stellen.push(s);
    });
    var src = Array.isArray(doc.schritte) ? doc.schritte : [];
    if(src.length < 1) throw bad("schritte", "care.err.schritteLeer");
    if(src.length > MAX_SCHRITTE) throw bad("schritte", "care.err.schritteViele", {n: MAX_SCHRITTE});
    var seen = {};
    var schritte = src.map(function(s){
      s = isObj(s) ? s : {};
      var id = typeof s.id === "string" && /^[A-Za-z0-9]{2,12}$/.test(s.id) && !seen[s.id] ? s.id : null;
      if(!id){ do{ id = rnd(4); }while(seen[id]); }
      seen[id] = 1;
      var produkt = typeof s.produkt === "string" && s.produkt ? s.produkt : null, text = str(s.text, 80);
      if(!produkt && !text) throw bad("schritte", "care.err.schrittText");
      var out = {id: id, produkt: produkt, text: text, produkt_name: str(s.produkt_name, 120), hinweis: str(s.hinweis, 120)};
      var zahl = normZahl(s.zahl);
      if(zahl) out.zahl = zahl;
      return out;
    });
    var rhythmus = normRhythmus(doc.rhythmus);
    var heute = ymd(), seit = doc.seit == null || doc.seit === "" ? heute : doc.seit;
    if(!isYmd(seit) || seit > heute) throw bad("seit", "care.err.seit");
    var ts = typeof doc.t === "number" && isFinite(doc.t) ? doc.t : Date.now();
    return {name: name, stellen: STELLEN.filter(function(s){ return stellen.indexOf(s) >= 0; }), schritte: schritte, rhythmus: rhythmus, seit: seit, aktiv: doc.aktiv !== false,
      reihenfolge: typeof doc.reihenfolge === "number" && isFinite(doc.reihenfolge) ? doc.reihenfolge : 0,
      erinnerung: typeof doc.erinnerung === "string" && doc.erinnerung ? doc.erinnerung : null,
      erstellt: typeof doc.erstellt === "string" && doc.erstellt ? doc.erstellt : new Date(ts).toISOString(), t: ts};
  }

  /* ---------- Fälligkeit ---------- */
  function startOf(r){
    if(r && isYmd(r.seit)) return r.seit;
    if(r && r.erstellt){ var d = new Date(r.erstellt); if(!isNaN(d.getTime())) return ymd(d); }
    return "0001-01-01";
  }
  function slotsOf(r){ var s = r && r.rhythmus && Array.isArray(r.rhythmus.slots) ? sortSlots(r.rhythmus.slots) : []; return s.length ? s : [null]; }
  function logsOf(ctx){ return ctx && Array.isArray(ctx.logs) ? ctx.logs : []; }
  function withLogs(ctx, logs){ var c = Object.assign({}, ctx || {}); c.logs = logs || []; return c; }
  function hasDone(l){ return !!l && l.uebersprungen !== true && isObj(l.schritte) && Object.keys(l.schritte).some(function(k){ return l.schritte[k] === true; }); }
  /* letzter Tag vor datum mit mindestens einem erledigten Schritt dieser Routine (egal welcher Slot) */
  function lastDone(id, datum, logs){
    var best = null;
    logs.forEach(function(l){ if(l && l.routine === id && l.datum < datum && hasDone(l) && (best === null || l.datum > best)) best = l.datum; });
    return best;
  }
  function logSlot(l){ return inList(SLOTS, l.slot) ? l.slot : null; }
  /* isDue(routine, datum, ctx) -> {due, slots:[slot|null], grund}; slots nur bei due. grund: inaktiv, vor_start, taeglich, wochentag, kein_wochentag, takt, nicht_im_takt, erstmals, ueberfaellig, noch_nicht, training, kein_training, bedarf, kein_log */
  function isDue(r, datum, ctx){
    var no = function(g){ return {due: false, slots: [], grund: g}; };
    if(!r || !r.rhythmus || !isYmd(datum)) return no("ungueltig");
    if(r.aktiv === false) return no("inaktiv");
    /* Protokolle (core/72-protokolle.js): schließt das Haut-Protokoll des Tages die Routine aus, ist sie an diesem Tag nicht fällig */
    try{ if(r.id && BL.protokolle && BL.protokolle.ausgeschlossen("pflege", r.id, datum)) return no("protokoll"); }catch(e){}
    var h = r.rhythmus, s = startOf(r), ok = function(g){ return {due: true, slots: slotsOf(r), grund: g}; };
    if(h.art === "ereignis" && h.ereignis === "bedarf"){
      var sl = uniq(logsOf(ctx).filter(function(l){ return l && l.routine === r.id && l.datum === datum; }).map(logSlot));
      if(!sl.length) return no("kein_log");
      return {due: true, slots: sortSlots(sl.filter(Boolean)).concat(sl.indexOf(null) >= 0 ? [null] : []), grund: "bedarf"};
    }
    if(datum < s) return no("vor_start");
    if(h.art === "taeglich") return ok("taeglich");
    if(h.art === "wochentage") return inList(h.tage || [], isoWeekday(datum)) ? ok("wochentag") : no("kein_wochentag");
    if(h.art === "intervall"){
      var n = h.alle_tage;
      if(h.anker === "start") return dayDiff(s, datum) % n === 0 ? ok("takt") : no("nicht_im_takt");
      var last = lastDone(r.id, datum, logsOf(ctx));
      if(last === null) return ok("erstmals");
      return dayDiff(last, datum) >= n ? ok(dayDiff(last, datum) > n ? "ueberfaellig" : "takt") : no("noch_nicht");
    }
    /* Paket A (E16): ohne Training gibt es kein Ereignis; die Routine ist dann jeden Tag fällig und von Hand abhakbar */
    if(h.art === "ereignis" && h.ereignis === "training" && BL.bereiche && !BL.bereiche.an("training")) return ok("training_aus");
    if(h.art === "ereignis" && h.ereignis === "training") return ctx && typeof ctx.training === "function" && ctx.training(datum) === true ? ok("training") : no("kein_training");
    return no("ungueltig");
  }
  function keyOf(routineId, slot){ return routineId + (slot ? ":" + slot : ""); }
  function parseKey(key){
    key = String(key == null ? "" : key);
    var m = /^(.*):(morgens|abends)$/.exec(key);
    return m ? {routine: m[1], slot: m[2]} : {routine: key, slot: null};
  }
  var SLOT_RANK = {morgens: 0, abends: 2};
  function rank(slot){ return slot === null || slot === undefined ? 1 : SLOT_RANK[slot]; }
  function cmpEntry(a, b){
    return rank(a.slot) - rank(b.slot) || (a.routine.reihenfolge || 0) - (b.routine.reihenfolge || 0) || String(a.routine.name || "").localeCompare(String(b.routine.name || ""));
  }
  function dueList(routinen, datum, ctx){
    var out = [];
    (routinen || []).forEach(function(r){
      var d = isDue(r, datum, ctx);
      if(d.due) d.slots.forEach(function(s){ out.push({routine: r, slot: s, key: keyOf(r.id, s)}); });
    });
    return out.sort(cmpEntry);
  }
  function isBedarf(r){ return !!r && !!r.rhythmus && r.rhythmus.art === "ereignis" && r.rhythmus.ereignis === "bedarf"; }
  function countDone(r, l){
    var m = l && isObj(l.schritte) ? l.schritte : {};
    return (r.schritte || []).filter(function(s){ return m[s.id] === true; }).length;
  }
  function logMap(logs, datum){
    var m = {};
    (logs || []).forEach(function(l){ if(l && l.datum === datum && l.routine) m[keyOf(l.routine, logSlot(l))] = l; });
    return m;
  }
  /* dayStatus(routinen, logs, datum, ctx) -> [{routine, slot, key, gesamt, erledigt, hatLog, uebersprungen, bedarf}]
     fällige Kombinationen plus jede Kombination mit Log-Dokument an diesem Tag (auch wenn sie nicht fällig ist); Log-Dokumente gelöschter Routinen fehlen hier. */
  function dayStatus(routinen, logs, datum, ctx){
    var c = withLogs(ctx, logs), lm = logMap(logs, datum), byId = {}, seen = {}, out = [];
    (routinen || []).forEach(function(r){ byId[r.id] = r; });
    var items = dueList(routinen, datum, c);
    items.forEach(function(e){ seen[e.key] = 1; });
    Object.keys(lm).forEach(function(k){
      var l = lm[k], r = byId[l.routine];
      if(r && !seen[k]){ seen[k] = 1; items.push({routine: r, slot: logSlot(l), key: k}); }
    });
    return items.sort(cmpEntry).map(function(e){
      var l = lm[e.key];
      return {routine: e.routine, slot: e.slot, key: e.key, gesamt: (e.routine.schritte || []).length, erledigt: l && l.uebersprungen !== true ? countDone(e.routine, l) : 0,
        hatLog: !!l, uebersprungen: !!(l && l.uebersprungen === true), bedarf: isBedarf(e.routine)};
    });
  }
  function chipState(s){
    if(!s) return "offen";
    if(s.uebersprungen) return "skip";
    if(s.gesamt > 0 && s.erledigt >= s.gesamt) return "voll";
    return s.erledigt > 0 ? "teil" : "offen";
  }
  /* calcCells(routinen, logs, days, today, ctx) -> {tage:[datum, alt -> neu], zeilen:[{routine, cells:[{datum, state, n, m}]}]}
     state: voll | teil | nichts (fälliger Tag in der Vergangenheit ohne Erledigung) | offen (heute fällig, noch nichts) | skip (bewusst ausgelassen) | leer (nicht fällig, kein Log) */
  function calcCells(routinen, logs, days, today, ctx){
    today = today || ymd();
    days = days > 0 ? Math.floor(days) : 30;
    var c = withLogs(ctx, logs), dates = [], i;
    for(i = days - 1; i >= 0; i--) dates.push(addDays(today, -i));
    var byDay = {};
    (logs || []).forEach(function(l){ if(l && l.datum && l.routine){ var k = l.routine + "|" + l.datum; (byDay[k] = byDay[k] || []).push(l); } });
    return {tage: dates, zeilen: (routinen || []).map(function(r){
      return {routine: r, cells: dates.map(function(d){
        var due = isDue(r, d, c), slots = due.due ? due.slots.slice() : [], ls = byDay[r.id + "|" + d] || [];
        ls.forEach(function(l){ var s = logSlot(l); if(slots.indexOf(s) < 0) slots.push(s); });
        if(!slots.length) return {datum: d, state: "leer", n: 0, m: 0};
        var n = 0, m = 0, skips = 0;
        slots.forEach(function(s){
          var l = ls.filter(function(x){ return logSlot(x) === s; })[0];
          if(l && l.uebersprungen === true){ skips++; return; }
          m += (r.schritte || []).length; n += l ? countDone(r, l) : 0;
        });
        if(skips === slots.length) return {datum: d, state: "skip", n: 0, m: 0};
        var state = m > 0 && n >= m ? "voll" : n > 0 ? "teil" : (d === today ? "offen" : "nichts");
        return {datum: d, state: state, n: n, m: m};
      })};
    })};
  }
  /* Kennzahl einer Zeile: n = Tage mit state voll, m = fällige, abgeschlossene Tage (voll, teil, nichts); offen und skip zählen nicht. Bedarf-Routinen: nur n (Tage mit Erledigung), m = null. */
  function rowStats(row){
    var cells = row && row.cells || [], bed = isBedarf(row && row.routine);
    var voll = cells.filter(function(c){ return c.state === "voll"; }).length;
    if(bed) return {n: cells.filter(function(c){ return c.state === "voll" || c.state === "teil"; }).length, m: null};
    /* „Alle X Tage ab letzter Erledigung“: jeder Tag nach Ablauf der Frist ist fällig, bis die Routine gemacht wird. Eine lückenlose Strecke solcher Tage ohne Erledigung zählt einmal. */
    var rh = row && row.routine && row.routine.rhythmus, strecke = !!rh && rh.art === "intervall" && rh.anker !== "start";
    var m = 0, inRun = false;
    cells.forEach(function(c){
      if(c.state === "voll" || c.state === "teil"){ m++; inRun = false; }
      else if(c.state === "nichts"){ if(!(strecke && inRun)) m++; inRun = strecke; }
      else if(c.state === "leer" || c.state === "skip"){ inRun = false; }
      /* offen (heute) zählt nicht und beendet die Strecke nicht */
    });
    return {n: voll, m: m};
  }

  /* ---------- Speicher: Log ---------- */
  function logId(datum, routineId, slot){ return datum + "_" + routineId + (slot ? "_" + slot : ""); }
  function checkLogTarget(inp){
    inp = inp || {};
    var heute = ymd(), datum = inp.datum == null || inp.datum === "" ? heute : inp.datum;
    if(!isYmd(datum)) throw bad("datum", "care.err.datum");
    if(datum > heute) throw bad("datum", "care.err.zukunft");
    if(dayDiff(datum, heute) > MAX_TAGE_ZURUECK) throw bad("datum", "care.err.zuAlt", {n: MAX_TAGE_ZURUECK});
    if(!inp.routine || typeof inp.routine !== "string") throw bad("routine", "care.err.routineFehlt");
    var slot = inp.slot == null || inp.slot === "" ? null : inp.slot;
    if(slot !== null && !inList(SLOTS, slot)) throw bad("slot", "care.err.slot", {slot: String(slot)});
    return {datum: datum, slot: slot};
  }
  async function getRoutine(d, id){
    var r = await oneDoc(d, "pf_routinen/" + id);
    if(!r) throw fail("not_found", t("care.err.routineFehlt"), "routine");
    return Object.assign({id: id}, r);
  }
  function emit(datum, routine, slot, id){ try{ BL.emit("care", {datum: datum, routine: routine, slot: slot, id: id}); }catch(e){} }
  /* log({datum?, routine, slot?, schritte?: [id], werte?: {id: Zahl|null}, erledigt?: boolean, quelle?}): fehlende schritte = alle Abhak-Schritte (Zahlen-Schritte nur über werte);
     vorhandenes Dokument wird gemergt, uebersprungen wird false. werte: ganze Zahl in min..max setzt den Wert (Schritt erledigt), null löscht ihn (Schritt offen). */
  function log(inp){
    return serial(async function(){
      var tg = checkLogTarget(inp), d = await db(); if(!d) throw fail("no_store", t("care.err.speicher"));
      var r = await getRoutine(d, inp.routine), steps = r.schritte || [], ids = steps.map(function(s){ return s.id; });
      var zsteps = {}; steps.forEach(function(s){ if(s.zahl) zsteps[s.id] = s.zahl; });
      var want = inp.schritte == null ? ids.filter(function(i){ return !zsteps[i]; }) : (Array.isArray(inp.schritte) ? inp.schritte : null);
      if(!want || want.some(function(x){ return ids.indexOf(x) < 0; })) throw bad("schritte", "care.err.schrittId");
      var wIn = inp.werte == null ? {} : inp.werte;
      if(!isObj(wIn)) throw bad("werte", "care.err.werte");
      var wKeys = Object.keys(wIn);
      wKeys.forEach(function(k){
        if(!zsteps[k]) throw bad("werte", "care.err.werteSchritt", {id: k});
        var v = wIn[k];
        if(v === null) return;
        var n = typeof v === "number" ? v : NaN, z = zsteps[k];
        if(!isFinite(n) || n !== Math.floor(n) || n < z.min || n > z.max) throw bad("werte", "care.err.werteBereich", {id: k, min: z.min, max: z.max});
      });
      var val = inp.erledigt !== false, id = logId(tg.datum, r.id, tg.slot), prev = await oneDoc(d, "pf_log/" + id);
      var map = {}, werte = {};
      ids.forEach(function(i){
        map[i] = !!(prev && prev.schritte && prev.schritte[i] === true);
        var pw = prev && isObj(prev.werte) ? prev.werte[i] : null;
        if(zsteps[i] && typeof pw === "number" && isFinite(pw)){ werte[i] = pw; map[i] = true; } else if(zsteps[i]) map[i] = false;
      });
      want.forEach(function(i){
        if(zsteps[i]){
          if(val && wIn[i] === undefined) throw bad("werte", "care.err.zahlWert", {id: i});
          if(!val){ map[i] = false; delete werte[i]; }
        } else map[i] = val;
      });
      wKeys.forEach(function(k){
        if(wIn[k] === null){ map[k] = false; delete werte[k]; } else { map[k] = true; werte[k] = wIn[k]; }
      });
      var doc = {datum: tg.datum, routine: r.id, routine_name: r.name || "", slot: tg.slot, schritte: map, uebersprungen: false, t: Date.now(), quelle: str(inp.quelle, 20) || "app"};
      if(Object.keys(werte).length) doc.werte = werte;
      await d.doc("pf_log/" + id).set(doc);
      emit(tg.datum, r.id, tg.slot, id);
      return {pfad: "pf_log/" + id, doc: doc};
    });
  }
  function skip(inp){
    return serial(async function(){
      var tg = checkLogTarget(inp), d = await db(); if(!d) throw fail("no_store", t("care.err.speicher"));
      var r = await getRoutine(d, inp.routine), id = logId(tg.datum, r.id, tg.slot), prev = await oneDoc(d, "pf_log/" + id);
      /* Stand bleibt erhalten (Haken und Zahlen): ausgelassen zählt nirgends mit, „Rückgängig“ (log ohne Änderung) stellt ihn wieder her */
      var doc = {datum: tg.datum, routine: r.id, routine_name: r.name || "", slot: tg.slot, schritte: prev && isObj(prev.schritte) ? prev.schritte : {}, uebersprungen: true, t: Date.now(), quelle: str(inp && inp.quelle, 20) || "app"};
      if(prev && isObj(prev.werte) && Object.keys(prev.werte).length) doc.werte = prev.werte;
      await d.doc("pf_log/" + id).set(doc);
      emit(tg.datum, r.id, tg.slot, id);
      return {pfad: "pf_log/" + id, doc: doc};
    });
  }
  /* reset: löscht das Log-Dokument (die Routine muss nicht mehr existieren) */
  function reset(inp){
    return serial(async function(){
      var tg = checkLogTarget(inp), d = await db(); if(!d) throw fail("no_store", t("care.err.speicher"));
      var id = logId(tg.datum, inp.routine, tg.slot);
      await d.doc("pf_log/" + id).delete();
      emit(tg.datum, inp.routine, tg.slot, id);
    });
  }

  /* ---------- Training als Ereignis ---------- */
  var S = {sess: {}, open: false, on: false};
  function sessDays(rows){
    var m = {};
    rows.forEach(function(s){ if(s && isYmd(s.date) && !s.fake && (s.finished === true || s.quick === true)) m[s.date] = 1; });
    return m;
  }
  function mkCtx(days, heute){
    return {heute: heute, training: function(d){ return !!days[d] || (d === ymd() && S.open); }};
  }
  async function trainingCtx(datum){
    var d = await db(), days = {};
    if(d){ try{ days = sessDays(await allDocs(d, "sessions")); S.sess = days; }catch(e){} }
    return mkCtx(days, isYmd(datum) ? datum : ymd());
  }
  function ctxSync(){ startSessions(); return mkCtx(S.sess, ymd()); }

  /* ---------- Beobachter ---------- */
  var H = {fns: [], unsubs: [], data: {produkte: null, routinen: null, logs: null}, queued: false};
  function fire(){
    if(H.queued) return; H.queued = true;
    Promise.resolve().then(function(){
      H.queued = false;
      if(H.data.produkte === null || H.data.routinen === null || H.data.logs === null) return;
      var snap = {produkte: H.data.produkte, routinen: H.data.routinen, logs: H.data.logs, ctx: mkCtx(S.sess, ymd())};
      H.fns.slice().forEach(function(fn){ try{ fn(snap); }catch(e){ console.error(e); } });
    });
  }
  function startSessions(){
    if(S.on) return; S.on = true;
    db().then(function(d){
      if(!d) { S.on = false; return; }
      /* Tempo 05.12.2026: nur lesen (peek) und nur weitermelden, wenn sich die Trainingstage ändern */
      var sig = null;
      d.collection("sessions").onSnapshot(function(s){
        var tage = sessDays((s && s.docs ? s.docs : []).filter(function(x){ return x.exists !== false; }).map(function(x){ return typeof x.peek === "function" ? x.peek() : x.data(); }));
        var neu = Object.keys(tage).sort().join(","); if(neu === sig) return; sig = neu;
        S.sess = tage; fire();
      }, function(){});
    }).catch(function(){ S.on = false; });
  }
  function startHub(){
    var names = [["produkte", "pf_produkte"], ["routinen", "pf_routinen"], ["logs", "pf_log"]], dead = false;
    db().then(function(d){
      if(dead || !d) return;
      names.forEach(function(n){
        H.unsubs.push(d.collection(n[1]).onSnapshot(function(s){ H.data[n[0]] = rowsOf(s); fire(); }, function(){}));
      });
    }).catch(function(){});
    H.unsubs.push(function(){ dead = true; });
    startSessions();
  }
  function stopHub(){
    H.unsubs.forEach(function(u){ try{ u(); }catch(e){} });
    H.unsubs = []; H.data = {produkte: null, routinen: null, logs: null};
  }
  /* watch(fn({produkte, routinen, logs, ctx})) -> unsub; fn läuft nach jeder Änderung von Produkten, Routinen, Log oder Trainings-Einheiten (höchstens einmal je Microtask) */
  function watch(fn){
    H.fns.push(fn);
    if(H.fns.length === 1) startHub(); else fire();
    var off = false;
    return function(){
      if(off) return; off = true;
      var i = H.fns.indexOf(fn); if(i >= 0) H.fns.splice(i, 1);
      if(!H.fns.length) stopHub();
    };
  }
  try{ BL.on("tl:session", function(m){ var o = !!(m && m.open); if(o !== S.open){ S.open = o; fire(); } }); }catch(e){}
  async function loadAll(){
    var d = await db(); if(!d) return {produkte: [], routinen: [], logs: []};
    var r = await Promise.all([allDocs(d, "pf_produkte"), allDocs(d, "pf_routinen"), allDocs(d, "pf_log")]);
    return {produkte: r[0], routinen: r[1], logs: r[2]};
  }

  /* ---------- Speicher: Produkte und Routinen ---------- */
  function newId(name){ return (slugify(name).slice(0, 48).replace(/_+$/, "") || "x") + "_" + rnd(4); }
  function okId(id){ return typeof id === "string" && /^[A-Za-z0-9_\-]{1,80}$/.test(id); }
  /* saveProdukt(doc, {img?}): img = {img: Data-URL, w, h} setzt das Foto, null entfernt es, fehlt = Foto bleibt. doc.id = bestehendes oder gewünschtes Dokument. Antwort: id */
  function saveProdukt(doc, opts){
    return serial(async function(){
      var d = await db(); if(!d) throw fail("no_store", t("care.err.speicher"));
      doc = isObj(doc) ? doc : {};
      var id = doc.id == null || doc.id === "" ? null : doc.id;
      if(id !== null && !okId(id)) throw bad("id", "care.err.produktName");
      var prev = id ? await oneDoc(d, "pf_produkte/" + id) : null;
      var src = Object.assign({}, prev || {}, doc); delete src.id; delete src.sp_item;
      var img = opts && opts.img !== undefined ? opts.img : undefined;
      if(img === null){ src.hat_bild = false; src.thumb = null; }
      else if(img !== undefined){
        if(!isObj(img) || typeof img.img !== "string" || !/^data:image\//.test(img.img)) throw bad("img", "care.err.bild");
        if(img.img.length > MAX_BILD) throw fail("too_large", t("care.err.bildGross"), "img");
        src.hat_bild = true;
      }
      var n = normProdukt(src);
      if(prev && prev.erstellt) n.erstellt = prev.erstellt;
      if(prev && prev.quelle && !doc.quelle) n.quelle = prev.quelle;
      n.t = Date.now();
      if(!id) id = newId(n.name);
      if(img === null) await d.doc("pf_img/" + id).delete();
      else if(img !== undefined) await d.doc("pf_img/" + id).set({img: img.img, w: +img.w || 0, h: +img.h || 0, t: n.t});
      await d.doc("pf_produkte/" + id).set(n);
      return id;
    });
  }
  /* removeProdukt: Produkt und Foto weg; Schritte in Routinen behalten den Namen als Freitext */
  function removeProdukt(id){
    return serial(async function(){
      var d = await db(); if(!d) throw fail("no_store", t("care.err.speicher"));
      var cur = await oneDoc(d, "pf_produkte/" + id), curName = cur && typeof cur.name === "string" ? cur.name : "";   /* aktueller Name, nicht der Schnappschuss der Routine */
      await d.doc("pf_produkte/" + id).delete();
      await d.doc("pf_img/" + id).delete();
      var rs = await allDocs(d, "pf_routinen");
      for(var i = 0; i < rs.length; i++){
        var r = rs[i], hit = (r.schritte || []).some(function(s){ return s.produkt === id; });
        if(!hit) continue;
        var doc = Object.assign({}, r); delete doc.id;
        doc.schritte = r.schritte.map(function(s){ return s.produkt === id ? Object.assign({}, s, {produkt: null, text: curName || s.produkt_name || s.text || "", produkt_name: curName || s.produkt_name || ""}) : s; });
        doc.t = Date.now();
        await d.doc("pf_routinen/" + r.id).set(doc);
      }
    });
  }
  function saveRoutine(doc){
    return serial(async function(){
      var d = await db(); if(!d) throw fail("no_store", t("care.err.speicher"));
      doc = isObj(doc) ? doc : {};
      var id = doc.id == null || doc.id === "" ? null : doc.id;
      if(id !== null && !okId(id)) throw bad("id", "care.err.routineName");
      var prev = id ? await oneDoc(d, "pf_routinen/" + id) : null;
      var src = Object.assign({}, prev || {}, doc); delete src.id;
      if(!prev && typeof doc.reihenfolge !== "number"){
        var all = await allDocs(d, "pf_routinen");
        src.reihenfolge = all.reduce(function(m, r){ return Math.max(m, typeof r.reihenfolge === "number" ? r.reihenfolge : 0); }, 0) + 1;
      }
      var n = normRoutine(src);
      if(prev && prev.erstellt) n.erstellt = prev.erstellt;
      n.t = Date.now();
      if(!id) id = newId(n.name);
      await d.doc("pf_routinen/" + id).set(n);
      return id;
    });
  }
  /* removeRoutine(id, {mitVerlauf?}): Routine und ihre Erinnerung weg; das Log bleibt, außer mitVerlauf */
  function removeRoutine(id, opts){
    return serial(async function(){
      var d = await db(); if(!d) throw fail("no_store", t("care.err.speicher"));
      var prev = await oneDoc(d, "pf_routinen/" + id);
      await d.doc("pf_routinen/" + id).delete();
      if(prev && prev.erinnerung){ try{ if(BL.notify && BL.notify.remove) await BL.notify.remove(prev.erinnerung); }catch(e){} }
      if(opts && opts.mitVerlauf){
        var ls = (await allDocs(d, "pf_log")).filter(function(l){ return l.routine === id; });
        for(var i = 0; i < ls.length; i++) await d.doc("pf_log/" + ls[i].id).delete();
        emit(null, id, null, null);
      }
    });
  }

  /* ---------- Tages-Blatt ---------- */
  var sheetUid = 0;
  var SHEET_CSS = "<style>.cr-l{display:grid;gap:12px;min-width:0}.cr-l:empty{display:none}.cr-c{display:grid;gap:8px;padding:12px 14px}.cr-h{display:flex;align-items:center;justify-content:space-between;gap:10px}.cr-h h3{margin:0;overflow-wrap:anywhere}" +
    ".cr-ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;min-width:0}.cr-ul li+li{border-top:1px solid var(--line)}" +
    ".cr-lab{display:flex;flex-direction:row;align-items:center;gap:14px;min-height:52px;padding:6px 2px;cursor:pointer;font:inherit;letter-spacing:0;text-transform:none;color:var(--ink)}" +
    ".cr-cb{flex:none;width:24px;height:24px;margin:0;accent-color:var(--accent);cursor:pointer}.cr-t{display:flex;flex-direction:column;gap:1px;min-width:0}.cr-t b{display:block;font-weight:600;font-size:.95rem;overflow-wrap:anywhere}.cr-t small{color:var(--g1);overflow-wrap:anywhere}" +
    ".cr-b{display:flex;flex-wrap:wrap;gap:8px}.cr-b .btn{min-height:48px;flex:1 1 auto}</style>";
  function openDaySheet(root, datum, opts){
    opts = opts || {};
    root = root || (BL.nav && BL.nav.root && BL.nav.root(BL.nav.currentPane()));
    if(!root || !BL.ui) return null;
    var today = ymd(), min = addDays(today, -29);
    if(!isYmd(datum)) datum = today;
    if(datum > today) datum = today;
    if(datum < min) datum = min;
    var uid = "cr" + (++sheetUid), st = {datum: datum, routinen: [], logs: [], ctx: null, entries: []}, first = opts.key || null, foldOpen = false;
    var html = SHEET_CSS + '<div class="field"><label for="' + uid + 'D">' + esc(t("care.sheet.datum")) + '</label><input id="' + uid + 'D" class="input" type="date" min="' + min + '" max="' + today + '" value="' + datum + '"></div>' +
      '<div id="' + uid + 'L" class="cr-l"></div><div class="msg warn" id="' + uid + 'M" role="alert" hidden></div>';
    function title(dt){ return t("care.sheet.title", {name: modName(), datum: fdate(dt, "short")}); }
    return BL.ui.sheet(root, {title: title(datum), onClose: opts.onClose, html: html, bind: function(body, hd){
      var $ = function(x){ return body.querySelector("#" + uid + x); }, box = $("L"), msg = $("M");
      function cardHtml(e){
        var r = e.routine, head = esc(r.name || "") + (e.slot ? " " + esc(slotLabel(e.slot)) : "");
        var l = logMap(st.logs, st.datum)[e.key], m = l && l.schritte || {};
        var pill = e.uebersprungen ? '<span class="pill">' + esc(t("care.ausgelassen")) + "</span>" : '<span class="pill ' + (e.gesamt && e.erledigt >= e.gesamt ? "ok" : "open") + '">' + e.erledigt + "/" + e.gesamt + "</span>";
        var lis = (r.schritte || []).map(function(s){
          if(s.zahl) return zahlHtml({key: e.key, step: s, wert: l && l.werte ? l.werte[s.id] : null, aus: e.uebersprungen});
          var nm = s.produkt_name || s.text || s.produkt || "";
          return '<li><label class="cr-lab"><input type="checkbox" class="cr-cb" data-key="' + esc(e.key) + '" data-st="' + esc(s.id) + '"' + (!e.uebersprungen && m[s.id] === true ? " checked" : "") + '><span class="cr-t"><b>' + esc(s.text && !s.produkt ? s.text : nm) + "</b>" + (s.hinweis ? "<small>" + esc(s.hinweis) + "</small>" : "") + "</span></label></li>";
        }).join("");
        var btns = ((e.gesamt && e.erledigt >= e.gesamt || !(r.schritte || []).some(function(s){ return !s.zahl; })) && !e.uebersprungen ? "" : '<button class="btn ghost" type="button" data-act="all" data-key="' + esc(e.key) + '">' + esc(t("care.alles")) + "</button>") +
          (e.uebersprungen ? "" : '<button class="btn ghost" type="button" data-act="skip" data-key="' + esc(e.key) + '">' + esc(t("care.auslassen")) + "</button>") +
          (e.hatLog ? '<button class="btn ghost" type="button" data-act="reset" data-key="' + esc(e.key) + '">' + esc(t("care.zuruecksetzen")) + "</button>" : "");
        return '<section class="card cr-c" data-key="' + esc(e.key) + '"><header class="cr-h"><h3>' + head + "</h3>" + pill + '</header><ul class="cr-ul">' + lis + '</ul><div class="cr-b">' + btns + "</div></section>";
      }
      function draw(){
        var rest = st.entries.slice(), main = [];
        if(first){ var i = rest.map(function(e){ return e.key; }).indexOf(first); if(i >= 0) main = rest.splice(i, 1); }
        else { main = rest; rest = []; }
        if(!st.entries.length){ box.innerHTML = '<p class="msg">' + esc(t("care.sheet.leer")) + "</p>"; return; }
        box.innerHTML = main.map(cardHtml).join("") + (rest.length ? '<details class="pk-fold"' + (foldOpen ? " open" : "") + "><summary>" + esc(t("care.sheet.alle")) + "</summary>" + rest.map(cardHtml).join("") + "</details>" : "");
      }
      async function load(refocus){
        try{
          var d = await db(); if(!d) throw fail("no_store", t("care.err.speicher"));
          var r = await Promise.all([allDocs(d, "pf_routinen"), allDocs(d, "pf_log"), trainingCtx(st.datum)]);
          st.routinen = r[0]; st.logs = r[1]; st.ctx = r[2];
          st.entries = dayStatus(st.routinen, st.logs, st.datum, st.ctx);
          if(first && !st.entries.some(function(e){ return e.key === first; })){
            var p = parseKey(first), rt = st.routinen.filter(function(x){ return x.id === p.routine; })[0];
            if(rt) st.entries.push({routine: rt, slot: p.slot, key: first, gesamt: (rt.schritte || []).length, erledigt: 0, hatLog: false, uebersprungen: false, bedarf: isBedarf(rt)});
            st.entries.sort(cmpEntry);
          }
          msg.hidden = true; draw();
          if(refocus){
            var sel = refocus.zst ? '[data-zin][data-zk="' + refocus.key + '"][data-zs="' + refocus.zst + '"]' : refocus.st ? '.cr-cb[data-key="' + refocus.key + '"][data-st="' + refocus.st + '"]' : '[data-act="' + refocus.act + '"][data-key="' + refocus.key + '"]';
            var el = box.querySelector(sel) || box.querySelector('[data-key="' + refocus.key + '"] .cr-cb, [data-key="' + refocus.key + '"] .btn');
            if(el && el.focus) el.focus();
          }
        }catch(e){ msg.textContent = (e && e.message) || t("care.err.speicher"); msg.hidden = false; }
      }
      async function run(key, fn, refocus){
        var p = parseKey(key);
        try{ await fn(p); }
        catch(e){ msg.textContent = (e && e.message) || t("care.err.speicher"); msg.hidden = false; }
        await load(refocus);
      }
      box.addEventListener("change", function(e){
        var cb = e.target.closest && e.target.closest(".cr-cb"); if(!cb) return;
        var key = cb.getAttribute("data-key"), sid = cb.getAttribute("data-st"), on = cb.checked;
        run(key, function(p){ return log({datum: st.datum, routine: p.routine, slot: p.slot, schritte: [sid], erledigt: on, quelle: "app"}); }, {key: key, st: sid});
      });
      function zahlSetzen(z){
        if(!z) return false;
        if(z.ungueltig){ load({key: z.key, zst: z.st}).then(function(){ msg.textContent = t("care.zahl.ungueltig", {min: z.min, max: z.max}); msg.hidden = false; }); return true; }
        var w = {}; w[z.st] = z.wert;
        run(z.key, function(p){ return log({datum: st.datum, routine: p.routine, slot: p.slot, schritte: [z.st], werte: w, erledigt: z.wert !== null, quelle: "app"}); }, {key: z.key, zst: z.st});
        return true;
      }
      box.addEventListener("change", function(e){ zahlSetzen(zahlEvent(e)); });
      box.addEventListener("click", function(e){
        if(e.target.closest && e.target.closest("[data-zact]")){ zahlSetzen(zahlEvent(e)); return; }
        var b = e.target.closest && e.target.closest("[data-act]"); if(!b) return;
        var key = b.getAttribute("data-key"), act = b.getAttribute("data-act");
        run(key, function(p){
          var base = {datum: st.datum, routine: p.routine, slot: p.slot, quelle: "app"};
          return act === "all" ? log(Object.assign(base, {erledigt: true})) : act === "skip" ? skip(base) : reset(base);
        }, {key: key, act: act});
      });
      box.addEventListener("toggle", function(e){ if(e.target && e.target.classList && e.target.classList.contains("pk-fold")) foldOpen = e.target.open; }, true);
      $("D").addEventListener("change", function(){
        var v = this.value;
        if(!isYmd(v) || v > today || v < min){ this.value = st.datum; return; }
        st.datum = v; hd.setTitle(title(v)); load();
      });
      load();
    }});
  }

  BL.care = {
    STELLEN: STELLEN, TYPEN: TYPEN, SLOTS: SLOTS, RHYTHMEN: RHYTHMEN, EREIGNISSE: EREIGNISSE, STATUS: STATUS,
    normProdukt: normProdukt, normRoutine: normRoutine, rhythmusText: rhythmusText, stelleLabel: stelleLabel, typLabel: typLabel, slotLabel: slotLabel,
    normZahl: normZahl, ampelOf: ampelOf, zahlNext: zahlNext, zahlTage: zahlTage, zahlVerlauf: zahlVerlauf, istZahl: istZahl, zahlHtml: zahlHtml, zahlEvent: zahlEvent, ampelText: ampelText,
    isDue: isDue, dueList: dueList, dayStatus: dayStatus, chipState: chipState, calcCells: calcCells, rowStats: rowStats, logId: logId, keyOf: keyOf, parseKey: parseKey,
    log: log, skip: skip, reset: reset, trainingCtx: trainingCtx, ctxSync: ctxSync, openDaySheet: openDaySheet,
    loadAll: loadAll, watch: watch, saveProdukt: saveProdukt, removeProdukt: removeProdukt, saveRoutine: saveRoutine, removeRoutine: removeRoutine
  };
})();
