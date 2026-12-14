/* ===================================================================
   BL.exvis2 – Paket X5a (docs/PLAN-EXVIS-2.md, „Bauplan X5a: Hammer Curl“): Hammer Curl im Stehen mit zwei Kurzhanteln nach ACE (Übungsbibliothek, Id 10), NFPT „Hammer Curls“ und ISSA (Fachartikel „12 Biceps Curl Variations to Keep Your Arms Engaged“, Abschnitt „Hammer Curl“).
   Lädt nach data/exvis2.x4c2.js (der Build bindet src/data/*.js alphabetisch ein). Freigeschaltet (abgenommen:true) im letzten Commit; die Abnahme steht im Feld abnahme.
   Neue Bausteine (Seitenansicht, Blick nach rechts):
     kurzhantel_neutral       Hantel im Neutralgriff (Handflächen zum Körper), von der Seite der Länge nach: Griffstange durch die Hand, quer zum Unterarm, in der Bildebene, an jedem Ende ein Kopf (Rechteck). Nahe Hantel vor der Figur (layer front).
     kurzhantel_neutral_fern  dieselbe Hantel an der fernen Hand, hinter der Figur (layer back), in der Farbe der fernen Seite. Zwei Einträge in geraet, weil die Ebene am Baustein hängt, nicht am Eintrag; der Motor bleibt unverändert.
                              g: kopf Radius des Kopfes für die Prüfung (Vorgabe 10,6), dx, dy, rot Verschiebung und Drehung der Hantel (nur für Mutationstests; Vorgabe 0).
                              Schemawerte (Grundform, kein Hersteller, kein Satz im Text hängt an ihnen): Gesamtlänge 28 Einheiten (Griff 14, Köpfe je 7 lang und 12,4 dick).
                              Anker (alle Phasen, auch Fehlbilder): Hand erreicht die Hantel; Griffmitte an der Hand (Abstand zu G unter 1,5); Hantelachse 90 Grad zum Unterarm (Abweichung in Grad, unter 1,5; der Test verlangt unter 1);
                              kein Hantelkopf im Kopf (Abstand jedes Kopfs zur Kopfmitte mindestens Kopfradius plus 2; Abweichung 0 = erfüllt, sonst über 1,5).
   Neue Hervorhebung armbeuger: Vorderseite des nahen Oberarms und Daumenseite des nahen Unterarms (ISSA nennt Ober- und Unterarm).
   Belege je Aussage mit Fundstelle: docs/design-2.0/BELEGE-EXVIS2.md, Abschnitt „Paket X5a: Hammer Curl“. Texte: i18n/parts/exvis2.*.json (Schlüssel exvis2.hammer.*)
   =================================================================== */
(function(){
"use strict";
var X = window.BL && window.BL.exvis2; if(!X || !X.registerData) return;
var XM = X.model, U = X.util, f1 = U.f1;

/* ---------- Gerätebaustein: Kurzhantel im Neutralgriff, von der Seite der Länge nach ---------- */
var DB = {grip:7, head0:7, head1:14, headH:6.2, gripH:1.6};   /* Schemawerte: Griff 14 lang, Köpfe 7 lang und 12,4 dick, Gesamtlänge 28 */
function dbGeo(P, g, far){
  var E = far ? P.far.E : P.E, G = far ? P.far.G : P.G, L = XM.dist(E, G) || 1, u = {x:(G.x - E.x)/L, y:(G.y - E.y)/L}, r = (g.rot || 0)*XM.D;
  var ax0 = {x:u.y, y:-u.x}, ax = {x:ax0.x*Math.cos(r) - ax0.y*Math.sin(r), y:ax0.x*Math.sin(r) + ax0.y*Math.cos(r)}, nn = {x:-ax.y, y:ax.x};   /* ax: Achse der Hantel (senkrecht zum Unterarm E-G), nn: quer dazu */
  var C = {x:G.x + (g.dx || 0), y:G.y + (g.dy || 0)};
  function rect(s0, s1, h){ return [[s0, h], [s1, h], [s1, -h], [s0, -h]].map(function(q){ return {x:C.x + ax.x*q[0] + nn.x*q[1], y:C.y + ax.y*q[0] + nn.y*q[1]}; }); }
  return {C:C, ax:ax, u:u, G:G, E:E, grip:rect(-DB.grip, DB.grip, DB.gripH), heads:[rect(DB.head0, DB.head1, DB.headH), rect(-DB.head1, -DB.head0, DB.headH)],
    cut:[rect(DB.head0 - 1.2, DB.head1 + 1.4, DB.headH + 1.4), rect(-DB.head1 - 1.4, -DB.head0 + 1.2, DB.headH + 1.4)]};
}
function poly(pts, cls, tag){ return '<path class="' + cls + '" data-t="' + tag + '" d="M' + pts.map(function(p){ return f1(p.x) + ' ' + f1(p.y); }).join("L") + 'Z"/>'; }
function segDist(q, a, b){ var dx = b.x - a.x, dy = b.y - a.y, l2 = dx*dx + dy*dy, t = l2 ? Math.max(0, Math.min(1, ((q.x - a.x)*dx + (q.y - a.y)*dy)/l2)) : 0; return XM.dist(q, {x:a.x + t*dx, y:a.y + t*dy}); }
function polyDist(q, pts){ var m = 1e9, i; for(i = 0; i < pts.length; i++) m = Math.min(m, segDist(q, pts[i], pts[(i + 1) % pts.length])); return m; }
function dbSvg(far){
  return function(P, g){
    var o = dbGeo(P, g, far), cut = far ? "" : poly(o.cut[0], "x2-cutf", "kopfrand") + poly(o.cut[1], "x2-cutf", "kopfrand"), cls = far ? "x2-db x2-far" : "x2-db";
    return cut + poly(o.grip, cls, "griff") + poly(o.heads[0], cls, "kopf") + poly(o.heads[1], cls, "kopf");
  };
}
function dbAnchors(far){
  return function(P, g, opt){
    var o = dbGeo(P, g, far), hr = g.kopf || 10.6, HD = P.HD, sf = far ? " (fern)" : "";
    var ang = Math.acos(Math.max(-1, Math.min(1, o.ax.x*o.u.x + o.ax.y*o.u.y)))/XM.D;   /* Winkel zwischen Hantelachse und Unterarm */
    var dh = Math.min(polyDist(HD, o.heads[0]), polyDist(HD, o.heads[1])), lim = hr + ((opt && opt.frei && g.kopfFehler != null) ? g.kopfFehler : 2);   /* kopfFehler: Rand nur für die Fehlbilder (X5a-E16: Fehlbild 1, Hantel steht vor dem Gesicht) */
    return [{n:"Hand erreicht die Hantel" + sf, d:far ? P.clamp.farArm : P.clamp.arm},
      {n:"Griffmitte an der Hand" + sf, d:XM.dist(o.C, o.G)},
      {n:"Hantelachse quer zum Unterarm" + sf, d:Math.abs(ang - 90)},
      {n:"Hantel nicht im Kopf" + sf, d:dh >= lim ? 0 : 1.5 + (lim - dh)}].filter(function(a){ return !(far && /Kopf/.test(a.n)); });   /* die ferne Hantel liegt hinter dem Kopf (wird verdeckt): kein harter Anker, der Test misst den Abstand nur in den richtigen Phasen */
  };
}
X.registerGear("kurzhantel_neutral", {layer:"front", svg:dbSvg(false), anchors:dbAnchors(false), geo:function(P, g){ return dbGeo(P, g, false); }});
X.registerGear("kurzhantel_neutral_fern", {layer:"back", svg:dbSvg(true), anchors:dbAnchors(true), geo:function(P, g){ return dbGeo(P, g, true); }});

/* ---------- Hervorhebung: Armbeuger (Vorderseite des nahen Oberarms, Daumenseite des nahen Unterarms) ---------- */
function armbeuger(P){
  function side(a, b, f0, f1_, off){ var L = XM.dist(a, b) || 1, nx = (b.y - a.y)/L, ny = -(b.x - a.x)/L, p0 = {x:a.x + (b.x - a.x)*f0 + nx*off, y:a.y + (b.y - a.y)*f0 + ny*off}, p1 = {x:a.x + (b.x - a.x)*f1_ + nx*off, y:a.y + (b.y - a.y)*f1_ + ny*off}; return '<path class="x2-mus" d="M' + f1(p0.x) + ' ' + f1(p0.y) + 'L' + f1(p1.x) + ' ' + f1(p1.y) + '" stroke-width="3.2"/>'; }
  return side(P.S, P.E, .22, .82, 2.9) + side(P.E, P.W, .14, .8, 2.3);   /* Normale (dy, -dx): vorn, solange der Oberarm nach unten zeigt; am Unterarm folgt sie der Daumenseite (Handflächen zum Körper) */
}
armbeuger.front = true;
X.registerMuscle("armbeuger", armbeuger);

/* ---------- Hammer Curl ---------- */
var STAND = {s:-4, k:14, th:0, r:0, n:0, far:{leg:{x:-30}}};   /* Schrittstellung: naher Fuß vorn, ferner Fuß 30 Einheiten dahinter, beide Füße flach; Knie leicht gebeugt */
function pz(a, e, o){ var p = JSON.parse(JSON.stringify(STAND)); p.a = a; p.e = e; if(o) Object.keys(o).forEach(function(k){ p[k] = o[k]; }); return p; }

X.registerData("Hammer Curl", {
  texte:"exvis2.hammer", ansicht:"seite", vb:[46, 22, 178, 190], vbErr:[62, 28, 140, 184],
  geraet:[{t:"boden", x:[50, 220], fern:"boden"}, {t:"kurzhantel_neutral_fern"}, {t:"kurzhantel_neutral", kopfFehler:-3}],
  stand:"spreiz", last:.21,                                   /* Rechnung: zwei Hanteln zu je 8 kg bei 75 kg Körpergewicht (Annahme der Prüfung, keine Empfehlung) */
  keys:[{u:0, p:pz(0, 2)}, {u:1, p:pz(0, 144)}],
  takt:[1800, 400, 2800, 700],                                /* beugen, oben halten (höchstens 400 ms), senken (2 bis 3 Sekunden nach NFPT), unten */
  phasen:{ruhe:[{bis:.02, k:"start"}, {bis:.98, k:"mitte"}, {bis:1.01, k:"ende"}], lauf:["auf", "halten", "ab", "oben"], knoepfe:[{u:0, k:"start"}, {u:.5, k:"mitte"}, {u:1, k:"ende"}]},
  steigt:"auf",
  muskeln:["armbeuger"],
  werte:["ellbogen"],
  legende:["muskeln", "ruecken", "weg.kh"],
  fuehrung:{ruecken:true, blick:true, weg:"G"},
  punkte:[
    {ort:{j:"G", von:[11, 0], fest:[200, 108], ziel:"G"}},        /* 1 Griff (Kreis fest im Bild: die Hand wandert vom Oberschenkel bis vor die Schulter) */
    {ort:{j:"E", von:[-8, -3], nach:[-58, -14], ziel:"E"}},          /* 2 Ellbogen (steht still; Kreis hinter dem Körper, weil der Unterarm den ganzen Raum vor dem Ellbogen überstreicht) */
    {ort:{j:"S", von:[-5, -3], nach:[-48, -26], ziel:"S"}},         /* 3 Schulter */
    {ort:{j:"sp1", rueck:[11, 30], ziel:"sp1"}},                    /* 4 Rumpf (Rückseite, unterer Rücken, Höhe sp1) */
    {ort:{j:"K", von:[7, 0], nach:[36, 0], ziel:"K"}}               /* 5 Stand (naher Fuß vorn: nahes Knie) */
  ],
  ablauf:[{a:false}, {a:true}, {a:true}],
  tiefe:true, tiefeTitel:true, einstellung:false,
  fehler:[
    {pose:pz(36, 139.1), mark:{ring:{j:"E", r:14}}, gelenk:"a", ref:1},                                  /* Ellbogen wandert nach vorn: Oberarm 40 Grad vor, Unterarm senkrecht */
    {pose:pz(0, 122, {th:-12, r:-10, n:15}), bad:true, mark:{ring:{j:"sp2", r:16}}, gelenk:"th", ref:1}    /* Hohlkreuz: Oberkörper nach hinten, Lendenwirbelsäule gestreckt */
  ],
  abbruch:{n:4, note:false},
  belege:{"punkt.1":[0, 1, 2], "punkt.2":[0, 1], "punkt.3":[0], "punkt.4":[0, 1], "punkt.5":[0, 1],
    "ablauf.1":[0, 1, 2], "ablauf.2":[0, 1, 2], "ablauf.3":[0, 1, 2], "tiefe":[0, 1],
    "fehler.1":[0, 1], "fehler.2":[0, 1],
    "abbruch.1":"regel", "abbruch.2":"regel", "abbruch.3":"regel", "abbruch.4":"regel"},
  quellen:[
    {url:"https://www.acefitness.org/resources/everyone/exercise-library/10/hammer-curl/", org:true},
    {url:"https://nfpt.com/hammer-curls/", org:true},
    {url:"https://www.issaonline.com/blog/post/12-biceps-curl-variations-to-keep-your-arms-engaged", org:true}
  ],
  hinweis:"person",
  abweichung:true, bildnote:true, rechnung:true,
  abgenommen:true, abnahme:"Opus, Abnahme X5a vom 16.11.2026 (docs/TESTREPORT.md, Abschnitt „Abnahme X5a: Hammer Curl (16.11.2026)“)"
});
})();
