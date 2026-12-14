/* ===================================================================
   2b. BEREICHE (Paket A, docs/PLAN-2.0-PAKET-A.md): Training, Gesundheit, Haut, Coach lassen sich ausblenden.
   Gespeichert in config/ui.bereiche = {training, health, skin, coach} (je true/false); fehlt das Feld, sind alle an.
   Ein Modul ist sichtbar, wenn sein Haken (modules.<k>.visible) gesetzt ist UND sein Bereich an ist (BL.config.zeigt). Die Haken bleiben unberührt.
   Reine Funktionen: normalisiere, vonModul, vonToken, vonZiel, vonErinnerung, modulAn, tokenAn (mit optionaler Config als letztem Argument).
   =================================================================== */
/* BER_ALLE, BER_DATEN und berNorm stehen in 20-config.js (merge() braucht sie). */
/* Zuordnung nach E5 und A-12. Alles, was hier nicht steht, ist übergreifend (BER_UEBERGREIFEND nennt es ausdrücklich, der Test prüft die Vollständigkeit). */
var BER_MODUL = {training:"training", koerper:"health", ernaehrung:"health", supplements:"health", blutwerte:"health", pflege:"skin", coach:"coach"};
var BER_TOKEN = {training:"training", koerper:"health", ernaehrung:"health", supplements:"health", blutwerte:"health", abruf:"health", checkin:"health", eeg:"health", koerpermasse:"health",
  longevity:"health", baselinecheck:"health", report:"health", ernaehrungsprofil:"health", pflege:"skin", coach:"coach"};
var BER_UEBERGREIFEND = ["uebersicht","ziele","fotos","experimente","einstellungen","profil","import","cloud","einrichtung","design-muster","protokolle"];
var BER_ERINNERUNG = {einnahme:"health", injektion:"health", checkin:"health", bluttest:"health", training:"training", pflege:"skin"};
/* Anzeigenamen (Rückfall, solange die Sprachdateien laden): de; übersetzt über bereiche.name.<b> */
var BER_NAMEN = {training:"Training", health:"Gesundheit", skin:"Haut", coach:"Coach"};

function berCfg(cfg){ if(cfg) return cfg; try{ return BL.config.get(); }catch(e){ return null; } }
function berAktiv(cfg){ var c = berCfg(cfg); return berNorm(c && c.bereiche); }
function berAn(b, cfg){ if(BER_ALLE.indexOf(b) < 0) return true; return berAktiv(cfg)[b]; }
function berTokenName(token){ var s = String(token == null ? "" : token).replace(/^#/, ""), i = s.search(/[:\/]/); return i < 0 ? s : s.slice(0, i); }
function berVonModul(k){ return Object.prototype.hasOwnProperty.call(BER_MODUL, k) ? BER_MODUL[k] : null; }
function berVonToken(t){ t = berTokenName(t); return Object.prototype.hasOwnProperty.call(BER_TOKEN, t) ? BER_TOKEN[t] : null; }
/** Bereich eines Ziels (E14): Kraft und Trainings-Gewohnheit = Training; Gewicht, Körperwert, Blutmarker = Gesundheit; sonst übergreifend (null). */
function berVonZiel(z){
  var typ = isObj(z) ? z.typ : z;
  if(typ === "kraft") return "training";
  if(typ === "gewohnheit") return isObj(z) && z.tracking === "training" ? "training" : null;
  if(typ === "gewicht" || typ === "koerperwert" || typ === "blutmarker") return "health";
  return null;
}
function berVonErinnerung(typ){ return Object.prototype.hasOwnProperty.call(BER_ERINNERUNG, typ) ? BER_ERINNERUNG[typ] : null; }

BL.bereiche = {
  ALLE: BER_ALLE.slice(), DATEN: BER_DATEN.slice(), UEBERGREIFEND: BER_UEBERGREIFEND.slice(),
  normalisiere: berNorm,
  /** Objekt {training, health, skin, coach} aus der Config (oder aus cfg) */
  aktiv: berAktiv,
  an: berAn,
  vonModul: berVonModul,
  vonToken: berVonToken,
  vonZiel: berVonZiel,
  vonErinnerung: berVonErinnerung,
  /** Bereich eines Hinweises (Snapshot-Signal) nach seiner Quelle: Training = Training, alles andere (Körper & Schlaf, Blutwerte, Befinden) = Gesundheit. Heute und Coach-Chips nutzen dieselbe Zuordnung. */
  signalBereich: function(s){ return s && s.quelle === "Training" ? "training" : "health"; },
  signalAn: function(s){ return berAn(s && s.quelle === "Training" ? "training" : "health"); },
  /** Bereich des Moduls an (übergreifende Module: immer) */
  modulAn: function(k, cfg){ var b = berVonModul(k); return b ? berAn(b, cfg) : true; },
  tokenAn: function(t, cfg){ var b = berVonToken(t); return b ? berAn(b, cfg) : true; },
  /** Ist der Bereich eines Ziels / einer Erinnerung (nach Typ) an? */
  zielAn: function(z, cfg){ var b = berVonZiel(z); return b ? berAn(b, cfg) : true; },
  erinnerungAn: function(typ, cfg){ var b = berVonErinnerung(typ); return b ? berAn(b, cfg) : true; },
  /** Ausgeblendete Bereiche in fester Reihenfolge */
  aus: function(cfg){ var a = berAktiv(cfg); return BER_ALLE.filter(function(b){ return !a[b]; }); },
  alleAn: function(cfg){ return BL.bereiche.aus(cfg).length === 0; },
  /** Anzeigename (übersetzt: bereiche.name.<b>) */
  name: function(b){ var d = BER_NAMEN[b] || b; try{ return BL.i18n && BL.i18n.tn ? BL.i18n.tn("bereiche.name." + b, d) : d; }catch(e){ return d; } },
  /** Prüft E2 für einen Wechsel, ohne zu schreiben: {ok:true} oder {ok:false, grund:"letzter"|"coach"|"unbekannt"} */
  pruefe: function(b, wert, cfg){
    if(BER_ALLE.indexOf(b) < 0) return {ok:false, grund:"unbekannt"};
    var a = berAktiv(cfg); a[b] = !!wert;
    if(!BER_DATEN.some(function(x){ return a[x]; })) return {ok:false, grund:BER_DATEN.indexOf(b) >= 0 ? "letzter" : "coach"};
    return {ok:true};
  },
  /** Schaltet einen Bereich, schreibt config/ui.bereiche und löst über BL.config "bereiche:changed" aus. Gibt bei verbotenem Wechsel {ok:false, grund:"letzter"} zurück. */
  setze: async function(b, wert){
    var p = BL.bereiche.pruefe(b, wert); if(!p.ok) return p;
    var patch = {}; patch[b] = !!wert;
    var r = await BL.config.save({bereiche: patch});
    return {ok:true, saved: !!r.saved, bereiche: berAktiv()};
  },
  /** Mehrere Bereiche in einem Schritt (Einrichtung, „Alles einschalten“): {training:true, …}; prüft das Ergebnis gegen E2 */
  setzeAlle: async function(obj){
    var a = berAktiv(); BER_ALLE.forEach(function(b){ if(isObj(obj) && typeof obj[b] === "boolean") a[b] = obj[b]; });
    if(!BER_DATEN.some(function(x){ return a[x]; })) return {ok:false, grund:"letzter"};
    var r = await BL.config.save({bereiche: a});
    return {ok:true, saved: !!r.saved, bereiche: berAktiv()};
  }
};
