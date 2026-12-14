/* ===================================================================
   BL.exvis2 – Paket X4c-2 (docs/PLAN-EXVIS-2.md, „Bauplan X4c“, „X4c-2: Klimmzug mit Band“): Klimmzug mit Band nach NASM „Band Assisted Pull-Up“ und ACE (Fachartikel „4 Moves to Help You Master the Pull-up“, Abschnitt „Assisted Pull-up“).
   Lädt nach data/exvis2.x4c.js (der Build bindet src/data/*.js alphabetisch ein). Freigeschaltet (abgenommen:true) im letzten Commit; die Abnahme steht im Feld abnahme.
   Zuordnung (X4c-E26, eigene Auslegung der App): ACE sagt „Perform a standard pull-up …“; Griff, Haltung, Weg, Höhe, Atmung und Warnungen stehen deshalb wie im Blatt „Klimmzug“. Dazu kommt das Band.
   Figur (X4c-E30): Schlüsselstellungen, Takt, Phasen, Muskeln, Werte, Führung, Bildausschnitt und die drei Fehlposen werden aus X.data["Klimmzug"] tief kopiert, nicht abgeschrieben.
   Neuer Baustein (Seitenansicht, hinter der Figur):
     band  Schlaufe von der Stange zum nahen Fuß, von der Seite als eine gerade Linie von der Stangenachse zu einem Punkt unter der vorderen Hälfte der Sohle des nahen Schuhs (4 Einheiten vor der Mitte), dazu ein kurzes Stück unter der Sohle (die Schlaufe, in der der Fuß steht).
           g: x, y Stangenachse (wie der Baustein klimmzugstange), kopf Radius des Kopfes für die Prüfung (Vorgabe 10,6), dx, dy Verschiebung des unteren Endes (nur für Mutationstests; Vorgabe 0).
           Farbe: Token --dv (App), per style-Attribut gesetzt, damit exvis2.js und seine Stilvorlage unverändert bleiben.
           Anker (alle Phasen, auch Fehlbilder): oberes Ende an der Stange (Abstand Hand G zur Stangenachse, unter 1,5); unteres Ende an der Sohle des nahen Schuhs (unter 1,5 zur Strecke der Sohle am tiefsten Punkt);
           die Linie läuft nicht durch den Kopf (Abstand Kopfmitte zur Linie mindestens Kopfradius plus 1; Abweichung 0 = erfüllt, sonst über 1,5).
   Schemawerte (Grundform, kein Hersteller, kein Satz im Text hängt an ihnen): Strichstärke, Länge der Schlaufe unter der Sohle.
   Belege je Aussage mit Fundstelle: docs/design-2.0/BELEGE-EXVIS2.md, Abschnitt „Paket X4c-2: Klimmzug mit Band“. Texte: i18n/parts/exvis2.*.json (Schlüssel exvis2.kband.*)
   =================================================================== */
(function(){
"use strict";
var X = window.BL && window.BL.exvis2; if(!X || !X.registerData) return;
var XM = X.model, U = X.util, f1 = U.f1;
var base = X.data["Klimmzug"]; if(!base) return;

/* ---------- Gerätebaustein ---------- */
var SOLE = {x:10.5, y:7};   /* unteres Ende des Bandes gegenüber dem Fußgelenk: unter der vorderen Hälfte der Sohle (Schuh: Sohle von x-8 bis x+21, y+7; fr ist im Hang 0). Nachtrag X4c-E43 (GB-8): 4 Einheiten weiter vorn als die Mitte (6,5), damit die Linie vor Hüfte und Oberschenkel liegt */
function bandEnd(P, g){ return {x:P.A.x + SOLE.x + (g.dx || 0), y:P.A.y + SOLE.y + (g.dy || 0)}; }
function segDist(q, a, b){ var dx = b.x - a.x, dy = b.y - a.y, l2 = dx*dx + dy*dy, t = l2 ? Math.max(0, Math.min(1, ((q.x - a.x)*dx + (q.y - a.y)*dy)/l2)) : 0; return XM.dist(q, {x:a.x + t*dx, y:a.y + t*dy}); }
X.registerGear("band", {
  layer:"back",
  svg:function(P, g){
    var a = {x:g.x, y:g.y}, e = bandEnd(P, g), y2 = e.y + 2.4, st = 'fill="none" stroke-linecap="round" stroke-linejoin="round" style="stroke:var(--dv)"';
    return '<path d="M' + f1(a.x) + ' ' + f1(a.y) + 'L' + f1(e.x) + ' ' + f1(e.y) + '" stroke-width="3" ' + st + '/>' +   /* beide Stränge von der Seite hintereinander: eine Linie */
      '<path d="M' + f1(e.x - 12) + ' ' + f1(y2) + 'H' + f1(e.x + 12) + '" stroke-width="3" ' + st + '/>';   /* Schlaufe unter der Sohle */
  },
  anchors:function(P, g){
    var hr = g.kopf || 10.6, a = {x:g.x, y:g.y}, e = bandEnd(P, g), dk = segDist(P.HD, a, e);
    var lo = U.shoeLow(P.A, P.fr), sole = segDist(e, {x:P.A.x - 8, y:lo}, {x:P.A.x + 21, y:lo});   /* Abstand des unteren Endes zur Sohle (Strecke vom hinteren bis zum vorderen Ende, am tiefsten Punkt) */
    return [{n:"Band oben an der Stange", d:XM.dist(P.G, a)},
      {n:"Band unten an der Sohle", d:sole},
      {n:"Band läuft nicht durch den Kopf", d:dk >= hr + 1 ? 0 : 1.5 + (hr + 1 - dk)}];
  }
});

/* ---------- Klimmzug mit Band ---------- */
var c = JSON.parse(JSON.stringify(base)), bar = c.geraet.filter(function(g){ return g.t === "klimmzugstange"; })[0];
var geraet = [c.geraet[0], {t:"band", x:bar.x, y:bar.y}, bar];   /* Band vor der Stange zeichnen: die Stange liegt über dem oberen Ende */
c.geraet.forEach(function(g, i){ if(i > 0 && g !== bar) geraet.push(g); });

X.registerData("Klimmzug mit Band", {
  texte:"exvis2.kband", ansicht:c.ansicht, vb:c.vb, vbErr:c.vbErr,
  geraet:geraet,
  stand:c.stand, linear:c.linear, keys:c.keys, takt:c.takt, phasen:c.phasen, steigt:c.steigt,
  muskeln:c.muskeln, werte:c.werte, legende:c.legende, fuehrung:c.fuehrung,
  punkte:[
    {ort:{j:"A", von:[11, 4], nach:[41, -8], ziel:"A"}},                    /* 1 Band: Spitze an der Schlaufe unter dem Schuh des nahen Fußes */
    {ort:{j:"G", von:[4, -2], fest:[190, 0], ziel:"G"}},                   /* 2 Griff (wie Klimmzug 1) */
    {ort:{j:"S", von:[-4, 0], nach:[-28, 8], ziel:"S"}},                   /* 3 Schulter (wie Klimmzug 2) */
    {ort:{j:"sp2", von:[8, 0], nach:[36, 14], ziel:"sp2"}},                /* 4 Bauch (wie Klimmzug 3) */
    {ort:{j:"HD", von:[-6, -4], nach:[-30, -4], ziel:"HD"}}                /* 5 Kopf (wie Klimmzug 5) */
  ],
  ablauf:c.ablauf, tiefe:true, einstellung:true,
  fehler:c.fehler,
  abbruch:{n:4, note:false},
  belege:{"punkt.1":[0, 1], "punkt.2":[0, 2, 4], "punkt.3":[0, 1, 2, 3, 4], "punkt.4":[0, 2, 3, 4], "punkt.5":[2, 3, 4],
    "ablauf.1":[0, 1, 2, 4], "ablauf.2":[0, 2, 3], "ablauf.3":[0, 2, 4], "ablauf.4":[0, 2, 4],
    "tiefe":[0, 2, 3, 4], "einst":[0, 1],
    "fehler.1":[0, 2, 3, 4], "fehler.2":[0, 2, 3, 4], "fehler.3":[2, 4],
    "abbruch.1":"regel", "abbruch.2":"regel", "abbruch.3":"regel", "abbruch.4":"regel"},
  quellen:[
    {url:"https://www.nasm.org/resource-center/exercise-library/band-assisted-pull-up", org:true},
    {url:"https://www.acefitness.org/resources/pros/expert-articles/5565/4-moves-to-help-you-master-the-pull-up", org:true},
    {url:"https://www.acefitness.org/resources/everyone/exercise-library/191/pull-ups/", org:true},
    {url:"https://www.nasm.org/exercise-library/pull-up", org:true},
    {url:"https://www.nfpt.com/?p=10925", org:true}
  ],
  hinweis:"person",
  abweichung:true, bildnote:true, rechnung:false,
  abgenommen:true, abnahme:"Opus, Abnahme X4c-2 vom 16.11.2026 (docs/TESTREPORT.md, Abschnitt „Abnahme X4c-2: Klimmzug mit Band (16.11.2026)“)"
});
})();
