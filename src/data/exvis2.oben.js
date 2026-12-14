/* ===================================================================
   BL.exvis2 – Ansicht „oben“ (Draufsicht; docs/PLAN-EXVIS-2.md, „Bauplan X3c-2“, X3c2-E1 bis E5). Die Figur schaut im Bild nach unten.
   Lädt nach exvis2.js und exvis2.front.js (der Name sortiert dahinter). Sie rechnet nicht neu: Sie nimmt das Raum-Modell der Frontansicht (X.frontModel = pose aus exvis2.front.js:
   Hüften, Schultern, Arme mit ab, hz, fx, fz, Sitz) und legt es von oben auf die Bildebene. Die Höhe (Y) entfällt im Bild; alle Segmentlängen gelten weiter im Raum.
   Schnittstelle: registerView("oben", {pose, fig, guides, pts4, bodyHit, named, jointPt, markPts, jval, both, checkPose, checkAll}); siehe Kopf von exvis2.js.

   Abbildung: Bild x = Mitte (150) + X, Bild y = ZB + z (ZB = 100, Bezugslinie; z nach vorn heißt im Bild nach unten). Die rechte Körperseite („re“) steht wie in der Frontansicht im Bild links.
   Pose p: wie in der Frontansicht (ab, hz, fx, fz, re:{…}, li:{…}, lat, sh, ox). Von oben zählt vor allem hz, die Ebene der Hebung (0 = Oberarm genau zur Seite, 90 = genau nach vorn, über 90 = nach innen über die Mittellinie).
   Sitzend: Hüften 42 hinter den Knien (z = −42 und 0), Oberschenkel nach vorn, die Füße stehen unter den Knien. Abweichung zur Frontansicht: Die Füße stehen schulterbreit (Abstand 36, wie der Schulterabstand),
   die Knie über ihnen; der Oberschenkel behält seine Länge 42 (Knie z = −42 + Wurzel(42² − 9²)).
   Schema-Maße ohne Quelle (nur Zeichnung, kein Satz im Text hängt an ihnen): Tiefe des Rumpfs 22 (Halbtiefe TD 11), Halbbreite des Brustovals 21, Becken 17 mal 9,5, Kopf r 9,5,
   Fuß 12,4 mal 28 (Länge in z), Sitz und Rückenpolster (Baustein sitz_oben), Breite und Dicke der Polster am Hebel (Baustein hebel_oben).
   Zeichnung (Schichten): Gerät hinten (Boden, sitz_oben, hebel_oben), Füße, Oberschenkel, Knie, Becken, Brustoval, Arme, Hervorhebung (brust_o), Kopf zuoberst.
   Boden: Die Pflicht „Boden“ (check) gilt weiter; der Baustein zeichnet eine Linie bei y = 205, außerhalb des Bildausschnitts. P.lift = 1 schaltet die Fußprüfung des Bodens ab (die Höhe ist von oben nicht zu sehen).
   Bausteine:
     sitz_oben  Sitzfläche (zb bis zf, Breite w) und Rückenpolster (Vorderfläche bei rueck, Dicke rd, Breite rw) hinter dem Rumpf, Mitte x0. Anker: Rumpfmitte vor der Polstermitte, Becken auf dem Sitz (Hüften in der Fläche),
                Schultern am Polster (Rückseite des Brustovals liegt an der Vorderfläche); im Fehlbild (o.frei) entfallen die zwei Kontakte zum Rücken. Mutation: x0 verschoben, Polster zu weit hinten.
     hebel_oben je Seite ein senkrechter Drehpunkt (Bild: Scheibe), Hebelarm bis zum Ziel, am Ziel Polster (ziel:"E", Ellbogen am Polster, Unterarm senkrecht) oder Griff als Kreis (ziel:"G", Hand am Griff).
                Parameter: r Hebellänge, px/pz Lage des Drehpunkts gegen das Schultergelenk (Vorgabe 0: Drehpunkt über dem Schultergelenk, Schemawert; nur dann bleibt der Ellbogen auf dem Bogen, weil der Oberarm 31 lang ist),
                padl Länge und dick Dicke des Polsters, gr Radius des Griffs. Anker: Abstand Drehpunkt–Ziel in der waagerechten Ebene gleich r (je unter 1,5, in allen Phasen); beide Seiten gespiegelt durch den Bau.
   Prüfung (checkPose, checkAll; Plan X3c2-E5): Segmentlängen im Raum, Hebung 0 bis 180, Ellbogen in den Grenzen (auch im Fehlbild); in richtigen Posen lat und sh gleich 0, beide Seiten im Raum gespiegelt gleich (0,5),
     hz nicht unter d.hzMin (nur wenn der Datensatz die Grenze nennt; im Fehlbild darf hz darunter liegen), Polster oder Griffe überdecken sich nicht (d.beruehren:true erlaubt Berühren);
     Weg der Ellbogen/Griffe ohne Umkehr; Ellbogenwinkel über den Weg höchstens 2 Grad Unterschied, wenn d.ellbogenGleich gesetzt ist.
   Live-Werte: ellbogenabstand und griffabstand (Abstand der Ellbogen/Griffe, Schema, ohne Sollwert).
   =================================================================== */
(function(){
"use strict";
var BL = window.BL = window.BL || {};
function boot(X){
var FM = X.frontModel; if(!FM) return;
var XM = X.model, U = X.util, f1 = U.f1, ln = U.ln, LEN = XM.LEN, FLOOR = XM.FLOOR;
var CX = FM.CX, SW = FM.SW, HW = FM.HW, ZB = 100, TD = 11, CR = 21, PRX = 17, PRY = 9.5, HR = 9.5, FOOTL = 28, FOOTW = 12.4;
function im(q){ return {x:CX + q.X, y:ZB + q.z}; }
function dist3(a, b){ return Math.sqrt(Math.pow(a.X - b.X, 2) + Math.pow(a.Y - b.Y, 2) + Math.pow(a.z - b.z, 2)); }
function dist2(a, b){ return Math.sqrt(Math.pow(a.x - b.x, 2) + Math.pow(a.y - b.y, 2)); }

function pose(p){
  var F = FM.pose(p), out = {}, sp = [], i, ox = F.ox;
  ["re", "li"].forEach(function(sd){
    var q = F[sd], sx = q.sx, H3 = q.H3, K3 = {X:ox + sx*SW/2, Y:H3.Y, z:H3.z + Math.sqrt(LEN.thigh*LEN.thigh - Math.pow(SW/2 - HW/2, 2))}, A3 = {X:K3.X, Y:7, z:K3.z};
    out[sd] = {sx:sx, a:q.a, st:false, H3:H3, K3:K3, A3:A3, S3:q.S3, E3:q.E3, W3:q.W3, G3:q.G3, axis:q.axis, e:q.e,
      H:im(H3), K:im(K3), A:im(A3), S:im(q.S3), E:im(q.E3), W:im(q.W3), G:im(q.G3)};
  });
  for(i = 0; i <= 8; i++) sp.push(im({X:F.Hc3.X + (F.Sc3.X - F.Hc3.X)*i/8, z:F.Hc3.z + (F.Sc3.z - F.Hc3.z)*i/8}));
  var re = out.re, li = out.li;
  var P = {view:"oben", stehend:false, re:re, li:li, sp:sp, HD:im(F.HD3), HD3:F.HD3, Hc3:F.Hc3, Sc3:F.Sc3, lat:F.lat, sh:F.sh, ox:ox, lift:1, fr:0, th:0, r:0, n:0, e:re.e,
    A:re.A, K:re.K, H:re.H, S:re.S, E:re.E, W:re.W, G:re.G,
    far:{A:li.A, K:li.K, H:li.H, S:li.S, E:li.E, W:li.W, G:li.G, fr:0, e:li.e},
    clamp:{arm:0, farArm:0, farLeg:0, leg:0}, J:F.J};
  return P;
}

/* ---------- Gerätebausteine ---------- */
function poly(pts, cls){ return '<path class="' + cls + '" stroke-linejoin="round" d="M' + pts.map(U.pp).join("L") + 'Z"/>'; }
function pivotOf(q, g){ return {X:q.S3.X + q.sx*(g.px || 0), z:q.S3.z + (g.pz || 0)}; }
function targetOf(q, g){ return g.ziel === "G" ? q.G3 : q.E3; }
/* Polster (Rechteck quer zum Hebel) am Ziel; Ecken im Bild */
function padPts(pv, c, g){
  var dx = c.x - pv.x, dy = c.y - pv.y, L = Math.sqrt(dx*dx + dy*dy) || 1, l = {x:dx/L, y:dy/L}, m = {x:-l.y, y:l.x}, hl = (g.padl || 20)/2, ht = (g.dick || 7)/2;
  return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(function(s){ return {x:c.x + m.x*hl*s[0] + l.x*ht*s[1], y:c.y + m.y*hl*s[0] + l.y*ht*s[1]}; });
}
function segDist(q, a, b){ var dx = b.x - a.x, dy = b.y - a.y, l2 = dx*dx + dy*dy, t = l2 ? Math.max(0, Math.min(1, ((q.x - a.x)*dx + (q.y - a.y)*dy)/l2)) : 0; return XM.dist(q, {x:a.x + t*dx, y:a.y + t*dy}); }
function cross(o, a, b){ return (a.x - o.x)*(b.y - o.y) - (a.y - o.y)*(b.x - o.x); }
function segCross(a, b, c, d){ var d1 = cross(a, b, c), d2 = cross(a, b, d), d3 = cross(c, d, a), d4 = cross(c, d, b); return d1*d2 < 0 && d3*d4 < 0; }
function inPoly(q, P){ var s = 0, n = P.length, i; for(i = 0; i < n; i++){ var c = cross(P[i], P[(i + 1)%n], q); if(c > 0) s++; else if(c < 0) s--; } return Math.abs(s) === n; }
/* Abstand zweier konvexer Vielecke (−1 bei Überdeckung) */
function polyGap(A, B){
  var i, j, m = Infinity, n = A.length, k = B.length;
  for(i = 0; i < n; i++){ if(inPoly(A[i], B)) return -1; for(j = 0; j < k; j++) if(segCross(A[i], A[(i + 1)%n], B[j], B[(j + 1)%k])) return -1; }
  for(j = 0; j < k; j++) if(inPoly(B[j], A)) return -1;
  for(i = 0; i < n; i++) for(j = 0; j < k; j++){ m = Math.min(m, segDist(A[i], B[j], B[(j + 1)%k]), segDist(B[j], A[i], A[(i + 1)%n])); }
  return m;
}
function gapOf(P, g){
  if(g.ziel === "G") return dist2(P.re.G, P.li.G) - 2*(g.gr || 5.6);
  var a = padPts(im(pivotOf(P.re, g)), P.re.E, g), b = padPts(im(pivotOf(P.li, g)), P.li.E, g);
  return polyGap(a, b);
}
X.registerGear("sitz_oben", {
  layer:"back",
  svg:function(P, g){
    var x0 = CX + (g.x0 || 0), w = (g.w || 40)/2, rw = (g.rw || 46)/2, zb = g.zb == null ? -58 : g.zb, zf = g.zf == null ? -4 : g.zf, rz = g.rueck == null ? -LEN.thigh - TD : g.rueck, rd = g.rd || 7, s = "";
    s += '<rect class="x2-bench" x="' + f1(x0 - w) + '" y="' + f1(ZB + zb) + '" width="' + f1(2*w) + '" height="' + f1(zf - zb) + '" rx="5"/>';
    s += '<rect class="x2-benchl" x="' + f1(x0 - w + 4) + '" y="' + f1(ZB + zb + 4) + '" width="' + f1(2*w - 8) + '" height="' + f1(zf - zb - 8) + '" rx="3"/>';
    s += '<rect class="x2-bench" x="' + f1(x0 - rw) + '" y="' + f1(ZB + rz - rd) + '" width="' + f1(2*rw) + '" height="' + f1(rd) + '" rx="3.5"/>';
    return s;
  },
  anchors:function(P, g, o){
    var x0 = g.x0 || 0, w = (g.w || 40)/2, zb = g.zb == null ? -58 : g.zb, zf = g.zf == null ? -4 : g.zf, rz = g.rueck == null ? -LEN.thigh - TD : g.rueck, r = [];
    r.push({n:"Becken rechts auf dem Sitz", d:Math.sqrt(Math.pow(Math.max(0, Math.abs(P.re.H3.X - x0) - w), 2) + Math.pow(Math.max(0, zb - P.re.H3.z, P.re.H3.z - zf), 2))},
           {n:"Becken links auf dem Sitz", d:Math.sqrt(Math.pow(Math.max(0, Math.abs(P.li.H3.X - x0) - w), 2) + Math.pow(Math.max(0, zb - P.li.H3.z, P.li.H3.z - zf), 2))});
    if(!(o && o.frei)){
      r.push({n:"Rumpfmitte vor der Polstermitte", d:Math.abs(P.Hc3.X - x0)});
      r.push({n:"Schultern am Rückenpolster", d:Math.abs((P.Sc3.z - TD) - rz)});
    }
    return r;
  }
});
X.registerGear("hebel_oben", {
  layer:"back",
  svg:function(P, g){
    var s = "";
    ["re", "li"].forEach(function(sd){
      var q = P[sd], pv = im(pivotOf(q, g)), c = g.ziel === "G" ? q.G : q.E, dx = c.x - pv.x, dy = c.y - pv.y, L = Math.sqrt(dx*dx + dy*dy) || 1, nx = -dy/L*(g.band || 7.5), ny = dx/L*(g.band || 7.5);
      s += poly([{x:pv.x + nx, y:pv.y + ny}, {x:c.x + nx, y:c.y + ny}, {x:c.x - nx, y:c.y - ny}, {x:pv.x - nx, y:pv.y - ny}], "x2-bench");
      s += '<circle class="x2-bench" cx="' + f1(pv.x) + '" cy="' + f1(pv.y) + '" r="8.6"/><circle class="x2-dbh" cx="' + f1(pv.x) + '" cy="' + f1(pv.y) + '" r="2.4"/>';
      if(g.ziel === "G") s += '<circle class="x2-plate" cx="' + f1(c.x) + '" cy="' + f1(c.y) + '" r="' + (g.gr || 5.6) + '"/>';
      else s += poly(padPts(pv, c, g), "x2-plate");
    });
    return s;
  },
  anchors:function(P, g){
    var r = [];
    ["re", "li"].forEach(function(sd){
      var q = P[sd], pv = pivotOf(q, g), t = targetOf(q, g);
      r.push({n:"Abstand Drehpunkt–" + (g.ziel === "G" ? "Griff" : "Polster") + " " + sd + " gleich Hebellänge", d:Math.abs(Math.sqrt(Math.pow(t.X - pv.X, 2) + Math.pow(t.z - pv.z, 2)) - g.r)});
    });
    var a = pivotOf(P.re, g), b = pivotOf(P.li, g);
    r.push({n:"Drehpunkte gespiegelt", d:Math.abs((a.X - P.ox) + (b.X - P.ox)) + Math.abs(a.z - b.z)});
    return r;
  }
});
X.registerMuscle("brust_o", function(P){
  var c = P.sp[8], s = ""; [-1, 1].forEach(function(k){ s += '<ellipse class="x2-musf" cx="' + f1(c.x + k*11.5) + '" cy="' + f1(c.y + 5.5) + '" rx="7.5" ry="4.6"/>'; });
  return s;
});
X.muscles.brust_o.oben = true;

/* ---------- Zeichnung ---------- */
function ell(c, rx, ry, cls, extra){ return '<ellipse class="' + cls + '" cx="' + f1(c.x) + '" cy="' + f1(c.y) + '" rx="' + rx + '" ry="' + ry + '"' + (extra || "") + '/>'; }
function fig(P, d, o){
  o = o || {};
  var s = "", i, hd = P.HD, c0 = P.sp[0], c8 = P.sp[8];
  ["re", "li"].forEach(function(sd){
    var q = P[sd];
    s += ell({x:q.A.x, y:q.A.y + FOOTL/2 - 7.5}, FOOTW/2, FOOTL/2, "x2-near x2-fillb x2-shoe");
    s += U.limb(ln([q.H, q.K]), 15, "x2-near");
    s += '<circle class="x2-near x2-fillb" cx="' + f1(q.K.x) + '" cy="' + f1(q.K.y) + '" r="6.4"/>';
  });
  s += ell(c0, PRX + 1.6, PRY + 1.6, "x2-cut", ' stroke-width="3.2"') + ell(c0, PRX, PRY, "x2-near x2-fillb");
  s += ell(c8, CR + 1.6, TD + 1.6, "x2-cut", ' stroke-width="3.2"') + ell(c8, CR, TD, "x2-near x2-fillb");
  ["re", "li"].forEach(function(sd){
    var q = P[sd];
    s += U.limb(ln([q.S, q.E]), 9.5, "x2-near") + U.limb(ln([q.E, q.W]), 8, "x2-near");
    s += '<circle class="x2-near x2-fillb" cx="' + f1(q.S.x) + '" cy="' + f1(q.S.y) + '" r="6.2"/>';
  });
  if(o.mus !== false) (d.muskeln || []).forEach(function(m){ if(X.muscles[m] && X.muscles[m].oben) s += X.muscles[m](P); });
  ["re", "li"].forEach(function(sd){ var q = P[sd]; s += '<circle class="x2-near x2-fillb" cx="' + f1(q.W.x + (q.G.x - q.W.x)*.45) + '" cy="' + f1(q.W.y + (q.G.y - q.W.y)*.45) + '" r="4.3"/>'; });
  s += ell(hd, HR + 1.6, HR + 1.6, "x2-cut", ' stroke-width="3.2"') + '<circle class="x2-near x2-fillb" cx="' + f1(hd.x) + '" cy="' + f1(hd.y) + '" r="' + HR + '"/>';
  s += '<circle class="x2-near x2-fillb" cx="' + f1(hd.x) + '" cy="' + f1(hd.y + HR + .8) + '" r="2.1"/>';
  return s;
}
function guides(P, o){ return ""; }

/* ---------- Punkte, Treffer, Markierungen ---------- */
var NAMED = [];
["re", "li"].forEach(function(sd){ ["S", "E", "W", "G", "H", "K", "A"].forEach(function(k){ NAMED.push(sd + "." + k); }); });
NAMED.push("HD"); for(var si = 0; si <= 8; si++) NAMED.push("sp" + si);
function jointPt(P, j){
  var m = /^(re|li)\.([SEWGHKA])$/.exec(j); if(m) return P[m[1]][m[2]];
  m = /^sp(\d)$/.exec(j); if(m) return P.sp[+m[1]];
  return j === "HD" ? P.HD : undefined;
}
function markPts(P, ort){ var p = jointPt(P, ort.j); return {from:{x:p.x + ort.von[0], y:p.y + ort.von[1]}, to:{x:p.x + ort.nach[0], y:p.y + ort.nach[1]}}; }
function inEll(q, c, rx, ry, pad){ return Math.pow((q.x - c.x)/(rx + pad), 2) + Math.pow((q.y - c.y)/(ry + pad), 2) < 1; }
function bodyHit(P, q){
  var i;
  ["re", "li"].forEach(function(sd){ var o = P[sd]; if(!i){
    if(segDist(q, o.H, o.K) < 10 + 7.5) i = "Oberschenkel"; else if(inEll(q, {x:o.A.x, y:o.A.y + FOOTL/2 - 7.5}, FOOTW/2, FOOTL/2, 10)) i = "Fuß";
    else if(segDist(q, o.S, o.E) < 10 + 4.8) i = "Oberarm"; else if(dist2(q, o.E) < 10 + 4.5) i = "Unterarm"; } });
  if(i) return i;
  if(inEll(q, P.sp[8], CR, TD, 10) || inEll(q, P.sp[0], PRX, PRY, 10)) return "Rumpf";
  if(dist2(q, P.HD) < 10 + HR) return "Kopf";
  return null;
}
function pts4(P){
  var r = [];
  ["re", "li"].forEach(function(sd){ var q = P[sd]; [["S", 8], ["E", 14], ["W", 6], ["G", 8], ["H", 12], ["K", 8], ["A", 8]].forEach(function(k){ r.push([q[k[0]], k[1], sd + "." + k[0]]); }); r.push([{x:q.A.x, y:q.A.y + FOOTL - 7.5}, 4, "Fußspitze " + sd]); });
  r.push([P.HD, 11, "HD"]); P.sp.forEach(function(p, i){ r.push([p, 11, "sp" + i]); });
  return r;
}
function jval(P, g){
  var m = /^(re|li)_(ab|hz|fx|fz|e)$/.exec(g);
  if(m){ var q = P[m[1]]; return m[2] === "e" ? q.e : q.a[m[2]]; }
  if(g === "Eabst") return Math.abs(P.re.E.x - P.li.E.x);
  if(g === "Gabst") return Math.abs(P.re.G.x - P.li.G.x);
  if(g === "lat") return P.lat; if(g === "sh") return P.sh; if(g === "ab") return P.re.a.ab; if(g === "Hdev") return 0;
  return NaN;
}

/* ---------- Prüfung für die Draufsicht (X3c2-E5) ---------- */
function checkPose(P, d, u, tag, bad, isFehler){
  var L = X.limits(), hb = (d.geraet || []).filter(function(g){ return g.t === "hebel_oben"; })[0];
  ["re", "li"].forEach(function(sd){
    var q = P[sd];
    if(q.a.ab < 0 || q.a.ab > 180) bad(tag + "Hebung " + sd + " " + f1(q.a.ab) + " Grad außerhalb von 0 bis 180");
    if(q.e < L.elbow[0] || q.e > L.elbow[1]) bad(tag + "Ellbogen " + sd + " " + f1(q.e) + " Grad außerhalb [" + L.elbow[0] + "," + L.elbow[1] + "]");
    [["Oberarm", q.S3, q.E3, LEN.ua], ["Unterarm", q.E3, q.W3, LEN.fa], ["Griff", q.W3, q.G3, LEN.grip], ["Oberschenkel", q.H3, q.K3, LEN.thigh], ["Schienbein", q.K3, q.A3, LEN.shin]].forEach(function(s){ if(Math.abs(dist3(s[1], s[2]) - s[3]) > .01) bad(tag + s[0] + " " + sd + ": Länge im Raum " + f1(dist3(s[1], s[2])) + " statt " + s[3]); });
  });
  if(Math.abs(dist3(P.Hc3, P.Sc3) - LEN.spine) > .01) bad(tag + "Rumpf: Länge im Raum " + f1(dist3(P.Hc3, P.Sc3)) + " statt " + LEN.spine);
  if(isFehler) return;
  if(Math.abs(P.lat) > 1e-6) bad(tag + "Seitneigung " + f1(P.lat) + " Grad in richtiger Pose (muss 0 sein)");
  if(Math.abs(P.sh) > 1e-6) bad(tag + "Schulterhub " + f1(P.sh) + " in richtiger Pose (muss 0 sein)");
  ["S", "E", "W", "G"].forEach(function(k){
    var a = P.re[k + "3"], b = P.li[k + "3"], dd = Math.max(Math.abs((a.X - P.ox) + (b.X - P.ox)), Math.abs(a.Y - b.Y), Math.abs(a.z - b.z));
    if(dd > .5) bad(tag + "Seiten nicht gespiegelt gleich im Raum: " + k + " (Abstand " + f1(dd) + ", höchstens 0,5)");
  });
  if(d.hzMin != null) ["re", "li"].forEach(function(sd){ if(P[sd].a.hz < d.hzMin - 1e-6) bad(tag + "Arm " + sd + " hinter der Körperlinie: hz " + f1(P[sd].a.hz) + " Grad unter " + d.hzMin + " in richtiger Pose"); });
  if(hb){
    var gap = gapOf(P, hb);
    if(gap < (d.beruehren ? 0 : .5)) bad(tag + (hb.ziel === "G" ? "Griffe" : "Polster") + " überdecken sich" + (d.beruehren ? "" : " oder berühren einander") + " (Abstand " + f1(gap) + ")");
  }
}
function checkAll(d, c){
  var prev = null, dir = 0, es = [], hb = (d.geraet || []).filter(function(g){ return g.t === "hebel_oben"; })[0], key = hb && hb.ziel === "G" ? "G" : "E";
  c.us.forEach(function(u){
    var P = pose(c.paramsAt(u)), ab = Math.abs(P.re[key].x - P.li[key].x);
    es.push(P.re.e, P.li.e);
    if(prev !== null){ var dd = ab - prev; if(Math.abs(dd) > 1e-6){ if(dir === 0) dir = dd > 0 ? 1 : -1; else if(dd*dir < 0) c.bad("Weg der " + (key === "G" ? "Griffe" : "Ellbogen") + " kehrt um (u=" + u + ")"); } }
    prev = ab;
  });
  if(d.ellbogenGleich){ var r = Math.max.apply(null, es) - Math.min.apply(null, es); if(r > 2) c.bad("Ellbogenwinkel ändert sich über den Weg um " + f1(r) + " Grad (höchstens 2)"); }
}
X.registerView("oben", {id:"oben", pose:pose, fig:fig, guides:guides, pts4:pts4, bodyHit:bodyHit, named:NAMED, jointPt:jointPt, markPts:markPts, jval:jval, both:true, checkPose:checkPose, checkAll:checkAll, gapOf:gapOf, padPts:padPts, im:im});

/* ---------- Live-Werte ---------- */
X.registerValue("ellbogenabstand", {f:function(P){ return Math.round(Math.abs(P.re.E.x - P.li.E.x)*XM.CM) + " cm"; }});
X.registerValue("griffabstand", {f:function(P){ return Math.round(Math.abs(P.re.G.x - P.li.G.x)*XM.CM) + " cm"; }});
}
if(BL.exvis2 && BL.exvis2.registerView) boot(BL.exvis2); else (BL.exvis2Boot = BL.exvis2Boot || []).push(boot);
})();
