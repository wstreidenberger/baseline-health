/* ===================================================================
   BL.nutri – Kern Ernährung: Konzepte, Ernährungsformen, Allergene, Zielwerte, Basis-Lebensmittel, Ernährungsprofil (Paket P2, docs/ONBOARDING-PLAN.md C, E, B.4)
   Die App bildet die vom Nutzer gewählte Leitlinie ab. Sie empfiehlt keine Ernährungsweise und bewertet die Wahl nicht.
   Reine Funktionen (concepts, rules, targets, allergenGuess, checkFood, search, match) laufen ohne DOM und ohne Datenbank; nur adopt, profil.* und
   die Ladehelfer (weightKg, trainingstage) sprechen BL.store an. Läuft ohne BL.data.foodsBase (Datei src/data/foods-base.js aus P3) fehlerfrei und liefert dann leer.

   Schnittstelle
     VERSION, FORMS, KONZEPTE (Schlüssel in Reihenfolge von Plan C), ALLERGENE (EU-14), UNVERTRAEGLICHKEITEN, AKTIVITAET, ZIELE, LAEDEN, TAG_DEFAULTS
     concepts({form?, alter?, alle?})      -> [{key, name, kern, ev, vereinbar:"ja"|"eingeschraenkt"|"nein"|null, restriktiv, nurJugend}]
                                              Texte über BL.t (nq.k.<key>, .kern, .ev). optimiX fehlt, wenn alter eine Zahl >= 18 ist (alter leer = sichtbar); alle:true zeigt alles.
     compat(konzept, form)                 -> "ja"|"eingeschraenkt"|"nein" (flexitarisch zählt wie omnivor)
     conflicts(form, konzepte)             -> [{a, b?, art:"konzept"|"form"}]  neutrale Hinweise auf Widersprüche
     rules(form, konzepte?)                -> {form, konzepte, ausschluss_tags, nur_mit_tags, ausschluss_gruppen:[{gruppe, konzept}], hervor, nicht_abgedeckt, grenzen, bevorzugt_fett, fenster, hinweise, widersprueche}
                                              bei mehreren Konzepten gilt je Regel die restriktivere (Vereinigung der Ausschlüsse, kleinere Obergrenze, größere Untergrenze)
     allergenGuess(name)                   -> [Schlüssel] (Namensheuristik, Treffer sind immer „vermutet“)
     tagGuess(name)                        -> ["fleisch"|"fisch"|"tierisch"] (Namensheuristik)
     checkFood(food, ernaehrungsprofil?)   -> {ok, name, sicher:[allergen], vermutet:[allergen], form:{ok, verstoss:[tag], vermutet}, konzepte:[{konzept, gruppe}], abneigung, warnungen:[{typ, …}]}
     targets(profilKonfig, ernaehrungsprofil, gewichtKg, opts?) -> {kcal, protein_g, ballaststoffe_g, ges_fett_g, kh_g?, salz_g, formel, grundumsatz, pal, erhalt, eingaben, schranken:[{id,…}], hinweise:[id], ausgeblendet:[feld]}
                                              opts: {trainingstage, heute:"JJJJ-MM-TT"}; profilKonfig darf BL.config.get() oder dessen .profile sein
     foods() / byId(id) / search(q, {eigene?, limit?}) / match(name, {schwelle?}) / portionInfo(food) / adopt(id)
     toTagZiele(ziele) / tagHasOwnTargets(tag)   Brücke zu beispieltag/standard (ziel_kcal, ziel_protein, ziel_ballaststoffe, ziel_ges_fett)
     profil.normalize(doc) / profil.load() / profil.save(doc, {ziele?:false}) / profil.compute(doc)   config/ernaehrungsprofil (Plan E.5); save sendet das Ereignis "ernaehrungsprofil"
     coachProfil(doc)                      -> Kurzform für get_nutrition
   =================================================================== */
BL.nutri = (function(){
  "use strict";
  var VERSION = 1;

  /* ---------- kleine Helfer (eigener Bereich, damit nichts mit den anderen core-Dateien kollidiert) ---------- */
  function isObj(x){ return x !== null && typeof x === "object" && !Array.isArray(x); }
  function arr(x){ return Array.isArray(x) ? x : []; }
  function nn(x){ return typeof x === "number" && isFinite(x) ? x : null; }
  function str(x, max){ return String(x == null ? "" : x).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, max || 200); }
  function uniq(a){ return a.filter(function(x, i){ return a.indexOf(x) === i; }); }
  function has(a, x){ return arr(a).indexOf(x) >= 0; }
  function clone(o){ return JSON.parse(JSON.stringify(o)); }
  function T(key, params, de){
    var s = key;
    try{ if(BL.t) s = BL.t(key, params); }catch(e){}
    if(s && s !== key) return s;
    s = String(de == null ? key : de);
    if(params) Object.keys(params).forEach(function(k){ s = s.split("{" + k + "}").join(String(params[k])); });
    return s;
  }
  function fold(s){
    s = String(s == null ? "" : s).toLowerCase().replace(/ß/g, "ss").replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue");
    try{ s = s.normalize("NFD").replace(/[̀-ͯ]/g, ""); }catch(e){}
    return s.replace(/[^a-z0-9]+/g, " ").trim();
  }
  function isoDate(d){ var p = function(n){ return (n < 10 ? "0" : "") + n; }; return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()); }
  function ageOf(iso, heute){
    if(typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
    var n = /^\d{4}-\d{2}-\d{2}$/.test(heute || "") ? new Date(heute + "T12:00:00") : new Date();
    var y = +iso.slice(0, 4), m = +iso.slice(5, 7), d = +iso.slice(8, 10), a = n.getFullYear() - y;
    if(n.getMonth() + 1 < m || (n.getMonth() + 1 === m && n.getDate() < d)) a--;
    return a >= 0 && a < 130 ? a : null;
  }

  /* ---------- Schlüssellisten ---------- */
  var FORMS = ["omnivor", "flexitarisch", "pescetarisch", "vegetarisch", "vegan", "carnivor"];
  var ALLERGENE = ["gluten", "krebstiere", "eier", "fisch", "erdnuesse", "soja", "milch", "schalenfruechte", "sellerie", "senf", "sesam", "sulfite", "lupinen", "weichtiere"];
  var UNVERTRAEGLICHKEITEN = ["laktose", "fruktose_hoch", "histamin_hoch", "zoeliakie"];
  var ZIELE = ["halten", "abnehmen", "aufbauen"];
  var AKTIVITAET = ["sitzend", "leicht", "aktiv", "sehr"];
  var KOCHT = ["ja", "manchmal", "nein"];
  var LAEDEN = ["rewe", "lidl", "aldi", "edeka", "bio", "wochenmarkt", "online", "sonstiges"];
  var PAL = {sitzend: 1.4, leicht: 1.55, aktiv: 1.7, sehr: 1.9};
  var TAG_DEFAULTS = {ziel_kcal: 1840, ziel_protein: 150, ziel_ballaststoffe: 30, ziel_ges_fett: 20};   /* wie TAG_DEFAULTS in modules/er/script.js */

  /* ---------- Konzepte (Plan C) ----------
     v: Vereinbarkeit mit vegan, vegetarisch, pescetarisch, omnivor, carnivor (j = ja, e = eingeschränkt, n = nein); flexitarisch zählt wie omnivor.
     r: prüfbare Grenzen (…_max Obergrenze, …_min Untergrenze), g: Lebensmittelgruppen-Ausschluss, t: Tag-Ausschluss, nur: nur Lebensmittel mit einem dieser Tags,
     hv: im Check hervorheben, nc: im Konzept nicht abgedeckt, f: Essensfenster, h: Hinweisschlüssel */
  var CONCEPTS = [
    {key: "dge", v: "jjjjn"},
    {key: "phd", v: "jjjjn", r: {rotes_fleisch_g_woche_max: 100, zucker_g_tag_max: 31, huelsenfruechte_g_tag_min: 75}},
    {key: "mediterran", v: "jjjjn", r: {fisch_pro_woche_min: 2, rotes_fleisch_pro_woche_max: 1}, fett: ["olivenoel", "nuesse"]},
    {key: "mind", v: "jjjjn", r: {blattgemuese_pro_woche_min: 6, beeren_pro_woche_min: 2, butter_el_tag_max: 1, kaese_pro_woche_max: 1, suesses_pro_woche_max: 5}},
    {key: "dash", v: "jjjjn"},
    {key: "blueprint", v: "jjeen", f: {letzte_mahlzeit_vor_schlaf_h: [6, 8]}},
    {key: "optimix", v: "jjjjn", h: ["optimix"], jugend: true},
    {key: "basisch", v: "jjjjn", r: {gemuese_obst_anteil_min: 0.5}, h: ["basisch_evidenz"]},
    {key: "paleo", v: "nnjje", g: ["getreide", "huelsenfruechte", "milchprodukt", "zucker"], hv: ["Calcium", "Ballaststoffe"], h: ["restriktiv"], restriktiv: true},
    {key: "lowcarb", v: "jjjjj"},
    {key: "keto", v: "eejjj", r: {fett_pct_min: 60}, hv: ["Ballaststoffe"], h: ["restriktiv"], restriktiv: true},
    {key: "carnivore", v: "nnnnj", nur: ["tierisch", "fleisch", "fisch"], nc: ["Ballaststoffe", "Vitamin C", "Folat"], h: ["restriktiv"], restriktiv: true},
    {key: "if168", v: "jjjjj", f: {fenster_h: 8}},
    {key: "if1410", v: "jjjjj", f: {fenster_h: 10}},
    {key: "tre_early", v: "jjjjj", f: {ende_max: "17:00"}},
    {key: "highprotein", v: "jjjjj"},
    {key: "wfpb", v: "jjnnn", t: ["tierisch", "fleisch", "fisch", "verarbeitet"], hv: ["Vitamin B12", "Ballaststoffe"]},
    {key: "okinawa", v: "jjjjn", r: {gemuese_soja_gewichtung: 1}},
    {key: "nordic", v: "jjjjn", r: {vollkorn_portionen_min: 3, fisch_pro_woche_min: 2}, fett: ["rapsoel"]}
  ];
  var KONZEPTE = CONCEPTS.map(function(c){ return c.key; });
  var CBY = {}; CONCEPTS.forEach(function(c){ CBY[c.key] = c; });
  var FORM_COL = {vegan: 0, vegetarisch: 1, pescetarisch: 2, flexitarisch: 3, omnivor: 3, carnivor: 4};
  /* Paare, die sich inhaltlich widersprechen (neutraler Hinweis, kein Fehler) */
  var CONFLICTS = [["keto", "phd"], ["keto", "wfpb"], ["keto", "okinawa"], ["paleo", "wfpb"], ["paleo", "phd"], ["if168", "if1410"]];
  var CARNI_OK = {if168: 1, if1410: 1, tre_early: 1, highprotein: 1, keto: 1, lowcarb: 1, paleo: 1, carnivore: 1};

  function compat(konzept, form){
    var c = CBY[konzept]; if(!c) return null;
    var col = FORM_COL[form]; if(col === undefined) col = 3;
    var ch = c.v.charAt(col);
    return ch === "j" ? "ja" : ch === "e" ? "eingeschraenkt" : "nein";
  }
  function concepts(o){
    o = o || {};
    var alter = nn(o.alter), out = [];
    CONCEPTS.forEach(function(c){
      if(c.jugend && !o.alle && alter !== null && alter >= 18) return;
      out.push({key: c.key, name: T("nq.k." + c.key, null, c.key), kern: T("nq.k." + c.key + ".kern", null, ""), ev: T("nq.k." + c.key + ".ev", null, ""),
        vereinbar: o.form ? compat(c.key, o.form) : null, restriktiv: !!c.restriktiv, nurJugend: !!c.jugend});
    });
    return out;
  }
  function conflicts(form, konzepte){
    var ks = uniq(arr(konzepte).filter(function(k){ return !!CBY[k]; })), out = [];
    ks.forEach(function(k){ if(form && compat(k, form) === "nein") out.push({a: k, b: form, art: "form"}); });
    CONFLICTS.forEach(function(p){ if(has(ks, p[0]) && has(ks, p[1])) out.push({a: p[0], b: p[1], art: "konzept"}); });
    if(has(ks, "carnivore")) ks.forEach(function(k){ if(!CARNI_OK[k] && !out.some(function(x){ return x.a === "carnivore" && x.b === k; })) out.push({a: "carnivore", b: k, art: "konzept"}); });
    return out;
  }

  /* ---------- Ernährungsformen und Ausschlüsse (Plan E.2) ---------- */
  var FORM_RULES = {
    omnivor: {ausschluss: [], hervor: [], hinweise: []},
    flexitarisch: {ausschluss: [], hervor: [], hinweise: ["fleisch_max_2x_woche"]},
    pescetarisch: {ausschluss: ["fleisch"], hervor: [], hinweise: []},
    vegetarisch: {ausschluss: ["fleisch", "fisch"], hervor: ["Eisen", "Zink", "Vitamin B12"], hinweise: []},
    vegan: {ausschluss: ["fleisch", "fisch", "tierisch"], hervor: ["Vitamin B12", "Jod", "Eisen", "Calcium", "Zink", "EPA+DHA"], hinweise: []},
    carnivor: {ausschluss: [], nur: ["tierisch", "fleisch", "fisch"], hervor: [], nc: ["Ballaststoffe", "Vitamin C", "Folat"], hinweise: []}
  };
  function rules(form, konzepte){
    var fr = FORM_RULES[form] || FORM_RULES.omnivor, ks = uniq(arr(konzepte).filter(function(k){ return !!CBY[k]; }));
    var out = {form: FORM_RULES[form] ? form : "omnivor", konzepte: ks, ausschluss_tags: fr.ausschluss.slice(), nur_mit_tags: fr.nur ? fr.nur.slice() : null,
      ausschluss_gruppen: [], hervor: fr.hervor.slice(), nicht_abgedeckt: (fr.nc || []).slice(), grenzen: {}, bevorzugt_fett: [], fenster: {}, hinweise: fr.hinweise.slice(), widersprueche: conflicts(form, ks)};
    var noFish = has(out.ausschluss_tags, "fisch");
    ks.forEach(function(k){
      var c = CBY[k];
      arr(c.t).forEach(function(t){ if(!has(out.ausschluss_tags, t)) out.ausschluss_tags.push(t); });
      if(c.nur) out.nur_mit_tags = uniq((out.nur_mit_tags || []).concat(c.nur));
      arr(c.g).forEach(function(g){ out.ausschluss_gruppen.push({gruppe: g, konzept: k}); });
      arr(c.hv).forEach(function(x){ if(!has(out.hervor, x)) out.hervor.push(x); });
      arr(c.nc).forEach(function(x){ if(!has(out.nicht_abgedeckt, x)) out.nicht_abgedeckt.push(x); });
      arr(c.h).forEach(function(x){ if(!has(out.hinweise, x)) out.hinweise.push(x); });
      arr(c.fett).forEach(function(x){ if(!has(out.bevorzugt_fett, x)) out.bevorzugt_fett.push(x); });
      Object.keys(c.r || {}).forEach(function(r){
        if(r === "fisch_pro_woche_min" && noFish) return;
        var cur = out.grenzen[r], v = c.r[r];
        if(cur === undefined) out.grenzen[r] = v;
        else out.grenzen[r] = /_max$/.test(r) ? Math.min(cur, v) : Math.max(cur, v);
      });
      Object.keys(c.f || {}).forEach(function(f){
        var cur = out.fenster[f], v = c.f[f];
        if(cur === undefined) out.fenster[f] = v;
        else if(f === "fenster_h") out.fenster[f] = Math.min(cur, v);
        else if(f === "ende_max") out.fenster[f] = cur < v ? cur : v;
        else out.fenster[f] = v;
      });
    });
    if(out.form === "vegan" && has(ks, "highprotein") && !has(out.hinweise, "highprotein_vegan")) out.hinweise.push("highprotein_vegan");
    return out;
  }

  /* ---------- Allergen-Heuristik (Plan E.3) ---------- */
  /* Wörter werden gefaltet (ä->ae, ß->ss). Ab 4 Zeichen zählt ein Treffer als Teilstring (Zusammensetzungen: „Vollkornbrot“), kürzere müssen ein ganzes Wort sein. */
  var DAIRY_STRIP = ["hafermilch", "sojamilch", "mandelmilch", "reismilch", "kokosmilch", "erbsenmilch", "cashewmilch", "haselnussmilch", "dinkelmilch", "haferdrink", "sojadrink", "mandeldrink", "reisdrink",
    "kokosdrink", "erbsendrink", "cashewdrink", "sojajoghurt", "sojajogurt", "kokosjoghurt", "haferjoghurt", "mandeljoghurt", "sojaquark", "sojasahne", "haferkochcreme", "haferbarista",
    "erdnussbutter", "nussbutter", "mandelbutter", "cashewbutter", "haselnussbutter", "kakaobutter", "sheabutter", "butterbohne", "butternut", "kokoscreme", "kokosrahm", "kokosmus"].map(function(x){ return fold(x); });
  var GLUTEN_STRIP = ["buchweizen", "reismehl", "maismehl", "kichererbsenmehl", "kartoffelmehl", "mandelmehl", "kokosmehl", "lupinenmehl"].map(function(x){ return fold(x); });
  var NUT_STRIP = ["muskatnuss", "kokosnuss", "erdnuss", "erdnuesse"].map(function(x){ return fold(x); });
  var STRIP_OF = {milch: DAIRY_STRIP, laktose: DAIRY_STRIP, gluten: GLUTEN_STRIP, schalenfruechte: NUT_STRIP};
  var WORDS = {
    milch: ["milch", "kaese", "joghurt", "jogurt", "yoghurt", "skyr", "quark", "butter", "sahne", "molke", "kasein", "casein", "rahm", "schmand", "mozzarella", "parmesan", "gouda", "emmentaler",
      "cheddar", "feta", "ricotta", "mascarpone", "frischkaese", "kefir", "buttermilch", "schlagobers", "creme fraiche", "camembert", "brie", "gorgonzola", "halloumi", "pecorino", "butterschmalz", "ghee"],
    gluten: ["weizen", "roggen", "gerste", "dinkel", "hafer", "kamut", "gruenkern", "brot", "broetchen", "semmel", "toast", "pasta", "nudel", "spaghetti", "penne", "fusilli", "couscous", "bulgur", "seitan",
      "mehl", "griess", "muesli", "cracker", "zwieback", "pizza", "gnocchi", "paniert", "panade", "graupen", "malz", "bier", "brezel", "knaecke", "croissant", "toastbrot", "wrap"],
    eier: ["ei", "eier", "eigelb", "eiklar", "ruehrei", "spiegelei", "omelett", "omelette", "mayonnaise", "mayo", "eiernudel", "eierlikoer", "aioli"],
    fisch: ["fisch", "lachs", "thunfisch", "forelle", "hering", "makrele", "sardine", "sardelle", "anchovis", "kabeljau", "dorsch", "seelachs", "pangasius", "zander", "karpfen", "aal", "scholle",
      "seezunge", "barsch", "heilbutt", "tilapia", "surimi", "worcester", "fischsauce", "kaviar", "rogen"],
    krebstiere: ["garnele", "shrimp", "krabbe", "hummer", "languste", "scampi", "krebs", "flusskrebs", "crevette", "langostino", "crab"],
    weichtiere: ["muschel", "auster", "tintenfisch", "calamari", "kalmar", "oktopus", "krake", "weinbergschnecke", "escargot", "sepia", "abalone"],
    erdnuesse: ["erdnuss", "erdnuesse", "peanut", "erdnussbutter", "erdnussoel"],
    soja: ["soja", "tofu", "tempeh", "edamame", "miso", "tamari", "natto", "shoyu", "sojasauce"],
    schalenfruechte: ["mandel", "haselnuss", "haselnuesse", "walnuss", "walnuesse", "cashew", "pistazie", "pekannuss", "pecan", "macadamia", "paranuss", "nuss", "nuesse", "nougat", "marzipan", "nutella"],
    sellerie: ["sellerie", "staudensellerie", "knollensellerie", "selleriesalz"],
    senf: ["senf", "mostrich"],
    sesam: ["sesam", "tahini", "tahin", "halva", "halwa", "gomasio", "hummus"],
    sulfite: ["rotwein", "weisswein", "sekt", "rosinen", "trockenfruechte", "trockenobst", "balsamico", "weinessig", "sulfit", "schwefel"],
    lupinen: ["lupine", "lupinen", "lupinenmehl"],
    laktose: ["milch", "joghurt", "jogurt", "quark", "sahne", "rahm", "schmand", "frischkaese", "mascarpone", "ricotta", "kefir", "molke", "pudding", "milcheis", "eiscreme", "buttermilch",
      "schlagobers", "creme fraiche", "kondensmilch", "milchreis", "milchschokolade", "vollmilch", "skyr", "kaesekuchen"],
    fruktose_hoch: ["apfel", "birne", "mango", "traube", "kirsche", "pflaume", "zwetschge", "wassermelone", "honig", "agave", "dattel", "feige", "trockenfruechte", "trockenobst", "rosinen", "fruchtsaft",
      "apfelsaft", "sirup", "ketchup"],
    histamin_hoch: ["parmesan", "gouda", "emmentaler", "cheddar", "camembert", "brie", "blauschimmel", "gorgonzola", "salami", "rohschinken", "schinken", "geraeuchert", "thunfisch", "makrele", "sardine",
      "hering", "sauerkraut", "tomate", "spinat", "aubergine", "avocado", "rotwein", "bier", "sekt", "essig", "sojasauce", "hefeextrakt", "fischkonserve", "dosenfisch"]
  };
  var WORDS_F = {};
  Object.keys(WORDS).forEach(function(k){ WORDS_F[k] = WORDS[k].map(fold); });
  var FREE_RE = /laktose ?frei|ohne laktose|glutenfrei|gluten ?frei|ohne gluten|eifrei/;

  function strip(f, list){
    arr(list).forEach(function(p){ if(f.indexOf(p) >= 0) f = f.split(p).join(" "); });
    return f;
  }
  function matchWord(f, tokens, w){ return w.length >= 4 ? f.indexOf(w) >= 0 : tokens.indexOf(w) >= 0; }
  /* Für Tags (Fleisch, Fisch): kurze Wörter nur am Anfang oder Ende eines Wortes („Entenbrust“, „Rinderhack“, nicht „Linsenteig“) */
  function matchAffix(f, tokens, w){
    if(w.length >= 6) return f.indexOf(w) >= 0;
    return tokens.some(function(t){ return t === w || t.indexOf(w) === 0 || (t.length > w.length && t.slice(-w.length) === w); });
  }
  function allergenGuess(name){
    var f0 = fold(name); if(!f0) return [];
    var vegan = /(^| )vegan/.test(f0) || /pflanzlich/.test(f0), out = [];
    Object.keys(WORDS_F).forEach(function(k){
      if(vegan && (k === "milch" || k === "eier" || k === "laktose")) return;
      var f = strip(f0, STRIP_OF[k]), tokens = f.split(" ");
      var m = WORDS_F[k].some(function(w){ return matchWord(f, tokens, w); });
      if(!m) return;
      if(k === "laktose" && FREE_RE.test(f0)) return;
      if(k === "gluten" && /glutenfrei|gluten frei|ohne gluten/.test(f0)) return;
      out.push(k);
    });
    return out;
  }
  var TAG_WORDS = {
    fleisch: ["fleisch", "rind", "schwein", "huhn", "haehnchen", "pute", "truthahn", "lamm", "kalb", "wurst", "schinken", "speck", "salami", "hack", "steak", "schnitzel", "leberwurst", "ente", "gans",
      "bratwurst", "bacon", "burger", "gyros", "kebab", "filet", "keule", "hirsch", "wildschwein", "huehn"].map(fold),
    fisch: ["fisch", "lachs", "thunfisch", "forelle", "hering", "makrele", "sardine", "sardelle", "anchovis", "kabeljau", "dorsch", "seelachs", "pangasius", "zander", "karpfen", "scholle", "seezunge", "barsch",
      "heilbutt", "tilapia", "surimi", "garnele", "shrimp", "krabbe", "hummer", "scampi", "muschel", "auster", "tintenfisch", "calamari", "kaviar"].map(fold)
  };
  function tagGuess(name){
    var f0 = fold(name); if(!f0) return [];
    var f = strip(f0, DAIRY_STRIP), tokens = f.split(" "), out = [];
    var meatless = /(^| )(vegan|vegetarisch|veggie|pflanzlich|tofu|seitan|tempeh|soja)/.test(f0);
    if(!meatless){
      ["fleisch", "fisch"].forEach(function(k){ if(TAG_WORDS[k].some(function(w){ return matchAffix(f, tokens, w); })) out.push(k); });
    }
    var animal = out.length > 0;
    if(!animal && !/(^| )vegan/.test(f0) && !/pflanzlich/.test(f0)){
      var g = allergenGuess(name);
      if(has(g, "milch") || has(g, "eier") || /honig|gelatine/.test(f)) animal = true;
    }
    if(animal) out.push("tierisch");
    return out;
  }
  var GROUP_WORDS = {
    huelsenfruechte: ["linse", "kichererbse", "bohne", "erbse", "soja", "tofu", "tempeh", "lupine", "erdnuss", "erdnuesse", "edamame", "hummus", "sojabohne"].map(fold),
    zucker: ["zucker", "bonbon", "gummibaer", "schokolade", "sirup", "kuchen", "keks", "limonade", "cola"].map(fold)
  };
  function groupsOf(food){
    var out = [], name = typeof food === "string" ? food : str(food.de || food.name, 120), kat = isObj(food) ? food.kat || food.kategorie || "" : "";
    var f = strip(fold(name), DAIRY_STRIP), tokens = f.split(" ");
    if(kat === "Getreide") out.push("getreide");
    if(kat === "Milchprodukt" || (isObj(food) && has(food.alg || food.allergene, "milch"))) out.push("milchprodukt");
    else if(has(allergenGuess(name), "milch")) out.push("milchprodukt");
    if(GROUP_WORDS.huelsenfruechte.some(function(w){ return matchWord(f, tokens, w); })) out.push("huelsenfruechte");
    if(kat === "Süßes/Snack" || GROUP_WORDS.zucker.some(function(w){ return matchWord(f, tokens, w); })) out.push("zucker");
    return uniq(out);
  }

  /* ---------- Ernährungsprofil: Normalisierung (Plan E.5) ---------- */
  function pick(list, allowed){ return uniq(arr(list).map(function(x){ return String(x); }).filter(function(x){ return has(allowed, x); })); }
  function hm(x){ return typeof x === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(x) ? x : null; }
  function numRange(x, lo, hi){
    var n = typeof x === "string" ? Number(String(x).replace(",", ".")) : x;
    return typeof n === "number" && isFinite(n) && n >= lo && n <= hi ? n : null;
  }
  function normalizeZiele(z){
    if(!isObj(z)) return null;
    var o = {};
    ["kcal", "protein_g", "ballaststoffe_g", "ges_fett_g", "kh_g", "salz_g"].forEach(function(k){
      var v = nn(z[k]);
      if(v !== null && v >= 0 && v < 20000) o[k] = v;
      else if(z[k] === null && k === "ballaststoffe_g") o[k] = null;   /* Carnivore: Ziel ausgeblendet */
    });
    if(typeof z.formel === "string") o.formel = z.formel.slice(0, 40);
    return Object.keys(o).length ? o : null;
  }
  function normalize(d){
    d = isObj(d) ? d : {};
    var form = has(FORMS, d.form) ? d.form : "omnivor";
    var ks = pick(d.konzepte, KONZEPTE); if(!ks.length) ks = ["dge"];
    var neg = [], seen = {};
    arr(d.abneigungen).forEach(function(a){
      var o = typeof a === "string" ? {name: a} : (isObj(a) ? a : null); if(!o) return;
      var nm = str(o.name, 60); if(!nm) return;
      var k = fold(nm); if(seen[k] || neg.length >= 60) return; seen[k] = 1;
      var e = {name: nm}; if(typeof o.id === "string" && /^[\w.\-]{1,80}$/.test(o.id)) e.id = o.id;
      neg.push(e);
    });
    var win = Array.isArray(d.essensfenster) && d.essensfenster.length === 2 && hm(d.essensfenster[0]) && hm(d.essensfenster[1]) ? [d.essensfenster[0], d.essensfenster[1]] : null;
    var out = {v: 1, t: typeof d.t === "string" && d.t ? d.t : new Date().toISOString(), form: form, konzepte: ks, allergene: pick(d.allergene, ALLERGENE), unvertraeglichkeiten: pick(d.unvertraeglichkeiten, UNVERTRAEGLICHKEITEN),
      abneigungen: neg, mahlzeiten_pro_tag: numRange(d.mahlzeiten_pro_tag, 1, 8), essensfenster: win, kocht: has(KOCHT, d.kocht) ? d.kocht : null, laeden: pick(d.laeden, LAEDEN),
      budget_monat: numRange(d.budget_monat, 0, 10000), ziel: has(ZIELE, d.ziel) ? d.ziel : "halten", aktivitaet: has(AKTIVITAET, d.aktivitaet) ? d.aktivitaet : null,
      ziele: normalizeZiele(d.ziele), uebernommen_in_beispieltag: d.uebernommen_in_beispieltag === true};
    if(out.mahlzeiten_pro_tag !== null) out.mahlzeiten_pro_tag = Math.round(out.mahlzeiten_pro_tag);
    return out;
  }

  /* ---------- Zielwerte (Plan E.4) ---------- */
  function r5(x){ return Math.round(x / 5) * 5; }
  function c5(x){ return Math.ceil(x / 5) * 5; }
  function targets(cfg, ep, gewichtKg, opts){
    opts = opts || {};
    var p = isObj(cfg) && isObj(cfg.profile) ? cfg.profile : (isObj(cfg) ? cfg : {});
    ep = isObj(ep) ? ep : {};
    var ks = uniq(arr(ep.konzepte).filter(function(k){ return !!CBY[k]; })), form = has(FORMS, ep.form) ? ep.form : "omnivor";
    var ziel = has(ZIELE, ep.ziel) ? ep.ziel : "halten";
    var alter = nn(p.alter) !== null ? p.alter : ageOf(p.geburtsdatum, opts.heute), cm = nn(p.groesse_cm), kg = nn(gewichtKg);
    if(kg !== null && (kg < 20 || kg > 400)) kg = null;
    if(cm !== null && (cm < 100 || cm > 250)) cm = null;
    var sex = p.geschlecht === "m" || p.geschlecht === "w" ? p.geschlecht : "";
    var akt = has(AKTIVITAET, ep.aktivitaet) ? ep.aktivitaet : "leicht";
    var tage = nn(opts.trainingstage) !== null ? opts.trainingstage : nn(ep.trainingstage);
    tage = tage === null ? 0 : Math.max(0, Math.min(7, Math.round(tage)));
    var schranken = [], hinweise = [], ausgeblendet = [];
    var hat = function(k){ return has(ks, k); };
    var out = {kcal: null, protein_g: null, ballaststoffe_g: 30, ges_fett_g: null, salz_g: 6, formel: "mifflin+pal", grundumsatz: null, pal: null, erhalt: null, schranken: schranken, hinweise: hinweise, ausgeblendet: ausgeblendet,
      eingaben: {alter: alter, groesse_cm: cm, gewicht_kg: kg, geschlecht: sex || (p.geschlecht === "d" ? "d" : ""), aktivitaet: akt, aktivitaet_angenommen: !has(AKTIVITAET, ep.aktivitaet), ziel: ziel, form: form, konzepte: ks, trainingstage: tage}};

    /* Ballaststoffe, Salz, Kohlenhydrate hängen nicht vom Körpergewicht ab */
    if(hat("wfpb") || hat("phd")) out.ballaststoffe_g = 35;
    if(hat("carnivore") || form === "carnivor"){ out.ballaststoffe_g = null; ausgeblendet.push("ballaststoffe_g"); }   /* Form carnivor: Ballaststoffe „nicht abgedeckt“ (Plan E.2), wie das Konzept */
    if(hat("dash")) out.salz_g = 5;
    if(hat("keto")) out.kh_g = 50; else if(hat("lowcarb")) out.kh_g = 130;
    var pct = hat("dash") ? 0.06 : hat("mediterran") ? 0.08 : 0.10;
    if(hat("keto") || hat("carnivore") || hat("paleo")) hinweise.push("restriktiv");
    if(hat("optimix") && alter !== null && alter >= 18) hinweise.push("optimix_erwachsene");
    if(hat("basisch")) hinweise.push("basisch_evidenz");
    /* „Standard (DGE)“ ist kein gewähltes Konzept, nur die Rückfallebene (normalize setzt ["dge"] bei leerer Wahl): allein löst es keinen Widerspruch zur Form aus (z. B. carnivor) */
    if(conflicts(form, ks.length === 1 && ks[0] === "dge" ? [] : ks).length) hinweise.push("widerspruch");

    if(kg === null){
      /* ohne Gewicht bleiben die Ziele des Beispieltags */
      hinweise.push("profil_unvollstaendig");
      out.kcal = TAG_DEFAULTS.ziel_kcal; out.protein_g = TAG_DEFAULTS.ziel_protein; out.ges_fett_g = Math.round(out.kcal * pct / 9);
      out.formel = "standard";
      return out;
    }
    /* Protein: je kg nach Ziel, High Protein 2,0, vegan +10 %, Obergrenze 2,2 g/kg, auf 5 g gerundet */
    var f = ziel === "abnehmen" ? 2.0 : ziel === "aufbauen" ? 1.8 : 1.6;
    if(hat("highprotein")) f = Math.max(f, 2.0);
    var prot = f * kg;
    if(form === "vegan") prot *= 1.1;
    if(prot > 2.2 * kg){ prot = 2.2 * kg; schranken.push({id: "protein_max_2_2", wert: Math.round(2.2 * kg)}); }
    out.protein_g = r5(prot);

    if(alter === null || cm === null){
      hinweise.push("profil_unvollstaendig");
      out.ges_fett_g = Math.round(TAG_DEFAULTS.ziel_kcal * pct / 9);
      out.formel = "protein_aus_gewicht";
      return out;
    }
    var bmr = Math.round(10 * kg + 6.25 * cm - 5 * alter + (sex === "m" ? 5 : sex === "w" ? -161 : -78));
    var pal = (PAL[akt] || PAL.leicht) + Math.min(0.3, 0.05 * tage);
    pal = Math.round(pal * 100) / 100;
    var erhalt = Math.round(bmr * pal);
    var bmi = kg / Math.pow(cm / 100, 2), unter = bmi < 18.5;
    var kcal = erhalt, faktor = (hat("blueprint") || hat("okinawa")) && ziel !== "aufbauen";
    if(faktor) kcal = ziel === "abnehmen" ? Math.min(erhalt * 0.9, erhalt - 400) : erhalt * 0.9;   /* Konzept ersetzt das Ziel-Delta; 2.41.3: beim Abnehmen nie ein kleineres Defizit als ohne Konzept */
    else if(ziel === "abnehmen") kcal = erhalt - 400;
    else if(ziel === "aufbauen") kcal = erhalt + 250;
    if((hat("blueprint") || hat("okinawa")) && ziel === "aufbauen") hinweise.push("kcal_faktor_ignoriert");
    if(unter && kcal < erhalt){ kcal = erhalt; schranken.push({id: "bmi_unter_18_5", wert: Math.round(bmi * 10) / 10}); }
    if(kcal < erhalt - 500){ kcal = erhalt - 500; schranken.push({id: "max_defizit_500", wert: erhalt - 500}); }
    var floorBmr = Math.ceil(1.2 * bmr), floorAbs = sex === "w" ? 1200 : 1400, floor = Math.max(floorBmr, floorAbs), res = r5(kcal);
    if(res < floor){ res = c5(floor); schranken.push({id: floorBmr >= floorAbs ? "min_grundumsatz_1_2" : "min_absolut", wert: floor}); }
    out.kcal = res; out.grundumsatz = bmr; out.pal = pal; out.erhalt = erhalt;
    out.ges_fett_g = Math.round(res * pct / 9);
    return out;
  }

  /* ---------- Basis-Lebensmittel (BL.data.foodsBase aus src/data/foods-base.js, Plan B) ---------- */
  var NUM_COLS = ["kcal", "protein_g", "fett_g", "ges_fett_g", "kh_g", "zucker_g", "ballaststoffe_g", "salz_g", "vitd_ug", "jod_ug", "zink_mg", "vite_mg", "eisen_mg", "mg_mg", "ca_mg", "k_mg", "se_ug",
    "folat_ug", "vita_ug", "b2_mg", "b12_ug", "vitc_mg", "vitk_ug", "epa_dha_mg"];
  var MACRO = ["kcal", "protein_g", "fett_g", "ges_fett_g", "kh_g", "zucker_g", "ballaststoffe_g", "salz_g"];
  /* Mikronährstoffe wie in der NUTR-Tabelle von modules/er/script.js: [Feld, Name im Text, Einheit] */
  var MIKRO = [["vitd_ug", "Vitamin D", "µg"], ["jod_ug", "Jod", "µg"], ["zink_mg", "Zink", "mg"], ["vite_mg", "Vitamin E", "mg"], ["eisen_mg", "Eisen", "mg"], ["mg_mg", "Magnesium", "mg"],
    ["ca_mg", "Calcium", "mg"], ["k_mg", "Kalium", "mg"], ["se_ug", "Selen", "µg"], ["folat_ug", "Folat", "µg"], ["vita_ug", "Vitamin A", "µg"], ["b2_mg", "Vitamin B2", "mg"],
    ["b12_ug", "Vitamin B12", "µg"], ["vitc_mg", "Vitamin C", "mg"], ["vitk_ug", "Vitamin K", "µg"], ["epa_dha_mg", "EPA+DHA", "mg"]];
  var baseCache = {src: null, list: [], byId: {}, idx: []};
  function listish(x){
    if(Array.isArray(x)) return x.map(String).filter(Boolean);
    if(typeof x === "string") return x.split(/[,;|\s]+/).filter(Boolean);
    return [];
  }
  function srcOf(x){
    if(Array.isArray(x)) return {db: String(x[0] || ""), id: String(x[1] || "")};
    if(isObj(x)) return {db: String(x.db || ""), id: String(x.id || "")};
    if(typeof x === "string"){
      var i = x.indexOf(":"), db = i > 0 ? x.slice(0, i).toLowerCase() : "";   /* P3: "bls:<Code>" -> {db:"BLS4", id}, "usda:<id>" -> {db:"USDA", id} */
      return {db: db === "bls" ? "BLS4" : db === "usda" ? "USDA" : db.toUpperCase(), id: i > 0 ? x.slice(i + 1) : x};
    }
    return {db: "", id: ""};
  }
  function mkFood(o){
    if(!isObj(o) || typeof o.id !== "string" || !o.id) return null;
    var f = {id: o.id, de: str(o.de || o.name, 120), en: str(o.en, 120), kat: str(o.kat, 40), tags: listish(o.tags), alg: listish(o.alg), portion: str(o.portion, 60) || "100 g", src: srcOf(o.src)};
    NUM_COLS.forEach(function(k){ f[k] = o[k] === undefined || o[k] === null ? null : nn(Number(o[k])); });
    if(o.herk !== undefined) f.herk = o.herk;
    if(typeof o.bn === "string") f.bn = o.bn;
    return f.de ? f : null;
  }
  function base(){
    var fb = (BL.data && BL.data.foodsBase) || BL.foodsBase || null;
    if(baseCache.src === fb && fb) return baseCache;
    var list = [];
    try{
      if(Array.isArray(fb)) list = fb.map(mkFood);
      else if(isObj(fb) && Array.isArray(fb.cols) && Array.isArray(fb.rows)){
        list = fb.rows.map(function(r){ var o = {}; fb.cols.forEach(function(c, i){ o[c] = r[i]; }); return mkFood(o); });
      }
    }catch(e){ list = []; }
    list = list.filter(Boolean);
    var by = {}, idx = [];
    list.forEach(function(f){
      by[f.id] = f;
      var n = fold(f.de);
      idx.push({f: f, n: n, w: n.split(" "), nen: fold(f.en)});
    });
    baseCache = {src: fb, list: list, byId: by, idx: idx};
    return baseCache;
  }
  function foods(){ return base().list.slice(); }
  function byId(id){ return base().byId[id] || null; }
  /** Gramm bzw. Milliliter der Standardportion aus Text wie „1 Stück 60 g“, „1 EL 10 g“, „100 ml“ */
  function portionInfo(food){
    var txt = isObj(food) ? (food.portion || "100 g") : String(food || "100 g");
    var m = /(\d+(?:[.,]\d+)?)\s*(g|ml)\b(?!.*\d+\s*(?:g|ml)\b)/i.exec(txt);
    var g = m ? Number(m[1].replace(",", ".")) : 100;
    return {text: txt, g: g > 0 ? g : 100, faktor: (g > 0 ? g : 100) / 100};
  }
  function lineOf(food, isBase){
    var pi = portionInfo(food), k = isBase ? pi.faktor : 1, r = function(x){ return x === null || x === undefined ? null : Math.round(x * k * 10) / 10; };
    return {kcal: r(nn(food.kcal)), protein_g: r(nn(food.protein_g)), g: isBase ? pi.g : null, portion: pi.text};
  }
  function search(q, o){
    o = o || {};
    var fq = fold(q), limit = o.limit > 0 ? o.limit : 20;
    if(!fq) return [];
    var toks = fq.split(" ");
    function score(n, words){
      if(n === fq) return 100;
      if(n.indexOf(fq) === 0) return 80;
      var pref = toks.every(function(t){ return words.some(function(w){ return w.indexOf(t) === 0; }); });
      if(pref) return 60;
      if(toks.every(function(t){ return n.indexOf(t) >= 0; })) return 30;
      return 0;
    }
    var out = [];
    arr(o.eigene).forEach(function(d){
      if(!isObj(d)) return;
      var n = fold(d.name || d.de), s = score(n, n.split(" "));
      if(s > 0) out.push({quelle: "eigen", id: d.id, name: d.name || d.de, score: s, kat: d.kategorie || d.kat || "", je_portion: lineOf(d, false), food: d, _o: 0});
    });
    base().idx.forEach(function(e){
      var s = score(e.n, e.w); if(!s && e.nen) s = Math.min(score(e.nen, e.nen.split(" ")), 30);
      if(s > 0) out.push({quelle: "basis", id: e.f.id, name: e.f.de, score: s, kat: e.f.kat, je_portion: lineOf(e.f, true), food: e.f, _o: 1});
    });
    out.sort(function(a, b){ return a._o - b._o || b.score - a.score || a.name.length - b.name.length || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0); });
    return out.slice(0, limit).map(function(r){ delete r._o; return r; });
  }
  /* Abgleich eines Artikelnamens (Einkauf) mit der Basis: Token-Jaccard nach Entfernen von Markenwörtern, Packungsgrößen und Zahlen */
  var BRANDS = ["ja", "rewe", "bio", "milbona", "vemondo", "beste wahl", "rewe beste wahl", "rewe bio", "gut guenstig", "k classic", "kclassic", "mibell", "gutbio", "bioprodukt", "freeway", "lidl", "aldi",
    "edeka", "mein veggie tag", "alnatura", "dm bio", "denree", "weihenstephan", "muellermilch", "danone", "ehrmann", "zott", "arla", "bauer", "oatly", "alpro", "rapunzel", "demeter", "regional"];
  var STOP = ["und", "mit", "in", "von", "der", "die", "das", "aus", "im", "am", "mind", "ca", "stueck", "stk", "packung", "pck", "x", "ml", "kg", "g", "l"];
  function tokensOf(name){
    var f = fold(name).replace(/\d+ ?x ?(?=\d)/g, " ").replace(/\b\d+(?:[.,]\d+)? ?(?:g|kg|ml|l|stueck|stk|er)\b/g, " ").replace(/\b\d+\b/g, " ");
    f = " " + f + " ";
    BRANDS.slice().sort(function(a, b){ return b.length - a.length; }).forEach(function(b){
      f = f.split(" " + b + " ").join(" ");
    });
    return uniq(f.split(" ").filter(function(t){ return t && STOP.indexOf(t) < 0; }));
  }
  function jaccard(a, b){
    if(!a.length || !b.length) return 0;
    var inter = a.filter(function(x){ return b.indexOf(x) >= 0; }).length;
    return inter / (a.length + b.length - inter);
  }
  function match(name, o){
    o = o || {};
    var th = o.schwelle > 0 ? o.schwelle : 0.72, q = tokensOf(name);
    if(!q.length) return null;
    var best = null;
    base().idx.forEach(function(e){
      var t = tokensOf(e.f.de), s = jaccard(q, t);
      if(!s && e.nen) s = jaccard(q, tokensOf(e.f.en));
      if(s >= th && (!best || s > best.score || (s === best.score && e.f.de.length < best.food.de.length))) best = {id: e.f.id, score: Math.round(s * 100) / 100, food: e.f};
    });
    return best;
  }

  /* ---------- Umrechnung in das Format von lebensmittel/<id> (Plan B.4) ---------- */
  function fmtNum(x){
    var r = Math.round(x * 100) / 100, s = String(r);
    return s.replace(".", ",");
  }
  function lebensmittelDoc(f){
    var parts = [];
    MIKRO.forEach(function(m){ var v = nn(f[m[0]]); if(v !== null) parts.push(m[1] + ": " + fmtNum(v) + " " + m[2]); });
    var db = f.src && f.src.db === "USDA" ? "Richtwert (USDA)" : "Richtwert (BLS 4.0)";
    var d = {name: f.de, kategorie: f.kat, portion: "100 g"};
    MACRO.forEach(function(k){ d[k] = nn(f[k]); });
    d.mikronaehrstoffe = ""; d.mikro_richtwert = parts.join("; "); d.quelle_typ = db; d.notiz = ""; d.basis_id = f.id; d.allergene = f.alg.slice(); d.tags = f.tags.slice();
    return d;
  }
  /** Legt lebensmittel/<id> an, falls es fehlt. Ein eigenes Lebensmittel mit gleicher basis_id oder gleichem Namen hat Vorrang (kein Duplikat).
      -> {ok, neu, id (Dokument-Id in lebensmittel), vorhanden?:"basis"|"eigen"} | {ok:false, grund} */
  async function adopt(id){
    var f = byId(id);
    if(!f) return {ok: false, grund: base().list.length ? "unbekannt" : "keine_basis"};
    var s = null; try{ s = await BL.store(""); }catch(e){}
    if(!s) return {ok: false, grund: "keine_datenbank"};
    var own = await s.doc("lebensmittel/" + id).get();
    if(own.exists) return {ok: true, neu: false, id: id, vorhanden: "basis"};
    var all = await s.collection("lebensmittel").get(), fn = fold(f.de), hit = null;
    arr(all && all.docs).forEach(function(d){
      if(hit || d.exists === false) return;
      var x = d.data() || {};
      if(x.basis_id === id || fold(x.name) === fn) hit = d.id;
    });
    if(hit) return {ok: true, neu: false, id: hit, vorhanden: "eigen"};
    var doc = lebensmittelDoc(f);
    await s.doc("lebensmittel/" + id).set(doc);
    try{ BL.emit("lebensmittel", {id: id, basis: true}); }catch(e){}
    return {ok: true, neu: true, id: id};
  }

  /* ---------- Bon-Zuordnung: Gedächtnis „Artikel auf dem Bon -> Lebensmittel“ (Paket B1, docs/SCHLAF-BONS-PLAN.md Abschnitt 6) ----------
     config/bon_zuordnung = {v:1, map:{"<shopSlug>|<fold(artikel)>": {ref:"<lebensmittel-id>", n, t}}}, höchstens 500 Einträge (die ältesten t fliegen raus).
     Geschrieben wird nur nach einer bestätigten Übernahme (Importer, Tab Einkäufe), nie beim Vorschlagen. Ereignis "bon:zuordnung" nach jedem Schreiben. */
  var ALIAS_PATH = "config/bon_zuordnung", ALIAS_MAX = 500;
  function aliasShop(shop){ return fold(shop).replace(/ /g, "_") || "x"; }
  function aliasKey(shop, artikel){ return aliasShop(shop) + "|" + fold(artikel); }
  function aliasClean(m){
    var out = {};
    if(!isObj(m)) return out;
    Object.keys(m).forEach(function(k){
      var e = m[k];
      if(isObj(e) && typeof e.ref === "string" && e.ref) out[k] = {ref: e.ref, n: nn(e.n) !== null ? e.n : 1, t: typeof e.t === "string" ? e.t : ""};
    });
    return out;
  }
  /** Reine Suche in einer geladenen Map: genauer Schlüssel, sonst der jüngste Eintrag mit gleichem Artikel-Teil (anderer Laden) -> {ref, key, n, t, shopTreffer} | null */
  function aliasFind(map, shop, artikel){
    map = isObj(map) ? map : {};
    var k = aliasKey(shop, artikel), e = map[k];
    if(e && e.ref) return {ref: e.ref, key: k, n: e.n, t: e.t, shopTreffer: true};
    var part = fold(artikel), best = null;
    if(!part) return null;
    Object.keys(map).forEach(function(key){
      var i = key.indexOf("|");
      if(i < 0 || key.slice(i + 1) !== part || !map[key] || !map[key].ref) return;
      if(!best || String(map[key].t || "") >= String(best.t || "")) best = {ref: map[key].ref, key: key, n: map[key].n, t: map[key].t, shopTreffer: false};
    });
    return best;
  }
  async function aliasAll(){
    var s = await store(); if(!s) return {};
    try{ var d = await s.doc(ALIAS_PATH).get(); return d.exists ? aliasClean((d.data() || {}).map) : {}; }catch(e){ return {}; }
  }
  /** ops: {set:[{shop, artikel, ref}], del:[{shop, artikel}]}; ein Lese-/Schreibvorgang für alle. -> {ok, n} */
  async function aliasApply(ops){
    ops = ops || {};
    var s = await store(); if(!s) return {ok: false, n: 0};
    var map = await aliasAll(), now = new Date().toISOString(), n = 0;
    arr(ops.del).forEach(function(o){ var k = aliasKey(o.shop, o.artikel); if(map[k]){ delete map[k]; n++; } });
    arr(ops.set).forEach(function(o){
      var ref = str(o.ref, 120), a = fold(o.artikel); if(!ref || !a) return;
      var k = aliasKey(o.shop, o.artikel), old = map[k];
      delete map[k];   /* ans Ende der Reihenfolge, damit bei gleichem t der älteste zuerst fliegt */
      map[k] = {ref: ref, n: old && old.ref === ref ? (old.n || 0) + 1 : 1, t: now};
      n++;
    });
    var keys = Object.keys(map);
    if(keys.length > ALIAS_MAX){
      keys.map(function(k, i){ return {k: k, i: i, t: map[k].t || ""}; }).sort(function(a, b){ return a.t < b.t ? -1 : a.t > b.t ? 1 : a.i - b.i; })
        .slice(0, keys.length - ALIAS_MAX).forEach(function(x){ delete map[x.k]; });
    }
    if(!n) return {ok: true, n: 0};
    await s.doc(ALIAS_PATH).set({v: 1, map: map});
    try{ BL.emit("bon:zuordnung", {n: n}); }catch(e){}
    return {ok: true, n: n};
  }
  var alias = {
    PATH: ALIAS_PATH, MAX: ALIAS_MAX,
    key: aliasKey, find: aliasFind, all: aliasAll, apply: aliasApply,
    lookup: async function(shop, artikel){ var h = aliasFind(await aliasAll(), shop, artikel); return h ? {ref: h.ref, n: h.n, t: h.t, shopTreffer: h.shopTreffer} : null; },
    remember: function(shop, artikel, ref){ return aliasApply({set: [{shop: shop, artikel: artikel, ref: ref}]}); },
    forget: function(shop, artikel){ return aliasApply({del: [{shop: shop, artikel: artikel}]}); }
  };
  /** Die besten Treffer (eigene Lebensmittel und Basis) für einen Artikelnamen vom Bon: erst die ganze Bezeichnung, sonst die Wörter ohne Marke und Packungsgröße. -> [{quelle, id, name, score}] */
  function suggest(name, o){
    o = o || {};
    var limit = o.limit > 0 ? o.limit : 3, seen = {}, out = [];
    function add(list){
      list.forEach(function(r){
        var k = r.quelle + "|" + r.id;
        if(seen[k] || !(r.score > 0)) return;
        seen[k] = 1; out.push({quelle: r.quelle, id: r.id, name: r.name, score: r.score});
      });
    }
    add(search(name, {eigene: o.eigene, limit: limit}));
    if(out.length < limit) tokensOf(name).sort(function(a, b){ return b.length - a.length; }).slice(0, 3).forEach(function(t){ if(out.length < limit) add(search(t, {eigene: o.eigene, limit: limit})); });
    return out.slice(0, limit);
  }

  /* ---------- Lebensmittel gegen das Profil prüfen (Plan E.5, F.1) ---------- */
  function relevantAllergens(ep){
    var set = [], zoe = false;
    arr(ep.allergene).forEach(function(k){ if(has(ALLERGENE, k) && !has(set, k)) set.push(k); });
    arr(ep.unvertraeglichkeiten).forEach(function(k){
      k = k === "fruktose" ? "fruktose_hoch" : k === "histamin" ? "histamin_hoch" : k;
      if(k === "zoeliakie"){ zoe = true; if(!has(set, "gluten")) set.push("gluten"); }
      else if(has(UNVERTRAEGLICHKEITEN, k) && !has(set, k)) set.push(k);
    });
    return {keys: set, zoe: zoe};
  }
  function checkFood(food, ep){
    var name = typeof food === "string" ? food : str(food && (food.de || food.name), 120);
    var f = isObj(food) ? food : {};
    ep = isObj(ep) ? ep : {};
    var rel = relevantAllergens(ep), sicher = [], vermutet = [], warn = [];
    var alg = Array.isArray(f.alg) ? f.alg : (Array.isArray(f.allergene) ? f.allergene : null);
    var guess = null;
    if(alg){
      rel.keys.forEach(function(k){ if(has(alg, k)) sicher.push(k); });
      if(rel.zoe && !has(sicher, "gluten")){ guess = allergenGuess(name); if(has(guess, "gluten")) vermutet.push("gluten"); }   /* Zöliakie: auch Spuren, deshalb zusätzlich der Namenscheck */
    } else {
      guess = allergenGuess(name);
      rel.keys.forEach(function(k){ if(has(guess, k)) vermutet.push(k); });
    }
    sicher.forEach(function(k){ warn.push({typ: "allergen", key: k, sicher: true}); });
    vermutet.forEach(function(k){ warn.push({typ: "allergen", key: k, sicher: false}); });
    /* Ernährungsform */
    var r = rules(ep.form, ep.konzepte), tags = Array.isArray(f.tags) ? f.tags : null, tg = tags, geraten = false;
    if(!tg){ tg = tagGuess(name); geraten = true; }
    var verstoss = r.ausschluss_tags.filter(function(t){ return has(tg, t); });
    var formOk = verstoss.length === 0;
    if(r.nur_mit_tags && !r.nur_mit_tags.some(function(t){ return has(tg, t); }) ){ formOk = false; verstoss.push("nur_" + r.nur_mit_tags[0]); }
    if(!formOk) warn.push({typ: "form", form: r.form, verstoss: verstoss, sicher: !geraten});
    /* Konzepte: Lebensmittelgruppen-Ausschluss (kein Fehler, nur Hinweis) */
    var gr = groupsOf(isObj(food) ? food : name), kon = [];
    r.ausschluss_gruppen.forEach(function(g){ if(has(gr, g.gruppe)) kon.push({konzept: g.konzept, gruppe: g.gruppe}); });
    kon.forEach(function(k){ warn.push({typ: "konzept", konzept: k.konzept, gruppe: k.gruppe}); });
    /* Abneigungen */
    var fn = fold(name), id = f.id || f.basis_id || "", ab = arr(ep.abneigungen).some(function(a){
      if(!isObj(a)) a = {name: a};
      if(a.id && (a.id === id || a.id === f.basis_id)) return true;
      var an = fold(a.name); return !!an && !!fn && (an === fn || fn.split(" ").indexOf(an) >= 0 || (an.length >= 5 && fn.indexOf(an) >= 0));
    });
    if(ab) warn.push({typ: "abneigung"});
    return {ok: warn.length === 0, name: name, sicher: sicher, vermutet: vermutet, form: {ok: formOk, verstoss: verstoss, vermutet: geraten && !formOk}, konzepte: kon, abneigung: ab, warnungen: warn};
  }

  /* ---------- Brücke zu beispieltag/standard ---------- */
  function toTagZiele(z){
    z = isObj(z) ? z : {};
    var o = {};
    if(nn(z.kcal) !== null) o.ziel_kcal = z.kcal;
    if(nn(z.protein_g) !== null) o.ziel_protein = z.protein_g;
    if(nn(z.ballaststoffe_g) !== null) o.ziel_ballaststoffe = z.ballaststoffe_g;
    if(nn(z.ges_fett_g) !== null) o.ziel_ges_fett = z.ges_fett_g;
    return o;
  }
  /** Hat der Beispieltag eigene Ziele (mindestens ein Wert weicht von TAG_DEFAULTS ab)? */
  function tagHasOwnTargets(tag){
    if(!isObj(tag)) return false;
    return Object.keys(TAG_DEFAULTS).some(function(k){ var v = nn(tag[k]); return v !== null && v !== TAG_DEFAULTS[k]; });
  }

  /* ---------- Daten aus der Datenbank ---------- */
  async function store(){ try{ return await BL.store(""); }catch(e){ return null; } }
  /** Neuester Gewichtswert (kg) aus hc_tage (Typ Gewicht), null ohne Messung */
  async function weightKg(){
    var s = await store(); if(!s) return null;
    try{
      var snap = await s.collection("hc_tage").where("typ", "==", "Gewicht").get(), best = null;
      arr(snap && snap.docs).forEach(function(d){
        var x = d.data() || {}, f = x.felder && x.felder.Gewicht, v = f && nn(f.avg);
        if(v !== null && x.datum && (!best || String(x.datum) > best.d)) best = {d: String(x.datum), v: v};
      });
      return best ? best.v : null;
    }catch(e){ return null; }
  }
  async function trainingstage(){
    var s = await store(); if(!s) return 0;
    try{ var d = await s.doc("config/trainingsprofil").get(); var t = d.exists ? nn(d.data().tage) : null; return t === null ? 0 : t; }catch(e){ return 0; }
  }
  var PATH = "config/ernaehrungsprofil";
  var profil = {
    normalize: normalize,
    /** -> normalisiertes Profil oder null, wenn keins gespeichert ist */
    load: async function(){
      var s = await store(); if(!s) return null;
      try{ var d = await s.doc(PATH).get(); return d.exists ? normalize(d.data()) : null; }catch(e){ return null; }
    },
    /** Ziele aus Profil, Alltag und Ziel berechnen (liest Gewicht und Trainingstage aus der Datenbank) */
    compute: async function(doc){
      var cfg = null; try{ cfg = BL.config.get(); }catch(e){}
      return targets(cfg, doc, await weightKg(), {trainingstage: await trainingstage()});
    },
    /** Speichert das Profil; ohne doc.ziele werden sie berechnet (o.ziele:false lässt sie weg). Sendet das Ereignis "ernaehrungsprofil". */
    save: async function(doc, o){
      o = o || {};
      var s = await store(); if(!s) throw new Error("Datenbank nicht verfügbar");
      var d = normalize(doc); d.t = new Date().toISOString();
      if(!d.ziele && o.ziele !== false){ var z = await profil.compute(d); d.ziele = normalizeZiele(z); }
      await s.doc(PATH).set(d);
      try{ BL.emit("ernaehrungsprofil", d); }catch(e){}
      return d;
    }
  };
  /** Kurzform des Profils für get_nutrition: ohne Zielgewichte, Abneigungen nur als Namen */
  function coachProfil(doc){
    if(!isObj(doc)) return null;
    var d = normalize(doc);
    return {form: d.form, konzepte: d.konzepte, allergene: d.allergene, unvertraeglichkeiten: d.unvertraeglichkeiten, abneigungen: d.abneigungen.map(function(a){ return a.name; }),
      ziel: d.ziel, essensfenster: d.essensfenster, ziele: d.ziele || undefined, stand: d.t};
  }

  /* ---------- Einstiege (nach dem Start der Hülle; BL.ui wird erst nach dieser Datei geladen) ---------- */
  var formCache = "";
  function formName(f){ return T("nq.form." + f, null, {omnivor: "Omnivor", flexitarisch: "Flexitarisch", pescetarisch: "Pescetarisch", vegetarisch: "Vegetarisch", vegan: "Vegan", carnivor: "Carnivor"}[f] || f); }
  async function refreshForm(){ var alt = formCache; try{ var d = await profil.load(); formCache = d ? formName(d.form) : ""; }catch(e){ formCache = ""; } if(formCache !== alt){ try{ BL.emit("ext:ernaehrung:plan:rows", null); }catch(e){} } }
  var registered = false;
  function register(){
    if(registered || !BL.ui || !BL.ui.ext) return;
    registered = true;
    BL.ui.ext.add("ernaehrung:plan:rows", {id: "ernaehrungsprofil", bereich: "health", order: 10, icon: "ernaehrung",
      label: function(){ return T("nq.nav", null, "Ernährungsprofil") + (formCache ? " · " + formCache : ""); },
      sub: function(){ return formCache ? T("nq.plan.sub", null, "Fragebogen ansehen oder ändern") : T("nq.plan.leer", null, "noch nicht ausgefüllt"); },
      onTap: function(){ try{ BL.nav.go("ernaehrungsprofil"); }catch(e){ console.warn("Ernährungsprofil", e); } }});
    BL.ui.ext.add("coach:chips", {id: "ernaehrungsprofil", bereich: "health", order: 62, label: function(){ return T("nq.chip", null, "Ernährungsprofil prüfen"); },
      prompt: function(){ return T("nq.chip.prompt", {form: formCache || T("nq.chip.form", null, "meiner Ernährungsform")}, "Lies mein Ernährungsprofil mit get_nutrition und sag mir in drei Sätzen, worauf ich bei {form} achten sollte."); }});
  }
  try{
    BL.on("app:ready", function(){ register(); refreshForm(); });
    BL.on("ernaehrungsprofil", function(){ refreshForm(); });
    BL.on("lang", function(){ refreshForm(); });
    if(BL.ui && BL.ui.ext) register();
  }catch(e){}

  return {
    VERSION: VERSION, FORMS: FORMS, KONZEPTE: KONZEPTE, ALLERGENE: ALLERGENE, UNVERTRAEGLICHKEITEN: UNVERTRAEGLICHKEITEN, ZIELE: ZIELE, AKTIVITAET: AKTIVITAET, KOCHT: KOCHT, LAEDEN: LAEDEN,
    TAG_DEFAULTS: TAG_DEFAULTS, MACRO_KEYS: MACRO, MIKRO: MIKRO.map(function(m){ return m.slice(); }),
    concepts: concepts, compat: compat, conflicts: conflicts, rules: rules, allergenGuess: allergenGuess, tagGuess: tagGuess, groupsOf: groupsOf, checkFood: checkFood, targets: targets,
    foods: foods, byId: byId, search: search, suggest: suggest, alias: alias, match: match, portionInfo: portionInfo, adopt: adopt, lebensmittelDoc: lebensmittelDoc,
    toTagZiele: toTagZiele, tagHasOwnTargets: tagHasOwnTargets, weightKg: weightKg, trainingstage: trainingstage, profil: profil, coachProfil: coachProfil, ageOf: ageOf, formName: formName, fold: fold
  };
})();
