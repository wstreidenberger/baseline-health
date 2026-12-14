/* ===================================================================
   BL.importer – Import über den Coach (Werkzeug propose_import, Vorschau, Umrechnung, Schreiben)
   Besitzer: WP-C (PLAN.md 5.6). Datenformate und Regeln folgen den Skills blutwerte, supplement-tracker und ernaehrung:
   - werte: Doc werte/w<max+1> {marker, datum, wert, q, labor, trt, notiz} (+ einheit, ref_lo, ref_hi, ref_quelle nur mit Laborreferenz); Wert in der
     Katalog-Einheit, Original und Rechenweg in notiz; Dublette = marker + datum; unbekannte Marker -> „unklar“ (Auswahl oder neu anlegen)
   - sp_items: Slug-ID, status "pausiert", einnahmezeit [], Notiz „Status unklar – bitte bestätigen“, keine Kommas in Mengen, keine <>&
   - lebensmittel: nicht deklariert = "" (nie 0), Slug-ID; einkaeufe: ID {datum}_{shop}_{nr}; hc_blutdruck: ID JJJJ-MM-TTThhmmss
   - pf_produkte (Haut & Pflege, Plan 1.8, P4): Slug-ID, quelle "import", inci_quelle "foto_ki"; Typ unbekannt -> sonstiges, Stellen leer -> sonstiges (keine Ableitung aus dem Typ);
     INCI nur abgelesen, nie bewertet; Dublette = gleicher Name (und gleiche oder fehlende Marke), Aktualisieren ersetzt die INCI und ergänzt den Rest
   Es wird nie ohne Bestätigung geschrieben: commit läuft erst über „Übernehmen“ in der Vorschlagskarte (BL.guard.proposals.apply).
   Kein Text und kein Wert aus Dokumenten wird ausgeführt: alles wird als Daten gelesen, validiert und auf Länge/Typ begrenzt.
   =================================================================== */
var IM_KINDS = ["werte", "sp_items", "lebensmittel", "einkaeufe", "trainingsplan", "hc_blutdruck", "pf_produkte"];
var IM_LABEL = {werte:"Blutwerte", sp_items:"Supplements/Medikamente", lebensmittel:"Lebensmittel (Nährwerte)", einkaeufe:"Einkäufe", trainingsplan:"Trainingsplan", hc_blutdruck:"Blutdruck", pf_produkte:"Pflegeprodukte"};
var IM_MAX_ROWS = 400;

/* ---------- kleine Helfer ---------- */
function imKey(s){ return gdFold(s).replace(/ae/g, "a").replace(/oe/g, "o").replace(/ue/g, "u").replace(/[^a-z0-9]/g, ""); }
function imSlug(s, max){
  s = String(s == null ? "" : s).toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/[µμ]/g, "u");
  try{ s = s.normalize("NFD").replace(/[̀-ͯ]/g, ""); }catch(e){}
  s = s.replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, max || 60).replace(/_+$/, "");
  return s || "x";
}
function imFmt(x){ if(x == null || x === "") return ""; var n = Math.round(Number(x) * 1000) / 1000; return String(n).replace(".", ","); }
function imRound(x){ return Number(Number(x).toPrecision(4)); }
function imText(v, max){ return String(v == null ? "" : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, max || 200); }
/** Zahl aus Zahl oder deutschem/englischem Text; sonst null */
function imNum(x){
  if(typeof x === "number") return isFinite(x) ? x : null;
  if(typeof x !== "string") return null;
  var t = x.replace(/\s/g, "").replace(/[<>≤≥]/g, "");
  if(!/^[+-]?[\d.,]+$/.test(t)) return null;
  var c = t.lastIndexOf(","), d = t.lastIndexOf(".");
  if(c >= 0 && d >= 0) t = c > d ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
  else if(c >= 0) t = t.replace(/,/g, ".");
  else if(/^\d{1,3}(\.\d{3}){2,}$/.test(t)) t = t.replace(/\./g, "");
  var n = Number(t); return isFinite(n) ? n : null;
}
/** „JJJJ-MM-TT“, „TT.MM.JJJJ“, „TT.MM.JJ“ -> „JJJJ-MM-TT“ oder null */
function imDate(s){
  s = String(s == null ? "" : s).trim();
  var m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s), y, mo, d;
  if(m){ y = +m[1]; mo = +m[2]; d = +m[3]; }
  else if((m = /^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/.exec(s))){ d = +m[1]; mo = +m[2]; y = +m[3]; if(y < 100) y += 2000; }
  else return null;
  var t = new Date(Date.UTC(y, mo - 1, d));
  if(y < 1900 || t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return null;
  return y + "-" + pad2(mo) + "-" + pad2(d);
}
function imToday(){ var n = new Date(); return n.getFullYear() + "-" + pad2(n.getMonth() + 1) + "-" + pad2(n.getDate()); }
/** Einheit vereinheitlichen: klein, µ->u, ohne Leerzeichen, IU=U, 10^9/l-Schreibweisen */
function imUnit(u){
  u = String(u == null ? "" : u).toLowerCase().replace(/[µμ]/g, "u").replace(/\s+/g, "").replace(/×/g, "x").replace(/³/g, "3").replace(/²/g, "2");
  u = u.replace(/10e(\d+)/g, "10^$1").replace(/10\*(\d+)/g, "10^$1").replace(/[x*]10\^/g, "10^").replace(/(^|[mu])iu\//g, "$1u/");
  return u;
}
/** Dice-Ähnlichkeit auf Buchstabenpaaren (0..1) für Einkäufe -> Lebensmittel */
function imSim(a, b){
  a = imKey(a); b = imKey(b);
  if(!a || !b) return 0; if(a === b) return 1;
  if(a.length < 2 || b.length < 2) return 0;
  var m = {}, n = 0, i;
  for(i = 0; i < a.length - 1; i++){ var g = a.substr(i, 2); m[g] = (m[g] || 0) + 1; }
  for(i = 0; i < b.length - 1; i++){ var h = b.substr(i, 2); if(m[h] > 0){ m[h]--; n++; } }
  return 2 * n / (a.length + b.length - 2);
}

/* ---------- Marker: Katalog + eigene Marker, Alias-Tabelle ---------- */
var IM_ALIAS = {
  alt:["GPT", "ALAT", "ALT", "ALT (GPT)", "Alanin-Aminotransferase"], ast:["GOT", "ASAT", "AST", "AST (GOT)", "Aspartat-Aminotransferase"],
  ggt:["Gamma-GT", "GGT", "Gamma GT", "Gamma-Glutamyltransferase", "γ-GT"], ure:["Harnstoff", "Urea", "BUN", "Harnstoff-Stickstoff"],
  hk:["Hämatokrit", "Haematokrit", "Hkt", "Hct", "HK"], ery:["Erythrozyten", "RBC", "Ery", "Erythrocyten"],
  tt:["Testosteron", "Testosteron gesamt", "Gesamttestosteron", "Gesamt-Testosteron", "Total Testosterone", "Testosterone total", "TT"],
  ft:["Freies Testosteron", "Testosteron frei", "Free Testosterone", "fT", "Testosteron, freies"],
  vitd:["25-OH-Vitamin D", "Vitamin D", "Vitamin D3", "25-Hydroxy-Vitamin D", "25-OH-Vitamin-D3", "25(OH)D", "Calcidiol", "Vitamin D (25-OH)"],
  hsc:["CRP hs", "hs-CRP", "hsCRP", "CRP", "CRP (hochsensitiv)", "C-reaktives Protein", "CRP ultrasensitiv"],
  chol:["Cholesterin", "Gesamtcholesterin", "Cholesterin gesamt", "Total Cholesterol"], hdl:["HDL-Cholesterin", "HDL", "HDL Cholesterin"],
  ldl:["LDL-Cholesterin", "LDL", "LDL Cholesterin", "LDL-C"], tg:["Triglyceride", "Triglyzeride", "TG", "Triglycerides"],
  glu:["Glucose", "Glukose", "Nüchternglukose", "Nüchtern-Glukose", "Blutzucker", "Glukose (nüchtern)"], cysc:["Cystatin C", "Cystatin-C", "CystatinC"],
  lpa:["Lp(a)", "Lipoprotein(a)", "Lipoprotein a", "Lp a"], leu:["Leukozyten", "WBC", "Leukocyten", "Leuko"], thr:["Thrombozyten", "PLT", "Thrombocyten", "Thrombos"],
  hb:["Hämoglobin", "Haemoglobin", "Hb", "HGB"], mcv:["MCV"], mch:["MCH"], mchc:["MCHC"], rdw:["RDW", "RDW-CV", "RDW CV"],
  neu:["Neutrophile", "Neutrophile Granulozyten", "Neutrophile Granulocyten", "Neutrophile (abs.)", "Neutrophile abs."],
  lym:["Lymphozyten", "Lymphocyten", "Lymphozyten (abs.)"], mono:["Monozyten", "Monocyten"],
  shbg:["SHBG", "Sexualhormon-bindendes Globulin"], e2:["Östradiol", "Oestradiol", "Estradiol", "E2", "17-beta-Östradiol", "17β-Östradiol"],
  lh:["LH", "Luteinisierendes Hormon"], fsh:["FSH", "Follikelstimulierendes Hormon"], prl:["Prolaktin", "Prolactin", "PRL"], psa:["PSA", "PSA gesamt", "Gesamt-PSA"],
  dhea:["DHEA-S", "DHEAS", "DHEA-Sulfat", "DHEA Sulfat", "DHEA"], cort:["Cortisol", "Kortisol"], tsh:["TSH", "TSH basal", "Thyreotropin"],
  ft4:["fT4", "FT4", "Freies Thyroxin", "Thyroxin frei", "T4 frei"], ft3:["fT3", "FT3", "Freies Trijodthyronin", "Trijodthyronin frei", "T3 frei", "Freies T3"],
  apob:["ApoB", "Apolipoprotein B", "Apo B"], apoa1:["ApoA1", "Apolipoprotein A1", "Apo A1", "Apolipoprotein A-I"],
  hba1c:["HbA1c", "Glykohämoglobin", "Glykiertes Hämoglobin", "HbA1c (IFCC)"], ins:["Insulin", "Insulin nüchtern"], uric:["Harnsäure", "Harnsaeure", "Uric Acid"],
  krea:["Kreatinin", "Creatinin", "Creatinine", "Kreatinin im Serum"], egfr:["eGFR", "GFR", "eGFR (CKD-EPI)", "GFR (CKD-EPI)"], alp:["ALP", "Alkalische Phosphatase", "AP"],
  alb:["Albumin", "Alb"], fer:["Ferritin"], b12:["Vitamin B12", "B12", "Cobalamin", "Vitamin B 12"], holo:["Holo-TC", "Holotranscobalamin", "Aktives B12", "Holo TC"],
  hcy:["Homocystein", "Homocysteine"], eos:["Eosinophile", "Eosinophile Granulozyten"], baso:["Basophile", "Basophile Granulozyten"]
};
var imMarkerCache = null;
/** -> Promise<{id: {id,name,cat,unit,lo,hi,custom?}}> (Katalog + eigene Marker; 10 s zwischengespeichert) */
async function imMarkerMap(force){
  if(!force && imMarkerCache && Date.now() - imMarkerCache.t < 10000) return imMarkerCache.map;
  var map = {};
  (BL.data.bwCatalog || []).forEach(function(m){ map[m.id] = {id:m.id, name:m.name, cat:m.cat, unit:m.unit, lo:m.lo, hi:m.hi}; });
  try{
    var s = await need(""), list = rows(await s.collection("marker").get());
    list.forEach(function(m){ if(m && m.id && typeof m.unit === "string") map[m.id] = {id:m.id, name:m.name || m.id, cat:m.cat || "", unit:m.unit, lo:m.lo == null ? null : m.lo, hi:m.hi == null ? null : m.hi, custom:true}; });
  }catch(e){}
  imMarkerCache = {t:Date.now(), map:map};
  return map;
}
/* ---------- Marker-Zuordnung: Normalisierung, Alias, Klammerinhalt, Ähnlichkeit ----------
   Stufen (die erste, die trifft, gewinnt):
     1. exakt: voller Name, dann ohne Zusätze, dann gleiche Wörter in anderer Reihenfolge („Cholesterin HDL“) gegen Katalogname, Marker-ID, Alias
     2. Klammerinhalt: Text außerhalb und innerhalb der Klammern getrennt prüfen („Estradiol (E2)“, „GPT (ALT)“); widersprechen sich die Teile,
        steht ein Zusatz wie „frei“/„rel.“ in der Klammer oder geht es um anderes Material (Speichel, Urin), wird nichts stillschweigend zugeordnet
     3. Ähnlichkeit (Levenshtein auf dem Namen, Wortvergleich bei mehreren Wörtern; Zahlen müssen übereinstimmen, mehrdeutig = kein Treffer):
        nur ein VORSCHLAG (Status „vorgeschlagen“, Auswahl vorbelegt), geschrieben wird erst nach Bestätigung
   Zusätze, die nichts am Marker ändern, werden entfernt: nüchtern, gesamt, im Serum/Plasma/Vollblut, berechnet, basal, abs., Spiegel, Wert. */
var IM_ZUSATZ = {nuchtern:1, gesamt:1, berechnet:1, basal:1, abs:1, absolut:1, kapillar:1, calc:1, calculated:1, serum:1, plasma:1, vollblut:1, edta:1, spiegel:1, wert:1, werte:1};
var IM_MATRIX = {serum:1, plasma:1, vollblut:1, blut:1, edta:1};
var IM_FREMD = {speichel:1, saliva:1, urin:1, urine:1, stuhl:1, liquor:1, sammelurin:1, haar:1};
var IM_QUALI = {frei:1, free:1, freies:1, direkt:1, indirekt:1, rel:1, relativ:1, prozent:1, ratio:1, quotient:1, index:1};
var IM_SIM_MIN = 0.8;
/** Wörter eines Namens: klein, ohne Akzente, Umlaut-Schreibungen vereinheitlicht (Hämatokrit = Haematokrit), griechische Buchstaben ausgeschrieben */
function imTok(s){
  s = String(s == null ? "" : s).replace(/γ/g, "gamma").replace(/β/g, "beta").replace(/α/g, "alpha");
  s = gdFold(s).replace(/[µμ]/g, "u").replace(/ae/g, "a").replace(/oe/g, "o").replace(/ue/g, "u");
  return s.split(/[^a-z0-9]+/).filter(Boolean);
}
/** Zusätze entfernen („nüchtern“, „gesamt“, „im Serum“ …) */
function imClean(t){
  var o = [];
  for(var i = 0; i < t.length; i++){
    var w = t[i];
    if((w === "im" || w === "in" || w === "aus") && i + 1 < t.length && IM_MATRIX[t[i + 1]]){ i++; continue; }
    if(IM_ZUSATZ[w]) continue;
    o.push(w);
  }
  return o;
}
/** Editierabstand mit Vertauschung benachbarter Buchstaben als ein Schritt („Ferittin“ gegen „Ferritin“ = 1) */
function imLev(a, b){
  if(a === b) return 0;
  if(!a.length) return b.length; if(!b.length) return a.length;
  var d = [], i, j;
  for(i = 0; i <= a.length; i++){ d[i] = [i]; }
  for(j = 1; j <= b.length; j++) d[0][j] = j;
  for(i = 1; i <= a.length; i++){
    for(j = 1; j <= b.length; j++){
      var c = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
      if(i > 1 && j > 1 && a.charAt(i - 1) === b.charAt(j - 2) && a.charAt(i - 2) === b.charAt(j - 1)) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}
function imTokEq(x, y){
  if(x === y) return true;
  var mn = Math.min(x.length, y.length);
  if(mn >= 4 && (x.indexOf(y) === 0 || y.indexOf(x) === 0)) return true;
  return mn >= 5 && 1 - imLev(x, y) / Math.max(x.length, y.length) >= 0.8;
}
/** Ähnlichkeit zweier Namen (Wortlisten) 0..1; Zahlen (B12 gegen B6, fT3 gegen fT4) müssen übereinstimmen */
function imScore(a, b){
  var ka = a.join(""), kb = b.join("");
  if(!ka || !kb || ka.replace(/\D/g, "") !== kb.replace(/\D/g, "")) return 0;
  var s = 0;
  if(ka.length >= 5 && kb.length >= 5) s = 1 - imLev(ka, kb) / Math.max(ka.length, kb.length);
  if(a.length > 1 && b.length > 1){
    var used = {}, m = 0;
    a.forEach(function(x){ for(var j = 0; j < b.length; j++){ if(!used[j] && imTokEq(x, b[j])){ used[j] = 1; m++; break; } } });
    s = Math.max(s, 2 * m / (a.length + b.length));
  }
  return s;
}
var imIxCache = typeof WeakMap === "function" ? new WeakMap() : null;
/** Index über alle Marker der Karte (Katalog + eigene): exakte Schlüssel, bereinigte Schlüssel, Wortmengen, Liste für die Ähnlichkeit */
function imNameIndex(map){
  var c = imIxCache && imIxCache.get(map); if(c) return c;
  var ix = {exact:{}, clean:{}, tok:{}, list:[]};
  function add(id, label){
    var t = imTok(label); if(!t.length) return;
    var key = t.join(""), cl = imClean(t), ck = cl.join(""), tk = cl.slice().sort().join(" ");
    if(!(key in ix.exact)) ix.exact[key] = id;
    if(ck){ if(ix.clean[ck] === undefined) ix.clean[ck] = id; else if(ix.clean[ck] !== id) ix.clean[ck] = null; }
    if(tk && cl.length > 1){ if(ix.tok[tk] === undefined) ix.tok[tk] = id; else if(ix.tok[tk] !== id) ix.tok[tk] = null; }
    ix.list.push({id:id, toks:cl.length ? cl : t});
  }
  Object.keys(map).forEach(function(id){ add(id, map[id].name); add(id, id); (IM_ALIAS[id] || []).forEach(function(n){ add(id, n); }); });
  if(imIxCache) imIxCache.set(map, ix);
  return ix;
}
function imNameParts(name){
  var ins = [], outside = String(name == null ? "" : name).replace(/[(\[]([^)\]]*)[)\]]/g, function(_, g){ ins.push(g); return " "; });
  var full = imTok(name), out = imTok(outside);
  return {full:full, fullClean:imClean(full), out:out, outClean:imClean(out),
    ins:ins.map(function(g){ var t = imTok(g); return {t:t, c:imClean(t)}; }).filter(function(x){ return x.t.length; }),
    fremd:full.some(function(w){ return IM_FREMD[w]; })};
}
/** -> {m, how:'id'|'alias'|'klammer'|'similar', score?} oder null. Nur 'similar' ist ein Vorschlag, alles andere eine sichere Zuordnung. */
function imResolveName(map, id, name){
  if(typeof id === "string" && map[id.trim()]) return {m:map[id.trim()], how:"id"};
  var ix = imNameIndex(map), p = imNameParts(name);
  function find(t, c){
    var k = t.join(""), ck = c.join("");
    if(k && ix.exact[k] !== undefined) return ix.exact[k];
    if(ck && ix.exact[ck] !== undefined) return ix.exact[ck];
    if(ck && ix.clean[ck]) return ix.clean[ck];
    var tk = c.slice().sort().join(" ");
    if(c.length > 1 && ix.tok[tk]) return ix.tok[tk];
    return null;
  }
  var hit = find(p.full, p.fullClean);
  if(hit && map[hit]) return {m:map[hit], how:"alias"};
  if(p.fremd) return null;
  if(p.ins.length){
    var set = {}, quali = false;
    var o = p.out.length ? find(p.out, p.outClean) : null; if(o) set[o] = 1;
    p.ins.forEach(function(x){
      var h = find(x.t, x.c); if(h) set[h] = 1;
      if(x.c.length && x.c.every(function(w){ return IM_QUALI[w] || /^\d+$/.test(w); })) quali = true;
    });
    var ids = Object.keys(set).filter(function(k){ return map[k]; });
    if(ids.length === 1 && !quali) return {m:map[ids[0]], how:"klammer"};
    if(ids.length === 1 && quali) return {m:map[ids[0]], how:"similar", score:0.75};
    if(ids.length > 1) return null;
  }
  var cands = [p.fullClean].concat(p.out.length ? [p.outClean] : [], p.ins.map(function(x){ return x.c; })).filter(function(c){ return c.length && c.join("").length >= 5; });
  var best = {};
  cands.forEach(function(c){
    ix.list.forEach(function(e){
      if(!map[e.id]) return;
      var sc = imScore(c, e.toks);
      if(sc >= IM_SIM_MIN && (best[e.id] == null || sc > best[e.id])) best[e.id] = sc;
    });
  });
  var order = Object.keys(best).sort(function(a, b){ return best[b] - best[a]; });
  if(!order.length) return null;
  if(order.length > 1 && best[order[1]] >= best[order[0]] - 0.05) return null;   /* mehrdeutig: keine Vorauswahl */
  return {m:map[order[0]], how:"similar", score:Math.round(best[order[0]] * 100) / 100};
}
/** Marker-ID aus ID oder Name; null, wenn unbekannt oder nur ähnlich (Vorschläge liefert imResolveName) */
function imResolve(map, id, name){
  var r = imResolveName(map, id, name);
  return r && r.how !== "similar" ? r.m : null;
}

/* ---------- Einheiten umrechnen ---------- */
function eMul(u, k, approx){ return {u:u, f:function(x){ return x * k; }, txt:"× " + imFmt(k), approx:approx}; }
function eDiv(u, k, approx){ return {u:u, f:function(x){ return x / k; }, txt:"÷ " + imFmt(k), approx:approx}; }
var IM_NL = [eMul("/nl", 1), eMul("g/l", 1), eMul("10^9/l", 1), eMul("10^3/ul", 1), eMul("tsd/ul", 1), eMul("k/ul", 1), eMul("/ul", 0.001), eMul("1/ul", 0.001), eMul("mm3", 0.001)];
var IM_PL = [eMul("/pl", 1), eMul("mio/ul", 1), eMul("mio./ul", 1), eMul("mill/ul", 1), eMul("10^6/ul", 1), eMul("t/l", 1), eMul("10^12/l", 1), eMul("m/ul", 1)];
var IM_CONV = {
  tt:[eMul("ng/ml", 3.467), eMul("ug/l", 3.467), eMul("ng/dl", 0.03467), eMul("ng/l", 0.003467), eMul("pg/ml", 0.003467)],
  ft:[eDiv("pg/ml", 1000), eDiv("ng/l", 1000), eDiv("ng/dl", 100), eDiv("pmol/l", 3467), eDiv("nmol/l", 3.467)],
  e2:[eMul("pg/ml", 3.671), eMul("ng/l", 3.671), eMul("ng/dl", 36.71), eMul("nmol/l", 1000), eMul("pg/dl", 0.03671)],
  alb:[eDiv("g/l", 10)], ft4:[eDiv("ng/l", 10), eDiv("pg/ml", 10), eDiv("pmol/l", 12.87)], ft3:[eDiv("ng/l", 10), eDiv("pg/ml", 10), eDiv("pmol/l", 15.36)],
  dhea:[eMul("mg/l", 100), eMul("ug/ml", 100), eMul("umol/l", 36.85), eMul("nmol/l", 0.03685), eMul("ng/ml", 0.1), eMul("ug/l", 0.1)],
  lpa:[eMul("mg/dl", 2.15, true), eMul("mg/l", 0.215, true)],
  glu:[eMul("mmol/l", 18.016)], chol:[eMul("mmol/l", 38.67)], ldl:[eMul("mmol/l", 38.67)], hdl:[eMul("mmol/l", 38.67)], tg:[eMul("mmol/l", 88.57)],
  apob:[eMul("g/l", 100)], apoa1:[eMul("g/l", 100)],
  ure:[eMul("mmol/l", 6.006), eMul("bun:mg/dl", 2.14)],
  krea:[eDiv("umol/l", 88.4), eMul("mmol/l", 11.312)], uric:[eDiv("umol/l", 59.48), eMul("mmol/l", 16.81)],
  hba1c:[{u:"%", f:function(x){ return (x - 2.15) * 10.929; }, txt:"(% − 2,15) × 10,929"}],
  hk:[eMul("l/l", 100)], hb:[eDiv("g/l", 10), eMul("mmol/l", 1.611)], mchc:[eDiv("g/l", 10)],
  lh:[eMul("mu/ml", 1), eMul("mu/l", 0.001)], fsh:[eMul("mu/ml", 1), eMul("mu/l", 0.001)],
  prl:[eMul("ug/l", 1), eDiv("mu/l", 21.2), eDiv("uu/ml", 21.2), eDiv("ng/dl", 100)], psa:[eMul("ug/l", 1)],
  cort:[eDiv("nmol/l", 27.59), eDiv("ug/l", 10), eDiv("ng/ml", 10)],
  tsh:[eMul("mu/l", 1), eMul("uu/ml", 1)], ins:[eDiv("pmol/l", 6.945), eMul("mu/l", 1), eMul("mu/ml", 1000)],
  hsc:[eMul("mg/dl", 10), eMul("ug/ml", 1)],
  alt:[eMul("ukat/l", 60)], ast:[eMul("ukat/l", 60)], ggt:[eMul("ukat/l", 60)], alp:[eMul("ukat/l", 60)],
  fer:[eMul("ug/l", 1), eDiv("pmol/l", 2.247)], vitd:[eMul("ug/l", 1), eDiv("nmol/l", 2.496)], b12:[eMul("ng/l", 1), eMul("pmol/l", 1.355)]
};
/** Umrechnung eines Werts in die Zieleinheit des Markers -> {wert, same, txt?, approx?} | {pct:true} | {err} */
function imConvert(id, m, val, unitRaw, bun){
  var tu = imUnit(m.unit), su = imUnit(unitRaw);
  if(!su) return {err:"Einheit fehlt (Ziel: " + m.unit + ")"};
  if(bun) su = "bun:" + su;
  if(su === tu || (tu.indexOf("ml/min") === 0 && su.indexOf("ml/min") === 0)) return {wert:val, same:true};
  if(su === "%" && tu === "/nl") return {pct:true};
  var tab = (IM_CONV[id] || []).concat(tu === "/nl" ? IM_NL : tu === "/pl" ? IM_PL : []);
  for(var i = 0; i < tab.length; i++){
    if(tab[i].u === su){
      var out = tab[i].f(val);
      if(!isFinite(out)) return {err:"Umrechnung nicht möglich"};
      return {wert:imRound(out), same:false, txt:tab[i].txt, approx:tab[i].approx, e:tab[i]};
    }
  }
  return {err:"Einheit „" + unitRaw + "“ nicht umrechenbar (Ziel: " + m.unit + ")"};
}

/* ---------- Lesen vorhandener Daten ---------- */
async function imRead(coll, prefix){
  var s = await need(prefix || "");
  return rows(await s.collection(coll).get());
}
function imMaxN(list, re){ var n = 0; list.forEach(function(d){ var m = re.exec(d.id); if(m && +m[1] > n) n = +m[1]; }); return n; }
function imLines(r, cols){ return cols.map(function(c){ return r[c] == null || r[c] === "" ? null : r[c]; }).filter(function(x){ return x != null; }).join(" · "); }

/* ---------- Art: werte ---------- */
async function imWerte(list, ctx){
  var map = await imMarkerMap(true), exist = await imRead("werte");
  var have = {}; exist.forEach(function(w){ have[w.marker + "|" + w.datum] = w; });
  var leuDb = {}; exist.forEach(function(w){ if(w.marker === "leu" && typeof w.wert === "number") leuDb[w.datum] = w.wert; });
  var seen = {}, out = [], pending = [];
  list.forEach(function(raw, i){
    raw = isObj(raw) ? raw : {};
    var r = {_idx:i, _raw:raw, _status:"neu"};
    var name = imText(raw.marker_name || raw.name || raw.marker, 80);
    r.markerName = name;
    var m = null, nm = raw._neu;
    if(isObj(nm)){
      var nid = imSlug(nm.id || nm.name, 18), nname = imText(nm.name, 60), nunit = imText(nm.unit, 20);
      if(nname && nunit){
        m = {id:"c_" + nid.replace(/^c_/, ""), name:nname, cat:imText(nm.cat, 40) || "Sonstiges", unit:nunit, lo:imNum(nm.lo), hi:imNum(nm.hi), custom:true};
        if(map[m.id] && !map[m.id].custom) m = map[m.id]; else if(!map[m.id]) r._neuMarker = {id:m.id, name:m.name, cat:m.cat, unit:m.unit, lo:m.lo, hi:m.hi};
      }
    }
    if(!m){
      var res = imResolveName(map, typeof raw.marker === "string" ? raw.marker : null, name);
      if(res){
        m = res.m; r._match = res.how;
        if(res.how === "similar") r._vorschlag = {id:m.id, name:m.name, score:res.score, original:name};
      }
    }
    var datum = imDate(raw.datum || ctx.datum);
    var wr = raw.wert, q = raw.q === "<" ? "<" : "";
    if(typeof wr === "string"){ if(/^\s*</.test(wr)) q = "<"; if(/^\s*[>≥]/.test(wr)) r._fehler = "„>“-Werte werden nicht unterstützt"; }
    var val = imNum(wr);
    r.datum = datum || ""; r.q = q; r.labor = imText(raw.labor || ctx.quelle, 60); r.trt = imText(raw.trt, 60);
    r.orig = {wert:val, einheit:imText(raw.einheit_original || raw.einheit, 30)};
    if(r._fehler){ r._status = "fehler"; out.push(r); return; }
    if(!datum){ r._status = "fehler"; r._fehler = "Datum fehlt oder ist ungültig"; out.push(r); return; }
    if(datum > imToday()){ r._status = "fehler"; r._fehler = "Datum liegt in der Zukunft"; out.push(r); return; }
    if(val == null || val < 0 || val > 1e7){ r._status = "fehler"; r._fehler = "Wert fehlt oder ist nicht plausibel"; out.push(r); return; }
    if(!m){ r._status = "unklar"; r._fehler = "Marker unbekannt: " + (name || "(ohne Namen)"); r.wert = val; r.einheit = r.orig.einheit; out.push(r); return; }
    r.marker = m.id; r.markerName = r._vorschlag ? name : m.name; r.einheit = m.unit;   /* Vorschlag: Befundname bleibt sichtbar, die Auswahl zeigt den Vorschlag */
    var bun = imKey(name) === "bun" || imKey(name) === "harnstoffstickstoff";
    var c = imConvert(m.id, m, val, r.orig.einheit, bun);
    if(c.err){ r._status = "unklar"; r._fehler = c.err; r.wert = val; r.einheit = r.orig.einheit || m.unit; out.push(r); return; }
    if(c.pct){ r.wert = null; r._pct = val; r._status = "unklar"; r._fehler = "Prozentwert: Leukozyten desselben Tages fehlen"; pending.push(r); out.push(r); return; }
    r.wert = c.same ? val : c.wert;
    var parts = [];
    if(!c.same){
      r._rechenweg = imFmt(val) + " " + r.orig.einheit + " " + c.txt + " = " + imFmt(r.wert) + " " + m.unit + (c.approx ? " (Näherung)" : "");
      parts.push("Original " + r._rechenweg);
    }
    /* Laborreferenz in dieselbe Einheit bringen */
    var lo = imNum(raw.ref_lo), hi = imNum(raw.ref_hi);
    if(lo != null || hi != null){
      var cv = function(x){ return x == null ? null : (c.same ? x : imRound(c.e.f(x))); };
      r.ref_lo = cv(lo); r.ref_hi = cv(hi); r.ref_quelle = "Labor";
      parts.push("Ref. " + (r.ref_lo != null ? imFmt(r.ref_lo) : "") + "–" + (r.ref_hi != null ? imFmt(r.ref_hi) : "") + " " + m.unit);
    } else if(raw.ref_text){ parts.push("Ref. " + imText(raw.ref_text, 60)); }
    if(raw.notiz) parts.push(imText(raw.notiz, 200));
    r.notiz = parts.join(" · ");
    if(r._vorschlag) r._status = "vorgeschlagen";   /* nur ähnlich: erst nach Bestätigung (Auswahl/„Übernehmen“) schreibbar */
    out.push(r);
  });
  /* Prozent-Differentialblutbild -> absolut = % x Leukozyten / 100 */
  pending.forEach(function(r){
    var leu = null;
    out.forEach(function(o){ if(o.marker === "leu" && o.datum === r.datum && typeof o.wert === "number" && o._status !== "fehler") leu = o.wert; });
    if(leu == null && typeof leuDb[r.datum] === "number") leu = leuDb[r.datum];
    if(leu == null) return;
    r.wert = imRound(r._pct * leu / 100); r._status = r._vorschlag ? "vorgeschlagen" : "neu"; delete r._fehler;
    var m = map[r.marker];
    r._rechenweg = imFmt(r._pct) + " % × Leukozyten " + imFmt(leu) + " /nl ÷ 100 = " + imFmt(r.wert) + " " + m.unit;
    r.notiz = ["Original " + r._rechenweg, raw_ref(r)].filter(Boolean).join(" · ");
  });
  function raw_ref(r){ return r._raw && r._raw.ref_text ? "Ref. " + imText(r._raw.ref_text, 60) : ""; }
  /* Dubletten (vorhanden oder doppelt im Dokument) */
  out.forEach(function(r){
    if(r._status !== "neu" || !r.marker) return;
    var k = r.marker + "|" + r.datum;
    if(have[k]){ r._status = "dublette"; r._vorhanden = {id:have[k].id, wert:have[k].wert, q:have[k].q || ""}; }
    else if(seen[k]){ r._status = "dublette"; r._vorhanden = {id:"(im Dokument doppelt)", wert:seen[k].wert, q:seen[k].q || ""}; }
    else seen[k] = r;
    if(r._status === "dublette" && r._raw && r._raw._modus === "trotzdem") r._status = "neu";
  });
  return out;
}
async function imCommitWerte(list, meta){
  var s = await need(""), exist = await imRead("werte");
  var have = {}; exist.forEach(function(w){ have[w.marker + "|" + w.datum] = 1; });
  var n = imMaxN(exist, /^w(\d+)$/), ids = [], writes = [], skipped = 0, made = {};
  var todo = list.filter(function(r){ return r._status === "neu" && r.marker && typeof r.wert === "number"; });
  for(var i = 0; i < todo.length; i++){
    var r = todo[i], k = r.marker + "|" + r.datum;
    if(have[k] && !(r._raw && r._raw._modus === "trotzdem")){ skipped++; continue; }
    have[k] = 1;
    if(r._neuMarker && !made[r._neuMarker.id]){
      made[r._neuMarker.id] = 1;
      var nm = r._neuMarker;
      writes.push(s.doc("marker/" + nm.id).set({name:nm.name, cat:nm.cat, unit:nm.unit, lo:nm.lo == null ? null : nm.lo, hi:nm.hi == null ? null : nm.hi}));
    }
    var id = "w" + (++n), doc = {marker:r.marker, datum:r.datum, wert:r.wert, q:r.q || "", labor:r.labor || "", trt:r.trt || "", notiz:r.notiz || ""};
    if(r.ref_lo != null || r.ref_hi != null){ doc.einheit = r.einheit; if(r.ref_lo != null) doc.ref_lo = r.ref_lo; if(r.ref_hi != null) doc.ref_hi = r.ref_hi; doc.ref_quelle = r.ref_quelle || "Labor"; }
    writes.push(s.doc("werte/" + id).set(doc)); ids.push(id);
  }
  await Promise.all(writes);
  imMarkerCache = null;
  return {ids:ids, skipped:skipped + (list.length - todo.length)};
}

/* ---------- Art: sp_items ---------- */
var IM_KATS_SP = ["Supplement", "Medikament"];
function imZutaten(t){
  return String(t == null ? "" : t).replace(/[<>&]/g, " ").split(/\r?\n/).map(function(line){
    line = line.replace(/\s+$/, "").replace(/(\d),(\d)/g, "$1.$2"); var c = line.lastIndexOf(",");   /* Dezimalkomma in der Menge -> Punkt, damit die App am letzten Komma trennt */
    if(c < 0) return line.trim();
    return line.slice(0, c).trim() + ", " + line.slice(c + 1).replace(/,/g, ".").trim();
  }).filter(Boolean).join("\n").slice(0, 4000);
}
async function imSp(list){
  var exist = await imRead("sp_items"), byId = {}; exist.forEach(function(d){ byId[d.id] = d; });
  var seen = {}, out = [];
  list.forEach(function(raw, i){
    raw = isObj(raw) ? raw : {};
    var r = {_idx:i, _raw:raw, _status:"neu"};
    var name = imText(String(raw.name || "").replace(/[<>&]/g, " "), 120);
    r.name = name; r.id = imSlug(name, 60);
    if(!name){ r._status = "fehler"; r._fehler = "Name fehlt"; out.push(r); return; }
    r.kategorie = IM_KATS_SP.indexOf(raw.kategorie) >= 0 ? raw.kategorie : "Supplement";
    r.dosierung = imText(raw.dosierung, 300); r.form = imText(raw.form, 60); r.zweck = imText(raw.zweck, 200);
    r.zutaten = imZutaten(raw.zutaten); r.notizen = imText(raw.notizen, 1500);
    var base = r.id, n = 1; while(seen[r.id]){ r.id = base + "_" + (++n); }
    seen[r.id] = 1;
    if(byId[r.id]){
      var o = byId[r.id]; r._status = "dublette"; r._vorhanden = {id:o.id, status:o.status};
      var diff = [];
      ["dosierung", "form", "zweck", "zutaten"].forEach(function(k){ if(r[k] && r[k] !== (o[k] || "")) diff.push(k + ": „" + String(o[k] || "").slice(0, 60) + "“ → „" + String(r[k]).slice(0, 60) + "“"); });
      if(r.notizen && (o.notizen || "").indexOf(r.notizen) < 0) diff.push("notizen: ergänzen");
      r._diff = diff;
      if(raw._modus === "ueberschreiben" && diff.length) r._status = "neu";
      else if(raw._modus === "ueberschreiben") r._fehler = "Keine Unterschiede";
    }
    out.push(r);
  });
  return out;
}
async function imCommitSp(list){
  var s = await need("sp_"), exist = {}; rows(await s.collection("items").get()).forEach(function(d){ exist[d.id] = d; });
  var ids = [], writes = [], skipped = 0;
  list.forEach(function(r){
    if(r._status !== "neu"){ skipped++; return; }
    var o = exist[r.id];
    if(o){
      var upd = {};
      ["dosierung", "form", "zweck", "zutaten"].forEach(function(k){ if(r[k] && r[k] !== (o[k] || "")) upd[k] = r[k]; });
      if(r.notizen && (o.notizen || "").indexOf(r.notizen) < 0) upd.notizen = (o.notizen ? o.notizen + " " : "") + r.notizen;
      if(Object.keys(upd).length){ writes.push(s.doc("items/" + r.id).update(upd)); ids.push(r.id); } else skipped++;
      return;
    }
    var note = ((r.notizen ? r.notizen + " " : "") + "Status unklar – bitte bestätigen.").trim();
    writes.push(s.doc("items/" + r.id).set({name:r.name, kategorie:r.kategorie, status:"pausiert", dosierung:r.dosierung, form:r.form, seit:"", zweck:r.zweck, einnahmezeit:[], zutaten:r.zutaten, notizen:note}));
    ids.push(r.id);
  });
  await Promise.all(writes);
  return {ids:ids, skipped:skipped};
}

/* ---------- Art: pf_produkte (Pflege-Etikett) ---------- */
var IM_PF_STELLEN = ["gesicht", "koerper", "haare", "zaehne", "sonstiges"];
var IM_PF_TYPEN = ["creme", "serum", "reiniger", "sonnenschutz", "shampoo", "spuelung", "zahnpasta", "deo", "oel", "sonstiges"];
var IM_PF_MAX_INCI = 150, IM_PF_MAX_LEN = 80;
function imPfT(k, p){ try{ return BL.t(k, p); }catch(e){ return k; } }
/** Schreibweise („Körper“, „Spülung“) auf den Schlüssel abbilden; unbekannt -> null */
function imPfKey(v, allowed){
  var t = String(v == null ? "" : v).trim(); if(!t) return null;
  var k = imSlug(t, 40); return allowed.indexOf(k) >= 0 ? k : null;
}
/** INCI aus Liste oder Text (Komma, Semikolon, Zeilenumbruch) -> Liste; nur abgelesen: keine Umdeutung, keine Prüfung gegen Datenbanken */
function imPfInci(v){
  var a = Array.isArray(v) ? v : String(v == null ? "" : v).split(/[\n\r,;]+/);
  a = a.map(function(x){ return imText(x, 400).replace(/\s+/g, " "); }).filter(Boolean);
  if(a.length) a[0] = a[0].replace(/^(?:ingredients?|inhaltsstoffe|inci|zutaten)\s*[:：]\s*/i, "");
  if(a.length) a[a.length - 1] = a[a.length - 1].replace(/[.\s]+$/, "");
  return a.map(function(x){ return x.trim(); }).filter(Boolean);
}
function imPfStellen(v){
  var a = Array.isArray(v) ? v : String(v == null ? "" : v).split(/[,;\/\n]+/);
  var ok = [], unbekannt = [];
  a.forEach(function(x){
    if(String(x == null ? "" : x).trim() === "") return;
    var k = imPfKey(x, IM_PF_STELLEN);
    if(k){ if(ok.indexOf(k) < 0) ok.push(k); } else unbekannt.push(imText(x, 40));
  });
  return {ok:IM_PF_STELLEN.filter(function(s){ return ok.indexOf(s) >= 0; }), unbekannt:unbekannt};
}
/* Ziel-Produkt für den einen Coach-Lauf, der aus dem Produkt-Blatt startet (imStartPf). Gilt nur, solange der Coach offen bleibt, und verfällt
   beim Verlassen des Coach, nach einem Pflege-Import und nach 2 Stunden. Der Entwurf in der Sitzung (bl.pf.entwurf) dient weiter nur der Rückkehr ins Blatt. */
var imPfZielNow = null;
function imPfZielClear(){ imPfZielNow = null; }
function imPfZielSetzen(){
  imPfZielNow = null;
  try{
    var d = JSON.parse(sessionStorage.getItem("bl.pf.entwurf") || "null");
    if(d && typeof d.id === "string" && d.id && d.t && Date.now() - d.t <= 2 * 3600e3) imPfZielNow = {id:d.id, t:Date.now()};
  }catch(e){}
}
/** Ziel-Produkt, wenn der Import aus dem Blatt eines bestehenden Produkts gestartet wurde und der Coach seitdem nicht verlassen wurde; sonst null */
function imPfZiel(){
  return imPfZielNow && Date.now() - imPfZielNow.t <= 2 * 3600e3 ? imPfZielNow.id : null;
}
async function imPf(list){
  var exist = await imRead("pf_produkte"), byId = {};
  exist.forEach(function(d){ byId[d.id] = d; });
  var zielDoc = byId[imPfZiel()] || null, zielUsed = false;
  function same(o, name, marke){
    if(imKey(o.name) !== imKey(name)) return false;
    var a = imKey(o.marke), b = imKey(marke);
    return !a || !b || a === b;
  }
  var seen = {}, out = [], anyInci = false;
  list.forEach(function(raw, i){
    raw = isObj(raw) ? raw : {};
    var r = {_idx:i, _raw:raw, _status:"neu", _warn:[]};
    r.name = imText(raw.name, 120);
    if(!r.name){ r._status = "fehler"; r._fehler = "Name fehlt"; out.push(r); return; }
    r.marke = imText(raw.marke, 60);
    r.typ = imPfKey(raw.typ, IM_PF_TYPEN);
    if(!r.typ){
      if(String(raw.typ == null ? "" : raw.typ).trim()) r._warn.push(imPfT("pfimp.warn.typ", {typ:imText(raw.typ, 40)}));
      r.typ = "sonstiges";
    }
    var st = imPfStellen(raw.stellen);
    if(st.unbekannt.length) r._warn.push(imPfT("pfimp.warn.stelle", {stelle:st.unbekannt.join(", ")}));
    r.stellen = st.ok.length ? st.ok : ["sonstiges"];
    var inci = imPfInci(raw.inci);
    if(inci.some(function(x){ return x.length > IM_PF_MAX_LEN; })){
      r._warn.push(imPfT("pfimp.warn.lang", {n:IM_PF_MAX_LEN}));
      inci = inci.map(function(x){ return x.length > IM_PF_MAX_LEN ? x.slice(0, IM_PF_MAX_LEN).trim() : x; });
    }
    if(inci.length > IM_PF_MAX_INCI){ r._warn.push(imPfT("pfimp.warn.viele", {n:IM_PF_MAX_INCI, m:inci.length})); inci = inci.slice(0, IM_PF_MAX_INCI); }
    if(!inci.length) r._warn.push(imPfT("pfimp.warn.leer"));
    r.inci = inci; r.inciN = inci.length; anyInci = anyInci || inci.length > 0;
    r.typText = imPfLabel("typLabel", r.typ); r.stellenText = r.stellen.map(function(s){ return imPfLabel("stelleLabel", s); }).join(", ");
    r.inciText = inci.join(", ");
    var o = null, viaZiel = false;
    if(zielDoc && !zielUsed){ o = zielDoc; zielUsed = true; viaZiel = true; }   /* Start aus dem Blatt eines Produkts: genau dieses Produkt, auch bei anderem Etikettnamen */
    else for(var k = 0; k < exist.length; k++){ if(same(exist[k], r.name, r.marke)){ o = exist[k]; break; } }
    if(o){
      r.id = o.id; r._status = "dublette"; r._vorhanden = {id:o.id, status:o.status};
      var diff = [];
      if(r.inci.length && r.inci.join("\n") !== (o.inci || []).join("\n")) diff.push(imPfT("pfimp.diff.inci", {alt:(o.inci || []).length, neu:r.inci.length}));
      if(r.marke && !o.marke) diff.push(imPfT("pfimp.diff.marke", {marke:r.marke}));
      if(r.typ !== "sonstiges" && (!o.typ || o.typ === "sonstiges") && r.typ !== o.typ) diff.push(imPfT("pfimp.diff.typ", {typ:r.typText}));
      var neuSt = r.stellen.filter(function(s){ return s !== "sonstiges" && (o.stellen || []).indexOf(s) < 0; });
      if(neuSt.length) diff.push(imPfT("pfimp.diff.stellen", {stellen:neuSt.map(function(s){ return imPfLabel("stelleLabel", s); }).join(", ")}));
      r._diff = diff;
      if(raw._modus === "ueberschreiben" && diff.length) r._status = "neu";
      else if(raw._modus === "ueberschreiben") r._fehler = "Keine Unterschiede";
      if(viaZiel && imKey(o.name) !== imKey(r.name)) r._diff.unshift(imPfT("pfimp.diff.ziel", {name:o.name}));
      seen[r.id] = 1;
    } else {
      var base = imSlug(r.name, 48), n = 1; r.id = base;
      while(seen[r.id] || byId[r.id]){ r.id = base + "_" + (++n); }
      seen[r.id] = 1;
    }
    out.push(r);
  });
  /* Hinweis einmal je Vorschau, nicht je Zeile; die App bewertet nichts */
  out._warn = anyInci ? [imPfT("pfimp.hinweis")] : [];
  return out;
}
function imPfLabel(fn, k){
  try{ if(BL.care && typeof BL.care[fn] === "function") return BL.care[fn](k); }catch(e){}
  return String(k == null ? "" : k);
}
async function imCommitPf(list){
  if(!(BL.care && typeof BL.care.normProdukt === "function")) throw new Error("Bereich Haut & Pflege nicht verfügbar");
  var s = await need(""), exist = {}; rows(await s.collection("pf_produkte").get()).forEach(function(d){ exist[d.id] = d; });
  var ids = [], writes = [], skipped = 0, now = Date.now();
  list.forEach(function(r){
    if(r._status !== "neu"){ skipped++; return; }
    var o = exist[r.id], doc;
    if(o){
      doc = Object.assign({}, o); delete doc.id;
      if(r.inci.length){ doc.inci = r.inci; doc.inci_quelle = "foto_ki"; }
      if(r.marke && !o.marke) doc.marke = r.marke;
      if(r.typ !== "sonstiges" && (!o.typ || o.typ === "sonstiges")) doc.typ = r.typ;
      var st = (o.stellen || []).slice();
      r.stellen.forEach(function(x){ if(x !== "sonstiges" && st.indexOf(x) < 0) st.push(x); });
      doc.stellen = st.length ? st : r.stellen;
      doc.t = now;
    } else {
      doc = {name:r.name, marke:r.marke, typ:r.typ, stellen:r.stellen, inci:r.inci, inci_quelle:r.inci.length ? "foto_ki" : "leer", rx:false, status:"aktiv", thumb:null, hat_bild:false, notiz:"", erstellt:new Date(now).toISOString(), t:now, quelle:"import"};
    }
    var n;
    try{ n = BL.care.normProdukt(doc); }catch(e){ skipped++; return; }
    writes.push(s.doc("pf_produkte/" + r.id).set(n));
    ids.push(r.id);
  });
  await Promise.all(writes);
  return {ids:ids, skipped:skipped};
}

/* ---------- Art: lebensmittel ---------- */
var IM_KATS_LM = ["Gemüse", "Obst", "Protein", "Milchprodukt", "Getreide", "Nüsse/Samen", "Fett/Öl", "Getränk", "Sonstiges"];
var IM_LM_NUM = ["kcal", "protein_g", "fett_g", "ges_fett_g", "kh_g", "zucker_g", "ballaststoffe_g", "salz_g"];
async function imLm(list){
  var exist = await imRead("lebensmittel"), byId = {}; exist.forEach(function(d){ byId[d.id] = d; });
  var seen = {}, out = [];
  list.forEach(function(raw, i){
    raw = isObj(raw) ? raw : {};
    var r = {_idx:i, _raw:raw, _status:"neu", _warn:[]};
    r.name = imText(raw.name, 120); r.id = imSlug(r.name, 60);
    if(!r.name){ r._status = "fehler"; r._fehler = "Name fehlt"; out.push(r); return; }
    r.kategorie = IM_KATS_LM.indexOf(raw.kategorie) >= 0 ? raw.kategorie : (r._warn.push("Kategorie unbekannt, „Sonstiges“ gesetzt"), "Sonstiges");
    r.portion = imText(raw.portion, 40) || "100 g";
    IM_LM_NUM.forEach(function(k){ var v = raw[k] === null || raw[k] === undefined || raw[k] === "" ? null : imNum(raw[k]); r[k] = v != null && v >= 0 && v < 100000 ? v : ""; });
    r.mikronaehrstoffe = imText(raw.mikronaehrstoffe, 600);
    var qt = imText(raw.quelle_typ, 120);
    r.quelle_typ = /^(Etikett|Hersteller|Richtwert|Annahme)/i.test(qt) ? qt : (qt ? "Annahme: " + qt : "Etikett (Foto)");
    r.notiz = imText(raw.notiz, 400);
    if(IM_LM_NUM.every(function(k){ return r[k] === "" || r[k] === 0; })) r._warn.push("Alle Nährwerte leer oder 0 – bitte am Etikett prüfen");
    var base = r.id, n = 1; while(seen[r.id]){ r.id = base + "_" + (++n); } seen[r.id] = 1;
    if(byId[r.id]){ r._status = "dublette"; r._vorhanden = {id:r.id}; if(raw._modus === "ueberschreiben") r._status = "neu"; }
    out.push(r);
  });
  return out;
}
async function imCommitLm(list){
  var s = await need(""), ids = [], writes = [], skipped = 0;
  list.forEach(function(r){
    if(r._status !== "neu"){ skipped++; return; }
    var doc = {name:r.name, kategorie:r.kategorie, portion:r.portion};
    IM_LM_NUM.forEach(function(k){ doc[k] = r[k]; });
    doc.mikronaehrstoffe = r.mikronaehrstoffe; doc.mikro_richtwert = ""; doc.quelle_typ = r.quelle_typ; doc.notiz = r.notiz;
    writes.push(s.doc("lebensmittel/" + r.id).set(doc)); ids.push(r.id);
  });
  await Promise.all(writes);
  return {ids:ids, skipped:skipped};
}

/* ---------- Art: einkaeufe ---------- */
var IM_NONFOOD = /pfand|leergut|tragetasche|t[üu]te|bonus|rabatt|gutschein|coupon|payback|tasche\b|einkaufstasche/i;
async function imEk(list, ctx){
  var exist = await imRead("einkaeufe"), lm = await imRead("lebensmittel");
  var out = [], warn = [], seenDup = {};
  var byDaySeen = {};
  var aliasMap = {};
  try{ if(BL.nutri && BL.nutri.alias) aliasMap = await BL.nutri.alias.all(); }catch(e){}
  exist.forEach(function(e){ seenDup[[e.datum, imSlug(e.shop), imKey(e.artikel), e.gesamtpreis].join("|")] = e; });
  list.forEach(function(raw, i){
    raw = isObj(raw) ? raw : {};
    var r = {_idx:i, _raw:raw, _status:"neu"};
    r.datum = imDate(raw.datum || ctx.datum) || ""; r.shop = imText(raw.shop, 40); r.artikel = imText(raw.artikel || raw.name, 160);
    r.menge = imNum(raw.menge); if(r.menge == null) r.menge = imText(raw.menge, 30);
    r.einheit = imText(raw.einheit, 20); r.gesamtpreis = imNum(raw.gesamtpreis != null ? raw.gesamtpreis : raw.preis);
    r.notiz = imText(raw.notiz, 200);
    if(!r.datum){ r._status = "fehler"; r._fehler = "Datum fehlt oder ist ungültig"; out.push(r); return; }
    if(!r.shop){ r._status = "fehler"; r._fehler = "Shop fehlt"; out.push(r); return; }
    if(!r.artikel){ r._status = "fehler"; r._fehler = "Artikel fehlt"; out.push(r); return; }
    if(IM_NONFOOD.test(r.artikel)){ r._status = "fehler"; r._fehler = "Pfand/Non-Food/Rabatt – wird nicht importiert"; out.push(r); return; }
    if(r.gesamtpreis == null || r.gesamtpreis < 0){ r._status = "fehler"; r._fehler = "Preis fehlt"; out.push(r); return; }
    /* Reihenfolge: 1. Zeile trägt lebensmittel_ref; 2. gemerkte Zuordnung (config/bon_zuordnung); 3. eigenes Lebensmittel (imSim >= 0,8);
       4. Basis-DB (BL.nutri.match, 0,72) als Vorschlag; 5. ohne Treffer bis zu drei Kandidaten für die manuelle Wahl. */
    var ref = typeof raw.lebensmittel_ref === "string" ? raw.lebensmittel_ref : "";
    if(ref && !lm.some(function(l){ return l.id === ref; })) ref = "";
    if(raw._aliasEntfernt === true) r._aliasEntfernt = true;
    if(!ref && !r._aliasEntfernt){
      var ah = BL.nutri && BL.nutri.alias ? BL.nutri.alias.find(aliasMap, r.shop, r.artikel) : null;
      if(ah && lm.some(function(l){ return l.id === ah.ref; })){ ref = ah.ref; r._aliasTreffer = true; }
    }
    if(!ref){
      var best = null, bs = 0;
      lm.forEach(function(l){ var sc = imSim(r.artikel, l.name || l.id); if(sc > bs){ bs = sc; best = l; } });
      if(best && bs >= 0.8){ ref = best.id; r._refVorschlag = Math.round(bs * 100) / 100; }
    }
    r.lebensmittel_ref = ref;
    /* Zweiter Abgleich gegen die Basis-DB (BL.nutri.match, Schwelle 0,72): nur ein Vorschlag. Die Nährwerte kommen erst beim Übernehmen dazu,
       und nur, wenn die Zeile basis_uebernehmen:true trägt (Vorschau-Blatt der Bon-PDF, Vorschlagskarte im Coach). */
    if(!ref && BL.nutri && BL.nutri.match){
      try{
        var bm = BL.nutri.match(r.artikel);
        if(bm){ r._basisVorschlag = {id:bm.id, name:bm.food.de, score:bm.score}; r._basisUebernehmen = raw.basis_uebernehmen === true; }
      }catch(e){}
    }
    if(!ref && !r._basisVorschlag && BL.nutri && BL.nutri.suggest){
      try{ var kd = BL.nutri.suggest(r.artikel, {eigene:lm, limit:3}); if(kd.length) r._basisKandidaten = kd; }catch(e){}
    }
    var dk = [r.datum, imSlug(r.shop), imKey(r.artikel), r.gesamtpreis].join("|");
    if(seenDup[dk]){ r._status = "dublette"; r._vorhanden = {id:seenDup[dk].id || ""}; }
    else seenDup[dk] = {id:"(im Dokument doppelt)"};
    byDaySeen[r.datum + "|" + imSlug(r.shop)] = 1;
    if(r._status === "dublette" && raw._modus === "trotzdem") r._status = "neu";
    out.push(r);
  });
  Object.keys(byDaySeen).forEach(function(k){
    var n = exist.filter(function(e){ return e.datum + "|" + imSlug(e.shop) === k; }).length;
    if(n) warn.push("Für " + k.split("|")[0] + " (" + k.split("|")[1] + ") gibt es schon " + n + " Positionen – ist dieser Bon bereits importiert?");
  });
  out._warn = warn;
  return out;
}
async function imCommitEk(list){
  var s = await need(""), exist = await imRead("einkaeufe"), ids = [], writes = [], skipped = 0, nextNr = {}, basis = 0, adopted = {};
  /* Nährwerte aus der Basis-DB nur für Zeilen, die der Nutzer dafür markiert hat (BL.nutri.adopt legt lebensmittel/<id> an oder findet ein vorhandenes) */
  for(var k = 0; k < list.length; k++){
    var q = list[k];
    if(q._status !== "neu" || q.lebensmittel_ref || !q._basisVorschlag || !q._basisUebernehmen || !BL.nutri || !BL.nutri.adopt) continue;
    var bid = q._basisVorschlag.id;
    if(adopted[bid] === undefined){ try{ adopted[bid] = await BL.nutri.adopt(bid); if(adopted[bid] && adopted[bid].ok && adopted[bid].neu) basis++; }catch(e){ adopted[bid] = null; } }
    if(adopted[bid] && adopted[bid].ok) q.lebensmittel_ref = adopted[bid].id;
  }
  list.forEach(function(r){
    if(r._status !== "neu"){ skipped++; return; }
    var pre = r.datum + "_" + imSlug(r.shop, 20) + "_";
    if(nextNr[pre] == null){ var mx = 0; exist.forEach(function(e){ if(e.id.indexOf(pre) === 0){ var k = parseInt(e.id.slice(pre.length), 10); if(k > mx) mx = k; } }); nextNr[pre] = mx; }
    var id = pre + (++nextNr[pre]);
    writes.push(s.doc("einkaeufe/" + id).set({datum:r.datum, shop:r.shop, artikel:r.artikel, menge:r.menge, einheit:r.einheit, gesamtpreis:r.gesamtpreis, lebensmittel_ref:r.lebensmittel_ref || "", notiz:r.notiz || ""}));
    ids.push(id);
  });
  await Promise.all(writes);
  /* Zuordnungsgedächtnis: jede geschriebene Zeile mit lebensmittel_ref wird gemerkt (auch gemerkte, Vorschläge, Basis-Übernahmen, manuelle Wahl);
     eine im Blatt gelöschte Zuordnung wird vergessen. Ein Fehler hier darf den Import nicht kippen. */
  var gemerkt = 0;
  try{
    if(BL.nutri && BL.nutri.alias){
      var ops = {set:[], del:[]};
      list.forEach(function(r){
        if(r._status !== "neu") return;
        if(r.lebensmittel_ref) ops.set.push({shop:r.shop, artikel:r.artikel, ref:r.lebensmittel_ref});
        else if(r._aliasEntfernt) ops.del.push({shop:r.shop, artikel:r.artikel});
      });
      if(ops.set.length || ops.del.length){ var ar = await BL.nutri.alias.apply(ops); gemerkt = ar && ar.n || 0; }
    }
  }catch(e){ console.warn("Bon-Zuordnung nicht gemerkt", e); }
  return {ids:ids, skipped:skipped, basis:basis, gemerkt:gemerkt};
}

/* ---------- Art: trainingsplan ---------- */
async function imPlan(list){
  var out = [];
  for(var i = 0; i < Math.min(list.length, 1); i++){
    var raw = isObj(list[i]) ? list[i] : {}, r = {_idx:i, _raw:raw, _status:"neu"};
    try{
      var p = await planPrepare(raw.plan); r.plan = raw.plan; r.bloecke = p.blocks.length; r.neu = p.neu; r.ueberschreibt = !!p.old;
      r.zeilen = planPreview(raw.plan, p).zeilen;
    }catch(e){ r._status = "fehler"; r._fehler = (e && e.message) || "Plan ungültig"; }
    out.push(r);
  }
  if(!out.length) out.push({_idx:0, _raw:{}, _status:"fehler", _fehler:"Kein Plan übergeben"});
  return out;
}
async function imCommitPlan(list){
  var r = list.filter(function(x){ return x._status === "neu"; })[0];
  if(!r) return {ids:[], skipped:list.length};
  await savePlan(r.plan);
  return {ids:["config/plan"], skipped:0};
}

/* ---------- Art: hc_blutdruck ---------- */
async function imBp(list, ctx){
  var exist = await imRead("hc_blutdruck"), have = {}; exist.forEach(function(d){ have[d.id] = d; });
  var out = [], seen = {};
  list.forEach(function(raw, i){
    raw = isObj(raw) ? raw : {};
    var r = {_idx:i, _raw:raw, _status:"neu"};
    r.datum = imDate(raw.datum || ctx.datum) || "";
    var z = /^(\d{1,2})[:.](\d{2})/.exec(String(raw.zeit == null ? "" : raw.zeit).trim());
    r.zeit = z ? pad2(+z[1]) + ":" + z[2] : "";
    r.sys = imNum(raw.sys); r.dia = imNum(raw.dia); r.puls = raw.puls == null || raw.puls === "" ? null : imNum(raw.puls);
    if(!r.datum){ r._status = "fehler"; r._fehler = "Datum fehlt oder ist ungültig"; out.push(r); return; }
    if(!z || +z[1] > 23 || +z[2] > 59){ r._status = "fehler"; r._fehler = "Uhrzeit fehlt oder ist ungültig"; out.push(r); return; }
    if(r.sys == null || r.dia == null || r.sys < 60 || r.sys > 260 || r.dia < 30 || r.dia > 160 || r.sys <= r.dia){ r._status = "fehler"; r._fehler = "Blutdruckwerte nicht plausibel"; out.push(r); return; }
    r.sys = Math.round(r.sys); r.dia = Math.round(r.dia);
    if(r.puls != null){ if(r.puls < 25 || r.puls > 250) r.puls = null; else r.puls = Math.round(r.puls); }
    r.id = r.datum + "T" + r.zeit.replace(":", "") + "00";
    if(have[r.id] || seen[r.id]){ r._status = "dublette"; r._vorhanden = {id:r.id}; if(raw._modus === "trotzdem") r._status = "neu"; }
    seen[r.id] = 1;
    out.push(r);
  });
  return out;
}
async function imCommitBp(list){
  var s = await need(""), ids = [], writes = [], skipped = 0;
  list.forEach(function(r){
    if(r._status !== "neu"){ skipped++; return; }
    var hh = +r.zeit.slice(0, 2), mm = +r.zeit.slice(3, 5), y = +r.datum.slice(0, 4), mo = +r.datum.slice(5, 7), d = +r.datum.slice(8, 10);
    writes.push(s.doc("hc_blutdruck/" + r.id).set({id:r.id, datum:r.datum, zeit:r.zeit, t:new Date(y, mo - 1, d, hh, mm, 0).getTime(), sys:r.sys, dia:r.dia, puls:r.puls == null ? null : r.puls, quelle:"import"}));
    ids.push(r.id);
  });
  await Promise.all(writes);
  return {ids:ids, skipped:skipped};
}

/* ---------- Öffentliche Schnittstelle ---------- */
function imCounts(list){
  var z = {neu:0, dublette:0, vorgeschlagen:0, unklar:0, fehler:0};
  list.forEach(function(r){ if(z[r._status] != null) z[r._status]++; });
  return z;
}
function imCountText(z){
  var p = [];
  if(z.neu) p.push(z.neu + " neu");
  if(z.dublette) p.push(z.dublette + (z.dublette === 1 ? " Dublette" : " Dubletten"));
  if(z.vorgeschlagen) p.push(z.vorgeschlagen + " vorgeschlagen");
  if(z.unklar) p.push(z.unklar + " unklar");
  if(z.fehler) p.push(z.fehler + (z.fehler === 1 ? " Fehler" : " Fehler"));
  return p.join(" · ") || "nichts zu importieren";
}
function imSummaryLine(kind, r){
  var tag = {neu:"neu", dublette:"Dublette", vorgeschlagen:"vorgeschlagen", unklar:"unklar", fehler:"Fehler"}[r._status] || r._status;
  var txt;
  if(kind === "werte") txt = (r.markerName || "?") + " " + (r.q || "") + (r.wert != null ? imFmt(r.wert) : "?") + " " + (r.einheit || "") + (r.datum ? " (" + r.datum + ")" : "");
  else if(kind === "sp_items") txt = r.name + (r.dosierung ? " – " + r.dosierung : "");
  else if(kind === "pf_produkte") txt = r.name + (r.marke ? " (" + r.marke + ")" : "") + (r.inciN != null ? " – " + r.inciN + " INCI" : "");
  else if(kind === "lebensmittel") txt = r.name + (r.kcal !== undefined && r.kcal !== "" ? " – " + r.kcal + " kcal" : "");
  else if(kind === "einkaeufe") txt = [r.datum, r.shop, r.artikel, r.gesamtpreis != null ? imFmt(r.gesamtpreis) + " EUR" : ""].filter(Boolean).join(" · ");
  else if(kind === "hc_blutdruck") txt = (r.datum || "?") + " " + (r.zeit || "") + " " + (r.sys != null ? r.sys + "/" + r.dia : "");
  else txt = r.bloecke ? r.bloecke + " Blöcke" : "Plan";
  return txt + " – " + tag + (r._fehler ? ": " + r._fehler : "");
}
function imHelp(){
  return "Zeilenformate je kind. " +
    "werte: {marker_name (wie im Befund), wert (Zahl; bei „<0,5“ wert 0.5 und q '<'), einheit_original (exakt wie im Befund), datum (Abnahmetag JJJJ-MM-TT), labor, ref_lo, ref_hi (in derselben Einheit wie wert), ref_text, notiz}; NICHT selbst umrechnen. " +
    "sp_items: {name, kategorie ('Supplement'|'Medikament'), dosierung, form, zutaten (mehrzeilig 'Zutat, Menge'), notizen, zweck}. " +
    "lebensmittel: {name, kategorie, portion ('100 g'), kcal, protein_g, fett_g, ges_fett_g, kh_g, zucker_g, ballaststoffe_g, salz_g, mikronaehrstoffe ('Stoff: Menge Einheit; …'), quelle_typ ('Etikett …'), notiz}; nicht deklarierte Werte null lassen, nie 0 erfinden. " +
    "einkaeufe: {datum, shop, artikel, menge, einheit, gesamtpreis}; kein Pfand, keine Non-Food-Positionen. " +
    "trainingsplan: genau eine Zeile {plan:{blocks:[…], catalog?:{…}}} wie bei der Plan-Beschreibung. " +
    "hc_blutdruck: {datum, zeit ('HH:MM'), sys, dia, puls?}. " +
    "pf_produkte: {name, marke, typ ('creme'|'serum'|'reiniger'|'sonnenschutz'|'shampoo'|'spuelung'|'zahnpasta'|'deo'|'oel'|'sonstiges'), stellen (Liste aus 'gesicht'|'koerper'|'haare'|'zaehne'|'sonstiges'), inci (Liste, ein Eintrag je Inhaltsstoff in gedruckter Reihenfolge)}; nur ablesen, nicht bewerten.";
}
var IM_PROMPTS = {
  werte:"Aufgabe: Lies den angehängten Blutbefund (alle Seiten) vollständig aus und rufe danach EINMAL propose_import mit kind 'werte' auf. Eine Zeile je Marker mit Wert: marker_name wie im Befund, wert als Zahl (bei „<0,5“ wert 0.5 und q '<'), einheit_original exakt wie gedruckt, datum = Abnahmetag, labor = Kurzname des Labors, ref_lo/ref_hi aus der Referenzspalte (gleiche Einheit wie der Wert), sonst ref_text. Nichts umrechnen (macht die App). Nichts erfinden: Unleserliches, fehlende Einheiten oder unsichere Zeilen in hinweise nennen und weglassen.",
  sp_items:"Aufgabe: Lies das Etikett bzw. die Angaben zum Supplement/Medikament und rufe danach EINMAL propose_import mit kind 'sp_items' auf. name = Produktname, kategorie, dosierung nur wenn auf der Packung als Verzehrempfehlung genannt (sonst „Etikett: …“), form, zutaten mehrzeilig als „Zutat, Menge“ (Kopfzeile ohne Komma; Dezimalpunkt statt Komma; keine < > &; nicht deklarierte Hilfsstoffe mit „nicht deklariert“), notizen mit Hersteller/MHD/Hinweisen. Unleserliches nie raten, in hinweise nennen. Den Status setzt die App auf „pausiert“.",
  lebensmittel:"Aufgabe: Lies die Nährwerttabelle und rufe danach EINMAL propose_import mit kind 'lebensmittel' auf. Werte je portion wie gedruckt (meist 100 g). Nicht deklarierte Werte als null, nie als 0. kh_g ohne Ballaststoffe (EU-Konvention), mikronaehrstoffe nur deklarierte Werte als „Stoff: Menge Einheit; …“, quelle_typ beginnt mit „Etikett“. Unleserliches in hinweise nennen.",
  einkaeufe:"Aufgabe: Lies den Kassenbon und rufe danach EINMAL propose_import mit kind 'einkaeufe' auf. Eine Zeile je Lebensmittel-Position: datum, shop, artikel (Klartext), menge, einheit, gesamtpreis der Position. Kein Pfand, keine Taschen, keine Non-Food-Artikel, keine Rabattzeilen. Bei Fotos von Papierbons: Menge aus der Zeile ('x 3') oder dem Gewicht der Folgezeile; Rabattzeilen gehören zum Artikel davor, gesamtpreis nach Rabatt; shop = Laden auf dem Bon. Supplements gehören nicht hierher. Unleserliches in hinweise nennen.",
  trainingsplan:"Aufgabe: Übernimm den angehängten Trainingsplan und rufe danach EINMAL propose_import mit kind 'trainingsplan' und genau einer Zeile {plan:{…}} auf. Halte dich an das Planformat der Beschreibung von get_training; erfinde keine Übungen.",
  hc_blutdruck:"Aufgabe: Lies die Blutdruckliste und rufe danach EINMAL propose_import mit kind 'hc_blutdruck' auf. Eine Zeile je Messung: datum, zeit (HH:MM), sys, dia, puls falls vorhanden. Nichts schätzen, Unleserliches in hinweise nennen.",
  pf_produkte:"Aufgabe: Lies das Etikett eines Kosmetik- oder Pflegeprodukts und rufe danach EINMAL propose_import mit kind 'pf_produkte' auf. Genau eine Zeile je Produkt: name = Produktname, marke, typ (creme, serum, reiniger, sonnenschutz, shampoo, spuelung, zahnpasta, deo, oel, sonstiges), stellen (gesicht, koerper, haare, zaehne, sonstiges; nur wenn aus Produkttyp oder Aufschrift klar), inci = die Inhaltsstoffliste genau in der gedruckten Reihenfolge und Schreibweise (INCI), ein Eintrag je Stoff, ohne Mengen, ohne Übersetzung. Nur ablesen: keine Bewertung, keine Empfehlung, keine Hinweise zu Inhaltsstoffen. Unleserliches nie raten, in hinweise nennen."
};
var IM_COLS = {
  werte:[{k:"markerName", l:"Marker", pick:true}, {k:"wert", l:"Wert", num:true}, {k:"einheit", l:"Einheit"}, {k:"datum", l:"Datum"}],
  sp_items:[{k:"name", l:"Name", text:true}, {k:"kategorie", l:"Art"}, {k:"dosierung", l:"Dosierung", text:true}],
  lebensmittel:[{k:"name", l:"Name", text:true}, {k:"kcal", l:"kcal", num:true}, {k:"protein_g", l:"Protein g", num:true}],
  einkaeufe:[{k:"artikel", l:"Artikel", text:true}, {k:"menge", l:"Menge"}, {k:"gesamtpreis", l:"Preis", num:true}],
  trainingsplan:[],
  hc_blutdruck:[{k:"datum", l:"Datum"}, {k:"zeit", l:"Zeit"}, {k:"sys", l:"Sys", num:true}, {k:"dia", l:"Dia", num:true}],
  pf_produkte:[{k:"name", l:"Name", text:true}, {k:"marke", l:"Marke", text:true}, {k:"typText", l:"Typ"}, {k:"stellenText", l:"Stellen"}, {k:"inciN", l:"Inhaltsstoffe", inci:true}]
};
/** Spaltenköpfe der Pflege-Vorschau übersetzt (Namensraum pfimp.*); die übrigen Arten bleiben unverändert */
function imColsOf(kind){
  var c = clone(IM_COLS[kind] || []);
  if(kind === "pf_produkte"){
    var ks = {name:"name", marke:"marke", typText:"typ", stellenText:"stellen", inciN:"inci"};
    c.forEach(function(x){ var t = imPfT("pfimp.col." + ks[x.k]); if(t && t !== "pfimp.col." + ks[x.k]) x.l = t; });
  }
  return c;
}

/** Zeilen prüfen. -> {ok, kind, rows:[…mit _status], warnungen:[], zaehler} */
async function imValidate(kind, list, ctx){
  ctx = ctx || {};
  if(IM_KINDS.indexOf(kind) < 0) return {ok:false, kind:kind, rows:[], warnungen:["Unbekannte Art: " + kind], zaehler:imCounts([])};
  if(!Array.isArray(list)) list = [];
  var warn = [];
  if(list.length > IM_MAX_ROWS){ list = list.slice(0, IM_MAX_ROWS); warn.push("Mehr als " + IM_MAX_ROWS + " Zeilen – nur die ersten " + IM_MAX_ROWS + " werden geprüft."); }
  var out;
  if(kind === "werte") out = await imWerte(list, ctx);
  else if(kind === "sp_items") out = await imSp(list, ctx);
  else if(kind === "lebensmittel") out = await imLm(list, ctx);
  else if(kind === "einkaeufe") out = await imEk(list, ctx);
  else if(kind === "pf_produkte") out = await imPf(list, ctx);
  else if(kind === "trainingsplan") out = await imPlan(list, ctx);
  else out = await imBp(list, ctx);
  if(out._warn) warn = warn.concat(out._warn);
  out.forEach(function(r){ if(r._warn && r._warn.length) warn = warn.concat(r._warn.map(function(w){ return (r.name || r.markerName || "Zeile " + (r._idx + 1)) + ": " + w; })); });
  var z = imCounts(out);
  return {ok:z.neu > 0 || z.dublette > 0 || z.vorgeschlagen > 0 || z.unklar > 0, kind:kind, rows:out, warnungen:warn, zaehler:z};
}
async function imCommit(kind, validated, meta){
  meta = meta || {};
  var list = Array.isArray(validated) ? validated : (validated && validated.rows) || [];
  var res;
  if(kind === "werte") res = await imCommitWerte(list, meta);
  else if(kind === "sp_items") res = await imCommitSp(list, meta);
  else if(kind === "lebensmittel") res = await imCommitLm(list, meta);
  else if(kind === "einkaeufe") res = await imCommitEk(list, meta);
  else if(kind === "trainingsplan") res = await imCommitPlan(list, meta);
  else if(kind === "hc_blutdruck") res = await imCommitBp(list, meta);
  else if(kind === "pf_produkte") res = await imCommitPf(list, meta);
  else throw new Error("Unbekannte Art: " + kind);
  var out = {geschrieben:res.ids.length, ids:res.ids, uebersprungen:res.skipped};
  if(res.basis) out.basis = res.basis;
  if(res.gemerkt) out.gemerkt = res.gemerkt;
  if(res.ids.length){
    var s = await need(""), t = Date.now(), id = "i" + t.toString(36) + gdRand(3);
    await s.doc("importe/" + id).set({id:id, kind:kind, quelle:imText(meta.quelle, 120), n:res.ids.length, t:t, ids:res.ids.slice(0, 500)});
    out.importId = id;
    BL.emit("import", {kind:kind, n:res.ids.length, ids:res.ids});
  }
  return out;
}
function imInputOk(inp){
  if(!isObj(inp)) throw new Error("Eingabe fehlt");
  if(IM_KINDS.indexOf(inp.kind) < 0) throw new Error("kind muss eines von " + IM_KINDS.join(", ") + " sein");
  if(!Array.isArray(inp.rows) || !inp.rows.length) throw new Error("rows fehlt oder ist leer");
  return inp;
}

BL.importer = {
  kinds: IM_KINDS,
  labels: IM_LABEL,
  columns: function(kind){ return imColsOf(kind); },
  help: imHelp,
  /** Zusatz für den Systemprompt, wenn der Nutzer eine Art gewählt hat (Chips im Coach) */
  prompt: function(kind){ return IM_PROMPTS[kind] || ""; },
  validate: imValidate,
  commit: imCommit,
  markerOptions: async function(){
    var map = await imMarkerMap(true);
    return Object.keys(map).map(function(id){ return {id:id, name:map[id].name, unit:map[id].unit, cat:map[id].cat}; }).sort(function(a, b){ return a.name.localeCompare(b.name, "de"); });
  },
  countText: imCountText,
  /** Vorschlagsvorschau für propose_import: Karte und Textzeilen */
  preview: async function(inp){
    imInputOk(inp);
    var v = await imValidate(inp.kind, inp.rows, {quelle:inp.quelle, datum:inp.datum});
    var warn = v.warnungen.concat((Array.isArray(inp.hinweise) ? inp.hinweise : []).slice(0, 10).map(function(h){ return "Hinweis: " + imText(h, 200); }));
    var lines = v.rows.slice(0, 40).map(function(r){ return imSummaryLine(inp.kind, r); });
    if(v.rows.length > 40) lines.push("… und " + (v.rows.length - 40) + " weitere");
    return {titel:"Import: " + (IM_LABEL[inp.kind] || inp.kind) + " (" + imCountText(v.zaehler) + ")", zeilen:lines, kind:"import",
      import:{kind:inp.kind, quelle:imText(inp.quelle, 120), rows:v.rows.map(function(r){ var c = Object.assign({}, r); delete c._raw; return c; }), warnungen:warn.slice(0, 20), zaehler:v.zaehler, raws:inp.rows.slice(0, IM_MAX_ROWS)}};
  },
  /** Nach „Übernehmen“: erneut prüfen (der Bestand kann sich geändert haben) und schreiben. */
  applyInput: async function(inp){
    imInputOk(inp);
    var v = await imValidate(inp.kind, inp.rows, {quelle:inp.quelle, datum:inp.datum});
    var open = v.rows.filter(function(r){ return r._status === "neu"; }).length;
    if(!open) return {ok:false, geschrieben:0, hinweis:"Nichts zu importieren (" + imCountText(v.zaehler) + ")."};
    var r = await imCommit(inp.kind, v, {quelle:inp.quelle});
    return {ok:true, geschrieben:r.geschrieben, uebersprungen:r.uebersprungen, ids:r.ids.slice(0, 20), importId:r.importId, art:inp.kind, hinweis:"Importiert: " + r.geschrieben + " Einträge (" + imCountText(v.zaehler) + ")."};
  },
  /**
   * Änderung einer Tabellenzelle auf die Rohzeile abbilden. -> neue Rohzeile
   * werte: „wert“ setzt die Einheit auf die Zieleinheit (keine zweite Umrechnung); „marker“ = Marker-ID oder {neu:{name,unit,cat,lo,hi}}
   */
  editRaw: function(kind, raw, validated, field, value){
    var r = Object.assign({}, raw);
    if(kind === "werte"){
      if(field === "wert"){ r.wert = value; if(validated && validated.einheit) r.einheit_original = validated.einheit; }
      else if(field === "einheit"){ r.einheit_original = value; }
      else if(field === "markerName" || field === "marker"){
        if(isObj(value) && value.neu){ r._neu = value.neu; delete r.marker; }
        else { r.marker = value; delete r._neu; }
      }
      else r[field] = value;
    } else if(kind === "lebensmittel" || kind === "einkaeufe" || kind === "sp_items" || kind === "hc_blutdruck" || kind === "pf_produkte"){
      r[field] = value;
    }
    return r;
  },
  /**
   * Haut & Pflege (P4): Inhaltsstoffe eines Pflegeprodukts per Foto lesen. Aufruf aus dem Produkt-Blatt (P2): startPf(root, {foto:{name, mime, base64}}).
   * Ablauf: Premium-Schranke „coach_import“, dann Coach mit Anhang und vorgewählter Art „pf_produkte“ (Senden und Vorschau wie bei den anderen Arten);
   * ohne eigene KI Übergabe an eine Claude-Sitzung (das Foto hängt man dort selbst an). Rückgabe: {ok, mode?, reason?}.
   */
  startPf: imStartPf,
  /** Zeile verwerfen/Dublette trotzdem übernehmen bzw. überschreiben */
  setMode: function(raw, mode){ var r = Object.assign({}, raw); if(mode) r._modus = mode; else delete r._modus; return r; },
  clearCache: function(){ imMarkerCache = null; }
};

/* ---------- Haut & Pflege: Start per Foto, Rückweg nach dem Übernehmen ---------- */
async function imStartPf(root, o){
  o = o || {};
  var P = BL.premium;
  if(P && typeof P.gate === "function" && !P.gate("coach_import", function(){})) return {ok:false, reason:"premium"};
  var foto = isObj(o.foto) ? o.foto : null;
  var go = async function(){
    var bilder = true;
    try{ bilder = !foto || await BL.ai.supports("images"); }catch(e){}
    if(!bilder){ try{ BL.ui.toast(BL.ai.humanError({code:"images_unavailable"}), {kind:"bad"}); }catch(e){} return; }
    if(typeof o.vorCoach === "function"){ try{ o.vorCoach(); }catch(e){} }   /* Entwurf erst jetzt: ein abgebrochener Weg hinterlässt keinen */
    imPfZielSetzen();   /* nach vorCoach: erst jetzt steht der Entwurf; gilt nur für diesen Coach-Lauf */
    BL.nav.go("coach", {importKind:"pf_produkte", attach:foto ? [foto] : []});
  };
  /* go läuft ohne Warten (importOrCoach ruft fn nicht mit await auf): hier abwarten, damit der Aufrufer nach der Rückkehr weiß, ob der Coach geöffnet wurde (vorCoach gelaufen) */
  var pending = null, run = function(){ pending = go(); return pending; };
  var res;
  if(BL.handoff && typeof BL.handoff.importOrCoach === "function") res = await BL.handoff.importOrCoach("pf_produkte", run, root);
  else { run(); res = {ok:true, mode:"key"}; }
  if(pending){ try{ await pending; }catch(e){} }
  return res;
}
/** Zurück in Haut & Pflege: mit Entwurf aus dem Produkt-Blatt öffnet P2 das Blatt selbst; sonst Produkt direkt öffnen */
function imPfOpen(id){
  var draft = null; try{ draft = sessionStorage.getItem("bl.pf.entwurf"); if(draft) sessionStorage.setItem("bl.pf.oeffnen", "1"); }catch(e){}   /* Tippen auf „Öffnen“ ist die Rückfrage: nur dann öffnet das Produkt-Blatt selbst */
  BL.nav.go(draft ? "pflege" : "pflege:produkte");
  if(draft || !id) return;
  var n = 0, iv = setInterval(function(){
    var u = BL.pflegeUi, sh = null;
    if(u && typeof u.openProdukt === "function"){ try{ sh = u.openProdukt(id); }catch(e){} if(sh){ clearInterval(iv); return; } }
    if(++n > 30) clearInterval(iv);
  }, 100);
}
BL.on("view", function(tok){ if(imPfZielNow && String(tok || "").split(":")[0] !== "coach") imPfZielClear(); });
BL.on("import", function(d){
  if(d && d.kind === "pf_produkte") imPfZielClear();
  if(!d || d.kind !== "pf_produkte" || !d.n) return;
  var id = d.ids && d.ids.length === 1 ? d.ids[0] : null;
  try{ BL.ui.toast(imPfT(id ? "pfimp.toast" : "pfimp.toast.mehr", {n:d.n}), {kind:"ok", ms:10000, action:{label:imPfT("pfimp.toast.oeffnen"), onTap:function(){ imPfOpen(id); }}}); }catch(e){}
});
