/* ===================================================================
   BL.exvis2 – Paket X6c (docs/PLAN-EXVIS-2.md, „Bauplan X6c: Beinpresse“): Beinpresse im Sitzen (waagerecht), Seitenansicht, Blick nach rechts,
   nach ACE („Seated Leg Press“), Mayo Clinic („Video: Seated leg press with weight machine“), NASM („Leg Press“), UMass Memorial Health, ISSA („Leg Press Exercise Guide …“) und NFPT („How To Do Leg Presses“).
   Lädt nach data/exvis2.x6b.js. Freigeschaltet (abgenommen:true) nach der Abnahme (Feld abnahme); Eintrag in exvis2.bestand.
   X6c-E4 (Motor): ohne Änderung an XM.pose. Die Hüfte bleibt auf dem festen Punkt HUEFTE, der Rumpf liegt in allen Phasen 40 Grad zurückgelehnt an der Lehne (th = −40),
     der Knöchel läuft auf der waagerechten Linie AY. Je Schlüsselstellung rechnet der Datensatz Knie (Zwei-Segment-Dreieck Hüfte–Knöchel), s, k, ox und lift (Funktion bau).
     Schlüsselstellungen in gleichen Schritten des Plattenwegs, linear:true. Fuß: fr = −80 (Sohle flach an der 10 Grad geneigten Platte, Zehen oben).
     Hände: festes Ziel (hand:{x,y}) am Griff neben dem Sitz.
   Eine Änderung an exvis2.js (eigener Commit): jval kennt den Wert „fr“ für das Fehlbild „Fersen heben ab“; sie wirkt nur in check, nicht in der Zeichnung.
   Neue Bausteine (Schemawerte, kein Hersteller; kein Satz im Text hängt an den Maßen):
     pressitz     Ebene back. Sitz mit schräger Lehne (der Baustein sitz_lehne aus exvis2.x3c.js, unverändert) und der Griff neben dem Sitz unter der Hand.
                  g: wie sitz_lehne. Anker: wie sitz_lehne, Hand erreicht den Griff.
     pressplatte  Ebene back. Fußplatte mit fester Neigung (g.pa Grad, wie die Sohle bei fr = pa), Schlitten und waagerechte Führung (x0 bis x1, Höhe ry). Die Platte folgt dem Ballen des Schuhs
                  (Schuhpunkt (14; 7), um P.fr gedreht), nicht dem Knöchel; so bleibt sie im Fehlbild „Fersen heben ab“ stehen. g.dx verschiebt die Platte (nur für Mutationstests).
                  Anker: Ballen an der Platte, Ballen auf der Bahnhöhe g.by (unter 1,5), Sohle flach an der Platte (Ferse; im Fehlbild frei), Platte innerhalb der Führung.
   Belege je Aussage mit Fundstelle: docs/design-2.0/BELEGE-X6C-BEINPRESSE.md. Texte: i18n/parts/exvis2.*.json (Schlüssel exvis2.legpress.*)
   =================================================================== */
(function(){
"use strict";
var X = window.BL && window.BL.exvis2; if(!X || !X.registerData) return;
var XM = X.model, U = X.util, f1 = U.f1;
var R = Math.PI/180;

/* ---------- Festpunkte (Schemawerte) ---------- */
var HUEFTE = {x:120, y:165}, AY = 151, HAND = {x:126, y:176};
var TH = -40, NEIGUNG = 50, FR = -80, PA = FR;      /* Rumpf 40 Grad zurück; Lehne 50 Grad über der Waagerechten; Fuß und Platte 10 Grad aus der Senkrechten */
var BALL = {x:14, y:7};                              /* Ballen im Schuh (Schuhpunkt), Bezug Knöchel */
function rot(v, deg){ var c = Math.cos(deg*R), s = Math.sin(deg*R); return {x:v.x*c - v.y*s, y:v.x*s + v.y*c}; }
function ballOf(P){ var b = rot(BALL, P.fr); return {x:P.A.x + b.x, y:P.A.y + b.y}; }
var DV = {x:Math.cos(PA*R), y:Math.sin(PA*R)}, NV = {x:-Math.sin(PA*R), y:Math.cos(PA*R)};   /* Richtung der Platte (nach oben vorn) und ihre Normale (Plattenseite, nach vorn) */
function planeX(B, y, dx){ return B.x + (dx || 0) + (y - B.y)*DV.x/DV.y; }   /* x der Plattenfläche in der Höhe y */

/* Pose bei gegebener Hüfte H und Knöchel A: Knie aus dem Zwei-Segment-Dreieck (oberhalb der Linie Hüfte–Knöchel), s, k, ox, lift */
function bau(H, A, th, r, fr){
  var a = XM.LEN.thigh, b = XM.LEN.shin, d = XM.dist(H, A), m = {x:(H.x + A.x)/2, y:(H.y + A.y)/2}, h = Math.sqrt(Math.max(0, a*a - d*d/4)), px = -(A.y - H.y)/d, py = (A.x - H.x)/d;
  if(py > 0){ px = -px; py = -py; }
  var K = {x:m.x + px*h, y:m.y + py*h};
  var s = Math.atan2(K.x - A.x, A.y - K.y)/R, k = s + Math.atan2(K.x - H.x, K.y - H.y)/R;
  return {s:s, k:k, th:th, r:r, n:0, ox:A.x - XM.AX, lift:XM.FLOOR - 7 - A.y, fr:fr, hand:{x:HAND.x, y:HAND.y}};
}
/* Knöchel bei Kniebeugung beta (Grad), Hüfte H, Höhe AY */
function ankle(beta){ var d = XM.LEN.thigh*Math.sqrt(2 + 2*Math.cos(beta*R)), dy = AY - HUEFTE.y; return {x:HUEFTE.x + Math.sqrt(d*d - dy*dy), y:AY}; }
function pz(beta){ return bau(HUEFTE, ankle(beta), TH, 0, FR); }
var A0 = ankle(90), A1 = ankle(10), KEYS = [], KI;
for(KI = 0; KI <= 10; KI++){
  var ax = A0.x + (A1.x - A0.x)*KI/10;
  KEYS.push({u:KI/10, p:bau(HUEFTE, {x:ax, y:AY}, TH, 0, FR)});
}
/* Fehlbild 4: Schuh dreht 25 Grad um den Ballen, der Ballen bleibt, die Ferse steht von der Platte ab */
var B0 = (function(){ var b = rot(BALL, FR); return {x:A0.x + b.x, y:A0.y + b.y}; })(), FR4 = FR + 25;
var A4 = (function(){ var b = rot(BALL, FR4); return {x:B0.x - b.x, y:B0.y - b.y}; })();
/* Fehlbild 3: Hüfte 10 Einheiten höher und 8 nach vorn, unterer Rücken rund (th −70, r 30), Schulter bleibt an der Lehne */
var H3 = {x:HUEFTE.x + 8, y:HUEFTE.y - 10};

var SEAT_TOP = HUEFTE.y + 8.5, XS0 = HUEFTE.x - 6.6, BY = B0.y, RY = 181, X0 = 153, X1 = 226;
var K = [{t:"sitz", pt:"H", r:8.5, n:"Gesäß auf dem Sitz", frei:true}, {t:"lehne", pt:"S", r:10.5, n:"Schultern an der Lehne", frei:true}, {t:"lehne", pt:"sp4", r:10.5, n:"Rücken an der Lehne", frei:true}];

function poly4(a, b, c, d, cls){ return '<path class="' + cls + '" stroke-linejoin="round" d="M' + [a, b, c, d].map(U.pp).join("L") + 'Z"/>'; }
X.registerGear("pressitz", {
  layer:"back",
  svg:function(P, g){ var G = P.G; return X.gears.sitz_lehne.svg(P, g) + '<rect class="x2-bench" x="' + f1(G.x - 7) + '" y="' + f1(G.y - 1.8) + '" width="17" height="3.6" rx="1.8"/>'; },   /* Griff seitlich am Sitz, unter der Hand */
  anchors:function(P, g, o){ return X.gears.sitz_lehne.anchors(P, g, o).concat([{n:"Hand erreicht den Griff", d:P.clamp.arm}]); }
});
function plateGeo(P, g){
  var B = ballOf(P), heel = rot({x:-8, y:7}, P.fr), toe = rot({x:21, y:7}, P.fr), pl = function(q){ return Math.abs((q.x)*NV.x + (q.y)*NV.y); };
  var yb = g.ry - 6;
  return {B:B, bottom:{x:planeX(B, yb, g.dx), y:yb}, top:{x:planeX(B, g.top, g.dx), y:g.top}, ballAbstand:Math.abs((g.dx || 0)*NV.x), ballHoehe:Math.abs(B.y - g.by),
    sohle:Math.max(pl({x:P.A.x + heel.x - B.x, y:P.A.y + heel.y - B.y}), pl({x:P.A.x + toe.x - B.x, y:P.A.y + toe.y - B.y})),
    bahn:Math.max(0, g.x0 + 4 - (planeX(B, yb, g.dx) - 4), (planeX(B, yb, g.dx) + 10) - (g.x1 - 4))};
}
X.registerGear("pressplatte", {
  layer:"back",
  svg:function(P, g){
    var o = plateGeo(P, g), s = "", t = 6, tp = {x:o.top.x + NV.x*t, y:o.top.y + NV.y*t}, bt = {x:o.bottom.x + NV.x*t, y:o.bottom.y + NV.y*t};
    s += '<rect class="x2-benchl" x="' + f1(g.x0 - 2.5) + '" y="' + f1(g.ry + 2) + '" width="5" height="' + f1(XM.FLOOR - g.ry - 2) + '"/>';                     /* Stütze am vorderen Sitzende */
    s += '<rect class="x2-benchl" x="' + f1(g.x1 - 2.5) + '" y="' + f1(g.ry + 2) + '" width="5" height="' + f1(XM.FLOOR - g.ry - 2) + '"/>';                     /* Stütze am Ende der Führung */
    s += '<rect class="x2-benchl" x="' + f1(g.x0 - 8) + '" y="' + f1(XM.FLOOR - 3.5) + '" width="' + f1(g.x1 - g.x0 + 16) + '" height="3.5" rx="1.5"/>';        /* Fußträger */
    s += '<rect class="x2-bench" x="' + f1(g.x0 - 2) + '" y="' + f1(g.ry) + '" width="' + f1(g.x1 - g.x0 + 4) + '" height="4" rx="1.5"/>';                       /* Führung */
    s += '<rect class="x2-bench" x="' + f1(o.bottom.x - 5) + '" y="' + f1(g.ry - 8) + '" width="21" height="9" rx="2"/>';                                          /* Schlitten */
    s += poly4(o.top, o.bottom, bt, tp, "x2-bench");                                                                                                              /* Platte */
    return s;
  },
  anchors:function(P, g, o){
    var q = plateGeo(P, g), r = [];
    r.push({n:"Ballen an der Platte", d:q.ballAbstand});
    r.push({n:"Ballen auf der Bahnhöhe der Platte", d:q.ballHoehe});
    if(!(o && o.frei)) r.push({n:"Sohle flach an der Platte", d:q.sohle});
    r.push({n:"Platte innerhalb der Führung", d:q.bahn});
    return r;
  },
  geo:plateGeo
});

/* ---------- Zweite Bauart: schräge 45-Grad-Beinpresse (X6c-2, docs/PLAN-EXVIS-2.md „Bauplan X6c-2“) ----------
   X6c2-E3/E4: Die Beine sind das Bild im Sitzen, um 45 Grad um die Hüfte gedreht: Der Knöchel läuft auf einer Geraden mit 45 Grad Steigung, die Q5 Einheiten
   neben der Hüfte vorbeiführt; Knie- und Kniebeugung sind in jeder Phase die des Bilds im Sitzen. Lehne 35 Grad (th −55), Fuß fr −106,6 (Gegenlesen GL-1).
   Eigene Rechnung bauS: Knieseite links von der Richtung Hüfte–Knöchel, k auf −180 bis 180 gebracht (bau() bleibt für die sitzende Bauart unverändert). */
var H5 = {x:124, y:178}, TH5 = -55, NEIG5 = 35, Q5 = -5, PHI5 = 45, FR5 = -106.6, HAND5 = {x:H5.x + 6, y:H5.y + 11};
function bauS(H, A, th, r, fr){
  var a = XM.LEN.thigh, d = XM.dist(H, A), m = {x:(H.x + A.x)/2, y:(H.y + A.y)/2}, h = Math.sqrt(Math.max(0, a*a - d*d/4)), px = (A.y - H.y)/d, py = -(A.x - H.x)/d;
  var K = {x:m.x + px*h, y:m.y + py*h};
  var s = Math.atan2(K.x - A.x, A.y - K.y)/R, k = s + Math.atan2(K.x - H.x, K.y - H.y)/R;
  k = ((k + 180)%360 + 360)%360 - 180;
  return {s:s, k:k, th:th, r:r, n:0, ox:A.x - XM.AX, lift:XM.FLOOR - 7 - A.y, fr:fr, hand:{x:HAND5.x, y:HAND5.y}};
}
function ankleS(beta){
  var d = XM.LEN.thigh*Math.sqrt(2 + 2*Math.cos(beta*R)), t = Math.sqrt(d*d - Q5*Q5), ph = PHI5*R;
  return {x:H5.x + Q5*(-Math.sin(ph)) + t*Math.cos(ph), y:H5.y + Q5*(-Math.cos(ph)) - t*Math.sin(ph)};
}
function pzS(beta){ return bauS(H5, ankleS(beta), TH5, 0, FR5); }
var S0 = ankleS(90), S1 = ankleS(10), KEYS5 = [], KJ;
for(KJ = 0; KJ <= 10; KJ++) KEYS5.push({u:KJ/10, p:bauS(H5, {x:S0.x + (S1.x - S0.x)*KJ/10, y:S0.y + (S1.y - S0.y)*KJ/10}, TH5, 0, FR5)});
var SB0 = (function(){ var b = rot(BALL, FR5); return {x:S0.x + b.x, y:S0.y + b.y}; })(), FR54 = FR5 + 25;
var SA4 = (function(){ var b = rot(BALL, FR54); return {x:SB0.x - b.x, y:SB0.y - b.y}; })();
var SH3 = (function(){ var o = rot({x:10, y:-12}, -(50 - NEIG5)); return {x:H5.x + o.x, y:H5.y + o.y}; })();   /* Fehlbild 3: der Versatz des Bilds im Sitzen, um den Unterschied der Lehnenneigung gedreht */
var SSEAT_TOP = H5.y + 8.5, SXS0 = H5.x - (10.5 - 8.5*Math.cos(NEIG5*R))/Math.sin(NEIG5*R), SSITZ = 24;
var SDIR = {x:Math.cos(PHI5*R), y:-Math.sin(PHI5*R)}, SNRM = {x:Math.sin(PHI5*R), y:Math.cos(PHI5*R)};   /* Schiene: Richtung nach oben vorn; Normale nach unten vorn */
var SDV = {x:Math.cos(FR5*R), y:Math.sin(FR5*R)}, SNV = {x:-Math.sin(FR5*R), y:Math.cos(FR5*R)};            /* Platte: Richtung und Normale */
function schGeo(P, g){
  var B = ballOf(P), heel = rot({x:-8, y:7}, P.fr), toe = rot({x:21, y:7}, P.fr), pl = function(q){ return Math.abs(q.x*SNV.x + q.y*SNV.y); };
  var dx = g.dx || 0, Bd = {x:B.x + dx*SDIR.x, y:B.y + dx*SDIR.y}, al = (B.x - g.bx)*SDIR.x + (B.y - g.by)*SDIR.y, ac = (B.x - g.bx)*SNRM.x + (B.y - g.by)*SNRM.y;
  return {B:B, top:{x:Bd.x + SDV.x*g.lt, y:Bd.y + SDV.y*g.lt}, bottom:{x:Bd.x - SDV.x*g.lb, y:Bd.y - SDV.y*g.lb}, al:al, ballAbstand:Math.abs(dx), ballBahn:Math.abs(ac),
    sohle:Math.max(pl({x:P.A.x + heel.x - B.x, y:P.A.y + heel.y - B.y}), pl({x:P.A.x + toe.x - B.x, y:P.A.y + toe.y - B.y})), bahn:Math.max(0, g.t0 - al, al - g.t1)};
}
X.registerGear("pressschiene", {
  layer:"back",
  svg:function(P, g){
    var o = schGeo(P, g), t = 6, s = "", at = function(a, c){ return {x:g.bx + SDIR.x*a + SNRM.x*c, y:g.by + SDIR.y*a + SNRM.y*c}; };
    var r0 = at(g.t0 - g.v0, g.c), r1 = at(g.t1 + g.v1, g.c), r2 = at(g.t1 + g.v1, g.c + 4), r3 = at(g.t0 - g.v0, g.c + 4);
    s += '<rect class="x2-benchl" x="' + f1(r1.x - 3) + '" y="' + f1(r1.y) + '" width="5" height="' + f1(XM.FLOOR - r1.y) + '"/>';                                     /* Stütze am oberen Ende der Schiene */
    s += '<rect class="x2-benchl" x="' + f1(r0.x - 2.5) + '" y="' + f1(r0.y) + '" width="5" height="' + f1(XM.FLOOR - r0.y) + '"/>';                                     /* Stütze am unteren Ende */
    s += '<rect class="x2-benchl" x="' + f1(r0.x - 8) + '" y="' + f1(XM.FLOOR - 3.5) + '" width="' + f1(r1.x - r0.x + 16) + '" height="3.5" rx="1.5"/>';                /* Fußträger */
    s += poly4(r0, r1, r2, r3, "x2-bench");                                                                                                                              /* Schiene */
    s += poly4(at(o.al - 7, 4), at(o.al + 7, 4), at(o.al + 7, g.c), at(o.al - 7, g.c), "x2-bench");                                                                      /* Schlitten */
    s += poly4(o.top, o.bottom, {x:o.bottom.x + SNV.x*t, y:o.bottom.y + SNV.y*t}, {x:o.top.x + SNV.x*t, y:o.top.y + SNV.y*t}, "x2-bench");                              /* Platte */
    return s;
  },
  anchors:function(P, g, o){
    var q = schGeo(P, g), r = [];
    r.push({n:"Ballen an der Platte", d:q.ballAbstand});
    r.push({n:"Ballen auf der Bahn der Platte", d:q.ballBahn});
    if(!(o && o.frei)) r.push({n:"Sohle flach an der Platte", d:q.sohle});
    r.push({n:"Platte innerhalb der Schiene", d:q.bahn});
    return r;
  },
  geo:schGeo
});
var SCHIENE = {t:"pressschiene", bx:SB0.x, by:SB0.y, t0:-18, t1:42, lt:16, lb:26, c:30, v0:30, v1:14};

X.registerData("Beinpresse", {
  texte:"exvis2.legpress", ansicht:"seite", vb:[46, 90, 190, 130], vbErr:[46, 90, 190, 130],
  geraet:[{t:"boden", x:[48, 234], fern:"frei"},
    {t:"pressitz", h:XM.FLOOR - SEAT_TOP, x1:XS0 + 38, sitz:38, rueck:84, neigung:NEIGUNG, post:172, kontakt:K},
    {t:"pressplatte", by:BY, top:114, ry:RY, x0:X0, x1:X1}],
  stand:"gestuetzt", last:0,
  keys:KEYS, linear:true,
  takt:[2400, 500, 2600, 700],
  phasen:{ruhe:[{bis:.02, k:"start"}, {bis:.98, k:"mitte"}, {bis:1.01, k:"ende"}], lauf:["auf", "halten", "ab", "start"], knoepfe:[{u:0, k:"start"}, {u:.5, k:"mitte"}, {u:1, k:"ende"}]},
  steigt:"auf",
  muskeln:["quadrizeps", "gesaess", "beinbeuger"],
  werte:["knie"],
  legende:["muskeln", "ruecken"],
  fuehrung:{ruecken:true, blick:false},
  punkte:[
    {ort:{j:"sp3", rueck:[11, 34], ziel:"sp3"}},
    {ort:{j:"H", von:[-6, 9], nach:[-26, 34], ziel:"H"}},
    {ort:{j:"A", von:[4, 9], nach:[-8, 38], ziel:"A"}},
    {ort:{j:"K", von:[0, -7], nach:[-10, -28], ziel:"K"}},
    {ort:{j:"G", von:[2, 4], nach:[14, 24], ziel:"G"}}
  ],
  ablauf:[{a:false}, {a:true}, {a:false}, {a:true}],
  tiefe:true, tiefeTitel:true, einstellung:true,
  fehler:[
    {pose:pz(0), mark:{ring:{j:"K", r:14}}, gelenk:"k", ref:1},
    {pose:pz(115), mark:{ring:{j:"K", r:14}}, gelenk:"k", ref:0},
    {pose:bau(H3, A0, -70, 30, FR), mark:{ring:{j:"H", r:15}}, gelenk:"Hy", ref:0},
    {pose:bau(HUEFTE, A4, TH, 0, FR4), mark:{ring:{j:"A", dx:1, dy:10, r:14}}, gelenk:"fr", ref:0}
  ],
  abbruch:{n:4, note:false},
  belege:{"punkt.1":[0, 2, 3, 4], "punkt.2":[0, 4, 5], "punkt.3":[0, 1, 2, 3, 4], "punkt.4":[0, 1, 2, 3, 4, 5], "punkt.5":[0, 1, 2, 4],
    "ablauf.1":[0, 2], "ablauf.2":[0, 1, 2, 3, 4], "ablauf.3":[0, 4], "ablauf.4":[0, 1, 2, 4, 5],
    "tiefe":[0, 1, 2, 3, 4, 5], "einst":[0, 3, 4, 5], "fehler.1":[1, 2, 4], "fehler.2":[0, 1, 2], "fehler.3":[0, 4, 5], "fehler.4":[0, 4],
    "abbruch.1":"regel", "abbruch.2":"regel", "abbruch.3":"regel", "abbruch.4":"regel"},
  quellen:[
    {url:"https://www.acefitness.org/resources/everyone/exercise-library/154/seated-leg-press/", org:true},
    {url:"https://www.mayoclinic.org/healthy-lifestyle/fitness/multimedia/leg-press/vid-20084684", org:true},
    {url:"https://www.nasm.org/resource-center/exercise-library/leg-press", org:true},
    {url:"https://www.ummhealth.org/health-library/leg-and-knee-exercises-leg-press", org:false},   /* GL-5: Inhalt von WebMD Ignite, ein Gesundheitsportal zählt nach AS-E8 nicht als Fachorganisation */
    {url:"https://www.issaonline.com/blog/post/leg-press-exercise-guide-plus-common-mistakes", org:true},
    {url:"https://nfpt.com/how-to-do-leg-presses/", org:true}
  ],
  hinweis:"geraet",
  abweichung:true, bildnote:true, rechnung:false,
  abgenommen:true, abnahme:"Opus, Abnahme cda57da, 22.11.2026 (docs/TESTREPORT.md)",
  /* X6c2-E2: zweite Bauart im selben Blatt. Der erste Eintrag ist der Datensatz selbst; d überschreibt nur vb, vbErr, geraet, keys, punkte, fehler. Freigeschaltet nach der Abnahme 09cf0e7 (22.11.2026). */
  bauarten:[{k:"sitz"}, {k:"schraeg", texte:"exvis2.legpress45", abgenommen:true, abnahme:"Opus, Abnahme 09cf0e7, 22.11.2026 (docs/TESTREPORT.md, X6c-2)", d:{
    vb:[42, 70, 200, 136.8], vbErr:[42, 70, 200, 136.8],
    geraet:[{t:"boden", x:[48, 234], fern:"frei"},
      {t:"pressitz", h:XM.FLOOR - SSEAT_TOP, x1:SXS0 + SSITZ, sitz:SSITZ, rueck:84, neigung:NEIG5, post:SSEAT_TOP + 4, kontakt:K},
      SCHIENE],
    keys:KEYS5,
    punkte:[
      {ort:{j:"sp7", rueck:[11, 30], ziel:"sp7"}},
      {ort:{j:"H", von:[6, 2], nach:[30, -6], ziel:"H"}},
      {ort:{j:"A", von:[6, 6], nach:[8, 34], ziel:"A"}},
      {ort:{j:"K", von:[-4, -6], nach:[-22, -24], ziel:"K"}},
      {ort:{j:"G", von:[3, 4], nach:[22, 4], ziel:"G"}}
    ],
    fehler:[
      {pose:pzS(0), mark:{ring:{j:"K", r:14}}, gelenk:"k", ref:1},
      {pose:pzS(115), mark:{ring:{j:"K", r:14}}, gelenk:"k", ref:0},
      {pose:bauS(SH3, S0, TH5 - 34, 30, FR5), mark:{ring:{j:"H", dy:9, r:13}}, gelenk:"Hy", ref:0},
      {pose:bauS(H5, SA4, TH5, 0, FR54), mark:{ring:{j:"A", dx:1, dy:10, r:14}}, gelenk:"fr", ref:0}
    ]}}]
});
})();
