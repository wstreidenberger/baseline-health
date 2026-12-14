/* ===================================================================
   BL.exvis2 – Paket X4b, Teil 1 (docs/PLAN-EXVIS-2.md, „Bauplan X4b“): Rudern vertikal eng nach ACE „Seated Row“ (Id 168), Maschine mit Brustpolster.
   Lädt nach data/exvis2.x4.js (der Build bindet src/data/*.js alphabetisch ein: „exvis2.x4.js“ vor „exvis2.x4b.js“).
   Freigeschaltet (abgenommen:true) im letzten Commit der Nacharbeit; die Abnahme steht im Feld abnahme. „Rudern vertikal mittel“ und „Rudern vertikal breit“ haben weder Datensatz noch Alias und bleiben bei der alten Darstellung.
   Neuer Baustein (Seitenansicht, Figur sitzt, blickt nach rechts):
     sitz_brustpolster  Sitzfläche auf einem Gestell, langes Polster vor der Brust (Oberkante auf Brusthöhe, nach unten verlängert) an einem senkrechten Pfosten, der vor dem Sitz auf der Bodenschiene steht; ein hinterer Pfosten trägt den Querholm des Bausteins hebel (exvis2.x3c.js).
                        g: h Höhe der Sitzoberkante über dem Boden, x1 vorderes Ende des Sitzes, sitz Länge, padf x der Polsterfläche zur Brust, pady y der Polstermitte, padh Höhe, padd Dicke (der Pfosten steht unter der Polstermitte),
                        rear x des hinteren Pfostens, top y seiner Spitze (Höhe des Drehpunkts; der Querholm des Hebels führt von dort zum Drehpunkt), xb x des hinteren Endes der Bodenschiene, kontakt Gesäß (frei:true = im Fehlbild nicht geprüft), brust {pt, r, frei} Brust am Polster.
                        Anker: Gesäß auf dem Sitz; Brust am Polster (Abstand der Brustoberfläche zur Polsterfläche unter 1,5 Einheiten, der Punkt liegt in der Höhe des Polsters); Füße am Boden rechnet der Baustein boden.
   Griff: Baustein hebel (X3c), Drehpunkt über dem Weg, flacher Bogen; ändert sich nichts am Baustein.
   Schemawerte (Grundform, kein Hersteller, kein Satz im Text hängt an ihnen): Lage von Polster, Pfosten und Drehpunkt, Länge des Hebels, Griffweg.
   Belege je Aussage mit Fundstelle: docs/design-2.0/BELEGE-EXVIS2.md, Abschnitt „Paket X4b: Rudern vertikal eng“. Texte: i18n/parts/exvis2.*.json (Schlüssel exvis2.mrow.*; der Vorsatz exvis2.row gehört „Kurzhantel Rudern einarmig“)
   =================================================================== */
(function(){
"use strict";
var X = window.BL && window.BL.exvis2; if(!X || !X.registerData) return;
var XM = X.model, U = X.util, f1 = U.f1;
var R = Math.PI/180;

/* ---------- Live-Wert ---------- */
X.registerValue("zugweg", {f:function(P, P0){ return Math.round(Math.max(0, P0.G.x - P.G.x)*XM.CM) + " cm"; }});   /* Weg der Griffe zum Körper gegenüber dem Start (Schema) */

/* ---------- Gerätebaustein ---------- */
X.registerGear("sitz_brustpolster", {
  layer:"back",
  svg:function(P, g){
    var top = XM.FLOOR - g.h, xs0 = g.x1 - g.sitz, s = "", ph = g.padh || 26, pd = g.padd || 10;
    var px = g.padf + pd/2, pb = g.pady + ph/2;       /* Pfosten unter der Polstermitte; Polster reicht von pady - ph/2 (Brusthöhe) bis pb */
    s += '<rect class="x2-benchl" x="' + f1(g.xb) + '" y="' + f1(XM.FLOOR - 3.5) + '" width="' + f1(px + 14 - g.xb) + '" height="3.5" rx="1.5"/>';
    s += '<rect class="x2-benchl" x="' + f1((xs0 + g.x1)/2 - 2.5) + '" y="' + f1(top + 8) + '" width="5" height="' + f1(XM.FLOOR - top - 8) + '"/>';
    s += '<rect class="x2-bench" x="' + f1(xs0) + '" y="' + f1(top) + '" width="' + f1(g.x1 - xs0) + '" height="8" rx="3"/>';
    s += '<rect class="x2-benchl" x="' + f1(g.rear - 2.5) + '" y="' + f1(g.top - 2.5) + '" width="5" height="' + f1(XM.FLOOR - g.top + 2.5) + '"/>';
    s += '<rect class="x2-benchl" x="' + f1(px - 2.5) + '" y="' + f1(pb - 1) + '" width="5" height="' + f1(XM.FLOOR - pb + 1) + '"/>';
    s += '<rect class="x2-bench" x="' + f1(g.padf) + '" y="' + f1(g.pady - ph/2) + '" width="' + f1(pd) + '" height="' + f1(ph) + '" rx="3"/>';
    return s;
  },
  anchors:function(P, g, o){
    var top = XM.FLOOR - g.h, xs0 = g.x1 - g.sitz, r = [], out, ph = g.padh || 26;
    (g.kontakt || []).forEach(function(c){
      if(o && o.frei && c.frei) return;
      var q = U.jointPt(P, c.pt); out = Math.max(0, xs0 - q.x, q.x - g.x1);
      r.push({n:c.n || "Gesäß auf dem Sitz", d:Math.abs(q.y + c.r - top) + out});
    });
    if(g.brust && !(o && o.frei && g.brust.frei)){
      var b = U.jointPt(P, g.brust.pt), oy = Math.max(0, g.pady - ph/2 - b.y, b.y - (g.pady + ph/2));
      r.push({n:"Brust am Polster", d:Math.abs(g.padf - (b.x + g.brust.r)) + oy});
    }
    return r;
  }
});

/* ---------- Rudern vertikal eng ---------- */
var OX = 40;
function body(th, r, n){ return {ox:OX, s:0, k:90, th:th, r:r, n:n}; }
var P0 = XM.pose(body(0, 0, 0)), H0 = P0.H, S0 = P0.S;
/* Griffweg: Start Arme gestreckt, Griff etwa auf Schulterhöhe (A1: „approximately level, or near level“); Ende Ellbogen an den Körperseiten vorbei (A14) */
var G_START = {dx:62, dy:3}, G_END = {dx:16, dy:9};
var HR = 85, HCX = S0.x + 25;                       /* Hebel: Länge, x des Drehpunkts (Schemawerte) */
var W_START = Math.asin((S0.x + G_START.dx - HCX)/HR)/R, W_END = Math.asin((S0.x + G_END.dx - HCX)/HR)/R;
var HCY = S0.y + G_START.dy - HR*Math.cos(W_START*R);
var HC = {cx:HCX, cy:HCY, r:HR};
function sit(w, extra){ var p = body(0, 0, 0); p.hand = {cx:HC.cx, cy:HC.cy, r:HC.r, w:w}; for(var k in extra) p[k] = extra[k]; return p; }
var CHEST = 10.5;                                    /* halbe Dicke des Rumpfs (wie sitz_lehne) */
/* Polster: Oberkante auf Brusthöhe (Punkt sp6 minus 13), 38 Einheiten hoch, damit es unter dem Arm sichtbar bleibt (Plan X4b-E14, K1); Schemawerte */
var GEO = {padf:S0.x + CHEST, pady:P0.sp[6].y + 6, padh:38, padd:10, rear:H0.x - 52, top:HC.cy, xb:H0.x - 66};
var K = [{t:"sitz", pt:"H", r:8.5, n:"Gesäß auf dem Sitz"}];

X.registerData("Rudern vertikal eng", {
  texte:"exvis2.mrow", ansicht:"seite", vb:[66, 4, 172, 212], vbErr:[66, 4, 172, 212],
  geraet:[{t:"boden", x:[70, 232]},
    {t:"sitz_brustpolster", h:40.5, x1:H0.x + 14, sitz:40, padf:GEO.padf, pady:GEO.pady, padh:GEO.padh, padd:GEO.padd, rear:GEO.rear, top:GEO.top, xb:GEO.xb, kontakt:K, brust:{pt:"sp6", r:CHEST, frei:true}},
    {t:"hebel", cx:HC.cx, cy:HC.cy, r:HC.r, traeger:GEO.rear}],
  stand:"gestuetzt",
  keys:[
    {u:0, p:sit(W_START)},
    {u:1, p:sit(W_END)}
  ],
  takt:[2400, 700, 2400, 700],
  phasen:{ruhe:[{bis:.02, k:"start"}, {bis:.98, k:"mitte"}, {bis:1.01, k:"ende"}], lauf:["auf", "halten", "ab", "oben"], knoepfe:[{u:0, k:"start"}, {u:.5, k:"mitte"}, {u:1, k:"ende"}]},
  steigt:"auf",
  muskeln:["oberer_ruecken"],
  werte:["ellbogen", "zugweg"],
  legende:["muskeln", "ruecken", "weg.griff"],
  fuehrung:{ruecken:true, blick:true, weg:"G"},
  /* Orte der Markierungen (Plan X4b-E14, N3). Der Arm überstreicht die Vorderseite der Brust; darum kommen die Linien von außen, wo der Arm in keiner Phase hinkommt.
     1 „Brust am Polster“: Spitze an der Berührstelle (Brustfläche am Polster, Höhe sp7), Kreis vorn oben, außerhalb von Arm, Hebel und Griff.
     2 Schultern: Spitze an der Schulter, Kreis hinter dem Körper, Linie quert weder Kopf noch Hals.
     3 „Bauch und unterer Rücken“: Spitze am unteren Rücken (sp1, Abnahme RV-1: an sp3 lag sie am Ende auf dem Ellbogen, Abstand zu Kreis 4 nur 1,4 Einheiten); Abstand aller Spitzen mindestens 12 Einheiten (Unit-Test).
     4 „Ellbogen nah am Körper“: Kreis fest im Bild (ort.fest, Zusatz im Motor), die Spitze folgt dem Ellbogen. Am Ende liegt der Ellbogen hinter der Brustfläche; die Linie berührt dort den Rumpf (siehe FORTSCHRITT-EXVIS2).
     Fehlbild 1: Ring an der Brust (sp6, r 22), er umfasst die Lücke zwischen Brust und Polster (Abnahme RV-7).
     ort.frei bei 1: am Ende des Zugs liegen Handgelenk und Griff (rund 7 Einheiten) an der Berührstelle; der Kreis nennt die Berührstelle, nicht die Hand. */
  punkte:[
    {ort:{j:"sp7", von:[CHEST, 0], nach:[50, -60.1], ziel:"sp7", frei:true}},
    {ort:{j:"S", von:[-5, -3], nach:[-21, -10], ziel:"S"}},
    {ort:{j:"sp1", rueck:[9, 34], ziel:"sp1"}},
    {ort:{j:"E", von:[0, 0], fest:[183, 133], ziel:"E"}},
    {ort:{j:"HD", kopf:[9, 34], ziel:"HD"}}
  ],
  ablauf:[{a:false}, {a:false}, {a:true}, {a:false}],
  tiefe:true, einstellung:true,
  fehler:[
    {pose:sit(W_END, {th:-20}), mark:{ring:{j:"sp6", r:22}}, gelenk:"th", ref:1},
    {pose:sit(W_END, {n:28}), mark:{ring:{j:"HD", r:15}}, gelenk:"n", ref:1}
  ],
  abbruch:{n:4, note:false},
  belege:{"punkt.1":[0], "punkt.2":[0], "punkt.3":[0], "punkt.4":[0], "punkt.5":[0],
    "ablauf.1":[0], "ablauf.2":[0], "ablauf.3":[0, 1], "ablauf.4":[0],
    "tiefe":[0], "einst":[0], "fehler.1":[0], "fehler.2":[0],
    "abbruch.1":"regel", "abbruch.2":"regel", "abbruch.3":"regel", "abbruch.4":"regel"},
  quellen:[
    {url:"https://www.acefitness.org/resources/everyone/exercise-library/168/seated-row/", org:true},
    {url:"https://www.nasm.org/resource-center/exercise-library/seated-machine-row-close-grip", org:true}
  ],
  hinweis:"geraet",
  abweichung:true, bildnote:true, rechnung:false,
  abgenommen:true, abnahme:"Opus, Nachprüfung X4b Teil 1 vom 15.11.2026 (docs/TESTREPORT.md, Abschnitt „Nachprüfung X4b, Teil 1: Rudern vertikal eng (15.11.2026)“)"
});
})();
