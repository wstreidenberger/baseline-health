/* ===================================================================
   BL.exvis2 – Paket X5d-2 (docs/PLAN-EXVIS-2.md, „Bauplan X5d-2: Trizeps Pushdown Seil“): Trizeps Pushdown im Stehen am Kabelzug mit dem Seil,
   nach ACE (Übungsbibliothek „Triceps Pushdowns“, Id 185, und „Triceps Pressdown“, Id 3), NFPT „How to do Tricep Pushdowns with the Rope“ und ISSA (Blogartikel „5 Best Triceps Exercises …“).
   Lädt nach data/exvis2.x5d.js (der Build bindet src/data/*.js alphabetisch ein; der Punkt sortiert vor der Ziffer). Freigeschaltet (abgenommen:true) im letzten Commit; die Abnahme steht im Feld abnahme.
   Neue Bausteine (Seitenansicht, Blick nach rechts zum Gerät; Grundform, kein Hersteller; die Maße sind Schemawerte, kein Satz im Text hängt an ihnen).
   kabelzug_stand und zugstange (exvis2.x5d.js) werden hier nicht benutzt und nicht verändert. Ein Seil unter Zug liegt in der Flucht des Kabels:
   Sei f der Einheitsvektor des Unterarms (E nach W) und t = (f.y, −f.x) die Richtung quer dazu zur Daumenseite (am Start nach oben, am Ende nach vorn).
     Verdickung  Kreis (Radius 3,3) bei G − 6,5·t (Kleinfingerseite: die Hand liegt an ihr an, NFPT „clubbed end“).
     Stützpunkt  C = G + 9·t.   Aufhängepunkt  J = C + 20·d, d der Einheitsvektor von C zur Rollenachse.
     Strang      Stärke 2,6: Linie von der Verdickung nach G, dann quadratische Kurve von G über C nach J (der Strang verlässt die Faust quer zum Unterarm und biegt in die Flucht des Kabels).
     Kabel       Stärke 1,8 von der Rolle nach J (wie bei kabelzug_stand), kleiner Kreis (1,6) bei J.
     kabelzug_seil  Ebene back. Pfosten vor der Figur (g.post), Querholm (g.top), Rolle (g.px, g.py, g.r) über Kopfhöhe, Fuß am Boden, Kabel von der Rolle bis J.
                    Zeichnung und Klassen wie kabelzug_stand (x2-benchl, x2-bench, x2-lead, x2-dbh; keine neue Klasse). g: kopf Radius des Kopfes für die Prüfung (Vorgabe 10,6), dx, dy Verschiebung der Rolle (nur für Mutationstests).
                    Anker (alle Phasen, auch Fehlbilder): Hand erreicht das Seil; J mindestens 10 Einheiten unter der Rollenachse; Kabel höchstens 35 Grad aus der Senkrechten;
                    Rolle über dem Kopf (Unterkante der Rolle über der Oberkante des Kopfes, „at a height above your head“, ACE Id 185); Kabel und Seil nicht im Kopf (Linienzug Rolle, J, Kurve, G: Abstand zur Kopfmitte mindestens Kopfradius plus 2);
                    Seil hängt vor dem Körper (J mindestens 8 Einheiten vor S und vor H).
     seilgriff      Ebene front. Strang, Verdickung und der kleine Kreis bei J (Klassen wie die Kurzhantel von der Seite: x2-cutf als Rand, x2-db, x2-dbh; der Strang als Linie mit stroke:var(--x2-db)).
                    g: px, py, dx, dy wie die Rolle (dieselbe Funktion geo). Anker: Hand erreicht das Seil.
   Beide Bausteine liefern geo(P, g) mit den Maßen, die die Tests lesen (kein eigener Rechenweg im Test).
   Belege je Aussage mit Fundstelle: docs/design-2.0/BELEGE-EXVIS2.md, Abschnitt „Paket X5d-2: Trizeps Pushdown Seil“. Texte: i18n/parts/exvis2.*.json (Schlüssel exvis2.pushseil.*)
   =================================================================== */
(function(){
"use strict";
var X = window.BL && window.BL.exvis2; if(!X || !X.registerData) return;
var XM = X.model, U = X.util, f1 = U.f1;
var R = Math.PI/180;

/* ---------- Gerätebausteine ---------- */
var KNOB = 6.5, KNOB_R = 3.3, OUTL = 9, STRAND = 20, ROPE_W = 2.6;
function segDist(q, a, b){ var dx = b.x - a.x, dy = b.y - a.y, l2 = dx*dx + dy*dy, t = l2 ? Math.max(0, Math.min(1, ((q.x - a.x)*dx + (q.y - a.y)*dy)/l2)) : 0; return XM.dist(q, {x:a.x + t*dx, y:a.y + t*dy}); }
function ropeGeo(P, g){
  var px = g.px + (g.dx || 0), py = g.py + (g.dy || 0), rr = g.r || 5.5, G = P.G, E = P.E, W = P.W, i, s, kopf, curve = [];
  var fl = XM.dist(E, W) || 1, f = {x:(W.x - E.x)/fl, y:(W.y - E.y)/fl}, t = {x:f.y, y:-f.x};                 /* t: quer zum Unterarm, Daumenseite */
  var knob = {x:G.x - KNOB*t.x, y:G.y - KNOB*t.y}, C = {x:G.x + OUTL*t.x, y:G.y + OUTL*t.y};
  var cl = XM.dist(C, {x:px, y:py}) || 1, dir = {x:(px - C.x)/cl, y:(py - C.y)/cl}, J = {x:C.x + STRAND*dir.x, y:C.y + STRAND*dir.y};
  var ang = Math.atan2(Math.abs(px - J.x), Math.max(1e-6, J.y - py))/R;
  for(i = 0; i <= 10; i++){ s = i/10; curve.push({x:(1 - s)*(1 - s)*G.x + 2*s*(1 - s)*C.x + s*s*J.x, y:(1 - s)*(1 - s)*G.y + 2*s*(1 - s)*C.y + s*s*J.y}); }
  kopf = segDist(P.HD, {x:px, y:py}, J); for(i = 0; i < 10; i++) kopf = Math.min(kopf, segDist(P.HD, curve[i], curve[i + 1]));
  return {px:px, py:py, r:rr, post:g.post, top:g.top, G:G, t:t, knob:knob, knobR:KNOB_R, knobAbstand:XM.dist(knob, G), knobSeite:(knob.x - G.x)*(J.x - G.x) + (knob.y - G.y)*(J.y - G.y),
    C:C, J:J, dir:dir, curve:curve, rolleUnten:py + rr, kopfOben:P.HD.y - (g.kopf || 10.6), unterRolle:J.y - py, winkel:ang, seilKopf:kopf,
    jVorn:Math.min(J.x - P.S.x, J.x - P.H.x)};
}
X.registerGear("kabelzug_seil", {
  layer:"back",
  svg:function(P, g){
    var o = ropeGeo(P, g), s = "";
    s += '<rect class="x2-benchl" x="' + f1(o.post - 2.5) + '" y="' + f1(o.top - 2.5) + '" width="5" height="' + f1(XM.FLOOR - o.top + 2.5) + '"/>';
    s += '<rect class="x2-benchl" x="' + f1(o.post - 14) + '" y="' + f1(XM.FLOOR - 3.5) + '" width="28" height="3.5" rx="1.5"/>';
    s += '<rect class="x2-benchl" x="' + f1(o.px - 4.5) + '" y="' + f1(o.top - 2.5) + '" width="' + f1(o.post - o.px + 7) + '" height="5" rx="1.5"/>';
    s += '<rect class="x2-benchl" x="' + f1(o.px - 2) + '" y="' + f1(o.top) + '" width="4" height="' + f1(o.py - o.top) + '"/>';
    s += '<path class="x2-lead" style="stroke-width:1.8" d="M' + f1(o.px) + ' ' + f1(o.py) + 'L' + f1(o.J.x) + ' ' + f1(o.J.y) + '"/>';
    s += '<circle class="x2-bench" cx="' + f1(o.px) + '" cy="' + f1(o.py) + '" r="' + o.r + '"/><circle class="x2-dbh" cx="' + f1(o.px) + '" cy="' + f1(o.py) + '" r="1.6"/>';
    return s;
  },
  anchors:function(P, g){
    var o = ropeGeo(P, g), lim = (g.kopf || 10.6) + 2;
    return [{n:"Hand erreicht das Seil", d:P.clamp.arm},
      {n:"Seilende unter der Rolle (mindestens 10 Einheiten)", d:Math.max(0, 10 - o.unterRolle)},
      {n:"Kabel höchstens 35 Grad aus der Senkrechten", d:o.winkel > 35 ? 99 : 0},
      {n:"Rolle über dem Kopf", d:o.rolleUnten < o.kopfOben ? 0 : 1.5 + (o.rolleUnten - o.kopfOben)},
      {n:"Kabel und Seil nicht im Kopf", d:o.seilKopf >= lim ? 0 : 1.5 + (lim - o.seilKopf)},
      {n:"Seil hängt vor dem Körper", d:o.jVorn >= 8 ? 0 : 1.5 + (8 - o.jVorn)}];
  },
  geo:ropeGeo
});
X.registerGear("seilgriff", {
  layer:"front",
  svg:function(P, g){
    var o = ropeGeo(P, g), k = o.knob, G = o.G, C = o.C, J = o.J, d = 'M' + f1(k.x) + ' ' + f1(k.y) + 'L' + f1(G.x) + ' ' + f1(G.y) + 'Q' + f1(C.x) + ' ' + f1(C.y) + ' ' + f1(J.x) + ' ' + f1(J.y), s = "";
    s += '<path class="x2-cutf" style="fill:none;stroke-width:' + f1(ROPE_W + 2.6) + '" d="' + d + '"/>';
    s += '<path class="x2-db" style="fill:none;stroke:var(--x2-db);stroke-width:' + ROPE_W + ';stroke-linecap:round" d="' + d + '"/>';
    s += '<circle class="x2-cutf" cx="' + f1(k.x) + '" cy="' + f1(k.y) + '" r="' + f1(KNOB_R + 1.5) + '"/><circle class="x2-db" cx="' + f1(k.x) + '" cy="' + f1(k.y) + '" r="' + KNOB_R + '"/>';
    s += '<circle class="x2-dbh" cx="' + f1(J.x) + '" cy="' + f1(J.y) + '" r="1.6"/>';
    return s;
  },
  anchors:function(P){ return [{n:"Hand erreicht das Seil", d:P.clamp.arm}]; },
  geo:ropeGeo
});

/* ---------- Trizeps Pushdown Seil ---------- */
var STAND = {s:6, k:12, th:0, r:0, n:0};   /* Füße nebeneinander, Oberkörper senkrecht, Kopf in Verlängerung; Knie leicht gebeugt (12 Grad, Schemawert; ACE Id 3: „the knees slightly bent“) */
function pz(a, e, o){ var p = JSON.parse(JSON.stringify(STAND)), k; p.a = a; p.e = e; if(o) for(k in o) p[k] = o[k]; return p; }
var S0 = XM.pose(pz(0, 100)).S, PX = S0.x + 40;   /* Rolle 40 Einheiten vor der Schulter (Schemawert, X5d2-E7) */

X.registerData("Trizeps Pushdown Seil", {
  texte:"exvis2.pushseil", ansicht:"seite", vb:[70, 4, 156, 206], vbErr:[110, 4, 120, 206],
  geraet:[{t:"boden", x:[114, 226]}, {t:"kabelzug_seil", px:PX, py:22, post:PX + 30, top:12, r:5.5}, {t:"seilgriff", px:PX, py:22}],
  stand:"frei", last:0,                                       /* Das Kabel zieht an den Händen nach oben; die Rechnung des Schwerpunkts kennt diese Last nicht (rechnung:false) */
  keys:[{u:0, p:pz(0, 100)}, {u:1, p:pz(0, 6)}],              /* Start (u 0): Unterarm 10 Grad über der Waagerechten (Q3.M.1); Ende (u 1): Ellbogen gestreckt, nicht durchgedrückt (Schemawert 6 Grad). Oberarm in allen Phasen senkrecht (a 0). */
  takt:[2000, 500, 2800, 600],                                /* Herunterdrücken langsam (Q1.S2.1), unten kurz (Q1.S3.2), Zurückführen 2 bis 3 Sekunden (Q3.M.1), oben */
  phasen:{ruhe:[{bis:.02, k:"start"}, {bis:.98, k:"mitte"}, {bis:1.01, k:"ende"}], lauf:["auf", "halten", "ab", "oben"], knoepfe:[{u:0, k:"start"}, {u:.5, k:"mitte"}, {u:1, k:"ende"}]},
  steigt:"auf",                                               /* steigendes u heißt „Herunterdrücken“ */
  muskeln:["trizeps"],
  werte:["ellbogen"],
  legende:["muskeln", "ruecken", "weg.hand"],
  fuehrung:{ruecken:true, blick:true, weg:"G"},
  punkte:[
    {ort:{j:"G", von:[5, 8], fest:[205, 136], ziel:"G"}},      /* 1 Griff und Handgelenke (Kreis fest im Bild: die Hand wandert) */
    {ort:{j:"E", von:[-8, -3], nach:[-58, -14], ziel:"E"}},    /* 2 Ellbogen */
    {ort:{j:"S", von:[-5, -3], nach:[-48, -26], ziel:"S"}},    /* 3 Schultern */
    {ort:{j:"sp1", rueck:[11, 30], ziel:"sp1"}},               /* 4 Rumpf (Rückseite) */
    {ort:{j:"K", von:[7, 0], nach:[36, 0], ziel:"K"}}          /* 5 Stand (nahes Knie) */
  ],
  ablauf:[{a:false}, {a:true}, {a:false}],
  tiefe:true, tiefeTitel:true, einstellung:true,
  fehler:[
    {pose:pz(34, 106), mark:{ring:{j:"E", r:14}}, gelenk:"a", ref:0},                          /* Ellbogen wandern nach vorn: Oberarm 34 Grad nach vorn, Hände etwa auf Schulterhöhe */
    {pose:pz(0, 6, {th:20, s:0}), mark:{ring:{j:"sp3", r:17}}, gelenk:"th", ref:1}             /* Oberkörper nach vorn geneigt (th 20), Arme wie am Ende, Knie wie richtig; Becken 8,7 Einheiten zurück (s 0), sonst läge das Kabel im Gesicht */
  ],
  abbruch:{n:4, note:false},
  belege:{"punkt.1":[0, 1, 3], "punkt.2":[0, 1], "punkt.3":[0, 2], "punkt.4":[0, 3], "punkt.5":[0, 3],
    "ablauf.1":[0, 1, 3], "ablauf.2":[0, 1, 2], "ablauf.3":[0, 1], "tiefe":[0, 1], "einst":[0, 3],
    "fehler.1":[0, 1], "fehler.2":[0],
    "abbruch.1":"regel", "abbruch.2":"regel", "abbruch.3":"regel", "abbruch.4":"regel"},
  quellen:[
    {url:"https://www.acefitness.org/resources/everyone/exercise-library/185/triceps-pushdowns/", org:true},
    {url:"https://nfpt.com/how-to-do-tricep-pushdowns-with-the-rope/", org:true},
    {url:"https://www.issaonline.com/blog/post/top-exercises-to-enhance-your-triceps-workout", org:true},
    {url:"https://www.acefitness.org/resources/everyone/exercise-library/3/triceps-pressdown/", org:true}
  ],
  hinweis:"geraet",
  abweichung:true, bildnote:true, rechnung:false,
  abgenommen:true, abnahme:"Opus, Abnahme X5d-2 vom 16.11.2026 (docs/TESTREPORT.md, Abschnitt „Abnahme X5d-2: Trizeps Pushdown Seil (16.11.2026)“)"
});
})();
