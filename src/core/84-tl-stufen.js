/* ===================================================================
   BL.tlStufen – Gewichtsstufen von Trainingsgeräten automatisch ermitteln (Paket „Stufen-Auto“, docs/PLAN-STUFEN-AUTO.md, Abschnitt 4 bis 6).
   Reine Logik ohne DOM und ohne Zustand; das Trainingsmodul (src/modules/tl/script.js) und das Coach-Werkzeug propose_geraetestufen (core/41-tools-write.js)
   rufen sie auf. Nutzt BL.tlSaetze.kindOf. Getestet in test/unit/tlstufen.spec.mjs und test/unit/stufen-werkzeug.spec.mjs.
   Daten (alles in config/plan): plan.catalog[Übung].{stack, addon, step, base, max, device, stufenQ, stufenG} und plan.stufen = {fragen, g:{Schlüssel:{fest, nein, gefragt, spaeter, still, log}}}.
   Geschätzt wird live und nie gespeichert; gespeichert wird nur, was der Nutzer bestätigt, einträgt oder importiert.
   BL.tlStufen.schluessel(name, katalog)   Gerätegruppe (stufenG) oder der Name
   BL.tlStufen.mitglieder(schluessel, katalog)   Übungsnamen der Gruppe
   BL.tlStufen.frei(name, katalog)         true, wenn die Übung keine Gerätestufen hat (Kurzhantel, Band, Körpergewicht, Zeit)
   BL.tlStufen.werte(schluessel, sessions, katalog, nein)   [{kg, tage, beleg, ids, haupt, drop}]
   BL.tlStufen.schaetze(werte, {fest})     {liste, schritt, form, sicherheit, ausreisser, oben}
   BL.tlStufen.optionen({name, plan, sessions})   {liste|null, quelle, sicherheit, schritt, ausreisser, oben, form}
   BL.tlStufen.nach({plan, sessions, aktuell, jetzt, bereich})   {plan|null, aenderungen, frage|null}
   BL.tlStufen.offen(plan, sessions)       offene Fragen [{schluessel, name, nach, vorschlag}]
   BL.tlStufen.antwort / spaeter / still / fragenAus   Antworten auf die Frage
   BL.tlStufen.setze(plan, namen, stufen, q, t, sid)   Stufen eintragen/entfernen (Blatt, Coach), schreibt log
   BL.tlStufen.gruppe(plan, namen, gruppe, t)          Übungen einer Gerätegruppe zuordnen (null = eigenes Gerät)
   BL.tlStufen.zurueck(plan, schluessel) / zurueckEinheit(plan, sid)   Rücknahme
   BL.tlStufen.lies(eingabe, opt)          Eingabe (Text oder Objekt) prüfen -> {stack | step/base/max, addon, geraet, warn} | {fehler}
   =================================================================== */
(function(){
  "use strict";
  var MAX_FEST = 60, MAX_NEIN = 30, MAX_LOG = 3, LB = 0.45359237;
  function clone(o){ return JSON.parse(JSON.stringify(o)); }
  function r05(x){ return Math.round(x * 20) / 20; }
  function r2(x){ return Math.round(x * 100) / 100; }
  function r1(x){ return Math.round(x * 10) / 10; }
  function tol(kg){ return Math.max(0.3, 0.01 * kg); }
  function eintrag(katalog, name){ return katalog && Object.prototype.hasOwnProperty.call(katalog, name) && katalog[name] && typeof katalog[name] === "object" ? katalog[name] : null; }
  function katOf(plan){ return (plan && plan.catalog) || {}; }
  function uniqSorted(a){ var o = {}; a.forEach(function(v){ o[String(v)] = v; }); return Object.keys(o).map(function(k){ return o[k]; }).sort(function(x, y){ return x - y; }); }

  /* ---------- Gruppen und freie Gewichte ---------- */
  function schluessel(name, katalog){ var c = eintrag(katalog, name); return (c && typeof c.stufenG === "string" && c.stufenG) ? c.stufenG : name; }
  function mitglieder(key, katalog){
    var out = [];
    Object.keys(katalog || {}).forEach(function(n){ var c = katalog[n]; if(c && typeof c === "object" && c.stufenG === key) out.push(n); });
    if(!out.length) out.push(key);
    return out;
  }
  var FREI_NAME = /kurzhantel|langhantel|kettlebell/i;
  function kindOf(name, katalog){ return BL.tlSaetze ? BL.tlSaetze.kindOf(name, katalog) : ((eintrag(katalog, name) || {}).kind || "kg"); }
  function frei(name, katalog){
    var c = eintrag(katalog, name);
    if(kindOf(name, katalog) !== "kg") return true;
    if(c && c.home) return true;
    if(!(c && c.kind) && FREI_NAME.test(name)) return true;
    return false;
  }
  function sessOk(s){ return !!s && !s.fake && !s.fremd && !s.quick && s.loc !== "home"; }

  /* ---------- Beobachtungen (4.1) ---------- */
  function werte(key, sessions, katalog, nein){
    var names = mitglieder(key, katalog), map = {}, sperr = {};
    (nein || []).forEach(function(v){ sperr[r05(v)] = 1; });
    function ein(k, sid, beleg, haupt){
      k = r05(k); if(!(k > 0) || sperr[k]) return;
      var w = map[k]; if(!w) w = map[k] = {kg: k, ids: {}, bids: {}, haupt: false, hauptAny: false};
      w.ids[sid] = 1; if(beleg){ w.bids[sid] = 1; if(haupt) w.haupt = true; } if(haupt) w.hauptAny = true;
    }
    (sessions || []).forEach(function(s, si){
      if(!sessOk(s)) return;
      var sid = s.id != null ? s.id : "i" + si;
      (s.ex || []).forEach(function(e){
        if(!e || e.skipped || e.warmup || names.indexOf(e.name) < 0 || frei(e.name, katalog)) return;
        (e.sets || []).forEach(function(z){
          if(!z || !z.done || z.tag === "W" || z.mini) return;
          var tg = z.tg && z.tg.kg != null ? Number(z.tg.kg) : NaN, k = Number(z.kg);
          if(isFinite(k) && k > 0) ein(k, sid, !isFinite(tg) || Math.abs(k - tg) > 0.04, true);
          (z.drops || []).forEach(function(d, j){
            var dk = Number(d && d.kg); if(!isFinite(dk) || dk <= 0) return;
            var td = z.tg && z.tg.drops && z.tg.drops[j] && z.tg.drops[j].kg != null ? Number(z.tg.drops[j].kg) : NaN;
            ein(dk, sid, !isFinite(td) || Math.abs(dk - td) > 0.04, false);
          });
        });
      });
    });
    return Object.keys(map).map(function(k){
      var w = map[k], b = Object.keys(w.bids);
      return {kg: w.kg, tage: Object.keys(w.ids).length, beleg: b.length, ids: b, haupt: w.haupt, drop: !w.hauptAny};
    }).sort(function(a, b){ return a.kg - b.kg; });
  }

  /* ---------- Stufen finden (4.2) ---------- */
  function onGrid(v, s, g){ var x = (v - s) / g; return Math.abs(x - Math.round(x)) * g <= tol(v) + 1e-9; }
  function nahe(list, v){ for(var i = 0; i < list.length; i++) if(Math.abs(list[i] - v) <= tol(v) + 1e-9) return list[i]; return null; }
  /* gleichmäßiges Raster mit Zwischenstufen: {g, s} oder null. Bedingungen: alle belegten Werte auf dem Raster, mindestens eine Lücke von zwei Schritten
     (sonst gäbe es keine Zwischenstufe), mindestens die Hälfte der Rasterpunkte zwischen kleinstem und größtem Wert belegt. Nur beobachtete Abstände ab 1 kg als Schritt. */
  function raster(B){
    if(B.length < 3) return null;
    var v = B.map(function(x){ return x.kg; }), gaps = [], gs = {};
    for(var i = 1; i < v.length; i++){ var d = r05(v[i] - v[i - 1]); gaps.push(d); if(d >= 1) gs[d] = 1; }
    var cands = Object.keys(gs).map(Number).sort(function(a, b){ return b - a; });
    var s0 = B.slice().sort(function(a, b){ return b.tage - a.tage || a.kg - b.kg; })[0].kg;
    for(var c = 0; c < cands.length; c++){
      var g = cands[c], ok = true, zw = false;
      for(var j = 0; j < v.length && ok; j++) if(!onGrid(v[j], s0, g)) ok = false;
      if(!ok) continue;
      for(var q = 0; q < gaps.length; q++) if(gaps[q] / g >= 1.5) zw = true;
      if(!zw) continue;
      var lo = v[0], hi = v[v.length - 1], k0 = Math.ceil((lo - s0) / g - 0.05), k1 = Math.floor((hi - s0) / g + 0.05), n = 0, got = 0;
      for(var k = k0; k <= k1; k++){ n++; if(nahe(v, s0 + k * g) != null) got++; }
      if(n && got / n >= 0.5) return {g: g, s: s0};
    }
    return null;
  }
  /* Schritt nach oben: bei drei fast gleichen obersten Abständen (innerhalb 15 %) ihr Median, sonst der oberste Abstand */
  function stepUp(v){
    var gaps = []; for(var i = 1; i < v.length; i++) gaps.push(v[i] - v[i - 1]);
    var last = gaps.slice(-3);
    if(last.length === 3){ var mx = Math.max.apply(null, last), mn = Math.min.apply(null, last);
      if(mx > 0 && mx - mn <= 0.15 * mx + 1e-9) return last.slice().sort(function(a, b){ return a - b; })[1]; }
    return last[last.length - 1];
  }
  /* Liste aus den belegten Werten B und der Form (rs = Raster oder null); Rasterpunkte nehmen den belegten Wert, wo es einen gibt */
  function listeAus(B, rs, cap){
    var v = B.map(function(x){ return x.kg; }), out = [], su, sd, i;
    if(rs){
      su = sd = rs.g;
      var k0 = Math.ceil((v[0] - rs.s) / rs.g - 0.05), k1 = Math.floor((v[v.length - 1] - rs.s) / rs.g + 0.05);
      for(var k = k0; k <= k1; k++){ var p = r05(rs.s + k * rs.g), b = nahe(v, p); out.push(b != null ? b : p); }
    } else { out = v.slice(); su = stepUp(v); sd = v[1] - v[0]; }
    if(cap) su = Math.min(cap, su);
    var top = out[out.length - 1], bot = out[0];
    for(i = 1; i <= 6; i++) out.push(r05(top + su * i));
    for(i = 1; i <= 3; i++){ var w = r05(bot - sd * i); if(w > 0) out.unshift(w); }
    return {liste: uniqSorted(out), schritt: r05(su)};
  }
  function schaetze(w, opt){
    var fest = ((opt && opt.fest) || []).map(function(x){ return r05(+x); }).filter(function(x){ return x > 0; });
    var bel = (w || []).filter(function(x){ return x.beleg >= 1; }).map(function(x){ return {kg: x.kg, tage: x.tage, beleg: x.beleg, ids: (x.ids || []).slice(), haupt: !!x.haupt}; });
    fest.forEach(function(f){
      var e = null; bel.forEach(function(x){ if(Math.abs(x.kg - f) <= tol(f)) e = x; });
      if(e){ e.beleg = Math.max(e.beleg, 2); e.haupt = true; e.ids.push("fest"); } else bel.push({kg: f, tage: 1, beleg: 2, ids: ["fest"], haupt: true});
    });
    bel.sort(function(a, b){ return a.kg - b.kg; });
    var strong = bel.filter(function(x){ return x.beleg >= 2; }), singles = bel.filter(function(x){ return x.beleg < 2; }), B, kand = [];
    if(strong.length < 3) B = bel;                       /* ST-4: Kandidatenregel erst ab drei starken Werten (bei zwei starken Werten, z. B. Pulldown eng + mittel als ein Gerät, fielen echte Stufen heraus) */
    else {
      /* Werte aus nur einer Einheit: auf den Stufen (oder deren Fortsetzung) zählen sie sofort, daneben sind sie erst Kandidat */
      var l0 = listeAus(strong, raster(strong)).liste;
      B = strong.slice(); singles.forEach(function(x){ if(nahe(l0, x.kg) != null) B.push(x); else kand.push(x.kg); });
      B.sort(function(a, b){ return a.kg - b.kg; });
    }
    var res = {liste: null, schritt: null, form: null, sicherheit: 0, ausreisser: [], oben: null};
    if(B.length >= 2){
      var rs = raster(B), idsAll = {}, nHaupt = 0;
      B.forEach(function(x){ x.ids.forEach(function(i){ idsAll[i] = 1; }); if(x.haupt) nHaupt++; });
      var einheiten = Object.keys(idsAll).length, nB = B.length, sic = 0;
      if(nB >= 4 && rs && einheiten >= 3) sic = 3; else if(nB >= 3 && einheiten >= 2) sic = 2; else if(nHaupt >= 2) sic = 1;
      if(sic > 0){
        var la = listeAus(B, rs, sic === 1 ? 10 : 0);
        res.liste = la.liste; res.schritt = la.schritt; res.form = rs ? "gleich" : "liste"; res.sicherheit = sic;
        var topB = B[B.length - 1].kg, nxt = null;
        for(var i = 0; i < la.liste.length; i++) if(la.liste[i] > topB + 0.05){ nxt = la.liste[i]; break; }
        res.oben = {nach: topB, vorschlag: nxt, sicher: !!(rs && sic === 3)};
        res.belegt = B.map(function(x){ return x.kg; });
      }
    }
    var aus = kand.slice();
    (w || []).forEach(function(x){ if(x.beleg === 0 && (!res.liste || nahe(res.liste, x.kg) == null) && aus.indexOf(x.kg) < 0) aus.push(x.kg); });
    res.ausreisser = aus.sort(function(a, b){ return a - b; });
    return res;
  }

  /* ---------- Rangfolge (4.4) ---------- */
  function stackListe(c){
    var ad = (c.addon && c.addon.length) ? c.addon : [0], o = {};
    c.stack.forEach(function(k){ ad.forEach(function(a){ o[Math.round((k + a) * 100) / 100] = 1; }); });
    return Object.keys(o).map(Number).sort(function(a, b){ return a - b; });
  }
  function stufenState(plan, key){ var g = plan && plan.stufen && plan.stufen.g && plan.stufen.g[key]; return g && typeof g === "object" ? g : {}; }
  function rasterPunkte(c, fest){
    var st = c.step, lo = c.base || 0, hi = c.max != null ? c.max : (Math.max.apply(null, fest.concat([lo])) + 8 * st), o = [];
    for(var k = 0; lo + k * st <= hi + 1e-6 && k < 400; k++){ var p = r2(lo + k * st); if(p > 0) o.push(p); }
    return o;
  }
  function optionen(a){
    var plan = a.plan, katalog = katOf(plan), name = a.name, c = eintrag(katalog, name) || {};
    var res = {liste: null, quelle: "keine", sicherheit: 0, schritt: null, ausreisser: [], oben: null, form: null};
    if(frei(name, katalog)){ res.quelle = "frei"; return res; }
    var key = schluessel(name, katalog), g = stufenState(plan, key), fest = (g.fest || []).map(Number), nein = (g.nein || []).map(Number);
    function ohneNein(l){ return nein.length ? l.filter(function(v){ return nein.every(function(n){ return Math.abs(n - v) > 0.04; }); }) : l; }
    if(c.stack && c.stack.length){
      var l = stackListe(c); fest.forEach(function(f){ l.push(r2(f)); });
      res.liste = ohneNein(uniqSorted(l)); res.quelle = "liste"; return res;
    }
    if(c.step && c.stufenQ){
      res.quelle = "raster";
      if(fest.length){ var pl = rasterPunkte(c, fest); fest.forEach(function(f){ pl.push(r2(f)); }); res.liste = ohneNein(uniqSorted(pl)); }
      return res;
    }
    var vor = !!(c.step || c.base || c.max), e = schaetze(werte(key, a.sessions, katalog, nein), {fest: fest});
    res.ausreisser = e.ausreisser; res.sicherheit = e.sicherheit;
    if(vor ? e.sicherheit >= 2 : e.sicherheit >= 1){
      res.liste = e.liste; res.quelle = "geschaetzt"; res.schritt = e.schritt; res.form = e.form; res.oben = e.oben; res.belegt = e.belegt;
    } else res.quelle = vor ? "vorgabe" : "keine";
    return res;
  }
  /* eingetragene Stufen: Liste oder Raster mit Herkunft */
  function eingetragen(c){ return !!(c && ((c.stack && c.stack.length) || (c.step && c.stufenQ))); }
  function imRaster(c, v){
    if(c.stack && c.stack.length) return stackListe(c).some(function(x){ return Math.abs(x - v) <= 0.04; });
    var st = c.step, b = c.base || 0, x = (v - b) / st;
    return Math.abs(x - Math.round(x)) * st <= 0.04 && v >= b - 0.04 && (c.max == null || v <= c.max + 0.04);
  }

  /* ---------- Änderungen am Plan, Rücknahme ---------- */
  var FELDER = ["stack", "addon", "step", "base", "max", "device", "stufenQ", "stufenG"];
  function stand(plan, names, key){
    var c = eintrag(katOf(plan), names[0]) || {}, o = {}, g = stufenState(plan, key);
    FELDER.forEach(function(f){ if(c[f] != null) o[f] = clone(c[f]); });
    if(g.fest && g.fest.length) o.fest = g.fest.slice();
    if(g.nein && g.nein.length) o.nein = g.nein.slice();
    return o;
  }
  function gState(p, key){
    if(!p.stufen || typeof p.stufen !== "object") p.stufen = {};
    if(!p.stufen.g || typeof p.stufen.g !== "object") p.stufen.g = {};
    var g = p.stufen.g[key]; if(!g || typeof g !== "object") g = p.stufen.g[key] = {};
    return g;
  }
  function logAdd(g, e){ g.log = [e].concat(g.log || []).slice(0, MAX_LOG); }
  /* Größe begrenzen (GL-15): fest höchstens 60, nein 30, log 3, Geräte höchstens Katalog plus 20 */
  function trim(p){
    var g = p.stufen && p.stufen.g; if(!g) return;
    var kat = p.catalog || {}, keys = Object.keys(g), maxN = Object.keys(kat).length + 20;
    keys.forEach(function(k){
      var s = g[k];
      if(s.fest){ s.fest = uniqSorted(s.fest).slice(-MAX_FEST); if(!s.fest.length) delete s.fest; }
      if(s.nein){ s.nein = uniqSorted(s.nein).slice(-MAX_NEIN); if(!s.nein.length) delete s.nein; }
      if(s.log) s.log = s.log.slice(0, MAX_LOG);
    });
    if(keys.length > maxN){
      var gruppen = {}; Object.keys(kat).forEach(function(n){ gruppen[n] = 1; if(kat[n] && kat[n].stufenG) gruppen[kat[n].stufenG] = 1; });
      var rest = keys.filter(function(k){ return !gruppen[k]; });
      rest.sort(function(a, b){ var ta = (g[a].log && g[a].log[0] && g[a].log[0].t) || 0, tb = (g[b].log && g[b].log[0] && g[b].log[0].t) || 0; return ta - tb; });
      for(var i = 0; keys.length - i > maxN && i < rest.length; i++) delete g[rest[i]];
    }
  }
  function nurKatalog(plan, names){ var kat = katOf(plan); return (names || []).filter(function(n){ return eintrag(kat, n); }); }
  /* stufen: null = entfernen; {stack | step[, base, max][, addon][, device]} = ersetzen (stufenQ = „hand“ oder „coach“, je nach q);
     {max} {fest} {nein} {device} {gruppe} = ändern (stufenQ bleibt). q = „hand“ | „coach“ | „auto“ | „frage“. art/kg landen im log (Rücknahme je Einheit, GL-9) */
  function setze(plan, namen, stufen, q, t, sid, art){
    var p = clone(plan), kat = p.catalog || {}, names = nurKatalog(p, namen);
    if(!names.length) return p;
    var key = schluessel(names[0], kat), g = gState(p, key), e = {t: t || Date.now(), q: q, vorher: stand(p, names, key)};
    if(sid != null) e.sid = sid; if(art) e.art = art;
    var voll = !stufen || !!stufen.stack || !!stufen.step;
    names.forEach(function(n){
      var c = kat[n];
      if(!stufen){ ["stack", "addon", "step", "base", "max", "stufenQ"].forEach(function(f){ delete c[f]; }); return; }
      if(voll){
        ["stack", "addon", "step", "base", "max"].forEach(function(f){ delete c[f]; });
        if(stufen.stack){ c.stack = stufen.stack.slice(); if(stufen.addon && stufen.addon.length) c.addon = stufen.addon.slice(); }
        else { c.step = stufen.step; if(stufen.base > 0) c.base = stufen.base; if(stufen.max > 0) c.max = stufen.max; }
        c.stufenQ = q === "coach" ? "coach" : "hand";
      } else if(stufen.max != null) c.max = stufen.max;
      if(stufen.device != null) c.device = stufen.device;
      if(stufen.gruppe) c.stufenG = stufen.gruppe;
    });
    if(!stufen || voll){ delete g.fest; delete g.nein; delete g.gefragt; }
    if(stufen){
      if(stufen.fest) g.fest = uniqSorted((g.fest || []).concat(stufen.fest.map(r2)));
      if(stufen.nein){
        g.nein = uniqSorted((g.nein || []).concat(stufen.nein.map(r2)));
        if(g.fest){ g.fest = g.fest.filter(function(v){ return stufen.nein.every(function(n){ return Math.abs(n - v) > 0.04; }); }); if(!g.fest.length) delete g.fest; }
      }
    }
    logAdd(g, e); trim(p); return p;
  }
  function wiederher(p, key, v){
    var kat = p.catalog || {}, names = nurKatalog(p, mitglieder(key, kat)), g = gState(p, key);
    names.forEach(function(n){ var c = kat[n]; ["stack", "addon", "step", "base", "max", "device", "stufenQ"].forEach(function(f){ if(v[f] != null) c[f] = clone(v[f]); else delete c[f]; }); });
    if(v.fest) g.fest = v.fest.slice(); else delete g.fest;
    if(v.nein) g.nein = v.nein.slice(); else delete g.nein;
  }
  /* ST-3: Katalogfelder je Übung vor einer Gruppenänderung (mit stufenG), damit „Zurücknehmen“ jede Übung auf ihren eigenen Stand zurückbringt und die Gruppe löst */
  function felderVon(kat, names){ var o = {}; names.forEach(function(n){ var c = kat[n]; if(!c) return; var x = {}; FELDER.forEach(function(f){ if(c[f] != null) x[f] = clone(c[f]); }); o[n] = x; }); return o; }
  function mitWieder(p, mit){ var kat = p.catalog || {}; Object.keys(mit || {}).forEach(function(n){ var c = kat[n]; if(!c) return; FELDER.forEach(function(f){ if(mit[n][f] != null) c[f] = clone(mit[n][f]); else delete c[f]; }); }); }
  function zurueck(plan, key){
    var g = plan && plan.stufen && plan.stufen.g && plan.stufen.g[key];
    if(!g || !g.log || !g.log.length) return null;
    var p = clone(plan), pg = p.stufen.g[key], e = pg.log.shift();
    if(e.mit){                                      /* Gruppenänderung: jede Übung zurück auf ihren Stand, danach fest/nein der Gruppe */
      mitWieder(p, e.mit);
      var gv = e.gvorher || {}; if(gv.fest) pg.fest = gv.fest.slice(); else delete pg.fest; if(gv.nein) pg.nein = gv.nein.slice(); else delete pg.nein;
      /* war es die Wahl „eigenes Gerät“, steht der Eintrag auch unter dem Gruppenschlüssel: dort ebenfalls entfernen */
      if(e.gruppeVon && p.stufen.g[e.gruppeVon] && p.stufen.g[e.gruppeVon].log){ var gl = p.stufen.g[e.gruppeVon]; gl.log = gl.log.filter(function(x){ return x.t !== e.t || !x.mit; }); if(!gl.log.length) delete gl.log; }
    } else wiederher(p, key, e.vorher || {});
    if(!pg.log.length) delete pg.log;
    return p;
  }
  /* GL-9: stille Änderungen und offene Frage einer Einheit zurücknehmen, wenn sie nachträglich als „anderes Studio“ markiert wird */
  function zurueckEinheit(plan, sid){
    if(!plan || !plan.stufen || !plan.stufen.g) return null;
    var p = clone(plan), geaendert = false;
    Object.keys(p.stufen.g).forEach(function(key){
      var g = p.stufen.g[key], kat = p.catalog || {}, names = nurKatalog(p, mitglieder(key, kat));
      if(g.gefragt && g.gefragt.sid === sid && g.gefragt.offen){ g.gefragt.offen = false; geaendert = true; }
      (g.log || []).filter(function(e){ return e.sid === sid; }).forEach(function(e){
        if(e.art === "dazu" && g.fest){ g.fest = g.fest.filter(function(v){ return Math.abs(v - e.kg) > 0.04; }); if(!g.fest.length) delete g.fest; geaendert = true; }
        if(e.art === "max") names.forEach(function(n){ var c = kat[n]; if(c.max != null && Math.abs(c.max - e.kg) < 0.04){ if(e.vorher && e.vorher.max != null) c.max = e.vorher.max; else delete c.max; geaendert = true; } });
      });
      if(g.log){ g.log = g.log.filter(function(e){ return e.sid !== sid; }); if(!g.log.length) delete g.log; }
    });
    return geaendert ? p : null;
  }
  /* Gerätegruppe: Übungen übernehmen die Stufen der Gruppe; hat die Gruppe keine, gelten die der ersten Übung mit Stufen für alle. grp null = eigenes Gerät */
  function gruppe(plan, namen, grp, t){
    var p = clone(plan), kat = p.catalog || {}, names = nurKatalog(p, namen);
    if(!names.length) return p;
    if(!grp){ names.forEach(function(n){
      var key = schluessel(n, kat), g = gState(p, key), tt = t || Date.now(), mit = felderVon(kat, [n]);
      if(key !== n){ logAdd(g, {t: tt, q: "hand", vorher: stand(p, [n], key), mit: mit, gvorher: {fest: g.fest ? g.fest.slice() : undefined, nein: g.nein ? g.nein.slice() : undefined}}); }
      logAdd(gState(p, n), {t: tt, q: "hand", vorher: stand(p, [n], key), mit: mit, gruppeVon: key !== n ? key : undefined});   /* auch unter dem eigenen Schlüssel: dort sucht das Blatt der Übung */
      delete kat[n].stufenG; }); trim(p); return p; }
    grp = String(grp).slice(0, 40);
    var vorh = mitglieder(grp, kat).filter(function(n){ return kat[n] && kat[n].stufenG === grp; }), quelle = null;
    vorh.concat(names).forEach(function(n){ var c = kat[n]; if(!quelle && c && ((c.stack && c.stack.length) || c.step)) quelle = c; });
    var g = gState(p, grp);
    logAdd(g, {t: t || Date.now(), q: "hand", vorher: stand(p, vorh.length ? vorh : [names[0]], vorh.length ? grp : schluessel(names[0], kat)),
      mit: felderVon(kat, vorh.concat(names)), gvorher: {fest: g.fest ? g.fest.slice() : undefined, nein: g.nein ? g.nein.slice() : undefined}});
    names.forEach(function(n){
      var key = schluessel(n, kat), alt = p.stufen && p.stufen.g && p.stufen.g[key];
      if(alt && key !== grp && alt.fest) g.fest = uniqSorted((g.fest || []).concat(alt.fest));
      kat[n].stufenG = grp;
    });
    if(quelle){
      var q = clone(quelle);
      mitglieder(grp, kat).forEach(function(n){ var c = kat[n]; if(!c) return; ["stack", "addon", "step", "base", "max", "stufenQ"].forEach(function(f){ if(q[f] != null) c[f] = clone(q[f]); else delete c[f]; }); });
    }
    trim(p); return p;
  }

  /* Rücksicherung (3.2): plan.stufen und die Stufenfelder aller Einträge mit Herkunft kommen aus dem aktuellen Plan `alt`, nicht aus der Sicherung `neu` */
  function behalten(neu, alt){
    var p = clone(neu); if(!alt) return p;
    if(alt.stufen) p.stufen = clone(alt.stufen); else delete p.stufen;
    var kat = p.catalog = p.catalog || {};
    Object.keys(alt.catalog || {}).forEach(function(n){
      var a = alt.catalog[n], c = kat[n]; if(!a || !a.stufenQ || !c) return;
      FELDER.forEach(function(f){ if(a[f] != null) c[f] = clone(a[f]); else delete c[f]; });
    });
    return p;
  }

  /* ---------- Nach der Einheit (4.5, 5.1) ---------- */
  function bestimmeAenderungen(plan, sessions, aktuell, key, names){
    var katalog = plan.catalog, out = [], c = eintrag(katalog, names[0]) || {}, g = stufenState(plan, key);
    if(!eingetragen(c)) return out;
    var nein = g.nein || [], fest = g.fest || [];
    var jetzt = werte(key, [aktuell], katalog, nein).filter(function(x){ return x.beleg >= 1; }), alle = werte(key, sessions, katalog, nein), neuMax = null;
    jetzt.forEach(function(x){
      var h = null; alle.forEach(function(a){ if(Math.abs(a.kg - x.kg) <= 0.04) h = a; });
      var drin = imRaster(c, x.kg) || fest.some(function(f){ return Math.abs(f - x.kg) <= 0.04; });
      if(c.step && !c.stack && c.max != null && x.kg > c.max + 0.04){
        var k = (x.kg - (c.base || 0)) / c.step;
        if(Math.abs(k - Math.round(k)) * c.step <= 0.04){ if(neuMax == null || x.kg > neuMax) neuMax = x.kg; return; }
      }
      if(!drin && h && h.beleg >= 2) out.push({art: "dazu", schluessel: key, name: names[0], kg: x.kg});
    });
    if(neuMax != null) out.unshift({art: "max", schluessel: key, name: names[0], kg: neuMax});
    return out;
  }
  function nach(a){
    var plan = a.plan, sessions = a.sessions || [], akt = a.aktuell;
    if(!plan || !plan.catalog || !akt || !sessOk(akt) || akt.deload) return {plan: null, aenderungen: [], frage: null};
    var katalog = plan.catalog, p = clone(plan), t = a.jetzt || Date.now(), sid = akt.id, aend = [], cand = [], geaendert = false, seen = {};
    var fragenAn = !(plan.stufen && plan.stufen.fragen === false);
    (akt.ex || []).forEach(function(e){
      if(!e || e.skipped || e.warmup || !eintrag(katalog, e.name) || frei(e.name, katalog)) return;
      var key = schluessel(e.name, katalog); if(seen[key]) return; seen[key] = 1;
      var names = nurKatalog(p, mitglieder(key, katalog));
      bestimmeAenderungen(p, sessions, akt, key, names).forEach(function(x){ aend.push(x); });
      var c = katalog[e.name], g = stufenState(p, key);
      if(!fragenAn || g.still || (g.spaeter || 0) >= 2 || eingetragen(c)) return;
      var est = schaetze(werte(key, sessions, katalog, g.nein || []), {fest: g.fest || []});
      if(est.sicherheit < 1 || !est.oben || est.oben.sicher || est.oben.vorschlag == null) return;
      if(g.gefragt && Math.abs(g.gefragt.nach - est.oben.nach) <= 0.04) return;
      var topSet = 0, topReps = 0;
      (e.sets || []).forEach(function(z){ if(z && z.done && z.tag !== "W" && Number(z.kg) > topSet){ topSet = Number(z.kg); topReps = Number(z.reps) || 0; } });
      if(topSet < est.oben.nach - tol(est.oben.nach)) return;
      var bis = a.bereich ? (a.bereich(e.name) || {}).b : null;
      cand.push({schluessel: key, name: e.name, nach: est.oben.nach, vorschlag: est.oben.vorschlag, oben: (bis && topReps >= bis) ? 1 : 0});
    });
    aend.forEach(function(x){
      p = setze(p, nurKatalog(p, mitglieder(x.schluessel, p.catalog)), x.art === "max" ? {max: x.kg} : {fest: [x.kg]}, "auto", t, sid, x.art);
      p.stufen.g[x.schluessel].log[0].kg = x.kg; geaendert = true;
    });
    var frage = null;
    if(cand.length){
      cand.sort(function(x, y){ return y.oben - x.oben; });
      var f = cand[0], gg = gState(p, f.schluessel);
      gg.gefragt = {t: t, nach: f.nach, offen: true, sid: sid};
      frage = {schluessel: f.schluessel, name: f.name, nach: f.nach, vorschlag: f.vorschlag}; geaendert = true;
    }
    if(geaendert) trim(p);
    return {plan: geaendert ? p : null, aenderungen: aend, frage: frage};
  }
  /* offene Fragen: noch gültig, solange der Wert nicht inzwischen belegt ist und keine Stufen eingetragen wurden */
  function offen(plan, sessions){
    var out = []; if(!plan || !plan.stufen || !plan.stufen.g || plan.stufen.fragen === false) return out;
    var kat = plan.catalog || {};
    Object.keys(plan.stufen.g).forEach(function(key){
      var g = plan.stufen.g[key]; if(!g.gefragt || !g.gefragt.offen || g.still || (g.spaeter || 0) >= 2) return;
      var names = nurKatalog(plan, mitglieder(key, kat)); if(!names.length) return;
      if(names.some(function(n){ return eingetragen(kat[n]) || frei(n, kat); })) return;
      var w = werte(key, sessions, kat, g.nein || []), est = schaetze(w, {fest: g.fest || []});
      if(!est.oben || est.oben.sicher || est.oben.vorschlag == null || Math.abs(est.oben.nach - g.gefragt.nach) > 0.04) return;
      if(w.some(function(x){ return x.beleg >= 1 && x.kg > g.gefragt.nach + tol(g.gefragt.nach); })) return;     /* der Nutzer hat inzwischen ein höheres Gewicht getippt */
      out.push({schluessel: key, name: names[0], nach: g.gefragt.nach, vorschlag: est.oben.vorschlag});
    });
    return out;
  }
  /* Antwort: kg = Gewicht nach dem gefragten (kommt in fest), kg null = „Weiß ich nicht“. Ungültig (nicht über „nach“): null */
  function antwort(plan, key, kg, t){
    var g = plan && plan.stufen && plan.stufen.g && plan.stufen.g[key]; if(!g || !g.gefragt) return null;
    var p = clone(plan);
    if(kg == null){ p.stufen.g[key].gefragt.offen = false; return p; }
    kg = r2(+kg); if(!(kg > g.gefragt.nach + 0.04) || kg >= 1000) return null;
    var kat = p.catalog || {}, gf = g.gefragt;
    p = setze(p, nurKatalog(p, mitglieder(key, kat)), {fest: [kg]}, "frage", t, null, "frage");
    var pg = p.stufen.g[key]; pg.log[0].kg = kg; pg.gefragt = {t: gf.t, nach: gf.nach, offen: false};
    return p;
  }
  function spaeter(plan, key){ var g = plan && plan.stufen && plan.stufen.g && plan.stufen.g[key]; if(!g || !g.gefragt) return null; var p = clone(plan), pg = p.stufen.g[key]; pg.gefragt.offen = false; pg.spaeter = (pg.spaeter || 0) + 1; return p; }
  function still(plan, key, an){ var p = clone(plan), g = gState(p, key); if(an === false){ delete g.still; delete g.spaeter; } else { g.still = true; if(g.gefragt) g.gefragt.offen = false; } return p; }
  function fragenAus(plan, aus){ var p = clone(plan); if(!p.stufen) p.stufen = {}; if(aus) p.stufen.fragen = false; else delete p.stufen.fragen; return p; }

  /* ---------- Eingabe lesen (6.2) ---------- */
  function zahl(x){ if(typeof x === "number") return x; if(x == null) return NaN; var s = String(x).trim().replace(",", "."); return s === "" ? NaN : Number(s); }
  /* Liste lesen: Trennung durch Leerzeichen, Semikolon oder Schrägstrich; ein Komma im Wert ist Dezimalkomma („22,5“), mehrere Kommas trennen („5,10,15“) */
  function parseText(txt){
    var out = [];
    String(txt || "").split(/[;\s\/]+/).forEach(function(tok){
      tok = tok.replace(/^,+|,+$/g, ""); if(!tok) return;
      ((tok.match(/,/g) || []).length > 1 ? tok.split(",") : [tok]).forEach(function(q){ var v = zahl(q); if(isFinite(v) && v > 0 && v < 1000) out.push(v); });
    });
    return out;
  }
  /* eingabe: Text oder {stufen | von, bis, schritt, zusatz, einheit, geraet}; opt.liste: eine Liste bleibt ein stack (Blatt).
     Pfund (GL-14): immer stack, jede Stufe einzeln umgerechnet und auf 0,1 kg gerundet. Kilogramm: gleiche Abstände ergeben base/step/max, sonst stack. */
  function lies(eingabe, opt){
    opt = opt || {};
    var e = (typeof eingabe === "string") ? {stufen: parseText(eingabe)} : (eingabe || {}), lb = e.einheit === "lb", warn = [], res = {warn: warn};
    function kgOf(v){ return lb ? r1(v * LB) : r2(v); }
    if(lb) warn.push("lb");
    var stufen = Array.isArray(e.stufen) && e.stufen.length ? e.stufen.map(zahl) : null, list = null;
    if(stufen){
      if(stufen.some(function(v){ return !isFinite(v) || v <= 0 || v >= 1000; })) return {fehler: "zahl"};
      var u = uniqSorted(stufen.map(function(v){ return lb ? v : r2(v); }));
      if(u.length < 2) return {fehler: "zahl"};
      if(u.length > MAX_FEST) return {fehler: lb ? "lb" : "zahl"};
      list = u.map(kgOf);
    } else if(e.von != null || e.bis != null || e.schritt != null){
      var von = e.von == null ? 0 : zahl(e.von), bis = zahl(e.bis), st = zahl(e.schritt);
      if(!isFinite(von) || !isFinite(bis) || !isFinite(st) || !(st > 0) || von < 0 || !(bis > von)) return {fehler: "zahl"};
      var n = Math.floor((bis - von) / st + 1e-9) + 1;
      if(n > 200) return {fehler: "zahl"};
      if(lb){
        var pts = []; for(var i = 0; i < n; i++){ var v = von + i * st; if(v > 0) pts.push(v); }
        if(pts.length > MAX_FEST) return {fehler: "lb"};
        if(pts.length < 2) return {fehler: "zahl"};
        list = pts.map(kgOf);
      } else { res.step = r2(st); if(von > 0) res.base = r2(von); res.max = r2(bis); }
    } else return {fehler: "zahl"};
    var ad = null;
    if(Array.isArray(e.zusatz) && e.zusatz.length){
      ad = e.zusatz.map(zahl);
      if(ad.some(function(v){ return !isFinite(v) || v < 0 || v >= 1000; }) || ad.length > 20) return {fehler: "zahl"};
      ad = uniqSorted(ad.map(kgOf));
    }
    if(list){
      var gl = true, d0 = list[1] - list[0];
      for(var j = 1; j < list.length; j++) if(Math.abs((list[j] - list[j - 1]) - d0) > 0.005) gl = false;
      if(gl && !lb && !opt.liste && !(ad && ad.length)){ res.step = r2(d0); res.base = list[0]; res.max = list[list.length - 1]; }
      else res.stack = list;
    }
    if(ad && ad.length){
      if(!res.stack){
        var pk = [], b0 = res.base || 0;
        for(var k = 0; b0 + k * res.step <= res.max + 1e-6 && k <= 200; k++){ var pv = r2(b0 + k * res.step); if(pv > 0) pk.push(pv); }
        if(pk.length > MAX_FEST) return {fehler: "zahl"};
        delete res.step; delete res.base; delete res.max; res.stack = pk;
      }
      res.addon = ad;
    }
    if(e.geraet) res.geraet = String(e.geraet).trim().slice(0, 40);
    return res;
  }

  BL.tlStufen = {schluessel: schluessel, mitglieder: mitglieder, frei: frei, werte: werte, schaetze: schaetze, optionen: optionen, nach: nach, offen: offen, antwort: antwort, spaeter: spaeter, still: still, fragenAus: fragenAus,
    setze: setze, gruppe: gruppe, behalten: behalten, FELDER: FELDER, zurueck: zurueck, zurueckEinheit: zurueckEinheit, lies: lies, stackListe: stackListe, eingetragen: eingetragen, imRaster: imRaster, parseText: parseText, tol: tol};
})();
