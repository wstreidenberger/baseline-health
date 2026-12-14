/* ===================================================================
   BL.exvis2 – Paket X5c (docs/PLAN-EXVIS-2.md, „Bauplan X5c: Trizeps Überkopf Kurzhantel“): Trizeps-Streckung über Kopf im Stehen in Schrittstellung mit einer Kurzhantel in beiden Händen,
   nach ACE (Übungsbibliothek „Triceps Extension“, Id 74), NFPT „How to do Seated Tricep Extension with Dumbbells“ und ISSA (zwei Blogartikel).
   Lädt nach data/exvis2.x5b.js (der Build bindet src/data/*.js alphabetisch ein). Freigeschaltet (abgenommen:true) im letzten Commit; die Abnahme steht im Feld abnahme.
   Neuer Baustein (Seitenansicht, Blick nach rechts):
     kurzhantel_haengend  Hantel senkrecht unter der Hand: zwei Köpfe als Rechtecke (20 breit, 9,5 hoch), Griff 12,9 lang dazwischen, waagerecht mittig auf der Hand G; G liegt an der Oberkante des Griffs, 10 Einheiten unter der Oberkante der Hantel.
                          Gleiche Klassen wie kurzhantel_steil (x2-cutf, x2-db, x2-dbh). Die Achse bleibt in jeder Phase senkrecht.
                          g: dx, dy Verschiebung der Hantel, kopf Radius des Kopfes für die Prüfung (Vorgabe 10,6); nur für Mutationstests (Vorgabe 0).
                          Schemawerte (Grundform, kein Hersteller, kein Satz im Text hängt an ihnen).
                          Anker (alle Phasen, auch Fehlbilder): Hand erreicht die Hantel; Oberkante des Griffs an der Hand (Abstand unter 1,5); kein Teil der Hantel im Kopf (Abstand jedes der drei Rechtecke zur Kopfmitte mindestens Kopfradius plus 2; 0 = erfüllt, sonst über 1,5).
   Belege je Aussage mit Fundstelle: docs/design-2.0/BELEGE-EXVIS2.md, Abschnitt „Paket X5c: Trizeps Überkopf Kurzhantel“. Texte: i18n/parts/exvis2.*.json (Schlüssel exvis2.ueberkopf.*)
   =================================================================== */
(function(){
"use strict";
var X = window.BL && window.BL.exvis2; if(!X || !X.registerData) return;
var XM = X.model, U = X.util, f1 = U.f1;

/* ---------- Gerätebaustein: Kurzhantel hängt senkrecht unter der Hand (Seitenansicht) ---------- */
var DH = {w:20, head:9.5, grip:12.9, gw:4.8, top:10};
function dbGeo(P, g){
  var G = P.G, x = G.x + (g.dx || 0), y0 = G.y - DH.top + (g.dy || 0);
  return {G:G, top:{x:x - DH.w/2, y:y0, w:DH.w, h:DH.head}, grip:{x:x - DH.gw/2, y:y0 + DH.head, w:DH.gw, h:DH.grip}, bot:{x:x - DH.w/2, y:y0 + DH.head + DH.grip, w:DH.w, h:DH.head}};
}
function rectDist(q, r){ var dx = Math.max(r.x - q.x, 0, q.x - (r.x + r.w)), dy = Math.max(r.y - q.y, 0, q.y - (r.y + r.h)); return Math.sqrt(dx*dx + dy*dy); }
function rectSvg(r, c, rx){ return '<rect class="' + c + '" x="' + f1(r.x) + '" y="' + f1(r.y) + '" width="' + f1(r.w) + '" height="' + f1(r.h) + '"' + (rx ? ' rx="' + rx + '"' : '') + '/>'; }
X.registerGear("kurzhantel_haengend", {
  layer:"front",
  svg:function(P, g){
    var o = dbGeo(P, g);
    return '<rect class="x2-cutf" x="' + f1(o.top.x - 1.4) + '" y="' + f1(o.top.y - 1.4) + '" width="' + f1(DH.w + 2.8) + '" height="' + f1(2*DH.head + DH.grip + 2.8) + '" rx="3"/>' + rectSvg(o.top, "x2-db", 2.6) + rectSvg(o.bot, "x2-db", 2.6) + rectSvg(o.grip, "x2-dbh");
  },
  anchors:function(P, g){
    var o = dbGeo(P, g), hr = g.kopf || 10.6, dh = Math.min(rectDist(P.HD, o.top), rectDist(P.HD, o.bot), rectDist(P.HD, o.grip)), lim = hr + 2;
    return [{n:"Hand erreicht die Hantel", d:P.clamp.arm},
      {n:"Oberkante des Griffs an der Hand", d:XM.dist({x:o.grip.x + o.grip.w/2, y:o.grip.y}, o.G)},
      {n:"Hantel nicht im Kopf", d:dh >= lim ? 0 : 1.5 + (lim - dh)}];
  },
  geo:dbGeo
});

/* ---------- Trizeps Überkopf Kurzhantel ---------- */
var STAND = {s:2, k:18, th:0, r:0, n:0, far:{leg:{x:-28}}};   /* Schrittstellung wie „Hammer Curl“, aber etwas anders gestellt, damit der Schwerpunkt trotz Hantel hinter dem Kopf über dem vorderen Bein bleibt (X5c-E4) */
function pz(a, e, o){ var p = JSON.parse(JSON.stringify(STAND)), k; p.a = a; p.e = e; if(o) for(k in o) p[k] = o[k]; return p; }

X.registerData("Trizeps Überkopf Kurzhantel", {
  texte:"exvis2.ueberkopf", ansicht:"seite", vb:[46, -16, 178, 228], vbErr:[78, -16, 100, 228],
  geraet:[{t:"boden", x:[64, 194], fern:"boden"}, {t:"kurzhantel_haengend"}],
  stand:"spreiz", last:.107,                                  /* Rechnung: eine Hantel zu 8 kg bei 75 kg Körpergewicht (Annahme der Prüfung, keine Empfehlung) */
  keys:[{u:0, p:pz(180, 90)}, {u:1, p:pz(180, 6)}],           /* Start: Ellbogen 90 Grad, Hantel hinter dem Kopf; Ende: Arme senkrecht, Ellbogen nicht ganz durchgedrückt */
  takt:[2000, 400, 2800, 700],                                /* Hochdrücken langsam, oben höchstens 400 ms (keine Quelle nennt ein Halten), Senken 2 bis 3 Sekunden (NFPT), unten */
  phasen:{ruhe:[{bis:.02, k:"start"}, {bis:.98, k:"mitte"}, {bis:1.01, k:"ende"}], lauf:["auf", "halten", "ab", "oben"], knoepfe:[{u:0, k:"start"}, {u:.5, k:"mitte"}, {u:1, k:"ende"}]},
  steigt:"auf",
  muskeln:["trizeps"],
  werte:["ellbogen"],
  legende:["muskeln", "ruecken", "weg.h1"],
  fuehrung:{ruecken:true, blick:true, weg:"G"},
  punkte:[
    {ort:{j:"G", von:[10.5, -5], fest:[200, 8], ziel:"G"}},      /* 1 Griff (Kreis fest im Bild: die Hand wandert von hinter dem Kopf bis über den Kopf) */
    {ort:{j:"E", von:[7, 0], nach:[40, -6], ziel:"E"}},          /* 2 Oberarme und Ellbogen */
    {ort:{j:"S", von:[6, 3], nach:[44, 10], ziel:"S"}},          /* 3 Schultern */
    {ort:{j:"sp2", rueck:[11, 34], ziel:"sp2"}},                 /* 4 Rumpf und Kopf (Rückseite des Rumpfs) */
    {ort:{j:"K", von:[7, 0], nach:[36, 0], ziel:"K"}}            /* 5 Stand (nahes Knie) */
  ],
  ablauf:[{a:false}, {a:true}, {a:true}],
  tiefe:true, tiefeTitel:true, einstellung:false,
  fehler:[
    {pose:pz(190, 122), mark:{ring:{j:"E", r:14}}, gelenk:"a", ref:0},                       /* Oberarme wandern nach hinten: 10 Grad hinter der Senkrechten, Ellbogen 122 Grad gebeugt */
    {pose:pz(180, 90, {n:24}), mark:{ring:{j:"HD", r:16}}, gelenk:"n", ref:0}                /* Kopf nach vorn geneigt (n 24), Arme wie am Start */
  ],
  abbruch:{n:4, note:false},
  belege:{"punkt.1":[0, 1], "punkt.2":[0, 1], "punkt.3":[0, 2], "punkt.4":[0], "punkt.5":[0],
    "ablauf.1":[0, 1, 2], "ablauf.2":[0, 2], "ablauf.3":[0, 1], "tiefe":[0],
    "fehler.1":[0], "fehler.2":[0],
    "abbruch.1":"regel", "abbruch.2":"regel", "abbruch.3":"regel", "abbruch.4":"regel"},
  quellen:[
    {url:"https://www.acefitness.org/resources/everyone/exercise-library/74/triceps-extension/", org:true},
    {url:"https://nfpt.com/how-to-do-seated-tricep-extension-with-dumbbells/", org:true},
    {url:"https://www.issaonline.com/blog/post/top-exercises-to-enhance-your-triceps-workout", org:true},
    {url:"https://www.issaonline.com/blog/post/10-best-exercises-for-toning-your-arms", org:true}
  ],
  hinweis:"person",
  abweichung:true, bildnote:true, rechnung:true,
  abgenommen:true, abnahme:"Opus, Abnahme X5c vom 16.11.2026 (docs/TESTREPORT.md, Abschnitt „Abnahme X5c: Trizeps Überkopf Kurzhantel (16.11.2026)“)"
});
})();
