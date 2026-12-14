var PFX="";
const CATALOG=[
 ["hk","Hämatokrit","Blutbild","%",40,50],["hb","Hämoglobin","Blutbild","g/dl",13.5,17.5],
 ["ery","Erythrozyten","Blutbild","/pl",4.3,5.8],["mcv","MCV","Blutbild","fl",80,96],["mch","MCH","Blutbild","pg",27,33],
 ["mchc","MCHC","Blutbild","g/dl",32,36],["rdw","RDW","Blutbild","%",11.5,14.5],["thr","Thrombozyten","Blutbild","/nl",150,400],
 ["leu","Leukozyten","Blutbild","/nl",4,10],["neu","Neutrophile","Blutbild","/nl",1.8,7.7],["lym","Lymphozyten","Blutbild","/nl",1,4],
 ["mono","Monozyten","Blutbild","/nl",0.1,0.9],
 ["tt","Testosteron gesamt","Hormone","nmol/l",8.6,29],["ft","Testosteron frei","Hormone","ng/ml",null,null],
 ["shbg","SHBG","Hormone","nmol/l",18,54],["e2","Östradiol","Hormone","pmol/l",41,159],
 ["lh","LH","Hormone","IU/l",1.7,8.6],["fsh","FSH","Hormone","IU/l",1.5,12.4],["prl","Prolaktin","Hormone","ng/ml",null,15],
 ["psa","PSA gesamt","Hormone","ng/ml",null,4],["dhea","DHEA-S","Hormone","µg/dl",null,null],["cort","Cortisol","Hormone","µg/dl",null,null],
 ["tsh","TSH","Schilddrüse","mU/l",0.4,4],["ft4","fT4","Schilddrüse","ng/dl",0.9,1.7],["ft3","fT3","Schilddrüse","ng/dl",0.2,0.44],
 ["ldl","LDL","Lipide","mg/dl",null,116],["hdl","HDL","Lipide","mg/dl",40,null],["tg","Triglyzeride","Lipide","mg/dl",null,150],
 ["chol","Gesamtcholesterin","Lipide","mg/dl",null,200],["apob","ApoB","Lipide","mg/dl",null,90],["apoa1","ApoA1","Lipide","mg/dl",110,null],
 ["lpa","Lp(a)","Lipide","nmol/l",null,75],
 ["glu","Glukose (nüchtern)","Stoffwechsel","mg/dl",70,100],["hba1c","HbA1c","Stoffwechsel","mmol/mol",20,42],["ins","Insulin","Stoffwechsel","µU/ml",null,null],["hsc","hs-CRP","Stoffwechsel","mg/l",null,1],
 ["uric","Harnsäure","Stoffwechsel","mg/dl",3.4,7],
 ["krea","Kreatinin","Niere & Leber","mg/dl",0.7,1.2],["egfr","eGFR","Niere & Leber","ml/min",90,null],["cysc","Cystatin C","Niere & Leber","mg/l",null,null],
 ["alt","ALT (GPT)","Niere & Leber","U/l",null,50],["ast","AST (GOT)","Niere & Leber","U/l",null,50],["ggt","GGT","Niere & Leber","U/l",null,60],
 ["alp","ALP","Niere & Leber","U/l",40,130],["ure","Harnstoff","Niere & Leber","mg/dl",17,43],
 ["alb","Albumin","Niere & Leber","g/dl",3.5,5.2],
 ["fer","Ferritin","Eisen & Vitamine","ng/ml",30,400],["vitd","Vitamin D (25-OH)","Eisen & Vitamine","ng/ml",30,null],
 ["b12","Vitamin B12","Eisen & Vitamine","pg/ml",null,null],["holo","Holo-TC","Eisen & Vitamine","pmol/l",50,null],["hcy","Homocystein","Eisen & Vitamine","µmol/l",null,10]
].map(([id,name,cat,unit,lo,hi])=>({id,name,cat,unit,lo,hi}));

/* Übersetzung (Schlüssel = deutscher Text, Übersetzungen in src/i18n/parts/bw.<lang>.json); Fehler dürfen die Ansicht nie blockieren */
const T=(k,p)=>{try{return BL.t(k,p)}catch(e){return k}};
const LOC=()=>{try{return BL.i18n.locale()}catch(e){return"de-DE"}};
/* Kategorien des Katalogs; eigene Kategorien bleiben, wie sie eingegeben wurden. Marker-Namen sind Datenwerte und bleiben unübersetzt. */
const CAT_T={"Blutbild":T("Blutbild"),"Hormone":T("Hormone"),"Schilddrüse":T("Schilddrüse"),"Lipide":T("Lipide"),"Stoffwechsel":T("Stoffwechsel"),"Niere & Leber":T("Niere & Leber"),"Eisen & Vitamine":T("Eisen & Vitamine"),"Entzündung":T("Entzündung"),"Muskel & Pankreas":T("Muskel & Pankreas"),"Sonstige":T("Sonstige")};
const catName=c=>CAT_T[c]||c;
/* Quelle der Referenz ("Labor" wird so gespeichert): nur die Anzeige folgt der Sprache */
const qT=q=>q==="Labor"?T("Labor"):q==="Richtwert"?T("Richtwert"):q;
const esc=s=>String(s==null?"":s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
let _nf=null,_nfl="";
let db=null, WERTE=[], CUSTOM=[], sel=null;
/* Löschen-Symbol als Inline-SVG: Dingbat-Zeichen zeigt Android je nach Schrift als Emoji */
const X_ICO='<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>';
const $=s=>document.querySelector(s);
const fmt=n=>{if(n==null)return"";const x=Number(n);if(!isFinite(x))return String(n);const l=LOC();if(!_nf||_nfl!==l){_nf=new Intl.NumberFormat(l,{maximumFractionDigits:6,useGrouping:false});_nfl=l}return _nf.format(x)};
const fdate=d=>{try{return BL.i18n.date(d,"short")}catch(e){const [y,m,t]=d.split("-");return `${t}.${m}.${y}`}};
const fdate2=d=>{try{return BL.i18n.date(d,"short2")}catch(e){return fdate(d).slice(0,6)+d.slice(2,4)}};
/* Altersuhren: Jahre mit einer Nachkommastelle und Abstand mit Vorzeichen in der Sprache der App */
const f1=x=>{try{return BL.i18n.num(Math.round(x*10)/10,{d:1})}catch(e){return BL.clocks.fmt1(x)}};
const fd=x=>(x>0?"+":x<0?"−":"±")+f1(Math.abs(x));
const markers=()=>[...CATALOG,...CUSTOM];
const M=id=>markers().find(m=>m.id===id)||{id,name:id,cat:"Sonstige",unit:""};
function parseNum(s){s=String(s).trim().replace(",",".");let q="";if(/^[<>]/.test(s)){q=s[0];s=s.slice(1).trim()}const v=parseFloat(s);return isNaN(v)?null:{q,v}}
/* Eine Wahrheitsquelle (wie build_snapshot.py): Laborreferenz im werte-Dokument (ref_lo/ref_hi in der Einheit des gespeicherten
   Werts, null = offen) hat Vorrang vor marker-Collection/Katalog; Einheit aus dem Dokument (einheit), sonst Katalog. */
function refOf(m,w){
  const lab=!!w&&(typeof w.ref_lo==="number"||typeof w.ref_hi==="number");
  return lab?{lo:typeof w.ref_lo==="number"?w.ref_lo:null,hi:typeof w.ref_hi==="number"?w.ref_hi:null,unit:typeof w.einheit==="string"?w.einheit:m.unit,quelle:w.ref_quelle||"Labor"}
            :{lo:m.lo,hi:m.hi,unit:m.unit,quelle:"Richtwert"};
}
const refTxt=r=>r.lo!=null&&r.hi!=null?`${fmt(r.lo)}–${fmt(r.hi)}`:r.hi!=null?`< ${fmt(r.hi)}`:r.lo!=null?`> ${fmt(r.lo)}`:"";
function status(m,w){if(!w)return"";const r=refOf(m,w),v=w.wert;if(r.hi!=null&&v>r.hi&&w.q!=="<")return"hi";if(r.lo!=null&&(v<r.lo||(w.q==="<"&&v<=r.lo)))return"lo";if(r.lo==null&&r.hi==null)return"";return"ok"}
function showStatus(t){const s=$("#status");s.textContent=t;s.classList.toggle("hidden",!t)}
function byMarker(id){return WERTE.filter(w=>w.marker===id).sort((a,b)=>a.datum.localeCompare(b.datum))}

/* Zustand der Liste: Gruppen bleiben beim Neuzeichnen offen/zu, wie du sie gesetzt hast */
const openCats=new Set();let auffOpen=null,showEmpty=false;
const ROOT=()=>BL.nav.root("bw");
/* Mini-Verlauf der letzten Abnahmen (höchstens 6 Punkte) für die Zeilen in „Auffällig“ */
function spark(ws){
  const v=ws.slice(-6).map(w=>w.wert);
  if(v.length<2)return"";
  const lo=Math.min(...v),hi=Math.max(...v),d=hi-lo||1,W=52,H=22,x=i=>2+i*(W-4)/(v.length-1),y=n=>H-3-(n-lo)/d*(H-6);
  const pts=v.map((n,i)=>`${x(i).toFixed(1)},${y(n).toFixed(1)}`);
  return `<svg class="mspark" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true" focusable="false"><polyline points="${pts.join(" ")}"/><circle cx="${x(v.length-1).toFixed(1)}" cy="${y(v[v.length-1]).toFixed(1)}" r="2.4"/></svg>`;
}
function mkRow(m,inf,withSpark){
  const b=document.createElement("button");b.type="button";b.className="mk"+(inf.last?"":" leer");b.dataset.m=m.id;
  const arr=inf.st==="hi"?'<span class="arr hi" aria-hidden="true">↑</span><span class="sr-only">'+T("zu hoch")+'</span>':inf.st==="lo"?'<span class="arr lo" aria-hidden="true">↓</span><span class="sr-only">'+T("zu niedrig")+'</span>':"";
  b.innerHTML=`<span class="dot ${inf.st}"></span><span class="n"></span><span class="v"></span>${arr}${withSpark&&inf.last?spark(inf.ws):""}<i class="chev" aria-hidden="true"></i>`;
  b.querySelector(".n").textContent=m.name;
  b.querySelector(".v").textContent=inf.last?`${inf.last.q||""}${fmt(inf.last.wert)} ${refOf(m,inf.last).unit}`:"–";
  b.onclick=()=>openDetail(m.id);
  return b;
}
function group(cls,title,count,open,body){
  const d=document.createElement("details");d.className="grp "+cls;d.open=!!open;
  d.innerHTML='<summary><span class="gt"></span><span class="gc"></span></summary><div class="grp-b"></div>';
  d.querySelector(".gt").textContent=title;d.querySelector(".gc").textContent=count;
  body.forEach(r=>d.querySelector(".grp-b").append(r));
  return d;
}
function renderList(){
  const cats={};markers().forEach(m=>{(cats[m.cat]=cats[m.cat]||[]).push(m)});
  const info={};let nIn=0,nOut=0,nEval=0,nMeasured=0;const flagged=[];
  markers().forEach(m=>{const ws=byMarker(m.id),last=ws[ws.length-1],st=status(m,last);info[m.id]={ws,last,st};
    if(last){nMeasured++;if(st==="ok"){nIn++;nEval++}else if(st==="hi"||st==="lo"){nOut++;nEval++;flagged.push(m)}}});
  const el=$("#list");el.innerHTML="";
  /* Auffällig: Marker mit letztem Wert außerhalb der Referenz, vor den Kategorien */
  if(flagged.length){
    const open=auffOpen===null?flagged.length<=8:auffOpen;
    const g=group("auff",T("Auffällig"),String(flagged.length),open,flagged.map(m=>mkRow(m,info[m.id],true)));g.id="grpAuff";el.append(g);
  }
  /* Kategorien: zugeklappt; nicht gemessene Marker nur auf Wunsch */
  Object.entries(cats).forEach(([c,ms])=>{
    const meas=ms.filter(m=>info[m.id].last),out=meas.filter(m=>info[m.id].st==="hi"||info[m.id].st==="lo").length;
    const rows=(showEmpty?ms:meas);if(!rows.length)return;
    const cnt=out?T("{n} außerhalb von {m}",{n:out,m:meas.length}):meas.length?T("{n} gemessen",{n:meas.length}):T("keine Werte");
    const g=group("cat",catName(c),cnt,openCats.has(c),rows.map(m=>mkRow(m,info[m.id],false)));g.dataset.cat=c;el.append(g);
  });
  const empty=markers().length-nMeasured,tg=$("#bwShowEmpty");
  tg.hidden=!empty;tg.setAttribute("aria-pressed",String(showEmpty));tg.textContent=(showEmpty?T("Nicht gemessene ausblenden"):T("Nicht gemessene anzeigen"))+" ("+empty+")";
  const labs=[...new Set(WERTE.map(w=>w.labor).filter(Boolean))];
  $("#labs").innerHTML=labs.map(l=>`<option value="${l.replace(/"/g,"")}">`).join("");
  $("#cats").innerHTML=Object.keys(cats).map(c=>`<option value="${esc(c)}"${catName(c)!==c?` label="${esc(catName(c))}"`:""}>`).join("");
  $("#sub").textContent=nMeasured?T("{n} Messwerte · {m} Marker",{n:WERTE.length,m:nMeasured}):"";
  renderHead(nIn,nOut,nEval);
}
/* Kopfkarte: Zähler im/außerhalb des Referenzbereichs (aus refOf/status), letzte Abnahme */
function renderHead(nIn,nOut,nEval){
  const last=WERTE.map(w=>w.datum).filter(Boolean).sort().pop();
  const pct=nEval?nIn/nEval*100:null;
  $("#bwRing").innerHTML=BL.ui.ring({pct,size:"sm",tone:pct==null?"none":pct>=80?"mint":"amber",text:pct==null?"–":Math.round(pct)+"%",label:pct==null?T("Noch keine Werte"):T("{n} von {m} im Referenzbereich",{n:nIn,m:nEval})});
  $("#bwHeadT").textContent=nEval?T("{n} von {m} im Referenzbereich",{n:nIn,m:nEval}):(last?T("Keine Bewertung möglich"):T("Noch keine Werte"));
  const d=last?daysSince(last):null;
  $("#bwHeadS").textContent=last?T("Letzte Abnahme {datum}",{datum:fdate(last)})+(d!=null?" · "+T("vor {n, plural, one {# Tag} other {# Tagen}}",{n:d}):"")+(nOut?" · "+T("{n} außerhalb",{n:nOut}):""):T("Trage deinen ersten Wert ein, dann erscheint hier der Überblick.");
}
function renderClocks(){
  const el=$("#clocks"),sum=$("#clocksSum");
  if(!WERTE.length){el.innerHTML='<p class="meta">'+T("Noch keine Werte.")+'</p>';sum.textContent="–";return}
  if(BL.premium&&!BL.premium.has("bioage")){el.innerHTML=BL.premium.lockHtml("bioage");sum.textContent=T("Premium");return}      /* Feature bioage (Premium-Gate; aktuell kostenlos) */
  const C=BL.clocks,all=C.computeAll(WERTE);
  renderDobNote(C);
  if(!all.length){el.innerHTML='<p class="meta">'+T("Noch keine Abnahme mit den Markern der Altersuhren.")+'</p>';sum.textContent=T("unvollständig");return}
  const ok=all.find(r=>C.CLOCKS.some(c=>r[c.key].alter!=null));
  sum.textContent=ok?C.CLOCKS.filter(c=>ok[c.key].alter!=null).map(c=>c.name.split(" ")[0]+" "+f1(ok[c.key].alter)).join(" · "):T("unvollständig");
  el.innerHTML="";
  C.CLOCKS.forEach(c=>{
    const done=all.filter(r=>r[c.key].alter!=null);
    const best=all.reduce((b,r)=>!b||r[c.key].vorhanden>b[c.key].vorhanden?r:b,null);
    const last=done[0];
    const r=document.createElement("div");r.className="clk-row";
    r.innerHTML=`<span class="clk-n"></span><span class="clk-c"></span><span class="clk-v"></span><span class="clk-d"></span><span class="clk-m"></span>`;
    r.querySelector(".clk-n").textContent=c.name;
    const cc=r.querySelector(".clk-c"),shown=last||best;
    cc.textContent=`${shown[c.key].vorhanden}/${shown[c.key].gesamt}`;cc.classList.toggle("full",!!last);
    const m=[];
    if(last){
      const age=last[c.key].alter,d=age-last.alter;
      r.querySelector(".clk-v").textContent=T("{alter} Jahre ({delta} J vs. {chrono})",{alter:f1(age),delta:fd(d),chrono:f1(last.alter)});
      r.querySelector(".clk-d").textContent=T("Abnahme {datum}",{datum:fdate(last.datum)});
      if(c.key==="pheno")m.push(T("Mit der Konstante der PLOS-Medicine-Korrektur 2019: {alter} Jahre.",{alter:f1(last.pheno.alter_plos)}));
      const caps=last.caps.filter(x=>x.uhr===(c.key==="bortz"?"Bortz":"PhenoAge")).map(x=>x.marker);
      if(caps.length)m.push(T("Begrenzt durch LWC-Cap: {marker}.",{marker:caps.join(", ")}));
      if(done.length>1)m.push(T("Verlauf: {liste}.",{liste:done.map(x=>`${fdate(x.datum)} ${f1(x[c.key].alter)}`).join(" · ")}));
      if(best.datum>last.datum&&best[c.key].fehlt.length)m.push(T("Neuere Abnahme {datum} unvollständig, fehlt: {marker}.",{datum:fdate(best.datum),marker:best[c.key].fehlt.join(", ")}));
    }else{
      r.querySelector(".clk-d").textContent=T("beste Abnahme {datum}",{datum:fdate(best.datum)});
      m.push(T("Fehlt: {marker}",{marker:best[c.key].fehlt.join(", ")}));
    }
    r.querySelector(".clk-m").textContent=m.join(" ");
    el.append(r)});
}
/* Geburtsdatum kommt aus den Einstellungen (config/ui profile.geburtsdatum); ohne Angabe kann kein Alter verglichen werden */
function renderDobNote(C){
  const n=$("#clkDobNote");if(!n)return;
  n.textContent=C.chronoAt(new Date().toISOString().slice(0,10))==null?T("Trage dein Geburtsdatum in den Einstellungen ein, sonst bleibt das chronologische Alter unbekannt."):T("Das chronologische Alter stammt aus deinem Geburtsdatum in den Einstellungen.");
}
/* ---------- Aniva: Nächster Bluttest ---------- */
/* Planungsrichtwerte je Kategorie in Tagen (keine medizinische Empfehlung); änderbar, gespeichert in config/bluttest {intervalle:{Kategorie:Tage}} */
const INT_DEFAULT={"Blutbild":180,"Hormone":90,"Schilddrüse":180,"Lipide":180,"Stoffwechsel":180,"Niere & Leber":180,"Eisen & Vitamine":180,"Entzündung":365,"Muskel & Pankreas":365,"Sonstige":365};
let bluttestCfg={};
const intervalOf=cat=>{const v=bluttestCfg.intervalle&&bluttestCfg.intervalle[cat];return typeof v==="number"&&v>=14&&v<=1095?v:(INT_DEFAULT[cat]||365)};
const daysSince=iso=>Math.max(0,Math.floor((Date.now()-Date.parse(iso+"T12:00:00"))/864e5));
function anivaStatus(){
  const cats={};markers().forEach(m=>{(cats[m.cat]=cats[m.cat]||[]).push(m)});
  const out=[];
  Object.entries(cats).forEach(([cat,ms])=>{
    const ids=new Set(ms.map(m=>m.id)),ds=WERTE.filter(w=>ids.has(w.marker)&&w.datum).map(w=>w.datum).sort(),last=ds[ds.length-1],iv=intervalOf(cat);
    if(!last){out.push({cat,st:"open",rank:2,text:T("{cat} · noch nie gemessen",{cat:catName(cat)}),tip:T("Für diese Kategorie gibt es noch keinen Wert.")});return}
    const age=daysSince(last);
    if(age>=iv+60)out.push({cat,st:"bad",rank:0,text:T("{cat} · überfällig ({n} Tage)",{cat:catName(cat),n:age}),tip:T("Letzte Messung {datum}; Planungsintervall {n} Tage.",{datum:fdate(last),n:iv})});
    else if(age>=iv)out.push({cat,st:"warn",rank:1,text:T("{cat} · fällig ({n} Tage)",{cat:catName(cat),n:age}),tip:T("Letzte Messung {datum}; Planungsintervall {n} Tage.",{datum:fdate(last),n:iv})});
    else out.push({cat,st:"ok",rank:3,text:catName(cat),tip:T("Letzte Messung {datum}; nächste Messung nach {n} Tagen.",{datum:fdate(last),n:iv})});
  });
  /* aktuelle Kategorien in einer Pille zusammenfassen, damit die Karte ruhig bleibt */
  const okc=out.filter(x=>x.st==="ok");
  if(okc.length){out.splice(0,out.length,...out.filter(x=>x.st!=="ok"),{cat:"aktuell",st:"ok",rank:3,text:T("Aktuell: {liste}",{liste:okc.map(x=>catName(x.cat)).join(", ")}),tip:okc.map(x=>catName(x.cat)+": "+x.tip).join(" ")})}
  const has=id=>WERTE.some(w=>w.marker===id);
  const extra=["cysc","apoa1"].filter(id=>!has(id)).map(id=>M(id).name);
  if(extra.length)out.push({cat:"Altersuhren",st:"warn",rank:1,text:T("Für die Altersuhren fehlt: {liste}",{liste:extra.join(", ")}),tip:T("Diese Marker beim Test extra dazubuchen.")});
  return out.sort((a,b)=>a.rank-b.rank);
}
let anivaSub="";
function renderRows(){
  const box=$("#bwRows");
  box.innerHTML='<button class="row" type="button" data-sheet="aniva"><span class="row-ic">'+BL.ui.icon("blutwerte")+'</span><span class="row-t"><b></b><small></small></span><i class="chev" aria-hidden="true"></i></button>';
  box.querySelector("button").setAttribute("data-sheet-title",T("Nächster Bluttest"));
  box.querySelector("b").textContent=T("Nächster Test");
  box.querySelector("small").textContent=anivaSub||T("Bei Aniva buchen, mit Vorbereitung");
}
function renderAniva(){
  const box=$("#aniva-due");if(!box)return;
  const list=WERTE.length?anivaStatus():[{st:"open",text:T("Noch keine Werte erfasst"),tip:T("Sobald du Werte einträgst, zeigt die Karte, welche Kategorien wieder dran sind.")}];
  anivaSub=WERTE.length?(list[0].st==="ok"?T("Alles aktuell"):list[0].text):"";renderRows();
  box.innerHTML="";
  list.forEach(x=>{const p=document.createElement("span");p.className="pill "+x.st;p.textContent=x.text;p.title=x.tip;p.style.cssText="white-space:normal;flex:0 1 auto;max-width:100%;overflow-wrap:anywhere";box.append(p)});
  box.hidden=!list.length;
  let det=$("#aniva-int");
  if(!det){
    det=document.createElement("details");det.id="aniva-int";det.className="aniva-prep";
    const prep=box.parentElement.querySelector(".aniva-prep:not(#aniva-int)");      /* hinter den Hinweisen zur Abnahme */
    (prep||box).insertAdjacentElement("afterend",det);
  }
  if(det.open&&det.contains(document.activeElement))return;       /* nicht während der Eingabe neu zeichnen */
  const cats=[...new Set(markers().map(m=>m.cat))];
  det.innerHTML='<summary>'+T("Intervalle anpassen")+'</summary><p class="note">'+T("Planungsrichtwerte in Tagen, keine medizinische Empfehlung. Sprich Testhäufigkeit und Umfang mit deiner Ärztin oder deinem Arzt ab.")+'</p><div class="aniva-intg"></div><div class="aniva-act"><button class="btn sm" type="button" id="aniva-save">'+T("Intervalle speichern")+'</button></div>';
  const g=det.querySelector(".aniva-intg");g.style.cssText="display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:10px;margin:8px 0";
  cats.forEach(c=>{const l=document.createElement("label");l.textContent=catName(c);const i=document.createElement("input");i.type="number";i.min="14";i.max="1095";i.step="1";i.inputMode="numeric";i.value=String(intervalOf(c));i.dataset.cat=c;l.append(i);g.append(l)});
  det.querySelector("#aniva-save").onclick=async()=>{
    if(!db){showStatus(T("Speicher nicht verfügbar."));return}
    const iv={};g.querySelectorAll("input").forEach(i=>{const v=parseInt(i.value,10);if(v>=14&&v<=1095)iv[i.dataset.cat]=v});
    try{await db.doc("config/bluttest").set({intervalle:iv});showStatus("")}catch(e){showStatus(T("Intervalle konnten nicht gespeichert werden."))}
  };
}
/* Der Link bleibt als Empfehlung gekennzeichnet; das Öffnen läuft über das Feature aniva_link (Premium-Gate; aktuell kostenlos) */
const openAniva=async()=>{
  try{await BL.files.openUrl(BL.LINKS.aniva)}catch(e){showStatus(T("Der Link konnte nicht geöffnet werden."))}
};
$("#aniva-go").onclick=()=>{if(BL.premium)BL.premium.gate("aniva_link",openAniva);else openAniva()};
try{BL.premium&&BL.premium.onChange&&BL.premium.onChange(()=>{renderClocks()})}catch(e){}
function renderSelect(){
  const cur=$("#fm").value;
  $("#fm").innerHTML=markers().map(m=>`<option value="${m.id}">${m.name} (${m.unit})</option>`).join("")+`<option value="__new">${T("Neuer Marker …")}</option>`;
  if(cur)$("#fm").value=cur;
}
/* Runde Achsenschritte (1, 2, 2,5, 5 × 10^n) */
function niceStep(raw){const e=Math.pow(10,Math.floor(Math.log10(raw))),f=raw/e;return(f<=1?1:f<=2?2:f<=2.5?2.5:f<=5?5:10)*e}
function chart(m,ws){
  if(ws.length===0)return"";
  const W=340,H=210,P={l:42,r:14,t:14,b:30},FS=13;
  const vals=ws.map(w=>w.wert);let lo=Math.min(...vals),hi=Math.max(...vals);
  if(m.lo!=null)lo=Math.min(lo,m.lo);if(m.hi!=null)hi=Math.max(hi,m.hi);
  const pad=(hi-lo)*.15||Math.abs(hi)*.2||1;lo=Math.max(0,lo-pad);hi+=pad;
  const step=niceStep((hi-lo)/4),dec=Math.max(0,-Math.floor(Math.log10(step)+1e-9));
  lo=Math.floor(lo/step+1e-9)*step;hi=Math.ceil(hi/step-1e-9)*step;
  const ts=ws.map(w=>Date.parse(w.datum));let t0=Math.min(...ts),t1=Math.max(...ts);if(t0===t1){t0-=864e5*15;t1+=864e5*15}
  const x=t=>P.l+(t-t0)/(t1-t0)*(W-P.l-P.r),y=v=>P.t+(1-(v-lo)/(hi-lo))*(H-P.t-P.b);
  let s=`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(T("Verlauf {name}",{name:m.name}))}">`;
  if(m.lo!=null||m.hi!=null){const a=y(m.hi!=null?m.hi:hi),b=y(m.lo!=null?m.lo:lo);s+=`<rect x="${P.l}" y="${a}" width="${W-P.l-P.r}" height="${b-a}" fill="var(--band)"/>`}
  for(let v=lo,i=0;v<=hi+step/2&&i<12;v+=step,i++){s+=`<line x1="${P.l}" x2="${W-P.r}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)" stroke-width="1"/><text x="${P.l-6}" y="${y(v)+4}" text-anchor="end" font-size="${FS}" fill="var(--muted)">${fmt(+v.toFixed(dec))}</text>`}
  s+=`<polyline fill="none" stroke="var(--accent)" stroke-width="2" points="${ws.map(w=>`${x(Date.parse(w.datum))},${y(w.wert)}`).join(" ")}"/>`;
  const cxs=ws.map(w=>x(Date.parse(w.datum))),lblX=[];
  /* Datumsbeschriftung: erste und letzte immer, dazwischen nur mit Abstand; an den Rändern nach innen geschoben, damit nichts abgeschnitten wird */
  cxs.forEach((cx,i)=>{if(i===0||cx-cxs[lblX[lblX.length-1]]>64)lblX.push(i)});
  const li=ws.length-1;if(!lblX.includes(li)){while(lblX.length>1&&cxs[li]-cxs[lblX[lblX.length-1]]<=64)lblX.pop();lblX.push(li)}
  ws.forEach((w,i)=>{const st=status(m,w),c=st==="hi"?"var(--hi)":st==="lo"?"var(--lo)":"var(--accent)",cx=x(Date.parse(w.datum)),cy=y(w.wert);
    s+=`<circle cx="${cx}" cy="${cy}" r="5" fill="${w.q?"var(--panel)":c}" stroke="${c}" stroke-width="2"><title>${fdate(w.datum)}: ${w.q||""}${fmt(w.wert)} ${m.unit}</title></circle>`;
    if(lblX.includes(i)){const lx=Math.min(Math.max(cx,28),W-28);s+=`<text x="${lx}" y="${H-8}" text-anchor="middle" font-size="${FS}" fill="var(--muted)">${fdate2(w.datum)}</text>`}});
  return s+"</svg>";
}
let detailSheet=null;
/* Marker-Detail: bestehender Knoten #detail im Sheet; der Erweiterungspunkt blutwerte:detail sitzt unter dem Verlauf */
function openDetail(id){
  sel=id;$("#fm").value=id;renderDetail();
  if(detailSheet&&!detailSheet.closed){detailSheet.setTitle(M(id).name);return}
  detailSheet=BL.ui.sheet(ROOT(),{title:M(id).name,node:$("#detail"),onClose:()=>{detailSheet=null}});
}
function renderDetail(){
  const d=$("#detail");if(!sel){d.innerHTML='<p class="meta">'+T("Marker auswählen.")+'</p>';return}
  const m=M(sel),ws=byMarker(sel);
  const ref=refTxt({lo:m.lo,hi:m.hi})||T("keiner hinterlegt");
  const lastRef=ws.length?refOf(m,ws[ws.length-1]):null;
  const lrT=lastRef&&lastRef.quelle!=="Richtwert"?(lastRef.quelle==="Labor"?T("zuletzt bewertet nach Labor-Referenz {ref} {unit}",{ref:refTxt(lastRef)||"–",unit:lastRef.unit}):T("zuletzt bewertet nach {quelle}-Referenz {ref} {unit}",{quelle:lastRef.quelle,ref:refTxt(lastRef)||"–",unit:lastRef.unit})):T("bewertet nach Richtwert");
  d.innerHTML=`<p class="meta">${esc([T("Einheit {unit}",{unit:m.unit||"–"}),T("Richtwert {ref}",{ref}),lrT].join(" · "))}</p>
   <div class="chart">${ws.length?chart(m,ws):'<p class="meta">'+T("Noch keine Werte.")+'</p>'}</div>
   <div class="detail-ext" id="detailExt"></div>
   ${ws.length?`<div class="tbl"><table><thead><tr><th>${T("Datum")}</th><th>${T("Wert")}</th><th>${T("Referenz")}</th><th>${T("Labor")}</th><th>TRT</th><th>${T("Notiz")}</th><th></th></tr></thead><tbody></tbody></table></div>`:""}`;
  if(detailSheet&&!detailSheet.closed)detailSheet.setTitle(m.name);
  BL.ui.ext.render("blutwerte:detail",d.querySelector("#detailExt"),{marker:m,werte:ws,root:ROOT()},{as:"raw"});
  const tb=d.querySelector("tbody");
  if(!tb)return;
  [...ws].reverse().forEach(w=>{const tr=document.createElement("tr"),st=status(m,w);
    const r=refOf(m,w);
    tr.innerHTML=`<td>${fdate(w.datum)}</td><td class="${st==="hi"?"hi-t":st==="lo"?"lo-t":""}"></td><td></td><td></td><td></td><td></td><td><button class="x" aria-label="${T("Löschen")}">${X_ICO}</button></td>`;
    const c=tr.children;c[1].textContent=`${w.q||""}${fmt(w.wert)} ${r.unit}`;c[2].textContent=(refTxt(r)||"–")+" ("+qT(r.quelle)+")";c[3].textContent=w.labor||"";c[4].textContent=w.trt||"";c[5].textContent=w.notiz||"";
    const xb=c[6].firstChild;
    xb.onclick=async()=>{if(xb.dataset.arm!=="1"){xb.dataset.arm="1";xb.textContent=T("Löschen?");xb.style.color="var(--hi)";setTimeout(()=>{xb.dataset.arm="";xb.innerHTML=X_ICO;xb.style.color=""},4000);return}
      try{await db.collection("werte").doc(w.id).delete()}catch(e){showStatus(T("Löschen fehlgeschlagen."))}};
    tb.append(tr)});
}
$("#fm").onchange=()=>$("#newm").classList.toggle("hidden",$("#fm").value!=="__new");
let formSheet=null;
function openForm(markerId){
  if(markerId&&markers().some(m=>m.id===markerId))$("#fm").value=markerId;
  $("#newm").classList.toggle("hidden",$("#fm").value!=="__new");
  if(formSheet&&!formSheet.closed)return;
  formSheet=BL.ui.sheet(ROOT(),{title:T("Wert eintragen"),node:$("#formBox"),onClose:()=>{formSheet=null;showStatus("")}});
}
$("#fd").value=new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);
$("#f").onsubmit=async e=>{
  e.preventDefault();if(!db){showStatus(T("Speicher nicht verfügbar."));return}
  const p=parseNum($("#fv").value);if(!p){showStatus(T("Wert nicht lesbar."));return}
  let mid=$("#fm").value, unit=null;
  try{
    if(mid==="__new"){const name=$("#nn").value.trim();if(!name){showStatus(T("Name für neuen Marker fehlt."));return}
      mid="c_"+name.toLowerCase().replace(/[^a-z0-9]+/g,"_").slice(0,40);
      const n=x=>{const r=parseNum(x);return r?r.v:null};
      unit=$("#nu").value.trim();
      await db.collection("marker").doc(mid).set({name,cat:$("#nc").value.trim()||"Sonstige",unit,lo:n($("#nlo").value),hi:n($("#nhi").value)})}
    const doc={marker:mid,datum:$("#fd").value,wert:p.v,q:p.q,labor:$("#fl").value.trim(),trt:$("#fk").value.trim(),notiz:$("#fn").value.trim()};
    // optionale Laborreferenz (in der Einheit des eingetragenen Werts) – wird in App und Snapshot vor dem Richtwert benutzt
    const rlo=parseNum($("#frlo").value), rhi=parseNum($("#frhi").value);
    if(rlo||rhi){ doc.einheit=unit!=null?unit:(M(mid).unit||""); doc.ref_lo=rlo?rlo.v:null; doc.ref_hi=rhi?rhi.v:null; doc.ref_quelle="Labor"; }
    await db.collection("werte").add(doc);
    sel=mid;$("#fv").value="";$("#fn").value="";$("#frlo").value="";$("#frhi").value="";showStatus("");
    if(formSheet&&!formSheet.closed)formSheet.close();
    BL.ui.toast(T("Wert gespeichert."),{kind:"ok"});
  }catch(err){showStatus(T("Speichern fehlgeschlagen ({code}).",{code:err.code||T("Fehler")}))}
};
const exportCsv=async()=>{
  const rows=[[T("Datum"),T("Marker"),T("Wert"),T("Einheit"),T("Referenz"),T("Labor"),"TRT",T("Notiz")]];
  [...WERTE].sort((a,b)=>a.datum.localeCompare(b.datum)).forEach(w=>{const m=M(w.marker);const r=refOf(m,w);rows.push([w.datum,m.name,(w.q||"")+fmt(w.wert),r.unit,(refTxt(r)||"")+(refTxt(r)?" ("+qT(r.quelle)+")":""),w.labor||"",w.trt||"",w.notiz||""])});
  const csv=rows.map(r=>r.map(c=>`"${String(c).replace(/"/g,'""')}"`).join(";")).join("\n");
  try{
    const r=await BL.files.saveText({filename:"blutwerte.csv",data:"\ufeff"+csv,mime:"text/csv"});
    if(r&&r.ok)showStatus("");
  }catch(e){showStatus(T("Export fehlgeschlagen: {e}",{e:(e&&e.message)||T("unbekannter Fehler")}))}
};
$("#csv").onclick=exportCsv;
/* Report-Reiter: Zeile „CSV exportieren“ schreibt dieselbe Datei wie das „+“ */
$("#csvRowIc").innerHTML=BL.ui.icon("import");$("#csvRow").onclick=()=>exportCsv();
/* Kopf: ein „+“ (App-Bar-Regel 1.7: höchstens eine Bereichs-Aktion neben Lupe und Profil). Das Blatt enthält Wert eintragen, Befund per Coach, CSV exportieren,
   dazu die Einträge der Erweiterungspunkte blutwerte:plus und blutwerte:overflow (z. B. Arzt-Report). */
BL.ui.setAction(ROOT(),
  {icon:"plus",label:"Hinzufügen",onTap:()=>{
    const ctx={root:ROOT()}, over=[];
    try{BL.ui.ext.list("blutwerte:overflow").forEach(e=>{let ok=true;try{ok=typeof e.when==="function"?e.when(ctx)!==false:true}catch(x){ok=false}
      if(ok)over.push({label:typeof e.label==="function"?e.label(ctx):(e.label||e.id),icon:e.icon,onTap:e.onTap})})}catch(x){}
    BL.ui.menuSheet(ROOT(),{title:T("Hinzufügen"),slot:"blutwerte:plus",items:[
      {label:"Wert eintragen",icon:"blutwerte",onTap:()=>openForm()},
      {label:"Befund per Coach einlesen",icon:"coach",onTap:()=>{
        const toCoach=()=>BL.nav.go("coach",{prompt:T("Lies bitte meinen neuen Befund in die Blutwerte ein. Ich schicke dir gleich die Datei.")});
        if(BL.handoff&&BL.handoff.importOrCoach)BL.handoff.importOrCoach("werte",toCoach,ROOT());else toCoach();}},
      {label:"CSV exportieren",icon:"import",onTap:()=>exportCsv()}].concat(over)})}});
$("#bwAdd").onclick=()=>openForm();
$("#bwShowEmpty").onclick=()=>{showEmpty=!showEmpty;renderList()};
/* Gruppen merken, ob sie offen sind (toggle bubbelt nicht) */
$("#list").addEventListener("toggle",ev=>{const g=ev.target;if(!g.classList||!g.classList.contains("grp"))return;
  if(g.id==="grpAuff")auffOpen=g.open;else if(g.dataset.cat){g.open?openCats.add(g.dataset.cat):openCats.delete(g.dataset.cat)}},true);
/* Sprünge von außen: blutwerte:aniva (Werte + Blatt), blutwerte:altersuhren / :uhren und :report wählt die Hülle über data-panel-for (core/62-ui.js);
   „uhren“ ist kein Reiter-Name und wird hier auf Altersuhren abgebildet */
BL.on("view:sub",e=>{if(!e||e.pane!=="bw")return;
  const P=BL.ui.panels(ROOT(),"bw");
  if(e.sub==="aniva"){P&&P.select("werte");BL.ui.sheet(ROOT(),{title:T("Nächster Bluttest"),node:$("#aniva")})}
  else if(e.sub==="uhren")P&&P.select("altersuhren")});
renderSelect();renderList();renderRows();
(async()=>{
  db=await BL.store(PFX);
  if(!db){showStatus(T("Datenbank nicht verfügbar – Werte können hier nicht geladen werden."));return}
  db.collection("marker").onSnapshot(s=>{CUSTOM=s.docs.map(d=>({id:d.id,...d.data()}));renderSelect();renderList();renderDetail();renderAniva()},()=>{});
  db.doc("config/bluttest").onSnapshot(s=>{bluttestCfg=s.exists?(s.data()||{}):{};renderAniva()},()=>{});
  db.collection("werte").onSnapshot(s=>{WERTE=s.docs.map(d=>({id:d.id,...d.data()}));
    renderList();renderDetail();renderClocks();renderAniva();try{BL.emit("werte")}catch(e){}},e=>showStatus(T("Laden fehlgeschlagen ({code}).",{code:e.code})));
})();
