/* ===================================================================
   BL.exvis2 – Paket X6d (docs/PLAN-EXVIS-2.md, „Bauplan X6d: Glute Kickback“): Glute Kickback im Stehen am Kabelzug (tiefe Rolle, Manschette am Knöchel),
   nach ISSA (Blog „Are You Training Your Glutes the Wrong Way?“, Abschnitt „Cable Kickbacks“) und UNMC, Center for Healthy Living („Cable Kickbacks“, Text zum Video, Student Summer Lifting Series, Woche 5).
   Lädt nach data/exvis2.x6c.js (der Build bindet src/data/*.js alphabetisch ein). Freigeschaltet (abgenommen:true) nach der Abnahme (Feld abnahme); Eintrag in exvis2.bestand.
   Dieses Blatt ist der Kabelzug; die Maschine mit Fußplatte hat ein eigenes Blatt (exvis2.x6d3.js, Feld blaetter, Umschalter „Kabelzug / Maschine“).
   X6d-E4 (Motor): Ohne Änderung an exvis2.js. Die Hüfte bleibt auf dem festen Punkt HUEFTE, das Arbeitsbein (nah) ist gestreckt (k = 0) und schwingt um die Hüfte (s = σ, Grad hinter der Senkrechten).
     Je Schlüsselstellung setzt der Datensatz den Knöchel (ox, lift) so, dass die Hüfte auf HUEFTE liegt (Knöchel = HUEFTE + 84·(−sin σ, cos σ) bei gestrecktem Bein; allgemein aus einer Probe mit ox = 0, lift = 0).
     Das Standbein (fern) bekommt far.leg:{x: XST − AX − ox, lift: 0}: Der Standfuß bleibt auf XST, obwohl ox wandert. Die Hände zielen auf einen festen Punkt am Pfosten (hand:{x,y}).
     Rumpf th = 10 (X6d-3: Fehlbild 1 th = 35; Schemawert für „slight angle“, Richtung nach vorn zum Gerät ist Auslegung, Plan X6d-E5), r = 0, n = 0. Fuß fr = σ − σ0 (am Start liegt die Sohle knapp über dem Boden, danach dreht der Schuh mit dem Bein).
     Fünf Schlüsselstellungen in gleichen Schritten von σ, linear:true.
   Neue Bausteine (Seitenansicht, Blick nach rechts zum Gerät; Grundform, kein Hersteller; die Maße sind Schemawerte, kein Satz im Text hängt an ihnen):
     kabelzug_tief   Ebene back. Pfosten vor der Figur (g.post: Mitte), Fuß am Boden, Rolle (g.px, g.py, g.r) knapp über dem Boden am Fuß des Pfostens.
                     Zeichnung und Klassen wie kabelzug_seil (x2-benchl, x2-bench, x2-dbh; keine neue Klasse). g: dx, dy Verschiebung der Rolle, hx, hy Verschiebung der Hand (nur für Mutationstests).
                     Anker (alle Phasen, auch Fehlbilder): Hand erreicht den Pfosten (Lücke und Abstand der Hand zur Pfostenkante je unter 1,5); Rolle tief (Achse höchstens 16 Einheiten über dem Boden);
                     Rolle vor der Figur (mindestens 8 Einheiten vor der Spitze des Standschuhs).
     fussmanschette  Ebene front. Manschette um den nahen Knöchel, Kabel von der Manschette zur Rolle (vor dem Standbein, weil das Arbeitsbein das nahe ist).
                     g: px, py (Rolle, wie kabelzug_tief), dx, dy (Verschiebung der Manschette, nur für Mutationstests).
                     Anker: Manschette am nahen Knöchel (unter 1,5); Kabel gespannt und frei (gerade Linie von der Manschette zur Rolle, höchstens 25 Grad gegen die Waagerechte).
   Beide Bausteine liefern geo(P, g) mit den Maßen, die die Tests lesen. Neuer Live-Wert fersenweg: Weg des nahen Knöchels nach hinten gegenüber dem Start.
   Belege je Aussage mit Fundstelle: docs/design-2.0/BELEGE-EXVIS2.md, Abschnitt „Paket X6d: Glute Kickback“ (Vorarbeit: docs/design-2.0/BELEGE-X6D-GLUTE-KICKBACK.md). Texte: i18n/parts/exvis2.*.json (Schlüssel exvis2.kickback.*)
   =================================================================== */
(function(){
"use strict";
var X = window.BL && window.BL.exvis2; if(!X || !X.registerData) return;
var XM = X.model, U = X.util, f1 = U.f1;
var R = Math.PI/180;

/* ---------- Festpunkte (Schemawerte) ---------- */
var HUEFTE = {x:140, y:115.5};                 /* feste Hüfte des Arbeitsbeins */
var XST = 138;                                 /* Standfuß (Knöchel des Standbeins), x */
var SIG0 = 13, SIG1 = 26;                      /* Winkel des Arbeitsbeins hinter der Senkrechten: Start, Ende */
var POST = 181, POST_TOP = 92, ROLLE = {x:178, y:193, r:5.5};
var HAND = {x:178.5, y:112};                   /* Hand am Pfosten (Kante des Pfostens: POST − 2,5) */
var CUFF_W = 7;                                /* Breite der Manschette entlang des Schienbeins */

function segDist(q, a, b){ var dx = b.x - a.x, dy = b.y - a.y, l2 = dx*dx + dy*dy, t = l2 ? Math.max(0, Math.min(1, ((q.x - a.x)*dx + (q.y - a.y)*dy)/l2)) : 0; return XM.dist(q, {x:a.x + t*dx, y:a.y + t*dy}); }

X.registerGear("kabelzug_tief", {
  layer:"back",
  svg:function(P, g){
    var px = g.px + (g.dx || 0), py = g.py + (g.dy || 0), s = "";
    s += '<rect class="x2-benchl" x="' + f1(g.post - 2.5) + '" y="' + f1(g.top) + '" width="5" height="' + f1(XM.FLOOR - g.top) + '"/>';
    s += '<rect class="x2-benchl" x="' + f1(g.post - 14) + '" y="' + f1(XM.FLOOR - 3.5) + '" width="28" height="3.5" rx="1.5"/>';
    s += '<rect class="x2-benchl" x="' + f1(px) + '" y="' + f1(py - 2) + '" width="' + f1(g.post - px) + '" height="4"/>';
    s += '<circle class="x2-bench" cx="' + f1(px) + '" cy="' + f1(py) + '" r="' + g.r + '"/><circle class="x2-dbh" cx="' + f1(px) + '" cy="' + f1(py) + '" r="1.6"/>';
    return s;
  },
  anchors:function(P, g){
    var o = geo(P, g);
    return [{n:"Hand erreicht den Pfosten", d:Math.max(P.clamp.arm, o.handKante)},
      {n:"Hand an der Kante des Pfostens (unter 1,5)", d:o.handKante > 1.5 ? o.handKante : 0},
      {n:"Rolle tief (Achse höchstens 16 Einheiten über dem Boden)", d:Math.max(0, o.rolleHoehe - 16)},
      {n:"Rolle vor der Figur (mindestens 8 Einheiten vor dem Standschuh)", d:o.rolleVorn >= 8 ? 0 : 1.5 + (8 - o.rolleVorn)}];
  },
  geo:function(P, g){ return geo(P, g); }
});
function geo(P, g){
  var px = g.px + (g.dx || 0), py = g.py + (g.dy || 0), kante = g.post - 2.5, hx = P.G.x - (g.hx || 0);
  return {px:px, py:py, r:g.r, post:g.post, kante:kante, handKante:Math.abs(P.G.x - kante), rolleHoehe:XM.FLOOR - py, rolleVorn:px - (P.far.A.x + XM.FOOT.tip), hx:hx};
}
function cuffGeo(P, g){
  var px = g.px, py = g.py, A = P.A, L = XM.dist(P.K, A) || 1, u = {x:(A.x - P.K.x)/L, y:(A.y - P.K.y)/L}, n = {x:-u.y, y:u.x};
  var C = {x:A.x + (g.dx || 0), y:A.y + (g.dy || 0)}, dx = px - C.x, dy = py - C.y, l = Math.sqrt(dx*dx + dy*dy) || 1;
  return {C:C, u:u, n:n, px:px, py:py, schluss:XM.dist(C, A), winkel:Math.abs(Math.atan2(dy, dx)/R), laenge:l, ring:{x:C.x + dx/l*5.5, y:C.y + dy/l*5.5}};
}
X.registerGear("fussmanschette", {
  layer:"front",
  svg:function(P, g){
    var o = cuffGeo(P, g), C = o.C, u = o.u, n = o.n, w = CUFF_W/2, h = 6.8, s = "", a = {x:C.x - u.x*w + n.x*h, y:C.y - u.y*w + n.y*h}, b = {x:C.x + u.x*w + n.x*h, y:C.y + u.y*w + n.y*h}, c = {x:C.x + u.x*w - n.x*h, y:C.y + u.y*w - n.y*h}, d = {x:C.x - u.x*w - n.x*h, y:C.y - u.y*w - n.y*h};
    s += '<path class="x2-lead" style="stroke-width:1.8" d="M' + f1(o.ring.x) + ' ' + f1(o.ring.y) + 'L' + f1(o.px) + ' ' + f1(o.py) + '"/>';
    s += '<path class="x2-cutf" stroke-linejoin="round" style="stroke-width:2.6" d="M' + [a, b, c, d].map(U.pp).join("L") + 'Z"/>';
    s += '<path class="x2-db" stroke-linejoin="round" d="M' + [a, b, c, d].map(U.pp).join("L") + 'Z"/>';
    s += '<circle class="x2-bench" cx="' + f1(o.ring.x) + '" cy="' + f1(o.ring.y) + '" r="2.3"/><circle class="x2-dbh" cx="' + f1(o.ring.x) + '" cy="' + f1(o.ring.y) + '" r="0.9"/>';
    return s;
  },
  anchors:function(P, g){
    var o = cuffGeo(P, g);
    return [{n:"Manschette am nahen Knöchel", d:o.schluss > 1.5 ? o.schluss : 0},
      {n:"Kabel gespannt und frei (höchstens 25 Grad gegen die Waagerechte)", d:o.winkel > 25 ? 99 : 0}];
  },
  geo:cuffGeo
});

X.registerValue("fersenweg", {f:function(P, P0){ return Math.round(Math.max(0, P0.A.x - P.A.x)*XM.CM) + " cm"; }});   /* Weg des nahen Knöchels nach hinten gegenüber dem Start (Schema) */

/* ---------- Glute Kickback ---------- */
/* Pose: Arbeitsbein gestreckt (k = 0) oder gebeugt, s Winkel des Schienbeins, Hüfte fest auf HUEFTE (ox, lift aus einer Probe ohne Verschiebung), Standfuß fest auf XST */
function pz(s, k, th, r, fr){
  var p = {s:s, k:k, th:th, r:r, n:0, fr:fr, ox:0, lift:0, hand:{x:HAND.x, y:HAND.y}}, P0 = XM.pose(p);
  p.ox = HUEFTE.x - P0.H.x; p.lift = P0.H.y - HUEFTE.y;
  p.far = {leg:{x:XST - XM.AX - p.ox, lift:0}};
  return p;
}
function gestreckt(sig, th, r){ return pz(sig, 0, th == null ? 10 : th, r || 0, sig - SIG0); }
var KEYS = [], KI;
for(KI = 0; KI <= 4; KI++) KEYS.push({u:KI/4, p:gestreckt(SIG0 + (SIG1 - SIG0)*KI/4)});

X.registerData("Glute Kickback", {
  texte:"exvis2.kickback", ansicht:"seite", vb:[62, 34, 158, 180], vbErr:[62, 34, 158, 180],
  geraet:[{t:"boden", x:[66, 222], fern:"boden"}, {t:"kabelzug_tief", px:ROLLE.x, py:ROLLE.y, r:ROLLE.r, post:POST, top:POST_TOP}, {t:"fussmanschette", px:ROLLE.x, py:ROLLE.y}],
  stand:"gestuetzt", last:0,
  keys:KEYS, linear:true,
  takt:[2000, 600, 2600, 700],                      /* nach hinten ohne Schwung (Q1.3), oben anspannen (Q1.4), zurück langsam (Q2.4; nur dafür ist „slowly“ belegt), unten */
  phasen:{ruhe:[{bis:.02, k:"start"}, {bis:.98, k:"mitte"}, {bis:1.01, k:"ende"}], lauf:["auf", "halten", "ab", "start"], knoepfe:[{u:0, k:"start"}, {u:.5, k:"mitte"}, {u:1, k:"ende"}]},
  steigt:"auf",
  muskeln:["gesaess"],
  werte:["fersenweg"],
  legende:["muskeln", "ruecken"],
  fuehrung:{ruecken:true, blick:false},
  punkte:[
    {ort:{j:"G", von:[6, -6], nach:[24, -24], ziel:"G"}},
    {ort:{j:"sp6", rueck:[11, 34], ziel:"sp6"}},
    {ort:{j:"far.K", von:[6, 2], nach:[40, 6], ziel:"far.K"}},
    {ort:{j:"K", von:[-6, 2], nach:[-34, 8], ziel:"K"}},
    {ort:{j:"sp1", rueck:[11, 34], ziel:"sp1"}}
  ],
  ablauf:[{a:false}, {a:false}, {a:false}, {a:false}],
  tiefe:true, tiefeTitel:true, einstellung:true,
  fehler:[
    {pose:pz(SIG1, 0, 35, 0, SIG1 - SIG0), mark:{ring:{j:"sp5", r:16}}, gelenk:"th", ref:1},   /* X6d-3 E1: Oberkörper weit vorgebeugt (35 Grad statt 10): Umkehrung von UNMC „leichter Winkel“ im Maß; nur der Rumpf weicht ab */
    {pose:pz(86, 60, 10, 0, SIG1 - SIG0), mark:{ring:{j:"K", r:14}}, gelenk:"k", ref:1}
  ],
  abbruch:{n:4, note:false},
  belege:{"punkt.1":[0, 2], "punkt.2":[1], "punkt.3":[1], "punkt.4":[0, 1], "punkt.5":[0, 1],
    "ablauf.1":[0, 1], "ablauf.2":[0, 1, 2], "ablauf.3":[0, 1], "ablauf.4":[1, 2],
    "tiefe":[1], "einst":[0, 1], "fehler.1":[1], "fehler.2":[1],
    "abbruch.1":"regel", "abbruch.2":"regel", "abbruch.3":"regel", "abbruch.4":"regel"},
  quellen:[
    {url:"https://www.issaonline.com/blogs/training-tips/are-you-training-your-glutes-the-wrong-way", org:true},
    {url:"https://www.unmc.edu/cfhl/_documents/cable_kickback_transcript.txt", org:true},
    {url:"https://csun.edu/src/accessibility/bgm", org:true}   /* X6d-3: CSUN, Student Recreation Center (Gruppe 3 nach AS-E8: Adresse der Hochschule, Herausgeber eine Einrichtung der Hochschule) */
  ],
  blaetter:[{k:"kabel"}, {k:"maschine", name:"Glute Kickback|maschine"}],   /* X6d-3 E2: zweites Blatt „Maschine“ (exvis2.x6d3.js) */
  hinweis:"geraet",
  abweichung:true, bildnote:true, rechnung:false,
  abgenommen:true, abnahme:"Opus, Abnahme 2b6f702, 22.11.2026 (docs/TESTREPORT.md, X6d-3)"
});
})();
