/* ===================================================================
   BL.exvis2 – Paket X5b (docs/PLAN-EXVIS-2.md, „Bauplan X5b: Kurzhantel Seitheben“): Seitheben im Stehen mit zwei Kurzhanteln, von vorn,
   nach ACE (Übungsbibliothek „Lateral Raise“, Id 26), NFPT „How to do Side Lateral Dumbbell Raises“ und ISSA (Abschnitt „Dumbbell Lateral Raise“).
   Lädt nach data/exvis2.x5.js (der Build bindet src/data/*.js alphabetisch ein). Nutzt die Frontansicht (exvis2.front.js) und den Baustein kurzhantel_front; kein neuer Baustein.
   Neuer Live-Wert armhebung: Winkel des Oberarms gegen „hängt nach unten“ (0 Grad hängend, 90 Grad waagerecht); Auslegung der App (X5b-E14).
   Freigeschaltet (abgenommen:true) im letzten Commit; die Abnahme steht im Feld abnahme.
   Belege je Aussage mit Fundstelle: docs/design-2.0/BELEGE-EXVIS2.md, Abschnitt „Paket X5b: Kurzhantel Seitheben“. Texte: i18n/parts/exvis2.*.json (Schlüssel exvis2.seitheben.*)
   =================================================================== */
(function(){
"use strict";
var X = window.BL && window.BL.exvis2; if(!X || !X.registerData) return;

/* Pose: Arm genau zur Seite (hz 0). Ellbogen in allen richtigen Phasen leicht gebeugt: fx = 180 - ab, fz 12 (Beugung in jeder Phase 12 Grad, X5b-E4).
   Start: Arme hängen (ab 8), Hanteln neben den Oberschenkeln. Ende: Arme auf Höhe der Schultern (ab 90). dreh 90: Hantel von der Stirnseite, Griff zum Betrachter (X5b-E5). */
var SS = {stehend:true, ab:8, hz:0, fx:172, fz:12, dreh:90}, SE = {stehend:true, ab:90, hz:0, fx:90, fz:12, dreh:90};
function sp(base, extra){ var p = {}, k; for(k in base) p[k] = base[k]; for(k in extra) p[k] = extra[k]; return p; }

/* ---------- Live-Wert: Hebung des Oberarms ---------- */
X.registerValue("armhebung", {f:function(P){ return Math.round(P.re.a.ab) + "°"; }});

X.registerData("Kurzhantel Seitheben", {
  texte:"exvis2.seitheben", ansicht:"front", vb:[30, 4, 240, 208], vbErr:[30, 4, 240, 208],
  geraet:[{t:"boden", x:[40, 260]}, {t:"kurzhantel_front"}],
  stand:"stehend", ohneHandgelenkRegel:true,
  keys:[{u:0, p:sp(SS, {})}, {u:1, p:sp(SE, {})}],
  takt:[2000, 400, 2800, 700],                                /* Heben, Oben (höchstens 400 ms, keine Quelle nennt ein Halten), Senken (2 bis 3 Sekunden nach NFPT), Start */
  phasen:{ruhe:[{bis:.02, k:"start"}, {bis:.98, k:"mitte"}, {bis:1.01, k:"ende"}], lauf:["auf", "halten", "ab", "oben"], knoepfe:[{u:0, k:"start"}, {u:.5, k:"mitte"}, {u:1, k:"ende"}]},
  steigt:"auf",
  muskeln:["schulter_f"],
  werte:["armhebung", "hantelhub"],
  legende:["muskeln", "weg.kh"],
  fuehrung:{weg:"G"},
  bildnote:true,
  punkte:[
    {ort:{j:"re.G", von:[-5, 2], nach:[-26, 10], ziel:"re.G"}},       /* 1 Hanteln und Handgelenke */
    {ort:{j:"re.E", von:[-3, -4], nach:[-30, -16], ziel:"re.E"}},     /* 2 Ellbogen */
    {ort:{j:"li.S", von:[3, -5], nach:[22, -34], ziel:"li.S"}},       /* 3 Schultern */
    {ort:{j:"HD", von:[0, -11], nach:[0, -28], ziel:"HD"}},           /* 4 Rumpf und Kopf (Linie endet am Kopf: von vorn führt bei hängenden Armen keine Linie vom Rumpf ins Freie, X5b-E13) */
    {ort:{j:"li.A", von:[6, 0], nach:[34, -6], ziel:"li.A"}}          /* 5 Stand */
  ],
  ablauf:[{a:false}, {a:true}, {a:true}],
  tiefe:true, tiefeTitel:true, einstellung:false,
  fehler:[
    {pose:sp(SE, {sh:10}), mark:{ring:{j:"re.S", r:15}}, gelenk:"sh", ref:1},                              /* Schultern hochgezogen (Ende der Bewegung mit sh 10) */
    {pose:sp(SE, {ab:62, fx:55}), mark:{ring:{j:"re.E", r:14}}, gelenk:"re_e", ref:1}                       /* Hanteln höher als die Ellbogen (Ellbogenbeugung 63,6 Grad); keine Quelle nennt es als Fehler (abweichung) */
  ],
  abbruch:{n:4, note:false},
  belege:{"punkt.1":[0, 1], "punkt.2":[0, 1, 2], "punkt.3":[0, 1], "punkt.4":[0, 1], "punkt.5":[0, 1],
    "ablauf.1":[0, 1], "ablauf.2":[0, 1, 2], "ablauf.3":[0, 1, 2], "tiefe":[0, 1],
    "fehler.1":[0, 1], "fehler.2":[0, 1],
    "abbruch.1":"regel", "abbruch.2":"regel", "abbruch.3":"regel", "abbruch.4":"regel"},
  quellen:[
    {url:"https://www.acefitness.org/resources/everyone/exercise-library/26/lateral-raise/", org:true},
    {url:"https://nfpt.com/how-to-do-side-lateral-dumbbell-raises/", org:true},
    {url:"https://www.issaonline.com/blog/post/building-a-workout-shoulder-exercises-for-mass", org:true}
  ],
  hinweis:"person",
  abweichung:true, rechnung:false,
  abgenommen:true, abnahme:"Opus, Abnahme X5b vom 16.11.2026 (docs/TESTREPORT.md, Abschnitt „Abnahme X5b: Kurzhantel Seitheben (16.11.2026)“)"
});
})();
