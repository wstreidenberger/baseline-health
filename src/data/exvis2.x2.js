/* ===================================================================
   BL.exvis2 – Paket X2 (docs/PLAN-EXVIS-2.md): Goblet Squat, Ausfallschritte, Bulgarian Split Squat, Hip Thrust Bank,
   Kurzhantel Rudern einarmig, Rückenstrecker. Lädt nach data/exvis2.js (Motor); hängt Bausteine, Hervorhebungen, Werte und Datensätze an.
   Gerätebausteine hier: kurzhantel_steil (Goblet), bank (flache Bank), bank45 (Hyperextension-Bank), scheibe. Texte: i18n/parts/exvis2.*.json (Schlüssel exvis2.<kürzel>.*).
   Belege je Aussage mit Fundstelle: docs/design-2.0/BELEGE-EXVIS2.md
   =================================================================== */
(function(){
"use strict";
var X = window.BL && window.BL.exvis2; if(!X) return;
var XM = X.model, U = X.util, f1 = U.f1, ln = U.ln, along = U.along;

/* ---------- Hervorhebungen ---------- */
/* Vorderseite des Oberschenkels (nahe Seite): Band von Hüfte bis Knie, nach vorn versetzt */
X.registerMuscle("quadrizeps", function(P){
  var nf = {x:Math.cos(P.t*XM.D), y:-Math.sin(P.t*XM.D)}, h1 = XM.off(along(P.K, P.H, .14), nf.x*4.2, nf.y*4.2), h2 = XM.off(along(P.K, P.H, .86), nf.x*4.4, nf.y*4.4);
  return '<path class="x2-mus" d="' + ln([h1, h2]) + '" stroke-width="5.6"/>';
});

/* oberer Rücken: Band entlang der Rückseite des Rumpfs (Schulterblattbereich) */
X.registerMuscle("oberer_ruecken", function(P){
  var a1 = P.th + P.r*.7, bn = {x:-Math.cos(a1*XM.D), y:-Math.sin(a1*XM.D)}, s = P.sp;
  return '<path class="x2-mus" d="' + ln([XM.off(s[4], bn.x*7, bn.y*7), XM.off(s[6], bn.x*7.2, bn.y*7.2), XM.off(s[7], bn.x*7.2, bn.y*7.2)]) + '" stroke-width="4.6"/>';
});
X.registerValue("ellbogen", {f:function(P){ return Math.round(P.e) + "°"; }});

/* ---------- Live-Werte ---------- */
X.registerValue("absenk", {f:function(P, P0){ return Math.round((P.H.y - P0.H.y)*XM.CM) + " cm"; }});   /* Hüfte nach unten gegenüber dem Start */
X.registerValue("knie_vorn", {f:function(P){ return Math.round(P.k) + "°"; }});

/* ---------- Gerätebausteine ---------- */
/* Kurzhantel senkrecht vor der Brust (Goblet): beide Hände unter dem oberen Kopf. Seitenansicht: zwei Köpfe als Rechtecke, Griff dazwischen */
X.registerGear("kurzhantel_steil", {
  layer:"front",
  svg:function(P){
    var G = P.G, x = G.x + 3, y0 = G.y - 10;
    return '<rect class="x2-cutf" x="' + f1(x - 11.4) + '" y="' + f1(y0 - 1.4) + '" width="22.8" height="34.8" rx="3"/>' +
      '<rect class="x2-db" x="' + f1(x - 10) + '" y="' + f1(y0) + '" width="20" height="9.5" rx="2.6"/>' +
      '<rect class="x2-db" x="' + f1(x - 10) + '" y="' + f1(y0 + 22.4) + '" width="20" height="9.5" rx="2.6"/>' +
      '<rect class="x2-dbh" x="' + f1(x - 2.4) + '" y="' + f1(y0 + 9.5) + '" width="4.8" height="12.9"/>';
  },
  anchors:function(P){ return [{n:"Hand erreicht die Hantel", d:P.clamp.arm}]; }
});

/* Flache Bank (Seitenansicht). g: x:[x0, x1] Länge im Bild (quer zur Blickrichtung stehende Bank: schmale Seite ca. 30 Einheiten), h Höhe der Oberkante über dem Boden, kontakt: Liste der Auflagen
   {t:"fuss", s:"far"|"near"} Rist liegt auf der Bank | {t:"punkt", pt:"far.W", r:3} Punkt (mit Abstand r unter dem Körperpunkt) liegt auf der Oberkante */
X.registerGear("bank", {
  layer:"back",
  svg:function(P, g){
    var x0 = g.x[0], x1 = g.x[1], top = XM.FLOOR - (g.h || 44), d = g.dick || 8, cx = (x0 + x1)/2, s = "";
    if(g.beine !== "keine"){
      if(g.lang) s += '<rect class="x2-benchl" x="' + f1(x0 + 6) + '" y="' + f1(top + d) + '" width="5" height="' + f1(XM.FLOOR - top - d) + '"/><rect class="x2-benchl" x="' + f1(x1 - 11) + '" y="' + f1(top + d) + '" width="5" height="' + f1(XM.FLOOR - top - d) + '"/>';
      else s += '<rect class="x2-benchl" x="' + f1(cx - 3) + '" y="' + f1(top + d) + '" width="6" height="' + f1(XM.FLOOR - top - d) + '"/><rect class="x2-benchl" x="' + f1(cx - 11) + '" y="' + f1(XM.FLOOR - 4) + '" width="22" height="4" rx="1.5"/>';
    }
    return s + '<rect class="x2-bench" x="' + f1(x0) + '" y="' + f1(top) + '" width="' + f1(x1 - x0) + '" height="' + d + '" rx="3"/>';
  },
  anchors:function(P, g){
    var r = [], top = XM.FLOOR - (g.h || 44);
    (g.kontakt || []).forEach(function(c){
      var y, x;
      if(c.t === "fuss"){ var far = c.s === "far", A = far ? P.far.A : P.A; y = U.shoeLow(A, far ? P.far.fr : P.fr); x = A.x - 8; }
      else { var q = U.jointPt(P, c.pt); y = q.y + (c.r || 0); x = q.x; }
      var out = Math.max(0, g.x[0] - x, x - g.x[1]);
      r.push({n:c.n || "Auflage auf der Bank", d:Math.abs(y - top) + out});
    });
    return r;
  }
});

/* ---------- Datensätze ---------- */
var D = X.data;

/* ----- Goblet Squat ----- */
X.registerData("Goblet Squat", {
  texte:"exvis2.goblet", ansicht:"seite",
  geraet:[{t:"boden"}, {t:"kurzhantel_steil"}],
  stand:"frei", last:.2,                                    /* Rechnung: eine Hantel zu 15 kg bei 75 kg Körpergewicht (Annahme der Prüfung, keine Empfehlung) */
  keys:[
    {u:0, p:{s:2, k:4, th:0, r:0, n:0, a:0, e:150}},
    {u:1, p:{s:28, k:118, th:30, r:0, n:0, a:16, e:150}}
  ],
  takt:[2600, 500, 1800, 700],
  phasen:{ruhe:[{bis:.02, k:"start"}, {bis:.98, k:"mitte"}, {bis:1.01, k:"ende"}], lauf:["ab", "halten", "auf", "oben"], knoepfe:[{u:0, k:"start"}, {u:.5, k:"mitte"}, {u:1, k:"ende"}]},
  steigt:"ab",
  muskeln:["quadrizeps", "gesaess"],
  werte:["knie", "rumpf"],
  legende:["muskeln", "ruecken", "weg.h1"],
  fuehrung:{ruecken:true, blick:true, weg:"G"},
  punkte:[
    {ort:{j:"G", von:[11, -2], nach:[34, -9], ziel:"G"}},
    {ort:{j:"E", von:[5, 3], nach:[36, 10], ziel:"E"}},
    {ort:{j:"sp4", rueck:[11, 30], ziel:"sp4"}},
    {ort:{j:"K", von:[7, 3], nach:[36, 36], ziel:"K"}},
    {ort:{j:"A", von:[-8, -2], nach:[-36, -12], ziel:"A"}}
  ],
  ablauf:[{a:true}, {a:false}, {a:false}, {a:false}],
  tiefe:true, einstellung:false,
  fehler:[
    {pose:{s:28, k:118, th:48, r:0, n:0, a:28, e:150}, mark:{ring:{j:"sp2", r:17}}, gelenk:"th", ref:1},
    {pose:{s:28, k:118, th:30, r:0, n:0, a:48, e:70}, mark:{ring:{j:"G", r:13}, pfeil:{j:"G", dx:-4, dy:20, l:16, dir:"w"}}, gelenk:"G", ref:1},
    {pose:{s:32, k:134, th:32, r:34, n:0, a:20, e:150}, bad:true, mark:{ring:{j:"sp1", r:16}}, gelenk:"r", ref:1}
  ],
  abbruch:{n:4, note:true},
  /* Belege (Quellen-Index: ACE 0, NASM-Bibliothek 1, NASM-Blog 2, Human Kinetics 3, Training & Conditioning 4). Fundstellen: docs/design-2.0/BELEGE-EXVIS2.md */
  belege:{"punkt.1":[0, 1], "punkt.2":[0], "punkt.3":[0, 1, 4], "punkt.4":[1, 2], "punkt.5":[1, 4],
    "ablauf.1":[0, 1, 2, 3], "ablauf.2":[0, 1, 3], "ablauf.3":[1, 3], "ablauf.4":[0, 1, 4],
    "tiefe":[0, 1, 2, 4], "fehler.1":[1, 2], "fehler.2":[0, 1], "fehler.3":[2],
    "abbruch.1":"regel", "abbruch.2":"regel", "abbruch.3":[1, 2], "abbruch.4":"regel", "abbruch.note":[2]},
  quellen:[
    {url:"https://acefitness.org/education-and-resources/lifestyle/exercise-library/362/goblet-squat", org:true},
    {url:"https://www.nasm.org/resource-center/exercise-library/goblet-squat", org:true},
    {url:"https://www.nasm.org/resource-center/blog/training/how-to-perform-goblet-squats", org:true},
    {url:"https://us.humankinetics.com/blogs/excerpt/how-to-do-a-goblet-squat", org:false},
    {url:"https://training-conditioning.com/article/starting-with-the-goblet", org:false}
  ],
  hinweis:"person",
  abweichung:true, rechnung:true,
  abgenommen:true, abnahme:"Opus, Nachprüfung Commit ad1ded7, 12.11.2026 (docs/TESTREPORT.md)"
});

/* ----- Ausfallschritte (Schrittstellung: aus der Schrittstellung nach unten und wieder hoch; vorderes Bein = nahe Seite, hinteres Bein = ferne Seite, Ballenstand) ----- */
var LUNGE_FAR = {x:-98, toe:true, fr:60};
X.registerData("Ausfallschritte", {
  texte:"exvis2.lunge", ansicht:"seite",
  geraet:[{t:"boden", knieFrei:true, fern:"boden"}, {t:"kurzhantel", am:"frei"}],
  stand:"spreiz", last:.27, vbErr:[26, 28, 228, 186],                                 /* Rechnung: zwei Hanteln zu je 10 kg bei 75 kg Körpergewicht (Annahme der Prüfung, keine Empfehlung) */
  keys:[
    {u:0, p:{s:-17.3, k:27.3, th:2, r:0, n:0, a:0, e:0, far:{leg:LUNGE_FAR}}},
    {u:1, p:{s:0, k:90, th:2, r:0, n:0, a:0, e:0, far:{leg:LUNGE_FAR}}}
  ],
  takt:[2400, 500, 1800, 700],
  phasen:{ruhe:[{bis:.02, k:"start"}, {bis:.98, k:"mitte"}, {bis:1.01, k:"ende"}], lauf:["ab", "halten", "auf", "oben"], knoepfe:[{u:0, k:"start"}, {u:.5, k:"mitte"}, {u:1, k:"ende"}]},
  steigt:"ab",
  muskeln:["quadrizeps", "gesaess"],
  werte:["knie_vorn", "rumpf", "absenk"],
  legende:["muskeln", "ruecken", "weg.kh"],
  fuehrung:{ruecken:true, blick:true, weg:"G"},
  punkte:[
    {ort:{j:"sp4", rueck:[11, 30], ziel:"sp4"}},
    {ort:{j:"K", von:[7, 0], nach:[32, -6], ziel:"K"}},
    {ort:{j:"H", von:[-5, -2], nach:[-33, 1], ziel:"H"}},
    {ort:{j:"far.K", von:[-6, 5], nach:[-38, -28], ziel:"far.K"}},
    {ort:{j:"G", von:[4, -4], nach:[32, -32], ziel:"G"}}
  ],
  ablauf:[{a:false}, {a:false}, {a:true}, {a:true}],
  tiefe:true, einstellung:false,
  fehler:[
    {pose:{s:0, k:90, th:40, r:0, n:0, a:10, e:0, far:{leg:LUNGE_FAR}}, mark:{ring:{j:"sp2", r:17}}, gelenk:"th", ref:1},
    {pose:{s:28, k:111, th:2, r:0, n:0, a:0, e:0, far:{leg:{x:-62, toe:true, fr:60}}}, mark:{ring:{j:"K", r:13}, pfeil:{j:"K", dx:8, dy:-16, l:16, dir:"o"}}, gelenk:"s", ref:1}
  ],
  abbruch:{n:4, note:true},
  belege:{"punkt.1":[0, 1, 2, 3, 5, 6], "punkt.2":[1, 3, 4, 5], "punkt.3":[1, 2, 3, 4, 5], "punkt.4":[0, 1, 4], "punkt.5":[0],
    "ablauf.1":[0], "ablauf.2":[0, 1, 3, 5], "ablauf.3":[0, 1, 2, 3, 4], "ablauf.4":[0, 4],
    "tiefe":[0, 1, 2, 3, 5], "fehler.1":[3, 5], "fehler.2":[1, 3, 5, 6],
    "abbruch.1":[3], "abbruch.2":"regel", "abbruch.3":"regel", "abbruch.4":"regel", "abbruch.note":[3, 4]},
  quellen:[
    {url:"https://acefitness.org/education-and-resources/lifestyle/exercise-library/363/lunge", org:true},
    {url:"https://ucalgary.ca/shred-injuries/all-sports/ice-hockey/lunges", org:true},
    {url:"https://iris.hattiesburgclinic.com/patadv/exkit/Strength%20Training/English/0250000316fgt13m_English.html", org:true},
    {url:"https://health.clevelandclinic.org/lunges-muscles-worked", org:true},
    {url:"https://www.uvmhealth.org/wellness-prevention/health-resources-tools/LD_3738994", org:true},
    {url:"https://dxpprod.nsca.com/contentassets/24dd7222ed1b4caeb8a0a46b81bd11f3/ptq-4.4.9-the-undervalued-lunge.pdf", org:true},
    {url:"https://www.acefitness.org/education-and-resources/lifestyle/exercise-library/94/forward-lunge/", org:true},
    {url:"https://nfpt.com/12-common-exercise-form-mistakes/", org:true}
  ],
  hinweis:"person",
  abweichung:true, rechnung:true,
  abgenommen:true, abnahme:"Opus, Nachprüfung Commit ad1ded7, 12.11.2026 (docs/TESTREPORT.md)"
});

/* ----- Bulgarian Split Squat (hinterer Fuß auf der Bank: Rist liegt auf, Schnürsenkel unten; vorderes Bein = nahe Seite) ----- */
var BSS_FAR = {x:-80, lift:39, fr:180};
X.registerData("Bulgarian Split Squat", {
  texte:"exvis2.bss", ansicht:"seite",
  geraet:[{t:"boden", knieFrei:true, fern:"frei"}, {t:"bank", x:[30, 58], h:44, kontakt:[{t:"fuss", s:"far", n:"Hinterer Fuß auf der Bank"}]}, {t:"kurzhantel", am:"frei"}],
  stand:"spreiz", vornAnteil:.75, senkrecht:true, last:.27, vbErr:[26, 28, 228, 186],        /* Rechnung: zwei Hanteln zu je 10 kg bei 75 kg Körpergewicht (Annahme der Prüfung, keine Empfehlung) */
  keys:[
    {u:0, p:{s:-10.2, k:24.2, th:2, r:0, n:0, a:0, e:0, far:{leg:BSS_FAR}}},
    {u:.25, p:{s:-3.9, k:38.3, th:4, r:0, n:0, a:0, e:0, far:{leg:BSS_FAR}}},
    {u:.5, p:{s:7.7, k:68.7, th:7, r:0, n:0, a:0, e:0, far:{leg:BSS_FAR}}},
    {u:.75, p:{s:14.6, k:97.2, th:10, r:0, n:0, a:0, e:0, far:{leg:BSS_FAR}}},
    {u:1, p:{s:15, k:105, th:12, r:0, n:0, a:0, e:0, far:{leg:BSS_FAR}}}
  ],
  takt:[2400, 500, 1800, 700],
  phasen:{ruhe:[{bis:.02, k:"start"}, {bis:.98, k:"mitte"}, {bis:1.01, k:"ende"}], lauf:["ab", "halten", "auf", "oben"], knoepfe:[{u:0, k:"start"}, {u:.5, k:"mitte"}, {u:1, k:"ende"}]},
  steigt:"ab",
  muskeln:["quadrizeps", "gesaess"],
  werte:["knie_vorn", "rumpf", "absenk"],
  legende:["muskeln", "ruecken", "weg.kh"],
  fuehrung:{ruecken:true, blick:true, weg:"G"},
  punkte:[
    {ort:{j:"sp4", rueck:[11, 30], ziel:"sp4"}},
    {ort:{j:"K", von:[7, 0], nach:[32, -6], ziel:"K"}},
    {ort:{j:"far.A", von:[-3, -8], nach:[-24, -30], ziel:"far.A"}},
    {ort:{j:"A", von:[8, 0], nach:[34, -8], ziel:"A"}},
    {ort:{j:"H", von:[6, -2], nach:[38, -30], ziel:"H"}}
  ],
  ablauf:[{a:false}, {a:false}, {a:false}, {a:false}],
  tiefe:true, einstellung:false,
  fehler:[
    {pose:{s:15, k:105, th:42, r:0, n:0, a:10, e:0, far:{leg:BSS_FAR}}, mark:{ring:{j:"sp2", r:17}}, gelenk:"th", ref:1},
    {pose:{s:32, k:122, th:12, r:0, n:0, a:0, e:0, far:{leg:BSS_FAR}}, mark:{ring:{j:"K", r:13}, pfeil:{j:"K", dx:8, dy:-16, l:16, dir:"o"}}, gelenk:"s", ref:1},
    {pose:{s:15, k:105, th:12, r:-20, n:0, a:0, e:0, far:{leg:BSS_FAR}}, bad:true, mark:{ring:{j:"sp1", r:16}}, gelenk:"r", ref:1}
  ],
  abbruch:{n:4, note:false},
  belege:{"punkt.1":[0, 1], "punkt.2":[0, 1], "punkt.3":[0, 1, 2], "punkt.4":[0, 1], "punkt.5":[1],
    "ablauf.1":[0, 1, 2], "ablauf.2":[0, 1], "ablauf.3":[0, 2], "ablauf.4":[0, 1],
    "tiefe":[0, 1, 2], "fehler.1":[0], "fehler.2":[1], "fehler.3":[1],
    "abbruch.1":"regel", "abbruch.2":"regel", "abbruch.3":"regel", "abbruch.4":"regel"},
  quellen:[
    {url:"https://www.nasm.org/resource-center/exercise-library/bulgarian-split-squat", org:true},
    {url:"https://nfpt.com/rear-foot-elevated-split-squats/", org:true},
    {url:"https://sfuathletics.com/sports/2011/4/11/S-C_0411110633"}
  ],
  hinweis:"person",
  abweichung:true, rechnung:true,
  abgenommen:true, abnahme:"Opus, Nachsicht Commit f3009ae, 13.11.2026 (docs/TESTREPORT.md)"
});

/* ----- Kurzhantel Rudern einarmig (nahe Seite: Standbein und ziehender Arm; ferne Seite: Knie und Hand stützen auf der Bank) ----- */
var ROW_FAR = {leg:{kneeY:154.6, shin:-84, fr:180}, arm:{hand:{x:178, y:157}}};
X.registerData("Kurzhantel Rudern einarmig", {
  texte:"exvis2.row", ansicht:"seite",
  geraet:[{t:"boden", fern:"frei"}, {t:"bank", lang:true, x:[90, 192], h:44, kontakt:[{t:"fuss", s:"far", n:"Fuß fern auf der Bank"}, {t:"punkt", pt:"far.K", r:6.4, n:"Knie fern auf der Bank"}, {t:"punkt", pt:"far.G", r:4, n:"Hand fern auf der Bank"}]}, {t:"kurzhantel", am:"frei"}],
  stand:"gestuetzt",
  keys:[
    {u:0, p:{s:4, k:22, th:78, r:0, n:0, a:0, e:0, far:ROW_FAR}},
    {u:1, p:{s:4, k:22, th:78, r:0, n:0, a:-105, e:105, far:ROW_FAR}}
  ],
  takt:[1800, 500, 2200, 700],
  phasen:{ruhe:[{bis:.02, k:"start"}, {bis:.98, k:"mitte"}, {bis:1.01, k:"ende"}], lauf:["auf", "halten", "ab", "oben"], knoepfe:[{u:0, k:"start"}, {u:.5, k:"mitte"}, {u:1, k:"ende"}]},
  steigt:"auf",
  muskeln:["oberer_ruecken"],
  werte:["rumpf", "ellbogen"],
  legende:["muskeln", "ruecken", "weg.kh"],
  fuehrung:{ruecken:true, blick:true, weg:"G"},
  punkte:[
    {ort:{j:"sp3", rueck:[11, 30], ziel:"sp3"}},
    {ort:{j:"S", von:[0, -8], nach:[10, -34], ziel:"S"}},
    {ort:{j:"E", von:[3, 2], nach:[38, 28], ziel:"E"}},
    {ort:{j:"W", von:[4, 4], nach:[38, 40], ziel:"W"}},
    {ort:{j:"HD", kopf:[11, 30], ziel:"HD"}}
  ],
  ablauf:[{a:false}, {a:false}, {a:false}, {a:false}],
  tiefe:true, tiefeTitel:true, einstellung:false,
  fehler:[
    {pose:{s:4, k:22, th:78, r:30, n:0, a:0, e:0, far:ROW_FAR}, bad:true, mark:{ring:{j:"sp3", r:17}}, gelenk:"r", ref:0},
    {pose:{s:4, k:22, th:78, r:0, n:-48, a:0, e:0, far:ROW_FAR}, mark:{ring:{j:"HD", r:15}}, gelenk:"n", ref:0},
    {pose:{s:4, k:22, th:78, r:-22, n:0, a:0, e:0, far:ROW_FAR}, bad:true, mark:{ring:{j:"sp3", r:17}}, gelenk:"r", ref:0}
  ],
  abbruch:{n:4, note:false},
  belege:{"punkt.1":[0, 1, 2], "punkt.2":[0, 1], "punkt.3":[0, 1, 2], "punkt.4":[1], "punkt.5":[1],
    "ablauf.1":[0, 1], "ablauf.2":[0, 1], "ablauf.3":[0, 1], "ablauf.4":[0, 1],
    "tiefe":[0, 1], "fehler.1":[0, 1, 2], "fehler.2":[1], "fehler.3":[0],
    "abbruch.1":"regel", "abbruch.2":"regel", "abbruch.3":"regel", "abbruch.4":"regel"},
  quellen:[
    {url:"https://nfpt.com/one-arm-dumbbell-rows/", org:true},
    {url:"https://nfpt.com/proper-form-for-a-one-arm-dumbbell-row/", org:true},
    {url:"https://gopurpleaces.com/sports/2009/6/8/GEN_0608091327.aspx?id=177"}
  ],
  hinweis:"person",
  abweichung:true, rechnung:false,
  abgenommen:true, abnahme:"Opus, Nachprüfung Commit ad1ded7, 12.11.2026 (docs/TESTREPORT.md)"
});
})();
