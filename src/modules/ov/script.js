var PFX="";

/* Heute (Redesign R1, PLAN-REDESIGN 5.1). Liest nur snapshot/aktuell (BL.snapshot, Kern) und kleine Zusatzabfragen für Kacheln.
   Feste IDs, in die Kernmodule schreiben: #ziele-ov (core/50-goals.js), #bio-ov und #bio-sub (data/clocks.js), #dd-ov (data/dontdie.js);
   Abschnittsschalter und Titel der Konfiguration wirken über h-sig, h-ziele, h-bio, h-body, h-train, h-food, h-blood, h-supp (BL.config.applyOverview). */
(function(){
  "use strict";
  var LINKS = {hc:"koerper", tl:"training", er:"ernaehrung", sp:"supplements", bw:"blutwerte"};
  /* Quelle eines Hinweises (Snapshot-Text) -> [Pille, Token] */
  var SRC_TOKEN = {"Körper & Schlaf":["Körper","koerper"], "Training":["Training","training"], "Blutwerte":["Blut","blutwerte"]};
  var BANDTXT = {gruen:"gut erholt", gelb:"normal", rot:"niedrig"};
  function bandTxt(b){ return BANDTXT[b] ? t(BANDTXT[b]) : ""; }
  var SIG_MAX = 3;
  var $ = function(id){ return document.getElementById(id); };
  var t = function(k, p){ return BL.t(k, p); };       /* Quelltext-Schlüssel (deutsch), Platzhalter {name}; die Vorlage und eingefügter Text mit bekanntem Schlüssel übersetzt BL.i18n.watch */
  var S = null, sessOpen = null, asked = false, heroAct = "train", heroSeq = 0, bioSeq = 0, fotoSeq = 0;
  /* Veränderungstext einer Snapshot-Kachel (core/85-snapshot.js schreibt deutsch, auch für Claude): feste Sätze direkt, „<Zahl> ggü. Vorwoche“ und „letzter Wert <Datum>“ mit Platzhalter */
  function tileD(d){
    var m = /^(.*\S) ggü\. Vorwoche$/.exec(d);
    if(m && m[1] !== "unverändert") return t("{x} ggü. Vorwoche", {x: m[1]});
    m = /^letzter Wert (.+)$/.exec(d);
    if(m) return t("letzter Wert {datum}", {datum: m[1]});
    return t(d);
  }

  function slug(s){ return String(s||"").toLowerCase().replace(/ä/g,"ae").replace(/ö/g,"oe").replace(/ü/g,"ue").replace(/ß/g,"ss").replace(/[^a-z0-9]+/g,"_").replace(/^_+|_+$/g,""); }
  function esc(s){ return String(s==null?"":s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];}); }
  function dm(iso){ if(!iso) return ""; var p=String(iso).slice(0,10).split("-"); return p.length===3?BL.i18n.date(iso,"dm"):""; }
  function dmy(iso){ if(!dm(iso)) return ""; return BL.i18n.date(String(iso).slice(0,10),"short2"); }
  function nf(x){ return x==null||!isFinite(x)?"–":BL.i18n.num(x); }
  function arr(x){ return Array.isArray(x)?x:[]; }
  function root(){ return BL.nav && BL.nav.root && BL.nav.root("ov"); }
  function ymd(d){ d=d||new Date(); return d.getFullYear()+"-"+("0"+(d.getMonth()+1)).slice(-2)+"-"+("0"+d.getDate()).slice(-2); }
  function msg(t,k){ var m=$("msg"); m.__alt=null; m.textContent=t||""; m.className="msg"+(k?" "+k:""); m.hidden=!t; }
  /* PA-13: Die Warnung „Daten alt“ bringt den Knopf gleich mit (der eigentliche Knopf steckt in der Faltzeile „Datenstand“) */
  function msgAlt(n){
    var m=$("msg"); if(m.__alt===n && !m.hidden && /\bwarn\b/.test(m.className)) return;
    m.__alt=n; m.className="msg warn"; m.hidden=false;
    m.innerHTML='<span>'+esc(t("heute3.alt",{n:n}))+'</span> <button type="button" class="btn sm" id="msgRefresh">'+esc(t("heute3.alt.btn"))+'</button>';
  }
  function ageDays(iso){ if(!iso) return null; return Math.floor((Date.now()-new Date(iso.length<=10?iso+"T12:00:00":iso).getTime())/864e5); }
  function rel(iso){
    if(!iso) return "–"; var d=new Date(iso), n=new Date();
    var hm=("0"+d.getHours()).slice(-2)+":"+("0"+d.getMinutes()).slice(-2);
    var dd=Math.round((new Date(n.getFullYear(),n.getMonth(),n.getDate())-new Date(d.getFullYear(),d.getMonth(),d.getDate()))/864e5);
    return dd===0?t("heute {zeit}",{zeit:hm}):dd===1?t("gestern {zeit}",{zeit:hm}):dm(iso)+" "+hm;
  }
  function hm(min){ min=Math.max(0,Math.round(min)); return Math.floor(min/60)+":"+("0"+(min%60)).slice(-2); }
  /* Kürzt an einer Wortgrenze, nie mitten in einem Zitat („…“): ein offenes Zitat fällt mit weg */
  function cut(s,n){ s=String(s||"").trim(); if(s.length<=n) return s; var c=s.slice(0,n), i=c.lastIndexOf(" "); if(i>0) c=c.slice(0,i);
    var o=(c.match(/„/g)||[]).length, z=(c.match(/“/g)||[]).length; if(o>z){ var q=c.lastIndexOf("„"); if(q>0) c=c.slice(0,q); }
    return c.replace(/[ ,.;:–-]+$/,"")+"…"; }
  function cfg(){ try{ return BL.config.get(); }catch(e){ return {overview:{ring3:"training",tiles:{},sections:{}},preset:"alles"}; } }
  /* Paket A: Bereich eingeschaltet? (ohne Kern: alles an). Heute zeigt nur Punkte, Hinweise, Werte und Quellen eingeschalteter Bereiche (E12). */
  function ber(b){ try{ return !BL.bereiche || BL.bereiche.an(b); }catch(e){ return true; } }
  /* Quelle eines Hinweises (Snapshot-Text) -> Bereich: Training = Training, alles andere (Körper & Schlaf, Blutwerte, Befinden) = Gesundheit */
  function sigOn(s){ try{ return BL.bereiche && BL.bereiche.signalAn ? BL.bereiche.signalAn(s) : true; }catch(e){ return true; } }
  function sigList(){ return S?arr(S.signale).filter(sigOn):[]; }
  /* Jeder Abschnitt wird für sich gezeichnet: ein Fehler in einem Teil reißt die übrigen Teile nicht mit. */
  function part(name, fn){ try{ fn(); }catch(e){ console.warn("Heute: "+name, e); } }

  function render(snap){ S=snap; try{ renderInner(snap); } finally { try{ BL.config.applyOverview(); }catch(e){} try{ var d=$("doors"); d.closest("section").hidden=d.hidden; }catch(e){} part("Kurzwert Bereiche", updateDoors); } }


  /* ---------- Faltzeilen (D2): <details class="bl2-fold">, zu beim Öffnen der Seite, Kurzwert rechts im Kopf; kein gespeicherter Zustand ---------- */
  var zSeq=0;
  function foldSum(id, txt){ var e=$(id); if(e) e.textContent=txt==null?"":String(txt); }
  function openFold(id){ var d=$(id); if(d && !d.open) d.open=true; return d; }
  async function updateZiele(){
    var seq=++zSeq;
    try{
      if(!BL.goals || !BL.goals.loadAll) return;
      var all=await BL.goals.loadAll(); if(seq!==zSeq) return;
      foldSum("fs-ziele", t("ov.fold.ziele",{n:arr(all&&all.items).filter(function(x){ return x&&x.g&&x.g.status==="aktiv"&&!x.ruht; }).length}));
    }catch(e){ console.warn("Heute: Kurzwert Ziele", e); }
  }
  function initFold(){
    part("Faltzeilen", function(){
      var zb=$("ziele-ov");
      if(zb && window.MutationObserver) new MutationObserver(updateZiele).observe(zb,{childList:true});
      /* Erweiterungszeilen (Supps & Meds, Haut & Pflege, Ernährungs-Check) haben eigene Kopfknöpfe (BL.ui.fold) */
      var ex=$("extRows");
      if(ex && window.MutationObserver) new MutationObserver(function(){ BL.ui.fold.scan(ex); }).observe(ex,{childList:true,subtree:true});
    });
  }
  function updateDoors(){
    var box=$("doors"); if(!box) return;
    var n=Array.prototype.filter.call(box.querySelectorAll(".door"), function(d){ for(var e=d; e && e!==box; e=e.parentNode) if(e.hidden) return false; return true; }).length;
    foldSum("fs-doors", t("ov.fold.doors",{n:n}));
  }
  function chipHtml(c){
    if(!c) return "";
    return '<button type="button" class="src-chip'+(c.cls?' '+c.cls:'')+'" data-sleep-src aria-label="'+esc(c.aria)+'">'+esc(c.text)+'</button>';
  }
  function fm(n){ var r=Math.round(n*10)/10; return (!BL.i18n||BL.i18n.lang()==="de") ? String(r).replace(".",",") : BL.i18n.num(r); }
  function bandTone(b){ return b==="gruen"?"mint":b==="gelb"?"amber":b==="rot"?"coral":""; }
  /* ---------- Heute dran ---------- */
  async function heroState(){
    var H=(S&&S.heute)||{}, tr=H.training||{}, er=ber("health")?H.erholung:null, leer=(!S||S.leer)&&ber("health"), next=null;
    if(sessOpen && sessOpen.open) return {title:t("Training läuft"), sub:sessOpen.title?String(sessOpen.title):t("Deine Einheit ist geöffnet."), btn:t("Fortsetzen"), act:"live"};
    try{ if(BL.tl && typeof BL.tl.nextSession==="function") next=await BL.tl.nextSession(); }catch(e){ console.warn("Heute: BL.tl.nextSession", e); }
    /* H-3: Das Training ist noch nicht bereit und der Snapshot stammt nicht von heute: nichts behaupten („Trainingsplan anlegen“), bis das Ergebnis da ist */
    if(!(next && typeof next==="object" && (next.titel||next.title)) && S && !snapHeute()) return {lade:true, title:t("heute3.tl.lade"), sub:"", btn:t("heute2.btn.oeffnen"), act:"train"};
    if(next && typeof next==="object" && (next.titel||next.title)){
      var k=next.kind, nt=t(next.titel||next.title), s=t(next.untertitel||next.sub||"");
      s=s.replace(/^1 Übungen/,"1 Übung").replace(/^1 exercises/,"1 exercise");   /* L-7: Einzahl (Untertitel kommt aus dem Training) */
      if(k==="offen") return {title:nt, sub:s, btn:t(next.knopf||"Fortsetzen"), act:"live"};
      if(k==="kein-plan") return {title:nt, sub:s, btn:t(next.knopf||"Plan anlegen"), act:"train", alt:leer?t("Gesundheitsdaten verbinden"):""};
      if(k==="ruhe") return {title:nt, sub:s, btn:t(next.knopf||"Training öffnen"), act:"train"};
      return {title:nt, sub:s, btn:t(next.knopf||"Training starten"), act:"start"};
    }
    if(leer && !tr.plan) return {title:t("Erstes Training"), sub:t("Oder verbinde zuerst deine Gesundheitsdaten."), btn:t("Training starten"), act:"start", alt:t("Gesundheitsdaten verbinden")};
    if(!tr.plan) return {title:t("Trainingsplan anlegen"), sub:t("In wenigen Fragen steht dein Plan."), btn:t("Plan anlegen"), act:"train"};
    if(tr.heute || (er && er.band==="rot")) return {title:t("Zone-2-Spaziergang 30 min"), sub:tr.heute?t("Heute schon trainiert: locker bewegen reicht."):t("Erholung niedrig: heute locker bewegen."), btn:t("Training öffnen"), act:"train"};
    return {title:t("Training laut Plan"), sub:tr.ziel?t("Letzte 7 Tage: {a} von {b} Einheiten.",{a:fm(tr.tage7!=null?tr.tage7:tr.woche),b:fm(tr.ziel)}):"", btn:t("Training starten"), act:"start"};
  }
  /* ---------- Hinweise ---------- */
  /* Hinweis in der aktiven Sprache: Signale mit Schlüssel (signal.*) übersetzt BL.snapshot.sigView, alte/fremde Signale laufen über den Quelltext-Schlüssel */
  function sigView(s){
    s=s||{};
    if(s.key && BL.snapshot && BL.snapshot.sigView){ var v=BL.snapshot.sigView(s); return {titel:v.titel==null?"":String(v.titel), text:v.text==null?"":String(v.text)}; }
    return {titel:t(s.titel), text:t(s.text)};
  }
  function signalHtml(s){
    s=s||{}; var q=SRC_TOKEN[s.quelle]||[s.quelle||"",""], cls=s.sev==="bad"?" bad":s.sev==="ok"?" ok":"";
    var v=sigView(s);
    var inner='<i class="dot"></i><span class="st"><b>'+esc(v.titel)+'</b> <span>'+esc(v.text)+'</span></span>'+(q[0]?'<span class="pill">'+esc(t(q[0]))+'</span>':'');
    return q[1] ? '<a class="signal'+cls+'" href="#'+q[1]+'" data-goto="'+q[1]+'">'+inner+'</a>' : '<div class="signal none'+cls+'">'+inner+'</div>';
  }
  /* Kurzwert im Kopf (F-9): auffällige Hinweise (Stufe warn und bad) zählen als „Hinweise“, davon die Stufe bad zusätzlich als „Warnung“; ruhige (ok) stehen getrennt.
     Die Teile hängen mit festen Leerzeichen zusammen, damit ein Umbruch nur zwischen den Teilen fällt. */
  function openSignals(){
    var sg=sigList(), r=root(); if(!r||!sg.length) return;
    BL.ui.sheet(r,{title:"Alle Hinweise", html:'<div class="sig-sheet">'+sg.map(signalHtml).join("")+'</div><button class="btn ghost sm" type="button" data-coach>'+esc(t("Coach fragen"))+'</button>', bind:function(body){
      var b=body.querySelector("[data-coach]"); if(!b) return;
      b.addEventListener("click", function(){
        var titles=sg.slice(0,8).map(function(s){ return s&&sigView(s).titel; }).filter(Boolean).join(", ");
        BL.nav.go("coach",{prompt:t("Erkläre mir diese Hinweise aus meinen Daten und was sie bedeuten können: {titel}.",{titel:titles})});
      });
    }});
  }

  /* ---------- Tür-Kacheln ---------- */
  function setDoor(k,v,c,html){ var a=$("dv-"+k), b=$("dc-"+k); if(a){ if(html) a.innerHTML=html; else a.textContent=v; } if(b) b.textContent=c||""; }
  /* Einnahme heute (C3): snapshot.supplements.heute = {Morgens, Mittags, "Pre-Workout", "Post Workout", Sleep, …weitere Zeiten mit Paket}; true = Paket genommen, false = offen, null/fehlt = kein Paket.
     Die Tür nennt nur die beiden Standardpakete, wenn vorhanden: Morgens als „Morgen“, Sleep als „Abend“; weitere Zeiten (z. B. „Training morgens“) zeigt sie nicht. Haken als SVG-Symbol (kein Zeichen, das Android als Emoji zeichnen kann). */
  function pkgHtml(label, taken){
    return esc(t(label))+" "+(taken ? '<span role="img" aria-label="'+esc(t("Paket genommen"))+'">'+BL.ui.icon("check")+"</span>" : '<span role="img" aria-label="'+esc(t("Paket offen"))+'">–</span>');
  }
  function pkgLine(h){
    if(!h || typeof h!=="object") return "";
    var out=[];
    [["Morgens","Morgen"],["Sleep","Abend"]].forEach(function(p){ var v=h[p[0]]; if(v===true||v===false) out.push(pkgHtml(p[1], v)); });
    return out.join(" · ");
  }
  function renderDoors(){
    var Q=(S&&S.quellen)||{}, fehler=function(k){ return Q[k]&&Q[k].fehler?"Nicht berechenbar":""; };
    part("Ernährung", function(){
      var er=S&&S.ernaehrung;
      if(!er){ setDoor("food","–",fehler("er")||"Noch keine Daten"); return; }
      var zl=(er.ziele&&typeof er.ziele==="object")?er.ziele:{};
      setDoor("food", er.kcal!=null?nf(er.kcal)+" kcal":"–", (zl.protein!=null?t("Protein {a} von {b} g",{a:nf(er.protein),b:nf(zl.protein)}):t("Protein {a} g",{a:nf(er.protein)}))+(er.offen?" · "+t("{n} offen",{n:er.offen}):""));
    });
    part("Blutwerte", function(){
      var bl=S&&S.blut;
      if(!bl||!arr(bl.rows).length){ setDoor("blood","–",fehler("bw")||"Noch keine Abnahme"); return; }
      var rows=arr(bl.rows), out=rows.filter(function(r){ return r&&(r.st==="hi"||r.st==="lo"); }).length, la=typeof bl.letzte_abnahme==="string"?bl.letzte_abnahme:"";
      setDoor("blood", out?t("{n} außerhalb",{n:out}):t("alles im Bereich"), la?t("Abnahme {datum} · {n} Marker",{datum:dmy(la),n:rows.length}):t("{n} Marker",{n:rows.length}));
    });
    part("Supplements", function(){
      var sp=S&&S.supplements, gr=sp?arr(sp.gruppen):[], names={};
      gr.forEach(function(g){ arr(g&&g.items).forEach(function(i){ if(i&&i.name) names[i.name]=1; }); });
      var n=Object.keys(names).length;
      if(!n){ setDoor("supp","–",fehler("sp")||"Keine aktiven Einträge"); return; }
      var line=pkgLine(sp&&sp.heute);
      if(line) setDoor("supp","",t("{n} aktiv",{n:n}),line);
      else setDoor("supp", t("{n} aktiv",{n:n}), gr.slice(0,2).map(function(g){ return g&&g.zeit; }).filter(Boolean).join(" · "));
    });
    part("Körper", function(){
      var c=cfg(), T=S?arr(S.koerper):[], pr=["gewicht","ruhepuls","hrv","blutdruck","schritte","schlaf"];
      var ok=T.filter(function(t){ return t && c.overview.tiles[slug(t.k)]!==false; });
      ok.sort(function(a,b){ var x=pr.indexOf(slug(a.k)), y=pr.indexOf(slug(b.k)); return (x<0?99:x)-(y<0?99:y); });
      var tile=ok[0];
      if(!tile){ setDoor("body","–",fehler("hc")||"Keine Körperdaten"); return; }
      var tu=BL.units?BL.units.tile(tile):{v:tile.v,u:tile.u};
      setDoor("body", tu.v+(tu.u?" "+tu.u:""), t(tile.k)+" · "+tileD(tile.d||""));
    });
  }
  async function renderBioDoor(){
    var seq=++bioSeq;
    try{
      if(!BL.clocks) return;
      if(BL.premium && BL.premium.has && !BL.premium.has("bioage")){ $("dv-bio").textContent="Premium"; return; }
      var db=await BL.store(PFX); if(!db||seq!==bioSeq) return;
      var snap=await db.collection("werte").get();
      var werte=(snap&&snap.docs?snap.docs:[]).filter(function(d){ return d.exists!==false; }).map(function(d){ return Object.assign({id:d.id}, d.data()); });
      var b=BL.clocks.computeAll(werte).filter(function(r){ return r.bortz.alter!=null; })[0];
      if(seq!==bioSeq) return;
      $("dv-bio").textContent=b?"Bortz "+BL.clocks.fmt1(b.bortz.alter):"–";
    }catch(e){ console.warn("Heute: Biologisches Alter", e); }
  }
  async function renderFotoDoor(){
    var seq=++fotoSeq;
    try{
      var db=await BL.store(PFX); if(!db||seq!==fotoSeq) return;
      var snap=await db.collection("fo_meta").orderBy("date","desc").limit(1).get();
      if(seq!==fotoSeq) return;
      var d=snap&&snap.docs&&snap.docs[0]&&snap.docs[0].data();
      if(d&&d.date) setDoor("foto", dmy(d.date), "letzte Session"); else setDoor("foto","–","Noch keine Fotos");
    }catch(e){ setDoor("foto","–","Noch keine Fotos"); }
  }
  /* Erweiterungspunkte heute:rows und heute:doors (BL.ui.ext) */
  function renderExt(){
    var ctx={snapshot:S, today:ymd(), root:root()};
    part("heute:rows", function(){
      BL.ui.ext.render("heute:rows", $("extRows"), ctx).then(function(){ $("extRows").hidden=!$("extRows").children.length; part("Werte-Faltzeile", valsFold); part("Einklappen", function(){ BL.ui.fold.scan($("extRows")); }); });
    });
    part("heute:doors", function(){ BL.ui.ext.render("heute:doors", $("doorsExt"), ctx).then(function(){ part("Kurzwert Bereiche", updateDoors); }); });
  }


  /* ---------- Werte: die bisherigen Ringe als Vergleichsbalken (Erholung, Schlaf, dritter Wert nach config.overview.ring3) ---------- */
  function cmpRow(go, o, sub, chip){
    return '<div class="cmp-row"><a class="cmp-a" href="#'+esc(go)+'" data-goto="'+esc(go)+'">'+BL.ui.v2.cmp(o)+(sub?'<small class="cmp-sub">'+esc(sub)+'</small>':'')+'</a>'+chipHtml(chip)+'</div>';
  }
  function renderCmp(){
    var H=(S&&S.heute)||{}, Q=(S&&S.quellen)||{}, c=cfg(), rows=[], er=H.erholung, sumTxt="";
    var hasHc=!!(Q.hc && !Q.hc.leer && !Q.hc.fehlt), hOn=ber("health");
    /* Erholung: „normal“ und „gut“ stehen im Rahmen (nie in der Warnfarbe), nur „niedrig“ weicht ab. Erholung und Schlaf nur mit Gesundheit (E12). */
    if(hOn) rows.push(er ? cmpRow("koerper:erholung",{name:t("Erholung"), wert:er.score, max:100, text:String(er.score), zustand:er.band==="rot"?"abweichend":"rahmen"}, bandTxt(er.band))
      : cmpRow("koerper:erholung",{name:t("Erholung"), wert:0, max:100, text:"–", zustand:"rahmen"}, t(hasHc?"ab 14 Nächten":"Daten verbinden")));
    if(er && hOn) sumTxt=t("Erholung")+" "+er.score;
    var sl=H.schlaf;
    if(!hOn){ /* ohne Gesundheit kein Schlaf */ }
    else if(sl && typeof sl.dauer_min==="number"){
      /* Quelle der Dauer (config/schlaf.dauer_quelle): Gerät (Standard) oder eigene Puls-Auswertung; fehlt der Puls-Wert dieser Nacht, bleibt der Gerätewert mit Hinweis */
      var wantPuls=!!(BL.sleepUi && BL.sleepUi.dauerQuelle && BL.sleepUi.dauerQuelle()==="puls"), usePuls=wantPuls && typeof sl.dauer_puls_min==="number", dauer=usePuls?sl.dauer_puls_min:sl.dauer_min;
      var ziel=sl.ziel_min||480;
      var tf=sl.tief && typeof sl.tief==="object" && sl.tief.wert!=null && BL.sleepUi ? BL.sleepUi.heuteText(sl.tief, sl.quelle) : null;
      var sub=tf ? tf.text : (sl.delta_min!=null && !usePuls) ? t("{delta} vs. üblich",{delta:(sl.delta_min<0?"−":"+")+hm(Math.abs(sl.delta_min))}) : t("letzte Nacht");
      var old=ageDays(sl.datum); if(old!=null && old>2) sub=t("vom {datum}",{datum:dm(sl.datum)});
      else if(wantPuls && !usePuls) sub=BL.t("sd.dauer.fehlt");
      var qk=usePuls?"puls":"geraet", lbl=function(q){ return BL.sleepUi && BL.sleepUi.dauerLabel ? BL.sleepUi.dauerLabel(q) : (q==="puls"?"Puls":"Gerät"); }, qTxt=lbl(qk);
      var cTxt=wantPuls?lbl("puls"):qTxt, chip=BL.sleepUi && BL.sleepUi.toggleDauer ? {text:cTxt, cls:(wantPuls && !usePuls)?"fallback":"", aria:BL.t("sd.dauer.aria",{quelle:cTxt})} : null;
      rows.push(cmpRow("koerper:schlaf",{name:t("Schlaf"), wert:dauer, max:Math.max(ziel,dauer)*1.1, schnitt:ziel, schnittText:hm(ziel), vergleich:"ziel", text:hm(dauer), zustand:dauer>=420?"rahmen":"abweichend"}, sub, chip));
    } else rows.push(cmpRow("koerper:schlaf",{name:t("Schlaf"), wert:0, max:480, text:"–", zustand:"rahmen"}, t(hasHc?"keine Nacht":"Daten verbinden")));
    /* dritter Wert: Ernährung gehört zu Gesundheit, Training zu Training; ist der gewählte Bereich aus, gilt der andere, sonst entfällt die Zeile */
    var r3=c.overview.ring3==="ernaehrung"?"ernaehrung":"training";
    if(r3==="ernaehrung" && !hOn) r3="training";
    if(r3==="training" && !ber("training")) r3=hOn?"ernaehrung":null;
    if(r3==="ernaehrung"){
      var e=S&&S.ernaehrung, kz=e&&e.ziele&&e.ziele.kcal, kc=e&&e.kcal;
      rows.push(kc!=null&&kz ? cmpRow("ernaehrung",{name:t("Ernährung"), wert:kc, max:Math.max(kz,kc)*1.1, schnitt:kz, schnittText:nf(kz), vergleich:"ziel", text:nf(kc), zustand:"rahmen"}, t("von {n} kcal",{n:nf(kz)}))
        : cmpRow("ernaehrung",{name:t("Ernährung"), wert:0, max:100, text:"–", zustand:"rahmen"}, t("Plan anlegen")));
    } else if(r3==="training"){
      var tr=H.training, n7=tr&&typeof tr.tage7==="number"?tr.tage7:(tr&&typeof tr.woche==="number"?tr.woche:null);
      if(n7!=null && tr.ziel>0 && tr.plan) rows.push(cmpRow("training:hist",{name:t("Training"), wert:n7, max:Math.max(tr.ziel,n7)*1.2, schnitt:tr.ziel, schnittText:fm(tr.ziel), vergleich:"ziel", text:fm(n7), zustand:"rahmen"}, t("training2.st.woche")));      /* Rechenprüfung 03.12.: Wochenschnitt (8-Tage-Regel), Beschriftung wie die Start-Kachel im Training */
      else if(n7) rows.push(cmpRow("training",{name:t("Training"), wert:n7, max:Math.max(n7,1)*1.2, text:fm(n7), zustand:"rahmen"}, t("kein Wochenziel")));
      else rows.push(cmpRow("training",{name:t("Training"), wert:0, max:100, text:"–", zustand:"rahmen"}, t("Plan anlegen")));
    }
    $("cmpBox").innerHTML=rows.join("");
    foldSum("fs-vals", sumTxt);
    valsFold();
  }
  /* Faltzeile „Werte“ ohne Inhalt (nur Haut: weder Vergleichsbalken noch Erweiterungszeilen) entfällt ganz */
  function valsFold(){
    var f=$("fold-vals"), sec=f&&f.closest("section"), has=!!$("cmpBox").children.length || !$("extRows").hidden && !!$("extRows").children.length;
    if(sec) sec.hidden=!has;
  }

  /* ---------- Tagesuhr: Punkte, Antwort-Satz, Als Nächstes, Zeitliste ---------- */
  var N={last:null, starts:[]}, D={items:[], sorted:[], pick:[]}, daySeq=0, nightSeq=0, nowTimer=null;
  function nowMin(){ var d=new Date(); return d.getHours()*60+d.getMinutes(); }
  function minOf(ms){ var d=new Date(ms); return d.getHours()*60+d.getMinutes(); }
  function addYmd(s,n){ var p=s.split("-"); return ymd(new Date(+p[0],+p[1]-1,+p[2]+n,12)); }
  /* Nächte aus hc_schlaf: Nachtwahl der Geräte (pickSleep); ohne Treffer die längste Sitzung je Tag. Nur Nächte mit Beginn und Ende. */
  function nightsFrom(rows){
    var out=[], pk={}, valid=function(n){ return n && isFinite(n.start) && isFinite(n.ende) && n.ende>n.start; };
    try{ pk=BL.healthMap && BL.healthMap.pickSleep ? BL.healthMap.pickSleep(rows) : {}; }catch(e){ pk={}; }
    Object.keys(pk).sort().forEach(function(d){ var n=pk[d] && pk[d].nacht; if(valid(n)) out.push({datum:d, start:n.start, ende:n.ende, schlaf:n.schlaf}); });
    if(out.length) return out;
    var by={};
    rows.forEach(function(r){ if(r && typeof r.datum==="string" && valid(r) && (!by[r.datum] || (r.schlaf||0)>(by[r.datum].schlaf||0))) by[r.datum]=r; });
    return Object.keys(by).sort().map(function(d){ return {datum:d, start:by[d].start, ende:by[d].ende, schlaf:by[d].schlaf}; });
  }
  async function loadNights(){
    var seq=++nightSeq;
    try{
      var db=await BL.store(PFX); if(!db||seq!==nightSeq) return;
      var snap=await db.collection("hc_schlaf").orderBy("datum","desc").limit(80).get();
      if(seq!==nightSeq) return;
      var rows=(snap&&snap.docs?snap.docs:[]).filter(function(d){ return d.exists!==false; }).map(function(d){ return d.data(); });
      var ns=nightsFrom(rows);
      N.last=ns.length?ns[ns.length-1]:null; N.starts=ns.slice(-14).map(function(n){ return n.start; });
    }catch(e){ console.warn("Heute: Nächte", e); }
    part("Tagesuhr", renderDay);
  }
  function secOn(k){ try{ return BL.config.sectionOn(k); }catch(e){ var s=cfg().overview.sections; return !s || s[k]!==false; } }
  function staleHours(){
    var Q=(S&&S.quellen)||{}, q=Q.hc;
    if(!q || q.fehlt || q.leer || typeof q.stand!=="string") return null;
    var st=q.stand, ms=new Date(st.length<=10?st+"T23:59:00":st).getTime();
    return isFinite(ms) ? Math.max(0,(Date.now()-ms)/36e5) : null;
  }
  /* NS-1: Zustand „gerade erfasst“, bis der Snapshot den Tag kennt (oder 10 s vergangen sind oder „Rückgängig“ greift); Sperre für einen zweiten Tipp auf „Als Nächstes“ (performance.now, die Testuhr steht) */
  var erJetzt=null, erTimer=null, nextLock=0;
  function pnow(){ try{ return performance.now(); }catch(e){ return Date.now(); } }
  function erJetztAus(){ if(!erJetzt) return; erJetzt=null; if(erTimer){ clearTimeout(erTimer); erTimer=null; } part("Tagesuhr", renderDay); }
  /* Tagespunkte (Plan D2): Einnahme je Paket, Check-in, Ernährung, Training, Schlafen; Zeiten aus den üblichen Zeiten (Einstellungen), Schlafen aus den Bettzeiten */
  /* 2.37.0 (H-3): Der Snapshot gilt nur für Angaben „heute“, wenn er heute berechnet wurde. Am Morgen steht sonst der Stand von gestern da (Ernährung erfasst, Training erledigt). */
  function snapHeute(){
    var st=S&&S.erstellt; if(typeof st!=="string") return false;
    var d=new Date(st); return isFinite(d.getTime()) && ymd(d)===ymd();
  }
  /* PB-21: Die Routine der Haut heißt in der Liste „Haut · Morgens“, damit sie nicht wie eine Einnahme aussieht */
  function pflegeName(n){ n=String(n||""); return /^(morgens|mittags|abends?)$/i.test(n.trim())?t("heute3.pflege",{name:n}):n;   /* nur Namen, die allein eine Tageszeit sind; „Gesicht morgens“, „Zähne abends“ bleiben */ }
  var OHNE_ZEIT=2000;   /* Sortierwert für Punkte ohne feste Tageszeit: hinter allen Uhrzeiten */
  function buildItems(plan){
    var c=cfg(), HZ=BL.heute, Z=HZ.zeiten(c, HZ.bettMedian(N.starts)), H=(S&&S.heute)||{}, items=[];
    var ih=BL.intake && BL.intake.heute ? BL.intake.heute() : {pakete:[], checkin:false};
    if(secOn("supp")) ih.pakete.forEach(function(p){
      var done=p.angenommen || p.genommen>=p.gesamt;
      items.push({id:"pk:"+p.zeit, art:"paket", zeit:HZ.paketZeit(p.zeit,Z), name:t("heute2.paket",{zeit:p.label}), wert:done?"":(p.genommen>0?p.genommen+"/"+p.gesamt:String(p.gesamt)), zustand:done?"erledigt":"offen", pkg:p});
    });
    if(ber("health")) items.push({id:"checkin", art:"checkin", zeit:Z.checkin, name:t("heute2.checkin"), wert:"", zustand:ih.checkin?"erledigt":"offen", knopf:t("heute2.btn.checkin")});
    if(secOn("food")){
      var er=null; try{ er=BL.er && BL.er.today ? BL.er.today() : null; }catch(e){}
      var e=S&&S.ernaehrung, fr=snapHeute(),
          eh=!er && e && fr && e.heute && typeof e.heute==="object" ? e.heute : null,   /* Stand von heute aus dem Snapshot, solange das Modul Ernährung nicht offen war (sonst gälte der Referenztag als erfasst) */
          kcal=er?er.kcal:(eh?eh.kcal:(fr&&e&&!e.heute?e.kcal:null)), zk=er?er.ziel_kcal:(e&&e.ziele&&e.ziele.kcal),
          hat=er?!!er.erfasst:(eh?!!eh.erfasst:(kcal!=null && kcal>0)), uebern=er?!!er.uebernommen:(eh?!!eh.uebernommen:false);
      /* 2.37.0 (H-1): „erledigt“ erst, wenn Standardtag oder Vorlage übernommen ist oder das kcal-Ziel zu 70 % erreicht ist; ein einzelner Snack macht den Tag nicht fertig */
      var erf=hat && (uebern || (kcal>0 && zk>0 && kcal/zk>=0.7));
      if(erJetzt && erJetzt.datum===ymd()){ erf=true; hat=true; if(erJetzt.kcal!=null) kcal=erJetzt.kcal; }   /* NS-1 (D3 S Teil 0): gerade erfasst – sofort als erfasst zeigen, ohne auf den Neubau des Snapshots zu warten */
      var hatKcal=kcal!=null && kcal>0;
      items.push({id:"er", art:"ernaehrung", zeit:Z.ernaehrung, name:t(erf?"heute2.er.erledigt":"heute2.er"), wert:hatKcal?(zk>0?t("heute3.er.zeile",{a:nf(kcal),b:nf(zk)}):nf(kcal)+" kcal"):"", zustand:erf?"erledigt":"offen", knopf:t("heute2.btn.er"), kcal:hatKcal?kcal:null, ziel:zk>0?zk:null});
    }
    if(secOn("training") && plan){
      var tr=H.training||{}, done=!!tr.heute && plan.act!=="live" && snapHeute();   /* H-3: „Heute trainiert“ aus dem Snapshot von gestern zählt nicht */
      if(plan.lade) items.push({id:"tl", art:"training", zeit:Z.training, name:t("heute3.tl.lade"), wert:"", zustand:"offen", knopf:t("heute2.btn.oeffnen"), tact:"train", lade:true});
      else items.push({id:"tl", art:"training", zeit:Z.training, name:done?t("heute2.training.erledigt"):plan.title, wert:done?"":plan.sub, zustand:done?"erledigt":"offen", knopf:plan.btn, tact:plan.act, fertigName:done});   /* fertigName: der Name sagt schon „erledigt“ (kein zweites „erledigt“ in der Zeile) */
    }
    /* Teil A5 (E17): fällige Pflege-Routinen. Zeit aus der Tageszeit der Routine (morgens, abends) und den üblichen Zeiten; ohne feste Tageszeit: ohneZeit, nur Zeitliste (am Ende), keine Marke */
    var pf=[]; try{ pf=BL.careExt&&ber("skin")?BL.careExt.punkte():[]; }catch(e){ console.warn("Heute: Pflege", e); }
    pf.forEach(function(e){
      var z=e.slot==="morgens"?Z.morgens:e.slot==="abends"?Z.abend:null, fertig=e.uebersprungen||e.state==="voll";
      items.push({id:"pf:"+e.key, art:"pflege", zeit:z==null?OHNE_ZEIT:z, ohneZeit:z==null, name:pflegeName(e.name), sub:e.hinweis||"", pkey:e.key,
        wert:fertig?(e.uebersprungen?t("bereiche.pflege.ausgelassen"):""):(e.gesamt>0?e.erledigt+"/"+e.gesamt:""),
        ariaWert:e.uebersprungen?t("bereiche.pflege.aria.skip"):fertig?null:(e.gesamt>0?t("bereiche.pflege.aria",{n:e.erledigt,m:e.gesamt}):null), zustand:fertig?"erledigt":"offen", fertigName:e.uebersprungen, knopf:t("heute2.btn.oeffnen")});
    });
    /* Protokolle (core/72-protokolle.js): Messung, Routine und Injektion des Tages als eigene Punkte; Ernährung, Training, Supps und Haut stehen schon oben */
    var pp=[]; try{ pp=BL.protokolle&&BL.protokolle.ui&&BL.protokolle.ui.punkte?BL.protokolle.ui.punkte():[]; }catch(e){ console.warn("Heute: Protokolle", e); }
    pp.forEach(function(e){
      var z=e.bereich==="messung"||e.bereich==="injektion"?Z.morgens:e.abend?Z.abend:null, fertig=e.gesamt>0&&e.erledigt>=e.gesamt;
      items.push({id:"pt:"+e.pid, art:"protokoll", zeit:z==null?OHNE_ZEIT:z, ohneZeit:z==null, name:e.name, pid:e.pid, wert:fertig?"":(e.gesamt>0?e.erledigt+"/"+e.gesamt:""), zustand:fertig?"erledigt":"offen", knopf:t("heute2.btn.oeffnen")});
    });
    var sl=H.schlaf;
    if(ber("health")) items.push({id:"sl", art:"schlafen", zeit:(Math.round(Z.schlafen/5)*5)%1440, name:t("heute2.schlafen"), wert:sl&&typeof sl.dauer_min==="number"?t("heute2.zuletzt",{x:hm(sl.dauer_min)+" h"}):"", zustand:"offen", punkt:"nacht"});
    return items;
  }
  /* Kalendertage seit dem Stand (Datum ohne Uhrzeit: heute minus Tag) für „Letzter Abruf vor n Tagen“ */
  function calDays(iso){ var d=new Date(iso.length<=10?iso+"T00:00:00":iso), n=new Date(); return Math.round((new Date(n.getFullYear(),n.getMonth(),n.getDate())-new Date(d.getFullYear(),d.getMonth(),d.getDate()))/864e5); }
  function satzInput(plan, items){
    var H=(S&&S.heute)||{}, er=H.erholung, tr=H.training||{}, h=staleHours(), hcSt=S&&S.quellen&&S.quellen.hc&&S.quellen.hc.stand, ad=h==null||typeof hcSt!=="string"?null:calDays(hcSt);
    var tTag=!!plan && (plan.act==="start"||plan.act==="live"), hOn=ber("health"), tOn=ber("training");
    if(!hOn){ er=null; h=null; ad=null; }
    /* A-5: Erholung und Datenalter nur mit Gesundheit, Training nur mit Training; offene und erledigte Punkte für den Satz ohne beide */
    var pts=(items||[]).filter(function(i){ return i.art!=="schlafen"; });
    var sl=H.schlaf;
    return {gesundheit:hOn, training:tOn, datenStunden:h, abrufTage:ad==null?null:Math.max(1,ad), band:er?er.band:null, score:er&&typeof er.score==="number"?er.score:null, empfehlung:er&&er.empfehlung?er.empfehlung:"",
      trainingstag:tOn&&tTag, trainiert:tOn&&!!tr.heute, keinPlan:!tr.plan, titel:plan&&tTag?plan.title:"",
      offen:pts.filter(function(i){ return i.zustand==="offen"; }).length, gesamt:pts.length,
      schlafMin:hOn&&sl&&typeof sl.dauer_min==="number"?sl.dauer_min:null, schlafText:hOn&&sl&&typeof sl.dauer_min==="number"?hm(sl.dauer_min):""};
  }
  function grundText(g){ return !g ? "" : g.text ? t(g.text) : g.raw ? g.raw : t(g.key, g.p); }
  function openItem(it){
    if(!it) return;
    if(it.art==="paket"){ try{ BL.intake.openDaySheet(root(), ymd(), {zeit:it.pkg.zeit, ausHeute:true});   /* Absprache mit dem Tagesblatt (core/77-ext-log.js): ausHeute = kein Datumsfeld, keine Punkte, Titel „Morgens · n Stück“ */ }catch(e){ console.warn("Heute: Paket-Blatt", e); } return; }
    if(it.art==="checkin"){ BL.nav.go("checkin"); return; }
    if(it.art==="ernaehrung"){ BL.nav.go("ernaehrung",{sub:"heute"}); return; }
    if(it.art==="training"){ trainGo(it.tact); return; }
    if(it.art==="schlafen"){ BL.nav.go("koerper:schlaf"); return; }
    if(it.art==="protokoll"){ try{ BL.protokolle.ui.schritteBlatt(root(), ymd(), it.pid); }catch(e){ BL.nav.go("protokolle"); } return; }
    if(it.art==="pflege"){
      /* Öffnen schreibt nichts; Abhaken geschieht im Blatt. Beim Schließen zeichnet Heute neu und der Fokus kehrt zu Zeile oder Knopf zurück. */
      var r=root(), ae=r&&r.activeElement, von=ae&&ae.closest?(ae.closest("#nextBox")?"#nextBox [data-act=next]":(ae.getAttribute("data-pk")?'.bl2-li[data-pk="'+ae.getAttribute("data-pk")+'"]':"")):"";
      var back=function(){
        var fokus=function(n){   /* solange das Blatt noch steht (Schließen läuft), bleibt der Rest der Seite gesperrt: kurz warten */
          var rr=root(); if(!rr) return;
          if(rr.querySelector(".sheet") && n<20){ setTimeout(function(){ fokus(n+1); }, 50); return; }
          var sel=von||('.bl2-li[data-pk="'+it.pkey+'"]'), el=rr.querySelector(sel); if(!el) el=rr.querySelector('.bl2-li[data-pk="'+it.pkey+'"]'); if(el) el.focus({preventScroll:true});
          D.fokusSel=sel; D.fokusBis=pnow()+4000;   /* zeichnet Heute in den nächsten Sekunden neu (Snapshot nach dem Abhaken) und der Fokus ging verloren, kommt er zurück */
        };
        Promise.resolve(renderDay()).then(function(){ fokus(0); });
      };
      try{ BL.care.openDaySheet(r, ymd(), {key:it.pkey, onClose:back}); }catch(e){ console.warn("Heute: Pflege-Blatt", e); }
      return;
    }
  }
  /* Als-Nächstes-Knopf: nur ein ganz offenes Paket wird direkt genommen (mit „Rückgängig“); alles andere öffnet den bestehenden Weg */
  /* Datumswechsel seit dem letzten Zeichnen: Titel, Stand, Satz, Tagespunkte und Snapshot neu. Gibt true zurück, wenn der Tag gewechselt hat. */
  var dayKey=ymd();
  function dayRoll(){
    var k=ymd(); if(k===dayKey) return false;
    dayKey=k;
    try{ if(BL.nav.render) BL.nav.render(); }catch(e){}
    try{ BL.emit("heute:tag", k); }catch(e){}   /* Einnahme-Log und Check-in rechnen den neuen Tag (core/77-ext-log.js), danach meldet sich "ext:heute:rows" */
    try{ BL.emit("ext:heute:rows", null); }catch(e){}
    part("Tagesuhr", renderDay); part("Hinweise", renderHint); loadNights();
    try{ var p=BL.snapshot&&BL.snapshot.build&&BL.snapshot.build(); if(p&&p.catch) p.catch(function(){}); }catch(e){}
    return true;
  }
  /* Ganz offenes Paket als genommen eintragen, mit „Rückgängig“ (Toast). Gibt true zurück, wenn der Punkt hier behandelt ist; ein teilweise genommenes Paket ist es nicht (Rückgängig würde die schon genommenen Teile mit zurücknehmen): dann öffnet das Blatt. */
  async function paketNehmen(it, toastKey){
    if(!(it && it.art==="paket" && it.zustand==="offen" && it.pkg && it.pkg.genommen===0 && BL.intake && BL.intake.setPackage)) return false;
    var datum=ymd(), z=it.pkg.zeit;
    try{
      await BL.intake.setPackage(datum, z, true);
      BL.ui.toast(t(toastKey,{name:it.name}), {kind:"ok", action:{label:t("heute2.rueckg"), onTap:function(){ BL.intake.setPackage(datum, z, false).catch(function(x){ console.warn("Heute: Rückgängig", x); }); }}});
    }catch(e){ msg(t("heute2.fehler",{fehler:(e&&e.message)||t("unbekannter Fehler")}),"warn"); }
    return true;
  }
  async function doItem(it){
    if(!it) return;
    /* „n nehmen“ schreibt nie auf Grundlage des Vortags: bei Datumswechsel erst neu zeichnen, der nächste Tipp gilt dem neuen Tag */
    if(dayRoll()) return;
    if(await paketNehmen(it, "heute2.genommen")) return;
    /* D3 E / D3 T (S-1): offener Ernährungspunkt wird immer direkt wie Standardtag erfasst (mit „Rückgängig“), auch wenn das Modul Ernährung in dieser Sitzung nie offen war:
       BL.ernaehrung.erfasseStandard (Kern) liest den Tag frisch und legt ihn nur an. Gibt es ihn schon, ist ein Tagesdialog offen oder fehlt die Vorlage, öffnet der bisherige Weg. */
    if(it.art==="ernaehrung" && it.zustand==="offen" && BL.ernaehrung && BL.ernaehrung.erfasseStandard){
      var r=null; nextLock=pnow()+4000;                      /* während des Schreibens tut ein zweiter Tipp nichts */
      try{ r=await BL.ernaehrung.erfasseStandard({leise:true}); }catch(e){ console.warn("Heute: Erfassen", e); }
      if(r && r.grund==="beschaeftigt") return;      /* Doppeltipp: der erste Tipp erfasst schon */
      if(r && r.ok){
        nextLock=pnow()+1500;                                /* NS-1: die Karte zeigt sofort den neuen Zustand; ein zweiter Tipp in dieser Zeit tut nichts */
        erJetzt={datum:r.datum, kcal:r.kcal}; if(erTimer) clearTimeout(erTimer); erTimer=setTimeout(erJetztAus, 10000);
        part("Tagesuhr", renderDay);
        BL.ui.toast(t("ernaehrung2.he.erfasst.toast",{name:r.name}), {kind:"ok", action:{label:t("heute2.rueckg"), onTap:function(){ Promise.resolve(r.undo()).then(function(x){ if(x && x.ok) erJetztAus(); }, function(){ erJetztAus(); }); }}}); return; }
      nextLock=0;
    }
    openItem(it);
  }
  function trainGo(act){
    if(act==="live"){ BL.nav.go("training",{sub:"train"}); return; }
    if(act==="start"){
      var done=function(){ if(BL.nav.current()==="uebersicht") BL.nav.go("training",{sub:"train"}); };
      try{
        if(BL.tl && typeof BL.tl.start==="function"){ var r=BL.tl.start(); if(r && typeof r.then==="function") r.then(done,done); else done(); return; }
      }catch(e){ console.warn("Heute: BL.tl.start", e); }
      done(); return;
    }
    BL.nav.go("training");
  }
  function pickSheet(group){
    var r=root(); if(!r||!group||!group.punkte) return;
    D.pick=group.punkte;
    var html='<div class="bl2-time pick">'+group.punkte.map(function(p,i){ return rowHtml(p,"pick:"+i); }).join("")+'</div>';
    BL.ui.sheet(r,{title:t("heute2.pick.title"), html:html, bind:function(body){
      body.addEventListener("click", function(e){
        var b=e.target.closest&&e.target.closest("[data-it]"); if(!b) return;
        var it=D.pick[+b.getAttribute("data-it").split(":")[1]]; try{ BL.ui.closeAll(); }catch(x){} openItem(it);
      });
    }});
  }
  function rowHtml(it, key){
    var dot=it.punkt==="nacht"?"night":it.zustand==="erledigt"?"ok":"offen";
    var aw=it.ariaWert?it.ariaWert:it.art==="paket"&&it.pkg&&it.zustand!=="erledigt" ? (it.pkg.genommen>0?t("heute2.aria.teil",{a:it.pkg.genommen,b:it.pkg.gesamt}):t("heute2.aria.offen",{n:it.pkg.gesamt})) : it.zustand==="erledigt"&&!it.fertigName ? t("heute2.erledigt") : (it.wert||"");
    var aria=[it.ohneZeit?"":BL.dialMath.hhmm(it.zeit), it.name, aw, it.sub].filter(function(x){ return x!=null && String(x)!==""; }).join(", ");   /* S-5: sauber getrennter Name für Screenreader */
    var row='<button type="button" class="bl2-li'+(it.zustand==="erledigt"?" is-done":"")+'" aria-label="'+esc(aria)+'" data-it="'+esc(key)+'" data-art="'+esc(it.art)+'"'+(it.pkey?' data-pk="'+esc(it.pkey)+'"':"")+'><time>'+esc(it.ohneZeit?"":BL.dialMath.hhmm(it.zeit))+'</time><em class="bl2-dot is-'+dot+'" aria-hidden="true"></em><b>'+esc(it.name)+(it.sub?'<small class="bl2-li-sub">'+esc(it.sub)+'</small>':"")+'</b><span>'+esc(it.wert||(it.zustand==="erledigt"&&!it.fertigName?t("heute2.erledigt"):""))+'</span></button>';
    /* PA-10: Bei einem ganz offenen Paket liegt über dem Kreis ein eigener 44-px-Knopf („abhaken“); ein Tipp daneben öffnet wie bisher das Blatt. Zwei Knöpfe nebeneinander, nie einer im anderen (Tastatur, Screenreader). */
    if(abhakbar(it) && String(key).indexOf("pick:")!==0) return '<div class="bl2-lw">'+row+'<button type="button" class="bl2-ck" data-ck="'+esc(key)+'" aria-label="'+esc(t("heute3.ck.aria",{name:it.name}))+'"></button></div>';
    return row;
  }
  function abhakbar(it){ return !!(it && it.art==="paket" && it.zustand==="offen" && it.pkg && it.pkg.genommen===0 && BL.intake && BL.intake.setPackage); }
  /* Nur ersetzen, wenn sich der Inhalt geändert hat: der Minutentakt soll Fokus (Tastatur, Screenreader) in Zeitliste und Als Nächstes nicht verlieren */
  function setHtml(el, html){ if(el && el.__h!==html){ el.innerHTML=html; el.__h=html; } }
  function renderDay(){ return renderDayAsync(); }
  var lastPlan=null;
  async function renderDayAsync(){
    var seq=++daySeq, plan=null;
    try{ plan=ber("training")?await heroState():null; }catch(e){ console.warn("Heute: Training", e); }   /* ohne Training kein Plan und keine Texte wie „Trainingsplan anlegen“ (E12) */
    if(seq!==daySeq) return;
    lastPlan=plan;
    var HZ=BL.heute, nm=nowMin(), items=buildItems(plan), si=satzInput(plan, items), sa=HZ.satz(si);
    D.items=items; D.sorted=HZ.sortieren(items);
    /* 2.35.0 (B11, Entwurf Nutzer 22.11.): statt 24-Stunden-Uhr ein Satz („Noch n Punkte offen“), Balken, zwei Kacheln (Training, Ernährung) in Klartext */
    D.marks=[];
    var zaehl=items.filter(function(i){ return i.art!=="schlafen"; }), fertigN=zaehl.filter(function(i){ return i.zustand==="erledigt"; }).length, offenN=zaehl.length-fertigN;
    var kopf=offenN?t("heute3.offen",{n:offenN}):zaehl.length?t("heute3.fertig"):t("heute3.leer");
    var pct=zaehl.length?Math.round(fertigN*100/zaehl.length):0;
    var sh='<div class="h3-sum"><p class="h3-kopf">'+esc(kopf)+'</p>';
    if(zaehl.length) sh+='<p class="h3-stand">'+esc(t("heute3.stand",{a:fertigN,b:zaehl.length}))+'</p><div class="h3-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+pct+'" aria-label="'+esc(t("heute3.stand",{a:fertigN,b:zaehl.length}))+'"><i style="width:'+pct+'%"></i></div>';
    sh+='</div>';
    var kach=[], pfeil='<span class="h3-pf" aria-hidden="true">'+BL.ui.icon("zurueck")+'</span>';
    if(ber("training")){
      var tlI=items.filter(function(i){ return i.art==="training"; })[0], tv, ts="", tok=false;
      if(plan && plan.lade){ tv=t("heute3.tl.lade"); }
      else if(tlI && tlI.zustand==="erledigt"){ tv=t("heute3.tl.erledigt"); tok=true; }
      else if(tlI){
        tv=plan&&plan.title?plan.title:t("heute3.tl.heute");
        /* K-9: bei „Locker trainieren“ steht der Grund dabei, sonst widerspricht die Kachel dem Wert „Erholung normal“ im Körper-Bereich */
        if(sa&&(sa.art==="locker"||sa.art==="reduzieren")){ ts=t(sa.satz); var gr=grundText(sa.grund); if(gr) ts+=" "+gr; } else ts=t("heute3.tl.heute");
      }
      else { tv=t("heute3.tl.frei"); ts=sa&&sa.art==="frei"&&sa.grund?grundText(sa.grund):""; }
      kach.push('<a class="h3-k" href="#training" data-kachel="tl">'+pfeil+'<small>'+esc(t("heute3.tl"))+'</small><b'+(tok?' class="ok"':'')+'>'+esc(tv)+'</b>'+(ts?'<small>'+esc(ts)+'</small>':'')+'</a>');
    }
    var erI=items.filter(function(i){ return i.art==="ernaehrung"; })[0];
    if(erI){
      var eOk=erI.zustand==="erledigt", ev, es="", bar="";
      if(erI.kcal!=null){
        ev=erI.ziel?t("heute3.er.von",{a:nf(erI.kcal),b:nf(erI.ziel)}):nf(erI.kcal)+" kcal";
        if(erI.ziel){ var ep=Math.max(0,Math.min(100,Math.round(erI.kcal*100/erI.ziel))); bar='<span class="h3-mb'+(eOk?' ok':'')+'" aria-hidden="true"><i style="width:'+ep+'%"></i></span>'; }
      } else { ev=t("heute3.er.leer"); if(erI.ziel) es=t("heute3.er.ziel",{n:nf(erI.ziel)}); }
      kach.push('<a class="h3-k" href="#ernaehrung" data-kachel="er">'+pfeil+'<small>'+esc(t("heute3.er"))+'</small><b'+(eOk?' class="ok"':'')+'>'+esc(ev)+'</b>'+bar+(es?'<small>'+esc(es)+'</small>':'')+'</a>');
    }
    if(kach.length) sh+='<div class="h3-ks">'+kach.join("")+'</div>';
    setHtml($("dialBox"), sh);
    D.satz=sa;
    /* Als Nächstes */
    var nx=HZ.naechster(items.filter(function(i){ return !i.lade; })), nb2=$("nextBox");
    D.next=nx;
    if(nx){
      var k=nx.ohneZeit?t("bereiche.pflege.ohneZeit"):t(nm-nx.zeit>120?"heute2.next.offen":nx.zeit<=nm?"heute2.next.seit":"heute2.next.um",{zeit:BL.dialMath.hhmm(nx.zeit)});   /* H-6: mehr als 2 h überfällig: „Seit 09:00 offen“ statt „geplant für 09:00“ */
      var kn=nx.art==="paket"?(nx.pkg.genommen===0?t("heute2.btn.nehmen",{n:nx.pkg.gesamt}):t("heute2.btn.oeffnen")):(nx.knopf||t("heute2.btn.oeffnen"));
      setHtml(nb2, BL.ui.v2.next({k:k, titel:nx.name, knopf:kn, knopfAria:kn+", "+nx.name, act:"next"}));   /* S-5: der Knopfname nennt den Punkt */
    } else if(items.some(function(i){ return i.art!=="schlafen"; })) setHtml(nb2, '<div class="bl2-next is-done"><div class="bl2-next-t"><b>'+esc(t("heute2.next.fertig"))+'</b></div></div>');
    else setHtml(nb2, "");   /* heute nichts fällig: keine Karte „Alles erledigt.“, sie steht nur, wenn es Punkte gab und alle erledigt sind */
    $("nextSec").hidden=!nb2.__h;
    renderWeek();
    /* Zeitliste */
    $("h-time").textContent=t("heute2.time");
    /* 2.35.0 (B11): Liste in zwei Teilen, offen zuerst; Schlüssel l:i bleiben die Stelle in D.sorted (openItem) */
    var lo=[], le=[], info="";
    D.sorted.forEach(function(it,i){
      if(it.art==="schlafen"){ info=rowHtml(it,"l:"+i); return; }   /* PA-21: „Schlafen“ ist eine Info, kein Punkt: abgesetzt unter beiden Listen, zählt nicht zu „Offen“ */
      (it.zustand==="erledigt"?le:lo).push(rowHtml(it,"l:"+i));
    });
    setHtml($("timeList"), (lo.length?'<h3 class="h3-lh">'+esc(t("heute3.liste.offen"))+'</h3>'+lo.join(""):"")+(le.length?'<h3 class="h3-lh">'+esc(t("heute3.liste.erledigt",{n:le.length}))+'</h3>'+le.join(""):"")+(info?'<div class="h3-info"><h3 class="h3-lh">'+esc(t("heute3.liste.info"))+'</h3>'+info+'</div>':""));
    if(D.fokusSel){
      var rr=root();
      if(pnow()>D.fokusBis) D.fokusSel=null;
      else if(rr && !rr.activeElement && !rr.querySelector(".sheet")){ var fe=rr.querySelector(D.fokusSel); if(fe) fe.focus({preventScroll:true}); }
    }
  }
  /* Leiste „Diese Woche“ (Paket A, A6, E18): nur mit Training und ohne Gesundheit, nur mit einem Plan, der plan.meta.tage_pro_woche trägt.
     Der Plan kennt keine festen Wochentage. Zustände je Tag: erledigt (abgeschlossene Einheit), heute, frei. Rechts „n von m Einheiten“ (m = tage_pro_woche).
     Daten nur aus dem Bestand: config/plan und sessions. Keine Aktion, nichts wird geschrieben. */
  var weekSeq=0;
  function planTage(p){
    var m=p&&typeof p==="object"&&p.meta&&typeof p.meta==="object"?p.meta:null, n=m?Math.round(Number(m.tage_pro_woche)):0;
    return (n>=1&&n<=7)?n:0;
  }
  async function renderWeek(){
    var seq=++weekSeq, sec=$("weekSec"), box=$("weekBox"); if(!sec||!box) return;
    var hide=function(){ sec.hidden=true; if(box.__h){ box.innerHTML=""; box.__h=""; } };
    if(!ber("training") || ber("health")) return hide();
    var plan=null, sessions=[];
    try{
      var db=await BL.store(PFX); if(!db) return hide();
      var pd=await db.doc("config/plan").get(); plan=pd&&pd.exists?pd.data():null;
      if(!planTage(plan)){ if(seq===weekSeq) hide(); return; }
      var ss=await db.collection("sessions").orderBy("date","desc").limit(60).get();
      sessions=ss.docs.map(function(d){ return d.data(); });
    }catch(e){ console.warn("Heute: Woche", e); if(seq===weekSeq) hide(); return; }
    if(seq!==weekSeq) return;
    var heute=ymd(), iso=new Date().getDay()||7, mo=addYmd(heute,-(iso-1)), fertig={}, n=0, m=planTage(plan);
    sessions.forEach(function(s){ if(s&&s.finished&&!s.quick&&!s.fake&&typeof s.date==="string"){ fertig[s.date]=true; if(s.date>=mo&&s.date<=addYmd(mo,6)) n++; } });
    var cells=[];
    for(var i=0;i<7;i++){
      var d=addYmd(mo,i), wd=i+1, z=fertig[d]?"erledigt":d===heute?"heute":"frei";
      var lang=BL.i18n.isoDayName(wd,"long"), kurz=BL.i18n.isoDayName(wd,"short"), zt=t("bereiche.woche.s."+z);
      var glyph=z==="erledigt"?'<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg>':"";
      cells.push('<li class="hdw-t is-'+z+'" data-d="'+d+'"><span class="hdw-p" aria-hidden="true">'+glyph+'</span><span aria-hidden="true">'+esc(kurz)+'</span><span class="sr-only">'+esc(t("bereiche.woche.tag",{tag:lang,zustand:zt}))+'</span></li>');
    }
    var sum=t(m===1?"bereiche.woche.summe.eins":"bereiche.woche.summe",{n:n,m:m});
    setHtml(box,'<div class="hdw" role="group" aria-label="'+esc(t("bereiche.woche.titel")+": "+sum)+'"><div class="hdw-h"><span>'+esc(t("bereiche.woche.titel"))+'</span><span>'+esc(sum)+'</span></div><ul class="hdw-d" role="list">'+cells.join("")+'</ul></div>');
    sec.hidden=false;
  }
  /* Hinweis-Zeile: wichtigster Hinweis (Stufe bad vor warn) plus Zähler; Tipp öffnet die volle Liste als Blatt */
  function renderHint(){
    var sg=sigList(), box=$("hintBox");
    var shown=sg.filter(function(s){ return !(s&&s.sev==="ok"); });
    var top=shown.filter(function(s){ return s.sev==="bad"; })[0]||shown[0];
    if(!top){ box.innerHTML=sg.length?'<button type="button" class="bl2-hint is-ok" data-act="hints"><span>'+esc(t("Keine Auffälligkeiten"))+'</span><span class="n">'+esc(String(sg.length))+'</span></button>':""; }
    else {
      var v=sigView(top), txt=v.titel+(v.text?" – "+cut(v.text,70):"");
      box.innerHTML='<button type="button" class="bl2-hint is-'+(top.sev==="bad"?"crit":"dv")+'" data-act="hints"><span>'+esc(txt)+'</span>'+(sg.length>1?'<span class="n">+'+(sg.length-1)+'</span>':'')+'</button>';
    }
    /* S-3: ohne Gesundheitsdaten bleibt der Weg des alten Zweitknopfs sichtbar: ein Tipp bis „Abruf“ */
    var Q=S&&S.quellen, hcOk=!!(Q&&Q.hc&&!Q.hc.leer&&!Q.hc.fehlt);
    if(S && ber("health") && (S.leer || !hcOk)) box.insertAdjacentHTML("beforeend",'<button type="button" class="bl2-hint is-dv" data-act="connect"><span>'+esc(t("heute2.connect"))+'</span><span class="n">'+esc(t("heute2.connect.go"))+'</span></button>');
    var eh=$("erHint"), n=0; try{ n=BL.erCheck&&BL.erCheck.state?BL.erCheck.state().eintraege.length:0; }catch(e){}
    var vis=n>0 && (!cfg().modules.ernaehrung || BL.config.zeigt("ernaehrung"));
    eh.hidden=!vis; if(vis) eh.innerHTML='<span>'+esc(t("heute2.er.offen",{n:n}))+'</span><span class="n">'+esc(t("heute2.er.pruefen"))+'</span>';
  }

  /* ---------- Gesamtdarstellung ---------- */
  function renderInner(snap){
    var c=cfg();
    $("h-vals").textContent=t("heute2.fold.werte"); $("h-vals").setAttribute("data-def",t("heute2.fold.werte"));
    $("h-data").textContent=t("heute2.fold.data");
    /* Datenstand nur mit einer Quelle, die dort steht (Training: tl; Gesundheit: hc, er, sp, bw). Nur Haut: weder „Stand“ im Kopf noch die Faltzeile. */
    var hatQ=ber("training")||ber("health"), fd=$("fold-data"), fdS=fd&&fd.closest("section"); if(fdS) fdS.hidden=!hatQ;
    $("howT").textContent=t("heute2.how");
    if(!snap){
      $("stand").textContent=t("noch kein Stand");
      try{ BL.ui.setContext(root(), ""); }catch(e){}
    } else if(!hatQ){
      try{ BL.ui.setContext(root(), ""); }catch(e){}
      if(/\bwarn\b/.test($("msg").className)) msg("");
    } else {
      $("stand").textContent=t("Stand {zeit}",{zeit:rel(snap.erstellt)});
      try{ BL.ui.setContext(root(), t("Stand {zeit}",{zeit:rel(snap.erstellt)})); }catch(e){}
      var age=ageDays(snap.erstellt);
      if(age!=null && age>=2) msgAlt(age);
      else if(/\bwarn\b/.test($("msg").className)) msg("");      /* nur die Altersmeldung entfernen; Bestätigungen (ok) und Fortschritt bleiben stehen */
    }
    foldSum("fs-data", snap?rel(snap.erstellt):"");
    part("Datenstand", function(){
      var Q=(snap&&snap.quellen&&typeof snap.quellen==="object")?snap.quellen:{};
      $("sources").innerHTML=["hc","tl","er","sp","bw"].filter(function(k){ return ber(k==="tl"?"training":"health"); }).map(function(k){
        var q=Q[k]||{name:k,fehlt:true}, st=typeof q.stand==="string"?q.stand:null, old=q.fehlt||!!q.fehler||!!q.leer||(k==="hc"&&ageDays(st)>1)||(k==="bw"&&ageDays(st)>90);
        var txt=q.fehler?t("Fehler bei der Berechnung"):q.fehlt?t("nicht gelesen"):q.leer?t("keine Daten"):st?(k==="bw"?t("letzte Abnahme {datum}",{datum:dm(st)}):k==="tl"?t("zuletzt {datum}",{datum:dm(st)}):(k==="hc"&&st.length<=10)?t("Daten bis {datum}",{datum:dm(st)}):rel(st)):t("gelesen");
        return '<a class="src'+(old?' old':'')+'" href="#'+LINKS[k]+'" data-goto="'+LINKS[k]+'" title="'+esc(q.fehler||"")+'"><i></i>'+esc(BL.nav&&BL.nav.labelOf?BL.nav.labelOf(LINKS[k]):t(q.name||k))+' · '+esc(txt)+'</a>';
      }).join("");
    });
    part("Werte", renderCmp);
    part("Tagesuhr", renderDay);
    part("Hinweise", renderHint);
    part("Kacheln", renderDoors);
    renderBioDoor(); renderFotoDoor(); renderExt();
    /* Longevity: Biologisches Alter steht an erster Stelle der Kacheln */
    var bio=$("dr-bio"); if(bio) bio.style.order=c.preset==="longevity"?"-1":"0";
  }

  initFold();
  render(null); $("stand").textContent=t("lädt …");
  /* Heute liest nur snapshot/aktuell. BL.snapshot (Kern) berechnet es aus den lokalen Daten: beim Start, nach Abruf/Import
     und hier auf Knopfdruck. Fehlt das Dokument noch oder stammt es aus der Zeit vor dem Redesign (ohne Block heute), wird es einmal angestoßen. */
  (async function(){
    var db=null; try{ db=await BL.store(PFX); }catch(e){}
    if(!db){ $("stand").textContent="Datenbank nicht verfügbar"; msg("Die lokale Datenbank ist nicht verfügbar. Starte die App neu.","warn"); return; }
    db.doc("snapshot/aktuell").onSnapshot(function(s){
      var d=s.exists ? s.data() : null;
      if(erJetzt && d && d.ernaehrung && d.ernaehrung.heute && d.ernaehrung.heute.erfasst===true){ erJetzt=null; if(erTimer){ clearTimeout(erTimer); erTimer=null; } }   /* der Snapshot kennt den Tag jetzt */
      render(d);
      if((!d || !d.heute) && !asked){ asked=true; try{ BL.snapshot.ensure("ansicht",0).catch(function(){}); }catch(e){} }
    }, function(){ msg("Die Daten konnten nicht geladen werden. Lade die Seite neu.","warn"); });
    loadNights();
  })();

  var rb=$("refresh"); rb.hidden=false;
  async function aktualisieren(){
    if(rb.disabled) return;
    rb.disabled=true; msg("Berechne aus den lokalen Daten …");
    try{
      await BL.snapshot.build();
      msg(t("Die Daten sind aktualisiert."),"ok");
      setTimeout(function(){ if($("msg").textContent===t("Die Daten sind aktualisiert.")) msg(""); },4000);
    }catch(e){
      msg(t("Aktualisieren fehlgeschlagen: {fehler}",{fehler:(e&&e.message)||t("unbekannter Fehler")}),"warn");
    }finally{ rb.disabled=false; }
  }
  rb.addEventListener("click", aktualisieren);
  $("msg").addEventListener("click", function(e){ if(e.target.closest && e.target.closest("#msgRefresh")) aktualisieren(); });
  /* Quellen-Chip der Schlaf-Zeile in „Werte“: schaltet Gerät/Puls um und navigiert nicht */
  $("cmpBox").addEventListener("click", function(e){
    var b=e.target.closest && e.target.closest("[data-sleep-src]"); if(!b) return;
    e.preventDefault(); e.stopPropagation();
    if(!BL.sleepUi || !BL.sleepUi.toggleDauer) return;
    BL.sleepUi.toggleDauer().then(function(q){
      try{ BL.ui.toast(BL.t("sd.dauer.umgeschaltet",{quelle:BL.sleepUi.dauerLabel(q)}),{kind:"ok"}); }catch(x){}
    }).catch(function(x){ console.warn("Heute: Schlafdauer-Quelle", x); });
  });
  /* H-7: Kacheln führen zur Unterseite, wie die Zeilen (Training über trainGo, Ernährung nach „Heute“) */
  $("dialBox").addEventListener("click", function(e){
    var a=e.target.closest&&e.target.closest("[data-kachel]"); if(!a) return;
    e.preventDefault();
    if(a.getAttribute("data-kachel")==="er"){ BL.nav.go("ernaehrung",{sub:"heute"}); return; }
    var p=lastPlan, tl=D.items&&D.items.filter(function(i){ return i.art==="training"; })[0];
    if(p && !p.lade && tl && tl.zustand!=="erledigt") trainGo(p.act); else BL.nav.go("training");
  });
  $("nextBox").addEventListener("click", function(e){ var b=e.target.closest&&e.target.closest("[data-act=next]"); if(!b) return; if(nextLock && pnow()<nextLock) return; doItem(D.next); });
  $("timeList").addEventListener("click", function(e){
    var c=e.target.closest&&e.target.closest("[data-ck]");
    if(c){
      var it=D.sorted[+c.getAttribute("data-ck").split(":")[1]];
      if(!it) return;
      if(dayRoll()) return;   /* wie „n nehmen“: bei Datumswechsel erst neu zeichnen, der nächste Tipp gilt dem neuen Tag */
      D.fokusSel=".bl2-ck"; D.fokusBis=pnow()+4000;   /* die Zeile wandert nach „Erledigt“: der Fokus geht zum nächsten offenen Kreis */
      paketNehmen(it, "heute3.ck.toast").then(function(ok){ if(!ok) openItem(it); });
      return;
    }
    var b=e.target.closest&&e.target.closest("[data-it]"); if(b) openItem(D.sorted[+b.getAttribute("data-it").split(":")[1]]);
  });
  $("hintBox").addEventListener("click", function(e){ if(!e.target.closest) return; if(e.target.closest("[data-act=connect]")) BL.nav.go("abruf"); else if(e.target.closest("[data-act=hints]")) openSignals(); });
  /* „n Tage offen“ (Ernährungs-Check): führt zu Ernährung, Verlauf (dort liegt die Karte) */
  $("erHint").addEventListener("click", function(){ BL.nav.go("ernaehrung",{sub:"verlauf"}); });

  /* Trainingsmodul meldet offene Einheit und Plan (Vertrag: /home/claude/plan/B0-DONE.md); Konfiguration und Erweiterungen zeichnen neu */
  BL.on("tl:session", function(s){ sessOpen=s&&typeof s==="object"?s:null; part("Tagesuhr", renderDay); });
  BL.on("tl:ready", function(){ part("Tagesuhr", renderDay); });
  BL.on("config", function(){ if(S) render(S); else render(null); });
  /* Quelle der Schlafdauer geändert (Chip, Einstellungen) oder beim Start geladen: nur „Werte“ neu zeichnen (der Snapshot enthält beide Werte) */
  function redrawScores(){ if(S) part("Werte", renderCmp); }
  BL.on("schlaf:config", redrawScores); BL.on("schlaf:dauer", redrawScores);
  BL.on("werte", function(){ renderBioDoor(); });
  /* Pakete und Check-in (Einnahme-Log, Befinden) und Ernährungs-Check melden sich über diese Ereignisse */
  BL.on("ext:heute:rows", function(){ part("Tagesuhr", renderDay); part("Hinweise", renderHint); });
  BL.on("er:check", function(){ part("Hinweise", renderHint); });
  BL.on("view", function(tk){ if(tk==="uebersicht"){ if(dayRoll()) return; part("Tagesuhr", renderDay); loadNights(); renderFotoDoor(); renderBioDoor(); } });
  /* „Jetzt“ wandert: jede Minute neu zeichnen, solange Heute offen ist; Breitenwechsel (Drehen, Fenster) ändert Uhrgröße und Bündelung */
  nowTimer=setInterval(function(){ if(dayRoll()) return; if(BL.nav.current()==="uebersicht") part("Tagesuhr", renderDay); }, 60000);
  /* Tageswechsel bei offener App: beim Zurückkehren (sichtbar, Fokus, resume) und per Zeitgeber kurz nach Mitternacht */
  document.addEventListener("visibilitychange", function(){ if(!document.hidden) dayRoll(); });
  window.addEventListener("focus", function(){ dayRoll(); });
  document.addEventListener("resume", function(){ dayRoll(); });
  var midT=null;
  function armMidnight(){ clearTimeout(midT); var n=new Date(), nx=new Date(n.getFullYear(),n.getMonth(),n.getDate()+1,0,0,3); midT=setTimeout(function(){ dayRoll(); armMidnight(); }, Math.max(1000,nx-n)); }
  armMidnight();
  window.addEventListener("resize", function(){ if(BL.nav.current()==="uebersicht") part("Tagesuhr", renderDay); });
  BL.ui.ext.on("heute:rows", renderExt);
  BL.ui.ext.on("heute:doors", renderExt);
})();
