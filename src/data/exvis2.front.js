/* ===================================================================
   BL.exvis2 – Frontansicht (docs/PLAN-EXVIS-2.md, „Bauplan X3b“, X3b-E2 bis E9, E11). Die Figur blickt zum Betrachter.
   Lädt vor oder nach exvis2.js (der Name sortiert vor exvis2.js): Ohne BL.exvis2 meldet sich diese Datei über BL.exvis2Boot an.
   Schnittstelle der Ansicht-Schicht: registerView("front", {pose, fig, guides, pts4, bodyHit, named, jointPt, markPts, jval, both, checkPose, checkAll}); siehe Kopf von exvis2.js.

   Schema-Maße (Einheiten wie im Seitenmodell, 170 Einheiten = 175 cm): Segmentlängen aus XM.LEN (Schienbein 42, Oberschenkel 42, Wirbelsäule 49, Hals 17,
   Oberarm 31, Unterarm 25, Griff 6). Neu: Abstand der Schultergelenke 36 (SW), Abstand der Hüftgelenke 18 (HW). Beide sind Schemawerte ohne Quelle (Durchschnittsfigur);
   sie ändern nur die Breite der Figur, keine Aussage im Text.
   Raum: X nach rechts im Bild, Y nach oben, z zum Betrachter. Projektion: Bild x = Mitte + X, Bild y = Boden − Y + z·KZ (KZ 0,30, rund 17 Grad Blick von oben; Längen in Y und X bleiben,
   die Tiefe z erscheint verkürzt). Alle Segmentlängen gelten im Raum; die Verkürzung im Bild entsteht allein durch diese Projektion.
   Sitz von vorn: Schienbeine senkrecht, Oberschenkel zeigen zum Betrachter (z), Hüfte 49 über dem Boden (7 Knöchel + 42 Schienbein).
   Rechte Körperseite = „re“, steht im Bild links (X negativ); „li“ steht rechts.
   Pose p: ab Hebung des Oberarms (0 = hängt nach unten, 90 = waagerecht, 180 = senkrecht nach oben), hz Ebene der Hebung (0 = genau zur Seite, 90 = genau nach vorn),
   fx/fz Abweichung des Unterarms von „senkrecht nach oben“ (fx zur Seite nach außen, fz nach vorn), dreh Drehung der Hantelachse (0 = Griff quer, Handfläche nach vorn;
   90 = Griff zeigt zum Betrachter, Handflächen zueinander; 180 = Griff quer, Handfläche zum Körper), lat Seitneigung des Rumpfs (Grad), sh Schulterhub (Einheiten), ox Verschiebung, sy Sitzhöhe (X7-E3; nur sitzend, Vorgabe 0: Hüfte um sy höher, der Oberschenkel behält seine Länge, Knie und Fuß bleiben).
   re:{…} und li:{…} überschreiben eine Seite (nur für Fehlbilder). Die Ellbogenbeugung ergibt sich aus Oberarm- und Unterarmrichtung.
   Freigabe: X.frontModel = {pose, CX, SW, HW, Y0, KZ} gibt das Raum-Modell an die Draufsicht (exvis2.oben.js, X3c2-E1); sonst bleibt diese Datei unverändert.
   Prüfung (F97): hz je Seite 0 bis 90 Grad in jeder Pose (Regel der Ansicht, nicht des Modells); in richtigen Posen S, E, W, G im Raum gespiegelt gleich (je 0,5), dreh beider Seiten gleich (0,5 Grad), Handgelenk in Breite und Tiefe unter 2 über dem Ellbogen.
   =================================================================== */
(function(){
"use strict";
var BL = window.BL = window.BL || {};
function boot(X){
var XM = X.model, U = X.util, f1 = U.f1, ln = U.ln, R = Math.PI/180, LEN = XM.LEN, FLOOR = XM.FLOOR;
var CX = 150, KZ = .30, SW = 36, HW = 18, Y0 = 7 + LEN.shin, DEF = {ab:90, hz:30, fx:0, fz:0, dreh:0};
function v3(a, b){ return {X:a.X + b.X, Y:a.Y + b.Y, z:a.z + b.z}; }
function sc3(a, k){ return {X:a.X*k, Y:a.Y*k, z:a.z*k}; }
function len3(a){ return Math.sqrt(a.X*a.X + a.Y*a.Y + a.z*a.z); }
function dot3(a, b){ return a.X*b.X + a.Y*b.Y + a.z*b.z; }
function norm3(a){ return sc3(a, 1/(len3(a) || 1)); }
function dist3(a, b){ return len3({X:a.X - b.X, Y:a.Y - b.Y, z:a.z - b.z}); }
function img(q){ return {x:CX + q.X, y:FLOOR - q.Y + q.z*KZ}; }
function sideOf(p, sd){ var o = {}; ["ab", "hz", "fx", "fz", "dreh"].forEach(function(n){ o[n] = p[sd] && p[sd][n] != null ? p[sd][n] : (p[n] != null ? p[n] : DEF[n]); }); return o; }

function pose(p){
  var ox = p.ox || 0, sy = p.sy || 0, hz0 = -Math.sqrt(LEN.thigh*LEN.thigh - sy*sy), lat = (p.lat || 0)*R, sh = p.sh || 0, out = {}, i;
  var st = !!p.stehend, FW = SW/2, HY = 7 + Math.sqrt(Math.pow(LEN.shin + LEN.thigh, 2) - Math.pow(FW - HW/2, 2));
  var Hc = st ? {X:ox, Y:HY, z:0} : {X:ox, Y:Y0 + sy, z:hz0}, t = {X:Math.sin(lat), Y:Math.cos(lat), z:0}, rt = {X:Math.cos(lat), Y:-Math.sin(lat), z:0};
  var Sc = v3(Hc, sc3(t, LEN.spine));
  ["re", "li"].forEach(function(sd){
    var sx = sd === "re" ? -1 : 1, a = sideOf(p, sd);
    var H, K, A;
    if(st){ H = {X:ox + sx*HW/2, Y:HY, z:0}; A = {X:ox + sx*FW, Y:7, z:0}; K = {X:(H.X + A.X)/2, Y:(H.Y + A.Y)/2, z:0}; }   /* stehend: Beine gestreckt, Füße schulterbreit */
    else { H = {X:ox + sx*HW/2, Y:Y0 + sy, z:hz0}; K = {X:H.X, Y:Y0, z:0}; A = {X:H.X, Y:7, z:0}; }
    var S = v3(v3(Sc, sc3(rt, sx*SW/2)), {X:0, Y:sh, z:0}), ab = a.ab*R, hz = a.hz*R;
    var u = {X:sx*Math.sin(ab)*Math.cos(hz), Y:-Math.cos(ab), z:Math.sin(ab)*Math.sin(hz)};
    var E = v3(S, sc3(u, LEN.ua)), fx = a.fx*R, fz = a.fz*R;
    var f = norm3({X:sx*Math.sin(fx)*Math.cos(fz), Y:Math.cos(fx)*Math.cos(fz), z:Math.sin(fz)});
    var W = v3(E, sc3(f, LEN.fa)), G = v3(W, sc3(f, LEN.grip)), d = a.dreh*R;
    out[sd] = {sx:sx, a:a, st:st, H3:H, K3:K, A3:A, S3:S, E3:E, W3:W, G3:G, axis:{X:Math.cos(d), Y:0, z:(sx < 0 ? -1 : 1)*Math.sin(d)}, e:Math.acos(Math.max(-1, Math.min(1, dot3(u, f))))/R,
      H:img(H), K:img(K), A:img(A), S:img(S), E:img(E), W:img(W), G:img(G)};
  });
  var sp = []; for(i = 0; i <= 8; i++) sp.push(img(v3(Hc, sc3(t, LEN.spine*i/8))));
  var HD3 = v3(Sc, sc3(t, LEN.neck)), re = out.re, li = out.li;
  var th = norm3({X:re.K3.X - re.H3.X, Y:re.K3.Y - re.H3.Y, z:re.K3.z - re.H3.z}), sh3 = norm3({X:re.A3.X - re.K3.X, Y:re.A3.Y - re.K3.Y, z:re.A3.z - re.K3.z}), up = t;   /* Oberschenkelrichtung (Hüfte -> Knie), Schienbeinrichtung und Rumpf aufwärts */
  var P = {stehend:st, re:re, li:li, sp:sp, HD:img(HD3), HD3:HD3, Hc3:Hc, Sc3:Sc, lat:p.lat || 0, sh:sh, ox:ox, lift:0, fr:0, th:0, r:0, n:0, e:re.e,
    A:re.A, K:re.K, H:re.H, S:re.S, E:re.E, W:re.W, G:re.G,
    far:{A:li.A, K:li.K, H:li.H, S:li.S, E:li.E, W:li.W, G:li.G, fr:0, e:li.e},
    clamp:{arm:0, farArm:0, farLeg:0, leg:0}};
  var hipFlex = 180 - Math.acos(Math.max(-1, Math.min(1, dot3(up, th))))/R;
  P.J = {knee:Math.acos(Math.max(-1, Math.min(1, dot3(th, sh3))))/R, hip:hipFlex, spine:0, neck:0, sho:re.a.ab, elbow:re.e, farKnee:Math.acos(Math.max(-1, Math.min(1, dot3(th, sh3))))/R, farElbow:li.e, farHip:hipFlex, shoLi:li.a.ab};
  return P;
}

/* ---------- Zeichnung ---------- */
var MUSC = X.muscles;
X.registerMuscle("schulter_f", function(P){
  var s = ""; ["re", "li"].forEach(function(sd){ var q = P[sd]; s += '<circle class="x2-musf" cx="' + f1(q.S.x + q.sx*1.6) + '" cy="' + f1(q.S.y - .6) + '" r="6.6"/>'; });
  return s;
});
MUSC.schulter_f.front = true;
/* Hantel von vorn. Achse (cos d, 0, ±sin d); Scheiben als Ellipsen, Breite folgt der Drehung */
function dumbbellPts(q, g){
  var h = (g && g.h) || 8.5, ax = q.axis, c = q.G, cs = Math.abs(ax.X), sn = Math.abs(ax.z), rx = Math.max(2.5, (5*cs + 14*sn)/2);
  return {rx:rx, ry:7, p1:{x:c.x + ax.X*h, y:c.y + ax.z*h*KZ}, p2:{x:c.x - ax.X*h, y:c.y - ax.z*h*KZ}, h:h};
}
X.registerGear("kurzhantel_front", {
  layer:"front",
  svg:function(P, g){
    var s = "";
    ["re", "li"].forEach(function(sd){
      var q = P[sd], D = dumbbellPts(q, g), a = D.p1, b = D.p2, first = a.y <= b.y ? a : b, second = first === a ? b : a;
      function plate(c){ return '<ellipse class="x2-db" cx="' + f1(c.x) + '" cy="' + f1(c.y) + '" rx="' + f1(D.rx) + '" ry="' + D.ry + '"/>'; }
      s += plate(first) + '<path class="x2-near" d="' + ln([a, b]) + '" stroke-width="3.4"/>' + plate(second);
    });
    return s;
  },
  anchors:function(P){ return [{n:"Hand an der Hantel links", d:P.clamp.arm}, {n:"Hand an der Hantel rechts", d:P.clamp.farArm}]; }
});
/* Sitz mit Lehne von vorn (Rückseite des Rumpfs liegt an der Lehne, die von vorn hinter dem Rumpf liegt). g: h Höhe der Sitzfläche, w Breite, lehne Höhe der Lehne, x0 Mitte */
X.registerGear("sitz_front", {
  layer:"back",
  svg:function(P, g){
    var h = g.h || 39.6, w = (g.w || 40)/2, zb = -58, zf = -4, lh = g.lehne || 78, y0 = FLOOR - h, zy = function(z){ return z*KZ; }, s = "", x0 = CX + (g.x0 || 0);
    var lt = FLOOR - (h + 4 + lh) + zy(zb - 2), lb = FLOOR - (h + 4) + zy(zb - 2);
    s += '<rect class="x2-benchl" x="' + f1(x0 - 18) + '" y="' + f1(FLOOR - 3.5 + zy(-34)) + '" width="36" height="3.5" rx="1.5"/>';
    s += '<rect class="x2-benchl" x="' + f1(x0 - 3.5) + '" y="' + f1(y0 + zy(-34)) + '" width="7" height="' + f1(FLOOR - 3.5 - y0) + '"/>';
    s += '<rect class="x2-bench" x="' + f1(x0 - w - 3) + '" y="' + f1(lt) + '" width="' + f1(2*w + 6) + '" height="' + f1(lb - lt) + '" rx="6"/>';
    s += '<path class="x2-benchl" d="M' + f1(x0 - w + 3) + ' ' + f1(lt + 6) + 'H' + f1(x0 + w - 3) + 'V' + f1(lb - 6) + 'H' + f1(x0 - w + 3) + 'Z"/>';
    s += '<path class="x2-bench" stroke-linejoin="round" d="M' + f1(x0 - w) + ' ' + f1(y0 + zy(zb)) + 'H' + f1(x0 + w) + 'L' + f1(x0 + w) + ' ' + f1(y0 + zy(zf)) + 'H' + f1(x0 - w) + 'Z"/>';
    s += '<rect class="x2-bench" x="' + f1(x0 - w) + '" y="' + f1(y0 + zy(zf)) + '" width="' + f1(2*w) + '" height="7" rx="3"/>';
    return s;
  },
  anchors:function(P, g, o){
    var h = g.h || 39.6, r = [];
    r.push({n:"Becken rechts auf dem Sitz", d:Math.abs(P.re.H3.Y - 10.5 - h)}, {n:"Becken links auf dem Sitz", d:Math.abs(P.li.H3.Y - 10.5 - h)});
    if(!(o && o.frei)) r.push({n:"Rumpfmitte vor der Lehnenmitte", d:Math.abs(P.Hc3.X - (g.x0 || 0))});
    return r;
  }
});

function limbs(q, cls){ return U.limb(ln([q.S, q.E]), 9.5, cls) + U.limb(ln([q.E, q.W]), 8, cls); }
function fig(P, d, o){
  o = o || {};
  var s = "", re = P.re, li = P.li, hd = P.HD, gears = d.geraet || [];
  ["re", "li"].forEach(function(sd){
    var q = P[sd];
    s += U.limb(ln([q.H, q.K]), 15, "x2-near") + U.limb(ln([q.K, q.A]), 10.5, "x2-near");
    s += '<ellipse class="x2-near x2-fillb x2-shoe" cx="' + f1(q.A.x) + '" cy="' + f1(q.A.y + 3.5) + '" rx="6.8" ry="6"/>';
    s += '<circle class="x2-near x2-fillb" cx="' + f1(q.K.x) + '" cy="' + f1(q.K.y) + '" r="6.4"/>';
  });
  var hl = {x:li.H.x + 3.5, y:li.H.y}, hr = {x:re.H.x - 3.5, y:re.H.y};
  var poly = [re.S, li.S, hl, hr], pd = "M" + poly.map(U.pp).join("L") + "Z";
  s += '<path class="x2-cut" stroke-linejoin="round" stroke-width="15" d="' + pd + '"/><path class="x2-near" stroke-linejoin="round" stroke-width="11.8" style="fill:var(--x2-body)" d="' + pd + '"/>';
  s += U.limb(ln([P.sp[8], U.along(P.sp[8], hd, .6)]), 8.5, "x2-near");
  s += '<ellipse class="x2-near x2-fillb" cx="' + f1(hd.x) + '" cy="' + f1(hd.y) + '" rx="8.6" ry="10.6"/>';
  ["re", "li"].forEach(function(sd){ s += limbs(P[sd], "x2-near"); s += '<circle class="x2-near x2-fillb" cx="' + f1(P[sd].S.x) + '" cy="' + f1(P[sd].S.y) + '" r="6.2"/>'; });
  if(o.mus !== false) (d.muskeln || []).forEach(function(m){ if(MUSC[m] && MUSC[m].front && /_f$/.test(m)) s += MUSC[m](P); });
  gears.forEach(function(g){ var G = X.gears[g.t]; if(G && G.layer === "front") s += G.svg(P, g); });
  ["re", "li"].forEach(function(sd){ var q = P[sd]; s += '<circle class="x2-near x2-fillb" cx="' + f1(q.W.x + (q.G.x - q.W.x)*.45) + '" cy="' + f1(q.W.y + (q.G.y - q.W.y)*.45) + '" r="4.3"/>'; });
  return s;
}
function guides(P, o){
  o = o || {}; if(o.spine === false || !o.spine) return "";
  var top = {x:P.HD.x + (P.HD.x - P.sp[8].x)*.8, y:P.HD.y + (P.HD.y - P.sp[8].y)*.8 - 12};
  return '<path class="x2-gok" d="' + ln([P.sp[0], P.sp[8], top]) + '"/>';
}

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
function segDist(q, a, b){ var dx = b.x - a.x, dy = b.y - a.y, l2 = dx*dx + dy*dy, t = l2 ? Math.max(0, Math.min(1, ((q.x - a.x)*dx + (q.y - a.y)*dy)/l2)) : 0; return XM.dist(q, {x:a.x + t*dx, y:a.y + t*dy}); }
function bodyHit(P, q){
  var segs = [], i;
  ["re", "li"].forEach(function(sd){ var o = P[sd]; segs.push(["Oberschenkel", o.H, o.K, 7.5], ["Schienbein", o.K, o.A, 5.3], ["Oberarm", o.S, o.E, 4.8], ["Unterarm", o.E, o.W, 4]); });
  for(i = 0; i < 8; i++) segs.push(["Rumpf", P.sp[i], P.sp[i + 1], 11 + 6*i/7]);
  segs.push(["Schulterlinie", P.re.S, P.li.S, 7]);
  for(i = 0; i < segs.length; i++) if(segDist(q, segs[i][1], segs[i][2]) < 10 + segs[i][3]) return segs[i][0];
  if(XM.dist(q, P.HD) < 10 + 9.5) return "Kopf";
  return null;
}
function pts4(P){
  var r = [];
  ["re", "li"].forEach(function(sd){ var q = P[sd]; [["A", 8], ["K", 8], ["H", 12], ["S", 8], ["E", 6], ["W", 6], ["G", 14]].forEach(function(k){ r.push([q[k[0]], k[1], sd + "." + k[0]]); }); r.push([{x:q.A.x, y:FLOOR}, 7, "Schuh " + sd]); });
  r.push([P.HD, 11, "HD"]); P.sp.forEach(function(p, i){ r.push([p, 11, "sp" + i]); });
  return r;
}
function jval(P, g){
  var m = /^(re|li)_(ab|hz|fx|fz|dreh|e|Ex|Ey|Gx|Gy|Wx|Wy|Wdev)$/.exec(g);
  if(m){ var q = P[m[1]], k = m[2];
    if(k === "e") return q.e; if(k === "Ex") return q.E.x; if(k === "Ey") return q.E.y; if(k === "Gx") return q.G.x; if(k === "Gy") return q.G.y; if(k === "Wx") return q.W.x; if(k === "Wy") return q.W.y;
    if(k === "Wdev") return q.sx*(q.W3.X - q.E3.X);
    return q.a[k]; }
  if(g === "lat") return P.lat; if(g === "sh") return P.sh; if(g === "Sy") return P.re.S.y; if(g === "ab") return P.re.a.ab; if(g === "Hdev") return 0;
  return NaN;
}

/* ---------- Prüfung für die Frontansicht (X3b-E11) ---------- */
function dbBox(q, g){ var D = dumbbellPts(q, g), xs = [D.p1.x, D.p2.x], ys = [D.p1.y, D.p2.y]; return {x0:Math.min.apply(null, xs) - D.rx, x1:Math.max.apply(null, xs) + D.rx, y0:Math.min.apply(null, ys) - D.ry, y1:Math.max.apply(null, ys) + D.ry}; }
function checkPose(P, d, u, tag, bad, isFehler){
  var L = X.limits(), gg = (d.geraet || []).filter(function(g){ return g.t === "kurzhantel_front"; })[0];
  ["re", "li"].forEach(function(sd){
    var q = P[sd];
    if(q.a.ab < 0 || q.a.ab > 180) bad(tag + "Hebung " + sd + " " + f1(q.a.ab) + " Grad außerhalb von 0 bis 180");
    if(q.a.hz < -1e-6 || q.a.hz > 90 + 1e-6) bad(tag + "Ebene der Hebung " + sd + " " + (Math.round(q.a.hz*1e4)/1e4) + " Grad außerhalb von 0 bis 90 (von vorn nicht zu unterscheiden)");   /* F97-E2: in jeder Pose, auch im Fehlbild */
    if(q.e < L.elbow[0] || q.e > L.elbow[1]) bad(tag + "Ellbogen " + sd + " " + f1(q.e) + " Grad außerhalb [" + L.elbow[0] + "," + L.elbow[1] + "]");
    [["Oberarm", q.S3, q.E3, LEN.ua], ["Unterarm", q.E3, q.W3, LEN.fa], ["Griff", q.W3, q.G3, LEN.grip]].forEach(function(s){ if(Math.abs(dist3(s[1], s[2]) - s[3]) > .01) bad(tag + s[0] + " " + sd + ": Länge im Raum " + f1(dist3(s[1], s[2])) + " statt " + s[3]); });
  });
  if(isFehler) return;
  if(d.stand === "stehend"){   /* Schwerpunkt (Kopf 8, Rumpf 50, Arme 10, Beine 32 Prozent; Hanteln nicht gerechnet) in der Breite zwischen den Außenkanten der Füße */
    var mx = function(a, b){ return (a.X + b.X)/2; }, com = .08*P.HD3.X + .5*mx(P.Hc3, P.Sc3) + .1*(mx(P.re.S3, P.re.G3) + mx(P.li.S3, P.li.G3))/2 + .32*(mx(P.re.H3, P.re.A3) + mx(P.li.H3, P.li.A3))/2;
    var fc = (P.re.A3.X + P.li.A3.X)/2, half = Math.abs(P.li.A3.X - P.re.A3.X)/2 + 7;
    if(Math.abs(com - fc) > half) bad(tag + "Schwerpunkt " + f1(com - fc) + " liegt nicht über der Standfläche (höchstens ±" + f1(half) + ")");
    if(P.re.H3.Y - P.re.A3.Y < 80) bad(tag + "Beine nicht gestreckt"); }
  if(Math.abs(P.lat) > 1e-6) bad(tag + "Seitneigung " + f1(P.lat) + " Grad in richtiger Pose (muss 0 sein)");
  if(Math.abs(P.sh) > 1e-6) bad(tag + "Schulterhub " + f1(P.sh) + " in richtiger Pose (muss 0 sein)");
  ["E", "W", "G", "S"].forEach(function(k){
    var dx = Math.abs((P.re[k].x - CX) + (P.li[k].x - CX)), dy = Math.abs(P.re[k].y - P.li[k].y);
    if(dx > .5 || dy > .5) bad(tag + "Seiten nicht gespiegelt gleich: " + k + " (Abstand " + f1(Math.max(dx, dy)) + ", höchstens 0,5)");
  });
  ["E", "W", "G", "S"].forEach(function(k){   /* F97-E1: im Raum, damit Höhe und Tiefe nicht im Bild verschmelzen */
    var a = P.re[k + "3"], b = P.li[k + "3"], dd = Math.max(Math.abs((a.X - P.ox) + (b.X - P.ox)), Math.abs(a.Y - b.Y), Math.abs(a.z - b.z));
    if(dd > .5) bad(tag + "Seiten nicht gespiegelt gleich im Raum: " + k + " (Abstand " + f1(dd) + ", höchstens 0,5)");
  });
  var dd2 = Math.abs(P.re.a.dreh - P.li.a.dreh)%360; dd2 = Math.min(dd2, 360 - dd2);
  if(dd2 > .5) bad(tag + "Seiten nicht gespiegelt gleich: dreh (Unterschied " + f1(dd2) + " Grad, höchstens 0,5)");
  if(!d.ohneHandgelenkRegel) ["re", "li"].forEach(function(sd){   /* Breite (X) und Tiefe (z), F97-E3 */
    var q = P[sd], dv = Math.abs(q.W3.X - q.E3.X), dt = Math.abs(q.W3.z - q.E3.z);
    if(dv >= 2) bad(tag + "Handgelenk " + sd + " nicht über dem Ellbogen (Breite, Abweichung " + f1(dv) + ", höchstens 2)");
    if(dt >= 2) bad(tag + "Handgelenk " + sd + " nicht über dem Ellbogen (Tiefe, Abweichung " + f1(dt) + ", höchstens 2)");
  });
  if(gg){
    var a = dbBox(P.re, gg), b = dbBox(P.li, gg), gap = b.x0 - a.x1;
    if(gap < 2 && !(a.y1 < b.y0 || b.y1 < a.y0)) bad(tag + "Hanteln berühren einander (Abstand " + f1(gap) + ", mindestens 2)");
    [a, b].forEach(function(bx, n){
      var cx = Math.max(bx.x0, Math.min(P.HD.x, bx.x1)), cy = Math.max(bx.y0, Math.min(P.HD.y, bx.y1)), dd = Math.sqrt(Math.pow(P.HD.x - cx, 2) + Math.pow(P.HD.y - cy, 2)) - 10;
      if(dd < 2) bad(tag + "Hantel " + (n ? "links" : "rechts") + " berührt den Kopf (Abstand " + f1(dd) + ", mindestens 2)");
    });
  }
}
function checkAll(d, c){
  var prev = null, dir = 0;
  c.us.forEach(function(u){ var P = pose(c.paramsAt(u)), ys = [P.re.G3.Y, P.li.G3.Y]; if(prev){ ys.forEach(function(y, i){ var dy = y - prev[i]; if(Math.abs(dy) < 1e-6) return; if(dir === 0) dir = dy > 0 ? 1 : -1; else if(dy*dir < 0) c.bad("Weg der Hanteln kehrt in der Höhe um (u=" + u + ")"); }); } prev = ys; });
}
X.frontModel = {pose:pose, CX:CX, SW:SW, HW:HW, Y0:Y0, KZ:KZ};   /* Freigabe des Raum-Modells für die Ansicht „oben“ (exvis2.oben.js, X3c2-E1) */
X.registerView("front", {id:"front", pose:pose, fig:fig, guides:guides, pts4:pts4, bodyHit:bodyHit, named:NAMED, jointPt:jointPt, markPts:markPts, jval:jval, both:true, checkPose:checkPose, checkAll:checkAll});

/* ---------- Live-Werte ---------- */
function tt(k){ return typeof BL.t === "function" ? BL.t(k) : k; }
X.registerValue("handflaechen", {f:function(P){ var d = ((P.re.a.dreh%360) + 360)%360; return tt(d < 45 || d > 315 ? "exvis2.ui.palm.vorn" : d < 135 || d > 225 ? "exvis2.ui.palm.zueinander" : "exvis2.ui.palm.zudir"); }});
X.registerValue("hantelhub", {f:function(P, P0){ return Math.round((P.re.G3.Y - P0.re.G3.Y)*XM.CM) + " cm"; }});
}
if(BL.exvis2 && BL.exvis2.registerView) boot(BL.exvis2); else (BL.exvis2Boot = BL.exvis2Boot || []).push(boot);
})();
