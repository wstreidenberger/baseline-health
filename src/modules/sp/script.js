var PFX="sp_";
/* Übersetzung: Fehler dürfen die Ansicht nie blockieren */
const T=(k,p)=>{try{return BL.t(k,p)}catch(e){return k}};

let db=null, ITEMS=[], KAEUFE=[], sel=null, filter="aktiv";
/* Löschen-Symbol als Inline-SVG: Dingbat-Zeichen zeigt Android je nach Schrift als Emoji */
const X_ICO='<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>';
const $=s=>document.querySelector(s);
const fdate=d=>{if(!d)return"";const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(d);if(m)return `${m[3]}.${m[2]}.${m[1]}`;return d};
const STATUS_LABEL={get aktiv(){return T("aktiv")},get unregelmaessig(){return T("unregelmäßig")},get pausiert(){return T("pausiert")},get geplant(){return T("geplant")},get gestrichen(){return T("gestrichen")}};
/* CSV-Export ist ein Datenformat: Spaltenköpfe und Status bleiben deutsch (stabil für Auswertungen) */
const STATUS_CSV={aktiv:"aktiv",unregelmaessig:"unregelmäßig",pausiert:"pausiert",geplant:"geplant",gestrichen:"gestrichen"};
// einnahmezeit darf fehlen, Liste oder String ("Morgens, Sleep") sein; unbekannte Zeiten bleiben sichtbar (eigene Gruppe)
const zeitenOf=it=>{let z=it&&it.einnahmezeit;if(typeof z==="string")z=z.split(/[,;\/]/);if(!Array.isArray(z))return[];return z.map(x=>String(x).trim()).filter(Boolean)};
const byKatName=(a,b)=>String(a.kategorie||"").localeCompare(String(b.kategorie||""))||String(a.name||"").localeCompare(String(b.name||""));
const byName=(a,b)=>String(a.name||"").localeCompare(String(b.name||""));
/* Standardzeiten (Checkboxen im Formular); weitere Zeiten aus den Daten kommen als zusätzliche Chips bzw. Gruppen dazu */
const ZEITEN=["Morgens","Mittags","Pre-Workout","Post Workout","Sleep"];
/* Anzeigereihenfolge: Standardzeiten, weitere Zeiten einsortiert (morgen/früh -> nach Morgens, mittag -> nach Mittags, abend/nacht -> vor Sleep, sonst am Ende), „Ohne Einnahmezeit“ zuletzt; BL.intake.orderZeiten ist die eine Quelle */
const orderZ=l=>{try{if(BL.intake&&BL.intake.orderZeiten)return BL.intake.orderZeiten(l)}catch(e){}return l.slice()};
/* weitere Einnahmezeiten (nicht Standard) der übergebenen Einträge, Texte wie gespeichert */
const extraZeiten=its=>{const out=[];its.forEach(it=>zeitenOf(it).forEach(z=>{if(!ZEITEN.includes(z)&&!out.includes(z))out.push(z)}));return out};
/* Anzeigename einer Einnahmezeit; gespeichert und gefiltert wird immer der deutsche Wert */
const zeitLbl=z=>{if(z==="Ohne Einnahmezeit")return T("sp.zeit.ohne");try{return BL.intake&&BL.intake.zeitLabel?BL.intake.zeitLabel(z):z}catch(e){return z}};
/* Feste Wochentage (RM-1211 R2): Regeln und Texte kommen aus BL.intake (core/77-ext-log.js) */
const wtKurz=it=>{try{return BL.intake.tageText(it,"kurz")}catch(e){return""}};
const wtLang=it=>{try{return BL.intake.rhythmusText(it)}catch(e){return""}};
(()=>{const g=document.getElementById("fzeit-group");
  ZEITEN.forEach(z=>{const id="fz_"+z.replace(/\s+/g,"_");
    g.insertAdjacentHTML("beforeend",`<label><input type="checkbox" id="${id}" value="${z}">${zeitLbl(z)}</label>`);
  });
})();
const ROOT=()=>BL.nav.root("sp");
/* aria-label der Reiter-Gruppe: Bereichsname aus der Konfiguration (NP-4) */
function segName(){try{const s=document.querySelector(".seg");if(s)s.setAttribute("aria-label",BL.nav.labelOf("supplements"))}catch(e){}}
segName();BL.on("config",segName);
/* Kombipräparat: BL.intake.isKombi (core/77-ext-log.js); Marke und Produkt stammen aus dem letzten erfassten Kauf */
const isKombi=it=>BL.intake.isKombi(it);
const produktOf=it=>{const k=lastKauf(it.id);return k?[k.marke,k.produkt].filter(Boolean).join(" – "):""};
/** Dosierung kurz: bis zum ersten " = " (Umrechnung weg), höchstens 60 Zeichen */
function dosKurz(it){
  let d=String(it.dosierung||"").trim();const i=d.indexOf(" = ");if(i>=0)d=d.slice(0,i).trim();
  return d.length>60?d.slice(0,59).trimEnd()+"…":d;
}
/** Unterzeile einer Listen-/Planzeile: Kombi-Markierung, Wochentage, Marke/Produkt und Dosierung (leer, wenn es nichts zu zeigen gibt) */
function subOf(it){
  const p=produktOf(it),k=isKombi(it),w=wtKurz(it),d=dosKurz(it);if(!p&&!k&&!w&&!d)return null;
  const sb=document.createElement("span");sb.className="sb";
  if(k){const t=document.createElement("span");t.className="kombi";t.textContent=T("intake.kombi");sb.append(t)}
  if(w){const t=document.createElement("span");t.className="wt-k";t.textContent=w;sb.append(t)}
  if(p){const t=document.createElement("span");t.textContent=p;sb.append(t)}
  if(d){const t=document.createElement("span");t.className="dos-k";t.textContent=d;if(d!==String(it.dosierung).trim())t.title=it.dosierung;sb.append(t)}
  return sb;
}
function goPanel(name){try{BL.ui.panels(ROOT(),"sp").select(name)}catch(e){}}
function showStatus(t){const s=$("#status");s.textContent=t;s.classList.toggle("hidden",!t)}
function kaeufeFor(id){return KAEUFE.filter(k=>k.item===id).sort((a,b)=>(b.datum||"").localeCompare(a.datum||""))}
function lastKauf(id){const k=kaeufeFor(id);return k[0]}

/* Die Zeit-Chips folgen den Zeiten in den Daten; neu zeichnen nur, wenn sich die Zeiten ändern (Fokus auf den Chips bleibt sonst stehen) */
let zeitSig="";
const zeitChips=()=>orderZ(ZEITEN.concat(extraZeiten(ITEMS)));
function refreshFilters(){const sig=zeitChips().join("\u0001");if(sig!==zeitSig)renderFilters()}
function renderFilters(){
  zeitSig=zeitChips().join("\u0001");
  const cats=[["aktiv",T("Nur aktiv")],["alle",T("Alle")],["unregelmaessig",T("Unregelmäßig")],["pausiert",T("Pausiert")],["Medikament",T("Nur Medikamente")],["gestrichen",T("Gestrichen")]];
  const zeitCats=zeitChips().map(z=>["zeit:"+z,zeitLbl(z)]);
  $("#filters").innerHTML="";
  cats.concat(zeitCats).forEach(([id,label])=>{
    const b=document.createElement("button");b.className="chip";b.textContent=label;b.setAttribute("aria-pressed",filter===id);
    b.onclick=()=>{filter=id;renderFilters();renderList()};
    $("#filters").append(b);
  });
}
function passesFilter(it){
  if(filter==="alle")return true;
  if(filter==="Medikament")return it.kategorie==="Medikament";
  if(filter.startsWith("zeit:"))return zeitenOf(it).includes(filter.slice(5));
  return it.status===filter;
}
const ZEIT_ORDER=["Morgens","Mittags","Pre-Workout","Post Workout","Sleep","Ohne Einnahmezeit"];
const ZEIT_ICON={};
function renderList(){
  const groups=Object.create(null);ZEIT_ORDER.forEach(z=>groups[z]=[]);
  ITEMS.filter(passesFilter).forEach(it=>{
    const zs=zeitenOf(it), zeiten=zs.length?zs:["Ohne Einnahmezeit"];
    zeiten.forEach(z=>{if(!groups[z])groups[z]=[];groups[z].push(it)});
  });
  const el=$("#list");el.innerHTML="";
  orderZ(ZEIT_ORDER.concat(Object.keys(groups))).forEach(z=>{
    const items=(groups[z]||[]).slice().sort(byKatName);
    if(!items.length)return;
    const h=document.createElement("div");h.className="cat";h.textContent=zeitLbl(z)+" ("+items.length+")";el.append(h);
    items.forEach(it=>{
      const b=document.createElement("button");b.className="mk";b.setAttribute("aria-current",sel===it.id);
      b.innerHTML=`<span class="dot ${it.status}"></span><span class="n"><span class="nm"></span></span><span class="v"></span>`;b.type="button";
      b.querySelector(".nm").textContent=(it.name||it.id)+(it.kategorie==="Medikament"?" (Rx)":"");
      const sb=subOf(it);if(sb)b.querySelector(".n").append(sb);
      b.querySelector(".v").textContent=STATUS_LABEL[it.status]||it.status;
      b.onclick=()=>{sel=it.id;renderList();renderDetail();if(innerWidth<860)$("#detail").scrollIntoView({behavior:"smooth"})};
      el.append(b);
    });
  });
  if(!el.children.length)el.innerHTML='<p class="meta" style="padding:14px">'+T("Keine Einträge für diesen Filter.")+"</p>";
  const nAktiv=ITEMS.filter(i=>i.status==="aktiv").length;
  renderKoepfe();
  try{BL.ui.setContext(ROOT(),ITEMS.length?`${T("{nAktiv} aktiv", {nAktiv: nAktiv})}`:"")}catch(e){}
}
function slugId(s){return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"").replace(/[^a-z0-9]+/g,"_")}
function renderPlan(){
  const el=$("#plan");el.innerHTML="";
  const active=ITEMS.filter(it=>it.status==="aktiv");
  const irr=ITEMS.filter(it=>it.status==="unregelmaessig");
  renderKoepfe();
  if(!active.length)return;   /* leer: Satz und Knopf stehen im Kopf des Reiters (Regel 9) */
  const extra=extraZeiten(active);
  orderZ(ZEIT_ORDER.concat(extra)).forEach(z=>{
    const items=active.filter(it=>{const zs=zeitenOf(it);return (zs.length?zs:["Ohne Einnahmezeit"]).includes(z)})
      .sort(byKatName);
    if(!items.length)return;
    const block=document.createElement("div");block.className="plan-block";
    const h=document.createElement("h3");h.append(zeitLbl(z)+" ");
    const pg=document.createElement("span");pg.className="plan-progress";pg.textContent=String(items.length);h.append(pg);block.append(h);
    const rows=document.createElement("div");rows.className="rows";
    items.forEach(it=>{
      const row=document.createElement("button");row.type="button";row.className="row pr";row.setAttribute("data-sel",it.id);
      row.innerHTML='<span class="row-t"><b><span class="pn"></span></b><small class="pd"></small></span><i class="chev" aria-hidden="true"></i>';
      row.querySelector(".pn").textContent=(it.name||it.id)+(it.kategorie==="Medikament"?" (Rx)":"");
      const kb=row.querySelector("b");
      if(isKombi(it)){const t=document.createElement("span");t.className="kombi";t.textContent=T("intake.kombi");kb.append(t)}
      const pd=[it.dosierung,it.zweck].filter(Boolean).join(" · "),pr=produktOf(it);
      row.querySelector(".pd").textContent=[wtKurz(it),pd,pr].filter(Boolean).join(" · ");
      if(!row.querySelector(".pd").textContent)row.querySelector(".pd").remove();
      rows.append(row);
    });
    block.append(rows);
    el.append(block);
  });
  if(irr.length){
    const p=document.createElement("p");p.className="small plan-note";
    p.textContent=T("Unregelmäßig: {x}", {x: irr.map(i=>String(i.name||i.id).replace(/[<>&]/g,"")).join(", ")});
    el.append(p);
  }
}
function renderSelects(){
  $("#kitem").innerHTML=ITEMS.slice().sort(byName).map(i=>`<option value="${i.id}">${i.name}</option>`).join("");
  if(sel){$("#kitem").value=sel}
}
function renderDetail(){
  const d=$("#detail");if(!sel){d.innerHTML='<p class="meta">'+T("Wähle einen Eintrag aus der Liste.")+"</p>";return}
  const it=ITEMS.find(i=>i.id===sel);if(!it){sel=null;d.innerHTML='<p class="meta">'+T("Wähle einen Eintrag aus der Liste.")+"</p>";return}
  const ks=kaeufeFor(sel),ae=ROOT().activeElement,zf=ae&&ae.getAttribute&&d.contains(ae)?ae.getAttribute("data-zt"):null;
  d.innerHTML=`<div class="row2" style="justify-content:space-between;align-items:start">
      <div><h2></h2><p class="meta"></p></div>
      <span class="stat"><span class="dot ${it.status}"></span></span>
    </div>
    <div class="zchips" id="dzeit" role="group" aria-label="${BL.ui.esc(T("sp3.zeit.gruppe"))}"></div>
    <p class="msg warn ferr" id="dzeitErr" role="alert" hidden></p>
    <p class="meta wt-det" id="dwt" hidden></p>
    <div class="dacts"><button class="btn sm ghost" type="button" data-pact="edit">${T("Bearbeiten")}</button><button class="btn sm ghost" type="button" data-pact="kauf">${T("Kauf erfassen")}</button></div>
    <div id="dzutaten"></div>
    <p class="meta" id="dnotiz"></p>
    ${ks.length?`<div class="tbl"><table><thead><tr><th>${T("Datum")}</th><th>${T("Shop")}</th><th>${T("Marke/Produkt")}</th><th>${T("Preis")}</th><th>${T("Packung")}</th><th>${T("Notiz")}</th><th></th></tr></thead><tbody></tbody></table></div>`:'<p class="meta">'+T("Keine Bestellungen erfasst.")+"</p>"}`;
  d.querySelector("h2").textContent=it.name+(it.kategorie==="Medikament"?" (Rx)":"");
  if(isKombi(it)){const t=document.createElement("span");t.className="kombi";t.textContent=T("intake.kombi");t.className="kombi k-h";d.querySelector("h2").append(t)}
  d.querySelector(".meta").textContent=[it.dosierung,it.form,it.zweck,it.seit?(T("seit {seit}", {seit: it.seit})):"",produktOf(it)].filter(Boolean).join(" · ");
  d.querySelector('[data-pact="edit"]').onclick=()=>openItemSheet(sel);
  d.querySelector('[data-pact="kauf"]').onclick=()=>{openFold("kdet");$("#kitem").value=sel;$("#kdatum").focus()};
  d.querySelector(".stat").innerHTML=`<span class="dot ${it.status}"></span><span class="stat-t"></span>`;
  d.querySelector(".stat-t").textContent=STATUS_LABEL[it.status]||it.status;
  {const have=zeitenOf(it),E=BL.ui.esc;   /* Einnahmezeit als Chips: ein Tipp speichert, „Rückgängig“ stellt her */
    d.querySelector("#dzeit").innerHTML=ZEITEN.concat(extraZeiten([it])).map(z=>'<button type="button" class="chip" data-zt="'+E(z)+'" aria-pressed="'+have.includes(z)+'">'+E(zeitLbl(z))+"</button>").join("");
    if(zf!==null){const nb=[...d.querySelectorAll("#dzeit [data-zt]")].find(x=>x.getAttribute("data-zt")===zf);if(nb)try{nb.focus({preventScroll:true})}catch(x){}}}
  {const w=wtLang(it),dw=d.querySelector("#dwt");
    if(w){let nx="";try{nx=BL.intake.naechsteText(it,ymd(),LOGS)}catch(e){}
      dw.textContent=[w,nx,zeitenOf(it).length?"":T("intake.wt.ohneZeit")].filter(Boolean).join("\n");dw.hidden=false}
    else dw.hidden=true}
  const zut=(it.zutaten||"").trim();
  d.querySelector("#dzutaten").innerHTML=zut?('<table class="zut"><thead><tr><th>'+T("Zutat")+"</th><th>"+T("Menge")+"</th></tr></thead><tbody>"+zut.split("\n").filter(Boolean).map(line=>{const i=line.lastIndexOf(",");const name=i>-1?line.slice(0,i):line;const menge=i>-1?line.slice(i+1):"";
      return `<tr><td>${name.trim()}</td><td>${menge.trim()}</td></tr>`}).join("")+"</tbody></table>"):"";
  d.querySelector("#dnotiz").textContent=it.notizen||"";
  if(ks.length){
    const tb=d.querySelector("tbody");
    ks.forEach(k=>{const tr=document.createElement("tr");
      tr.innerHTML=`<td></td><td></td><td></td><td></td><td></td><td></td><td><button class="x" aria-label="${T("Löschen")}">${X_ICO}</button></td>`;
      const c=tr.children;
      c[0].textContent=fdate(k.datum);c[1].textContent=k.shop||"";
      c[2].textContent=[k.marke,k.produkt].filter(Boolean).join(" – ");
      c[3].textContent=k.preis!=null&&k.preis!==""?(String(k.preis).replace(".",",")+" €"):"";
      c[4].textContent=k.pack||"";c[5].textContent=k.notiz||"";
      c[6].firstChild.onclick=async()=>{if(!db)return;if(!confirm(T("Kauf vom {datum} löschen?", {datum: fdate(k.datum)})))return;
        try{await db.collection("kaeufe").doc(k.id).delete()}catch(e){showStatus(T("Löschen fehlgeschlagen."))}};
      tb.append(tr);
    });
  }
}
/* ---------- Editor: Einnahmetage (täglich oder feste Wochentage) ---------- */
let WT={modus:"taeglich",tage:[]};
function wtOrder(){const st=(()=>{try{return BL.i18n.weekStart()}catch(e){return 1}})();return[1,2,3,4,5,6,7].sort((a,b)=>((a-st+7)%7)-((b-st+7)%7))}
function wtName(n,style){try{return BL.i18n.isoDayName(n,style).replace(/\.$/,"")}catch(e){return String(n)}}
function wtHatZeit(){return[...document.querySelectorAll("#fzeit-group input")].some(cb=>cb.checked)}
function renderWt(){
  const box=document.getElementById("fwt");if(!box)return;
  const hadFocus=box.contains(ROOT().activeElement)?ROOT().activeElement.getAttribute("data-fk"):null;
  const bt=WT.modus==="tage";
  box.innerHTML='<span class="wt-l" id="fwtL">'+BL.ui.esc(T("intake.wt.titel"))+'</span>'+
    '<div class="wt-modus" role="group" aria-labelledby="fwtL">'+
      '<button class="chip" type="button" data-wtm="taeglich" data-fk="wm:t" aria-pressed="'+(!bt)+'">'+BL.ui.esc(T("intake.wt.taeglich"))+'</button>'+
      '<button class="chip" type="button" data-wtm="tage" data-fk="wm:w" aria-pressed="'+bt+'">'+BL.ui.esc(T("intake.wt.bestimmte"))+'</button></div>'+
    (bt?'<div class="wt-tage" role="group" aria-label="'+BL.ui.esc(T("intake.wt.tage"))+'">'+wtOrder().map(n=>'<button class="chip wt-d" type="button" data-wtd="'+n+'" data-fk="wd:'+n+'" aria-pressed="'+(WT.tage.indexOf(n)>=0)+'" aria-label="'+BL.ui.esc(wtName(n,"long"))+'">'+BL.ui.esc(wtName(n,"short"))+'</button>').join("")+'</div>':"")+
    (bt&&!wtHatZeit()?'<p class="msg warn wt-hint" id="fwtH" role="status">'+BL.ui.esc(T("intake.wt.ohneZeit"))+'</p>':"");
  if(hadFocus){const el=box.querySelector('[data-fk="'+hadFocus+'"]');if(el)try{el.focus({preventScroll:true})}catch(e){}}
}
function setWt(list){const w=(()=>{try{return BL.intake.wochentageOf({wochentage:list})}catch(e){return[]}})();WT={modus:w.length?"tage":"taeglich",tage:w};renderWt()}
document.getElementById("fwt").addEventListener("click",e=>{
  const m=e.target.closest&&e.target.closest("[data-wtm]");
  if(m){WT.modus=m.getAttribute("data-wtm");
    if(WT.modus==="tage"&&!WT.tage.length)WT.tage=[(new Date().getDay()||7)];   /* wie im Routine-Editor: der heutige Tag ist vorgewählt */
    renderWt();return}
  const d=e.target.closest&&e.target.closest("[data-wtd]");
  if(d){const n=+d.getAttribute("data-wtd"),i=WT.tage.indexOf(n);if(i>=0)WT.tage.splice(i,1);else WT.tage.push(n);d.setAttribute("aria-pressed",i<0?"true":"false")}
});
renderWt();
document.getElementById("fzeit-group").addEventListener("change",()=>{const box=document.getElementById("fwt");if(box&&WT.modus==="tage"){const h=box.querySelector("#fwtH"),need=!wtHatZeit();if(need&&!h)renderWt();else if(!need&&h)h.remove()}});
function fillFormFrom(it){
  $("#fname").value=it.name||"";$("#fkat").value=it.kategorie||"Supplement";$("#fstatus").value=it.status||"aktiv";
  $("#fdos").value=it.dosierung||"";$("#fform").value=it.form||"";$("#fseit").value=it.seit||"";
  $("#fzweck").value=it.zweck||"";$("#fnotiz").value=it.notizen||"";$("#fzutaten").value=it.zutaten||"";
  const zSet=new Set(zeitenOf(it));
  ZEITEN.forEach(z=>{const cb=document.getElementById("fz_"+z.replace(/\s+/g,"_"));if(cb)cb.checked=zSet.has(z)});
  syncExtraChips(extraZeiten([it]));
  setWt(it.wochentage);
}
/* Weitere Einnahmezeiten des Eintrags (nicht Standard) als zusätzliche, angehakte Chips: Speichern erhält sie, solange sie angehakt bleiben */
function syncExtraChips(list){
  const g=document.getElementById("fzeit-group");
  g.querySelectorAll("label.fz-extra").forEach(l=>l.remove());
  list.forEach(z=>{
    const l=document.createElement("label");l.className="fz-extra";
    const cb=document.createElement("input");cb.type="checkbox";cb.value=z;cb.checked=true;
    l.append(cb,document.createTextNode(z));g.append(l);
  });
}
/* Blatt „Eintrag anlegen/bearbeiten“ (PB-3): Fehler stehen beim Feld im Blatt, nach „Speichern“ schließt es mit „Gespeichert · Rückgängig“ */
let editId=null,editSheet=null;
const clean=it=>{const b=Object.assign({},it);delete b.id;return b};
function fErr(id,text,focusEl){
  ["fnameErr","fmsg"].forEach(i=>{const e=document.getElementById(i);if(e&&i!==id){e.hidden=true;e.textContent=""}});
  const e=document.getElementById(id);if(e){e.textContent=text||"";e.hidden=!text}
  $("#fname").setAttribute("aria-invalid",id==="fnameErr"&&text?"true":"false");
  if(text&&focusEl){try{focusEl.focus({preventScroll:false})}catch(x){}}
}
function openItemSheet(id){
  if(editSheet&&!editSheet.closed)return;
  const it=id?ITEMS.find(i=>i.id===id):null;
  editId=it?it.id:null;
  if(it)fillFormFrom(it);
  else{$("#f").reset();syncExtraChips([]);setWt([]);$("#fkat").value="Supplement";$("#fstatus").value="aktiv"}
  fErr("fnameErr","");fErr("fmsg","");
  try{
    editSheet=BL.ui.sheet(ROOT(),{title:it?(it.name||T("sp3.blatt.bearbeiten")):T("sp3.blatt.neu"),node:$("#fhost"),onClose:()=>{editSheet=null}});
  }catch(e){showStatus(T("Speichern fehlgeschlagen ({code}).", {code: T("Fehler")}))}
}
$("#f").onsubmit=async e=>{
  e.preventDefault();if(!db){fErr("fmsg",T("Speicher nicht verfügbar."));return}
  const name=$("#fname").value.trim();if(!name){fErr("fnameErr",T("Name fehlt."),$("#fname"));return}
  let id=editId;
  if(!id){id=(it=>it.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"").replace(/[^a-z0-9]+/g,"_").slice(0,48))(name)+"_"+Math.random().toString(36).slice(2,6)}
  /* Standardzeiten wie bisher, danach die weiteren Zeiten, die angehakt bleiben (nie stillschweigend verwerfen) */
  const einnahmezeit=ZEITEN.filter(z=>document.getElementById("fz_"+z.replace(/\s+/g,"_")).checked)
    .concat([...document.querySelectorAll("#fzeit-group label.fz-extra input")].filter(cb=>cb.checked).map(cb=>cb.value));
  if(WT.modus==="tage"&&!WT.tage.length){fErr("fmsg",T("intake.wt.leer"));return}
  if(WT.modus==="tage"&&!einnahmezeit.length){fErr("fmsg",T("intake.wt.ohneZeit"));renderWt();try{document.querySelector("#fzeit-group input").focus()}catch(x){}return}
  try{
    // bestehenden Eintrag mergen: Felder, die nicht im Formular stehen (z. B. von Claude gepflegte), bleiben erhalten
    const prevDoc=ITEMS.find(i=>i.id===id),prev=prevDoc||{};
    const body=Object.assign({}, prev, {
      name, kategorie:$("#fkat").value, status:$("#fstatus").value, dosierung:$("#fdos").value.trim(),
      form:$("#fform").value.trim(), seit:$("#fseit").value.trim(), zweck:$("#fzweck").value.trim(), notizen:$("#fnotiz").value.trim(),
      zutaten:$("#fzutaten").value.trim(), einnahmezeit
    });
    delete body.id;
    /* feste Wochentage: nur setzen, wenn gewählt; täglich = Feld fehlt (Einträge ohne Feld bleiben unverändert) */
    if(WT.modus==="tage")body.wochentage=WT.tage.slice().sort((a,b)=>a-b);else delete body.wochentage;
    const before=prevDoc?clean(prevDoc):null;
    await db.collection("items").doc(id).set(body);
    try{BL.emit("sp:items",{id:id})}catch(x){}   /* Einnahme-Erinnerungen richten sich nach den fälligen Tagen (core/75-notify.js) */
    sel=id;showStatus("");
    if(editSheet)editSheet.close();
    savedToast(id,before);
  }catch(err){fErr("fmsg",T("Speichern fehlgeschlagen ({code}).", {code: err.code||T("Fehler")}))}
};
/* „Gespeichert · Rückgängig“: stellt den Stand davor her (neuer Eintrag: wieder entfernen) */
function savedToast(id,before){
  try{BL.ui.toast(T("sp3.gespeichert"),{kind:"ok",action:{label:T("intake.rueckgaengig"),onTap:async()=>{
    if(!db)return;
    try{
      if(before)await db.collection("items").doc(id).set(before);else{await db.collection("items").doc(id).delete();if(sel===id)sel=null}
      try{BL.emit("sp:items",{id:id})}catch(x){}
    }catch(err){showStatus(T("Speichern fehlgeschlagen ({code}).", {code: err.code||T("Fehler")}))}
  }}})}catch(x){}
}
/* Einnahmezeit per Chip in der Detailansicht (PB-3 b): ein Tipp speichert */
ROOT().addEventListener("click",async e=>{
  const c=e.target.closest&&e.target.closest("#dzeit [data-zt]");if(!c||!ROOT().contains(c)||!db||!sel)return;
  const it=ITEMS.find(i=>i.id===sel);if(!it)return;
  const z=c.getAttribute("data-zt"),have=zeitenOf(it),on=have.includes(z);
  const next=ZEITEN.concat(extraZeiten([it])).filter(x=>x===z?!on:have.includes(x)),err=$("#dzeitErr");
  /* weitere Zeiten, die der Eintrag hat, bleiben in ihrer Reihenfolge erhalten */
  if(!next.length&&BL.intake.wochentageOf(it).length){err.textContent=T("intake.wt.ohneZeit");err.hidden=false;return}
  err.hidden=true;
  const before=clean(it),body=Object.assign({},before,{einnahmezeit:next});
  try{await db.collection("items").doc(it.id).set(body);try{BL.emit("sp:items",{id:it.id})}catch(x){}savedToast(it.id,before)}
  catch(x){err.textContent=T("Speichern fehlgeschlagen ({code}).", {code:x.code||T("Fehler")});err.hidden=false}
});
$("#kf").onsubmit=async e=>{
  e.preventDefault();if(!db){showStatus(T("Speicher nicht verfügbar."));return}
  const item=$("#kitem").value;if(!item){showStatus(T("Bitte Eintrag wählen."));return}
  const preisRaw=$("#kpreis").value.trim();const preis=preisRaw?parseFloat(preisRaw.replace(",",".")):null;
  try{
    await db.collection("kaeufe").add({
      item, datum:$("#kdatum").value, shop:$("#kshop").value.trim(), marke:$("#kmarke").value.trim(),
      produkt:$("#kprodukt").value.trim(), preis, pack:$("#kpack").value.trim(), notiz:$("#knotiz").value.trim()
    });
    sel=item;$("#kf").reset();showStatus("");
  }catch(err){showStatus(T("Speichern fehlgeschlagen ({code}).", {code: err.code||T("Fehler")}))}
};
$("#csv").onclick=async()=>{
  const rows=[["Name","Kategorie","Status","Einnahmezeit","Dosierung","Form","Seit","Zweck","Notizen","LetzterKauf","LetzterShop","LetzterPreis","Wochentage"]];
  const WT_CSV=["Mo","Di","Mi","Do","Fr","Sa","So"];   /* Datenformat: deutsche Kürzel, leer = täglich */
  ITEMS.slice().sort(byName).forEach(it=>{
    const lk=lastKauf(it.id);
    rows.push([it.name,it.kategorie,STATUS_CSV[it.status]||it.status,zeitenOf(it).join("/"),it.dosierung||"",it.form||"",it.seit||"",it.zweck||"",it.notizen||"",
      lk?fdate(lk.datum):"",lk?(lk.shop||""):"",lk&&lk.preis!=null?String(lk.preis).replace(".",","):"",BL.intake.wochentageOf(it).map(n=>WT_CSV[n-1]).join("/")]);
  });
  const csv=rows.map(r=>r.map(c=>`"${String(c).replace(/"/g,'""')}"`).join(";")).join("\n");
  try{
    const r=await BL.files.saveText({filename:"supplements_medikamente.csv",data:"\ufeff"+csv,mime:"text/csv"});
    if(r&&r.ok)showStatus("");
  }catch(e){showStatus(T("Export fehlgeschlagen: {e}", {e: (e&&e.message)||T("unbekannter Fehler")}))}
};
$("#kdatum").value=new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);
/* Formulare sind aufklappbar (Verwalten); ein Tipp auf „+“ oder „Bearbeiten“ klappt sie auf und springt hin */
function openFold(id){const d=$("#"+id);if(!d)return;d.open=true;try{d.scrollIntoView({block:"start",behavior:"smooth"})}catch(e){}}
function newItem(){goPanel("verwalten");openItemSheet(null)}
function newKauf(){goPanel("verwalten");if(sel)$("#kitem").value=sel;openFold("kdet");setTimeout(()=>$("#kdatum").focus({preventScroll:true}),50)}
function openPlus(){
  const r=ROOT();if(!r)return;
  BL.ui.menuSheet(r,{title:T("Hinzufügen"),slot:"supplements:plus",ctx:{root:r},items:[
    {label:T("Supplement oder Medikament anlegen"),icon:"supplements",onTap:newItem},
    {label:T("Kauf erfassen"),icon:"plus",onTap:newKauf}]});
}
try{BL.ui.setAction(ROOT(),{icon:"plus",label:T("Hinzufügen"),onTap:openPlus})}catch(e){console.warn("sp: App-Bar",e)}
/* Zeile in „Aktuell“ öffnet den Eintrag unter „Verwalten“; Leerzustände führen zum nächsten Schritt */
ROOT().addEventListener("click",e=>{
  const row=e.target.closest&&e.target.closest("[data-sel]");
  if(row&&ROOT().contains(row)){sel=row.getAttribute("data-sel");goPanel("verwalten");renderList();renderDetail();try{$("#detail").scrollIntoView({block:"start"})}catch(x){}return}
  const go=e.target.closest&&e.target.closest("[data-pgo]");
  if(go){const t=go.getAttribute("data-pgo");if(t==="neu")newItem();else goPanel(t)}
});
/* Erweiterungspunkte (supplements:heute, supplements:injektionen): weitere Blöcke anderer Agenten. Der Schalter „Automatisch eintragen“ liegt in einer Faltzeile, die nur sichtbar ist, wenn der Punkt etwas zeichnet. */
function renderExt(){
  Array.from(ROOT().querySelectorAll("[data-ext-host]")).forEach(h=>{
    BL.ui.ext.render(h.getAttribute("data-ext-host"),h,{root:ROOT()}).then(()=>{extFold()}).catch(()=>{});
  });
}
function extFold(){
  const h=$("#extHeute"),f=$("#heuteAutoFold");if(!h||!f)return;
  f.hidden=h.children.length===0;
  const k=$("#heuteAutoK");if(k)k.textContent=T(autoAn()?"sp2.an":"sp2.aus");
}
try{renderExt();["supplements:heute","supplements:injektionen"].forEach(sl=>BL.ui.ext.on(sl,renderExt))}catch(e){console.warn("sp: Erweiterungen",e)}

/* ---------- Köpfe der Reiter: Antwort-Satz und Unterzeile (BL.supps, core/69-supps.js) ---------- */
const esc=x=>BL.ui.esc(x);
const ymd=(d=new Date())=>d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
let READY=false,READYINJ=false,LOGS=[],INJ=[],ICFG=null,STARTS=[],injLimit=20,heuteHtml="",adhHtml="",gridHtml="",trainingOpen=false,MARKS=[],ST={};
const isAuto=z=>{try{return !!(BL.autofill&&BL.autofill.isSpAuto(z))}catch(e){return false}};
const autoSlugs=()=>{try{return BL.autofill&&BL.autofill.spAutoSlugs?BL.autofill.spAutoSlugs(ITEMS):[]}catch(e){return[]}};
const cssq=x=>{try{return CSS.escape(x)}catch(e){return String(x).replace(/["\\]/g,"\\$&")}};
const num0=x=>BL.i18n.num(x,{d:0});
const FILTER_DE={aktiv:"Nur aktiv",alle:"Alle",unregelmaessig:"Unregelmäßig",pausiert:"Pausiert",Medikament:"Nur Medikamente",gestrichen:"Gestrichen"};
const filterLabel=()=>filter.startsWith("zeit:")?zeitLbl(filter.slice(5)):T(FILTER_DE[filter]||filter);
/* Satz und Unterzeile in Text: Schlüssel und Parameter kommen aus BL.supps, die Zahlen sind eingesetzt */
function satzText(s){
  /* „Zuletzt vor 2 Std..“: endet die eingesetzte Zeitangabe schon mit einem Punkt (inj.ago.h „vor {n} Std.“), steht nur einer */
  const say=(s.ago?T(s.key,{ago:T(s.ago.key,s.ago.p)}):T(s.key,s.p||{})).replace(/\.\.$/,".");
  let sub="";
  if(s.unter){sub=s.unter.raw!=null?s.unter.raw:T(s.unter.key,s.unter.p||{});if(s.unter.anhang)sub+=", "+T(s.unter.anhang)}
  return {say:say,sub:sub};
}
function setKopf(sayId,subId,s){
  const t=satzText(s),a=document.getElementById(sayId),b=subId&&document.getElementById(subId);
  if(a&&a.textContent!==t.say)a.textContent=t.say;
  if(b){if(b.textContent!==t.sub)b.textContent=t.sub;b.hidden=!t.sub}
}
const aktivN=()=>ITEMS.filter(i=>i.status==="aktiv").length;
function actBtn(id,s){return s.aktion==="anlegen"?'<button class="bl2-btn big" type="button" data-pgo="neu"><span>'+esc(T("Eintrag anlegen"))+"</span></button>":""}
function renderKoepfe(){
  const S=BL.supps;if(!S||!READY)return;
  setKopf("aktuellSay","sub",S.satzAktuell({aktive:aktivN(),eintraege:ITEMS.length,kaeufe:KAEUFE.length}));
  const sa=S.satzAktuell({aktive:aktivN(),eintraege:ITEMS.length,kaeufe:KAEUFE.length}),aa=$("#aktuellAktion");if(aa){const h=actBtn("a",sa);if(aa.innerHTML!==h)aa.innerHTML=h}
  const treffer=ITEMS.filter(passesFilter).length;
  setKopf("verwaltenSay","verwaltenSub",S.satzVerwalten({eintraege:ITEMS.length,filter:filterLabel(),treffer:treffer}));
  const va=$("#verwaltenAktion");if(va&&!va.firstChild)va.innerHTML='<button class="bl2-btn big" type="button" data-pgo="neu"><span>'+esc(T("Eintrag anlegen"))+"</span></button>";
}

/* ---------- Heute: Pakete, Tagesuhr, Hauptaktion ---------- */
const UHR=140;   /* kleine Tagesuhr unter den Paketen (PB-7): die Pakete beginnen im ersten Bild */
function nowMin(){const d=new Date();return d.getHours()*60+d.getMinutes()}
function uhrZ(){let c=null;try{c=BL.config.get()}catch(e){}return BL.supps.uhrZeiten(c,STARTS)}
/* Alle Pakete mit Einträgen (Anzeige) samt Zustand; „zaehlt“ wie auf Heute (core/77-ext-log.js recompute): bedingte Trainingspakete ohne Eintrag zählen nicht */
function paketListe(){
  const I=BL.intake,today=ymd(),logMap={},aus=autoSlugs(),Z=uhrZ(),HZ=BL.heute;
  const trainingTag=trainingOpen||LOGS.some(l=>l.datum===today&&l.quelle==="training");
  LOGS.filter(l=>l.datum===today&&l.zeit).forEach(l=>{logMap[I.zeitSlug(l.zeit)]=l});
  const out=[];
  I.zeiten(ITEMS,LOGS).forEach(z=>{
    const pk=I.pkgItems(ITEMS,z);if(!pk.length)return;
    const lg=logMap[I.zeitSlug(z)],virt=!lg&&aus.indexOf(I.zeitSlug(z))>=0,map=(lg&&lg.items)||{};
    const got=virt?pk.length:pk.filter(i=>map[i.id]===true).length,bedingt=!lg&&I.trainingKind(z)!==null;
    out.push({zeit:z,label:I.zeitLabel(z),gesamt:pk.length,genommen:got,angenommen:virt,hatLog:!!lg,bedingt:bedingt,zaehlt:!bedingt||!!lg||virt||trainingTag,pk:pk,map:map,minute:HZ.paketZeit(z,Z)});
  });
  return {liste:out,Z:Z};
}
const hhmm=m=>BL.dialMath.hhmm(m);
function paketHtml(p,nextZ){
  const virt=p.angenommen,all=p.genommen===p.gesamt,isNext=p.zeit===nextZ;
  const open=ST[p.zeit]!==undefined?ST[p.zeit]:isNext;
  const kurz=virt?esc(T("auto.sp.angenommen")):!p.zaehlt?esc(T("sp3.paket.nurTraining")):p.genommen+"/"+p.gesamt+(all?'<span class="sr-only"> '+esc(T("intake.fertig"))+"</span>":"");
  const rows=p.pk.map(it=>{
    const sub=[wtKurz(it),produktOf(it),it.dosierung].filter(Boolean).join(" · ");
    return '<li><label class="pk-lab"><input type="checkbox" class="pk-cb" data-z="'+esc(p.zeit)+'" data-it="'+esc(it.id)+'"'+(virt||p.map[it.id]===true?" checked":"")+'><span class="pk-t"><b>'+esc(it.name||it.id)+(it.kategorie==="Medikament"?" (Rx)":"")+(isKombi(it)?' <span class="kombi">'+esc(T("intake.kombi"))+"</span>":"")+"</b>"+(sub?"<small>"+esc(sub)+"</small>":"")+"</span></label></li>";
  }).join("");
  const note=p.bedingt?'<p class="small pk-hint">'+esc(T("sp2.paket.bedingt"))+"</p>":"";
  return '<details class="paket'+(isNext?" is-next":"")+(p.zaehlt?"":" is-bed")+'" data-zeit="'+esc(p.zeit)+'" data-exp="'+(open?1:0)+'"'+(open?" open":"")+'><summary data-fk="s:'+esc(p.zeit)+'"><time>'+esc(hhmm(p.minute))+"</time><b>"+esc(p.label)+'</b><span class="pk-k'+(virt?" auto":"")+'">'+kurz+'</span><i class="bl2-chev" aria-hidden="true"></i></summary><div class="pk-b"><ul class="pk-list">'+rows+"</ul>"+(virt?'<p class="small pk-hint">'+esc(T("auto.sp.heute.hinweis"))+"</p>":"")+note+(isNext||(all&&!virt)?"":'<button class="bl2-btn side wide" type="button" data-alles="'+esc(p.zeit)+'">'+esc(T("intake.alles"))+"</button>")+"</div></details>";
}
function dueText(d){return d.ueberfaellig?T("inj.due.over",{n:Math.abs(d.in_tagen),datum:BL.i18n.date(d.datum,"dm")}):d.in_tagen===0?T("inj.due.today"):T("inj.due.in",{n:d.in_tagen,datum:BL.i18n.date(d.datum,"dm")})}
function injZeilen(){
  if(!BL.injections||!INJ.length)return"";
  const J=BL.injections,cfg=ICFG||J.normCfg(null);
  return J.calcDue(INJ,cfg,ymd()).map(d=>{
    const txt=dueText(d);
    return d.ueberfaellig?'<button class="bl2-hint is-dv inj-z" type="button" data-pgo="injektionen" data-fk="i:'+esc(d.praeparat)+'"><span><b>'+esc(d.praeparat)+"</b><small>"+esc(txt)+'</small></span><i class="bl2-chev" aria-hidden="true"></i></button>'
      :'<button class="inj-z" type="button" data-pgo="injektionen" data-fk="i:'+esc(d.praeparat)+'"><span><b>'+esc(d.praeparat)+"</b><small>"+esc(txt)+'</small></span><i class="bl2-chev" aria-hidden="true"></i></button>';
  }).join("");
}
/* Fokus beim Neuzeichnen behalten: Tastatur- und Screenreader-Nutzer bleiben auf dem soeben bedienten Feld */
function keyOf(el){
  if(!el)return null;
  if(el.getAttribute("data-it"))return '.pk-cb[data-z="'+cssq(el.getAttribute("data-z"))+'"][data-it="'+cssq(el.getAttribute("data-it"))+'"]';
  if(el.getAttribute("data-alles"))return '[data-alles="'+cssq(el.getAttribute("data-alles"))+'"]';
  if(el.getAttribute("data-fk"))return '[data-fk="'+cssq(el.getAttribute("data-fk"))+'"]';
  return null;
}
function setHtmlKeepFocus(host,html){
  const ae=ROOT().activeElement,inside=ae&&host.contains(ae)?ae:null,key=keyOf(inside);
  host.innerHTML=html;
  if(key){const el=host.querySelector(key);if(el)try{el.focus({preventScroll:true})}catch(e){}}
}
/* Sperre der Hauptaktion (B-1): nach einem Auslösen nimmt sie 1,5 s keinen weiteren Tipp an (Maß wie nextLock auf Heute); sie überlebt jedes Neuzeichnen */
let aktLock=0,aktTimer=null;
const pnow=()=>{try{return performance.now()}catch(e){return Date.now()}};
const aktGesperrt=()=>aktLock>0&&pnow()<aktLock;
function aktSperren(){
  aktLock=pnow()+1500;
  clearTimeout(aktTimer);
  aktTimer=setTimeout(()=>{aktTimer=null;try{renderHeute()}catch(e){}},1520);
}
function renderHeute(){
  const host=$("#heutePakete");if(!host||!BL.intake||!BL.supps)return;
  if(!READY)return;
  const S=BL.supps,pl=paketListe(),all=pl.liste,Z=pl.Z,sicht=all.filter(p=>p.zaehlt);
  const sz=S.satzHeute({aktive:aktivN(),pakete:sicht,Z:Z}),nx=sz.naechstes;
  const ae=ROOT().activeElement,hadAkt=!!(ae&&$("#heuteAktion")&&$("#heuteAktion").contains(ae));
  setKopf("heuteSay","heuteSub",sz);
  /* Tagesuhr klein: eine Marke je sichtbarem Paket (gebündelt wie auf Heute), Mitte „erledigt/gesamt“ */
  const ub=$("#heuteUhr");
  MARKS=sicht.length?S.marken(sicht,Z,UHR):[];
  let uh="";
  if(sicht.length){
    const st=S.stand(sicht,Z);
    uh=BL.ui.dialHtml({groesse:UHR,jetzt:nowMin(),marken:MARKS.map(m=>({zeit:m.zeit,n:m.n,zustand:m.zustand,name:m.n>1?T("heute2.marke.n",{n:m.n})+": "+m.pakete.map(p=>p.label).join(", "):T("heute2.paket",{zeit:m.pakete[0].label})})),
      mitte:{zahl:(st.genommen+st.angenommen)+"/"+st.gesamt,unter:T("sp2.uhr.pakete")}});
  }
  if(ub.__h!==uh){ub.__h=uh;const f=ub.contains(ROOT().activeElement)?Array.prototype.indexOf.call(ub.querySelectorAll(".bl2-mark"),ROOT().activeElement):-1;ub.innerHTML=uh;if(f>=0){const b=ub.querySelectorAll(".bl2-mark")[f];if(b)b.focus({preventScroll:true})}}
  ub.hidden=!uh;
  /* Hauptaktion: nur wenn Pakete offen sind (gleicher Weg wie „Alles genommen“) oder noch kein Eintrag existiert */
  const ak=$("#heuteAktion");let ah="";
  if(sz.aktion==="nehmen"&&nx)ah='<button class="bl2-btn big" type="button" data-alles="'+esc(nx.zeit)+'"'+(aktGesperrt()?' aria-disabled="true"':"")+'><span>'+esc(T("sp2.he.nehmen",{k:Math.max(0,nx.gesamt-nx.genommen)}))+"</span><small>"+esc(nx.label)+"</small></button>";
  else if(sz.aktion==="anlegen")ah=actBtn("h",sz);
  if(ak.__h!==ah){ak.__h=ah;ak.innerHTML=ah}
  if(hadAkt){const b=ak.querySelector("button")||$("#heuteSay");if(b)try{b.focus({preventScroll:true})}catch(e){}}
  /* Pakete: das nächste offene offen, danach die Injektions-Zeilen, dann die übrigen als Faltzeilen */
  const nextZ=nx?nx.zeit:null,nextP=all.filter(p=>p.zeit===nextZ),rest=all.filter(p=>p.zeit!==nextZ);
  const html=nextP.map(p=>paketHtml(p,nextZ)).join("")+(sz.art==="keine"?"":injZeilen())+rest.map(p=>paketHtml(p,nextZ)).join("");
  if(html!==heuteHtml){heuteHtml=html;setHtmlKeepFocus(host,html)}
  renderAdh(all.length>0);renderGrid();extFold();
}
function renderAdh(has){
  const box=$("#heuteAdh");if(!box)return;
  const I=BL.intake;let html="";
  if(has&&I){
    const a7=I.calcAdherence(ITEMS,LOGS,7),a30=I.calcAdherence(ITEMS,LOGS,30);
    if(a7.prozent==null)html='<p class="small adh-leer">'+esc(T("intake.adh.leer"))+"</p>";
    else html='<p class="bl2-sm cmp-t">'+esc(T("sp2.cmp.titel"))+"</p>"+BL.ui.v2.cmp({name:T("sp2.cmp.name"),wert:a7.prozent,max:100,schnitt:a30.prozent,schnittText:num0(a30.prozent)+" %",text:num0(a7.prozent)+" %",zustand:"keine"});
  }
  if(html!==adhHtml){adhHtml=html;box.innerHTML=html}
}
function renderGrid(){
  const det=$("#heuteVerlauf"),box=$("#heuteGrid");if(!det||!box)return;
  const I=BL.intake,c=I.calcCells(ITEMS,LOGS,30,ymd(),{autoSlugs:autoSlugs()});
  const has=c.zeiten.length>0&&LOGS.length>0;
  det.hidden=!has;
  if(!has){gridHtml="";return}
  const a7=I.calcAdherence(ITEMS,LOGS,7),a30=I.calcAdherence(ITEMS,LOGS,30);
  const k=$("#heuteVerlaufK");if(k)k.textContent=a30.prozent==null?"":num0(a30.prozent)+" %";
  const cell=(a,lab)=>'<div class="adh-c"><b>'+(a.prozent==null?"–":esc(num0(a.prozent))+" %")+"</b><span>"+esc(lab)+"</span><small>"+esc(T("intake.adh.von",{n:a.genommen,m:a.geplant}))+"</small></div>";
  const zahlen='<div class="adh" role="group" aria-label="'+esc(T("intake.adh.title"))+'">'+cell(a7,T("intake.adh.7"))+cell(a30,T("intake.adh.30"))+(a30.auto>0?'<p class="small adh-auto">'+esc(T("auto.adh.auto",{n:a30.auto,m:a30.genommen}))+"</p>":"")+"</div>";
  const rows=c.zeiten.map(r=>{
    const voll=r.cells.filter(x=>x.state==="voll").length,erf=r.cells.filter(x=>x.state!=="leer"&&x.state!=="offen").length;
    return '<div class="gr"><span class="gl">'+esc(I.zeitLabel(r.zeit))+'</span><span class="gc" role="group" aria-label="'+esc(T("intake.grid.row",{zeit:I.zeitLabel(r.zeit),voll:voll,tage:erf}))+'">'+r.cells.map(x=>{const tx=esc(BL.i18n.date(x.datum,"dm")+": "+x.n+"/"+x.m);return '<button type="button" tabindex="-1" class="gx '+x.state+(x.auto||x.angenommen?" auto":"")+'" data-d="'+x.datum+'" title="'+tx+'" aria-label="'+tx+'"></button>'}).join("")+"</span></div>";
  }).join("");
  const html=zahlen+rows+'<p class="small gleg"><i class="gx voll"></i> '+esc(T("intake.grid.voll"))+' <i class="gx teil"></i> '+esc(T("intake.grid.teil"))+' <i class="gx nichts"></i> '+esc(T("intake.grid.nichts"))+(c.zeiten.some(r=>r.cells.some(x=>x.auto||x.angenommen))?' <i class="gx voll auto"></i> '+esc(T("auto.grid.auto")):"")+'</p><div class="acts"><button class="bl2-btn side" type="button" data-adh-info>'+esc(T("intake.adh.info"))+'</button><button class="bl2-btn side" type="button" data-af-day>'+esc(T("auto.sp.korrigieren"))+"</button></div>";
  if(html!==gridHtml){gridHtml=html;box.innerHTML=html}
}
async function setTaken(z,ids,val,vorbelegung){
  try{await BL.intake.log({datum:ymd(),zeit:z,items:ids,genommen:val,vorbelegung:!!vorbelegung,quelle:"app"})}
  catch(e){showStatus((e&&e.message)||T("intake.err.speichern"));heuteHtml="";renderHeute()}
}
async function allesGenommen(z){
  const I=BL.intake,today=ymd(),pk=I.pkgItems(ITEMS,z),l=LOGS.find(x=>x.datum===today&&x.zeit&&I.zeitSlug(x.zeit)===I.zeitSlug(z)),map=(l&&l.items)||{};
  const virt=!l&&isAuto(z),ids=pk.filter(i=>map[i.id]!==true).map(i=>i.id);if(!ids.length)return;
  ST[z]=true;   /* das bediente Paket bleibt offen, auch wenn es dabei fertig wird */
  await setTaken(z,ids,true);
  /* ein angenommenes Paket hat kein Dokument, auf das „Rückgängig“ zurückführen könnte: dann ohne Aktion */
  try{BL.ui.toast(T("intake.toast.alles",{zeit:BL.intake.zeitLabel(z)}),virt?{kind:"ok"}:{kind:"ok",action:{label:T("intake.rueckgaengig"),onTap:()=>setTaken(z,ids,false)}})}catch(e){}
}
const autoAn=()=>{try{return !!(BL.autofill&&BL.autofill.get().sp.an)}catch(e){return false}};
function infoAdh(){
  const html='<p>'+esc(T("intake.adh.erkl1"))+'</p><p>'+esc(T("intake.adh.erkl2"))+'</p><p class="small">'+esc(T("intake.adh.hinweis"))+"</p><p>"+esc(T("intake.adh.bedingt"))+"</p>"+(autoAn()?'<p>'+esc(T("auto.adh.erkl"))+"</p>":"");
  try{BL.ui.info(ROOT(),html,T("intake.adh.infoTitle"))}catch(e){}
}
ROOT().addEventListener("change",e=>{
  const cb=e.target.closest&&e.target.closest(".pk-cb");if(!cb||!ROOT().contains(cb))return;
  const z=cb.getAttribute("data-z"),today=ymd();
  ST[z]=true;   /* ein Paket, in dem abgehakt wurde, bleibt offen */
  setTaken(z,[cb.getAttribute("data-it")],cb.checked,!LOGS.some(l=>l.datum===today&&l.zeit&&BL.intake.zeitSlug(l.zeit)===BL.intake.zeitSlug(z))&&isAuto(z));
});
/* Faltzeilen der Pakete: was der Nutzer öffnet oder schließt, bleibt, bis der Bereich verlassen wird */
ROOT().addEventListener("toggle",e=>{
  const d=e.target;if(!d||!d.matches||!d.matches(".paket"))return;
  const exp=d.getAttribute("data-exp")==="1";
  if(d.open!==exp){ST[d.getAttribute("data-zeit")]=d.open;d.setAttribute("data-exp",d.open?"1":"0")}
},true);
function openPaket(z,focus){
  ST[z]=true;
  const d=ROOT().querySelector('.paket[data-zeit="'+cssq(z)+'"]');
  if(d){d.open=true;d.setAttribute("data-exp","1");const s=d.querySelector("summary");if(focus&&s)try{s.focus({preventScroll:true});s.scrollIntoView({block:"nearest"})}catch(x){}}
}
ROOT().addEventListener("click",e=>{
  const a=e.target.closest&&e.target.closest("[data-alles]");
  if(a&&ROOT().contains(a)){
    if(a.closest("#heuteAktion")){
      if(aktGesperrt()||a.getAttribute("aria-disabled")==="true"){e.preventDefault();return}   /* B-1: der zweite Tipp trägt nichts ein */
      const z=a.getAttribute("data-alles"),hadFocus=ROOT().activeElement===a;
      aktSperren();
      if(hadFocus){const s=ROOT().querySelector('.paket[data-zeit="'+cssq(z)+'"] summary');if(s)try{s.focus({preventScroll:true})}catch(x){}}   /* der Fokus bleibt nicht auf einer Aktion, die beim nächsten Auslösen etwas anderes schreibt */
      allesGenommen(z);return;
    }
    allesGenommen(a.getAttribute("data-alles"));return;
  }
  const mk=e.target.closest&&e.target.closest("#heuteUhr .bl2-mark");
  if(mk&&ROOT().contains(mk)){const m=MARKS[+mk.getAttribute("data-i")];if(m){m.pakete.forEach((p,i)=>openPaket(p.zeit,i===0))}return}   /* öffnet das Paket, schreibt nichts */
  if(e.target.closest&&e.target.closest("[data-adh-info]")){infoAdh();return}
  const gx=e.target.closest&&e.target.closest("[data-d]");if(gx&&ROOT().contains(gx)){try{BL.intake.openDaySheet(ROOT(),gx.getAttribute("data-d"))}catch(x){}return}
  if(e.target.closest&&e.target.closest("[data-af-day]")){try{BL.intake.openDaySheet(ROOT(),null)}catch(x){}return}
  const n=e.target.closest&&e.target.closest("[data-inj-neu]");if(n&&ROOT().contains(n)){openInjForm();return}
  const pr=e.target.closest&&e.target.closest("[data-prep]");if(pr&&ROOT().contains(pr)){try{BL.injections.openPrepSheet(ROOT(),pr.getAttribute("data-prep"))}catch(x){}return}
  const ij=e.target.closest&&e.target.closest("[data-inj]");if(ij&&ROOT().contains(ij)){openInjDetail(ij.getAttribute("data-inj"));return}
  if(e.target.closest&&e.target.closest("[data-inj-mehr]")){injLimit+=20;renderInj()}
});

/* ---------- Injektionen: Satz, Hauptaktion, Rotation und Fälligkeit, Präparate, Verlauf ---------- */
function openInjForm(){try{BL.injections.openForm(ROOT(),{praeparat:INJ[0]&&INJ[0].praeparat})}catch(e){showStatus(T("inj.err.laden"))}}
function injWhen(i){return BL.i18n.date(i.datum,"dm")+(i.zeit?", "+i.zeit:"")}
function hoursSince(i){return Math.max(0,(Date.now()-new Date(i.datum+"T"+(i.zeit||"12:00")).getTime())/36e5)}
function foldKeep(el,summary,body,hide){
  if(hide){el.hidden=true;el.__h="";return}
  const h=summary+body;
  if(h!==el.__h){el.__h=h;const o=el.open;el.innerHTML=h;el.open=o}
  el.hidden=false;
}
function renderInj(){
  const hero=$("#injHero");if(!hero||!BL.injections||!BL.supps)return;
  if(!READYINJ)return;
  const J=BL.injections,cfg=ICFG||J.normCfg(null),last=INJ[0];
  const sz=BL.supps.satzInj({letzte:last?{praeparat:last.praeparat,dosis:last.dosis_text,wann:injWhen(last),stelle:last.stelle,stunden:hoursSince(last)}:null});
  const t=satzText(sz),say=$("#injSay");if(say.textContent!==t.say)say.textContent=t.say;
  let h="";
  if(last)h+='<button class="inj-last" type="button" data-inj="'+esc(last.id)+'" data-fk="il"><span class="bl2-sm">'+esc(t.sub)+'</span><i class="bl2-chev" aria-hidden="true"></i></button>';
  else h+='<p class="bl2-sm">'+esc(t.sub)+"</p>";
  h+='<button class="bl2-btn big" type="button" data-inj-neu data-fk="in"><span>'+esc(T("inj.plus"))+"</span></button>";
  if(last){
    const ns=J.nextSite(cfg,last.praeparat,INJ);
    if(ns)h+='<p class="inj-next"><span class="bl2-sm">'+esc(T("inj.nextSite"))+"</span> <b>"+esc(ns)+"</b></p>";
    J.calcDue(INJ,cfg,ymd()).filter(d=>d.praeparat===last.praeparat).slice(0,1).forEach(d=>{
      h+=d.ueberfaellig?'<div class="bl2-hint is-dv" role="status"><span>'+esc(dueText(d))+"</span></div>":'<p class="inj-due">'+esc(dueText(d))+"</p>";
    });
  }
  if(h!==hero.__h){hero.__h=h;setHtmlKeepFocus(hero,h)}
  /* Präparate: aus der Konfiguration plus alle, die nur im Verlauf vorkommen */
  const names=cfg.praeparate.map(p=>p.name);
  INJ.forEach(i=>{if(!names.some(n=>n.toLowerCase()===i.praeparat.toLowerCase()))names.push(i.praeparat)});
  const fsum=(titel,k)=>'<summary data-fk="fs"><span>'+esc(titel)+'</span><span class="fk">'+esc(String(k))+'</span><i class="bl2-chev" aria-hidden="true"></i></summary>';
  if(names.length){
    const rows=names.map(nm=>{
      const p=cfg.praeparate.find(x=>x.name.toLowerCase()===nm.toLowerCase());
      const sub=[p&&p.dosis_standard_text,p&&p.intervall_tage?T("inj.prep.alle",{n:p.intervall_tage}):"",p&&p.relevant_fuer_blut?T("inj.prep.blutTag"):""].filter(Boolean).join(" · ")||T("inj.prep.einrichten");
      return '<button class="row" type="button" data-prep="'+esc(nm)+'"><span class="row-t"><b>'+esc(nm)+"</b><small>"+esc(sub)+'</small></span><i class="bl2-chev" aria-hidden="true"></i></button>';
    }).join("");
    foldKeep($("#injPrep"),fsum(T("inj.prep.title"),names.length),'<div class="bl2-fold-b rows">'+rows+"</div>");
  }else foldKeep($("#injPrep"),"","",true);
  if(INJ.length){
    const rows=INJ.slice(0,injLimit).map(i=>'<button class="row" type="button" data-inj="'+esc(i.id)+'"><span class="row-t"><b>'+esc(i.praeparat)+(i.dosis_text?" · "+esc(i.dosis_text):"")+"</b><small>"+esc(injWhen(i)+(i.stelle?" · "+i.stelle:""))+'</small></span><i class="bl2-chev" aria-hidden="true"></i></button>').join("");
    foldKeep($("#injListe"),fsum(T("inj.list.title"),INJ.length),'<div class="bl2-fold-b rows">'+rows+(INJ.length>injLimit?'<button class="bl2-btn side" type="button" data-inj-mehr>'+esc(T("inj.list.mehr",{n:INJ.length-injLimit}))+"</button>":"")+"</div>");
  }else foldKeep($("#injListe"),"","",true);
  renderHeute();   /* die Zeilen mit Fälligkeit auf Heute hängen an INJ und ICFG */
}
function openInjDetail(id){
  const i=INJ.find(x=>x.id===id);if(!i)return;
  const kv=(k,v)=>v?'<div class="kv"><span>'+esc(k)+"</span><b>"+esc(v)+"</b></div>":"";
  const html=kv(T("inj.form.praeparat"),i.praeparat)+kv(T("inj.form.dosis"),i.dosis_text)+kv(T("inj.form.stelle"),i.stelle)+kv(T("inj.detail.wann"),BL.i18n.date(i.datum,"short")+(i.zeit?", "+i.zeit:""))+kv(T("inj.form.notiz"),i.notiz)+
    '<p class="small">'+esc(T("inj.detail.hinweis"))+'</p><button class="btn ghost wide" type="button" data-del>'+esc(T("inj.detail.loeschen"))+"</button>";
  BL.ui.sheet(ROOT(),{title:i.praeparat,html:html,bind:(body,hd)=>{
    const b=body.querySelector("[data-del]");let tm=0;
    b.addEventListener("click",async()=>{
      if(b.dataset.armed!=="1"){b.dataset.armed="1";b.textContent=T("inj.detail.wirklich");tm=setTimeout(()=>{b.dataset.armed="";b.textContent=T("inj.detail.loeschen")},4000);return}
      clearTimeout(tm);
      try{await BL.injections.remove(id);hd.close();BL.ui.toast(T("inj.detail.geloescht"),{kind:"ok"})}catch(e){b.textContent=T("inj.err.speichern")}
    });
  }});
}
/* Bettzeiten für die Uhr: gleiche Quelle und Auswahl wie die Uhr auf Heute (hc_schlaf, Nachtwahl der Geräte; nur lesen) */
function nightsFrom(rows){
  const out=[],valid=n=>n&&isFinite(n.start)&&isFinite(n.ende)&&n.ende>n.start;let pk={};
  try{pk=BL.healthMap&&BL.healthMap.pickSleep?BL.healthMap.pickSleep(rows):{}}catch(e){pk={}}
  Object.keys(pk).sort().forEach(d=>{const n=pk[d]&&pk[d].nacht;if(valid(n))out.push({datum:d,start:n.start})});
  if(out.length)return out;
  const by={};rows.forEach(r=>{if(r&&typeof r.datum==="string"&&valid(r)&&(!by[r.datum]||(r.schlaf||0)>(by[r.datum].schlaf||0)))by[r.datum]=r});
  return Object.keys(by).sort().map(d=>({datum:d,start:by[d].start}));
}
let startSeq=0;
async function loadStarts(){
  const seq=++startSeq;
  try{
    const raw=await BL.store("");if(!raw||seq!==startSeq)return;
    const snap=await raw.collection("hc_schlaf").orderBy("datum","desc").limit(80).get();
    if(seq!==startSeq)return;
    const rows=(snap&&snap.docs?snap.docs:[]).filter(d=>d.exists!==false).map(d=>d.data());
    const next=nightsFrom(rows).slice(-14).map(n=>n.start);
    if(JSON.stringify(next)!==JSON.stringify(STARTS)){STARTS=next;heuteHtml="";renderHeute()}
  }catch(e){}
}
BL.on("view",tok=>{if(tok==="supplements"){heuteHtml="";renderHeute();renderInj();loadStarts()}else ST={}});
BL.on("app:resume",()=>{heuteHtml="";renderHeute();renderInj();loadStarts()});
BL.on("tl:session",m=>{const o=!!(m&&m.open);if(o!==trainingOpen){trainingOpen=o;renderHeute()}});
BL.on("config",()=>{heuteHtml="";renderHeute()});
/* Auto-Füllen ein/aus oder Pakete geändert: die angenommenen Pakete neu zeichnen */
BL.on("autofill",()=>{heuteHtml="";adhHtml="";gridHtml="";renderHeute()});
/* „Jetzt“ wandert: jede Minute neu zeichnen (nur Uhr und Marken ändern sich) */
setInterval(()=>{try{renderHeute()}catch(e){}},60000);
/* Beschriftungen der Faltzeilen (Vorlagen-Texte stehen auf Deutsch im Quelltext, die Schlüssel liefern die Sprache) */
(()=>{const v=$("#heuteVerlaufT");if(v)v.textContent=T("intake.grid.title");
  const a=$("#heuteAutoT");if(a)a.textContent=T("auto.sp.title");
  const e=$("#exportT");if(e)e.textContent=T("sp2.ak.export")})();
renderFilters();renderList();renderSelects();renderPlan();renderHeute();renderInj();
(async()=>{
  db=await BL.store(PFX);
  if(!db){showStatus(T("Datenbank nicht verfügbar – Einträge können hier nicht geladen werden."));return}
  db.collection("items").onSnapshot(s=>{READY=true;ITEMS=s.docs.map(d=>({id:d.id,...d.data()}));refreshFilters();renderList();renderSelects();renderDetail();renderPlan();renderHeute()},e=>showStatus(T("Laden fehlgeschlagen ({code}).", {code: e.code})));
  db.collection("kaeufe").onSnapshot(s=>{KAEUFE=s.docs.map(d=>({id:d.id,...d.data()}));renderList();renderDetail();renderPlan();renderHeute()},()=>{});
  db.collection("log").onSnapshot(s=>{LOGS=s.docs.map(d=>({id:d.id,...d.data()}));renderHeute()},()=>{});
  /* Injektionen und deren Konfiguration liegen ohne Präfix (Collection injektionen, Dokument config/injektion) */
  const raw=await BL.store("");
  if(raw){
    raw.collection("injektionen").onSnapshot(s=>{READYINJ=true;INJ=s.docs.map(d=>({id:d.id,...d.data()})).filter(x=>x.datum&&x.praeparat).sort((a,b)=>(b.datum+(b.zeit||"")).localeCompare(a.datum+(a.zeit||""))||(b.t||0)-(a.t||0));renderInj()},()=>{});
    raw.doc("config/injektion").onSnapshot(s=>{ICFG=s.exists?BL.injections.normCfg(s.data()):null;renderInj()},()=>{});
  }
  if(!raw){READYINJ=true;renderInj()}
  loadStarts();
})();
