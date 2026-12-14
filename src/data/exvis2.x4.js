/* ===================================================================
   BL.exvis2 – Paket X4a (docs/PLAN-EXVIS-2.md, „Bauplan X4a: Latzug“): Pulldown breit, mit dem Namen „Pulldown mittel“ als Alias (X4-E2, X4a-E12: „Pulldown eng“ ohne Alias, alte Darstellung).
   Lädt nach data/exvis2.x3c.js. Freigegeben (abgenommen:true, Abnahme siehe Feld abnahme); „Pulldown eng“ hat weder Datensatz noch Alias und bleibt bei der alten Darstellung. Die alte Darstellung (data/exvis.js) bleibt unverändert.
   Neue Bausteine (Seitenansicht, Figur blickt nach rechts, sitzt):
     sitz_polster  Sitzfläche auf einem Gestell, Oberschenkelpolster quer über den Oberschenkeln nahe am Knie (Schemawert), Stütze nach vorn zu einem Pfosten.
                   g: h Höhe der Sitzoberkante über dem Boden, x1 vorderes Ende des Sitzes, sitz Länge, padx x-Mitte des Polsters, pady y der Polsterunterseite,
                   padw Breite, post x des vorderen Pfostens. Anker: Gesäß auf dem Sitz (Kontakt wie bank_schraeg, frei:true im Fehlbild nicht geprüft);
                   Oberschenkel unter dem Polster (Oberseite des Oberschenkels an der Stelle padx gleich pady, unter 1,5); Füße flach am Boden rechnet der Baustein boden.
     zug_oben      Feste Rolle (px, py) über und leicht vor dem Kopf an einem Gestell (post x des Pfostens, top y des Querholms), Seil von der Rolle zur Stange,
                   Stange als Kreis in der Hand (Achse quer zur Bildebene). Anker: Hand erreicht die Stange; das Seil zeigt von der Stange zur Rolle nach oben
                   (Stange mindestens 10 Einheiten unter der Rollenachse, Seil höchstens 35 Grad aus der Senkrechten).
   Schemawerte (Grundform, kein Hersteller, kein Satz im Text hängt an ihnen): Lage von Polster, Pfosten und Rolle; Neigung des Oberkörpers (LEHN, 12 Grad zur Senkrechten, Fehlbild 40 Grad);
   Stange am Ende 15,5 Einheiten vor und 6 Einheiten unter dem Schultergelenk im Rumpfsystem (Berührung der Schlüsselbeine, X4a-E4); Start: Arme gestreckt, 15 Grad aus der Senkrechten nach vorn (Stange am Gesicht vorbei, NFPT).
   Belege je Aussage mit Fundstelle: docs/design-2.0/BELEGE-EXVIS2.md, Abschnitt „Paket X4a: Latzug“. Texte: i18n/parts/exvis2.*.json (Schlüssel exvis2.pd.*)
   =================================================================== */
(function(){
"use strict";
var X = window.BL && window.BL.exvis2; if(!X || !X.registerData) return;
var XM = X.model, U = X.util, f1 = U.f1, ln = U.ln;
var R = Math.PI/180;

/* ---------- Live-Wert ---------- */
X.registerValue("stangenweg", {f:function(P, P0){ return Math.round(Math.max(0, P.G.y - P0.G.y)*XM.CM) + " cm"; }});   /* Weg der Stange nach unten gegenüber dem Start (Schema) */

/* ---------- Gerätebausteine ---------- */
X.registerGear("sitz_polster", {
  layer:"back",
  svg:function(P, g){
    var top = XM.FLOOR - g.h, xs0 = g.x1 - g.sitz, pw = g.padw || 16, s = "", th = 9;
    s += '<rect class="x2-benchl" x="' + f1(g.xb) + '" y="' + f1(XM.FLOOR - 3.5) + '" width="' + f1(g.post + 3 - g.xb) + '" height="3.5" rx="1.5"/>';
    s += '<rect class="x2-benchl" x="' + f1((xs0 + g.x1)/2 - 2.5) + '" y="' + f1(top + 8) + '" width="5" height="' + f1(XM.FLOOR - top - 8) + '"/>';
    s += '<rect class="x2-bench" x="' + f1(xs0) + '" y="' + f1(top) + '" width="' + f1(g.x1 - xs0) + '" height="8" rx="3"/>';
    s += '<rect class="x2-benchl" x="' + f1(g.padx - 2.5) + '" y="' + f1(g.pady - th - 9) + '" width="5" height="9.5"/>';
    s += '<rect class="x2-benchl" x="' + f1(g.padx - 2.5) + '" y="' + f1(g.pady - th - 11.5) + '" width="' + f1(g.post - g.padx + 5) + '" height="5" rx="1.5"/>';
    s += '<rect class="x2-benchl" x="' + f1(g.post - 2.5) + '" y="' + f1(g.pady - th - 11.5) + '" width="5" height="' + f1(XM.FLOOR - (g.pady - th - 11.5)) + '"/>';
    s += '<rect class="x2-bench" x="' + f1(g.padx - pw/2) + '" y="' + f1(g.pady - th) + '" width="' + f1(pw) + '" height="' + th + '" rx="3"/>';
    return s;
  },
  anchors:function(P, g, o){
    var top = XM.FLOOR - g.h, xs0 = g.x1 - g.sitz, r = [], out;
    (g.kontakt || []).forEach(function(c){
      if(o && o.frei && c.frei) return;
      var q = U.jointPt(P, c.pt); out = Math.max(0, xs0 - q.x, q.x - g.x1);
      r.push({n:c.n || "Gesäß auf dem Sitz", d:Math.abs(q.y + c.r - top) + out});
    });
    var t = (g.padx - P.H.x)/(P.K.x - P.H.x), yl = P.H.y + (P.K.y - P.H.y)*t, outT = Math.max(0, g.padx - P.K.x, P.H.x - g.padx);
    r.push({n:"Oberschenkel unter dem Polster", d:Math.abs((yl - 7.5) - g.pady) + outT});
    return r;
  }
});
X.registerGear("zug_oben", {
  layer:"back",
  svg:function(P, g){
    var G = P.G, s = "", rr = g.r || 5.5;
    s += '<rect class="x2-benchl" x="' + f1(g.post - 2.5) + '" y="' + f1(g.top - 2.5) + '" width="5" height="' + f1(XM.FLOOR - g.top + 2.5) + '"/>';
    s += '<rect class="x2-benchl" x="' + f1(g.post - 14) + '" y="' + f1(XM.FLOOR - 3.5) + '" width="28" height="3.5" rx="1.5"/>';
    s += '<rect class="x2-benchl" x="' + f1(g.post - 2.5) + '" y="' + f1(g.top - 2.5) + '" width="' + f1(g.px - g.post + 7) + '" height="5" rx="1.5"/>';
    s += '<rect class="x2-benchl" x="' + f1(g.px - 2) + '" y="' + f1(g.top) + '" width="4" height="' + f1(g.py - g.top) + '"/>';
    s += '<path class="x2-lead" style="stroke-width:1.8" d="M' + f1(g.px) + ' ' + f1(g.py) + 'L' + f1(G.x) + ' ' + f1(G.y) + '"/>';
    s += '<circle class="x2-bench" cx="' + f1(g.px) + '" cy="' + f1(g.py) + '" r="' + rr + '"/><circle class="x2-dbh" cx="' + f1(g.px) + '" cy="' + f1(g.py) + '" r="1.6"/>';
    s += '<circle class="x2-bench" cx="' + f1(G.x) + '" cy="' + f1(G.y) + '" r="3.4"/>';
    return s;
  },
  anchors:function(P, g){
    var G = P.G, dx = g.px - G.x, dy = G.y - g.py, ang = Math.atan2(Math.abs(dx), Math.max(1e-6, dy))/R;
    return [{n:"Hand erreicht die Stange", d:P.clamp.arm},
      {n:"Stange unter der Rolle (mindestens 10 Einheiten)", d:Math.max(0, 10 - dy)},
      {n:"Seil zeigt von der Stange nach oben zur Rolle (höchstens 35 Grad aus der Senkrechten)", d:ang > 35 ? 99 : 0}];
  }
});

/* ---------- Pulldown breit ---------- */
var OX = 40, LEHN = -12, ARM = 61.9, START_W = 15, END_FWD = 15.5, END_DOWN = 6;
function body(th, r, n){ return {ox:OX, s:0, k:90, th:th, r:r, n:n}; }
function SP(th, r){ return XM.pose(body(th, r || 0, 0)); }
function endHand(th, r){ var Pp = SP(th, r), a = (th + (r || 0))*R, S = Pp.S; return {x:S.x + Math.cos(a)*END_FWD - Math.sin(a)*END_DOWN, y:S.y + Math.sin(a)*END_FWD + Math.cos(a)*END_DOWN}; }
/* Richtige Pose: Arm über Winkel (a Oberarm, e Ellbogen, uk Projektion des Oberarms: der Ellbogen steht bei breitem Griff seitlich, die Seitenansicht verkürzt den waagerechten Anteil).
   Die Werte kommen aus einer Suche, die die Stange auf einer Senkrechten von (Start) bis (Ende) führt (Test hält sie fest). */
function arm(a, e, uk){ var p = body(LEHN, 0, 0); p.a = a; p.e = e; p.uk = uk; return p; }
function en(th, r, n){ var p = body(th, r || 0, n || 0); p.hand = endHand(th, r || 0); return p; }
var P0 = XM.pose(body(LEHN, 0, 0)), H0 = P0.H, K0 = P0.K;
var GEO = {post:K0.x + 30, padx:K0.x - 9, pady:K0.y - 7.5, padw:16, xb:H0.x - 60};
var K = [{t:"sitz", pt:"H", r:8.5, n:"Gesäß auf dem Sitz", frei:true}];

X.registerData("Pulldown breit", {
  texte:"exvis2.pd", ansicht:"seite", vb:[66, 4, 172, 212], vbErr:[66, 4, 172, 212],
  geraet:[{t:"boden", x:[70, 232]},
    {t:"sitz_polster", h:40.5, x1:H0.x + 14, sitz:40, padx:GEO.padx, pady:GEO.pady, padw:GEO.padw, post:GEO.post, xb:GEO.xb, kontakt:K},
    {t:"zug_oben", post:H0.x - 62, top:12, px:H0.x + 16, py:24, r:5.5}],
  stand:"gestuetzt",
  linear:true,   /* Motor-Zusatz: zwischen den Schlüsselstellungen gleichmäßig */
  keys:[
    {u:0, p:arm(165, 0, 1)},      /* Arme gestreckt, 15 Grad aus der Senkrechten nach vorn */
    {u:.25, p:arm(116.5, 75, .8)},
    {u:.5, p:arm(86.5, 103.5, .7)},
    {u:.75, p:arm(54.5, 123.5, .6)},
    {u:1, p:arm(7.5, 147.5, .8)}   /* Stange 15,5 vor und 6 unter dem Schultergelenk (Rumpfsystem), Ellbogen unter der Schulter */
  ],
  takt:[2400, 700, 2400, 700],
  phasen:{ruhe:[{bis:.02, k:"start"}, {bis:.98, k:"mitte"}, {bis:1.01, k:"ende"}], lauf:["auf", "halten", "ab", "oben"], knoepfe:[{u:0, k:"start"}, {u:.5, k:"mitte"}, {u:1, k:"ende"}]},
  steigt:"auf",
  muskeln:["oberer_ruecken"],
  werte:["ellbogen", "stangenweg"],
  legende:["muskeln", "ruecken", "weg.stange"],
  fuehrung:{ruecken:true, blick:true, weg:"G"},
  punkte:[
    {ort:{j:"sp3", rueck:[11, 30], ziel:"sp3"}},
    {ort:{j:"S", von:[-4, -4], nach:[-24, -26], ziel:"S"}},
    {ort:{j:"E", von:[6, -2], nach:[25, -12], ziel:"E"}},
    {ort:{j:"HD", kopf:[11, 30], ziel:"HD"}},
    {ort:{j:"G", von:[6, -2], nach:[30, -8], ziel:"G"}}
  ],
  ablauf:[{a:false}, {a:false}, {a:true}, {a:false}],
  tiefe:true, einstellung:true,
  fehler:[
    {pose:en(-40), mark:{ring:{j:"sp3", r:17}}, gelenk:"th", ref:1},
    /* Fehlbild Hohlkreuz entfallen (X4a-E12, PD-6): das Modell zeigt den Bogen im unteren Rücken nicht ehrlich; das Hohlkreuz steht in punkt.1, ablauf.2 und abbruch.3 */
    {pose:en(LEHN, 0, 30), mark:{ring:{j:"HD", r:15}}, gelenk:"n", ref:1}
  ],
  abbruch:{n:4, note:false},
  belege:{"punkt.1":[0, 1, 2, 3], "punkt.2":[0, 2], "punkt.3":[0, 1, 2], "punkt.4":[0, 2], "punkt.5":[0, 1, 2, 3],
    "ablauf.1":[0, 1, 2], "ablauf.2":[0, 1, 2], "ablauf.3":[0], "ablauf.4":[0, 1, 2],
    "tiefe":[0, 1, 3], "einst":[0, 1, 2], "fehler.1":[0, 1, 2], "fehler.2":[0, 2],
    "abbruch.1":"regel", "abbruch.2":"regel", "abbruch.3":"regel", "abbruch.4":"regel"},
  quellen:[
    {url:"https://www.acefitness.org/resources/everyone/exercise-library/158/seated-lat-pulldown/", org:true},
    {url:"https://nfpt.com/proper-form-for-a-lat-pulldown/", org:true},
    {url:"https://www.nasm.org/resource-center/blog/training/the-biomechanics-of-the-lat-pulldown-muscles-grip-and-form", org:true},
    {url:"https://www.issaonline.com/blog/post/lat-pulldown-exercise-guide-benefits-variations-mistakes", org:true}
  ],
  hinweis:"geraet",
  abweichung:true, bildnote:true, rechnung:false,
  abgenommen:true, abnahme:"Opus, Nachprüfung X4a vom 15.11.2026 (docs/TESTREPORT.md, Abschnitt „Nachprüfung X4a: Latzug“)"
});
X.registerAlias({"Pulldown mittel":"Pulldown breit"});
})();
