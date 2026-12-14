/* ===================================================================
   BL.exvis2 – Paket X3b (docs/PLAN-EXVIS-2.md, „Bauplan X3b“): Kurzhantel Schulterdrücken, Arnold Press (Frontansicht, Sitz mit Lehne).
   Lädt nach exvis2.front.js (Ansicht, Bausteine sitz_front und kurzhantel_front) und exvis2.js. Belege je Aussage: docs/design-2.0/BELEGE-EXVIS2.md (Abschnitt X3b).
   Texte: i18n/parts/exvis2.*.json (Schlüssel exvis2.dbshoulder.*, exvis2.arnold.*). Beide Datensätze sind freigegeben (abgenommen:true, Opus, Nachprüfung Commit beca0bb, 14.11.2026).
   =================================================================== */
(function(){
"use strict";
var X = window.BL && window.BL.exvis2; if(!X || !X.registerData) return;

/* ----- Kurzhantel Schulterdrücken (sitzend mit Lehne: ACE „Seated Overhead Press“ und NFPT „Shoulder Presses with Dumbbells“ beschreiben beide die sitzende Ausführung) ----- */
/* Schlüsselstellungen: unten = Ellbogen auf Schulterhöhe, Unterarme senkrecht (NFPT „elbows level with your shoulders (no lower)“); oben = Arme fast gestreckt über den Schultern.
   Ebene der Hebung 30 Grad nach vorn (NFPT: Schulterblattebene „around 30 degrees“, ACE: „elbows pointed in front of you“; die vorsichtigere Angabe steht in abweichung). */
var SD = {ab:90, hz:30, fx:0, fz:0, dreh:0}, SU = {ab:172, hz:30, fx:0, fz:0, dreh:0};
function sp(base, extra){ var p = {}, k; for(k in base) p[k] = base[k]; for(k in extra) p[k] = extra[k]; return p; }
X.registerData("Kurzhantel Schulterdrücken", {
  texte:"exvis2.dbshoulder", ansicht:"front", vb:[62, 12, 176, 202], vbErr:[62, 4, 176, 210],
  geraet:[{t:"boden", x:[70, 230]}, {t:"sitz_front", h:39.6, w:54, lehne:78}, {t:"kurzhantel_front"}],
  stand:"sitz",
  keys:[{u:0, p:sp(SD, {})}, {u:1, p:sp(SU, {})}],
  takt:[2200, 600, 2600, 700],
  phasen:{ruhe:[{bis:.02, k:"start"}, {bis:.98, k:"mitte"}, {bis:1.01, k:"ende"}], lauf:["auf", "halten", "ab", "unten"], knoepfe:[{u:0, k:"start"}, {u:.5, k:"mitte"}, {u:1, k:"ende"}]},
  steigt:"auf",
  muskeln:["schulter_f"],
  werte:["handflaechen", "ellbogen", "hantelhub"],
  legende:["muskeln", "weg.kh"],
  fuehrung:{weg:"G"},
  bildnote:true,
  punkte:[
    {ort:{j:"sp3", von:[0, 0], nach:[60, -4], ziel:"sp3"}},
    {ort:{j:"re.S", von:[-3, 3], nach:[-32, 32], ziel:"re.S"}},
    {ort:{j:"re.E", von:[-3, 0], nach:[-30, 22], ziel:"re.E"}},
    {ort:{j:"re.W", von:[-2, 0], nach:[-30, 0], ziel:"re.W"}},
    {ort:{j:"re.A", von:[-4, 0], nach:[-30, 6], ziel:"re.A"}}
  ],
  ablauf:[{a:false}, {a:true}, {a:false}, {a:true}],
  tiefe:true, einstellung:false,
  fehler:[
    {pose:sp(SD, {sh:10}), mark:{ring:{j:"re.S", r:15}}, gelenk:"sh", ref:0},
    {pose:sp(SD, {fx:-22}), mark:{ring:{j:"re.W", r:14}}, gelenk:"re_fx", ref:0},
    {pose:sp(SD, {ab:55}), mark:{ring:{j:"re.E", r:14}}, gelenk:"ab", ref:0}
  ],
  abbruch:{n:4, note:false},
  belege:{"punkt.1":[0, 1], "punkt.2":[0, 2], "punkt.3":[0, 2], "punkt.4":[0, 1, 2], "punkt.5":[0, 1],
    "ablauf.1":[0, 1], "ablauf.2":[0, 1], "ablauf.3":[0, 1], "ablauf.4":[0, 1],
    "tiefe":[1], "fehler.1":[2], "fehler.2":[2], "fehler.3":[1],
    "abbruch.1":"regel", "abbruch.2":"regel", "abbruch.3":[0, 1, 2], "abbruch.4":"regel"},
  quellen:[
    {url:"https://www.acefitness.org/resources/everyone/exercise-library/45/seated-overhead-press/", org:true},
    {url:"https://www.nfpt.com/blog/how-to-do-shoulder-presses-with-dumbbells", org:true},
    {url:"https://nfpt.com/vertical-push-fundamental-technique/", org:true}
  ],
  hinweis:"person",
  abweichung:true, rechnung:false,
  abgenommen:true, abnahme:"Opus, Nachprüfung Commit beca0bb, 14.11.2026 (docs/TESTREPORT.md)"
});

/* ----- Arnold Press (stehend: ACE-Artikel nennt keine Haltung, WebMD und Healthline nennen Stehen, nur Healthline und The Gym Group nennen Sitzen; E4 verlangt zwei Quellen davon eine Fachorganisation für Sitzen: nicht erfüllt; Grund und Sitzen als Variante in abweichung) ----- */
/* Start: Hanteln auf Schulterhöhe vor dem Körper, Ellbogen vorn gebeugt, Handflächen zu dir (ACE „palms facing toward the body“, Healthline „elbows bent in front of you“); Ende wie beim Schulterdrücken; die Drehung (dreh 180 -> 0) läuft über den ganzen Weg (ACE „Rotate the arms outward and press“). Mitte: Hantel von der Stirnseite (dreh 90) */
var AS = {stehend:true, ab:62, hz:90, fx:14, fz:-30, dreh:180}, AM = {stehend:true, ab:105, hz:55, fx:0, fz:-10, dreh:90}, AE = {stehend:true, ab:172, hz:30, fx:0, fz:0, dreh:0};
X.registerData("Arnold Press", {
  texte:"exvis2.arnold", ansicht:"front", vb:[62, -24, 176, 238], vbErr:[62, -24, 176, 238],
  geraet:[{t:"boden", x:[70, 230]}, {t:"kurzhantel_front"}],
  stand:"stehend", ohneHandgelenkRegel:true,
  keys:[{u:0, p:sp(AS, {})}, {u:.5, p:sp(AM, {})}, {u:1, p:sp(AE, {})}],
  takt:[2400, 600, 2800, 700],
  phasen:{ruhe:[{bis:.02, k:"start"}, {bis:.98, k:"mitte"}, {bis:1.01, k:"ende"}], lauf:["auf", "halten", "ab", "unten"], knoepfe:[{u:0, k:"start"}, {u:.5, k:"mitte"}, {u:1, k:"ende"}]},
  steigt:"auf",
  muskeln:["schulter_f"],
  werte:["handflaechen", "ellbogen", "hantelhub"],
  legende:["muskeln", "weg.kh"],
  fuehrung:{weg:"G"},
  bildnote:true,
  punkte:[
    {ort:{j:"re.G", von:[-4, 0], nach:[-30, 0], ziel:"re.G"}},
    {ort:{j:"re.W", von:[-3, 3], nach:[-30, 24], ziel:"re.W"}},
    {ort:{j:"re.E", von:[-3, 0], nach:[-30, 34], ziel:"re.E"}},
    {ort:{j:"sp3", von:[0, 0], nach:[64, 0], ziel:"sp3"}},
    {ort:{j:"re.A", von:[-4, 0], nach:[-30, 6], ziel:"re.A"}}
  ],
  ablauf:[{a:false}, {a:true}, {a:false}, {a:false}],
  tiefe:true, einstellung:false, variante:true,
  fehler:[
    {pose:sp(AE, {sh:10}), mark:{ring:{j:"re.S", r:15}}, gelenk:"sh", ref:1},
    {pose:sp(AE, {dreh:90}), mark:{ring:{j:"re.G", r:15}}, gelenk:"re_dreh", ref:1},
    {pose:sp(AS, {ab:20, fz:60}), mark:{ring:{j:"re.G", r:15}}, gelenk:"re_Gy", ref:0}
  ],
  abbruch:{n:4, note:false},
  belege:{"punkt.1":[0, 1, 2], "punkt.2":[0, 1, 2], "punkt.3":[0, 1, 2], "punkt.4":[1, 2], "punkt.5":[1, 2],
    "ablauf.1":[0, 1, 2, 3], "ablauf.2":[0, 1, 2, 3], "ablauf.3":[1, 2], "ablauf.4":[0, 1, 2, 3],
    "tiefe":[0, 2, 3], "variante":[1, 2, 3], "fehler.1":[4], "fehler.2":[0, 1, 2], "fehler.3":[0, 1, 2],
    "abbruch.1":"regel", "abbruch.2":"regel", "abbruch.3":[2, 4], "abbruch.4":"regel"},
  belegOhneOrg:["punkt.4", "punkt.5", "ablauf.3"],   /* nur WebMD und Healthline tragen diese Aussagen (E10); abweichung nennt es */
  quellen:[
    {url:"https://www.acefitness.org/resources/pros/expert-articles/6467/fast-and-efficient-upper-body-training/", org:true},
    {url:"https://webmd.com/fitness-exercise/how-to-do-dumbbell-arnold-press", org:false},
    {url:"https://www.healthline.com/health/arnold-press", org:false},
    {url:"https://www.thegymgroup.com/exercises/arms-and-shoulders-exercises/how-to-do-an-arnold-press/", org:false},
    {url:"https://nfpt.com/vertical-push-fundamental-technique/", org:true}
  ],
  hinweis:"person",
  abweichung:true, rechnung:false,
  abgenommen:true, abnahme:"Opus, Nachprüfung Commit beca0bb, 14.11.2026 (docs/TESTREPORT.md)"
});
})();
