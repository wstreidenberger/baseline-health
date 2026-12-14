/* ===================================================================
   BL.exvis2 – Übungsdarstellung 2 (docs/PLAN-EXVIS-2.md, Paket X1). Löst BL.exvis (data/exvis.js) Übung für Übung ab.
   Alt (BL.exvis) bleibt unverändert; das Trainingsmodul fragt BL.exvis2.has(name) und nimmt sonst die alte Darstellung.

   Aufbau dieser Datei
     1 Figurenmodell (Seitenansicht, Blick nach rechts; 170 Einheiten = 175 cm): pose(p), Schwerpunkt, Gelenkwinkel (P.J)
     2 Geräte-Bausteine (GEARS): Schnittstelle { svg(P,g), anchors(P,g) }. Fertig: boden, kurzhantel. Geplant: bank, sitz, kabel, stange,
       polster, hebel, klimmzugstange, band (Eintrag über BL.exvis2.registerGear)
     3 Zeichnung (draw): Figur mit Volumen, Zielmuskeln, Führungslinien (Rücken, Blick, Weg), Markierungen, Fehlbilder
     4 Datensätze (DATA): ein Eintrag je Übung. Neue Übungen späterer Pakete: hier anhängen oder in src/data/exvis2.<paket>.js
       (der Build bindet src/data/*.js alphabetisch ein; „exvis2.x2.js“ kommt nach „exvis2.js“, „exvis2-x2.js“ käme davor)
     5 Prüfung check(name[, texte]) und Anzeige html(name, katalogEintrag, muskeln[, opt])
   Ansichten: seite (fertig), front (X3b, exvis2.front.js), oben (X3c2, exvis2.oben.js: Draufsicht, nimmt das Raum-Modell der Frontansicht und legt es von oben auf die Bildebene; Butterfly). Gleiche Segmentlängen, gleiche Zeichenart.
   Texte stehen nicht hier, sondern als Schlüssel exvis2.* in src/i18n/parts/exvis2.<sprache>.json.
   Regel zu Belegen (X3c2-E10, FUNDE 100): check verlangt für jede Aussage der Abschnitte Punkte, Ablauf, Tiefe/Einstellung und Fehler (Schlüssel punkt.*, ablauf.*, tiefe, einst, fehler.*) mindestens eine Quelle mit org:true.
     Belege "regel" und "bild", abbruch.* und variante sind nicht Teil der Regel. Ausnahme nur über die Liste belegOhneOrg:["fehler.3"] im Datensatz, und abweichung nennt sie dann (das prüft die Abnahme, nicht der Code).
     check meldet auch eine Ausnahme auf Vorrat: ein Schlüssel in der Liste, den es nicht gibt, der nicht unter die Regel fällt oder der doch eine Quelle mit org:true trägt.
   Pose-Zusatz (X3c): hand:{cx, cy, r, w} Hand-Ziel in Kreisform (Drehpunkt in Bildkoordinaten, Hebellänge, Winkel in Grad; 0 = senkrecht unter dem Drehpunkt, positiv nach vorn wie XM.down).
     Zwischen Schlüsselstellungen ändert sich nur w (cx, cy, r bleiben gleich), die Hand bleibt auf dem Bogen. P.hc trägt die Werte für die Anker des Bausteins hebel (exvis2.x3c.js). Die übrigen Formen von hand bleiben unverändert.
   Pose-Zusatz (X4c): haengt:{x, y} Hang an einer festen Stange (Seitenansicht): die Figur wird als Ganzes so verschoben (ox und lift werden berechnet), dass die Hand G auf (x, y) liegt; zwischen Schlüsselstellungen bleibt die Hand damit an der Stange. Bausteine: klimmzugstange (exvis2.x4c.js).
   Pose-Zusatz (X3a): ox verschiebt die Figur waagerecht (Stütz auf Händen und Zehen, Rückenlage auf der Bank); Bausteine stuetz, bank_schraeg in exvis2.x3.js.
   Schnittstelle: BL.exvis2 = { has, html, check, textKeys, names, data, pose, errorPose, frameSvg, bind, registerGear, preview, setTexts, model, draw }
   =================================================================== */
(function(){
"use strict";
var BL = window.BL = window.BL || {};

/* ---------- Texte: BL.t (Schlüssel exvis2.*), in Tests ersatzweise eine Zuordnung per setTexts ---------- */
var DICT = {};
function t(key, params){
  if(typeof BL.t === "function" && BL.t !== t){ var r = BL.t(key, params); if(r !== key || !DICT[key]) return r; }
  var s = DICT[key]; if(s == null) return key;
  return params ? s.replace(/\{(\w+)\}/g, function(m, k){ return params[k] != null ? params[k] : m; }) : s;
}
function esc(s){ return String(s == null ? "" : s).replace(/[&<>"]/g, function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]; }); }

/* =============================== 1 Figurenmodell, Seitenansicht =============================== */
var XM = (function(){
  var D = Math.PI/180, FLOOR = 205, AX = 140, CM = 175/170;
  var LEN = {shin:42, thigh:42, spine:49, neck:17, ua:31, fa:25, grip:6}, NSEG = 8;
  var FOOT = {back:8, front:21, tip:21};                 /* Standfläche des Schuhs: von AX-8 bis AX+21 */
  var FAR = {dx:-3.5, dy:-1};                    /* ferne Seite: Standard = gleiche Haltung, leicht versetzt gezeichnet */
  function up(o, a, l){ return {x:o.x + l*Math.sin(a*D), y:o.y - l*Math.cos(a*D)}; }
  function down(o, a, l){ return {x:o.x + l*Math.sin(a*D), y:o.y + l*Math.cos(a*D)}; }
  function off(p, dx, dy){ return {x:p.x + dx, y:p.y + dy}; }
  function mid(a, b){ return {x:(a.x + b.x)/2, y:(a.y + b.y)/2}; }
  function dist(a, b){ var dx = b.x - a.x, dy = b.y - a.y; return Math.sqrt(dx*dx + dy*dy); }
  function lerp(a, b, u){
    var o = {};
    Object.keys(a).concat(Object.keys(b)).forEach(function(k){
      if(k in o) return;
      var x = a[k], y = b[k];
      if(typeof x === "number" && typeof y === "number") o[k] = x + (y - x)*u;
      else if(x && y && typeof x === "object" && typeof y === "object") o[k] = lerp(x, y, u);
      else o[k] = x !== undefined ? x : y;
    });
    return o;
  }
  function ease(u){ return u < .5 ? 2*u*u : 1 - Math.pow(-2*u + 2, 2)/2; }
  /* Zwei-Segment-IK in Bildkoordinaten (y nach unten): Wurzel o, Ziel g, Längen a und b; side wählt die Seite des Gelenks */
  function ik(o, g, a, b, side){
    var d = dist(o, g), dir = Math.atan2(g.y - o.y, g.x - o.x), clamp = 0, mx = a + b - .02, mn = Math.abs(a - b) + .02;
    if(d > mx){ clamp = d - mx; d = mx; } else if(d < mn){ clamp = mn - d; d = mn; }
    var c = Math.max(-1, Math.min(1, (a*a + d*d - b*b)/(2*a*d))), al = Math.acos(c), a1 = dir + side*al;
    var j = {x:o.x + a*Math.cos(a1), y:o.y + a*Math.sin(a1)}, tg = {x:o.x + d*Math.cos(dir), y:o.y + d*Math.sin(dir)};
    return {j:j, e:tg, clamp:clamp};
  }
  /* Vorderkante des Beins in Höhe y (für Hanteln, die am Bein entlanggleiten) */
  function legFront(y, A, K, H){
    if(y >= K.y){ var f = (A.y - y)/(A.y - K.y); f = Math.max(0, Math.min(1, f)); return A.x + (K.x - A.x)*f + 5.5 + 1.5*f; }
    if(y >= H.y){ var g = (K.y - y)/(K.y - H.y); return K.x + (H.x - K.x)*g + 7 + 2*g; }
    return H.x + 10;
  }
  /* Arm ab Schulter S. spec: a (Winkel Oberarm, 0 = senkrecht nach unten, + = nach vorn) und e (Ellbogenbeugung, 0 = gestreckt)
     | hand:{x,y} (IK, Ellbogen unten/hinten) | weder a noch hand: gestreckter Arm, Griff am Bein (Abstand c zur Vorderkante) */
  function arm(S, spec, leg){
    var R = LEN.ua + LEN.fa + LEN.grip, a, e = spec.e || 0, E, W, G, clamp = 0, hc = null;
    if(spec.hand){
      var hand = spec.hand;
      if(hand.r != null && hand.w != null && hand.cx != null){   /* Kreisform (X3c): Hand auf dem Bogen um den Drehpunkt (cx, cy), Länge r, Winkel w (0 = senkrecht darunter, positiv nach vorn) */
        hc = {cx:hand.cx, cy:hand.cy, r:hand.r, w:hand.w}; hand = down({x:hand.cx, y:hand.cy}, hand.w, hand.r);
      } else if(hand.rel){   /* Ziel relativ zu einem Punkt der Figur: tr:[nach vorn, am Rumpf nach unten] im Rumpfsystem, sonst off:[dx, dy] */
        var bp = hand.rel === "S" ? S : leg[hand.rel], u = leg.ang*D;
        hand = hand.tr ? {x:bp.x + Math.cos(u)*hand.tr[0] - Math.sin(u)*hand.tr[1], y:bp.y + Math.sin(u)*hand.tr[0] + Math.cos(u)*hand.tr[1]} : {x:bp.x + hand.off[0], y:bp.y + hand.off[1]};
      }
      var r = ik(S, hand, LEN.ua, LEN.fa + LEN.grip, spec.hand.side === -1 ? -1 : 1); E = r.j; G = r.e; clamp = r.clamp;
      var dx = G.x - E.x, dy = G.y - E.y, L = Math.sqrt(dx*dx + dy*dy) || 1;
      W = {x:G.x - dx/L*LEN.grip, y:G.y - dy/L*LEN.grip};
      a = Math.atan2(E.x - S.x, E.y - S.y)/D;
      e = Math.atan2(dx, dy)/D - a;
      /* Arme über Kopf (X4a): die Differenz zweier atan2-Winkel kann über ±180 Grad springen. e in (-180, 180] zurückführen; Werte dazwischen bleiben unverändert. */
      if(e > 180) e -= 360; else if(e < -180) e += 360;
    } else {
      if(spec.a == null){
        var c = spec.c == null ? 6.4 : spec.c, lo = -55, hi = 30, m, g, i;
        for(i = 0; i < 44; i++){ m = (lo + hi)/2; g = down(S, m, R); if(g.x - (legFront(g.y, leg.A, leg.K, leg.H) + c) > 0) hi = m; else lo = m; }
        a = (lo + hi)/2; e = 0;
      } else a = spec.a;
      E = down(S, a, LEN.ua); if(spec.uk != null) E = {x:S.x + (E.x - S.x)*spec.uk, y:E.y}; W = down(E, a + e, LEN.fa); G = down(W, a + e, LEN.grip);
    }
    return {a:a, e:e, E:E, W:W, G:G, clamp:clamp, hc:hc};
  }
  /* p: s Schienbein vor (Grad), k Kniebeugung, th Rumpfneigung, r Rundung der Wirbelsäule, n Kopf gegen Rumpf,
     a/e/hand/c Arm (siehe arm), uk Projektion des Oberarms (Vorgabe 1 = unverändert; unter 1 verkürzt den waagerechten Anteil des Oberarms, wie die Seitenansicht ihn bei zur Seite abgespreiztem Ellbogen zeigt; Unterarm und Griff bleiben, wie sie sind), far:{leg:{x,lift}, arm:{a,e,hand}} nur wenn die ferne Seite abweicht (einseitige Übungen) */
  function pose(p){
    if(p.haengt){   /* Pose-Zusatz haengt:{x, y} (X4c-E5): die ganze Figur wird so verschoben, dass die Hand G genau auf (x, y) liegt. Erst mit ox 0 und lift 0 rechnen, dann ox und lift aus dem Abstand setzen. Ohne haengt ändert sich nichts. */
      var q0 = {}, q1 = {}, k0, P00;
      for(k0 in p){ if(k0 !== "haengt"){ q0[k0] = p[k0]; q1[k0] = p[k0]; } }
      q0.ox = 0; q0.lift = 0; P00 = pose(q0);
      q1.ox = p.haengt.x - P00.G.x; q1.lift = P00.G.y - p.haengt.y;
      return pose(q1);
    }
    var lift = p.lift || 0, A = {x:AX + (p.ox || 0), y:FLOOR - 7 - lift}, K = up(A, p.s, LEN.shin), tt = p.k - p.s, H = up(K, -tt, LEN.thigh);
    var sp = [H], i, seg = LEN.spine/NSEG, ang = p.th, r = p.r || 0;
    for(i = 0; i < NSEG; i++){ ang = p.th + r*(i + .5)/NSEG; sp.push(up(sp[i], ang, seg)); }
    var S = sp[NSEG], endAng = p.th + r, hdAng = endAng + (p.n || 0), HD = up(S, hdAng, LEN.neck);
    var ar = arm(S, p, {A:A, K:K, H:H, ang:endAng});
    var P = {lift:lift, fr:p.fr || 0, A:A, K:K, H:H, sp:sp, S:S, HD:HD, E:ar.E, W:ar.W, G:ar.G, a:ar.a, e:ar.e, hc:ar.hc, t:tt, th:p.th, endAng:endAng, hdAng:hdAng, k:p.k, s:p.s, r:r, n:p.n || 0, c:p.c == null ? 6.4 : p.c, clamp:{arm:ar.clamp, leg:0, farArm:0, farLeg:0}};
    var dx = FAR.dx, dy = FAR.dy;
    P.far = {fr:p.fr || 0, A:{x:A.x + dx, y:A.y}, K:off(K, dx, dy), H:off(H, dx*.6, dy), S:off(S, dx*.6, dy), E:off(ar.E, dx, dy), W:off(ar.W, dx, dy), G:off(ar.G, dx, dy), k:p.k, e:ar.e};
    if(p.far && p.far.leg){
      /* ferne Seite abweichend. leg: {x, lift, fr, toe} Fußgelenk-Ziel (toe: Ballenstand, Ferse angehoben um den Winkel fr, Hebung folgt aus fr)
         | {kneeY, shin, fr, front} Knie auf Höhe kneeY (Abstand zur Hüfte = Oberschenkel), Schienbein in Richtung shin (0 = nach unten, -90 = nach hinten) */
      var fl = p.far.leg, hs = P.far.H, lg, tg;
      P.far.fr = fl.fr || 0;
      if(fl.kneeY != null){
        var ddy = fl.kneeY - hs.y, ddx = Math.sqrt(Math.max(0, LEN.thigh*LEN.thigh - ddy*ddy));
        var Kn = {x:hs.x + (fl.front === false ? -ddx : ddx), y:fl.kneeY}, An = down(Kn, fl.shin == null ? -90 : fl.shin, LEN.shin);
        lg = {j:Kn, e:An, clamp:0};
      } else {
        var lf = fl.lift || 0;
        if(fl.toe) lf = FOOT.tip*Math.sin((fl.fr || 0)*D) + 7*Math.cos((fl.fr || 0)*D) - 7;
        tg = {x:AX + (p.ox || 0) + (fl.x || 0), y:FLOOR - 7 - lf};
        lg = ik(hs, tg, LEN.thigh, LEN.shin, -1);
      }
      P.far.K = lg.j; P.far.A = lg.e; P.clamp.farLeg = lg.clamp;
      P.far.k = kneeFlex(hs, lg.j, lg.e);
    }
    if(p.far && p.far.arm){
      var fa = arm(P.far.S, p.far.arm, {A:P.far.A, K:P.far.K, H:P.far.H, ang:endAng});
      P.far.E = fa.E; P.far.W = fa.W; P.far.G = fa.G; P.far.e = fa.e; P.clamp.farArm = fa.clamp;
    }
    P.J = {knee:p.k, hip:p.th + tt, spine:r, neck:P.n, sho:ar.a + endAng, elbow:ar.e, farKnee:P.far.k, farElbow:P.far.e};
    P.J.farHip = hipFlex(P.far.H, P.far.K, P);
    return P;
  }
  function kneeFlex(h, k, a){   /* Beugung = Winkel zwischen Oberschenkel- und Schienbeinrichtung */
    var t1 = Math.atan2(k.x - h.x, k.y - h.y), t2 = Math.atan2(a.x - k.x, a.y - k.y);
    return (t1 - t2)/D;
  }
  function hipFlex(h, k, P){    /* Rumpf gegen Oberschenkel (Rumpf aufrecht über senkrechtem Oberschenkel = 0) */
    var thighUp = Math.atan2(h.x - k.x, k.y - h.y)/D;
    return P.th - thighUp;
  }
  /* Schwerpunkt (grob; Segmentmassen als Anteil des Körpergewichts, Last als Anteil db) relativ zu AX */
  function com(P, db){
    var parts = [[.08, P.HD], [.50, mid(P.H, P.S)], [.10, mid(P.S, P.G)], [.20, mid(P.K, P.H)], [.09, mid(P.A, P.K)], [.03, {x:AX + 6, y:FLOOR - 3}], [db == null ? 0 : db, P.G]];
    var m = 0, x = 0; parts.forEach(function(q){ m += q[0]; x += q[0]*q[1].x; }); return x/m - AX;
  }
  return {pose:pose, com:com, lerp:lerp, ease:ease, up:up, down:down, off:off, mid:mid, dist:dist, ik:ik, legFront:legFront, FLOOR:FLOOR, AX:AX, CM:CM, LEN:LEN, D:D, FOOT:FOOT, NSEG:NSEG};
})();

/* Pose einer Übung bei u (0 bis 1): zwischen den Schlüsselstellungen (keys), je Abschnitt weich */
function paramsAt(d, u){
  var ks = d.keys, i = 0;
  u = Math.max(0, Math.min(1, u));
  if(d.linear) u = XM.ease(u);   /* linear:true (X4a): weicher Anfang und weiches Ende über den ganzen Weg, zwischen den Schlüsselstellungen gleichmäßig (sonst bremst jede Schlüsselstellung) */
  while(i < ks.length - 2 && u > ks[i + 1].u) i++;
  var a = ks[i], b = ks[i + 1], lu = b.u === a.u ? 0 : (u - a.u)/(b.u - a.u);
  return XM.lerp(a.p, b.p, d.linear ? Math.max(0, Math.min(1, lu)) : XM.ease(Math.max(0, Math.min(1, lu))));
}

/* =============================== 2 Geräte-Bausteine =============================== */
/* svg(P, g): SVG-Text des Bausteins in der aktuellen Pose; anchors(P, g): Liste {n, d} – Abstand (Einheiten) zwischen Figur und Baustein, muss unter 1,5 liegen */
var GEARS = {};
var GEAR_PLANNED = ["sitz", "kabel", "stange", "polster", "klimmzugstange", "band"];
function registerGear(id, def){ GEARS[id] = def; }
function f1(n){ return Math.round(n*10)/10; }
function pp(p){ return f1(p.x) + " " + f1(p.y); }
function ln(pts){ return "M" + pts.map(pp).join("L"); }
/* tiefster Punkt des Schuhs bei Drehung rot um das Fußgelenk Ak */
var SHOE = [[-8, 7], [-8.5, -1], [5, -2], [19, 3], [21, 7]];
function shoeLow(Ak, rot){ var c = Math.cos((rot || 0)*XM.D), n = Math.sin((rot || 0)*XM.D), m = -1e9; SHOE.forEach(function(q){ m = Math.max(m, Ak.y + q[0]*n + q[1]*c); }); return m; }
registerGear("boden", {
  svg:function(P, g){ return '<path class="x2-floor" d="M' + (g && g.x ? g.x[0] : 24) + ' ' + XM.FLOOR + 'H' + (g && g.x ? g.x[1] : 276) + '"/>'; },   /* g.x (X3): Länge der Bodenlinie, wenn der Bildausschnitt schmaler ist */
  anchors:function(P, g, o){
    var r = [];
    if(!P.lift) r.push({n:"Fuß nah am Boden", d:Math.abs(shoeLow(P.A, P.fr) - XM.FLOOR)});
    if(P.clamp.farLeg > 1.5) r.push({n:"ferner Fuß erreicht den Boden", d:P.clamp.farLeg});
    else if(g.fern === "boden") r.push({n:"Fuß fern am Boden", d:Math.abs(shoeLow(P.far.A, P.far.fr) - XM.FLOOR)});
    else if(g.fern !== "frei" && P.far.A.y === P.A.y) r.push({n:"Fuß fern am Boden", d:Math.abs(shoeLow(P.far.A, P.far.fr) - XM.FLOOR)});
    if(g.knieFrei && !(o && o.frei)) r.push({n:"hinteres Knie über dem Boden", d:Math.max(0, P.far.K.y + 6.4 - XM.FLOOR)});
    return r;
  }
});

/* Kurzhantel, von der Seite (Achse quer): Kreis. am:"bein" = beide Hanteln gleiten am Bein entlang (Abstand c zur Vorderkante) */
registerGear("kurzhantel", {
  svg:function(P, g, far){
    var G = far ? P.far.G : P.G;
    if(far) return '<circle class="x2-db x2-far" cx="' + f1(G.x) + '" cy="' + f1(G.y) + '" r="6.5"/>';
    return '<circle class="x2-cutf" cx="' + f1(G.x) + '" cy="' + f1(G.y) + '" r="7.9"/><circle class="x2-db" cx="' + f1(G.x) + '" cy="' + f1(G.y) + '" r="6.2"/><circle class="x2-dbh" cx="' + f1(G.x) + '" cy="' + f1(G.y) + '" r="2.4"/>';
  },
  anchors:function(P, g, o){
    var r = [{n:"Hand erreicht die Hantel", d:P.clamp.arm}];
    if(g.am === "bein" && !(o && o.frei)) r.push({n:"Hantel am Bein", d:Math.abs(P.G.x - (XM.legFront(P.G.y, P.A, P.K, P.H) + (g.c == null ? 6.4 : g.c)))});
    return r;
  }
});

/* =============================== 3 Zeichnung =============================== */
function limb(d, w, cls){ return '<path class="x2-cut" d="' + d + '" stroke-width="' + f1(w + 3.2) + '"/><path class="' + cls + '" d="' + d + '" stroke-width="' + w + '"/>'; }
function along(a, b, u){ return {x:a.x + (b.x - a.x)*u, y:a.y + (b.y - a.y)*u}; }
function foot(Ak, cls, rot){   /* Schuh um das Fußgelenk Ak; rot: Drehung im Uhrzeigersinn (Grad), 0 = flach auf dem Boden */
  var x = Ak.x, y = Ak.y;
  return '<path class="' + cls + ' x2-shoe" d="M' + f1(x - 8) + ' ' + f1(y + 7) + 'L' + f1(x - 8.5) + ' ' + f1(y - 1) + 'Q' + f1(x - 2) + ' ' + f1(y - 6) + ' ' + f1(x + 5) + ' ' + f1(y - 2) + 'L' + f1(x + 19) + ' ' + f1(y + 3) + 'Q' + f1(x + 22) + ' ' + f1(y + 5) + ' ' + f1(x + 21) + ' ' + f1(y + 7) + 'Z"' + (rot ? ' transform="rotate(' + f1(rot) + ' ' + f1(x) + ' ' + f1(y) + ')"' : '') + '/>'; }
/* Zielmuskeln als Hervorhebung auf der Figur (nahe Seite) */
var MUSC = {
  beinbeuger:function(P){ var nb = {x:-Math.cos(P.t*XM.D), y:Math.sin(P.t*XM.D)}, h1 = XM.off(along(P.K, P.H, .16), nb.x*4.2, nb.y*4.2), h2 = XM.off(along(P.K, P.H, .8), nb.x*4.6, nb.y*4.6); return '<path class="x2-mus" d="' + ln([h1, h2]) + '" stroke-width="5.6"/>'; },
  gesaess:function(P){ return '<circle class="x2-musf" cx="' + f1(P.H.x - 5.5) + '" cy="' + f1(P.H.y + 1.5) + '" r="6.6"/>'; },
  ruecken:function(P){ var a1 = P.th + P.r*.2, bn = {x:-Math.cos(a1*XM.D), y:-Math.sin(a1*XM.D)}, s = P.sp;
    return '<path class="x2-mus2" d="' + ln([XM.off(s[1], bn.x*6.5, bn.y*6.5), XM.off(s[2], bn.x*6.8, bn.y*6.8), XM.off(s[3], bn.x*6.8, bn.y*6.8)]) + '" stroke-width="4.2"/>'; }
};
/* Figur: Reihenfolge fern -> Rumpf -> nahes Bein -> Muskeln -> naher Arm -> Gerät in der Hand */
function fig(P, d, o){
  o = o || {};
  var s = "", sp = P.sp, hd = P.HD, phi = P.hdAng, fr = {x:Math.cos(phi*XM.D), y:Math.sin(phi*XM.D)}, F = P.far, gears = d.geraet || [];
  s += foot(F.A, "x2-far", F.fr) + limb(ln([F.H, F.K]), 15, "x2-far") + limb(ln([F.K, F.A]), 10.5, "x2-far");
  s += limb(ln([F.S, F.E]), 9.5, "x2-far") + limb(ln([F.E, F.W]), 8, "x2-far");
  gears.forEach(function(g){ var G = GEARS[g.t]; if(G && g.t === "kurzhantel") s += G.svg(P, g, true); });
  s += limb(ln(sp), 21, "x2-near x2-tor");
  s += '<circle class="x2-near x2-fillb" cx="' + f1(P.H.x) + '" cy="' + f1(P.H.y) + '" r="11.5"/>';
  s += limb(ln([P.S, along(P.S, hd, .6)]), 8.5, "x2-near");
  s += '<ellipse class="x2-near x2-fillb" cx="' + f1(hd.x) + '" cy="' + f1(hd.y) + '" rx="9.2" ry="10.6" transform="rotate(' + f1(phi) + ' ' + f1(hd.x) + ' ' + f1(hd.y) + ')"/>';
  s += '<circle class="x2-near x2-fillb" cx="' + f1(hd.x + fr.x*9.6 - Math.sin(phi*XM.D)*1.5) + '" cy="' + f1(hd.y + fr.y*9.6 + Math.cos(phi*XM.D)*1.5) + '" r="2.1"/>';
  s += foot(P.A, "x2-near", P.fr) + limb(ln([P.H, P.K]), 15, "x2-near") + limb(ln([P.K, P.A]), 10.5, "x2-near");
  s += '<circle class="x2-near x2-fillb" cx="' + f1(P.K.x) + '" cy="' + f1(P.K.y) + '" r="6.4"/>';
  if(o.mus !== false) (d.muskeln || []).forEach(function(m){ if(MUSC[m] && !MUSC[m].front) s += MUSC[m](P); });   /* front (X3): Hervorhebung auf dem Arm, wird nach dem Arm gezeichnet */
  s += limb(ln([P.S, P.E]), 9.5, "x2-near") + limb(ln([P.E, P.W]), 8, "x2-near");
  if(o.mus !== false) (d.muskeln || []).forEach(function(m){ if(MUSC[m] && MUSC[m].front) s += MUSC[m](P); });
  s += '<circle class="x2-near x2-fillb" cx="' + f1(P.S.x) + '" cy="' + f1(P.S.y) + '" r="6.2"/>';
  gears.forEach(function(g){ var G = GEARS[g.t]; if(G && g.t === "kurzhantel") s += G.svg(P, g, false); else if(G && G.layer === "front") s += G.svg(P, g, false); });
  s += '<circle class="x2-near x2-fillb" cx="' + f1(P.W.x + (P.G.x - P.W.x)*.45) + '" cy="' + f1(P.W.y + (P.G.y - P.W.y)*.45) + '" r="4.3"/>';
  return s;
}
function floorSvg(d, P){ var s = ""; (d.geraet || []).forEach(function(g){ var G = GEARS[g.t]; if(G && (g.t === "boden" || G.layer === "back")) s += G.svg(P, g); }); return s; }
/* Führungslinien: Rückenlinie (gestrichelt grün; im Fehlbild rot entlang der echten Wirbelsäule), Blickrichtung */
function guides(P, o){
  o = o || {}; var s = "", cls = o.bad ? "x2-gbad" : "x2-gok";
  if(o.spine !== false){ var e = XM.up(P.HD, P.hdAng, 13);
    s += '<path class="' + cls + '" d="' + ln(o.body ? (o.bad ? [P.A, P.K].concat(P.sp, [P.HD]) : [P.A, P.H, P.S, e]) : (o.bad ? P.sp.concat([P.HD]) : [P.H, P.S, e])) + '"/>'; }   /* body (X3): Linie ab Knöchel, für Stütz und Rückenlage */
  if(o.gaze !== false){ var fr = {x:Math.cos(P.hdAng*XM.D), y:Math.sin(P.hdAng*XM.D)}; s += '<path class="x2-gaze" d="' + ln([XM.off(P.HD, fr.x*14, fr.y*14), XM.off(P.HD, fr.x*34, fr.y*34)]) + '"/>'; }
  return s;
}
/* Gelenk- und Anker-Punkte für Markierungen: A K H S HD E W G, sp0..sp8 */
/* Körper-Treffer für den Kreis einer Markierung: Abstand Mittelpunkt zur Mittellinie des Segments minus halbe Breite unter dem Kreisradius 10 */
function segDist(q, a, b){ var dx = b.x - a.x, dy = b.y - a.y, l2 = dx*dx + dy*dy, t = l2 ? Math.max(0, Math.min(1, ((q.x - a.x)*dx + (q.y - a.y)*dy)/l2)) : 0; return XM.dist(q, {x:a.x + t*dx, y:a.y + t*dy}); }
function bodyHit(P, q){
  var F = P.far, segs = [["Oberschenkel", P.H, P.K, 7.5], ["Schienbein", P.K, P.A, 5.3], ["Oberarm", P.S, P.E, 4.8], ["Unterarm", P.E, P.W, 4], ["Oberschenkel fern", F.H, F.K, 7.5], ["Schienbein fern", F.K, F.A, 5.3], ["Oberarm fern", F.S, F.E, 4.8], ["Unterarm fern", F.E, F.W, 4]], i;
  for(i = 0; i < P.sp.length - 1; i++) segs.push(["Rumpf", P.sp[i], P.sp[i + 1], 10.5]);
  for(i = 0; i < segs.length; i++) if(segs[i][1] && segs[i][2] && segDist(q, segs[i][1], segs[i][2]) < 10 + segs[i][3]) return segs[i][0];
  if(XM.dist(q, P.HD) < 10 + 9.5) return "Kopf";
  return null;
}
var NAMEDPTS = ["A", "K", "H", "S", "HD", "E", "W", "G", "sp0", "sp1", "sp2", "sp3", "sp4", "sp5", "sp6", "sp7", "sp8", "far.A", "far.K", "far.H", "far.S", "far.E", "far.W"];
function jointPt(P, j){ var m = /^sp(\d)$/.exec(j); return m ? P.sp[+m[1]] : /^far\./.test(j) ? P.far[j.slice(4)] : P[j]; }
/* Ort eines Rings: das Gelenk, optional um ring.dx / ring.dy verschoben (X6a, BS-5: Ring zwischen Knie und Drehpunkt). Ohne dx, dy wie bisher. */
function ringPt(P, ring, jp){ var c = (jp || jointPt)(P, ring.j); return (ring.dx || ring.dy) ? {x:c.x + (ring.dx || 0), y:c.y + (ring.dy || 0)} : c; }
/* Ort einer Markierung: {j, von:[dx,dy], nach:[dx,dy]} oder {j:"sp4", rueck:[a,b]} (Rückseite des Rumpfs) oder {j:"HD", kopf:[a,b]} (in Kopfrichtung) oder {j, von:[dx,dy], fest:[x,y]} (Kreis an festem Ort im Bild, Spitze folgt dem Gelenk) */
function markPts(P, ort){
  var p = jointPt(P, ort.j), v, n;
  if(ort.rueck){ var bn = {x:-Math.cos(P.th*XM.D), y:-Math.sin(P.th*XM.D)}; v = XM.off(p, bn.x*ort.rueck[0], bn.y*ort.rueck[0]); n = XM.off(p, bn.x*ort.rueck[1], bn.y*ort.rueck[1]); }
  else if(ort.kopf){ v = XM.up(P.HD, P.hdAng, ort.kopf[0]); n = XM.up(P.HD, P.hdAng, ort.kopf[1]); }
  else if(ort.fest){ v = XM.off(p, ort.von[0], ort.von[1]); n = {x:ort.fest[0], y:ort.fest[1]}; }   /* fest (X4b): Kreis fest im Bild, die Spitze folgt dem Gelenk */
  else { v = XM.off(p, ort.von[0], ort.von[1]); n = XM.off(p, ort.nach[0], ort.nach[1]); }
  return {from:v, to:n};
}
function marker(n, from, to, bad){
  return '<path class="x2-lead" d="' + ln([from, to]) + '"/><circle class="x2-mk' + (bad ? " x2-bad" : "") + '" cx="' + f1(to.x) + '" cy="' + f1(to.y) + '" r="8.6"/><text class="x2-mkt" x="' + f1(to.x) + '" y="' + f1(to.y + 3.6) + '">' + n + '</text>';
}
function markers(P, d){
  var s = "", V = VW(d);
  (d.punkte || []).forEach(function(pt, i){ var m = V.markPts(P, pt.ort); s += marker(i + 1, m.from, m.to); });
  return s;
}
function trace(d){
  var pts = [], pts2 = [], i, Pz, V = VW(d), key = d.fuehrung && d.fuehrung.weg || "G"; for(i = 0; i <= 20; i++){ Pz = V.pose(paramsAt(d, i/20)); pts.push(Pz[key]); if(V.both) pts2.push(Pz.far[key]); }
  return '<path class="x2-trace" d="' + ln(pts) + '"/>' + (V.both ? '<path class="x2-trace" d="' + ln(pts2) + '"/>' : '');   /* both (X3b): Weg beider Seiten (Frontansicht) */
}
/* Fehlbild-Markierung: Ring um ein Gelenk, optional Pfeil (dir: w o n s) */
function errMark(P, m, V){
  var s = "", c, jointPt = V ? V.jointPt : seiteJointPt;
  if(m && m.ring){ c = ringPt(P, m.ring, jointPt); s += '<circle class="x2-ring" cx="' + f1(c.x) + '" cy="' + f1(c.y) + '" r="' + m.ring.r + '"/>'; }
  if(m && m.pfeil){ var q = jointPt(P, m.pfeil.j), x = q.x + m.pfeil.dx, y = q.y + m.pfeil.dy, L = m.pfeil.l || 16, dr = m.pfeil.dir || "w";
    var v = {w:[-1, 0], o:[1, 0], n:[0, -1], s:[0, 1]}[dr], px = -v[1], py = v[0], ex = x + v[0]*L, ey = y + v[1]*L;
    s += '<path class="x2-arrow" d="M' + f1(x) + ' ' + f1(y) + 'L' + f1(ex) + ' ' + f1(ey) + 'M' + f1(ex - v[0]*5 + px*4) + ' ' + f1(ey - v[1]*5 + py*4) + 'L' + f1(ex) + ' ' + f1(ey) + 'L' + f1(ex - v[0]*5 - px*4) + ' ' + f1(ey - v[1]*5 - py*4) + '"/>';
  }
  return s;
}
function stageSvg(d, P, o){
  o = o || {};
  var s = floorSvg(d, P);
  if(o.trace && d.fuehrung && d.fuehrung.weg) s += trace(d);
  var V = VW(d);
  s += V.fig(P, d, o);
  s += V.guides(P, {bad:o.bad, body:!!(d.fuehrung && d.fuehrung.koerper), spine:o.spine !== false && !!(d.fuehrung && (d.fuehrung.ruecken || d.fuehrung.koerper)), gaze:o.gaze !== false && !!(d.fuehrung && d.fuehrung.blick)});
  if(o.marks) s += markers(P, d);
  return s;
}

/* =============================== 4 Datensätze =============================== */
var DATA = {}, ALIAS = {};
function canon(name){ return DATA[name] ? name : (ALIAS[name] || name); }
var VALS = {   /* Live-Werte: Schlüssel exvis2.wert.<art> beschreibt den Wert */
  knie:{f:function(P){ return Math.round(P.k) + "°"; }},
  rumpf:{f:function(P){ return Math.round(P.th) + "°"; }},
  huefte:{f:function(P, P0){ return Math.round((P0.H.x - P.H.x)*XM.CM) + " cm"; }}
};

/* ----- Rumänisches Kreuzheben Kurzhantel (Inhalte: docs/design-2.0/exvis-muster/page.html, von Nutzer am 12.11.2026 freigegeben) ----- */
DATA["Rumänisches Kreuzheben Kurzhantel"] = {
  texte:"exvis2.rdl", ansicht:"seite",
  geraet:[{t:"boden"}, {t:"kurzhantel", am:"bein", c:6.4}],
  stand:"frei", last:.27,                                   /* Rechnung: zwei Hanteln zu je 10 kg bei 75 kg Körpergewicht (Annahme der Prüfung, keine Empfehlung) */
  keys:[{u:0, p:{s:3, k:10, th:0, r:0, n:0}}, {u:1, p:{s:-3, k:18, th:64, r:0, n:0}}],
  takt:[2600, 500, 1600, 700],                              /* absenken, halten, aufrichten, oben (ms) */
  phasen:{ruhe:[{bis:.02, k:"start"}, {bis:.98, k:"mitte"}, {bis:1.01, k:"ende"}], lauf:["ab", "halten", "auf", "oben"], knoepfe:[{u:0, k:"start"}, {u:.5, k:"mitte"}, {u:1, k:"ende"}]},
  steigt:"ab", kreisFrei:false,
  muskeln:["beinbeuger", "gesaess", "ruecken"],
  werte:["knie", "rumpf", "huefte"],
  legende:["muskeln", "ruecken", "weg.kh"],
  fuehrung:{ruecken:true, blick:true, weg:"G"},
  punkte:[
    {ort:{j:"sp4", rueck:[11, 30], ziel:"sp4"}},
    {ort:{j:"H", von:[-12, 3], nach:[-34, 10], ziel:"H", tol:13, frei:true}},
    {ort:{j:"K", von:[7, 3], nach:[31, 17], ziel:"K", frei:true}},
    {ort:{j:"G", von:[7, -3], nach:[30, -13], ziel:"G"}},
    {ort:{j:"HD", kopf:[11, 30], ziel:"HD"}}
  ],
  ablauf:[{a:true}, {a:true}, {a:false}, {a:true}],         /* a: zusätzliche Zeile für Atmung oder Tempo */
  tiefe:true, einstellung:false,
  fehler:[
    {pose:{s:-2, k:16, th:52, r:58, n:-6}, bad:true, mark:{ring:{j:"sp2", r:17}}, gelenk:"r", ref:1},
    {pose:{s:24, k:62, th:38, r:0, n:0}, mark:{ring:{j:"K", r:13}}, gelenk:"k", ref:1},
    {pose:{s:-3, k:18, th:64, r:0, n:0, a:10}, mark:{ring:{j:"G", r:12}, pfeil:{j:"G", dx:-14, dy:18, l:16, dir:"w"}}, gelenk:"a", ref:1},
    {pose:{s:6, k:6, th:-13, r:-8, n:-4}, mark:{ring:{j:"sp2", r:15}}, gelenk:"th", ref:0}
  ],
  abbruch:{n:4, note:true},
  /* Belege: Aussage (Abschnitt.Nummer) -> Index in quellen. "regel" = Plan-Regel für Abbruchkriterien (nur abbruch.*), "bild" = reine Bildhilfe ohne eigene Aussage.
     Zuordnung nach den abgerufenen Seiten (ACE = 0, STB = 1); Ausnahmen und Lücken stehen in docs/design-2.0/FORTSCHRITT-EXVIS2.md */
  belege:{"punkt.1":[0, 1], "punkt.2":[0, 1], "punkt.3":[0, 2], "punkt.4":[0, 2], "punkt.5":[0],
    "ablauf.1":[0, 1], "ablauf.2":[0, 1, 2], "ablauf.3":[0, 2], "ablauf.4":[0, 1, 3],
    "tiefe":[0, 1, 2], "fehler.1":[0, 1], "fehler.2":[0, 2], "fehler.3":[0], "fehler.4":[1],
    "abbruch.1":"regel", "abbruch.2":"regel", "abbruch.3":[2], "abbruch.4":"regel", "abbruch.note":[0, 1]},
  quellen:[
    {url:"https://www.acefitness.org/continuing-education/prosource/january-2016/5767/ace-technique-series-romanian-deadlift/", org:true},
    {url:"https://www.stb.de/fileadmin/STB.de/GYMWELT/Fitness_und_Gesundheit/Kreuzheben_04-2026_new.pdf", org:true},
    {url:"https://www.nsca.com/education/articles/kinetic-select/romanian-deadlift-rdl/", org:true},
    {url:"https://www.unmc.edu/cfhl/_documents/rdl_transcript.txt", org:true}
  ],
  hinweis:"person",                                           /* person: freie Gewichte und Körpergewicht; geraet: Maschinen und Kabelzug */
  abweichung:true, rechnung:true,
  abgenommen:true,                                          /* Opus, 12.11.2026 */
  abnahme:{datum:"2026-11-12", commit:"0654b19", urteil:"abgenommen mit Auflagen, Auflage NA-1 behoben"}
};

/* =============================== 5 Prüfung und Anzeige =============================== */
function limits(){
  var L = BL.exvis && BL.exvis.limits || {};
  return {elbow:L.elbow || [-8, 155], knee:L.knee || [-8, 155], hip:L.hip || [-30, 140], sho:L.sho || [-70, 190]};
}
var VIEW = {seite:{ready:true}, front:{ready:false}, oben:{ready:false}};
/* Ansicht-Schicht (X3b): registerView(id, impl). impl: pose(p) -> P (mit P.J {knee,hip,sho,elbow,farKnee,farElbow,spine}, P.clamp {arm,farArm,farLeg}, P.A/P.fr/P.lift/P.far.A/P.far.fr für den Baustein boden),
   fig(P,d,o), guides(P,o), pts4(P,d), bodyHit(P,q), named (Liste benannter Punkte), jointPt(P,j), markPts(P,ort), jval(P,g); optional checkPose(P,d,u,tag,bad), checkAll(d,{us,paramsAt,bad}). Die Seitenansicht ist `seite`. */
var SEITE = {id:"seite", pose:function(p){ return XM.pose(p); }, fig:fig, guides:guides, pts4:pts4, bodyHit:bodyHit, named:NAMEDPTS, jointPt:jointPt, markPts:markPts, jval:jval};
var VIEWS = {seite:SEITE};
function VW(d){ return VIEWS[d && d.ansicht] || SEITE; }
function seiteJointPt(P, j){ return jointPt(P, j); }
function registerView(id, impl){ VIEWS[id] = impl; VIEW[id] = {ready:true}; api.views[id] = true; var pi = api.plannedViews.indexOf(id); if(pi >= 0) api.plannedViews.splice(pi, 1); }   /* eine gebaute Ansicht ist nicht mehr „geplant“ */
var STILL_PREVIEW = false;
function has(name){
  name = canon(name);
  var d = DATA[name];
  if(!d || !VIEW[d.ansicht] || !VIEW[d.ansicht].ready) return false;
  if(d.abgenommen === true) return true;
  return api.preview === true || previewFlag();
}
/* Nur Tests setzen den Schalter: BL.exvis2.preview = true oder localStorage["bl.exvis2.preview"] = "1" */
function previewFlag(){ try{ return typeof localStorage !== "undefined" && localStorage.getItem("bl.exvis2.preview") === "1"; }catch(e){ return false; } }
function names(){ return Object.keys(DATA); }
/* X6c-2 (E10): Datensätze mit mehreren Bauarten (Feld bauarten). Der erste Eintrag ist der Datensatz selbst; jede weitere Bauart überschreibt nur die Felder aus BAU_FELDER. Ohne bauarten (oder Index 0) ist alles wie zuvor. */
var BAU_FELDER = ["vb", "vbErr", "geraet", "keys", "punkte", "fehler"];
function bauD(d, i){
  if(!(i >= 1) || !d || !d.bauarten || !d.bauarten[i]) return d;
  var c = {}, k, o = d.bauarten[i].d || {};
  for(k in d) c[k] = d[k];
  for(k in o) c[k] = o[k];
  return c;
}
/* Indizes der sichtbaren Bauarten; leer, wenn keine weitere Bauart freigegeben ist (abgenommen:true) und die Vorschau aus ist: dann verhält sich das Blatt wie ohne bauarten */
function bauAktiv(d){
  var b = d && d.bauarten, r = [0], i, pv;
  if(!b || b.length < 2) return [];
  pv = api.preview === true || previewFlag();
  for(i = 1; i < b.length; i++) if(b[i].abgenommen === true || pv) r.push(i);
  return r.length > 1 ? r : [];
}
function poseAt(name, u, bi){ var d = bauD(DATA[canon(name)], bi); return VW(d).pose(paramsAt(d, u)); }
function errorPose(name, i, bi){ var d = bauD(DATA[canon(name)], bi), e = d.fehler[i]; return VW(d).pose(e.pose); }

/* Alle Textschlüssel eines Datensatzes (für Vollständigkeitsprüfung de/en und Anzeige) */
function textKeys(name){
  var d = DATA[canon(name)], b = d.texte, k = [b + ".sub", b + ".alt", b + ".scrub"];
  (d.punkte || []).forEach(function(x, i){ k.push(b + ".punkt." + (i + 1) + ".t", b + ".punkt." + (i + 1) + ".s"); });
  (d.ablauf || []).forEach(function(x, i){ k.push(b + ".ablauf." + (i + 1) + ".t", b + ".ablauf." + (i + 1) + ".s"); if(x.a) k.push(b + ".ablauf." + (i + 1) + ".a"); });
  if(d.tiefe) k.push(b + ".tiefe.s");
  if(d.tiefe && d.tiefeTitel) k.push(b + ".tiefe.h");
  if(d.variante) k.push(b + ".variante", "exvis2.ui.variante");
  if(d.einstellung) k.push(b + ".einst.s");
  (d.fehler || []).forEach(function(x, i){ k.push(b + ".fehler." + (i + 1) + ".h", b + ".fehler." + (i + 1) + ".why", b + ".fehler." + (i + 1) + ".fix"); });
  for(var i = 1; d.abbruch && i <= d.abbruch.n; i++) k.push(b + ".abbruch." + i);
  if(d.abbruch && d.abbruch.note) k.push(b + ".abbruch.note");
  (d.quellen || []).forEach(function(x, i){ k.push(b + ".quelle." + (i + 1)); });
  k.push(b + ".quellen.intro");
  (d.werte || []).forEach(function(w){ k.push("exvis2.ui.wert." + w); });
  (d.legende || []).forEach(function(l){ k.push("exvis2.ui.leg." + l); });
  if(d.abweichung) k.push(b + ".abweichung");
  if(d.bildnote) k.push(b + ".bildnote");
  if(d.rechnung) k.push(b + ".rechnung");
  var ph = {};
  ((d.phasen && d.phasen.ruhe) || []).forEach(function(x){ ph[x.k] = 1; });
  ((d.phasen && d.phasen.lauf) || []).forEach(function(x){ ph[x] = 1; });
  ((d.phasen && d.phasen.knoepfe) || []).forEach(function(x){ ph[x.k] = 1; });
  Object.keys(ph).forEach(function(x){ k.push(b + ".ph." + x + ".n", b + ".ph." + x + ".h"); });
  ((d.phasen && d.phasen.knoepfe) || []).forEach(function(x){ k.push(b + ".ph." + x.k + ".b"); });
  return k;
}
/* Textschlüssel der Blätter (X6d-3): Überschrift des Umschalters und ein Knopf je Blatt, mit dem Vorsatz des ersten Blatts */
function textKeysBlatt(name){
  var d = DATA[canon(name)], b = d.blaetter || [], k = [], i;
  if(b.length < 2) return k;
  k.push(d.texte + ".wahl.h"); for(i = 1; i <= b.length; i++) k.push(d.texte + ".wahl." + i);
  return k;
}
/* Textschlüssel der weiteren Bauarten (X6c-2): Blatt-Vorsatz ist der der ersten weiteren Bauart; die Schlüssel der übrigen Bauarten tragen deren eigenen Vorsatz */
function textKeysBau(name){
  var d = DATA[canon(name)], b = d.bauarten || [], k = [], T;
  if(b.length < 2 || !b[1].texte) return k;
  T = b[1].texte;
  k.push(T + ".wahl.h", T + ".wahl.1", T + ".sub", T + ".bildnote.1", T + ".abweichung");
  b.forEach(function(x, i){ if(i < 1 || !x.texte) return; k.push(x.texte + ".wahl." + (i + 1), x.texte + ".bildnote." + (i + 1), x.texte + ".alt." + (i + 1)); });
  return k;
}
/* Aussagen, die einen Beleg brauchen (Überschriften und Bedienungstexte nicht) */
function belegIds(d){
  var r = [], i;
  (d.punkte || []).forEach(function(x, n){ r.push("punkt." + (n + 1)); });
  (d.ablauf || []).forEach(function(x, n){ r.push("ablauf." + (n + 1)); });
  if(d.tiefe) r.push("tiefe"); if(d.einstellung) r.push("einst"); if(d.variante) r.push("variante");
  (d.fehler || []).forEach(function(x, n){ r.push("fehler." + (n + 1)); });
  for(i = 1; d.abbruch && i <= d.abbruch.n; i++) r.push("abbruch." + i);
  if(d.abbruch && d.abbruch.note) r.push("abbruch.note");
  return r;
}
var UI_KEYS = ["play", "pause", "gruppe", "achten", "ablauf", "tiefe", "einstellung", "fehler", "abbruch", "quellen", "besser", "fehlbild", "hinweis.person", "hinweis.geraet", "karte.h", "haupt", "hilfs",
  "leg.muskeln", "leg.ruecken", "leg.weg.kh", "wert.knie", "wert.rumpf", "wert.huefte", "kein.bild"].map(function(x){ return "exvis2.ui." + x; });

/* Gelenkwert für den Vergleich Fehlbild gegen richtige Pose: Winkel in Grad oder Strecke in Einheiten */
function jval(P, g){
  if(g === "a") return P.a;
  if(g === "r") return P.r;
  if(g === "k") return P.k;
  if(g === "th") return P.th;
  if(g === "s") return P.s;
  if(g === "G") return P.G.x;
  if(g === "Gy") return P.G.y;
  if(g === "fk") return P.far.k;
  if(g === "e") return P.e;
  if(g === "n") return P.n;
  if(g === "Hx") return P.H.x;
  if(g === "Hy") return P.H.y;
  if(g === "Kx") return P.K.x;
  if(g === "Ex") return P.E.x;
  if(g === "Ey") return P.E.y;
  if(g === "fAx") return P.far.A.x;
  if(g === "fr") return P.fr;   /* X6c: Fußdrehung (Grad), Fehlbild „Fersen heben ab“ */
  if(g === "Sy") return P.S.y;
  if(g === "Hdev"){ var ax = P.S.x - P.A.x, ay = P.S.y - P.A.y, L = Math.sqrt(ax*ax + ay*ay) || 1; return ((P.H.x - P.A.x)*ay - (P.H.y - P.A.y)*ax)/L; }   /* Abstand der Hüfte von der Linie Knöchel-Schulter (Einheiten, mit Vorzeichen) */
  return NaN;
}
var VB_STAGE = [20, 2, 260, 212], VB_ERR = [44, 26, 200, 186];
function pts4(P, d){   /* Punkte der Figur mit Platzbedarf (Radius) für die Prüfung „im Bildausschnitt“ */
  var o = [["A", 8], ["K", 8], ["H", 12], ["S", 8], ["HD", 11], ["E", 6], ["W", 6], ["G", 8]], r = [];
  o.forEach(function(q){ r.push([P[q[0]], q[1], q[0]]); });
  P.sp.forEach(function(p, i){ r.push([p, 11, "sp" + i]); });
  ["A", "K", "H", "S", "E", "W", "G"].forEach(function(q){ r.push([P.far[q], 8, "fern " + q]); });
  r.push([{x:P.A.x + XM.FOOT.front + 1, y:XM.FLOOR}, 0, "Schuh"], [{x:P.far.A.x - XM.FOOT.back, y:XM.FLOOR}, 0, "Schuh fern"]);
  return r;
}
function inView(pt, rad, vb){ return pt.x - rad >= vb[0] && pt.x + rad <= vb[0] + vb[2] && pt.y - rad >= vb[1] && pt.y + rad <= vb[1] + vb[3]; }
/** check(name[, texte]) -> Liste der Verstöße (leer = in Ordnung). texte: {de:{…}, en:{…}} prüft zusätzlich die Vollständigkeit der Schlüssel. */
function check(name, texte){
  name = canon(name);
  var d = DATA[name], v;
  if(!d) return ["Kein Datensatz für " + name];
  v = checkD(name, d, texte, "");
  if(d.blaetter && d.bauarten) v.push("Blätter und Bauarten zugleich sind nicht vorgesehen");
  if(d.blaetter) v = v.concat(checkBlaetter(name, d, texte));
  return d.bauarten ? v.concat(checkBau(name, d, texte)) : v;
}
/* Prüfung des Feldes blaetter (X6d-3 E9.5): Aufbau, Teil-Datensätze, Texte wahl.*; Meldungen beginnen mit „Blatt <k>: “. Der Teil-Datensatz selbst wird mit check(name) geprüft. */
function checkBlaetter(name, d, texte){
  var v = [], b = d.blaetter, ks = [], i, j, k;
  if(!Array.isArray(b) || b.length < 2){ v.push("Blätter: mindestens zwei Einträge"); return v; }
  if(b.length > 4) v.push("Blätter: höchstens vier Einträge");
  if(!b[0] || b[0].name !== undefined) v.push("Blätter: der erste Eintrag ist der Datensatz selbst (kein name)");
  b.forEach(function(x){ if(x && x.k) ks.push(x.k); });
  if(!(b[0] && /^[a-z0-9]+$/.test(b[0].k || ""))) v.push("Blätter: k des ersten Eintrags fehlt oder ist nicht klein geschrieben");
  for(i = 1; i < b.length; i++){
    var x = b[i] || {}, pre = "Blatt " + (x.k || i) + ": ", td = DATA[x.name], bad = function(m){ v.push(pre + m); };
    if(!/^[a-z0-9]+$/.test(x.k || "")) bad("k fehlt oder ist nicht klein geschrieben"); else if(ks.indexOf(x.k) !== ks.lastIndexOf(x.k)) bad("k kommt mehrfach vor");
    if(!td){ bad("Datensatz unbekannt: " + x.name); continue; }
    if(td.teilVon !== name) bad("teilVon fehlt oder ist nicht " + name);
    if(!td.texte || td.texte === d.texte) bad("eigener Textpräfix fehlt");
    Object.keys(DATA).forEach(function(nm){ if(DATA[nm] !== td && DATA[nm].texte === td.texte) bad("Textpräfix wird von " + nm + " benutzt"); });
    if(td.abgenommen === true && d.abgenommen !== true) bad("abgenommen:true, solange der Datensatz selbst nicht freigegeben ist");
    if(td.bauarten || td.blaetter) bad("trägt selbst bauarten oder blaetter");
  }
  if(texte) textKeysBlatt(name).forEach(function(kk){ ["de", "en"].forEach(function(lg){ if(!(texte[lg] && texte[lg][kk])) v.push("Blatt " + ((b[1] && b[1].k) || "") + ": Text fehlt " + lg + " " + kk); }); });
  return v;
}
/* Prüfung der weiteren Bauarten (X6c-2 E10.6): Aufbau, dann die ganze Posenprüfung mit dem Datensatz der Bauart, dann ihre Textschlüssel; Meldungen beginnen mit „Bauart <k>: “ */
function checkBau(name, d, texte){
  var v = [], b = d.bauarten, i, j, n, ks = [], allowed = BAU_FELDER;
  var fremd = {};
  Object.keys(DATA).forEach(function(nm){ if(DATA[nm] !== d && DATA[nm].texte) fremd[DATA[nm].texte] = 1; });
  if(!Array.isArray(b) || b.length < 2){ v.push("Bauarten: mindestens zwei Einträge"); return v; }
  if(!b[0] || b[0].d !== undefined) v.push("Bauarten: der erste Eintrag ist der Datensatz selbst (kein d)");
  if(!(b[0] && /^[a-z0-9]+$/.test(b[0].k || ""))) v.push("Bauarten: k des ersten Eintrags fehlt oder ist nicht klein geschrieben");
  b.forEach(function(x){ if(x && x.k) ks.push(x.k); });
  for(i = 1; i < b.length; i++){
    var x = b[i] || {}, pre = "Bauart " + (x.k || i) + ": ", bi = i, dd = x.d, oks = true;
    var bad = function(m){ v.push(pre + m); };
    if(!/^[a-z0-9]+$/.test(x.k || "")) bad("k fehlt oder ist nicht klein geschrieben"); else if(ks.indexOf(x.k) !== ks.lastIndexOf(x.k)) bad("k kommt mehrfach vor");
    if(!x.texte || !/^exvis2\.[a-z0-9_]+$/.test(x.texte)) bad("Textpräfix fehlt oder ist ungültig");
    else {
      if(x.texte === d.texte) bad("Textpräfix gleich dem des Datensatzes");
      if(fremd[x.texte]) bad("Textpräfix wird von einem anderen Datensatz benutzt");
      for(j = 1; j < b.length; j++) if(j !== i && b[j] && b[j].texte === x.texte) bad("Textpräfix wird von einer anderen Bauart benutzt");
    }
    if(typeof x.abgenommen !== "boolean") bad("abgenommen muss true oder false sein");
    else if(x.abgenommen === true && d.abgenommen !== true) bad("abgenommen:true, solange der Datensatz selbst nicht freigegeben ist");
    if(!dd || typeof dd !== "object"){ bad("d fehlt"); oks = false; }
    else {
      Object.keys(dd).forEach(function(kk){ if(allowed.indexOf(kk) < 0) bad("unzulässiges Feld in d: " + kk); });
      allowed.forEach(function(kk){ if(dd[kk] === undefined) bad("d: " + kk + " fehlt"); });
      if(dd.punkte && dd.punkte.length !== (d.punkte || []).length) bad("Zahl der Punkte weicht vom Datensatz ab");
      if(dd.fehler && dd.fehler.length !== (d.fehler || []).length) bad("Zahl der Fehlbilder weicht vom Datensatz ab");
      else (dd.fehler || []).forEach(function(e, n){ var f = d.fehler[n]; if(f && (e.gelenk !== f.gelenk || e.ref !== f.ref)) bad("Fehlbild " + (n + 1) + ": gelenk und ref müssen die des Datensatzes sein"); });
    }
    if(oks) checkD(name, bauD(d, bi), null, pre).forEach(function(m){ v.push(m); });
    if(texte && x.texte) ["de", "en"].forEach(function(lg){
      var m = texte[lg] || {}, need = [x.texte + ".wahl." + (i + 1), x.texte + ".bildnote." + (i + 1), x.texte + ".alt." + (i + 1)];
      if(i === 1) need.push(x.texte + ".wahl.h", x.texte + ".wahl.1", x.texte + ".sub", x.texte + ".bildnote.1", x.texte + ".abweichung");
      need.forEach(function(k){ if(typeof m[k] !== "string" || !m[k].trim()) bad("Text fehlt (" + lg + "): " + k); });
    });
  }
  return v;
}
function checkD(name, d, texte, pre){
  var v = [], L = limits(), i, j, V;
  V = VW(d);
  function bad(m){ v.push(pre + m); }
  /* Datensatz vollständig */
  if(!VIEW[d.ansicht]) bad("Ansicht unbekannt: " + d.ansicht);
  else if(!VIEW[d.ansicht].ready) bad("Ansicht " + d.ansicht + " ist noch nicht gebaut");
  if(!d.texte || !/^exvis2\.[a-z0-9_]+$/.test(d.texte)) bad("Textpräfix fehlt oder ist ungültig");
  if(d.hinweisAlt && !hinweisAlt(name)) bad("hinweisAlt: kein Hinweis (h) am MAP-Eintrag von BL.exvis für " + name);
  if(!d.keys || d.keys.length < 2 || d.keys[0].u !== 0 || d.keys[d.keys.length - 1].u !== 1) bad("keys: mindestens Start (u=0) und Ende (u=1)");
  if(!d.takt || d.takt.length !== 4) bad("takt: vier Zeiten (ab, halten, auf, oben)");
  (d.geraet || []).forEach(function(g){ if(!GEARS[g.t]) bad("Gerätebaustein unbekannt: " + g.t + (GEAR_PLANNED.indexOf(g.t) >= 0 ? " (geplant, noch nicht gebaut)" : "")); });
  if(!(d.geraet || []).some(function(g){ return g.t === "boden"; })) bad("Gerät: Boden fehlt");
  if(!d.muskeln || !d.muskeln.length) bad("muskeln fehlt"); else d.muskeln.forEach(function(m){ if(!MUSC[m]) bad("Muskel-Hervorhebung unbekannt: " + m); });
  if(!d.werte || !d.werte.length || d.werte.length > 3) bad("werte: 1 bis 3 Live-Werte"); else d.werte.forEach(function(w){ if(!VALS[w]) bad("Wertart unbekannt: " + w); });
  if(!d.punkte || d.punkte.length < 3 || d.punkte.length > 5) bad("punkte: 3 bis 5");
  if(!d.ablauf || d.ablauf.length < 3 || d.ablauf.length > 5) bad("ablauf: 3 bis 5 Schritte");
  if(!d.tiefe && !d.einstellung) bad("tiefe oder einstellung fehlt");
  if(!d.fehler || d.fehler.length < 2 || d.fehler.length > 4) bad("fehler: 2 bis 4");
  if(!d.abbruch || !(d.abbruch.n >= 1)) bad("abbruch fehlt");
  if(d.hinweis !== "person" && d.hinweis !== "geraet") bad("hinweis: person oder geraet");
  if(!d.quellen || d.quellen.length < 2) bad("quellen: mindestens 2");
  else {
    d.quellen.forEach(function(q, n){ if(!/^https:\/\/[^\s]+$/.test(q.url || "")) bad("Quelle " + (n + 1) + ": keine https-Adresse"); });
    if(!d.quellen.some(function(q){ return q.org; })) bad("quellen: mindestens eine Fachorganisation oder ein Verband");
  }
  /* Belege: jede Aussage der Abschnitte Punkte, Ablauf, Tiefe, Einstellung, Fehler, Abbruch hat eine Quelle (Index), "regel" (nur Abbruch) oder "bild" */
  var bl = d.belege || {}, ids = belegIds(d);
  ids.forEach(function(id){
    var x = bl[id];
    if(x === undefined) bad("Beleg fehlt: " + id);
    else if(x === "bild") return;
    else if(x === "regel"){ if(id.indexOf("abbruch.") !== 0) bad("Beleg „regel“ nur für Abbruchkriterien: " + id); }
    else if(!Array.isArray(x) || !x.length || x.some(function(i){ return !(i >= 0 && i < (d.quellen || []).length && i === Math.floor(i)); })) bad("Beleg ungültig: " + id);
  });
  Object.keys(bl).forEach(function(id){ if(ids.indexOf(id) < 0) bad("Beleg ohne Aussage: " + id); });
  /* Regel zu Belegen (X3c2-E10): Jede Aussage der Abschnitte Punkte, Ablauf, Tiefe, Einstellung und Fehler trägt mindestens eine Quelle mit org:true.
     Ausnahme nur über die Liste belegOhneOrg im Datensatz; "regel", "bild", abbruch.* und variante sind nicht Teil der Regel. Eine Ausnahme auf Vorrat wird gemeldet. */
  function orgRegel(id){ return /^(punkt\.\d+|ablauf\.\d+|fehler\.\d+|tiefe|einst)$/.test(id); }
  function hatOrg(id){ var x = bl[id]; return Array.isArray(x) && x.some(function(i){ return !!(d.quellen && d.quellen[i] && d.quellen[i].org === true); }); }
  var boh = d.belegOhneOrg;
  if(boh !== undefined && !Array.isArray(boh)) bad("belegOhneOrg muss eine Liste von Schlüsseln sein");
  else {
    ids.forEach(function(id){
      if(!orgRegel(id) || !Array.isArray(bl[id]) || hatOrg(id)) return;
      if(!boh || boh.indexOf(id) < 0) bad("Beleg ohne Fachorganisation: " + id + " trägt keine Quelle mit org:true (Ausnahme nur über belegOhneOrg)");
    });
    (boh || []).forEach(function(id, k){
      if(boh.indexOf(id) < k) bad("belegOhneOrg: " + id + " steht doppelt in der Liste");
      if(ids.indexOf(id) < 0 || !orgRegel(id)) bad("belegOhneOrg: " + id + " gibt es nicht oder fällt nicht unter die Regel (Ausnahme auf Vorrat)");
      else if(!Array.isArray(bl[id])) bad("belegOhneOrg: " + id + " trägt keine Quellen (Beleg „" + bl[id] + "“), die Regel gilt dort nicht (Ausnahme auf Vorrat)");
      else if(hatOrg(id)) bad("belegOhneOrg: " + id + " trägt eine Quelle mit org:true (Ausnahme auf Vorrat)");
    });
  }
  if(typeof d.abgenommen !== "boolean") bad("abgenommen muss true oder false sein");
  /* Abspielen: der Phasenname muss zur Bewegungsrichtung passen. steigt = Name der Phase bei steigendem u ("ab" oder "auf") */
  if(d.steigt !== "ab" && d.steigt !== "auf") bad("steigt muss \"ab\" oder \"auf\" sein (Phasenname bei steigendem u)");
  else if(d.phasen && d.phasen.lauf){
    var opp = d.steigt === "ab" ? "auf" : "ab", pr = null, T4 = d.takt[0] + d.takt[1] + d.takt[2] + d.takt[3], tm;
    if(d.phasen.lauf[0] !== d.steigt || d.phasen.lauf[2] !== opp) bad("phasen.lauf passt nicht zu steigt: erwartet [" + d.steigt + ",halten," + opp + ",...]");
    for(tm = 0; tm < T4; tm += 25){
      var pl = playAt(d, tm);
      if(pr){ var du = pl.u - pr.u; if(du > 1e-6 && pl.u < 1 && pl.k !== d.steigt) bad("Abspielen t=" + tm + ": u steigt, Phase heißt " + pl.k + " statt " + d.steigt); if(du < -1e-6 && pl.k !== opp && pl.u > 0) bad("Abspielen t=" + tm + ": u fällt, Phase heißt " + pl.k + " statt " + opp); }
      pr = pl;
    }
  }
  if(texte){
    ["de", "en"].forEach(function(lg){
      var m = texte[lg] || {};
      textKeys(name).concat(UI_KEYS).forEach(function(k){ if(typeof m[k] !== "string" || !m[k].trim()) bad("Text fehlt (" + lg + "): " + k); });
    });
  }
  if(v.length) return v;
  /* Zwischenstände: jeder Keyframe und neun Zwischenstände */
  var us = [], seen = {}; d.keys.forEach(function(k){ us.push(k.u); });
  for(i = 1; i <= 9; i++) us.push(i/10);
  us = us.filter(function(u){ if(seen[u]) return false; seen[u] = 1; return true; }).sort(function(a, b){ return a - b; });
  function limitsOf(P, tag, rund){
    function rng(n, x, lo, hi){ if(x < lo || x > hi) bad(tag + n + " " + Math.round(x*10)/10 + " Grad außerhalb [" + lo + "," + hi + "]"); }
    rng("Knie", P.J.knee, L.knee[0], L.knee[1]); rng("Hüfte", P.J.hip, L.hip[0], L.hip[1]);
    rng("Ellbogen", P.J.elbow, L.elbow[0], L.elbow[1]); rng("Schulter", P.J.sho, L.sho[0], L.sho[1]);
    rng("Knie fern", P.J.farKnee, L.knee[0], L.knee[1]); rng("Ellbogen fern", P.J.farElbow, L.elbow[0], L.elbow[1]);
    if(P.clamp.arm > 1.5) bad(tag + "Hand erreicht den Griff nicht (Lücke " + f1(P.clamp.arm) + ")");
    if(P.clamp.farArm > 1.5) bad(tag + "ferne Hand erreicht den Griff nicht (Lücke " + f1(P.clamp.farArm) + ")");
    if(P.clamp.farLeg > 1.5) bad(tag + "ferner Fuß erreicht den Boden nicht (Lücke " + f1(P.clamp.farLeg) + ")");
    if(rund && Math.abs(P.J.spine) > 5) bad(tag + "Wirbelsäulenrundung " + Math.round(P.J.spine) + " Grad in richtiger Pose (höchstens 5)");
  }
  function inside(P, vb, tag){ V.pts4(P, d).forEach(function(q){ if(!inView(q[0], q[1], vb)) bad(tag + "Figur außerhalb des Bildausschnitts: " + q[2] + " (" + f1(q[0].x) + ", " + f1(q[0].y) + ")"); }); }
  var minDist = Infinity, hx = null;
  us.forEach(function(u){
    var P = V.pose(paramsAt(d, u)), tag = "u=" + u + ": ";
    limitsOf(P, tag, true);
    d.geraet.forEach(function(g){ var G = GEARS[g.t]; (G.anchors ? G.anchors(P, g) : []).forEach(function(a){ if(a.d > 1.5) bad(tag + a.n + ": Abweichung " + f1(a.d) + " (höchstens 1,5)"); }); });
    if(d.stand === "frei" || d.stand === "spreiz"){
      var c = XM.com(P, d.last), lo = -XM.FOOT.back, fr = P.far.fr*XM.D;
      if(d.stand === "spreiz") lo = Math.min(lo, fr ? P.far.A.x - XM.AX + XM.FOOT.tip*Math.cos(fr) - 7*Math.sin(fr) : P.far.A.x - XM.AX - XM.FOOT.back);   /* hintere Standfläche: Zehenspitze (Ballenstand) oder Ferse des hinteren Fußes */
      if(d.stand === "spreiz"){ var rx = P.far.A.x - XM.AX, sh = (c - rx)/(0 - rx), need = u === 1 && d.vornAnteil ? d.vornAnteil : .5; if(sh < need) bad(tag + "Anteil des vorderen Beins " + Math.round(sh*100) + " Prozent (Hebelregel über die Knöchel), verlangt mindestens " + Math.round(need*100)); }
      if(c < lo || c > XM.FOOT.front) bad(tag + "Schwerpunkt " + f1(c) + " liegt nicht über der Standfläche [" + f1(lo) + "," + XM.FOOT.front + "]");
    }
    if(d.senkrecht){ hx = hx || []; hx.push(P.H.x); }
    if(V.checkPose) V.checkPose(P, d, u, tag, bad);
    inside(P, d.vb || VB_STAGE, tag);
    d.punkte.forEach(function(p, n){ if(!p.ort.ziel) return; var q = V.jointPt(P, p.ort.ziel), tip = V.markPts(P, p.ort).from, dz = XM.dist(tip, q); if(!q || dz >= (p.ort.tol || 12)) bad(tag + "Markierung " + (n + 1) + " zeigt nicht auf ihr Ziel " + p.ort.ziel + " (Abstand " + f1(dz) + ", höchstens 12)"); });
    /* Spitze liegt dem Ziel näher als jedem anderen benannten Punkt (Gelenke, Wirbelsäulenpunkte, Kopf, Hand/Hantel, ferne Seite); Punkte, die mit dem Ziel fast zusammenfallen (unter 8 Einheiten), zählen als dasselbe Teil. Gilt für Markierungen an Gelenken (ort.von); Rückenseite und Kopf (ort.rueck, ort.kopf) sitzen absichtlich auf der Oberfläche.
       Der Kreis (Beschriftung) liegt auf keinem anderen benannten Punkt (mindestens 12 Einheiten Abstand zu Gelenken, Kopf und Hand/Hantel), damit er nicht Kopf, Hantel oder Gelenk eines anderen Teils überdeckt. */
    d.punkte.forEach(function(p, n){ if(!p.ort.ziel) return; var q = V.jointPt(P, p.ort.ziel), m = V.markPts(P, p.ort), tip = m.from, dz = XM.dist(tip, q), near = null, onto = null;
      V.named.forEach(function(nm){ if(nm === p.ort.ziel) return; var o = V.jointPt(P, nm); if(!o || XM.dist(o, q) < 8) return;
        var dd = XM.dist(tip, o); if(!p.ort.rueck && !p.ort.kopf && !p.ort.frei && dd <= dz && (!near || dd < near.d)) near = {n:nm, d:dd};
        var dc = XM.dist(m.to, o); if(dc < 12 && (!onto || dc < onto.d)) onto = {n:nm, d:dc}; });
      if(near) bad(tag + "Markierung " + (n + 1) + " liegt " + near.n + " näher (" + f1(near.d) + ") als ihrem Ziel " + p.ort.ziel + " (" + f1(dz) + ")");
      if(onto) bad(tag + "Markierung " + (n + 1) + ": der Kreis liegt auf " + onto.n + " (Abstand " + f1(onto.d) + ", mindestens 12)");
      if(d.kreisFrei !== false){ var bh = V.bodyHit(P, m.to); if(bh) bad(tag + "Markierung " + (n + 1) + ": der Kreis liegt auf dem Körper (" + bh + ")"); } });
    var mk = d.punkte.map(function(p){ return V.markPts(P, p.ort).to; });
    mk.forEach(function(m, n){ if(!inView(m, 9, d.vb || VB_STAGE)) bad(tag + "Markierung " + (n + 1) + " liegt außerhalb des Bildausschnitts"); });
    for(i = 0; i < mk.length; i++) for(j = i + 1; j < mk.length; j++){ var dd = XM.dist(mk[i], mk[j]); minDist = Math.min(minDist, dd); if(dd < 18) bad(tag + "Markierungen " + (i + 1) + " und " + (j + 1) + " überdecken sich (Abstand " + f1(dd) + ", mindestens 18)"); }
  });
  if(V.checkAll) V.checkAll(d, {us:us, paramsAt:function(u){ return paramsAt(d, u); }, bad:bad});
  if(d.senkrecht && hx){ var hr = Math.max.apply(null, hx) - Math.min.apply(null, hx); if(hr > 3) bad("Hüfte wandert waagerecht " + f1(hr) + " Einheiten (höchstens 3, Bewegung senkrecht)"); }
  /* Fehlbilder */
  d.fehler.forEach(function(e, n){
    var P = V.pose(e.pose), ref = V.pose(paramsAt(d, e.ref)), tag = "Fehlbild " + (n + 1) + ": ";
    limitsOf(P, tag, false);
    if(V.checkPose) V.checkPose(P, d, null, tag, bad, true);
    d.geraet.forEach(function(g){ var G = GEARS[g.t]; (G.anchors ? G.anchors(P, g, {frei:true}) : []).forEach(function(a){ if(a.d > 1.5) bad(tag + a.n + ": Abweichung " + f1(a.d)); }); });
    inside(P, d.vbErr || VB_ERR, tag);
    var diff = Math.abs(V.jval(P, e.gelenk) - V.jval(ref, e.gelenk));
    if(!(diff >= 10)) bad(tag + "weicht im Gelenk " + e.gelenk + " nur um " + f1(diff) + " von der richtigen Pose ab (mindestens 10 Grad oder 8 Einheiten)");
    if(e.mark && e.mark.ring){ var c = ringPt(P, e.mark.ring, V.jointPt), r = e.mark.ring.r; if(!inView(c, r + 1.2, d.vbErr || VB_ERR)) bad(tag + "Markierung außerhalb des Bildausschnitts"); }
  });
  return v;
}

/* ---------- CSS: nur Tokens der App (hell und dunkel über die Klasse is-light, weil Module im Shadow-DOM kein :root sehen) ---------- */
var CSS = '.xv2{--x2-st:var(--sf2,var(--sf));--x2-body:var(--ink2);--x2-far:color-mix(in srgb,var(--mu) 45%,var(--x2-st));--x2-mus:var(--night);--x2-mus2:var(--night2);--x2-db:var(--old);color:var(--ink);font:500 15px/1.5 var(--f-ui,system-ui,sans-serif);min-width:0}' +
  '.xv2.is-light{--x2-mus:var(--night2);--x2-mus2:var(--night2)}' +
  '.xv2 *{box-sizing:border-box}' +
  '.xv2 svg{display:block;width:100%;height:auto}' +
  '.xv2 .x2-near{stroke:var(--x2-body);fill:none;stroke-linecap:round;stroke-linejoin:round}' +
  '.xv2 .x2-far{stroke:var(--x2-far);fill:none;stroke-linecap:round;stroke-linejoin:round}' +
  '.xv2 .x2-cut{stroke:var(--x2-st);fill:none;stroke-linecap:round;stroke-linejoin:round}.xv2 .x2-cutf{fill:var(--x2-st)}' +
  '.xv2 .x2-fillb{fill:var(--x2-body);stroke:none}' +
  '.xv2 .x2-shoe{stroke-width:1}.xv2 .x2-shoe.x2-near{fill:var(--x2-body);stroke:var(--x2-st)}.xv2 .x2-shoe.x2-far{fill:var(--x2-far);stroke:var(--x2-st)}' +
  '.xv2 .x2-mus{stroke:var(--x2-mus);fill:none;stroke-linecap:round}.xv2 .x2-musf{fill:var(--x2-mus)}.xv2 .x2-mus2{stroke:var(--x2-mus2);fill:none;stroke-linecap:round;opacity:.9}' +
  '.xv2 .x2-db{fill:var(--x2-db);stroke:var(--x2-st);stroke-width:1}.xv2 .x2-db.x2-far{fill:var(--x2-far);stroke:var(--x2-st)}.xv2 .x2-dbh{fill:var(--x2-st)}' +
  '.xv2 .x2-floor{stroke:var(--tr2);stroke-width:2;stroke-linecap:round;fill:none}' +
  '.xv2 .x2-bench{fill:var(--tr2);stroke:var(--x2-st);stroke-width:1}.xv2 .x2-benchl{fill:var(--tr);stroke:none}.xv2 .x2-plate{fill:var(--x2-db);stroke:var(--x2-st);stroke-width:1}' +
  '.xv2 .x2-gok{stroke:var(--ok);stroke-width:1.6;stroke-dasharray:5 4;fill:none;stroke-linecap:round}' +
  '.xv2 .x2-gbad{stroke:var(--crit);stroke-width:2.2;fill:none;stroke-linecap:round;stroke-linejoin:round}' +
  '.xv2 .x2-gaze{stroke:var(--mu);stroke-width:1.3;stroke-dasharray:2 3.5;stroke-linecap:round;fill:none}' +
  '.xv2 .x2-trace{stroke:var(--sun);stroke-width:2;stroke-dasharray:2 4;fill:none;stroke-linecap:round}' +
  '.xv2 .x2-lead{stroke:var(--mu);stroke-width:1;fill:none}' +
  '.xv2 .x2-mk{fill:var(--gr);stroke:var(--ink);stroke-width:1.4}.xv2 .x2-mk.x2-bad{stroke:var(--crit)}' +
  '.xv2 .x2-mkt{fill:var(--ink);font:600 10.5px var(--f-ui,system-ui,sans-serif);text-anchor:middle}' +
  '.xv2 .x2-ring{fill:none;stroke:var(--crit);stroke-width:2.4}' +
  '.xv2 .x2-arrow{stroke:var(--crit);stroke-width:2.2;fill:none;stroke-linecap:round;stroke-linejoin:round}' +
  '.xv2 .xv2-sub{margin:0 0 10px;color:var(--mu);font:var(--t-small,500 13px/1.4 var(--f-ui))}' +
  '.xv2 .xv2-stage{background:var(--sf2,var(--sf));border:1px solid var(--tr);border-radius:20px;padding:10px 10px 14px}' +
  '.xv2 .xv2-phase{min-height:30px;display:flex;justify-content:space-between;align-items:baseline;gap:12px;padding:2px 6px 0}' +
  '.xv2 .xv2-phase b{font:var(--t-h2,700 18px/1.2 var(--f-disp));letter-spacing:var(--ls-h2,-.02em);flex:none;max-width:60%;overflow-wrap:break-word}' +
  '.xv2 .xv2-cap{margin:8px 6px 0;color:var(--mu);font-size:13px;line-height:1.4}' +
  '.xv2 .xv2-phase span{color:var(--mu);font-size:14px;text-align:right;min-width:0;overflow-wrap:anywhere}' +
  '.xv2 .xv2-ctl{display:flex;align-items:center;gap:12px;padding:10px 6px 0}' +
  '.xv2 .xv2-play{flex:none;min-width:104px;height:46px;padding:0 14px;border-radius:23px;border:0;background:var(--night);color:var(--night-ink);font:600 15px var(--f-ui,system-ui,sans-serif);cursor:pointer}' +
  '.xv2 button:focus-visible,.xv2 input:focus-visible{outline:2px solid var(--ink);outline-offset:2px}' +
  '.xv2 input[type=range]{flex:1;min-width:0;height:46px;margin:0;accent-color:var(--night-t);background:transparent}' +
  '.xv2 .xv2-seg{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;padding:8px 6px 0}' +
  '.xv2 .xv2-seg button{min-height:44px;padding:0 6px;border-radius:12px;border:1px solid var(--tr2);background:transparent;color:var(--ink2);font:500 14.5px var(--f-ui,system-ui,sans-serif);cursor:pointer;overflow-wrap:anywhere}' +
  '.xv2 .xv2-seg button[aria-pressed=true]{background:var(--nightl);border-color:var(--night-t);color:var(--ink)}' +
  '.xv2 .xv2-vals{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:10px}' +
  '.xv2 .xv2-vals div{background:var(--sf);border:1px solid var(--tr);border-radius:14px;padding:9px 10px;min-width:0}' +
  '.xv2 .xv2-vals b{display:block;font:700 20px/1.1 var(--f-disp,system-ui);font-variant-numeric:tabular-nums}' +
  '.xv2 .xv2-vals span{display:block;color:var(--mu);font-size:12.5px;line-height:1.25;margin-top:3px;overflow-wrap:anywhere}' +
  '.xv2 .xv2-key{display:flex;flex-wrap:wrap;gap:6px 14px;margin-top:10px;color:var(--mu);font-size:13px}' +
  '.xv2 .xv2-key i{display:inline-block;width:18px;height:0;border-top:3px solid;vertical-align:middle;margin-right:6px;border-radius:2px}' +
  '.xv2 .xv2-key .k1{border-color:var(--x2-mus)}.xv2 .xv2-key .k2{border-color:var(--ok);border-top-style:dashed;border-top-width:2px}.xv2 .xv2-key .k3{border-color:var(--sun);border-top-style:dotted;border-top-width:2px}' +
  '.xv2 .xv2-h{margin:30px 0 0;font:var(--t-h1,700 22px/1.15 var(--f-disp));letter-spacing:var(--ls-h1,-.03em)}' +
  '.xv2 ol.xv2-pts{list-style:none;margin:12px 0 0;padding:0}' +
  '.xv2 ol.xv2-pts li{display:grid;grid-template-columns:30px minmax(0,1fr);gap:10px;padding:11px 0;border-top:1px solid var(--tr)}.xv2 ol.xv2-pts li:first-child{border-top:0}' +
  '.xv2 .xv2-n{width:28px;height:28px;border-radius:50%;border:1.4px solid var(--ink);display:grid;place-items:center;font-weight:600;font-size:14px}' +
  '.xv2 ol.xv2-pts b,.xv2 .xv2-steps b{display:block;overflow-wrap:anywhere}.xv2 ol.xv2-pts span{color:var(--ink2);overflow-wrap:anywhere}' +
  '.xv2 .xv2-steps{margin:12px 0 0;padding:0;list-style:none;counter-reset:s}' +
  '.xv2 .xv2-steps li{counter-increment:s;padding:11px 0 11px 40px;position:relative;border-top:1px solid var(--tr);overflow-wrap:anywhere}.xv2 .xv2-steps li:first-child{border-top:0}' +
  '.xv2 .xv2-steps li::before{content:counter(s);position:absolute;left:0;top:11px;font:700 22px/1 var(--f-disp,system-ui);color:var(--accent-t,var(--night-t))}' +
  '.xv2 .xv2-steps em{display:block;font-style:normal;color:var(--mu);font-size:14px}' +
  '.xv2 .xv2-box{margin-top:12px;background:var(--sf);border:1px solid var(--tr);border-radius:16px;padding:14px}' +
  '.xv2 .xv2-box h6{margin:0;font:var(--t-h2,700 18px/1.2 var(--f-disp));letter-spacing:var(--ls-h2,-.02em)}.xv2 .xv2-box p{margin:8px 0 0;overflow-wrap:anywhere}' +
  '.xv2 .xv2-box.warn{background:var(--critl);border-color:color-mix(in srgb,var(--crit) 45%,var(--critl))}.xv2 .xv2-box ul{margin:8px 0 0;padding-left:20px}.xv2 .xv2-box li{margin:4px 0;overflow-wrap:anywhere}' +
  '.xv2 .xv2-errs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:12px}' +
  '.xv2 .xv2-err{--x2-st:var(--sf);background:var(--sf);border:1px solid var(--tr);border-radius:16px;padding:8px 10px 12px;min-width:0}' +
  '.xv2 .xv2-err h6{margin:2px 0 0;font:600 16px/1.25 var(--f-disp,system-ui);color:var(--crit);overflow-wrap:anywhere}' +
  '.xv2 .xv2-err p{margin:5px 0 0;font-size:14px;line-height:1.4;color:var(--ink2);overflow-wrap:break-word;hyphens:auto}.xv2 .xv2-err p b{color:var(--ink)}' +
  '.xv2 details.xv2-src{margin-top:30px;border-top:1px solid var(--tr);padding-top:4px}.xv2 details.xv2-src summary{min-height:44px;display:flex;align-items:center;cursor:pointer;font:var(--t-h1,700 22px/1.15 var(--f-disp))}' +
  '.xv2 details.xv2-src p{margin:8px 0 0;color:var(--ink2);overflow-wrap:anywhere}.xv2 details.xv2-src a{color:var(--accent-t,var(--night-t));overflow-wrap:anywhere}.xv2 .xv2-small{color:var(--mu);font-size:14px}' +
  '.xv2 .xv2-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px}.xv2 .xv2-chips span{border:1.5px solid var(--tr2);border-radius:999px;padding:3px 10px;font:600 12px/1.4 var(--f-ui,system-ui);color:var(--ink2)}' +
  '.xv2 .xv2-chips span.m{background:var(--okl);border-color:var(--ok);color:var(--ink)}.xv2 .xv2-chips span.h{background:var(--nightl);border-color:var(--night-t);color:var(--ink)}.xv2 .xv2-chips em{font-style:normal;font-weight:500;color:var(--mu);margin-left:4px}' +
  '.xv2 .xv2-map{margin-top:12px}.xv2 .bm-fig{max-width:128px}' +
  '.xv2 .xv2-hw{margin:12px 0 0;padding:10px 12px 10px 14px;border-radius:12px;border-left:4px solid var(--sun);background:var(--sf);border-top:1px solid var(--tr);border-right:1px solid var(--tr);border-bottom:1px solid var(--tr);font-size:14px;line-height:1.45;color:var(--ink)}.xv2 .xv2-hw b{display:block;font-weight:700}.xv2 .xv2-hw p{margin:4px 0 0;overflow-wrap:anywhere}.xv2 .xv2-hw small{display:block;margin-top:6px;font-size:13px;color:var(--ink2);overflow-wrap:anywhere}' +
  '.xv2 .xv2-hint{margin:22px 0 0;padding:10px 12px;border-radius:12px;background:var(--sf);border:1px solid var(--tr);color:var(--mu);font-size:13px;line-height:1.4}' +
  '@media (max-width:359px){.xv2 .xv2-errs{grid-template-columns:minmax(0,1fr)}.xv2 .xv2-vals{grid-template-columns:repeat(2,minmax(0,1fr))}}';

function theme(){ try{ return document.documentElement.getAttribute("data-theme") === "light"; }catch(e){ return false; } }
function phaseText(d, key){ return {n:t(d.texte + ".ph." + key + ".n"), h:t(d.texte + ".ph." + key + ".h")}; }
function ruheKey(d, u){ var r = d.phasen.ruhe, i; for(i = 0; i < r.length; i++) if(u <= r[i].bis) return r[i].k; return r[r.length - 1].k; }
function valuesHtml(d, P, P0){ return d.werte.map(function(w, i){ return '<div><b data-x2="v' + i + '">' + esc(VALS[w].f(P, P0)) + '</b><span>' + esc(t("exvis2.ui.wert." + w)) + '</span></div>'; }).join(""); }
function hinweisAlt(name){ var m = BL.exvis && BL.exvis.map && BL.exvis.map[name]; return m && m.h || null; }
function fehlerInner(d, e){   /* Inhalt eines Fehlbilds (ohne das svg-Element); von html und setBau benutzt */
  var V = VW(d), P = V.pose(e.pose);
  return floorSvg(d, P) + V.fig(P, d, {mus:false}) + V.guides(P, {bad:!!e.bad, body:!!(d.fuehrung && d.fuehrung.koerper), spine:!!e.bad, gaze:false}) + errMark(P, e.mark, V);
}
function fehlerHtml(name, d){
  return d.fehler.map(function(e, i){
    var b = d.texte + ".fehler." + (i + 1), h = t(b + ".h");
    return '<div class="xv2-err"><svg viewBox="' + (d.vbErr || VB_ERR).join(" ") + '" role="img" aria-label="' + esc(t("exvis2.ui.fehlbild", {name:h})) + '">' + fehlerInner(d, e) + '</svg><h6>' + esc(h) + '</h6><p>' + esc(t(b + ".why")) + '</p><p><b>' + esc(t("exvis2.ui.besser")) + '</b> ' + esc(t(b + ".fix")) + '</p></div>';
  }).join("");
}
/** html(name, katalogEintrag, muskeln[, opt]) -> HTML-Fragment (enthält ein eigenes <style>). opt.tr: Funktion, die das Körperkarten-Fragment übersetzt (deutscher Quelltext aus BL.bodymap). */
function html1(name, entry, muscles, opt){
  name = canon(name);
  var d = DATA[name]; if(!d) return "";
  opt = opt || {};
  var b = d.texte, P0 = poseAt(name, 0), Pe = poseAt(name, 1), s = "", i;
  var alt = t(b + ".alt", {rumpf:Math.round(Pe.th)});
  var bw = bauAktiv(d), T = bw.length ? d.bauarten[1].texte : b;   /* X6c-2: mit Umschalter kommen sub, Bildnote und abweichung aus dem Vorsatz der Bauart */
  s += '<div class="xv2' + (theme() ? " is-light" : "") + '" data-xv2="' + esc(name) + '" data-u="0"' + (bw.length ? ' data-bau="' + esc(d.bauarten[0].k) + '"' : '') + (opt._hidden ? ' hidden' : '') + '><style>' + CSS + '</style>';
  s += '<p class="xv2-sub">' + esc(t(T + ".sub")) + '</p>';
  s += '<div class="xv2-stage">';
  if(opt._seg) s += opt._seg;   /* X6d-3: Umschalter der Blätter (kommt vom Mantel html) */
  if(bw.length) s += '<div class="xv2-seg" role="group" aria-label="' + esc(t(T + ".wahl.h")) + '" style="grid-template-columns:repeat(' + bw.length + ',minmax(0,1fr));padding:0 6px 8px">' + bw.map(function(bi, n){
    return '<button type="button" data-x2="bau" data-i="' + bi + '" aria-pressed="' + (n === 0 ? "true" : "false") + '">' + esc(t((bi ? d.bauarten[bi].texte : T) + ".wahl." + (bi + 1))) + '</button>'; }).join("") + '</div>';
  s += '<svg data-x2="fig" viewBox="' + (d.vb || VB_STAGE).join(" ") + '" role="img" aria-label="' + esc(alt) + '">' + stageSvg(d, P0, {trace:true, marks:true}) + '</svg>';
  if(d.bildnote) s += '<p class="xv2-cap" data-x2="cap">' + esc(t(bw.length ? T + ".bildnote.1" : b + ".bildnote")) + '</p>';
  var p0 = phaseText(d, ruheKey(d, 0));
  s += '<div class="xv2-phase"><b data-x2="phn">' + esc(p0.n) + '</b><span data-x2="phh">' + esc(p0.h) + '</span></div>';
  s += '<div class="xv2-ctl"><button type="button" class="xv2-play" data-x2="play">' + esc(t("exvis2.ui.play")) + '</button>' +
    '<input type="range" data-x2="scrub" min="0" max="100" value="0" aria-label="' + esc(t(b + ".scrub")) + '" aria-valuetext="' + esc(p0.n) + '"></div>';
  s += '<div class="xv2-seg" role="group" aria-label="' + esc(t("exvis2.ui.gruppe")) + '">' + d.phasen.knoepfe.map(function(k, n){
    return '<button type="button" data-x2="ph" data-u="' + k.u + '" aria-pressed="' + (n === 0 ? "true" : "false") + '">' + esc(t(b + ".ph." + k.k + ".b")) + '</button>'; }).join("") + '</div></div>';
  if(d.hinweisAlt){   /* X6a-E12: derselbe belegte Hinweis wie an der alten Vorlage (BL.exvis.map[name].h), nach der Bühne */
    var hw = hinweisAlt(name);
    /* data-xv-hinweis: Wert fest ("knie"); gilt nur, solange das Blatt der Maschine am Knie das einzige mit hinweisAlt ist. Er ist nur eine Kennung, kein Thema (BS-6; Tests lesen ihn). */
    if(hw){ var hh = '<div class="xv2-hw" data-xv-hinweis="knie"><b>' + esc(hw.titel) + '</b><p>' + esc(hw.text) + '</p><small>' + esc(hw.quelle) + '</small></div>'; s += typeof opt.tr === "function" ? opt.tr(hh) : hh; }
  }
  s += '<div class="xv2-vals">' + valuesHtml(d, P0, P0) + '</div>';
  s += '<div class="xv2-key">' + d.legende.map(function(k, n){ return '<span><i class="k' + (/^weg/.test(k) ? 3 : k === "muskeln" ? 1 : 2) + '"></i>' + esc(t("exvis2.ui.leg." + k)) + '</span>'; }).join("") + '</div>';
  s += '<h5 class="xv2-h">' + esc(t("exvis2.ui.achten")) + '</h5><ol class="xv2-pts">' + d.punkte.map(function(p, n){
    return '<li><div class="xv2-n" aria-hidden="true">' + (n + 1) + '</div><div><b>' + esc(t(b + ".punkt." + (n + 1) + ".t")) + '</b><span>' + esc(t(b + ".punkt." + (n + 1) + ".s")) + '</span></div></li>'; }).join("") + '</ol>';
  s += '<h5 class="xv2-h">' + esc(t("exvis2.ui.ablauf")) + '</h5><ol class="xv2-steps">' + d.ablauf.map(function(a, n){
    return '<li><b>' + esc(t(b + ".ablauf." + (n + 1) + ".t")) + '</b>' + esc(t(b + ".ablauf." + (n + 1) + ".s")) + (a.a ? '<em>' + esc(t(b + ".ablauf." + (n + 1) + ".a")) + '</em>' : '') + '</li>'; }).join("") + '</ol>';
  if(d.tiefe) s += '<div class="xv2-box"><h6>' + esc(t(d.tiefeTitel ? b + ".tiefe.h" : "exvis2.ui.tiefe")) + '</h6><p>' + esc(t(b + ".tiefe.s")) + '</p></div>';
  if(d.einstellung) s += '<div class="xv2-box"><h6>' + esc(t("exvis2.ui.einstellung")) + '</h6><p>' + esc(t(b + ".einst.s")) + '</p></div>';
  if(d.variante) s += '<div class="xv2-box"><h6>' + esc(t("exvis2.ui.variante")) + '</h6><p>' + esc(t(b + ".variante")) + '</p></div>';
  s += '<h5 class="xv2-h">' + esc(t("exvis2.ui.fehler")) + '</h5><div class="xv2-errs">' + fehlerHtml(name, d) + '</div>';
  s += '<div class="xv2-box warn"><h6>' + esc(t("exvis2.ui.abbruch")) + '</h6><ul>';
  for(i = 1; i <= d.abbruch.n; i++) s += '<li>' + esc(t(b + ".abbruch." + i)) + '</li>';
  s += '</ul>' + (d.abbruch.note ? '<p>' + esc(t(b + ".abbruch.note")) + '</p>' : '') + '</div>';
  /* Körperkarte und Muskel-Chips wie in der alten Darstellung */
  var mus = muscles || {};
  if(BL.exvis && typeof BL.exvis.bodyMap === "function"){ try{ var mh = BL.exvis.bodyMap(mus); s += '<div class="xv2-map">' + (typeof opt.tr === "function" ? opt.tr(mh) : mh) + '</div>'; }catch(e){} }
  var chips = ""; ((BL.exvis && BL.exvis.MUSCLES) || []).forEach(function(m){ var v = mus[m] || 0; if(v > 0) chips += '<span class="' + (v >= 1 ? "m" : "h") + '">' + esc(t(m)) + '<em>' + esc(t(v >= 1 ? "exvis2.ui.haupt" : "exvis2.ui.hilfs")) + '</em></span>'; });
  if(chips) s += '<div class="xv2-chips">' + chips + '</div>';
  /* Quellen und Prüfung (eingeklappt) */
  s += '<details class="xv2-src"><summary>' + esc(t("exvis2.ui.quellen")) + '</summary>';
  if(d.rechnung) s += '<p>' + esc(t(b + ".rechnung")) + '</p>';
  s += '<p>' + esc(t(b + ".quellen.intro")) + '</p><p>' + d.quellen.map(function(q, n){ return '<a href="' + esc(q.url) + '" target="_blank" rel="noopener noreferrer">' + esc(t(b + ".quelle." + (n + 1))) + '</a>'; }).join("<br>") + '</p>';
  if(d.abweichung) s += '<p class="xv2-small">' + esc(t(T + ".abweichung")) + '</p>';
  s += '</details>';
  s += '<p class="xv2-hint">' + esc(t("exvis2.ui.hinweis." + d.hinweis)) + '</p></div>';
  return s;
}

/* X6d-3 (E2, E9, GL-8): Datensätze mit mehreren Blättern (Feld blaetter: [{k}, {k, name}, …]). Der erste Eintrag ist der Datensatz selbst, jedes weitere Blatt ein eigener Datensatz (teilVon).
   Sichtbar ist ein weiteres Blatt, wenn sein Datensatz abgenommen:true trägt oder die Vorschau an ist; sonst (und ohne blaetter) liefert html genau das Ergebnis von html1. */
function blattAktiv(d){
  var b = d && d.blaetter, r = [], i, pv, x;
  if(!b || b.length < 2) return [];
  pv = api.preview === true || previewFlag();
  for(i = 1; i < b.length; i++){ x = DATA[b[i].name]; if(x && (x.abgenommen === true || pv)) r.push(i); }
  return r.length ? [0].concat(r) : [];
}
function blattSeg(d, act, n){
  var T = d.texte;
  return '<div class="xv2-seg" role="group" aria-label="' + esc(t(T + ".wahl.h")) + '" style="grid-template-columns:repeat(' + act.length + ',minmax(0,1fr));padding:0 6px 8px">' + act.map(function(bi, j){
    return '<button type="button" data-x2="blatt" data-i="' + j + '" aria-pressed="' + (j === n ? "true" : "false") + '">' + esc(t(T + ".wahl." + (bi + 1))) + '</button>'; }).join("") + '</div>';
}
function html(name, entry, muscles, opt){
  name = canon(name);
  var d = DATA[name], act = d ? blattAktiv(d) : [], s, o, k;
  if(!act.length || (opt && opt._seg !== undefined)) return html1(name, entry, muscles, opt);
  s = '<div class="xv2-bl" data-xv2b="' + esc(name) + '" data-blatt="' + esc(d.blaetter[0].k) + '">';
  act.forEach(function(bi, j){
    o = {}; for(k in (opt || {})) o[k] = opt[k];
    o._hidden = j !== 0; o._seg = blattSeg(d, act, j);
    s += html1(bi ? d.blaetter[bi].name : name, entry, muscles, o);
  });
  return s + '</div>';
}

/* Einzelbild für Tests und Bildschirmfotos: eigenständiges SVG (Tokens müssen im Dokument stehen). o: marks, trace, fehler (Index), theme ("light") */
function frameSvg(name, u, o){
  o = o || {}; name = canon(name); var d = bauD(DATA[name], o.bauart), P, vb = d.vb || VB_STAGE, bad = false, mk = null, V = VW(d);
  if(o.fehler != null){ var e = d.fehler[o.fehler]; P = V.pose(e.pose); vb = d.vbErr || VB_ERR; bad = !!e.bad; mk = e.mark; }
  else P = poseAt(name, u, o.bauart);
  var inner = o.fehler != null ? floorSvg(d, P) + V.fig(P, d, {mus:false}) + V.guides(P, {bad:bad, body:!!(d.fuehrung && d.fuehrung.koerper), spine:bad, gaze:false}) + errMark(P, mk, V) : stageSvg(d, P, {marks:o.marks, trace:o.trace});
  return '<div class="xv2' + (o.theme === "light" ? " is-light" : "") + '"><style>' + CSS + '</style><svg viewBox="' + vb.join(" ") + '" xmlns="http://www.w3.org/2000/svg">' + inner + '</svg></div>';
}

/* ---------- Bedienung: ein Satz Ereignisse an einem Wurzelknoten (Blatt „Ablauf“), Zustand je Darstellung ---------- */
var STATE = typeof WeakMap === "function" ? new WeakMap() : null;
function stateOf(el){ var s = STATE.get(el); if(!s){ s = {u:0, playing:false, raf:0, t0:0, bau:0}; STATE.set(el, s); } return s; }
function q(el, k){ return el.querySelector('[data-x2="' + k + '"]'); }
function render(el, label){
  var name = el.getAttribute("data-xv2"), s = stateOf(el), d = bauD(DATA[name], s.bau), P = poseAt(name, s.u, s.bau), P0 = poseAt(name, 0, s.bau), fg = q(el, "fig");
  if(fg) fg.innerHTML = stageSvg(d, P, {trace:true, marks:true});
  d.werte.forEach(function(w, i){ var n = q(el, "v" + i); if(n) n.textContent = VALS[w].f(P, P0); });
  var sc = q(el, "scrub"); if(sc) sc.value = String(Math.round(s.u*100));
  Array.prototype.forEach.call(el.querySelectorAll('[data-x2="ph"]'), function(b){ b.setAttribute("aria-pressed", String(Math.abs(+b.getAttribute("data-u") - s.u) < .02)); });
  el.setAttribute("data-u", String(Math.round(s.u*1000)/1000));
  var pt = label || phaseText(d, ruheKey(d, s.u)), pn = q(el, "phn"), ph = q(el, "phh");
  if(pn) pn.textContent = pt.n; if(ph) ph.textContent = pt.h; if(sc) sc.setAttribute("aria-valuetext", pt.n);
}
/* X6c-2 E9: Bauart wählen. Hält das Abspielen an, behält u; setzt viewBox, Beschriftung und Inhalt des Bilds, Bildnote, Fehlbilder, Werte, aria-pressed und data-bau neu. Die Knöpfe bleiben stehen (der Fokus bleibt). */
function setBau(el, i){
  var name = el.getAttribute("data-xv2"), D = DATA[name], s = stateOf(el), act = bauAktiv(D), d, fg, cap, T, errs;
  if(!D || act.indexOf(i) < 0 || s.bau === i) return;   /* GL-4: der schon gewählte Knopf ändert nichts (kein Neuzeichnen, das Abspielen läuft weiter) */
  if(s.playing) setPlay(el, false);
  s.bau = i; d = bauD(D, i); T = D.bauarten[1].texte;
  fg = q(el, "fig");
  if(fg){ fg.setAttribute("viewBox", (d.vb || VB_STAGE).join(" ")); fg.setAttribute("aria-label", t(i ? D.bauarten[i].texte + ".alt." + (i + 1) : D.texte + ".alt", {rumpf:Math.round(poseAt(name, 1, i).th)})); }
  cap = q(el, "cap"); if(cap) cap.textContent = t((i ? D.bauarten[i].texte : T) + ".bildnote." + (i + 1));
  errs = el.querySelectorAll(".xv2-err svg");
  Array.prototype.forEach.call(errs, function(sv, n){ if(!d.fehler[n]) return; sv.setAttribute("viewBox", (d.vbErr || VB_ERR).join(" ")); sv.innerHTML = fehlerInner(d, d.fehler[n]); });
  Array.prototype.forEach.call(el.querySelectorAll('[data-x2="bau"]'), function(b){ b.setAttribute("aria-pressed", String(+b.getAttribute("data-i") === i)); });
  el.setAttribute("data-bau", D.bauarten[i].k);
  render(el);
}
/* X6d-3 E9.3: Blatt wählen. Der Knopf des gezeigten Blatts ändert nichts; sonst Abspielen anhalten, hidden umsetzen, data-blatt setzen, Fokus auf den gedrückten Knopf des neuen Blatts. */
function setBlatt(el, j){
  var hull = el.parentNode, bl, i, tgt, btn, d;
  if(!hull || !hull.classList || !hull.classList.contains("xv2-bl")) return;
  bl = hull.querySelectorAll(":scope > .xv2"); tgt = bl[j];
  if(!tgt || tgt === el) return;
  if(stateOf(el).playing) setPlay(el, false);
  for(i = 0; i < bl.length; i++){ if(bl[i] === tgt) bl[i].removeAttribute("hidden"); else bl[i].setAttribute("hidden", ""); }
  d = DATA[hull.getAttribute("data-xv2b")];
  hull.setAttribute("data-blatt", d && d.blaetter && d.blaetter[j] ? d.blaetter[j].k : "");
  btn = tgt.querySelector('[data-x2="blatt"][aria-pressed="true"]'); if(btn && btn.focus) btn.focus();
}
function setPlay(el, on){
  var s = stateOf(el), btn = q(el, "play"), d = DATA[el.getAttribute("data-xv2")];
  s.playing = on; if(btn) btn.textContent = t(on ? "exvis2.ui.pause" : "exvis2.ui.play");
  if(on){ s.t0 = 0; s.raf = requestAnimationFrame(function tick(ts){ step(el, ts, tick); }); }
  else { cancelAnimationFrame(s.raf); render(el); }
}
/* Abspielen: Zeit tt (ms) seit Start -> {u, k}; k ist der Phasenname (lauf[0] bei steigendem u, lauf[2] bei fallendem u) */
function playAt(d, ts){
  var T = d.takt, sum = T[0] + T[1] + T[2] + T[3], tt = ts%sum, lauf = d.phasen.lauf;
  if(tt < T[0]) return {u:tt/T[0], k:lauf[0]};
  if(tt < T[0] + T[1]) return {u:1, k:lauf[1]};
  if(tt < T[0] + T[1] + T[2]) return {u:1 - (tt - T[0] - T[1])/T[2], k:lauf[2]};
  return {u:0, k:lauf[3]};
}
function step(el, ts, tick){
  var s = stateOf(el), d = DATA[el.getAttribute("data-xv2")];
  if(!s.playing) return;
  if(!el.isConnected){ s.playing = false; return; }
  if(!s.t0) s.t0 = ts;
  var r = playAt(d, ts - s.t0); s.u = r.u; var k = r.k;
  render(el, phaseText(d, k)); s.raf = requestAnimationFrame(tick);
}
var BOUND = typeof WeakSet === "function" ? new WeakSet() : null;
/** bind(root): hängt Klick- und Eingabe-Ereignisse an root (z. B. das Blatt). Mehrfacher Aufruf ist unschädlich. Wirkt auf alle .xv2 darunter, auch später eingefügte. */
function bind(root){
  if(!root || !root.addEventListener || !BOUND || BOUND.has(root)) return;
  BOUND.add(root);
  root.addEventListener("click", function(ev){
    var tg = ev.target && ev.target.closest ? ev.target.closest("[data-x2]") : null; if(!tg) return;
    var el = tg.closest(".xv2"); if(!el) return;
    var k = tg.getAttribute("data-x2");
    if(k === "play"){ setPlay(el, !stateOf(el).playing); }
    else if(k === "bau"){ setBau(el, +tg.getAttribute("data-i")); }
    else if(k === "blatt"){ setBlatt(el, +tg.getAttribute("data-i")); }
    else if(k === "ph"){ var s = stateOf(el); if(s.playing) setPlay(el, false); s.u = +tg.getAttribute("data-u"); render(el); }
  });
  root.addEventListener("input", function(ev){
    var tg = ev.target && ev.target.closest ? ev.target.closest('[data-x2="scrub"]') : null; if(!tg) return;
    var el = tg.closest(".xv2"); if(!el) return;
    var s = stateOf(el); if(s.playing) setPlay(el, false);
    s.u = (+tg.value)/100; render(el);
  });
}

var api = {
  version:2, alias:ALIAS, values:VALS, muscles:MUSC,
  registerData:function(name, d){ DATA[name] = d; }, registerMuscle:function(id, fn){ MUSC[id] = fn; }, registerValue:function(id, def){ VALS[id] = def; },
  registerAlias:function(map){ Object.keys(map).forEach(function(k){ ALIAS[k] = map[k]; }); }, canon:canon,
  util:{f1:f1, pp:pp, ln:ln, along:along, limb:limb, shoeLow:shoeLow, jointPt:jointPt}, preview:false, views:{seite:true, front:false, oben:false}, plannedViews:["front", "oben"], gearPlanned:GEAR_PLANNED,
  data:DATA, gears:GEARS, belegIds:belegIds, names:names, has:has, html:html, check:check, textKeys:textKeys, textKeysBau:textKeysBau, textKeysBlatt:textKeysBlatt, blattAktiv:blattAktiv, bauAktiv:bauAktiv, bauD:bauD, uiKeys:UI_KEYS, pose:poseAt, errorPose:errorPose, params:function(name, u){ return paramsAt(DATA[name], u); },
  frameSvg:frameSvg, playAt:playAt, bind:bind, registerGear:registerGear, registerView:registerView, setTexts:function(m){ DICT = m || {}; },
  viewOf:VW, model:XM, draw:{fig:fig, guides:guides, markers:markers, stage:stageSvg, markPts:markPts, jointPt:jointPt}, css:CSS, limits:limits
};
BL.exvis2 = api;
/* Dateien, die vor dieser geladen wurden (exvis2.front.js sortiert vor exvis2.js), melden sich über BL.exvis2Boot an */
(BL.exvis2Boot || []).forEach(function(f){ f(api); }); BL.exvis2Boot = [];
})();
