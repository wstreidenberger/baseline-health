var PFX="";

/* Mehr (Token „profil“, PLAN-REDESIGN 4.2, Plan 1.7 Abschnitt 7): Suchzeile, Profilkarte mit Voreinstellung, vier Gruppen (Weitere Bereiche, Auswertung & Berichte, Daten & Verbindungen, App).
   Untertitel der Zeilen kommen aus Snapshot und Datenbank (nur lesen). Erweiterungspunkt profil:rows (BL.ui.ext, Feld group optional, sonst GROUP_OF). */
(function(){
  "use strict";
  var $ = function(id){ return document.getElementById(id); };
  var t = function(k, p){ return BL.t(k, p); };       /* Quelltext-Schlüssel (deutsch), Platzhalter {name}; Text mit bekanntem Schlüssel übersetzt BL.i18n.watch zusätzlich */
  var PRESET_LABEL = {alles:"Alles", kraftsport:"Kraftsport", abnehmen:"Abnehmen", longevity:"Longevity", custom:"Eigene Anpassung"};
  var PRESET_NOTE = {alles:"Alle Bereiche sichtbar", kraftsport:"Training im Mittelpunkt, ohne Blutwerte", abnehmen:"Ernährung im Mittelpunkt", longevity:"Körper und Blutwerte im Mittelpunkt"};
  var subs = {};

  function esc(s){ return String(s==null?"":s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];}); }
  function arr(x){ return Array.isArray(x)?x:[]; }
  function dm(iso){ if(!iso) return ""; var p=String(iso).slice(0,10).split("-"); return p.length===3?BL.i18n.date(String(iso).slice(0,10),"dm"):""; }
  function dmy(iso){ if(!dm(iso)) return ""; return BL.i18n.date(String(iso).slice(0,10),"short2"); }
  function root(){ return BL.nav && BL.nav.root && BL.nav.root("pr"); }
  function cfg(){ return BL.config.get(); }
  function mods(){ return cfg().modules; }
  function vis(k){ return !!(mods()[k] && BL.config.zeigt(k)); }   /* Haken und Bereich (Paket A) */
  function ber(b){ try{ return !BL.bereiche || BL.bereiche.an(b); }catch(e){ return true; } }
  function label(k, fallback){ var m=mods()[k]; return m && m.label ? BL.nav.labelOf(k) : t(fallback || k); }

  /* ---------- Profilkarte ---------- */
  function renderCard(){
    var c=cfg(), name=(c.profile&&c.profile.name)||"", ch=Array.from(name.trim())[0];
    var av=$("pAvatar"); av.innerHTML=ch&&/\p{L}/u.test(ch)?"":BL.ui.icon("profil"); if(ch&&/\p{L}/u.test(ch)) av.textContent=ch.toLocaleUpperCase(BL.i18n.locale());
    $("pName").textContent=name.trim()||t("Dein Profil");
    var dock=BL.config.dockKeys().filter(function(k){ return k!=="uebersicht"&&k!=="coach"; }).map(function(k){ return BL.nav.labelOf(k); });
    $("pPreset").textContent=t("Voreinstellung")+": "+t(PRESET_LABEL[c.preset]||c.preset)+(dock.length?" · Dock: "+dock.join(", "):"");
    /* A-9: Die Bereiche stehen nur auf der Karte, wenn nicht alle an sind */
    var an=BL.bereiche?BL.bereiche.ALLE.filter(function(b){ return BL.bereiche.an(b); }):[], alle=!BL.bereiche||BL.bereiche.alleAn();
    $("pBer").hidden=alle; $("pBerBtn").hidden=alle;
    if(!alle) $("pBer").textContent=t("bereiche.profil",{liste:an.map(function(b){ return BL.bereiche.name(b); }).join(", ")});
    renderCardExt();
  }
  /* Erweiterungen der Profilkarte (Slot profil:card, z. B. Postfach): Knöpfe neben „Voreinstellung wechseln“, optional eine Zeile unter dem Namen */
  function renderCardLine(){
    var lines=[]; BL.ui.ext.list("profil:card").forEach(function(e){ try{ if(typeof e.line==="function"){ var l=e.line(); if(l) lines.push(l); } }catch(x){} });
    var ln=$("pLine"); ln.textContent=lines.join(" · "); ln.hidden=!lines.length;
  }
  function renderCardExt(){
    renderCardLine();
    BL.ui.ext.render("profil:card", $("pExt"), {root:root()});
  }
  function openPresets(){
    var r=root(); if(!r) return;
    var cur=cfg().preset, names=["alles","kraftsport","abnehmen","longevity"], P=BL.config.presets;
    var html='<div class="presets">'+names.map(function(n){
      var d=BL.config.dockKeys({modules:P[n].modules, dock:P[n].dock}).filter(function(k){ return k!=="uebersicht"&&k!=="coach"; }).map(function(k){ return BL.nav.labelOf(k); }).join(" · ");
      return '<button class="popt" type="button" data-preset="'+n+'" aria-pressed="'+(cur===n)+'"><span class="pt"><b>'+esc(t(PRESET_LABEL[n]))+'</b><small>'+esc(t(PRESET_NOTE[n]))+' · Dock: '+esc(d)+'</small></span><i class="tick" aria-hidden="true"></i></button>';
    }).join("")+'</div><p class="sheet-note">'+esc(t("Eine Voreinstellung legt fest, was sichtbar ist und was im Dock steht. Danach lässt sich alles unter Einstellungen einzeln ändern."))+'</p>';
    BL.ui.sheet(r,{title:t("Voreinstellung"), html:html, bind:function(body, h){
      body.addEventListener("click", async function(e){
        var b=e.target.closest&&e.target.closest("[data-preset]"); if(!b) return;
        var n=b.getAttribute("data-preset"); h.close();
        var res=await BL.config.applyPreset(n);
        BL.ui.toast(res&&res.error?t("Voreinstellung nur lokal gesetzt: {fehler}",{fehler:res.error}):t("Voreinstellung „{name}“ gesetzt.",{name:t(PRESET_LABEL[n])}), {kind:res&&res.error?"bad":"ok"});
      });
    }});
  }

  /* ---------- Zeilen in vier Gruppen (Plan 1.7, Abschnitt 7) ---------- */
  var GROUPS = ["bereiche","auswertung","daten","app"];
  var GT = {bereiche:"gtBereiche", auswertung:"gtAuswertung", daten:"gtDaten", app:"gtApp"}, GR = {bereiche:"grpBereiche", auswertung:"grpAuswertung", daten:"grpDaten", app:"grpApp"};
  /* Zuordnung der Erweiterungszeilen (Eintrag mit eigenem Feld group geht vor) */
  var GROUP_OF = {checkin:"bereiche", koerpermasse:"bereiche", eeg:"bereiche", postfach:"daten", einrichtung:"auswertung", report:"auswertung", experimente:"auswertung", longevity:"auswertung", baselinecheck:"auswertung", cloud:"daten", profile:"app"};
  function rowHtml(r){
    return '<button class="row" type="button" data-row="'+esc(r.k)+'" data-goto="'+esc(r.go)+'"><span class="row-ic">'+BL.ui.icon(r.ic)+'</span><span class="row-t"><b>'+esc(r.t)+(BL.beta&&BL.beta.ist(r.go)?BL.beta.html():'')+'</b><small>'+esc(r.sub!=null?r.sub:(subs[r.k]||t(r.s||"")))+'</small></span>'+(r.v?'<span class="row-v">'+esc(r.v)+'</span>':'')+'<i class="chev" aria-hidden="true"></i></button>';
  }
  function fixedRows(){
    var dock=BL.config.dockKeys(), out=[];
    function add(g, order, r, k){ if(!k || (vis(k) && dock.indexOf(k)<0)) out.push({g:g, o:order, r:r}); }
    add("bereiche",10,{k:"ziele", go:"ziele", ic:"ziele", t:label("ziele","Ziele"), s:"Ziele ansehen und anlegen"},"ziele");
    [["blutwerte","Blutwerte",12,"Werte, Verlauf, Altersuhren"],["ernaehrung","Ernährung",20,"Heute, Verlauf, Plan, Lebensmittel"],
     ["koerper","Körper",22,"mehr.row.koerper.sub"],["training","Training",24,"Start, Verlauf, Plan"]].forEach(function(x){
      add("bereiche",x[2],{k:x[0], go:x[0], ic:x[0], t:label(x[0],x[1]), s:x[3]}, x[0]);
    });
    var sp=subs.supplements;
    add("bereiche",14,{k:"supplements", go:"supplements", ic:"supplements", t:label("supplements","Supps & Meds"), sub:sp?t("mehr.row.supps.sub2",{x:sp}):t("mehr.row.supps.sub")},"supplements");
    add("bereiche",16,{k:"fotos", go:"fotos", ic:"fotos", t:label("fotos","Fotos"), s:"Fortschrittsfotos"},"fotos");
    /* E11: ausgeblendete Bereiche als letzte Zeile unter „Weitere Bereiche“, mit Weg zum Einschalten */
    if(BL.bereiche && !BL.bereiche.alleAn()){
      out.push({g:"bereiche", o:97, r:{k:"bereiche", go:"einstellungen:bereiche", ic:"einstellungen", t:BL.bereiche.aus().map(function(b){ return BL.bereiche.name(b); }).join(", "), sub:t("bereiche.mehr.aus"), v:t("bereiche.einschalten")}});
    }
    if(ber("health")) out.push({g:"daten", o:10, r:{k:"abruf", go:"abruf", ic:"abruf", t:t("mehr.row.abruf"), s:"Gesundheitsdaten abrufen"}});
    out.push({g:"daten", o:90, r:{k:"import", go:"import", ic:"import", t:t("Sicherung & Import"), s:"Export, Import und Auto-Backup"}});
    out.push({g:"app", o:10, r:{k:"einstellungen", go:"einstellungen", ic:"einstellungen", t:label("einstellungen","Einstellungen"), sub:t("mehr.row.einstellungen.sub")}});
    out.push({g:"app", o:95, r:{k:"ueber", go:"einstellungen:ueber", ic:"info", t:t("mehr.row.ueber"), sub:t("mehr.row.ueber.sub",{v:BL.versionLabel ? BL.versionLabel() : (BL.version||"")})}});
    return out;
  }
  function groupVis(){
    GROUPS.forEach(function(g){
      var box=$(GR[g]), n=box.children.length; box.hidden=!n; $(GT[g]).hidden=!n;
    });
  }
  function sortGroup(box){
    Array.prototype.slice.call(box.children).sort(function(a,b){ return (+a.getAttribute("data-order")-+b.getAttribute("data-order")) || 0; }).forEach(function(n){ box.appendChild(n); });
  }
  function hubSichtbar(hub){ var l=BL.nav.tokens(); for(var i=0;i<l.length;i++) if(l[i].token===hub) return !!l[i].allowed; return false; }
  function renderRows(){
    var sb=$("pSucheBox"); sb.hidden=!(BL.search && BL.search.open);
    $("pSucheIc").innerHTML=BL.ui.icon("suche");
    GROUPS.forEach(function(g){ $(GR[g]).innerHTML=""; });
    fixedRows().forEach(function(x){
      var d=document.createElement("div"); d.className="fx"; d.setAttribute("data-order", String(x.o)); d.innerHTML=rowHtml(x.r); $(GR[x.g]).appendChild(d);
    });
    /* Erweiterungen: in einen unsichtbaren Container rendern (Zeilen entstehen sofort, ihr Inhalt füllt sich später), dann in ihre Gruppe schieben */
    var staging=document.createElement("div"), list=BL.ui.ext.list("profil:rows"), byId={};
    list.forEach(function(e){ byId[e.id]=e; });
    var done=BL.ui.ext.render("profil:rows", staging, {root:root()});
    Array.prototype.slice.call(staging.children).forEach(function(el){
      var id=el.getAttribute("data-ext"), e=byId[id]||{}, g=e.group||GROUP_OF[id]||"bereiche";
      /* 1.9: Zeilen, deren Ziel ein Reiter eines Hubs ist (BL.nav.register hub), entfallen; Check-in, Körpermaße und EEG liegen unter Körper */
      /* … aber nur, solange der Hub selbst sichtbar ist; ist Körper ausgeblendet, bleiben die Zeilen in Mehr (F-8, Abnahme 1.9.0) */
      var go=e.goto||e.token; try{ var hub=go && BL.nav.meta ? BL.nav.meta(go).hub : null; if(hub && hubSichtbar(hub)){ if(el.parentNode) el.parentNode.removeChild(el); return; } }catch(x){}
      if(GROUPS.indexOf(g)<0) g="bereiche";
      el.setAttribute("data-order", String(typeof e.order==="number"?e.order:50));
      $(GR[g]).appendChild(el);
    });
    GROUPS.forEach(function(g){ sortGroup($(GR[g])); });
    groupVis();
    Promise.resolve(done).then(groupVis);
    try{ BL.config.applyOverview(); }catch(e){}
  }

  /* Standard-Einnahmezeiten über BL.intake.zeitLabel übersetzen (wie im Supplements-Modul), eigene Zeiten bleiben Text */
  function zeitLbl(z){ try{ return BL.intake && BL.intake.zeitLabel ? BL.intake.zeitLabel(z) : String(z); }catch(e){ return String(z); } }

  /* ---------- Untertitel aus den Daten ---------- */
  async function loadSubs(){
    var out={}, db=null; try{ db=await BL.store(PFX); }catch(e){}
    var snap=null; try{ snap=await BL.snapshot.get(); }catch(e){}
    try{
      var gl=await BL.goals.list(), act=arr(gl).filter(function(g){ return g&&g.status==="aktiv"&&BL.bereiche.zielAn(g); });
      var dl=act.map(function(g){ return g.deadline; }).filter(Boolean).sort()[0];
      out.ziele=act.length?t("{n} aktiv",{n:act.length})+(dl?" · "+t("nächste Frist {datum}",{datum:dmy(dl)}):""):t("Noch keine aktiven Ziele");
    }catch(e){}
    if(snap && snap.blut && arr(snap.blut.rows).length){
      var n=arr(snap.blut.rows).filter(function(r){ return r&&(r.st==="hi"||r.st==="lo"); }).length, la=snap.blut.letzte_abnahme;
      out.blutwerte=(la?t("letzte Abnahme {datum}",{datum:dmy(la)})+" · ":"")+(n?t("{n} außerhalb",{n:n}):t("alle im Bereich"));
    } else if(snap) out.blutwerte=t("Noch keine Abnahme");
    if(snap && snap.supplements){
      var names={}, gr=arr(snap.supplements.gruppen); gr.forEach(function(g){ arr(g&&g.items).forEach(function(i){ if(i&&i.name) names[i.name]=1; }); });
      var c=Object.keys(names).length;
      out.supplements=c?t("{n} aktiv",{n:c})+" · "+gr.slice(0,2).map(function(g){ return g&&g.zeit?zeitLbl(g.zeit):""; }).filter(Boolean).join(", "):t("Keine aktiven Einträge");
    }
    if(snap && snap.ernaehrung && snap.ernaehrung.kcal!=null) out.ernaehrung=t("Standardtag {n} kcal",{n:BL.i18n.num(snap.ernaehrung.kcal)});
    if(db){
      try{
        var f=await db.collection("fo_meta").orderBy("date","desc").limit(1).get(), fd=f&&f.docs&&f.docs[0]&&f.docs[0].data();
        out.fotos=fd&&fd.date?t("letzte Session {datum}",{datum:dmy(fd.date)}):t("Noch keine Fotos");
      }catch(e){}
      try{
        var hs=await db.doc("hc_status/letzter_abruf").get(), h=hs&&hs.exists?hs.data():null;
        if(h && h.t){ var d=new Date(h.t); out.abruf=t("Gesundheitsdaten · Stand {zeit}",{zeit:BL.i18n.date(d,"dm")+" "+BL.i18n.time(d)}); }
        else out.abruf=t("Noch kein Abruf");
      }catch(e){}
    }
    try{
      var st=await BL.backup.status();
      out["import"]=st&&st.nativ?(st.letztes&&st.letztes.ok?t("Auto-Backup {datum}",{datum:dmy(st.letztes.datum)}):t("Auto-Backup noch nicht gelaufen")):t("Export und Import als Datei");
    }catch(e){}
    return out;
  }
  var seq=0;
  async function refresh(){
    var my=++seq; renderCard(); renderRows();
    var s=await loadSubs(); if(my!==seq) return;
    subs=s; renderRows();
  }

  $("pSuche").addEventListener("click", function(){ if(BL.search && BL.search.open) BL.search.open({opener:$("pSuche")}); });
  $("pPresetBtn").addEventListener("click", openPresets);
  $("pBerBtn").addEventListener("click", function(){ BL.nav.go("einstellungen",{sub:"bereiche"}); });
  refresh();
  BL.on("view", function(t){ if(t==="profil") refresh(); });
  BL.on("config", function(){ renderCard(); renderRows(); });
  BL.on("profil:wechsel", renderCard);
  BL.ui.ext.on("profil:rows", function(){ renderRows(); });
  BL.ui.ext.on("profil:card", renderCardExt);
  /* nur die Textzeile unter dem Namen neu setzen (Knöpfe bleiben stehen, der Fokus bleibt): z. B. Zähler des Postfachs */
  BL.on("profil:zeile", renderCardLine);
})();
