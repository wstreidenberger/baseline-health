/* ===================================================================
   BL.exvis2 – Paket X6b (docs/PLAN-EXVIS-2.md, „Bauplan X6b: Beinbeuger liegend“): Beinbeuger liegend an der Maschine (Bauchlage),
   nach ACE („Lying Hamstrings Curl“), NASM („Lying Leg Curl“), Mayo Clinic („Video: Lying hamstring curl with weight machine“),
   ISSA (Blog „5 Leg Curl Variations …“, Abschnitt „Lying leg curl“ und der allgemeine Absatz davor) und NFPT („How To Do Lying Leg Curls“).
   Lädt nach data/exvis2.x6a.js. Freigeschaltet (abgenommen:true) nach der Abnahme (Feld abnahme); Eintrag in exvis2.bestand.
   X6b-E4 (Motor): Ohne Änderung an exvis2.js. Bauchlage: Rumpf waagerecht (th = 90, Kopf rechts), Oberschenkel waagerecht, Hüfte rechts vom Knie (k − s = −90),
     Kniebeugung b: s = 90 + b, k = b. Der Datensatz setzt je Schlüsselstellung den Knöchel (ox, lift) so, dass das Knie auf dem festen Punkt KNIE liegt
     (Knöchel = KNIE + 42·(−sin s, cos s)). Elf Schlüsselstellungen im Abstand von 9 Grad Kniebeugung (10 … 100), linear:true. Die Hände zielen auf einen festen Punkt (hand:{x,y}).
     Fuß: fr = s (Schuh im rechten Winkel zum Unterschenkel, dreht mit ihm; Schema für „Zehen nicht strecken“).
   Neue Bausteine (Seitenansicht, Kopf rechts; Grundform, kein Hersteller; die Maße sind Schemawerte, kein Satz im Text hängt an ihnen):
     beugebank   Ebene back. Flache Liegefläche (der Baustein bank aus exvis2.x2.js, unverändert; Kontakte Hüfte und Schulter), Träger unter dem Drehpunkt, Griff am Kopfende unter der Auflage.
                 g: x (Liegefläche), h, kontakt, traeger (x der Stütze am Drehpunkt), gx, gy (Griff). Anker: wie bank, dazu Hand erreicht den Griff. Im Fehlbild (frei) zählt nur die Schulter (im Fehlbild „Hüfte hebt ab“ liegt die Hüfte nicht auf).
     beugehebel  Ebene front. Hebelarm vom Drehpunkt (cx, cy) zum runden Polster, das hinten (Wadenseite) am Unterschenkel liegt, hoch Einheiten über dem Knöchel (beinhebel aus X6a legt es auf die Schienbeinseite und bleibt unverändert).
                 Das Polster sitzt am Hebel: Es liegt am Drehpunkt gemessen (Abstand hoch vom Ende des Unterschenkels), nicht am Knie. Liegt die Figur verschoben (Fehlbild „Polster an der Ferse“), rutscht das Polster dadurch zum Knöchel.
                 g: cx, cy, r (Radius), hoch, dx, dy (Verschiebung des Drehpunkts), dn (Polster quer zum Unterschenkel), die drei letzten nur für Mutationstests.
                 Anker (richtige Pose): Knie am Drehpunkt (unter 1,5), Polster am Unterschenkel (Abstand zur Rückseite unter 1), Polstermitte 9 bis 11 Einheiten über dem Knöchel. Im Fehlbild entfallen der erste und der dritte.
   Belege je Aussage mit Fundstelle: docs/design-2.0/BELEGE-EXVIS2.md, Abschnitt „Paket X6b: Beinbeuger liegend“ (Vorarbeit: docs/design-2.0/BELEGE-X6B-BEINBEUGER.md). Texte: i18n/parts/exvis2.*.json (Schlüssel exvis2.legcurl.*)
   =================================================================== */
(function(){
"use strict";
var X = window.BL && window.BL.exvis2; if(!X || !X.registerData) return;
var XM = X.model, U = X.util, f1 = U.f1;
var R = Math.PI/180;

/* ---------- Festpunkte (Schemawerte) ---------- */
var KNIE = {x:118, y:150};                            /* Knieachse, in allen richtigen Phasen */
var HAND = {x:230, y:173};                            /* Hand am Griff am Kopfende */
var SHIN_HALF = 5.25;                                 /* halbe Breite des Unterschenkels (Strichstärke 10,5) */
var BANK_TOP = 160.5, BANK_X = [122, 224];            /* Oberseite der Liegefläche (Rumpf liegt auf: 150 + 10,5), Kante knapp hinter dem Knie (die Knie ragen darüber hinaus) */

function legGeo(P, g){
  var pv = {x:g.cx + (g.dx || 0), y:g.cy + (g.dy || 0)}, K = P.K, A = P.A, L = XM.dist(K, A) || 1, u = {x:(A.x - K.x)/L, y:(A.y - K.y)/L}, n = {x:-u.y, y:u.x};   /* n: Rückseite der Wade */
  var t = L - g.hoch, off = SHIN_HALF + g.r + (g.dn || 0), C = {x:pv.x + u.x*t + n.x*off, y:pv.y + u.y*t + n.y*off};
  var rel = {x:C.x - K.x, y:C.y - K.y}, quer = rel.x*n.x + rel.y*n.y, laengs = rel.x*u.x + rel.y*u.y;
  return {pv:pv, C:C, r:g.r, u:u, n:n, kniePivot:XM.dist(K, pv), randAbstand:quer - SHIN_HALF - g.r, ueberKnoechel:L - laengs, hebel:XM.dist(pv, C)};
}
function poly4(a, b, c, d, cls){ return '<path class="' + cls + '" stroke-linejoin="round" d="M' + [a, b, c, d].map(U.pp).join("L") + 'Z"/>'; }

X.registerGear("beugebank", {
  layer:"back",
  svg:function(P, g){
    var s = "", top = XM.FLOOR - (g.h || 44), d = 8;
    s += '<rect class="x2-benchl" x="' + f1(g.traeger - 2.5) + '" y="' + f1(top + d) + '" width="5" height="' + f1(XM.FLOOR - top - d) + '"/>';                          /* Träger unter dem Drehpunkt */
    s += X.gears.bank.svg(P, g);
    s += '<rect class="x2-bench" x="' + f1(g.x[1] - 8) + '" y="' + f1(g.gy - 1.8) + '" width="' + f1(g.gx - g.x[1] + 16) + '" height="3.6" rx="1.8"/>';   /* Griff am Kopfende unter der Auflage */
    return s;
  },
  anchors:function(P, g, o){
    var g2 = {}, k, r;
    for(k in g) g2[k] = g[k];
    if(o && o.frei) g2.kontakt = (g.kontakt || []).filter(function(c){ return c.pt === "S"; });
    r = X.gears.bank.anchors(P, g2);
    return r.concat([{n:"Hand erreicht den Griff", d:P.clamp.arm}]);
  }
});
X.registerGear("beugehebel", {
  layer:"front",
  svg:function(P, g){
    var o = legGeo(P, g), pv = o.pv, C = o.C, dx = C.x - pv.x, dy = C.y - pv.y, L = Math.sqrt(dx*dx + dy*dy) || 1, nx = -dy/L*1.9, ny = dx/L*1.9, s = "";
    s += poly4({x:pv.x + nx, y:pv.y + ny}, {x:C.x + nx, y:C.y + ny}, {x:C.x - nx, y:C.y - ny}, {x:pv.x - nx, y:pv.y - ny}, "x2-bench");
    s += '<circle class="x2-db" cx="' + f1(C.x) + '" cy="' + f1(C.y) + '" r="' + g.r + '"/>';
    s += '<circle class="x2-bench" cx="' + f1(pv.x) + '" cy="' + f1(pv.y) + '" r="4.6"/><circle class="x2-dbh" cx="' + f1(pv.x) + '" cy="' + f1(pv.y) + '" r="1.5"/>';
    return s;
  },
  anchors:function(P, g, o){
    var q = legGeo(P, g), r = [];
    if(!(o && o.frei)) r.push({n:"Knie am Drehpunkt des Hebels", d:q.kniePivot});
    if(!(o && o.frei && q.kniePivot > 2)) r.push({n:"Polster am Unterschenkel (Abstand zur Rückseite)", d:Math.abs(q.randAbstand)});   /* Fehlbild „Polster an der Ferse“: Das Polster sitzt am Hebel, nicht mehr am Unterschenkel gemessen */
    if(!(o && o.frei)) r.push({n:"Polster 9 bis 11 Einheiten über dem Knöchel", d:Math.max(0, 9 - q.ueberKnoechel, q.ueberKnoechel - 11)});
    return r;
  },
  geo:legGeo
});

/* ---------- Beinbeuger liegend ---------- */
/* Pose bei Kniebeugung b: Unterschenkel s = 90 + b, Oberschenkel waagerecht (k − s = −90), Rumpf waagerecht (th = 90); Knöchel so gelegt, dass das Knie auf KNIE liegt; ox verschiebt die ganze Figur (Fehlbild) */
function pz(b, ox){
  var s = 90 + b, Ax = KNIE.x + XM.LEN.shin*(-Math.sin(s*R)) + (ox || 0), Ay = KNIE.y + XM.LEN.shin*Math.cos(s*R);
  return {s:s, k:b, th:90, r:0, n:0, ox:Ax - XM.AX, lift:XM.FLOOR - 7 - Ay, fr:s, hand:{x:HAND.x, y:HAND.y}};
}
var KEYS = [], KI;
for(KI = 0; KI <= 10; KI++) KEYS.push({u:KI/10, p:pz(10 + 9*KI)});
var K = [{t:"punkt", pt:"H", r:10.5, n:"Hüfte auf der Auflage"}, {t:"punkt", pt:"S", r:10.5, n:"Schulter auf der Auflage"}];

/* Fehlbild 1: Endpose, Hüfte 12 Einheiten über der richtigen Lage: Oberschenkel 73,4 Grad statt 90, Rumpf 104,2 Grad */
var F1 = pz(100); F1.k = 116.6; F1.th = 104.2;
/* Fehlbild 4: Endpose, Kopf in den Nacken (n = −40, BB-5) */
var F4 = pz(100); F4.n = -40;

X.registerData("Beinbeuger liegend", {
  texte:"exvis2.legcurl", ansicht:"seite", vb:[40, 78, 230, 134], vbErr:[40, 78, 230, 134],
  geraet:[{t:"boden", x:[44, 262], fern:"frei"},
    {t:"beugebank", x:BANK_X, h:XM.FLOOR - BANK_TOP, kontakt:K, lang:true, traeger:KNIE.x - 10, gx:HAND.x, gy:HAND.y},
    {t:"beugehebel", cx:KNIE.x, cy:KNIE.y, r:4, hoch:9.5}],
  stand:"gestuetzt", last:0,
  keys:KEYS, linear:true,
  takt:[2400, 500, 2600, 700],                       /* Beugen langsam (Q1.5), kurz anhalten (Q1.8), Senken in zwei bis drei Sekunden (Q5.M.2), unten */
  phasen:{ruhe:[{bis:.02, k:"start"}, {bis:.98, k:"mitte"}, {bis:1.01, k:"ende"}], lauf:["auf", "halten", "ab", "start"], knoepfe:[{u:0, k:"start"}, {u:.5, k:"mitte"}, {u:1, k:"ende"}]},
  steigt:"auf",
  muskeln:["beinbeuger"],
  werte:["knie"],
  legende:["muskeln", "ruecken"],
  fuehrung:{ruecken:true, blick:false},
  punkte:[
    {ort:{j:"K", von:[-2, 7], nach:[-24, 32], ziel:"K"}},
    {ort:{j:"A", von:[11, -3], nach:[-26, -14], ziel:"A"}}      /* BB-4: Spitze an der Wade zwischen Knöchel und Polster (nicht am Schuh); der Abstand zum Polsterrand liegt in allen Phasen unter 10,5 und mindestens 2 vom Schuhumriss */,
    {ort:{j:"H", von:[0, -8], nach:[0, -36], ziel:"H"}},
    {ort:{j:"sp4", rueck:[11, 34], ziel:"sp4"}},
    {ort:{j:"G", von:[5, 5], nach:[12, 28], ziel:"G"}}
  ],
  ablauf:[{a:false}, {a:true}, {a:false}, {a:false}],
  tiefe:true, tiefeTitel:true, einstellung:true,
  fehler:[
    {pose:F1, mark:{ring:{j:"H", r:15}}, gelenk:"Hy", ref:1},
    {pose:pz(50), mark:{ring:{j:"K", r:14}}, gelenk:"k", ref:0},
    {pose:pz(10, 10), mark:{ring:{j:"A", dy:-6, r:18}}, gelenk:"Kx", ref:0},
    {pose:F4, mark:{ring:{j:"HD", r:14}}, gelenk:"n", ref:1}
  ],
  abbruch:{n:4, note:false},
  belege:{"punkt.1":[0, 2, 4], "punkt.2":[0, 1, 2, 3, 4], "punkt.3":[1, 2, 4], "punkt.4":[0, 2], "punkt.5":[0, 2, 4],
    "ablauf.1":[0, 1, 4], "ablauf.2":[0, 1, 2, 3, 4], "ablauf.3":[0, 3], "ablauf.4":[0, 1, 2, 3, 4],
    "tiefe":[0, 1, 2, 3, 4], "einst":[0, 1, 2, 4], "fehler.1":[1, 2, 4], "fehler.2":[1], "fehler.3":[0], "fehler.4":[2],
    "abbruch.1":"regel", "abbruch.2":"regel", "abbruch.3":"regel", "abbruch.4":"regel"},
  quellen:[
    {url:"https://www.acefitness.org/resources/everyone/exercise-library/153/lying-hamstrings-curl/", org:true},
    {url:"https://www.nasm.org/resource-center/exercise-library/lying-leg-curl", org:true},
    {url:"https://www.mayoclinic.org/healthy-lifestyle/fitness/multimedia/lying-hamstring-curl/vid-20084689", org:true},
    {url:"https://www.issaonline.com/blogs/training-tips/5-leg-curl-variations-for-a-stronger-lower-body", org:true},
    {url:"https://nfpt.com/how-to-do-lying-leg-curls/", org:true}
  ],
  hinweis:"geraet",
  abweichung:true, bildnote:true, rechnung:false,
  abgenommen:true, abnahme:"Opus, Abnahme 596f45e, 22.11.2026 (docs/TESTREPORT.md)"
});
})();
