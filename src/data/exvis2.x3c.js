/* ===================================================================
   BL.exvis2 – Paket X3c-1 (docs/PLAN-EXVIS-2.md, „Bauplan X3c“): Brustmaschine eng. (Dip-Maschine: ungebaut, siehe FORTSCHRITT-EXVIS2.md)
   Brustmaschine eng: freigeschaltet (abgenommen:true) vor der Nachprüfung (X3c-E17); fällt sie durch, wird der Freischaltungs-Commit zurückgenommen.
   Lädt nach data/exvis2.x3b.js. Neue Bausteine (Seitenansicht, Figur blickt nach rechts):
     sitz_lehne  Sitzfläche und Rückenpolster auf einem Gestell. g: h Höhe der Sitzoberkante über dem Boden, x1 vorderes Ende des Sitzes, sitz Länge des Sitzes,
                 rueck Länge des Polsters, neigung Grad des Polsters gegen die Waagerechte (Schemawert, 90 = senkrecht), post Höhe (y) des Gestells hinter dem Polster,
                 kontakt wie bei bank_schraeg (Gesäß auf dem Sitz, Schultern und Rücken am Polster; frei:true = im Fehlbild nicht geprüft). Die Anker rechnet bank_schraeg.
     hebel       Fester Drehpunkt (cx, cy), Hebelarm der Länge r bis zum Griff, Griff als Kreis (Achse quer zur Bildebene). Der Griff läuft auf dem Kreisbogen um den Drehpunkt;
                 traeger: x des Gestells, von dem der Querholm zum Drehpunkt führt. Anker: Hand erreicht den Griff; Abstand Drehpunkt–Griff gleich r;
                 Drehpunkt und Länge der Pose (P.hc, Motor-Zusatz hand:{cx,cy,r,w}) stimmen mit dem Baustein überein (je unter 1,5 Einheiten).
   Die Lage des Drehpunkts, die Neigung des Polsters und die Länge des Hebels sind Schemawerte (Grundform, kein Hersteller); kein Satz im Text hängt an ihnen.
   Belege je Aussage mit Fundstelle: docs/design-2.0/BELEGE-EXVIS2.md. Texte: i18n/parts/exvis2.*.json (Schlüssel exvis2.chestm.*)
   =================================================================== */
(function(){
"use strict";
var X = window.BL && window.BL.exvis2; if(!X || !X.registerData) return;
var XM = X.model, U = X.util, f1 = U.f1;
var R = Math.PI/180;

/* ---------- Live-Werte ---------- */
X.registerValue("griffweg", {f:function(P, P0){ return Math.round(XM.dist(P.G, P0.G)*XM.CM) + " cm"; }});   /* Weg des Griffs gegenüber dem Start (Schema) */

/* ---------- Gerätebausteine ---------- */
function benchGeo(g){
  var b = (g.neigung == null ? 90 : g.neigung)*R, top = XM.FLOOR - g.h, xs0 = g.x1 - (g.sitz || 40), u = {x:-Math.cos(b), y:-Math.sin(b)}, n = {x:Math.sin(b), y:-Math.cos(b)};
  return {top:top, xs0:xs0, u:u, n:n, L:g.rueck || 76, Pv:{x:xs0, y:top}, d:g.dick || 8};
}
function poly(pts, cls){ return '<path class="' + cls + '" stroke-linejoin="round" d="M' + pts.map(U.pp).join("L") + 'Z"/>'; }
X.registerGear("sitz_lehne", {
  layer:"back",
  svg:function(P, g){
    var B = benchGeo(g), d = B.d, s = "", a = B.Pv, b = {x:a.x + B.u.x*B.L, y:a.y + B.u.y*B.L}, c = {x:b.x - B.n.x*d, y:b.y - B.n.y*d}, e = {x:a.x - B.n.x*d, y:a.y - B.n.y*d};
    var px = B.xs0 - d - 3.5;   /* Gestell hinter dem Polster */
    if(g.post != null) s += '<rect class="x2-benchl" x="' + f1(px - 2.5) + '" y="' + f1(g.post - 2.5) + '" width="5" height="' + f1(XM.FLOOR - g.post + 2.5) + '"/>';
    s += '<rect class="x2-benchl" x="' + f1(px - 14) + '" y="' + f1(XM.FLOOR - 3.5) + '" width="' + f1(g.x1 - px + 14 - 6) + '" height="3.5" rx="1.5"/>';
    s += '<rect class="x2-benchl" x="' + f1((B.xs0 + g.x1)/2 - 2.5) + '" y="' + f1(B.top + d) + '" width="5" height="' + f1(XM.FLOOR - B.top - d) + '"/>';
    s += '<rect class="x2-bench" x="' + f1(B.xs0) + '" y="' + f1(B.top) + '" width="' + f1(g.x1 - B.xs0) + '" height="' + d + '" rx="3"/>';
    s += poly([a, b, c, e], "x2-bench");
    return s;
  },
  anchors:function(P, g, o){ return X.gears.bank_schraeg.anchors(P, g, o); }
});
X.registerGear("hebel", {
  layer:"back",
  svg:function(P, g){
    var G = P.G, pv = {x:g.cx, y:g.cy}, dx = G.x - pv.x, dy = G.y - pv.y, L = Math.sqrt(dx*dx + dy*dy) || 1, nx = -dy/L*2.3, ny = dx/L*2.3, s = "";
    if(g.traeger != null) s += '<rect class="x2-benchl" x="' + f1(g.traeger - 2.5) + '" y="' + f1(g.cy - 2.5) + '" width="' + f1(g.cx - g.traeger + 2.5) + '" height="5" rx="1.5"/>';
    s += poly([{x:pv.x + nx, y:pv.y + ny}, {x:G.x + nx, y:G.y + ny}, {x:G.x - nx, y:G.y - ny}, {x:pv.x - nx, y:pv.y - ny}], "x2-bench");
    s += '<circle class="x2-bench" cx="' + f1(pv.x) + '" cy="' + f1(pv.y) + '" r="4.6"/><circle class="x2-dbh" cx="' + f1(pv.x) + '" cy="' + f1(pv.y) + '" r="1.5"/>';
    s += '<circle class="x2-bench" cx="' + f1(G.x) + '" cy="' + f1(G.y) + '" r="5.6"/>';
    return s;
  },
  anchors:function(P, g){
    var r = [{n:"Hand erreicht den Griff", d:P.clamp.arm}];
    if(!P.hc) r.push({n:"Hand-Ziel in Kreisform fehlt", d:99});
    else {
      r.push({n:"Drehpunkt und Länge der Pose stimmen mit dem Hebel überein", d:XM.dist({x:P.hc.cx, y:P.hc.cy}, {x:g.cx, y:g.cy}) + Math.abs(P.hc.r - g.r)});
      r.push({n:"Griff auf dem Bogen (Abstand Drehpunkt–Griff gleich Hebellänge)", d:Math.abs(XM.dist(P.G, {x:g.cx, y:g.cy}) - g.r)});
    }
    return r;
  }
});

/* ---------- Brustmaschine eng ---------- */
var OX = 50, SX = XM.pose({ox:OX, s:0, k:90, th:0, r:0, n:0}).S, SY = SX.y;
var H_Y = 12.6, G0 = 14, G1 = 60;                   /* Griff 12,6 (Enden) bis 15,2 (Mitte des Bogens) Einheiten unter der Schulter (Brustmitte, etwa Brustwarzen); Weg 14 bis 60 Einheiten vor der Schulter: Start auf Höhe der Brustvorderseite (X3c-E16; 14 statt 12 mit X3c2-E9) */
var HC_D = 100, HC_HALF = (G1 - G0)/2;               /* Drehpunkt 100 Einheiten über den Enden des Wegs, mittig über dem Weg (Schemawert); flacher Bogen */
var HC = {cx:SX.x + (G0 + G1)/2, cy:SY + H_Y - HC_D, r:Math.sqrt(HC_HALF*HC_HALF + HC_D*HC_D)}, HW = Math.atan(HC_HALF/HC_D)/R;
function hand(w){ return {cx:HC.cx, cy:HC.cy, r:HC.r, w:w}; }
function sit(w, extra){ var p = {ox:OX, s:0, k:90, th:0, r:0, n:0, hand:hand(w)}; for(var k in extra) p[k] = extra[k]; return p; }
var PAD_X = SX.x - 10.5;                              /* Polsterfläche: Körpermitte 10,5 Einheiten davor */
var K = [{t:"sitz", pt:"H", r:8.5, n:"Gesäß auf dem Sitz", frei:true}, {t:"lehne", pt:"S", r:10.5, n:"Schultern am Polster", frei:true}, {t:"lehne", pt:"sp4", r:10.5, n:"Rücken am Polster", frei:true}];

X.registerData("Brustmaschine eng", {
  texte:"exvis2.chestm", ansicht:"seite", vb:[84, 12, 160, 204], vbErr:[84, 12, 160, 204],
  geraet:[{t:"boden", x:[88, 230]}, {t:"sitz_lehne", h:40.5, x1:PAD_X + 44, sitz:44, rueck:76, neigung:90, post:HC.cy, kontakt:K},
    {t:"hebel", cx:HC.cx, cy:HC.cy, r:HC.r, traeger:PAD_X - 11.5}],
  stand:"gestuetzt",
  keys:[
    {u:0, p:sit(-HW)},
    {u:1, p:sit(HW)}
  ],
  takt:[2400, 500, 2400, 700],
  phasen:{ruhe:[{bis:.02, k:"start"}, {bis:.98, k:"mitte"}, {bis:1.01, k:"ende"}], lauf:["auf", "halten", "ab", "oben"], knoepfe:[{u:0, k:"start"}, {u:.5, k:"mitte"}, {u:1, k:"ende"}]},
  steigt:"auf",
  muskeln:["brust", "trizeps"],
  werte:["ellbogen", "griffweg"],
  legende:["muskeln", "ruecken", "weg.griff"],
  fuehrung:{ruecken:true, blick:false, weg:"G"},
  punkte:[
    {ort:{j:"sp7", rueck:[11, 38], ziel:"sp7"}},   /* Rückenmitte in Höhe der Schulterblätter: am Start liegt der Oberarm hinter dem Rücken, tiefer (sp4) endete die Spitze auf dem Arm (X3c2-E9) */
    {ort:{j:"G", von:[4, -4], nach:[20, -34], ziel:"G"}},
    {ort:{j:"S", von:[-4, -6], nach:[-16, -36], ziel:"S"}},
    {ort:{j:"A", von:[10, -4], nach:[34, -24], ziel:"A"}}
  ],
  ablauf:[{a:false}, {a:false}, {a:true}, {a:false}],
  tiefe:true, einstellung:true,
  fehler:[
    {pose:sit(HW, {r:24}), mark:{ring:{j:"S", r:15}}, gelenk:"r", ref:1},
    {pose:sit(HW, {th:20, r:-40, n:20}), mark:{ring:{j:"sp2", r:16}}, gelenk:"r", ref:1},
    {pose:sit(HW, {n:30}), mark:{ring:{j:"HD", r:15}}, gelenk:"n", ref:1}
  ],
  abbruch:{n:4, note:false},
  belege:{"punkt.1":[0, 1, 2], "punkt.2":[0, 1, 2], "punkt.3":[0, 1, 2, 3], "punkt.4":[0, 1, 2],
    "ablauf.1":[0, 1, 2], "ablauf.2":[0, 1, 2], "ablauf.3":[0, 1, 2, 3], "ablauf.4":[0, 1, 2, 3],
    "tiefe":[0, 1, 2, 3], "einst":[0, 1, 2], "fehler.1":[0, 1], "fehler.2":[0, 1], "fehler.3":[1, 3],
    "abbruch.1":"regel", "abbruch.2":"regel", "abbruch.3":[0, 1, 2, 3], "abbruch.4":"regel"},
  quellen:[
    {url:"https://www.acefitness.org/resources/everyone/exercise-library/189/seated-close-grip-chest-press/", org:true},
    {url:"https://www.acefitness.org/resources/everyone/exercise-library/188/seated-chest-press/", org:true},
    {url:"https://www.nasm.org/resource-center/exercise-library/chest-press-machine", org:true},
    {url:"https://healthlibrary.hillphysicians.com/wellness/fitness/your-exercise-routine-seated-chest-press", org:false}
  ],
  hinweis:"geraet",
  abweichung:true, bildnote:true, rechnung:false,
  abgenommen:true, abnahme:"Opus, Abnahme X3c-2 vom 15.11.2026 (docs/TESTREPORT.md, Abschnitt „Abnahme X3c-2: Brustmaschine eng (E9), Regel zu Belegen (E10), Ansicht „oben““)"
});
})();
