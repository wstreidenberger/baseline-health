(function(){
"use strict";
/* Übersetzung: Fehler dürfen die Ansicht nie blockieren */
var T=function(k,p){try{return BL.t(k,p);}catch(e){return k;}};
var $=function(id){return document.getElementById(id);};
var POSEN={"vorne":"Vorne","links":"Linke Seite","hinten":"Rücken","rechts":"Rechte Seite","vorne-angespannt":"Vorne angespannt","hinten-angespannt":"Rücken angespannt","gesicht":"Gesicht"};   /* deutsche Bezeichnungen: Schlüssel der Übersetzung und Text im KI-Auftrag */
var POSE_ORDER=Object.keys(POSEN);
var store=null, metas=null, busy=false, lastRefresh=0, cmpToken=0, lbId=null;

function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});}
function p2(n){return (n<10?"0":"")+n;}
function ymd(d){return d.getFullYear()+"-"+p2(d.getMonth()+1)+"-"+p2(d.getDate());}
function msg(t,kind){var m=$("msg");m.textContent=t||"";m.className="msg"+(kind?" "+kind:"");m.hidden=!t;}
function poseName(k){return POSEN[k]?T(POSEN[k]):k;}
function poseIdx(k){var i=POSE_ORDER.indexOf(k);return i<0?99:i;}
function loc(){try{return BL.i18n.locale()||"de-DE";}catch(e){return "de-DE";}}
function fmtDate(d){var x=new Date(d+"T12:00:00");return isNaN(x.getTime())?d:x.toLocaleDateString(loc(),{weekday:"short",day:"2-digit",month:"2-digit",year:"numeric"});}
function dayDiff(a,b){return Math.round((new Date(b+"T12:00:00")-new Date(a+"T12:00:00"))/86400000);}
async function getStore(){if(store)return store;try{store=await BL.store("fo_");}catch(e){store=null;}return store;}
function docsOf(snap){return snap.docs.map(function(d){var o=d.data();o.id=d.id;return o;});}

async function loadMetas(){
  var s=await getStore();
  if(!s){metas=null;return;}
  var snap=await s.collection("meta").get();
  metas=docsOf(snap);
  metas.sort(function(a,b){return (a.date+a.time).localeCompare(b.date+b.time)||poseIdx(a.pose)-poseIdx(b.pose)||(a.shot||1)-(b.shot||1);});
}
function datesAsc(){var seen={},out=[];(metas||[]).forEach(function(m){if(!seen[m.date]){seen[m.date]=1;out.push(m.date);}});return out.sort();}
/* ein Foto je Tag und Pose: das letzte erste Foto (shot 1) des Tages, sonst irgendeines */
function pick(date,pose){
  var c=(metas||[]).filter(function(m){return m.date===date&&m.pose===pose;});
  if(!c.length)return null;
  var first=c.filter(function(m){return (m.shot||1)===1;});
  var l=first.length?first:c;
  return l[l.length-1];
}

/* ---------- Aufnehmen (Kamera, Galerie) ---------- */
/* Kamera und Galerie laufen über BL.files (nativ: Kamera- und Dateiplugin, Web: Dateiauswahl mit capture). Die eigene Aufnahme-Seite (cam/, Progress Cam) ist nur ein optionaler Link (BL.LINKS.cam). */
function setupCapture(){
  /* Pose, „Foto aufnehmen“ und „Aus Galerie“ stehen im Template; hier kommen nur die Posen und die Handler dazu */
  var sel=$("foPose");
  if(!sel||sel.options.length)return;
  sel.innerHTML=POSE_ORDER.map(function(k){return '<option value="'+k+'">'+esc(poseName(k))+'</option>';}).join("");
  $("foCam").addEventListener("click",takeShot);
  $("foGal").addEventListener("click",fromGallery);
  /* Aufnahme-Seite (Progress Cam): Link nur, wenn der Build eine Adresse kennt (store/owner.json camUrl) */
  var cp=$("foCamPage"),url=BL.LINKS&&BL.LINKS.cam;
  if(cp&&url){
    cp.hidden=false;cp.textContent=T("cam.open");
    cp.addEventListener("click",function(){try{Promise.resolve(BL.files.openUrl(url)).catch(function(){});}catch(e){}});
    var tip=$("foCamTip");if(tip){tip.hidden=false;tip.textContent=T("cam.tip");}
  }
}
function fileFrom(r,when){
  var blob=BL.files.base64ToBlob(r.base64,r.mime||"image/jpeg");
  return new File([blob],r.name||"foto.jpg",{type:blob.type||"image/jpeg",lastModified:when||Date.now()});
}
/** Name JJJJ-MM-TT_HHMM_<pose>; gibt es das schon, kommt _2, _3 … dazu (parseName liest die Nummer als Aufnahme) */
function shotName(pose){
  var d=new Date(),base=ymd(d)+"_"+p2(d.getHours())+p2(d.getMinutes())+"_"+pose,n=1;
  var have=function(nm){return (metas||[]).some(function(m){return m.id===nm;});};
  var nm=base;while(have(nm)&&n<9){n++;nm=base+"_"+n;}
  return nm;
}
async function takeShot(){
  if(busy)return;
  var pose=$("foPose").value||"vorne";
  msg("");
  try{
    var r=await BL.files.takePhoto({name:shotName(pose)});
    if(!r)return;                                   /* abgebrochen */
    await upload([fileFrom(r)]);
    var sel=$("foPose"),i=sel.selectedIndex;sel.selectedIndex=(i+1)%sel.options.length;   /* nächste Pose vorschlagen */
  }catch(e){msg(T("Kamera nicht verfügbar: {e}", {e: (e&&e.message)||e}),"warn");}
}
async function fromGallery(){
  if(busy)return;
  msg("");
  try{
    var list=await BL.files.pickImages({limit:12});
    if(!list||!list.length)return;
    await upload(list.map(function(r){return fileFrom(r);}));
  }catch(e){msg(T("Galerie nicht verfügbar: {e}", {e: (e&&e.message)||e}),"warn");}
}

/* ---------- Bildverarbeitung ---------- */
function parseName(name){
  var m=/^(\d{4}-\d{2}-\d{2})_(\d{4})_([a-z-]+?)(?:_(\d))?\.[A-Za-z0-9]+$/.exec(name||"");
  if(!m)return null;
  return {date:m[1],time:m[2],pose:m[3],shot:m[4]?Number(m[4]):1};
}
async function toBitmap(file){
  if(window.createImageBitmap){try{return await createImageBitmap(file);}catch(e){}}
  return new Promise(function(res,rej){
    var u=URL.createObjectURL(file),im=new Image();
    im.onload=function(){res(im);};
    im.onerror=function(){rej(new Error(T("Bild nicht lesbar")));};
    im.src=u;
  });
}
function drawTo(bmp,max,q){
  var w=bmp.width||bmp.naturalWidth,h=bmp.height||bmp.naturalHeight,sc=Math.min(1,max/Math.max(w,h));
  var c=document.createElement("canvas");
  c.width=Math.max(1,Math.round(w*sc));c.height=Math.max(1,Math.round(h*sc));
  c.getContext("2d").drawImage(bmp,0,0,c.width,c.height);
  return {c:c,url:c.toDataURL("image/jpeg",q)};
}
function compress(bmp){
  var max=1000,q=0.74,r=drawTo(bmp,max,q);
  while(r.url.length>200000&&(q>0.5||max>500)){
    if(q>0.5)q-=0.08;else max=Math.round(max*0.85);
    r=drawTo(bmp,max,q);
  }
  return r;
}
function dataUrlToBlob(u){
  var p=u.split(","),mime=(/data:([^;]+)/.exec(p[0])||[])[1]||"image/jpeg",bin=atob(p[1]),a=new Uint8Array(bin.length);
  for(var i=0;i<bin.length;i++)a[i]=bin.charCodeAt(i);
  return new Blob([a],{type:mime});
}

/* ---------- Upload ---------- */
function setPicks(off){["pick","foCam","foGal"].forEach(function(id){var b=$(id);if(b)b.disabled=off;});}
async function upload(files){
  if(busy)return;
  var s=await getStore();
  if(!s){msg(T("Datenbank nicht verfügbar. Das Hochladen ist nicht möglich."),"warn");return;}
  busy=true;setPicks(true);$("progw").hidden=false;msg("");
  var ok=0,fail=0,n=files.length,counter={},errs=[];
  for(var i=0;i<n;i++){
    var f=files[i];
    $("upinfo").textContent=T("Foto {i} von {n}: {name}", {i: i+1, n: n, name: f.name});
    $("progb").style.width=Math.round(i/n*100)+"%";
    try{
      var info=parseName(f.name);
      if(!info){
        var d=new Date(f.lastModified||Date.now());
        info={date:ymd(d),time:p2(d.getHours())+p2(d.getMinutes()),pose:$("fallpose").value,shot:1};
        var kx=info.date+info.time+info.pose;counter[kx]=(counter[kx]||0)+1;info.shot=counter[kx];
      }
      var id=info.date+"_"+info.time+"_"+info.pose+(info.shot>1?"_"+info.shot:"");
      var bmp=await toBitmap(f),big=compress(bmp),th=drawTo(bmp,220,0.6);
      await s.collection("img").doc(id).set({img:big.url,w:big.c.width,h:big.c.height});
      await s.collection("meta").doc(id).set({date:info.date,time:info.time,pose:info.pose,shot:info.shot,thumb:th.url,w:big.c.width,h:big.c.height,at:Date.now()});
      try{if(bmp.close)bmp.close();}catch(e){}
      ok++;
    }catch(e){fail++;errs.push(f.name+": "+((e&&e.message)||e));console.warn("Foto-Upload",f.name,e);}
  }
  $("progb").style.width="100%";
  setTimeout(function(){$("progw").hidden=true;},600);
  $("upinfo").textContent="";
  busy=false;setPicks(false);$("file").value="";
  if(fail)msg(T("{ok} Fotos gespeichert, {fail} fehlgeschlagen. {x}", {ok: ok, fail: fail, x: errs.slice(0,2).join(" | ")}),"warn");
  else msg(T("{ok} Fotos gespeichert.", {ok: ok}),"ok");
  await refresh(true);
}
$("pick").addEventListener("click",function(){$("file").click();});
$("file").addEventListener("change",function(){
  var fl=Array.prototype.slice.call($("file").files||[]);
  if(fl.length)upload(fl);
});

/* ---------- Anzeige ---------- */
function renderPoseSelects(){
  var fp=$("fallpose");
  if(!fp.options.length)fp.innerHTML=POSE_ORDER.map(function(k){return '<option value="'+k+'">'+esc(poseName(k))+'</option>';}).join("");
  var cp=$("cmppose"),have={};
  (metas||[]).forEach(function(m){have[m.pose]=1;});
  var keys=POSE_ORDER.filter(function(k){return have[k];});
  Object.keys(have).forEach(function(k){if(keys.indexOf(k)<0)keys.push(k);});
  var prev=cp.value;
  cp.innerHTML=keys.map(function(k){return '<option value="'+esc(k)+'">'+esc(poseName(k))+'</option>';}).join("");
  if(prev&&keys.indexOf(prev)>=0)cp.value=prev;
}
function renderDays(){
  var box=$("days");
  if(metas===null){box.innerHTML='<div class="msg warn">'+T("Datenbank nicht verfügbar. Fotos können nicht gespeichert oder angezeigt werden.")+"</div>";return;}
  if(!metas.length){box.innerHTML='<p class="hint">'+T("Noch keine Fotos.")+"</p>";return;}
  var dates=datesAsc().reverse();
  box.innerHTML=dates.map(function(d){
    var list=metas.filter(function(m){return m.date===d;});
    return '<div class="day"><div class="dayh">'+esc(fmtDate(d))+"<span>"+T("{length} Fotos", {length: list.length})+'</span></div><div class="thumbs">'+list.map(function(m){return '<button type="button" data-id="'+esc(m.id)+'" aria-label="'+T("{pose} ansehen", {pose: esc(poseName(m.pose))})+'"><img src="'+esc(m.thumb)+'" alt="">'+esc(poseName(m.pose))+((m.shot||1)>1?" "+m.shot:"")+"</button>";}).join("")+'</div><div class="row"><button class="btn danger" type="button" data-delday="'+esc(d)+'">'+T("Tag löschen")+"</button></div></div>";
  }).join("");
  var ds=datesAsc();
  $("stand").textContent=T("{length} Tage · {length2} Fotos · zuletzt {x}", {length: ds.length, length2: metas.length, x: fmtDate(ds[ds.length-1])});
}
async function renderCompare(){
  var tok=++cmpToken,box=$("cmp"),pose=$("cmppose").value;
  if(!metas||!metas.length||!pose){box.innerHTML='<p class="hint">'+T("Noch keine Fotos.")+"</p>";return;}
  var dates=datesAsc().filter(function(d){return pick(d,pose);});
  if(dates.length<2){box.innerHTML='<p class="hint">'+T("Für den Vergleich braucht es diese Pose an mindestens zwei Tagen.")+"</p>";return;}
  var cols=[{l:T("Start"),d:dates[0]}];
  if(dates.length>2)cols.push({l:T("Vorherige"),d:dates[dates.length-2]});
  cols.push({l:T("Neueste"),d:dates[dates.length-1]});
  var s=await getStore();if(!s)return;
  var imgs=await Promise.all(cols.map(function(c){return s.collection("img").doc(pick(c.d,pose).id).get().then(function(x){return x.exists?x.data().img:"";}).catch(function(){return "";});}));
  if(tok!==cmpToken)return;
  box.innerHTML=cols.map(function(c,i){return '<figure>'+(imgs[i]?'<img src="'+esc(imgs[i])+'" alt="'+esc(c.l)+'">':'<div class="hint">'+T("Bild nicht ladbar")+"</div>")+'<figcaption>'+esc(c.l)+' · '+esc(fmtDate(c.d))+'</figcaption></figure>';}).join("");
}
$("cmppose").addEventListener("change",renderCompare);

async function loadEval(){
  var s=await getStore();if(!s)return;
  try{
    var snap=await s.collection("eval").get(),all=docsOf(snap).sort(function(a,b){return (b.at||0)-(a.at||0);});
    if(all.length)showEval(all[0]);
  }catch(e){}
}
function showEval(e){
  var o=$("evout");o.hidden=false;
  o.textContent=T("Auswertung vom {x} ({newest} gegen {base})", {x: new Date(e.at||Date.now()).toLocaleDateString(loc()), newest: fmtDate(e.newest), base: fmtDate(e.base)})+"\n\n"+e.text;
}

/* Zweistufige Bestätigung statt window.confirm */
function arm(btn,askText,fn){
  if(btn.getAttribute("data-armed")==="1"){
    clearTimeout(btn._t);btn.removeAttribute("data-armed");btn.textContent=btn._orig;fn();return;
  }
  btn._orig=btn.textContent;btn.setAttribute("data-armed","1");btn.textContent=askText;
  btn._t=setTimeout(function(){btn.removeAttribute("data-armed");btn.textContent=btn._orig;},4000);
}

/* ---------- Lightbox ---------- */
async function openLb(id){
  var m=(metas||[]).filter(function(x){return x.id===id;})[0];if(!m)return;
  lbId=id;$("lb").hidden=false;$("lbi").removeAttribute("src");
  $("lbt").textContent=fmtDate(m.date)+" · "+poseName(m.pose);
  var s=await getStore();if(!s)return;
  try{var d=await s.collection("img").doc(id).get();if(d.exists&&lbId===id)$("lbi").src=d.data().img;}catch(e){}
}
function closeLb(){$("lb").hidden=true;lbId=null;$("lbi").removeAttribute("src");}
$("lbx").addEventListener("click",closeLb);
async function delPhoto(id){
  var s=await getStore();if(!s)return;
  await s.collection("img").doc(id).delete();
  await s.collection("meta").doc(id).delete();
}
$("lbdel").addEventListener("click",function(){
  var b=$("lbdel");
  if(!lbId)return;
  arm(b,T("Wirklich löschen?"),async function(){
    var id=lbId;closeLb();
    try{await delPhoto(id);}catch(e){msg(T("Löschen fehlgeschlagen: {e}", {e: (e&&e.message)||e}),"warn");}
    refresh(true);
  });
});
$("days").addEventListener("click",async function(e){
  var t=e.target.closest("button");if(!t)return;
  if(t.getAttribute("data-id")){openLb(t.getAttribute("data-id"));return;}
  var dd=t.getAttribute("data-delday");
  if(dd){
    arm(t,T("Wirklich löschen?"),async function(){
      var ids=(metas||[]).filter(function(m){return m.date===dd;}).map(function(m){return m.id;});
      try{for(var i=0;i<ids.length;i++)await delPhoto(ids[i]);}catch(err){msg(T("Löschen fehlgeschlagen: {err}", {err: (err&&err.message)||err}),"warn");}
      refresh(true);
    });
  }
});

/* ---------- Auswertung ---------- */
function evaluate(){
  /* Funktionsgrenze für spätere Premium-Stufe: gate() führt run nur aus, wenn „photos_eval“ freigeschaltet ist */
  if(BL.premium&&BL.premium.gate)BL.premium.gate("photos_eval",runEvaluate);else runEvaluate();
}
async function runEvaluate(){
  if(busy)return;
  var dates=datesAsc();
  if(dates.length<2){msg(T("Für die Auswertung braucht es Fotos von mindestens zwei Tagen."),"warn");return;}
  var newest=dates[dates.length-1],base=$("evmode").value==="prev"?dates[dates.length-2]:dates[0];
  var pairs=POSE_ORDER.map(function(k){return {pose:k,a:pick(base,k),b:pick(newest,k)};}).filter(function(p){return p.a&&p.b;});
  if(!pairs.length){msg(T("Keine Pose kommt an beiden Tagen vor ({base} und {newest}).", {base: fmtDate(base), newest: fmtDate(newest)}),"warn");return;}
  var s=await getStore();if(!s)return;
  busy=true;$("eval").disabled=true;msg("");$("evinfo").textContent=T("Lade Bilder …");
  var out=$("evout");out.hidden=true;out.textContent="";
  try{
    var st=await BL.ai.status();
    if(!st.configured){msg(T("Die KI ist noch nicht eingerichtet. Trage in den Einstellungen unter „KI“ einen Anbieter und den Schlüssel bzw. die Adresse des Endpunkts ein."),"warn");$("evinfo").textContent="";return;}
    var imgs=[];
    for(var i=0;i<pairs.length;i++){
      var ga=await s.collection("img").doc(pairs[i].a.id).get(),gb=await s.collection("img").doc(pairs[i].b.id).get();
      if(!ga.exists||!gb.exists)throw new Error(T("Bild fehlt in der Datenbank ({pose})", {pose: pairs[i].pose}));
      imgs.push(ga.data().img,gb.data().img);
    }
    var goals="";try{var g=BL.config.get().profile.goals||[];if(g.length)goals="\nZiele der Person: "+g.join("; ")+".";}catch(e){}
    var listing=[];
    pairs.forEach(function(p,i){listing.push("Bild "+(i*2+1)+": Basis ("+fmtDate(base)+"), "+(POSEN[p.pose]||p.pose));listing.push("Bild "+(i*2+2)+": Aktuell ("+fmtDate(newest)+"), "+(POSEN[p.pose]||p.pose));});
    var prompt="Du vergleichst Progress-Fotos derselben Person. Basis: "+fmtDate(base)+", aktuell: "+fmtDate(newest)+" ("+dayDiff(base,newest)+" Tage Abstand). Je Pose kommt zuerst das Basisfoto, dann das aktuelle Foto."+goals+
      "\n\nBeschreibe sachlich und knapp pro Pose, was sich sichtbar verändert hat (Körperfett und Definition, Muskelvolumen, Haltung, Haut und Gesicht falls sichtbar). Nenne Unterschiede bei Licht, Abstand, Winkel, Anspannung oder Kleidung, die den Vergleich verfälschen. Keine Diagnosen und keine Schönfärberei: Wenn kaum etwas erkennbar ist, sag das. Schließe mit drei Stichpunkten zum Gesamteindruck und einem Hinweis, wie die nächste Aufnahme vergleichbarer wird. "+((BL.i18n&&BL.i18n.lang&&BL.i18n.lang()!=="de"&&BL.i18n.coachLine)?BL.i18n.coachLine():"Antworte auf Deutsch.")+"\n\nBildreihenfolge:\n"+listing.join("\n");
    $("evinfo").textContent=T("Die KI wertet {length} Bilder aus …", {length: imgs.length});
    var content=[{type:"text",text:prompt}];
    imgs.forEach(function(u,i){content.push({type:"text",text:"Bild "+(i+1)+":"});content.push({type:"image",source:{type:"base64",media_type:"image/jpeg",data:u.split(",")[1]}});});
    var r=await BL.ai.ask({purpose:"photos",messages:[{role:"user",content:content}],onText:function(t){out.hidden=false;out.textContent=t.text;}});
    var text=String(r.text||"").trim();
    if(!text)throw new Error(T("Leere Antwort"));
    var rec={text:text,base:base,newest:newest,modus:$("evmode").value,at:Date.now()};
    await s.collection("eval").doc(newest+"_"+rec.modus).set(rec);
    showEval(rec);$("evinfo").textContent="";
  }catch(e){
    var h="";try{h=BL.ai.humanError(e);}catch(x){}
    out.hidden=true;
    if(e&&e.code==="consent_required")msg(h,"warn");
    else msg(T("Auswertung fehlgeschlagen: {h}", {h: h||(e&&e.message)||e}),"warn");
    $("evinfo").textContent="";
  }finally{busy=false;$("eval").disabled=false;}
}
$("eval").addEventListener("click",evaluate);

/* ---------- Start ---------- */
async function refresh(force){
  var now=Date.now();
  if(!force&&now-lastRefresh<1500)return;
  lastRefresh=now;
  try{await loadMetas();}catch(e){metas=null;console.warn("Fotos laden",e);}
  renderPoseSelects();renderDays();
  if(metas===null)$("stand").textContent=T("Datenbank nicht verfügbar");
  else if(!metas.length)$("stand").textContent=T("Noch keine Fotos");
  await renderCompare();
}
setupCapture();
refresh(true).then(loadEval);
BL.on("view",function(t){if(t==="fotos")refresh(false);});
})();
