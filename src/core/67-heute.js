/* ===================================================================
   BL.heute – reine Rechenhilfen für „Heute“ als Tagesuhr (Design 2.0, Stufe D2, docs/PLAN-2.0-DESIGN-D2.md). Kein DOM, kein Zustand, getestet in test/unit/heute2.spec.mjs.
   BL.heute.ZEIT_DEF                 Vorgaben der üblichen Zeiten (Text "HH:MM"; abend null = Bettzeit minus 3 h)
   BL.heute.TAGESUHR_KEYS            Schlüssel der Einstellung config/ui.tagesuhr.zeiten
   BL.heute.bettMedian(starts)       Median der Bettzeiten (Epoch-ms oder Minuten seit Mitternacht; die letzten 14) in Minuten, über Mitternacht gerechnet; NaN ohne Werte
   BL.heute.zeiten(cfg, bettMin)     Lage der Punkte in Minuten: {morgens, mittags, abend, checkin, ernaehrung, training, schlafen}; ohne Bettzeit 22:30
   BL.heute.paketZeit(name, Z)       Minute eines Einnahme-Pakets: Morgens, Mittags, Sleep (Abend) feste Zeiten; Pre-Workout 30 min vor, Post Workout 60 min nach dem Training; weitere nach Name (morgen, mittag, sonst Abend)
   BL.heute.lockerTage(empfehlung)   Zahl der Tage, wenn die HRV-Regel der Erholung greift („Heute nur locker trainieren … seit n Tagen“), sonst null; dieselbe Regel nutzt Körper › Erholung (Kopfsatz)
   BL.heute.satz(inp)                Antwort-Satz nach den Regeln des Plans (erste zutreffende gewinnt) -> {art, satz, grund}; die Einstufung kommt von außen (Score und Hinweis der bestehenden Logik).
                                     Paket A (A-5): inp.gesundheit / inp.training (false = Bereich aus), inp.offen / inp.gesamt (Tagespunkte), inp.schlafText
   BL.heute.buendeln(punkte, groesse, treffer?)  Marken, deren Trefferflächen (44 px) sich überdecken, zu einer Marke mit Zähler -> [{zeit, n, punkte}]
   BL.heute.sortieren(punkte)        Zeitliste: offene und Schlaf in Zeitfolge, erledigte durchgestrichen nach unten
   BL.heute.naechster(punkte)        frühester offener Tagespunkt (Schlafen zählt nicht; Punkte mit ohneZeit nur zuletzt), sonst null
   =================================================================== */
(function(){
  "use strict";
  var DM = BL.dialMath, DAY = 1440, BETT_DEF = 22 * 60 + 30;
  var ZEIT_DEF = {morgens: "09:00", mittags: "13:00", abend: null, checkin: "09:00", ernaehrung: "20:00", training: "17:00"};
  var TAGESUHR_KEYS = ["morgens", "mittags", "abend", "checkin", "ernaehrung", "training"];
  function mod(m){ return ((m % DAY) + DAY) % DAY; }

  function bettMedian(starts){
    var m = [];
    (Array.isArray(starts) ? starts : []).slice(-14).forEach(function(s){
      var v = NaN;
      if(typeof s === "number" && isFinite(s)) v = s > 100000 ? (function(){ var d = new Date(s); return d.getHours() * 60 + d.getMinutes(); })() : mod(s);
      if(!isNaN(v)) m.push(v < 720 ? v + DAY : v);   /* Nächte nach Mitternacht hinten anhängen (23:30 und 00:20 liegen nah beieinander) */
    });
    if(!m.length) return NaN;
    m.sort(function(a, b){ return a - b; });
    var n = m.length, med = n % 2 ? m[(n - 1) / 2] : (m[n / 2 - 1] + m[n / 2]) / 2;
    return mod(Math.round(med));
  }
  function zeiten(cfg, bettMin){
    var z = (cfg && cfg.tagesuhr && cfg.tagesuhr.zeiten) || {}, out = {};
    var bett = typeof bettMin === "number" && isFinite(bettMin) ? mod(bettMin) : BETT_DEF;
    TAGESUHR_KEYS.forEach(function(k){
      if(k === "abend" && !z.abend){ out.abend = mod(bett - 180); return; }
      var v = DM.toMin(z[k] || ZEIT_DEF[k]);
      out[k] = isNaN(v) ? DM.toMin(ZEIT_DEF[k]) : v;
    });
    out.schlafen = bett;
    return out;
  }
  function paketZeit(name, Z){
    var s = String(name == null ? "" : name).normalize("NFC").toLowerCase();
    if(s === "morgens") return Z.morgens;
    if(s === "mittags") return Z.mittags;
    if(s === "sleep") return Z.abend;
    if(s === "pre-workout") return mod(Z.training - 30);
    if(s === "post workout") return mod(Z.training + 60);
    if(/morgen|fr(ü|ue)h/.test(s)) return Z.morgens;
    if(/mittag/.test(s)) return Z.mittags;
    return Z.abend;
  }
  /* Antwort-Satz. inp: {datenStunden, abrufTage, band, empfehlung, trainingstag, trainiert, keinPlan, titel, naechste}
     Reihenfolge (Plan D2): Daten alt -> Erholung niedrig -> Erholung normal und HRV-Hinweis „locker“ -> Trainingstag -> frei. Ohne Einstufung gilt der neutrale Satz. */
  /* Weder Gesundheit noch Training (oder keine Einstufung): offene Punkte des Tages */
  function offenSatz(inp){
    var n = typeof inp.offen === "number" ? inp.offen : 0, g = typeof inp.gesamt === "number" ? inp.gesamt : n;
    if(n > 0) return {art: "offen", satz: "heute2.satz.offen", grund: null, n: n};
    if(g > 0) return {art: "erledigt", satz: "heute2.satz.erledigt", grund: null};
    return {art: "nichts", satz: "heute2.satz.nichts", grund: null};
  }
  function lockerTage(emp){
    emp = String(emp || "");
    if(!/^Heute nur locker trainieren/.test(emp)) return null;
    var m = /seit (\d+) Tagen/.exec(emp);
    return m ? +m[1] : 2;
  }
  function satz(inp){
    inp = inp || {};
    /* Paket A (A-5): je nach eingeschalteten Bereichen. gesundheit und training gelten als an, solange sie nicht false sind (alle an = wie bisher). */
    var gOn = inp.gesundheit !== false, tOn = inp.training !== false;
    if(!gOn && tOn){
      /* Training ohne Gesundheit: nur trainieren und frei, kein „Daten abrufen“, kein Erholungs-Satz */
      if(inp.trainingstag && !inp.trainiert) return {art: "trainieren", satz: "heute2.satz.trainieren", grund: inp.titel ? {raw: inp.titel} : {key: "heute2.grund.training"}};
      return {art: "frei", satz: "heute2.satz.frei", grund: inp.trainiert ? {key: "heute2.grund.trainiert"} : inp.naechste ? {key: "heute2.grund.naechste", p: {x: inp.naechste}} : {key: "heute2.grund.frei"}};
    }
    if(gOn && !tOn){
      /* Gesundheit ohne Training: Daten alt, dann das Erholungsband; Grund aus den Werten (Erholung, Schlaf), keine Empfehlung */
      if(typeof inp.datenStunden === "number" && inp.datenStunden > 36) return {art: "abrufen", satz: "heute2.satz.abrufen", grund: {key: "heute2.grund.abrufen", p: {n: Math.max(1, inp.abrufTage == null ? Math.floor(inp.datenStunden / 24) : inp.abrufTage)}}};
      var sc2 = typeof inp.score === "number" && isFinite(inp.score) ? Math.round(inp.score) : null;
      var bandKey = {rot: "niedrig", gelb: "mittel", gruen: "gut"}[inp.band];
      if(bandKey){
        var mitSchlaf = typeof inp.schlafText === "string" && inp.schlafText;
        return {art: "erholung-" + bandKey, satz: "heute2.satz.erholung." + bandKey,
          grund: sc2 == null ? null : mitSchlaf ? {key: "heute2.grund.erholung.schlaf", p: {score: sc2, schlaf: inp.schlafText}} : {key: "heute2.grund.erholung", p: {score: sc2}}};
      }
      return offenSatz(inp);
    }
    if(!gOn && !tOn) return offenSatz(inp);
    if(typeof inp.datenStunden === "number" && inp.datenStunden > 36) return {art: "abrufen", satz: "heute2.satz.abrufen", grund: {key: "heute2.grund.abrufen", p: {n: Math.max(1, inp.abrufTage == null ? Math.floor(inp.datenStunden / 24) : inp.abrufTage)}}};
    /* Einstufung nur aus der bestehenden Empfehlung (pz): „Heute nur locker trainieren“ gilt in jedem Band, auch bei „rot“; eine Pause empfiehlt die bestehende Logik nie.
       Band „rot“ ohne HRV-Regel heißt dort „Intensität reduzieren“. Der Grund entsteht aus den Werten (Erholung, Tage), nicht aus dem gekürzten Empfehlungstext. */
    var sc = typeof inp.score === "number" && isFinite(inp.score) ? Math.round(inp.score) : null;
    var n = lockerTage(inp.empfehlung);
    if(n != null){
      return {art: "locker", satz: "heute2.satz.locker", grund: {key: sc != null ? "heute2.grund.locker" : "heute2.grund.locker0", p: {score: sc, n: n}}};
    }
    if(inp.band === "rot") return {art: "reduzieren", satz: "heute2.satz.reduzieren", grund: {key: sc != null ? "heute2.grund.reduzieren" : "heute2.grund.reduzieren0", p: {score: sc}}};
    if(inp.trainingstag && !inp.trainiert) return {art: "trainieren", satz: "heute2.satz.trainieren", grund: inp.titel ? {raw: inp.titel} : {key: "heute2.grund.training"}};
    return {art: "frei", satz: "heute2.satz.frei", grund: inp.trainiert ? {key: "heute2.grund.trainiert"} : inp.naechste ? {key: "heute2.grund.naechste", p: {x: inp.naechste}} : {key: "heute2.grund.frei"}};
  }
  /* Abstand zweier Zeiten auf der Uhr in Grad (kürzester Weg) */
  function grad(a, b){ var d = Math.abs(mod(a) - mod(b)); return Math.min(d, DAY - d) * 360 / DAY; }
  /* Mindestwinkel, bei dem sich zwei Marken mit Trefferfläche `treffer` px nicht berühren: Sehne auf dem Radius 120/310 der Uhrbreite */
  function minGrad(groesse, treffer){
    var R = 120 * (groesse || 310) / 310, t = treffer || 44;
    return 2 * Math.asin(Math.min(1, (t / 2) / R)) * 180 / Math.PI;
  }
  function buendeln(punkte, groesse, treffer){
    var list = (punkte || []).filter(function(p){ return p && !isNaN(DM.toMin(p.zeit)); }).map(function(p){ return {zeit: mod(DM.toMin(p.zeit)), p: p}; })
      .sort(function(a, b){ return a.zeit - b.zeit; });
    if(!list.length) return [];
    var lim = minGrad(groesse, treffer), cl = [[list[0]]];
    for(var i = 1; i < list.length; i++){
      var last = cl[cl.length - 1];
      if(grad(last[last.length - 1].zeit, list[i].zeit) < lim) last.push(list[i]); else cl.push([list[i]]);
    }
    if(cl.length > 1){   /* über Mitternacht: letzte und erste Gruppe zusammenlegen */
      var f = cl[0], l = cl[cl.length - 1];
      if(grad(l[l.length - 1].zeit, f[0].zeit) < lim){ cl.pop(); cl.splice(0, 1, l.concat(f)); }
    }
    var out = [];
    cl.forEach(function(g){
      /* Lage = Mittel der Zeiten, relativ zum ersten Punkt gerechnet (Gruppen über Mitternacht) */
      var base = g[0].zeit, sum = 0;
      g.forEach(function(x){ var d = x.zeit - base; if(d > DAY / 2) d -= DAY; else if(d < -DAY / 2) d += DAY; sum += d; });
      out.push({zeit: mod(Math.round(base + sum / g.length)), n: g.length, punkte: g.map(function(x){ return x.p; })});
    });
    out.sort(function(a, b){ return a.zeit - b.zeit; });
    return out;
  }
  function sortieren(punkte){
    var list = (punkte || []).slice(), ix = {};
    list.forEach(function(p, i){ ix[i] = i; p.__i = i; });
    list.sort(function(a, b){
      var ea = a.zustand === "erledigt" ? 1 : 0, eb = b.zustand === "erledigt" ? 1 : 0;
      return ea - eb || a.zeit - b.zeit || a.__i - b.__i;
    });
    list.forEach(function(p){ delete p.__i; });
    return list;
  }
  function naechster(punkte){
    var best = null, spaet = null;
    (punkte || []).forEach(function(p){
      if(!p || p.zustand !== "offen" || p.art === "schlafen") return;
      if(p.ohneZeit){ if(!spaet) spaet = p; return; }   /* Paket A (E17): Pflege ohne feste Tageszeit nur, wenn kein Punkt mit Uhrzeit offen ist */
      if(!best || p.zeit < best.zeit) best = p;
    });
    return best || spaet;
  }
  BL.heute = {ZEIT_DEF: ZEIT_DEF, TAGESUHR_KEYS: TAGESUHR_KEYS, BETT_DEF: BETT_DEF, bettMedian: bettMedian, zeiten: zeiten, paketZeit: paketZeit, lockerTage: lockerTage, satz: satz, minGrad: minGrad, buendeln: buendeln, sortieren: sortieren, naechster: naechster};
})();
