/* ===================================================================
   BL.exvis2 – Paket X6a (docs/PLAN-EXVIS-2.md, „Bauplan X6a: Beinstrecker“): Beinstrecker an der sitzenden Maschine,
   nach NFPT („How To Do Leg Extensions“), Mayo Clinic („Video: Knee extension with weight machine“) und ISSA (Blog „Top Exercises for Stronger Legs …“, Abschnitt „5C Leg Extension“).
   Lädt nach data/exvis2.x5d2.js. Freigeschaltet (abgenommen:true) nach der Abnahme (Feld abnahme); Eintrag in exvis2.bestand.
   X6a-E4 (Motor): Der Motor rechnet die Figur vom Knöchel aus. Hier bleiben Knie, Hüfte, Rumpf und Hände fest, nur Unterschenkel und Fuß drehen um das Knie.
     Lösung ohne Änderung am Motor: Der Datensatz setzt je Schlüsselstellung die Pose (s, k) und die Lage des Knöchels (ox, lift) so, dass das Knie auf dem festen Punkt KNIE liegt
     (Knöchel = Knie − 42·(sin s, −cos s); Oberschenkel waagerecht: k − s = 90). Elf Schlüsselstellungen im Abstand von 8 Grad Kniebeugung, linear:true (gleichmäßig zwischen den Stellungen,
     weicher Anfang und Ende über den ganzen Weg). Die Sehne zwischen zwei Stellungen weicht höchstens 0,1 Einheiten vom Kreisbogen ab (Unit-Test: Knie, Hüfte, Schulter und Hand bewegen sich in 41 Phasen höchstens 0,5).
     Die Hände zielen auf einen festen Punkt im Bild (hand:{x,y}); der Fuß dreht mit dem Schienbein (fr = s: Zehen oben, Fußgelenk angezogen).
   Neue Bausteine (Seitenansicht, Blick nach rechts; Grundform, kein Hersteller; die Maße sind Schemawerte, kein Satz im Text hängt an ihnen):
     beinsitz   Ebene back. Sitz mit Lehne (der Baustein sitz_lehne aus exvis2.x3c.js, unverändert), Träger unter dem Drehpunkt (traeger) und der seitliche Griff unter der Hand.
                g: wie sitz_lehne, dazu hx (x der Hüfte in der richtigen Pose), cx, cy (Drehpunkt), traeger (x der Stütze).
                Sitz und Lehne folgen der Hüfte, wenn die Figur im Fehlbild „Knie nicht am Drehpunkt“ um mehr als 2 Einheiten verschoben sitzt (Verschiebung P.H.x − hx; sonst 0); der Drehpunkt bleibt am Gerät.
                Anker: wie sitz_lehne (mit der festen Lage, nicht der verschobenen), Hand erreicht den Griff.
     beinhebel  Ebene front. Hebelarm vom Drehpunkt (cx, cy) zum runden Polster (Kreis, Achse quer zur Bildebene), das vorn am Schienbein liegt, hoch Einheiten über dem Knöchel; Drehpunkt als Kappe.
                g: cx, cy, r (Radius des Polsters), hoch (Abstand der Polstermitte vom Knöchel entlang des Schienbeins), dx, dy (Verschiebung des Drehpunkts), dn (Polster quer zum Schienbein), alle drei nur für Mutationstests.
                Anker (richtige Pose): Knie am Drehpunkt (unter 1,5), Polster am Schienbein (Abstand zur Vorderseite unter 1), Polster 4 bis 9 Einheiten über dem Knöchel. Im Fehlbild entfällt der erste.
   Belege je Aussage mit Fundstelle: docs/design-2.0/BELEGE-EXVIS2.md, Abschnitt „Paket X6a: Beinstrecker“. Texte: i18n/parts/exvis2.*.json (Schlüssel exvis2.legext.*)
   =================================================================== */
(function(){
"use strict";
var X = window.BL && window.BL.exvis2; if(!X || !X.registerData) return;
var XM = X.model, U = X.util, f1 = U.f1;
var R = Math.PI/180;

/* ---------- Festpunkte (Schemawerte) ---------- */
var KNIE = {x:160, y:156};                            /* Knieachse, in allen richtigen Phasen */
var HUEFTE = {x:KNIE.x - XM.LEN.thigh, y:KNIE.y};     /* Oberschenkel waagerecht */
var SHIN_HALF = 5.25;                                 /* halbe Breite des Schienbeins (Strichstärke 10,5) */
var HAND = {x:125, y:167};                            /* Hand am Griff neben dem Gesäß */

/* Lage des Schienbeins um das Knie: s Grad (0 = senkrecht nach unten, negativ = nach vorn oben). Liefert u (Richtung Knie nach Knöchel) und n (Vorderseite des Schienbeins) */
function shinDir(s){ return {u:{x:-Math.sin(s*R), y:Math.cos(s*R)}, n:{x:Math.cos(s*R), y:Math.sin(s*R)}}; }
function legGeo(P, g){
  var pv = {x:g.cx + (g.dx || 0), y:g.cy + (g.dy || 0)}, K = P.K, A = P.A, L = XM.dist(K, A) || 1, u = {x:(A.x - K.x)/L, y:(A.y - K.y)/L}, n = {x:u.y, y:-u.x};   /* n: Vorderseite (zur Zehenseite) */
  var t = L - g.hoch, C0 = {x:K.x + u.x*t, y:K.y + u.y*t}, off = SHIN_HALF + g.r + (g.dn || 0), C = {x:C0.x + n.x*off, y:C0.y + n.y*off};
  var rel = {x:C.x - K.x, y:C.y - K.y}, quer = rel.x*n.x + rel.y*n.y, laengs = rel.x*u.x + rel.y*u.y;
  return {pv:pv, C:C, r:g.r, u:u, n:n, kniePivot:XM.dist(K, pv), randAbstand:quer - SHIN_HALF - g.r, ueberKnoechel:L - laengs, hebel:XM.dist(pv, C)};
}
function poly4(a, b, c, d, cls){ return '<path class="' + cls + '" stroke-linejoin="round" d="M' + [a, b, c, d].map(U.pp).join("L") + 'Z"/>'; }

X.registerGear("beinsitz", {
  layer:"back",
  svg:function(P, g){
    var dx = P.H.x - g.hx, sh = Math.abs(dx) > 2 ? dx : 0, g2 = {}, k, s = "", G = P.G;
    for(k in g) g2[k] = g[k];
    g2.x1 = g.x1 + sh;
    s += X.gears.sitz_lehne.svg(P, g2);
    s += '<rect class="x2-benchl" x="' + f1(g.traeger - 2.5) + '" y="' + f1(XM.FLOOR - g.h) + '" width="5" height="' + f1(g.h) + '"/>';                   /* Träger unter dem Drehpunkt */
    s += '<rect class="x2-bench" x="' + f1(G.x - 7) + '" y="' + f1(G.y - 1.8) + '" width="17" height="3.6" rx="1.8"/>';                                 /* Griff seitlich am Sitz, unter der Hand */
    return s;
  },
  anchors:function(P, g, o){
    return X.gears.sitz_lehne.anchors(P, g, o).concat([{n:"Hand erreicht den Griff", d:P.clamp.arm}]);
  }
});
X.registerGear("beinhebel", {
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
    r.push({n:"Polster am Schienbein (Abstand zur Vorderseite)", d:Math.abs(q.randAbstand)});
    r.push({n:"Polster 4 bis 9 Einheiten über dem Knöchel", d:Math.max(0, 4 - q.ueberKnoechel, q.ueberKnoechel - 9)});
    return r;
  },
  geo:legGeo
});

/* ---------- Beinstrecker ---------- */
/* Pose bei Kniebeugung kfl: Schienbein s = kfl − 90 (Oberschenkel waagerecht, k − s = 90), Knöchel so gelegt, dass das Knie auf KNIE liegt; ox verschiebt die ganze Figur (Fehlbild) */
function pz(kfl, ox){
  var s = kfl - 90, Ax = KNIE.x - XM.LEN.shin*Math.sin(s*R) + (ox || 0), Ay = KNIE.y + XM.LEN.shin*Math.cos(s*R);
  return {s:s, k:kfl, th:0, r:0, n:0, ox:Ax - XM.AX, lift:XM.FLOOR - 7 - Ay, fr:s, hand:{x:HAND.x + (ox || 0), y:HAND.y}};
}
var KEYS = [], KI;
for(KI = 0; KI <= 10; KI++) KEYS.push({u:KI/10, p:pz(90 - 80*KI/10)});
var SEAT_TOP = KNIE.y + 8.5, PIVOT = {cx:KNIE.x, cy:KNIE.y}, PAD_R = 4.5, PAD_HOCH = 6.5;
var K = [{t:"sitz", pt:"H", r:8.5, n:"Gesäß auf dem Sitz", frei:true}, {t:"lehne", pt:"S", r:10.5, n:"Schultern an der Lehne", frei:true}, {t:"lehne", pt:"sp4", r:10.5, n:"Rücken an der Lehne", frei:true}];
var X1 = KNIE.x - 4, LEHNE_X = HUEFTE.x - 10.5;   /* vorderes Ende des Sitzes: Kniekehle an der Sitzkante; Vorderseite der Lehne 10,5 hinter der Körpermitte */

X.registerData("Beinstrecker", {
  texte:"exvis2.legext", ansicht:"seite", vb:[64, 62, 186, 154], vbErr:[64, 62, 186, 154],
  geraet:[{t:"boden", x:[66, 246], fern:"frei"},
    {t:"beinsitz", h:XM.FLOOR - SEAT_TOP, x1:X1, sitz:X1 - LEHNE_X, rueck:68, neigung:90, post:SEAT_TOP - 68 + 2, kontakt:K, hx:HUEFTE.x, cx:PIVOT.cx, cy:PIVOT.cy, traeger:PIVOT.cx - 12},
    {t:"beinhebel", cx:PIVOT.cx, cy:PIVOT.cy, r:PAD_R, hoch:PAD_HOCH}],
  stand:"gestuetzt", last:0,
  keys:KEYS, linear:true,
  takt:[2400, 1000, 2600, 700],                      /* Strecken langsam (Q2.7), oben eine Sekunde halten (Q1.M.2), Senken in zwei bis drei Sekunden (Q1.M.3), unten */
  phasen:{ruhe:[{bis:.02, k:"start"}, {bis:.98, k:"mitte"}, {bis:1.01, k:"ende"}], lauf:["auf", "halten", "ab", "start"], knoepfe:[{u:0, k:"start"}, {u:.5, k:"mitte"}, {u:1, k:"ende"}]},
  steigt:"auf",
  muskeln:["quadrizeps"],
  werte:["knie"],
  legende:["muskeln", "ruecken"],
  fuehrung:{ruecken:true, blick:false},
  punkte:[
    {ort:{j:"sp7", rueck:[11, 34], ziel:"sp7"}},
    {ort:{j:"K", von:[-5, 5], nach:[-24, 30], ziel:"K"}},
    {ort:{j:"A", von:[7, -9], nach:[34, -22], ziel:"A"}},
    {ort:{j:"A", von:[8, 4], nach:[34, 6], ziel:"A"}},
    {ort:{j:"K", von:[0, -7], nach:[-6, -34], ziel:"K"}}
  ],
  ablauf:[{a:false}, {a:false}, {a:false}, {a:false}],
  tiefe:true, tiefeTitel:true, einstellung:true,
  fehler:[
    {pose:pz(0), mark:{ring:{j:"K", r:14}}, gelenk:"k", ref:1},
    {pose:pz(45), mark:{ring:{j:"K", r:14}}, gelenk:"k", ref:0},
    {pose:pz(90, -10), mark:{ring:{j:"K", dx:5, r:16}}, gelenk:"Kx", ref:0}
  ],
  abbruch:{n:4, note:false},
  belege:{"punkt.1":[0], "punkt.2":[0, 2], "punkt.3":[0, 1], "punkt.4":[0], "punkt.5":[1],
    "ablauf.1":[0, 1], "ablauf.2":[0, 1], "ablauf.3":[0], "ablauf.4":[0, 1],
    "tiefe":[0, 1, 2], "einst":[0, 1, 2], "fehler.1":[1], "fehler.2":[0, 1], "fehler.3":[0],
    "abbruch.1":"regel", "abbruch.2":"regel", "abbruch.3":"regel", "abbruch.4":"regel"},
  quellen:[
    {url:"https://nfpt.com/how-to-do-leg-extensions/", org:true},
    {url:"https://www.mayoclinic.org/healthy-lifestyle/fitness/multimedia/knee-extension/vid-20084686", org:true},
    {url:"https://issaonline.com/blog/post/top-exercises-for-stronger-legs", org:true}
  ],
  hinweis:"geraet", hinweisAlt:true,
  abweichung:true, bildnote:true, rechnung:false,
  abgenommen:true, abnahme:"Opus, Abnahme a4f0fd5, 19.11.2026 (docs/TESTREPORT.md)"
});
})();
