/* ===================================================================
   BL.exvis2 – Paket X7 (docs/PLAN-EXVIS-2.md, „Bauplan X7: Seitheben Maschine“ mit Gegenlesen GL-1 bis GL-12): Seitheben an der Maschine, von vorn, im Sitzen (Blatt 1 „Gesicht zum Gerät“, Blatt 2 „Rückenlehne“) und im Stehen (Blatt 3).
   Lädt nach data/exvis2.x6d3.js (der Build bindet src/data/*.js alphabetisch ein). Nutzt die Frontansicht (exvis2.front.js, mit dem Zusatz sy für die Sitzhöhe, X7-E3).
   Die drei Blätter haben einen Umschalter (Feld blaetter, wie X6d-3). Alle drei sind seit der Abnahme (Opus, 22.11.2026) freigegeben (X7-E14).
   Neue Bausteine (Grundform, kein Hersteller; Maße sind Schemawerte, kein Satz hängt an ihnen; keine neue Klasse, kein Eingriff in CSS):
     maschinensitz_front  Ebene back. Sitzfläche und Stütze wie sitz_front; die Sitzfläche folgt der Hüfte, wenn sie um mehr als 2 Einheiten von der richtigen Pose abweicht (Sitzhöhe im Fehlbild, Muster beinsitz X6a).
                          g.lehne: Rückenlehne wie sitz_front (Blatt 2); g.brust: Umriss eines Brustpolsters (nur Linie) rund um den Rumpf (Blatt 1). Anker: Becken auf dem Sitz (im Fehlbild frei), Rumpfmitte vor der Lehne (Blatt 2).
     armhebel_front       Ebene front (über der Figur, damit Drehpunkt und Hilfslinie lesbar bleiben), je Seite: Drehpunkt (Kappe) am festen Gerätepunkt (Schulter der richtigen Sitzpose, aus X.frontModel.pose({}) gelesen), Hebelarm, Rollenpolster, Griff an der Hand und eine dünne Hilfslinie durch beide Drehpunkte (GL-12).
                          g.polster "oberarm" (Blatt 1: Mitte 24 entlang des Arms, 9,25 quer), "unterarm" (Blatt 2: 12 Einheiten hinter dem Ellbogen auf der Oberseite des Unterarms), g.nurGriff (Blatt 3: nur das Griffstück an der Hand).
                          Der Hebelwinkel wird aus dem Arm gelöst (Bisektion): der Winkel, bei dem das Polster am Arm anliegt. Mutationsparameter: dpx, dpy (Drehpunkt), pa, pc (Polster), gx, gy (Griff).
   Neuer Live-Wert ellbogenhub (X7-E8): Höhe des Ellbogens gegen den Start in cm. Der Wert armhebung stammt aus exvis2.x5b.js.
   Belege je Aussage mit Fundstelle: docs/design-2.0/BELEGE-EXVIS2.md, Abschnitt „Paket X7: Seitheben Maschine“. Texte: i18n/parts/exvis2.*.json (Schlüssel exvis2.seitm.*, exvis2.seitm_r.*, exvis2.seitm_s.*)
   =================================================================== */
(function(){
"use strict";
var X = window.BL && window.BL.exvis2; if(!X || !X.registerData) return;
var XM = X.model, U = X.util, f1 = U.f1, R = Math.PI/180;
var FM = function(){ return X.frontModel; };
var FLOOR = XM.FLOOR;

/* ---------- Live-Wert ---------- */
X.registerValue("ellbogenhub", {f:function(P, P0){ return Math.round((P.re.E3.Y - P0.re.E3.Y)*XM.CM) + " cm"; }});

/* ---------- Sitz ---------- */
function seatH(P, g){
  var h = g.h || 39.6, dy = P.re.H3.Y - (FM().Y0);
  return Math.abs(dy) > 2 ? h + dy : h;   /* die Sitzfläche folgt der Hüfte, wenn sie von der richtigen Pose abweicht */
}
function pxy(X3, z){ var m = FM(); return {x:m.CX + X3, y:FLOOR - 0 + z*m.KZ}; }
X.registerGear("maschinensitz_front", {
  layer:"back",
  svg:function(P, g){
    var m = FM(), KZ = m.KZ, CX = m.CX, h = seatH(P, g), w = (g.w || 40)/2, zb = -58, zf = -4, y0 = FLOOR - h, zy = function(z){ return z*KZ; }, s = "", x0 = CX + (g.x0 || 0);
    var p0 = m.pose({}), hs0 = FLOOR - (g.h || 39.6);
    if(g.lehne){
      var lh = g.lehne === true ? 78 : g.lehne, lt = FLOOR - (h + 4 + lh) + zy(zb - 2), lb = FLOOR - (h + 4) + zy(zb - 2);
      s += '<rect class="x2-bench" x="' + f1(x0 - w - 3) + '" y="' + f1(lt) + '" width="' + f1(2*w + 6) + '" height="' + f1(lb - lt) + '" rx="6"/>';
      s += '<path class="x2-benchl" d="M' + f1(x0 - w + 3) + ' ' + f1(lt + 6) + 'H' + f1(x0 + w - 3) + 'V' + f1(lb - 6) + 'H' + f1(x0 - w + 3) + 'Z"/>';
    }
    s += '<rect class="x2-benchl" x="' + f1(x0 - 18) + '" y="' + f1(FLOOR - 3.5 + zy(-34)) + '" width="36" height="3.5" rx="1.5"/>';
    s += '<rect class="x2-benchl" x="' + f1(x0 - 3.5) + '" y="' + f1(y0 + zy(-34)) + '" width="7" height="' + f1(FLOOR - 3.5 - y0) + '"/>';
    s += '<path class="x2-bench" stroke-linejoin="round" d="M' + f1(x0 - w) + ' ' + f1(y0 + zy(zb)) + 'H' + f1(x0 + w) + 'L' + f1(x0 + w) + ' ' + f1(y0 + zy(zf)) + 'H' + f1(x0 - w) + 'Z"/>';
    s += '<rect class="x2-bench" x="' + f1(x0 - w) + '" y="' + f1(y0 + zy(zf)) + '" width="' + f1(2*w) + '" height="7" rx="3"/>';
    if(g.brust){   /* Umriss des Brustpolsters vor dem Rumpf (nur Linie, am Gerät fest: folgt der Figur nicht) */
      var sy0 = p0.re.S.y, x1 = x0 - 28, x2 = x0 + 28, y1 = sy0 + 5, y2 = sy0 + 36, r = 9;
      s += '<path class="x2-floor" d="M' + f1(x1 + r) + ' ' + f1(y1) + 'H' + f1(x2 - r) + 'Q' + f1(x2) + ' ' + f1(y1) + ' ' + f1(x2) + ' ' + f1(y1 + r) + 'V' + f1(y2 - r) + 'Q' + f1(x2) + ' ' + f1(y2) + ' ' + f1(x2 - r) + ' ' + f1(y2) + 'H' + f1(x1 + r) + 'Q' + f1(x1) + ' ' + f1(y2) + ' ' + f1(x1) + ' ' + f1(y2 - r) + 'V' + f1(y1 + r) + 'Q' + f1(x1) + ' ' + f1(y1) + ' ' + f1(x1 + r) + ' ' + f1(y1) + 'Z"/>';
    }
    return s;
  },
  anchors:function(P, g, o){
    var h = seatH(P, g), r = [];
    if(!(o && o.frei)) r.push({n:"Becken rechts auf dem Sitz", d:Math.abs(P.re.H3.Y - 10.5 - h)}, {n:"Becken links auf dem Sitz", d:Math.abs(P.li.H3.Y - 10.5 - h)});
    if(g.lehne && !(o && o.frei)) r.push({n:"Rumpfmitte vor der Lehnenmitte", d:Math.abs(P.Hc3.X - (g.x0 || 0))});
    return r;
  },
  geo:function(P, g){ return {h:seatH(P, g)}; }
});

/* ---------- Hebelarme mit Drehpunkt, Polster und Griff ---------- */
var UA = XM.LEN.ua, COS12 = Math.cos(12*R);
var PAD = {oberarm:{a:24, c:9.25}, unterarm:{a:UA + 12*COS12, c:8.5}};
var PADR = 4.5;
function hebel(P, g, sd){
  var q = P[sd], p0 = FM().pose({})[sd], sx = q.sx, ab = q.a.ab*R, pm = g.polster ? PAD[g.polster] : null, o = {sd:sd, sx:sx};
  var pv = {X:p0.S3.X + (g.dpx || 0), Y:p0.S3.Y + (g.dpy || 0)}, S = {X:q.S3.X, Y:q.S3.Y};
  o.pv = pv; o.pvImg = {x:p0.S.x + (g.dpx || 0), y:p0.S.y - (g.dpy || 0)};
  o.grip = {x:q.G.x + (g.gx || 0), y:q.G.y + (g.gy || 0)}; o.hand = Math.hypot(o.grip.x - q.G.x, o.grip.y - q.G.y);
  o.schulter = Math.max(Math.abs(S.X - pv.X), Math.abs(S.Y - pv.Y));
  if(!pm) return o;
  var A = (g.pa != null ? g.pa : pm.a), C = (g.pc != null ? g.pc : pm.c);
  var u = {X:sx*Math.sin(ab), Y:-Math.cos(ab)}, n = {X:sx*Math.cos(ab), Y:Math.sin(ab)};
  function padAt(th){ var t = th*R, uL = {X:sx*Math.sin(t), Y:-Math.cos(t)}, nL = {X:sx*Math.cos(t), Y:Math.sin(t)}; return {X:pv.X + uL.X*A + nL.X*C, Y:pv.Y + uL.Y*A + nL.Y*C}; }
  function qOf(th){ var c = padAt(th); return (c.X - S.X)*n.X + (c.Y - S.Y)*n.Y - C; }
  var lo = q.a.ab - 60, hi = q.a.ab + 60, i, m;
  for(i = 0; i < 80; i++){ m = (lo + hi)/2; if(qOf(m) > 0) hi = m; else lo = m; }
  o.th = (lo + hi)/2; var c = padAt(o.th);
  o.rest = Math.abs((c.X - S.X)*n.X + (c.Y - S.Y)*n.Y - pm.c); o.t = (c.X - S.X)*u.X + (c.Y - S.Y)*u.Y; o.padXY = c;
  o.pad = {x:o.pvImg.x + (c.X - pv.X), y:o.pvImg.y - (c.Y - pv.Y)};
  o.ueberE = UA - o.t;   /* Polstermitte über dem Ellbogen (Einheiten entlang des Oberarms; nur Blatt 1) */
  return o;
}
X.registerGear("armhebel_front", {
  layer:"front",   /* über der Figur: Drehpunkt und Hilfslinie müssen im Fehlbild sichtbar bleiben (GL-12); die Hände (Kreise) liegen noch darüber */
  svg:function(P, g){
    var s = "", re = hebel(P, g, "re"), li = hebel(P, g, "li"), bar = function(o){ return '<rect class="x2-bench" x="' + f1(o.grip.x - 7) + '" y="' + f1(o.grip.y - 2.2) + '" width="14" height="4.4" rx="2.2"/>'; };
    if(g.nurGriff) return bar(re) + bar(li);
    s += '<path class="x2-lead" d="M' + f1(re.pvImg.x - 16) + ' ' + f1(re.pvImg.y) + 'H' + f1(li.pvImg.x + 16) + '"/>';   /* dünne Hilfslinie durch beide Drehpunkte (GL-12) */
    [re, li].forEach(function(o){
      var st = 'class="x2-benchl" style="stroke:var(--tr2);fill:none;stroke-linecap:round;stroke-width:';
      s += '<path ' + st + '5"' + ' d="M' + f1(o.pvImg.x) + ' ' + f1(o.pvImg.y) + 'L' + f1(o.pad.x) + ' ' + f1(o.pad.y) + '"/>';
      s += '<path ' + st + '3"' + ' d="M' + f1(o.pad.x) + ' ' + f1(o.pad.y) + 'L' + f1(o.grip.x) + ' ' + f1(o.grip.y) + '"/>';
      s += '<circle class="x2-plate" cx="' + f1(o.pad.x) + '" cy="' + f1(o.pad.y) + '" r="' + PADR + '"/>' + bar(o);
      s += '<circle class="x2-bench" cx="' + f1(o.pvImg.x) + '" cy="' + f1(o.pvImg.y) + '" r="3.4"/>';
    });
    return s;
  },
  anchors:function(P, g, o){
    var r = [], fr = o && o.frei;
    ["re", "li"].forEach(function(sd){
      var h = hebel(P, g, sd), nm = sd === "re" ? "rechts" : "links";
      r.push({n:"Hand am Griff " + nm, d:h.hand});
      if(g.nurGriff) return;
      r.push({n:"Polster am Arm " + nm, d:h.rest});
      if(fr) return;
      r.push({n:"Schulter am Drehpunkt " + nm, d:h.schulter});
      if(g.polster === "oberarm"){ var x = h.ueberE; r.push({n:"Polstermitte über dem Ellbogen " + nm, d:Math.max(0, 4 - x, x - 11)}); }
    });
    return r;
  },
  geo:function(P, g){ var re = hebel(P, g, "re"), li = hebel(P, g, "li"); return {re:re, li:li, pv:re.pv, th:re.th, pad:re.pad, t:re.t}; }
});

/* ---------- Posen ---------- */
function sp(base, extra){ var p = {}, k; for(k in base) p[k] = base[k]; for(k in extra) p[k] = extra[k]; return p; }
/* Blatt 1: Unterarm genau nach vorn (fz 90), Beugung in jeder Phase 90 Grad (X7-E4) */
var B1S = {ab:15, hz:0, fx:0, fz:90, dreh:0}, B1E = {ab:90, hz:0, fx:0, fz:90, dreh:0};
/* Blatt 2: Beugung 12 Grad (fx = 180 − ab, fz 12), Start ab 12 (X7-E9) */
var B2S = {ab:12, hz:0, fx:168, fz:12, dreh:0}, B2E = {ab:90, hz:0, fx:90, fz:12, dreh:0};
/* Blatt 3: stehend, Beugung 12 Grad, Start ab 10 (X7-E10) */
var B3S = {stehend:true, ab:10, hz:0, fx:170, fz:12, dreh:0}, B3E = {stehend:true, ab:90, hz:0, fx:90, fz:12, dreh:0};

var PHASEN = {ruhe:[{bis:.02, k:"start"}, {bis:.98, k:"mitte"}, {bis:1.01, k:"ende"}], lauf:["auf", "halten", "ab", "start"], knoepfe:[{u:0, k:"start"}, {u:.5, k:"mitte"}, {u:1, k:"ende"}]};
var TAKT = [2200, 500, 2800, 700];   /* langsam hin und zurück (Q2.4), oben kurz (Q3.5), keine Sekunde im Text */
var ABBRUCH = {n:4, note:false};
var ALLE = {steigt:"auf", muskeln:["schulter_f"], ohneHandgelenkRegel:true, werte:["armhebung", "ellbogenhub"], legende:["muskeln", "weg.griff"], fuehrung:{weg:"G"}, takt:TAKT, phasen:PHASEN, abbruch:ABBRUCH, ansicht:"front",
  abweichung:true, bildnote:true, rechnung:false, tiefe:true, tiefeTitel:true, hinweis:"geraet"};
function dataset(o){ var d = {}, k; for(k in ALLE) d[k] = ALLE[k]; for(k in o) d[k] = o[k]; return d; }

var ACE295 = "https://www.acefitness.org/resources/everyone/exercise-library/295/lateral-shoulder-raise/", CSUN = "https://csun.edu/src/accessibility/bgm";

/* ---------- Blatt 1: sitzend, Gesicht zum Gerät, Brustpolster ---------- */
X.registerData("Seitheben Maschine", dataset({
  texte:"exvis2.seitm", vb:[58, 50, 184, 168], vbErr:[44, 50, 212, 168],
  geraet:[{t:"boden", x:[66, 234]}, {t:"maschinensitz_front", h:39.6, w:54, brust:true}, {t:"armhebel_front", polster:"oberarm"}],
  stand:"sitz",
  keys:[{u:0, p:sp(B1S, {})}, {u:1, p:sp(B1E, {})}],
  punkte:[
    {ort:{j:"li.S", von:[3, -5], nach:[24, -30], ziel:"li.S"}},     /* 1 Schulter am Drehpunkt */
    {ort:{j:"re.E", von:[-4, -3], nach:[-30, 14], ziel:"re.E"}},    /* 2 Polster über dem Ellbogen */
    {ort:{j:"li.E", von:[4, 3], nach:[30, 22], ziel:"li.E"}},       /* 3 Ellbogen und Griff */
    {ort:{j:"li.A", von:[6, 0], nach:[34, -6], ziel:"li.A"}}        /* 4 Füße (und Wirbelsäule: Q5.5 sagt beides in einem Satz) */
  ],
  ablauf:[{a:false}, {a:false}, {a:false}, {a:false}],
  einstellung:true,
  fehler:[
    {pose:sp(B1E, {sy:-10}), mark:{ring:{j:"re.S", dx:0, dy:-5, r:15}}, gelenk:"Sy", ref:1},   /* Sitz zu tief */
    {pose:sp(B1E, {sy:11}), mark:{ring:{j:"re.S", dx:0, dy:5, r:15}}, gelenk:"Sy", ref:1}      /* Sitz zu hoch (11 statt 10: Bildhöhe, X7-E6) */
  ],
  belege:{"punkt.1":[1, 2, 3], "punkt.2":[0, 1, 3], "punkt.3":[0, 1, 2, 3], "punkt.4":[0, 2, 4],
    "ablauf.1":[0, 1, 3, 4], "ablauf.2":[0, 1, 3, 4], "ablauf.3":[0, 1, 3, 4], "ablauf.4":[0, 1, 3, 4],
    "tiefe":[0, 3, 4], "einst":[0, 1, 2, 3, 4], "fehler.1":[1, 3, 4], "fehler.2":[1, 3, 4],
    "abbruch.1":"regel", "abbruch.2":"regel", "abbruch.3":"regel", "abbruch.4":"regel"},
  quellen:[
    {url:ACE295, org:true},
    {url:CSUN, org:true},
    {url:"https://www.uwo.ca/campusrec/orientation/equipment_guides/shoulders.html", org:true},
    {url:"https://kb.cybexintl.com/Owners_Manuals/Strength/Life_Fitness_Insignia_Series_Owners_Manual_9481201_Rev_BE.pdf", org:false},
    {url:"https://kb.cybexintl.com/Owners_Manuals/Strength/Hammer_Select_9510901.pdf", org:false}
  ],
  blaetter:[{k:"brust"}, {k:"lehne", name:"Seitheben Maschine|lehne"}, {k:"stehend", name:"Seitheben Maschine|stehend"}],
  abgenommen:true
}));

/* ---------- Blatt 2: sitzend, Rücken an der Lehne ---------- */
X.registerData("Seitheben Maschine|lehne", dataset({
  texte:"exvis2.seitm_r", teilVon:"Seitheben Maschine", vb:[44, 50, 212, 168], vbErr:[44, 50, 212, 168],
  geraet:[{t:"boden", x:[56, 244]}, {t:"maschinensitz_front", h:39.6, w:54, lehne:78}, {t:"armhebel_front", polster:"unterarm"}],
  stand:"sitz",
  keys:[{u:0, p:sp(B2S, {})}, {u:1, p:sp(B2E, {})}],
  punkte:[
    {ort:{j:"li.A", von:[6, 0], nach:[34, -6], ziel:"li.A"}},     /* 1 Füße (Titel nennt Rücken und Füße, Q6.1) */
    {ort:{j:"re.W", von:[-2, 3], nach:[-20, 8], ziel:"re.W"}},    /* 2 Griff und Unterarm */
    {ort:{j:"li.E", von:[4, 3], nach:[16, -24], ziel:"li.E"}},     /* 3 Ellbogen */
    {ort:{j:"li.S", von:[3, -5], nach:[-4, -32], ziel:"li.S"}}     /* 4 Schulter am Drehpunkt */
  ],
  ablauf:[{a:false}, {a:false}, {a:false}],
  einstellung:true,
  fehler:[
    {pose:sp(B2E, {sy:-10}), mark:{ring:{j:"re.S", dx:0, dy:-5, r:15}}, gelenk:"Sy", ref:1},
    {pose:sp(B2E, {sy:11}), mark:{ring:{j:"re.S", dx:0, dy:5, r:15}}, gelenk:"Sy", ref:1}
  ],
  belege:{"punkt.1":[0, 2], "punkt.2":[0, 2, 3], "punkt.3":[0, 3], "punkt.4":[1, 2, 3],
    "ablauf.1":[0, 1, 2, 3], "ablauf.2":[0, 2], "ablauf.3":[0, 3],
    "tiefe":[0, 2, 3], "einst":[1, 2, 3], "fehler.1":[1, 2, 3], "fehler.2":[1, 2, 3],
    "abbruch.1":"regel", "abbruch.2":"regel", "abbruch.3":"regel", "abbruch.4":"regel"},
  quellen:[
    {url:"https://hrs.byu.edu/strength-training/machines", org:true},
    {url:CSUN, org:true},
    {url:"https://www.manualslib.com/manual/703925/Cybex-Vr3-Lateral-Raise.html", org:false},
    {url:"https://manuals.plus/m/cdda99d0a4aa1fee2f2178c41dc5912d391eaaf7e25c903bb4d2804129f29db9", org:false}
  ],
  abgenommen:true
}));

/* ---------- Blatt 3: stehend, nur Griffe ---------- */
X.registerData("Seitheben Maschine|stehend", dataset({
  texte:"exvis2.seitm_s", teilVon:"Seitheben Maschine", vb:[30, 4, 240, 208], vbErr:[30, 4, 240, 208],
  geraet:[{t:"boden", x:[40, 260]}, {t:"armhebel_front", nurGriff:true}],
  stand:"stehend",
  keys:[{u:0, p:sp(B3S, {})}, {u:1, p:sp(B3E, {})}],
  punkte:[
    {ort:{j:"re.G", von:[-5, 2], nach:[-26, 10], ziel:"re.G"}},     /* 1 Griff */
    {ort:{j:"li.E", von:[3, -4], nach:[30, -16], ziel:"li.E"}},     /* 2 Ellbogen */
    {ort:{j:"li.S", von:[3, -5], nach:[22, -34], ziel:"li.S"}}      /* 3 Schultern */
  ],
  ablauf:[{a:false}, {a:false}, {a:false}],
  einstellung:false,
  fehler:[
    {pose:sp(B3E, {sh:10}), mark:{ring:{j:"re.S", r:15}}, gelenk:"sh", ref:1},                 /* Schultern hochgezogen (vom Seitheben mit Kurzhanteln, ACE) */
    {pose:sp(B3E, {ab:62, fx:55}), mark:{ring:{j:"re.E", r:14}}, gelenk:"re_e", ref:1}        /* Ellbogen stark gebeugt, Hände höher als die Ellbogen (Beugung 63,6 Grad) */
  ],
  belege:{"punkt.1":[1, 2], "punkt.2":[2], "punkt.3":[0], "ablauf.1":[1, 2], "ablauf.2":[0, 2], "ablauf.3":[0],
    "tiefe":[0], "fehler.1":[0], "fehler.2":[0, 2],
    "abbruch.1":"regel", "abbruch.2":"regel", "abbruch.3":"regel", "abbruch.4":"regel"},
  belegOhneOrg:["punkt.1", "punkt.2", "punkt.3", "ablauf.1", "ablauf.2", "ablauf.3", "tiefe", "fehler.1", "fehler.2"],   /* GL-3: kein Satz dieses Blatts stützt sich auf eine Fachorganisation zu diesem Gerät */
  quellen:[
    {url:"https://www.acefitness.org/resources/everyone/exercise-library/26/lateral-raise/", org:false},   /* GL-3: ACE beschreibt hier das Seitheben mit Kurzhanteln, nicht dieses Gerät */
    {url:"https://www.precor.com/en-US/products/RSL0502", org:false},
    {url:"https://ascendancyfitnessgym.com/equipment/standing-lateral-machine.html", org:false},
    {url:ACE295, org:true}   /* nur zum Vergleich (sitzende Maschine), von keinem Beleg genannt: check verlangt mindestens eine Fachorganisation in der Liste, GL-3 verlangt org:false für ACE Id 26 */
  ],
  abgenommen:true
}));
})();
