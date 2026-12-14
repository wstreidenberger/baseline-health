/* ===================================================================
   2. KONFIGURATION
   =================================================================== */
/* Redesign: "uebersicht" heißt jetzt "Heute", "koerper" nur noch "Körper". Alte Standardnamen in gespeicherten Konfigurationen werden in upgradeSaved() umbenannt. */
/* Reihenfolge = Voreinstellung „alles“ (Dock: Heute, Training, Körper, Ernährung, Coach; danach Mehr). Plan 1.7: Anzeigename von „supplements“ ist „Supps & Meds“ (Entscheidung 07.11.2026), der Schlüssel bleibt. Plan 1.8: „pflege“ = „Haut & Pflege“ (Dock-Kurzname „Pflege“), direkt hinter supplements. */
var DEFAULT_MODULES = [["uebersicht","Heute"],["training","Training"],["koerper","Körper"],["ernaehrung","Ernährung"],["coach","Coach"],["ziele","Ziele"],["fotos","Fotos"],["supplements","Supps & Meds"],["pflege","Haut & Pflege"],["blutwerte","Blutwerte"]];
/* Dock (Plan 1.7, Abschnitt 3): fünf feste Plätze = Heute, bis zu drei Bereiche aus cfg.dock (nur dock-fähige, sichtbare), Coach */
/* 2.31.0: „protokolle“ ist dock-fähig, ohne eigenes Modul in cfg.modules (Seite der Protokolle, übergreifend; immer sichtbar) */
var DOCK_ELIGIBLE = ["training","koerper","ernaehrung","supplements","pflege","blutwerte","ziele","protokolle"];
var DOCK_VIRTUELL = {protokolle:1};
/* Datenmodule im Dock (alles außer Ziele): wenn keines davon bleibt, springt A-8 ein */
var DOCK_DATA = ["training","koerper","ernaehrung","supplements","pflege","blutwerte"];
var DOCK_DEFAULT = ["training","koerper","ernaehrung"];
/* Migrationswissen: bis Schema 1 belegten die drei dock-fähigen Module (diese Liste) mit kleinster Reihenfolge das Dock */
var OLD_DOCK_ELIGIBLE = ["training","koerper","ernaehrung","blutwerte"];
var OLD_LABELS = {uebersicht:"Übersicht", koerper:"Körper & Schlaf", supplements:"Supplements"};
var RING3 = ["training","ernaehrung"];
var TAGESUHR_KEYS = ["morgens","mittags","abend","checkin","ernaehrung","training"];
var OV_SECTIONS = {signals:"Worauf achten", ziele:"Ziele", bioage:"Biologisches Alter", body:"Körper & Erholung", training:"Training", food:"Ernährung", blood:"Blutwerte", supp:"Supps & Meds", longevity:"Longevity"};
/* Bereich je Abschnitt der Heute-Ansicht (Paket A, E12): ohne Eintrag übergreifend (signals, ziele) */
var OV_SEC_BEREICH = {bioage:"health", body:"health", training:"training", food:"health", blood:"health", supp:"health", longevity:"health"};
var OV_HEAD_IDS = {signals:"h-sig", ziele:"h-ziele", bioage:"h-bio", body:"h-body", training:"h-train", food:"h-food", blood:"h-blood", supp:"h-supp", longevity:"h-lg"};
var TILE_DEFAULTS = {ruhepuls:"Ruhepuls", hrv:"HRV", schlaf:"Schlaf", gewicht:"Gewicht", blutdruck:"Blutdruck", schritte:"Schritte"};
/* Anzeige im Training (Schlüssel tl): welche Elemente das Trainingsmodul zeigt. Eine Tabelle für alles: Die Einstellungs-Karte im Plan-Editor,
   das Trainingsmodul (liest BL.config.tlPresets) und der Coach (set_config) benutzen dieselben Presets. „eigene“ = zuletzt gewähltes Preset mit Änderungen. */
var TL_ELEMS = {ziel:"Zielregel-Text", zuletzt:"„zuletzt“-Zeile", zielzeile:"„Ziel“-Zeile am Satz", hints:"Bedienhinweise", erklaer:"Einsteiger-Erklärungen (Warum, Technik, Glossar)",
  vorerm:"Vorermüdungs-Hinweis", analyse:"Analyse-Karte", analyseVoll:"Analyse mit Zahlen je Übung", ki:"KI-Kommentar", ablauf:"Ablauf-Log", warm:"Aufwärm-Vorschläge",
  krone:"PR-Krone", pause:"Pausenanzeige/Timer-Zusatz", dauer:"Live-Dauer „seit“", banner:"Deload-/Phasen-Banner", modusdoc:"Modus-Texte und Tabelle"};
var TL_PRESETS = {
  minimal:{ziel:false,zuletzt:false,zielzeile:true,hints:false,erklaer:false,vorerm:false,analyse:true,analyseVoll:false,ki:false,ablauf:false,warm:false,krone:false,pause:false,dauer:false,banner:true,modusdoc:false},
  standard:{ziel:true,zuletzt:true,zielzeile:true,hints:true,erklaer:false,vorerm:true,analyse:true,analyseVoll:true,ki:true,ablauf:true,warm:true,krone:true,pause:true,dauer:true,banner:true,modusdoc:true},
  ausfuehrlich:{ziel:true,zuletzt:true,zielzeile:true,hints:true,erklaer:true,vorerm:true,analyse:true,analyseVoll:true,ki:true,ablauf:true,warm:true,krone:true,pause:true,dauer:true,banner:true,modusdoc:true}
};
var LABEL_KEYS = {brand:"Baseline", ov_signals:OV_SECTIONS.signals, ov_ziele:OV_SECTIONS.ziele, ov_bioage:OV_SECTIONS.bioage, ov_body:OV_SECTIONS.body, ov_training:OV_SECTIONS.training, ov_food:OV_SECTIONS.food, ov_blood:OV_SECTIONS.blood, ov_supp:OV_SECTIONS.supp, ov_longevity:OV_SECTIONS.longevity};
/* Bereiche (Paket A, core/21-bereiche.js): config/ui.bereiche = {training, health, skin, coach}; fehlend oder kaputt = alle an; mindestens ein Datenbereich bleibt an (E2) */
var BER_ALLE = ["training","health","skin","coach"];
var BER_DATEN = ["training","health","skin"];
function berNorm(roh){
  var o = {};
  BER_ALLE.forEach(function(b){ o[b] = !(isObj(roh) && roh[b] === false); });
  if(!BER_DATEN.some(function(b){ return o[b]; })) BER_DATEN.forEach(function(b){ o[b] = true; });
  return o;
}
var PRESET_NAMES = ["alles","kraftsport","abnehmen","longevity","custom"];
var DEFAULT_MODEL = "claude-sonnet-5-5";
/* KI-Einstellungen (config/ui.ai): Anbieter, Modelle, Stil. Der Schlüssel steht NIE hier, sondern in BL.secure. */
var AI_PROVIDERS = ["anthropic","openai","baseline"];
var AI_TONES = ["sachlich","locker","motivierend"];
var AI_VERBOSITY = ["knapp","normal","ausfuehrlich"];
var AI_MAXTOKENS_DEFAULT = 16000; /* Denken zählt bei Claude 5 zu max_tokens: 4096 würde Antworten mitten im Satz abschneiden */
/* direktEintraege (Stufe 2, F0): einfache Einträge des Coachs (Mahlzeiten, Befinden, Einnahmen, Messwerte …) werden direkt gespeichert und lassen sich 24 h rückgängig machen; aus = alles als Vorschlag */
function aiDefaults(){ return {provider:"anthropic", model:DEFAULT_MODEL, openai:{baseUrl:"", model:""}, maxTokens:AI_MAXTOKENS_DEFAULT, autoConfig:false, direktEintraege:true, tone:"sachlich", verbosity:"normal"}; }
/* Einheiten (Stufe 2, F8): reine Anzeige, die Speicherung bleibt unverändert. "auto" = aus Sprache/Region (en-US imperial, sonst metrisch); marker: {<Marker-ID>: Einheit} */
var UNIT_OPTS = {system:["auto","metric","imperial"], gewicht:["auto","kg","lb"], laenge:["auto","cm","in"], temp:["auto","c","f"], distanz:["auto","km","mi"], glukose:["auto","mgdl","mmoll"]};
function unitsDefaults(){ return {system:"auto", gewicht:"auto", laenge:"auto", temp:"auto", distanz:"auto", glukose:"auto", marker:{}}; }
function langCodes(){ try{ if(BL.i18n && BL.i18n.codes) return BL.i18n.codes(); }catch(e){} return ["de","en","es","fr","it","pt-BR","nl","pl","ru","tr"]; }
function validDate(s){
  if(typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  var y = +s.slice(0,4), m = +s.slice(5,7), d = +s.slice(8,10), t = new Date(Date.UTC(y, m-1, d));
  return y >= 1900 && t.getUTCFullYear() === y && t.getUTCMonth() === m-1 && t.getUTCDate() === d && t.getTime() <= Date.now();
}
function cleanBaseUrl(u){
  u = String(u == null ? "" : u).trim();
  if(!u) return "";
  if(!/^https?:\/\/[^\s/?#]+/i.test(u) || u.length > 200) return null;
  return u.replace(/\/+$/, "");
}

function defaults(){
  var m = {}, s = {}, t = {};
  DEFAULT_MODULES.forEach(function(x,i){ m[x[0]] = {visible:true, label:x[1], order:i}; });
  Object.keys(OV_SECTIONS).forEach(function(k){ s[k] = true; });
  Object.keys(TILE_DEFAULTS).forEach(function(k){ t[k] = true; });
  return {version:2, preset:"alles", dock:DOCK_DEFAULT.slice(), modules:m, overview:{sections:s, tiles:t, ring3:"training"}, labels:{}, profile:{name:"", goals:[], notes:"", geburtsdatum:"", geschlecht:"", groesse_cm:null}, pz:{ruhepuls:null, hfmax:null}, ai:aiDefaults(), tl:{preset:"standard", show:clone(TL_PRESETS.standard), vorfrage:true}, lang:"auto", units:unitsDefaults(), bereiche:berNorm()};
}
function preset(order, hidden, sectionsOff, name, ring3, dock){
  var m = {}, s = {};
  order.forEach(function(k,i){ m[k] = {visible: hidden.indexOf(k)<0, order:i}; });
  Object.keys(OV_SECTIONS).forEach(function(k){ s[k] = sectionsOff.indexOf(k)<0; });
  return {preset:name, dock:(dock || DOCK_DEFAULT).slice(), modules:m, overview:{sections:s, ring3:ring3 || "training"}};
}
/* Preset = Dock-Belegung (Feld dock) + Sichtbarkeit + Ring 3 der Heute-Ansicht (PLAN-REDESIGN 4.1/4.5, Plan 1.7 Abschnitt 3).
   Heute steht immer auf Platz 1 und Coach auf Platz 5; die übrigen Module liegen hinter dem Dock-Block (erreichbar über Mehr). */
var PRESETS = {
  alles: preset(["uebersicht","training","koerper","ernaehrung","coach","ziele","fotos","supplements","pflege","blutwerte"], [], [], "alles"),
  kraftsport: preset(["uebersicht","training","koerper","ernaehrung","coach","ziele","fotos","supplements","pflege","blutwerte"], ["blutwerte"], ["bioage","blood","supp"], "kraftsport"),
  abnehmen: preset(["uebersicht","ernaehrung","koerper","training","coach","ziele","fotos","supplements","pflege","blutwerte"], [], ["blood"], "abnehmen", "ernaehrung", ["ernaehrung","koerper","training"]),
  longevity: preset(["uebersicht","koerper","blutwerte","supplements","pflege","training","coach","ziele","ernaehrung","fotos"], [], [], "longevity", "training", ["koerper","blutwerte","supplements"])
};

var state = {cfg: defaults(), loaded:false, store:null, unsub:null};

/** Ältere gespeicherte Konfigurationen:
    1. kennen das Modul „ziele“ nicht: Standard (sichtbar), direkt hinter der Übersicht.
    2. tragen die alten Standardnamen "Übersicht" und "Körper & Schlaf": werden zu "Heute" und "Körper" (selbst vergebene Namen bleiben).
    3. tragen die Reihenfolge des alten Docks: bei einem benannten Preset gilt jetzt dessen neue Reihenfolge (Dock-Belegung nach PLAN-REDESIGN 4.1),
       Sichtbarkeit bleibt wie gespeichert; bei "custom" bleibt die gespeicherte Reihenfolge.
    4. kennen das Feld dock nicht (Schema 1): benanntes Preset -> dessen Dock; sonst das bisherige Dock (die drei sichtbaren Module aus OLD_DOCK_ELIGIBLE mit kleinster Reihenfolge), fest geschrieben.
    5. tragen den Standardnamen „Supplements“ für supplements: wird „Supps & Meds“ (ein selbst vergebener Name bleibt). Schritte 2 und 5 gelten nur bei Schema 1 (version < 2), sie laufen einmal.
    6. kennen das Modul „pflege“ nicht (Plan 1.8): sichtbar, Reihenfolge direkt hinter supplements; dock bleibt unverändert.
    7. version = 2.
    8. tragen das Modul „roadmap“ (bis 2.33.0): entfällt ab 2.35.0 ersatzlos (Auftrag Nutzer 22.11.2026); alte Einträge in rm_tasks bleiben in der Datenbank. */
function upgradeSaved(saved){
  if(!isObj(saved) || !isObj(saved.modules)) return saved;
  var o = clone(saved);
  if(o.modules.roadmap) delete o.modules.roadmap;
  if(Array.isArray(o.dock)) o.dock = o.dock.filter(function(k){ return k !== "roadmap"; });
  if(!o.modules.ziele){
    var u = o.modules.uebersicht;
    var at = (u && isObj(u) && typeof u.order==="number" ? u.order : -1) + 1;
    /* Eindeutig einfügen: alles ab dieser Stelle rückt um eins nach hinten, die übrige Reihenfolge bleibt */
    Object.keys(o.modules).forEach(function(k){ var m = o.modules[k]; if(isObj(m) && typeof m.order==="number" && m.order>=at) m.order += 1; });
    o.modules.ziele = {visible:true, order: at};
  }
  if(!o.modules.pflege){
    var sp = o.modules.supplements, mx = -1;
    Object.keys(o.modules).forEach(function(k){ var m = o.modules[k]; if(isObj(m) && typeof m.order==="number" && m.order>mx) mx = m.order; });
    var at2 = sp && isObj(sp) && typeof sp.order==="number" ? sp.order + 1 : mx + 1;
    Object.keys(o.modules).forEach(function(k){ var m = o.modules[k]; if(isObj(m) && typeof m.order==="number" && m.order>=at2) m.order += 1; });
    o.modules.pflege = {visible:true, order: at2};
  }
  /* Alte Standardnamen nur umbenennen, solange die Konfiguration noch Schema 1 ist (einmalig): Schon ab Schema 2 gilt ein gespeicherter Name als selbst vergeben,
     auch wenn er „Supplements“ lautet. Sonst ließe er sich nie vergeben (jedes Speichern führt über onSnapshot wieder durch upgradeSaved). */
  var schema1 = !(typeof saved.version === "number" && saved.version >= 2);
  if(schema1) Object.keys(OLD_LABELS).forEach(function(k){
    var m = o.modules[k]; if(isObj(m) && m.label === OLD_LABELS[k]) m.label = (DEFAULT_MODULES.filter(function(x){ return x[0]===k; })[0] || [k,k])[1];
  });
  var pn = o.preset, pr = typeof pn === "string" && Object.prototype.hasOwnProperty.call(PRESETS, pn) ? PRESETS[pn] : null;
  if(pr){
    Object.keys(pr.modules).forEach(function(k){
      if(isObj(o.modules[k])) o.modules[k].order = pr.modules[k].order;
    });
    if(!isObj(o.overview)) o.overview = {};
    if(o.overview.ring3 === undefined) o.overview.ring3 = pr.overview.ring3;
  }
  if(!Array.isArray(o.dock)){
    if(pr) o.dock = pr.dock.slice();
    else o.dock = OLD_DOCK_ELIGIBLE.filter(function(k){ return isObj(o.modules[k]) && o.modules[k].visible; })
      .sort(function(a,b){ return o.modules[a].order - o.modules[b].order; }).slice(0, 3);
  }
  o.version = 2;
  return o;
}
/** Abschnitt der Heute-Ansicht an: Schalter nicht aus UND Bereich des Abschnitts an (Paket A, E12). */
function sectionOn(k, cfg){
  cfg = cfg || state.cfg;
  if(cfg.overview && cfg.overview.sections && cfg.overview.sections[k] === false) return false;
  var b = OV_SEC_BEREICH[k];
  return !b || !BL.bereiche || BL.bereiche.an(b, cfg);
}
/** Haken gesetzt und Bereich an. Ohne BL.bereiche (Unit-Tests nur mit diesem Kern) zählt nur der Haken. */
function zeigt(key, cfg){
  cfg = cfg || state.cfg;
  if(DOCK_VIRTUELL[key] && !cfg.modules[key]) return true;
  if(!(cfg.modules[key] && cfg.modules[key].visible)) return false;
  return BL.bereiche ? BL.bereiche.modulAn(key, cfg) : true;
}
/** Dock-Belegung (Plan 1.7, Abschnitt 3.1): Heute + bis zu drei Einträge aus cfg.dock (dock-fähig und sichtbar) + Coach. Ausgeblendete Module fehlen im Dock, bleiben aber in cfg.dock stehen. */
function dockKeys(cfg){
  cfg = cfg || state.cfg;
  var vis = function(k){ return zeigt(k, cfg); };
  var mid = (Array.isArray(cfg.dock) ? cfg.dock : DOCK_DEFAULT).filter(function(k){ return DOCK_ELIGIBLE.indexOf(k) >= 0 && vis(k); }).slice(0, 3);
  /* A-8: Bleibt kein Datenmodul im Dock (Bereiche ausgeblendet), zeigt es das erste dock-fähige sichtbare Modul (berechnet, nicht gespeichert). Nur wenn Bereiche etwas ausblenden: mit allen an bleibt das Dock wie bisher. */
  if(BL.bereiche && !BL.bereiche.alleAn(cfg) && !mid.some(function(k){ return DOCK_DATA.indexOf(k) >= 0; })){
    var first = DOCK_ELIGIBLE.filter(function(k){ return DOCK_DATA.indexOf(k) >= 0 && vis(k); })[0];
    if(first) mid = mid.concat(first).slice(0, 3);
  }
  return (vis("uebersicht") ? ["uebersicht"] : []).concat(mid, vis("coach") ? ["coach"] : []);
}

/** Validiert einen Patch gegen das Schema und mergt ihn in base. Unbekannte Keys/Typfehler werden verworfen. */
function merge(base, patch){
  var cfg = clone(base), dropped = [], touchedOrder = {};
  if(!isObj(patch)) return {cfg:cfg, dropped:["(Patch ist kein Objekt)"], layoutChanged:false, presetGiven:false};
  var presetGiven = false;
  Object.keys(patch).forEach(function(k){
    var v = patch[k];
    if(k==="version") return;
    if(k==="preset"){
      if(typeof v==="string" && PRESET_NAMES.indexOf(v)>=0){ cfg.preset = v; presetGiven = true; } else dropped.push("preset");
    } else if(k==="modules"){
      if(!isObj(v)){ dropped.push("modules"); return; }
      Object.keys(v).forEach(function(mk){
        if(!cfg.modules[mk]){ dropped.push("modules."+mk); return; }
        var mv = v[mk], tgt = cfg.modules[mk];
        if(typeof mv==="boolean"){ tgt.visible = mv; return; }
        if(!isObj(mv)){ dropped.push("modules."+mk); return; }
        Object.keys(mv).forEach(function(f){
          var x = mv[f];
          if(f==="visible" && typeof x==="boolean") tgt.visible = x;
          else if(f==="label" && typeof x==="string" && x.trim() && x.trim().length<=40) tgt.label = x.trim();
          else if(f==="order" && typeof x==="number" && isFinite(x)){ tgt.order = x; touchedOrder[mk] = true; }
          else dropped.push("modules."+mk+"."+f);
        });
      });
    } else if(k==="dock"){
      if(!Array.isArray(v)){ dropped.push("dock"); return; }
      var dk = [];
      v.forEach(function(x){
        if(typeof x !== "string" || DOCK_ELIGIBLE.indexOf(x) < 0 || dk.indexOf(x) >= 0 || dk.length >= 3){ dropped.push("dock." + String(x)); return; }
        dk.push(x);
      });
      cfg.dock = dk;
    } else if(k==="overview"){
      if(!isObj(v)){ dropped.push("overview"); return; }
      Object.keys(v).forEach(function(g){
        var grp = v[g];
        if(g==="ring3"){ if(RING3.indexOf(grp)>=0) cfg.overview.ring3 = grp; else dropped.push("overview.ring3"); return; }
        if((g==="sections"||g==="tiles") && isObj(grp)){
          Object.keys(grp).forEach(function(x){
            var okKey = g==="sections" ? Object.prototype.hasOwnProperty.call(OV_SECTIONS,x) : Object.prototype.hasOwnProperty.call(TILE_DEFAULTS,x);
            if(okKey && typeof grp[x]==="boolean") cfg.overview[g][x] = grp[x]; else dropped.push("overview."+g+"."+x);
          });
        } else dropped.push("overview."+g);
      });
    } else if(k==="labels"){
      if(!isObj(v)){ dropped.push("labels"); return; }
      Object.keys(v).forEach(function(l){
        if(!Object.prototype.hasOwnProperty.call(LABEL_KEYS,l) || typeof v[l]!=="string" || v[l].length>60){ dropped.push("labels."+l); return; }
        if(v[l].trim()) cfg.labels[l] = v[l].trim(); else delete cfg.labels[l];
      });
    } else if(k==="profile"){
      if(!isObj(v)){ dropped.push("profile"); return; }
      Object.keys(v).forEach(function(f){
        var x = v[f];
        if(f==="name" && typeof x==="string" && x.length<=80) cfg.profile.name = x.trim();
        else if(f==="notes" && typeof x==="string" && x.length<=2000) cfg.profile.notes = x;
        else if(f==="geburtsdatum" && (x === "" || x === null || validDate(x))) cfg.profile.geburtsdatum = x || "";
        else if(f==="geschlecht" && (x === "" || x === null || x==="m" || x==="w" || x==="d")) cfg.profile.geschlecht = x || "";
        else if(f==="groesse_cm" && (x === "" || x === null)) cfg.profile.groesse_cm = null;
        else if(f==="groesse_cm" && typeof x === "number" && isFinite(x) && x >= 100 && x <= 250) cfg.profile.groesse_cm = Math.round(x * 10) / 10;
        else if(f==="goals" && Array.isArray(x)){
          cfg.profile.goals = x.filter(function(g){ return typeof g==="string" && g.trim(); }).map(function(g){ return g.trim().slice(0,120); }).slice(0,12);
        } else dropped.push("profile."+f);
      });
    } else if(k==="tl"){
      if(!isObj(v)){ dropped.push("tl"); return; }
      if(!isObj(cfg.tl)) cfg.tl = {preset:"standard", show:clone(TL_PRESETS.standard)};
      Object.keys(v).forEach(function(f){ if(f!=="preset" && f!=="show" && f!=="vorfrage") dropped.push("tl."+f); });
      if(v.preset!==undefined){
        if(typeof v.preset==="string" && (v.preset==="eigene" || Object.prototype.hasOwnProperty.call(TL_PRESETS,v.preset))){
          cfg.tl.preset = v.preset; if(TL_PRESETS[v.preset]) cfg.tl.show = clone(TL_PRESETS[v.preset]);
        } else dropped.push("tl.preset");
      }
      if(v.show!==undefined){
        if(!isObj(v.show)) dropped.push("tl.show");
        else Object.keys(v.show).forEach(function(x){
          if(Object.prototype.hasOwnProperty.call(TL_ELEMS,x) && typeof v.show[x]==="boolean") cfg.tl.show[x] = v.show[x]; else dropped.push("tl.show."+x);
        });
      }
      /* vorfrage: Frage nach den Trainings-Einnahmen beim Start einer Einheit (fehlt = an); ein Preset-Wechsel ändert sie nicht */
      if(v.vorfrage!==undefined){ if(typeof v.vorfrage==="boolean") cfg.tl.vorfrage = v.vorfrage; else dropped.push("tl.vorfrage"); }
      /* weicht die Einzelauswahl von einem benannten Preset ab, heißt es „eigene“ (kein Preset-Name, der nicht mehr stimmt) */
      var tb = TL_PRESETS[cfg.tl.preset];
      if(tb && Object.keys(TL_ELEMS).some(function(x){ return cfg.tl.show[x]!==tb[x]; })) cfg.tl.preset = "eigene";
    } else if(k==="pz"){
      if(!isObj(v)){ dropped.push("pz"); return; }
      if(!isObj(cfg.pz)) cfg.pz = {ruhepuls:null, hfmax:null};
      Object.keys(v).forEach(function(f){
        var x = v[f], lim = f==="ruhepuls" ? [30,120] : f==="hfmax" ? [120,230] : null;
        if(!lim){ dropped.push("pz."+f); return; }
        if(x === null || x === "") cfg.pz[f] = null;
        else if(typeof x === "number" && isFinite(x) && x >= lim[0] && x <= lim[1]) cfg.pz[f] = Math.round(x);
        else dropped.push("pz."+f);
      });
    } else if(k==="ai"){
      if(!isObj(v)){ dropped.push("ai"); return; }
      if(!isObj(cfg.ai)) cfg.ai = aiDefaults();
      if(!isObj(cfg.ai.openai)) cfg.ai.openai = {baseUrl:"", model:""};
      Object.keys(v).forEach(function(f){
        var x = v[f];
        if(f==="model" && typeof x==="string" && /^[A-Za-z0-9._:\/@-]{0,120}$/.test(x)) cfg.ai.model = x.trim() || DEFAULT_MODEL;
        else if(f==="provider" && AI_PROVIDERS.indexOf(x)>=0) cfg.ai.provider = x;
        else if(f==="maxTokens" && typeof x==="number" && isFinite(x) && x >= 256 && x <= 64000) cfg.ai.maxTokens = Math.round(x);
        else if(f==="autoConfig" && typeof x==="boolean") cfg.ai.autoConfig = x;
        else if(f==="direktEintraege" && typeof x==="boolean") cfg.ai.direktEintraege = x;
        else if(f==="tone" && AI_TONES.indexOf(x)>=0) cfg.ai.tone = x;
        else if(f==="verbosity" && AI_VERBOSITY.indexOf(x)>=0) cfg.ai.verbosity = x;
        else if(f==="openai" && isObj(x)){
          Object.keys(x).forEach(function(g){
            if(g==="baseUrl"){ var u = cleanBaseUrl(x.baseUrl); if(u === null) dropped.push("ai.openai.baseUrl"); else cfg.ai.openai.baseUrl = u; }
            else if(g==="model" && typeof x.model==="string" && /^[A-Za-z0-9._:\/@ -]{0,160}$/.test(x.model)) cfg.ai.openai.model = x.model.trim();
            else dropped.push("ai.openai."+g);
          });
        }
        else dropped.push("ai."+f);
      });
    } else if(k==="lang"){
      if(typeof v==="string" && (v==="auto" || langCodes().indexOf(v)>=0)) cfg.lang = v; else dropped.push("lang");
    } else if(k==="theme"){
      if(v==="dark" || v==="light" || v==="system") cfg.theme = v; else dropped.push("theme");
    } else if(k==="bereiche"){
      /* Paket A: Schalter je Bereich. Ein Wechsel, der keinen Datenbereich übrig ließe (E2, Coach allein), wird verworfen. Kein Teil von layout(): ein Schalter ändert die Voreinstellung nicht (A-4). */
      if(!isObj(v)){ dropped.push("bereiche"); return; }
      var nb = berNorm(cfg.bereiche), ch = false;
      Object.keys(v).forEach(function(b){
        if(BER_ALLE.indexOf(b) < 0 || typeof v[b] !== "boolean"){ dropped.push("bereiche."+b); return; }
        nb[b] = v[b]; ch = true;
      });
      if(ch && !BER_DATEN.some(function(b){ return nb[b]; })){ dropped.push("bereiche (mindestens ein Datenbereich bleibt an)"); return; }
      cfg.bereiche = nb;
    } else if(k==="tagesuhr"){
      /* Übliche Zeiten der Tagesuhr (D2): nur Lage und Reihenfolge der Punkte auf Heute, keine Erinnerung. Fehlender Schlüssel = Vorgabe (BL.heute.ZEIT_DEF); abend null = Bettzeit minus 3 h */
      if(!isObj(v) || !isObj(v.zeiten)){ dropped.push("tagesuhr"); return; }
      if(!isObj(cfg.tagesuhr)) cfg.tagesuhr = {zeiten:{}};
      if(!isObj(cfg.tagesuhr.zeiten)) cfg.tagesuhr.zeiten = {};
      Object.keys(v.zeiten).forEach(function(f){
        var x = v.zeiten[f];
        if(TAGESUHR_KEYS.indexOf(f) < 0){ dropped.push("tagesuhr.zeiten."+f); return; }
        if(x === null || x === ""){ if(f === "abend") cfg.tagesuhr.zeiten.abend = null; else delete cfg.tagesuhr.zeiten[f]; return; }
        if(typeof x === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(x)) cfg.tagesuhr.zeiten[f] = x; else dropped.push("tagesuhr.zeiten."+f);
      });
    } else if(k==="units"){
      if(!isObj(v)){ dropped.push("units"); return; }
      if(!isObj(cfg.units)) cfg.units = unitsDefaults();
      if(!isObj(cfg.units.marker)) cfg.units.marker = {};
      Object.keys(v).forEach(function(f){
        var x = v[f];
        if(Object.prototype.hasOwnProperty.call(UNIT_OPTS, f)){ if(UNIT_OPTS[f].indexOf(x)>=0) cfg.units[f] = x; else dropped.push("units."+f); }
        else if(f==="marker" && isObj(x)){
          Object.keys(x).forEach(function(id){
            var u = x[id];
            if(!/^[A-Za-z0-9_.\-]{1,40}$/.test(id)){ dropped.push("units.marker."+id); return; }
            if(u === null || u === ""){ delete cfg.units.marker[id]; return; }
            if(typeof u === "string" && /^[A-Za-z0-9\u00b5\u03bc%\/.\-\u00b0 ]{1,20}$/.test(u)) cfg.units.marker[id] = u; else dropped.push("units.marker."+id);
          });
        } else dropped.push("units."+f);
      });
    } else dropped.push(k);
  });
  /* Reihenfolge normalisieren: nach order, frisch gesetzte zuerst bei Gleichstand */
  var arr = Object.keys(cfg.modules).map(function(k,i){ return {k:k, o:cfg.modules[k].order, t:touchedOrder[k]?0:1, i:i}; });
  arr.sort(function(a,b){ return a.o-b.o || a.t-b.t || a.i-b.i; });
  arr.forEach(function(x,i){ cfg.modules[x.k].order = i; });
  /* mindestens ein Modul sichtbar */
  if(!Object.keys(cfg.modules).some(function(k){ return cfg.modules[k].visible; })){ cfg.modules.uebersicht.visible = true; dropped.push("(mindestens ein Modul muss sichtbar bleiben)"); }
  function layout(c){ return JSON.stringify([Object.keys(c.modules).map(function(k){ return [c.modules[k].visible, c.modules[k].order]; }), c.overview, c.dock]); }
  return {cfg:cfg, dropped:dropped, layoutChanged: layout(cfg)!==layout(base), presetGiven:presetGiven};
}

var saveChain = Promise.resolve();
var changeFns = [];
var lastBer = JSON.stringify(berNorm());   /* zuletzt angewendeter Stand der Bereiche (A-7) */
BL.config = {
  schema: {modules:DEFAULT_MODULES.map(function(x){ return x[0]; }), dock:DOCK_ELIGIBLE, ring3:RING3, sections:Object.keys(OV_SECTIONS), tiles:Object.keys(TILE_DEFAULTS), labels:Object.keys(LABEL_KEYS), presets:PRESET_NAMES, bereiche:BER_ALLE, tl:Object.keys(TL_ELEMS), units:UNIT_OPTS},
  tlElems: TL_ELEMS,
  tlPresets: TL_PRESETS,
  dockEligible: DOCK_ELIGIBLE,
  dockDefault: DOCK_DEFAULT,
  ring3Options: RING3,
  /** Tokens der Dock-Plätze (Modulschlüssel): Heute, bis zu drei gewählte Bereiche (cfg.dock), Coach. cfg optional (Standard: aktuelle Konfiguration). */
  dockKeys: function(cfg){ return dockKeys(cfg); },
  /** Modul sichtbar = Haken gesetzt UND Bereich an (Paket A, E6). Alle Leser außerhalb der Einstellungs-Karte „Module“ nutzen dies statt modules[k].visible. cfg optional. */
  zeigt: function(key, cfg){ return zeigt(key, cfg); },
  /** Abschnitt der Heute-Ansicht sichtbar: Abschnittsschalter an und Bereich des Abschnitts an */
  sectionOn: function(k, cfg){ return sectionOn(k, cfg); },
  defaults: defaults,
  presets: PRESETS,
  moduleDefaults: DEFAULT_MODULES,
  sectionTitles: OV_SECTIONS,
  tileTitles: TILE_DEFAULTS,
  labelDefaults: LABEL_KEYS,
  defaultModel: DEFAULT_MODEL,
  aiDefaults: aiDefaults,
  unitsDefaults: unitsDefaults,
  unitOptions: UNIT_OPTS,
  aiOptions: {providers:AI_PROVIDERS, tones:AI_TONES, verbosity:AI_VERBOSITY},
  get: function(){ return clone(state.cfg); },
  /** Liest config/ui (zuerst lokaler Cache, dann Datenbank). Schreibt nichts. */
  load: async function(){
    var cached = LS.getJSON("bl.config.cache", null);
    if(cached){ state.cfg = merge(defaults(), upgradeSaved(cached)).cfg; }
    BL.config.apply();
    var db = null; try{ db = await BL.store(); }catch(e){}
    state.store = db;
    if(db){
      try{
        var s = await db.doc("config/ui").get();
        if(s.exists){ state.cfg = merge(defaults(), upgradeSaved(s.data())).cfg; LS.setJSON("bl.config.cache", state.cfg); }
        state.loaded = true;
        try{ if(BL.i18n) BL.i18n.syncConfig(state.cfg.lang); }catch(e){}
    try{ if(BL.theme && state.cfg.theme) BL.theme.syncConfig(state.cfg.theme); }catch(e){}
        BL.config.apply();
        if(!state.unsub){
          state.unsub = db.doc("config/ui").onSnapshot(function(snap){
            if(!snap.exists) return;
            var c = merge(defaults(), upgradeSaved(snap.data())).cfg;
            if(JSON.stringify(c)!==JSON.stringify(state.cfg)){ state.cfg = c; LS.setJSON("bl.config.cache", c); try{ if(BL.i18n) BL.i18n.syncConfig(c.lang); }catch(e){} try{ if(BL.theme && c.theme) BL.theme.syncConfig(c.theme); }catch(e){} BL.config.apply(); }
          }, function(){});
        }
      }catch(e){ console.warn("config/ui nicht lesbar", e); }
    }
    return clone(state.cfg);
  },
  /** Mergt einen Patch (validiert), speichert ihn und wendet ihn an. -> {cfg, dropped, saved, error?} */
  /** Kurzform von save() für Aufrufer, die ein Teilobjekt schreiben: BL.config.patch({ai:{direktEintraege:false}}) */
  patch: function(p){ return BL.config.save(p); },
  save: async function(patch){
    var r = merge(state.cfg, patch);
    if(!r.presetGiven && r.layoutChanged) r.cfg.preset = "custom";
    var before = JSON.stringify(state.cfg);
    state.cfg = r.cfg;
    LS.setJSON("bl.config.cache", state.cfg);
    try{ if(BL.i18n) BL.i18n.syncConfig(state.cfg.lang); }catch(e){}
    try{ if(BL.theme && state.cfg.theme) BL.theme.syncConfig(state.cfg.theme); }catch(e){}
    BL.config.apply();
    var out = {cfg: clone(state.cfg), dropped: r.dropped, saved:false};
    if(JSON.stringify(state.cfg)===before) { out.saved = true; out.unchanged = true; return out; }
    var snapshot = clone(state.cfg);
    var job = saveChain.then(async function(){
      var db = state.store || await BL.store(); state.store = db;
      if(!db) throw {code:"no_db", message:"Datenbank nicht verfügbar – nur lokal gespeichert"};
      await db.doc("config/ui").set(snapshot);
    });
    saveChain = job.catch(function(){});
    try{ await job; out.saved = true; }catch(e){ out.error = (e && (e.message||e.code)) || "Speichern fehlgeschlagen"; }
    return out;
  },
  applyPreset: function(name){
    if(!PRESETS[name]) return Promise.resolve({dropped:["preset"], saved:false});
    return BL.config.save(PRESETS[name]);
  },
  /** Zurücksetzen auf Standard (Module, Übersicht, Labels, Modell). Profil, Körperwerte-Basis (pz) und KI-Anbieter/Endpunkt bleiben erhalten. */
  reset: async function(){
    var d = defaults(); d.profile = clone(state.cfg.profile);
    if(isObj(state.cfg.pz)) d.pz = clone(state.cfg.pz);
    if(isObj(state.cfg.ai)){ d.ai.provider = state.cfg.ai.provider || d.ai.provider; if(isObj(state.cfg.ai.openai)) d.ai.openai = clone(state.cfg.ai.openai); if(typeof state.cfg.ai.direktEintraege === "boolean") d.ai.direktEintraege = state.cfg.ai.direktEintraege; }
    /* Sprache und Einheiten sind Geräte-Vorlieben und bleiben beim Zurücksetzen erhalten */
    if(typeof state.cfg.lang === "string") d.lang = state.cfg.lang;
    if(typeof state.cfg.theme === "string") d.theme = state.cfg.theme;
    if(isObj(state.cfg.tagesuhr)) d.tagesuhr = clone(state.cfg.tagesuhr);   /* übliche Zeiten der Tagesuhr gehören zum Tagesablauf, nicht zum Layout */   /* Thema (Darstellung) ist ebenfalls eine Geräte-Vorliebe */
    if(isObj(state.cfg.units)) d.units = clone(state.cfg.units);
    d.bereiche = berNorm(state.cfg.bereiche);   /* Bereiche sind eine Wahl des Nutzers und bleiben beim Zurücksetzen erhalten */
    state.cfg = d; LS.setJSON("bl.config.cache", d); BL.config.apply();
    var out = {saved:false};
    try{
      var db = state.store || await BL.store(); state.store = db;
      if(!db) throw {message:"Datenbank nicht verfügbar – nur lokal zurückgesetzt"};
      await saveChain.catch(function(){});
      await db.doc("config/ui").set(clone(d)); out.saved = true;
    }catch(e){ out.error = e.message || e.code; }
    return out;
  },
  exportJSON: function(){ return JSON.stringify(state.cfg, null, 2); },
  importJSON: async function(text){
    var o; try{ o = JSON.parse(text); }catch(e){ return {saved:false, error:"Kein gültiges JSON"}; }
    if(!isObj(o)) return {saved:false, error:"JSON muss ein Objekt sein"};
    var base = defaults();
    /* Eine Datei im Schema 1 (Export aus 1.6) läuft durch dieselbe Migration wie beim Laden; Teil-Patches ohne Versionsnummer bleiben unverändert */
    var up = typeof o.version === "number" && o.version < 2 ? upgradeSaved(o) : o;
    var r = merge(base, up);
    if(!up.preset) r.cfg.preset = "custom";
    return BL.config.save(r.cfg);
  },
  onChange: function(fn){ changeFns.push(fn); return function(){ changeFns = changeFns.filter(function(f){ return f!==fn; }); }; },
  /** Wirkt auf Tab-Leiste, Übersicht (Abschnitte, Kacheln, Titel) und interne Sprunglinks. */
  apply: function(){
    try{ if(BL.nav && BL.nav.render) BL.nav.render(); }catch(e){ console.error(e); }
    BL.config.applyOverview();
    BL.emit("ov:applied");
    changeFns.slice().forEach(function(fn){ try{ fn(clone(state.cfg)); }catch(e){ console.error(e); } });
    BL.emit("config", clone(state.cfg));
    /* A-7: bereiche:changed, sobald sich die Bereiche gegenüber dem zuletzt angewendeten Stand ändern (Schalter, Wiederherstellung, Import, reset, Änderung von außen) */
    var bj = JSON.stringify(berNorm(state.cfg.bereiche));
    if(bj !== lastBer){ lastBer = bj; BL.emit("bereiche:changed", JSON.parse(bj)); }
  },
  applyOverview: function(){
    var c = state.cfg;
    if(!c) return;
    try{
      /* Der Markenname steht in #brand-name (Eyebrow der Shell); #brand gehört dem Modultitel und wird hier nicht angefasst. */
      var brand = document.getElementById("brand-name"); if(brand) brand.textContent = c.labels.brand || LABEL_KEYS.brand;
      var root = BL.nav && BL.nav.root && BL.nav.root("ov");
      if(root){
        /* Abschnitte der Heute-Ansicht: ein <section> mit Überschrift h-* oder eine Kachel [data-sec] mit Titel h-*. Ohne eigenen Titel (Einstellungen) bleibt der Text der Vorlage. */
        Object.keys(OV_HEAD_IDS).forEach(function(k){
          var h = root.getElementById(OV_HEAD_IDS[k]); if(!h) return;
          var sec = h.closest("section,[data-sec]"); if(sec) sec.hidden = !sectionOn(k, c);
          var n = h.firstChild; while(n && n.nodeType!==3) n = n.nextSibling;
          if(n){
            if(h.getAttribute("data-def") === null) h.setAttribute("data-def", n.nodeValue);
            /* Kachel „Supps & Meds“: ohne eigenen Titel gilt der Modulname (eigener Name, sonst module.supplements) */
            var dflt = k==="supp" && BL.nav && BL.nav.labelOf ? BL.nav.labelOf("supplements") : h.getAttribute("data-def");
            n.nodeValue = c.labels["ov_"+k] || dflt;
          }
        });
        root.querySelectorAll(".two,[data-grid]").forEach(function(t){
          t.hidden = Array.prototype.every.call(t.children, function(s){ return s.hidden; });
        });
        root.querySelectorAll("[data-tile]").forEach(function(t){ t.hidden = c.overview.tiles[t.getAttribute("data-tile")]===false; });
      }
      /* Sprunglinks auf ausgeblendete Module verstecken */
      if(BL.nav && BL.nav.roots){
        var roots = BL.nav.roots();
        Object.keys(roots).forEach(function(pk){
          if(!roots[pk]) return;
          roots[pk].querySelectorAll("[data-goto]").forEach(function(a){
            var tok = a.getAttribute("data-goto"), mk = BL.nav.moduleOf(tok);
            var sk = a.getAttribute("data-sec");   /* Kachel der Heute-Ansicht: zusätzlich vom Abschnittsschalter abhängig */
            a.hidden = !!(mk && c.modules[mk] && !zeigt(mk, c)) || !!(BL.bereiche && !BL.bereiche.tokenAn(tok, c)) || !!(sk && !sectionOn(sk, c));
          });
        });
      }
    }catch(e){ console.error(e); }
  }
};

/* Tempo 05.12.2026: Bereiche hängen sich erst beim ersten Gebrauch ein (60-nav.js); Sprunglinks und Heute-Abschnitte dann für diesen Bereich nachziehen */
BL.on("pane:mount", function(){ try{ BL.config.applyOverview(); }catch(e){ console.error(e); } });
