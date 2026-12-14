/* ===================================================================
   BL.exvis – Übungs-Visualisierung (Strichfiguren, Technikzeilen; die Körperkarte kommt aus BL.bodymap, siehe Block unten)
   Besitzer: WP-E (PLAN.md 7.6). Eigenes <script> nach dem Kern-IIFE; BL existiert bereits.

   Aufbau
   - Figuren werden aus Gelenkwinkeln berechnet (Vorwärtskinematik, Zwei-Segment-IK für Hand und Fuß), nicht von Hand gezeichnet.
     So bleiben Segmentlängen konstant, Hände greifen das Gerät und Füße stehen auf dem Boden.
   - Jede Vorlage hat zwei Keyframes (A = Start, B = Ende). Die Animation tastet die Pose in 9 Stufen ab (Winkel interpolieren,
     Position neu rechnen) und schreibt sie als CSS-@keyframes für die Pfadgeometrie (d:path()). Endpose = statischer Zustand
     (prefers-reduced-motion schaltet die Animation ab).
   - Seitenansicht (Figur blickt nach rechts, Winkel in Grad: 0 = rechts, 90 = unten, -90 = oben) und Frontansicht (Seitheben, Abduktion …).
   - BL.exvis.check(J) prüft Gelenkwinkel gegen anatomische Grenzen (wird vom Test für beide Keyframes aufgerufen).
   - Hinweis (BF-Hinweis, 15.11.2026): Ein MAP-Eintrag kann h:{titel,text,quelle} tragen; resolve gibt ihn als hinweis zurück (sonst null), html zeichnet
     ihn als Block <div class="xv-hw" data-xv-hinweis="schulter"> unter der Bühne. Heute zwei: „Butterfly“ (ACE, Abschnitt „Pec Deck“) und „Aufrechtes Rudern Kabel“ (ACE, Abschnitt „Upright row“); docs/design-2.0/BELEGE-EXVIS2.md.
     H6 (19.11.2026): Heute fünf; dazu „Beinstrecker“ (Titel „Hinweis zum Knie“; ACE, Abschnitt „Seated Leg Extension“, und NSCA 2017), „Adduktoren“ und „Abduktoren“ (Titel „Hinweis zum unteren Rücken“; ACE, Abschnitt „Seated Hip Adduction/Abduction“; Adduktoren zusätzlich NSCA 2017); docs/PLAN-EXVIS-2.md, Bauplan H6.
   =================================================================== */
/* ==== BL.bodymap (Anfang) ====================================================================================
   BL.bodymap – anatomische Muskelkarte (Vorder- und Rückansicht, Mann und Frau) für Muskel-Spiegel und Übungs-Sheet.
   Besitzer: WP-E. Eigene IIFE, abhängig nur von window.BL (BL.config.get() für das Profil ist optional).
   Der Block steht zwischen den Markierungen „BL.bodymap (Anfang)“ und „BL.bodymap (Ende)“ und lässt sich unverändert
   in eine eigene Datei src/data/bodymap.js verschieben, sobald build/build.mjs sie einbindet.

   Aufbau
   - Geometrie: Jede Fläche ist eine Liste von Stützpunkten (Zeichenkette "x y, x y!, …", „!“ = scharfe Ecke), die zu einem geschlossenen
     Bezier-Pfad geglättet wird (Tangente = Winkelhalbierende der Nachbarsehnen, Grifflänge = ein Drittel der Sehne).
     Gliedmaßen haben Koordinatensysteme (t entlang der Achse, u quer: +1 außen, −1 innen), damit Muskeln auf Arm und Bein
     anliegen und nicht verrutschen. Gezeichnet wird nur die Hälfte links vom Betrachter, die rechte Hälfte ist gespiegelt.
   - Die Frau entsteht aus denselben Stützpunkten durch eine Breitenverzerrung entlang der Körperhöhe (Schultern schmal, Taille,
     Hüfte breit) plus eigene Punkte für die Brustform.
   - Jede Fläche gehört zu genau einer der 12 App-Gruppen oder ist neutral (keine Gruppe, grau).
   Schnittstelle: BL.bodymap = { REGIONS, GROUPS, svg(view, values, opts), html(values, opts), figur(), css, levelClass }
   ============================================================================================================ */
(function(){
"use strict";
var BL = window.BL = window.BL || {};
var CX = 110, VBW = 220, VBH = 440;
var GROUPS = ["Brust","Schultern","Hintere Schulter","Bizeps","Trizeps","Latissimus","Oberer Rücken","Unterer Rücken","Bauch","Quadrizeps","Adduktoren","Gesäß","Beinbeuger"];

function r1(v){ return Math.round(v*10)/10; }
function esc(s){ return String(s==null?"":s).replace(/[&<>"]/g,function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]; }); }

/* Zwischenwert einer Stationsliste [[t,w],…]: kubisch (Hermite mit Differenzentangenten), außerhalb gehalten */
function interp(ws,t){
  var n=ws.length; if(t<=ws[0][0]) return ws[0][1]; if(t>=ws[n-1][0]) return ws[n-1][1];
  var i=0; while(i<n-2 && t>ws[i+1][0]) i++;
  var t0=ws[i][0], t1=ws[i+1][0], y0=ws[i][1], y1=ws[i+1][1], h=t1-t0;
  var m0=i>0?(y1-ws[i-1][1])/(t1-ws[i-1][0]):(y1-y0)/h, m1=i+2<n?(ws[i+2][1]-y0)/(ws[i+2][0]-t0):(y1-y0)/h;
  var s=(t-t0)/h, s2=s*s, s3=s2*s;
  return (2*s3-3*s2+1)*y0+(s3-2*s2+s)*h*m0+(-2*s3+3*s2)*y1+(s3-s2)*h*m1;
}
/* Gliedmaßen-Koordinatensystem: Achse p0→p1, Halbbreite w(t); (t,u) → (x,y); u>0 = außen (vom Betrachter aus links) */
function mkFrame(p0,p1,ws){
  var dx=p1[0]-p0[0], dy=p1[1]-p0[1], L=Math.sqrt(dx*dx+dy*dy), ux=dx/L, uy=dy/L, nx=-uy, ny=ux;
  return function(t,u){ var w=interp(ws,t); return [p0[0]+dx*t+nx*u*w, p0[1]+dy*t+ny*u*w]; };
}
var FR = {
  ua:mkFrame([62,98],[46,172],[[-0.2,14],[0,15.5],[0.12,16],[0.3,15.2],[0.5,14.4],[0.75,12.3],[1,10.6],[1.1,10.2]]),
  fa:mkFrame([46,172],[33,232],[[0,10.6],[0.18,13.2],[0.4,12.6],[0.7,8.8],[1,6.1]]),
  th:mkFrame([85,210],[88,312],[[-0.1,22],[0,23],[0.12,23],[0.4,20.5],[0.7,17.2],[0.9,14],[1,12.4]]),
  lg:mkFrame([88,312],[86,411],[[0,12.4],[0.08,12.8],[0.28,14.5],[0.5,11.2],[0.78,8],[1,6.4]])
};

/* Stützpunkte lesen: "x y, fr:t u!, …" (fr = Koordinatensystem, „!“ = scharfe Ecke); doppelte Nachbarpunkte werden zusammengeführt */
function parse(s,fr0){
  var out=[];
  s.split(",").forEach(function(tok){
    tok=tok.trim(); if(!tok) return;
    var sh=0, fr=fr0||"a", k;
    if(tok.charAt(tok.length-1)==="!"){ sh=1; tok=tok.slice(0,-1); }
    k=tok.indexOf(":"); if(k>0){ fr=tok.slice(0,k); tok=tok.slice(k+1); }
    var a=tok.trim().split(/\s+/), x=+a[0], y=+a[1], p=fr==="a"?[x,y]:FR[fr](x,y), q=out[out.length-1];
    if(q && Math.abs(q[0]-p[0])<0.05 && Math.abs(q[1]-p[1])<0.05){ if(sh) q[2]=1; return; }
    out.push([p[0],p[1],sh]);
  });
  if(out.length>1){ var f=out[0], l=out[out.length-1]; if(Math.abs(f[0]-l[0])<0.05 && Math.abs(f[1]-l[1])<0.05){ if(l[2]) f[2]=1; out.pop(); } }
  return out;
}
/* Frau: Breite um die Mittellinie je Körperhöhe skalieren; Arme und Hände (weit außen) folgen einer eigenen, schmaleren Kurve */
var SXW=[[0,1],[52,0.94],[70,0.91],[92,0.85],[118,0.86],[146,0.87],[176,0.88],[198,0.99],[216,1.08],[240,1.09],[275,1.06],[312,1.01],[360,0.98],[440,0.97]];
var SXA=[[0,0.86],[150,0.88],[176,0.885],[232,0.9],[300,0.9]];
function warp(pts){ return pts.map(function(p){
  var off=Math.abs(p[0]-CX), w=p[1]>140?Math.max(0,Math.min(1,(off-52)/14)):0, s=interp(SXW,p[1])*(1-w)+interp(SXA,p[1])*w;
  return [CX+(p[0]-CX)*s,p[1],p[2]]; }); }
function mirror(pts){ return pts.map(function(p){ return [2*CX-p[0],p[1],p[2]]; }); }
/* geschlossener Bezier-Pfad durch die Stützpunkte */
function spline(pts){
  var n=pts.length, T=[], i, d;
  for(i=0;i<n;i++){
    var a=pts[(i+n-1)%n], b=pts[i], c=pts[(i+1)%n];
    if(b[2]){ T.push([0,0]); continue; }
    var d1x=b[0]-a[0], d1y=b[1]-a[1], d2x=c[0]-b[0], d2y=c[1]-b[1], l1=Math.sqrt(d1x*d1x+d1y*d1y)||1, l2=Math.sqrt(d2x*d2x+d2y*d2y)||1;
    var tx=d1x/l1+d2x/l2, ty=d1y/l1+d2y/l2, tl=Math.sqrt(tx*tx+ty*ty)||1;
    T.push([tx/tl,ty/tl]);
  }
  d="M"+r1(pts[0][0])+" "+r1(pts[0][1]);
  for(i=0;i<n;i++){
    var p=pts[i], q=pts[(i+1)%n], h=Math.sqrt(Math.pow(q[0]-p[0],2)+Math.pow(q[1]-p[1],2))/3, tq=T[(i+1)%n];
    d+="C"+r1(p[0]+T[i][0]*h)+" "+r1(p[1]+T[i][1]*h)+" "+r1(q[0]-tq[0]*h)+" "+r1(q[1]-tq[1]*h)+" "+r1(q[0])+" "+r1(q[1]);
  }
  return d+"Z";
}
/* offene Kurve (Faserlinien): wie spline, aber ohne Schließen */
function curve(pts){
  var n=pts.length, T=[], i, d;
  for(i=0;i<n;i++){
    var a=pts[Math.max(0,i-1)], b=pts[i], c=pts[Math.min(n-1,i+1)];
    var d1x=b[0]-a[0], d1y=b[1]-a[1], d2x=c[0]-b[0], d2y=c[1]-b[1], l1=Math.sqrt(d1x*d1x+d1y*d1y), l2=Math.sqrt(d2x*d2x+d2y*d2y);
    var tx=(l1?d1x/l1:0)+(l2?d2x/l2:0), ty=(l1?d1y/l1:0)+(l2?d2y/l2:0), tl=Math.sqrt(tx*tx+ty*ty)||1;
    T.push([tx/tl,ty/tl]);
  }
  d="M"+r1(pts[0][0])+" "+r1(pts[0][1]);
  for(i=0;i<n-1;i++){
    var p=pts[i], q=pts[i+1], h=Math.sqrt(Math.pow(q[0]-p[0],2)+Math.pow(q[1]-p[1],2))/3;
    d+="C"+r1(p[0]+T[i][0]*h)+" "+r1(p[1]+T[i][1]*h)+" "+r1(q[0]-T[i+1][0]*h)+" "+r1(q[1]-T[i+1][1]*h)+" "+r1(q[0])+" "+r1(q[1]);
  }
  return d;
}
/* Umriss einer Gliedmaße aus dem Koordinatensystem (außen entlang, innen zurück) */
function limbPts(fr,t0,t1,n,k){
  var out=[], t, i; k=k||1;
  for(i=0;i<=n;i++){ t=t0+(t1-t0)*i/n; out.push(FR[fr](t,k)); }
  for(i=n;i>=0;i--){ t=t0+(t1-t0)*i/n; out.push(FR[fr](t,-k)); }
  return out.map(function(p){ return [p[0],p[1],0]; });
}
function symPts(left){   /* linke Hälfte von oben nach unten, dazu die gespiegelte rechte Hälfte → eine Silhouette über die Mitte */
  return left.concat(mirror(left.slice().reverse()));
}

/* ---------- Hilfen zum Zusammensetzen von Flächen aus gemeinsamen Grenzlinien ---------- */
function J(){ var a=[], i; for(i=0;i<arguments.length;i++) a=a.concat(String(arguments[i]).split(",").map(function(x){ return x.trim(); }).filter(Boolean)); return a.join(", "); }
function RV(s){ return String(s).split(",").map(function(x){ return x.trim(); }).filter(Boolean).reverse().join(", "); }

/* ---------- Silhouette (gemeinsam für beide Ansichten); sym = schon über die Mitte symmetrisch, sonst wird gespiegelt ---------- */
function circlePts(cx,cy,r,n){ var o=[], i; for(i=0;i<n;i++){ var a=i*2*Math.PI/n; o.push([cx+r*Math.cos(a),cy+r*Math.sin(a),0]); } return o; }
FR.hd=mkFrame([33,230],[27,278],[[0,6.4],[0.25,8.6],[0.55,8.2],[0.85,6.2],[1,3.4]]);
function SILS(){
  var L=[];
  function add(pts,sym,o){ o=o||{}; L.push({pts:pts,sym:!!sym,fig:o.fig||null,view:o.view||null}); }
  add(symPts(parse("100 8, 93 16, 91.5 27, 93.5 39, 99 50, 106 57")),true);                                  /* Kopf */
  add(symPts(parse("101 46, 100.5 60, 98 72")),true);                                                         /* Hals */
  add(symPts(parse("103 61, 94 64, 84 69, 73 75, 63 81!, 61.5 90, 66.5 104, 68.3 122, 68.6 140, 70.4 160, 73.4 178, 72.3 194, 66.5 203, 62 212, 60.5 219, 68 230, 90 233, 104 234")),true);   /* Rumpf */
  add(parse(J(RV(PD),LBW)),false,{fig:"w",view:"f"});                                                            /* Brustform (Frau, Vorderansicht) */
  add(circlePts(62,98,16,10));                                                                                /* Schulter */
  add(limbPts("ua",-0.1,1.06,10,1.1));                                                                            /* Oberarm */
  add(limbPts("fa",-0.04,1,8,1.12));                                                                               /* Unterarm */
  add(limbPts("hd",-0.05,1,8,1.05));                                                                               /* Hand */
  add(parse("0.15 1.0, 0.3 1.7, 0.5 1.8, 0.62 1.2, 0.4 0.9","hd"));                                           /* Daumen (außen, Handfläche nach vorn) */
  add(limbPts("th",-0.06,1.04,10,1.08));                                                                           /* Oberschenkel */
  add(limbPts("lg",-0.04,1.03,10,1.1));                                                                           /* Unterschenkel */
  add(parse("80 407, 93 407, 95 418, 97 428, 93 433, 80 433, 70 431, 68 424, 73 416"));                       /* Fuß */
  return L;
}

/* ---------- gemeinsame Grenzen (Rumpf/Schulter, absolute Koordinaten; ua: = Oberarm-Koordinaten) ---------- */
var TD  = "74 87!, 66 85, 64.5 83.5!";                                            /* Schlüsselbein-Ende → Schulterecke (Akromion) */
var DV  = "64.5 83.5!, ua:0.1 0.25, ua:0.3 0.4, ua:0.5 0.62!";                    /* Trennlinie vorderer/hinterer und seitlicher Deltateil → Ansatzspitze */
var AB  = "ua:0.5 0.62!, ua:0.42 0.3, ua:0.34 -0.1, 68 116!";                      /* vordere Deltagrenze → Ende des Brustmuskels */
var PL  = "68 116!, 70 106, 73 96, 74 87!";                                        /* Seitenrand des Brustmuskels nach oben */
var DVB = "64.5 83.5!, ua:-0.02 0.45, ua:0.12 0.62, ua:0.3 0.68, ua:0.5 0.62!";                    /* Rückansicht: hinterer Deltateil größer, seitlicher nur als Streifen */
var LT  = "64.5 83.5!, 58 85, ua:0.0 0.8, ua:0.12 1.0, ua:0.28 1.0, ua:0.42 0.95, ua:0.46 0.8, ua:0.5 0.62!";   /* Außenrand des seitlichen Deltateils */
var CLP = "108.5 90!, 100 87.5, 90 86, 82 87.5, 74 87!";                          /* Brustmuskel oben (Schlüsselbeinlinie) */
var PD  = "68 116!, 84 112.5, 98 108, 108.5 105.5!";                              /* Trennlinie oberer/unterer Brustmuskel */
var LB  = "67 122!, 71 130, 80 138!, 94 142, 108.5 141!";                         /* Unterrand des Brustmuskels */
var LBW = "66 124!, 67 132, 71 140, 79 146, 90 148.5, 100 147, 106 143, 108.5 139!";   /* Unterrand bei der Frau (angedeutete Brustform) */
var ST  = "80 138!, 76 141, 83 147!, 77 150, 84 156!, 78 159, 82 165!";           /* Sägezähne: Grenze Sägemuskel / schräger Bauchmuskel */
var RB  = "91 142!, 91 144, 90.5 152, 90.8 160, 91 163, 91 170, 91.4 177.5, 91.6 182, 92.2 189, 93.5 196, 94.5 199, 96 205, 99 211!";  /* Seitenrand des geraden Bauchmuskels */

/* ---------- Muskelflächen: [id, Name, Gruppe|null, Ansicht, Stützpunkte, Standard-Koordinatensystem, Frau-Punkte (optional)] ---------- */
var UM  = "64 83!, 70 88, 82 91, 95 94, 108.5 97!";                               /* Trapez oben | Mitte */
var ML  = "68 92, 74 96, 84 101, 91 105!, 101 111, 108.5 117!";                   /* Trapez Mitte | unten, Schulterblattgräte */
var LE  = "94 118, 99 133, 104 150, 108.5 172!";                                  /* Seitenrand des unteren Trapez */
var T1  = "69.5 101!, 74 108, 80 115, 89 121, 97 128!";
var T2  = "68.5 112!, 73.5 117, 82 123, 91 130, 100 137!";
var B3  = "66 123!, 74 128, 83 135, 92 141, 103 147!";
var MB  = "103 147!, 101 156, 99 168, 98 182, 98 196!";
var GMT = "66 207!, 69 202, 78 200, 88 200, 98 203!";
var G2  = "93 212, 83 217, 73 219, 66 214!";
var DV2 = "0.34 -0.15!, 0.5 0.0, 0.7 0.04, 0.9 -0.06, 0.97 -0.25!";
var FD  = "0.0 0.1!, 0.25 0.15, 0.5 0.12, 0.8 0.05, 0.98 0.0!";                      /* Unterarm: Trennlinie außen | innen */
var SUP = "-0.03 0.9!, 0.18 0.45, 0.4 -0.05, 0.62 -0.37, 0.85 -0.68, 0.97 -0.9!";   /* Schneidermuskel: obere Kante */
var SLO = "0.97 -0.9!, 0.8 -0.86, 0.62 -0.62, 0.4 -0.3, 0.18 0.15, -0.03 0.6!";      /* untere Kante */
var GC  = "0.8 -0.86!, 0.55 -0.72, 0.3 -0.7, 0.0 -0.7!";                              /* Adduktoren | Gracilis */
var RFL = "0.1 0.62!, 0.3 0.52, 0.55 0.42, 0.8 0.32, 0.95 0.15!";                     /* gerader Schenkelmuskel: Außenrand */
var HG  = "0.37 0.05!, 0.5 0.05, 0.75 0.03, 0.97 0.0!";                               /* Beinbeuger: Mittelfurche */
var IBD = "0.28 0.65!, 0.5 0.62, 0.75 0.58, 0.95 0.5!";                               /* Beinbeuger | Tractus */
var SMD = "0.31 -0.58!, 0.5 -0.62, 0.75 -0.6, 0.93 -0.45!";
var TOPB= "0.2 1.0!, 0.24 0.85, 0.28 0.65!, 0.33 0.4, 0.36 0.15, 0.37 0.05!, 0.37 -0.1, 0.35 -0.35, 0.31 -0.58!, 0.27 -0.8, 0.22 -1.0!";   /* Gesäßfalte (Oberschenkel-Koordinaten) */                           /* Halbsehnen | Gracilis */
var TIBL= "0.12 0.4, 0.3 0.52, 0.52 0.44, 0.7 0.28, 0.84 0.1!";

var DEF = [
/* ===== Vorderansicht ===== */
["scm","Kopfwender (Hals)",null,"f","92 47!, 96 49, 101 58, 106 72, 108.5 80!, 105 82, 99 74, 94 62, 91.5 52"],
["trapf","Trapez (oberer Anteil)","Oberer Rücken","f",J("100 61!, 94 64, 84 70, 73 76, 64 82!, 66 85, 74 87!, 82 87.5, 90 86, 97 83!, 98 72")],
["delta_a","Deltamuskel (vorderer Anteil)","Schultern","f",J(TD,DV,AB,PL)],
["delta_l","Deltamuskel (seitlicher Anteil)","Schultern","f",J(LT,RV(DV))],
["pec_c","Großer Brustmuskel (oberer Teil)","Brust","f",J(CLP,RV(PL),PD)],
["serr","Vorderer Sägemuskel","Bauch","f",J("67 122!, 71 130",ST,"74.5 167, 72.5 160, 71.2 148, 70.3 134")],
["obl","Äußerer schräger Bauchmuskel","Bauch","f",J(ST,"82 165!, 74.5 167, 75.3 176, 75.2 185, 73.5 192!, 69.5 200, 66 206!, 72 207.5, 80 209, 90 211, 99 211!",RV(RB),"91 142!, 86 140.5")],
["ab1","Gerader Bauchmuskel (Segment 1)","Bauch","f","108.5 144!, 100 142.5, 91 144!, 90.5 152, 90.8 160!, 100 161, 108.5 160!"],
["ab2","Gerader Bauchmuskel (Segment 2)","Bauch","f","108.5 163!, 100 163.5, 91 163!, 91 170, 91.4 177.5!, 100 178.5, 108.5 177.5!"],
["ab3","Gerader Bauchmuskel (Segment 3)","Bauch","f","108.5 183!, 100 182.5, 91.6 182!, 92.2 189, 93.5 196!, 101 196.5, 108.5 196!"],
["ab4","Gerader Bauchmuskel (Segment 4)","Bauch","f","108.5 199!, 101 199, 94.5 199!, 96 205, 99 211!, 104 213, 108.5 213!"],
["pec_s","Großer Brustmuskel (unterer Teil)","Brust","f",J(RV(PD),LB),"a",J(RV(PD),LBW)],
["bic","Zweiköpfiger Oberarmmuskel (Bizeps)","Bizeps","f","a:68 116!, 0.4 -0.74, 0.6 -0.7, 0.8 -0.55, 0.93 -0.3!, 0.97 -0.1!, 0.92 0.12, 0.78 0.38, 0.62 0.5, 0.5 0.62!, 0.42 0.3, 0.34 -0.1","ua"],
["brach","Oberarmmuskel (Brachialis)","Bizeps","f","0.5 0.62!, 0.62 0.5, 0.78 0.38, 0.92 0.12, 0.97 -0.1!, 0.98 0.5!, 0.93 0.9, 0.8 1.0, 0.6 1.0, 0.42 0.95, 0.46 0.8","ua"],
["tri_m","Dreiköpfiger Armstrecker (Trizeps, innen)","Trizeps","f","0.38 -0.77!, 0.5 -0.73, 0.6 -0.7, 0.8 -0.55, 0.93 -0.3!, 0.97 -0.5!, 0.85 -0.9, 0.65 -1.0, 0.5 -1.0","ua"],
["fa_lat","Unterarm (Speichenseite)",null,"f",J(FD,"0.98 0.95!, 0.7 1.0, 0.4 1.0, 0.18 1.0, 0.0 0.95!"),"fa"],
["fa_med","Unterarm (Beuger)",null,"f",J(FD,"0.98 -0.95!, 0.7 -1.0, 0.4 -1.0, 0.18 -1.0, 0.0 -0.95!"),"fa"],
["tfl","Schenkelbindenspanner",null,"f","-0.03 0.9!, -0.06 1.0, 0.05 1.0, 0.15 0.99, 0.28 0.98!, 0.2 0.8, 0.1 0.62!","th"],
["vl","Äußerer Schenkelmuskel","Quadrizeps","f",J("0.28 0.98!, 0.45 1.0, 0.7 1.0, 0.9 0.96, 1.0 0.6!, 0.95 0.15!",RV(RFL),"0.2 0.8"),"th"],
["rf","Gerader Schenkelmuskel","Quadrizeps","f",J(RFL,"0.8 0.08, 0.62 -0.04, 0.5 -0.2!, 0.4 -0.05, 0.25 0.22"),"th"],
["vm","Innerer Schenkelmuskel","Quadrizeps","f","0.5 -0.2!, 0.62 -0.04, 0.8 0.08, 0.95 0.15!, 1.0 -0.1, 0.98 -0.4, 0.92 -0.6!, 0.85 -0.68, 0.62 -0.37","th"],
["sart","Schneidermuskel",null,"f",J(SUP,SLO),"th"],
["add_l","Langer Anzieher","Adduktoren","f",J("-0.03 0.6!, 0.18 0.15, 0.4 -0.3, 0.62 -0.62",GC),"th"],
["grac","Schlanker Schenkelmuskel","Adduktoren","f",J(RV(GC),"0.9 -0.97, 0.5 -1.0, 0.2 -1.0, 0.0 -1.0!"),"th"],
["patella","Kniescheibe",null,"f","0.99 0.0, 1.01 0.28, 1.07 0.4, 1.13 0.28, 1.15 0.0, 1.13 -0.28, 1.07 -0.4, 1.01 -0.28","th"],
["tib","Schienbeinmuskel",null,"f",J("0.08 0.2!, 0.12 0.4, 0.3 0.52, 0.52 0.44, 0.7 0.28, 0.84 0.1!, 0.72 -0.04, 0.55 -0.08, 0.36 -0.1, 0.18 -0.04"),"lg"],
["per","Wadenbeinmuskel",null,"f",J("0.06 0.45!, 0.06 0.9, 0.2 1.0, 0.4 1.0, 0.58 0.97, 0.72 0.8, 0.8 0.5, 0.84 0.1!",RV(TIBL),"0.08 0.2!"),"lg"],
["gas_f","Wadenmuskel (innen)",null,"f","0.05 -0.4!, 0.06 -0.9, 0.18 -1.0, 0.36 -1.0, 0.52 -0.95, 0.64 -0.8, 0.74 -0.55, 0.8 -0.3!, 0.64 -0.35, 0.45 -0.36, 0.25 -0.4","lg"],

/* ===== Rückansicht ===== */
["neck_b","Nackenmuskulatur",null,"b","108.5 52!, 103 52, 101 60!, 103 72, 106 80, 108.5 84!"],
["trap_u","Trapez (oberer Anteil)","Oberer Rücken","b",J("101 60!, 94 64, 83 72, 71 79",UM,"108.5 84!, 106 80, 103 72")],
["trap_m","Trapez (mittlerer Anteil)","Oberer Rücken","b",J(UM,RV(ML))],
["trap_l","Trapez (unterer Anteil)","Oberer Rücken","b",J("108.5 117!, 101 111, 91 105!",LE)],
["infra","Untergrätenmuskel","Oberer Rücken","b",J("68 92!, 74 96, 84 101, 91 105!, 94 118, 97 128!",RV(T1))],
["tmin","Kleiner Rundmuskel","Oberer Rücken","b",J(T1,RV(T2))],
["tmaj","Großer Rundmuskel","Oberer Rücken","b",J(T2,RV(B3))],
["delta_p","Deltamuskel (hinterer Anteil)","Hintere Schulter","b",J(DVB,"ua:0.42 0.3, ua:0.34 -0.15, 66 123!, 68.5 112, 69.5 101, 68 92!")],
["delta_ls","Deltamuskel (seitlicher Anteil)","Schultern","b",J(LT,RV(DVB))],
["tri_lg","Trizeps (langer Kopf)","Trizeps","b",J(DV2,"0.95 -0.6, 0.8 -0.9, 0.55 -1.0, 0.35 -0.98, 0.2 -0.85!, 0.3 -0.45"),"ua"],
["tri_lat","Trizeps (seitlicher Kopf)","Trizeps","b",J("0.34 -0.15!, 0.42 0.3, 0.5 0.62!, 0.46 0.8, 0.42 0.95!, 0.6 1.0, 0.8 1.0, 0.93 0.9, 0.99 0.5!",RV(DV2)),"ua"],
["fb_lat","Unterarm (Strecker, außen)",null,"b",J(FD,"0.98 0.95!, 0.7 1.0, 0.4 1.0, 0.18 1.0, 0.0 0.95!"),"fa"],
["fb_med","Unterarm (Strecker, innen)",null,"b",J(FD,"0.98 -0.95!, 0.7 -1.0, 0.4 -1.0, 0.18 -1.0, 0.0 -0.95!"),"fa"],
["lat","Breiter Rückenmuskel","Latissimus","b",J(B3,"101 156, 99 168, 98 182, 98 196!, 90 198, 82 195, 77 188, 73.5 176, 72 160, 71 145, 70.5 134")],
["erec","Rückenstrecker (unterer Rücken)","Unterer Rücken","b",J("103 147!, 104.5 152, 108.5 172!, 108.5 200!, 98 198!, 98 182, 99 168, 101 156")],
["obl_b","Äußerer schräger Bauchmuskel","Bauch","b","72 166!, 73.5 178, 77 188, 84 195, 92 198!, 80 199, 70 200, 70 190, 71 176!"],
["glm","Mittlerer Gesäßmuskel","Gesäß","b",J(GMT,G2)],
["glx","Großer Gesäßmuskel","Gesäß","b",J("108.5 201!, 98 203!",G2,"a:64 222, th:0.2 1.0, th:0.24 0.85, th:0.28 0.65, th:0.33 0.4, th:0.36 0.15, th:0.37 0.05, th:0.37 -0.1, th:0.35 -0.35, th:0.31 -0.58, th:0.27 -0.8, th:0.22 -1.0!, a:108.5 233!")],
["bf","Zweiköpfiger Schenkelmuskel","Beinbeuger","b",J("0.28 0.65!, 0.33 0.4, 0.36 0.15, 0.37 0.05!, 0.5 0.05, 0.75 0.03, 0.97 0.0!, 0.95 0.5!, 0.75 0.58, 0.5 0.62"),"th"],
["semi","Halbsehnenmuskel","Beinbeuger","b",J("0.37 0.05!, 0.37 -0.1, 0.35 -0.35, 0.31 -0.58!, 0.5 -0.62, 0.75 -0.6, 0.93 -0.45!, 0.97 0.0!, 0.75 0.03, 0.5 0.05"),"th"],
["grac_b","Schlanker Schenkelmuskel","Adduktoren","b","0.31 -0.58!, 0.27 -0.8, 0.22 -1.0!, 0.5 -1.0, 0.75 -1.0, 0.97 -0.85!, 0.93 -0.45!, 0.75 -0.6, 0.5 -0.62","th"],
["itb","Tractus iliotibialis",null,"b","0.28 0.65!, 0.24 0.85, 0.2 1.0!, 0.5 1.0, 0.7 1.0, 0.97 0.95!, 0.95 0.5!, 0.75 0.58, 0.5 0.62","th"],
["gas_l","Wadenmuskel (außen)",null,"b","0.03 0.0!, 0.03 0.7, 0.1 1.0, 0.25 1.0, 0.42 0.8, 0.55 0.4, 0.64 0.0!, 0.45 0.03, 0.25 0.03","lg"],
["gas_m","Wadenmuskel (innen)",null,"b","0.03 0.0!, 0.25 -0.03, 0.45 -0.03, 0.64 0.0!, 0.55 -0.4, 0.42 -0.8, 0.25 -1.0, 0.1 -1.0, 0.03 -0.7","lg"],
["sol","Schollenmuskel",null,"b","0.42 0.9!, 0.55 0.45, 0.64 0.0!, 0.55 -0.45, 0.42 -0.9!, 0.6 -1.0, 0.8 -0.7, 0.9 -0.3!, 0.9 0.3!, 0.8 0.7, 0.6 1.0","lg"]
];

/* Feine Detailstriche und -punkte: [Ansicht, Stützpunkte (geschlossen), Klasse] */
var DET = [
 ["f","110 177.5, 108.4 180.5, 110 184, 111.6 180.5","bm-nv"],
 ["f","104 122, 92 120.5, 79 120","bm-fl",1],["f","103 131, 92 129, 80 126","bm-fl",1],
 ["f","80 160, 84 170, 88 179","bm-fl",1],["f","76 173, 82 183, 90 193","bm-fl",1],["f","75 187, 82 196, 92 205","bm-fl",1],
 ["b","96 190, 84 170, 74 142","bm-fl",1],["b","90 195, 80 175, 72 150","bm-fl",1],
 ["b","100 207, 90 222, 78 236","bm-fl",1],["b","104 214, 96 228, 88 240","bm-fl",1]
];

/* ---------- Modell je Figur (einmal berechnet und gemerkt) ---------- */
var MODEL = {};
function model(fig){
  if(MODEL[fig]) return MODEL[fig];
  var W = fig==="w", m = {sil:{f:[],b:[]}, reg:{f:[],b:[]}, det:{f:[],b:[]}};
  function prep(pts){ return W ? warp(pts) : pts; }
  SILS().forEach(function(s){
    if((s.fig && s.fig!==fig)) return;
    var p = prep(s.pts), d1 = spline(p), d2 = s.sym ? null : spline(mirror(p));
    (s.view ? [s.view] : ["f","b"]).forEach(function(v){ m.sil[v].push(d1); if(d2) m.sil[v].push(d2); });
  });
  DEF.forEach(function(r){
    var pts = prep(parse((W && r[6]) ? r[6] : r[4], r[5]||"a"));
    m.reg[r[3]].push({id:r[0]+"-l", n:r[1], g:r[2], d:spline(pts)});
    m.reg[r[3]].push({id:r[0]+"-r", n:r[1], g:r[2], d:spline(mirror(pts))});
  });
  DET.forEach(function(r){ var p = prep(parse(r[1],"a")), d = r[3] ? curve(p) : spline(p), q; m.det[r[0]].push({d:d, c:r[2]}); if(r[3]){ q = mirror(p); m.det[r[0]].push({d:curve(q), c:r[2]}); } });
  return (MODEL[fig] = m);
}

/* ---------- Figur: Mann/Frau nach Profil, bei „d“ oder leer nach Wahl (localStorage), sonst Mann ---------- */
var LS_KEY = "bl.bodymap.figur";
function sex(){ var g = ""; try{ g = BL.config.get().profile.geschlecht || ""; }catch(e){} return g; }
function figur(){
  var g = sex(); if(g==="m" || g==="w") return g;
  try{ var s = localStorage.getItem(LS_KEY); if(s==="m" || s==="w") return s; }catch(e){}
  return "m";
}
function wantSwitch(){ var g = sex(); return g!=="m" && g!=="w"; }

/* ---------- Stufen und Legende ---------- */
function levelClass(x){ return x<=0 ? "" : x<3 ? "l1" : x<6 ? "l2" : x<10 ? "l3" : "l4"; }
var LEGEND = [["","kaum"],["l1","niedrig"],["l2","mittel"],["l3","hoch"],["l4","sehr hoch"]];
function legendHtml(items){
  return '<ul class="bm-lg" aria-label="Legende">'+items.map(function(o){ return '<li><i class="'+(o[0]||"l0")+'"></i>'+esc(o[1])+'</li>'; }).join("")+'</ul>';
}

/* ---------- SVG einer Ansicht ---------- */
function svg(view, values, opts){
  opts = opts || {}; values = values || {};
  var fig = opts.figur || figur(), M = model(fig), lv = opts.levels || levelClass, sel = opts.sel || null, inter = !!opts.interactive;
  var vt = typeof opts.valueText==="function" ? opts.valueText : null;
  var s = '<svg class="bm bm-'+view+'" viewBox="0 0 '+VBW+' '+VBH+'" role="img" aria-label="Muskelkarte, '+(view==="f"?"Vorderansicht":"Rückansicht")+', '+(fig==="w"?"Frau":"Mann")+'" data-figur="'+fig+'">';
  var sil = M.sil[view].map(function(d){ return '<path d="'+d+'"/>'; }).join("");
  s += '<g class="bm-ring">'+sil+'</g><g class="bm-fill">'+sil+'</g>';
  var normal = "", top = "";
  M.reg[view].forEach(function(r){
    if(!r.g){ normal += '<path class="bm-n" data-p="'+r.id+'" d="'+r.d+'"><title>'+esc(r.n)+' (nicht erfasst)</title></path>'; return; }
    var v = values[r.g] || 0, lc = lv(v), isSel = sel===r.g;
    var t = '<path class="bm-a'+(lc?' '+lc:'')+(inter?' bm-i':'')+(isSel?' sel':'')+'" data-m="'+esc(r.g)+'" data-v="'+v+'" data-p="'+r.id+'" d="'+r.d+'"><title>'+esc(r.n)+', '+esc(r.g)+(vt?': '+esc(vt(r.g, v)):'')+'</title></path>';
    if(isSel) top += t; else normal += t;
  });
  s += '<g class="bm-mus">'+normal+top+'</g>';
  var det = M.det[view].map(function(o){ return '<path class="bm-d '+(o.c||"")+'" d="'+o.d+'"/>'; }).join("");
  return s + '<g class="bm-det">'+det+'</g></svg>';
}

function figsHtml(values, opts, fig){
  var o = {}; Object.keys(opts).forEach(function(k){ o[k] = opts[k]; }); o.figur = fig;
  return '<figure class="bm-fig">'+svg("f",values,o)+'<figcaption>Vorne</figcaption></figure><figure class="bm-fig">'+svg("b",values,o)+'<figcaption>Hinten</figcaption></figure>';
}
function switchHtml(fig){
  return '<div class="bm-sw" role="group" aria-label="Figur wählen">'+[["m","Mann"],["w","Frau"]].map(function(o){
    return '<button type="button" data-bmfig="'+o[0]+'" aria-pressed="'+(fig===o[0])+'">'+o[1]+'</button>'; }).join("")+'</div>';
}

/* ---------- Beide Ansichten nebeneinander mit Legende (und Umschalter Mann/Frau, wenn das Profil keine Angabe hat) ---------- */
var REG = {}, regN = 0, regKeys = [];
function html(values, opts){
  opts = opts || {}; values = values || {};
  var sw = opts.switch==null ? (!opts.figur && wantSwitch()) : !!opts.switch, fig = opts.figur || figur();
  var id = "bm"+(++regN); REG[id] = {values:values, opts:opts}; regKeys.push(id); if(regKeys.length>24) delete REG[regKeys.shift()];
  var lg = opts.legend===false ? "" : legendHtml(Array.isArray(opts.legend) ? opts.legend : LEGEND);
  return '<div class="bm-wrap'+(opts.mini?' bm-mini':'')+'" data-bmid="'+id+'">'+(opts.css===false?'':'<style>'+CSS+'</style>')+(sw?switchHtml(fig):'')+
    '<div class="bm-figs">'+figsHtml(values,opts,fig)+'</div>'+lg+'</div>';
}
/* Umschalter: ein Listener für alle Karten (auch in Shadow-Roots); baut nur die Figuren der betroffenen Karte neu */
if(typeof document!=="undefined" && !BL.__bodymapSwitch){
  BL.__bodymapSwitch = true;
  document.addEventListener("click", function(ev){
    var path = ev.composedPath ? ev.composedPath() : [ev.target], b = null, w = null, i, el;
    for(i=0;i<path.length;i++){
      el = path[i]; if(!el || !el.getAttribute) continue;
      if(!b && el.getAttribute("data-bmfig")) b = el;
      if(el.getAttribute("data-bmid")){ w = el; break; }
    }
    if(!b || !w) return;
    var f = b.getAttribute("data-bmfig"); if(f!=="m" && f!=="w") return;
    try{ localStorage.setItem(LS_KEY, f); }catch(e){}
    var rec = REG[w.getAttribute("data-bmid")], figs = w.querySelector(".bm-figs");
    if(rec && figs) figs.innerHTML = figsHtml(rec.values, rec.opts, f);
    Array.prototype.forEach.call(w.querySelectorAll("[data-bmfig]"), function(x){ x.setAttribute("aria-pressed", String(x.getAttribute("data-bmfig")===f)); });
  });
}

/* ---------- Darstellung ---------- */
var CSS =
 '.bm-wrap,.bm,.bm-lg{--bm0:#33465E;--bm1:#3F73C8;--bm2:#4A92FF;--bm3:#2DD4BF;--bm4:#B7F5DA;--bm-n:#2A3747}'+
 '.bm-wrap{display:block;color:var(--ink,#F3F4F6);font:500 12px/1.3 var(--f-ui,system-ui,sans-serif)}'+
 '.bm-sw{display:flex;justify-content:flex-end;gap:6px;margin:0 0 4px}'+
 '.bm-sw button{min-height:44px;min-width:64px;padding:0 16px;border:1.5px solid var(--line2,#374151);border-radius:999px;background:transparent;color:var(--g1,#9CA3AF);font:600 12.5px/1 var(--f-ui,system-ui,sans-serif);cursor:pointer}'+
 '.bm-sw button[aria-pressed=true]{background:var(--accent-l,rgba(59,130,246,.18));border-color:var(--accent,#3B82F6);color:var(--ink,#F3F4F6)}'+
 '.bm-figs{display:flex;justify-content:center;gap:6px}'+
 '.bm-fig{flex:1 1 0;min-width:0;max-width:170px;margin:0;text-align:center}'+
 '.bm-mini .bm-fig{max-width:92px}'+
 '.bm-fig figcaption{margin-top:2px;color:var(--g1,#9CA3AF);font:500 11.5px/1.2 var(--f-ui,system-ui,sans-serif)}'+
 '.bm{display:block;width:100%;height:auto;overflow:visible}'+
 '.bm-ring path{fill:var(--surface2,#202A37);stroke:var(--g2,#6B7280);stroke-width:2.4;stroke-linejoin:round}'+
 '.bm-fill path{fill:var(--surface2,#202A37);stroke:none}'+
 '.bm-n,.bm-a{stroke:var(--paper,#0F141B);stroke-width:1.1;stroke-linejoin:round;vector-effect:none}'+
 '.bm-n{fill:var(--bm-n)}.bm-a{fill:var(--bm0)}'+
 '.bm-a.l1{fill:var(--bm1)}.bm-a.l2{fill:var(--bm2)}.bm-a.l3{fill:var(--bm3)}.bm-a.l4{fill:var(--bm4)}'+
 '.bm-i{cursor:pointer}.bm-i:hover{stroke:var(--g1,#9CA3AF)}'+
 '.bm-a.sel{stroke:var(--ink,#F3F4F6);stroke-width:1.9}'+
 '.bm-d{fill:var(--paper,#0F141B);stroke:none;opacity:.85}.bm-d.bm-fl{fill:none;stroke:var(--paper,#0F141B);stroke-width:.8;stroke-linecap:round;opacity:.5}'+
 '.bm-lg{display:flex;flex-wrap:wrap;gap:4px 12px;justify-content:center;margin:8px 0 2px;padding:0;list-style:none;font-size:12px;color:var(--g1,#9CA3AF)}'+
 '.bm-lg li{display:inline-flex;align-items:center;gap:5px}'+
 '.bm-lg i{display:inline-block;width:12px;height:12px;border-radius:3px;background:var(--bm0);border:1px solid rgba(243,244,246,.22)}'+
 '.bm-lg i.l1{background:var(--bm1)}.bm-lg i.l2{background:var(--bm2)}.bm-lg i.l3{background:var(--bm3)}.bm-lg i.l4{background:var(--bm4)}';

var REGIONS = DEF.map(function(r){ return {id:r[0], name:r[1], group:r[2], view:r[3]}; });
BL.bodymap = {
  REGIONS:REGIONS, GROUPS:GROUPS, svg:svg, html:html, figur:figur, css:CSS, levelClass:levelClass, legend:LEGEND
};
})();
/* ==== BL.bodymap (Ende) ==================================================================================== */
(function(){
"use strict";
var BL = window.BL = window.BL || {};
var D2R = Math.PI/180, FLOOR = 182;
var L = {tor:42, ua:21, fa:19, th:32, sh:30, ft:9, hr:7.5, nk:4};

function r1(v){ return Math.round(v*10)/10; }
function pt(x,y){ return {x:x,y:y}; }
function pol(o,a,l){ return pt(o.x+Math.cos(a*D2R)*l, o.y+Math.sin(a*D2R)*l); }
function ang(a,b){ return Math.atan2(b.y-a.y,b.x-a.x)/D2R; }
function dist(a,b){ var dx=b.x-a.x, dy=b.y-a.y; return Math.sqrt(dx*dx+dy*dy); }
function norm(a){ a=a%360; if(a>180) a-=360; if(a<=-180) a+=360; return a; }
function lerp(a,b,t){ return a+(b-a)*t; }
function ease(t){ return t<.5 ? 2*t*t : 1-Math.pow(-2*t+2,2)/2; }
function esc(s){ return String(s==null?"":s).replace(/[&<>"]/g,function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]; }); }
function P(p){ return r1(p.x)+" "+r1(p.y); }
function line(){ var d="", i; for(i=0;i<arguments.length;i++) d+=(i?"L":"M")+P(arguments[i]); return d; }
function circ(c,r){ return "M"+r1(c.x-r)+" "+r1(c.y)+"a"+r+" "+r+" 0 1 0 "+(2*r)+" 0a"+r+" "+r+" 0 1 0 "+(-2*r)+" 0"; }
/* Pose zwischen A und B (Zahlen und Zahlenlisten, rekursiv) */
function lerpPose(a,b,t){
  if(typeof a==="number") return lerp(a,b,t);
  if(Array.isArray(a)) return a.map(function(v,i){ return lerpPose(v,b[i],t); });
  if(a && typeof a==="object"){ var o={}; Object.keys(a).forEach(function(k){ o[k]=lerpPose(a[k],b[k],t); }); return o; }
  return a;
}

/* Zwei-Segment-IK: Wurzel o, Ziel g, Segmentlängen a (nah) und b (fern); side +1/-1 wählt die Seite des Gelenks (im / gegen den Uhrzeigersinn von o->g) */
function ik(o,g,a,b,side){
  var d=dist(o,g), dir=ang(o,g), clamp=0, mx=a+b-0.02, mn=Math.abs(a-b)+0.02;
  if(d>mx){ clamp=d-mx; d=mx; } else if(d<mn){ clamp=mn-d; d=mn; }
  var c=Math.max(-1,Math.min(1,(a*a+d*d-b*b)/(2*a*d))), al=Math.acos(c)/D2R, a1=dir+side*al;
  var j=pol(o,a1,a), tg=pol(o,dir,d), a2=ang(j,tg);
  return {a1:a1, a2:a2, j:j, e:pol(j,a2,b), clamp:clamp};
}

/* ---------- Figur, Seitenansicht ----------
   o: hx,hy (Becken), tor (Winkel Becken->Schulter), ht (Kopfneigung), hand:[x,y] | arm:[ua,fa], eb (Ellbogenseite, 1), foot:[x,y] | leg:[ta,sa], kb (Kniesicht, -1),
      fo (Fußwinkel), farArm/farLeg (gleiche Formen, gedämpft), accArm/accLeg/accTor (Akzent für arbeitende Teile) */
function limbArm(sho,o){
  if(o.arm){ var e=pol(sho,o.arm[0],L.ua); return {ua:o.arm[0], fa:o.arm[1], elb:e, wri:pol(e,o.arm[1],L.fa), clamp:0}; }
  var r=ik(sho,pt(o.hand[0],o.hand[1]),L.ua,L.fa,o.eb==null?1:o.eb);
  return {ua:r.a1, fa:r.a2, elb:r.j, wri:r.e, clamp:r.clamp};
}
function limbLeg(hip,o){
  var ta,sa,kne,ank,cl=0;
  if(o.leg){ ta=o.leg[0]; sa=o.leg[1]; kne=pol(hip,ta,L.th); ank=pol(kne,sa,L.sh); }
  else { var r=ik(hip,pt(o.foot[0],o.foot[1]),L.th,L.sh,o.kb==null?-1:o.kb); ta=r.a1; sa=r.a2; kne=r.j; ank=r.e; cl=r.clamp; }
  var fo=o.fo!=null?o.fo:norm(sa-90);
  return {ta:ta, sa:sa, kne:kne, ank:ank, fo:fo, toe:pol(ank,fo,L.ft), clamp:cl};
}
function human(o){
  var tor=o.tor, tl=o.tl||L.tor, ht=o.ht||0, hip, sho, mid2=null;
  if(o.sx!=null){ sho=pt(o.sx,o.sy); hip=pt(sho.x-Math.cos(tor*D2R)*tl, sho.y-Math.sin(tor*D2R)*tl); }
  else { hip=pt(o.hx,o.hy);
    if(o.tor2!=null){ mid2=pol(hip,tor,tl*.52); sho=pol(mid2,o.tor2,tl*.48); } else sho=pol(hip,tor,tl); }
  var tn=o.tor2!=null?o.tor2:tor, hn=pol(sho,tn+ht,L.nk), hd=pol(sho,tn+ht,L.nk+L.hr);
  var o2=o; if(o.hand==="head"){ o2={}; Object.keys(o).forEach(function(k){ o2[k]=o[k]; }); o2.hand=[hd.x-1,hd.y+3]; }
  var A=limbArm(sho,o2), G=limbLeg(hip,o), parts=[], G2=null;
  if(o.farLeg){ G2=limbLeg(hip,o.farLeg); parts.push({c:"l"+(o.farLeg.full?"":" far"),d:line(hip,G2.kne,G2.ank,G2.toe)}); }
  if(o.farArm){ var A2=limbArm(sho,o.farArm); parts.push({c:"l far",d:line(sho,A2.elb,A2.wri)}); }
  parts.push({c:"t"+(o.accTor?" acc":""), d:mid2?line(hip,mid2,sho,hn):line(hip,sho,hn)});
  parts.push({c:"h", d:circ(hd,L.hr)});
  parts.push({c:"l"+(o.accLeg?" acc":""), d:line(hip,G.kne,G.ank,G.toe)});
  parts.push({c:"l"+(o.accArm?" acc":""), d:line(sho,A.elb,A.wri)});
  var J={kind:"s", hip:hip, sho:sho, head:hd, elb:A.elb, wri:A.wri, kne:G.kne, ank:G.ank, toe:G.toe, tor:tor, ua:A.ua, fa:A.fa, ta:G.ta, sa:G.sa, fo:G.fo, er:!!o.er,
         flex:{elbow:norm(A.ua-A.fa), knee:norm(G.sa-G.ta), hip:norm(tor+180-G.ta), sho:norm(tor+180-A.ua)}, clamp:{arm:A.clamp, leg:G.clamp}};
  if(G2){ J.far={knee:norm(G2.sa-G2.ta), hip:norm(tor+180-G2.ta), clamp:G2.clamp, ank:G2.ank}; }
  return {parts:parts, J:J};
}
/* ---------- Figur, Frontansicht (Person blickt zum Betrachter; Seite A = rechts auf dem Bild bei aufrechter Haltung) ----------
   o: cx,cy (Becken), tor, sw/hw (Schulter-/Hüft-Halbbreite), aA/aB:[ua,fa], lA/lB:[ta,sa], acc:"aA aB lA lB" (Akzent) */
function humanF(o){
  var c=pt(o.cx,o.cy), tor=o.tor==null?-90:o.tor, sho=pol(c,tor,o.tl||L.tor), sw=o.sw||12, hw=o.hw||6, ht=o.ht||0, ths=o.ths||1;
  var sA=pol(sho,tor+90,sw), sB=pol(sho,tor-90,sw), hA=pol(c,tor+90,hw), hB=pol(c,tor-90,hw);
  var hn=pol(sho,tor+ht,L.nk), hd=pol(sho,tor+ht,L.nk+L.hr), acc=" "+(o.acc||"")+" ", d0=tor+180;
  function arm(s,a){ var e=pol(s,a[0],L.ua); return {e:e, w:pol(e,a[1],L.fa)}; }
  function leg(h,a,side){ var k=pol(h,a[0],L.th*ths), n=pol(k,a[1],L.sh); return {k:k, a:n, t:pol(n,side>0?a[1]-90:a[1]+90,6)}; }
  var rA=arm(sA,o.aA), rB=arm(sB,o.aB), gA=leg(hA,o.lA,1), gB=leg(hB,o.lB,-1);
  var parts=[
    {c:"l"+(acc.indexOf(" lB ")>=0?" acc":""), d:line(hB,gB.k,gB.a,gB.t)},
    {c:"l"+(acc.indexOf(" lA ")>=0?" acc":""), d:line(hA,gA.k,gA.a,gA.t)},
    {c:"t"+(acc.indexOf(" t ")>=0?" acc":""), d:line(c,sho,hn)},
    {c:"s", d:line(sB,sA)+line(hB,hA)},
    {c:"h", d:circ(hd,L.hr)},
    {c:"l"+(acc.indexOf(" aB ")>=0?" acc":""), d:line(sB,rB.e,rB.w)},
    {c:"l"+(acc.indexOf(" aA ")>=0?" acc":""), d:line(sA,rA.e,rA.w)}
  ];
  var J={kind:"f", head:hd, sho:sho, wriA:rA.w, wriB:rB.w, ankA:gA.a, ankB:gB.a, kneA:gA.k, kneB:gB.k, tor:tor, seated:!!o.seated,
         abd:{aA:norm(d0-o.aA[0]), aB:norm(o.aB[0]-d0), lA:norm(d0-o.lA[0]), lB:norm(o.lB[0]-d0)},
         elbow:{aA:Math.abs(norm(o.aA[0]-o.aA[1])), aB:Math.abs(norm(o.aB[0]-o.aB[1]))},
         knee:{lA:Math.abs(norm(o.lA[0]-o.lA[1])), lB:Math.abs(norm(o.lB[0]-o.lB[1]))}};
  return {parts:parts, J:J};
}
/* ---------- Figur, Draufsicht (Blick von oben, die Person blickt im Bild nach oben; Arme in der Horizontalebene) ----------
   o: cx,cy (Schulterlinie, Mitte), k (Maßstab, Standard 1), psi (Richtung Schulter -> Hand, Grad im Bild: 0 = zur Seite, -90 = nach vorn),
   d (Abstand Schulter-Hand in Segmentlängen; knapp unter der Armlänge = Ellbogen leicht gebeugt), acc ("arm t": Akzent). Die Hände greifen senkrechte
   Griffe, die von oben als Kreis erscheinen. Kopf vor der Schulterlinie, Rücken als offener Bogen dahinter. */
function humanT(o){
  var k=o.k||1, c=pt(o.cx,o.cy), sw=(o.sw||12)*k, ua=L.ua*k, fa=L.fa*k, d=(o.d||38.5)*k, acc=" "+(o.acc||"")+" ";
  var sR=pt(c.x+sw,c.y), sL=pt(c.x-sw,c.y), wR=pol(sR,o.psi,d), wL=pt(2*c.x-wR.x,wR.y);
  var aR=ik(sR,wR,ua,fa,1), aL=ik(sL,wL,ua,fa,-1), bw=sw+4*k, bd=22*k, hr=(L.hr-1)*k;
  var back="M"+P(pt(c.x-bw,c.y))+"Q"+P(pt(c.x-bw,c.y+bd))+" "+P(pt(c.x,c.y+bd))+"Q"+P(pt(c.x+bw,c.y+bd))+" "+P(pt(c.x+bw,c.y));
  var parts=[
    {c:"s"+(acc.indexOf(" t ")>=0?" acc":""), d:back},
    {c:"t"+(acc.indexOf(" t ")>=0?" acc":""), d:line(pt(c.x-sw,c.y),pt(c.x-hr-2*k,c.y))+line(pt(c.x+hr+2*k,c.y),pt(c.x+sw,c.y))},
    {c:"h", d:circ(pt(c.x,c.y+1.5*k),hr)},
    {c:"l"+(acc.indexOf(" arm ")>=0?" acc":""), d:line(sL,aL.j,wL)},
    {c:"l"+(acc.indexOf(" arm ")>=0?" acc":""), d:line(sR,aR.j,wR)}
  ];
  var J={kind:"t", wriR:wR, wriL:wL, elbR:aR.j, elbL:aL.j, psi:o.psi, ua:aR.a1, fa:aR.a2,
         hab:-aR.a1,                                   /* horizontale Abduktion (+ = nach vorn aus der Schulterlinie) */
         elbow:-norm(aR.a2-aR.a1),                    /* Ellbogenbeugung (+ = Unterarm dreht nach vorn/innen) */
         clamp:Math.max(aR.clamp,aL.clamp)/k};
  return {parts:parts, J:J, hands:[wR,wL], k:k};
}
/* Anatomische Grenzen (Grad): Ellbogen/Knie nur Beugung (kleine Überstreckung), Hüfte/Schulter in der Sagittalebene */
var LIM = {elbow:[-8,155], knee:[-8,155], hip:[-30,140], sho:[-70,190], abdSho:[-35,190], abdHip:[-35,52], elbowF:155, kneeF:8, habd:[-35,135]};
function check(J){
  var v=[];
  function rng(n,x,lo,hi){ if(x<lo || x>hi) v.push(n+" "+Math.round(x)+" Grad außerhalb ["+lo+","+hi+"]"); }
  if(J.kind==="s"){
    if(J.er) rng("Ellbogen (Außenrotation)",Math.abs(J.flex.elbow),0,LIM.elbow[1]); else rng("Ellbogen",J.flex.elbow,LIM.elbow[0],LIM.elbow[1]);
    rng("Knie",J.flex.knee,LIM.knee[0],LIM.knee[1]);
    if(J.far){ rng("Knie hinten",J.far.knee,LIM.knee[0],LIM.knee[1]); rng("Hüfte hinten",J.far.hip,LIM.hip[0],LIM.hip[1]); if(J.far.clamp>1.5) v.push("hinterer Fuß erreicht den Boden nicht (Lücke "+r1(J.far.clamp)+" px)"); }
    rng("Hüfte",J.flex.hip,LIM.hip[0],LIM.hip[1]); if(!J.er) rng("Schulter",J.flex.sho,LIM.sho[0],LIM.sho[1]);
    if(J.clamp.arm>1.5) v.push("Hand erreicht das Gerät nicht (Lücke "+r1(J.clamp.arm)+" px)");
    if(J.clamp.leg>1.5) v.push("Fuß erreicht den Boden/das Gerät nicht (Lücke "+r1(J.clamp.leg)+" px)");
  } else if(J.kind==="t"){
    rng("Schulter horizontal (Abduktion/Adduktion)",J.hab,LIM.habd[0],LIM.habd[1]);
    rng("Ellbogen",J.elbow,LIM.elbow[0],LIM.elbow[1]);
    if(J.clamp>1.5) v.push("Hand erreicht den Griff nicht (Lücke "+r1(J.clamp)+" px)");
  } else {
    ["aA","aB"].forEach(function(k){ rng("Schulterabduktion "+k,J.abd[k],LIM.abdSho[0],LIM.abdSho[1]); if(J.elbow[k]>LIM.elbowF) v.push("Ellbogen "+k+" "+Math.round(J.elbow[k])+" Grad zu stark gebeugt"); });
    ["lA","lB"].forEach(function(k){ rng("Hüftabduktion "+k,J.abd[k],LIM.abdHip[0],LIM.abdHip[1]); if(!J.seated && J.knee[k]>LIM.kneeF) v.push("Knie "+k+" in der Frontansicht nicht gestreckt"); });
  }
  return v;
}

/* ---------- Gerät (Bausteine) ---------- */
var FL = {c:"g", d:"M8 "+FLOOR+"L232 "+FLOOR};
function gdb(w,r){ return {c:"gw", d:circ(w,r||5)}; }                        /* Kurzhantel, von der Seite (Achse quer): Kreis */
function gbar(w,r){ return {c:"gw", d:circ(w,r||7)}; }                      /* Langhantel/Stange, von der Seite: Kreis (Scheibe) */
function gpulley(p){ return {c:"g", d:circ(p,4)}; }
function gcable(a,w){ return {c:"cab", d:line(a,w)}; }
function bench(x1,x2,y,h){ h=h==null?FLOOR-y:h; return [{c:"g pad", d:line(pt(x1,y),pt(x2,y))},{c:"g", d:line(pt(x1+10,y),pt(x1+10,y+h))+line(pt(x2-10,y),pt(x2-10,y+h))}]; }

/* ---------- Vorlagen ---------- */
var T = {};
/* def: id, Bezeichnung, Phasenbeschriftung, Pose A, Pose B, build(p,opt) -> {fixed:[...], mv:[...], figs:[J...]}, Technikzeilen */
function def(id,label,phases,A,B,build,tech){ T[id]={id:id, label:label, phases:phases, A:A, B:B, build:build, tech:tech}; }
/* --- Arme: Curl, Hammer, Trizeps --- */
function curlBuild(neutral){ return function(p,o){
  var f=human({hx:110,hy:116,tor:-90,hand:p.hand,foot:[110,177.5],accArm:true}), w=f.J.wri, fx=[], mv=f.parts.slice(), g=o.g||"db";
  if(g==="cable"){ var pu=pt(166,170); fx.push({c:"g",d:line(pt(176,60),pt(176,FLOOR))+line(pt(176,170),pu)},{c:"g",d:circ(pu,4)}); mv.push(gcable(pu,w)); mv.push({c:"gw",d:circ(w,2.5)}); }
  else if(neutral){ mv.push({c:"gw",d:line(pol(w,f.J.fa+90,-8),pol(w,f.J.fa+90,8))}); }
  else mv.push(g==="bar"?gbar(w,7):gdb(w,5));
  return {fixed:fx, mv:mv, figs:[f.J]};
}; }
def("curl","Curl",["Unten","Oben"],{hand:[115,113]},{hand:[122,78]},curlBuild(false),
  ["Oberarme bleiben seitlich am Körper, nur der Unterarm bewegt sich.","Oben kurz anspannen, unten kontrolliert fast strecken."]);
def("hammer","Hammer Curl",["Unten","Oben"],{hand:[115,113]},{hand:[122,78]},curlBuild(true),
  ["Handflächen zeigen zueinander (Hammergriff), Daumen oben.","Ellbogen bleiben fest am Körper, kein Schwung aus dem Rücken."]);

def("tri_push","Trizeps-Pushdown",["Oben","Unten"],{hand:[133,95]},{hand:[115,112]},function(p,o){
  var f=human({hx:108,hy:116,tor:-86,hand:p.hand,foot:[108,177.5],accArm:true}), w=f.J.wri, pu=pt(148,24), mv=f.parts.slice(), h=o.h||"bar", a=ang(pu,w);
  var fx=[{c:"g",d:line(pt(158,14),pt(158,FLOOR))+line(pt(158,24),pu)},{c:"g",d:circ(pu,4)}];
  mv.push(gcable(pu,w));
  if(h==="rope") mv.push({c:"gw",d:line(pol(w,a+22,9),w,pol(w,a-22,9))});
  else if(h==="sz") mv.push({c:"gw",d:line(pt(w.x-5,w.y+3),pt(w.x-1.7,w.y-3),pt(w.x+1.7,w.y+3),pt(w.x+5,w.y-3))});
  else mv.push({c:"gw",d:circ(w,3.2)});
  return {fixed:fx, mv:mv, figs:[f.J]};
},["Ellbogen bleiben an den Rippen, nur die Unterarme drücken nach unten.","Unten die Arme ganz strecken, oben nicht über Brusthöhe kommen lassen."]);

def("tri_over","Trizeps überkopf",["Gebeugt","Gestreckt"],{arm:[-85,125]},{arm:[-88,268]},function(p,o){
  var f=human({hx:110,hy:116,tor:-90,ht:12,arm:p.arm,foot:[110,177.5],accArm:true});
  return {fixed:[], mv:f.parts.concat([gdb(f.J.wri,5.5)]), figs:[f.J]};
},["Oberarme bleiben senkrecht nach oben und nah am Kopf.","Hantel hinter dem Kopf tief absenken, dann nur im Ellbogen strecken."]);

def("skull","Skull Crusher",["Unten","Oben"],{arm:[-90,155]},{arm:[-90,268]},function(p,o){
  var f=human({hx:160,hy:146,tor:180,arm:p.arm,foot:[180,177.5],fo:0,accArm:true});
  return {fixed:bench(70,176,152), mv:f.parts.concat([gdb(f.J.wri,5)]), figs:[f.J]};
},["Oberarme bleiben senkrecht, nur die Ellbogen beugen und strecken.","Hanteln kontrolliert zur Stirn absenken, nicht fallen lassen."]);

/* --- Drücken --- */
def("press_h","Bankdrücken",["Unten","Oben"],{hand:[120,127],mh:[116,106]},{hand:[118,107],mh:[138,100]},function(p,o){
  if(o.m==="machine"){
    var f2=human({hx:100,hy:142,tor:-90,hand:p.mh,foot:[124,177.5],fo:0,accArm:true,accTor:true}), w2=f2.J.wri;
    return {fixed:[{c:"g pad",d:line(pt(86,150),pt(126,150))},{c:"g pad",d:line(pt(88,150),pt(88,88))},{c:"g",d:line(pt(104,150),pt(104,FLOOR))}],
            mv:f2.parts.concat([{c:"cab",d:line(pt(150,152),w2)},{c:"gw",d:circ(w2,3.5)}]), figs:[f2.J]};
  }
  var f=human({hx:160,hy:146,tor:180,hand:p.hand,foot:[176,177.5],fo:0,accArm:true,accTor:true});
  return {fixed:bench(70,176,152), mv:f.parts.concat([gdb(f.J.wri,5)]), figs:[f.J]};
},["Schulterblätter zusammen und nach unten, Füße fest am Boden.","Unterarme bleiben senkrecht über dem Ellbogen, Hanteln über der Brust."]);

def("press_incline","Schrägbankdrücken",["Unten","Oben"],{hand:[127.4,103]},{hand:[135.6,85.9]},function(p,o){
  var f=human({hx:152,hy:144,tor:215,hand:p.hand,foot:[184,177.5],fo:0,accArm:true,accTor:true});
  var s0=pol(pt(152,144),125,7), e0=pol(s0,215,60);
  return {fixed:[{c:"g pad",d:line(s0,e0)},{c:"g pad",d:line(pt(138,152),pt(178,152))},{c:"g",d:line(pt(152,152),pt(152,FLOOR))+line(e0,pt(e0.x+4,FLOOR))}],
          mv:f.parts.concat([gdb(f.J.wri,5)]), figs:[f.J]};
},["Bank etwa 30 Grad, Hanteln über der oberen Brust drücken.","Ellbogen nicht zu weit nach außen, Schultern unten halten."]);

def("press_v","Schulterdrücken",["Unten","Oben"],{hand:[124,62]},{hand:[118,36]},function(p,o){
  var f=human({hx:110,hy:116,tor:-90,ht:-8,hand:p.hand,foot:[110,177.5],accArm:true});
  return {fixed:[], mv:f.parts.concat([gdb(f.J.wri,5)]), figs:[f.J]};
},["Rumpf angespannt, nicht ins Hohlkreuz fallen.","Hanteln senkrecht über den Schultern, oben die Arme fast strecken."]);
/* --- Liegestütze, Dip, Zug- und Ruderübungen --- */
def("pushup","Liegestütze",["Unten","Oben"],{th:11.8},{th:18.7},function(p,o){
  var an=pt(66,172), hip=pol(an,-p.th,61.3);
  var f=human({hx:hip.x,hy:hip.y,tor:-p.th,ht:14,hand:[166,178],foot:[an.x,an.y],fo:60,accArm:true,accTor:true});
  return {fixed:[], mv:f.parts, figs:[f.J]};
},["Körper bleibt eine gerade Linie von den Fersen bis zum Kopf.","Hände unter den Schultern, Ellbogen etwa 45 Grad vom Körper weg."]);

def("dip","Dip-Maschine",["Oben","Unten"],{arm:[100,-12]},{arm:[88,88]},function(p,o){
  var f=human({hx:100,hy:142,tor:-92,arm:p.arm,foot:[122,177.5],fo:0,accArm:true,accTor:true}), w=f.J.wri;
  return {fixed:[{c:"g pad",d:line(pt(80,149),pt(124,149))},{c:"g pad",d:line(pt(84,150),pt(84,84))},{c:"g",d:line(pt(104,149),pt(104,FLOOR))}],
          mv:f.parts.concat([{c:"cab",d:line(pt(80,120),w)},{c:"gw",d:circ(w,3.5)}]), figs:[f.J]};
},["Aufrecht sitzen, Schultern nach unten, Ellbogen zeigen nach hinten.","Unten die Arme fast strecken, oben nicht tiefer als bis zum Dehnreiz absinken."]);

def("pulldown","Latzug",["Oben","Unten"],{hand:[112,62]},{hand:[116,108]},function(p,o){
  var f=human({hx:100,hy:142,tor:-80,hand:p.hand,foot:[125,177.5],fo:0,accArm:true,accTor:true}), w=f.J.wri, pu=pt(122,16), k=f.J.kne;
  var fx=[{c:"g",d:line(pt(150,16),pt(150,FLOOR))+line(pt(150,16),pu)},{c:"g",d:circ(pu,4)},{c:"g pad",d:line(pt(78,149),pt(118,149))},{c:"g",d:line(pt(98,149),pt(98,FLOOR))},
          {c:"g pad",d:line(pt(k.x-12,k.y-9),pt(k.x+2,k.y-9))}];
  return {fixed:fx, mv:f.parts.concat([gcable(pu,w),{c:"gw",d:circ(w,3)}]), figs:[f.J]};
},["Brust raus, Ellbogen zeigen nach unten, die Stange kommt zum Schlüsselbein.","Oben die Schultern nicht hochziehen lassen, unten kurz halten."]);

def("pullup","Klimmzug",["Hängen","Oben"],{sx:118,sy:76,tor:-90,leg:[90,112],hand:[124,38]},{sx:112,sy:44,tor:-100,leg:[97,125],hand:[124,38]},function(p,o){
  var f=human({sx:p.sx,sy:p.sy,tor:p.tor,ht:(p.tor+90)*-0.6,hand:p.hand,leg:p.leg,accArm:true,accTor:true}), bar=pt(124,38);
  var fx=[{c:"g",d:line(pt(162,38),pt(162,FLOOR))+line(pt(162,38),pt(bar.x+4,38))},{c:"gw",d:circ(bar,3)}], mv=f.parts.slice();
  if(o.band){ var kn=f.J.kne, sh=pol(kn,f.J.sa,15); mv.push({c:"bnd",d:line(pt(bar.x+3,41),pt(kn.x+9,kn.y-3),pt(sh.x+8,sh.y),pt(sh.x-7,sh.y+1))}); }
  return {fixed:fx, mv:mv, figs:[f.J]};
},["Schulterblätter zuerst nach unten ziehen, dann mit den Ellbogen zur Hüfte ziehen.","Unten fast ganz strecken, Körper ruhig halten, nicht schwingen."]);

def("row_h","Rudern",["Gestreckt","Gezogen"],{hand:[134,104]},{hand:[112,113]},function(p,o){
  var f=human({hx:95,hy:142,tor:-88,hand:p.hand,foot:[122,177.5],fo:0,accArm:true,accTor:true}), w=f.J.wri;
  return {fixed:[{c:"g pad",d:line(pt(76,149),pt(112,149))},{c:"g",d:line(pt(96,149),pt(96,FLOOR))},{c:"g pad",d:line(pt(112,86),pt(112,130))}],
          mv:f.parts.concat([{c:"cab",d:line(pt(152,112),w)},{c:"gw",d:circ(w,3.5)}]), figs:[f.J]};
},["Brust gegen das Polster, Schultern tief.","Am Ende die Schulterblätter zusammenziehen, nicht mit dem Oberkörper schwingen."]);

def("row_1arm","Rudern einarmig",["Unten","Oben"],{hand:[133,140]},{hand:[118,118]},function(p,o){
  var f=human({hx:92,hy:118,tor:-22,hand:p.hand,foot:[90,177.5],fo:0,accArm:true,accTor:true,farArm:{hand:[140,141]},farLeg:{foot:[108,177.5],fo:0}});
  return {fixed:bench(108,172,144), mv:f.parts.concat([gdb(f.J.wri,5)]), figs:[f.J]};
},["Rücken gerade und waagerecht, Blick zum Boden, eine Hand stützt auf der Bank.","Ellbogen eng an den Körper zur Hüfte ziehen, oben kurz halten."]);

def("facepull","Facepull",["Gestreckt","Zum Gesicht"],{hand:[146,76]},{hand:[124,64]},function(p,o){
  var f=human({hx:110,hy:116,tor:-90,hand:p.hand,eb:-1,er:true,foot:[110,177.5],accArm:true}), w=f.J.wri, pu=pt(170,64), a=ang(pu,w);
  var fx=[{c:"g",d:line(pt(180,40),pt(180,FLOOR))+line(pt(180,64),pu)},{c:"g",d:circ(pu,4)}];
  return {fixed:fx, mv:f.parts.concat([gcable(pu,w),{c:"gw",d:line(pol(w,a+22,9),w,pol(w,a-22,9))}]), figs:[f.J]};
},["Seil zum Gesicht ziehen, Ellbogen hoch und nach außen, Hände enden neben den Ohren.","Schulterblätter zusammen, kein Hohlkreuz, Gewicht leicht wählen."]);

def("upright_row","Aufrechtes Rudern",["Unten","Oben"],{arm:[85,92]},{arm:[-10,120]},function(p,o){
  var f=human({hx:110,hy:116,tor:-90,arm:p.arm,er:true,foot:[110,177.5],accArm:true}), w=f.J.wri, pu=pt(166,172);
  var fx=[{c:"g",d:line(pt(176,60),pt(176,FLOOR))+line(pt(176,172),pu)},{c:"g",d:circ(pu,4)}];
  return {fixed:fx, mv:f.parts.concat([gcable(pu,w),{c:"gw",d:circ(w,3)}]), figs:[f.J]};
},["Stange nah am Körper bis zur Brust ziehen, die Ellbogen führen.","Nicht höher als bis auf Schulterhöhe ziehen, Schultern nicht hochziehen."]);
/* --- Frontansicht: Seitheben, Scaption, Reverse Fly, Abduktion/Adduktion, Seitstütz --- */
function mA(a){ return [180-a[0],180-a[1]]; }
var LEGSTR = {lA:[88,88], lB:[92,92]};
function raiseBuild(o2){ return function(p,o){
  var f=humanF({cx:120,cy:116,aA:p.aA,aB:mA(p.aA),lA:LEGSTR.lA,lB:LEGSTR.lB,acc:"aA aB",hw:6}), mv=f.parts.slice(), fx=[], J=f.J;
  if(o.g==="cable"){ var pa=pt(206,172), pb=pt(34,172);
    fx.push({c:"g",d:line(pt(214,60),pt(214,FLOOR))+line(pt(214,172),pa)+line(pt(26,60),pt(26,FLOOR))+line(pt(26,172),pb)},{c:"g",d:circ(pa,4)+circ(pb,4)});
    mv.push(gcable(pa,J.wriA),gcable(pb,J.wriB),{c:"gw",d:circ(J.wriA,2.5)+circ(J.wriB,2.5)}); }
  else mv.push({c:"gw",d:circ(J.wriA,o2.r)+circ(J.wriB,o2.r)});
  return {fixed:fx, mv:mv, figs:[J]};
}; }
def("lat_raise","Seitheben",["Unten","Oben"],{aA:[84,94]},{aA:[3,12]},raiseBuild({r:4.5}),
  ["Arme seitlich bis etwa Schulterhöhe heben, Ellbogen leicht gebeugt.","Kein Schwung aus dem Rücken, oben nicht höher als die Schultern."]);
def("scaption","Scaption",["Unten","Oben"],{aA:[84,94]},{aA:[-20,-12]},raiseBuild({r:4.5}),
  ["Arme etwa 30 Grad vor der Seitenebene heben (V-Form), Daumen zeigen nach oben.","Bis Augenhöhe heben, Schultern bleiben tief, langsam absenken."]);

def("fly_rev","Reverse Fly",["Unten","Oben"],{aA:[84,90]},{aA:[3,10]},function(p,o){
  var f=humanF({cx:120,cy:116,tl:20,ht:0,aA:p.aA,aB:mA(p.aA),lA:LEGSTR.lA,lB:LEGSTR.lB,acc:"aA aB",hw:6,sw:13});
  return {fixed:[], mv:f.parts.concat([{c:"gw",d:circ(f.J.wriA,4.5)+circ(f.J.wriB,4.5)}]), figs:[f.J]};
},["Oberkörper nach vorn geneigt, Rücken gerade (Ansicht von hinten).","Arme seitlich bis Schulterhöhe öffnen, Schulterblätter zusammenziehen."]);

function abdBuild(inner){ return function(p,o){
  var lA=[p.ta,90], lB=[180-p.ta,90];
  var f=humanF({cx:120,cy:128,seated:true,ths:.75,aA:[72,95],aB:[108,85],lA:lA,lB:lB,hw:7,acc:"lA lB"}), J=f.J, s=inner?-1:1;
  var pk=function(k,side){ var x=k.x+side*s*8; return line(pt(x,k.y-9),pt(x,k.y+9)); };
  return {fixed:[{c:"g pad",d:line(pt(96,135),pt(144,135))},{c:"g",d:line(pt(120,135),pt(120,FLOOR))}],
          mv:f.parts.concat([{c:"gw",d:pk(J.kneA,1)+pk(J.kneB,-1)}]), figs:[J]};
}; }
def("abd","Abduktoren",["Zusammen","Auseinander"],{ta:84},{ta:48},abdBuild(false),
  ["Aufrecht sitzen, Rücken am Polster, Knie nach außen gegen die Pads drücken.","Oben kurz halten, langsam zurückführen, die Gewichte nicht aufschlagen lassen."]);
def("add","Adduktoren",["Auseinander","Zusammen"],{ta:50},{ta:84},abdBuild(true),
  ["Aufrecht sitzen, Rücken am Polster, Knie gegen die Pads nach innen zusammendrücken.","Kontrolliert zurück in die Dehnung, nicht in die Endstellung fallen lassen."]);

def("side_plank","Seitstütz",["Hüfte tief","Gerade Linie"],{tt:22},{tt:17.9},function(p,o){
  var sho=pt(72,146), ank=pt(172,177), c=pol(sho,p.tt,42), tor=p.tt+180, th=ang(c,ank);
  var f=humanF({cx:c.x,cy:c.y,tor:tor,hw:4,sw:12,aA:[-90,-90],aB:[90,0],lA:[th-2,th-2],lB:[th+1,th+1],acc:"t"});
  return {fixed:[], mv:f.parts, figs:[f.J]};
},["Ellbogen unter der Schulter, Körper bildet von Kopf bis Fuß eine Linie.","Hüfte oben halten, nicht nach vorn oder hinten kippen, ruhig atmen."]);
/* --- Beine, Gesäß, Rumpf --- */
def("legpress","Beinpresse",["Gebeugt","Gestreckt"],{s:38},{s:60},function(p,o){
  var hip=pt(100,150), ank=pol(hip,-40,p.s), c=pol(ank,-40,5);
  var f=human({hx:100,hy:150,tor:-135,hand:[94,136],foot:[ank.x,ank.y],kb:-1,fo:-130,accLeg:true});
  var s0=pol(hip,135,7), e0=pol(s0,-135,56), rs=pol(hip,-40,26), re=pol(hip,-40,72);
  var fx=[{c:"g pad",d:line(s0,e0)},{c:"g pad",d:line(pt(88,160),pt(114,160))},{c:"g",d:line(rs,re)+line(pt(re.x-2,re.y+4),pt(re.x-2,FLOOR))+line(pt(100,160),pt(100,FLOOR))}];
  return {fixed:fx, mv:f.parts.concat([{c:"gw",d:line(pol(c,50,24),pol(c,-130,24))}]), figs:[f.J]};
},["Rücken und Gesäß bleiben am Polster, Knie nicht nach innen fallen lassen.","Unten nur so tief, dass das Becken nicht abhebt; oben die Knie nicht ganz durchdrücken."]);

def("squat_goblet","Kniebeuge",["Stehen","Tief"],{hx:110,hy:116,tor:-90},{hx:80,hy:150,tor:-62},function(p,o){
  var sho=pol(pt(p.hx,p.hy),p.tor,L.tor);
  var f=human({hx:p.hx,hy:p.hy,tor:p.tor,hand:[sho.x+13,sho.y+11],foot:[112,177.5],fo:0,accLeg:true});
  return {fixed:[], mv:f.parts.concat([gdb(f.J.wri,5.5)]), figs:[f.J]};
},["Füße etwa schulterbreit, Knie folgen der Richtung der Füße, Brust bleibt aufrecht.","Hantel vor der Brust halten, so tief wie ohne Rundrücken möglich, Fersen bleiben am Boden."]);

function lungeBuild(split){ return function(p,o){
  var sho=pol(pt(p.hx,p.hy),p.tor,L.tor);
  var rear=split?{foot:[78,141],kb:-1,fo:165,full:true}:{foot:[78,171],kb:-1,fo:60,full:true};
  var f=human({hx:p.hx,hy:p.hy,tor:p.tor,hand:[sho.x+2,sho.y+37],foot:[split?130:134,177.5],fo:0,accLeg:true,farLeg:rear});
  return {fixed:split?[{c:"g pad",d:line(pt(52,148),pt(90,148))},{c:"g",d:line(pt(60,148),pt(60,FLOOR))+line(pt(82,148),pt(82,FLOOR))}]:[], mv:f.parts.concat([gdb(f.J.wri,5)]), figs:[f.J]};
}; }
def("lunge","Ausfallschritt",["Stehen","Tief"],{hx:108,hy:124,tor:-90},{hx:108,hy:146,tor:-84},lungeBuild(false),
  ["Großer Schritt, Oberkörper aufrecht, das hintere Knie sinkt Richtung Boden.","Vorderes Knie bleibt über dem Fuß, Druck aus der Ferse nach oben."]);
def("split_squat","Bulgarian Split Squat",["Oben","Tief"],{hx:108,hy:122,tor:-90},{hx:106,hy:146,tor:-75},lungeBuild(true),
  ["Hinterer Fuß liegt auf der Bank, vorderer Fuß weit genug vorn.","Senkrecht absenken, das vordere Knie bleibt stabil, Oberkörper leicht nach vorn erlaubt."]);

def("rdl","Rumänisches Kreuzheben",["Stehen","Gebeugt"],{hx:110,hy:116,tor:-90},{hx:86,hy:124,tor:-35},function(p,o){
  var sho=pol(pt(p.hx,p.hy),p.tor,L.tor);
  var f=human({hx:p.hx,hy:p.hy,tor:p.tor,hand:[sho.x+2,sho.y+38],foot:[112,177.5],fo:0,accLeg:true,accTor:true});
  return {fixed:[], mv:f.parts.concat([gdb(f.J.wri,5)]), figs:[f.J]};
},["Hüfte nach hinten schieben, Knie nur leicht gebeugt, Rücken bleibt gerade.","Hanteln nah an den Beinen führen, bis die Oberschenkelrückseite spannt."]);

def("hip_thrust","Hip Thrust",["Unten","Oben"],{tor:213.3},{tor:180},function(p,o){
  var f=human({sx:72,sy:148,tor:p.tor,hand:[109,156],foot:[146,177.5],fo:0,accLeg:true}), hp=f.J.hip;
  return {fixed:[{c:"g pad",d:line(pt(34,154),pt(86,154))},{c:"g",d:line(pt(44,154),pt(44,FLOOR))+line(pt(76,154),pt(76,FLOOR))}],
          mv:f.parts.concat([gdb(hp,6)]), figs:[f.J]};
},["Oberer Rücken liegt auf der Bank, Füße stehen fest, Blick nach vorn.","Hüfte nach oben drücken, bis Rumpf und Oberschenkel eine Linie bilden, oben das Gesäß anspannen."]);

def("leg_curl","Beinbeuger",["Gestreckt","Gebeugt"],{leg:[180,180]},{leg:[180,278]},function(p,o){
  var f=human({hx:150,hy:148,tor:0,arm:[88,92],leg:p.leg,accLeg:true}), a=f.J.ank;
  return {fixed:[{c:"g pad",d:line(pt(70,154),pt(204,154))},{c:"g",d:line(pt(84,154),pt(84,FLOOR))+line(pt(190,154),pt(190,FLOOR))}],
          mv:f.parts.concat([{c:"cab",d:line(pt(112,150),a)},{c:"gw",d:circ(a,3.5)}]), figs:[f.J]};
},["Hüfte bleibt am Polster, nur die Unterschenkel bewegen sich.","Fersen zum Gesäß ziehen, oben kurz halten, langsam ablassen."]);

def("leg_ext","Beinstrecker",["Gebeugt","Gestreckt"],{leg:[0,90]},{leg:[0,5]},function(p,o){
  var f=human({hx:100,hy:142,tor:-93,hand:[106,136],leg:p.leg,accLeg:true}), a=f.J.ank;
  return {fixed:[{c:"g pad",d:line(pt(80,149),pt(122,149))},{c:"g pad",d:line(pt(90,150),pt(90,92))},{c:"g",d:line(pt(104,149),pt(104,FLOOR))}],
          mv:f.parts.concat([{c:"cab",d:line(pt(128,146),a)},{c:"gw",d:circ(a,3.5)}]), figs:[f.J]};
},["Rücken am Polster, das Polster liegt knapp über den Fußgelenken.","Oben die Beine fast ganz strecken, 3 bis 4 Sekunden kontrolliert ablassen."]);

def("kickback","Glute Kickback",["Vorn","Hinten"],{leg:[55,115]},{leg:[128,133]},function(p,o){
  var f=human({hx:110,hy:116,tor:-70,hand:[150,100],leg:p.leg,foot:null,accLeg:true,farLeg:{foot:[112,177.5],fo:0,full:true}}), a=f.J.ank, pu=pt(172,170);
  return {fixed:[{c:"g",d:line(pt(152,96),pt(152,FLOOR))+line(pt(180,60),pt(180,FLOOR))+line(pt(180,170),pu)},{c:"g",d:circ(pu,4)+circ(pt(150,98),2.5)}],
          mv:f.parts.concat([gcable(pu,a),{c:"gw",d:circ(a,3)}]), figs:[f.J]};
},["Rumpf stabil, Bein nach hinten strecken, nicht ins Hohlkreuz ausweichen.","Oben das Gesäß anspannen, ohne das Becken zu drehen."]);

def("crunch","Crunch",["Liegen","Oben"],{tor:180,tor2:180},{tor:190,tor2:225},function(p,o){
  var f=human({hx:150,hy:175,tor:p.tor,tor2:p.tor2,hand:"head",foot:[178,177.5],fo:0,accTor:true});
  return {fixed:[], mv:f.parts, figs:[f.J]};
},["Füße am Boden, Hände locker an den Schläfen, nicht am Nacken ziehen.","Oberkörper einrollen, die untere Rückenpartie bleibt am Boden."]);

def("leg_raise","Beinheben liegend",["Unten","Oben"],{leg:[-10,-5]},{leg:[-88,-92]},function(p,o){
  var f=human({hx:150,hy:175,tor:180,arm:[8,8],leg:p.leg,accTor:true});
  return {fixed:[], mv:f.parts, figs:[f.J]};
},["Unterer Rücken bleibt am Boden, bei Hohlkreuz die Beine höher lassen.","Beine gestreckt anheben, langsam absenken, ohne den Boden zu berühren."]);

def("plank","Plank",["Halten","Halten"],{th:6},{th:9},function(p,o){
  var an=pt(62,171.5), hip=pol(an,-p.th,61.3), sho=pol(an,-p.th,103.3);
  var f=human({hx:hip.x,hy:hip.y,tor:-p.th,ht:12,hand:[183,180],foot:[an.x,an.y],fo:60,accTor:true});
  return {fixed:[], mv:f.parts, figs:[f.J]};
},["Ellbogen unter den Schultern, Körper bildet eine gerade Linie.","Bauch und Gesäß anspannen, normal weiteratmen, Blick zum Boden."]);

def("wall_sit","Wandsitz",["Halten","Halten"],{hy:148},{hy:152},function(p,o){
  var f=human({hx:84,hy:p.hy,tor:-90,hand:[96,144],foot:[116,177.5],fo:0,accLeg:true});
  return {fixed:[{c:"g pad",d:line(pt(76,60),pt(76,FLOOR))}], mv:f.parts, figs:[f.J]};
},["Rücken flach an der Wand, Oberschenkel waagerecht, Knie über den Füßen.","Gewicht auf den Fersen, Position halten und ruhig atmen."]);
/* --- Butterfly (Brustmaschine / Pec-Deck): Ansicht von oben, Arme waagerecht, Ellbogen leicht gebeugt --- */
var FLY_O=-8, FLY_C=-108, FLY_K=1.55;   /* Richtung Schulter -> Hand: offen (fast in der Schulterlinie), zusammen (vor der Brust, Hände treffen sich) */
def("fly_pec","Butterfly (Brustmaschine)",["Offen","Zusammen"],{psi:FLY_O},{psi:FLY_C},function(p,o){
  var cx=120, cy=118, k=FLY_K, f=humanT({cx:cx,cy:cy,k:k,psi:p.psi,acc:"arm t"}), sR=pt(cx+12*k,cy), d=38.5*k;
  var oR=pol(sR,FLY_O,d), cR=pol(sR,FLY_C,d), oL=pt(2*cx-oR.x,oR.y), cL=pt(2*cx-cR.x,cR.y);
  var arc=function(a,b,sw){ return "M"+P(a)+"A"+r1(d)+" "+r1(d)+" 0 0 "+sw+" "+P(b); };
  var fx=[{c:"g pad",d:line(pt(cx-40,cy+34),pt(cx+40,cy+34))},{c:"cab",d:arc(oR,cR,0)+arc(oL,cL,1)}];
  var h=f.hands;
  return {fixed:fx, mv:f.parts.concat([{c:"gw",d:circ(h[0],5)+circ(h[1],5)}]), figs:[f.J]};
},["Ansicht von oben: Rücken fest am Polster, Ellbogen leicht gebeugt und auf Schulterhöhe.","Die Arme in einem Bogen vor der Brust zusammenführen, kurz halten, langsam öffnen, ohne die Schultern nach vorn zu rollen."]);
T.fly_pec.noFloor=true;
/*@@TEMPLATES@@*/

/* ---------- Zuordnung der Übungsnamen (die 47 des Trainingsmoduls plus Butterfly und Reverse Pulldown eng aus den echten Plänen) ---------- */
var MAP = {};
MAP["Abduktoren"]={t:"abd",g:"Maschine",
  h:{titel:"Hinweis zum unteren Rücken",text:"Die Fachorganisation ACE (American Council on Exercise) schreibt 2015 in einem Fachartikel für Trainer über die sitzenden Maschinen für Adduktoren und Abduktoren: Das Training im Sitzen hat im Alltag wenig Nutzen und kann den unteren Rücken übermäßig belasten. ACE nennt als Ersatz Step-ups und seitliches Gehen mit Band. Ein Artikel der NSCA (National Strength and Conditioning Association) von 2017 kommt beim Beinstrecker und bei der Adduktoren-Maschine zu einem anderen Schluss als ACE. Die Abduktoren-Maschine behandelt er nicht.",quelle:"Quellen: ACE Expert Article, „Train This, Not That: The Leg Edition“ (Shana Verstegen, 2015), Abschnitt „Seated Hip Adduction/Abduction“; NSCA Personal Training Quarterly 4 (4), „Are the Seated Leg Extension, Leg Curl, and Adduction Machine Exercises Non-Functional or Risky?“ (Andrew Vigotsky, Nick Tumminello, 2017)."}};
MAP["Adduktoren"]={t:"add",g:"Maschine",
  h:{titel:"Hinweis zum unteren Rücken",text:"Zwei Fachorganisationen sehen die Adduktoren-Maschine unterschiedlich. ACE (American Council on Exercise) schreibt 2015 in einem Fachartikel für Trainer über die sitzenden Maschinen für Adduktoren und Abduktoren: Das Training im Sitzen hat im Alltag wenig Nutzen und kann den unteren Rücken übermäßig belasten. ACE nennt als Ersatz Step-ups und seitliches Gehen mit Band. Die NSCA (National Strength and Conditioning Association) schreibt 2017 in ihrer Vierteljahresschrift für Personal Trainer: Krafttraining kann das Risiko von Sport- und Überlastungsverletzungen senken. Übungen, die die Adduktoren kräftigen, seien deshalb im Krafttraining vertretbar. Der Artikel behandelt ausdrücklich die sitzende Adduktoren-Maschine. Zum unteren Rücken sagt der NSCA-Artikel nichts.",quelle:"Quellen: ACE Expert Article, „Train This, Not That: The Leg Edition“ (Shana Verstegen, 2015), Abschnitt „Seated Hip Adduction/Abduction“; NSCA Personal Training Quarterly 4 (4), „Are the Seated Leg Extension, Leg Curl, and Adduction Machine Exercises Non-Functional or Risky?“ (Andrew Vigotsky, Nick Tumminello, 2017)."}};
MAP["Arnold Press"]={t:"press_v",g:"Kurzhanteln",n:"Arnold-Variante: Handflächen zeigen unten zu dir und drehen sich beim Hochdrücken nach vorn."};
MAP["Aufrechtes Rudern Kabel"]={t:"upright_row",g:"Kabelzug",
  h:{titel:"Hinweis zur Schulter",text:"Zum aufrechten Rudern schreibt die Fachorganisation ACE (American Council on Exercise): Der Griff von oben an der Stange dreht die Schultern nach innen (Innenrotation). Dadurch geht beim Heben der Ellbogen meist der Platz aus. Jedes Mal, wenn man in dieser Stellung Gewicht hebt, werden laut ACE Sehnen und Nerven eingeklemmt, und der Kopf des Oberarmknochens stößt oben an der Schulter gegen das Schultereckgelenk. ACE führt die Übung in einer Liste von Übungen, die möglicherweise nicht die sicherste Wahl sind, und nennt als Ersatz das Seitheben mit Kurzhanteln. ACE spricht von einer Stange im Griff von oben; einen Kabelzug nennt der Artikel nicht. Das Bild hier zeigt die Übung am Kabelzug.",quelle:"Quelle: ACE Expert Article, „Train This, Not That: The Upper-body Edition“ (Shana Verstegen), Abschnitt „Upright row“."}};
MAP["Ausfallschritte"]={t:"lunge",g:"Kurzhanteln"};
MAP["Beinbeuger liegend"]={t:"leg_curl",g:"Maschine"};
MAP["Butterfly"]={t:"fly_pec",g:"Maschine",n:"Pec-Deck: Hände an den Griffen, die Arme bleiben waagerecht und bewegen sich im Bogen (Ansicht von oben).",
  h:{titel:"Hinweis zur Schulter",text:"Zum Pec Deck schreibt die Fachorganisation ACE (American Council on Exercise): Diese Übung soll man Kunden nur mit Vorsicht empfehlen. Sie bringt die Schulter in Abspreizung und Außendrehung (Abduktion und Außenrotation). ACE nennt das eine verletzliche Stellung für das Gelenk, vor allem für seine vorderen Strukturen. ACE rät Trainern, die Übung bei Kunden nicht einzusetzen, die eine Funktionsstörung der Schulter haben oder hatten. ACE beschreibt die Maschine mit Polstern, an denen die Ellbogen anliegen; das Bild hier zeigt Griffe.",quelle:"Quelle: ACE Certified News, „What are the Top 3 Most Effective Chest Exercises?“, Abschnitt „Pec Deck“."}};
MAP["Beinheben liegend"]={t:"leg_raise",g:"Körpergewicht"};
MAP["Beinpresse"]={t:"legpress",g:"Maschine"};
MAP["Beinpresse einbeinig"]={t:"legpress",g:"Maschine",n:"Einbeinig: ein Fuß drückt, der andere Fuß ruht neben dem Gewicht."};
MAP["Beinstrecker"]={t:"leg_ext",g:"Maschine",
  h:{titel:"Hinweis zum Knie",text:"Zwei Fachorganisationen sehen den Beinstrecker unterschiedlich. ACE (American Council on Exercise) schreibt 2015 in einem Fachartikel für Trainer: Die Last liegt weit unten am Bein, nahe den Knöcheln. Das bringt ein sehr großes Drehmoment auf das Knie und kann möglicherweise Bänder und Knorpel im Knie verletzen. ACE nennt als Ersatz Kniebeugen. Die NSCA (National Strength and Conditioning Association) schreibt 2017 in ihrer Vierteljahresschrift für Personal Trainer: Für das vordere Kreuzband scheint der Beinstrecker nicht unsicherer zu sein als Gehen. Viele Einwände gegen die Übung bei gesunden Menschen aus Sorge um das vordere Kreuzband seien unbegründet. Bei Menschen mit Beschwerden sollen Übungsauswahl und Bewegungsumfang nach der Empfehlung einer Physiotherapeutin oder einer medizinischen Fachperson angepasst werden. Zum Knorpel sagt der NSCA-Artikel nichts.",quelle:"Quellen: ACE Expert Article, „Train This, Not That: The Leg Edition“ (Shana Verstegen, 2015), Abschnitt „Seated Leg Extension“; NSCA Personal Training Quarterly 4 (4), „Are the Seated Leg Extension, Leg Curl, and Adduction Machine Exercises Non-Functional or Risky?“ (Andrew Vigotsky, Nick Tumminello, 2017)."}};
MAP["Bizeps Curl Kabel"]={t:"curl",g:"Kabelzug",o:{"g": "cable"}};
MAP["Brustmaschine eng"]={t:"press_h",g:"Maschine",o:{"m": "machine"},n:"Enger Griff: Hände nah beieinander."};
MAP["Bulgarian Split Squat"]={t:"split_squat",g:"Kurzhanteln"};
MAP["Crunch"]={t:"crunch",g:"Körpergewicht"};
MAP["Dip-Maschine"]={t:"dip",g:"Maschine"};
MAP["Facepull"]={t:"facepull",g:"Kabelzug mit Seil"};
MAP["Glute Kickback"]={t:"kickback",g:"Kabelzug / Maschine"};
MAP["Goblet Squat"]={t:"squat_goblet",g:"Kurzhantel"};
MAP["Hammer Curl"]={t:"hammer",g:"Kurzhanteln"};
MAP["Hip Thrust Bank"]={t:"hip_thrust",g:"Kurzhantel"};
MAP["Klimmzug"]={t:"pullup",g:"Körpergewicht"};
MAP["Klimmzug mit Band"]={t:"pullup",g:"Widerstandsband",o:{"band": 1},n:"Das Band unter dem Fuß oder Knie nimmt Gewicht ab, je dicker, desto leichter."};
MAP["Kurzhantel Bankdrücken"]={t:"press_h",g:"Kurzhanteln"};
MAP["Kurzhantel Bizeps Curl"]={t:"curl",g:"Kurzhanteln",o:{"g": "db"}};
MAP["Kurzhantel Reverse Flys"]={t:"fly_rev",g:"Kurzhanteln"};
MAP["Kurzhantel Rudern einarmig"]={t:"row_1arm",g:"Kurzhantel"};
MAP["Kurzhantel Schrägbankdrücken"]={t:"press_incline",g:"Kurzhanteln"};
MAP["Multipresse Bankdrücken"]={t:"press_h",g:"Multipresse",n:"Stange läuft in Schienen: Bank so stellen, dass die Stange auf Höhe der unteren Brust aufsetzt. Haken zum Aus- und Einhängen drehen."};
MAP["Multipress"]=MAP["Multipresse Bankdrücken"];
MAP["Multipresse Schrägbankdrücken"]={t:"press_incline",g:"Multipresse",n:"Bank 30–45° schräg; die Stange setzt auf der oberen Brust auf."};
MAP["Multipresse Schulterdrücken"]={t:"press_v",g:"Multipresse",n:"Sitzend, Bank steil; Stange vor dem Kopf bis Kinnhöhe absenken."};
MAP["Multipresse Kniebeuge"]={t:"squat_goblet",g:"Multipresse",n:"Stange auf dem oberen Rücken, Füße etwas vor der Stange; so tief, wie der Rücken gerade bleibt."};
MAP["Kurzhantel Schulterdrücken"]={t:"press_v",g:"Kurzhanteln"};
MAP["Kurzhantel Seitheben"]={t:"lat_raise",g:"Kurzhanteln"};
MAP["Kurzhantel Skull Crusher"]={t:"skull",g:"Kurzhanteln"};
MAP["Incline Curl"]={t:"curl",g:"Kurzhanteln und Schrägbank",o:{"g": "db"},n:"Auf der Schrägbank (45–60°) zurückgelehnt, die Arme hängen hinter dem Körper: der Bizeps arbeitet aus der Dehnung."};
MAP["Strict Curl Wand"]={t:"curl",g:"Kurzhanteln und Wand",o:{"g": "db"},n:"Rücken, Gesäß und Hinterkopf an der Wand, die Ellbogen berühren die Wand: kein Schwung."};
MAP["Konzentrations-Curl"]={t:"curl",g:"Kurzhantel",o:{"g": "db"},n:"Sitzend, Ellbogen innen am Oberschenkel abgestützt; erst ein Arm, dann der andere."};
MAP["Trizeps Kickback"]={t:"tri_push",g:"Kurzhantel",n:"Das Bild zeigt das Strecken am Kabel. Beim Kickback: Oberkörper vorgebeugt, Oberarm am Körper und parallel zum Boden; nur der Unterarm streckt die Hantel nach hinten."};
MAP["Kurzhantel Kickback"]={t:"tri_push",g:"Kurzhantel",n:"Das Bild zeigt das Strecken am Kabel. Beim Kickback: Oberkörper vorgebeugt, Oberarm am Körper und parallel zum Boden; nur der Unterarm streckt die Hantel nach hinten."};
MAP["Incline Hammer Curl"]={t:"hammer",g:"Kurzhanteln und Schrägbank",n:"Auf der Schrägbank zurückgelehnt, Daumen zeigen nach oben, die Arme hängen hinter dem Körper."};
MAP["Zottman Curl"]={t:"curl",g:"Kurzhanteln",o:{"g": "db"},n:"Hoch im Untergriff, oben die Hände drehen, langsam im Obergriff absenken."};
MAP["Aufrechtes Rudern Kurzhantel"]={t:"upright_row",g:"Kurzhanteln",n:"Hanteln nah am Körper bis etwa Brusthöhe ziehen, Ellbogen führen und bleiben über den Händen; nicht höher als die Schultern."};
MAP["Bank-Dips"]={t:"dip",g:"Bank",n:"Hände hinter dir auf der Bankkante, Beine gestreckt oder gebeugt; Ellbogen nach hinten beugen, bis die Oberarme etwa waagerecht sind."};
MAP["Enge Liegestütze"]={t:"pushup",g:"Körpergewicht",n:"Hände unter den Schultern oder enger, Ellbogen streifen beim Absenken den Körper."};
MAP["Liegestütze"]={t:"pushup",g:"Körpergewicht"};
MAP["Plank"]={t:"plank",g:"Körpergewicht"};
MAP["Pulldown breit"]={t:"pulldown",g:"Kabelzug",n:"Breiter Obergriff."};
MAP["Pulldown mittel"]={t:"pulldown",g:"Kabelzug",n:"Mittlerer Griff."};
MAP["Pulldown eng"]={t:"pulldown",g:"Kabelzug",n:"Enger Griff."};
MAP["Reverse Pulldown eng"]={t:"pulldown",g:"Kabelzug mit engem Untergriff",n:"Untergriff, eng: Handflächen zeigen zu dir; Ellbogen bleiben nah am Körper."};
MAP["Rudern vertikal breit"]={t:"row_h",g:"Maschine",n:"Breiter Griff: Ellbogen weit außen."};
MAP["Rudern vertikal mittel"]={t:"row_h",g:"Maschine",n:"Mittlerer Griff: Ellbogen seitlich."};
MAP["Rudern vertikal eng"]={t:"row_h",g:"Maschine",n:"Enger Griff: Ellbogen nah am Körper."};
MAP["Rumänisches Kreuzheben Kurzhantel"]={t:"rdl",g:"Kurzhanteln"};
MAP["Scaption Kabel"]={t:"scaption",g:"Kabelzug",o:{"g": "cable"}};
MAP["Seitheben Maschine"]={t:"lat_raise",g:"Maschine",n:"Das Bild zeigt das Seitheben im Stehen mit freien Gewichten. An der Maschine führen Polster oder Griffe die Arme; stell den Sitz so ein, dass die Schultern auf Höhe der Drehpunkte sind."};
MAP["Scaption Kurzhantel"]={t:"scaption",g:"Kurzhanteln"};
MAP["Seitstütz"]={t:"side_plank",g:"Körpergewicht"};
MAP["Trizeps Pushdown"]={t:"tri_push",g:"Kabelzug mit Stange",o:{"h": "bar"}};
MAP["Trizeps Pushdown SZ"]={t:"tri_push",g:"Kabelzug mit SZ-Stange",o:{"h": "sz"}};
MAP["Trizeps Pushdown Seil"]={t:"tri_push",g:"Kabelzug mit Seil",o:{"h": "rope"},n:"Am Ende das Seil auseinanderziehen."};
MAP["Trizeps Überkopf Kurzhantel"]={t:"tri_over",g:"Kurzhantel"};
MAP["Wandsitz"]={t:"wall_sit",g:"Körpergewicht"};

/* ---------- Muskeln (Kopie von EXMAP in modules/tl/script.js; tl übergibt musclesOf() und ist maßgeblich) ---------- */
var MUSCLES = ["Brust","Schultern","Hintere Schulter","Bizeps","Trizeps","Latissimus","Oberer Rücken","Unterer Rücken","Bauch","Quadrizeps","Adduktoren","Gesäß","Beinbeuger"];
var GRPMAP = {"Beine":"Quadrizeps","Rücken":"Latissimus","Schulter":"Schultern","Brust":"Brust","Arme":"Bizeps","Rumpf":"Bauch"};
var MUS = {};
MUS = {"Seitheben Maschine":{"Schultern":1},"Beinpresse":{"Quadrizeps":1,"Gesäß":0.5},"Beinbeuger liegend":{"Beinbeuger":1},"Beinstrecker":{"Quadrizeps":1},  "Glute Kickback":{"Gesäß":1},"Adduktoren":{"Adduktoren":1},"Abduktoren":{"Gesäß":1},  "Pulldown breit":{"Latissimus":1,"Bizeps":0.5},"Pulldown mittel":{"Latissimus":1,"Bizeps":0.5},"Pulldown eng":{"Latissimus":1,"Bizeps":0.5},"Reverse Pulldown eng":{"Latissimus":1,"Bizeps":0.5},  "Rudern vertikal breit":{"Oberer Rücken":1,"Hintere Schulter":0.5,"Bizeps":0.5},"Rudern vertikal mittel":{"Oberer Rücken":1,"Latissimus":0.5,"Bizeps":0.5},"Rudern vertikal eng":{"Latissimus":1,"Oberer Rücken":0.5,"Bizeps":0.5},  "Facepull":{"Hintere Schulter":1,"Oberer Rücken":0.5},"Aufrechtes Rudern Kabel":{"Schultern":1,"Oberer Rücken":0.5},"Scaption Kabel":{"Schultern":1},  "Dip-Maschine":{"Brust":1,"Trizeps":0.5,"Schultern":0.5},"Brustmaschine eng":{"Brust":1,"Trizeps":0.5},"Butterfly":{"Brust":1,"Schultern":0.5},  "Bizeps Curl Kabel":{"Bizeps":1},"Trizeps Pushdown":{"Trizeps":1},"Trizeps Pushdown SZ":{"Trizeps":1},"Trizeps Pushdown Seil":{"Trizeps":1},  "Klimmzug mit Band":{"Latissimus":1,"Bizeps":0.5,"Oberer Rücken":0.5},"Klimmzug":{"Latissimus":1,"Bizeps":0.5,"Oberer Rücken":0.5},  "Liegestütze":{"Brust":1,"Trizeps":0.5,"Schultern":0.5,"Bauch":0.5},"Kurzhantel Bankdrücken":{"Brust":1,"Trizeps":0.5,"Schultern":0.5},"Multipresse Bankdrücken":{"Brust":1,"Trizeps":0.5,"Schultern":0.5},"Multipress":{"Brust":1,"Trizeps":0.5,"Schultern":0.5},"Multipresse Schrägbankdrücken":{"Brust":1,"Schultern":0.5,"Trizeps":0.5},"Multipresse Schulterdrücken":{"Schultern":1,"Trizeps":0.5},"Multipresse Kniebeuge":{"Quadrizeps":1,"Gesäß":1},"Kurzhantel Schrägbankdrücken":{"Brust":1,"Schultern":0.5,"Trizeps":0.5},  "Kurzhantel Rudern einarmig":{"Latissimus":1,"Oberer Rücken":0.5,"Bizeps":0.5},"Kurzhantel Reverse Flys":{"Hintere Schulter":1,"Oberer Rücken":0.5},  "Kurzhantel Bizeps Curl":{"Bizeps":1},"Hammer Curl":{"Bizeps":1},"Kurzhantel Skull Crusher":{"Trizeps":1},  "Incline Curl":{"Bizeps":1},"Strict Curl Wand":{"Bizeps":1},"Konzentrations-Curl":{"Bizeps":1},"Trizeps Kickback":{"Trizeps":1},"Kurzhantel Kickback":{"Trizeps":1},"Enge Liegestütze":{"Trizeps":1,"Brust":0.5,"Schultern":0.5},"Incline Hammer Curl":{"Bizeps":1},"Zottman Curl":{"Bizeps":1},"Aufrechtes Rudern Kurzhantel":{"Schultern":1,"Oberer Rücken":0.5},"Bank-Dips":{"Trizeps":1,"Brust":0.5,"Schultern":0.5},  "Goblet Squat":{"Quadrizeps":1,"Gesäß":0.5},"Rumänisches Kreuzheben Kurzhantel":{"Beinbeuger":1,"Gesäß":1,"Unterer Rücken":0.5},"Bulgarian Split Squat":{"Quadrizeps":1,"Gesäß":1},"Hip Thrust Bank":{"Gesäß":1,"Beinbeuger":0.5},  "Kurzhantel Schulterdrücken":{"Schultern":1,"Trizeps":0.5},"Arnold Press":{"Schultern":1,"Trizeps":0.5},"Kurzhantel Seitheben":{"Schultern":1},"Scaption Kurzhantel":{"Schultern":1},"Trizeps Überkopf Kurzhantel":{"Trizeps":1},  "Crunch":{"Bauch":1},"Beinheben liegend":{"Bauch":1},"Plank":{"Bauch":1},"Seitstütz":{"Bauch":1},  "Beinpresse einbeinig":{"Quadrizeps":1,"Gesäß":1},"Ausfallschritte":{"Quadrizeps":1,"Gesäß":1},"Wandsitz":{"Quadrizeps":1}};

/* ---------- Körperkarte: BL.bodymap (anatomische Muskelkarte, Vorder- und Rückansicht, Legende) ---------- */
/* Haupt- und Hilfsmuskel werden als zwei Stufen gezeigt (hell = Hauptmuskel, blau = Hilfsmuskel); die Karte wählt Mann/Frau nach dem Profil */
function mapHtml(mus){
  return BL.bodymap.html(mus, {levels:function(v){ return v>=1?"l4":(v>0?"l2":""); },
    legend:[["l4","Hauptmuskel"],["l2","Hilfsmuskel"],["","nicht beteiligt"]],
    valueText:function(g,v){ return v>=1?"Hauptmuskel":(v>0?"Hilfsmuskel":"nicht beteiligt"); }});
}
/* ---------- Darstellung ---------- */
var SAMPLES = 9, uidN = 0;
function frameAt(id,t,opt){ var tp=T[id]; return tp.build(lerpPose(tp.A,tp.B,t),opt||{}); }
function pel(m,anim,uid,j){ return '<path class="'+m.c+(anim?' xv-m':'')+'" d="'+m.d+'"'+(anim?' style="animation-name:xvk-'+uid+'-'+j+'"':'')+'/>'; }
/* SVG-Inhalt: feststehende Teile aus Pose A, bewegte Teile (Endpose B als Grundzustand, Keyframes für die Animation) */
function svgBody(id,opt,anim,uid){
  var f0=frameAt(id,0,opt), f1=frameAt(id,1,opt), s='', css='', fr=[], i, j;
  if(!T[id].noFloor) s+=pel(FL,false);
  f0.fixed.forEach(function(m){ s+=pel(m,false); });
  if(anim){ for(i=0;i<SAMPLES;i++) fr.push(frameAt(id,ease(i/(SAMPLES-1)),opt)); }
  f1.mv.forEach(function(m,k){
    s+=pel(m,anim,uid,k);
    if(anim){ css+='@keyframes xvk-'+uid+'-'+k+'{'; for(j=0;j<SAMPLES;j++) css+=(r1(j*100/(SAMPLES-1)))+'%{d:path("'+fr[j].mv[k].d+'")}'; css+='}'; }
  });
  return {svg:s, css:css, figs:f1.figs};
}
/* Einzelbild (Pose bei t) als eigenständiges SVG – für Tests/Screenshots */
function frameSvg(id,t,opt){
  var f=frameAt(id,t,opt), s='<svg class="xv-svg" viewBox="0 0 240 200" xmlns="http://www.w3.org/2000/svg">'+(T[id].noFloor?'':pel(FL,false));
  f.fixed.forEach(function(m){ s+=pel(m,false); }); f.mv.forEach(function(m){ s+=pel(m,false); });
  return s+'</svg>';
}
var CSS = '.xv{color:var(--ink,#F3F4F6);font:500 14px/1.5 var(--f-ui,system-ui,sans-serif)}'+
  '.xv-stage{background:var(--wash,#161D27);border:1.5px solid var(--line,#2B3644);border-radius:14px;padding:4px 6px 2px}'+
  '.xv-svg{display:block;width:100%;height:auto;max-height:230px;color:var(--ink,#F3F4F6)}'+
  '.xv-svg path{fill:none;stroke-linecap:round;stroke-linejoin:round}'+
  '.xv-svg .t{stroke:currentColor;stroke-width:7}.xv-svg .l{stroke:currentColor;stroke-width:5}.xv-svg .s{stroke:currentColor;stroke-width:4}'+
  '.xv-svg .h{stroke:currentColor;stroke-width:3.5}.xv-svg .far{opacity:.38}.xv-svg .acc{stroke:var(--accent,#3B82F6)}'+
  '.xv-svg .g{stroke:var(--g1,#9CA3AF);stroke-width:2.5}.xv-svg .g.pad{stroke-width:6}.xv-svg .gw{stroke:var(--g1,#9CA3AF);stroke-width:3.5}'+
  '.xv-svg .gw.fill{fill:var(--g2,#6B7280)}.xv-svg .bnd{stroke:var(--amber,#FBBF24);stroke-width:3}.xv-svg .cab{stroke:var(--g2,#6B7280);stroke-width:1.6}'+
  '@media (prefers-reduced-motion:no-preference){.xv-m{animation-duration:1.8s;animation-timing-function:linear;animation-iteration-count:infinite;animation-direction:alternate}}'+
  '.xv-ph{display:flex;justify-content:space-between;font:500 11px/1 var(--f-mono,ui-monospace,monospace);letter-spacing:.06em;text-transform:uppercase;color:var(--g1,#9CA3AF);padding:2px 6px 6px}'+
  '.xv-ph b{color:var(--ink,#F3F4F6);font-weight:600}'+
  '.xv-sub{margin:10px 0 0;font-size:13px;color:var(--g1,#9CA3AF)}'+
  '.xv-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px}.xv-chips span{border:1.5px solid var(--line2,#374151);border-radius:999px;padding:3px 10px;font:600 11.5px/1.4 var(--f-mono,ui-monospace,monospace);color:var(--ink2,#D1D5DB)}'+
  '.xv-map{margin-top:12px}.xv .bm-fig{max-width:128px}'+
  '.xv-chips span.m{background:rgba(183,245,218,.14);border-color:#B7F5DA;color:var(--ink,#F3F4F6)}.xv-chips span.h{background:var(--accent-l,rgba(59,130,246,.18));border-color:var(--accent,#3B82F6);color:var(--ink,#F3F4F6)}.xv-chips em{font-style:normal;font-weight:500;color:var(--g1,#9CA3AF);margin-left:4px}'+
  '.xv-tech{margin:12px 0 0;padding:0 0 0 18px;font-size:13.5px;color:var(--ink2,#D1D5DB)}.xv-tech li{margin:3px 0}'+
  '.xv-note{margin:10px 0 0;padding:8px 10px;border-radius:10px;background:var(--warn-soft,rgba(251,191,36,.16));font-size:12.5px;color:var(--ink2,#D1D5DB)}'+
  '.xv-hw{margin:10px 0 0;padding:8px 10px 8px 12px;border-radius:10px;border-left:4px solid var(--warn,#FBBF24);background:var(--warn-soft,rgba(251,191,36,.16));font-size:13px;line-height:1.45;color:var(--ink,#F3F4F6)}.xv-hw b{display:block;font-weight:700}.xv-hw p{margin:4px 0 0}.xv-hw small{display:block;margin-top:6px;font-size:12.5px;color:var(--ink2,#D1D5DB)}';
var FB = {"Brust":"press_h","Schultern":"press_v","Hintere Schulter":"fly_rev","Bizeps":"curl","Trizeps":"tri_push","Latissimus":"pulldown","Oberer Rücken":"row_h","Unterer Rücken":"rdl","Bauch":"crunch","Quadrizeps":"leg_ext","Adduktoren":"add","Gesäß":"hip_thrust","Beinbeuger":"leg_curl"};
/* Muskeln: übergeben (tl: musclesOf) > Katalog-Override > eigene Tabelle > Gruppe */
function musclesFor(name,entry,given){
  if(given && typeof given==="object") return given;
  entry=entry||{}; var o={};
  if(entry.muscle){ o[entry.muscle]=1; return o; }
  if(MUS[name]) return MUS[name];
  if(GRPMAP[entry.grp]) o[GRPMAP[entry.grp]]=1;
  return o;
}
function primaryOf(mus){ var best=null; MUSCLES.forEach(function(m){ if((mus[m]||0)>0 && (best==null || mus[m]>mus[best])) best=m; }); return best; }
/** resolve(name, entry, muscles) -> {name, tpl, opt, gear, note, hinweis, fallback, muscles, primary} */
function resolve(name,entry,given){
  entry=entry||{}; var mus=musclesFor(name,entry,given), mp=MAP[name], pm=primaryOf(mus);
  if(mp) return {name:name, tpl:mp.t, opt:mp.o||{}, gear:mp.g||"", note:mp.n||"", hinweis:mp.h||null, fallback:false, muscles:mus, primary:pm};
  var t=pm?FB[pm]:null;
  return {name:name, tpl:t, opt:{}, gear:"", note:"", hinweis:null, fallback:true, muscles:mus, primary:pm, grp:entry.grp||""};
}
/** html(name, katalogEintrag, muskeln?) -> HTML-Fragment (Animation, Körperkarte, Muskel-Chips, Technikzeilen); enthält ein eigenes <style> */
function html(name,entry,given){
  var r=resolve(name,entry,given), s='<div class="xv" data-xv="'+esc(name)+'"'+(r.fallback?' data-fallback="1"':'')+'><style>'+CSS, body='', tech=[];
  var uid=String(++uidN), tp=r.tpl?T[r.tpl]:null, anim=null;
  if(tp){ anim=svgBody(r.tpl,r.opt,true,uid); s+=anim.css; }
  s+='</style>';
  if(tp){
    s+='<div class="xv-stage"><svg class="xv-svg" viewBox="0 0 240 200" role="img" aria-label="Bewegungsablauf '+esc(name)+'" data-tpl="'+r.tpl+'">'+anim.svg+'</svg>'+
       '<div class="xv-ph"><span>'+esc(tp.phases[0])+'</span><span>'+(r.gear?'<b>'+esc(r.gear)+'</b>':'')+'</span><span>'+esc(tp.phases[1])+'</span></div></div>';
    if(r.hinweis) s+='<div class="xv-hw" data-xv-hinweis="schulter"><b>'+esc(r.hinweis.titel)+'</b><p>'+esc(r.hinweis.text)+'</p><small>'+esc(r.hinweis.quelle)+'</small></div>';
    tech=tp.tech.slice(0,2); if(r.note) tech.push(r.note);
  } else {
    s+='<p class="xv-note">Für diese Übung sind weder Gruppe noch Zielmuskel hinterlegt, daher gibt es keine Animation. Der Zielmuskel lässt sich im Plan-Editor unter „Muskel“ setzen.</p>';
  }
  if(r.fallback && tp) s+='<p class="xv-note">Allgemeine Darstellung für '+esc(r.primary||r.grp)+'. Für „'+esc(name)+'“ gibt es keine eigene Animation; Bewegung und Gerät können abweichen.</p>';
  s+='<div class="xv-map">'+mapHtml(r.muscles)+'</div>';
  var chips=''; MUSCLES.forEach(function(m){ var v=r.muscles[m]||0; if(v>0) chips+='<span class="'+(v>=1?'m':'h')+'">'+esc(m)+'<em>'+(v>=1?'Haupt':'Hilfs')+'</em></span>'; });
  if(chips) s+='<div class="xv-chips">'+chips+'</div>';
  if(tech.length) s+='<ul class="xv-tech">'+tech.map(function(x){ return '<li>'+esc(x)+'</li>'; }).join('')+'</ul>';
  return s+'</div>';
}

BL.exvis = {
  templates:T, map:MAP, muscles:MUS, MUSCLES:MUSCLES, names:Object.keys(MAP),
  resolve:resolve, html:html, bodyMap:function(mus){ return mapHtml(mus||{}); },
  frameSvg:frameSvg, frame:frameAt, check:check, limits:LIM, css:CSS, fallbackTemplates:FB
};
})();
