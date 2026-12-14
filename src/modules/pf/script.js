/* Haut & Pflege (Plan 1.8, P2): Reiter Heute · Routinen · Produkte · Verlauf, Blätter für Produkt und Routine.
   Daten und Fälligkeit kommen aus BL.care (core/82-care.js); dieses Modul zeichnet nur und ruft BL.care.log/skip/reset/saveProdukt/saveRoutine/… .
   Kein Auto-Füllen, keine Verknüpfung mit Supps & Meds, keine Bewertung von Inhaltsstoffen.
   Der Knopf „Inhaltsstoffe per Foto lesen“ erscheint, sobald BL.importer.startPf (P4) existiert und die KI Bilder liest. */
const T=(k,p)=>{try{return BL.t(k,p)}catch(e){return k}};
const esc=x=>BL.ui.esc(x);
const $=s=>document.querySelector(s);
const ROOT=()=>BL.nav.root("pf");
const U=BL.util.day, ymd=U.ymd;
const DRAFT_KEY="bl.pf.entwurf", OPEN_KEY="bl.pf.oeffnen";
const ARROW_UP='<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 19V6M6 11l6-6 6 6"/></svg>';
const ARROW_DOWN='<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 5v13M6 13l6 6 6-6"/></svg>';
const X_ICO='<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>';

const S={produkte:[],routinen:[],logs:[],ctx:null,ready:false,ki:false,filterStelle:"alle",filterStatus:"alle",imgCache:{}};
const html={heute:"",bedarf:"",grid:"",routinen:"",pause:"",produkte:"",filter:"",verlaufGrid:"",verlaufStats:"",verlaufListe:"",zahlen:""};
const byName=(a,b)=>String(a.name||"").localeCompare(String(b.name||""));
const isBedarf=r=>!!r&&!!r.rhythmus&&r.rhythmus.art==="ereignis"&&r.rhythmus.ereignis==="bedarf";
const prodById=id=>S.produkte.find(p=>p.id===id);
const cssq=x=>{try{return CSS.escape(x)}catch(e){return String(x).replace(/["\\]/g,"\\$&")}};
function showStatus(t){const s=$("#status");s.textContent=t||"";s.classList.toggle("hidden",!t)}
function errText(e){return (e&&e.message)||T("care.err.speicher")}
function toast(text,opts){try{BL.ui.toast(text,opts||{kind:"ok"})}catch(e){}}
function goPanel(name){try{BL.ui.panels(ROOT(),"pf").select(name)}catch(e){}}
/* Schrittname: aktuelles Produkt, sonst der gespeicherte Name, sonst der Freitext */
function stepName(s){
  if(s.produkt){const p=prodById(s.produkt);return (p&&p.name)||s.produkt_name||s.text||""}
  return s.text||s.produkt_name||"";
}
function slotSuffix(slot){return slot?" "+BL.care.slotLabel(slot):""}
function logOf(routineId,slot,datum){
  const d=datum||ymd();
  return S.logs.find(l=>l.datum===d&&l.routine===routineId&&(l.slot||null)===(slot||null))||null;
}
/* Fokus beim Neuzeichnen behalten: Tastatur- und Screenreader-Nutzer bleiben auf dem soeben bedienten Feld */
function setHtmlKeepFocus(host,h){
  const ae=ROOT().activeElement,inside=ae&&host.contains(ae)?ae:null;
  let key=null;
  if(inside){
    if(inside.getAttribute("data-st"))key='.pf-cb[data-pfkey="'+cssq(inside.getAttribute("data-pfkey"))+'"][data-st="'+cssq(inside.getAttribute("data-st"))+'"]';
    else if(inside.getAttribute("data-zs"))key=(inside.hasAttribute("data-zin")?"[data-zin]":'[data-zact="'+cssq(inside.getAttribute("data-zact")||"")+'"]')+'[data-zk="'+cssq(inside.getAttribute("data-zk"))+'"][data-zs="'+cssq(inside.getAttribute("data-zs"))+'"]';
    else if(inside.getAttribute("data-act"))key='[data-act="'+cssq(inside.getAttribute("data-act"))+'"][data-pfkey="'+cssq(inside.getAttribute("data-pfkey")||"")+'"]';
    else if(inside.getAttribute("data-fs"))key='[data-fs="'+cssq(inside.getAttribute("data-fs"))+'"]';
    else if(inside.getAttribute("data-ft"))key='[data-ft="'+cssq(inside.getAttribute("data-ft"))+'"]';
  }
  host.innerHTML=h;
  if(key){
    let el=host.querySelector(key);
    /* Der bediente Knopf ist weg (z. B. „Alles erledigt“): erster Haken oder erster Knopf derselben Karte, wie im Tages-Blatt */
    if(!el&&inside&&inside.getAttribute("data-pfkey")){
      const pk=cssq(inside.getAttribute("data-pfkey"));
      el=host.querySelector('[data-pfkey="'+pk+'"] .pf-cb')||host.querySelector('[data-pfkey="'+pk+'"] [data-act]');
    }
    if(el)try{el.focus({preventScroll:true})}catch(e){}
  }
}
function setIfChanged(name,host,h){if(h!==html[name]){html[name]=h;setHtmlKeepFocus(host,h)}}

/* Name des Bereichs: Standard (übersetzt) oder selbst vergeben */
function modName(){try{return BL.nav.labelOf("pflege")}catch(e){return T("module.pflege")}}
/* ---------- Beschriftungen der Vorlage ---------- */
(()=>{
  const seg=document.querySelector(".seg");
  if(seg){seg.setAttribute("aria-label",modName());
    [["heute","pf.tab.heute"],["routinen","pf.tab.routinen"],["produkte","pf.tab.produkte"],["verlauf","pf.tab.verlauf"]].forEach(([k,key])=>{
      const b=seg.querySelector('[data-panel-for="'+k+'"]');if(b)b.textContent=T(key)})}
  $("#bedarfT").textContent=T("pf.bedarf.titel");
  $("#heuteVerlaufT").textContent=T("pf.verlauf.titel");
  $("#routinenPausT").textContent=T("pf.routinen.pausiert");
  $("#heuteLeerBtn").textContent=T("pf.routine.anlegen");
  $("#routinenLeerT").textContent=T("pf.routinen.leer");
  $("#routinenLeerBtn").textContent=T("pf.routine.anlegen");
  $("#produkteLeerBtn").textContent=T("pf.produkt.anlegen");
  $("#verlaufLeerT").textContent=T("pf.verlauf.leer");
  $("#verlaufListeT").textContent=T("pf.verlauf.letzte");
  $("#produktFilter").setAttribute("aria-label",T("pf.filter.titel"));
})();

/* ---------- Heute ---------- */
function stepLi(e,s,m,skipped,n){
  if(s.zahl){const l=logOf(e.routine.id,e.slot);return BL.care.zahlHtml({key:e.key,step:s,wert:l&&l.werte?l.werte[s.id]:null,aus:skipped})}
  const nm=stepName(s);
  return '<li><label class="pf-lab"><input type="checkbox" class="pf-cb" data-n="'+n+'" data-pfkey="'+esc(e.key)+'" data-st="'+esc(s.id)+'"'+(!skipped&&m[s.id]===true?" checked":"")+'><span class="pf-t"><b>'+esc(nm)+"</b>"+(s.hinweis?"<small>"+esc(s.hinweis)+"</small>":"")+"</span></label></li>";
}
/* Varianten (A/B/C/D): Routinen mit Takt oder Wochentagen; ab zwei davon bekommen sie Buchstabe, Farbe, Datums-Chip und einen Platz in der Wochenleiste */
const VAR_CLS=["a","b","c","d"];
const VAR_RE=/(?:^|[\s·])([A-D])(?=[\s·]|$)/;
function variantRoutines(){
  return S.routinen.filter(r=>r.aktiv!==false&&r.rhythmus&&(r.rhythmus.art==="intervall"||r.rhythmus.art==="wochentage"&&VAR_RE.test(String(r.name||"")))&&!isBedarf(r)).sort((a,b)=>(a.reihenfolge||0)-(b.reihenfolge||0)||byName(a,b));
}
function variantMap(){
  const list=variantRoutines(),map={};
  if(list.length<2)return map;
  const used={};
  list.forEach(r=>{const m=VAR_RE.exec(String(r.name||""));if(m&&!used[m[1]]){used[m[1]]=1;map[r.id]={letter:m[1]}}});
  list.forEach(r=>{if(map[r.id])return;const l=["A","B","C","D"].find(x=>!used[x]);if(l){used[l]=1;map[r.id]={letter:l}}});
  list.forEach(r=>{const v=map[r.id];if(!v)return;v.cls=VAR_CLS["ABCD".indexOf(v.letter)];const nm=String(r.name||""),i=nm.indexOf("·");v.label=(i>=0?nm.slice(i+1):nm.replace(/^\s*(Morgens|Abends)?\s*[A-D]\s*/i,"")).trim()||nm})
  return map;
}
function careCtx(){return Object.assign({},S.ctx||{},{logs:S.logs})}
function dueDates(r,from,n,scan){
  const out=[],c=careCtx();
  for(let i=0;i<scan&&out.length<n;i++){const d=U.addDays(from,i);if(BL.care.isDue(r,d,c).due)out.push(d)}
  return out;
}
const dayNum=d=>Number(d.slice(8))+".";
function slotIcon(slot){return BL.ui.icon(slot==="abends"?"mond":slot==="morgens"?"sonne":"kalender")}
/* Kartentitel: Der Slot steht als Symbol; als Wort nur, wenn die Routine beide Tageszeiten hat und der Name ihn nicht schon nennt */
function cardTitle(r,slot){
  const nm=String(r.name||""),sl=(r.rhythmus&&r.rhythmus.slots)||[];
  if(slot&&sl.length>1){const w=BL.care.slotLabel(slot);if(!nm.toLowerCase().includes(w.toLowerCase().replace(/s$/,"")))return nm+" · "+w.charAt(0).toUpperCase()+w.slice(1)}
  return nm;
}
function cardHtml(e,vm){
  const r=e.routine,l=logOf(r.id,e.slot),m=(l&&l.schritte)||{},all=e.gesamt>0&&e.erledigt>=e.gesamt,v=(vm||{})[r.id];
  const hatHaken=(r.schritte||[]).some(s=>!s.zahl),key=esc(e.key);
  const cnt=e.uebersprungen?'<span class="pill pf-cnt">'+esc(T("care.ausgelassen"))+"</span>":'<span class="pill pf-cnt'+(all?" ok":"")+'">'+e.erledigt+"/"+e.gesamt+(all?'<span class="sr-only"> '+esc(T("pf.fertig"))+"</span>":"")+"</span>";
  let chip="";
  const dd=!e.uebersprungen&&r.rhythmus&&(r.rhythmus.art==="intervall"||r.rhythmus.art==="wochentage")?dueDates(r,ymd(),4,60):[];
  if(dd.length)chip='<span class="pf-chip-d'+(v?" v-"+v.cls:"")+'">'+(v?'<span class="sr-only">'+esc(v.letter+": ")+"</span>":"")+esc(dd.map(dayNum).join(" · "))+"</span>";
  const alle=!all&&hatHaken&&!e.uebersprungen?'<button class="btn ghost" type="button" data-act="all" data-pfkey="'+key+'">'+esc(T("care.alles"))+"</button>":"";
  const menu='<details class="pf-menu"><summary aria-label="'+esc(T("pf.menu"))+'">'+BL.ui.icon("mehr")+'</summary><div class="pf-menu-p">'+cnt+alle+
    (e.uebersprungen?'<button class="btn ghost" type="button" data-act="reset" data-pfkey="'+key+'">'+esc(T("care.zuruecksetzen"))+"</button>":'<button class="btn ghost" type="button" data-act="skip" data-pfkey="'+key+'">'+esc(T("pf.heute.auslassen"))+"</button>")+"</div></details>";
  let n=0;
  const lis=(r.schritte||[]).map(s=>stepLi(e,s,m,e.uebersprungen,s.zahl?0:++n)).join("");
  const ttl=cardTitle(r,e.slot);
  return '<section class="bl2-card pf-card'+(v?" v-"+v.cls:"")+(all?" fertig":"")+'" data-pfkey="'+key+'" aria-label="'+esc(ttl+(v?" ("+v.letter+")":""))+'"><header class="pf-h">'+slotIcon(e.slot)+"<h3>"+esc(ttl)+"</h3>"+chip+menu+'</header><ul class="pf-ul">'+lis+"</ul></section>";
}
/* „Nächste 7 Tage“: je Tag das Kürzel der Variante, die dran ist; darunter die Legende */
function weekHtml(vm){
  const list=variantRoutines().filter(r=>vm[r.id]);
  if(!list.length)return"";
  const c=careCtx(),t0=ymd();
  const days=[1,2,3,4,5,6,7].map(i=>{
    const d=U.addDays(t0,i),dt=new Date(Number(d.slice(0,4)),Number(d.slice(5,7))-1,Number(d.slice(8)),12);
    const ks=list.filter(r=>BL.care.isDue(r,d,c).due).map(r=>vm[r.id]);
    const seen={},u=ks.filter(k=>seen[k.letter]?0:(seen[k.letter]=1)).sort((a,b)=>a.letter<b.letter?-1:1);
    const wd=(BL.i18n.date(d,"weekday")||"").slice(0,2);
    return '<li class="pf-wd"><b>'+esc(wd)+"</b><span>"+dayNum(d)+'</span><i class="pf-wk">'+(u.map(k=>'<em class="v-'+k.cls+'">'+esc(k.letter)+"</em>").join("")||'<em class="v-n" aria-hidden="true">–</em>')+"</i></li>";
  }).join("");
  const seen={},leg=list.map(r=>vm[r.id]).filter(k=>seen[k.letter]?0:(seen[k.letter]=1)).sort((a,b)=>a.letter<b.letter?-1:1).map(k=>k.letter+" = "+k.label).join(" · ");
  return '<section class="bl2-card pf-card" aria-label="'+esc(T("pf.woche.titel"))+'"><header class="pf-h">'+BL.ui.icon("kalender")+"<h3>"+esc(T("pf.woche.titel"))+'</h3></header><ol class="pf-week">'+days+'</ol><p class="pf-leg">'+esc(leg)+"</p></section>";
}
function bedarfHtml(r,entries){
  const key=BL.care.keyOf(r.id,null),mine=entries.filter(x=>x.routine.id===r.id);
  const done=mine.reduce((n,x)=>n+x.erledigt,0),tot=(r.schritte||[]).length,all=mine.some(x=>x.erledigt>=tot&&tot>0);
  const sub=mine.length?(all?T("pf.bedarf.heuteErledigt"):T("pf.bedarf.heuteTeil",{n:done,m:tot})):T("pf.bedarf.heuteNicht");
  return '<section class="card pf-bed" data-pfkey="'+esc(key)+'"><div class="pf-bed-h"><b>'+esc(r.name)+"<small>"+esc(sub)+'</small></b><span class="pill '+(all?"ok":"open")+'">'+(mine.length?done+"/"+tot:"0/"+tot)+"</span></div>"+
    '<div class="pf-b">'+(all?"":'<button class="btn ghost" type="button" data-act="jetzt" data-pfkey="'+esc(key)+'">'+esc(T("pf.bedarf.jetzt"))+"</button>")+'<button class="btn ghost" type="button" data-act="oeffnen" data-pfkey="'+esc(key)+'">'+esc(T("pf.bedarf.oeffnen"))+"</button></div></section>";
}
function renderHeute(){
  const today=ymd(),st=BL.care.dayStatus(S.routinen,S.logs,today,S.ctx);
  let cards=st.filter(e=>!e.bedarf);const bed=S.routinen.filter(r=>r.aktiv!==false&&isBedarf(r)).sort((a,b)=>(a.reihenfolge||0)-(b.reihenfolge||0)||byName(a,b));
  /* Ab 14 Uhr stehen die Abend-Karten oben (P-6) */
  if(new Date().getHours()>=14)cards=cards.filter(e=>e.slot==="abends").concat(cards.filter(e=>e.slot!=="abends"));
  const vm=variantMap();
  setIfChanged("heute",$("#heuteKarten"),cards.map(e=>cardHtml(e,vm)).join("")+(cards.length?weekHtml(vm):""));
  $("#bedarfBox").hidden=!bed.length;
  setIfChanged("bedarf",$("#bedarfListe"),bed.map(r=>bedarfHtml(r,st.filter(x=>x.bedarf))).join(""));
  /* Ohne Routinen keine Protokoll-Leiste: sonst konkurrieren zwei Aufforderungen (P-23) */
  try{const w=ROOT().querySelector(".wrap");if(w)w.classList.toggle("pf-keine",S.ready&&!S.routinen.length)}catch(e){}
  const none=!cards.length&&!bed.length,leer=$("#heuteLeer");
  leer.hidden=!none||!S.ready;
  if(none){
    const noR=!S.routinen.length;
    $("#heuteLeerT").textContent=noR?T("pf.heute.leer"):T("pf.heute.nichts");
    const h=$("#heuteLeerH");h.hidden=!(noR&&!S.produkte.length);h.textContent=T("pf.heute.hinweisProdukte");
    $("#heuteLeerBtn").hidden=!noR;
  }
  renderGridInto("grid",$("#heuteGrid"),$("#heuteVerlauf"));
}

/* ---------- Raster ---------- */
function gridData(){
  const c=BL.care.calcCells(S.routinen,S.logs,30,ymd(),S.ctx);
  return c.zeilen.filter(z=>z.cells.some(x=>x.state!=="leer"));
}
function cellLabel(x){
  const d=BL.i18n.date(x.datum,"dm");
  if(x.state==="skip")return d+": "+T("care.ausgelassen");
  if(x.state==="leer")return d+": "+T("pf.grid.nichtFaellig");
  return d+": "+x.n+"/"+x.m;
}
function gridHtml(rows){
  if(!rows.length)return"";
  const body=rows.map(z=>{
    const r=z.routine,s=BL.care.rowStats(z);
    const aria=s.m==null?T("pf.grid.rowBedarf",{name:r.name,n:s.n}):T("pf.grid.row",{name:r.name,n:s.n,m:s.m});
    return '<div class="gr"><span class="gl" title="'+esc(r.name)+'">'+esc(r.name)+'</span><span class="gc" role="group" aria-label="'+esc(aria)+'">'+z.cells.map(x=>{const tx=esc(cellLabel(x));return '<button type="button" tabindex="-1" class="gx '+x.state+'" data-d="'+x.datum+'" data-rid="'+esc(r.id)+'" title="'+tx+'" aria-label="'+tx+'"></button>'}).join("")+"</span></div>";
  }).join("");
  const leg=[["voll","pf.grid.voll"],["teil","pf.grid.teil"],["nichts","pf.grid.nichts"],["skip","pf.grid.skip"],["leer","pf.grid.leer"]].map(([c,k])=>'<i class="gx '+c+'"></i> '+esc(T(k))).join(" ");
  return body+'<p class="small gleg">'+leg+"</p>";
}
function renderGridInto(name,host,det){
  const rows=gridData(),h=gridHtml(rows);
  if(det)det.hidden=!rows.length;
  if(h!==html[name]){html[name]=h;host.innerHTML=h}
  return rows;
}
function onGridClick(e){
  const gx=e.target.closest&&e.target.closest(".gx[data-d]");
  if(gx)BL.care.openDaySheet(ROOT(),gx.getAttribute("data-d"),{key:BL.care.keyOf(gx.getAttribute("data-rid"),null)});
}

/* ---------- Aktionen auf den Karten ---------- */
async function runCare(fn){
  try{await fn();showStatus("")}
  catch(e){showStatus(errText(e));html.heute="";renderHeute()}
}
async function setStep(key,sid,on){
  const p=BL.care.parseKey(key);
  await runCare(()=>BL.care.log({routine:p.routine,slot:p.slot,schritte:[sid],erledigt:on,quelle:"app"}));
}
async function alles(key){
  const p=BL.care.parseKey(key),r=S.routinen.find(x=>x.id===p.routine);if(!r)return;
  const l=logOf(p.routine,p.slot),m=(l&&l.schritte)||{},ids=(r.schritte||[]).filter(s=>m[s.id]!==true&&!s.zahl).map(s=>s.id);
  if(!ids.length&&!(l&&l.uebersprungen))return;
  await runCare(()=>BL.care.log({routine:p.routine,slot:p.slot,erledigt:true,quelle:"app"}));
  toast(T("pf.toast.alles",{name:r.name+slotSuffix(p.slot)}),{kind:"ok",action:{label:T("pf.rueckgaengig"),onTap:()=>runCare(async()=>{
    if(!l)await BL.care.reset({routine:p.routine,slot:p.slot});
    else if(l.uebersprungen)await BL.care.skip({routine:p.routine,slot:p.slot,quelle:"app"});
    else await BL.care.log({routine:p.routine,slot:p.slot,schritte:ids,erledigt:false,quelle:"app"});
  })}});
}
async function auslassen(key){
  const p=BL.care.parseKey(key),r=S.routinen.find(x=>x.id===p.routine);if(!r)return;
  const vorher=logOf(p.routine,p.slot);   /* Haken und Zahlen bleiben im ausgelassenen Dokument erhalten; Rückgängig stellt sie wieder her */
  await runCare(()=>BL.care.skip({routine:p.routine,slot:p.slot,quelle:"app"}));
  toast(T("pf.toast.skip",{name:r.name+slotSuffix(p.slot)}),{kind:"ok",action:{label:T("pf.rueckgaengig"),onTap:()=>runCare(()=>vorher&&!vorher.uebersprungen?BL.care.log({routine:p.routine,slot:p.slot,schritte:[],quelle:"app"}):BL.care.reset({routine:p.routine,slot:p.slot}))}});
}
/* Zahlen-Schritt: Wert speichern (null = löschen, Schritt wieder offen); ungültige Eingabe wird zurückgesetzt und gemeldet */
function zahlSetzen(z){
  if(!z)return false;
  if(z.ungueltig){showStatus(T("care.zahl.ungueltig",{min:z.min,max:z.max}));html.heute="";renderHeute();return true}
  const p=BL.care.parseKey(z.key),w={};w[z.st]=z.wert;
  runCare(()=>BL.care.log({routine:p.routine,slot:p.slot,schritte:[z.st],werte:w,erledigt:z.wert!==null,quelle:"app"}));
  return true;
}
function onHeuteClick(e){
  if(e.target.closest&&e.target.closest("[data-zact]")){zahlSetzen(BL.care.zahlEvent(e));return}
  const b=e.target.closest&&e.target.closest("[data-act]");if(!b)return;
  const key=b.getAttribute("data-pfkey"),act=b.getAttribute("data-act");
  if(act==="all"||act==="jetzt")alles(key);
  else if(act==="skip")auslassen(key);
  else if(act==="reset"){const p=BL.care.parseKey(key);runCare(()=>BL.care.reset({routine:p.routine,slot:p.slot}))}
  else if(act==="oeffnen")BL.care.openDaySheet(ROOT(),ymd(),{key:key});
}
function onHeuteChange(e){
  if(zahlSetzen(BL.care.zahlEvent(e)))return;
  const cb=e.target.closest&&e.target.closest(".pf-cb");if(!cb)return;
  setStep(cb.getAttribute("data-pfkey"),cb.getAttribute("data-st"),cb.checked);
}

/* ---------- Routinen ---------- */
function routineRow(r){
  const n=(r.schritte||[]).length;
  return '<button class="row" type="button" data-rid="'+esc(r.id)+'"><span class="row-t"><b>'+esc(r.name)+"</b><small>"+esc([BL.care.rhythmusText(r),T("pf.routine.schritteN",{n:n})].filter(Boolean).join(" · "))+'</small></span><i class="chev" aria-hidden="true"></i></button>';
}
function renderRoutinen(){
  const act=S.routinen.filter(r=>r.aktiv!==false),pau=S.routinen.filter(r=>r.aktiv===false);
  const ord=(a,b)=>(a.reihenfolge||0)-(b.reihenfolge||0)||byName(a,b);
  setIfChanged("routinen",$("#routinenListe"),act.length?'<div class="rows">'+act.sort(ord).map(routineRow).join("")+"</div>":"");
  setIfChanged("pause",$("#routinenPausListe"),pau.length?'<div class="rows">'+pau.sort(ord).map(routineRow).join("")+"</div>":"");
  /* PB-5: der A/B-Wechsel der Pflege läuft über den Rhythmus der Routine, nicht über eine Protokoll-Reihe */
  {const h=$("#routinenHinweis");h.textContent=T("sp3.pf.abHinweis");h.hidden=!act.length}
  $("#routinenPaus").hidden=!pau.length;
  $("#routinenPausT").textContent=T("pf.routinen.pausiert")+" ("+pau.length+")";
  $("#routinenLeer").hidden=!(S.ready&&!S.routinen.length);
}

/* ---------- Produkte ---------- */
const STATUS_KEYS=["alle","aktiv","pausiert","archiviert"];
function chipBtn(attr,val,label,pressed){return '<button class="pf-chip" type="button" '+attr+'="'+esc(val)+'" aria-pressed="'+(pressed?"true":"false")+'">'+esc(label)+"</button>"}
function produktRow(p){
  const th=p.thumb?'<span class="pf-th"><img src="'+esc(p.thumb)+'" alt=""></span>':'<span class="pf-th">'+BL.ui.icon("pflege")+"</span>";
  const sub=[p.marke,BL.care.typLabel(p.typ),p.status!=="aktiv"?T("pf.status."+p.status):""].filter(Boolean).join(" · ");
  return '<button class="row'+(p.status==="archiviert"?" pf-dim":"")+'" type="button" data-pid="'+esc(p.id)+'">'+th+'<span class="row-t"><b>'+esc(p.name)+(p.rx?' <span class="pf-rx">'+esc(T("pf.rx.kurz"))+"</span>":"")+"</b><small>"+esc(sub)+'</small></span><i class="chev" aria-hidden="true"></i></button>';
}
function renderProdukte(){
  const f=['<div class="pf-chips" role="group" aria-label="'+esc(T("pf.filter.stelle"))+'">'+chipBtn("data-fs","alle",T("pf.filter.alle"),S.filterStelle==="alle")+BL.care.STELLEN.map(s=>chipBtn("data-fs",s,BL.care.stelleLabel(s),S.filterStelle===s)).join("")+"</div>",
    '<div class="pf-chips" role="group" aria-label="'+esc(T("pf.filter.status"))+'">'+STATUS_KEYS.map(s=>chipBtn("data-ft",s,s==="alle"?T("pf.filter.alle"):T("pf.status."+s),S.filterStatus===s)).join("")+"</div>"].join("");
  const fh=S.produkte.length?f:"";
  setIfChanged("filter",$("#produktFilter"),fh);
  const list=S.produkte.filter(p=>(S.filterStelle==="alle"||(p.stellen||[]).indexOf(S.filterStelle)>=0)&&(S.filterStatus==="alle"||p.status===S.filterStatus)).sort(byName);
  const h=list.length?'<div class="rows">'+list.map(produktRow).join("")+"</div>":(S.produkte.length?'<p class="small">'+esc(T("pf.produkte.keine"))+"</p>":"");
  setIfChanged("produkte",$("#produkteListe"),h);
  $("#produkteLeer").hidden=!(S.ready&&!S.produkte.length);
  $("#produkteLeerT").textContent=T("pf.produkte.leer");
  if(!$("#produkteLeerFoto")){
    const b=document.createElement("button");b.id="produkteLeerFoto";b.type="button";b.className="btn sm ghost";b.hidden=true;b.textContent=T("pf.produkt.perFoto");
    b.addEventListener("click",()=>fotoImport(null));$("#produkteLeer").appendChild(b);
  }
  $("#produkteLeerFoto").hidden=!kiVerfuegbar();
}

/* ---------- Verlauf der Zahlen-Schritte (RM-1211 R1) ---------- */
const ZB={gruen:"var(--okl)",gelb:"var(--dvl)",rot:"var(--critl)"};
function fnum(x){if(x==null)return "";try{return BL.i18n.num(x,{d:1})}catch(e){return String(x)}}
function zahlChart(v,title){
  const z=v.zahl,pts=v.punkte,W=300,H=130,L=30,R=294,TP=10,BT=104;
  const am=z.ampel?z.ampel[1]:0,top=Math.max(4,Math.max.apply(null,pts.map(p=>p.wert).concat([am+2]))),yv=n=>BT-(n/top)*(BT-TP);
  const xv=i=>pts.length===1?(L+R)/2:L+(R-L)*i/(pts.length-1);
  let g="";
  if(z.ampel){
    const a=z.ampel[0],b=z.ampel[1],lo=z.richtung==="hoch"?["rot","gelb","gruen"]:["gruen","gelb","rot"];
    const y0=yv(0),ya=yv(Math.min(a+0.5,top)),yb=yv(Math.min(b+0.5,top)),yt=yv(top);
    g='<rect x="'+L+'" y="'+ya+'" width="'+(R-L)+'" height="'+(y0-ya)+'" fill="'+ZB[lo[0]]+'"/><rect x="'+L+'" y="'+yb+'" width="'+(R-L)+'" height="'+Math.max(0,ya-yb)+'" fill="'+ZB[lo[1]]+'"/><rect x="'+L+'" y="'+yt+'" width="'+(R-L)+'" height="'+Math.max(0,yb-yt)+'" fill="'+ZB[lo[2]]+'"/>';
  }
  const line=pts.length>1?'<polyline fill="none" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round" points="'+pts.map((p,i)=>xv(i).toFixed(1)+","+yv(p.wert).toFixed(1)).join(" ")+'"/>':"";
  const dots=pts.slice(0,-1).map((p,i)=>'<circle cx="'+xv(i).toFixed(1)+'" cy="'+yv(p.wert).toFixed(1)+'" r="3.5" fill="var(--ink)"/>').join("");
  const last=pts[pts.length-1];
  const end=BL.ui.v2.chartEnd({x:+xv(pts.length-1).toFixed(1),y:+yv(last.wert).toFixed(1),r:4.5,text:String(last.wert),anker:pts.length>1?"end":"middle"});
  const lab='<line class="grid" x1="'+L+'" x2="'+R+'" y1="'+BT+'" y2="'+BT+'"/><text x="'+(L-4)+'" y="'+(BT+4)+'" text-anchor="end">0</text><text x="'+(L-4)+'" y="'+(TP+4)+'" text-anchor="end">'+top+"</text>"+
    '<text x="'+L+'" y="'+(H-6)+'">'+esc(BL.i18n.date(pts[0].datum,"dm"))+'</text><text x="'+R+'" y="'+(H-6)+'" text-anchor="end">'+esc(BL.i18n.date(last.datum,"dm"))+"</text>";
  return '<svg class="bl2-chart pf-zc" viewBox="0 0 '+W+" "+H+'" width="100%" role="img" aria-label="'+esc(title)+'">'+g+lab+line+dots+end+"</svg>";
}
function zahlVerlaufHtml(r){
  return (r.schritte||[]).filter(s=>s.zahl).map(s=>{
    const v=BL.care.zahlVerlauf(r,s.id,S.logs),title=r.name+" · "+s.zahl.label;
    let inner;
    if(!v.n)inner='<p class="small">'+esc(T("pf.z.keine"))+"</p>";
    else inner=zahlChart(v,title)+'<p class="small pf-zm">'+esc(T(v.mittel4_n>1?"pf.z.mittel":"pf.z.mittel1",{n:v.mittel4_n,w:fnum(v.mittel4)}))+"</p>"+
      '<ul class="pf-zl">'+v.letzte.map(p=>{
        const st=p.stufe;
        return "<li><span>"+esc(BL.i18n.date(p.datum,"short"))+"</span><b>"+p.wert+"</b>"+(st?'<span class="pill '+(st==="gruen"?"ok":st==="gelb"?"warn":"bad")+'">'+esc(BL.care.ampelText(st))+"</span>":"")+"</li>";
      }).join("")+"</ul>";
    return '<section class="card pf-zv" aria-label="'+esc(title)+'"><h3 class="sec-t">'+esc(title)+"</h3>"+inner+"</section>";
  }).join("");
}
function zahlVerlaufAlle(){return S.routinen.slice().sort((a,b)=>(a.reihenfolge||0)-(b.reihenfolge||0)).map(zahlVerlaufHtml).join("")}

/* ---------- Verlauf ---------- */
function logRow(l){
  const r=S.routinen.find(x=>x.id===l.routine);
  const keys=Object.keys(l.schritte||{}),n=keys.filter(k=>l.schritte[k]===true).length,m=r?(r.schritte||[]).length:keys.length;
  const sub=BL.i18n.date(l.datum,"short")+" · "+(l.uebersprungen?T("care.ausgelassen"):T("pf.verlauf.schritte",{n:n,m:m}));
  return '<button class="row" type="button" data-d="'+esc(l.datum)+'" data-rid="'+esc(l.routine)+'"><span class="row-t"><b>'+esc((l.routine_name||(r&&r.name)||l.routine)+slotSuffix(l.slot))+"</b><small>"+esc(sub)+'</small></span><i class="chev" aria-hidden="true"></i></button>';
}
function renderVerlauf(){
  const rows=renderGridInto("verlaufGrid",$("#verlaufGrid"),null);
  const logs=S.logs.slice().sort((a,b)=>String(b.datum).localeCompare(String(a.datum))||(b.t||0)-(a.t||0)).slice(0,60);
  const has=rows.length>0||logs.length>0;
  setIfChanged("zahlen",$("#verlaufZahlen"),zahlVerlaufAlle());
  $("#verlaufBox").hidden=!has;
  $("#verlaufLeer").hidden=has||!S.ready;
  setIfChanged("verlaufStats",$("#verlaufStats"),rows.map(z=>{const s=BL.care.rowStats(z);return "<p><b>"+esc(z.routine.name)+"</b>: "+esc(s.m==null?T("pf.stat.bedarf",{n:s.n}):T("pf.stat.row",{n:s.n,m:s.m}))+"</p>"}).join(""));
  setIfChanged("verlaufListe",$("#verlaufListe"),logs.length?'<div class="rows">'+logs.map(logRow).join("")+"</div>":"");
}
function onVerlaufClick(e){
  const row=e.target.closest&&e.target.closest("button.row[data-d]");
  if(row){BL.care.openDaySheet(ROOT(),row.getAttribute("data-d"),{key:BL.care.keyOf(row.getAttribute("data-rid"),null)});return}
  onGridClick(e);
}

/* ---------- Gesamt ---------- */
function render(){
  try{renderHeute();renderRoutinen();renderProdukte();renderVerlauf()}catch(e){console.error("pf: Zeichnen",e);showStatus(errText(e))}
}
function onData(snap){
  S.produkte=snap.produkte||[];S.routinen=snap.routinen||[];S.logs=snap.logs||[];S.ctx=snap.ctx||null;S.ready=true;
  render();
  maybeDraft();   /* wirkt nur direkt nach der Rückkehr in den Bereich (wantDraft) */
}

/* ---------- KI-Knopf (INCI per Foto): nur mit BL.importer.startPf und Bild-KI ---------- */
const hasPf=()=>!!(BL.importer&&typeof BL.importer.startPf==="function");
const kiVerfuegbar=()=>hasPf()&&S.ki;
/* KI-Knopf nur, wenn eine KI eingerichtet ist und Bilder liest (BL.ai.status().configured) */
async function kiEingerichtet(){try{const st=await BL.ai.status();return !!(st&&st.configured)}catch(e){return false}}
function refreshKi(){
  if(!hasPf()){if(S.ki){S.ki=false}return Promise.resolve(false)}
  return Promise.resolve(BL.ai&&BL.ai.supports?BL.ai.supports("images"):false).then(async v=>{const n=!!v&&await kiEingerichtet();if(n!==S.ki){S.ki=n;html.produkte="";renderProdukte()}return n}).catch(()=>false);
}
async function kiKosten(){
  try{const s=await BL.ai.status();return s&&s.selected==="baseline"?T("pf.ki.kostet"):""}catch(e){return""}
}
function pickSource(onPick){
  BL.ui.menuSheet(ROOT(),{title:T("pf.ki.quelle"),items:[
    {label:T("pf.foto.aufnehmen"),icon:"fotos",onTap:()=>onPick("kamera")},
    {label:T("pf.foto.galerie"),icon:"fotos",onTap:()=>onPick("galerie")}]});
}
function writeDraft(fields){
  try{sessionStorage.setItem(DRAFT_KEY,JSON.stringify({t:Date.now(),id:fields&&fields.id||null,f:fields&&fields.f||null,b:fields&&fields.b||null}))}catch(e){}
}
/* fields: {id, f (eingetippte Felder), b (Felder beim Öffnen)} aus dem Produkt-Blatt, sonst null.
   hooks.nichtGelesen(foto): das Foto ging nicht zum Coach; das Blatt bietet es als Produktfoto an. */
async function fotoImport(fields,hooks){
  if(!hasPf())return;
  hooks=hooks||{};
  /* Premium-Schranke vor der Fotowahl */
  try{if(BL.premium&&typeof BL.premium.gate==="function"&&!BL.premium.gate("coach_import",function(){}))return}catch(e){}
  pickSource(async how=>{
    let f=null;
    try{
      f=how==="kamera"?await BL.files.takePhoto({name:"etikett"}):((await BL.files.pickImages({limit:1}))[0]||null);
      if(!f){return}
      const d=await BL.files.downscale(f.base64,f.mime,1568,.85);
      let imCoach=false;
      /* Der Entwurf entsteht erst, wenn der Weg wirklich in den Coach führt: Abbruch hinterlässt nichts */
      await BL.importer.startPf(ROOT(),{foto:{name:f.name||"etikett.jpg",mime:d.mime,base64:d.base64},vorCoach:()=>{imCoach=true;writeDraft(fields)}});
      if(!imCoach&&hooks.nichtGelesen)hooks.nichtGelesen({base64:f.base64,mime:f.mime});
    }catch(e){showStatus(errText(e));if(f&&hooks.nichtGelesen)hooks.nichtGelesen({base64:f.base64,mime:f.mime})}
  });
}

/* ---------- Entwurf (Rückkehr aus dem Coach) ----------
   Der Entwurf liegt nur zwischen „Weg in den Coach“ und der Rückkehr. Er wirkt genau einmal, direkt nach dem Wechsel zurück in den Bereich
   (wantDraft), nie bei späteren Datenänderungen. Das Blatt öffnet sich von selbst nur nach „Öffnen“ im Toast der Übernahme; sonst fragt ein Toast. */
let draftBusy=false,wantDraft=false;
/* Ergebnis des Imports für den Entwurf: das Ziel-Produkt (Start aus dem Blatt eines Produkts) oder das neue Importprodukt */
function draftImport(d){
  const frisch=p=>p&&p.inci_quelle==="foto_ki"&&(p.t||0)>=d.t;
  if(d.id){const p=prodById(d.id);return frisch(p)?p:null}
  return S.produkte.filter(p=>p.quelle==="import"&&frisch(p)).sort((a,b)=>b.t-a.t)[0]||null;
}
function openDraft(d,imp){
  draftBusy=true;
  goPanel("produkte");
  setTimeout(()=>{draftBusy=false;
    if(imp)openProdukt(imp.id,{typed:d.f,base:d.b,inciVon:imp});
    else if(d.f||d.id)openProdukt(d.id||null,{typed:d.f,base:d.b,entwurfT:d.t});
  },60);
}
function maybeDraft(){
  if(!wantDraft||draftBusy||!S.ready)return;
  if(BL.nav.current&&String(BL.nav.current()||"").split(":")[0]!=="pflege")return;
  wantDraft=false;
  let d=null,ok=false;
  try{d=JSON.parse(sessionStorage.getItem(DRAFT_KEY)||"null");ok=sessionStorage.getItem(OPEN_KEY)==="1";sessionStorage.removeItem(DRAFT_KEY);sessionStorage.removeItem(OPEN_KEY)}catch(e){}
  if(!d||!d.t||Date.now()-d.t>2*3600e3)return;
  const imp=draftImport(d);
  if(ok)openDraft(d,imp);
  else if(imp||d.f||d.id)toast(T("pf.entwurf.frage"),{kind:"ok",ms:12000,action:{label:T("pf.entwurf.wiederherstellen"),onTap:()=>openDraft(d,imp)}});
}
BL.on("view",tok=>{if(tok==="pflege"){wantDraft=true;html.heute="";html.bedarf="";if(S.ready){render();maybeDraft()}refreshKi()}});
/* Mitternacht: Bereich wechselt auf den neuen Tag wie die Heute-Karte (Karten, Raster, Kennzahlen) */
let midTimer=null;
function armMid(){
  clearTimeout(midTimer);
  midTimer=setTimeout(()=>{html.heute="";html.bedarf="";html.grid="";html.verlaufGrid="";html.verlaufStats="";html.verlaufListe="";if(S.ready)render();armMid()},U.msToMidnight()+1000);
}
armMid();
BL.on("app:resume",()=>{if(S.ready)render();armMid()});
BL.on("config",()=>{const seg=document.querySelector(".seg");if(seg)seg.setAttribute("aria-label",modName())});

/* ---------- Produkt-Blatt ---------- */
let sheetN=0;
async function shrink(b64,mime,startEdge,startQ,maxLen,minEdge){
  let edge=startEdge,q=startQ,last=null;
  for(let i=0;i<5;i++){
    const d=await BL.files.downscale(b64,mime,edge,q);
    const url="data:image/jpeg;base64,"+d.base64;
    last={img:url,w:d.width,h:d.height};
    if(url.length<=maxLen)return last;
    edge=Math.max(minEdge||48,Math.floor(Math.max(d.width,d.height)*.8));q=Math.max(.45,q-.1);
  }
  const e=new Error(T("care.err.bildGross"));e.code="too_large";throw e;
}
async function loadBild(id){
  if(!id)return null;
  if(S.imgCache[id])return S.imgCache[id];
  try{const db=await BL.store("");const s=await db.doc("pf_img/"+id).get();if(s&&s.exists&&s.data().img){S.imgCache[id]=s.data().img;return S.imgCache[id]}}catch(e){}
  return null;
}
function inciText(l){return (l||[]).join("\n")}
function openProdukt(id,opts){
  opts=opts||{};
  const prev=id?prodById(id):null;
  if(id&&!prev)return null;
  const base=Object.assign({name:"",marke:"",typ:"sonstiges",stellen:[],inci:[],inci_quelle:"leer",rx:false,status:"aktiv",notiz:""},prev||{});
  const typed=opts.typed||null;
  const st={id:id||null,name:base.name,marke:base.marke,typ:base.typ,stellen:(base.stellen||[]).slice(),inci:inciText(base.inci),quelle:base.inci_quelle,rx:!!base.rx,status:base.status,notiz:base.notiz,
    img:undefined,thumb:base.thumb||null,preview:base.thumb||null};
  if(typed){
    /* Mit Ausgangswerten (opts.base) gilt nur, was der Nutzer im Blatt geändert hat; der Import hat sonst Vorrang (er ergänzt leere Felder) */
    const b=opts.base||null;
    ["name","marke","typ","rx","status","notiz"].forEach(k=>{
      const v=typed[k];if(v===undefined||v===null)return;
      if(b){if(v!==b[k])st[k]=v}else if(v!=="")st[k]=v;
    });
    if(Array.isArray(typed.stellen)&&(b?JSON.stringify(typed.stellen)!==JSON.stringify(b.stellen||[]):typed.stellen.length))st.stellen=typed.stellen.slice();
    /* eingetippter INCI-Text nur, wenn das Produkt seit dem Entwurf unverändert ist */
    if(!opts.inciVon&&typeof typed.inci==="string"&&!(prev&&opts.entwurfT&&(prev.t||0)>opts.entwurfT))st.inci=typed.inci;
  }
  if(opts.inciVon){st.inci=inciText(opts.inciVon.inci);st.quelle="foto_ki"}
  const uid="pfp"+(++sheetN),n=S.routinen.filter(r=>(r.schritte||[]).some(s=>s.produkt===id)).length;
  const typOpts=BL.care.TYPEN.map(k=>'<option value="'+k+'">'+esc(BL.care.typLabel(k))+"</option>").join("");
  const statOpts=BL.care.STATUS.map(k=>'<option value="'+k+'">'+esc(T("pf.status."+k))+"</option>").join("");
  const h='<form class="pf-form" novalidate>'+
    '<div class="pf-foto"><div class="pf-foto-img" data-bild></div><div class="pf-foto-b"><button class="btn ghost" type="button" data-foto="kamera">'+esc(T("pf.foto.aufnehmen"))+'</button><button class="btn ghost" type="button" data-foto="galerie">'+esc(T("pf.foto.galerie"))+'</button><button class="btn ghost" type="button" data-foto="weg">'+esc(T("pf.foto.entfernen"))+"</button></div></div>"+
    '<div class="field"><label for="'+uid+'n">'+esc(T("pf.f.name"))+'</label><input id="'+uid+'n" class="input" data-f="name" maxlength="120" autocomplete="off" required></div>'+
    '<div class="field"><label for="'+uid+'m">'+esc(T("pf.f.marke"))+'</label><input id="'+uid+'m" class="input" data-f="marke" maxlength="60" autocomplete="off"></div>'+
    '<div class="field"><label for="'+uid+'t">'+esc(T("pf.f.typ"))+'</label><select id="'+uid+'t" class="input" data-f="typ">'+typOpts+"</select></div>"+
    '<div class="field"><span class="lbl" id="'+uid+'sl">'+esc(T("pf.f.stellen"))+'</span><div class="pf-chips" role="group" aria-labelledby="'+uid+'sl">'+BL.care.STELLEN.map(s=>'<button class="pf-chip" type="button" data-st="'+s+'" aria-pressed="false">'+esc(BL.care.stelleLabel(s))+"</button>").join("")+"</div></div>"+
    '<div class="field"><label for="'+uid+'i">'+esc(T("pf.f.inci"))+'</label><textarea id="'+uid+'i" class="input" data-f="inci" rows="5" spellcheck="false"></textarea><p class="hint" data-inci-hint></p></div>'+
    '<div class="field" data-ki hidden><button class="btn ghost" type="button" data-ki-btn>'+esc(T("pf.ki.knopf"))+'</button><p class="hint" data-ki-sub></p></div>'+
    '<label class="pf-sw"><span class="pf-t"><b>'+esc(T("pf.f.rx"))+"</b><small>"+esc(T("pf.f.rxHinweis"))+'</small></span><input type="checkbox" class="switch" role="switch" data-f="rx"></label>'+
    '<div class="field"><label for="'+uid+'s">'+esc(T("pf.f.status"))+'</label><select id="'+uid+'s" class="input" data-f="status">'+statOpts+"</select></div>"+
    '<div class="field"><label for="'+uid+'o">'+esc(T("pf.f.notiz"))+'</label><textarea id="'+uid+'o" class="input" data-f="notiz" rows="3" maxlength="1000"></textarea></div>'+
    '<p class="msg bad pf-err" role="alert" data-err hidden></p>'+
    '<div class="pf-acts"><button class="btn primary wide" type="submit">'+esc(T("pf.speichern"))+"</button>"+(id?'<button class="btn danger wide" type="button" data-del>'+esc(T("pf.produkt.loeschen"))+"</button>":"")+"</div></form>";
  return BL.ui.sheet(ROOT(),{title:id?T("pf.produkt.titelEdit"):T("pf.produkt.titelNeu"),html:h,bind:(body,hd)=>{
    const q=s=>body.querySelector(s),f=k=>q('[data-f="'+k+'"]'),err=q("[data-err]");
    f("name").value=st.name;f("marke").value=st.marke;f("typ").value=st.typ;f("inci").value=st.inci;f("rx").checked=st.rx;f("status").value=st.status;f("notiz").value=st.notiz;
    const showErr=m=>{err.textContent=m||"";err.hidden=!m};
    function drawStellen(){body.querySelectorAll("[data-st]").forEach(b=>b.setAttribute("aria-pressed",st.stellen.indexOf(b.getAttribute("data-st"))>=0?"true":"false"))}
    function drawBild(){
      const box=q("[data-bild]");
      box.innerHTML=st.preview?'<img src="'+esc(st.preview)+'" alt="'+esc(T("pf.foto.alt"))+'">':BL.ui.icon("pflege");
      q('[data-foto="weg"]').hidden=!st.preview;
    }
    function drawHint(){q("[data-inci-hint]").textContent=st.quelle==="foto_ki"?T("pf.inci.hinweisKi"):T("pf.inci.hinweis")}
    drawStellen();drawBild();drawHint();
    if(id&&prev&&prev.hat_bild)loadBild(id).then(u=>{if(u&&st.img===undefined&&!hd.closed){st.preview=u;drawBild()}});
    /* KI-Knopf: erst sichtbar, wenn BL.importer.startPf existiert */
    (async()=>{
      const ok=await refreshKi();const ki=q("[data-ki]");if(hd.closed||!hasPf())return;
      ki.hidden=false;
      if(ok){const c=await kiKosten();q("[data-ki-sub]").textContent=T("pf.ki.sub")+(c?" · "+c:"")}
      else{q("[data-ki-btn]").hidden=true;q("[data-ki-sub]").textContent=T("pf.ki.keine")}
    })();
    q("[data-ki-btn]").addEventListener("click",()=>{
      collect();
      fotoImport({id:st.id,f:{name:st.name,marke:st.marke,typ:st.typ,stellen:st.stellen.slice(),inci:st.inci,rx:st.rx,status:st.status,notiz:st.notiz},
        b:{name:base.name,marke:base.marke,typ:base.typ,stellen:(base.stellen||[]).slice(),rx:!!base.rx,status:base.status,notiz:base.notiz}},
        {nichtGelesen:fo=>{
          if(hd.closed)return;
          toast(T("pf.foto.angebot"),{kind:"ok",ms:12000,action:{label:T("pf.foto.alsProdukt"),onTap:()=>{if(!hd.closed)useFoto(fo)}}});
        }});
    });
    body.querySelectorAll("[data-st]").forEach(b=>b.addEventListener("click",()=>{const s=b.getAttribute("data-st"),i=st.stellen.indexOf(s);if(i>=0)st.stellen.splice(i,1);else st.stellen.push(s);drawStellen()}));
    f("inci").addEventListener("input",()=>{if(st.quelle==="foto_ki"){st.quelle="manuell";drawHint()}});
    async function useFoto(fo){
      showErr("");
      try{
        const big=await shrink(fo.base64,fo.mime,960,.8,240*1024,320);
        const th=await shrink(big.img.slice(big.img.indexOf(",")+1),"image/jpeg",128,.7,12*1024,48);
        st.img=big;st.thumb=th.img;st.preview=big.img;drawBild();
      }catch(e){showErr(errText(e))}
    }
    async function pick(how){
      showErr("");
      try{
        const fo=how==="kamera"?await BL.files.takePhoto({name:"pflege"}):((await BL.files.pickImages({limit:1}))[0]||null);
        if(!fo)return;
        await useFoto(fo);
      }catch(e){showErr(errText(e))}
    }
    body.querySelectorAll("[data-foto]").forEach(b=>b.addEventListener("click",()=>{
      const how=b.getAttribute("data-foto");
      if(how==="weg"){st.img=null;st.thumb=null;st.preview=null;drawBild();const nb=q('[data-foto="kamera"]');if(nb)nb.focus();return}
      pick(how);
    }));
    function collect(){
      st.name=f("name").value.trim();st.marke=f("marke").value.trim();st.typ=f("typ").value;st.inci=f("inci").value;st.rx=f("rx").checked;st.status=f("status").value;st.notiz=f("notiz").value;
    }
    q("form").addEventListener("submit",async ev=>{
      ev.preventDefault();collect();showErr("");
      const doc={name:st.name,marke:st.marke,typ:st.typ,stellen:st.stellen.slice(),inci:st.inci,inci_quelle:st.quelle==="foto_ki"?"foto_ki":"manuell",rx:st.rx,status:st.status,notiz:st.notiz,thumb:st.img===undefined?undefined:st.thumb};
      if(st.id)doc.id=st.id;
      if(doc.thumb===undefined)delete doc.thumb;
      try{
        await BL.care.saveProdukt(doc,st.img===undefined?undefined:{img:st.img});
        hd.close();toast(T("pf.toast.produktGespeichert"));
      }catch(e){
        showErr(errText(e));
        const fd=e&&e.feld==="name"?f("name"):e&&e.feld==="stellen"?q("[data-st]"):err;
        try{fd.focus()}catch(x){}
      }
    });
    const del=q("[data-del]");
    if(del){
      let tm=0;
      const note=n?T("pf.produkt.loeschenHinweis",{n:n}):"";
      del.addEventListener("click",async()=>{
        if(del.dataset.armed!=="1"){del.dataset.armed="1";del.textContent=T("pf.wirklich");if(note)showErr(note);tm=setTimeout(()=>{del.dataset.armed="";del.textContent=T("pf.produkt.loeschen");showErr("")},5000);return}
        clearTimeout(tm);
        try{await BL.care.removeProdukt(id);delete S.imgCache[id];hd.close();toast(T("pf.toast.produktGeloescht"))}catch(e){showErr(errText(e))}
      });
    }
  }});
}

/* ---------- Routinen-Blatt ---------- */
const WTAGE=[1,2,3,4,5,6,7];
/* Zahlen-Schritt im Editor: Felder als Text (leer = Standard), Umwandlung in die Form von BL.care.normZahl erst beim Speichern */
function zahlUi(z){return z?{label:z.label||"",min:String(z.min),max:String(z.max),richtung:z.richtung||"runter",g:z.ampel?String(z.ampel[0]):"",y:z.ampel?String(z.ampel[1]):""}:null}
function zahlDoc(u){
  if(!u)return undefined;
  const o={label:(u.label||"").trim(),richtung:u.richtung||"runter"};
  const n=x=>{const v=String(x==null?"":x).trim();return v===""?undefined:(/^-?\d+$/.test(v)?Number(v):NaN)};
  const mn=n(u.min),mx=n(u.max),g=n(u.g),y=n(u.y);
  if(mn!==undefined)o.min=mn;
  if(mx!==undefined)o.max=mx;
  if(g!==undefined||y!==undefined)o.ampel=[g===undefined?NaN:g,y===undefined?NaN:y];
  return o;
}
function openRoutine(id){
  const prev=id?S.routinen.find(r=>r.id===id):null;
  if(id&&!prev)return null;
  const rh=(prev&&prev.rhythmus)||{art:"taeglich",slots:["abends"]};
  const st={id:id||null,name:prev?prev.name:"",stellen:prev?(prev.stellen||[]).slice():[],
    schritte:(prev?prev.schritte:[{id:null,produkt:null,text:"",hinweis:""}]).map(s=>({id:s.id||null,produkt:s.produkt||null,text:s.text||"",hinweis:s.hinweis||"",produkt_name:s.produkt_name||"",zahl:zahlUi(s.zahl)})),
    art:rh.art,slots:(rh.slots||[]).slice(),tage:(rh.tage||[]).slice(),alle:rh.alle_tage||3,anker:rh.anker||"letzte",ereignis:rh.ereignis||"training",
    seit:prev?prev.seit:ymd(),aktiv:prev?prev.aktiv!==false:true,remId:prev&&prev.erinnerung||null,remAn:false,remZeit:"21:00"};
  const uid="pfr"+(++sheetN),today=ymd();
  const h='<form class="pf-form" novalidate>'+
    '<div class="field"><label for="'+uid+'n">'+esc(T("pf.f.name"))+'</label><input id="'+uid+'n" class="input" data-f="name" maxlength="60" autocomplete="off" required></div>'+
    '<div class="field"><span class="lbl" id="'+uid+'sl">'+esc(T("pf.r.stellen"))+'</span><div class="pf-chips" role="group" aria-labelledby="'+uid+'sl">'+BL.care.STELLEN.map(s=>'<button class="pf-chip" type="button" data-stl="'+s+'" aria-pressed="false">'+esc(BL.care.stelleLabel(s))+"</button>").join("")+"</div></div>"+
    '<div class="field"><span class="lbl" id="'+uid+'sc">'+esc(T("pf.r.schritte"))+'</span><ol class="pf-steps" data-steps aria-labelledby="'+uid+'sc"></ol><button class="btn ghost" type="button" data-add>'+esc(T("pf.r.schrittNeu"))+"</button></div>"+
    '<div class="field"><span class="lbl" id="'+uid+'rh">'+esc(T("pf.r.rhythmus"))+'</span><div class="pf-chips" role="group" aria-labelledby="'+uid+'rh">'+BL.care.RHYTHMEN.map(a=>'<button class="pf-chip" type="button" data-art="'+a+'" aria-pressed="false">'+esc(T("pf.art."+a))+"</button>").join("")+'</div></div>'+
    '<div class="pf-form" data-rh></div>'+
    '<div class="field" data-seit><label for="'+uid+'d">'+esc(T("pf.r.seit"))+'</label><input id="'+uid+'d" class="input" type="date" data-f="seit" max="'+today+'"></div>'+
    '<label class="pf-sw"><span class="pf-t"><b>'+esc(T("pf.r.aktiv"))+"</b><small>"+esc(T("pf.r.aktivHinweis"))+'</small></span><input type="checkbox" class="switch" role="switch" data-f="aktiv"></label>'+
    '<div class="field" data-rem></div>'+
    (prev&&(prev.schritte||[]).some(s=>s.zahl)?'<div class="pf-zvs">'+zahlVerlaufHtml(prev)+"</div>":"")+
    '<p class="msg bad pf-err" role="alert" data-err hidden></p>'+
    '<div class="pf-acts"><button class="btn primary wide" type="submit">'+esc(T("pf.speichern"))+"</button>"+(id?'<button class="btn danger wide" type="button" data-verlauf>'+esc(T("pf.r.verlaufLoeschen"))+'</button><button class="btn danger wide" type="button" data-del>'+esc(T("pf.routine.loeschen"))+"</button>":"")+"</div></form>";
  return BL.ui.sheet(ROOT(),{title:id?T("pf.routine.titelEdit"):T("pf.routine.titelNeu"),html:h,bind:(body,hd)=>{
    const q=s=>body.querySelector(s),f=k=>q('[data-f="'+k+'"]'),err=q("[data-err]");
    const showErr=m=>{err.textContent=m||"";err.hidden=!m};
    f("name").value=st.name;f("seit").value=st.seit;f("aktiv").checked=st.aktiv;
    function focusSel(sel){const el=body.querySelector(sel);if(el)try{el.focus({preventScroll:true})}catch(e){}}
    function drawStellen(){body.querySelectorAll("[data-stl]").forEach(b=>b.setAttribute("aria-pressed",st.stellen.indexOf(b.getAttribute("data-stl"))>=0?"true":"false"))}
    /* Schritte */
    function prodOpts(sel){
      const list=S.produkte.filter(p=>p.status!=="archiviert"||p.id===sel).sort(byName);
      let o='<option value="">'+esc(T("pf.r.freitext"))+"</option>"+list.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name+(p.marke?" ("+p.marke+")":""))+"</option>").join("");
      if(sel&&!list.some(p=>p.id===sel))o+='<option value="'+esc(sel)+'">'+esc(T("pf.r.produktFehlt"))+"</option>";
      return o;
    }
    function zahlHtmlEd(s,i){
      const u=s.zahl,k=uid+"z"+i;
      let h='<label class="pf-sw pf-sw-z"><span class="pf-t"><b>'+esc(T("pf.z.an"))+"</b><small>"+esc(T("pf.z.anHinweis"))+'</small></span><input type="checkbox" class="switch" role="switch" data-z="an"'+(u?" checked":"")+"></label>";
      if(!u)return h;
      const fld=(key,lab,extra)=>'<div class="field"><label for="'+k+key+'">'+esc(lab)+'</label><input id="'+k+key+'" class="input" data-z="'+key+'" autocomplete="off" '+(extra||'inputmode="numeric"')+"></div>";
      h+='<div class="pf-zahl">'+fld("label",T("pf.z.label"),'maxlength="80"')+
        '<details class="pf-zd"'+(s.zo?" open":"")+"><summary>"+esc(T("pf.z.grenzen"))+"</summary><div class=\"pf-zg\">"+
        fld("min",T("pf.z.min"))+fld("max",T("pf.z.max"))+
        '<div class="field"><label for="'+k+'richtung">'+esc(T("pf.z.richtung"))+'</label><select id="'+k+'richtung" class="input" data-z="richtung"><option value="runter">'+esc(T("pf.z.runter"))+'</option><option value="hoch">'+esc(T("pf.z.hoch"))+"</option></select></div>"+
        fld("g",T("pf.z.gruen"))+fld("y",T("pf.z.gelb"))+
        '<p class="hint">'+esc(T("pf.z.ampelHinweis"))+"</p></div></details></div>";
      return h;
    }
    function drawSteps(focus){
      const ol=q("[data-steps]");
      ol.innerHTML=st.schritte.map((s,i)=>{
        const nr=i+1;
        return '<li class="pf-step" data-i="'+i+'">'+BL.ui.sortableGrip(T("pf.r.ziehen",{n:nr}))+'<div class="pf-step-c"><div class="field"><label for="'+uid+'p'+i+'">'+esc(T("pf.r.schrittNr",{n:nr}))+'</label><select id="'+uid+'p'+i+'" class="input" data-s="produkt">'+prodOpts(s.produkt)+"</select></div>"+
          (s.produkt?"":'<div class="field"><label for="'+uid+'t'+i+'">'+esc(T("pf.r.schrittText"))+'</label><input id="'+uid+'t'+i+'" class="input" data-s="text" maxlength="80" autocomplete="off"></div>')+
          '<div class="field"><label for="'+uid+'h'+i+'">'+esc(T("pf.r.hinweis"))+'</label><input id="'+uid+'h'+i+'" class="input" data-s="hinweis" maxlength="120" autocomplete="off"></div>'+
          zahlHtmlEd(s,i)+
          '<div class="pf-step-b"><button type="button" data-a="up" aria-label="'+esc(T("pf.r.hoch",{n:nr}))+'"'+(i===0?" disabled":"")+">"+ARROW_UP+'</button><button type="button" data-a="down" aria-label="'+esc(T("pf.r.runter",{n:nr}))+'"'+(i===st.schritte.length-1?" disabled":"")+">"+ARROW_DOWN+'</button><button type="button" data-a="weg" aria-label="'+esc(T("pf.r.entfernen",{n:nr}))+'"'+(st.schritte.length<2?" disabled":"")+">"+X_ICO+"</button></div></div></li>";
      }).join("");
      st.schritte.forEach((s,i)=>{
        const li=ol.children[i];li.querySelector('[data-s="produkt"]').value=s.produkt||"";
        const tx=li.querySelector('[data-s="text"]');if(tx)tx.value=s.text||"";
        li.querySelector('[data-s="hinweis"]').value=s.hinweis||"";
        if(s.zahl)["label","min","max","g","y","richtung"].forEach(k=>{const e=li.querySelector('[data-z="'+k+'"]');if(e)e.value=s.zahl[k]==null?"":s.zahl[k]});
      });
      q("[data-add]").disabled=st.schritte.length>=20;
      if(focus)focusSel(focus);
    }
    q("[data-steps]").addEventListener("input",ev=>{
      const ze=ev.target.closest("[data-z]"),zl=ev.target.closest("[data-i]");
      if(ze&&zl&&ze.getAttribute("data-z")!=="an"){const zs=st.schritte[+zl.getAttribute("data-i")];if(zs.zahl)zs.zahl[ze.getAttribute("data-z")]=ze.value;return}
      const el=ev.target.closest("[data-s]"),li=ev.target.closest("[data-i]");if(!el||!li||el.tagName==="SELECT")return;
      st.schritte[+li.getAttribute("data-i")][el.getAttribute("data-s")]=el.value;
    });
    q("[data-steps]").addEventListener("toggle",ev=>{
      const d=ev.target.closest&&ev.target.closest("details.pf-zd"),li=d&&d.closest("[data-i]");if(li)st.schritte[+li.getAttribute("data-i")].zo=d.open;
    },true);
    q("[data-steps]").addEventListener("change",ev=>{
      const zc=ev.target.closest('[data-z="an"]'),zi=zc&&zc.closest("[data-i]");
      if(zc&&zi){
        const i=+zi.getAttribute("data-i"),s=st.schritte[i];
        s.zahl=zc.checked?(s.zahl||{label:s.text||s.produkt_name||"",min:"0",max:"999",richtung:"runter",g:"",y:""}):null;
        drawSteps('[data-i="'+i+'"] '+(zc.checked?'[data-z="label"]':'[data-z="an"]'));return;
      }
      const el=ev.target.closest('select[data-s="produkt"]'),li=ev.target.closest("[data-i]");if(!el||!li)return;
      const i=+li.getAttribute("data-i"),s=st.schritte[i];s.produkt=el.value||null;
      if(s.produkt){const p=prodById(s.produkt);s.produkt_name=p?p.name:s.produkt_name}
      drawSteps('[data-i="'+i+'"] [data-s="produkt"]');
    });
    q("[data-steps]").addEventListener("click",ev=>{
      const b=ev.target.closest("button[data-a]"),li=ev.target.closest("[data-i]");if(!b||!li||b.disabled)return;
      const i=+li.getAttribute("data-i"),a=b.getAttribute("data-a"),L=st.schritte;
      if(a==="weg"&&L.length>1){L.splice(i,1);drawSteps('[data-i="'+Math.min(i,L.length-1)+'"] [data-a="weg"]')}
      else if(a==="up"&&i>0){const x=L[i];L[i]=L[i-1];L[i-1]=x;drawSteps('[data-i="'+(i-1)+'"] [data-a="'+(i-1===0?"down":"up")+'"]')}
      else if(a==="down"&&i<L.length-1){const x=L[i];L[i]=L[i+1];L[i+1]=x;drawSteps('[data-i="'+(i+1)+'"] [data-a="'+(i+1===L.length-1?"up":"down")+'"]')}
    });
    /* 2.38 (DND-7): Schritte per Griff ziehen; gespeichert wird erst mit „Speichern“ (Entwurf). ↑↓ bleiben (hohe Karten). */
    BL.ui.sortable(q("[data-steps]"),{item:".pf-step",label:(el,i)=>T("pf.r.ziehen",{n:i+1}),onDrop:d=>{const L=st.schritte,x=L.splice(d.from,1)[0];L.splice(d.to,0,x);drawSteps('[data-i="'+d.to+'"] .srt-grip')}});
    q("[data-add]").addEventListener("click",()=>{st.schritte.push({id:null,produkt:null,text:"",hinweis:"",produkt_name:""});drawSteps('[data-i="'+(st.schritte.length-1)+'"] [data-s]')});
    /* Rhythmus */
    function slotsHtml(){
      return '<div class="field"><span class="lbl" id="'+uid+'zl">'+esc(T("pf.r.zeit"))+'</span><div class="pf-chips" role="group" aria-labelledby="'+uid+'zl">'+BL.care.SLOTS.map(s=>'<label class="pf-ck"><input type="checkbox" data-slot="'+s+'"'+(st.slots.indexOf(s)>=0?" checked":"")+">"+esc(BL.care.slotLabel(s))+"</label>").join("")+'</div><p class="hint">'+esc(T("pf.r.zeitHinweis"))+"</p></div>";
    }
    function syncSeit(){q("[data-seit]").hidden=st.art==="ereignis"&&st.ereignis==="bedarf"}
    function drawRh(focus){
      body.querySelectorAll("[data-art]").forEach(b=>b.setAttribute("aria-pressed",b.getAttribute("data-art")===st.art?"true":"false"));
      let d="";
      if(st.art==="taeglich")d=slotsHtml();
      else if(st.art==="wochentage")d='<div class="field"><span class="lbl" id="'+uid+'wl">'+esc(T("pf.r.tage"))+'</span><div class="pf-chips" role="group" aria-labelledby="'+uid+'wl">'+WTAGE.map(n=>'<button class="pf-chip tag" type="button" data-tag="'+n+'" aria-pressed="'+(st.tage.indexOf(n)>=0?"true":"false")+'" aria-label="'+esc(T("pf.r.tagLang."+n))+'">'+esc(T("care.wtag."+n))+"</button>").join("")+"</div></div>"+slotsHtml();
      else if(st.art==="intervall")d='<div class="field"><label for="'+uid+'a">'+esc(T("pf.r.alle"))+'</label><input id="'+uid+'a" class="input pf-n" type="number" inputmode="numeric" min="2" max="365" step="1" data-f="alle" value="'+esc(st.alle)+'"></div>'+
        '<div class="field" role="radiogroup" aria-labelledby="'+uid+'ak"><span class="lbl" id="'+uid+'ak">'+esc(T("pf.r.anker"))+'</span><label class="pf-rad"><input type="radio" name="'+uid+'anker" value="letzte"'+(st.anker==="letzte"?" checked":"")+'><span class="pf-t"><b>'+esc(T("pf.r.ankerLetzte"))+"</b><small>"+esc(T("pf.r.ankerLetzteHinweis"))+'</small></span></label><label class="pf-rad"><input type="radio" name="'+uid+'anker" value="start"'+(st.anker==="start"?" checked":"")+'><span class="pf-t"><b>'+esc(T("pf.r.ankerStart"))+"</b><small>"+esc(T("pf.r.ankerStartHinweis"))+"</small></span></label></div>"+slotsHtml();
      else d='<div class="field"><label for="'+uid+'e">'+esc(T("pf.r.ereignis"))+'</label><select id="'+uid+'e" class="input" data-f="ereignis"><option value="training">'+esc(T("care.rh.ereignis.training"))+'</option><option value="bedarf">'+esc(T("care.rh.ereignis.bedarf"))+'</option></select><p class="hint" data-ereignis-hint></p></div>';
      const box=q("[data-rh]");box.innerHTML=d;
      const ev=f("ereignis");if(ev){ev.value=st.ereignis;const hint=q("[data-ereignis-hint]");const setH=()=>{hint.textContent=T("pf.r.ereignisHinweis."+st.ereignis)};setH();ev.addEventListener("change",()=>{st.ereignis=ev.value;setH();syncSeit()})}
      syncSeit();
      box.querySelectorAll("[data-slot]").forEach(c=>c.addEventListener("change",()=>{const s=c.getAttribute("data-slot"),i=st.slots.indexOf(s);if(c.checked&&i<0)st.slots.push(s);if(!c.checked&&i>=0)st.slots.splice(i,1)}));
      box.querySelectorAll("[data-tag]").forEach(b=>b.addEventListener("click",()=>{const n=+b.getAttribute("data-tag"),i=st.tage.indexOf(n);if(i>=0)st.tage.splice(i,1);else st.tage.push(n);b.setAttribute("aria-pressed",i>=0?"false":"true")}));
      const al=f("alle");if(al)al.addEventListener("input",()=>{st.alle=al.value});
      box.querySelectorAll("input[type=radio]").forEach(r=>r.addEventListener("change",()=>{if(r.checked)st.anker=r.value}));
      drawRem();
      if(focus)focusSel(focus);
    }
    body.querySelectorAll("[data-art]").forEach(b=>b.addEventListener("click",()=>{
      st.art=b.getAttribute("data-art");
      if(st.art==="ereignis")st.slots=[];
      if(st.art==="wochentage"&&!st.tage.length)st.tage=[new Date().getDay()||7];
      drawRh('[data-art="'+st.art+'"]');
    }));
    /* Erinnerung: nur App, nur täglich und Wochentage */
    function remKind(){return st.art==="taeglich"||st.art==="wochentage"?"ok":"kein"}
    function drawRem(){
      const box=q("[data-rem]");
      if(remKind()!=="ok"){box.innerHTML='<span class="lbl">'+esc(T("pf.rem.titel"))+'</span><p class="pf-note">'+esc(T("pf.rem.keine"))+"</p>";return}
      let avail=false;try{avail=!!(BL.notify&&BL.notify.available())}catch(e){}
      if(!avail){box.innerHTML='<span class="lbl">'+esc(T("pf.rem.titel"))+'</span><p class="pf-note">'+esc(T("pf.rem.nurApp"))+"</p>";return}
      box.innerHTML='<label class="pf-sw"><span class="pf-t"><b>'+esc(T("pf.rem.titel"))+"</b><small>"+esc(T("pf.rem.hinweis"))+'</small></span><input type="checkbox" class="switch" role="switch" data-rem-an></label>'+
        '<div class="field" data-rem-z hidden><label for="'+uid+'z">'+esc(T("pf.rem.zeit"))+'</label><input id="'+uid+'z" class="input" type="time" data-f="remzeit" step="60"></div>';
      const an=q("[data-rem-an]"),z=q("[data-rem-z]"),zi=f("remzeit");
      an.checked=st.remAn;z.hidden=!st.remAn;zi.value=st.remZeit;
      an.addEventListener("change",()=>{st.remAn=an.checked;z.hidden=!st.remAn});
      zi.addEventListener("input",()=>{if(zi.value)st.remZeit=zi.value});
    }
    /* bestehende Erinnerung laden */
    if(st.remId&&BL.notify&&BL.notify.list)BL.notify.list().then(l=>{const d=l.find(x=>x.id===st.remId);if(d&&!hd.closed){st.remAn=d.aktiv!==false;st.remZeit=d.zeit||"21:00";drawRem()}}).catch(()=>{});
    drawStellen();drawSteps();drawRh();
    body.querySelectorAll("[data-stl]").forEach(b=>b.addEventListener("click",()=>{const s=b.getAttribute("data-stl"),i=st.stellen.indexOf(s);if(i>=0)st.stellen.splice(i,1);else st.stellen.push(s);drawStellen()}));
    /* Speichern */
    function build(){
      const name=f("name").value.trim(),seit=f("seit").value||today;
      let rhythmus;
      if(st.art==="taeglich")rhythmus={art:"taeglich",slots:st.slots.slice()};
      else if(st.art==="wochentage")rhythmus={art:"wochentage",tage:st.tage.slice(),slots:st.slots.slice()};
      else if(st.art==="intervall")rhythmus={art:"intervall",alle_tage:Number(st.alle),anker:st.anker,slots:st.slots.slice()};
      else rhythmus={art:"ereignis",ereignis:st.ereignis,slots:[]};
      const schritte=st.schritte.map(s=>{
        const p=s.produkt?prodById(s.produkt):null;
        const z=zahlDoc(s.zahl),txt=s.produkt?"":(s.text||"").trim()||(z?z.label:"");
        const o={id:s.id||undefined,produkt:s.produkt||null,text:txt,produkt_name:p?p.name:(s.produkt_name||""),hinweis:s.hinweis||""};
        if(z)o.zahl=z;
        return o;
      });
      return {name:name,stellen:st.stellen.slice(),schritte:schritte,rhythmus:rhythmus,seit:st.art==="ereignis"&&st.ereignis==="bedarf"?(prev&&prev.seit)||today:seit,aktiv:f("aktiv").checked};
    }
    q("form").addEventListener("submit",async ev=>{
      ev.preventDefault();showErr("");
      let doc,newRem=null;
      try{
        doc=build();BL.care.normRoutine(doc);   /* früh prüfen, bevor eine Erinnerung entsteht */
      }catch(e){
        showErr(errText(e));
        const fd=e.feld==="name"?f("name"):e.feld==="seit"?f("seit"):e.feld==="schritte"?q("[data-steps] [data-s]"):e.feld==="rhythmus"?q('[data-art][aria-pressed="true"]'):err;
        try{(fd||err).focus()}catch(x){}
        return;
      }
      if(id)doc.id=id;
      try{
        const wantRem=remKind()==="ok"&&st.remAn&&BL.notify&&BL.notify.available();
        if(wantRem){
          const r=await BL.notify.save({id:st.remId||undefined,typ:"pflege",titel:doc.name,zeit:st.remZeit,tage:doc.rhythmus.art==="wochentage"?doc.rhythmus.tage:null,ziel:"pflege:heute",aktiv:true},{fragen:true});
          if(!st.remId)newRem=r.doc.id;
          doc.erinnerung=r.doc.id;
        }else{
          if(st.remId&&BL.notify){try{await BL.notify.remove(st.remId)}catch(e){}}
          doc.erinnerung=null;
        }
        await BL.care.saveRoutine(doc);
        hd.close();toast(T("pf.toast.routineGespeichert"));
      }catch(e){
        if(newRem&&BL.notify){try{await BL.notify.remove(newRem)}catch(x){}}
        showErr(errText(e));try{err.focus()}catch(x){}
      }
    });
    function arm(btn,label,run){
      let tm=0;
      btn.addEventListener("click",async()=>{
        if(btn.dataset.armed!=="1"){btn.dataset.armed="1";btn.textContent=T("pf.wirklich");tm=setTimeout(()=>{btn.dataset.armed="";btn.textContent=label},5000);return}
        clearTimeout(tm);
        try{await run()}catch(e){showErr(errText(e))}
      });
    }
    const del=q("[data-del]"),vl=q("[data-verlauf]");
    if(del)arm(del,T("pf.routine.loeschen"),async()=>{await BL.care.removeRoutine(id);hd.close();toast(T("pf.toast.routineGeloescht"))});
    if(vl)arm(vl,T("pf.r.verlaufLoeschen"),async()=>{
      const db=await BL.store("");const mine=S.logs.filter(l=>l.routine===id);
      for(const l of mine)await db.doc("pf_log/"+l.id).delete();
      try{BL.emit("care",{datum:null,routine:id,slot:null,id:null})}catch(e){}
      vl.dataset.armed="";vl.textContent=T("pf.r.verlaufLoeschen");showErr("");
      toast(T("pf.toast.verlaufGeloescht",{n:mine.length}));
    });
  }});
}

/* ---------- Anbindung ---------- */
function openPlus(){
  const r=ROOT();if(!r)return;
  BL.ui.menuSheet(r,{title:T("Hinzufügen"),slot:"pflege:plus",ctx:{root:r},items:[
    {label:T("pf.plus.produkt"),icon:"pflege",onTap:()=>{goPanel("produkte");openProdukt(null)}},
    {label:T("pf.plus.routine"),icon:"plus",onTap:()=>{goPanel("routinen");openRoutine(null)}}]});
}
try{BL.ui.setAction(ROOT(),{icon:"plus",label:T("Hinzufügen"),onTap:openPlus})}catch(e){console.warn("pf: App-Bar",e)}
$("#heuteLeerBtn").addEventListener("click",()=>{goPanel("routinen");openRoutine(null)});
$("#routinenLeerBtn").addEventListener("click",()=>openRoutine(null));
$("#produkteLeerBtn").addEventListener("click",()=>openProdukt(null));
$("#heuteKarten").addEventListener("click",onHeuteClick);
$("#heuteKarten").addEventListener("change",onHeuteChange);
$("#bedarfListe").addEventListener("click",onHeuteClick);
$("#heuteGrid").addEventListener("click",onGridClick);
$("#verlaufBox").addEventListener("click",onVerlaufClick);
$("#routinenListe").addEventListener("click",e=>{const b=e.target.closest&&e.target.closest("[data-rid]");if(b)openRoutine(b.getAttribute("data-rid"))});
$("#routinenPausListe").addEventListener("click",e=>{const b=e.target.closest&&e.target.closest("[data-rid]");if(b)openRoutine(b.getAttribute("data-rid"))});
$("#produkteListe").addEventListener("click",e=>{const b=e.target.closest&&e.target.closest("[data-pid]");if(b)openProdukt(b.getAttribute("data-pid"))});
$("#produktFilter").addEventListener("click",e=>{
  const b=e.target.closest&&e.target.closest("button");if(!b)return;
  if(b.hasAttribute("data-fs"))S.filterStelle=b.getAttribute("data-fs");
  else if(b.hasAttribute("data-ft"))S.filterStatus=b.getAttribute("data-ft");
  else return;
  html.filter="";html.produkte="";renderProdukte();
});
/* Erweiterungspunkte (pflege:heute, pflege:rows): später für Haut-Teile (Plan Abschnitt 9) */
function renderExt(){
  Array.from(ROOT().querySelectorAll("[data-ext-host]")).forEach(h=>{BL.ui.ext.render(h.getAttribute("data-ext-host"),h,{root:ROOT()}).catch(()=>{})});
}
try{renderExt();["pflege:heute","pflege:rows"].forEach(sl=>BL.ui.ext.on(sl,renderExt))}catch(e){console.warn("pf: Erweiterungen",e)}
/* Aufrufe von außen (Import P4, Suche P3): Blätter öffnen */
BL.pflegeUi={openProdukt:id=>{goPanel("produkte");return openProdukt(id||null)},openRoutine:id=>{goPanel("routinen");return openRoutine(id||null)}};
if(BL.care){
  BL.care.watch(onData);
  refreshKi();
}else showStatus(T("care.err.speicher"));
