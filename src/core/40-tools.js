/* ===================================================================
   4. COACH-WERKZEUGE (Funktionen, die der Coach über BL.ai aufrufen darf)
   Lesend, außer den Werkzeugen mit mutates:true (set_config, save_training_plan, create_goal, update_goal, propose_import, propose_*):
   die laufen als Vorschlag mit Bestätigung (BL.guard.wrapTools, Karte im Coach). Ausnahme: die Eintragswerkzeuge (log_ und add_note) aus 41-tools-write.js
   (direct:true + before) schreiben sofort und lassen sich 24 h rückgängig machen. Ausgaben <= ~6 KB.
   Werkzeug = {name, description, inputSchema, execute(input, ctx), mutates?, preview?(input) -> {titel, zeilen, diff?}, autoOk?(input), check?(input),
   direct?, before?(input) -> Pfade | {paths, watch}, touches?(input) -> Pfade (für coach:eintrag nach „Übernehmen“)}.
   =================================================================== */
var TOOL_CAP = 6000;
/* C4-E7: die Kürzung steht an einer Stelle (BL.guard.capOut, 33-guardrails.js); TOOL_CAP bleibt die Zahl für Werkzeuge, die vorab selbst kürzen */
function cap(o){ return BL.guard.capOut(o, TOOL_CAP); }
function pad2(n){ return (n<10?"0":"")+n; }
function isoDaysAgo(n){ var d = new Date(); d.setDate(d.getDate()-n); return d.getFullYear()+"-"+pad2(d.getMonth()+1)+"-"+pad2(d.getDate()); }
async function need(prefix){ var s = await BL.store(prefix); if(!s) throw new Error("Datenbank nicht verfügbar"); return s; }
var rowsKopie = rows;
function rows(snap){ return (snap && snap.docs ? snap.docs : []).filter(function(d){ return d.exists!==false; }).map(function(d){ return Object.assign({id:d.id}, d.data()); }); }
/* Tempo 05.12.2026: wie rows(), aber ohne tiefe Kopie (peek). Nur für Aufrufer, die die Daten ausschließlich lesen (verschachtelte Teile sind eingefroren). */
function rowsLesen(snap){ return (snap && snap.docs ? snap.docs : []).filter(function(d){ return d.exists!==false; }).map(function(d){ return Object.assign({id:d.id}, typeof d.peek === "function" ? d.peek() : d.data()); }); }
async function recent(store, coll, field, cutoff, lim, lesen){
  var rows = lesen ? rowsLesen : rowsKopie;
  var L = lim||400, out;
  try{ out = rows(await store.collection(coll).where(field, ">=", cutoff).limit(L).get()); }
  catch(e){ return rows(await store.collection(coll).orderBy(field, "desc").limit(L).get()).filter(function(r){ return String(r[field]||"") >= cutoff; }); }
  /* Limit erreicht: ohne orderBy schneidet der Speicher nach Id aufsteigend ab und behielte die ÄLTESTEN Einträge – dann die neuesten holen (absteigend), Reihenfolge wie bisher nach Id */
  if(out.length >= L){ try{ out = rows(await store.collection(coll).where(field, ">=", cutoff).orderBy(field, "desc").limit(L).get()).sort(function(a, b){ var x = a.id || "", y = b.id || ""; return x < y ? -1 : x > y ? 1 : 0; }); }catch(e){} }
  return out;
}
function num(x){ return typeof x==="number" && isFinite(x) ? x : null; }
function r1(x){ return x==null ? null : Math.round(x*10)/10; }

/** Alter in vollen Jahren aus „JJJJ-MM-TT“ (null, wenn nicht gesetzt) */
function ageYears(iso){
  if(typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  var n = new Date(), y = +iso.slice(0,4), m = +iso.slice(5,7), d = +iso.slice(8,10);
  var a = n.getFullYear() - y; if(n.getMonth()+1 < m || (n.getMonth()+1 === m && n.getDate() < d)) a--;
  return a >= 0 && a < 130 ? a : null;
}
function cfgOverview(c){
  /* Paket A (A-6): sichtbar = Haken und Bereich an (BL.config.zeigt) */
  var mods = Object.keys(c.modules).map(function(k){ return {key:k, label:c.modules[k].label, sichtbar:BL.config.zeigt(k, c), reihenfolge:c.modules[k].order}; })
    .sort(function(a,b){ return a.reihenfolge-b.reihenfolge; });
  return mods;
}

var SCHEMA_TEXT = "set_config(patch) nimmt einen Teil dieses Objekts: "+
  "{preset:'alles'|'kraftsport'|'abnehmen'|'longevity'|'custom', "+
  "modules:{<modulKey>:{visible:boolean,label:string(<=40),order:Zahl}} (Kurzform: <modulKey>:boolean setzt nur visible), "+
  "dock:string[] (bis zu drei aus training, koerper, ernaehrung, supplements, blutwerte, ziele; Reihenfolge = Dock-Plätze 2 bis 4, Heute und Coach sind feste Plätze; ersetzt die ganze Liste), "+
  "overview:{sections:{signals|ziele|bioage|body|training|food|blood|supp:boolean}, tiles:{ruhepuls|hrv|schlaf|gewicht|blutdruck|schritte:boolean}}, "+
  "labels:{brand|ov_signals|ov_ziele|ov_bioage|ov_body|ov_training|ov_food|ov_blood|ov_supp:string}, "+
  "profile:{name:string, goals:string[](max 12), notes:string, geburtsdatum:'JJJJ-MM-TT', geschlecht:'m'|'w'|'d'}, pz:{ruhepuls:Zahl(30–120), hfmax:Zahl(120–230)} (Basis für Pulszonen), "+
  "tl:{preset:'minimal'|'standard'|'ausfuehrlich'|'eigene', show:{ziel|zuletzt|zielzeile|hints|erklaer|vorerm|analyse|analyseVoll|ki|ablauf|warm|krone|pause|dauer|banner|modusdoc:boolean}, vorfrage:boolean (Frage nach den Trainings-Einnahmen beim Start einer Einheit, Standard an)} (Anzeige im Trainingslog; ein Preset setzt alle Schalter, einzelne Schalter machen daraus 'eigene'; Bluttest-Hinweise bleiben immer sichtbar)}. "+
  "modulKeys: uebersicht, ziele, koerper (Körper & Schlaf), training, ernaehrung, supplements (Supps & Meds: Supplements & Medikamente), blutwerte, coach. "+
  "order ist die Reihenfolge der Bereiche in der Liste unter Mehr (0 = zuerst); welche Bereiche im Dock stehen, bestimmt nur dock. Unbekannte Felder werden verworfen. KI-Einstellungen (Anbieter, Schlüssel, Endpunkt) kann nur der Nutzer in den Einstellungen ändern.";

var PLAN_DOC = "Format von config/plan (Trainingslog): {blocks:[{grp, key?, label?, rotate:[[Übungsname,...],...]}], catalog:{<Übung>:{grp, sets, rest(Sek.), warm(Anzahl Aufwärmsätze oder true/false), myo?, home?, kind?('db'|'bw'|'band' bei Heimübungen), step?, muscle?, drop?(Anzahl Drops je Arbeitssatz 0–3: Dropsatz als Standard der Übung, nicht bei myo; bei Körpergewicht-Übungen ohne Gewicht), dropAuf?('letzter': Drops nur am letzten Arbeitssatz, sonst an jedem), folge?('auf': Satzfolge aufsteigend, leichter Einstiegssatz vor dem Top-Satz; sonst Top-Satz zuerst), stack?([Gerätestufen in kg]), addon?([Zusatzgewichte in kg]), base?, max?, type?('C' Grundübung|'I' Isolation), wdh?([von, bis] Wiederholungsbereich der Arbeitssätze, z. B. [5, 8]; ohne Feld gilt der Bereich des Trainingsziels), schwer?(true: bei Myo-Übungen ein schwerer Satz vor der Aktivierung, Bereich wdh oder 5–8 Wdh, zählt als Arbeitssatz), part?({auf:'letzter'|'alle', pos?:'unten'|'oben'|'egal', n?:'max'|'3-5'|'5-8'}: Partials (Teilwiederholungen nach dem Versagen) als Vorgabe – am letzten oder an jedem Arbeitssatz, Stelle im Bewegungsweg (Standard unten = gedehnt), Anzahl; null entfernt die Vorgabe; Partials zählen nie für Bestwert, Ziel oder Volumen), device?(Text), stufenQ?('hand'|'coach'|'frage': Herkunft der eingetragenen Gerätestufen, nur lesen), stufenG?(Name der Gerätegruppe: Übungen mit gleichem Namen sind dasselbe Gerät, nur lesen)}}, goal?:string, homeInit?:Zahl, supersets?:([[Übung A, Übung B],…] Antagonisten-Paare, in der Einheit im Wechsel), zirkel?:([{ex:[Übung A, B, C, D?], pause:true|false}] Zirkel mit 3–4 Übungen im Wechsel, nur in der App angelegt, nur lesen), supersetsNo?:(abgelehnte Paare; das Log lernt Paare und Übungsreihenfolge aus den Einheiten), lernen?:false (schaltet das Lernen des Standards aus den Einheiten ab), lernLog?:(Protokoll der gelernten Änderungen, nur lesen), lernNein?:(vom Nutzer abgelehnte gelernte Werte [{uebung, feld, wert, t}], höchstens 50, nur lesen: ein Wert darin wird nicht wieder gelernt), supersetsOrd?:(gelernt getauschte Reihenfolge von Paaren [[vorn, hinten],…], nur lesen; sonst steht in der Einheit vorn, was im Plan früher steht), cycle?:{name, days:[{name, pick:{<Blockschlüssel>:Variantenindex}}]} (fester Zyklus von Einheiten, z. B. Oberkörper A, Unterkörper A, …; pick nennt je Einheit die Variante jedes Blocks, Blöcke ohne Eintrag sind in dieser Einheit nicht dran; ohne cycle enthält jede Einheit alle Blöcke und die Varianten rotieren je Block), meta?:object (Erzeugungsdaten des Plan-Assistenten), stufen?:(Fragen und Einzelstufen je Gerät, nur lesen; Gerätestufen mit Herkunft ändert ein Plan nicht, das geht nur mit propose_geraetestufen)}. "+
  "Jeder Block = eine Muskelgruppe pro Einheit; 'rotate' ist eine Liste von Varianten, die von Einheit zu Einheit durchgewechselt werden (jede Variante = Liste von Übungen, die in dieser Einheit gemacht werden). "+
  "grp ist eine von: Beine, Rücken, Schulter, Brust, Arme, Rumpf, Sonstiges. Jede in blocks genannte Übung braucht einen catalog-Eintrag (fehlende werden mit sets=3, rest=60 ergänzt).";

/* A-6: nur im Ergebnis von get_config, wenn ein Bereich ausgeblendet ist (die Werkzeugbeschreibungen bleiben gleich, der Server kennt keine Bereiche) */
var BEREICHE_TEXT = "Bereiche (Training, Gesundheit, Haut, Coach) schaltet nur der Nutzer in der Einrichtung und unter Einstellungen, Bereiche. set_config verwirft das Feld bereiche. Werkzeuge ausgeblendeter Bereiche stehen nicht zur Verfügung; sichtbar:false bei einem Modul kann an einem ausgeblendeten Bereich liegen.";
var GROUPS = ["Beine","Rücken","Schulter","Brust","Arme","Rumpf","Sonstiges"];

/** Unterschiede zweier Konfigurationen als Zeilen „pfad: alt → neu“ (für die Vorschlagskarte) */
function cfgDiffLines(a, b, pre, out){
  out = out || []; pre = pre || "";
  var keys = {}; Object.keys(a || {}).forEach(function(k){ keys[k] = 1; }); Object.keys(b || {}).forEach(function(k){ keys[k] = 1; });
  Object.keys(keys).forEach(function(k){
    var x = a ? a[k] : undefined, y = b ? b[k] : undefined;
    if(JSON.stringify(x) === JSON.stringify(y)) return;
    if(isObj(x) && isObj(y)) return cfgDiffLines(x, y, pre + k + ".", out);
    var f = function(v){ return v === undefined ? "–" : (typeof v === "string" ? "„" + v + "“" : JSON.stringify(v)); };
    out.push(pre + k + ": " + f(x) + " → " + f(y));
  });
  return out;
}
/** Dem Coach nie erlaubt: KI-Einstellungen (Anbieter/Endpunkt würden Daten umleiten können) */
function coachPatch(inp){
  var p = inp && inp.patch;
  if(!isObj(p)) return p;
  var q = Object.assign({}, p); delete q.ai; delete q.bereiche; return q;   /* A-6: Bereiche wählt nur der Nutzer (Einrichtung, Einstellungen) */
}
/* Paket A (E15): Bereich je Werkzeug (training | health | skin; fehlt = übergreifend). BL.tools.list() blendet Werkzeuge ausgeblendeter Bereiche aus. */
var TOOL_BEREICH = {
  get_training:"training", get_training_sessions:"training", generate_plan:"training", save_training_plan:"training", propose_geraetestufen:"training", log_set:"training", log_session:"training",
  get_body:"health", get_bio_age:"health", get_blood_latest:"health", get_nutrition:"health", get_supplements:"health", propose_nutrition_profile:"health",
  log_day:"health", log_meal:"health", log_wellbeing:"health", log_intake:"health", log_injection:"health", log_measurement:"health", log_eeg_night:"health",
  propose_lebensmittel:"health", get_wellbeing:"health", get_intake:"health", get_injections:"health", get_longevity:"health", get_measurements:"health", propose_report:"health"
};
function toolBereichAus(name){
  var b = TOOL_BEREICH[name];
  try{ return !!(b && BL.bereiche && !BL.bereiche.an(b)); }catch(e){ return false; }
}
var AUTO_KEYS = ["preset","modules","overview","labels","tl"];

/* Zyklus (Plan-Assistent): Reihenfolge der Einheiten; je Einheit, welche Variante jedes Blocks dran ist. Ungültige Einträge entfallen. */
function cleanCycle(c, blocks){
  if(!isObj(c) || !Array.isArray(c.days)) return null;
  var len = {}; blocks.forEach(function(b){ len[b.key||b.grp] = b.rotate.length; });
  var days = c.days.slice(0, 14).map(function(d){
    if(!isObj(d)) return null;
    var pick = {};
    Object.keys(isObj(d.pick) ? d.pick : {}).forEach(function(k){
      var i = Math.round(Number(d.pick[k]));
      if(len[k] && isFinite(i) && i >= 0 && i < len[k]) pick[k] = i;
    });
    return Object.keys(pick).length ? {name:String(d.name||"").slice(0,40), pick:pick} : null;
  }).filter(Boolean);
  return days.length ? {name:String(c.name||"").slice(0,40), days:days} : null;
}
/* Beim Speichern eines vom Plan-Assistenten erzeugten Plans (meta.generator "plangen") bleiben Gerätedaten und Einstellungen vorhandener Übungen erhalten:
   Stufen, Zusatzgewichte, Gerätename, Myo/Drop, Ort und Gewichtsart. Sätze, Pause, Aufwärmsätze und Typ kommen aus dem neuen Plan. */
var KEEP_ALWAYS = ["home","kind"], KEEP_IF_SET = ["step","stack","addon","device","base","max","muscle","myo","drop","dropAuf","folge","stufenQ","stufenG","part"];
/* Stufen-Auto (GL-7b): Hat ein Eintrag eine Herkunft (stufenQ), behält er seine Gerätestufen bei jedem Speichern eines Plans; nur propose_geraetestufen ändert sie */
var STUFEN_FELDER = ["stack","addon","step","base","max","device"];

/* get_training: Gerätestufen in Kurzform („Stufen 4,5–81 in 4,5“, „Stufen geschätzt“, „Gerät Kabelzug“) */
function stufenKurzTxt(pd, n, sess){
  var c = (pd.catalog||{})[n]; if(!c || !BL.tlStufen) return "";
  var f = function(v){ return String(Math.round(v*100)/100).replace(".", ","); }, o = "";
  if(c.stack && c.stack.length){ var l = BL.tlStufen.stackListe(c); o = " Stufen "+l.length+" ("+f(l[0])+"–"+f(l[l.length-1])+")"+(c.stufenQ ? " "+c.stufenQ : ""); }
  else if(c.step && c.stufenQ) o = " Stufen "+f(c.base||c.step)+(c.max ? "–"+f(c.max) : "+")+" in "+f(c.step);
  else { try{ var q = BL.tlStufen.optionen({name:n, plan:pd, sessions:sess.filter(function(x){ return x && x.ex; })}); if(q.quelle === "geschaetzt") o = " Stufen geschätzt"; }catch(e){} }
  if(c.stufenG) o += " Gerät "+c.stufenG;
  return o;
}
/** Trainingsplan prüfen und mit dem bestehenden mergen, ohne zu schreiben. -> {next, old, blocks, neu, cycle} */
async function planPrepare(plan){
  if(!isObj(plan) || !Array.isArray(plan.blocks) || !plan.blocks.length || plan.blocks.length>12) throw new Error("plan.blocks muss eine Liste mit 1–12 Blöcken sein");
  var blocks = plan.blocks.map(function(b, i){
    if(!isObj(b) || typeof b.grp!=="string" || GROUPS.indexOf(b.grp)<0) throw new Error("Block "+(i+1)+": grp muss eine von "+GROUPS.join(", ")+" sein");
    if(!Array.isArray(b.rotate) || !b.rotate.length) throw new Error("Block "+(i+1)+": rotate fehlt");
    var rot = b.rotate.map(function(v){
      if(!Array.isArray(v) || !v.length || v.some(function(n){ return typeof n!=="string" || !n.trim(); })) throw new Error("Block "+(i+1)+": rotate muss Listen von Übungsnamen enthalten");
      return v.map(function(n){ return n.trim(); });
    });
    var out = {grp:b.grp, rotate:rot};
    if(typeof b.key==="string" && b.key.trim()) out.key = b.key.trim();
    if(typeof b.label==="string" && b.label.trim()) out.label = b.label.trim();
    return out;
  });
  var s = await need("");
  var old = null;
  try{ var o = await s.doc("config/plan").get(); if(o.exists) old = o.data(); }catch(e){}
  var cat = old && isObj(old.catalog) ? clone(old.catalog) : {};
  var allowed = ["grp","sets","rest","warm","myo","home","kind","step","muscle","drop","dropAuf","folge","stack","addon","device","base","max","type","wdh","schwer","part"];
  var neu = [], bleibt = [], gen = isObj(plan.meta) && plan.meta.generator === "plangen";
  if(isObj(plan.catalog)) Object.keys(plan.catalog).forEach(function(n){
    var e = plan.catalog[n]; if(!isObj(e)) return;
    var had = !!cat[n];
    var t = had ? cat[n] : (neu.push(n), {}), g = {};
    allowed.forEach(function(k){ if(k in e) g[k] = e[k]; });
    if(had && t.stufenQ){                       /* GL-7b: eingetragene Gerätestufen schützen; Abweichung des neuen Plans wird in der Vorschau genannt */
      if(STUFEN_FELDER.some(function(k){ return (k in g) && JSON.stringify(g[k]) !== JSON.stringify(t[k]); })) bleibt.push(n);
      STUFEN_FELDER.forEach(function(k){ delete g[k]; });
    }
    if(g.grp && GROUPS.indexOf(g.grp)<0) delete g.grp;
    /* die neuen Felder lesen kgOpts/mkEx/exType im Trainingslog ohne Absicherung: nur gültige Werte übernehmen */
    if("drop" in g){ var dn = Math.round(Number(g.drop)); if(isFinite(dn) && dn>=0 && dn<=3) g.drop = dn; else delete g.drop; }
    if("dropAuf" in g && g.dropAuf!=="letzter") delete g.dropAuf;
    if("folge" in g && g.folge!=="auf") delete g.folge;
    ["stack","addon"].forEach(function(k){ if(k in g && !(Array.isArray(g[k]) && g[k].length && g[k].length<=60 && g[k].every(function(x){ return typeof x==="number" && isFinite(x) && x>=0; }))) delete g[k]; });
    ["base","max"].forEach(function(k){ if(k in g && !(typeof g[k]==="number" && isFinite(g[k]) && g[k]>=0)) delete g[k]; });
    if("type" in g && g.type!=="C" && g.type!=="I") delete g.type;
    /* 2.36.0 (B13, B14): Wiederholungsbereich [von, bis] und schwerer Satz vor Myo; null entfernt das Feld */
    if("wdh" in g){ var wv = wdhNorm(g.wdh); if(wv) g.wdh = wv; else if(g.wdh === null && had){ delete t.wdh; delete g.wdh; } else delete g.wdh; }
    if("schwer" in g){ if(g.schwer === true) g.schwer = true; else { if(had) delete t.schwer; delete g.schwer; } }
    /* 2.42.0: Partials-Vorgabe {auf, pos, n}; null oder auf ohne gültigen Wert entfernt sie */
    if("part" in g){ var pg = g.part, pa = isObj(pg) && (pg.auf==="letzter" || pg.auf==="alle") ? pg.auf : null;
      if(pa) g.part = {auf:pa, pos:(["unten","oben","egal"].indexOf(pg.pos)>=0 ? pg.pos : "unten"), n:(["max","3-5","5-8"].indexOf(pg.n)>=0 ? pg.n : "max")};
      else { if(had) delete t.part; delete g.part; } }
    if("device" in g){ if(typeof g.device==="string") g.device = g.device.slice(0,300); else delete g.device; }
    if(gen && had){
      KEEP_ALWAYS.forEach(function(k){ delete g[k]; });
      KEEP_IF_SET.forEach(function(k){ if(k in t) delete g[k]; });
    }
    cat[n] = Object.assign(t, g);
  });
  blocks.forEach(function(b){ b.rotate.forEach(function(v){ v.forEach(function(n){
    if(!cat[n]){ cat[n] = {grp:b.grp, sets:3, rest:60, warm:false}; neu.push(n); }
  }); }); });
  var next = Object.assign({}, old || {}, {blocks:blocks, catalog:cat, t:Date.now()});
  if(typeof plan.goal==="string" && plan.goal.length<=40) next.goal = plan.goal;
  if(typeof plan.homeInit==="number" && plan.homeInit>=0 && plan.homeInit<=9) next.homeInit = Math.round(plan.homeInit);
  /* cycle und meta gehören zum neuen Plan: fehlen oder taugen sie nicht, entfallen die alten (ein Plan ohne cycle rotiert je Block) */
  var cyc = cleanCycle(plan.cycle, blocks);
  if(cyc) next.cycle = cyc; else delete next.cycle;
  if(isObj(plan.meta) && JSON.stringify(plan.meta).length <= 8000) next.meta = clone(plan.meta); else delete next.meta;
  if(JSON.stringify(next).length > 240000) throw new Error("Plan zu groß");
  return {next:next, old:old, blocks:blocks, neu:neu, cycle:cyc, bleibt:bleibt};
}
/** Plan speichern (config/plan, Sicherung in config/plan_backup). Wird vom Werkzeug und vom Importer (Art „trainingsplan“) benutzt. */
async function savePlan(plan){
  if(!isObj(plan)) throw new Error("plan fehlt");
  var p = await planPrepare(plan), s = await need("");
  if(p.old) await s.doc("config/plan_backup").set({plan:p.old, gesichert:new Date().toISOString()});
  await s.doc("config/plan").set(p.next);
  BL.emit("plan", p.next);
  return {ok:true, bloecke:p.blocks.length, einheiten_im_zyklus:p.cycle ? p.cycle.days.length : null, neue_uebungen_im_katalog:p.neu, backup:!!p.old, hinweis:"Das Trainingslog übernimmt den neuen Plan sofort (spätestens nach Neuladen)."};
}
function planPreview(p, prep){
  var cyc = prep.cycle, lines;
  if(cyc){
    lines = cyc.days.map(function(d, i){
      var names = [];
      prep.blocks.forEach(function(b){ var vi = d.pick[b.key||b.grp]; if(vi!=null && b.rotate[vi]) names = names.concat(b.rotate[vi]); });
      return (d.name || "Einheit " + (i+1)) + ": " + names.join(", ");
    });
  } else {
    lines = prep.blocks.map(function(b){ return (b.label || b.grp) + ": " + b.rotate.map(function(v){ return v.join(", "); }).join("  |  "); });
  }
  if(prep.neu.length) lines.push("Neu im Katalog: " + prep.neu.join(", "));
  (prep.bleibt || []).slice(0, 6).forEach(function(n){ var tx; try{ tx = BL.t("stufen.plan.bleibt", {name:n}); }catch(e){ tx = ""; } lines.push(tx && tx !== "stufen.plan.bleibt" ? tx : "Gerätestufen von " + n + " bleiben wie eingetragen."); });
  lines.push(prep.old ? "Der bisherige Plan wird als Sicherung abgelegt (config/plan_backup)." : "Es gab noch keinen Plan.");
  return {titel:cyc ? "Trainingsplan speichern (" + cyc.days.length + " Einheiten im Zyklus, " + prep.blocks.length + " Blöcke)" : "Trainingsplan speichern (" + prep.blocks.length + " Blöcke)", zeilen:lines.slice(0, 40), kind:"plan"};
}

/* ---------- schreibende Ziel-Werkzeuge (Datei 50-goals.js bleibt unberührt: hier nur als Vorschlag markiert) ---------- */
function goalMutating(t){
  if(t.name === "create_goal") return Object.assign({}, t, {mutates:true, preview:async function(inp){
    var v = BL.goals.validate(inp && inp.doc), d = v.doc || {}, lines = [];
    if(!v.ok) return {titel:"Ziel anlegen (ungültig)", zeilen:v.errors.slice(0, 8).map(function(e){ return "Fehler: " + e; })};
    Object.keys(d).forEach(function(k){ if(d[k] !== null && d[k] !== "" && d[k] !== undefined) lines.push(k + ": " + (typeof d[k] === "object" ? JSON.stringify(d[k]) : d[k])); });
    if(v.dropped && v.dropped.length) lines.push("Verworfen (unbekannt): " + v.dropped.join(", "));
    return {titel:"Ziel anlegen: " + (d.titel || "ohne Titel"), zeilen:lines.slice(0, 20), kind:"ziel"};
  }});
  if(t.name === "update_goal") return Object.assign({}, t, {mutates:true, preview:async function(inp){
    var id = inp && inp.id, patch = inp && inp.patch, lines = [], titel = id || "?";
    var s = await need(""), snap = await s.doc("ziele/" + id).get();
    if(!snap.exists) return {titel:"Ziel ändern (nicht gefunden)", zeilen:["Kein Ziel mit der id " + id + "."]};
    var base = snap.data(); titel = base.titel || id;
    Object.keys(isObj(patch) ? patch : {}).forEach(function(k){
      if(k === "typ" || k === "metrik" || k === "id") return;
      var f = function(v){ return v === undefined || v === null || v === "" ? "–" : typeof v === "object" ? JSON.stringify(v) : String(v); };
      lines.push(k + ": " + f(base[k]) + " → " + f(patch[k]));
    });
    return {titel:"Ziel ändern: " + titel, zeilen:lines.slice(0, 20), kind:"ziel"};
  }});
  return t;
}

/* ---------- Import-Werkzeug (Logik in 34-importer.js) ---------- */
function proposeImportTool(){
  return {name:"propose_import",
    description:"Legt aus ausgelesenen Dokumenten (Blutbefund, Supplement-Etikett, Pflege-Etikett, Nährwert-Etikett, Kassenbon, Trainingsplan, Blutdruckliste) eine Importvorschau an. Es wird nichts gespeichert, bis der Nutzer die Vorschau bestätigt. Nur Werte übernehmen, die im Dokument stehen; Unleserliches in hinweise melden, nichts erfinden. "+BL.importer.help(),
    inputSchema:{type:"object", properties:{
      kind:{type:"string", enum:BL.importer.kinds.slice(), description:"Art der Daten"},
      rows:{type:"array", items:{type:"object"}, description:"Zeilen im Format der jeweiligen Art"},
      quelle:{type:"string", description:"Name des Dokuments oder Labors"},
      datum:{type:"string", description:"Datum des Dokuments JJJJ-MM-TT, falls nicht je Zeile"},
      hinweise:{type:"array", items:{type:"string"}, description:"Unleserliches oder Unsicheres"}}, required:["kind","rows"]},
    mutates:true,
    preview:function(inp){ return BL.importer.preview(inp); },
    execute:function(inp){ return BL.importer.applyInput(inp); }};
}

/** 2.36.0 (B13): Wiederholungsbereich prüfen: [von, bis] oder „5–8“ -> [a, b] mit 1 <= a <= b <= 50, sonst null */
function wdhNorm(v){
  if(typeof v === "string"){ var m = /^\s*(\d{1,2})\s*[-–—]\s*(\d{1,2})\s*$/.exec(v); v = m ? [+m[1], +m[2]] : null; }
  if(!Array.isArray(v) || v.length !== 2) return null;
  var a = Math.round(Number(v[0])), b = Math.round(Number(v[1]));
  return isFinite(a) && isFinite(b) && a >= 1 && b <= 50 && a <= b ? [a, b] : null;
}
BL.tools = {
  cap: cap,
  wdhNorm: wdhNorm,
  savePlan: savePlan,
  /** Werkzeuge des Coach. o.alle: ohne den Filter nach Bereichen (Cloud-Abgleich, E15: unverändert in diesem Paket). */
  bereichAus: toolBereichAus,
  /** Bereich eines Werkzeugs ("training" | "health" | "skin") oder null (übergreifend/unbekannt) */
  bereichVon: function(name){ return TOOL_BEREICH[name] || null; },
  list: function(o){
    return [
      {name:"get_config", description:"Liefert die aktuelle UI-Konfiguration der App (Module, Reihenfolge, Sichtbarkeit, Labels, Übersicht, Profil, Anzeige im Training) und eine Kurzbeschreibung des Schemas.",
        inputSchema:{type:"object", properties:{}},
        execute:async function(){ var c = BL.config.get(); return cap({preset:c.preset, dock:c.dock, bereiche:BL.bereiche.aktiv(c), hinweis_bereiche:BL.bereiche.alleAn(c) ? undefined : BEREICHE_TEXT, module:cfgOverview(c), uebersicht:c.overview, labels:c.labels, tl:c.tl, schema:SCHEMA_TEXT, presets:Object.keys(BL.config.presets)}); }},
      {name:"set_config", description:"Schlägt eine Änderung der UI-Konfiguration vor (Module ein-/ausblenden, umbenennen, umsortieren, Übersichts-Abschnitte/Kacheln, Labels, Profil). Die Änderung wird dem Nutzer als Karte gezeigt und erst nach „Übernehmen“ validiert, gespeichert und angewendet. "+SCHEMA_TEXT,
        inputSchema:{type:"object", properties:{patch:{type:"object", description:"Teilobjekt der Konfiguration, siehe Beschreibung"}}, required:["patch"]},
        mutates:true,
        preview:async function(inp){
          var patch = coachPatch(inp), r = merge(state.cfg, patch);
          var lines = cfgDiffLines(state.cfg, r.cfg);
          if(r.dropped.length) lines.push("Verworfen (ungültig): " + r.dropped.slice(0, 8).join(", "));
          if(inp && isObj(inp.patch) && inp.patch.bereiche !== undefined) lines.push("Verworfen: bereiche (Bereiche ändert nur der Nutzer in den Einstellungen)");
          if(!lines.length) lines = ["Keine Änderung gegenüber dem aktuellen Stand."];
          return {titel:"Einstellungen ändern", zeilen:lines.slice(0, 40), kind:"config"};
        },
        autoOk:function(inp){ var p = coachPatch(inp); return isObj(p) && Object.keys(p).length > 0 && Object.keys(p).every(function(k){ return AUTO_KEYS.indexOf(k) >= 0; }); },
        execute:async function(inp){
          var r = await BL.config.save(coachPatch(inp));
          var c = r.cfg;
          return cap({ok:true, gespeichert:r.saved, fehler:r.error||undefined, verworfen:r.dropped, preset:c.preset, dock:c.dock,
            module:cfgOverview(c).map(function(m){ return m.reihenfolge+": "+m.label+" ("+m.key+")"+(m.sichtbar?"":" – ausgeblendet"); }),
            uebersicht:c.overview, tl:c.tl});
        }},
      {name:"get_profile", description:"Liefert das Nutzerprofil (Name, Ziele, Notizen, Alter in Jahren, Geschlecht, Ruhepuls- und HFmax-Basis), das der Nutzer in den Einstellungen gepflegt hat. Leere Felder sind nicht gesetzt.",
        inputSchema:{type:"object", properties:{}},
        execute:async function(){
          var c = BL.config.get(), p = c.profile, pz = c.pz || {};
          var ap = null; try{ ap = BL.profiles ? BL.profiles.active() : null; }catch(e){}
          return cap({name:p.name, ziele:p.goals, notizen:p.notes, alter_jahre:ageYears(p.geburtsdatum), geschlecht:p.geschlecht||undefined, ruhepuls_basis:pz.ruhepuls||undefined, hfmax:pz.hfmax||undefined,
            profil:ap ? {name:ap.anzeige || ap.name, hauptprofil:!!ap.hauptprofil} : undefined});
        }},
      {name:"get_training", description:"Trainingsdaten: Sessions der letzten N Tage (Übung, Sätze als kg×Wdh; „+3P“ = 3 Partials nach dem Versagen, zählen nicht als Wdh) und der aktuelle Trainingsplan (config/plan) in Kurzform. "+PLAN_DOC,
        inputSchema:{type:"object", properties:{days:{type:"integer", description:"Zeitraum in Tagen, Standard 28"}}},
        execute:async function(inp){
          var days = Math.max(1, Math.min(120, (inp && inp.days) || 28)), cutoff = isoDaysAgo(days);
          var s = await need("");
          var snap = await s.collection("sessions").orderBy("date","desc").limit(60).get();
          var sessRows = rows(snap), all = sessRows.filter(function(x){ return x.ex && String(x.date) >= cutoff; });
          var katDoc = null; try{ var pk0 = await s.doc("config/plan").get(); if(pk0.exists) katDoc = (pk0.data()||{}).catalog; }catch(e){}   /* TF1: Art der Übung für Drops ohne Gewicht */
          var detail = all.slice(0, 10).map(function(x){
            var exNotes = {};
            (x.ex||[]).forEach(function(e){ if(e && e.next) exNotes[e.name] = String(e.next).slice(0,200); });
            var row = {datum:x.date, fertig:!!x.finished};
            if(x.title) row.titel = String(x.title);                                    /* Split-/Tagesname (nur Ausgabe) */
            if(x.fremd) row.ort = "anderes Studio";                                     /* „Nicht im Home-Gym“: zählt nicht als Referenz für Bestwerte und Ziele */
            if(x.next) row.notiz_naechstes_mal = String(x.next).slice(0,300);           /* „Fürs nächste Mal“ der Einheit; je Übung in uebungs_notizen */
            if(Object.keys(exNotes).length) row.uebungs_notizen = exNotes;
            row.uebungen = (x.ex||[]).map(function(e){
              var bwArt = !!(BL.tlSaetze && BL.tlSaetze.istKoerpergewicht(e.name, katDoc));
              var sets = (e.sets||[]).filter(function(t){ return t && (t.done || t.kg!=null || t.reps!=null) && !(x.finished && t.done===false); });   /* 2.0.1: in abgeschlossenen Einheiten zählen nicht abgehakte Sätze (done:false) nicht; ohne Feld done (alt) weiter */
              var kg = sets.reduce(function(m,t){ return t.kg!=null && t.kg>m ? t.kg : m; }, 0);
              return e.name+" "+(kg?kg+"kg ":"")+sets.map(function(t){ var dr=(t.drops||[]).filter(function(d){ return d && d.reps>0 && (d.kg>0 || (bwArt && !(d.kg<0))); });  return (t.reps!=null?t.reps:"?")+(t.part>0?"+"+Math.round(t.part)+"P":"")+(t.mini?"m":"")+(dr.length?"(Drop "+dr.map(function(d){ return (d.kg>0) ? d.kg+"x"+d.reps : "ohne Gewicht × "+d.reps; }).join(",")+")":""); }).join(",");
            });
            return row;
          });
          var older = all.slice(10).map(function(x){ return {datum:x.date, uebungen:(x.ex||[]).length}; });
          var plan = null;
          try{
            var p = await s.doc("config/plan").get();
            if(p.exists){ var pd = p.data(), cat = {};
              Object.keys(pd.catalog||{}).forEach(function(n){ var c = pd.catalog[n]; cat[n] = (c.grp||"")+" "+(c.sets||"?")+"S "+(c.rest||"?")+"s"+(c.home?" home("+(c.kind||"")+")":"")+(c.myo?" myo":"")+(c.schwer?" schwer+myo":"")+(Array.isArray(c.wdh)?" Wdh "+c.wdh[0]+"–"+c.wdh[1]:"")+(c.part&&c.part.auf?" partials "+c.part.auf+"/"+(c.part.pos||"unten")+"/"+(c.part.n||"max"):"")+stufenKurzTxt(pd, n, sessRows); });
              plan = {goal:pd.goal, homeInit:pd.homeInit, blocks:pd.blocks, cycle:pd.cycle || undefined, katalog:cat};
            }
          }catch(e){}
          /* Plan zuerst, Sessions so viele wie ins 6-KB-Limit passen (die ältesten werden zu Kurzzeilen) */
          var out = {tage:days, anzahl_sessions:all.length, plan:plan, sessions:detail, aeltere_sessions:older};
          while(JSON.stringify(out).length > TOOL_CAP && out.sessions.length > 1){
            var d = out.sessions.pop(); out.aeltere_sessions.unshift({datum:d.datum, uebungen:d.uebungen.length});
          }
          if(JSON.stringify(out).length > TOOL_CAP && out.plan) out.plan.katalog = "(zu groß, weggelassen – Übungsnamen stehen in plan.blocks)";
          return cap(out);
        }},
      {name:"get_training_sessions", description:"Trainingseinheiten der letzten N Tage (höchstens 14) vollständig, wie die App sie speichert (Felder der App: id, date, n, title, finished, ex:[{name, sets:[{tag, kg, reps, done, part, mini, drops, at}]}], feedback = Rückmeldung nach der Einheit). Gedacht zum Abgleich zwischen der Handy-App und der Browser-Version; für Auswertungen reicht get_training. Abgeschlossene Einheiten und liegen gebliebene offene (über 6 Stunden ohne Änderung), neueste zuerst. Mit seit (JJJJ-MM-TT) nur Einheiten ab diesem Tag.",
        inputSchema:{type:"object", properties:{days:{type:"integer", description:"Zeitraum in Tagen, Standard und höchstens 14"}, seit:{type:"string", description:"Nur Einheiten ab diesem Tag (JJJJ-MM-TT)"}}},
        execute:async function(inp, ctx){
          var days = Math.max(1, Math.min(14, (inp && inp.days) || 14)), cutoff = isoDaysAgo(days);
          if(inp && typeof inp.seit === "string" && /^\d{4}-\d{2}-\d{2}$/.test(inp.seit) && inp.seit > cutoff) cutoff = inp.seit;
          var s = await need("");
          var snap = await s.collection("sessions").orderBy("date","desc").limit(60).get();
          var jetzt = Date.now();
          var list = rows(snap).filter(function(x){
            if(!x.ex || String(x.date) < cutoff) return false;
            var voll = (x.ex||[]).some(function(e){ return (e.sets||[]).some(function(t){ return t && t.reps>0; }); });
            return voll && (x.finished || (x.t && jetzt - x.t > 6*3600e3));          /* laufende Einheit erst, wenn sie fertig ist oder 6 h liegt */
          });
          var fb = {};
          try{ var fs = await s.collection("feedback").orderBy("date","desc").limit(40).get(); rows(fs).forEach(function(f){ if(f && f.sessionId) fb[f.sessionId] = f; }); }catch(e){}
          var out = {tage:days, seit:cutoff, anzahl:list.length, sessions:list.map(function(x){ var o = JSON.parse(JSON.stringify(x)); var f = fb[x.id]; if(f) o.feedback = JSON.parse(JSON.stringify(f)); return o; })};
          var grenze = ctx && ctx.cloud ? 150000 : TOOL_CAP;                        /* Cloud: eigener Platz auf dem Server (150 KB); im Coach knapp */
          while(JSON.stringify(out).length > grenze && out.sessions.length > 1){ out.sessions.pop(); out.gekuerzt_aeltere = true; }
          out.anzahl = out.sessions.length;
          return ctx && ctx.cloud ? out : cap(out);
        }},
      {name:"get_body", description:"Körperwerte der letzten N Tage aus dem Gesundheits-Cockpit: je Tag Gewicht, Ruhepuls, HRV (Nacht), Schritte, Schlafdauer/Tiefschlaf/REM in Minuten der Nacht (Fitbit, Teile einer Nacht zusammengeführt; ist die Fitbit-Nacht unvollständig, also über 60 min ohne Phasendaten oder unter 70 % des Withings-Schlafs, oder fehlt sie, gilt die passive Withings-Messung, begründet in schlaf_quelle; schlaf_ohne_daten_min nur wenn größer 0; Nickerchen getrennt als nickerchen_min), Erholungs-Score, Blutdruck, SpO2 (Nacht, %), Atemfrequenz (Nacht, pro Minute) und verbrannte Energie (kcal, Tagessumme). Mit EEG-Nächten des Stirnbands Muse zusätzlich tief_eeg_min (Tiefschlaf laut Muse, Referenz) und tief_kal_min (Gerätewert, aus den eigenen EEG-Nächten je Gerät kalibriert; tief_kal_n = Anzahl der gepaarten Nächte); tief_min bleibt der Gerätewert. tief_eeg_min steht für jede erfasste Muse-Nacht, auch bei ausgeschalteter Kalibrierung; die App selbst ersetzt den Gerätewert erst, wenn die Muse-Nacht die Gerätenacht zu mindestens 80 % überlappt. Passt die Ausgabe nicht ins Limit, fehlen die ältesten Tage (gezeigt_tage, hinweis_gekuerzt). Nur verfügbar, wenn der Nutzer die Freigabe für Körperdaten erteilt hat.",
        inputSchema:{type:"object", properties:{days:{type:"integer", description:"Zeitraum in Tagen, Standard 14"}}},
        koerper:true,
        execute:async function(inp, ctx){
          var days = Math.max(1, Math.min(60, (inp && inp.days) || 14)), cutoff = isoDaysAgo(days);
          var s = await need("");
          var res = await Promise.all([recent(s,"hc_tage","datum",cutoff,1000), recent(s,"hc_schlaf","datum",cutoff,200), recent(s,"pz_erholung","datum",cutoff,100), recent(s,"hc_blutdruck","datum",cutoff,300)]);
          var by = {};
          function day(d){ return by[d] || (by[d] = {datum:d}); }
          res[0].forEach(function(r){
            var f = r.felder || {}, d = day(r.datum);
            if(r.typ==="Gewicht" && f.Gewicht) d.gewicht = r1(f.Gewicht.avg);
            if(r.typ==="Gewicht" && f["Körperfettanteil"]) d.kfa = r1(f["Körperfettanteil"].avg);
            if(r.typ==="Ruhepuls" && f.Ruheherzfrequenz) d.ruhepuls = r1(f.Ruheherzfrequenz.avg);
            if(r.typ==="HRV" && f["HRV (Nacht, RMSSD)"]) d.hrv = r1(f["HRV (Nacht, RMSSD)"].avg);
            if(r.typ==="Schritte" && f.Schritte) d.schritte = Math.round(f.Schritte.sum);
            if(r.typ==="SpO2" && f["SpO2 (%)"]) d.spo2 = r1(f["SpO2 (%)"].avg);
            if(r.typ==="Atmung" && f["Atemfrequenz pro Minute"]) d.atemfrequenz = r1(f["Atemfrequenz pro Minute"].avg);
            if(r.typ==="Verbrannte Energie" && f.Gesamtkalorien) d.energie_kcal = Math.round(f.Gesamtkalorien.sum);
          });
          /* Schlaf je Nacht nach der Quellenregel (gemeinsame Auswahl BL.healthMap.pickSleep, dieselbe wie in Snapshot und Ziele):
             Teile einer Fitbit-Nacht sind zusammengeführt; Fitbit gilt, solange die Nacht vollständig ist (höchstens 60 min ohne Phasendaten, Schlaf mindestens 70 % der Withings-Messung),
             sonst die passive Withings-Messung (in schlaf_quelle begründet); kürzere Sitzungen derselben Quelle = Nickerchen (separat); nie gemittelt */
          var picked = BL.healthMap.pickSleep(res[1]);
          Object.keys(picked).forEach(function(k){
            var p = picked[k], n = p.nacht, d = day(k), HM = BL.healthMap;
            var ohne = Math.round(HM.sleepCompleteness(p.passiv && p.alt.fitbit ? p.alt.fitbit : n, null).ohneDaten_min);   /* Minuten ohne Phasendaten der Fitbit-Nacht (bei Withings-Wahl: der Grund) */
            d.schlaf_min = n.schlaf; d.tief_min = n.tief; d.rem_min = n.rem;
            d.schlaf_quelle = !p.passiv ? (n.teile > 1 ? "fitbit (" + n.teile + " Teile)" : "fitbit")
              : p.grund === "fitbit_unvollstaendig_luecke" ? "withings (Fitbit-Nacht unvollständig: " + ohne + " min ohne Daten)"
              : p.grund === "fitbit_unvollstaendig_kurz" ? "withings (Fitbit-Nacht zu kurz)" : "withings (passive Messung)";
            if(ohne > 0) d.schlaf_ohne_daten_min = ohne;
            if(p.naps.length) d.nickerchen_min = p.napMin;
          });
          /* EEG-Referenz (PLAN-EEG-SCHLAF 3.5): nur wenn BL.sleepEeg vorhanden ist und es Muse-Nächte gibt; Kalibrierung über 100 Tage unabhängig vom Anzeigezeitraum */
          try{
            var SE = BL.sleepEeg;
            if(SE && typeof SE.nights === "function" && typeof SE.calibrateAll === "function"){
              var eegDocs = await recent(s, "eeg_sitzungen", "datum", isoDaysAgo(101), 200).catch(function(){ return []; });
              var eegN = eegDocs.length ? SE.nights(eegDocs) : {};
              if(Object.keys(eegN).length){
                var hc100 = days >= 100 ? res[1] : await recent(s, "hc_schlaf", "datum", isoDaysAgo(100), 400), pk100 = days >= 100 ? picked : BL.healthMap.pickSleep(hc100);
                var arr100 = Object.keys(pk100).sort().map(function(k){ return pk100[k]; });
                var kal = SE.calibrateAll(eegN, arr100, isoDaysAgo(0)), cf = null;
                try{ cf = await s.doc("config/schlaf").get(); }catch(e){}
                var ein = !(cf && cf.exists && cf.data() && cf.data().eeg_kalibrierung === false);
                Object.keys(eegN).forEach(function(k){ if(k >= cutoff && eegN[k] && typeof eegN[k].tief === "number") day(k).tief_eeg_min = r1(eegN[k].tief); });
                if(ein) Object.keys(picked).forEach(function(k){
                  var d = by[k], p = picked[k], kk = kal && kal[p.passiv ? "withings" : "fitbit"];
                  if(!d || d.tief_eeg_min != null || !kk || !kk.ok || typeof p.nacht.tief !== "number") return;
                  var kv = SE.korrigiert(p.nacht.tief, kk);
                  if(kv && typeof kv.wert === "number"){ d.tief_kal_min = Math.round(kv.wert); d.tief_kal_n = kk.n; }
                });
              }
            }
          }catch(e){}
          res[2].forEach(function(r){ var d = day(r.datum); d.erholung = r.score; d.erholung_band = r.band; });
          res[3].forEach(function(r){ var d = day(r.datum); (d.bp = d.bp || []).push(r.sys+"/"+r.dia); });
          var list = Object.keys(by).sort().map(function(k){ return by[k]; });
          /* Zu große Ausgabe: die ältesten Tage entfallen (nie Felder, nie ein abgeschnittener String); in der Cloud (ctx.cloud) gilt ein größeres Limit */
          var limit = ctx && ctx.cloud ? 20000 : TOOL_CAP, out = {tage:days, werte:list}, total = list.length;
          if(JSON.stringify(out).length > limit){
            out.gezeigt_tage = total; out.hinweis_gekuerzt = "";
            while(list.length > 1 && JSON.stringify(out).length > limit){
              list.shift(); out.gezeigt_tage = list.length; out.hinweis_gekuerzt = "nur die neuesten " + list.length + " von " + total + " Tagen";
            }
            if(list.length === total) delete out.hinweis_gekuerzt;
          }
          return out;
        }},
      {name:"get_blood_latest", description:"Letzter Wert je Blutmarker mit Einheit, Referenzbereich (Richtwert), Status (hi/lo/ok), Datum, Labor und TRT-Dosis zum Zeitpunkt. Nur beschreiben, nicht diagnostizieren.",
        inputSchema:{type:"object", properties:{}},
        execute:async function(){
          var s = await need("");
          var res = await Promise.all([s.collection("werte").get(), s.collection("marker").get().catch(function(){ return null; })]);
          var cat = {}; (BL.data.bwCatalog||[]).forEach(function(m){ cat[m.id] = m; });
          rows(res[1]).forEach(function(m){ cat[m.id] = m; });
          var last = {}; rows(res[0]).forEach(function(w){ if(!last[w.marker] || w.datum > last[w.marker].datum) last[w.marker] = w; });
          var out = Object.keys(last).map(function(id){
            var w = last[id], m = cat[id] || {name:id, unit:""}, st = "";
            /* Laborreferenz im Dokument (ref_lo/ref_hi, Einheit des Werts) vor Katalog – wie im Blutwerte-Modul und im Snapshot */
            var lab = typeof w.ref_lo==="number" || typeof w.ref_hi==="number";
            var lo = lab ? (typeof w.ref_lo==="number" ? w.ref_lo : null) : m.lo, hi = lab ? (typeof w.ref_hi==="number" ? w.ref_hi : null) : m.hi, unit = typeof w.einheit==="string" ? w.einheit : m.unit;
            if(hi!=null && w.wert > hi && w.q!=="<") st = "hi"; else if(lo!=null && (w.wert < lo || (w.q==="<" && w.wert <= lo))) st = "lo"; else if(lo!=null || hi!=null) st = "ok";
            return {marker:m.name, wert:(w.q||"")+w.wert, einheit:unit, ref:(lo!=null?lo:"")+"–"+(hi!=null?hi:""), ref_quelle: lab ? (w.ref_quelle||"Labor") : "Richtwert", status:st, datum:w.datum, labor:w.labor||undefined, trt:w.trt||undefined};
          }).sort(function(a,b){ return b.datum.localeCompare(a.datum); });
          var o = cap({anzahl:out.length, werte:out});
          if(o.gekuerzt){ o = cap({anzahl:out.length, werte:out.map(function(x){ return {marker:x.marker, wert:x.wert, einheit:x.einheit, status:x.status, datum:x.datum}; })}); }
          return o;
        }},
      {name:"get_bio_age", description:"Biologisches Alter je Blutabnahme: Bortz Age und PhenoAge, berechnet mit dem Rechenkern des Longevity-World-Cup-Rechners nur aus Markern derselben Abnahme. Mit chronologischem Alter, Differenz, Vollständigkeit, fehlenden Markern und greifenden Caps; PhenoAge zusätzlich mit der Konstante der PLOS-Korrektur 2019.",
        inputSchema:{type:"object", properties:{}},
        execute:async function(){
          var dob = BL.config.get().profile.geburtsdatum;
          if(!dob) return {fehler:"Geburtsdatum nicht gesetzt", hinweis:"Das biologische Alter braucht das Geburtsdatum. Bitte den Nutzer, es in den Einstellungen unter Profil einzutragen (Geburtsdatum nicht raten)."};
          var s = await need("");
          var all = BL.clocks.computeAll(rows(await s.collection("werte").get()));
          var r2 = function(x){ return x==null ? null : Math.round(x*100)/100; };
          return cap({geburtsdatum:dob, hinweis:"n=1, Einzelwerte schwanken; Unterschiede unter 2 Jahren nicht belastbar. Unter TRT senken niedriges SHBG und hohe Erythrozyten die Bortz-Uhr.",
            abnahmen: all.map(function(r){ return {datum:r.datum, alter_chronologisch:r2(r.alter),
              bortz_age: r.bortz.alter!=null ? {alter:r2(r.bortz.alter), differenz:r2(r.bortz.alter-r.alter)} : {vollstaendig:r.bortz.vorhanden+"/"+r.bortz.gesamt, fehlt:r.bortz.fehlt},
              phenoage: r.pheno.alter!=null ? {alter:r2(r.pheno.alter), differenz:r2(r.pheno.alter-r.alter), alter_plos2019:r2(r.pheno.alter_plos)} : {vollstaendig:r.pheno.vorhanden+"/"+r.pheno.gesamt, fehlt:r.pheno.fehlt},
              caps:r.caps.length ? r.caps : undefined}; }),
            fitness_dontdie: await (async function(){
              try{ var t = rows(await s.collection("dd_tests").get()).map(function(d){ return Object.assign({}, d, {datum:d.id}); }).sort(function(a,b){ return b.datum.localeCompare(a.datum); });
                return t.length ? {hinweis:"Einordnung je Test nach Don't-Die-Normtabellen (Männer); kein Gesamtalter, da die Formel der App nicht öffentlich ist.", letzte:BL.dontdie.evaluate(t[0]).tests.map(function(x){ return {test:x.name, wert:x.wert, einordnung:x.rang, status:x.st, ziel:x.ziel}; }), datum:t[0].datum, messungen:t.length} : "noch keine Messung";
              }catch(e){ return "nicht lesbar"; } })()});
        }},
      {name:"get_nutrition", description:"Ernährung kompakt: typischer Tag (Mahlzeiten, Zeiten, Lebensmittel), Tageswerte (kcal, Protein, Ballaststoffe), Nährstoff-Check mit Lücken, offene Vorschläge. Im Feld profil steht das Ernährungsprofil des Nutzers (Ernährungsform, Konzepte, Allergien und Unverträglichkeiten, Abneigungen, Zielrichtung, berechnete Zielwerte), falls er eines angelegt hat; beachte es bei allen Ernährungsfragen. Über die Cloud nur mit freigegebenen Körperwerten. Ein Profil legst du mit propose_nutrition_profile als Vorschlag an. tage_14: erfasste Tage der letzten 14 Tage mit Quelle (auto = automatisch angenommen, nicht bestätigt). nicht_ausgewertet: Tage, die der Nutzer von der Auswertung ausgeschlossen hat (nicht zählen, nicht als Lücke werten).",
        inputSchema:{type:"object", properties:{}},
        execute:async function(inp, ctx){
          var s = await need("");
          var withProfil = !(ctx && ctx.cloud && !ctx.profil);   /* Allergien sind Gesundheitsdaten: in den Cloud-Cache nur mit dem Körperwerte-Schalter */
          var res = await Promise.all([s.doc("beispieltag/standard").get(), s.doc("snapshot/aktuell").get().catch(function(){ return null; }), s.collection("vorschlaege").get().catch(function(){ return null; }),
            withProfil ? s.doc("config/ernaehrungsprofil").get().catch(function(){ return null; }) : Promise.resolve(null),
            recent(s, "ernaehrung_log", "datum", isoDaysAgo(13), 60).catch(function(){ return []; })]);
          var day = res[0].exists ? res[0].data() : null, snap = res[1] && res[1].exists ? res[1].data() : null;
          var tag = day && {titel:day.titel, hinweis:day.hinweis, mahlzeiten:(day.mahlzeiten||[]).map(function(m){ return {name:m.name, zeit:m.zeit, items:(m.items||[]).map(function(i){ return i.ref+" "+(i.label||""); })}; }), supplements:(day.supplements||[]).map(function(x){ return x.name; })};
          var er = snap && snap.ernaehrung;
          var offen = rows(res[2]).filter(function(v){ return v.status==="offen"; }).map(function(v){ return v.titel; });
          var out = {};
          if(withProfil){ var pd = res[3] && res[3].exists ? res[3].data() : null; out.profil = pd && BL.nutri ? BL.nutri.coachProfil(pd) : null; }
          out.typischer_tag = tag;
          out.tageswerte = er ? {kcal:er.kcal, protein_g:er.protein, ballaststoffe_g:er.ballast} : null;
          out.luecken = er ? (er.check||[]).filter(function(c){ return c.st!=="ok"; }).map(function(c){ return c.k+" "+c.pct+"%"; }) : null;
          out.offene_vorschlaege = offen;
          /* Auto-Füllen: erfasste Tage mit Quelle, damit der Coach angenommene (auto) von bestätigten Tagen trennen kann */
          /* Tage mit auswerten:false (Nutzer hat sie ausgeschlossen, core/79-er-check.js) zählen nirgends; sie stehen getrennt in nicht_ausgewertet */
          var zaehlt = function(r){ return BL.erCheck ? BL.erCheck.zaehlt(r) : !(r && r.auswerten === false); };
          var alle = (res[4] || []).filter(function(r){ return r && r.datum; }).sort(function(a, b){ return a.datum < b.datum ? 1 : a.datum > b.datum ? -1 : 0; });
          var aus = alle.filter(function(r){ return !zaehlt(r); }).map(function(r){ return r.datum; });
          var tage = alle.filter(zaehlt).slice(0, 14)
            .map(function(r){ var x = {datum:r.datum, kcal:r.summe && r.summe.kcal, protein_g:r.summe && r.summe.protein_g, quelle:r.quelle}; if(r.geprueft) x.geprueft = true; return x; });
          out.tage_14 = tage;
          if(aus.length){ out.nicht_ausgewertet = aus.slice(0, 14); out.hinweis_ausgewertet = "Tage in nicht_ausgewertet hat der Nutzer als nicht auswertbar markiert (z. B. unvollständig erfasst); sie zählen in keiner Statistik."; }
          if(tage.some(function(x){ return x.quelle === "auto"; })) out.hinweis_auto = "Tage mit quelle auto wurden automatisch wie die Vorlage angenommen, nicht bestätigt.";
          var o = cap(out);
          if(o.gekuerzt && out.nicht_ausgewertet && out.nicht_ausgewertet.length > 7){ out.nicht_ausgewertet = out.nicht_ausgewertet.slice(0, 7); o = cap(out); }
          if(o.gekuerzt && out.tage_14.length > 7){ out.tage_14 = out.tage_14.slice(0, 7); o = cap(out); }
          if(o.gekuerzt && out.typischer_tag){ out.typischer_tag.mahlzeiten = out.typischer_tag.mahlzeiten.map(function(m){ return {name:m.name, zeit:m.zeit, n:m.items.length}; }); o = cap(out); }
          return o;
        }},
      {name:"get_supplements", description:"Aktive Supplements und Medikamente (aus dem Ernährungsplan/Supplements) mit Dosierung und Einnahmezeit. Hat ein Eintrag feste Einnahmetage, steht wochentage dabei (1 = Montag bis 7 = Sonntag); ohne wochentage gilt täglich. Mit alle=true auch pausierte und geplante.",
        inputSchema:{type:"object", properties:{alle:{type:"boolean"}}},
        execute:async function(inp){
          var s = await need("sp_");
          var items = rows(await s.collection("items").get());
          var keep = (inp && inp.alle) ? ["aktiv","unregelmaessig","pausiert","geplant"] : ["aktiv","unregelmaessig"];
          var out = items.filter(function(i){ return keep.indexOf(i.status)>=0; }).map(function(i){
            var wt = BL.intake && BL.intake.wochentageOf ? BL.intake.wochentageOf(i) : [];
            return {name:i.name, art:i.kategorie, status:i.status, dosierung:i.dosierung, zeiten:i.einnahmezeit, wochentage:wt.length?wt:undefined, zweck:i.zweck||undefined};
          });
          var res = {anzahl:out.length, items:out};
          /* Adhärenz aus dem Einnahme-Log (BL.intake, 77-ext-log.js), falls vorhanden: Anteil der eingetragenen Einnahmen */
          try{ if(BL.intake && BL.intake.adherence){ var ad = await BL.intake.adherence(7); if(ad && ad.prozent != null){ res.adhaerenz_7t = ad.prozent;
            /* Auto-Füllen: angenommene Einnahmen sind nicht bestätigt (Details in get_intake) */
            if(ad.auto > 0){ res.automatisch_anteil_7t = ad.auto_prozent; res.hinweis_auto = "adhaerenz_7t enthält automatisch angenommene Einnahmen (Auto-Füllen), nicht vom Nutzer bestätigt; Details in get_intake."; } } } }catch(e){}
          return cap(res);
        }},
      {name:"generate_plan", description:"Erzeugt regelbasiert einen vollständigen Trainingsplan (Split nach Trainingstagen, Übungen aus dem Katalog der App, Sätze nach Zeitbudget und Wochenvolumen) und schlägt ihn dem Nutzer als Karte vor; nach Bestätigung wird er wie bei save_training_plan gespeichert (Sicherung des bisherigen Plans in config/plan_backup) und die Angaben landen in config/trainingsprofil. Nur mit den echten Angaben des Nutzers aufrufen, nichts raten. Für Änderungen an einem bestehenden Plan stattdessen get_training lesen und save_training_plan verwenden.",
        inputSchema:{type:"object", properties:{
          tage:{type:"integer", minimum:2, maximum:6, description:"Trainingstage pro Woche"},
          level:{type:"string", enum:["einsteiger","fortgeschritten","erfahren"], description:"einsteiger: unter 6 Monate, fortgeschritten: 6 bis 24 Monate, erfahren: über 2 Jahre"},
          zeit:{type:"integer", enum:[30,45,60,75,90], description:"Minuten je Einheit inklusive Aufwärmen und Pausen"},
          ziele:{type:"array", items:{type:"string", enum:["muskelaufbau","kraft","fettabbau","gesundheit","ausdauer"]}, description:"ein oder mehrere Ziele"},
          schwerpunkt:{type:"string", description:"optional, eines der Ziele; bestimmt den Trainingsmodus"},
          ausstattung:{type:"string", enum:["studio","homegym","beides"]},
          einschraenkungen:{type:"array", items:{type:"string", enum:["schulter","knie","ruecken"]}, description:"betroffene Übungen werden weggelassen"}},
          required:["tage","level","zeit","ziele","ausstattung"]},
        mutates:true,
        /* optionale Vorabprüfung (Guardrails können sie vor dem Anlegen der Karte aufrufen): ungültige Angaben gehen als Werkzeugfehler ans Modell */
        check:function(inp){ var v = BL.plangen.validate(inp); if(!v.ok) throw new Error("Angaben ungültig: " + v.fehler.join("; ")); },
        preview:async function(inp){
          var g = BL.plangen.generate(inp), z = g.zusammenfassung, pv = planPreview(g.plan, await planPrepare(g.plan));
          pv.titel = "Trainingsplan erzeugen: " + z.splitName + ", " + z.tage + " Tage";
          pv.zeilen = ["Modus " + z.goalName + ", " + z.zeit + " min je Einheit"].concat(pv.zeilen.slice(0, 30), z.hinweise.slice(0, 6));
          return pv;
        },
        execute:async function(inp){
          var g = BL.plangen.generate(inp), r = await savePlan(g.plan), s = await need("");
          await s.doc("config/trainingsprofil").set(Object.assign({v:1, t:Date.now()}, BL.plangen.validate(inp).a));
          return cap(Object.assign(r, {split:g.zusammenfassung.splitName, modus:g.zusammenfassung.goalName, hinweise:g.zusammenfassung.hinweise.slice(0, 6)}));
        }},
      {name:"save_training_plan", description:"Schlägt einen Trainingsplan für config/plan vor, den das Trainingslog liest. Der Nutzer bestätigt ihn als Karte, erst dann wird gespeichert. Katalog und goal/homeInit werden mit dem bestehenden Plan gemergt, der alte Plan wird als config/plan_backup gesichert. "+PLAN_DOC,
        inputSchema:{type:"object", properties:{plan:{type:"object", description:"{blocks:[...], catalog?:{...}, goal?:string, homeInit?:number}"}}, required:["plan"]},
        mutates:true,
        preview:async function(inp){ var plan = inp && inp.plan; return planPreview(plan, await planPrepare(plan)); },
        execute:async function(inp){ return savePlan(inp && inp.plan); }},
    ].concat(BL.goals ? BL.goals.tools().map(goalMutating) : []).concat(BL.importer ? [proposeImportTool()] : []).concat(BL.toolsWrite ? BL.toolsWrite.list() : []).map(function(t){
      if(t.bereich === undefined && TOOL_BEREICH[t.name]) t.bereich = TOOL_BEREICH[t.name];
      return t;
    }).filter(function(t){
      /* Körperwerte (Health Connect) nur nach ausdrücklicher Freigabe in der Einwilligung; Werkzeuge ausgeblendeter Bereiche entfallen im selben Filter */
      if(t.koerper && !(BL.guard && BL.guard.consent.koerperdaten())) return false;
      if(!(o && o.alle) && t.bereich && BL.bereiche && !BL.bereiche.an(t.bereich)) return false;
      return true;
    });
  }
};
