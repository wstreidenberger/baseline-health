/* ===================================================================
   ALTERSUHREN (Bortz Age, PhenoAge) – geteilt von Übersicht, Blutwerte-Modul und Coach
   Rechenkern 1:1 aus dem Longevity-World-Cup-Rechner (github.com/nopara73/longevityworldcup @97fce74,
   Frontend/bortz-age.ts, Frontend/pheno-age.ts, Frontend/misc.ts calculateAgeAtDate; Einheiten und
   Glue-Logik aus wwwroot/onboarding/bortz-age.html). Nur Typen entfernt, Logik unverändert.
   Zusätzlich PhenoAge mit dem Parametersatz der PLOS-Medicine-Korrektur 2019 (zum Vergleich).
   =================================================================== */
BL.clocks = (function(){
  /* Geburtsdatum (Jahr, Monat, Tag) aus config/ui profile.geburtsdatum (Einstellungen); [0,0,0] = nicht gesetzt, dann ist das Alter unbekannt (null) */
  var DOB = [0, 0, 0];
  function syncDob(){
    var s = ""; try{ s = BL.config.get().profile.geburtsdatum; }catch(e){}
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ""));
    DOB[0] = m ? +m[1] : 0; DOB[1] = m ? +m[2] : 0; DOB[2] = m ? +m[3] : 0;
    return !!m;
  }

  /* ---------- bortz-age.ts ---------- */
  var features = [
    { id: "age", name: "Age", mean: 56.0487752, baaCoeff: 0.074763266 - 0.100432393, isLog: false },
    { id: "albumin", name: "Albumin", mean: 45.1238763, baaCoeff: -0.011331946, isLog: false, cap: 54, capMode: "ceiling" },
    { id: "alp", name: "Alkaline phosphatase", mean: 82.6847975, baaCoeff: 0.00164946, isLog: false },
    { id: "urea", name: "Urea", mean: 5.3547152, baaCoeff: -0.029554872, isLog: false, cap: 9.3, capMode: "ceiling" },
    { id: "cholesterol", name: "Total cholesterol", mean: 5.6177437, baaCoeff: -0.0805656, isLog: false, cap: 7.58, capMode: "ceiling" },
    { id: "creatinine", name: "Creatinine", mean: 71.565605, baaCoeff: -0.01095746, isLog: false },
    { id: "cystatin_c", name: "Cystatin C", mean: 0.900946, baaCoeff: 1.859556436, isLog: false, cap: 0.38, capMode: "floor" },
    { id: "hba1c", name: "Hemoglobin A1c (HbA1c)", mean: 35.4785711, baaCoeff: 0.018116675, isLog: false, cap: 26, capMode: "floor" },
    { id: "crp", name: "C-reactive protein (CRP)", mean: 0.3003624, baaCoeff: 0.079109916, isLog: true },
    { id: "ggt", name: "Gamma-glutamyl transferase (GGT)", mean: 3.3795613, baaCoeff: 0.265550311, isLog: true },
    { id: "rbc", name: "Red blood cell count", mean: 4.4994648, baaCoeff: -0.204442153, isLog: false, cap: 5.77, capMode: "ceiling" },
    { id: "mcv", name: "Mean corpuscular volume", mean: 91.9251099, baaCoeff: 0.017165356, isLog: false },
    { id: "rdw", name: "Red cell distribution width", mean: 13.4342296, baaCoeff: 0.202009895, isLog: false, cap: 11.4, capMode: "floor" },
    { id: "monocyte_percentage", name: "Monocytes", mean: 0.4746987, baaCoeff: 0.36937314, isLog: false, cap: 0.3, capMode: "floor" },
    { id: "neutrophil_percentage", name: "Neutrophils", mean: 4.1849454, baaCoeff: 0.06679092, isLog: false, cap: 2, capMode: "floor" },
    { id: "lymphocyte_percentage", name: "Lymphocytes (%)", mean: 28.5817604, baaCoeff: -0.0108158, isLog: false, cap: 60, capMode: "ceiling" },
    { id: "alt", name: "Alanine aminotransferase", mean: 3.077868, baaCoeff: -0.312442261, isLog: true, cap: 29, capMode: "ceiling" },
    { id: "shbg", name: "Sex hormone-binding globulin (SHBG)", mean: 3.8202787, baaCoeff: 0.292323186, isLog: true },
    { id: "vitamin_d", name: "Vitamin D (25-OH)", mean: 3.6052878, baaCoeff: -0.265467867, isLog: true, cap: 112.6, capMode: "ceiling" },
    { id: "glucose", name: "Glucose", mean: 4.9563054, baaCoeff: 0.032171478, isLog: false, cap: 4.44, capMode: "floor" },
    { id: "mch", name: "Mean corpuscular hemoglobin", mean: 31.8396206, baaCoeff: 0.02746487, isLog: false, cap: 25.7, capMode: "floor" },
    { id: "apoa1", name: "Apolipoprotein A1 (ApoA1)", mean: 1.5238771, baaCoeff: -0.185139395, isLog: false, cap: 1.82, capMode: "ceiling" }
  ];
  function applyCap(value, feature){
    if (feature.cap === undefined || feature.capMode === undefined) return value;
    if (feature.capMode === "floor") return Math.max(value, feature.cap);
    return Math.min(value, feature.cap);
  }
  function calculateFeatureContribution(rawValue, feature){
    if (!Number.isFinite(rawValue) || (feature.isLog && rawValue <= 0)) return Number.NaN;
    var modelValue = applyCap(rawValue, feature);
    if (feature.isLog) modelValue = Math.log(modelValue);
    return (modelValue - feature.mean) * feature.baaCoeff;
  }
  function calculateBAA(values){
    if (!values || values.length !== features.length) return Number.NaN;
    var sum = 0;
    for (var index = 0; index < features.length; index++){
      var feature = features[index], value = values[index];
      if (feature === undefined || value === undefined) return Number.NaN;
      var contribution = calculateFeatureContribution(value, feature);
      if (!Number.isFinite(contribution)) return Number.NaN;
      sum += contribution;
    }
    return sum * 10;
  }
  function calculateBortzAgeFromBAA(chronologicalAgeYears, baa){
    if (typeof chronologicalAgeYears !== "number" || typeof baa !== "number" || !Number.isFinite(chronologicalAgeYears) || !Number.isFinite(baa)) return Number.NaN;
    return Math.max(0, chronologicalAgeYears + baa);
  }
  function calculateBortzAge(values){
    var baa = calculateBAA(values);
    if (!Number.isFinite(baa)) return Number.NaN;
    return calculateBortzAgeFromBAA(typeof values[0] === "number" ? values[0] : Number.NaN, baa);
  }

  /* ---------- pheno-age.ts ---------- */
  var biomarkers = [
    { id: "age", name: "Age", coeff: 0.0804 },
    { id: "albumin", name: "Albumin", coeff: -0.0336, cap: 54 },
    { id: "creatinine", name: "Creatinine", coeff: 0.0095, cap: 44 },
    { id: "glucose", name: "Glucose", coeff: 0.1953, cap: 4.44 },
    { id: "crp", name: "C-reactive protein", coeff: 0.0954 },
    { id: "wbc", name: "White blood cell count", coeff: 0.0554, cap: 3.5 },
    { id: "lymphocyte", name: "Lymphocytes", coeff: -0.012, cap: 60 },
    { id: "mcv", name: "Mean corpuscular volume", coeff: 0.0268 },
    { id: "rcdw", name: "Red cell distribution width", coeff: 0.3306, cap: 11.4 },
    { id: "ap", name: "Alkaline phosphatase", coeff: 0.0019 }
  ];
  function mv(a, i){ var v = a[i]; return v === undefined || v === null ? Number.NaN : v; }
  function phenoTotal(m, bm){
    var liver = Math.min(mv(m,1), bm[1].cap) * bm[1].coeff + mv(m,9) * bm[9].coeff;
    var kidney = Math.max(mv(m,2), bm[2].cap) * bm[2].coeff;
    var metabolic = Math.max(mv(m,3), bm[3].cap) * bm[3].coeff;
    var inflammation = mv(m,4) * bm[4].coeff;
    var immune = Math.max(mv(m,5), bm[5].cap) * bm[5].coeff + Math.min(mv(m,6), bm[6].cap) * bm[6].coeff
               + mv(m,7) * bm[7].coeff + Math.max(mv(m,8), bm[8].cap) * bm[8].coeff;
    return mv(m,0) * bm[0].coeff + liver + kidney + metabolic + inflammation + immune;
  }
  function calculatePhenoAge(m){
    var rollingTotal = phenoTotal(m, biomarkers) + (-19.9067);
    var gamma = 0.0076927, tmonths = 120;
    var mortalityScore = 1 - Math.exp(-Math.exp(rollingTotal) * (Math.exp(gamma * tmonths) - 1) / gamma);
    var phenoAge = 141.50225 + Math.log(-0.00553 * Math.log(1 - mortalityScore)) / 0.090165;
    return Math.max(0, phenoAge);
  }
  /* PLOS Medicine 2019 (Liu/Levine, Korrektur): 141,50 / 0,09165 / b0 −19,907 / ALP 0,00188 */
  function calculatePhenoAgePlos(m){
    var bm = biomarkers.map(function(b){ return b.id === "ap" ? Object.assign({}, b, {coeff: 0.00188}) : b; });
    var rollingTotal = phenoTotal(m, bm) + (-19.907);
    var gamma = 0.0076927, tmonths = 120;
    var mortalityScore = 1 - Math.exp(-Math.exp(rollingTotal) * (Math.exp(gamma * tmonths) - 1) / gamma);
    return Math.max(0, 141.50 + Math.log(-0.00553 * Math.log(1 - mortalityScore)) / 0.09165);
  }

  /* ---------- misc.ts ---------- */
  function calculateAgeAtDate(birthDate, atDate){
    var utc1 = Date.UTC(birthDate.getFullYear(), birthDate.getMonth(), birthDate.getDate());
    var utc2 = Date.UTC(atDate.getFullYear(), atDate.getMonth(), atDate.getDate());
    return (utc2 - utc1) / 864e5 / 365.2425;
  }

  /* ---------- Treiber: Baseline-DB (Katalog-Einheiten) → Modell-Einheiten wie bortz-age.html ---------- */
  /* [DB-Marker, Katalog-Einheit, Faktor] – Modellwert = DB-Wert / Faktor (Faktoren aus den <option value> der LWC-Einheiten) */
  var CONV = {
    alb:["g/dl",0.1], alp:["U/l",1], ure:["mg/dl",6], chol:["mg/dl",38.67], krea:["mg/dl",0.0113], cysc:["mg/l",1],
    hba1c:["mmol/mol",1], hsc:["mg/l",1], ggt:["U/l",1], ery:["/pl",1], mcv:["fl",1], rdw:["%",1], mono:["/nl",1],
    neu:["/nl",1], lym:["/nl",1], leu:["/nl",1], alt:["U/l",1], shbg:["nmol/l",1], vitd:["ng/ml",0.4], glu:["mg/dl",18.016],
    mch:["pg",1], apoa1:["mg/dl",100]
  };
  var NAMES = {alb:"Albumin", alp:"ALP", ure:"Harnstoff", chol:"Gesamtcholesterin", krea:"Kreatinin", cysc:"Cystatin C", hba1c:"HbA1c",
    hsc:"hs-CRP", ggt:"GGT", ery:"Erythrozyten", mcv:"MCV", rdw:"RDW", mono:"Monozyten", neu:"Neutrophile", lym:"Lymphozyten",
    leu:"Leukozyten", alt:"ALT", shbg:"SHBG", vitd:"Vitamin D", glu:"Glukose", mch:"MCH", apoa1:"ApoA1"};
  /* Reihenfolge = features ab Index 1; "lymp" = Lymphozyten-% aus lym/leu */
  var BORTZ_IDS = ["alb","alp","ure","chol","krea","cysc","hba1c","hsc","ggt","ery","mcv","rdw","mono","neu","lymp","alt","shbg","vitd","glu","mch","apoa1"];
  var PHENO_IDS = ["alb","krea","glu","hsc","lymp","mcv","rdw","alp","leu"];
  var CLOCKS = [{key:"bortz", name:"Bortz Age", ids:BORTZ_IDS}, {key:"pheno", name:"PhenoAge", ids:PHENO_IDS}];
  function needed(ids){ var o = []; ids.forEach(function(id){ (id==="lymp" ? ["lym","leu"] : [id]).forEach(function(x){ if(o.indexOf(x)<0) o.push(x); }); }); return o; }

  function chronoAt(datum){
    if(!syncDob()) return null;
    var p = String(datum).slice(0,10).split("-").map(Number);
    return calculateAgeAtDate(new Date(DOB[0], DOB[1]-1, DOB[2]), new Date(p[0], p[1]-1, p[2]));
  }
  /* Werte einer Abnahme in Modell-Einheiten; Einheiten-Abweichung (Feld einheit) macht den Marker unbrauchbar */
  function modelValues(werte, datum){
    var v = {}, info = {};
    (werte||[]).forEach(function(w){
      if(!w || w.datum !== datum || !CONV[w.marker] || typeof w.wert !== "number" || !isFinite(w.wert)) return;
      var c = CONV[w.marker];
      if(typeof w.einheit === "string" && w.einheit.trim() && w.einheit.trim() !== c[0]){ info[w.marker] = "Einheit "+w.einheit+" statt "+c[0]; return; }
      v[w.marker] = w.wert / c[1];
      if(w.q === "<") info[w.marker] = "unter Nachweisgrenze, Grenzwert eingesetzt";
    });
    if(v.lym != null && v.leu != null && v.leu > 0) v.lymp = v.lym / v.leu * 100;
    return {v:v, info:info};
  }
  function capsHit(vals){
    var hits = [];
    features.forEach(function(f, i){ if(i===0 || f.cap===undefined) return; var x = vals[i]; if(applyCap(x, f) !== x) hits.push({id:f.id, uhr:"Bortz", wert:x, cap:f.cap}); });
    return hits;
  }
  var CAP_DE = {albumin:"Albumin", urea:"Harnstoff", cholesterol:"Cholesterin", cystatin_c:"Cystatin C", hba1c:"HbA1c", rbc:"Erythrozyten",
    rdw:"RDW", monocyte_percentage:"Monozyten", neutrophil_percentage:"Neutrophile", lymphocyte_percentage:"Lymphozyten-%", alt:"ALT",
    vitamin_d:"Vitamin D", glucose:"Glukose", mch:"MCH", apoa1:"ApoA1", creatinine:"Kreatinin", wbc:"Leukozyten", rcdw:"RDW", lymphocyte:"Lymphozyten-%"};

  function computeForDate(werte, datum){
    var mvv = modelValues(werte, datum), v = mvv.v, age = chronoAt(datum);
    var res = {datum:datum, alter:age, hinweise:mvv.info, caps:[]};
    CLOCKS.forEach(function(c){
      var miss = c.ids.filter(function(id){ return v[id] == null; });
      res[c.key] = {vorhanden: c.ids.length - miss.length, gesamt: c.ids.length,
        fehlt: (age == null ? ["Geburtsdatum (Einstellungen)"] : []).concat(miss.map(function(id){ return id==="lymp" ? "Lymphozyten-% (Lymphozyten + Leukozyten)" : (NAMES[id]||id); }))};
    });
    if(!res.bortz.fehlt.length){
      var vals = [age].concat(BORTZ_IDS.map(function(id){ return v[id]; }));
      res.bortz.alter = calculateBortzAge(vals);
      res.bortz.baa = calculateBAA(vals);
      capsHit(vals).forEach(function(h){ res.caps.push({uhr:"Bortz", marker:CAP_DE[h.id]||h.id, cap:h.cap}); });
    }
    if(!res.pheno.fehlt.length && v.hsc > 0){
      var pv = [age, v.alb, v.krea, v.glu, Math.log(v.hsc / 10), v.leu, v.lymp, v.mcv, v.rdw, v.alp];
      res.pheno.alter = calculatePhenoAge(pv);
      res.pheno.alter_plos = calculatePhenoAgePlos(pv);
      [[1,"min"],[2,"max"],[3,"max"],[5,"max"],[6,"min"],[8,"max"]].forEach(function(p){
        var b = biomarkers[p[0]], x = pv[p[0]], y = p[1]==="min" ? Math.min(x, b.cap) : Math.max(x, b.cap);
        if(y !== x) res.caps.push({uhr:"PhenoAge", marker:CAP_DE[b.id]||b.id, cap:b.cap});
      });
    }
    return res;
  }
  /* Alle Abnahmetage, neueste zuerst; berechnet: nur Tage mit vollständigem Markersatz je Uhr */
  function computeAll(werte){
    var rel = needed(BORTZ_IDS.concat(PHENO_IDS));
    var dates = []; (werte||[]).forEach(function(w){ if(w && w.datum && rel.indexOf(w.marker)>=0 && dates.indexOf(w.datum)<0) dates.push(w.datum); });
    return dates.sort().reverse().map(function(d){ return computeForDate(werte, d); });
  }
  function fmtLoc(){ try{ return (window.BL && BL.i18n && BL.i18n.locale && BL.i18n.locale()) || "de-DE"; }catch(e){ return "de-DE"; } }
  function fmt1(x){ return (Math.round(x*10)/10).toLocaleString(fmtLoc(),{minimumFractionDigits:1, maximumFractionDigits:1}); }
  function fmtDelta(x){ return (x>0?"+":x<0?"−":"±")+fmt1(Math.abs(x)); }

  return {DOB:DOB, CLOCKS:CLOCKS, computeForDate:computeForDate, computeAll:computeAll, chronoAt:chronoAt, fmt1:fmt1, fmtDelta:fmtDelta,
    _lwc:{calculateBortzAge:calculateBortzAge, calculateBAA:calculateBAA, calculatePhenoAge:calculatePhenoAge, calculatePhenoAgePlos:calculatePhenoAgePlos, features:features, biomarkers:biomarkers}};
})();

/* ---------- Übersicht: Abschnitt „Biologisches Alter“ ---------- */
var ovBioTimer = null, ovBioSeq = 0;
async function renderOvBio(){
  var seq = ++ovBioSeq;
  try{
    var root = BL.nav && BL.nav.root && BL.nav.root("ov"); if(!root) return;
    var box = root.getElementById("bio-ov"); if(!box) return;
    var c = BL.config.get(); if(c.overview.sections.bioage===false) return;
    if(BL.premium && !BL.premium.has("bioage")){ box.innerHTML = BL.premium.lockHtml("bioage"); return; }
    var esc = function(s){ return String(s==null?"":s).replace(/[&<>"']/g,function(ch){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch];}); };
    var s = await BL.store(""); if(!s){ box.innerHTML = '<div class="empty">Datenbank nicht verfügbar.</div>'; return; }
    var snap = await s.collection("werte").get();
    if(seq!==ovBioSeq) return;
    var werte = (snap && snap.docs ? snap.docs : []).filter(function(d){ return d.exists!==false; }).map(function(d){ return Object.assign({id:d.id}, d.data()); });
    var C = BL.clocks, all = C.computeAll(werte), f1 = C.fmt1, fd = C.fmtDelta;
    var dd = function(iso){ var p = iso.split("-"); return p[2]+"."+p[1]+"."+p[0].slice(2); };
    var cls = function(x){ return x<0 ? "up" : x>0 ? "dn" : ""; };
    var bLast = all.filter(function(r){ return r.bortz.alter!=null; }), pLast = all.filter(function(r){ return r.pheno.alter!=null; });
    var sub = root.getElementById("bio-sub");
    if(!bLast.length && !pLast.length){
      var best = function(k){ return all.reduce(function(b,r){ return !b || r[k].vorhanden > b[k].vorhanden ? r : b; }, null); };
      var bb = best("bortz"), pb = best("pheno");
      box.innerHTML = '<div class="empty">Noch keine Abnahme mit vollständigem Markersatz.'+
        (bb ? ' Bortz Age: '+bb.bortz.vorhanden+'/'+bb.bortz.gesamt+' ('+dd(bb.datum)+'), PhenoAge: '+pb.pheno.vorhanden+'/'+pb.pheno.gesamt+' ('+dd(pb.datum)+').' : '')+
        ' <a href="#blutwerte" data-goto="blutwerte">Details im Modul Blutwerte</a></div>';
      if(sub) sub.textContent = "Bortz Age und PhenoAge";
      BL.config.applyOverview(); return;
    }
    var ref = bLast[0] || pLast[0];
    var meta = function(datum){
      var ws = werte.filter(function(w){ return w.datum===datum; }), lab = {}, trt = {};
      ws.forEach(function(w){ if(w.labor) lab[w.labor] = (lab[w.labor]||0)+1; if(w.trt) trt[w.trt] = (trt[w.trt]||0)+1; });
      var top = function(o){ return Object.keys(o).sort(function(a,b){ return o[b]-o[a]; })[0] || ""; };
      return [top(lab), top(trt) ? "TRT "+top(trt) : ""].filter(Boolean).join(" · ");
    };
    var prev = function(list, k){ return list[1] ? ' · vorher '+f1(list[1][k].alter)+' ('+dd(list[1].datum)+')' : ''; };
    var tiles = [];
    if(bLast.length){ var b = bLast[0], db = b.bortz.alter - b.alter;
      tiles.push('<div class="tile"><span class="lbl">Bortz Age</span><div class="v">'+f1(b.bortz.alter)+'<small>Jahre</small></div>'+
        '<div class="d"><span class="'+cls(db)+'">'+fd(db)+' J</span> vs. chronologisch'+prev(bLast,"bortz")+'</div></div>'); }
    else tiles.push('<div class="tile"><span class="lbl">Bortz Age</span><div class="v">–</div><div class="d">unvollständig</div></div>');
    if(pLast.length){ var p = pLast[0], dp = p.pheno.alter - p.alter;
      tiles.push('<div class="tile"><span class="lbl">PhenoAge</span><div class="v">'+f1(p.pheno.alter)+'<small>Jahre</small></div>'+
        '<div class="d"><span class="'+cls(dp)+'">'+fd(dp)+' J</span> vs. chronologisch · PLOS-2019-Konstante '+f1(p.pheno.alter_plos)+prev(pLast,"pheno")+'</div></div>'); }
    else tiles.push('<div class="tile"><span class="lbl">PhenoAge</span><div class="v">–</div><div class="d">unvollständig</div></div>');
    tiles.push('<div class="tile"><span class="lbl">Chronologisch</span><div class="v">'+f1(ref.alter)+'<small>Jahre</small></div><div class="d">am '+dd(ref.datum)+(meta(ref.datum)?' · '+esc(meta(ref.datum)):'')+'</div></div>');
    var notes = [];
    var caps = ref.caps.map(function(x){ return x.marker+" ("+x.uhr+", Grenze "+String(x.cap).replace(".",",")+")"; });
    if(caps.length) notes.push("Begrenzt durch LWC-Cap: "+caps.join(", ")+".");
    var newer = all[0] && all[0].datum > ref.datum && (all[0].bortz.fehlt.length || all[0].pheno.fehlt.length) ? all[0] : null;
    if(newer) notes.push("Neuere Abnahme "+dd(newer.datum)+" unvollständig (Bortz "+newer.bortz.vorhanden+"/"+newer.bortz.gesamt+", PhenoAge "+newer.pheno.vorhanden+"/"+newer.pheno.gesamt+").");
    if(bLast.length + pLast.length <= 2) notes.push("Erst eine vollständige Abnahme: ein Einzelwert, Unterschiede unter 2 Jahren sind nicht belastbar.");
    notes.push("Unter TRT drücken niedriges SHBG und hohe Erythrozyten die Bortz-Uhr nach unten.");
    box.innerHTML = '<div class="grid">'+tiles.join("")+'</div><p class="bio-note">'+esc(notes.join(" "))+' <a href="#blutwerte" data-goto="blutwerte">Details</a></p>';
    if(sub) sub.textContent = "Bortz Age und PhenoAge · Abnahme "+dd(ref.datum);
    BL.config.applyOverview();
  }catch(e){ console.warn("Biologisches Alter (Übersicht)", e); try{ var r = BL.nav.root("ov"), bx = r && r.getElementById("bio-ov"); if(bx) bx.innerHTML = '<div class="empty">Konnte nicht berechnet werden ('+String((e&&e.message)||e)+').</div>'; }catch(_){} }
}
function scheduleOvBio(){ clearTimeout(ovBioTimer); ovBioTimer = setTimeout(renderOvBio, 80); }
BL.on("view", function(t){ if(t==="uebersicht") scheduleOvBio(); });
BL.on("config", scheduleOvBio);
BL.on("werte", scheduleOvBio);
BL.clocks.renderOverview = renderOvBio;

