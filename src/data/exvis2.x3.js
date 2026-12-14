/* ===================================================================
   BL.exvis2 – Paket X3a (docs/PLAN-EXVIS-2.md, „Bauplan X3“): Liegestütze, Kurzhantel Bankdrücken, Kurzhantel Schrägbankdrücken.
   Lädt nach data/exvis2.x2.js; hängt Bausteine, Hervorhebungen, Werte und Datensätze an. Der Motor (exvis2.js) bekommt nur Zusätze
   (Pose-Parameter ox, Körperlinie ab Knöchel, Feld variante, Feld vb je Datensatz).
   Gerätebausteine hier: stuetz (Stütz auf Händen und Zehen), bank_schraeg (Bank mit Neigung; die flache Bank ist der Baustein bank aus X2).
   Belege je Aussage mit Fundstelle: docs/design-2.0/BELEGE-EXVIS2.md. Texte: i18n/parts/exvis2.*.json (Schlüssel exvis2.<kürzel>.*)
   =================================================================== */
(function(){
"use strict";
var X = window.BL && window.BL.exvis2; if(!X || !X.registerData) return;
var XM = X.model, U = X.util, f1 = U.f1, ln = U.ln, along = U.along;
var R = Math.PI/180;

/* ---------- Hervorhebungen ---------- */
/* Brust: Band an der Vorderseite des oberen Rumpfs (nahe Seite). Vorderseite = (cos a, sin a) zur Rumpfrichtung a */
X.registerMuscle("brust", function(P){
  var a = P.th + P.r*.8, fn = {x:Math.cos(a*R), y:Math.sin(a*R)}, s = P.sp;
  return '<path class="x2-mus" d="' + ln([XM.off(s[5], fn.x*5.6, fn.y*5.6), XM.off(s[6], fn.x*6.2, fn.y*6.2), XM.off(s[7], fn.x*6.4, fn.y*6.4)]) + '" stroke-width="5.2"/>';
});
/* Trizeps: Band an der Streckseite des Oberarms (Seite, auf die sich der Unterarm beim Beugen nicht zubewegt) */
X.registerMuscle("trizeps", function(P){
  var ux = P.E.x - P.S.x, uy = P.E.y - P.S.y, wx = P.W.x - P.E.x, wy = P.W.y - P.E.y, c = ux*wy - uy*wx, sg = c >= 0 ? 1 : -1, L = Math.sqrt(ux*ux + uy*uy) || 1;
  var nx = uy/L*sg, ny = -ux/L*sg;
  return '<path class="x2-mus" d="' + ln([XM.off(along(P.S, P.E, .22), nx*4.6, ny*4.6), XM.off(along(P.S, P.E, .8), nx*4.6, ny*4.6)]) + '" stroke-width="4"/>';
});

X.muscles.trizeps.front = true;

/* ---------- Live-Werte ---------- */
X.registerValue("brusthoehe", {f:function(P){ return Math.round((XM.FLOOR - (P.S.y + 10.5))*XM.CM) + " cm"; }});   /* Abstand Unterseite Rumpf (Schulterhöhe) zum Boden, Schema */
X.registerValue("hantelweg", {f:function(P, P0){ return Math.round(Math.max(0, P.G.y - P0.G.y)*XM.CM) + " cm"; }});   /* Weg der Hanteln nach unten gegenüber dem Start (Schema) */
X.registerValue("huefte_linie", {f:function(P){
  var ax = P.S.x - P.A.x, ay = P.S.y - P.A.y, L = Math.sqrt(ax*ax + ay*ay) || 1, d = ((P.H.x - P.A.x)*ay - (P.H.y - P.A.y)*ax)/L*XM.CM;
  return (Math.abs(d) < .5 ? 0 : Math.round(d)) + " cm";
}});

/* ---------- Gerätebausteine ---------- */
/* Stütz auf Händen und Zehen: flache Hand auf dem Boden unter G; Anker: Zehen am Boden, Hand am Boden */
X.registerGear("stuetz", {
  layer:"front",
  svg:function(P){
    var G = P.G, F = P.far.G;
    return '<rect class="x2-near x2-fillb x2-hand" x="' + f1(G.x - 7.5) + '" y="' + f1(XM.FLOOR - 3.2) + '" width="15" height="3.2" rx="1.6"/>';
  },
  anchors:function(P){
    return [{n:"Zehen am Boden", d:Math.abs(U.shoeLow(P.A, P.fr) - XM.FLOOR)}, {n:"Hand erreicht den Boden", d:P.clamp.arm}, {n:"Hand am Boden", d:Math.abs(P.G.y - (XM.FLOOR - 3))}];
  }
});


/* Bank mit Neigung (Seitenansicht; flache Bank = neigung 0). g: h Höhe der Sitzoberkante über dem Boden, x1 vorderes Ende des Sitzes, sitz Länge des Sitzes, rueck Länge der Lehne, neigung Grad der Lehne gegen die Waagerechte (die Lehne steigt nach links),
   kontakt: [{t:"sitz"|"lehne", pt:Punkt der Figur, r:Abstand Körpermitte-Oberfläche, frei:true = im Fehlbild nicht geprüft}] */
function benchGeo(g){
  var b = (g.neigung || 0)*R, top = XM.FLOOR - g.h, xs0 = g.x1 - (g.sitz || 36), u = {x:-Math.cos(b), y:-Math.sin(b)}, n = {x:Math.sin(b), y:-Math.cos(b)};
  return {top:top, xs0:xs0, u:u, n:n, L:g.rueck || 90, Pv:{x:xs0, y:top}, d:g.dick || 8};
}
X.registerGear("bank_schraeg", {
  layer:"back",
  svg:function(P, g){
    var B = benchGeo(g), d = B.d, s = "", a = B.Pv, b = {x:a.x + B.u.x*B.L, y:a.y + B.u.y*B.L}, c = {x:b.x - B.n.x*d, y:b.y - B.n.y*d}, e = {x:a.x - B.n.x*d, y:a.y - B.n.y*d};
    var mid = {x:a.x + B.u.x*B.L*.55 - B.n.x*d, y:a.y + B.u.y*B.L*.55 - B.n.y*d};
    s += '<rect class="x2-benchl" x="' + f1(g.x1 - 9) + '" y="' + f1(B.top + d) + '" width="5" height="' + f1(XM.FLOOR - B.top - d) + '"/>';
    s += '<rect class="x2-benchl" x="' + f1(mid.x - 2.5) + '" y="' + f1(mid.y) + '" width="5" height="' + f1(XM.FLOOR - mid.y) + '"/>';
    s += '<rect class="x2-benchl" x="' + f1(mid.x - 12) + '" y="' + f1(XM.FLOOR - 3.5) + '" width="24" height="3.5" rx="1.5"/>';
    s += '<rect class="x2-bench" x="' + f1(B.xs0) + '" y="' + f1(B.top) + '" width="' + f1(g.x1 - B.xs0) + '" height="' + d + '" rx="3"/>';
    s += '<path class="x2-bench" stroke-linejoin="round" d="M' + f1(a.x) + ' ' + f1(a.y) + 'L' + f1(b.x) + ' ' + f1(b.y) + 'L' + f1(c.x) + ' ' + f1(c.y) + 'L' + f1(e.x) + ' ' + f1(e.y) + 'Z"/>';
    return s;
  },
  anchors:function(P, g, o){
    var B = benchGeo(g), r = [];
    (g.kontakt || []).forEach(function(c){
      if(o && o.frei && c.frei) return;
      var q = U.jointPt(P, c.pt), rad = c.r || 0, dd, out;
      if(c.t === "sitz"){ out = Math.max(0, B.xs0 - q.x, q.x - g.x1); dd = Math.abs(q.y + rad - B.top) + out; }
      else { var rx = q.x - B.Pv.x, ry = q.y - B.Pv.y, dist = rx*B.n.x + ry*B.n.y, al = rx*B.u.x + ry*B.u.y; out = Math.max(0, -al - 4, al - B.L); dd = Math.abs(dist - rad) + out; }
      r.push({n:c.n || "Auflage auf der Bank", d:dd});
    });
    return r;
  }
});

/* ---------- Datensätze ---------- */
var LIFT = 21*Math.sin(75*R) + 7*Math.cos(75*R) - 7;   /* Fuß um das Fußgelenk gedreht (75 Grad), Zehenspitze am Boden */
var HAND = {x:186, y:202};
function plank(s, th, extra){ var p = {ox:-80, s:s, k:0, th:th, r:0, n:0, fr:75, lift:LIFT, hand:HAND}; for(var k in extra) p[k] = extra[k]; return p; }

/* ----- Liegestütze (Seitenansicht, Blick nach rechts; Füße links auf den Zehen, Hände unter den Schultern; Körper als Brett) ----- */
X.registerData("Liegestütze", {
  texte:"exvis2.pushup", ansicht:"seite", vb:[36, 84, 220, 148], vbErr:[40, 112, 210, 100],
  geraet:[{t:"boden", x:[44, 248]}, {t:"stuetz"}],
  stand:"gestuetzt",
  keys:[
    {u:0, p:plank(71.3, 71.3)},
    {u:1, p:plank(90, 90)}
  ],
  takt:[2400, 500, 1800, 700],
  phasen:{ruhe:[{bis:.02, k:"start"}, {bis:.98, k:"mitte"}, {bis:1.01, k:"ende"}], lauf:["ab", "halten", "auf", "oben"], knoepfe:[{u:0, k:"start"}, {u:.5, k:"mitte"}, {u:1, k:"ende"}]},
  steigt:"ab",
  muskeln:["brust", "trizeps"],
  werte:["ellbogen", "brusthoehe", "huefte_linie"],
  legende:["muskeln", "koerper", "weg.s"],
  fuehrung:{koerper:true, blick:true, weg:"S"},
  punkte:[
    {ort:{j:"H", von:[0, -9], nach:[-22, -36], ziel:"H"}},
    {ort:{j:"G", von:[3, 6], nach:[24, 18], ziel:"G"}},
    {ort:{j:"E", von:[-3, 7], nach:[-21, 22], ziel:"E"}},
    {ort:{j:"HD", von:[2, -9], nach:[12, -34], ziel:"HD"}},
    {ort:{j:"sp2", rueck:[11, 30], ziel:"sp2"}}
  ],
  ablauf:[{a:false}, {a:true}, {a:false}, {a:true}],
  tiefe:true, einstellung:false, variante:true,
  fehler:[
    {pose:plank(87, 66), bad:true, mark:{ring:{j:"H", r:17}}, gelenk:"Hdev", ref:0},
    {pose:plank(64, 88), bad:true, mark:{ring:{j:"H", r:17}}, gelenk:"Hdev", ref:0},
    {pose:plank(81, 81, {n:40}), mark:{ring:{j:"HD", r:15}}, gelenk:"n", ref:0}
  ],
  abbruch:{n:4, note:false},
  belege:{"punkt.1":[0, 1, 2], "punkt.2":[0, 2, 3], "punkt.3":[1, 2, 3], "punkt.4":[0, 3], "punkt.5":[0, 1, 2, 3],
    "ablauf.1":[0, 1, 2], "ablauf.2":[0, 1, 2, 3], "ablauf.3":[0, 1, 3], "ablauf.4":[0, 1, 3],
    "tiefe":[0, 1, 2, 3], "variante":[1], "fehler.1":[0, 1, 2, 3], "fehler.2":[0], "fehler.3":[0, 3],
    "abbruch.1":"regel", "abbruch.2":"regel", "abbruch.3":[0, 1], "abbruch.4":"regel"},
  quellen:[
    {url:"https://www.acefitness.org/resources/everyone/exercise-library/41/push-up/", org:true},
    {url:"https://www.nasm.org/resource-center/exercise-library/push-up", org:true},
    {url:"https://health.clevelandclinic.org/how-to-do-a-push-up", org:true},
    {url:"https://us.humankinetics.com/blogs/excerpt/proper-push-up-form", org:false}
  ],
  hinweis:"person",
  abweichung:true, rechnung:false,
  abgenommen:true, abnahme:"Opus, Nachprüfung Commit 14b7ec0, 13.11.2026 (docs/TESTREPORT.md)"
});

/* ----- Rückenlage auf der Bank (Kurzhantel Bankdrücken, Schrägbankdrücken): Füße rechts am Boden, Kopf links; Kopf, Schultern und Gesäß liegen auf, Unterarme senkrecht (Winkel Oberarm a + Beugung e = 180) ----- */
function supine(beta, extra){ var p = {ox:60, s:8, k:96, th:-(90 - beta), r:0, n:0}; for(var k in extra) p[k] = extra[k]; return p; }
/* Oberarm in der Seitenansicht verkürzt (Motor: Pose-Parameter uk, waagerechter Anteil des Oberarms): die Ellbogen zeigen in Wirklichkeit schräg nach außen (bei 45 bis 50 Grad Abspreizung rund 0,7), in der Seitenansicht erscheint der Oberarm kürzer.
   Flache Bank: Hantel unten 15 bis 20 Einheiten fußwärts der Schulter (Brustwarzenhöhe, NFPT „roughly where your nipples are“). Schrägbank: Hantel bleibt an der oberen Brust (Quellen: ACE „towards your upper chest“), der Ellbogen steht dabei nicht mehr auf Höhe der unteren Rippen. */
var UK = .66, UK_INC = .68;
var SUP_H = XM.pose(supine(0, {a:172, e:8})).H;   /* Hüfte der richtigen Pose (Bank und Auflage richten sich danach) */

/* ----- Kurzhantel Bankdrücken (flache Bank) ----- */
X.registerData("Kurzhantel Bankdrücken", {
  texte:"exvis2.dbpress", ansicht:"seite", vb:[50, 58, 200, 152], vbErr:[50, 60, 200, 150],
  geraet:[{t:"boden", x:[54, 246]}, {t:"bank_schraeg", h:39.6, x1:SUP_H.x + 22, sitz:36, rueck:75, neigung:0,
    kontakt:[{t:"sitz", pt:"H", r:10.5, n:"Gesäß auf der Bank", frei:true}, {t:"lehne", pt:"sp4", r:10.5, n:"Rücken auf der Bank", frei:true}, {t:"lehne", pt:"S", r:10.5, n:"Schultern auf der Bank", frei:true}, {t:"lehne", pt:"HD", r:9.4, n:"Kopf auf der Bank", frei:true}]}, {t:"kurzhantel", am:"frei"}],
  stand:"gestuetzt",
  keys:[
    {u:0, p:supine(0, {a:172, e:8, uk:UK})},
    {u:1, p:supine(0, {a:60, e:120, uk:UK})}
  ],
  takt:[2400, 500, 1800, 700],
  phasen:{ruhe:[{bis:.02, k:"start"}, {bis:.98, k:"mitte"}, {bis:1.01, k:"ende"}], lauf:["ab", "halten", "auf", "oben"], knoepfe:[{u:0, k:"start"}, {u:.5, k:"mitte"}, {u:1, k:"ende"}]},
  steigt:"ab",
  muskeln:["brust", "trizeps"],
  werte:["hantelweg"],
  legende:["muskeln", "ruecken", "weg.kh"],
  fuehrung:{ruecken:true, blick:false, weg:"G"},
  punkte:[
    {ort:{j:"S", von:[-4, 8], nach:[-8, 36], ziel:"S"}},
    {ort:{j:"A", von:[6, -4], nach:[34, -14], ziel:"A"}},
    {ort:{j:"W", von:[5, 1], nach:[30, -22], ziel:"W"}},
    {ort:{j:"E", von:[-2, 3], nach:[-34, -40], ziel:"E"}},
    {ort:{j:"sp1", von:[0, 8], nach:[2, 38], ziel:"sp1"}}
  ],
  ablauf:[{a:false}, {a:true}, {a:false}, {a:true}],
  tiefe:true, einstellung:false,
  fehler:[
    {pose:supine(0, {k:81, th:-102.7, a:172, e:8}), bad:true, mark:{ring:{j:"H", r:17}}, gelenk:"Hy", ref:0},
    {pose:supine(0, {th:-72, a:172, e:8}), mark:{ring:{j:"S", r:15}}, gelenk:"Sy", ref:0},
    {pose:supine(0, {a:28, e:152}), mark:{ring:{j:"E", r:13}, pfeil:{j:"E", dx:16, dy:-4, l:16, dir:"s"}}, gelenk:"a", ref:1}
  ],
  abbruch:{n:4, note:true},
  belege:{"punkt.1":[0, 2, 3], "punkt.2":[0, 1, 2, 3, 4], "punkt.3":[0, 1, 3], "punkt.4":[0, 1, 5], "punkt.5":[0, 1, 2, 3],
    "ablauf.1":[0, 2, 3, 4], "ablauf.2":[0, 1, 3, 4], "ablauf.3":[0, 1, 3, 4], "ablauf.4":[0, 1, 2, 4],
    "tiefe":[0, 1, 2, 3, 4], "fehler.1":[0, 1, 2, 3], "fehler.2":[0, 2, 3], "fehler.3":[2, 3, 4, 5],
    "abbruch.1":"regel", "abbruch.2":"regel", "abbruch.3":[0, 3], "abbruch.4":"regel", "abbruch.note":[0, 2, 4]},
  quellen:[
    {url:"https://www.acefitness.org/resources/everyone/exercise-library/19/chest-press/", org:true},
    {url:"https://nfpt.com/blog/flat-bench-dumbbell", org:true},
    {url:"https://www.nfpt.com/?p=15716", org:true},
    {url:"https://www.sussex.ac.uk/sport/documents/dumbbell-bench-press.pdf", org:true},
    {url:"https://us.humankinetics.com/blogs/excerpt/how-to-perform-a-dumbbell-bench-press", org:false},
    {url:"https://www.nasm.org/resource-center/exercise-library/single-arm-dumbbell-chest-press", org:true}
  ],
  hinweis:"person",
  abweichung:true, bildnote:true, rechnung:false,
  abgenommen:true, abnahme:"Opus, Nachprüfung Commit 14b7ec0, 13.11.2026 (docs/TESTREPORT.md)"
});
/* ----- Kurzhantel Schrägbankdrücken (Lehne 45 Grad: Wert aus ACE 45 bis 60, NASM 45, NFPT 30 bis 45; gemeinsamer Wert der drei Quellen, `abweichung` nennt die Bereiche) ----- */
var INC = 45, INC_HX = 10.5*(1 - Math.cos(INC*R))/Math.sin(INC*R);   /* Hüfte liegt INC_HX hinter dem Drehpunkt, damit die Körpermitte 10,5 Einheiten über der Lehne liegt */
X.registerData("Kurzhantel Schrägbankdrücken", {
  texte:"exvis2.dbincline", ansicht:"seite", vb:[50, 26, 200, 184], vbErr:[50, 26, 200, 184],
  geraet:[{t:"boden", x:[54, 246]}, {t:"bank_schraeg", h:39.6, x1:SUP_H.x - INC_HX + 36, sitz:36, rueck:90, neigung:INC,
    kontakt:[{t:"sitz", pt:"H", r:10.5, n:"Gesäß auf dem Sitz", frei:true}, {t:"lehne", pt:"sp4", r:10.5, n:"Rücken auf der Lehne", frei:true}, {t:"lehne", pt:"S", r:10.5, n:"Schultern auf der Lehne", frei:true}, {t:"lehne", pt:"HD", r:9.4, n:"Kopf auf der Lehne", frei:true}]}, {t:"kurzhantel", am:"frei"}],
  stand:"gestuetzt",
  keys:[
    {u:0, p:supine(INC, {a:172, e:8, uk:UK_INC})},
    {u:1, p:supine(INC, {a:45, e:135, uk:UK_INC})}
  ],
  takt:[2400, 500, 1800, 700],
  phasen:{ruhe:[{bis:.02, k:"start"}, {bis:.98, k:"mitte"}, {bis:1.01, k:"ende"}], lauf:["ab", "halten", "auf", "oben"], knoepfe:[{u:0, k:"start"}, {u:.5, k:"mitte"}, {u:1, k:"ende"}]},
  steigt:"ab",
  muskeln:["brust", "trizeps"],
  werte:["hantelweg"],
  legende:["muskeln", "ruecken", "weg.kh"],
  fuehrung:{ruecken:true, blick:false, weg:"G"},
  punkte:[
    {ort:{j:"S", von:[-4, 8], nach:[-30, 30], ziel:"S"}},
    {ort:{j:"A", von:[6, -4], nach:[34, -14], ziel:"A"}},
    {ort:{j:"W", von:[5, 1], nach:[30, -22], ziel:"W"}},
    {ort:{j:"E", von:[2, 4], nach:[36, -14], ziel:"E"}},
    {ort:{j:"sp1", von:[0, 8], nach:[2, 38], ziel:"sp1"}}
  ],
  ablauf:[{a:false}, {a:true}, {a:false}, {a:true}],
  tiefe:true, einstellung:false,
  fehler:[
    {pose:supine(INC, {th:-25, r:-40, a:172, e:8}), bad:true, mark:{ring:{j:"sp2", r:17}}, gelenk:"r", ref:0},
    {pose:supine(INC, {k:81, th:-57.4, a:172, e:8}), bad:true, mark:{ring:{j:"H", r:17}}, gelenk:"Hy", ref:0},
    {pose:supine(INC, {th:-22, a:172, e:8}), mark:{ring:{j:"S", r:15}}, gelenk:"th", ref:0}
  ],
  abbruch:{n:4, note:true},
  belege:{"punkt.1":[0, 1, 2], "punkt.2":[0, 1, 2], "punkt.3":[0, 2], "punkt.4":[0, 1, 2], "punkt.5":[0, 1, 2],
    "ablauf.1":[0, 1, 2], "ablauf.2":[0, 1, 2], "ablauf.3":[0, 1], "ablauf.4":[0, 1, 2],
    "tiefe":[0, 1, 2], "fehler.1":[0, 2], "fehler.2":[0, 2], "fehler.3":[0, 2],
    "abbruch.1":"regel", "abbruch.2":"regel", "abbruch.3":[0, 2], "abbruch.4":"regel", "abbruch.note":[0]},
  quellen:[
    {url:"https://www.acefitness.org/resources/everyone/exercise-library/25/incline-chest-press/", org:true},
    {url:"https://www.nasm.org/resource-center/exercise-library/two-arm-incline-dumbbell-chest-press", org:true},
    {url:"https://nfpt.com/how-to-do-incline-bench-presses-with-dumbbells/", org:true}
  ],
  hinweis:"person",
  abweichung:true, bildnote:true, rechnung:false,
  abgenommen:true, abnahme:"Opus, Nachprüfung Commit 14b7ec0, 13.11.2026 (docs/TESTREPORT.md)"
});
})();
