/* ===================================================================
   6. ZIELE: Datenmodell, Validierung, Fortschritt (Collection `ziele`, Log `ziele_log`)
   Läuft im selben Scope wie bl-core/bl-tools (nutzt clone, isObj, rows, recent, need, num, r1, pad2, cap).
   =================================================================== */
var G_TYPES = ["gewicht","koerperwert","kraft","blutmarker","gewohnheit","frei"];
var G_DIRS = ["runter","hoch","halten"];
var G_STATUS = ["aktiv","erreicht","pausiert","verworfen"];
var G_TRACK = ["training","manuell"];
var G_BODY = {
  ruhepuls:{label:"Ruhepuls", unit:"bpm"}, hrv:{label:"HRV (Nacht)", unit:"ms"}, schritte:{label:"Schritte pro Tag", unit:"Schritte"},
  schlaf_dauer:{label:"Schlafdauer", unit:"h"}, tiefschlaf:{label:"Tiefschlaf", unit:"min"}
};
var G_KEYS = ["id","titel","typ","metrik","richtung","start","startDatum","ziel","einheit","deadline","status","notiz","erstellt","geaendert","haeufigkeit","tracking"];
var G_TYPE_LABEL = {gewicht:"Gewicht", koerperwert:"Körperwert", kraft:"Kraft", blutmarker:"Blutmarker", gewohnheit:"Gewohnheit", frei:"Frei"};
var G_TOL = 0.02; /* Toleranzband für „halten“: ±2 % des Zielwerts */
var ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

function gToday(){ return isoDaysAgo(0); }
function gIsoDate(s){ if(typeof s!=="string" || !ISO_RE.test(s)) return false; var d = new Date(s+"T00:00:00"); return !isNaN(d.getTime()) && d.getFullYear()===+s.slice(0,4) && d.getMonth()+1===+s.slice(5,7); }
function gAddDays(iso, n){ var d = new Date(iso+"T12:00:00"); d.setDate(d.getDate()+n); return d.getFullYear()+"-"+pad2(d.getMonth()+1)+"-"+pad2(d.getDate()); }
function gDiffDays(a, b){ return Math.round((new Date(a+"T12:00:00") - new Date(b+"T12:00:00"))/86400000); }
/** ISO-Kalenderwoche "2026-W43" */
function gWeekKey(iso){
  var d = new Date((iso||gToday())+"T12:00:00"), day = (d.getDay()+6)%7; /* Mo=0 */
  d.setDate(d.getDate()-day+3); /* Donnerstag der Woche */
  var y = d.getFullYear(), jan4 = new Date(y,0,4,12), w = 1 + Math.round(((d - jan4)/86400000 - 3 + ((jan4.getDay()+6)%7))/7);
  return y+"-W"+pad2(w);
}
function gMean(a){ return a.length ? a.reduce(function(s,x){ return s+x; }, 0)/a.length : null; }
function gRound(x, n){ if(x==null) return null; var f = Math.pow(10, n==null?1:n); return Math.round(x*f)/f; }

/* ---------- Validierung ---------- */
/** Prüft ein Ziel-Dokument. -> {ok, errors[], dropped[], doc}. partial=true: nur vorhandene Felder prüfen (für Patches). */
function gValidate(input, opt){
  opt = opt || {};
  var errors = [], dropped = [], out = {};
  if(!isObj(input)) return {ok:false, errors:["Ziel muss ein Objekt sein"], dropped:[], doc:null};
  Object.keys(input).forEach(function(k){ if(G_KEYS.indexOf(k)<0) dropped.push(k); });
  function has(k){ return input[k]!==undefined; }
  function str(k, max, req){
    if(!has(k) || input[k]===null){ if(req) errors.push(k+" fehlt"); return; }
    if(typeof input[k]!=="string"){ errors.push(k+" muss Text sein"); return; }
    var v = input[k].trim();
    if(!v && req){ errors.push(k+" fehlt"); return; }
    if(v.length>max){ errors.push(k+" ist zu lang (max "+max+")"); return; }
    out[k] = v;
  }
  function numOrNull(k){
    if(!has(k)) return;
    if(input[k]===null || input[k]===""){ out[k] = null; return; }
    if(typeof input[k]!=="number" || !isFinite(input[k])){ errors.push(k+" muss eine Zahl oder null sein"); return; }
    out[k] = input[k];
  }
  function dateOrNull(k){
    if(!has(k)) return;
    if(input[k]===null || input[k]===""){ out[k] = null; return; }
    if(!gIsoDate(input[k])){ errors.push(k+" muss ein Datum JJJJ-MM-TT sein"); return; }
    out[k] = input[k];
  }
  function oneOf(k, list, req){
    if(!has(k)){ if(req) errors.push(k+" fehlt (erlaubt: "+list.join(", ")+")"); return; }
    if(list.indexOf(input[k])<0){ errors.push(k+" ungültig: "+JSON.stringify(input[k])+" (erlaubt: "+list.join(", ")+")"); return; }
    out[k] = input[k];
  }
  if(has("id")){ if(typeof input.id==="string" && /^[A-Za-z0-9-]{1,40}$/.test(input.id)) out.id = input.id; else errors.push("id ungültig (nur Buchstaben, Ziffern, Bindestrich)"); }
  str("titel", 80, !opt.partial);
  oneOf("typ", G_TYPES, !opt.partial);
  oneOf("richtung", G_DIRS, false);
  oneOf("status", G_STATUS, false);
  numOrNull("start"); numOrNull("ziel");
  dateOrNull("startDatum"); dateOrNull("deadline");
  if(has("einheit")){ if(typeof input.einheit==="string" && input.einheit.trim().length<=16) out.einheit = input.einheit.trim(); else errors.push("einheit muss Text sein (max 16)"); }
  if(has("notiz")){ if(typeof input.notiz==="string" && input.notiz.length<=500) out.notiz = input.notiz; else errors.push("notiz muss Text sein (max 500)"); }
  ["erstellt","geaendert"].forEach(function(k){ if(has(k)){ if(typeof input[k]==="string" && input[k].length<=40) out[k] = input[k]; else errors.push(k+" ungültig"); } });
  if(has("metrik")){ if(typeof input.metrik==="string" && input.metrik.trim().length<=80) out.metrik = input.metrik.trim(); else errors.push("metrik muss Text sein (max 80)"); }
  if(has("tracking")) oneOf("tracking", G_TRACK, false);
  if(has("haeufigkeit")){
    var h = input.haeufigkeit;
    if(isObj(h) && typeof h.proWoche==="number" && isFinite(h.proWoche) && h.proWoche>=1 && h.proWoche<=14) out.haeufigkeit = {proWoche: Math.round(h.proWoche)};
    else errors.push("haeufigkeit muss {proWoche: 1–14} sein");
  }
  /* typabhängige Regeln (nur wenn der Typ feststeht) */
  var typ = out.typ || (opt.base && opt.base.typ);
  var met = has("metrik") ? out.metrik : (opt.base && opt.base.metrik);
  if(typ && !errors.length || (typ && opt.partial)){
    if(typ==="gewicht"){ if(has("metrik") && out.metrik && out.metrik!=="gewicht") errors.push('metrik für Typ gewicht muss "gewicht" sein'); if(!opt.partial) out.metrik = "gewicht"; }
    else if(typ==="koerperwert"){
      if(!met || !G_BODY[met]) errors.push("metrik für Typ koerperwert muss eine von "+Object.keys(G_BODY).join(", ")+" sein");
    }
    else if(typ==="kraft"){ if(!met) errors.push("metrik für Typ kraft = Übungsname aus dem Trainingslog fehlt"); }
    else if(typ==="blutmarker"){ if(!met || !/^[A-Za-z0-9_-]{1,40}$/.test(met)) errors.push("metrik für Typ blutmarker = Marker-ID (z. B. hk, tt) fehlt oder ist ungültig"); }
    else if(typ==="gewohnheit" || typ==="frei"){ if(has("metrik") && out.metrik) { dropped.push("metrik"); } if(!opt.partial) out.metrik = ""; else delete out.metrik; }
    var measurable = ["gewicht","koerperwert","kraft","blutmarker"].indexOf(typ)>=0;
    if(!opt.partial){
      if(measurable && !(typeof out.ziel==="number")) errors.push("ziel (Zahl) fehlt für Typ "+typ);
      if(typ==="gewohnheit" && !out.haeufigkeit) errors.push("haeufigkeit {proWoche} fehlt für Typ gewohnheit");
      if(typ!=="gewohnheit"){ if(out.haeufigkeit){ dropped.push("haeufigkeit"); delete out.haeufigkeit; } if(out.tracking){ dropped.push("tracking"); delete out.tracking; } }
    }
    if(typ!=="gewohnheit" && opt.partial){ if(has("haeufigkeit")){ dropped.push("haeufigkeit"); delete out.haeufigkeit; } if(has("tracking")){ dropped.push("tracking"); delete out.tracking; } }
  }
  if(!opt.partial && !errors.length){
    out.richtung = out.richtung || (out.typ==="frei" || out.typ==="blutmarker" ? "halten" : (out.typ==="gewicht" || (out.typ==="koerperwert" && out.metrik==="ruhepuls")) ? "runter" : "hoch");
    out.status = out.status || "aktiv";
    if(out.typ==="gewohnheit") out.tracking = out.tracking || "manuell";
    if(out.start===undefined) out.start = null;
    if(out.ziel===undefined) out.ziel = null;
    if(out.deadline===undefined) out.deadline = null;
    if(out.einheit===undefined) out.einheit = (out.typ==="gewicht" ? "kg" : out.typ==="koerperwert" ? G_BODY[out.metrik].unit : out.typ==="kraft" ? "kg" : out.typ==="gewohnheit" ? "×/Woche" : "");
    if(out.notiz===undefined) out.notiz = "";
    if(out.start!=null && !out.startDatum) out.startDatum = gToday();
    if(out.startDatum===undefined) out.startDatum = null;
    var measurable2 = ["gewicht","koerperwert","kraft","blutmarker"].indexOf(out.typ)>=0;
    if(measurable2 && out.start!=null && out.ziel!=null){
      if(out.richtung==="runter" && out.ziel>out.start) errors.push("richtung runter, aber ziel liegt über start");
      if(out.richtung==="hoch" && out.ziel<out.start) errors.push("richtung hoch, aber ziel liegt unter start");
    }
  }
  return {ok: !errors.length, errors:errors, dropped:dropped, doc: errors.length ? null : out};
}

/* ---------- Datenzugriff (Cache je Kontext) ---------- */
function gContext(){
  var ctx = {c:{}};
  ctx.get = function(name, fn){ if(!ctx.c[name]) ctx.c[name] = fn().catch(function(e){ ctx.c[name] = null; throw e; }); return ctx.c[name]; };
  return ctx;
}
function gStore(){ return need(""); }
function gHc(ctx){
  return ctx.get("hc", async function(){
    var s = await gStore(), cutoff = isoDaysAgo(45);
    var res = await Promise.all([recent(s,"hc_tage","datum",cutoff,1000,true), recent(s,"hc_schlaf","datum",cutoff,300)]);
    var ser = {gewicht:{}, ruhepuls:{}, hrv:{}, schritte:{}, schlaf_dauer:{}, tiefschlaf:{}};
    res[0].forEach(function(r){
      var f = r.felder || {}, v;
      if(r.typ==="Gewicht" && f.Gewicht && (v = num(f.Gewicht.avg))!=null) ser.gewicht[r.datum] = v;
      if(r.typ==="Ruhepuls" && f.Ruheherzfrequenz && (v = num(f.Ruheherzfrequenz.avg))!=null) ser.ruhepuls[r.datum] = v;
      if(r.typ==="HRV" && f["HRV (Nacht, RMSSD)"] && (v = num(f["HRV (Nacht, RMSSD)"].avg))!=null) ser.hrv[r.datum] = v;
      if(r.typ==="Schritte" && f.Schritte && (v = num(f.Schritte.sum))!=null) ser.schritte[r.datum] = Math.round(v);
    });
    var best = BL.healthMap.pickSleep(res[1]); /* Nacht je Aufwachtag nach der Quellenregel des Skills (Fitbit vor Withings, kein Mitteln), wie get_body und Snapshot */
    Object.keys(best).forEach(function(d){
      var n = best[d].nacht;
      ser.schlaf_dauer[d] = n.schlaf/60;
      if(num(n.tief)!=null) ser.tiefschlaf[d] = n.tief;
    });
    return ser;
  });
}
function gSessions(ctx){
  return ctx.get("sessions", async function(){
    var s = await gStore();
    return rowsLesen(await s.collection("sessions").orderBy("date","desc").limit(150).get()).filter(function(x){ return x && x.date && Array.isArray(x.ex); });
  });
}
function gWerte(ctx){
  return ctx.get("werte", async function(){
    var s = await gStore();
    var res = await Promise.all([s.collection("werte").get(), s.collection("marker").get().catch(function(){ return null; })]);
    return {werte: rows(res[0]), marker: rows(res[1])};
  });
}
function gMarkerCatalog(w){
  var cat = {}; (BL.data.bwCatalog||[]).forEach(function(m){ cat[m.id] = m; });
  (w.marker||[]).forEach(function(m){ if(m && m.id) cat[m.id] = m; });
  return cat;
}
function gSeriesStats(map, today){
  var days = Object.keys(map).filter(function(d){ return d<=today; }).sort();
  if(!days.length) return null;
  var last = days[days.length-1];
  var cur = days.filter(function(d){ return d > gAddDays(last,-7); }).map(function(d){ return map[d]; });
  var prev = days.filter(function(d){ return d > gAddDays(last,-14) && d <= gAddDays(last,-7); }).map(function(d){ return map[d]; });
  return {letzter: map[last], stand: last, mittel7: gMean(cur), vorher7: prev.length ? gMean(prev) : null, n: cur.length};
}
/** Epley: kg × (1 + Wdh/30); bei einer Wiederholung das Gewicht selbst. */
function gE1rm(kg, reps){ return reps===1 ? kg : kg*(1+reps/30); }
function gBestE1rm(sessions, name, from, to){
  var best = null;
  sessions.forEach(function(s){
    if(s.fake || s.deload || s.fremd || s.date < from || s.date > to) return;       /* Deload und Einheiten in einem anderen Studio (session.fremd) sind keine Referenz für Bestwerte */
    s.ex.forEach(function(e){
      if(e.name!==name) return;
      (e.sets||[]).forEach(function(t){
        if(!t || t.done===false || t.tag==="W" || typeof t.kg!=="number" || typeof t.reps!=="number" || !(t.kg>0) || !(t.reps>=1) || t.reps>20) return;
        var v = gE1rm(t.kg, t.reps);
        if(!best || v>best.wert) best = {wert:v, datum:s.date, kg:t.kg, reps:t.reps};
      });
    });
  });
  return best;
}
/** Abgeschlossene Trainingseinheiten (ohne nachgetragene „fiktive“ und Schnell-Logs) im Fenster [from,to] */
function gTrainingCount(sessions, from, to){
  return sessions.filter(function(s){ return s.finished && !s.fake && !s.quick && s.date>=from && s.date<=to; }).length;
}

function gPercent(g, a){
  if(a==null) return null;
  var s = g.start, z = g.ziel;
  if(z==null) return null;
  if(g.richtung==="halten"){
    var band = G_TOL*Math.abs(z) || 0.0001, dev = Math.abs(a-z)/band;
    return dev<=1 ? 100 : Math.max(0, Math.min(100, Math.round(100/dev)));
  }
  if(s==null) return null;
  if(s===z) return (g.richtung==="runter" ? a<=z : a>=z) ? 100 : 0;
  return Math.max(0, Math.min(100, Math.round((a-s)/(z-s)*100)));
}
function gReached(g, a){
  if(a==null || g.ziel==null) return false;
  if(g.richtung==="runter") return a<=g.ziel;
  if(g.richtung==="hoch") return a>=g.ziel;
  return Math.abs(a-g.ziel) <= G_TOL*Math.abs(g.ziel);
}
function gFmtDate(iso){ return iso ? iso.slice(8,10)+"."+iso.slice(5,7)+"." : ""; }

/** Fortschritt eines Ziels. -> {aktuell, prozent, trend, quelle, stand, letzter?, erreicht, hinweis?, restTage?} */
async function gProgress(g, ctx){
  ctx = ctx || gContext();
  var today = gToday(), out = {aktuell:null, prozent:null, trend:null, quelle:"", stand:null, erreicht:false};
  if(g.deadline) out.restTage = gDiffDays(g.deadline, today);
  try{
    if(g.typ==="gewicht" || g.typ==="koerperwert"){
      var key = g.typ==="gewicht" ? "gewicht" : g.metrik;
      var st = gSeriesStats((await gHc(ctx))[key] || {}, today);
      if(st){
        out.aktuell = gRound(st.mittel7, key==="schritte" ? 0 : 1); out.letzter = gRound(st.letzter, key==="schritte" ? 0 : 1); out.stand = st.stand;
        out.trend = st.vorher7!=null ? gRound(st.mittel7 - st.vorher7, key==="schritte" ? 0 : 1) : null;
        out.quelle = (g.typ==="gewicht" ? "Gewicht" : G_BODY[key].label) + ", 7-Tage-Mittel";
      } else out.quelle = "Keine Messwerte der letzten 45 Tage";
    } else if(g.typ==="kraft"){
      var sess = await gSessions(ctx), cur = gBestE1rm(sess, g.metrik, gAddDays(today,-55), today), prev = gBestE1rm(sess, g.metrik, gAddDays(today,-111), gAddDays(today,-56));
      if(cur){
        out.aktuell = gRound(cur.wert, 1); out.stand = cur.datum; out.trend = prev ? gRound(cur.wert - prev.wert, 1) : null;
        out.quelle = "Bestes e1RM (Epley), 8 Wochen: "+cur.kg+" kg × "+cur.reps;
      } else out.quelle = "Kein Satz dieser Übung in den letzten 8 Wochen";
    } else if(g.typ==="blutmarker"){
      var w = await gWerte(ctx), list = w.werte.filter(function(x){ return x.marker===g.metrik && typeof x.wert==="number"; }).sort(function(a,b){ return String(a.datum).localeCompare(String(b.datum)); });
      if(list.length){
        var l = list[list.length-1], p = list.length>1 ? list[list.length-2] : null, cat = gMarkerCatalog(w)[g.metrik];
        out.aktuell = l.wert; out.stand = l.datum; out.trend = p ? gRound(l.wert - p.wert, 2) : null;
        out.quelle = (cat ? cat.name : g.metrik) + ", letzter Messwert" + (l.q ? " ("+l.q+l.wert+")" : "");
      } else out.quelle = "Kein Messwert für diesen Marker";
    } else if(g.typ==="gewohnheit"){
      var n = g.haeufigkeit && g.haeufigkeit.proWoche || 0, cnt = null, prevCnt = null;
      if(g.tracking==="training"){
        var ss = await gSessions(ctx);
        cnt = gTrainingCount(ss, gAddDays(today,-6), today); prevCnt = gTrainingCount(ss, gAddDays(today,-13), gAddDays(today,-7));
        out.quelle = "Trainingseinheiten, letzte 7 Tage";
      } else {
        var s2 = await gStore(), kw = gWeekKey(today), pk = gWeekKey(gAddDays(today,-7));
        var rr = await Promise.all([s2.doc("ziele_log/"+g.id+"_"+kw).get(), s2.doc("ziele_log/"+g.id+"_"+pk).get()]);
        cnt = rr[0].exists ? (num(rr[0].data().done) || 0) : 0; prevCnt = rr[1].exists ? (num(rr[1].data().done) || 0) : 0;
        out.quelle = "Manuell abgehakt, Woche "+kw.slice(5); out.kw = kw;
      }
      out.aktuell = cnt; out.stand = today; out.trend = cnt - prevCnt;
      out.prozent = n ? Math.max(0, Math.min(100, Math.round(cnt/n*100))) : null;
      out.erreicht = !!n && cnt>=n;
      if(out.erreicht) out.hinweis = "Wochenziel erreicht";
      return out;
    } else { out.quelle = "Ohne Messwert – nur Status"; return out; }
  }catch(e){ out.quelle = "Daten nicht lesbar: "+((e&&e.message)||e); return out; }
  out.prozent = gPercent(g, out.aktuell);
  out.erreicht = gReached(g, out.aktuell);
  if(out.erreicht && g.status==="aktiv") out.hinweis = "Erreicht – abschließen?";
  return out;
}

/** Aktueller Messwert zur Vorbelegung von start. -> {wert, stand, einheit}|null */
async function gCurrent(typ, metrik, ctx){
  ctx = ctx || gContext();
  if(["gewicht","koerperwert","kraft","blutmarker"].indexOf(typ)<0) return null;
  var tmp = {typ:typ, metrik: typ==="gewicht" ? "gewicht" : metrik, richtung:"hoch", ziel:null, start:null, status:"aktiv"};
  var p = await gProgress(tmp, ctx);
  if(p.aktuell==null) return null;
  return {wert:p.aktuell, stand:p.stand, quelle:p.quelle};
}

/* ---------- CRUD ---------- */
function gNewId(){ return "z"+Date.now().toString(36)+Math.random().toString(36).slice(2,6); }
async function gList(){
  var s = await gStore();
  return rows(await s.collection("ziele").get()).filter(function(g){ return g && g.typ; });
}
async function gKnownMetrics(typ, ctx){
  if(typ==="kraft"){
    var names = {};
    (await gSessions(ctx)).forEach(function(s){ s.ex.forEach(function(e){ if(e && e.name) names[e.name] = 1; }); });
    try{ var p = await (await gStore()).doc("config/plan").get(); if(p.exists) Object.keys(p.data().catalog||{}).forEach(function(n){ names[n] = 1; }); }catch(e){}
    return Object.keys(names).sort();
  }
  if(typ==="blutmarker"){
    var w = await gWerte(ctx), cat = gMarkerCatalog(w);
    return Object.keys(cat).map(function(id){ return {id:id, name:cat[id].name, unit:cat[id].unit, hat_werte: w.werte.some(function(x){ return x.marker===id; })}; });
  }
  return [];
}
async function gCheckMetric(doc, ctx){
  if(doc.typ==="kraft"){
    var names = await gKnownMetrics("kraft", ctx).catch(function(){ return null; });
    if(names && names.length && names.indexOf(doc.metrik)<0){
      var low = doc.metrik.toLowerCase(), near = names.filter(function(n){ return n.toLowerCase().indexOf(low)>=0 || low.indexOf(n.toLowerCase())>=0; }).slice(0,6);
      return 'Übung "'+doc.metrik+'" steht nicht im Trainingslog (Name muss exakt stimmen).'+(near.length ? " Ähnlich: "+near.join(", ") : " Verfügbar: "+names.slice(0,25).join(", "));
    }
  }
  if(doc.typ==="blutmarker"){
    var ms = await gKnownMetrics("blutmarker", ctx).catch(function(){ return null; });
    if(ms && ms.length && !ms.some(function(m){ return m.id===doc.metrik; })) return 'Marker-ID "'+doc.metrik+'" unbekannt. Gültig: '+ms.map(function(m){ return m.id+" ("+m.name+")"; }).join(", ");
  }
  return null;
}
/** Legt ein Ziel an (validiert, Start automatisch vorbelegt). -> {id, doc, fortschritt, dropped} oder wirft */
async function gCreate(input, ctx){
  ctx = ctx || gContext();
  /* Richtung nicht genannt: aus Start (oder aktuellem Wert) und Ziel ableiten */
  if(isObj(input) && input.richtung===undefined && ["gewicht","koerperwert","kraft","blutmarker"].indexOf(input.typ)>=0 && typeof input.ziel==="number"){
    var st0 = typeof input.start==="number" ? input.start : null;
    if(st0==null){ try{ var c0 = await gCurrent(input.typ, input.typ==="gewicht" ? "gewicht" : input.metrik, ctx); if(c0) st0 = c0.wert; }catch(e){} }
    if(st0!=null) input = Object.assign({}, input, {richtung: input.ziel<st0 ? "runter" : input.ziel>st0 ? "hoch" : "halten"});
  }
  /* Client-id wird nie übernommen; existiert sie schon, ist das ein Fehler (kein stilles Überschreiben) */
  if(isObj(input) && typeof input.id==="string" && input.id){
    var ex0 = await (await gStore()).doc("ziele/"+input.id).get();
    if(ex0.exists) throw new Error("Ziel existiert, update_goal verwenden");
  }
  var v = gValidate(input);
  if(!v.ok) throw new Error("Ziel abgelehnt: "+v.errors.join("; "));
  var doc = v.doc, bad = await gCheckMetric(doc, ctx);
  if(bad) throw new Error("Ziel abgelehnt: "+bad);
  if(!doc.einheit){
    var u0 = "";
    if(doc.typ==="blutmarker"){ var ms0 = await gKnownMetrics("blutmarker", ctx).catch(function(){ return []; }); var m0 = ms0.filter(function(m){ return m.id===doc.metrik; })[0]; u0 = (m0 && m0.unit) || ""; }
    else if(doc.typ==="gewicht" || doc.typ==="kraft") u0 = "kg";
    else if(doc.typ==="koerperwert") u0 = G_BODY[doc.metrik].unit;
    else if(doc.typ==="gewohnheit") u0 = "×/Woche";
    doc.einheit = u0;
  }
  if(doc.start==null && ["gewicht","koerperwert","kraft","blutmarker"].indexOf(doc.typ)>=0){
    var cur = await gCurrent(doc.typ, doc.metrik, ctx);
    if(cur){ doc.start = cur.wert; doc.startDatum = cur.stand; }
  }
  if(doc.start!=null && doc.ziel!=null && doc.richtung!=="halten"){
    if(doc.richtung==="runter" && doc.ziel>doc.start) throw new Error("Ziel abgelehnt: richtung runter, aber ziel ("+doc.ziel+") liegt über start ("+doc.start+")");
    if(doc.richtung==="hoch" && doc.ziel<doc.start) throw new Error("Ziel abgelehnt: richtung hoch, aber ziel ("+doc.ziel+") liegt unter start ("+doc.start+")");
  }
  var now = new Date().toISOString();
  doc.id = gNewId();
  doc.erstellt = now; doc.geaendert = now;
  var s = await gStore();
  await s.doc("ziele/"+doc.id).set(doc);
  BL.emit("goals", {op:"create", id:doc.id});
  return {id:doc.id, doc:doc, fortschritt: await gProgress(doc, ctx), dropped:v.dropped};
}
async function gUpdate(id, patch, ctx){
  ctx = ctx || gContext();
  if(typeof id!=="string" || !id) throw new Error("id fehlt");
  var s = await gStore(), snap = await s.doc("ziele/"+id).get();
  if(!snap.exists) throw new Error("Ziel nicht gefunden: "+id);
  var base = snap.data();
  if(!isObj(patch)) throw new Error("patch muss ein Objekt sein");
  var p = clone(patch), fixedDropped = [];
  ["typ","metrik"].forEach(function(k){ if(p[k]!==undefined && p[k]!==base[k]) fixedDropped.push(k+" (nicht änderbar – neues Ziel anlegen)"); delete p[k]; });
  delete p.id; delete p.erstellt;
  var v = gValidate(p, {partial:true, base:base});
  if(!v.ok) throw new Error("Änderung abgelehnt: "+v.errors.join("; "));
  v.dropped = fixedDropped.concat(v.dropped);
  var next = Object.assign({}, base, v.doc);
  if(v.doc.metrik!==undefined && v.doc.metrik!==base.metrik){ var bad = await gCheckMetric(next, ctx); if(bad) throw new Error("Änderung abgelehnt: "+bad); }
  /* Gesamtprüfung des Ergebnisses */
  var full = gValidate(next);
  if(!full.ok) throw new Error("Änderung abgelehnt: "+full.errors.join("; "));
  next = full.doc; next.id = id; next.erstellt = base.erstellt || next.erstellt || new Date().toISOString(); next.geaendert = new Date().toISOString();
  await s.doc("ziele/"+id).set(next);
  BL.emit("goals", {op:"update", id:id});
  return {id:id, doc:next, fortschritt: await gProgress(next, ctx), dropped:v.dropped};
}
async function gDelete(id){
  var s = await gStore();
  await s.doc("ziele/"+id).delete();
  try{
    var logs = rows(await s.collection("ziele_log").get()).filter(function(l){ return l.goalId===id; });
    await Promise.all(logs.map(function(l){ return s.doc("ziele_log/"+l.id).delete(); }));
  }catch(e){}
  BL.emit("goals", {op:"delete", id:id});
}
/** Manuelle Gewohnheit: Zähler der aktuellen Woche setzen (delta ±1) */
async function gBump(goal, delta){
  var s = await gStore(), kw = gWeekKey(gToday()), ref = s.doc("ziele_log/"+goal.id+"_"+kw), snap = await ref.get();
  var n = Math.max(0, Math.min(99, (snap.exists ? (num(snap.data().done)||0) : 0) + delta));
  await ref.set({goalId:goal.id, kw:kw, done:n, geaendert:new Date().toISOString()});
  BL.emit("goals", {op:"log", id:goal.id});
  return n;
}
/** Sortierung für Übersicht: Deadline zuerst (nächste vorn), dann kleinster Restabstand */
function gOverviewPick(items, max){
  var a = items.filter(function(x){ return x.g.status==="aktiv" && !x.ruht && x.p.prozent!=null; });
  a.sort(function(x,y){
    var dx = x.g.deadline || "9999-99-99", dy = y.g.deadline || "9999-99-99";
    if(dx!==dy) return dx<dy ? -1 : 1;
    return (100 - x.p.prozent) - (100 - y.p.prozent);
  });
  return a.slice(0, max||3);
}
/* Paket A (E14): Ziele eines ausgeblendeten Bereichs ruhen (nicht auf Heute, in der Liste unter „Ruht: Bereich ausgeblendet“); Daten und Status bleiben */
function gBereichAn(g){ try{ return !BL.bereiche || BL.bereiche.zielAn(g); }catch(e){ return true; } }
async function gLoadAll(){
  var ctx = gContext(), list = await gList();
  var items = await Promise.all(list.map(async function(g){ return {g:g, p:await gProgress(g, ctx), ruht:!gBereichAn(g)}; }));
  return {items:items, ctx:ctx};
}
function gCompact(g, p){
  return {id:g.id, titel:g.titel, typ:g.typ, metrik:g.metrik||undefined, richtung:g.richtung, status:g.status, start:g.start, ziel:g.ziel, einheit:g.einheit, deadline:g.deadline||undefined,
    haeufigkeit:g.haeufigkeit, tracking:g.tracking, notiz:g.notiz||undefined,
    aktuell:p.aktuell, prozent:p.prozent, trend:p.trend, quelle:p.quelle, stand:p.stand, restTage:p.restTage, erreicht:p.erreicht||undefined, hinweis:p.hinweis};
}

var GOAL_DOC = "Ziel-Dokument: {titel:string(<=80), typ:'gewicht'|'koerperwert'|'kraft'|'blutmarker'|'gewohnheit'|'frei', "+
  "metrik: gewicht='gewicht'; koerperwert='ruhepuls'|'hrv'|'schritte'|'schlaf_dauer'(in Stunden)|'tiefschlaf'(in Minuten); kraft=Übungsname exakt wie im Trainingslog (get_training); blutmarker=Marker-ID (z. B. 'hk','tt'); gewohnheit/frei: weglassen, "+
  "richtung:'runter'|'hoch'|'halten', start:Zahl|null (bei messbaren Typen automatisch mit dem aktuellen Wert belegt), ziel:Zahl, einheit:string, deadline:'JJJJ-MM-TT'|null, notiz:string, "+
  "nur gewohnheit: haeufigkeit:{proWoche:1–14}, tracking:'training'(zählt Trainingseinheiten)|'manuell'}. Unbekannte Felder werden verworfen.";

BL.goals = {
  types: G_TYPES, typeLabels: G_TYPE_LABEL, directions: G_DIRS, statuses: G_STATUS, bodyMetrics: G_BODY, docHelp: GOAL_DOC,
  validate: gValidate, progress: gProgress, current: gCurrent, list: gList, loadAll: gLoadAll, context: gContext,
  create: gCreate, update: gUpdate, remove: gDelete, bump: gBump, knownMetrics: gKnownMetrics, overviewPick: gOverviewPick, compact: gCompact,
  weekKey: gWeekKey, e1rm: gE1rm, bestE1rm: gBestE1rm, trainingCount: gTrainingCount, percent: gPercent,
  tools: function(){
    return [
      {name:"get_goals", description:"Die Ziele des Nutzers (Tab „Ziele“) mit automatisch berechnetem Fortschritt: Start, aktuell, Prozent, Trend, Quelle, Deadline. Standard nur aktive; mit alle=true auch erreichte, pausierte und verworfene. Bei Trainings- und Ernährungsplänen zuerst aufrufen. Zusätzlich stehen Freitext-Ziele im Profil (get_profile).",
        inputSchema:{type:"object", properties:{alle:{type:"boolean"}}},
        execute:async function(inp){
          var r = await gLoadAll();
          var sel = r.items.filter(function(x){ return (inp && inp.alle) || x.g.status==="aktiv"; }).map(function(x){ return gCompact(x.g, x.p); });
          var out = {anzahl:sel.length, ziele:sel};
          if(!sel.length) out.hinweis = "Keine strukturierten Ziele"+((inp && inp.alle) ? "" : " (aktiv)")+". Freitext-Ziele ggf. in get_profile.";
          return cap(out);
        }},
      {name:"create_goal", description:"Legt ein strukturiertes Ziel an. NUR nach ausdrücklicher Bestätigung des Nutzers. Wird validiert (ungültige Typen/Metriken werden abgelehnt), start wird bei messbaren Typen automatisch mit dem aktuellen Wert belegt. Liefert den Fortschritt zurück. Zielwerte für Blutmarker nie selbst vorschlagen, nur vom Nutzer genannte übernehmen. "+GOAL_DOC,
        inputSchema:{type:"object", properties:{doc:{type:"object", description:"Ziel-Dokument, siehe Beschreibung"}}, required:["doc"]},
        execute:async function(inp){
          var r = await gCreate(inp && inp.doc);
          return cap({ok:true, id:r.id, ziel:gCompact(r.doc, r.fortschritt), verworfene_felder:r.dropped.length ? r.dropped : undefined, hinweis:"Das Ziel erscheint im Tab „Ziele“ und in der Übersicht."});
        }},
      {name:"update_goal", description:"Ändert ein bestehendes Ziel (Felder wie bei create_goal, auch status: 'aktiv'|'erreicht'|'pausiert'|'verworfen'). NUR nach Bestätigung des Nutzers; typ lässt sich nicht ändern. id aus get_goals.",
        inputSchema:{type:"object", properties:{id:{type:"string"}, patch:{type:"object", description:"zu ändernde Felder"}}, required:["id","patch"]},
        execute:async function(inp){
          var r = await gUpdate(inp && inp.id, inp && inp.patch);
          return cap({ok:true, ziel:gCompact(r.doc, r.fortschritt), verworfene_felder:r.dropped.length ? r.dropped : undefined});
        }}
    ];
  }
};

/* ---------- Darstellung (geteilt von Tab und Übersicht) ---------- */
function gEsc(s){ return String(s==null?"":s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];}); }
function gLoc(){ try{ return (BL.i18n && BL.i18n.locale && BL.i18n.locale()) || "de-DE"; }catch(e){ return "de-DE"; } }
function gNum(x){ return x==null ? "–" : (Math.round(x*100)/100).toLocaleString(gLoc(), {maximumFractionDigits:2}); }
function gUnit(g){ return g.einheit ? " "+(g.einheit==="Schritte" ? gT("Schritte") : g.einheit) : ""; }   /* Einheit der Schritt-Ziele übersetzen, sonst Text wie gespeichert */
/** Trend als {pfeil, text, gut:true|false|null} */
function gTrend(g, p){
  if(p.trend==null) return {pfeil:"", text:"", gut:null};
  var t = p.trend, flat = Math.abs(t) < 0.05;
  var pfeil = flat ? "→" : t>0 ? "↑" : "↓";
  var gut = null;
  if(!flat){ if(g.richtung==="runter") gut = t<0; else if(g.richtung==="hoch") gut = t>0; }
  return {pfeil:pfeil, text:flat?"±0":(t>0?"+":"")+gNum(t), gut:gut};   /* H-12: flacher Trend heißt „±0“, nie „-0“ */
}
/* Anzeigetexte über BL.t (Schlüssel = deutscher Text, Übersetzungen in src/i18n/parts/zl.<lang>.json); ohne i18n bleibt der deutsche Text */
function gT(k, p){ try{ return BL.t ? BL.t(k, p) : k; }catch(e){ return k; } }
function gDeadline(g, p){
  if(!g.deadline) return null;
  var d = p.restTage, txt = (BL.i18n && BL.i18n.date) ? BL.i18n.date(g.deadline) : gFmtDate(g.deadline)+g.deadline.slice(0,4);
  var rest = d==null ? "" : d<0 ? gT("{n, plural, one {seit # Tag überfällig} other {seit # Tagen überfällig}}", {n: -d}) : d===0 ? gT("heute fällig") : gT("{n, plural, one {noch # Tag} other {noch # Tage}}", {n: d});
  return {text:txt+" · "+rest, overdue: d!=null && d<0 && g.status==="aktiv"};
}
function gBarHtml(g, p){
  if(p.prozent==null) return "";
  var cls = p.erreicht ? " done" : "";
  return '<div class="gbar'+cls+'" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+p.prozent+'" aria-label="Fortschritt '+gEsc(g.titel)+'"><i style="width:'+p.prozent+'%"></i></div>';
}
/** Wertezeile „Start → Aktuell → Ziel“ */
function gValsHtml(g, p){
  if(g.typ==="frei") return "";
  if(g.typ==="gewohnheit"){
    var n = g.haeufigkeit ? g.haeufigkeit.proWoche : 0;
    return '<div class="gvals"><b class="num">'+(p.aktuell==null?"–":p.aktuell)+' / '+n+'</b><span>pro Woche</span></div>';
  }
  var tr = gTrend(g, p), u = gUnit(g);
  return '<div class="gvals"><span class="num">'+(g.start!=null ? gNum(g.start) : "–")+'</span><span class="arr">→</span>'+
    '<b class="num">'+gNum(p.aktuell)+u+'</b>'+(tr.pfeil ? ' <span class="tr '+(tr.gut===true?"good":tr.gut===false?"bad":"")+'" title="Veränderung zur Vorperiode">'+tr.pfeil+' '+tr.text+'</span>' : '')+
    '<span class="arr">→</span><span class="num">'+(g.richtung==="halten" ? "±2 % um " : "")+gNum(g.ziel)+u+'</span></div>';
}
function gQuelle(p){ return p.quelle ? gEsc(p.quelle)+(p.stand ? ", Stand "+gFmtDate(p.stand) : "") : ""; }

/* ---------- Übersicht: Abschnitt „Ziele“ ---------- */
var ovGoalsTimer = null, ovGoalsSeq = 0;
async function renderOvGoals(){
  var seq = ++ovGoalsSeq;
  try{
    var root = BL.nav && BL.nav.root && BL.nav.root("ov"); if(!root) return;
    var box = root.getElementById("ziele-ov"); if(!box) return;
    var c = BL.config.get();
    if(c.overview.sections.ziele===false) return;
    var all = await gLoadAll();
    if(seq!==ovGoalsSeq) return;
    all.items = all.items.filter(function(x){ return !x.ruht; });
    var pick = gOverviewPick(all.items, 3), active = all.items.filter(function(x){ return x.g.status==="aktiv"; }).length;
    if(!all.items.length){ box.innerHTML = '<p class="gempty">Noch keine Ziele. <a href="#ziele" data-goto="ziele">Ziel anlegen</a></p>'; }
    else if(!pick.length){ box.innerHTML = '<p class="gempty">'+gEsc(gT("Keine aktiven Ziele mit Fortschritt."))+' <a href="#ziele" data-goto="ziele">'+gEsc(gT("Zu den Zielen"))+'</a></p>'; }
    else {
      box.innerHTML = '<div class="gov">'+pick.map(function(x){
        var g = x.g, p = x.p, dl = gDeadline(g, p);
        var line = g.typ==="gewohnheit" ? (p.aktuell+" / "+g.haeufigkeit.proWoche+" diese Woche") : (gNum(p.aktuell)+gUnit(g)+" → "+gNum(g.ziel)+gUnit(g));
        return '<a class="gline" href="#ziele" data-goto="ziele"><span class="gt">'+gEsc(g.titel)+'</span><span class="gv num">'+gEsc(line)+'</span>'+gBarHtml(g, p)+
          '<span class="gm">'+(p.hinweis ? gEsc(gT(p.hinweis))+(dl?" · ":"") : "")+(dl ? gEsc(dl.text) : "")+(!p.hinweis && !dl ? gEsc(p.quelle) : "")+'</span></a>';
      }).join("")+'</div>'+(active>pick.length ? '<p class="gmore"><a href="#ziele" data-goto="ziele">'+gEsc(gT("Alle {n} aktiven Ziele", {n: active}))+'</a></p>' : '');
    }
    BL.config.applyOverview();
  }catch(e){ console.warn("Ziele-Übersicht", e); }
}
function scheduleOvGoals(){ clearTimeout(ovGoalsTimer); ovGoalsTimer = setTimeout(renderOvGoals, 60); }
BL.on("view", function(t){ if(t==="uebersicht") scheduleOvGoals(); });
BL.on("goals", scheduleOvGoals);
BL.on("config", scheduleOvGoals);
BL.on("bereiche:changed", scheduleOvGoals);

Object.assign(BL.goals, {esc:gEsc, num:gNum, unit:gUnit, trend:gTrend, deadline:gDeadline, barHtml:gBarHtml, valsHtml:gValsHtml, quelle:gQuelle, fmtDate:gFmtDate, renderOverview:renderOvGoals,
  today:gToday, parseNum:function(s){ if(s==null) return null; var t = String(s).trim().replace(",","."); if(!t) return null; var n = Number(t); return isFinite(n) ? n : NaN; }});

