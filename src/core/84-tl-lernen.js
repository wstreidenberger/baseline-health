/* ===================================================================
   BL.tlLernen – Standard aus den Einheiten lernen (Paket TF5, docs/PLAN-TRAINING-FLEX-1511.md). Reine Logik ohne DOM und ohne Zustand;
   das Trainingsmodul (src/modules/tl/script.js, lernenNach) ruft lerne() nach dem Abschließen einer Einheit auf und speichert das Ergebnis.
   Getestet in test/unit/tllernen.spec.mjs. Nutzt BL.tlSaetze (84-tl-saetze.js) für die Art der Übung und die Zählregel.
   Regel „zweimal in Folge“: Die gerade abgeschlossene Einheit wird mit dem letzten früheren Auftreten derselben Übung verglichen. Ist die Form
   in beiden gleich und anders als der Katalog, wird der Katalog angepasst. Der Katalogstand je Einheit (s.std) verhindert, dass eine von Hand
   geänderte Einstellung sofort zurückgelernt wird; Einheiten ohne s.std (vor dem Paket) gelten als „Katalog unverändert“.
   BL.tlLernen.stdOf(c)                    Katalogstand einer Übung {warm, sets, drop, dropAuf, folge}
   BL.tlLernen.form(e, katalog)            Form einer Übung in einer abgeschlossenen Einheit oder null
   BL.tlLernen.lerne({plan, sessions, aktuell, jetzt})   {plan: geänderte Kopie | null, aenderungen: [...]}
   BL.tlLernen.neinDazu(plan, aenderungen, t)   „Rückgängig“ = nein: legt die abgelehnten Werte in plan.lernNein ab (höchstens 50), verändert plan
   BL.tlLernen.neinFrei(plan, uebung, feld)     entfernt die Sperren dieser Übung für dieses Feld (z. B. nach einer Änderung von Hand)
   Gelernt wird nur aus der jüngsten Einheit der Übung (kein Nachtragen). Aufwärmsätze zählen nach den Zeilen beim Abschließen (e.wz).
   2.31.0: Paare auch aus den Zeitstempeln (zeitWechsel): wer im Training selbst zwischen zwei Übungen wechselt, bekommt das Paar nach einer Einheit,
   mit plan.supersetsWechsel, wenn zwischen den Sätzen Pausen lagen. Myo-Übungen dürfen ins Paar.
   =================================================================== */
(function(){
  "use strict";
  var MAX_LOG = 30, MAX_ORDER = 3, MAX_NEIN = 50;
  function clone(o){ return JSON.parse(JSON.stringify(o)); }
  function clamp(v,a,b){ return Math.max(a,Math.min(b,v)); }
  function eintrag(katalog,name){ return katalog && Object.prototype.hasOwnProperty.call(katalog,name) && katalog[name] && typeof katalog[name]==="object" ? katalog[name] : null; }
  function art(name,katalog){ return BL.tlSaetze ? BL.tlSaetze.kindOf(name,katalog) : ((eintrag(katalog,name)||{}).kind||"kg"); }
  function aufwaermN(c){ return c.warm===true ? 1 : clamp(Math.round(+c.warm)||0,0,3); }
  /* Katalogstand einer Übung in der Form, in der er verglichen wird */
  function stdOf(c){ c=c||{}; var n=c.myo ? 0 : clamp(Math.round(+c.drop)||0,0,3);
    return {warm:aufwaermN(c), sets:clamp(Math.round(+c.sets)||2,1,6), drop:n, dropAuf:(n && c.dropAuf==="letzter") ? "letzter" : "alle", folge:(c.folge==="auf" && !c.myo) ? "auf" : "top"}; }
  function gleich(a,b){ return JSON.stringify(a)===JSON.stringify(b); }

  /* Ein Satz zählt (kg oder Körpergewicht, Wdh > 0, abgehakt) – wie BL.tlSaetze, aber auch für Aufwärmsätze */
  function gemacht(z,name,katalog){ return !!z && BL.tlSaetze.ausgefuellt(z,name,katalog) && z.done!==false; }
  /* Drops eines Satzes: bei Körpergewicht auch ohne Gewicht (kg 0 oder leer), sonst kg > 0 */
  function dropAnz(z,bw){ return (z.drops||[]).filter(function(d){ return d && d.reps>0 && (d.kg>0 || (bw && !(d.kg<0))); }).length; }

  /* Form einer Übung in einer abgeschlossenen Einheit; null: übersprungen, Aufwärmübung, nichts gemacht */
  function form(e,katalog){
    if(!e || e.skipped || e.warmup || !Array.isArray(e.sets)) return null;
    /* 2.42.0: In einer Satzfolge (e.zq) legt plan.zirkel[].seq Satzzahl, Aufwärmen (keins) und Drops (keine) fest. Daraus nichts lernen,
       sonst streicht die nächste Einheit Drops und Aufwärmsätze der Übung für alle Einheiten außerhalb der Folge */
    if(e.zq) return null;
    var c=eintrag(katalog,e.name)||{}, k=art(e.name,katalog);
    if(c.warmupEx) return null;
    var myo=!!c.myo || e.sets.some(function(z){ return z && z.mini; });
    /* Aufwärmsätze: Zeilen beim Abschließen (e.wz, geplante plus hinzugefügte minus von Hand gelöschte); alte Einheiten ohne e.wz: gespeicherte gemachte Aufwärmsätze */
    var warm=(typeof e.wz==="number" && isFinite(e.wz)) ? Math.max(0,Math.round(e.wz)) : e.sets.filter(function(z){ return z && z.tag==="W" && gemacht(z,e.name,katalog); }).length;
    var arb=e.sets.filter(function(z){ return z && z.tag!=="W" && !z.mini && gemacht(z,e.name,katalog); });
    if(!arb.length) return null;
    var bw=(k==="bw");
    var drops=arb.map(function(z){ return Math.min(3,dropAnz(z,bw)); });
    var folge=null;
    if(!myo && arb.length>=2 && (k==="kg" || k==="db")){
      var halb=((+c.step)||2.5)/2;
      folge=(arb[0].kg!=null && arb[1].kg!=null && arb[0].kg<=arb[1].kg-halb+1e-9) ? "auf" : "top";
    }
    return {warm:clamp(warm,0,3), saetze:arb.length, drops:drops, folge:folge, myo:myo};
  }
  /* Drop-Muster: alle Arbeitssätze gleich viele Drops, oder nur der letzte; sonst null */
  function dropMuster(f){
    var d=f.drops, n=d[0];
    if(d.every(function(x){ return x===n; })) return {n:n, auf:"alle"};
    var l=d[d.length-1];
    if(d.length>=2 && l>0 && d.slice(0,-1).every(function(x){ return x===0; })) return {n:l, auf:"letzter"};
    return null;
  }

  function gueltig(s){ return !!s && s.finished===true && !s.fake && !s.quick && !s.deload && Array.isArray(s.ex); }
  function frueher(a,b){ return a.date<b.date || (a.date===b.date && (a.n||0)<(b.n||0)); }
  function findEx(s,name){ for(var i=0;i<s.ex.length;i++) if(s.ex[i] && s.ex[i].name===name) return s.ex[i]; return null; }
  /* gültige frühere Einheiten, neueste zuerst */
  function vorher(sessions,cur){ return sessions.filter(function(s){ return gueltig(s) && s.id!==cur.id && frueher(s,cur); })
    .sort(function(a,b){ return a.date<b.date ? 1 : a.date>b.date ? -1 : (b.n||0)-(a.n||0); }); }

  /* TF-2: die gerade abgeschlossene Einheit muss für alle genannten Übungen die jüngste sein (Datum, bei gleichem Datum die höhere Nummer) */
  function juengste(sessions,cur,namen,katalog0){
    return !sessions.some(function(s){ return s!==cur && s.id!==cur.id && gueltig(s) && frueher(cur,s) && namen.some(function(n){ var e=findEx(s,n); return !!e && !!form(e,katalog0); }); }); }
  /* TF-4: abgelehnte Werte (plan.lernNein: [{uebung, feld, wert, t}]) */
  /* TF-12: Ein abgelehntes Paar („neu“ oder „weg“) gilt in beiden Reihenfolgen („A + B“ = „B + A“); „dreh“ bleibt an die Reihenfolge gebunden */
  function paarGleich(x,u){ if(x===u) return true; var q=String(u).split(" + "); return q.length===2 && x===q[1]+" + "+q[0]; }
  function nein(P,uebung,feld,wert){ var beide=feld==="paar" && (wert==="neu" || wert==="weg");
    return (Array.isArray(P.lernNein) ? P.lernNein : []).some(function(x){ return x && x.feld===feld && String(x.wert)===String(wert) && (beide ? paarGleich(x.uebung,uebung) : x.uebung===uebung); }); }
  function neinVon(a){
    if(a.typ==="warm" || a.typ==="sets" || a.typ==="folge") return {uebung:a.uebung, feld:a.typ, wert:a.neu};
    if(a.typ==="drop") return {uebung:a.uebung, feld:"drop", wert:a.neu.n ? a.neu.n+"/"+a.neu.auf : "0"};
    if(a.typ==="reihenfolge") return {uebung:a.uebung, feld:"reihenfolge", wert:a.vor};
    if(a.typ==="paar") return {uebung:a.a+" + "+a.b, feld:"paar", wert:a.aktion==="neu" ? "neu" : a.aktion==="weg" ? "weg" : "dreh"};
    return null; }
  function neinDazu(plan,aenderungen,t){
    var l=Array.isArray(plan.lernNein) ? plan.lernNein : [];
    (aenderungen||[]).forEach(function(a){ var n=neinVon(a); if(!n || nein(plan,n.uebung,n.feld,n.wert)) return; n.t=t||0; l.unshift(n); plan.lernNein=l; });
    if(l.length>MAX_NEIN) l.length=MAX_NEIN;
    if(l.length) plan.lernNein=l;
    return plan; }
  function neinFrei(plan,uebung,feld){
    if(!plan || !Array.isArray(plan.lernNein)) return plan;
    plan.lernNein=plan.lernNein.filter(function(x){ return !(x && x.uebung===uebung && x.feld===feld); });
    if(!plan.lernNein.length) delete plan.lernNein;
    return plan; }

  function merke(log,t,uebung,feld,alt,neu){ log.unshift({t:t, uebung:uebung, feld:feld, alt:alt, neu:neu}); if(log.length>MAX_LOG) log.length=MAX_LOG; }

  /* ---------- Katalogwerte ---------- */
  function lerneKatalog(P,sessions,cur,katalog0,aender,jetzt){
    var vor=vorher(sessions,cur), cat=P.catalog;
    cur.ex.forEach(function(e){
      var c=cat[e.name]; if(!c) return;
      var f=form(e,katalog0); if(!f) return;
      if(!juengste(sessions,cur,[e.name],katalog0)) return;                    /* TF-2: nur aus der jüngsten Einheit dieser Übung */
      var prev=null, fp=null;
      for(var i=0;i<vor.length && !prev;i++){ var pe=findEx(vor[i],e.name), pf=pe?form(pe,katalog0):null; if(pf){ prev=vor[i]; fp=pf; } }
      if(!prev) return;
      var jetztStd=stdOf(c), stdCur=(cur.std && cur.std[e.name]) || jetztStd, stdPrev=(prev.std && prev.std[e.name]) || stdCur;
      function frei(fe){ return gleich(jetztStd[fe],stdCur[fe]) && gleich(stdCur[fe],stdPrev[fe]); }       /* Katalogwert seit dem vorigen Auftreten nicht von Hand geändert */
      var myo=f.myo || fp.myo || !!c.myo;
      if(frei("warm") && f.warm===fp.warm && f.warm!==jetztStd.warm && !nein(P,e.name,"warm",f.warm)){ merke(P.lernLog,jetzt,e.name,"warm",jetztStd.warm,f.warm); aender.push({typ:"warm",uebung:e.name,alt:jetztStd.warm,neu:f.warm}); c.warm=f.warm; }
      if(!myo && frei("sets") && f.saetze===fp.saetze && f.saetze>=1 && f.saetze<=6 && f.saetze!==jetztStd.sets && !nein(P,e.name,"sets",f.saetze)){ merke(P.lernLog,jetzt,e.name,"sets",jetztStd.sets,f.saetze); aender.push({typ:"sets",uebung:e.name,alt:jetztStd.sets,neu:f.saetze}); c.sets=f.saetze; }
      if(!myo && frei("drop") && frei("dropAuf")){
        var m=dropMuster(f), mp=dropMuster(fp);
        if(m && mp && m.n===mp.n && (m.n===0 || m.auf===mp.auf)){
          var neuAuf=m.n===0 ? "alle" : m.auf;
          if((m.n!==jetztStd.drop || neuAuf!==jetztStd.dropAuf) && !nein(P,e.name,"drop",m.n ? m.n+"/"+neuAuf : "0")){
            var altT=jetztStd.drop ? jetztStd.drop+"/"+jetztStd.dropAuf : "0", neuT=m.n ? m.n+"/"+neuAuf : "0";
            merke(P.lernLog,jetzt,e.name,"drop",altT,neuT); aender.push({typ:"drop",uebung:e.name,alt:{n:jetztStd.drop,auf:jetztStd.dropAuf},neu:{n:m.n,auf:neuAuf}});
            if(m.n){ c.drop=m.n; if(neuAuf==="letzter") c.dropAuf="letzter"; else delete c.dropAuf; } else { delete c.drop; delete c.dropAuf; }
          }
        }
      }
      if(!myo && frei("folge") && f.folge && f.folge===fp.folge && f.folge!==jetztStd.folge && jetztStd.sets>=2 && !nein(P,e.name,"folge",f.folge)){
        merke(P.lernLog,jetzt,e.name,"folge",jetztStd.folge,f.folge); aender.push({typ:"folge",uebung:e.name,alt:jetztStd.folge,neu:f.folge});
        if(f.folge==="auf") c.folge="auf"; else delete c.folge;
      }
    });
  }

  /* ---------- Reihenfolge ---------- */
  function orte(P,name){ var o=[]; (P.blocks||[]).forEach(function(b,bi){ (b.rotate||[]).forEach(function(v,vi){ if(v.indexOf(name)>=0) o.push({b:bi,v:vi}); }); }); return o; }
  /* Variante(n), die eine Einheit je Block benutzt hat (s.variants, Schlüssel b.key||b.grp); null: unbekannt (alte oder künstliche Einheit) */
  function benutzt(s,b){ var v=s.variants && s.variants[b.key||b.grp]; if(v==null) return null; return Array.isArray(v) ? v : (v<0 ? [] : [v]); }
  /* TF-6: Orte einer Übung im Plan, nur in Varianten, die in beiden Einheiten tatsächlich benutzt wurden */
  function orteBenutzt(P,name,s1,s2){ return orte(P,name).filter(function(o){ var b=P.blocks[o.b], u1=benutzt(s1,b), u2=benutzt(s2,b); return (!u1 || u1.indexOf(o.v)>=0) && (!u2 || u2.indexOf(o.v)>=0); }); }
  /* Stellung von x und y im Plan, gemessen an den benutzten Varianten: {rel:-1|1, gem:[Orte in gemeinsamer Variante], bx, by} oder null (unbestimmt:
     nicht im Plan, verschiedene Varianten desselben Blocks oder in den zwei Einheiten verschiedene Varianten benutzt) */
  function stellung(P,x,y,s1,s2){
    var ox=orteBenutzt(P,x,s1,s2), oy=orteBenutzt(P,y,s1,s2); if(!ox.length || !oy.length) return null;
    var gem=[]; ox.forEach(function(a){ oy.forEach(function(b){ if(a.b===b.b && a.v===b.v) gem.push(a); }); });
    if(gem.length){ var l=P.blocks[gem[0].b].rotate[gem[0].v]; return {rel:l.indexOf(x)<l.indexOf(y) ? -1 : 1, gem:gem}; }
    if(ox[0].b===oy[0].b) return null;
    return {rel:ox[0].b<oy[0].b ? -1 : 1, bx:ox[0].b, by:oy[0].b}; }
  var ORDER_N = 3;
  function bkey(b){ return b ? (b.key||b.grp) : null; }
  /* Reihenfolge-Vorschlag v anwenden: X rückt in den Varianten v.gem direkt vor Y, sonst der Block von X vor den Block von Y */
  function reihenfolgeAnwenden(P,v){ var X=v.uebung, Y=v.vor;
    if(v.gem){ v.gem.forEach(function(o){ var b=P.blocks[o.b], l=b && b.rotate && b.rotate[o.v]; if(!l || l.indexOf(X)<0 || l.indexOf(Y)<0) return; l.splice(l.indexOf(X),1); l.splice(l.indexOf(Y),0,X); }); return; }
    function finde(i,k){ if(P.blocks[i] && bkey(P.blocks[i])===k) return P.blocks[i]; return P.blocks.filter(function(b){ return bkey(b)===k; })[0]||null; }
    var blX=finde(v.bx,v.kx), blY=finde(v.by,v.ky); if(!blX || !blY || blX===blY) return;
    P.blocks.splice(P.blocks.indexOf(blX),1); P.blocks.splice(P.blocks.indexOf(blY),0,blX); }
  function paarPartner(s,e){ if(!e || !e.ss) return null; var q=findEx(s,e.ss); return (q && !q.skipped && q.ss===e.name) ? q : null; }
  function lerneReihenfolge(P,sessions,cur,katalog0,aender,jetzt){
    if(P.cycle && Array.isArray(P.cycle.days) && P.cycle.days.length) return;           /* fester Zyklus: nichts lernen */
    var vor=vorher(sessions,cur), anz=0;
    /* Stellen der Einheit: Paare zählen als eine Stelle (der erste des Paares), der zweite fällt weg */
    /* 2.31.0: „Belegt“ oder „Skip“ (e.belegt) ist keine gewollte Reihenfolge: diese Übungen lernen in dieser Einheit keine Reihenfolge */
    var L=cur.ex.filter(function(e,i){ if(!form(e,katalog0) || e.belegt) return false; var q=paarPartner(cur,e); return !(q && cur.ex.indexOf(q)<i); });
    for(var i=0;i<L.length-1 && anz<MAX_ORDER;i++) for(var j=i+1;j<L.length && anz<MAX_ORDER;j++){
      var X=L[i].name, Y=L[j].name;
      if(nein(P,X,"reihenfolge",Y) || !juengste(sessions,cur,[X,Y],katalog0)) continue;      /* TF-4, TF-2 */
      /* 2.31.0 (Nutzer 22.11.): erst nach 3 Einheiten in Folge mit X vor Y (diese und die zwei letzten gemeinsamen davor) */
      var prevs=[];
      for(var k=0;k<vor.length && prevs.length<ORDER_N-1;k++){ var ex=findEx(vor[k],X), ey=findEx(vor[k],Y); if(ex && ey && form(ex,katalog0) && form(ey,katalog0) && !ex.belegt && !ey.belegt) prevs.push(vor[k]); }     /* Einheiten mit „Belegt“ zählen nicht mit */
      if(prevs.length<ORDER_N-1 || prevs.some(function(q){ return q.ex.indexOf(findEx(q,X))>q.ex.indexOf(findEx(q,Y)); })) continue;  // zu selten oder früher anders herum
      var sts=prevs.map(function(q){ return stellung(P,Y,X,cur,q); });                     // im Plan muss Y vor X stehen
      if(sts.some(function(x){ return !x || x.rel!==-1; })) continue;
      var st=sts[0], v={typ:"reihenfolge",uebung:X,vor:Y};
      if(st.gem) v.gem=st.gem.map(function(o){ return {b:o.b, v:o.v}; });
      else { v.bx=st.by; v.by=st.bx; v.kx=bkey(P.blocks[st.by]); v.ky=bkey(P.blocks[st.bx]); }   // stellung(P,Y,X): bx = Block von Y, by = Block von X; der Block von X rückt vor den von Y
      reihenfolgeAnwenden(P,v); aender.push(v); anz++;
    }
  }

  /* ---------- Paare ---------- */
  function paarIn(liste,a,b){ for(var i=0;i<liste.length;i++){ var p=liste[i]; if(Array.isArray(p) && ((p[0]===a && p[1]===b) || (p[0]===b && p[1]===a))) return i; } return -1; }
  function paarOk(P,n){ var c=P.catalog[n]; return !!c && !c.warmupEx; }          /* 2.31.0: Myo-Übungen dürfen ins Paar */
  /* 2.31.0 (Nutzer 22.11.): Wechsel aus den Zeitstempeln (z.at = Satzende) erkennen, auch ohne „Zusammenpacken“ in der App.
     Paar = die gemachten Sätze von a und b bilden in der Einheit einen zusammenhängenden Abschnitt ohne andere Übung und wechseln dort
     mindestens zweimal die Übung (a, b, a). Ergebnis null oder {erst: Übung mit dem ersten Satz, pause: true = im Wechsel mit Pause}.
     pause: Median der geschätzten Pausen an den Wechseln zwischen Arbeitssätzen (Abstand minus 3,5 s je Wdh und 15 s je Drop) ab PAUSE_WECHSEL */
  var PAUSE_WECHSEL = 30;
  function zeitreihe(s,katalog){ var r=[];
    (s.ex||[]).forEach(function(e){ if(!e || e.skipped || e.warmup || !Array.isArray(e.sets)) return;
      e.sets.forEach(function(z){ if(z && z.at && gemacht(z,e.name,katalog)) r.push({at:+z.at, n:e.name, z:z}); }); });
    return r.sort(function(x,y){ return x.at-y.at; }); }
  function satzDauer(z){ return Math.max(0,(+z.reps||0)*3.5 + 15*((z.drops||[]).filter(function(d){ return d && d.reps>0; }).length)); }
  function zeitWechsel(r,a,b){
    var i0=-1, i1=-1; r.forEach(function(x,i){ if(x.n===a || x.n===b){ if(i0<0) i0=i; i1=i; } });
    if(i0<0) return null;
    var wechsel=0, pausen=[];
    for(var i=i0;i<=i1;i++){ var x=r[i]; if(x.n!==a && x.n!==b) return null;
      if(i>i0 && x.n!==r[i-1].n){ wechsel++; if(x.z.tag!=="W" && r[i-1].z.tag!=="W") pausen.push((x.at-r[i-1].at)/1000 - satzDauer(x.z)); } }
    if(wechsel<2) return null;
    pausen.sort(function(p,q){ return p-q; });
    var med = pausen.length ? pausen[Math.floor(pausen.length/2)] : 0;
    return {erst:r[i0].n, pause:med>=PAUSE_WECHSEL}; }
  function wechselSetze(P,a,b,an){ var l=(Array.isArray(P.supersetsWechsel) ? P.supersetsWechsel : []).filter(function(p){ return !(Array.isArray(p) && ((p[0]===a && p[1]===b) || (p[0]===b && p[1]===a))); });
    if(an) l.push([a,b]); if(l.length) P.supersetsWechsel=l; else delete P.supersetsWechsel; }
  /* TF-7: Welche Übung eines Plan-Paares steht in der Einheit vorn? Wie vor Paket TF die, die im Plan früher steht (Block, Variante, Stelle);
     nur ein gelernt getauschtes Paar (plan.supersetsOrd, [erste, zweite]) legt die Reihenfolge fest. applySupersets im Trainingsmodul folgt derselben Regel. */
  function paarErst(P,a,b){
    var o=Array.isArray(P.supersetsOrd) ? P.supersetsOrd : [], i=paarIn(o,a,b); if(i>=0) return o[i][0];
    var pa=orte(P,a)[0], pb=orte(P,b)[0]; if(!pa || !pb) return a;
    var ka=[pa.b,pa.v,P.blocks[pa.b].rotate[pa.v].indexOf(a)], kb=[pb.b,pb.v,P.blocks[pb.b].rotate[pb.v].indexOf(b)];
    for(var q=0;q<3;q++) if(ka[q]!==kb[q]) return ka[q]<kb[q] ? a : b;
    return a; }
  function ordSetze(P,a,b){            /* a vorn: nur festhalten, wenn die Planstelle anders läge */
    var o=Array.isArray(P.supersetsOrd) ? P.supersetsOrd : [], i=paarIn(o,a,b); if(i>=0) o.splice(i,1);
    P.supersetsOrd=o; if(paarErst(P,a,b)!==a) o.push([a,b]);
    if(!o.length) delete P.supersetsOrd; }
  function ordWeg(P,a,b){ var o=Array.isArray(P.supersetsOrd) ? P.supersetsOrd : [], i=paarIn(o,a,b); if(i>=0){ o.splice(i,1); if(!o.length) delete P.supersetsOrd; } }
  function lerneUebungspaare(P,sessions,cur,katalog0,aender,jetzt){
    var vor=vorher(sessions,cur); P.supersets=Array.isArray(P.supersets)?P.supersets:[]; P.supersetsNo=Array.isArray(P.supersetsNo)?P.supersetsNo:[];
    function letzteGemeinsam(a,b){ for(var k=0;k<vor.length;k++){ var ea=findEx(vor[k],a), eb=findEx(vor[k],b); if(ea && eb && form(ea,katalog0) && form(eb,katalog0)) return vor[k]; } return null; }
    var reihen={};
    function reihe(s){ return reihen[s.id] || (reihen[s.id]=zeitreihe(s,katalog0)); }
    function gepaart(s,a,b){ var ea=findEx(s,a), eb=findEx(s,b); return !!(ea && eb && ((ea.ss===b && eb.ss===a) || zeitWechsel(reihe(s),a,b))); }
    function davor(s,a,b){ return s.ex.indexOf(findEx(s,a))<s.ex.indexOf(findEx(s,b)); }
    var gesehen={};
    cur.ex.forEach(function(e){
      var q=paarPartner(cur,e); if(!q || !form(e,katalog0) || !form(q,katalog0)) return;
      var A=e.name, B=q.name; if(cur.ex.indexOf(e)>cur.ex.indexOf(q) || gesehen[A+"|"+B]) return; gesehen[A+"|"+B]=1;   /* A = erster des Paares in der Einheit */
      if(!juengste(sessions,cur,[A,B],katalog0)) return;                                   /* TF-2 */
      var prev=letzteGemeinsam(A,B); if(!prev || !gepaart(prev,A,B)) return;
      var idx=paarIn(P.supersets,A,B);
      if(idx<0){
        var belegt=P.supersets.some(function(p){ return Array.isArray(p) && (p.indexOf(A)>=0 || p.indexOf(B)>=0); });
        if(belegt || !paarOk(P,A) || !paarOk(P,B) || !davor(prev,A,B) || nein(P,A+" + "+B,"paar","neu")) return;
        P.supersets.push([A,B]); ordSetze(P,A,B); var no=paarIn(P.supersetsNo,A,B); if(no>=0) P.supersetsNo.splice(no,1);
        merke(P.lernLog,jetzt,A+" + "+B,"paar",null,"neu"); aender.push({typ:"paar",aktion:"neu",a:A,b:B});
      } else if(paarErst(P,A,B)===B && davor(prev,A,B) && !nein(P,A+" + "+B,"paar","dreh")){   // gleiche Paarung, aber zweimal in anderer Reihenfolge als der Plan sie legt
        P.supersets[idx]=[A,B]; ordSetze(P,A,B); merke(P.lernLog,jetzt,A+" + "+B,"paar",null,"dreh"); aender.push({typ:"paar",aktion:"dreh",a:A,b:B});
      }
    });
    /* 2.31.0: Im Training selbst gewechselt (Zeitstempel), ohne Paar in der App: schon eine Einheit genügt, das Paar gilt ab dem nächsten Training */
    var namen=cur.ex.filter(function(e){ return !!form(e,katalog0) && !paarPartner(cur,e) && !e.zk && !(Array.isArray(P.zirkel) && P.zirkel.some(function(z){ return z && Array.isArray(z.ex) && z.ex.indexOf(e.name)>=0; })); }).map(function(e){ return e.name; });
    for(var i=0;i<namen.length;i++) for(var j=i+1;j<namen.length;j++){
      var zw=zeitWechsel(reihe(cur),namen[i],namen[j]); if(!zw) continue;
      var A=zw.erst, B=A===namen[i] ? namen[j] : namen[i];
      if(gesehen[A+"|"+B] || gesehen[B+"|"+A]) continue; gesehen[A+"|"+B]=1;
      if(paarIn(P.supersets,A,B)>=0 || !juengste(sessions,cur,[A,B],katalog0)) continue;
      var belegt=P.supersets.some(function(p){ return Array.isArray(p) && (p.indexOf(A)>=0 || p.indexOf(B)>=0); });
      if(belegt || !paarOk(P,A) || !paarOk(P,B) || nein(P,A+" + "+B,"paar","neu")) continue;
      P.supersets.push([A,B]); ordSetze(P,A,B); var no=paarIn(P.supersetsNo,A,B); if(no>=0) P.supersetsNo.splice(no,1);
      wechselSetze(P,A,B,zw.pause);
      merke(P.lernLog,jetzt,A+" + "+B,"paar",null,"neu"); aender.push({typ:"paar",aktion:"neu",a:A,b:B,wechsel:zw.pause,zeit:true});
    }
    /* Plan-Paare, die in beiden letzten gemeinsamen Einheiten getrennt gemacht wurden */
    P.supersets.slice().forEach(function(p){
      if(!Array.isArray(p) || p.length!==2) return;
      var a=p[0], b=p[1], ea=findEx(cur,a), eb=findEx(cur,b);
      if(!ea || !eb || !form(ea,katalog0) || !form(eb,katalog0) || !paarOk(P,a) || !paarOk(P,b)) return;
      if(gepaart(cur,a,b) || !juengste(sessions,cur,[a,b],katalog0) || nein(P,a+" + "+b,"paar","weg")) return;
      var prev=letzteGemeinsam(a,b); if(!prev || gepaart(prev,a,b)) return;
      var i=paarIn(P.supersets,a,b); if(i<0) return;
      P.supersets.splice(i,1); ordWeg(P,a,b); wechselSetze(P,a,b,false); merke(P.lernLog,jetzt,a+" + "+b,"paar",null,"weg"); aender.push({typ:"paar",aktion:"weg",a:a,b:b});
    });
  }

  /* Hauptfunktion: plan = config/plan, sessions = alle Einheiten, aktuell = die gerade abgeschlossene Einheit (auch in sessions).
     Ergebnis: plan = Kopie mit den Änderungen (null, wenn nichts zu lernen ist), aenderungen = Liste für Hinweis und Protokoll */
  function lerne(a){
    var plan=a && a.plan, cur=a && a.aktuell, sessions=(a && a.sessions)||[], jetzt=(a && a.jetzt)||0;
    if(!plan || !plan.catalog || plan.lernen===false || !gueltig(cur) || cur.editingPast) return {plan:null, aenderungen:[]};
    var P=clone(plan), aender=[]; P.lernLog=Array.isArray(P.lernLog) ? P.lernLog : [];
    lerneKatalog(P,sessions,cur,plan.catalog,aender,jetzt);
    /* 2.31.0 (Nutzer 22.11.): Paare und Reihenfolge ändern den Plan nicht selbst, sie werden am Ende des Trainings vorgeschlagen (uebernimm / neinDazu).
       Berechnet auf einer Kopie, damit die Prüfungen dieselbe Grundlage haben wie bisher */
    var Q=clone(P), vor=[];
    lerneUebungspaare(Q,sessions,cur,plan.catalog,vor,jetzt);
    lerneReihenfolge(Q,sessions,cur,plan.catalog,vor,jetzt);
    return {plan:aender.length ? P : null, aenderungen:aender, vorschlaege:vor};
  }
  /* Einen Vorschlag (aus lerne().vorschlaege) übernehmen: Kopie des Plans mit der Änderung und dem Eintrag im Protokoll */
  function uebernimm(plan,v,jetzt){
    var P=clone(plan); P.lernLog=Array.isArray(P.lernLog) ? P.lernLog : [];
    P.supersets=Array.isArray(P.supersets)?P.supersets:[]; P.supersetsNo=Array.isArray(P.supersetsNo)?P.supersetsNo:[];
    if(v.typ==="reihenfolge"){ reihenfolgeAnwenden(P,v); merke(P.lernLog,jetzt||0,v.uebung,"reihenfolge",null,v.vor); return P; }
    if(v.typ!=="paar") return P;
    var a=v.a, b=v.b, i=paarIn(P.supersets,a,b);
    if(v.aktion==="neu"){
      if(i<0 && P.supersets.some(function(p){ return Array.isArray(p) && (p.indexOf(a)>=0 || p.indexOf(b)>=0); })) return P;    /* inzwischen anders gepaart */
      if(i<0) P.supersets.push([a,b]); else P.supersets[i]=[a,b];
      ordSetze(P,a,b); var no=paarIn(P.supersetsNo,a,b); if(no>=0) P.supersetsNo.splice(no,1);
      if(v.zeit) wechselSetze(P,a,b,!!v.wechsel);
    } else if(v.aktion==="dreh"){ if(i<0) return P; P.supersets[i]=[a,b]; ordSetze(P,a,b); }
    else if(v.aktion==="weg"){ if(i<0) return P; P.supersets.splice(i,1); ordWeg(P,a,b); wechselSetze(P,a,b,false); }
    merke(P.lernLog,jetzt||0,a+" + "+b,"paar",null,v.aktion);
    return P; }
  BL.tlLernen = {uebernimm:uebernimm, ORDER_N:ORDER_N, zeitWechsel:function(s,a,b,katalog){ return zeitWechsel(zeitreihe(s,katalog||{}),a,b); }, stdOf:stdOf, form:form, dropMuster:dropMuster, lerne:lerne, neinDazu:neinDazu, neinFrei:neinFrei, neinVon:neinVon, paarErst:paarErst, MAX_LOG:MAX_LOG, MAX_NEIN:MAX_NEIN};
})();
