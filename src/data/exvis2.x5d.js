/* ===================================================================
   BL.exvis2 – Paket X5d (docs/PLAN-EXVIS-2.md, „Bauplan X5d: Trizeps Pushdown“): Trizeps Pushdown im Stehen am Kabelzug mit einer geraden Stange (das Seil folgt als X5d-2),
   nach ACE (Übungsbibliothek „Triceps Pushdowns“, Id 185), NFPT „How to do Straight Bar Tricep Pushdowns“ und ISSA (Blogartikel „5 Best Triceps Exercises …“).
   Lädt nach data/exvis2.x5c.js (der Build bindet src/data/*.js alphabetisch ein). Freigeschaltet (abgenommen:true) im letzten Commit; die Abnahme steht im Feld abnahme.
   Neue Bausteine (Seitenansicht, Blick nach rechts zum Gerät; Grundform, kein Hersteller; die Maße sind Schemawerte, kein Satz im Text hängt an ihnen):
     kabelzug_stand  Ebene back. Pfosten vor der Figur (g.post), Querholm oben (g.top) vom Pfosten zur Rolle, Rolle (g.px, g.py, g.r) über Kopfhöhe, Fuß am Boden, Seil von der Rolle zur Hand G.
                     Zeichnung wie zug_oben (gleiche Klassen x2-benchl, x2-bench, x2-lead, x2-dbh; keine neue Klasse), gespiegelt: der Pfosten steht vor der Figur, nicht dahinter.
                     g: kopf Radius des Kopfes für die Prüfung (Vorgabe 10,6), dx, dy Verschiebung der Rolle (nur für Mutationstests, Vorgabe 0).
                     Anker (alle Phasen, auch Fehlbilder): Hand erreicht die Stange; Stange mindestens 10 Einheiten unter der Rollenachse; Seil höchstens 35 Grad aus der Senkrechten;
                     Rolle über dem Kopf (Unterkante der Rolle über der Oberkante des Kopfes, „at a height above your head“, Q1.S1.1); Seil nicht im Kopf (Abstand der Strecke Rolle–Hand zur Kopfmitte mindestens Kopfradius plus 2).
     zugstange       Ebene front. Die Stange als Kreis in der Hand G (Achse quer zur Bildebene, Radius 3,6; Klassen wie die Kurzhantel von der Seite: x2-cutf, x2-db, x2-dbh).
                     g: dx, dy Verschiebung der Stange (nur für Mutationstests, Vorgabe 0).
                     Anker: Hand erreicht die Stange; Stange nicht im Oberschenkel (Stangenmitte vor XM.legFront in der Höhe der Stange, sobald die Hand unter der Hüfte ist).
   Beide Bausteine liefern geo(P, g) mit den Maßen, die die Tests lesen (kein eigener Rechenweg im Test).
   Belege je Aussage mit Fundstelle: docs/design-2.0/BELEGE-EXVIS2.md, Abschnitt „Paket X5d: Trizeps Pushdown“. Texte: i18n/parts/exvis2.*.json (Schlüssel exvis2.pushdown.*)
   =================================================================== */
(function(){
"use strict";
var X = window.BL && window.BL.exvis2; if(!X || !X.registerData) return;
var XM = X.model, U = X.util, f1 = U.f1;
var R = Math.PI/180;

/* ---------- Gerätebausteine ---------- */
var BAR_R = 3.6;
function segDist(q, a, b){ var dx = b.x - a.x, dy = b.y - a.y, l2 = dx*dx + dy*dy, t = l2 ? Math.max(0, Math.min(1, ((q.x - a.x)*dx + (q.y - a.y)*dy)/l2)) : 0; return XM.dist(q, {x:a.x + t*dx, y:a.y + t*dy}); }
function cableGeo(P, g){
  var px = g.px + (g.dx || 0), py = g.py + (g.dy || 0), rr = g.r || 5.5, G = P.G, dy = G.y - py, ang = Math.atan2(Math.abs(px - G.x), Math.max(1e-6, dy))/R;
  return {px:px, py:py, r:rr, post:g.post, top:g.top, G:G, rolleUnten:py + rr, kopfOben:P.HD.y - (g.kopf || 10.6), unterRolle:dy, winkel:ang,
    seil:{a:{x:px, y:py}, b:{x:G.x, y:G.y}}, seilKopf:segDist(P.HD, {x:px, y:py}, G)};
}
X.registerGear("kabelzug_stand", {
  layer:"back",
  svg:function(P, g){
    var o = cableGeo(P, g), G = P.G, s = "";
    s += '<rect class="x2-benchl" x="' + f1(o.post - 2.5) + '" y="' + f1(o.top - 2.5) + '" width="5" height="' + f1(XM.FLOOR - o.top + 2.5) + '"/>';
    s += '<rect class="x2-benchl" x="' + f1(o.post - 14) + '" y="' + f1(XM.FLOOR - 3.5) + '" width="28" height="3.5" rx="1.5"/>';
    s += '<rect class="x2-benchl" x="' + f1(o.px - 4.5) + '" y="' + f1(o.top - 2.5) + '" width="' + f1(o.post - o.px + 7) + '" height="5" rx="1.5"/>';
    s += '<rect class="x2-benchl" x="' + f1(o.px - 2) + '" y="' + f1(o.top) + '" width="4" height="' + f1(o.py - o.top) + '"/>';
    s += '<path class="x2-lead" style="stroke-width:1.8" d="M' + f1(o.px) + ' ' + f1(o.py) + 'L' + f1(G.x) + ' ' + f1(G.y) + '"/>';
    s += '<circle class="x2-bench" cx="' + f1(o.px) + '" cy="' + f1(o.py) + '" r="' + o.r + '"/><circle class="x2-dbh" cx="' + f1(o.px) + '" cy="' + f1(o.py) + '" r="1.6"/>';
    return s;
  },
  anchors:function(P, g){
    var o = cableGeo(P, g), lim = (g.kopf || 10.6) + 2;
    return [{n:"Hand erreicht die Stange", d:P.clamp.arm},
      {n:"Stange unter der Rolle (mindestens 10 Einheiten)", d:Math.max(0, 10 - o.unterRolle)},
      {n:"Seil höchstens 35 Grad aus der Senkrechten", d:o.winkel > 35 ? 99 : 0},
      {n:"Rolle über dem Kopf", d:o.rolleUnten < o.kopfOben ? 0 : 1.5 + (o.rolleUnten - o.kopfOben)},
      {n:"Seil nicht im Kopf", d:o.seilKopf >= lim ? 0 : 1.5 + (lim - o.seilKopf)}];
  },
  geo:cableGeo
});
function barGeo(P, g){
  var c = {x:P.G.x + (g.dx || 0), y:P.G.y + (g.dy || 0)}, lf = XM.legFront(c.y, P.A, P.K, P.H);
  return {G:P.G, c:c, r:BAR_R, legFront:lf, vorn:c.x - lf, untenHuefte:P.G.y > P.H.y};
}
X.registerGear("zugstange", {
  layer:"front",
  svg:function(P, g){
    var o = barGeo(P, g), x = f1(o.c.x), y = f1(o.c.y);
    return '<circle class="x2-cutf" cx="' + x + '" cy="' + y + '" r="' + f1(BAR_R + 1.7) + '"/><circle class="x2-db" cx="' + x + '" cy="' + y + '" r="' + BAR_R + '"/><circle class="x2-dbh" cx="' + x + '" cy="' + y + '" r="1.3"/>';
  },
  anchors:function(P, g){
    var o = barGeo(P, g);
    return [{n:"Hand erreicht die Stange", d:P.clamp.arm},
      {n:"Stange nicht im Oberschenkel", d:!o.untenHuefte || o.vorn >= 0 ? 0 : 1.5 + (-o.vorn)}];
  },
  geo:barGeo
});

/* ---------- Trizeps Pushdown ---------- */
var STAND = {s:2, k:5, th:0, r:0, n:0};   /* Füße nebeneinander, Oberkörper senkrecht, Kopf in Verlängerung; Knie 5 Grad (im Bild praktisch gestreckt, Schemawert: ACE und NFPT sagen nichts zu den Knien) */
function pz(a, e, o){ var p = JSON.parse(JSON.stringify(STAND)), k; p.a = a; p.e = e; if(o) for(k in o) p[k] = o[k]; return p; }
var S0 = XM.pose(pz(7, 93)).S, PX = S0.x + 40;   /* Rolle 40 Einheiten vor der Schulter (Schemawert, X5d-E7) */

X.registerData("Trizeps Pushdown", {
  texte:"exvis2.pushdown", ansicht:"seite", vb:[70, 4, 156, 206], vbErr:[110, 4, 120, 206],
  geraet:[{t:"boden", x:[114, 226]}, {t:"kabelzug_stand", px:PX, py:22, post:PX + 30, top:12, r:5.5}, {t:"zugstange"}],
  stand:"frei", last:0,                                       /* Das Kabel zieht an den Händen nach oben; die Rechnung des Schwerpunkts kennt diese Last nicht (rechnung:false) */
  keys:[{u:0, p:pz(7, 93)}, {u:1, p:pz(7, 9)}],               /* Start (u 0): Unterarm knapp über der Waagerechten (10 Grad); Ende (u 1): Ellbogen gestreckt, nicht durchgedrückt (Schemawert 9 Grad). Oberarm in allen Phasen fest (a 7). */
  takt:[2000, 500, 2800, 600],                                /* Herunterdrücken langsam (Q1.S2.1), unten kurz (Q1.S3.2), Zurückführen 2 bis 3 Sekunden (Q2.M.1), oben */
  phasen:{ruhe:[{bis:.02, k:"start"}, {bis:.98, k:"mitte"}, {bis:1.01, k:"ende"}], lauf:["auf", "halten", "ab", "oben"], knoepfe:[{u:0, k:"start"}, {u:.5, k:"mitte"}, {u:1, k:"ende"}]},
  steigt:"auf",                                               /* steigendes u heißt „Herunterdrücken“ */
  muskeln:["trizeps"],
  werte:["ellbogen"],
  legende:["muskeln", "ruecken", "weg.stange"],
  fuehrung:{ruecken:true, blick:true, weg:"G"},
  punkte:[
    {ort:{j:"G", von:[6, 2], fest:[186, 128], ziel:"G"}},      /* 1 Griff und Handgelenke (Kreis fest im Bild: die Hand wandert) */
    {ort:{j:"E", von:[-8, -3], nach:[-58, -14], ziel:"E"}},    /* 2 Ellbogen */
    {ort:{j:"S", von:[-5, -3], nach:[-48, -26], ziel:"S"}},    /* 3 Schultern */
    {ort:{j:"sp1", rueck:[11, 30], ziel:"sp1"}},               /* 4 Rumpf (Rückseite) */
    {ort:{j:"K", von:[7, 0], nach:[36, 0], ziel:"K"}}          /* 5 Stand (nahes Knie) */
  ],
  ablauf:[{a:false}, {a:true}, {a:false}],
  tiefe:true, tiefeTitel:true, einstellung:true,
  fehler:[
    {pose:pz(34, 106), mark:{ring:{j:"E", r:14}}, gelenk:"a", ref:0},                          /* Ellbogen wandern nach vorn: Oberarm 34 Grad nach vorn, Stange etwa auf Schulterhöhe */
    {pose:pz(7, 9, {th:20, s:-5, k:0}), mark:{ring:{j:"sp3", r:17}}, gelenk:"th", ref:1}       /* Oberkörper nach vorn geneigt (th 20), Arme wie am Ende; Becken 7 Einheiten zurück, sonst läge das Seil im Gesicht */
  ],
  abbruch:{n:4, note:false},
  belege:{"punkt.1":[0, 1], "punkt.2":[0, 1], "punkt.3":[0, 2], "punkt.4":[0, 1], "punkt.5":[0],
    "ablauf.1":[0], "ablauf.2":[0, 1, 2], "ablauf.3":[0, 1], "tiefe":[0, 1], "einst":[0],
    "fehler.1":[0, 1], "fehler.2":[0],
    "abbruch.1":"regel", "abbruch.2":"regel", "abbruch.3":"regel", "abbruch.4":"regel"},
  quellen:[
    {url:"https://www.acefitness.org/resources/everyone/exercise-library/185/triceps-pushdowns/", org:true},
    {url:"https://nfpt.com/how-to-do-straight-bar-tricep-pushdown/", org:true},
    {url:"https://www.issaonline.com/blog/post/top-exercises-to-enhance-your-triceps-workout", org:true}
  ],
  hinweis:"geraet",
  abweichung:true, bildnote:true, rechnung:false,
  abgenommen:true, abnahme:"Opus, Abnahme X5d vom 16.11.2026 (docs/TESTREPORT.md, Abschnitt „Abnahme X5d: Trizeps Pushdown (16.11.2026)“)"
});
})();
