/* ===================================================================
   BL.plangen – regelbasierter Plan-Generator (offline, deterministisch; PLAN-TRAINING.md, Besitzer S1)
   Aus den Angaben des Fragebogens (Tage, Erfahrung, Zeit, Ziele, Ausstattung, Einschränkungen) entsteht ein Trainingsplan im Format von
   config/plan (blocks/rotate/catalog/goal/homeInit) plus zwei additive Felder: cycle (feste Reihenfolge der Einheiten, je Einheit die
   Variante jedes Blocks) und meta (Erzeugungsdaten). Pläne ohne cycle laufen im Trainingslog wie bisher.

   Schnittstelle (rein funktional, ohne DOM, Store und Zugriff auf BL.config; nur lesend BL.exvis.muscles für die Muskelzuordnung):
     VERSION, MODES, CATALOG, PATTERNS, SPLITS, LEVEL, TIME                Tabellen
     validate(a)            -> {ok, a, fehler[], korrekturen[]}           Eingabe normalisieren (a enthält nie t oder v)
     goalFor(a)             -> "einstieg"|"erhalt"|"aufbau_defizit"|"maingaining"|"aufbau"|"kraft"
     splitFor(a)            -> {id, name, perWeek, days:[{name, tpl, v}]}
     estimateSeconds(liste, goal, catalog?) -> Sekunden einer Einheit      Zeitmodell (Annahme, keine Studie)
     dayExercises(plan, i)  -> [{name, typ, sets, warm, kind}]            Übungen von Zyklustag i in Einheitenreihenfolge
     weeklyVolume(plan)     -> {<Muskel>: harte Sätze pro Woche}          Zählung wie muscleVolume() im Trainingslog (Satz mal Gewicht 1 / 0,5)
     generate(a)            -> {plan, zusammenfassung}                    wirft Error, wenn validate(a).ok false ist
   Zwei Aufrufe mit gleicher Eingabe liefern gleiche Ergebnisse (außer meta.erstellt), es gibt keine Zufallszahlen.

   Quellen der Regeln (Kurzliste, Begründung im Plan): Schoenfeld, Ogborn, Krieger 2016 (Frequenz) und 2017 (Dosis-Wirkung Wochensätze);
   Baz-Valle et al. 2022, Pelland et al. 2024 (abnehmender Grenznutzen); Robinson et al. 2024 (Nähe zum Versagen); ACSM Position Stand 2009
   (Progression, Pausen); Schoenfeld et al. 2016/2017 (Pausen, Lasten); Coleman et al. 2024 (kein fester Deload).
   Das Zeitmodell (estimateSeconds), die Obergrenzen der Übungszahl je Level und die Zuordnung der Übungen zu Mustern sind eigene Annahmen.
   =================================================================== */
BL.plangen = (function(){
  "use strict";

  var VERSION = 1;

  /* ---------- Eingabewerte ---------- */
  var LEVELS = ["einsteiger","fortgeschritten","erfahren"];
  var TIMES = [30,45,60,75,90];
  var GOALS = ["muskelaufbau","kraft","fettabbau","gesundheit","ausdauer"];
  var EQUIP = ["studio","homegym","beides"];
  var LIMITS = ["schulter","knie","ruecken"];
  var LIMIT_TXT = {schulter:"Schulter", knie:"Knie", ruecken:"Rücken"};

  /* ---------- Modi: Kopie der tl-MODES (vol, rir, C, I) plus „Einstieg“; ein Unit-Test vergleicht mit modules/tl/script.js ---------- */
  var MODES = {
    einstieg:{name:"Einstieg", vol:[8,12], rir:"2–3", C:{a:8,b:12,rest:90}, I:{a:10,b:15,rest:60}},
    erhalt:{name:"Muskelerhalt", vol:[6,10], rir:"2–3", C:{a:6,b:10,rest:90}, I:{a:10,b:15,rest:60}},
    aufbau_defizit:{name:"Aufbau im Defizit", vol:[10,15], rir:"1–2", C:{a:6,b:10,rest:90}, I:{a:10,b:15,rest:60}},
    maingaining:{name:"Maingaining", vol:[12,18], rir:"1–2", C:{a:6,b:12,rest:120}, I:{a:10,b:15,rest:75}},
    aufbau:{name:"Aufbau", vol:[12,20], rir:"0–2", C:{a:6,b:12,rest:120}, I:{a:10,b:20,rest:75}},
    kraft:{name:"Kraft", vol:[8,12], rir:"1–3", C:{a:3,b:6,rest:180}, I:{a:6,b:10,rest:90}}
  };

  /* ---------- Übungskatalog des Generators: genau die Übungen in EXMAP (tl) und BL.exvis ----------
     Spalten: Name, Gruppe, Muster, Typ (C Grundübung, I Isolation), Ort (gym = nur Studio, home = Kurzhantel/Körpergewicht/Band/Zeit, auch im Studio),
     kind (Gewichtsart wie im Trainingslog), zu meiden bei (Einschränkungen), kg-Schritt, hx (steht in HOME_EX des Trainingslogs).
     Ausgeschlossen: „Trizeps Pushdown“ (alter Eintrag). Muskeln je Übung werden nicht dupliziert, sondern aus BL.exvis.muscles gelesen. */
  var ROWS = [
    ["Beinpresse","Beine","squat","C","gym","kg","",5,0],
    ["Beinpresse einbeinig","Beine","squat2","I","gym","kg","knie",5,0],
    ["Beinstrecker","Beine","quadiso","I","gym","kg","knie",2.5,0],
    ["Beinbeuger liegend","Beine","legcurl","I","gym","kg","",2.5,0],
    ["Glute Kickback","Beine","glute","I","gym","kg","",2.5,0],
    ["Adduktoren","Beine","hipacc","I","gym","kg","",2.5,0],
    ["Abduktoren","Beine","hipacc","I","gym","kg","",2.5,0],
    ["Goblet Squat","Beine","squat","C","home","db","",2,1],
    ["Bulgarian Split Squat","Beine","squat2","C","home","db","knie",2,1],
    ["Ausfallschritte","Beine","squat2","C","home","db","knie",2,0],
    ["Wandsitz","Beine","quadiso","I","home","time","knie",null,0],
    ["Rumänisches Kreuzheben Kurzhantel","Beine","hinge","C","home","db","ruecken",2,1],
    ["Hip Thrust Bank","Beine","hinge","C","home","db","",2,1],
    ["Pulldown breit","Rücken","vpull","C","gym","kg","schulter",2.5,0],
    ["Pulldown mittel","Rücken","vpull","C","gym","kg","",2.5,0],
    ["Pulldown eng","Rücken","vpull","C","gym","kg","",2.5,0],
    ["Reverse Pulldown eng","Rücken","vpull","C","gym","kg","",2.5,0],
    ["Rudern vertikal breit","Rücken","hpull","C","gym","kg","",2.5,0],
    ["Rudern vertikal mittel","Rücken","hpull","C","gym","kg","",2.5,0],
    ["Rudern vertikal eng","Rücken","hpull","C","gym","kg","",2.5,0],
    ["Klimmzug","Rücken","vpull","C","home","bw","schulter",null,1],
    ["Klimmzug mit Band","Rücken","vpull","C","home","band","schulter",null,1],
    ["Kurzhantel Rudern einarmig","Rücken","hpull","C","home","db","",2,1],
    ["Facepull","Schulter","reardelt","I","gym","kg","",2.5,0],
    ["Aufrechtes Rudern Kabel","Schulter","latraise","I","gym","kg","schulter",2.5,0],
    ["Scaption Kabel","Schulter","latraise","I","gym","kg","",1.25,0],
    ["Seitheben Maschine","Schulter","latraise","I","gym","kg","",2.5,0],
    ["Kurzhantel Reverse Flys","Schulter","reardelt","I","home","db","",1,1],
    ["Kurzhantel Schulterdrücken","Schulter","vpress","C","home","db","schulter",2,1],
    ["Arnold Press","Schulter","vpress","C","home","db","schulter",2,1],
    ["Kurzhantel Seitheben","Schulter","latraise","I","home","db","",1,1],
    ["Scaption Kurzhantel","Schulter","latraise","I","home","db","",1,1],
    ["Brustmaschine eng","Brust","hpress","C","gym","kg","",2.5,0],
    ["Dip-Maschine","Brust","hpress2","C","gym","kg","schulter",2.5,0],
    ["Butterfly","Brust","fly","I","gym","kg","schulter",2.5,0],
    ["Multipresse Bankdrücken","Brust","hpress","C","gym","kg","",2.5,0],
    ["Multipresse Schrägbankdrücken","Brust","hpress2","C","gym","kg","",2.5,0],
    ["Multipresse Schulterdrücken","Schulter","vpress","C","gym","kg","schulter",2.5,0],
    ["Multipresse Kniebeuge","Beine","squat","C","gym","kg","knie,ruecken",2.5,0],
    ["Kurzhantel Bankdrücken","Brust","hpress","C","home","db","",2,1],
    ["Kurzhantel Schrägbankdrücken","Brust","hpress2","C","home","db","",2,1],
    ["Liegestütze","Brust","hpress","C","home","bw","",null,1],
    ["Bizeps Curl Kabel","Arme","biceps","I","gym","kg","",2.5,0],
    ["Trizeps Pushdown Seil","Arme","triceps","I","gym","kg","",2.5,0],
    ["Trizeps Pushdown SZ","Arme","triceps","I","gym","kg","",2.5,0],
    ["Kurzhantel Bizeps Curl","Arme","biceps","I","home","db","",1,1],
    ["Hammer Curl","Arme","biceps","I","home","db","",1,1],
    ["Kurzhantel Skull Crusher","Arme","triceps","I","home","db","",1,1],
    ["Trizeps Überkopf Kurzhantel","Arme","triceps","I","home","db","schulter",1,1],
    ["Plank","Rumpf","core","I","home","time","",null,1],
    ["Crunch","Rumpf","core","I","home","bw","",null,1],
    ["Beinheben liegend","Rumpf","core","I","home","bw","ruecken",null,1],
    ["Seitstütz","Rumpf","core","I","home","time","",null,1]
  ];
  var CATALOG = {};
  ROWS.forEach(function(r){
    CATALOG[r[0]] = {grp:r[1], pat:r[2], typ:r[3], loc:r[4], kind:r[5], avoid:r[6] ? r[6].split(",") : [], step:r[7], hx:!!r[8]};
  });

  /* Kandidaten je Muster in Prioritätsreihenfolge. Variante v nimmt den (v mod rot)-ten erlaubten Kandidaten, in einer Einheit ohne Dublette;
     rot ist die Zahl der gleichwertigen Kandidaten am Listenanfang (gleicher Zielmuskel, ähnliche Belastung): so bleibt das Wochenvolumen bei
     jeder Variante gleich. Die übrigen Einträge dienen als Alternativen und Ersatz, wenn die vorderen belegt oder gefiltert sind.
     „studio“ und „beides“ nutzen gym, „homegym“ nutzt home. Rudern: nur „breit“ und „mittel“ belasten den oberen Rücken voll, „eng“ vor allem
     den Latissimus. */
  var PATTERNS = {
    squat:{rot:2, gym:["Beinpresse","Goblet Squat","Multipresse Kniebeuge","Beinpresse einbeinig","Bulgarian Split Squat"], home:["Goblet Squat","Bulgarian Split Squat","Ausfallschritte","Wandsitz"]},
    squat2:{rot:2, gym:["Bulgarian Split Squat","Beinpresse einbeinig","Ausfallschritte"], home:["Bulgarian Split Squat","Ausfallschritte"]},
    hinge:{rot:2, gym:["Rumänisches Kreuzheben Kurzhantel","Hip Thrust Bank","Beinbeuger liegend"], home:["Rumänisches Kreuzheben Kurzhantel","Hip Thrust Bank"]},
    quadiso:{rot:2, gym:["Beinstrecker","Beinpresse einbeinig","Wandsitz"], home:["Wandsitz","Ausfallschritte"]},
    legcurl:{rot:1, gym:["Beinbeuger liegend","Glute Kickback"], home:["Hip Thrust Bank"]},
    glute:{rot:3, gym:["Hip Thrust Bank","Glute Kickback","Abduktoren"], home:["Hip Thrust Bank","Bulgarian Split Squat"]},
    hipacc:{rot:1, gym:["Adduktoren","Abduktoren"], home:[]},
    hpress:{rot:3, gym:["Brustmaschine eng","Kurzhantel Bankdrücken","Dip-Maschine","Multipresse Bankdrücken","Kurzhantel Schrägbankdrücken"], home:["Kurzhantel Bankdrücken","Liegestütze","Kurzhantel Schrägbankdrücken"]},
    hpress2:{rot:2, gym:["Kurzhantel Schrägbankdrücken","Dip-Maschine","Multipresse Schrägbankdrücken","Liegestütze"], home:["Kurzhantel Schrägbankdrücken","Liegestütze"]},
    fly:{rot:1, gym:["Butterfly"], home:[]},
    vpull:{rot:3, gym:["Pulldown mittel","Pulldown breit","Pulldown eng","Reverse Pulldown eng","Klimmzug mit Band","Klimmzug"], home:["Klimmzug mit Band","Klimmzug"]},
    hpull:{rot:2, gym:["Rudern vertikal mittel","Rudern vertikal breit","Rudern vertikal eng","Kurzhantel Rudern einarmig"], home:["Kurzhantel Rudern einarmig"]},
    vpress:{rot:2, gym:["Kurzhantel Schulterdrücken","Arnold Press","Multipresse Schulterdrücken"], home:["Kurzhantel Schulterdrücken","Arnold Press"]},
    latraise:{rot:3, gym:["Kurzhantel Seitheben","Scaption Kabel","Scaption Kurzhantel","Aufrechtes Rudern Kabel","Seitheben Maschine"], home:["Kurzhantel Seitheben","Scaption Kurzhantel"]},
    reardelt:{rot:2, gym:["Facepull","Kurzhantel Reverse Flys"], home:["Kurzhantel Reverse Flys"]},
    biceps:{rot:3, gym:["Bizeps Curl Kabel","Kurzhantel Bizeps Curl","Hammer Curl"], home:["Kurzhantel Bizeps Curl","Hammer Curl"]},
    triceps:{rot:3, gym:["Trizeps Pushdown Seil","Trizeps Pushdown SZ","Trizeps Überkopf Kurzhantel","Kurzhantel Skull Crusher"], home:["Kurzhantel Skull Crusher","Trizeps Überkopf Kurzhantel"]},
    core:{rot:4, gym:["Plank","Crunch","Beinheben liegend","Seitstütz"], home:["Plank","Crunch","Beinheben liegend","Seitstütz"]}
  };
  /* Ersatzmuster, wenn nach dem Filter (Einschränkungen, Ausstattung, Dubletten) kein Kandidat bleibt */
  var FALLBACK = {vpull:"hpull", hpull:"vpull", vpress:"latraise", quadiso:"squat2", squat2:"squat", legcurl:"hinge", glute:"hinge", hpress2:"hpress", fly:"hpress2"};

  /* ---------- Muskeln ---------- */
  var MUSCLES = ["Brust","Schultern","Hintere Schulter","Bizeps","Trizeps","Latissimus","Oberer Rücken","Unterer Rücken","Bauch","Quadrizeps","Adduktoren","Gesäß","Beinbeuger"];
  var MAIN = ["Brust","Schultern","Latissimus","Oberer Rücken","Quadrizeps","Beinbeuger","Gesäß","Bizeps","Trizeps"];    /* Zielbereich laut Modus; nur diese werden aufgefüllt */
  var GRPMAP = {"Beine":"Quadrizeps","Rücken":"Latissimus","Schulter":"Schultern","Brust":"Brust","Arme":"Bizeps","Rumpf":"Bauch"};
  function musOf(name){
    var t = (typeof BL !== "undefined" && BL.exvis && BL.exvis.muscles) ? BL.exvis.muscles[name] : null;
    if(t) return t;
    var c = CATALOG[name], o = {}; if(c && GRPMAP[c.grp]) o[GRPMAP[c.grp]] = 1;      /* Rückfall ohne BL.exvis: nur der Hauptmuskel der Gruppe */
    return o;
  }

  /* ---------- Blöcke (Reihenfolge = Reihenfolge in der Einheit) ---------- */
  var BLOCK_ORDER = ["beine","brust","ruecken","schulter","arme_tri","arme_bi","rumpf"];
  var BLOCKS = {
    beine:{grp:"Beine"}, brust:{grp:"Brust"}, ruecken:{grp:"Rücken"}, schulter:{grp:"Schulter"},
    arme_tri:{grp:"Arme", label:"Trizeps"}, arme_bi:{grp:"Arme", label:"Bizeps"}, rumpf:{grp:"Rumpf"}
  };

  /* ---------- Level, Sätze, Zeit ---------- */
  /* Sätze je Übung [Standard, Minimum, Maximum]; Zeile core = Rumpfübungen; Modus kraft überschreibt die Grundübungen */
  var LEVEL = {
    einsteiger:{cap:6, warm:1, sets:{C:[2,2,3], I:[2,1,3], core:[2,1,3]}},
    fortgeschritten:{cap:8, warm:2, sets:{C:[3,2,4], I:[3,2,4], core:[2,1,3]}},
    erfahren:{cap:10, warm:2, sets:{C:[3,2,5], I:[3,2,4], core:[2,1,3]}}
  };
  var KRAFT_C = [4,3,5];
  /* Obergrenze der Übungen je Vorlage und Level (eigene Annahme) */
  var TPL_CAP = {OBER:{einsteiger:5, fortgeschritten:7, erfahren:8}, UNTER:{einsteiger:5, fortgeschritten:6, erfahren:7}};
  /* Aufwärmsätze nur für die ersten Grundübungen dieser Muster (mit Gewicht) */
  var WARM_PATS = {squat:1, hpress:1, vpull:1, hpull:1, hinge:1};
  /* Zeitmodell (eigene Annahme, keine Studie): Sekunden */
  var TIME = {puffer:120, warmGen:300, warmGenEinstieg:360, trans:60, nach:30, warmSet:25, warmRest:45, setC:30, setI:35, setTime:45};

  /* ---------- Splits ---------- */
  var SPLITS = {
    ganzkoerper_ab:{name:"Ganzkörper A/B"},
    ganzkoerper_abc:{name:"Ganzkörper A/B/C"},
    ober_unter:{name:"Ober/Unter"},
    ober_unter_gk:{name:"Ober/Unter + Ganzkörper"},
    ppl_ul:{name:"Push/Pull/Beine + Ober/Unter"},
    ppl2:{name:"Push/Pull/Beine ×2"}
  };
  function D(name, tpl, v){ return {name:name, tpl:tpl, v:v}; }
  function splitFor(a){
    var t = a.tage, lv = a.level, id, days, perWeek = t;
    if(t <= 2){ id = "ganzkoerper_ab"; days = [D("Ganzkörper A","GK",0), D("Ganzkörper B","GK",1)]; }
    else if(t === 3){
      if(lv === "einsteiger"){ id = "ganzkoerper_ab"; days = [D("Ganzkörper A","GK",0), D("Ganzkörper B","GK",1)]; }
      else { id = "ganzkoerper_abc"; days = [D("Ganzkörper A","GK",0), D("Ganzkörper B","GK",1), D("Ganzkörper C","GK",2)]; }
    }
    else if(t === 4){ id = "ober_unter"; days = [D("Oberkörper A","OBER",0), D("Unterkörper A","UNTER",0), D("Oberkörper B","OBER",1), D("Unterkörper B","UNTER",1)]; }
    else if(lv === "einsteiger"){
      id = "ober_unter_gk"; perWeek = 5;                       /* auch bei 6 Tagen: 5 Einheiten */
      days = [D("Oberkörper A","OBER",0), D("Unterkörper A","UNTER",0), D("Oberkörper B","OBER",1), D("Unterkörper B","UNTER",1), D("Ganzkörper","GK",0)];
    }
    else if(t === 5){ id = "ppl_ul"; days = [D("Push","PUSH",0), D("Pull","PULL",0), D("Beine","BEINE",0), D("Oberkörper","OBER",1), D("Unterkörper","UNTER",1)]; }
    else { id = "ppl2"; days = [D("Push A","PUSH",0), D("Pull A","PULL",0), D("Beine A","BEINE",0), D("Push B","PUSH",1), D("Pull B","PULL",1), D("Beine B","BEINE",1)]; }
    return {id:id, name:SPLITS[id].name, perWeek:perWeek, days:days};
  }

  /* ---------- Tagesvorlagen: Slots in Reihenfolge; opt = nur zum Auffüllen eines Volumendefizits ---------- */
  function S(pat, blk, opt, shift){ return {pat:pat, blk:blk, opt:!!opt, shift:shift || 0}; }
  var TPL = {
    GK: function(v){ var ev = v % 2 === 0; return [
      S("squat","beine"), S("hpress","brust"), S(v === 0 ? "vpull" : "hpull","ruecken"), S("hinge","beine"), S(ev ? "latraise" : "vpress","schulter"), S("core","rumpf"),
      S("biceps","arme_bi",1), S("triceps","arme_tri",1), S("reardelt","schulter",1), S(ev ? "legcurl" : "quadiso","beine",1), S(v === 0 ? "hpull" : "vpull","ruecken",1)]; },
    OBER: function(v){ var ev = v % 2 === 0; return [
      S("hpress","brust"), S(ev ? "vpull" : "hpull","ruecken"), S(ev ? "hpull" : "vpull","ruecken"), ev ? S("hpress2","brust") : S("vpress","schulter"),
      S("latraise","schulter"), S("triceps","arme_tri"), S("biceps","arme_bi"), S("reardelt","schulter")]; },
    UNTER: function(v){ var ev = v % 2 === 0; return [
      S("squat","beine"), S("hinge","beine"), S(ev ? "quadiso" : "squat2","beine"), S(ev ? "legcurl" : "glute","beine"), S("core","rumpf"),
      S("hipacc","beine",1), S("core","rumpf",1,1)]; },
    PUSH: function(){ return [
      S("hpress","brust"), S("hpress2","brust"), S("vpress","schulter"), S("latraise","schulter"), S("triceps","arme_tri"), S("fly","brust",1), S("triceps","arme_tri",1,1)]; },
    PULL: function(){ return [
      S("vpull","ruecken"), S("hpull","ruecken"), S("reardelt","schulter"), S("biceps","arme_bi"), S("hpull","ruecken",1,1), S("biceps","arme_bi",1,1)]; },
    BEINE: function(){ return [
      S("squat","beine"), S("hinge","beine"), S("quadiso","beine"), S("legcurl","beine"), S("core","rumpf"), S("glute","beine",1), S("hipacc","beine",1)]; }
  };

  /* ---------- Eingabe prüfen ---------- */
  function num(x){ var n = (typeof x === "string" && x.trim() !== "") ? Number(x) : x; return (typeof n === "number" && isFinite(n)) ? n : null; }
  function has(list, x){ return list.indexOf(x) >= 0; }
  function nearest(list, x){ var best = list[0]; list.forEach(function(v){ if(Math.abs(v - x) < Math.abs(best - x)) best = v; }); return best; }
  function pickList(src, allowed){            /* bekannte Werte in fester Reihenfolge, ohne Dubletten */
    var arr = Array.isArray(src) ? src : [];
    return allowed.filter(function(k){ return arr.indexOf(k) >= 0; });
  }
  /** Eingabe normalisieren. ok ist false, wenn tage, level, zeit oder ausstattung fehlen bzw. außerhalb des Bereichs liegen. */
  function validate(inp){
    var src = (inp && typeof inp === "object") ? inp : {}, fehler = [], korr = [];
    var a = {tage:null, level:null, zeit:null, ziele:[], schwerpunkt:null, ausstattung:"studio", einschraenkungen:[]};

    var t = num(src.tage);
    if(t === null) fehler.push("tage fehlt (Zahl von 2 bis 6)");
    else if(t < 2 || t > 6){ fehler.push("tage muss zwischen 2 und 6 liegen (war " + t + ")"); a.tage = Math.max(2, Math.min(6, Math.round(t))); }
    else { a.tage = Math.round(t); if(a.tage !== t) korr.push("tage auf " + a.tage + " gerundet"); }

    if(has(LEVELS, src.level)) a.level = src.level;
    else fehler.push("level muss einsteiger, fortgeschritten oder erfahren sein");

    var z = num(src.zeit);
    if(z === null) fehler.push("zeit fehlt (Minuten je Einheit: 30, 45, 60, 75 oder 90)");
    else if(z < 20 || z > 120){ fehler.push("zeit muss 30, 45, 60, 75 oder 90 Minuten sein (war " + z + ")"); a.zeit = nearest(TIMES, z); }
    else { a.zeit = nearest(TIMES, z); if(a.zeit !== z) korr.push("zeit auf " + a.zeit + " Minuten gesetzt"); }

    a.ziele = pickList(src.ziele, GOALS);
    if(Array.isArray(src.ziele) && a.ziele.length !== src.ziele.filter(function(x, i, l){ return l.indexOf(x) === i; }).length) korr.push("unbekannte Ziele verworfen");
    if(!a.ziele.length){ a.ziele = ["gesundheit"]; korr.push("keine Ziele angegeben: Gesundheit angenommen"); }
    if(src.schwerpunkt != null && src.schwerpunkt !== ""){
      if(has(a.ziele, src.schwerpunkt)) a.schwerpunkt = src.schwerpunkt; else korr.push("schwerpunkt gehört nicht zu den Zielen und wurde verworfen");
    }

    if(src.ausstattung == null || src.ausstattung === "") korr.push("ausstattung fehlt: Studio angenommen");
    else if(has(EQUIP, src.ausstattung)) a.ausstattung = src.ausstattung;
    else fehler.push("ausstattung muss studio, homegym oder beides sein");

    a.einschraenkungen = pickList(src.einschraenkungen, LIMITS);
    return {ok:fehler.length === 0, a:a, fehler:fehler, korrekturen:korr};
  }

  /* ---------- Ziel -> Modus ---------- */
  function primaryGoal(a){
    if(a.schwerpunkt) return a.schwerpunkt;
    var order = ["kraft","fettabbau","muskelaufbau","gesundheit","ausdauer"];
    for(var i = 0; i < order.length; i++) if(has(a.ziele, order[i])) return order[i];
    return "gesundheit";
  }
  function goalFor(a){
    if(a.level === "einsteiger") return "einstieg";
    var g = primaryGoal(a);
    if(g === "kraft") return "kraft";
    if(g === "fettabbau") return "aufbau_defizit";
    if(g === "muskelaufbau") return a.level === "fortgeschritten" ? "maingaining" : "aufbau";
    return "erhalt";
  }

  /* ---------- Sätze, Aufwärmen, Zeit ---------- */
  function setsRange(level, goal, c){
    var row = c.pat === "core" ? "core" : c.typ;
    if(row === "C" && goal === "kraft") return KRAFT_C;
    return LEVEL[level].sets[row];
  }
  function warmDefault(level, goal, c){
    if(c.typ !== "C" || !WARM_PATS[c.pat] || c.kind === "bw" || c.kind === "band" || c.kind === "time") return 0;
    return goal === "kraft" ? 3 : LEVEL[level].warm;
  }
  function warmN(w){ return w === true ? 1 : Math.max(0, Math.min(3, +w || 0)); }
  function exSeconds(M, typ, sets, warm, kind){
    var set = kind === "time" ? TIME.setTime : (typ === "C" ? TIME.setC : TIME.setI), rest = M[typ === "C" ? "C" : "I"].rest;
    return TIME.trans + warm * (TIME.warmSet + TIME.warmRest) + sets * set + Math.max(0, sets - 1) * rest + TIME.nach;
  }
  /** Dauer einer Einheit in Sekunden. Einträge: Objekte {typ, sets, warm, kind} oder Namen (dann aus catalog, sonst CATALOG). */
  function estimateSeconds(list, goal, catalog){
    var M = MODES[goal] || MODES.erhalt, t = goal === "einstieg" ? TIME.warmGenEinstieg : TIME.warmGen;
    (list || []).forEach(function(it){
      var n = typeof it === "string" ? it : (it && it.name), c = (catalog && n && catalog[n]) || {}, b = (n && CATALOG[n]) || {};
      var o = (it && typeof it === "object") ? it : {};
      var typ = o.typ || c.type || b.typ || "I", sets = o.sets != null ? o.sets : (c.sets != null ? c.sets : 3);
      var warm = warmN(o.warm != null ? o.warm : c.warm), kind = o.kind || c.kind || b.kind || "kg";
      t += exSeconds(M, typ, sets, warm, kind);
    });
    return t;
  }
  function setCost(M, e){ return (e.kind === "time" ? TIME.setTime : (e.typ === "C" ? TIME.setC : TIME.setI)) + M[e.typ].rest; }

  /* ---------- Hilfen zum Plan ---------- */
  function dayExercises(plan, i){
    var d = plan && plan.cycle && plan.cycle.days && plan.cycle.days[i], out = [];
    if(!d) return out;
    (plan.blocks || []).forEach(function(b){
      var k = b.key || b.grp, vi = d.pick ? d.pick[k] : null;
      if(vi == null || !b.rotate || !b.rotate[vi]) return;
      b.rotate[vi].forEach(function(n){
        var c = (plan.catalog && plan.catalog[n]) || {}, g = CATALOG[n] || {};
        out.push({name:n, typ:c.type || g.typ || "I", sets:c.sets != null ? c.sets : 3, warm:warmN(c.warm), kind:c.kind || g.kind || "kg"});
      });
    });
    return out;
  }
  function weeklyVolume(plan){
    var days = (plan && plan.cycle && plan.cycle.days) || [], v = {};
    MUSCLES.forEach(function(m){ v[m] = 0; });
    if(!days.length) return v;
    var pw = (plan.meta && plan.meta.tage_pro_woche) || days.length, f = pw / days.length;
    days.forEach(function(d, i){
      dayExercises(plan, i).forEach(function(e){
        var mm = musOf(e.name); Object.keys(mm).forEach(function(m){ v[m] = (v[m] || 0) + e.sets * mm[m] * f; });
      });
    });
    return v;
  }

  /* ---------- Kontext einer Erzeugung ---------- */
  function makeCtx(a){
    var goal = goalFor(a), split = splitFor(a), lim = a.einschraenkungen;
    var ctx = {a:a, goal:goal, M:MODES[goal], level:a.level, split:split, f:split.perWeek / split.days.length,
      budget:a.zeit * 60 - TIME.puffer, warmGen:goal === "einstieg" ? TIME.warmGenEinstieg : TIME.warmGen,
      minEx:(a.zeit === 30 || goal === "kraft") ? 2 : 3, cand:{}, mus:{}, warm:{}, days:[], flags:{}, notes:[]};
    ctx.allowed = function(n){
      var c = CATALOG[n]; if(!c) return false;
      if(a.ausstattung === "homegym" && c.loc !== "home") return false;
      for(var i = 0; i < c.avoid.length; i++) if(has(lim, c.avoid[i])) return false;
      return true;
    };
    return ctx;
  }
  function mus(ctx, n){ return ctx.mus[n] || (ctx.mus[n] = musOf(n)); }
  function candidates(ctx, pat){
    if(ctx.cand[pat]) return ctx.cand[pat];
    var src = PATTERNS[pat] || {gym:[], home:[]}, base = ctx.a.ausstattung === "homegym" ? src.home : src.gym;
    return (ctx.cand[pat] = base.filter(ctx.allowed));
  }
  /** Kandidat für Muster pat, Variante v, ohne bereits genutzte Namen; zuerst die gleichwertigen vorderen Kandidaten (Rotation), dann der Rest,
      dann das Ersatzmuster. -> Name oder null */
  function choose(ctx, pat, v, used){
    var p = pat, hops = 0;
    while(p && hops++ < 3){
      var lst = candidates(ctx, p), w = Math.max(1, Math.min(lst.length, (PATTERNS[p] || {}).rot || lst.length)), i, n;
      for(i = 0; i < w && lst.length; i++){ n = lst[(v + i) % w]; if(!used[n]) return n; }
      for(i = w; i < lst.length; i++){ n = lst[i]; if(!used[n]) return n; }
      p = FALLBACK[p];
    }
    return null;
  }
  function newItem(ctx, name, slot, slotIdx){
    var c = CATALOG[name], rg = setsRange(ctx.level, ctx.goal, c), sets = rg[0];
    if(ctx.warm[name] == null) ctx.warm[name] = warmDefault(ctx.level, ctx.goal, c);
    ctx.days.forEach(function(d){ d.ex.forEach(function(e){ if(e.name === name) sets = e.sets; }); });   /* gleiche Übung in anderer Einheit: gleiche Satzzahl */
    return {name:name, grp:c.grp, pat:c.pat, typ:c.typ, kind:c.kind, blk:slot.blk, ord:slotIdx, opt:slot.opt, sets:sets, min:rg[1], max:rg[2], mus:mus(ctx, name)};
  }
  function usedOf(d){ var u = {}; d.ex.forEach(function(e){ u[e.name] = 1; }); return u; }
  function sortDay(d){
    d.ex.sort(function(x, y){ return (BLOCK_ORDER.indexOf(x.blk) - BLOCK_ORDER.indexOf(y.blk)) || (x.ord - y.ord); });
  }
  function capOf(ctx, d){
    var c = LEVEL[ctx.level].cap, t = TPL_CAP[d.tpl]; if(t) c = Math.min(c, t[ctx.level]);
    return Math.min(c, d.slots.length);
  }
  function exTime(ctx, e){ return exSeconds(ctx.M, e.typ, e.sets, ctx.warm[e.name] || 0, e.kind); }
  function dayTime(ctx, d){ var t = ctx.warmGen; d.ex.forEach(function(e){ t += exTime(ctx, e); }); return t; }
  function volume(ctx){
    var v = {}; MUSCLES.forEach(function(m){ v[m] = 0; });
    ctx.days.forEach(function(d){ d.ex.forEach(function(e){ for(var m in e.mus) v[m] += e.sets * e.mus[m] * ctx.f; }); });
    return v;
  }

  /* ---------- Satzzahl gilt je Übung in allen Einheiten (der Katalog hat nur einen Wert je Übungsname) ---------- */
  function setN(ctx, name, val){ ctx.days.forEach(function(d){ d.ex.forEach(function(e){ if(e.name === name) e.sets = val; }); }); }
  function countOf(ctx, name){ var n = 0; ctx.days.forEach(function(d){ d.ex.forEach(function(e){ if(e.name === name) n++; }); }); return n; }
  function stdSets(ctx, name){ return setsRange(ctx.level, ctx.goal, CATALOG[name])[0]; }

  /* ---------- Schritt 3: Einheiten aus den Vorlagen ---------- */
  function buildDays(ctx){
    ctx.days = ctx.split.days.map(function(def, idx){
      var d = {idx:idx, name:def.name, tpl:def.tpl, v:def.v, slots:TPL[def.tpl](def.v), ex:[]};
      var cap = capOf(ctx, d), used = {};
      for(var i = 0; i < d.slots.length && d.ex.length < cap; i++){
        var s = d.slots[i]; if(s.opt) continue;
        var n = choose(ctx, s.pat, d.v + s.shift, used);
        if(!n){ ctx.flags.leer = true; continue; }
        used[n] = 1; d.ex.push(newItem(ctx, n, s, i));
      }
      sortDay(d);
      return d;
    });
  }

  /* ---------- Schritt 4: Zeitbudget einhalten ---------- */
  /* Index der Übung mit der höchsten Slot-Nummer (= geringste Priorität in der Vorlage), die pred erfüllt; -1, wenn keine */
  function lastBy(d, pred){
    var at = -1;
    d.ex.forEach(function(e, i){ if(pred(e) && (at < 0 || e.ord > d.ex[at].ord)) at = i; });
    return at;
  }
  function trimDay(ctx, d){
    var guard = 0, trimmed = false;
    while(dayTime(ctx, d) > ctx.budget && guard++ < 200){
      trimmed = true;
      /* (b) bei der Übung mit der geringsten Priorität, die noch Reserve hat, einen Satz abziehen */
      var i = lastBy(d, function(e){ return e.sets > e.min; });
      if(i >= 0){ setN(ctx, d.ex[i].name, d.ex[i].sets - 1); continue; }
      /* (c) die Übung mit der geringsten Priorität entfernen (Rumpf zuletzt), solange genug Übungen bleiben */
      if(d.ex.length > ctx.minEx){
        i = lastBy(d, function(e){ return e.pat !== "core"; });
        if(i < 0) i = lastBy(d, function(){ return true; });
        d.ex.splice(i, 1); continue;
      }
      /* (d) Aufwärmsätze verringern (gilt für die Übung in allen Einheiten) */
      i = lastBy(d, function(e){ return (ctx.warm[e.name] || 0) > 0; });
      if(i >= 0){ ctx.warm[d.ex[i].name]--; continue; }
      break;
    }
    return trimmed;
  }

  /* ---------- Schritt 5: Überhang abbauen, dann Defizite auffüllen ---------- */
  function hiOf(ctx){ return ctx.M.vol[1]; }
  function loOf(ctx){ return ctx.M.vol[0]; }
  /** passt ein Zusatz (dSets Sätze einer Übung mit Muskeln mm) unter die Obergrenze? */
  function fitsHi(ctx, vol, mm, dSets){
    for(var m in mm) if(vol[m] + mm[m] * dSets * ctx.f > hiOf(ctx) + 1e-6) return false;
    return true;
  }
  function reduceOne(ctx){
    var vol = volume(ctx), hi = hiOf(ctx), lo = loOf(ctx), worst = null;
    MUSCLES.forEach(function(m){ var over = vol[m] - (hi + 2); if(over > 1e-9 && (!worst || over > worst.over)) worst = {m:m, over:over}; });
    if(!worst) return false;
    /* erst ohne Hauptmuskeln unter den Zielbereich zu drücken; bleibt es weit über der Obergrenze (mehr als 1 Satz über dem Hinweis-Schwellwert), geht die Obergrenze vor */
    return reduceStep(ctx, vol, lo, worst, true) || (worst.over > 1 && reduceStep(ctx, vol, lo, worst, false));
  }
  function reduceStep(ctx, vol, lo, worst, protect){
    var best = null;
    ctx.days.forEach(function(d){
      d.ex.forEach(function(e, k){
        var w = e.mus[worst.m] || 0; if(w <= 0) return;
        var cls = null, dSets = countOf(ctx, e.name);          /* ein Satz weniger gilt in allen Einheiten mit dieser Übung */
        if(e.typ === "I" && e.sets > e.min) cls = 0;
        else if(e.typ === "I" && e.pat !== "core" && e.sets <= e.min && d.ex.length > ctx.minEx){ cls = 1; dSets = e.sets; }
        else if(e.typ === "C" && e.sets > e.min) cls = 2;
        else if(!protect && e.typ === "C" && e.pat !== "core" && e.sets <= e.min && d.ex.length > ctx.minEx){ cls = 3; dSets = e.sets; }
        if(cls === null) return;
        if(protect) for(var m in e.mus) if(MAIN.indexOf(m) >= 0 && vol[m] - e.mus[m] * dSets * ctx.f < lo - 1e-6) return;
        var cand = {cls:cls, w:w, sets:e.sets, d:d, k:k, e:e};
        if(!best || cand.cls < best.cls || (cand.cls === best.cls && (cand.w > best.w || (cand.w === best.w && (cand.sets > best.sets || (cand.sets === best.sets && cand.d.idx > best.d.idx)))))) best = cand;
      });
    });
    if(!best) return false;
    if(best.cls === 1 || best.cls === 3) best.d.ex.splice(best.k, 1); else setN(ctx, best.e.name, best.e.sets - 1);
    return true;
  }
  /* Auffüllen: unter allen Zusatzsätzen und neuen Übungen gewinnt, was das relative Defizit aller Hauptmuskeln zusammen je Sekunde
     am stärksten senkt (Grundübungen mit mehreren Muskeln und kurze Pausen gewinnen). Gleichstand: frühere Einheit, frühere Position. */
  function gainOf(ctx, vol, mm, dSets){
    var lo = loOf(ctx), g = 0;
    for(var i = 0; i < MAIN.length; i++){
      var m = MAIN[i], w = mm[m]; if(!w) continue;
      var def = lo - vol[m]; if(def <= 1e-6) continue;
      g += (Math.min(w * dSets * ctx.f, def) / lo) * (def / lo);      /* gewichtet mit dem Defizit: das größte zuerst, damit die Abdeckung ausgewogen bleibt */
    }
    return g;
  }
  function fillOne(ctx){
    var vol = volume(ctx), M = ctx.M, times = ctx.days.map(function(d){ return dayTime(ctx, d); }), best = null, seen = {};
    function consider(c){ if(!best || c.score > best.score + 1e-12 || (Math.abs(c.score - best.score) <= 1e-12 && (c.di < best.di || (c.di === best.di && c.k < best.k)))) best = c; }
    for(var di = 0; di < ctx.days.length; di++){
      var d = ctx.days[di];
      for(var k = 0; k < d.ex.length; k++){
        var e = d.ex[k];
        if(e.sets >= e.max || seen[e.name]) continue;
        seen[e.name] = 1;
        /* Zusatzsatz: gilt in jeder Einheit mit dieser Übung, dort muss die Zeit reichen */
        var cnt = 0, okT = true, cost = setCost(M, e);
        for(var dj = 0; dj < ctx.days.length; dj++) ctx.days[dj].ex.forEach(function(x){ if(x.name === e.name){ cnt++; if(times[dj] + cost > ctx.budget) okT = false; } });
        if(!okT || !fitsHi(ctx, vol, e.mus, cnt)) continue;
        var g1 = gainOf(ctx, vol, e.mus, cnt);
        if(g1 > 1e-9) consider({kind:0, score:g1 / (cost * cnt), di:di, k:k, e:e});
      }
      if(d.ex.length < capOf(ctx, d)){
        var used = usedOf(d);
        for(var si = 0; si < d.slots.length; si++){
          var skip = false; for(var x = 0; x < d.ex.length; x++) if(d.ex[x].ord === si) skip = true;
          if(skip) continue;
          var s = d.slots[si], n = choose(ctx, s.pat, d.v + s.shift, used); if(!n) continue;
          var it = newItem(ctx, n, s, si), c2 = exTime(ctx, it);
          if(times[di] + c2 > ctx.budget || !fitsHi(ctx, vol, it.mus, it.sets)) continue;
          var g2 = gainOf(ctx, vol, it.mus, it.sets);
          if(g2 > 1e-9) consider({kind:1, score:g2 / c2, di:di, k:si, e:it});
        }
      }
    }
    if(!best) return false;
    if(best.kind === 0) setN(ctx, best.e.name, best.e.sets + 1); else { ctx.days[best.di].ex.push(best.e); sortDay(ctx.days[best.di]); }
    return true;
  }

  /* ---------- Ausgabe ---------- */
  function round1(x){ return Math.round(x * 10) / 10; }
  function volumeTable(ctx, vol){
    var lo = loOf(ctx), hi = hiOf(ctx), out = {};
    MUSCLES.forEach(function(m){
      var ist = round1(vol[m] || 0), main = MAIN.indexOf(m) >= 0;
      out[m] = {ist:ist, ziel:[main ? lo : 0, hi], status:(main && ist < lo) ? "niedrig" : (ist > hi + 2 ? "hoch" : "ok")};
    });
    return out;
  }
  function repsOf(ctx, c){
    var t = ctx.M[c.typ === "C" ? "C" : "I"];
    return c.kind === "time" ? [30,60] : [t.a, t.b];
  }
  function altList(ctx, d, e){
    var used = usedOf(d), out = [];
    /* Kandidat für plan_varianten_plus: mehr als zwei Alternativen je Slot */
    [e.pat, FALLBACK[e.pat]].forEach(function(p){
      if(!p) return;
      var lst = candidates(ctx, p), at = lst.indexOf(e.name);
      for(var i = 1; i <= lst.length && out.length < 2; i++){
        var n = lst[(at + i + lst.length) % lst.length];
        if(n !== e.name && !used[n] && out.indexOf(n) < 0 && CATALOG[n].grp === e.grp) out.push(n);
      }
    });
    return out;
  }
  function homeAlt(ctx, d, e){
    if(ctx.a.ausstattung === "homegym" || CATALOG[e.name].loc === "home") return null;
    var used = usedOf(d), hl = ((PATTERNS[e.pat] || {}).home || []).filter(ctx.allowed);
    for(var i = 0; i < hl.length; i++) if(!used[hl[i]]) return hl[i];
    return null;
  }
  function catEntry(ctx, name, sets, warm){
    var c = CATALOG[name], t = ctx.M[c.typ === "C" ? "C" : "I"], o = {grp:c.grp, sets:sets, rest:t.rest, warm:warm, type:c.typ};
    if(c.loc === "home"){ o.home = true; o.kind = c.kind; }
    if(c.step != null) o.step = c.step;
    return o;
  }
  function fmtN(x){ return String(x).replace(".", ","); }

  function hints(ctx, vol, table, trimmed, minN, maxN){
    var a = ctx.a, M = ctx.M, h = [], lo = loOf(ctx), hi = hiOf(ctx), inPlan = {};
    ctx.days.forEach(function(d){ d.ex.forEach(function(e){ inPlan[e.name] = 1; }); });
    if(a.einschraenkungen.length){
      h.push("Einschränkungen (" + a.einschraenkungen.map(function(k){ return LIMIT_TXT[k]; }).join(", ") + "): Betroffene Übungen wurden weggelassen. Bei Schmerzen bitte ärztlich abklären; dieser Plan ersetzt keine Diagnose oder Therapie.");
      if((has(a.einschraenkungen, "knie") || has(a.einschraenkungen, "ruecken")) && (inPlan["Beinpresse"] || inPlan["Goblet Squat"]))
        h.push("Beinpresse und Goblet Squat nur im schmerzfreien Bewegungsumfang ausführen.");
    }
    if(trimmed || minN < ctx.minEx + 1) h.push("Zeit knapp: " + a.zeit + " Minuten reichen für " + (minN === maxN ? minN : minN + " bis " + maxN) + " Übungen pro Einheit. Der Plan ist darauf zugeschnitten; mehr Zeit oder mehr Trainingstage bringen mehr Volumen.");
    var low = MAIN.filter(function(m){ return table[m].status === "niedrig"; });
    if(low.length) h.push("Unter dem Zielbereich (" + lo + "–" + hi + " harte Sätze pro Woche): " + low.map(function(m){ return m + " (" + fmtN(table[m].ist) + ")"; }).join(", ") + ". Mit mehr Zeit, einem zusätzlichen Trainingstag oder weniger gemiedenen Übungen lässt sich das ausgleichen.");
    var high = MUSCLES.filter(function(m){ return table[m].status === "hoch"; });
    if(high.length) h.push("Über dem Zielbereich (" + lo + "–" + hi + "): " + high.map(function(m){ return m + " (" + fmtN(table[m].ist) + ")"; }).join(", ") + ". Bei schlechter Erholung zuerst hier Sätze streichen.");
    if(ctx.flags.leer) h.push("Für einzelne Plätze im Plan blieb wegen Ausstattung oder Einschränkungen keine passende Übung übrig.");
    h.push("Modus „" + M.name + "“: Grundübungen " + M.C.a + "–" + M.C.b + " Wdh mit " + M.C.rest + " s Pause, Isolation " + M.I.a + "–" + M.I.b + " Wdh mit " + M.I.rest + " s, " + M.rir + " Wdh Reserve, " + M.vol[0] + "–" + M.vol[1] + " harte Sätze pro Muskel und Woche."
      + (ctx.goal === "erhalt" ? " Erhalt = moderates Volumen, 2–3 Wdh Reserve." : ""));
    if(ctx.goal === "kraft") h.push("Kraft-Modus: 3–6 Wdh, 3 min Pause – die Einheiten werden länger. Bei wenig Zeit ist Muskelaufbau die bessere Wahl.");
    if(a.tage === 6 && a.level === "einsteiger") h.push("6 Tage sind für Einsteiger nicht nötig: Der Plan hat 5 Einheiten pro Woche.");
    if(a.tage === 3 && a.level === "einsteiger") h.push("Drei Einheiten pro Woche im Wechsel: A, B, A, in der nächsten Woche B, A, B.");
    h.push("Progression: Die App schlägt jedes Mal Gewicht und Wiederholungen vor – erst mehr Wiederholungen, am oberen Ende des Bereichs mehr Gewicht (ca. +2–10 %, ACSM).");
    h.push("Deload: Die App empfiehlt eine leichte Woche, wenn die Leistung in 2 von 3 Analysen zurückgeht oder 8 Wochen ohne Fortschritt vergehen (Plan-Editor → Deload).");
    if(has(a.ziele, "ausdauer")) h.push("Ausdauer: 2–3× pro Woche 20–40 min Zone 2 an freien Tagen oder nach dem Krafttraining.");
    h.push("Die Reihenfolge der Übungen lässt sich im Plan-Editor per Griff ändern.");
    return h;
  }

  function generate(inp){
    var v = validate(inp);
    if(!v.ok) throw new Error("Angaben unvollständig oder ungültig: " + v.fehler.join("; "));
    var a = v.a, ctx = makeCtx(a), M = ctx.M;
    buildDays(ctx);
    var trimmed = false;
    ctx.days.forEach(function(d){ if(trimDay(ctx, d)) trimmed = true; });
    /* ein gekürzter Satz gilt in allen Einheiten: noch einmal prüfen, bis alles im Budget liegt */
    var g0 = 0, again = true;
    while(again && g0++ < 20){ again = false; ctx.days.forEach(function(d){ if(dayTime(ctx, d) > ctx.budget){ trimDay(ctx, d); again = true; } }); }
    var g1 = 0; while(g1++ < 200 && reduceOne(ctx)) { /* Überhang abbauen */ }
    var g2 = 0; while(g2++ < 300 && fillOne(ctx)) { /* Defizite auffüllen */ }

    /* Blöcke und Zyklus: gleiche Übungslisten teilen sich eine Variante */
    var lists = {}, cycleDays = [];
    ctx.days.forEach(function(d){
      var by = {}, pick = {};
      d.ex.forEach(function(e){ (by[e.blk] = by[e.blk] || []).push(e.name); });
      BLOCK_ORDER.forEach(function(k){
        if(!by[k]) return;
        var arr = lists[k] = lists[k] || [], sig = by[k].join("|"), idx = -1;
        arr.forEach(function(x, i){ if(idx < 0 && x.join("|") === sig) idx = i; });
        if(idx < 0){ arr.push(by[k]); idx = arr.length - 1; }
        pick[k] = idx;
      });
      cycleDays.push({name:d.name, pick:pick});
    });
    var blocks = [];
    BLOCK_ORDER.forEach(function(k){
      if(!lists[k]) return;
      var b = {grp:BLOCKS[k].grp, key:k}; if(BLOCKS[k].label) b.label = BLOCKS[k].label;
      b.rotate = lists[k]; blocks.push(b);
    });

    /* Katalog: gewählte Übungen, Alternativen, Homegym-Alternativen, alle erlaubten HOME_EX */
    var catalog = {};
    function addCat(name, sets, warm){ if(!catalog[name]) catalog[name] = catEntry(ctx, name, sets, warm); }
    ctx.days.forEach(function(d){ d.ex.forEach(function(e){ addCat(e.name, e.sets, ctx.warm[e.name] || 0); }); });
    ctx.days.forEach(function(d){ d.ex.forEach(function(e){
      altList(ctx, d, e).concat([homeAlt(ctx, d, e)]).forEach(function(n){ if(n) addCat(n, stdSets(ctx, n), warmDefault(ctx.level, ctx.goal, CATALOG[n])); });
    }); });
    Object.keys(CATALOG).forEach(function(n){ if(CATALOG[n].hx && ctx.allowed(n)) addCat(n, stdSets(ctx, n), 0); });

    /* Zusammenfassung, Volumen, Dauer */
    var vol = volume(ctx), table = volumeTable(ctx, vol), dauer = {}, minN = 99, maxN = 0, tageListe = [];
    ctx.days.forEach(function(d, i){
      var sec = dayTime(ctx, d), min = Math.min(a.zeit, Math.ceil((sec + TIME.puffer) / 60));
      dauer[d.name] = min; minN = Math.min(minN, d.ex.length); maxN = Math.max(maxN, d.ex.length);
      tageListe.push({idx:i, name:d.name, dauer_min:min, uebungen:d.ex.map(function(e){
        var c = CATALOG[e.name], r = repsOf(ctx, c);
        return {name:e.name, grp:c.grp, blockKey:e.blk, typ:c.typ, sets:e.sets, reps:r, reps_text:r[0] + "–" + r[1] + (c.kind === "time" ? " s" : ""), kind:c.kind,
          warm:ctx.warm[e.name] || 0, pause_s:M[c.typ === "C" ? "C" : "I"].rest, alternativen:altList(ctx, d, e), home:homeAlt(ctx, d, e)};
      })});
    });
    var hin = hints(ctx, vol, table, trimmed, minN, maxN);
    var plan = {blocks:blocks, catalog:catalog, goal:ctx.goal, homeInit:2,
      cycle:{name:ctx.split.name, days:cycleDays},
      meta:{generator:"plangen", v:VERSION, erstellt:new Date().toISOString(), split:ctx.split.id, tage_pro_woche:ctx.split.perWeek,
        antworten:JSON.parse(JSON.stringify(a)), volumen:table, dauer_min:dauer, hinweise:hin}};
    var zusammenfassung = {split:ctx.split.id, splitName:ctx.split.name, goal:ctx.goal, goalName:M.name, tage:ctx.split.perWeek, zeit:a.zeit,
      tage_liste:tageListe, volumen:JSON.parse(JSON.stringify(table)), hinweise:hin.slice()};
    return {plan:plan, zusammenfassung:zusammenfassung};
  }

  return {VERSION:VERSION, MODES:MODES, CATALOG:CATALOG, PATTERNS:PATTERNS, SPLITS:SPLITS, LEVEL:LEVEL, TIME:TIME,
    validate:validate, goalFor:goalFor, splitFor:splitFor, estimateSeconds:estimateSeconds, dayExercises:dayExercises, weeklyVolume:weeklyVolume, generate:generate};
})();
