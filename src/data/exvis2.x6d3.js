/* ===================================================================
   BL.exvis2 – Paket X6d-3 (docs/PLAN-EXVIS-2.md, „Bauplan X6d-3“ mit Gegenlesen GL-1 bis GL-14): Glute Kickback im Stehen an der Maschine mit Fußplatte,
   zweites Blatt des Übungsblatts „Glute Kickback“ (Feld blaetter am Datensatz in exvis2.x6d.js; Umschalter „Kabelzug / Maschine“).
   Lädt nach data/exvis2.x6d.js. Freigeschaltet (abgenommen:true) nach der Abnahme (Feld abnahme); Eintrag in exvis2.bestand.
   Quellen: CSUN, Student Recreation Center (Eintrag „Glute Press Cable Machine“), Life Fitness (Insignia, Eintrag „Glute (SS-GL)“), Cybex (VR1 Glute). Wortlaut: docs/design-2.0/BELEGE-X6D.md, Abschnitt „X6d-3“.
   X6d3-E5 (Motor): Ohne Änderung an XM.pose. Hüfte auf dem festen Punkt HUEFTE (140; 115,5), Standfuß XST (wie am Kabel), Rumpf th = TH, Hand fest am Griff.
     Der Knöchel des Arbeitsbeins läuft auf einer Geraden von T0 nach T1 (Fußplatte auf der Schiene); je Stellung aus dem Knöchel A: d = |HUEFTE − A|, k = 2·arccos(d/84), φ = atan2(HUEFTE.x − A.x, A.y − HUEFTE.y), s = φ + k/2.
   Neue Bausteine (Seitenansicht, Blick nach rechts zum Gerät; Grundform, kein Hersteller; Maße sind Schemawerte):
     rumpfpolster  Ebene back. Schräges Polster parallel zur Rumpflinie vor dem Rumpf (zwischen Brust und Bauch, M2.1), Ständer bis zum Boden, Griffstange auf Höhe der Hand. Anker: Hand am Griff; Rumpf am Polster (im Fehlbild frei).
     kickplatte    Ebene back. Fußplatte mit fester Neigung auf einer geraden Schiene. Anker: Ballen auf der Bahn der Platte; Sohle flach an der Platte; Platte innerhalb der Schiene (in Fehlbild 2 frei).
   GL-1: Fehlbild 1 hält den Rumpfwinkel und rückt die Figur als Ganzes vom Polster weg (Hüfte nach hinten, Hände am Griff, Platte läuft auf der verlängerten Schiene mit).
   Texte: i18n/parts/exvis2.*.json (Schlüssel exvis2.kickback_m.*)
   =================================================================== */
(function(){
"use strict";
var X = window.BL && window.BL.exvis2; if(!X || !X.registerData) return;
var XM = X.model, U = X.util, f1 = U.f1;
var R = Math.PI/180;

/* ---------- Festpunkte (Schemawerte) ---------- */
var HUEFTE = {x:140, y:115.5}, XST = 138;
var TH = 20, FR = 22;                          /* Rumpfneigung nach vorn (GL-1: näher an „aufrecht“), Neigung der Sohle und der Platte */
var HAND = {x:176, y:106};
var K0 = 56, PHI0 = 10, K1 = 8, PHI1 = 43, NKEY = 10;   /* Knie und Schenkelwinkel (hinter der Senkrechten) am Start und am Ende */
var PAD = {c:10.8, a0:2, a1:46, dick:7};       /* Polster: Abstand von der Rumpflinie (GK3-1: Rumpfvorderkante 10,5, Lücke 0,3), Anfang und Ende entlang des Rumpfs über der Hüfte, Dicke */
var EXT = 26;                                  /* Schiene reicht über das richtige Ende hinaus (Fehlbild 1) */
var SHIFT = 11;                                /* Fehlbild 1: Hüfte so weit nach hinten */
var LEG = 84;

function dOf(k){ return LEG*Math.cos(k/2*R); }
function ziel(k, phi){ return {x:HUEFTE.x - dOf(k)*Math.sin(phi*R), y:HUEFTE.y + dOf(k)*Math.cos(phi*R)}; }
var T0 = ziel(K0, PHI0), T1 = ziel(K1, PHI1);
/* Pose aus dem Knöchelziel A und der Hüfte Hz (Standard: HUEFTE) */
function ausZiel(A, th, fr, Hz, extra){
  Hz = Hz || HUEFTE;
  var dx = Hz.x - A.x, dy = A.y - Hz.y, d = Math.min(LEG - 0.01, Math.hypot(dx, dy)), k = 2*Math.acos(d/LEG)/R, phi = Math.atan2(dx, dy)/R;
  var p = {s:phi + k/2, k:k, th:th, r:0, n:0, fr:fr, ox:A.x - XM.AX, lift:XM.FLOOR - 7 - A.y, hand:{x:HAND.x, y:HAND.y}, far:{leg:{x:XST - A.x, lift:0}}};
  for(var q in (extra || {})) p[q] = extra[q];
  return p;
}
var KEYS = [], KI;
for(KI = 0; KI <= NKEY; KI++){ var u = KI/NKEY; KEYS.push({u:u, p:ausZiel({x:T0.x + (T1.x - T0.x)*u, y:T0.y + (T1.y - T0.y)*u}, TH, FR)}); }

/* Ballen des Schuhs (14; 7 im Schuhmaß), um fr gedreht; Weg und Richtung der Bahn aus Start und Ende */
function ball(P){ return {x:P.A.x + 14*Math.cos(P.fr*R) - 7*Math.sin(P.fr*R), y:P.A.y + 14*Math.sin(P.fr*R) + 7*Math.cos(P.fr*R)}; }
var B0 = ball(XM.pose(KEYS[0].p)), B1 = ball(XM.pose(KEYS[NKEY].p)), BL = Math.hypot(B1.x - B0.x, B1.y - B0.y);
var DIR = {x:(B1.x - B0.x)/BL, y:(B1.y - B0.y)/BL};

/* ---------- Fußplatte auf Schiene ---------- */
function plGeo(P, g){
  g = g || {};
  var a = (g.tilt || 0)*R, dir = {x:DIR.x*Math.cos(a) - DIR.y*Math.sin(a), y:DIR.x*Math.sin(a) + DIR.y*Math.cos(a)}, nrm = {x:-dir.y, y:dir.x};
  var fp = FR + (g.rot || 0), sole = {x:Math.cos(fp*R), y:Math.sin(fp*R)}, sn = {x:-sole.y, y:sole.x};
  var o0 = {x:B0.x + (g.dx || 0), y:B0.y + (g.dy || 0)}, b = ball(P), t = (b.x - o0.x)*dir.x + (b.y - o0.y)*dir.y, tc = Math.max(-2, Math.min(BL + EXT, t));
  var q = (b.x - o0.x)*nrm.x + (b.y - o0.y)*nrm.y, m = {x:o0.x + dir.x*tc, y:o0.y + dir.y*tc};
  return {b:b, t:t, bahn:Math.abs(q), m:m, sohle:Math.abs(P.fr - fp), weg:t, dir:dir, nrm:nrm, sole:sole, sn:sn, o0:o0, sohlenwinkel:fp};
}
X.registerGear("kickplatte", {
  layer:"back",
  svg:function(P, g){
    var o = plGeo(P, g), m = o.m, p = function(a, c){ return {x:m.x + o.sole.x*a + o.sn.x*c, y:m.y + o.sole.y*a + o.sn.y*c}; }, r = function(a, c){ return {x:o.o0.x + o.dir.x*a + o.nrm.x*c, y:o.o0.y + o.dir.y*a + o.nrm.y*c}; };
    var poly = function(pts, cl){ return '<path class="' + cl + '" d="M' + pts.map(U.pp).join("L") + 'Z"/>'; }, s = "";
    var r0 = r(-12, 3.4), r1 = r(BL + EXT, 3.4);
    s += '<rect class="x2-benchl" x="' + f1(r1.x - 2.5) + '" y="' + f1(r1.y) + '" width="5" height="' + f1(XM.FLOOR - r1.y) + '"/>';
    s += '<rect class="x2-benchl" x="' + f1(r0.x - 2.5) + '" y="' + f1(r0.y) + '" width="5" height="' + f1(XM.FLOOR - r0.y) + '"/>';
    s += '<rect class="x2-benchl" x="' + f1(r1.x - 8) + '" y="' + f1(XM.FLOOR - 3.5) + '" width="' + f1(r0.x - r1.x + 16) + '" height="3.5" rx="1.5"/>';
    s += poly([r(-12, -1.6), r(BL + EXT, -1.6), r(BL + EXT, 3.4), r(-12, 3.4)], "x2-bench");
    s += poly([p(-24, 0), p(5, 0), p(5, 2.6), p(-24, 2.6)], "x2-plate");
    return s;
  },
  anchors:function(P, g, o){
    var q = plGeo(P, g), fr = o && o.frei;
    return [{n:"Ballen auf der Bahn der Platte", d:fr && g.frei ? 0 : q.bahn}, {n:"Platte innerhalb der Schiene", d:Math.max(0, -2 - q.t, q.t - BL - EXT - 2)}].concat(fr && g.frei ? [] : [{n:"Sohle flach an der Platte", d:q.sohle}]);
  },
  geo:plGeo
});

/* ---------- Rumpfpolster mit Ständer und Griff ---------- */
function padGeo(P, g){
  g = g || {};
  var e = {x:Math.sin(TH*R), y:-Math.cos(TH*R)}, nn = {x:Math.cos(TH*R), y:Math.sin(TH*R)}, c0 = PAD.c + (g.dc || 0);
  var at = function(a, c){ return {x:HUEFTE.x + e.x*a + nn.x*c, y:HUEFTE.y + e.y*a + nn.y*c}; }, m = 0;
  [2, 3, 4, 5, 6].forEach(function(i){ var q = P.sp[i], c = (q.x - HUEFTE.x)*nn.x + (q.y - HUEFTE.y)*nn.y - (g.dc || 0); m = Math.max(m, Math.abs(c)); });
  var luecke = 1e9;   /* Rumpfvorderkante (halbe Rumpfbreite 10,5) bis Polster, kleinster Wert über die Rückenpunkte */
  [2, 3, 4, 5, 6].forEach(function(i){ var q = P.sp[i], c = (q.x - HUEFTE.x)*nn.x + (q.y - HUEFTE.y)*nn.y; luecke = Math.min(luecke, c0 - (c + 10.5)); });
  return {at:at, e:e, nn:nn, c0:c0, rumpf:m, luecke:luecke, hand:Math.hypot(P.G.x - (HAND.x + (g.gx || 0)), P.G.y - HAND.y), griff:{x:HAND.x + (g.gx || 0), y:HAND.y}};
}
X.registerGear("rumpfpolster", {
  layer:"back",
  svg:function(P, g){
    var o = padGeo(P, g), at = o.at, c0 = o.c0, c1 = c0 + PAD.dick, s = "", gr = o.griff;
    var poly = function(pts, cl){ return '<path class="' + cl + '" stroke-linejoin="round" d="M' + pts.map(U.pp).join("L") + 'Z"/>'; };
    var fx = gr.x + 11;   /* Ständer hinter den Griffen */
    s += '<rect class="x2-benchl" x="' + f1(fx - 2.5) + '" y="' + f1(at(PAD.a1, c1).y - 6) + '" width="5" height="' + f1(XM.FLOOR - at(PAD.a1, c1).y + 6) + '"/>';
    s += '<rect class="x2-benchl" x="' + f1(fx - 13) + '" y="' + f1(XM.FLOOR - 3.5) + '" width="26" height="3.5" rx="1.5"/>';
    s += '<path class="x2-benchl" style="stroke:var(--tr);stroke-width:4;fill:none;stroke-linecap:round" d="M' + U.pp(at(PAD.a1 - 6, c1 + 1)) + "L" + f1(fx) + " " + f1(at(PAD.a1 - 6, c1 + 1).y) + '"/>';
    s += '<path class="x2-benchl" style="stroke:var(--tr);stroke-width:4;fill:none;stroke-linecap:round" d="M' + U.pp(at(PAD.a0 + 6, c1 + 1)) + "L" + f1(fx) + " " + f1(at(PAD.a0 + 6, c1 + 1).y) + '"/>';
    s += poly([at(PAD.a0, c0), at(PAD.a1, c0), at(PAD.a1, c1), at(PAD.a0, c1)], "x2-plate");
    s += '<path class="x2-bench" style="stroke-width:3.4;stroke-linecap:round" d="M' + f1(gr.x - 1) + " " + f1(gr.y + 3) + "L" + f1(fx) + " " + f1(gr.y + 3) + '"/>';
    return s;
  },
  anchors:function(P, g, o){
    var q = padGeo(P, g);
    return [{n:"Hand am Griff", d:Math.max(P.clamp.arm, q.hand)}].concat(o && o.frei ? [] : [{n:"Rumpf am Polster", d:q.rumpf}]);
  },
  geo:padGeo
});

/* ---------- Datensatz ---------- */
/* Fehlbild 1: Rumpf behält die Neigung, die Figur rückt als Ganzes nach hinten (Hüfte SHIFT weiter hinten, Hände am Griff, Platte läuft mit); Knie wie am Ende */
function fehler1(){
  var Hz = {x:HUEFTE.x - SHIFT, y:HUEFTE.y}, k = K1, d = dOf(k), lo = 0, hi = EXT + BL, A, i, t, f;
  /* Knöchel auf der verlängerten Bahn so, dass das Bein wie am Ende gebeugt ist (Abstand d zur Hüfte) */
  for(i = 0; i < 60; i++){ t = (lo + hi)/2; A = {x:T0.x + (T1.x - T0.x)*(t/BL), y:T0.y + (T1.y - T0.y)*(t/BL)}; f = Math.hypot(Hz.x - A.x, Hz.y - A.y); if(f < d) lo = t; else hi = t; }
  return ausZiel(A, TH, FR, Hz);
}
/* Fehlbild 2: Start, Fuß hebt von der Platte ab (5 weiter vorn, 12 höher, Sohle weniger geneigt) */
function fehler2(){ return ausZiel({x:T0.x + 5, y:T0.y - 12}, TH, FR - 6); }

X.registerData("Glute Kickback|maschine", {
  texte:"exvis2.kickback_m", teilVon:"Glute Kickback", ansicht:"seite", vb:[44, 34, 158, 180], vbErr:[44, 34, 158, 180],
  geraet:[{t:"boden", x:[48, 208], fern:"boden"}, {t:"rumpfpolster"}, {t:"kickplatte", frei:true}],
  stand:"gestuetzt", last:0,
  keys:KEYS, linear:true,
  takt:[2400, 500, 2600, 700],                       /* hin und zurück langsam (M1.5), Schema */
  phasen:{ruhe:[{bis:.02, k:"start"}, {bis:.98, k:"mitte"}, {bis:1.01, k:"ende"}], lauf:["auf", "halten", "ab", "start"], knoepfe:[{u:0, k:"start"}, {u:.5, k:"mitte"}, {u:1, k:"ende"}]},
  steigt:"auf",
  muskeln:["gesaess", "quadrizeps"],
  werte:["knie"],
  legende:["muskeln", "ruecken"],
  fuehrung:{ruecken:true, blick:false},
  punkte:[
    {ort:{j:"sp5", rueck:[11, 34], ziel:"sp5"}},
    {ort:{j:"G", von:[3, -6], nach:[10, -30], ziel:"G"}},
    {ort:{j:"far.K", von:[1, 9], nach:[30, 28], ziel:"far.K"}},
    {ort:{j:"A", von:[-6, 2], nach:[-26, -4], ziel:"A"}},
    {ort:{j:"H", von:[-8, 0], nach:[-30, -10], ziel:"H"}}
  ],
  ablauf:[{a:false}, {a:false}, {a:false}, {a:false}],
  tiefe:true, tiefeTitel:true, einstellung:true,
  fehler:[
    {pose:fehler1(), mark:{ring:{j:"sp5", dx:15, dy:5.5, r:12}}, gelenk:"Hx", ref:1},
    {pose:fehler2(), mark:{ring:{j:"A", dx:4, dy:8, r:15}}, gelenk:"k", ref:0}
  ],
  abbruch:{n:4, note:false},
  belege:{"punkt.1":[1, 2], "punkt.2":[0, 2], "punkt.3":[0, 1, 2], "punkt.4":[0, 1, 2], "punkt.5":[0, 1],
    "ablauf.1":[0, 1, 2], "ablauf.2":[0, 1], "ablauf.3":[0, 1, 2], "ablauf.4":[0, 1],
    "tiefe":[0, 1, 2], "einst":[0, 1, 2], "fehler.1":[1, 2], "fehler.2":[1, 2],   /* GL-2: fehler.2 nur auf Hersteller; CSUN steht im Text, trägt die Aussage aber nicht (sonst meldet check die Ausnahme als „auf Vorrat“) */
    "abbruch.1":"regel", "abbruch.2":"regel", "abbruch.3":"regel", "abbruch.4":"regel"},
  belegOhneOrg:["punkt.1", "fehler.1", "fehler.2"],   /* GL-2: nur Hersteller tragen diese Aussagen */
  quellen:[
    {url:"https://csun.edu/src/accessibility/bgm", org:true},
    {url:"https://kb.cybexintl.com/Owners_Manuals/Strength/Life_Fitness_Insignia_Series_Owners_Manual_9481201_Rev_BE.pdf", org:false},
    {url:"https://manualmachine.com/cybexinternational/vr1glute/9677721-owners-manual", org:false}
  ],
  hinweis:"geraet",
  abweichung:true, bildnote:true, rechnung:false,
  abgenommen:true, abnahme:"Opus, Abnahme 2b6f702, 22.11.2026 (docs/TESTREPORT.md, X6d-3)"
});
})();
