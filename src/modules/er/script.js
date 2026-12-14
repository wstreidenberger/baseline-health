const PFX="";
(function(){
  "use strict";
  // Übersetzen (core/15-i18n.js): Schlüssel = deutscher Text, Platzhalter {name}, Plural {n, plural, one {…} other {…}}. Lebensmittel-, Nährstoff-Katalog- und Nutzernamen bleiben unübersetzt.
  const T = (k, p) => (BL.t ? BL.t(k, p) : k);
  /* Schlüssel mit eigenem Sinn je Modul (Rückfall = deutscher Text), wo ein gleich lautender Quelltext anders übersetzt ist */
  const TN = (k, f, p) => (BL.i18n && BL.i18n.tn ? BL.i18n.tn(k, f, p) : f);
  const LOC = () => (BL.i18n ? BL.i18n.locale() : 'de-DE');
  const $ = (s, r) => (r||document).querySelector(s);
  const $$ = (s, r) => Array.from((r||document).querySelectorAll(s));

  function localISO(d){ const t = new Date(d.getTime() - d.getTimezoneOffset()*60000); return t.toISOString().slice(0,10); }
  const todayISO = () => localISO(new Date());
  function isoDaysAgo(n){ const d = new Date(); d.setDate(d.getDate()-n); return localISO(d); }
  function slug(s){ return s.toLowerCase().replace(/ä/g,'ae').replace(/ö/g,'oe').replace(/ü/g,'ue').replace(/ß/g,'ss').replace(/[^a-z0-9]+/g,'_').replace(/^_+|_+$/g,''); }
  function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  const hasVal = n => n!==undefined && n!==null && n!=='';
  function num(n){ return hasVal(n) && !Number.isNaN(Number(n)) ? Number(n) : null; }
  function fmt(n, d){ const v = num(n); if(v===null) return '—'; const p = Math.pow(10, d==null?1:d); return (Math.round(v*p)/p).toLocaleString(LOC()); }
  function eur(n){ const v=num(n); return v===null?'—':v.toLocaleString(LOC(),{minimumFractionDigits:2,maximumFractionDigits:2})+' €'; }
  function fmtDate(iso){ if(!iso) return ''; return new Date(iso+'T12:00:00').toLocaleDateString(LOC(),{day:'2-digit',month:'2-digit',year:'numeric'}); }
  function toast(msg){ const t=$('#toast'); t.textContent=msg; t.classList.add('show'); clearTimeout(toast._h); toast._h=setTimeout(()=>t.classList.remove('show'),2200); }

  // Each DB document snapshot exposes its body through data() — a method, not a property.
  // Snapshot data is read-only (nested objects are frozen) – deep-copy so the page can edit it locally.
  const docsOf = snap => (snap && snap.docs ? snap.docs : []).filter(d=>d.exists!==false).map(d=>Object.assign({id:d.id}, JSON.parse(JSON.stringify(d.data() || {}))));

  let db = null;
  let lebensmittel = [], einkaeufe = [], vorschlaege = [], beispieltag = null;
  let logs = []; // ernaehrung_log, neueste zuerst (id = YYYY-MM-DD)
  let spLogs = [], spPlans = []; // sp_log (Einnahmen je Tag und Paket), sp_plan (Supplement-Plan mit Versionen, core/77-sp-plan.js)
  let spItems = {}; // sp_items (Supplement-Tracker) nach id – Status entscheidet, ob ein Tages-Supplement im Nährstoff-Check zählt
  let beispieltagList = [];
  let activeTagId = 'standard';
  try{ activeTagId = localStorage.getItem('ernaehrung_activeTag') || 'standard'; }catch(e){}
  let loaded = {lebensmittel:false, einkaeufe:false, vorschlaege:false, beispieltag:false, sp_items:false, ernaehrung_log:false};
  let loadError = null;
  let editingLmId = null, editingTagId = null;
  const openIds = new Set();
  let catFilter = '';
  const TAG_DEFAULTS = {ziel_kcal:1840, ziel_protein:150, ziel_ballaststoffe:30, ziel_ges_fett:20};
  // Tages-Supplement (beispieltag.supplements[]) zählt nur, wenn sein Eintrag in sp_items (sp_id) „aktiv“ ist; Elemente ohne sp_id zählen immer (Altdaten)
  const SP_STATUS = {aktiv:T("aktiv"), unregelmaessig:T("unregelmäßig"), pausiert:T("pausiert"), geplant:T("geplant"), gestrichen:T("gestrichen")};
  function suppCounted(s){ if(!s || !s.sp_id) return true; const it = spItems[s.sp_id]; return !!it && it.status==='aktiv'; }
  function suppStatus(s){ const it = s && s.sp_id ? spItems[s.sp_id] : null; return it ? (SP_STATUS[it.status]||it.status||T("ohne Status")) : T("er.supp.fehlt",{name:BL.nav.labelOf("supplements")}); }
  function suppText(list){ list = Array.isArray(list) ? list : []; return list.filter(suppCounted).map(s=>s.name).concat(list.filter(s=>!suppCounted(s)).map(s=>`${T("{name} – nicht gezählt (Status: {s})", {name: s.name, s: suppStatus(s)})}`)).join(', '); }
  // Ernährungsprofil (config/ernaehrungsprofil, P2): liefert Ziele für Tage ohne eigene Ziele, Allergene, Form und Konzepte für Check und Warnungen
  let prof = null;
  async function loadProf(){
    try{ prof = (BL.nutri && BL.nutri.profil) ? await BL.nutri.profil.load() : null; }catch(e){ prof = null; }
    if(loaded.beispieltag) render();
  }
  const profEp = () => prof || {};
  const profZiel = k => { if(!prof || !prof.ziele || !BL.nutri) return null; const m = BL.nutri.toTagZiele(prof.ziele); return k in m ? m[k] : null; };
  // Eigene Ziele des Tages gewinnen; sonst die Ziele aus dem Profil; sonst die Standardwerte
  function tagZiel(t, k){
    const v = t && num(t[k]);
    if(!(t && BL.nutri && BL.nutri.tagHasOwnTargets && BL.nutri.tagHasOwnTargets(t))){ const pz = profZiel(k); if(pz !== null) return pz; }
    return v===null ? TAG_DEFAULTS[k] : v;
  }
  const isFemale = () => { try{ return BL.config.get().profile.geschlecht === 'w'; }catch(e){ return false; } };
  function tagName(t){ return (t && t.name) || (t && t.id==='standard' ? T("Standard") : (t && t.id) || ''); }
  /* PB-8: Ein Name für eine Vorlage – der Name des Ernährungsprotokolls, das sie nutzt (Protokolle › Alle); ohne Protokoll der Name der Vorlage */
  /* satzName: im Satz heißt die Standard-Vorlage „Standardtag“ (Plan 23.11.), jede andere wie ihr Protokoll */
  const satzName = t => t && t.id === 'standard' ? T("ernaehrung2.he.standardtag") : vorlageName(t);
  function vorlageName(t){
    if(!t) return '';
    try{
      const P = BL.protokolle;
      if(P && P.geladen()){
        for(const r of P.reihenVon('ernaehrung')){
          const p = P.protokolleVon(r).find(x => x && x.inhalt && x.inhalt.beispieltag === t.id);
          if(p && p.name) return p.name;
        }
      }
    }catch(e){}
    return t.id === 'standard' ? T("ernaehrung2.he.standardtag") : tagName(t);
  }
  // ---------- Speichern / Rückgängig (Änderungen am Tag werden erst mit „Speichern" geschrieben) ----------
  const cur = {}, saved = {}, undo = {};
  const snapOf = t => JSON.stringify((t && t.mahlzeiten) || []);
  const isDirty = id => cur[id]!==undefined && saved[id]!==undefined && cur[id]!==saved[id];
  const anyDirty = () => Object.keys(cur).some(isDirty);
  function touchTag(){
    if(!beispieltag) return;
    const id = beispieltag.id, now = snapOf(beispieltag);
    if(cur[id]===undefined){ cur[id] = now; saved[id] = now; return; }
    if(now===cur[id]) return;
    (undo[id] = undo[id] || []).push(cur[id]);
    if(undo[id].length>100) undo[id].shift();
    cur[id] = now;
  }
  function undoTag(){
    if(!beispieltag) return;
    const id = beispieltag.id, st = undo[id];
    if(!st || !st.length) return;
    const prev = st.pop();
    beispieltag.mahlzeiten = JSON.parse(prev); cur[id] = prev;
    render(); toast(isDirty(id) ? T("Rückgängig gemacht (noch nicht gespeichert).") : T("Rückgängig gemacht."));
  }
  function updateEditBar(){
    const u = $('#tagUndoBtn'), sv = $('#tagSaveDraftBtn'), n = $('#tagDirtyNote');
    if(!u || !sv || !n) return;
    const id = beispieltag && beispieltag.id, d = !!id && isDirty(id);
    u.disabled = !(id && undo[id] && undo[id].length);
    sv.disabled = !d;
    n.className = d ? 'dirty-note' : 'clean-note';
    n.textContent = d ? T("Ungespeicherte Änderungen") : (id ? T("Alles gespeichert") : '');
  }
  window.addEventListener('beforeunload', e=>{ if(anyDirty()){ e.preventDefault(); e.returnValue = ''; } });
  function syncActiveTag(){
    // Kein gültiger gewählter Tag: zuerst der Tag mit id „standard“, sonst der Tag mit dem Namen „Standard“ (z. B. id standard_cut), erst dann der erste der Liste
    if(!beispieltagList.find(d=>d.id===activeTagId)){ const std = beispieltagList.find(d=>d.id==='standard') || beispieltagList.find(d=>String(d.name||'').trim().toLowerCase()==='standard'); activeTagId = std ? std.id : (beispieltagList[0] && beispieltagList[0].id) || 'standard'; }
    beispieltag = beispieltagList.find(d=>d.id===activeTagId) || beispieltagList[0] || null;
  }

  function setStatus(){
    const b = $('#statusBanner'), t = $('#statusText'), r = $('#statusRetry');
    if(loadError){
      b.className = 'status-banner show'; t.textContent = loadError; r.hidden = false;
    } else if(!(loaded.lebensmittel && loaded.einkaeufe)){
      b.className = 'status-banner loading show'; t.textContent = T("Lade Datenbank …"); r.hidden = true;
    } else {
      b.className = 'status-banner';
    }
  }
  $('#statusRetry').addEventListener('click', ()=>location.reload());

  async function init(){
    render();
    try{ db = await BL.store(PFX); }catch(e){ db = null; }
    loadProf(); BL.on('ernaehrungsprofil', loadProf); BL.on('config', () => { if(loaded.beispieltag) safe(renderCheck); });
    safe(renderEkActions);
    if(!db){ loadError = T("Keine Verbindung zur Datenbank. Seite neu laden; wenn das nicht hilft, ist der Dienst gerade nicht erreichbar."); render(); return; }
    subscribe('lebensmittel', list=>{ lebensmittel = list; });
    subscribe('einkaeufe', list=>{ einkaeufe = list; });
    subscribe('vorschlaege', list=>{ vorschlaege = list; });
    subscribe('sp_items', list=>{ spItems = {}; list.forEach(i=>{ spItems[i.id] = i; }); });
    subscribe('sp_log', list=>{ spLogs = list; });
    subscribe('sp_plan', list=>{ spPlans = list.filter(v => typeof v.version === 'number' && /^\d{4}-\d{2}-\d{2}$/.test(v.ab || '')).sort((a,b)=>a.version-b.version); });
    subscribe('ernaehrung_log', list=>{ logs = list.filter(l=>/^\d{4}-\d{2}-\d{2}$/.test(l.id)).sort((a,b)=>b.id.localeCompare(a.id)); });
    subscribe('beispieltag', list=>{
      const old = beispieltagList;
      list.forEach(d=>{
        if(isDirty(d.id)){ const o = old.find(x=>x.id===d.id); if(o) d.mahlzeiten = o.mahlzeiten; }
        else { const s = snapOf(d); if(cur[d.id]!==undefined && cur[d.id]!==s) undo[d.id] = []; cur[d.id] = s; saved[d.id] = s; }
      });
      beispieltagList = list; syncActiveTag();
    });
  }

  // „Nachtragen“/„Erfassen“ aus der Sammelkarte (core/79-er-check.js): Dialog für den Tag öffnen, sobald die Daten geladen sind
  let pendingEdit = null, vlGeprueftOnSave = false, vlOrigRef = null, vlQuiet = false;   // vlOrigRef: Vorlage des bearbeiteten Tages (null = neuer Tag)
  function tryPendingEdit(){
    if(!pendingEdit || !(loaded.ernaehrung_log && loaded.beispieltag && loaded.lebensmittel)) return;
    const d = pendingEdit; pendingEdit = null;
    if(logById(d)) openVlModal(d); else { openVlModal(null); if($('#vlModalBackdrop').classList.contains('open')){ $('#vlDatum').value = d; updateVlOverwrite(); updateVlSum(); } }
  }
  function subscribe(name, apply){
    try{
      db.collection(name).onSnapshot(snap=>{
        apply(docsOf(snap));
        loaded[name] = true;
        render();
        tryPendingEdit();
      }, err=>{
        console.error(name, err);
        loadError = T("Laden von „{name}\" fehlgeschlagen ({err}). Seite neu laden.", {name: name, err: err && err.code || T("Fehler")});
        render();
      });
    }catch(e){
      console.error(name, e);
      loadError = T("Laden von „{name}\" fehlgeschlagen. Seite neu laden.", {name: name});
    }
  }

  // Reiter (Segment Heute · Verlauf · Plan · Lebensmittel). Vorschläge und Einkäufe sind Unterseiten von Heute (Zeilen dort) und lassen „Heute“ gewählt.
  function showTab(tab){
    const seg = (tab === 'vorschlaege' || tab === 'einkaeufe') ? 'heute' : tab;
    $$('nav.tabs button[data-tab]').forEach(b=>{ const on = b.dataset.tab===seg; b.classList.toggle('active', on); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    $$('section.panel').forEach(p=>p.classList.toggle('active', p.id==='panel-'+tab));
    // Nährstoff-Check (rechnet mit der gewählten Vorlage) auch im Reiter Plan: dieselbe Karte wandert in den sichtbaren Reiter; Ereignisse bleiben gebunden
    try{ const chk = $('#hdCheck');
      if(chk && tab==='tag'){ const m = $('#tagMeters'); if(m && chk.previousElementSibling !== m) m.after(chk); }
      else if(chk && tab==='heute'){ const r = $('#hdRows'); if(r && chk.nextElementSibling !== r) r.before(chk); }
    }catch(e){}
    if(tab==='verlauf') safe(renderVl);
    if(tab==='heute') safe(renderHeute);
    if(tab==='einkaeufe') safe(renderEkActions);
  }
  $$('nav.tabs button[data-tab]').forEach(btn=>btn.addEventListener('click', ()=>showTab(btn.dataset.tab)));
  // Zeilen und Rücksprünge, die einen Reiter öffnen (data-tab-go)
  $('.bodyp').addEventListener('click', e=>{ const b = e.target.closest && e.target.closest('[data-tab-go]'); if(b) showTab(b.dataset.tabGo); });
  // BL.nav.go("ernaehrung:verlauf") u. a. setzen den Reiter; „plan“ ist der bisherige „Mein Tag“
  BL.on('view:sub', e=>{ if(e && e.pane==='er' && e.opts && e.opts.bearbeiten){ pendingEdit = e.opts.bearbeiten; vlGeprueftOnSave = !!e.opts.geprueft; tryPendingEdit(); } });
  BL.on('view:sub', e=>{ if(!e || e.pane!=='er' || !e.sub) return; const t = ({plan:'tag', einkaufe:'einkaeufe'})[e.sub] || e.sub; if($('#panel-'+t)) showTab(t); });

  // Plan-Reiter: Zeilen aus anderen Paketen (Ernährungsprofil) im Host #planExt
  function renderPlanExt(){
    const c = $('#planExt'); if(!c || !BL.ui || !BL.ui.ext) return;
    BL.ui.ext.render('ernaehrung:plan:rows', c, {root: BL.nav.root('er')}, {as: 'row'}).then(() => { c.hidden = !c.children.length; }).catch(() => { c.hidden = !c.children.length; });
  }
  if(BL.ui && BL.ui.ext) BL.ui.ext.on('ernaehrung:plan:rows', renderPlanExt);

  /* Tempo 05.12.2026: im Hintergrund (anderer Bereich sichtbar) nicht neu zeichnen, sondern beim nächsten Öffnen. Vorher zeichnete jeder Satz im Training die ganze Ernährung neu (~120–250 ms am Handy). */
  let renderSpaeter = false;
  function erSichtbar(){ try{ const p = BL.nav.currentPane(); return !p || p === 'er'; }catch(e){ return true; } }
  BL.on('view', () => { if(renderSpaeter && erSichtbar()) render(); });
  function render(){
    if(!erSichtbar()){ renderSpaeter = true; return; }
    renderSpaeter = false;
    setStatus();
    safe(renderLm); safe(renderLmActs); safe(renderEk); safe(renderVs); safe(renderTag); safe(renderPlanExt); safe(renderCheck); safe(renderVl); safe(renderHeute); safe(renderSpPlan); safe(qkRefresh);
  }
  function safe(fn){ try{ fn(); }catch(e){ console.error(fn.name, e); } }

  // Tageswechsel und Rückkehr in die App: „Heute“ zeigt immer den aktuellen Tag
  let dayKey = todayISO();
  function dayRoll(){
    const k = todayISO(); if(k === dayKey) return false;
    dayKey = k;
    safe(renderHeute); safe(renderVl); safe(renderTag);
    try{ if(BL.erCheck && BL.erCheck.pruefen) BL.erCheck.pruefen('tag'); }catch(e){}
    return true;
  }
  document.addEventListener('visibilitychange', () => { if(!document.hidden) dayRoll(); });
  window.addEventListener('focus', dayRoll);
  document.addEventListener('resume', dayRoll);
  setInterval(dayRoll, 60000);
  (function armMid(){ const n = new Date(), nx = new Date(n.getFullYear(), n.getMonth(), n.getDate()+1, 0, 0, 3); setTimeout(() => { dayRoll(); armMid(); }, Math.max(1000, nx - n)); })();

  // ---------- Lebensmittel ----------
  function purchasesFor(id){ return einkaeufe.filter(e=>e.lebensmittel_ref===id).sort((a,b)=>(b.datum||'').localeCompare(a.datum||'')); }
  function proteinDensity(f){ const k=num(f.kcal), p=num(f.protein_g); return (k && p!==null) ? p/k*100 : null; }
  function sourceBadge(q){
    const s = (q||'').toLowerCase();
    if(!s) return '';
    const cls = s.startsWith('annahme') ? 'guess' : (s.startsWith('richtwert') ? 'est' : 'ok');
    const label = s.startsWith('annahme') ? T("Annahme") : s.startsWith('richtwert') ? T("Richtwert") : s.startsWith('hersteller') ? T("Hersteller") : T("Etikett");
    return `<span class="badge ${cls}" title="${esc(q)}">${label}</span>`;
  }
  function parseMicro(str){
    return String(str||'').split(';').map(s=>s.trim()).filter(Boolean).map(s=>{
      const i = s.indexOf(':');
      return i>0 ? {k:s.slice(0,i).trim(), v:s.slice(i+1).trim()} : {k:s, v:''};
    });
  }
  /* Werte aus gespeichertem Text („8,7 mg“): Dezimalkomma in anderen Sprachen als Deutsch auf das Zahlenformat der Sprache umsetzen */
  const locMicro = v => { const s = String(v == null ? '' : v); if(!BL.i18n || BL.i18n.lang()==='de') return s; return s.replace(/(\d+),(\d+)/g, (m,a,b)=> new Intl.NumberFormat(LOC(), {useGrouping:false, maximumFractionDigits:6}).format(parseFloat(a+'.'+b))); };
  function microRows(str){
    return parseMicro(str).map(m=>`<div class="row"><span>${esc(T(m.k))}</span><span class="v">${esc(locMicro(m.v))}</span></div>`).join('');
  }
  function matches(f, q){
    if(!q) return true;
    return [f.name, f.kategorie, f.mikronaehrstoffe, f.mikro_richtwert, f.notiz].join(' ').toLowerCase().includes(q);
  }

  function renderLm(){
    const q = ($('#lmSearch').value||'').toLowerCase().trim();
    const onlyBought = $('#lmOnlyBought').checked;
    const expandAll = false;
    const sort = $('#lmSort').value;
    const boughtIds = new Set(einkaeufe.map(e=>e.lebensmittel_ref).filter(Boolean));
    const showExcl = $('#lmShowExcl').checked;
    const exclCount = lebensmittel.filter(f=>f.ausgeschlossen && (!onlyBought || boughtIds.has(f.id))).length;
    const base = lebensmittel.filter(f=>(!onlyBought || boughtIds.has(f.id)) && (showExcl || !f.ausgeschlossen));

    // chips
    const cats = {};
    base.forEach(f=>{ const c=f.kategorie||'Sonstiges'; cats[c]=(cats[c]||0)+1; });
    const neuCount = base.filter(f=>f.pruefen && !f.ausgeschlossen).length;
    if(catFilter==='__neu' && !neuCount) catFilter='';
    else if(catFilter && catFilter!=='__neu' && !cats[catFilter]) catFilter = '';
    const chipWrap = $('#lmChips');
    chipWrap.innerHTML = '<button class="chip'+(!catFilter?' on':'')+'" data-cat="">'+T("Alle")+'<span class="n">'+base.length+"</span></button>"+(neuCount?`<button class="chip neu${catFilter==='__neu'?' on':''}" data-cat="__neu">${T("Neu zu prüfen")}<span class="n">${neuCount}</span></button>`:'')+Object.keys(cats).sort((a,b)=>a.localeCompare(b,'de')).map(c=>`<button class="chip${catFilter===c?' on':''}" data-cat="${esc(c)}">${esc(T(c))}<span class="n">${cats[c]}</span></button>`).join('');
    $$('.chip', chipWrap).forEach(b=>b.addEventListener('click', ()=>{ catFilter = b.dataset.cat; renderLm(); }));

    let items = base.filter(f=>(!catFilter || (catFilter==='__neu' ? (f.pruefen && !f.ausgeschlossen) : (f.kategorie||'Sonstiges')===catFilter)) && matches(f,q));
    const lastBuy = f=>{ const p = purchasesFor(f.id)[0]; return p ? p.datum : ''; };
    const cmp = {
      name:(a,b)=>(a.name||'').localeCompare(b.name||'','de'),
      pd:(a,b)=>(proteinDensity(b)??-1)-(proteinDensity(a)??-1),
      protein:(a,b)=>(num(b.protein_g)??-1)-(num(a.protein_g)??-1),
      kcal:(a,b)=>(num(b.kcal)??-1)-(num(a.kcal)??-1),
      bought:(a,b)=>lastBuy(b).localeCompare(lastBuy(a)) || (a.name||'').localeCompare(b.name||'','de'),
    }[sort];
    items.sort(cmp);

    // stats
    const mine = base.filter(f=>!f.ausgeschlossen);
    const withMicro = mine.filter(f=>f.mikronaehrstoffe || f.mikro_richtwert).length;
    const labelled = mine.filter(f=>/^(etikett|hersteller)/i.test(f.quelle_typ||'')).length;
    { const ls = BL.ernaehrung.lebensmittelSatz({geladen: loaded.lebensmittel, n: mine.length}); $('#lmSay').textContent = T(ls.key, satzP(ls.p)); }   // D3 T (S-4)
    $('#lmStats').innerHTML = !loaded.lebensmittel ? T("Lade …") :
      `<b>${mine.length}</b> ${T("Lebensmittel für dich ·")} <b>${labelled}</b> ${T("mit Etikettwerten ·")} <b>${withMicro}</b> ${T("mit Vitaminen/Mineralien ·")} <b>${exclCount}</b> ${T("ausgeblendet{x}", {x: neuCount?` · <span class="neu">${T("{neuCount} neu zu prüfen", {neuCount: neuCount})}</span>`:''})}`;

    const list = $('#lmList'); list.innerHTML = '';
    if(!loaded.lebensmittel){ list.innerHTML = '<div class="empty-note">'+T("Lade Lebensmittel …")+"</div>"; return; }
    if(!items.length){ list.innerHTML = '<div class="empty-note">'+T("Keine Treffer für diese Auswahl.")+"</div>"; return; }

    items.forEach(f=>{
      const p=num(f.protein_g)||0, fa=num(f.fett_g)||0, k=num(f.kh_g)||0;
      const eP=p*4, eF=fa*9, eK=k*4, eT=eP+eF+eK || 1;
      const pd = proteinDensity(f);
      const buys = purchasesFor(f.id);
      const shops = [...new Set(buys.map(b=>b.shop))];
      const isOpen = expandAll || openIds.has(f.id);
      const card = document.createElement('div');
      card.className = 'lm-card' + (isOpen?' open':'') + (f.ausgeschlossen?' excl':'');
      card.innerHTML = `
        <div class="head" role="button" tabindex="0" aria-expanded="${isOpen}">
          <div>
            <div class="nm">${esc(f.name)}</div>
            <div class="meta">${esc(f.kategorie?T(f.kategorie):'')} · ${esc(f.portion||'')} ${sourceBadge(f.quelle_typ)}${warnBadge(f)}${f.vorschlag?' <span class="badge sugg">'+T("Vorschlag")+"</span>":''}${f.ausgeschlossen?' <span class="badge excl">'+T("Nicht für mich")+"</span>":''}${f.pruefen&&!f.ausgeschlossen?' <span class="badge neu">'+T("Neu")+"</span>":''}
              ${buys.length?`<span class="bought">${T("· {length}× gekauft ({x}), zuletzt {datum}", {length: buys.length, x: esc(shops.join(', ')), datum: esc(fmtDate(buys[0].datum))})}</span>`:''}</div>
          </div>
          <div class="kc-wrap"><div class="kc">${fmt(f.kcal,0)} kcal</div>${f.ausgeschlossen?`<button class="xbtn restore" data-x="0">${T("Wieder einblenden")}</button>`:`<button class="xbtn" data-x="1" title="${T("Z. B. für deine Freundin gekauft – wird dann aus deiner Übersicht ausgeblendet")}">${T("Nicht für mich")}</button>`}</div>
          <div class="macros">
            <span class="m p"><i></i>${T("Protein")} <b>${fmt(f.protein_g)} g</b></span>
            <span class="m f"><i></i>${T("Fett")} <b>${fmt(f.fett_g)} g</b></span>
            <span class="m k"><i></i>KH <b>${fmt(f.kh_g)} g</b></span>
            ${pd!==null && p>0 ? `<span class="pd" title="${T("Gramm Protein pro 100 kcal")}">${fmt(pd)} g P / 100 kcal</span>`:''}
          </div>
          <div class="bar" aria-hidden="true"><span style="width:${eP/eT*100}%;background:var(--p)"></span><span style="width:${eF/eT*100}%;background:var(--f)"></span><span style="width:${eK/eT*100}%;background:var(--k)"></span></div>
          ${f.pruefen&&!f.ausgeschlossen?`<div class="review"><span>${T("Neu aus deinen Einkäufen. Einordnen:")}</span>
            <select data-kat aria-label="${T("Kategorie")}">${KATS.map(k=>`<option value="${esc(k)}"${(f.kategorie||'Sonstiges')===k?' selected':''}>${esc(T(k))}</option>`).join('')}</select>
            <span class="sp"></span><button class="okbtn" data-ok="1">${T("Passt, gehört zu mir")}</button></div>`:''}
        </div>
        <div class="facts">
          <div>
            <h4>${T("Nährwerte")}</h4>
            <div class="portion">${T("pro {portion}", {portion: esc(f.portion||'—')})}</div>
            ${factRow(T("Energie"), f.kcal, 'kcal', 0)}
            ${factRow(T("Fett"), f.fett_g, 'g')}
            ${factRow(T("davon gesättigte Fettsäuren"), f.ges_fett_g, 'g', 1, true)}
            ${factRow(T("Kohlenhydrate"), f.kh_g, 'g')}
            ${factRow(T("davon Zucker"), f.zucker_g, 'g', 1, true)}
            ${factRow(T("Ballaststoffe"), f.ballaststoffe_g, 'g')}
            ${factRow(T("Eiweiß"), f.protein_g, 'g')}
            ${factRow(T("Salz"), f.salz_g, 'g', 2)}
          </div>
          <div>
            <h4>${T("Vitamine &amp; Mineralien")}</h4>
            ${f.mikronaehrstoffe ? `<div class="micro-h"><span class="badge ok">${T("deklariert")}</span> ${T("laut Etikett/Hersteller")}</div>${microRows(f.mikronaehrstoffe)}` : ''}
            ${f.mikro_richtwert ? `<div class="micro-h"><span class="badge est">${T("Richtwert")}</span> ${T("typische Tabellenwerte")}</div>${microRows(f.mikro_richtwert)}` : ''}
            ${!f.mikronaehrstoffe && !f.mikro_richtwert ? '<div class="note" style="margin-top:0">'+T("Keine Angaben. Auf dem Etikett nicht deklariert, und für dieses Produkt gibt es keine belastbare Tabellenreferenz.")+"</div>" : ''}
            ${f.notiz ? `<div class="note">${esc(f.notiz)}</div>` : ''}
            ${f.quelle_typ ? `<div class="note">${T("Quelle: {quelle_typ}", {quelle_typ: esc(f.quelle_typ)})}</div>` : ''}
          </div>
          ${buys.length ? `<div class="hist"><div class="micro-h">${T("Einkäufe")}</div>${buys.map(b=>`<div class="row"><span>${esc(fmtDate(b.datum))} · ${esc(b.shop)} · ${esc(b.artikel)}</span><span class="v">${fmt(b.menge,2)} ${esc(b.einheit||'')} · ${eur(b.gesamtpreis)}</span></div>`).join('')}</div>` : ''}
          <div class="facts-actions"><button class="ghost" data-edit="1">${T("Bearbeiten")}</button></div>
        </div>`;
      const head = $('.head', card);
      const toggleOpen = ()=>{ openIds.has(f.id) ? openIds.delete(f.id) : openIds.add(f.id); renderLm(); };
      head.addEventListener('click', toggleOpen);
      head.addEventListener('keydown', e=>{ if(e.target===head && (e.key==='Enter'||e.key===' ')){ e.preventDefault(); toggleOpen(); } });
      $('.xbtn', card).addEventListener('click', e=>{ e.stopPropagation(); setExcluded(f.id, e.currentTarget.dataset.x==='1'); });
      $('[data-edit]', card).addEventListener('click', e=>{ e.stopPropagation(); openLmModal(f.id); });
      const rv = $('.review', card);
      if(rv){
        rv.addEventListener('click', e=>e.stopPropagation());
        rv.addEventListener('keydown', e=>e.stopPropagation());
        $('[data-kat]', rv).addEventListener('change', e=>patchLm(f.id, {kategorie:e.target.value}, `${T("Kategorie: {value}", {value: T(e.target.value)})}`));
        $('[data-ok]', rv).addEventListener('click', ()=>patchLm(f.id, {pruefen:false}, `${T("„{name}\" bestätigt.", {name: f.name})}`));
      }
      list.appendChild(card);
    });
  }
  function factRow(label, v, unit, d, sub){
    const has = hasVal(v);
    return `<div class="row${sub?' sub':''}"><span>${label}</span><span class="v${has?'':' na'}">${has ? fmt(v, d==null?1:d)+' '+unit : T("nicht angegeben")}</span></div>`;
  }
  ['#lmSearch'].forEach(s=>$(s).addEventListener('input', renderLm));
  ['#lmSort','#lmOnlyBought','#lmShowExcl'].forEach(s=>$(s).addEventListener('change', renderLm));

  const KATS = ['Gemüse','Obst','Protein','Milchprodukt','Getreide','Nüsse/Samen','Fett/Öl','Getränk','Süßes/Snack','Sonstiges'];
  async function patchLm(id, patch, msg){
    const f = lebensmittel.find(x=>x.id===id); if(!f) return;
    const old = {}; Object.keys(patch).forEach(k=>old[k]=f[k]);
    Object.assign(f, patch); render(); if(msg) toast(msg);
    if(!db) return;
    try{ await db.doc(`lebensmittel/${id}`).update(patch); }
    catch(e){ console.error(e); Object.assign(f, old); render(); toast(T("Speichern fehlgeschlagen.")); }
  }
  async function setExcluded(id, val){
    const f = lebensmittel.find(x=>x.id===id); if(!f) return;
    f.ausgeschlossen = val; render();
    toast(val ? `${T("„{name}\" ausgeblendet. Über „Ausgeblendete zeigen\" wieder sichtbar.", {name: f.name})}` : `${T("„{name}\" wieder eingeblendet.", {name: f.name})}`);
    if(!db) return;
    const patch = {ausgeschlossen: val}; if(val && f.pruefen){ patch.pruefen=false; f.pruefen=false; }
    try{ await db.doc(`lebensmittel/${id}`).update(patch); }
    catch(e){ console.error(e); f.ausgeschlossen = !val; render(); toast(T("Speichern fehlgeschlagen.")); }
  }

  // ---------- Einkäufe ----------
  function renderEk(){
    const shopSel=$('#ekShopFilter'), datSel=$('#ekDatumFilter');
    const cs=shopSel.value, cd=datSel.value;
    const shops=[...new Set(einkaeufe.map(e=>e.shop).filter(Boolean))].sort();
    const dates=[...new Set(einkaeufe.map(e=>e.datum).filter(Boolean))].sort().reverse();
    shopSel.innerHTML='<option value="">'+T("Alle Läden")+"</option>"+shops.map(s=>`<option value="${esc(s)}">${esc(s)}</option>`).join('');
    datSel.innerHTML='<option value="">'+T("Alle Termine")+"</option>"+dates.map(d=>`<option value="${esc(d)}">${esc(fmtDate(d))}</option>`).join('');
    shopSel.value=shops.includes(cs)?cs:''; datSel.value=dates.includes(cd)?cd:'';

    const items = einkaeufe.filter(e=>(!shopSel.value||e.shop===shopSel.value)&&(!datSel.value||e.datum===datSel.value))
      .sort((a,b)=>(b.datum||'').localeCompare(a.datum||'') || (a.id||'').localeCompare(b.id||''));
    const total = items.reduce((s,e)=>s+(num(e.gesamtpreis)||0),0);
    const perShop={}; items.forEach(e=>{ perShop[e.shop]=(perShop[e.shop]||0)+(num(e.gesamtpreis)||0); });
    const exclIds = new Set(lebensmittel.filter(f=>f.ausgeschlossen).map(f=>f.id));
    const isMine = e=>!exclIds.has(e.lebensmittel_ref);
    const mineItems = items.filter(isMine);
    const mineSum = mineItems.reduce((s,e)=>s+(num(e.gesamtpreis)||0),0);
    $('#ekStats').innerHTML = !loaded.einkaeufe ? T("Lade …") :
      `${T("Summe")} <b>${esc(eur(total))}</b> ${T("· davon für dich")} <b>${esc(eur(mineSum))}</b> · <b>${mineItems.length}</b> ${T("von {length} Positionen für dich", {length: items.length})}`;

    const list=$('#ekList'); list.innerHTML='';
    if(!loaded.einkaeufe){ list.innerHTML='<div class="empty-note">'+T("Lade Einkäufe …")+"</div>"; return; }
    if(!items.length){ list.innerHTML='<div class="empty-note">'+T("Keine Einkäufe im gewählten Filter.")+"</div>"; return; }
    let last=null;
    items.forEach(e=>{
      const key=e.datum+'|'+e.shop;
      if(key!==last){
        const sum = items.filter(x=>x.datum===e.datum&&x.shop===e.shop).reduce((s,x)=>s+(num(x.gesamtpreis)||0),0);
        const h=document.createElement('div'); h.className='group-h';
        h.innerHTML=`<span>${esc(fmtDate(e.datum))} · ${esc(e.shop)}</span><span class="mono">${(BL.i18n && BL.i18n.lang()!=='de') ? eur(sum) : sum.toFixed(2).replace('.',',')+' €'}</span>`;
        list.appendChild(h); last=key;
      }
      const ref = e.lebensmittel_ref ? lebensmittel.find(f=>f.id===e.lebensmittel_ref) : null;
      const excl = ref && ref.ausgeschlossen;
      const row=document.createElement('div'); row.className='ek-row'+(excl?' excl':'');
      row.innerHTML=`<div><div class="nm">${esc(e.artikel)}</div>
          <div class="sub">${fmt(e.menge,2)} ${esc(e.einheit||'')}${ref?` · <a data-ref="${esc(ref.id)}">${esc(ref.name)}</a>${warnBadge(ref)}: ${fmt(ref.kcal,0)} kcal · ${fmt(ref.protein_g)} g P / ${esc(ref.portion||'')}`:" "+T("· keine Nährwerte verknüpft")}${excl?" "+T("· nicht für dich"):''}${e.notiz?' · '+esc(e.notiz):''}</div></div>
        <div class="pr-wrap"><div class="pr">${eur(e.gesamtpreis)}</div>${ref?(excl?`<button class="xbtn restore" data-x="0">${T("Doch für mich")}</button>`:`<button class="xbtn" data-x="1">${T("Nicht für mich")}</button>`):(BL.receipt&&BL.receipt.assignSheet?`<button class="xbtn" data-zuo="1">${T("rcpt.zuordnen")}</button>`:'')}</div>`;
      const zb=$('.xbtn[data-zuo]', row);
      if(zb) zb.addEventListener('click', ()=>{ BL.receipt.assignSheet(BL.nav.root('er'), e).catch(err=>console.warn('Zuordnen', err)); });
      const xb=$('.xbtn[data-x]', row); if(xb) xb.addEventListener('click', ()=>setExcluded(ref.id, xb.dataset.x==='1'));
      const a=$('a[data-ref]', row);
      if(a) a.addEventListener('click', ()=>jumpToFood(a.dataset.ref));
      list.appendChild(row);
    });
  }
  function jumpToFood(id){
    catFilter=''; $('#lmSearch').value=''; openIds.add(id);
    showTab('lebensmittel');
    renderLm();
    const f = lebensmittel.find(x=>x.id===id);
    const card = $$('#lmList .lm-card').find(c=>$('.nm',c).textContent===(f&&f.name));
    if(card) card.scrollIntoView({block:'center'});
  }
  $('#ekShopFilter').addEventListener('change', renderEk);
  $('#ekDatumFilter').addEventListener('change', renderEk);

  // ---------- Vorschläge ----------
  let vsStatus = 'offen';
  const STATUS = [['offen',T("Offen")],['probiere',T("Probiere ich")],['uebernommen',T("Übernommen")],['abgelehnt',T("Nein danke")]];
  const STATUS_LABEL = Object.fromEntries(STATUS);
  const vsOpen = new Set();
  const grpOf = st => (st==='offen'||st==='probiere') ? 'offen' : st;
  function jumpToVs(id){
    const v = vorschlaege.find(x=>x.id===id); if(!v) return;
    vsStatus = grpOf(v.status||'offen'); vsOpen.add(id); showTab('vorschlaege'); renderVs();
    const c = $(`#vsList [data-vsid="${CSS.escape(id)}"]`);
    if(c){ c.scrollIntoView({block:'center'}); c.classList.add('flash'); setTimeout(()=>c.classList.remove('flash'),1600); }
  }
  function renderVs(){
    const bef = vorschlaege.filter(v=>v.typ==='befund').sort((a,b)=>(a.reihenfolge||0)-(b.reihenfolge||0));
    $('#vsBefundBox').querySelector('summary').textContent = `${T("Analyse deines Einkaufs ({length})", {length: bef.length})}`;
    $('#vsBefunde').innerHTML = bef.map(b=>`<div class="befund${/nicht über/i.test(b.titel||'')?' info':''}"><h3>${esc(b.titel)}</h3><p>${esc(b.text)}</p></div>`).join('');

    const vs = vorschlaege.filter(v=>v.typ==='vorschlag');
    const cnt = k => vs.filter(v=>grpOf(v.status||'offen')===k).length;
    const SF = [['offen',T("Offen")],['uebernommen',T("Übernommen")],['abgelehnt',T("Abgelehnt")]];
    const chip = $('#vsChips');
    chip.innerHTML = SF.map(([k,l])=>`<button class="chip${vsStatus===k?' on':''}" data-s="${k}">${esc(l)}<span class="n">${cnt(k)}</span></button>`).join('');
    $$('.chip', chip).forEach(b=>b.addEventListener('click', ()=>{ vsStatus=b.dataset.s; renderVs(); }));

    const list = $('#vsList'); list.innerHTML='';
    if(!loaded.vorschlaege){ list.innerHTML='<div class="empty-note">'+T("Lade …")+"</div>"; return; }
    const items = vs.filter(v=>grpOf(v.status||'offen')===vsStatus)
      .sort((a,b)=>(a.prioritaet||9)-(b.prioritaet||9) || (a.id||'').localeCompare(b.id||''));
    if(!items.length){ list.innerHTML = `<div class="empty-note">${vsStatus==='offen'?T("Nichts offen. Neue Vorschläge kommen, wenn der Nährstoff-Check eine Lücke zeigt."):T("Keine Einträge.")}</div>`; return; }
    // Gruppen: nach Lücke, sonst nach erstem Ziel
    const groups = {};
    items.forEach(v=>{ const g = vsStatus!=='offen' ? '' : v.luecke ? 'Lücke: '+v.luecke : ((v.ziele||[])[0] || 'Sonstiges'); (groups[g]=groups[g]||[]).push(v); });
    const keys = Object.keys(groups).sort((a,b)=>(b.startsWith('Lücke')-a.startsWith('Lücke')) || a.localeCompare(b,'de'));
    keys.forEach(g=>{
      const box = document.createElement('div'); box.className='vx-grp';
      const n = groups[g].length;
      box.innerHTML = g ? `<div class="vx-gh"><b>${esc(g.startsWith('Lücke: ') ? T("Lücke: {luecke}", {luecke: T(g.slice(7))}) : T(g))}</b><span>${T("{n, plural, one {# Option} other {# Optionen}}", {n})}</span></div>` : '';
      groups[g].forEach(v=>box.appendChild(vsRow(v)));
      list.appendChild(box);
    });
  }
  function vsRow(v){
    const f = v.lebensmittel_ref ? lebensmittel.find(x=>x.id===v.lebensmittel_ref) : null;
    const st = v.status||'offen', mm = vsMismatch(v, f);
    const el = document.createElement('div');
    el.className = 'vx'+(vsOpen.has(v.id)?' open':'')+(mm?' nofit':''); el.dataset.vsid = v.id;
    const sub = v.menge_tipp ? esc(v.menge_tipp) : (st==='probiere' ? T("probiere ich gerade") : '');
    const acts = grpOf(st)==='offen'
      ? `<button class="yes" data-s="uebernommen">${T("Übernehmen")}</button><button data-s="abgelehnt">${T("Nein")}</button>`
      : `<button data-s="offen" title="${T("Zurück auf offen")}">${T("↺ offen")}</button>`;
    el.innerHTML = `<div class="vx-row"><span class="vx-dot p${v.prioritaet||3}" title="${T("Priorität {x}", {x: ['',T("hoch"),T("mittel"),T("niedrig")][v.prioritaet||3]})}"></span>
      <div class="vx-t" role="button" tabindex="0" aria-expanded="${vsOpen.has(v.id)}">${esc(v.titel)}${mm?` <span class="badge warn vx-nofit" title="${esc(mm.map(w=>w.text).join('; '))}">${esc(mm[0].text)}${mm.length>1?' +'+(mm.length-1):''}</span>`:''}${sub?`<small>${sub}</small>`:''}</div>
      <div class="vx-act">${acts}</div></div>
      <div class="vx-more">${mm?`<div class="qk-warns">${mm.map(w=>`<div class="qk-warn ${w.k}${w.sicher===false?' vermutet':''}">${esc(w.text)}</div>`).join('')}</div>`:''}${esc(v.grund||'')}
        ${v.ersetzt?`<br><b>${T("Statt:")}</b> ${esc(v.ersetzt)}`:''}
        ${f?`<br><b>${esc(f.name)}</b> ${T("pro {portion}: {kcal} kcal · {protein_g} g P ·", {portion: esc(f.portion||''), kcal: fmt(f.kcal,0), protein_g: fmt(f.protein_g)})} <a class="lnk" data-ref="${esc(f.id)}" style="color:var(--accent);cursor:pointer;text-decoration:underline">${T("alle Werte")}</a>`:''}
        ${v.entfallen_grund?`<br><i>${T("Entfällt: {entfallen_grund}", {entfallen_grund: esc(v.entfallen_grund)})}</i>`:''}
        ${v.mahlzeit?mealPropDetails(v):''}
        ${v.mahlzeit && st!=='uebernommen'?`<div class="prop-actions"><button class="primary" data-apply="1">${T("In meinen Tag übernehmen")}</button></div>`:''}
      </div>`;
    const t = $('.vx-t', el);
    const tog = ()=>{ vsOpen.has(v.id) ? vsOpen.delete(v.id) : vsOpen.add(v.id); el.classList.toggle('open'); t.setAttribute('aria-expanded', vsOpen.has(v.id)); };
    t.addEventListener('click', tog);
    t.addEventListener('keydown', e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); tog(); } });
    $$('.vx-act button', el).forEach(b=>b.addEventListener('click', ()=>setVsStatus(v.id, b.dataset.s)));
    const ap = $('[data-apply]', el); if(ap) ap.addEventListener('click', ()=>applyMealProp(v.id));
    const a = $('a.lnk', el); if(a) a.addEventListener('click', ()=>{ $('#lmOnlyBought').checked=false; jumpToFood(a.dataset.ref); });
    return el;
  }
  async function setVsStatus(id, status){
    const v = vorschlaege.find(x=>x.id===id); if(!v || v.status===status) return;
    v.status = status; render();
    if(!db) return;
    try{ await db.doc(`vorschlaege/${id}`).update({status}); toast(T("Gespeichert.")); }
    catch(e){ console.error(e); toast(T("Speichern fehlgeschlagen.")); }
  }

  // ---------- Mein Tag ----------
  function portionBase(f){
    const p = String(f && f.portion || '');
    let m = p.match(/^\s*(\d+(?:[.,]\d+)?)\s*(g|ml)\b/i);
    if(m) return {base:parseFloat(m[1].replace(',','.')), unit:m[2].toLowerCase()};
    m = p.match(/^\s*1\s*(Stück|TL|EL)\b/i);
    return {base:1, unit: m ? m[1] : T("Portion")};
  }
  const fmtAmt = v => (Math.round(v*10)/10).toLocaleString(LOC());
  function itemNut(it){
    const f = lebensmittel.find(x=>x.id===it.ref); if(!f) return null;
    const fac = it.f||0;
    return {f, kcal:(num(f.kcal)||0)*fac, p:(num(f.protein_g)||0)*fac, fac};
  }
  function saveTag(){
    if(!db || !beispieltag) return;
    const t = beispieltag, id = t.id, snap = snapOf(t), before = saved[id];
    const data = {}; Object.keys(t).forEach(k=>{ if(k!=='id') data[k]=t[k]; });
    saved[id] = snap; if(cur[id]===undefined) cur[id] = snap; updateEditBar();
    db.doc(`beispieltag/${id}`).set(data).then(()=>toast(T("Gespeichert."))).catch(e=>{ console.error(e); saved[id] = before; toast(T("Speichern fehlgeschlagen.")); render(); });
  }
  function mealPropDetails(v){
    const rows = (v.mahlzeit.items||[]).map(it=>{ const f=lebensmittel.find(x=>x.id===it.ref); return f?`${esc(it.label||'')} ${esc(f.name.replace(/\s*\(.*?\)\s*/g,' ').trim())}`:''; }).filter(Boolean);
    const adj = (v.anpassen||[]).map(a=>{ const f=lebensmittel.find(x=>x.id===a.ref); return `${T("{mahlzeit}: {x} auf {x2}", {mahlzeit: esc(a.mahlzeit), x: f?esc(f.name.replace(/\s*\(.*?\)\s*/g,' ').trim()):esc(a.ref), x2: a.f?esc(a.label||''):T("0 (entfernen)")})}`; });
    let kc=0, pr=0; (v.mahlzeit.items||[]).forEach(it=>{ const n=itemNut(it); if(n){ kc+=n.kcal; pr+=n.p; } });
    return `<div class="prop-items"><b>${esc(mealNm(v.mahlzeit.name))}${v.mahlzeit.zeit?' · '+esc(v.mahlzeit.zeit):''}</b> (${fmt(kc,0)} kcal · ${fmt(pr)} g P): ${rows.join(', ')}${adj.length?`<br>${T("Außerdem: {x}", {x: adj.join('; ')})}`:''}</div>`;
  }
  async function applyMealProp(id){
    const v = vorschlaege.find(x=>x.id===id); if(!v || !v.mahlzeit || !beispieltag) return;
    const ms = beispieltag.mahlzeiten = beispieltag.mahlzeiten || [];
    const neu = JSON.parse(JSON.stringify(v.mahlzeit));
    const idx = ms.findIndex(m=>(neu.slot && m.slot===neu.slot) || (m.name||'').toLowerCase()===(neu.name||'').toLowerCase());
    if(idx>=0){ if(!neu.zeit) neu.zeit = ms[idx].zeit||''; ms[idx] = neu; } else ms.push(neu);
    (v.anpassen||[]).forEach(a=>{
      const m = ms.find(x=>x.slot===a.mahlzeit || (x.name||'').toLowerCase()===(a.mahlzeit||'').toLowerCase()); if(!m) return;
      const k = (m.items||[]).findIndex(it=>it.ref===a.ref); if(k<0) return;
      if(!a.f) m.items.splice(k,1); else { m.items[k].f = a.f; m.items[k].label = a.label || m.items[k].label; }
    });
    touchTag(); saveTag();
    await setVsStatus(id, 'uebernommen');
    showTab('tag'); toast(`${T("„{name}\" übernommen – dein Tag ist aktualisiert.", {name: neu.name})}`);
  }
  const MAIN_SLOTS = [['smoothie',T("Morgen-Smoothie")],['fruehstueck',T("Frühstück")],['mittag',T("Mittagessen")],['abend',T("Abendessen")]];
  const SNACK_SLOTS = [['snack_fruehstueck',T("zum Frühstück")],['snack_mittag',T("zum Mittagessen")],['snack_abend',T("zum Abendessen")]];
  /* Anzeigenamen der Slots (übersetzt); gespeichert wird immer der deutsche Name (SLOT_DE), damit die Daten nicht von der Sprache abhängen */
  const SLOT_NAMES = Object.fromEntries([...MAIN_SLOTS, ...SNACK_SLOTS.map(([k,n])=>[k,T("Snack {n}", {n: n})])]);
  const SLOT_DE = {smoothie:'Morgen-Smoothie', fruehstueck:'Frühstück', mittag:'Mittagessen', abend:'Abendessen', snack_fruehstueck:'Snack zum Frühstück', snack_mittag:'Snack zum Mittagessen', snack_abend:'Snack zum Abendessen'};
  /* Standardnamen von Mahlzeiten aus den Daten anzeigen (eigene Namen bleiben unverändert) */
  function mealNm(n){ n = String(n||''); if(n==='Morgen-Smoothie'||n==='Frühstück'||n==='Mittagessen'||n==='Abendessen') return T(n); const m = /^Snack (zum (?:Frühstück|Mittagessen|Abendessen))$/.exec(n); return m ? T("Snack {n}", {n: T(m[1])}) : n; }
  function slotMeal(k){
    const ms = beispieltag.mahlzeiten = beispieltag.mahlzeiten || [];
    let m = ms.find(x=>x.slot===k);
    if(!m){ m = {slot:k, name:SLOT_DE[k]||k, zeit:'', items:[]}; ms.push(m); }
    m.items = m.items || [];
    return m;
  }
  let foodOpts = '', foodList = [];
  const normQ = t => String(t||'').toLowerCase().replace(/ä/g,'ae').replace(/ö/g,'oe').replace(/ü/g,'ue').replace(/ß/g,'ss');
  function slotBody(k){
    const m = slotMeal(k);
    let mk=0, mp=0;
    const rows = m.items.map((it,j)=>{
      const n = itemNut(it);
      if(!n) return `<div class="it" data-i="${j}"><button type="button" class="grip" data-grip title="${T("Ziehen zum Verschieben")}" aria-label="${T("{name} verschieben", {name: esc(it.ref)})}">⠿</button><span>${esc(it.label||'')} ${esc(it.ref)} <span class="badge guess">${T("fehlt")}</span></span><span></span><span></span><button class="del" data-del="${j}" aria-label="${T("Entfernen")}">×</button></div>`;
      mk+=n.kcal; mp+=n.p;
      const pb = portionBase(n.f);
      return `<div class="it" data-i="${j}"><button type="button" class="grip" data-grip title="${T("Ziehen zum Verschieben")}" aria-label="${T("{name} verschieben", {name: esc(n.f.name)})}">⠿</button><span>${esc(n.f.name)}</span>
        <label class="amt"><input type="number" inputmode="decimal" min="0" step="any" value="${fmtAmt(n.fac*pb.base).replace(/\./g,'').replace(',','.')}" data-amt="${j}" aria-label="${T("Menge {name}", {name: esc(n.f.name)})}">${esc(pb.unit)}</label>
        <span class="nut">${fmt(n.kcal,0)} kcal · ${fmt(n.p)} g P</span>
        <button class="del" data-del="${j}" aria-label="${T("{name} entfernen", {name: esc(n.f.name)})}" title="${T("Entfernen")}">×</button></div>`;
    }).join('');
    return {m, mk, mp, html:`<div class="drop" data-slot="${k}">${rows || ('<div class="empty-note">'+T("Leer – Lebensmittel hierher ziehen oder unten hinzufügen.")+"</div>")}</div>
      <div class="add-row"><div class="picker"><input type="search" data-q placeholder="${T("+ Lebensmittel suchen, z. B. Weizenkeime")}" aria-label="${T("Lebensmittel suchen")}" autocomplete="off"><div class="pick-list" hidden></div></div><input type="number" inputmode="decimal" min="0" step="any" placeholder="${T("Menge")}" data-addamt aria-label="${T("Menge")}"><button class="ghost" data-addbtn>${T("Hinzufügen")}</button></div>`};
  }
  function bindSlot(el, k){
    const m = slotMeal(k);
    const z = $('[data-zeit]', el); if(z) z.addEventListener('change', e=>{ m.zeit = e.target.value; touchTag(); render(); });
    $$('[data-amt]', el).forEach(inp=>inp.addEventListener('change', ()=>{
      const j = +inp.dataset.amt, it = m.items[j], f = it && lebensmittel.find(x=>x.id===it.ref); if(!f) return;
      const pb = portionBase(f), v = parseFloat(String(inp.value).replace(',','.'));
      if(isNaN(v) || v<0){ render(); return; }
      if(v===0) m.items.splice(j,1); else { it.f = v/pb.base; it.label = `${fmtAmt(v)} ${pb.unit}`; }
      touchTag(); render();
    }));
    $$('[data-del]', el).forEach(b=>b.addEventListener('click', ()=>{ m.items.splice(+b.dataset.del,1); touchTag(); render(); }));
    $$('[data-grip]', el).forEach(g=>{
      g.addEventListener('pointerdown', e=>{ const row=g.closest('.it'); startDrag(e, k, +row.dataset.i, row); });
      g.addEventListener('keydown', e=>{ if(e.key==='ArrowUp' || e.key==='ArrowDown'){ e.preventDefault(); moveByKey(k, +g.closest('.it').dataset.i, e.key==='ArrowUp' ? -1 : 1); } });
    });
    const q = $('[data-q]', el), list = $('.pick-list', el), amt = $('[data-addamt]', el);
    let picked = null;
    const choose = f=>{ picked = f; q.value = f.name; list.hidden = true; amt.placeholder = T("Menge in {unit}", {unit: portionBase(f).unit}); amt.focus(); };
    const hits = ()=>{ const t = normQ(q.value); return t ? foodList.filter(f=>normQ(f.name+' '+(f.kategorie||'')).includes(t)).slice(0,8) : []; };
    q.addEventListener('input', ()=>{
      picked = null;
      const h = hits();
      list.innerHTML = h.length ? h.map(f=>`<button type="button" data-pick="${esc(f.id)}"><span>${esc(f.name)}</span><small>${fmt(f.kcal,0)} kcal · ${fmt(f.protein_g)} g P / ${esc(f.portion||'')}</small></button>`).join('')
        : (q.value.trim() ? '<div class="pick-empty">'+T("Nichts gefunden. Neue Lebensmittel legst du unter „Lebensmittel → + Neu\" an.")+"</div>" : '');
      list.hidden = !q.value.trim();
      $$('[data-pick]', list).forEach(b=>b.addEventListener('mousedown', e=>{ e.preventDefault(); choose(lebensmittel.find(x=>x.id===b.dataset.pick)); }));
    });
    q.addEventListener('keydown', e=>{ if(e.key==='Enter'){ const h = hits(); if(h.length){ e.preventDefault(); choose(h[0]); } } if(e.key==='Escape') list.hidden = true; });
    q.addEventListener('blur', ()=>setTimeout(()=>{ list.hidden = true; }, 150));
    const add = ()=>{
      let f = picked; if(!f){ const h = hits(); if(h.length===1) f = h[0]; }
      if(!f){ toast(T("Erst ein Lebensmittel aus der Liste wählen.")); q.focus(); return; }
      const pb = portionBase(f); let v = parseFloat(String(amt.value).replace(',','.'));
      if(isNaN(v) || v<=0) v = pb.unit==='g'||pb.unit==='ml' ? 100 : 1;
      m.items.push({ref:f.id, f:v/pb.base, label:`${fmtAmt(v)} ${pb.unit}`});
      touchTag(); render();
    };
    $('[data-addbtn]', el).addEventListener('click', add);
    amt.addEventListener('keydown', e=>{ if(e.key==='Enter') add(); });
  }

  // Drag & Drop (Pointer Events: Maus + Touch)
  let drag = null;
  function startDrag(e, slot, idx, row){
    if(e.button!==undefined && e.button!==0) return;
    e.preventDefault();
    const r = row.getBoundingClientRect();
    const ghost = row.cloneNode(true); ghost.classList.add('ghost');
    ghost.style.width = r.width+'px'; ghost.style.left = r.left+'px'; ghost.style.top = r.top+'px';
    document.body.appendChild(ghost); document.body.classList.add('dragging');
    row.classList.add('dragging');
    drag = {slot, idx, ghost, dx:e.clientX-r.left, dy:e.clientY-r.top, target:null, pos:null, y:e.clientY};
    window.addEventListener('pointermove', onDragMove);
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);   /* Z-2: Abbruch (Systemgeste, Anruf) verwirft den Zug, nichts wird abgelegt */
    drag.x = e.clientX;
    drag.timer = setInterval(()=>{ if(!drag) return; let d=0; if(drag.y<80) d=-16; else if(drag.y>window.innerHeight-80) d=16; if(d){ window.scrollBy(0,d); hitTest(); } }, 16);
  }
  function clearMarks(){ $$('.drop.over, .drop.ins-end').forEach(d=>d.classList.remove('over','ins-end')); $$('.it.ins').forEach(r=>r.classList.remove('ins')); }
  function onDragMove(e){
    if(!drag) return;
    drag.y = e.clientY; drag.x = e.clientX;
    drag.ghost.style.left = (e.clientX-drag.dx)+'px'; drag.ghost.style.top = (e.clientY-drag.dy)+'px';
    hitTest();
  }
  function hitTest(){
    if(!drag) return;
    const e = {clientX:drag.x, clientY:drag.y};
    const el = document.elementFromPoint(e.clientX, e.clientY);
    clearMarks();
    const zone = el && el.closest && el.closest('.drop');
    if(!zone){ drag.target = null; return; }
    zone.classList.add('over'); drag.target = zone.dataset.slot;
    const rows = $$('.it', zone).filter(r=>!r.classList.contains('ghost'));
    let pos = rows.length;
    for(let i=0;i<rows.length;i++){ const rr = rows[i].getBoundingClientRect(); if(e.clientY < rr.top+rr.height/2){ pos = i; break; } }
    drag.pos = pos;
    if(pos<rows.length) rows[pos].classList.add('ins'); else zone.classList.add('ins-end');
  }
  function endDrag(ev){
    if(!drag) return;
    const d = drag; drag = null;
    if(ev && ev.type === 'pointercancel'){ d.target = null; d.pos = null; }
    clearInterval(d.timer);
    window.removeEventListener('pointermove', onDragMove);
    window.removeEventListener('pointerup', endDrag);
    window.removeEventListener('pointercancel', endDrag);
    d.ghost.remove(); document.body.classList.remove('dragging'); clearMarks();
    if(d.target!=null && beispieltag){
      const from = slotMeal(d.slot), to = slotMeal(d.target);
      let pos = d.pos==null ? to.items.length : d.pos;
      if(from===to && d.idx<pos) pos--;
      if(!(from===to && pos===d.idx) && from.items[d.idx]){
        const [it] = from.items.splice(d.idx,1);
        to.items.splice(pos,0,it);
        touchTag();
        if(from!==to){ const f = lebensmittel.find(x=>x.id===it.ref); toast(`${f?f.name:T("Eintrag")} → ${SLOT_NAMES[d.target]}`); }
      }
    }
    render();
  }

  /* Griff per Tastatur: ↑/↓ verschiebt das Lebensmittel um eine Stelle, am Rand in die vorige bzw. nächste Mahlzeit (Rückgängig über die Leiste unten) */
  function moveByKey(slot, idx, dir){
    if(!beispieltag) return;
    const order = [...MAIN_SLOTS, ...SNACK_SLOTS].map(x => x[0]);
    const from = slotMeal(slot); if(!from.items[idx]) return;
    let to = slot, pos = idx + dir;
    if(pos < 0 || pos >= from.items.length){
      const si = order.indexOf(slot) + dir; if(si < 0 || si >= order.length) return;
      to = order[si]; pos = dir < 0 ? slotMeal(to).items.length : 0;
    }
    const [it] = from.items.splice(idx, 1); slotMeal(to).items.splice(pos, 0, it);
    touchTag(); kbFocus = {slot: to, i: pos};
    if(to !== slot){ const f = lebensmittel.find(x=>x.id===it.ref); toast(`${f?f.name:T("Eintrag")} → ${SLOT_NAMES[to]}`); }
    render();
    if(kbFocus){ const z = $(`.drop[data-slot="${kbFocus.slot}"] .it[data-i="${kbFocus.i}"] [data-grip]`); if(z) z.focus(); kbFocus = null; }
  }
  let kbFocus = null;
  function renderTag(){
    if(drag) return; // während des Ziehens nicht neu aufbauen
    updateEditBar();
    const box = $('#tagMeals'), meters = $('#tagMeters'), props = $('#tagProps');
    const chips = $('#tagChips');
    if(loaded.beispieltag) chips.innerHTML = beispieltagList.map(t=>`<button type="button" class="chip${t.id===activeTagId?' on':''}" data-tagid="${esc(t.id)}">${esc(vorlageName(t))}</button>`).join('');
    $$('[data-tagid]', chips).forEach(b=>b.addEventListener('click', ()=>{
      activeTagId = b.dataset.tagid;
      try{ localStorage.setItem('ernaehrung_activeTag', activeTagId); }catch(e){}
      syncActiveTag(); render();
    }));
    if(loaded.beispieltag && loaded.lebensmittel && !beispieltag){ box.innerHTML = '<div class="empty-note">'+T("Noch kein typischer Tag angelegt. Importiere deine Daten (Mehr → Sicherung & Import) oder lass dir vom Coach einen Tag zusammenstellen.")+'<div><button type="button" class="ghost" data-go-import>'+T("Sicherung & Import")+"</button></div></div>"; meters.innerHTML=''; props.innerHTML='';
      const gi = box.querySelector('[data-go-import]'); if(gi) gi.addEventListener('click', ()=>BL.nav.go('import'));
      return; }
    if(!beispieltag || !loaded.lebensmittel){ box.innerHTML = '<div class="empty-note">'+T("Lade …")+"</div>"; meters.innerHTML=''; props.innerHTML=''; return; }
    { const eb = $('#tagEditBtn span'); if(eb) eb.textContent = beispieltag.id === 'standard' ? T("ernaehrung2.pl.edit") : T("ernaehrung2.pl.edit.name", {name: tagName(beispieltag)});
      const ms = macroSum(allItems(beispieltag)).sum, sub = $('#tagSub'); const zk = tagZiel(beispieltag,'ziel_kcal'), zp = tagZiel(beispieltag,'ziel_protein');
      /* D3 T (S-4): Antwort-Satz „Standardtag: 2.384 kcal.“ bzw. Name der Vorlage; die Unterzeile mit dem Ziel bleibt */
      const ps = BL.ernaehrung.planSatz({istStandard: beispieltag.id === 'standard', name: tagName(beispieltag), kcal: num(ms.kcal)});
      /* PB-8: „Vorlage Standardtag: 2.384 kcal (Ziel 2.300)“ – derselbe Name wie in Chips und Protokoll-Leiste */
      $('#tagHeading').textContent = (ps.art === 'standard' || ps.art === 'vorlage') && zk > 0
        ? T("er.pl.satz.vorlage", {name: satzName(beispieltag), kcal: fmt(ps.p.kcal, 0), z: fmt(zk, 0)}) : T(ps.key, satzP(ps.p));
      if(sub) sub.textContent = T("ernaehrung2.pl.sub", {kcal: fmt(num(ms.kcal) || 0, 0), z: fmt(zk, 0), protein: fmt(zp, 0)}); }
    const open = vorschlaege.filter(v=>v.typ==='vorschlag' && v.mahlzeit && ['offen','probiere'].includes(v.status||'offen'));
    props.innerHTML = open.map(v=>`<div class="prop" data-pid="${esc(v.id)}"><h3>${T("Vorschlag: {titel}", {titel: esc(v.titel)})}</h3><p>${esc(v.grund||'')}</p>${mealPropDetails(v)}
      <div class="prop-actions"><button class="primary" data-apply>${T("Übernehmen")}</button><button class="ghost" data-no>${T("Nein danke")}</button></div></div>`).join('');
    $$('.prop', props).forEach(el=>{
      $('[data-apply]', el).addEventListener('click', ()=>applyMealProp(el.dataset.pid));
      $('[data-no]', el).addEventListener('click', ()=>setVsStatus(el.dataset.pid, 'abgelehnt'));
    });

    foodList = lebensmittel.filter(f=>!f.ausgeschlossen).sort((a,b)=>(a.name||'').localeCompare(b.name||'','de'));
    foodOpts = foodList
      .map(f=>`<option value="${esc(f.id)}">${esc(f.name)}</option>`).join('');
    box.innerHTML = '';
    MAIN_SLOTS.forEach(([k,label])=>{
      const b = slotBody(k);
      const el = document.createElement('div'); el.className = 'meal';
      el.innerHTML = `<div class="meal-h"><input type="time" value="${esc(b.m.zeit||'')}" data-zeit aria-label="${T("Uhrzeit {label}", {label: esc(label)})}"><span class="ttl">${esc(label)}</span><span class="nut">${fmt(b.mk,0)} kcal · ${fmt(b.mp)} g P</span></div>${b.html}`;
      bindSlot(el, k); box.appendChild(el);
    });
    const sn = document.createElement('div'); sn.className = 'meal';
    let sk=0, sp=0; const subs = SNACK_SLOTS.map(([k,label])=>{ const b = slotBody(k); sk+=b.mk; sp+=b.mp; return {k,label,b}; });
    sn.innerHTML = '<div class="meal-h"><span class="ttl">'+T("Snacks")+'</span><span class="nut">'+fmt(sk,0)+" kcal · "+fmt(sp)+" g P</span></div>"+subs.map(({k,label,b})=>`<div class="snack-sub" data-sub="${k}"><div class="meal-h"><input type="time" value="${esc(b.m.zeit||'')}" data-zeit aria-label="${T("Uhrzeit Snack {label}", {label: esc(label)})}"><span class="ttl">${esc(label)}</span><span class="nut">${fmt(b.mk,0)} kcal · ${fmt(b.mp)} g P</span></div>${b.html}</div>`).join('');
    subs.forEach(({k})=>bindSlot($(`[data-sub="${k}"]`, sn), k));
    box.appendChild(sn);

    // Summe über alle Slots (auch Altdaten ohne Slot)
    const tot = {kcal:0, protein_g:0, ballaststoffe_g:0, ges_fett_g:0};
    (beispieltag.mahlzeiten||[]).forEach(m=>(m.items||[]).forEach(it=>{ const n=itemNut(it); if(n) Object.keys(tot).forEach(k=>tot[k]+=(num(n.f[k])||0)*n.fac); }));
    const meter = (label, v, target, unit, max) => {
      const pct = Math.min(100, v/target*100);
      return `<div class="meter"><div class="lbl"><span>${label}</span><span class="mono"><b>${fmt(v,0)}</b> / ${max?'max. ':''}${fmt(target,0)} ${unit}</span></div><div class="track"><div class="fill" style="width:${pct}%;${max && v>target*1.05?'background:var(--danger)':''}"></div></div></div>`;
    };
    const supp = suppText(beispieltag.supplements);
    const zK = tagZiel(beispieltag,'ziel_kcal'), zP = tagZiel(beispieltag,'ziel_protein'), zB = tagZiel(beispieltag,'ziel_ballaststoffe'), zG = tagZiel(beispieltag,'ziel_ges_fett');
    let fenster = '';
    if(Array.isArray(beispieltag.essensfenster) && beispieltag.essensfenster.length===2){
      const zs = (beispieltag.mahlzeiten||[]).filter(m=>(m.items||[]).length && m.zeit).map(m=>m.zeit).sort();
      if(zs.length){ const [wa, wb] = beispieltag.essensfenster; const okF = zs[zs.length-1] <= wb && zs[0] >= wa;
        fenster = `<div class="note">${T("Essensfenster: {x}–{x2} Uhr · Ziel {wa}–{wb} Uhr ·", {x: esc(zs[0]), x2: esc(zs[zs.length-1]), wa: esc(wa), wb: esc(wb)})} <b>${okF?T("eingehalten"):T("nicht eingehalten")}</b></div>`; }
    }
    meters.innerHTML = `<div class="meters" style="margin-top:0;padding-top:0;border-top:none">${meter(T("Kalorien"), tot.kcal, zK, 'kcal', true)}${meter(T("Protein"), tot.protein_g, zP, 'g')}${meter(T("Ballaststoffe"), tot.ballaststoffe_g, zB, 'g')}${meter(T("Gesättigte Fette"), tot.ges_fett_g, zG, 'g', true)}</div>
      <div class="note">${T("Ziele ({beispieltag}): ca. {zK} kcal, ≥ {zP} g Protein, ≥ {zB} g Ballaststoffe, gesättigte Fette ≈ max. {zG} g. Tägliche Supplements im Check: {supp}.{x}", {beispieltag: esc(tagName(beispieltag)), zK: fmt(zK,0), zP: fmt(zP,0), zB: fmt(zB,0), zG: fmt(zG,0), supp: esc(supp||T("keine")), x: (beispieltag.hinweis ? ' ' + esc(beispieltag.hinweis) : '') + (beispieltag.quelle_datum ? ' ' + T("Vorlage aus dem Tag vom {d}.", {d: esc(fmtDate(beispieltag.quelle_datum))}) : '')})}</div>${fenster}`;
  }

  // ---------- Nährstoff-Check ----------
  // Vitamin E und Jod: DGE 2025 (Schätzwert 8 mg α-Tocopherol bzw. 150 µg, für Frauen und Männer gleich).
  // Referenzwerte: DGE (Männer 25–<51 J., ref; Frauen 25–<51 J., rw, nur bei Geschlecht w), EPA+DHA nach EFSA; Protein = dein Ziel.
  const NUTR = [
    {k:'Vitamin D', u:'µg', ref:20, rw:20, rx:/^vitamin d(?:2|3)?(?![a-z0-9])/i, note:'bei fehlender Eigensynthese (Winter, Büro ohne Tageslicht)'},
    {k:'Jod', u:'µg', ref:150, rw:150, rx:/^jod/i, note:'Jodgehalt von Milchprodukten schwankt stark'},
    {k:'Zink', u:'mg', ref:14, rw:8, rx:/^zink/i, note:'Wert für mittlere Phytatzufuhr; pflanzenbetont eher 16 mg', noteW:'er.q.note.zink_w'},
    {k:'Vitamin E', u:'mg', ref:8, rw:8, rx:/^vitamin e(?![a-z0-9])/i},
    {k:'Eisen', u:'mg', ref:11, rw:16, rx:/^eisen/i, note:'pflanzliches Eisen ist schlechter verfügbar'},
    {k:'Magnesium', u:'mg', ref:350, rw:300, rx:/^magnesium/i},
    {k:'Calcium', u:'mg', ref:950, rw:950, rx:/^calcium/i},
    {k:'Kalium', u:'mg', ref:4000, rw:4000, rx:/^kalium/i},
    {k:'Selen', u:'µg', ref:70, rw:60, rx:/^selen/i},
    {k:'Folat', u:'µg', ref:300, rw:300, rx:/^fol(?:at|s[äa]e?ure)/i},
    {k:'Vitamin A', u:'µg', ref:850, rw:700, rx:/^vitamin a(?![a-z0-9])/i},
    {k:'Vitamin B2', u:'mg', ref:1.4, rw:1.1, rx:/^vitamin b2(?![0-9])|^riboflavin/i},
    {k:'Vitamin B12', u:'µg', ref:4, rw:4, rx:/^vitamin b12(?![0-9])|^cobalamin/i},
    {k:'Vitamin C', u:'mg', ref:110, rw:95, rx:/^vitamin c(?![a-z0-9])/i},
    {k:'Vitamin K', u:'µg', ref:70, rw:60, rx:/^vitamin k(?:1|2)?(?![a-z0-9])/i},
    {k:'EPA+DHA', u:'mg', ref:250, rw:250, rx:/^epa/i},
  ];
  // Körperdepots: 2 = großes Depot (Monate–Jahre), 1 = kleineres Depot (Wochen–Monate). Ohne Eintrag: kaum Speicher, täglich zuführen.
  const DEPOT = {
    'Vitamin B12':[2,'Leberspeicher, reicht Jahre'],
    'Vitamin A':[2,'Leberspeicher, reicht Monate bis Jahre (Obergrenze beachten)'],
    'Eisen':[2,'Ferritin/Leber/Mark, reicht Monate bis Jahre'],
    'Calcium':[2,'Knochen, Blutspiegel wird daraus konstant gehalten'],
    'Vitamin D':[1,'Fett/Leber, reicht Wochen bis Monate'],
    'Vitamin E':[1,'Fettgewebe, reicht Wochen bis Monate'],
    'Folat':[1,'Leber, reicht Wochen bis Monate'],
    'Jod':[1,'Schilddrüse, reicht Wochen bis Monate'],
    'Magnesium':[1,'Knochen/Muskel, reicht Wochen'],
    'EPA+DHA':[1,'Fettgewebe/Zellmembranen, Wochen bis Monate']
  };
  const NINFO = {"Vitamin D": {"ul": "Obergrenze (EFSA): 100 µg/Tag", "w": "Hilft bei der Calcium-Aufnahme, stärkt Knochen und Muskeln und unterstützt das Immunsystem.", "m": "Schwache Knochen (Knochenerweichung), Muskelschwäche, mehr Infekte. Im Winter und bei Büroalltag ohne Tageslicht oft zu niedrig.", "z": "Nur über hochdosierte Präparate möglich: zu viel Calcium im Blut, Übelkeit, Nierensteine, Nierenschäden.", "d": "Deine D3-Tablette liefert 50 µg (2000 IE)."}, "Jod": {"ul": "Obergrenze (EFSA): 600 µg/Tag", "w": "Baustein der Schilddrüsenhormone, die Stoffwechsel, Energie und Temperatur steuern.", "m": "Kropf, Schilddrüsenunterfunktion, Müdigkeit, Frieren, Gewichtszunahme.", "z": "Schilddrüsenüberfunktion oder -entzündung, vor allem bei Vorerkrankung. Algen und Kelp schwanken im Jodgehalt extrem."}, "Zink": {"ul": "Obergrenze (EFSA): 25 mg/Tag", "w": "Wichtig für Immunsystem, Wundheilung, Haut, Eiweißstoffwechsel und über 300 Enzyme.", "m": "Mehr Infekte, schlechte Wundheilung, Hautprobleme, Haarausfall, Geschmacksverlust. Phytate in Vollkorn und Hülsenfrüchten senken die Aufnahme.", "z": "Übelkeit. Dauerhaft über 25 mg verdrängt Kupfer, das kann zu Kupfermangel und Blutarmut führen."}, "Vitamin E": {"ul": "Obergrenze (EFSA): 300 mg/Tag", "w": "Zellschutz (Antioxidans), schützt v. a. Fettsäuren in den Zellmembranen.", "m": "Selten. Nur bei Fettverwertungsstörungen: Nerven- und Muskelprobleme.", "z": "Nur über hochdosierte Präparate: erhöhte Blutungsneigung."}, "Eisen": {"ul": "Obergrenze: nicht fest festgelegt, ab ca. 45 mg/Tag Magen-Darm-Beschwerden", "w": "Transportiert Sauerstoff im Blut (Hämoglobin) und ist wichtig für den Energiestoffwechsel.", "m": "Müdigkeit, Blässe, Leistungsabfall, Haarausfall, Blutarmut. Pflanzliches Eisen wird schlechter aufgenommen, Vitamin C dazu hilft.", "z": "Übelkeit, Verstopfung. Dauerhaft zu viel belastet Leber und Herz.", "d": "Unter Testosteron steigt der Hämatokrit, deshalb Eisen nur nach Ferritin-Messung erhöhen."}, "Magnesium": {"ul": "Obergrenze nur für Präparate (EFSA): 250 mg/Tag", "w": "Wichtig für Muskeln und Nerven, Energiestoffwechsel und Schlaf.", "m": "Muskelkrämpfe, Zuckungen, Müdigkeit, in schweren Fällen Herzrhythmusstörungen.", "z": "Aus Nahrung unbedenklich. Präparate über 250 mg auf einmal führen zu Durchfall. Bei Nierenschwäche kann Magnesium gefährlich werden."}, "Calcium": {"ul": "Obergrenze (EFSA): 2.500 mg/Tag", "w": "Baut Knochen und Zähne, wichtig für Muskeln, Nerven und Blutgerinnung.", "m": "Über Jahre sinkt die Knochendichte (Osteoporose). Der Blutwert bleibt lange normal, weil der Körper aus dem Knochen nachliefert.", "z": "Verstopfung, Nierensteine, hemmt die Aufnahme von Eisen und Zink. Hohe Präparat-Dosen sind für Herz und Gefäße umstritten."}, "Kalium": {"ul": "Keine Obergrenze festgelegt (Nahrung)", "w": "Reguliert Blutdruck, Muskeln, Nerven und Herzrhythmus.", "m": "Muskelschwäche, Krämpfe, Herzrhythmusstörungen. Dauerhaft wenig Kalium fördert Bluthochdruck.", "z": "Aus Nahrung bei gesunden Nieren kein Problem. Bei Nierenschwäche oder Kaliumpräparaten drohen Herzrhythmusstörungen."}, "Selen": {"ul": "Obergrenze (EFSA): 255 µg/Tag", "w": "Nötig für die Schilddrüsenhormone, Schutz-Enzyme und das Immunsystem.", "m": "Müdigkeit, Infektanfälligkeit, Schilddrüsenprobleme.", "z": "Selenvergiftung: Haarausfall, brüchige Nägel, Knoblauchgeruch im Atem, Nervenschäden.", "d": "Eine Paranuss schwankt zwischen 50 und 100 µg. Nicht mehr als 1–2 pro Tag."}, "Folat": {"ul": "Obergrenze (EFSA): 1 mg, nur für synthetische Folsäure", "w": "Wichtig für Zellteilung, Blutbildung und den Abbau von Homocystein.", "m": "Blutarmut, Müdigkeit, erhöhtes Homocystein.", "z": "Aus Nahrung unbedenklich. Hochdosierte Folsäure kann einen B12-Mangel verdecken."}, "Vitamin A": {"ul": "Obergrenze (EFSA): ca. 3.000 µg/Tag, gilt nur für Retinol (Leber, Präparate)", "w": "Wichtig für Sehen (besonders bei Dunkelheit), Haut, Schleimhäute und Immunsystem.", "m": "Nachtblindheit, trockene Augen und Haut, mehr Infekte.", "z": "Nur Retinol (Leber, Präparate) ist giftig: Kopfschmerzen, Leberschäden, Knochenschwund. Beta-Carotin aus Gemüse ist unbedenklich, die Haut kann sich orange färben."}, "Vitamin B2": {"ul": "Keine Obergrenze festgelegt", "w": "Wichtig für Energiestoffwechsel, Haut, Schleimhäute und Augen.", "m": "Risse in den Mundwinkeln, entzündete Schleimhäute, Müdigkeit.", "z": "Überschuss wird ausgeschieden, färbt den Urin leuchtend gelb."}, "Vitamin B12": {"ul": "Keine Obergrenze festgelegt", "w": "Wichtig für Blutbildung, Nervensystem und DNA.", "m": "Blutarmut, Kribbeln und Taubheit, Konzentrations- und Gedächtnisprobleme. Nervenschäden können bleibend sein. Das Depot hält Jahre, der Mangel kommt schleichend.", "z": "Kein bekanntes Risiko, Überschuss wird ausgeschieden.", "d": "Die Aufnahme über die Zahncreme ist unsicher, ein Blutwert (Holo-TC) wäre die Kontrolle."}, "Vitamin C": {"ul": "Obergrenze: keine feste; ab ca. 1 g Magen-Darm-Beschwerden", "w": "Zellschutz, Kollagenbildung (Haut, Sehnen), hilft bei der Eisenaufnahme, Immunsystem.", "m": "Zahnfleischbluten, Müdigkeit, schlechte Wundheilung, im Extremfall Skorbut.", "z": "Über ca. 1 g: Durchfall, Blähungen. Bei Neigung erhöht sehr viel Vitamin C das Risiko für Nierensteine."}, "Vitamin K": {"ul": "Keine Obergrenze festgelegt", "w": "Nötig für die Blutgerinnung und mit Vitamin D für die Knochen.", "m": "Erhöhte Blutungsneigung, blaue Flecken, schwächere Knochen.", "z": "Kein Risiko bekannt. Nur bei Blutverdünnern wie Marcumar wichtig: gleichmäßig essen."}, "EPA+DHA": {"ul": "Als sicher gelten bis 5 g/Tag (EFSA)", "w": "Wichtig für Herz, Gehirn und die Regulation von Entzündungen. Senkt Triglyzeride.", "m": "Vegetarier haben oft einen niedrigen Omega-3-Index. Folgen: höhere Triglyzeride, mehr Entzündung.", "z": "Über ca. 3 g/Tag: Blutgerinnung gehemmt, in Studien mehr Vorhofflimmern bei hohen Dosen, Aufstoßen."}};
  function depotBadge(k){
    const d = DEPOT[k]; if(!d) return '';
    return `<span class="badge ${d[0]===2?'sugg':'excl'}" style="margin-right:6px" title="${esc(T(d[1]))}">${d[0]===2?T('Depot: Jahre'):T('Depot: Wochen')}</span>`;
  }
  const CONV = {'mg>µg':1000,'g>mg':1000,'µg>mg':0.001,'mg>g':0.001,'g>µg':1e6,'µg>g':1e-6};
  // Internationale Einheiten: 1 IE in der Zieleinheit (Vitamin D 40 IE = 1 µg; E ≈ 0,67 mg; A 0,3 µg Retinol) – andere Nährstoffe mit IE werden übersprungen
  const IE = {'Vitamin D':['µg',1/40],'Vitamin E':['mg',0.67],'Vitamin A':['µg',0.3]};
  // Einheiten: mg, µg (auch griechisches μ U+03BC und „mcg“), g, IE / I.E. / IU   (gleiche Regel wie parse_nutr in build_snapshot.py)
  const UNIT_RE = /([\d.,]+)\s*(?:[–-]\s*([\d.,]+))?\s*(mg|µg|μg|mcg|g|IE|I\.E\.|IU)(?![A-Za-z])/i;
  function toNum(x){ x=x.trim(); if(/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(x)) x=x.replace(/\./g,''); return parseFloat(x.replace(',','.')); }
  function parseNutr(str){
    const out = {};
    String(str||'').split(';').forEach(part=>{
      const i = part.indexOf(':'); if(i<0) return;
      const name = part.slice(0,i).trim(), val = part.slice(i+1);
      const n = NUTR.find(n=>n.rx.test(name)); if(!n) return;
      const m = val.match(UNIT_RE); if(!m) return;
      const a = toNum(m[1]), b = m[2] ? toNum(m[2]) : a;
      let v = (a+b)/2; const u = m[3].toLowerCase().replace('μ','µ').replace('mcg','µg');
      if(u==='ie' || u==='i.e.' || u==='iu'){ const c = IE[n.k]; if(!c) return; v *= c[1]; if(c[0]!==n.u) v *= CONV[c[0]+'>'+n.u] || 1; }
      else if(u!==n.u) v *= CONV[u+'>'+n.u] || 1;
      if(!isNaN(v)) out[n.k] = (out[n.k]||0) + v;
    });
    return out;
  }
  function dayItems(){
    const items = [];
    (beispieltag && beispieltag.mahlzeiten || []).forEach(m=>(m.items||[]).forEach(it=>{
      const f = lebensmittel.find(x=>x.id===it.ref); if(f) items.push({f, fac: it.f||0, label: it.label});
    }));
    return items;
  }
  // Info-Popover (Hover, Fokus, Tippen)
  let tipFor = null;
  function hideTip(){ tipFor = null; $('#nutTip').classList.remove('show'); }
  function showTip(el){
    const k = el.dataset.nut, i = NINFO[k]; if(!i) return;
    const tip = $('#nutTip'); tipFor = el;
    tip.innerHTML = `<h4>${esc(T(k))}</h4><div class="bd">${esc(T(i.ul))}</div>
      <div class="t g">${T("Wozu")}</div><div>${esc(T(i.w))}</div>
      <div class="t w">${T("Bei Mangel")}</div><div>${esc(T(i.m))}</div>
      <div class="t r">${T("Bei zu viel")}</div><div>${esc(T(i.z))}</div>
      ${i.d?`<div class="me"><b>${T("Für dich:")}</b> ${esc(T(i.d))}</div>`:''}`;
    tip.classList.add('show');
    const r = el.getBoundingClientRect(), tw = tip.offsetWidth, th = tip.offsetHeight;
    let left = Math.max(8, Math.min(r.left, window.innerWidth - tw - 8));
    let top = r.bottom + 8; if(top + th > window.innerHeight - 8) top = Math.max(8, r.top - th - 8);
    tip.style.left = left+'px'; tip.style.top = top+'px';
  }
  function bindTips(root){
    $$('[data-nut]', root).forEach(el=>{
      el.addEventListener('pointerenter', e=>{ if(e.pointerType==='mouse') showTip(el); });
      el.addEventListener('pointerleave', e=>{ if(e.pointerType==='mouse') hideTip(); });
      el.addEventListener('focus', ()=>{ try{ if(el.matches(':focus-visible')) showTip(el); }catch(e){} });
      el.addEventListener('blur', hideTip);
      el.addEventListener('click', e=>{ e.stopPropagation(); if(e.pointerType==='mouse') showTip(el); else (tipFor===el ? hideTip() : showTip(el)); });
    });
  }
  document.addEventListener('click', hideTip);
  window.addEventListener('scroll', hideTip, true);
  document.addEventListener('keydown', e=>{ if(e.key==='Escape') hideTip(); });
  let checkStat = null; // {gap, lo, ok} aus renderCheck für die Zeile „Nährstoff-Check“ in Heute
  function renderCheck(){
    const box = $('#vsCheck');
    checkStat = null;
    if(loaded.beispieltag && loaded.lebensmittel && loaded.sp_items && !beispieltag){ box.innerHTML = '<div class="empty-note">'+T("Der Nährstoff-Check braucht einen typischen Tag (Reiter „Mein Tag“).")+"</div>"; return; }
    if(!beispieltag || !loaded.lebensmittel || !loaded.sp_items){ box.innerHTML = '<div class="empty-note">'+T("Lade …")+"</div>"; return; }
    const food = {}, contrib = {}, supp = {};
    dayItems().forEach(({f,fac})=>{
      const src = f.mikronaehrstoffe || f.mikro_richtwert || '';
      const p = parseNutr(src);
      Object.entries(p).forEach(([k,v])=>{ food[k]=(food[k]||0)+v*fac; (contrib[k]=contrib[k]||[]).push([f.name.replace(/\s*\(.*?\)\s*/g,' ').trim(), v*fac]); });
    });
    (beispieltag.supplements||[]).filter(suppCounted).forEach(sp=>{ Object.entries(parseNutr(sp.text)).forEach(([k,v])=>{ supp[k]=(supp[k]||0)+v; (contrib[k]=contrib[k]||[]).push([T("{name} (Supplement)", {name: sp.name}), v]); }); });
    // Übernommene Vorschläge zählen mit (außer das Lebensmittel steckt schon im typischen Tag)
    const acc = {}, dayRefs = new Set(dayItems().map(x=>x.f.id));
    const accList = vorschlaege.filter(v=>v.typ==='vorschlag' && v.status==='uebernommen' && !(v.lebensmittel_ref && dayRefs.has(v.lebensmittel_ref)) && (v.naehrstoffe_text || (v.lebensmittel_ref && v.tag_f)));
    accList.forEach(v=>{
      let p = {};
      if(v.naehrstoffe_text) p = parseNutr(v.naehrstoffe_text);
      else { const f = lebensmittel.find(x=>x.id===v.lebensmittel_ref); if(f){ const raw = parseNutr(f.mikronaehrstoffe || f.mikro_richtwert || ''); Object.keys(raw).forEach(k=>p[k]=raw[k]*v.tag_f); } }
      Object.entries(p).forEach(([k,val])=>{ acc[k]=(acc[k]||0)+val; (contrib[k]=contrib[k]||[]).push([T("{titel} (übernommen)", {titel: v.titel}), val]); });
    });
    const bp = beispieltag.modus==='blueprint';
    const zN = beispieltag.naehrstoff_ziele || {};
    // Profil: Referenzwerte für Frauen (ref_w) bei Geschlecht w, Hervorhebungen und „im Konzept nicht abgedeckt“ nach Ernährungsform und Konzepten
    const fem = isFemale(), pr = (prof && BL.nutri) ? BL.nutri.rules(prof.form, prof.konzepte) : null;
    const hvSet = new Set(pr ? pr.hervor : []), ncSet = new Set(pr ? pr.nicht_abgedeckt : []);
    $('#checkHeading').textContent = T("{x} · inkl. Supplements", {x: bp ? T("Nährstoff-Check · Blueprint-Modus") : T("Nährstoff-Check")});
    let nGap=0, nLo=0, nOk=0;
    const rows = NUTR.map(n0=>{
      const ov = num(zN[n0.k]);
      const base0 = fem ? Object.assign({}, n0, {ref:n0.rw, note:n0.noteW || n0.note}) : n0;
      const n = ov!==null ? Object.assign({}, base0, {ref:ov, over:true, dge:base0.ref}) : base0;
      const fv = food[n.k]||0, sv = supp[n.k]||0, av = acc[n.k]||0, tot = fv+sv+av, pct = tot/n.ref*100;
      const nc = ncSet.has(n.k), hv = hvSet.has(n.k);
      const st = nc ? ['nc',T("er.q.nc")] : pct>=100 ? ['ok',T("gedeckt")] : pct>=70 ? ['lo',TN("er.knapp","knapp")] : ['gap',T("Lücke")];
      if(st[0]==='ok') nOk++; else if(st[0]==='lo') nLo++; else if(st[0]==='gap') nGap++;
      const scale = Math.max(100, pct);
      const fixes = vorschlaege.filter(v=>v.typ==='vorschlag' && v.luecke===n.k).sort((a,b)=>(a.prioritaet||9)-(b.prioritaet||9));
      const agg = {}; (contrib[n.k]||[]).forEach(([nm,v])=>agg[nm]=(agg[nm]||0)+v);
      const top = Object.entries(agg).sort((a,b)=>b[1]-a[1]).slice(0,3).map(c=>c[0]).join(', ');
      const d = n.u==='mg' && n.ref<5 ? 1 : 0;
      return {pct: pct - (hv && !nc ? 10 : 0) + (nc ? 1000 : 0), html:`<div class="nc${hv && !nc ? ' hv' : ''}${nc ? ' ncv' : ''}">
        <div class="nm2"${NINFO[n.k]?` data-nut="${esc(n.k)}" tabindex="0" aria-label="${T("Info zu {k}", {k: esc(T(n.k))})}"`:''}>${esc(T(n.k))}${NINFO[n.k]?'<i class="ii" aria-hidden="true">i</i>':''}<span class="st ${st[0]}">${st[1]}</span>${hv && !nc ? `<span class="badge hvb" title="${esc(T("er.q.fokus.t"))}">${T("er.q.fokus")}</span>` : ''}</div>
        <div class="trk" title="${T("{pct} % der Referenz", {pct: fmt(pct,0)})}"><span class="food" style="width:${fv/n.ref*100/scale*100}%"></span><span class="supp" style="width:${sv/n.ref*100/scale*100}%"></span><span class="acc" style="width:${av/n.ref*100/scale*100}%"></span></div>
        <div class="val">${fmt(tot,d)} / ${fmt(n.ref,d)} ${n.u} · ${fmt(pct,0)} %</div>
        <div class="src">${depotBadge(n.k)}${n.over?'<span class="badge est" style="margin-right:6px" title="'+T("Blueprint-Modus: höherer Zielwert als DGE ({dge} {u})", {dge: esc(fmt(n.dge,n.dge<5?1:0)), u: esc(n.u)})+'">'+T("Blueprint")+"</span>":''}${top?T("v. a. {x}", {x: esc(top)}):T("keine erfasste Quelle")}${n.note?' · '+esc(T(n.note)):''}${n.over?" "+T("· Ziel höher als DGE ({dge} {u})", {dge: esc(fmt(n.dge,n.dge<5?1:0)), u: esc(n.u)}):''}</div>
        ${fixes.length?`<div class="fixes">${fixes.map(v=>{ const mm = vsMismatch(v, v.lebensmittel_ref ? lebensmittel.find(x=>x.id===v.lebensmittel_ref) : null); return `<button class="fix s-${esc(v.status||'offen')}${mm?' nofit':''}" data-vid="${esc(v.id)}"${mm?` title="${esc(mm.map(w=>w.text).join('; '))}"`:''}>${esc(v.titel)}<b>${esc(STATUS_LABEL[v.status||'offen'])}</b>${mm?`<i class="nofit-mark">${esc(mm[0].text)}${mm.length>1?' +'+(mm.length-1):''}</i>`:''}</button>`; }).join('')}</div>`:''}</div>`};
    });
    rows.sort((a,b)=>a.pct-b.pct);
    checkStat = {gap:nGap, lo:nLo, ok:nOk};
    const pill = (cls, label, n)=>`<span class="st ${cls}" style="font-size:12px;padding:3px 9px;margin:0">${n} ${label}</span>`;
    const profNote = prof && BL.nutri ? `<div class="note prof-note"><b>${T("er.q.profil")}</b> ${esc(T("er.q.profil.t", {form: BL.nutri.formName(prof.form)}))}${fem ? ' ' + esc(T("er.q.ref_w")) : ''}</div>` : (fem ? `<div class="note prof-note">${esc(T("er.q.ref_w"))}</div>` : '');
    const B = `${profNote}<div class="check-sum">${pill('gap',T("Lücken"),nGap)}${pill('lo',TN("er.knapp","knapp"),nLo)}${pill('ok',T("gedeckt"),nOk)}</div>
      <div class="legend"><span><i style="background:var(--accent)"></i>${T("typischer Tag")}</span><span><i style="background:var(--k)"></i>${T("Supplements")}</span><span><i style="background:var(--f)"></i>${T("übernommene Vorschläge")}</span></div>
      ${rows.map(r=>r.html).join('')}
      ${accList.length?`<div class="note">${T("Eingerechnet, weil als „Übernommen\" markiert: {x}.", {x: esc(accList.map(v=>v.titel).join(', '))})}</div>`:''}
      ${bp?`<div class="note"><b>${T("Blueprint-Modus:")}</b> ${T("Für einzelne Nährstoffe (mit „Blueprint\" markiert) gelten höhere Zielwerte als DGE. Das sind eigene Setzungen für einen pflanzenreichen Tag, keine offiziellen Blueprint-Vorgaben – Johnson veröffentlicht keine Zielwerte pro Nährstoff. Alle anderen Werte bleiben DGE.")}</div>`:''}
      <div class="note"><b>${T("Depot:")}</b> ${T("Nährstoffe mit Depot-Markierung müssen nicht jeden Tag erreicht werden, der Durchschnitt über Wochen zählt. „Depot: Jahre“ = großer Speicher (B12, Vitamin A, Eisen, Calcium), „Depot: Wochen“ = kleinerer Speicher. Ohne Markierung (u. a. Zink, Kalium, Vitamin C, B2, K, Selen) kaum Speicher, also möglichst täglich. Grobe Einordnung, individuelle Speicher schwanken.")}</div>
      <div class="note">${T("Rechnet mit deinem typischen Tag oben und deinen täglichen Supplements ({supplements}). Referenz: DGE-Werte für Männer 25–50 Jahre, EPA+DHA nach EFSA. Wo ein Lebensmittel keine Angabe hat, zählt es als 0 – die Werte sind also eher eine Untergrenze, vor allem bei Zink, Jod und Vitamin E. Ein Tag mit mehr als 100 % ist kein Problem, außer bei Selen (Obergrenze ca. 255 µg). Unter jeder Lücke stehen drei Vorschläge – antippen springt zur Karte, dort den Status setzen.", {supplements: esc(suppText(beispieltag.supplements)||T("keine"))})}</div>`;
    box.innerHTML = B;
    $$('.fix', box).forEach(b=>b.addEventListener('click', ()=>jumpToVs(b.dataset.vid)));
    hideTip(); bindTips(box);
  }

  // ---------- Lebensmittel-Modal ----------
  const numField = id => { const v=$(id).value; return v==='' ? '' : Number(v); };
  function openLmModal(id){
    editingLmId = id||null;
    const f = id ? lebensmittel.find(x=>x.id===id) : null;
    $('#lmModalTitle').textContent = f ? T("Lebensmittel bearbeiten") : T("Neues Lebensmittel");
    const v = k => f && hasVal(f[k]) ? f[k] : '';
    $('#lmName').value=v('name'); $('#lmKategorie').value=f?(f.kategorie||'Sonstiges'):'Sonstiges'; $('#lmPortion').value=f?v('portion'):'100 g';
    $('#lmKcal').value=v('kcal'); $('#lmProtein').value=v('protein_g'); $('#lmFett').value=v('fett_g'); $('#lmGesFett').value=v('ges_fett_g');
    $('#lmKh').value=v('kh_g'); $('#lmZucker').value=v('zucker_g'); $('#lmBallaststoffe').value=v('ballaststoffe_g'); $('#lmSalz').value=v('salz_g');
    $('#lmQuelle').value=v('quelle_typ'); $('#lmMikro').value=v('mikronaehrstoffe'); $('#lmMikroR').value=v('mikro_richtwert'); $('#lmNotiz').value=v('notiz');
    $('#lmDeleteBtn').hidden = !f; $('#lmDeleteBtn').textContent=T("Löschen"); $('#lmDeleteBtn').dataset.armed='';
    $('#lmModalBackdrop').classList.add('open'); $('#lmName').focus();
  }
  function closeLmModal(){ $('#lmModalBackdrop').classList.remove('open'); editingLmId=null; }
  // Aktionskacheln unter „Lebensmittel anlegen“: Einkauf/Bon einlesen und Barcode kommen über ernaehrung:plus, dazu der Weg zu den Einkäufen
  function renderLmActs(){
    const box = $('#lmActs'); if(!box || !BL.ui || !BL.ui.ext) return;
    const ex = BL.ui.ext.list('ernaehrung:plus').filter(e => e.id === 'einkauf' || e.id === 'off-barcode');
    const lab = e => typeof e.label === 'function' ? e.label() : e.label;
    box.innerHTML = BL.ui.v2.acts(ex.map(e => ({act: 'ext:' + e.id, icon: e.icon || 'plus', text: lab(e)})).concat([{act: 'ek', icon: 'ernaehrung', text: T("Einkäufe")}]));
  }
  if(BL.ui && BL.ui.ext) BL.ui.ext.on('ernaehrung:plus', renderLmActs);
  $('#lmActs').addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-act]'); if(!b) return;
    const a = b.dataset.act;
    if(a === 'ek'){ showTab('einkaeufe'); return; }
    const en = BL.ui.ext.list('ernaehrung:plus').find(x => 'ext:' + x.id === a);
    if(en && en.onTap) en.onTap(BL.nav.root('er'));
  });
  $('#lmAddBtn').addEventListener('click', ()=>openLmModal(null));
  $('#lmCancelBtn').addEventListener('click', closeLmModal);
  $('#lmModalBackdrop').addEventListener('click', e=>{ if(e.target.id==='lmModalBackdrop') closeLmModal(); });
  $('#lmSaveBtn').addEventListener('click', async ()=>{
    const name=$('#lmName').value.trim(); if(!name){ toast(T("Name fehlt.")); return; }
    const existing = editingLmId ? lebensmittel.find(x=>x.id===editingLmId) : null;
    const data = Object.assign({}, existing||{}, {
      name, kategorie:$('#lmKategorie').value, portion:$('#lmPortion').value.trim(),
      kcal:numField('#lmKcal'), protein_g:numField('#lmProtein'), fett_g:numField('#lmFett'), ges_fett_g:numField('#lmGesFett'),
      kh_g:numField('#lmKh'), zucker_g:numField('#lmZucker'), ballaststoffe_g:numField('#lmBallaststoffe'), salz_g:numField('#lmSalz'),
      quelle_typ:$('#lmQuelle').value.trim(), mikronaehrstoffe:$('#lmMikro').value.trim(), mikro_richtwert:$('#lmMikroR').value.trim(), notiz:$('#lmNotiz').value.trim()
    });
    delete data.id;
    let id = editingLmId || slug(name) || ('lm_'+Date.now());
    // „+ Neu“: gleiche ID wie ein vorhandenes Lebensmittel nicht still überschreiben, sondern mit Suffix als neuen Eintrag speichern
    let collided = null;
    if(!editingLmId && lebensmittel.some(x=>x.id===id)){ collided = lebensmittel.find(x=>x.id===id); id += '_' + Date.now().toString(36).slice(-4); }
    closeLmModal();
    if(!db){ toast(T("Keine Datenbank-Verbindung.")); return; }
    try{ await db.doc(`lebensmittel/${id}`).set(data); toast(collided ? `${T("Gespeichert als neuer Eintrag ({id}) – „{name}\" gab es schon. Zum Ändern das vorhandene Lebensmittel bearbeiten.", {id: id, name: collided.name})}` : T("Gespeichert.")); }
    catch(e){ console.error(e); toast(T("Speichern fehlgeschlagen.")); }
  });
  $('#lmDeleteBtn').addEventListener('click', async ()=>{
    const btn=$('#lmDeleteBtn');
    if(!btn.dataset.armed){ btn.dataset.armed='1'; btn.textContent=T("Wirklich löschen?"); return; }
    const id=editingLmId; closeLmModal(); if(!id||!db) return;
    try{ await db.doc(`lebensmittel/${id}`).delete(); toast(T("Gelöscht.")); }catch(e){ console.error(e); toast(T("Löschen fehlgeschlagen.")); }
  });

  // Neue Vorlagen-ID aus dem Namen: kurz halten (Artifact-Datenbank begrenzt die Länge von Pfadsegmenten), bei Kollision Suffix
  function newTagId(name){
    let id = slug(name).slice(0, 60).replace(/_+$/, '') || ('tag_' + Date.now());
    if(beispieltagList.find(x => x.id === id)) id += '_' + Date.now().toString(36).slice(-4);
    return id;
  }
  // Neu angelegte Vorlage aktiv setzen. Steht sie schon in der Liste (Snapshot kam vor der Bestätigung), sofort übernehmen;
  // sonst erledigt das der beispieltag-Subscribe (syncActiveTag), sobald der Snapshot die neue ID liefert.
  function selectNewTag(id){
    activeTagId = id; try{ localStorage.setItem('ernaehrung_activeTag', id); }catch(e){}
    if(beispieltagList.some(x => x.id === id)) syncActiveTag();
    render();
  }

  // ---------- Tag-Modal (Kopieren / Bearbeiten von „Mein Tag"-Varianten) ----------
  let tagModalMode = 'copy', tagModalSourceId = null;
  function openTagModal(mode, src){
    tagModalMode = mode; tagModalSourceId = src ? src.id : null; editingTagId = mode==='edit' ? (src && src.id) : null;
    $('#tagModalTitle').textContent = mode==='edit' ? T("Tag bearbeiten") : T("Tag kopieren");
    $('#tagNameInp').value = mode==='edit' ? tagName(src) : '';
    $('#tagZielKcal').value = tagZiel(src, 'ziel_kcal');
    $('#tagZielProtein').value = tagZiel(src, 'ziel_protein');
    $('#tagZielBallaststoffe').value = tagZiel(src, 'ziel_ballaststoffe');
    $('#tagZielGesFett').value = tagZiel(src, 'ziel_ges_fett');
    $('#tagHinweisInp').value = (src && src.hinweis) || '';
    const delBtn = $('#tagDeleteBtn');
    delBtn.hidden = !(mode==='edit' && beispieltagList.length>1); delBtn.textContent=T("Löschen"); delBtn.dataset.armed='';
    $('#tagModalBackdrop').classList.add('open'); $('#tagNameInp').focus();
  }
  function closeTagModal(){ $('#tagModalBackdrop').classList.remove('open'); editingTagId=null; tagModalSourceId=null; }
  $('#tagUndoBtn').addEventListener('click', undoTag);
  $('#tagSaveDraftBtn').addEventListener('click', saveTag);
  $('#tagCopyBtn').addEventListener('click', ()=>{ if(beispieltag) openTagModal('copy', beispieltag); });
  $('#tagEditBtn').addEventListener('click', ()=>{ if(beispieltag) openTagModal('edit', beispieltag); });
  $('#tagCancelBtn').addEventListener('click', closeTagModal);
  $('#tagModalBackdrop').addEventListener('click', e=>{ if(e.target.id==='tagModalBackdrop') closeTagModal(); });
  $('#tagSaveBtn').addEventListener('click', async ()=>{
    const name = $('#tagNameInp').value.trim(); if(!name){ toast(T("Name fehlt.")); return; }
    const ziel_kcal = num($('#tagZielKcal').value) ?? TAG_DEFAULTS.ziel_kcal;
    const ziel_protein = num($('#tagZielProtein').value) ?? TAG_DEFAULTS.ziel_protein;
    const ziel_ballaststoffe = num($('#tagZielBallaststoffe').value) ?? TAG_DEFAULTS.ziel_ballaststoffe;
    const ziel_ges_fett = num($('#tagZielGesFett').value) ?? TAG_DEFAULTS.ziel_ges_fett;
    const hinweis = $('#tagHinweisInp').value.trim();
    if(!db){ toast(T("Keine Datenbank-Verbindung.")); return; }
    if(tagModalMode==='copy'){
      const src = beispieltagList.find(x=>x.id===tagModalSourceId) || beispieltag;
      const id = newTagId(name);
      const data = {
        name,
        mahlzeiten: JSON.parse(JSON.stringify((src && src.mahlzeiten)||[])),
        supplements: JSON.parse(JSON.stringify((src && src.supplements)||[])),
        hinweis, ziel_kcal, ziel_protein, ziel_ballaststoffe, ziel_ges_fett
      };
      ['modus','naehrstoff_ziele','essensfenster'].forEach(k=>{ if(src && src[k]!==undefined) data[k] = JSON.parse(JSON.stringify(src[k])); });
      closeTagModal();
      try{
        await db.doc(`beispieltag/${id}`).set(data);
        selectNewTag(id);
        toast(`${T("„{name}\" angelegt – Kopie von „{src}\".", {name: name, src: tagName(src)})}`);
      }catch(e){ console.error(e); toast(T("Speichern fehlgeschlagen.")); }
    } else {
      const id = editingTagId; const ex = beispieltagList.find(x=>x.id===id);
      if(!ex){ closeTagModal(); return; }
      const data = {}; Object.keys(ex).forEach(k=>{ if(k!=='id') data[k]=ex[k]; });
      Object.assign(data, {name, hinweis, ziel_kcal, ziel_protein, ziel_ballaststoffe, ziel_ges_fett});
      closeTagModal();
      try{ await db.doc(`beispieltag/${id}`).set(data); saved[id] = cur[id] = snapOf(ex); toast(T("Gespeichert.")); render(); }catch(e){ console.error(e); toast(T("Speichern fehlgeschlagen.")); }
    }
  });
  $('#tagDeleteBtn').addEventListener('click', async ()=>{
    const btn = $('#tagDeleteBtn');
    if(!btn.dataset.armed){ btn.dataset.armed='1'; btn.textContent=T("Wirklich löschen?"); return; }
    const id = editingTagId; closeTagModal(); if(!id || !db || beispieltagList.length<=1) return;
    if(activeTagId===id){ const fallback = beispieltagList.find(x=>x.id!==id); activeTagId = (fallback && fallback.id) || 'standard'; try{ localStorage.setItem('ernaehrung_activeTag', activeTagId); }catch(e){} }
    try{ await db.doc(`beispieltag/${id}`).delete(); toast(T("Gelöscht.")); }catch(e){ console.error(e); toast(T("Löschen fehlgeschlagen.")); }
  });

  // ---------- Verlauf (Tagesverlauf aus ernaehrung_log + „Tag erfassen") ----------
  // Alles in diesem Abschnitt steht vor init(): kein TDZ-Zugriff, weil render()/renderVl() erst ab init() laufen.
  const MACRO_KEYS = ['kcal','protein_g','fett_g','ges_fett_g','kh_g','zucker_g','ballaststoffe_g','salz_g'];
  const MACRO_LABEL = {kcal:[T("Energie"),'kcal',0], protein_g:[T("Eiweiß"),'g',1], fett_g:[T("Fett"),'g',1], ges_fett_g:[T("davon gesättigte Fettsäuren"),'g',1], kh_g:[T("Kohlenhydrate"),'g',1], zucker_g:[T("davon Zucker"),'g',1], ballaststoffe_g:[T("Ballaststoffe"),'g',1], salz_g:[T("Salz"),'g',2]};
  const MACRO_SHORT = {kcal:T("Energie"), protein_g:T("Protein"), fett_g:T("Fett"), ges_fett_g:T("Ges. Fett"), kh_g:'KH', zucker_g:T("Zucker"), ballaststoffe_g:T("Ballaststoffe"), salz_g:T("Salz")};
  const VL_ROWS = ['kcal','fett_g','ges_fett_g','kh_g','zucker_g','ballaststoffe_g','protein_g','salz_g']; // Reihenfolge wie auf dem Etikett (Lebensmittel-Tab)
  let vlDays = 7;              // 7 | 14 | 30
  let vlOlder = false;         // Liste zeigt alle erfassten Tage statt nur Zeitraum
  const vlOpen = new Set();    // aufgeklappte Tages-IDs
  let vlEditId = null;         // Modal: null = neu, sonst Datum des bearbeiteten Docs
  let vlSaving = false;
  let vlLastW = 0;             // zuletzt gemessene Chart-Breite (ResizeObserver-Guard)
  let vlFocusId = null;        // nach dem Speichern: Karte anspringen, sobald der Snapshot sie liefert
  let vlOpener = null;         // Element, das den Dialog geöffnet hat (Fokus zurück)

  const mealKey = (m, i) => (m && m.slot) || slug(String((m && m.name) || '')) || ('m' + (i == null ? 0 : i));
  const refMeals = t => (t && Array.isArray(t.mahlzeiten) ? t.mahlzeiten : []).filter(m => m && Array.isArray(m.items) && m.items.length);
  const foodName = ref => { const f = lebensmittel.find(x => x.id === ref); return f ? f.name : (ref || ''); };
  const refDocOf = log => (log && beispieltagList.find(t => t.id === log.referenz)) || null;
  const logById = id => logs.find(l => l.id === id) || null;
  // Tage mit auswerten:false zählen in keiner Auswertung (core/79-er-check.js)
  const zaehlt = log => BL.erCheck ? BL.erCheck.zaehlt(log) : !(log && log.auswerten === false);
  const fmtDateWd = iso => new Date(iso + 'T12:00:00').toLocaleDateString(LOC(), {weekday:'short', day:'2-digit', month:'2-digit', year:'numeric'});
  const wdShort = iso => new Date(iso + 'T12:00:00').toLocaleDateString(LOC(), {weekday:'short'}).replace('.', '');
  const fmtFix = (n, d) => { const v = num(n); return v === null ? '—' : v.toLocaleString(LOC(), {minimumFractionDigits:d, maximumFractionDigits:d}); };
  const srcName = log => log && log.quelle === 'chat' ? 'Chat' : log && log.quelle === 'app' ? 'App' : log && log.quelle === 'auto' ? T("auto.er.quelle") : (log && log.quelle) || T("unbekannt");
  // Auto-Füllen (core/78-autofill.js): Chips für automatisch eingetragene Tage
  const autoChips = (log, ohneBasis) => { const c = []; if(!log) return c;
    if(log.quelle === 'auto') c.push('<span class="vl-chip auto">' + esc(T("auto.er.quelle")) + '</span>');
    if(log.extras_manuell) c.push('<span class="vl-chip">' + esc(T("auto.er.chip.extras")) + '</span>');
    if(log.basis === 'offen' && !ohneBasis) c.push('<span class="vl-chip">' + esc(T("auto.er.chip.basis")) + '</span>');
    if(log.auswerten === false) c.push('<span class="vl-chip skip">' + esc(T("erchk.chip.aus")) + '</span>');
    else if(log.geprueft) c.push('<span class="vl-chip">' + esc(T("erchk.chip.geprueft")) + '</span>');
    return c; };
  const itemText = it => { const nm = foodName(it && it.ref); const lb = it && it.label; return lb ? lb + ' · ' + nm : nm; };
  function extraText(e){
    if(e == null) return '';
    if(typeof e === 'string') return e;
    if(typeof e === 'object') return e.ref ? itemText(e) : String(e.name || e.label || e.text || '');
    return String(e);
  }
  function rangeDays(){ const out = []; for(let i = vlDays - 1; i >= 0; i--) out.push(isoDaysAgo(i)); return out; }
  const allItems = log => {
    const out = [];
    ((log && log.mahlzeiten) || []).forEach(m => ((m && m.items) || []).forEach(it => out.push(it)));
    ((log && log.extra) || []).forEach(it => out.push(it));
    return out;
  };
  // Ziele: aus dem Referenztag des Eintrags; ohne Eintrag/Referenz aus dem aktiven Tag, sonst TAG_DEFAULTS (immer null statt undefined übergeben)
  const zielOf = (log, k) => tagZiel((log ? refDocOf(log) : beispieltag) || null, k);
  function slotLabel(log, key){
    const own = ((log && log.mahlzeiten) || []).find((m, i) => mealKey(m, i) === key);
    if(own && own.name) return mealNm(own.name);
    const rm = refMeals(refDocOf(log)).find((m, i) => mealKey(m, i) === key);
    if(rm && rm.name) return mealNm(rm.name);
    return SLOT_NAMES[key] || key;
  }

  // Die eine Summenfunktion: Items × Lebensmittel-DB. Fehlende Werte zählen 0, werden aber als „Untergrenze" gemeldet.
  function macroSum(items){
    const sum = {}, missing = {}, unknown = [];
    MACRO_KEYS.forEach(k => { sum[k] = 0; missing[k] = 0; });
    (items || []).forEach(it => {
      const f = lebensmittel.find(x => x.id === (it && it.ref)); if(!f){ if(it && it.ref) unknown.push(it.ref); return; }
      const fac = num(it.f) || 0;
      MACRO_KEYS.forEach(k => { const v = num(f[k]); if(v === null) missing[k]++; else sum[k] += v * fac; });
    });
    sum.kcal = Math.round(sum.kcal);
    MACRO_KEYS.filter(k => k !== 'kcal').forEach(k => { sum[k] = Math.round(sum[k] * 10) / 10; });
    return {sum, missing, unknown};
  }
  function summeWarn(r){
    const parts = [];
    MACRO_KEYS.filter(k => r.missing[k] > 0).forEach(k => parts.push(`${T("{x} ist Untergrenze (bei {x2} Lebensmitteln nicht deklariert).", {x: MACRO_SHORT[k], x2: r.missing[k]})}`));
    if(r.unknown.length) parts.push(`${T("{length} Lebensmittel nicht in der Datenbank, als 0 gezählt: {x}.", {length: r.unknown.length, x: [...new Set(r.unknown)].join(', ')})}`);
    return parts;
  }
  const summeHinweis = r => [T("Aus Lebensmittel-DB berechnet.")].concat(summeWarn(r)).join(' ');
  const sortKeys = x => Array.isArray(x) ? x.map(sortKeys) : x && typeof x === 'object' ? Object.keys(x).sort().reduce((o, k) => { o[k] = sortKeys(x[k]); return o; }, {}) : x;
  /* Neuer summe_hinweis nach einer Änderung: der automatische Teil wird ersetzt, ein eigener Zusatz (Text nach dem alten automatischen Teil, getrennt durch " · ", oder der ganze Text, wenn er nicht mit dem automatischen Satz beginnt) bleibt */
  function mergeSummeHinweis(ex, r){
    const neu = summeHinweis(r), alt = typeof ex.summe_hinweis === 'string' ? ex.summe_hinweis.trim() : '';
    if(!alt) return neu;
    const altAuto = summeHinweis(macroSum(allItems(ex))), praefix = T("Aus Lebensmittel-DB berechnet.");
    let zusatz = '';
    if(alt.startsWith(altAuto)) zusatz = alt.slice(altAuto.length).replace(/^[\s·]+/, '');
    else if(!alt.startsWith(praefix) && !alt.startsWith("Aus Lebensmittel-DB berechnet.")) zusatz = alt;
    return zusatz ? neu + ' · ' + zusatz : neu;
  }

  // Anzeige nutzt die gespeicherte Summe; fehlt sie ganz, wird nur für die Anzeige nachgerechnet (nie zurückgeschrieben)
  function logSum(log){
    if(log && log.summe && typeof log.summe === 'object' && !Array.isArray(log.summe)){
      const sum = {}; MACRO_KEYS.forEach(k => { sum[k] = num(log.summe[k]); });
      return {sum, computed:false};
    }
    if(!loaded.lebensmittel){ const sum = {}; MACRO_KEYS.forEach(k => { sum[k] = null; }); return {sum, computed:true}; }
    return {sum: macroSum(allItems(log)).sum, computed:true};
  }

  // ----- Rendering -----
  function renderVl(){
    const rg = $('#vlRange'); if(!rg) return;
    $$('[data-days]', rg).forEach(b => { const on = +b.dataset.days === vlDays; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    $('#vlAddBtn').disabled = !(db && loaded.beispieltag && loaded.lebensmittel);
    if(!loaded.ernaehrung_log){
      $('#vlStats').innerHTML = ''; $('#vlChartK').innerHTML = ''; $('#vlChartP').innerHTML = ''; $('#vlLegend').innerHTML = ''; $('#vlMore').innerHTML = '';
      $('#vlListHeading').textContent = T("Erfasste Tage");
      $('#vlList').innerHTML = `<div class="empty-note">${loadError ? T("Verlauf nicht verfügbar – siehe Hinweis oben.") : T("Lade Verlauf …")}</div>`;
      return;
    }
    renderVlStats(); renderVlCharts(); renderVlList(); safe(renderVlKopf); safe(renderVlExt);
    if($('#vlModalBackdrop').classList.contains('open')){ updateVlOverwrite(); updateVlSum(); } // Snapshot bei offenem Dialog: nur Hinweise/Summe auffrischen, Eingaben bleiben
  }

  // D3 E: Antwortsatz, Wochenleiste und Vergleichsbalken (Ø der erfassten Tage gegen Ø Ziel dieser Tage).
  // D3 T (S-2): Satz und Ø-Unterzeile gelten fest für die letzten 7 Tage wie die Wochenleiste; die Pillen 7/14/30 wirken auf Balken, Diagramme und Tagesliste, die Balken nennen ihren Zeitraum.
  // D3 T (S-3): ganz leerer Verlauf = ein Satz und ein Knopf „Tag erfassen“, sonst nichts.
  function renderVlKopf(){
    const V = BL.ui.v2, days = rangeDays(), week = Array.from({length: BL.ernaehrung.WOCHE}, (_, i) => isoDaysAgo(BL.ernaehrung.WOCHE - 1 - i));
    const rowsOf = list => { const rows = []; list.forEach(iso => { const log = logById(iso); if(log && zaehlt(log)) rows.push({log, s: logSum(log).sum}); }); return rows; };
    const avgOf = (rows, k, zk) => { const v = rows.map(r => ({v: num(r.s[k]), z: zielOf(r.log, zk)})).filter(x => x.v !== null); return v.length ? {v: BL.ernaehrung.mittel(v.map(x => x.v)), z: BL.ernaehrung.mittel(v.map(x => x.z))} : null; };
    const r7 = rowsOf(week), rR = rowsOf(days);
    const aus7 = week.filter(iso => { const log = logById(iso); return log && !zaehlt(log); }).length;
    const sat = BL.ernaehrung.verlaufSatz({erfasst: r7.length, aus: aus7, gesamt: logs.length, kcal: (avgOf(r7, 'kcal', 'ziel_kcal') || {}).v, protein: (avgOf(r7, 'protein_g', 'ziel_protein') || {}).v});
    $('#vlSay').textContent = T(sat.key, sat.p);
    const sub = $('#vlSub'); sub.textContent = sat.unter ? T(sat.unter.key, satzP(sat.unter.p)) : ''; sub.hidden = !sat.unter;   // Abnahme D3 E: Zahlen formatiert wie die Balken („2.022“, nicht „2022“)
    const today = todayISO(), wk = BL.ernaehrung.woche(today, iso => !!logById(iso), iso => { const l = logById(iso); return l ? zaehlt(l) : true; }, BL.ernaehrung.WOCHE);
    const wd = iso => new Date(iso + 'T12:00:00').toLocaleDateString(LOC(), {weekday: 'short'}).replace('.', '');
    $('#vlWeek').innerHTML = V.week({label: T("ernaehrung2.vl.week"), act: 'wk', tage: wk.map(d => ({datum: d.datum, zustand: d.zustand, erfasst: d.erfasst, text: wd(d.datum), name: fmtDateWd(d.datum)}))});
    const aK = avgOf(rR, 'kcal', 'ziel_kcal'), aP = avgOf(rR, 'protein_g', 'ziel_protein'), aB = avgOf(rR, 'ballaststoffe_g', 'ziel_ballaststoffe');
    const bar = (name, a, unit, art, dec) => a ? V.cmp({name, wert: a.v, schnitt: a.z, vergleich: 'ziel', max: Math.max(a.v, a.z) * 1.15, text: fmt(a.v, dec) + ' ' + unit, schnittText: fmt(a.z, dec) + ' ' + unit, zustand: BL.ernaehrung.zustand(art, a.v, a.z)}) : '';
    const bars = bar(T("ernaehrung2.vl.kcal"), aK, 'kcal', 'kcal', 0) + bar(T("ernaehrung2.vl.protein"), aP, 'g', 'protein', 0) + bar(T("ernaehrung2.vl.fiber"), aB, 'g', 'fiber', 0);
    $('#vlCmp').innerHTML = bars ? '<p class="bl2-sub vl-cmp-zeitraum">' + esc(T("ernaehrung2.vl.cmp.zeitraum", {n: days.length})) + '</p>' + bars : '';
    $('#vlCmp').hidden = !bars;
    const leer = !logs.length, btn = $('#vlAddBtn');
    btn.hidden = !leer; $('#vlAddBtn span').textContent = T("ernaehrung2.vl.tag");
    ['#vlWeek', '#vlSteuer', '#vlChartFold', '#vlListHeading', '#vlList', '#vlMore'].forEach(q => { const el = $(q); if(el) el.hidden = leer; });
    if(leer) $('#vlCmp').hidden = true;
  }
  // Ernährungs-Check (Sammelkarte aus core/79-er-check.js) steht oben im Verlauf
  function renderVlExt(){
    const c = $('#vlExt'); if(!c || !BL.ui || !BL.ui.ext) return;
    BL.ui.ext.render('ernaehrung:verlauf:rows', c, {root: BL.nav.root('er')}).then(() => { c.hidden = !c.children.length; }).catch(() => { c.hidden = !c.children.length; });
  }
  if(BL.ui && BL.ui.ext) BL.ui.ext.on('ernaehrung:verlauf:rows', renderVlExt);
  $('#vlWeek').addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-d]'); if(!b) return;
    const iso = b.dataset.d; if(logById(iso)) jumpToVlDay(iso); else { openVlModal(null); if($('#vlModalBackdrop').classList.contains('open')){ $('#vlDatum').value = iso; updateVlOverwrite(); updateVlSum(); } }
  });

  function renderVlStats(){
    const days = rangeDays(), rows = [];
    let aus = 0;
    days.forEach(iso => { const log = logById(iso); if(log && !zaehlt(log)) aus++; else if(log) rows.push({log, s: logSum(log).sum}); });
    const avg = k => { const v = rows.map(r => num(r.s[k])).filter(x => x !== null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
    const withP = rows.filter(r => num(r.s.protein_g) !== null);
    const pOk = withP.filter(r => num(r.s.protein_g) >= zielOf(r.log, 'ziel_protein')).length;
    const card = (l, v, s) => `<div class="stat"><div class="l">${esc(l)}</div><div class="v">${v}</div>${s ? `<div class="s">${esc(s)}</div>` : ''}</div>`;
    const val = (n, d, u) => { const v = num(n); return v === null ? '—' : `${esc(fmtFix(v, d))}${u ? ` <span class="u">${esc(u)}</span>` : ''}`; };
    $('#vlStats').innerHTML =
      card(T("Erfasste Tage"), String(rows.length), `${T("von {length}", {length: days.length})}` + (aus ? ' · ' + T("erchk.stats.aus", {k: aus}) : '')) +
      card('Ø kcal', val(avg('kcal'), 0, '')) +
      card(T("Ø Protein"), val(avg('protein_g'), 1, 'g')) +
      card(T("Protein ≥ Ziel"), withP.length ? String(pOk) : '—', withP.length ? `${T("von {length} Tagen", {length: withP.length})}` : '') +
      card(T("Ø Ballaststoffe"), val(avg('ballaststoffe_g'), 1, 'g'));
  }

  function renderVlCharts(){
    const k = $('#vlChartK'); vlLastW = k.clientWidth;
    vlBarChart(k, {kind:'k', key:'kcal', zielKey:'ziel_kcal', h:180, step:250, unit:'kcal', dec:0, label:T("Kalorien pro Tag")});
    vlBarChart($('#vlChartP'), {kind:'p', key:'protein_g', zielKey:'ziel_protein', h:110, step:25, unit:'g', dec:0, label:T("Protein pro Tag")});
    $('#vlLegend').innerHTML =
      '<span><i style="background:var(--accent)"></i>'+T("Kalorien")+'</span><span><i style="background:var(--danger)"></i>'+T("über Ziel (+5 %)")+'</span><span><i style="background:var(--p)"></i>'+T("Protein")+'</span><span><i style="background:none; border:1.5px dashed var(--p)"></i>'+T("Protein unter Ziel")+"</span><span>"+T("gestrichelte Linie = Ziel")+"</span><span>"+T("– = nicht erfasst")+"</span>";
  }

  function vlBarChart(box, o){
    const days = o.days || rangeDays(), n = days.length, two = n <= 7;
    const W = Math.max(240, (box.clientWidth || 652) - 12), H = o.h; // 12 = horizontales Padding von .vl-chart; versteckt (Breite 0) → Ersatzbreite
    const m = {t:8, r:8, b: two ? 34 : 22, l:44};
    const iw = W - m.l - m.r, ih = H - m.t - m.b, bw = iw / n, gap = Math.max(1, Math.min(6, bw * .28));
    const rows = days.map(iso => { const log = logById(iso); const aus = !!log && !zaehlt(log); const v = log && !aus ? num(logSum(log).sum[o.key]) : null; return {iso, log, aus, v, z: zielOf(log, o.zielKey)}; });
    const vmax = Math.max(o.step, ...rows.map(r => r.v === null ? 0 : r.v), ...rows.map(r => r.z));
    const ymax = Math.ceil(vmax * 1.08 / o.step) * o.step;
    let gs = o.step; while(ymax / gs > 5) gs += o.step;
    const Y = v => m.t + ih - v / ymax * ih;
    let s = `<line class="grid" x1="${m.l}" x2="${W - m.r}" y1="${Y(0).toFixed(1)}" y2="${Y(0).toFixed(1)}"/><text x="${m.l - 6}" y="${(Y(0) + 4).toFixed(1)}" text-anchor="end">0</text>`;
    for(let y = gs; y <= ymax + 1e-9; y += gs) s += `<line class="grid" x1="${m.l}" x2="${W - m.r}" y1="${Y(y).toFixed(1)}" y2="${Y(y).toFixed(1)}"/><text x="${m.l - 6}" y="${(Y(y) + 4).toFixed(1)}" text-anchor="end">${esc(fmt(y, 0))}</text>`;
    rows.forEach((r, i) => {
      const x0 = m.l + i * bw, zy = Y(r.z).toFixed(1);
      const zl = `<line class="ziel" x1="${x0.toFixed(1)}" x2="${(x0 + bw).toFixed(1)}" y1="${zy}" y2="${zy}"/>`;
      if(r.log && r.v !== null){
        const h = Math.max(1, r.v / ymax * ih), over = o.kind === 'k' && r.v > r.z * 1.05, under = o.kind === 'p' && r.v < r.z;
        const status = o.kind === 'k' ? (over ? T("über Ziel") : T("im Ziel")) : (under ? T("unter Ziel") : T("Ziel erreicht"));
        const rd = refDocOf(r.log), rn = rd ? tagName(rd) : (r.log.referenz || '');
        const skipped = (Array.isArray(r.log.ausgelassen) ? r.log.ausgelassen : []).map(key => slotLabel(r.log, key));
        const title = `${T("{iso} · {v} {unit} · Ziel {z} {unit2} · {status}{x}{x2}", {iso: fmtDateWd(r.iso), v: fmt(r.v, o.dec), unit: o.unit, z: fmt(r.z, 0), unit2: o.unit, status: status, x: rn ? ' · ' + rn : '', x2: skipped.length ? " "+T("· ohne {x}", {x: skipped.join(', ')}) : ''})}`;
        /* Tippziel >= 44 px: schmale Säulen (Tage nebeneinander) sind kein eigener Knopf mehr; das Tippen springt weiter zur Tageskarte, die Tageskarten darunter bleiben die Tastaturbedienung */
        const btn = bw >= 44 ? ` tabindex="0" role="button" aria-label="${esc(title)}"` : '';
        s += `<g data-d="${esc(r.iso)}"${btn}><title>${esc(title)}</title>` +
          `<rect class="hit" x="${x0.toFixed(1)}" y="${m.t}" width="${bw.toFixed(1)}" height="${ih}"/>` +
          `<rect class="${o.kind === 'k' ? 'bar-k' + (over ? ' over' : '') : 'bar-p' + (under ? ' under' : '')}" x="${(x0 + gap / 2).toFixed(1)}" y="${(m.t + ih - h).toFixed(1)}" width="${Math.max(1, bw - gap).toFixed(1)}" height="${h.toFixed(1)}"/>${zl}</g>`;
      } else {
        s += `<g><title>${esc(r.aus ? T("erchk.chart.aus", {iso: fmtDateWd(r.iso)}) : T("{iso} · nicht erfasst", {iso: fmtDateWd(r.iso)}))}</title><text class="gap" style="font-size:${Math.max(7, Math.min(13, bw * .8)).toFixed(1)}px" x="${(x0 + bw / 2).toFixed(1)}" y="${(m.t + ih - 4).toFixed(1)}" text-anchor="middle">–</text>${zl}</g>`;
      }
    });
    // X-Beschriftung: bei ≤ 7 Tagen jeder Tag (Wochentag + Tag), sonst jeder k-te Tag, vom letzten Tag aus gezählt
    const every = two ? 1 : Math.max(1, Math.ceil(n / Math.max(1, Math.floor(iw / 34))));
    rows.forEach((r, i) => {
      if((n - 1 - i) % every) return;
      const cx = (m.l + i * bw + bw / 2).toFixed(1), day = r.iso.slice(8) + '.';
      s += two ? `<text x="${cx}" y="${m.t + ih + 14}" text-anchor="middle">${esc(wdShort(r.iso))}</text><text x="${cx}" y="${m.t + ih + 27}" text-anchor="middle">${esc(day)}</text>`
               : `<text x="${cx}" y="${m.t + ih + 14}" text-anchor="middle">${esc(day)}</text>`;
    });
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="group" aria-label="${esc(T("{label}, {n} Tage", {label: o.label, n: n}))}">${s}</svg>`;
  }

  function renderVlList(){
    const days = rangeDays(), set = new Set(days);
    const inR = logs.filter(l => set.has(l.id)), older = logs.length - inR.length, all = vlOlder && older > 0;
    const show = all ? logs : inR;
    /* Abnahme D3 E: gezählt wie Satz und Kennzahl (Tage mit auswerten:false getrennt genannt), sonst stand oben „4 von 7“ und hier „5 von 7“ */
    const inAus = inR.filter(l => !zaehlt(l)).length;
    $('#vlListHeading').textContent = all ? `${T("Erfasste Tage · alle ({length})", {length: logs.length})}` : `${T("Erfasste Tage · {length} von {length2}", {length: inR.length - inAus, length2: days.length})}` + (inAus ? ' · ' + T("erchk.stats.aus", {k: inAus}) : '');
    $('#vlList').innerHTML = show.length ? show.map(vlDayCard).join('')
      : (logs.length ? `<div class="empty-note">${T("Im Zeitraum nichts erfasst.")}</div>` : '');   // D3 T (S-3): ganz leer sagen Satz und Knopf oben alles
    $('#vlMore').innerHTML = all ? '<span class="vl-more" role="button" tabindex="0" data-more="0">'+T("nur Zeitraum anzeigen")+"</span>"
      : older > 0 ? `<span class="vl-more" role="button" tabindex="0" data-more="1">${T("ältere anzeigen ({older})", {older: older})}</span>` : '';
    if(vlFocusId && $(`#vlList [data-d="${vlFocusId}"]`)){ const id = vlFocusId; vlFocusId = null; vlReveal(id); }
  }

  function vlDayCard(log){
    const open = vlOpen.has(log.id), ls = logSum(log), sum = ls.sum, rd = refDocOf(log);
    const refName = rd ? tagName(rd) : (log.referenz || T("ohne Referenz"));
    const src = log.quelle === 'chat' ? T("aus Chat") : log.quelle === 'app' ? T("aus App") : log.quelle === 'auto' ? T("auto.er.quelle") : (log.quelle ? T("aus {quelle}", {quelle: log.quelle}) : '');
    const p = num(sum.protein_g), un = (v, unit) => num(v) === null ? '—' : fmtFix(v, 1) + ' ' + unit;
    const chips = autoChips(log);
    (Array.isArray(log.ausgelassen) ? log.ausgelassen : []).forEach(k => chips.push(`<span class="vl-chip skip">${T("ohne {log}", {log: esc(slotLabel(log, k))})}</span>`));
    (Array.isArray(log.extra) ? log.extra : []).map(extraText).filter(Boolean).forEach(t => chips.push(`<span class="vl-chip extra">+ ${esc(t)}</span>`));
    if(p !== null && p >= zielOf(log, 'ziel_protein')) chips.push('<span class="vl-chip ok">'+T("Protein erreicht")+"</span>");
    const sp = spDay(log.id);
    if(sp) chips.push(`<span class="vl-chip sp${sp.n >= sp.m ? ' ok' : ''}">${esc(spChip(sp))}</span>`);
    if(ls.computed) chips.push('<span class="vl-chip" title="'+T("Keine gespeicherte Summe im Eintrag: Anzeige aus der Lebensmittel-DB berechnet")+'">'+T("Summe nachgerechnet")+"</span>");
    const meals = Array.isArray(log.mahlzeiten) ? log.mahlzeiten : [];
    const mealsHtml = meals.map(m => {
      const items = Array.isArray(m && m.items) ? m.items : [];
      const kc = loaded.lebensmittel ? macroSum(items).sum.kcal : null;
      return `<div class="meal-t"><span>${esc(mealNm((m && m.name) || SLOT_DE[m && m.slot] || ''))}${m && m.zeit ? ' · ' + esc(m.zeit) : ''}</span>${kc !== null ? `<span class="mono">${esc(fmt(kc, 0))} kcal</span>` : ''}</div>` +
        items.map(it => `<div class="row"><span>${esc(itemText(it))}</span></div>`).join('');
    }).join('');
    const ex = (Array.isArray(log.extra) ? log.extra : []).map(extraText).filter(Boolean);
    const erf = log.erfasst && !isNaN(new Date(log.erfasst)) ? new Date(log.erfasst).toLocaleString(LOC(), {day:'2-digit', month:'2-digit', year:'numeric', hour:'2-digit', minute:'2-digit'}) : '';
    const nut = VL_ROWS.map(k => { const l = MACRO_LABEL[k]; return factRow(l[0], sum[k], l[1], l[2], k === 'ges_fett_g' || k === 'zucker_g'); }).join('');
    const hint = [typeof log.summe_hinweis === 'string' ? log.summe_hinweis : '', erf ? T("Erfasst am {erf} Uhr ({log}).", {erf: erf, log: srcName(log)}) : ''].filter(Boolean).join(' ');
    return `<div class="vl-day${open ? ' open' : ''}${zaehlt(log) ? '' : ' aus'}" data-d="${esc(log.id)}">
      <div class="head" role="button" tabindex="0" aria-expanded="${open}">
        <div><div class="dt">${esc(fmtDateWd(log.id))}</div><div class="ref">${esc(refName)}${src ? ' · ' + esc(src) : ''}</div></div>
        <div class="kc">${num(sum.kcal) === null ? '—' : esc(fmt(sum.kcal, 0)) + ' kcal'}<small>${esc(un(p, 'g P'))} · ${esc(un(sum.ballaststoffe_g, T("g Ballaststoffe")))}</small></div>
        ${chips.length ? `<div class="vl-chips">${chips.join('')}</div>` : ''}
        ${log.notiz ? `<div class="nz">${esc(log.notiz)}</div>` : ''}
      </div>
      <div class="body">
        <div><h4>${T("Mahlzeiten")}</h4>${mealsHtml || ('<div class="note" style="margin-top:0">'+T("Keine Mahlzeiten gespeichert.")+"</div>")}${ex.length ? `<div class="meal-t"><span>${T("Extras")}</span></div>${ex.map(t => `<div class="row"><span>${esc(t)}</span></div>`).join('')}` : ''}</div>
        <div><h4>${T("Nährwerte")}</h4>${nut}${hint ? `<div class="note">${esc(hint)}</div>` : ''}</div>
        ${sp ? `<div class="vl-sp"><h4>${esc(T("Supplements"))}${sp.v ? ` <small>${esc(T("Plan v{v}", {v: sp.v.version}))}</small>` : ''}</h4>${spDayHtml(sp)}</div>` : ''}
        <div class="acts"><button class="ghost" type="button" data-edit="${esc(log.id)}">${T("Bearbeiten")}</button><button class="ghost" type="button" data-tpl="${esc(log.id)}">${T("Als Vorlage speichern")}</button><button class="ghost" type="button" data-aus="${esc(log.id)}">${esc(zaehlt(log) ? T("erchk.btn.aus") : T("erchk.btn.doch"))}</button><button class="xbtn" type="button" data-del="${esc(log.id)}">${T("Löschen")}</button></div>
      </div>
    </div>`;
  }

  function vlReveal(iso){
    const c = $(`#vlList [data-d="${iso}"]`); if(!c) return;
    c.scrollIntoView({block:'center'}); // bewusst ohne smooth (Reduced Motion)
    c.classList.add('flash'); setTimeout(() => c.classList.remove('flash'), 1600);
    const h = $('.head', c); if(h) h.focus({preventScroll:true});
  }
  function jumpToVlDay(iso){
    if(!logById(iso)) return;
    if(!rangeDays().includes(iso)) vlOlder = true;
    vlOpen.add(iso); renderVlList(); vlReveal(iso);
  }
  function toggleVlCard(card){
    const id = card.dataset.d; vlOpen.has(id) ? vlOpen.delete(id) : vlOpen.add(id);
    card.classList.toggle('open', vlOpen.has(id)); const h = $('.head', card); if(h) h.setAttribute('aria-expanded', String(vlOpen.has(id)));
  }
  // „armed"-Löschen: 1. Klick fragt nach (4 s), 2. Klick löscht
  function vlArmed(btn, idleText, run){
    if(btn.dataset.armed !== '1'){
      btn.dataset.armed = '1'; btn.textContent = T("Wirklich löschen?");
      clearTimeout(btn._vlT); btn._vlT = setTimeout(() => { btn.dataset.armed = ''; btn.textContent = idleText; }, 4000);
      return;
    }
    clearTimeout(btn._vlT); btn.dataset.armed = ''; btn.textContent = idleText; run();
  }

  // ----- Dialog „Tag erfassen / bearbeiten" -----
  function vlRefDoc(){ return beispieltagList.find(t => t.id === $('#vlRef').value) || null; }
  function openVlModal(id){
    if(!db){ toast(T("Keine Datenbank-Verbindung.")); return; }
    if(!(loaded.beispieltag && loaded.lebensmittel) || !beispieltagList.length){ toast(T("Referenztage und Lebensmittel sind noch nicht geladen.")); return; }
    const ex = id ? logById(id) : null; if(id && !ex) return;
    vlOpener = document.activeElement || null;
    vlEditId = ex ? ex.id : null;
    $('#vlModalTitle').textContent = ex ? `${T("Tag bearbeiten ({id})", {id: fmtDate(ex.id)})}` : T("Tag erfassen");
    const dat = $('#vlDatum'); dat.max = todayISO(); dat.value = ex ? ex.id : todayISO(); dat.readOnly = false;
    const sel = $('#vlRef');
    /* Fehlt die Vorlage des Tages (gelöscht), steht sie als eigener Eintrag oben: Der Dialog zeigt dann die Mahlzeiten des Tages, nie die einer anderen Vorlage */
    const gone = !!(ex && ex.referenz && !beispieltagList.some(t => t.id === ex.referenz)), none = !!(ex && !ex.referenz);
    sel.innerHTML = ((gone || none) ? `<option value="">${esc(gone ? T("erchk.edit.vorlage.weg", {id: ex.referenz}) : T("erchk.edit.vorlage.keine"))}</option>` : '') +
      beispieltagList.map(t => `<option value="${esc(t.id)}">${esc(tagName(t))}</option>`).join('');
    let last = null; try{ last = localStorage.getItem('ernaehrung_logRef'); }catch(e){}
    const has = rid => !!rid && beispieltagList.some(t => t.id === rid);
    sel.value = (gone || none) ? '' : ex ? ex.referenz : ([last, 'standard', activeTagId].find(has) || beispieltagList[0].id);
    vlOrigRef = ex ? sel.value : null;   // Ausgangswert der Vorlagen-Auswahl; jede andere Auswahl gilt als ausdrückliche Wahl
    $('#vlNotiz').value = ex ? (ex.notiz || '') : '';
    const del = $('#vlDeleteBtn'); del.hidden = !ex; del.textContent = T("Löschen"); del.dataset.armed = '';
    buildVlMeals(); updateVlOverwrite(); updateVlSum();
    $('#vlModalBackdrop').classList.add('open');
    (ex ? sel : dat).focus();
  }
  function closeVlModal(){
    const bd = $('#vlModalBackdrop'); if(!bd) return;
    const wasOpen = bd.classList.contains('open');
    bd.classList.remove('open'); vlEditId = null; vlOrigRef = null; vlGeprueftOnSave = false;
    const del = $('#vlDeleteBtn'); clearTimeout(del._vlT); del.dataset.armed = ''; del.textContent = T("Löschen");
    if(wasOpen && vlOpener && vlOpener.isConnected && typeof vlOpener.focus === 'function'){ try{ vlOpener.focus(); }catch(e){} }
    vlOpener = null;
  }
  /* Wählbare Mahlzeiten des Dialogs: [{key, m, tag}]. tag = die Mahlzeit stammt aus dem bearbeiteten Tag (eigene Lebensmittel und Mengen).
     Neuer Tag oder ausdrücklich andere Vorlage: die Mahlzeiten der Vorlage. Bearbeiten ohne Vorlagenwechsel: die Mahlzeiten des Tages
     plus (nur wenn die Vorlage des Tages noch existiert) deren übrige Mahlzeiten zum Nachtragen. */
  function vlExplicitRef(){ return vlOrigRef !== null && $('#vlRef').value !== vlOrigRef; }
  function vlCands(){
    const ex = vlEditId ? logById(vlEditId) : null, ref = vlRefDoc();
    if(!ex || vlExplicitRef()) return refMeals(ref).map((m, i) => ({key: mealKey(m, i), m, tag: false}));
    const seen = new Set(), out = [];
    (Array.isArray(ex.mahlzeiten) ? ex.mahlzeiten : []).forEach((m, j) => {
      if(!m || typeof m !== 'object') return;
      let key = mealKey(m, j); if(seen.has(key)) key += '#' + j;
      seen.add(key); out.push({key, m, tag: true});
    });
    refMeals(ref).forEach((m, i) => { const key = mealKey(m, i); if(!seen.has(key)){ seen.add(key); out.push({key, m, tag: false}); } });
    return out;
  }
  function buildVlMeals(){
    const box = $('#vlMeals'), cs = vlCands();
    if(!cs.length){ box.innerHTML = '<div class="empty-note" style="padding:6px 0">'+T("Dieser Referenztag hat keine Mahlzeiten mit Lebensmitteln. Gespeichert wird ein Tag ohne Mahlzeiten.")+"</div>"; return; }
    const ex = vlEditId ? logById(vlEditId) : null, explicit = vlExplicitRef();
    box.innerHTML = cs.map(c => {
      const m = c.m, key = c.key;
      const on = !ex ? true : c.tag ? true : explicit ? (Array.isArray(ex.mahlzeiten) ? ex.mahlzeiten : []).some((x, j) => mealKey(x, j) === key) : false;
      const s = macroSum(m.items || []).sum;
      return `<label class="vl-meal${on ? '' : ' off'}"><input type="checkbox" data-key="${esc(key)}"${on ? ' checked' : ''}>` +
        `<span><span class="mn">${esc(mealNm(m.name || SLOT_DE[m.slot] || key))}</span>${m.zeit ? `<span class="mz">${esc(m.zeit)}</span>` : ''}</span>` +
        `<span class="nut">${esc(fmt(s.kcal, 0))} kcal · ${esc(fmtFix(s.protein_g, 1))} g P</span></label>`;
    }).join('');
  }
  function collectVl(){
    const ex = vlEditId ? logById(vlEditId) : logById($('#vlDatum').value), edit = vlEditId ? ex : null;
    const explicit = vlExplicitRef(), sel = vlRefDoc();
    /* Vorlage des Dokuments: ohne Wechsel die des Tages (auch wenn sie fehlt), sonst die gewählte */
    const ref = edit && !explicit ? refDocOf(edit) : sel;
    /* "" = Tag ohne Vorlage (log_meal ohne Referenztag, fremde Schreiber): erlaubt, die Summe kommt nur aus den eigenen Mahlzeiten und Extras */
    const refId = edit && !explicit ? (edit.referenz || '') : (sel ? sel.id : null);
    const checked = new Set($$('#vlMeals input[data-key]').filter(i => i.checked).map(i => i.dataset.key));
    const meals = [], skipped = [];
    vlCands().forEach(c => {
      if(!checked.has(c.key)){ skipped.push(c); return; }
      const m = c.m, o = JSON.parse(JSON.stringify(m));
      if(!c.tag){ Object.assign(o, {name: String(m.name || SLOT_DE[m.slot] || c.key), zeit: String(m.zeit || '')}); if(m.slot) o.slot = m.slot; }
      meals.push(o);
    });
    /* ausgelassen: Beim Bearbeiten ohne Vorlagenwechsel bleiben die schon ausgelassenen Schlüssel, solange sie abgewählt sind; dazu kommen abgewählte Mahlzeiten des Tages */
    let ausgelassen;
    if(edit && !explicit){
      const skipKeys = new Set(skipped.map(c => c.key));
      ausgelassen = (Array.isArray(edit.ausgelassen) ? edit.ausgelassen : []).filter(k => skipKeys.has(k) || !vlCands().some(c => c.key === k));
      skipped.filter(c => c.tag).forEach(c => { if(!ausgelassen.includes(c.key)) ausgelassen.push(c.key); });
    }else ausgelassen = skipped.map(c => c.key);
    /* Beim Bearbeiten kommen Extras und Vorgaben vom bearbeiteten Tag (auch bei geändertem Datum), beim Neuanlegen vom Zieldatum */
    const extra = ex && Array.isArray(ex.extra) ? JSON.parse(JSON.stringify(ex.extra)) : [];
    return {ref, refId, explicit, meals, ausgelassen, extra, ex, r: macroSum(meals.reduce((a, m) => a.concat(m.items || []), []).concat(extra))};
  }
  function updateVlSum(){
    const c = collectVl(), el = $('#vlSum');
    if(c.refId === null && !c.ref){ el.textContent = ''; return; }
    const s = c.r.sum, z = k => tagZiel(c.ref || stdRef(), k), warn = summeWarn(c.r);
    el.innerHTML = T("Summe")+" <b>"+esc(fmt(s.kcal, 0))+"</b> kcal · <b>"+esc(fmtFix(s.protein_g, 1))+"</b> "+T("g Protein ·")+" <b>"+esc(fmtFix(s.ballaststoffe_g, 1))+"</b> "+T("g Ballaststoffe")+"<br>"+T("Ziel {x} kcal · ≥ {x2} g Protein · ≥ {x3} g Ballaststoffe{x4}", {x: esc(fmt(z('ziel_kcal'), 0)), x2: esc(fmt(z('ziel_protein'), 0)), x3: esc(fmt(z('ziel_ballaststoffe'), 0)), x4: warn.length ? `<br><span class="lo">${esc(warn.join(' '))}</span>` : ''});
  }
  function updateVlOverwrite(){
    const d = $('#vlDatum').value, ref = $('#vlRef').value, edit = vlEditId ? logById(vlEditId) : null, msgs = [];
    if(edit && vlExplicitRef()) msgs.push(T("Referenztag geändert: Die Mahlzeiten stammen jetzt aus dem neuen Referenztag."));
    else if(edit && edit.referenz && !beispieltagList.some(t => t.id === edit.referenz)) msgs.push(T("erchk.edit.vorlage.weg.hinweis", {id: edit.referenz}));
    if(edit && edit.quelle === 'auto') msgs.push(T("auto.er.bearbeiten.hinweis"));
    if(edit && d && d !== vlEditId) msgs.push(T("erchk.move.hinweis", {alt: fmtDate(vlEditId), neu: fmtDate(d)}));
    const other = d && d !== vlEditId ? logById(d) : null;
    if(other) msgs.push(`${T("Überschreibt den Eintrag vom {d} ({kcal} kcal, Quelle {other}).", {d: fmtDate(d), kcal: fmt(logSum(other).sum.kcal, 0), other: srcName(other)})}`);
    const box = $('#vlOverwrite');
    box.className = 'status-banner' + (msgs.length ? ' show' : '');
    box.innerHTML = msgs.length ? `<span>${msgs.map(esc).join('<br>')}</span>` : '';
    const same = edit || logById(d), ext = same && Array.isArray(same.extra) ? same.extra.map(extraText).filter(Boolean) : [], xb = $('#vlExtras');
    xb.hidden = !ext.length; xb.textContent = ext.length ? T("Extras aus dem bestehenden Eintrag bleiben erhalten: {x}.", {x: ext.join(', ')}) : '';
  }
  // Blatt „Tag ersetzen?“ über dem Dialog; true = Ersetzen, false = Abbrechen (Dialog bleibt offen)
  function confirmReplace(datum, ziel){
    return new Promise(resolve => {
      let done = false;
      const fin = v => { if(!done){ done = true; resolve(v); } };
      const h = BL.ui.sheet(BL.nav.root('er'), {title: T("erchk.ersetzen.title", {datum: fmtDate(datum)}), cls: 'erchk-sheet',
        html: '<p>' + esc(T("erchk.ersetzen.text", {datum: fmtDate(datum), kcal: fmt(logSum(ziel).sum.kcal, 0), quelle: srcName(ziel)})) + '</p>' +
          '<div class="erchk-btns"><button type="button" class="primary" data-vl="ersetzen">' + esc(T("erchk.ersetzen.ja")) + '</button><button type="button" class="btn ghost" data-vl="abbrechen">' + esc(T("erchk.ersetzen.nein")) + '</button></div>',
        onClose: () => fin(false)});
      h.bg.style.zIndex = 80;   // über dem Dialog (z-index 70)
      h.body.addEventListener('click', e => {
        const b = e.target.closest && e.target.closest('[data-vl]'); if(!b) return;
        fin(b.dataset.vl === 'ersetzen'); h.close();
      });
    });
  }
  const inh0 = o => JSON.stringify(sortKeys(o));
  async function saveVlLog(){
    if(vlSaving) return;
    const datum = $('#vlDatum').value;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(datum) || isNaN(new Date(datum + 'T12:00:00'))){ toast(T("Datum fehlt oder ist ungültig.")); return; }
    if(datum > todayISO()){ toast(T("Das Datum liegt in der Zukunft.")); return; }
    if(!db){ toast(T("Keine Datenbank-Verbindung.")); return; }
    const c = collectVl(); if(c.refId === null){ toast(T("Referenztag fehlt.")); return; }
    const editId = vlEditId, umzug = !!editId && datum !== editId, ziel = logById(datum);
    /* belegtes Zieldatum (Umzug oder Neuanlegen): erst fragen, Abbrechen lässt den Dialog offen */
    if(ziel && (umzug || !editId)){
      vlSaving = true;
      let ok = false; try{ ok = await confirmReplace(datum, ziel); }finally{ vlSaving = false; }
      if(!ok) return;
    }
    const notiz = $('#vlNotiz').value.trim(), now = new Date().toISOString();
    let doc;
    if(editId && c.ex){
      /* Bearbeiten: vom bestehenden Tag ausgehen, damit unbekannte Felder anderer Schreiber (Chat, Coach, Auto-Füllen) bleiben (N-1).
         Ändern sich weder Mahlzeiten noch Ausgelassenes, Extras oder Vorlage, bleiben auch quelle, erfasst, summe und summe_hinweis wie sie sind. */
      const ex = c.ex, inh = o => JSON.stringify(sortKeys(o));
      const geaendert = inh([c.meals, c.ausgelassen, c.extra, c.refId]) !== inh([ex.mahlzeiten || [], ex.ausgelassen || [], ex.extra || [], ex.referenz || '']);
      doc = JSON.parse(JSON.stringify(ex)); delete doc.id;   // id stammt aus der geladenen Zeile, nicht aus dem Dokument
      /* Felder, die der Tag nicht hatte (ausgelassen, extra, notiz, referenz, mahlzeiten), nur setzen, wenn sie jetzt einen Inhalt haben: Speichern ohne Änderung ändert das Dokument nicht (F-11) */
      doc.datum = datum;
      [['referenz', c.refId, ''], ['ausgelassen', c.ausgelassen, []], ['extra', c.extra, []], ['mahlzeiten', c.meals, []], ['notiz', notiz, '']].forEach(([k, v, leer]) => {
        if(k in ex || inh([v]) !== inh([leer])) doc[k] = v;
      });
      if(geaendert || !ex.summe || typeof ex.summe !== 'object'){
        doc.summe = c.r.sum; doc.summe_hinweis = mergeSummeHinweis(ex, c.r);
        doc.quelle = 'app'; doc.erfasst = now;
      }
    }else{
      doc = {datum, referenz:c.refId, ausgelassen:c.ausgelassen, extra:c.extra, mahlzeiten:c.meals, summe:c.r.sum, summe_hinweis:summeHinweis(c.r), notiz, quelle:'app', erfasst:now};
    }
    const keepVer = !!editId && !c.explicit && c.ex && num(c.ex.referenz_version) !== null;
    const rv = keepVer ? num(c.ex.referenz_version) : num(c.ref && c.ref.version);
    const unveraendert = !!editId && c.ex && !c.explicit && inh0([c.meals, c.ausgelassen, c.extra, c.refId]) === inh0([c.ex.mahlzeiten || [], c.ex.ausgelassen || [], c.ex.extra || [], c.ex.referenz || '']);
    if(!c.refId) delete doc.referenz_version;   // ohne Vorlage keine Vorlagenversion
    else if(unveraendert && !(c.ex && num(c.ex.referenz_version) !== null)) delete doc.referenz_version;   // F-11: fehlte sie vorher, wird sie nicht ergänzt
    else if(rv !== null) doc.referenz_version = rv; else if(c.ex && num(c.ex.referenz_version) !== null) doc.referenz_version = num(c.ex.referenz_version);
    /* weitere Felder des bearbeiteten Tages bleiben: "nur Extras" (basis) nur solange keine Mahlzeit dabei ist; manuell ergänzte Extras des Auto-Füllens */
    if(doc.basis === 'offen' && c.meals.length) delete doc.basis;
    /* Marker des bearbeiteten Tags bleiben erhalten; ein bewusst bearbeiteter Tag gilt als geprüft */
    if(editId || vlGeprueftOnSave) doc.geprueft = now;
    const existed = !!editId || !!ziel, btn = $('#vlSaveBtn');
    vlSaving = true; btn.disabled = true;
    try{
      /* Umzug: den alten Tag zuerst sperren (Tombstone), erst dann schreiben und löschen. Ein Auto-Füllen-Lauf dazwischen legt den alten Tag so nie neu an.
         Scheitert das Sperren, passiert nichts weiter: kein neuer Tag, der alte bleibt, der Dialog bleibt offen. */
      if(umzug && BL.autofill && BL.autofill.block){
        let ok = false; try{ ok = (await BL.autofill.block('er', editId)) !== false; }catch(e){ console.warn('autofill', e); }
        if(!ok){ toast(T("erchk.move.blockfehler")); return; }
      }
      await db.doc('ernaehrung_log/' + datum).set(JSON.parse(JSON.stringify(doc))); // JSON-Kopie: nie undefined im Dokument
      vlGeprueftOnSave = false;
      let moveErr = false;
      if(umzug){
        /* Schreiben vor Löschen: bricht das Löschen ab, gibt es den Tag doppelt statt gar nicht */
        try{
          await db.doc('ernaehrung_log/' + editId).delete(); vlOpen.delete(editId);
        }catch(e){ console.warn(e); moveErr = true; }
      }
      closeVlModal();
      vlOpen.add(datum); vlFocusId = datum; if(!rangeDays().includes(datum)) vlOlder = true;
      renderVl();
      if(!vlQuiet) toast(umzug ? (moveErr ? T("erchk.move.fehler", {alt: fmtDate(editId)}) : T("erchk.move.toast", {datum: fmtDate(datum)})) : existed ? T("Eintrag aktualisiert.") : T("Tag gespeichert."));
    }catch(e){ console.error(e); toast(T("Speichern fehlgeschlagen.")); }
    finally{ vlSaving = false; btn.disabled = false; }
  }
  async function deleteVlLog(id){
    if(!db){ toast(T("Keine Datenbank-Verbindung.")); return; }
    const prev = logById(id);
    try{
      await db.doc('ernaehrung_log/' + id).delete(); vlOpen.delete(id);
      // ein gelöschter Auto-Tag darf nicht wieder automatisch entstehen (Tombstone)
      const auto = !!(prev && prev.quelle === 'auto' && BL.autofill);
      if(auto) await BL.autofill.noteDelete('ernaehrung_log', id, prev).catch(e => console.warn('autofill', e));
      toast(auto ? T("auto.er.geloescht") : T("Gelöscht."));
    }
    catch(e){ console.error(e); toast(T("Löschen fehlgeschlagen.")); }
  }

  // ----- „Als Vorlage speichern": aus einem ernaehrung_log-Eintrag ein neues beispieltag-Dokument (gleiches Muster wie „Kopieren") -----
  let tplLogId = null, tplOpener = null, tplSaving = false;
  const TPL_SLOTS = [...MAIN_SLOTS, ...SNACK_SLOTS].map(([k]) => k);
  const tplSlotByName = n => { n = String(n || ''); return TPL_SLOTS.find(k => SLOT_DE[k] === n) || null; };
  const tplClone = o => JSON.parse(JSON.stringify(o == null ? null : o));
  function tplBuild(log, extraSlot){
    const slots = {}, dropped = []; let unassigned = 0;
    const ensure = k => slots[k] || (slots[k] = {slot: k, name: SLOT_DE[k] || k, zeit: '', items: []});
    const push = (k, it, lbl) => { const o = {ref: String(it.ref), f: num(it.f) ?? 1}; const l = String(lbl || ''); if(l) o.label = l; ensure(k).items.push(o); };
    (Array.isArray(log.mahlzeiten) ? log.mahlzeiten : []).forEach(m => {
      if(!m) return;
      let k = m.slot && SLOT_DE[m.slot] ? m.slot : tplSlotByName(m.name);
      const own = !!k;
      if(!own){ k = extraSlot; unassigned++; }
      const t = ensure(k); if(own && !t.zeit && m.zeit) t.zeit = String(m.zeit);   // Uhrzeit nur von Mahlzeiten, die ihrem eigenen Slot zugeordnet sind
      (Array.isArray(m.items) ? m.items : []).forEach(it => { if(it && it.ref) push(k, it, it.label); else if(it){ const x = extraText(it); if(x) dropped.push(x); } });
    });
    let extraRefs = 0;
    (Array.isArray(log.extra) ? log.extra : []).forEach(e => {
      if(e && typeof e === 'object' && e.ref){ extraRefs++; push(extraSlot, e, e.label || e.menge_text); }
      else { const x = extraText(e); if(x) dropped.push(x); }
    });
    const mahlzeiten = TPL_SLOTS.filter(k => slots[k] && slots[k].items.length).map(k => slots[k]);
    return {mahlzeiten, dropped, needSlot: extraRefs > 0 || unassigned > 0};
  }
  function tplRef(log){ return refDocOf(log) || stdRef(); }
  function openTplModal(id){
    const log = logById(id); if(!log) return;
    if(!db){ toast(T("Keine Datenbank-Verbindung.")); return; }
    if(!(loaded.beispieltag && loaded.lebensmittel)){ toast(T("Referenztage und Lebensmittel sind noch nicht geladen.")); return; }
    tplLogId = id; tplOpener = document.activeElement || null;
    const ref = tplRef(log);
    $('#tplModalTitle').textContent = T("Als Vorlage speichern ({d})", {d: fmtDate(id)});
    $('#tplNameInp').value = T("Tag vom {d}", {d: fmtDate(id)});
    $('#tplZielKcal').value = tagZiel(ref, 'ziel_kcal'); $('#tplZielProtein').value = tagZiel(ref, 'ziel_protein');
    $('#tplZielBallaststoffe').value = tagZiel(ref, 'ziel_ballaststoffe'); $('#tplZielGesFett').value = tagZiel(ref, 'ziel_ges_fett');
    const sel = $('#tplExtraSlot'); sel.innerHTML = TPL_SLOTS.map(k => `<option value="${k}">${esc(SLOT_NAMES[k])}</option>`).join(''); sel.value = 'snack_abend';
    updateTplInfo();
    $('#tplModalBackdrop').classList.add('open'); $('#tplNameInp').focus(); $('#tplNameInp').select();
  }
  function closeTplModal(){
    const bd = $('#tplModalBackdrop'); if(!bd) return;
    const wasOpen = bd.classList.contains('open'); bd.classList.remove('open'); tplLogId = null;
    if(wasOpen && tplOpener && tplOpener.isConnected && typeof tplOpener.focus === 'function'){ try{ tplOpener.focus(); }catch(e){} }
    tplOpener = null;
  }
  function updateTplInfo(){
    const log = tplLogId ? logById(tplLogId) : null; if(!log) return;
    const b = tplBuild(log, $('#tplExtraSlot').value), ref = tplRef(log);
    $('#tplExtraRow').hidden = !b.needSlot;
    const name = $('#tplNameInp').value.trim(), hint = $('#tplNameHint');
    const dup = !!name && beispieltagList.some(t => t.id === slug(name) || tagName(t) === name);
    hint.hidden = !dup; hint.textContent = dup ? T("Eine Vorlage „{name}\" gibt es schon – es wird eine zweite angelegt.", {name}) : '';
    const items = b.mahlzeiten.reduce((a, m) => a.concat(m.items), []), r = macroSum(items), s = r.sum;
    const skipped = (Array.isArray(log.ausgelassen) ? log.ausgelassen : []).map(k => slotLabel(log, k));
    const lines = [T("{n, plural, one {# Mahlzeit} other {# Mahlzeiten}} · {k, plural, one {# Lebensmittel} other {# Lebensmittel}} · ca. {kcal} kcal", {n: b.mahlzeiten.length, k: items.length, kcal: fmt(s.kcal, 0)})];
    if(r.unknown.length) lines.push(T("Nicht in der Lebensmittel-Datenbank (zählt als 0): {x}.", {x: [...new Set(r.unknown)].join(', ')}));
    if(ref) lines.push(T("Ziele und Supplements kommen aus „{ref}\".", {ref: tagName(ref)}));
    if(skipped.length) lines.push(T("Ausgelassene Mahlzeiten ({x}) kommen nicht in die Vorlage.", {x: skipped.join(', ')}));
    if(b.dropped.length) lines.push(T("Nicht übernommen (ohne Nährwerte): {x}.", {x: b.dropped.join(', ')}));
    $('#tplInfo').innerHTML = lines.map(esc).join('<br>');
  }
  async function saveTpl(){
    if(tplSaving) return;
    const log = tplLogId ? logById(tplLogId) : null; if(!log){ closeTplModal(); return; }
    const name = $('#tplNameInp').value.trim(); if(!name){ toast(T("Name fehlt.")); return; }
    if(!db){ toast(T("Keine Datenbank-Verbindung.")); return; }
    const b = tplBuild(log, $('#tplExtraSlot').value);
    if(!b.mahlzeiten.length){ toast(T("Dieser Tag hat keine Mahlzeiten mit Lebensmitteln – daraus lässt sich keine Vorlage machen.")); return; }
    const ref = tplRef(log);
    const id = newTagId(name);
    const data = {
      name, titel: name, mahlzeiten: b.mahlzeiten, supplements: tplClone((ref && ref.supplements) || []), hinweis: '',
      ziel_kcal: num($('#tplZielKcal').value) ?? tagZiel(ref, 'ziel_kcal'), ziel_protein: num($('#tplZielProtein').value) ?? tagZiel(ref, 'ziel_protein'),
      ziel_ballaststoffe: num($('#tplZielBallaststoffe').value) ?? tagZiel(ref, 'ziel_ballaststoffe'), ziel_ges_fett: num($('#tplZielGesFett').value) ?? tagZiel(ref, 'ziel_ges_fett'),
      quelle_datum: log.id, quelle_referenz: String(log.referenz || '')
    };
    ['modus', 'naehrstoff_ziele', 'essensfenster'].forEach(k => { if(ref && ref[k] !== undefined) data[k] = tplClone(ref[k]); });
    const btn = $('#tplSaveBtn'); tplSaving = true; btn.disabled = true;
    try{
      await db.doc('beispieltag/' + id).set(tplClone(data));
      tplOpener = null;   // der auslösende Knopf liegt gleich in einem verborgenen Reiter: Fokus nicht dorthin zurück
      closeTplModal();
      showTab('tag');
      selectNewTag(id);
      const panel = $('#panel-tag'); if(panel && panel.scrollIntoView) panel.scrollIntoView({block:'start'});
      const chip = $('#tagChips .chip.on'); if(chip) chip.focus({preventScroll:true});
      toast(T("„{name}\" als Vorlage gespeichert.", {name}));
    }catch(e){ console.error(e); toast(T("Speichern fehlgeschlagen.")); }
    finally{ tplSaving = false; btn.disabled = false; }
  }
  $('#tplCancelBtn').addEventListener('click', closeTplModal);
  $('#tplModalBackdrop').addEventListener('click', e => { if(e.target.id === 'tplModalBackdrop') closeTplModal(); });
  $('#tplSaveBtn').addEventListener('click', saveTpl);
  $('#tplNameInp').addEventListener('input', updateTplInfo);
  $('#tplExtraSlot').addEventListener('change', updateTplInfo);

  // ----- Heute (Startansicht) -----
  // Tageskarte: Ring kcal, Protein und Ballaststoffe gegen die Ziele des Referenztags; ein Primärknopf. Liest nur, schreibt über saveVlLog.
  /* Protokolle (core/72-protokolle.js): Vorlage des Tages aus dem Ernährungsprotokoll, sonst wie bisher der Standardtag */
  const protoRef = () => { try{ const v = BL.protokolle && BL.protokolle.geladen() ? BL.protokolle.vorlage() : null; return v ? beispieltagList.find(t => t.id === v) || null : null; }catch(e){ return null; } };
  const stdRef = () => protoRef() || beispieltagList.find(t => t.id === 'standard') || beispieltag || beispieltagList[0] || null;
  function todayInfo(){
    const iso = todayISO(), log = logById(iso), ref = log ? refDocOf(log) : stdRef();
    const z = k => tagZiel(ref || null, k), s = log ? logSum(log).sum : null;
    const rs = !log && ref && loaded.lebensmittel ? macroSum(allItems(ref)).sum : null;   // Standardtag als gepunktete Vorschau (nur Anzeige)
    return {iso, log, ref, kcal: s ? num(s.kcal) : null, protein: s ? num(s.protein_g) : null, fiber: s ? num(s.ballaststoffe_g) : null,
      zKcal: z('ziel_kcal'), zProtein: z('ziel_protein'), zFiber: z('ziel_ballaststoffe'),
      refKcal: rs ? num(rs.kcal) : null, refProtein: rs ? num(rs.protein_g) : null, refFiber: rs ? num(rs.ballaststoffe_g) : null};
  }
  // Für Heute (Ring 3): BL.er.today() liefert den Stand des heutigen Tages, sobald das Modul gestartet ist
  BL.er = Object.assign(BL.er || {}, {today: () => {
    if(!(loaded.ernaehrung_log && loaded.beispieltag && loaded.lebensmittel)) return null;
    const t = todayInfo();
    return {datum: t.iso, erfasst: !!t.log, uebernommen: !!(t.log && t.log.referenz), kcal: t.kcal, ziel_kcal: t.zKcal, protein_g: t.protein, ziel_protein: t.zProtein, ballaststoffe_g: t.fiber, ziel_ballaststoffe: t.zFiber,
      pct: t.log && t.kcal !== null && t.zKcal > 0 ? Math.round(t.kcal / t.zKcal * 100) : null};
  }});
  const nf0 = n => fmt(n, 0);
  const satzP = p => { const o = Object.assign({}, p); ['n', 'kcal', 'z'].forEach(k => { if(typeof o[k] === 'number') o[k] = nf0(o[k]); }); return o; };
  // Zeitliste der heutigen Einträge: Mahlzeiten mit Uhrzeit (falls vorhanden) und kcal, dazu Extras
  function heuteListe(log){
    const rows = [];
    (Array.isArray(log.mahlzeiten) ? log.mahlzeiten : []).forEach(m => {
      const items = Array.isArray(m && m.items) ? m.items : []; if(!items.length) return;
      const kc = loaded.lebensmittel ? macroSum(items).sum.kcal : null;
      rows.push({zeit: m.zeit || '', titel: mealNm((m && m.name) || SLOT_DE[m && m.slot] || ''), wert: kc !== null ? fmt(kc, 0) + ' kcal' : '', punkt: 'ok'});
    });
    (Array.isArray(log.extra) ? log.extra : []).map(extraText).filter(Boolean).forEach(x => rows.push({zeit: '', titel: x, wert: '', punkt: 'ok'}));
    rows.sort((a, b) => (a.zeit || '99:99').localeCompare(b.zeit || '99:99'));
    return rows;
  }
  function renderHeute(){
    const box = $('#hdToday'); if(!box) return;
    renderHeuteRows(); safe(renderHeuteAuto); safe(renderHeuteSupp);
    const chartBox = $('#hdChartBox');
    if(!(loaded.ernaehrung_log && loaded.beispieltag && loaded.lebensmittel)){ box.className = 'hd-card'; box.innerHTML = '<p class="bl2-empty">'+esc(T('ernaehrung2.he.lade'))+"</p>"; chartBox.hidden = true; return; }
    const V = BL.ui.v2, E = BL.ernaehrung;
    const t = todayInfo(), log = t.log, done = !!log, root = BL.nav.root('er');
    const satz = E.heuteSatz({geladen: true, hatRef: !!t.ref, refKcal: t.refKcal, erfasst: done, ausgewertet: done ? zaehlt(log) : true,
      kcal: t.kcal, zKcal: t.zKcal, protein: t.protein, zProtein: t.zProtein, fiber: t.fiber, zFiber: t.zFiber});
    /* PB-8: ein Name für die Vorlage – der des Protokolls (Leiste, Chips, Satz, Kachel) */
    const refLbl = t.ref ? satzName(t.ref) : T("ernaehrung2.he.standardtag");
    const unterT = u => u.key === 'ernaehrung2.he.unter.vorschau' && t.zKcal > 0 ? T("er.pl.satz.vorlage", {name: refLbl, kcal: nf0(u.p.kcal), z: nf0(t.zKcal)}) : T(u.key, satzP(u.p));
    const kopf = '<h2 class="bl2-say">'+esc(T(satz.key, satzP(satz.p)))+'</h2>' + (satz.unter ? '<p class="bl2-sm">'+esc(unterT(satz.unter))+'</p>' : '');
    if(!t.ref && !done){
      box.className = 'hd-card';
      box.innerHTML = '<div class="bl2-empty hd-empty">'+kopf+'<button class="bl2-btn main" type="button" data-act="plan">'+esc(T("Zum Plan"))+'</button></div>';
      chartBox.hidden = true; BL.ui.setContext(root, ''); return;
    }
    const r = E.ringe({erfasst: done, kcal: t.kcal, protein: t.protein, fiber: t.fiber, zKcal: t.zKcal, zProtein: t.zProtein, zFiber: t.zFiber, ref: {kcal: t.refKcal, protein: t.refProtein, fiber: t.refFiber}});
    const over = done && E.heuteZustand('kcal', t.kcal, t.zKcal) === 'abweichend';   // S-5: wie der Satz mit der gerundeten Zahl
    const pv = (v, z) => (done ? fmtFix(v, 0) : (v !== null ? fmtFix(v, 0) : '–')) + ' ' + T("von") + ' ' + fmt(z, 0);
    const hw = box.clientWidth || ((window.innerWidth || 375) - 32), size = hw >= 310 ? 310 : 280;
    const rings = V.rings({groesse: size, ringe: [
      {label: T("Kalorien"), wert: r.kcal.wert, vorschau: r.kcal.vorschau, art: over ? 'dv' : 'ok', legende: done ? T("Kalorien") : T("er.he.leg.vorlage", {name: refLbl, kcal: nf0(t.refKcal !== null ? t.refKcal : 0)})},
      {label: T("Protein"), wert: r.protein.wert, vorschau: r.protein.vorschau, art: 'night', legende: pv(done ? t.protein : t.refProtein, t.zProtein) + ' g ' + T("Protein")},
      {label: T("Ballaststoffe"), wert: r.fiber.wert, vorschau: r.fiber.vorschau, art: 'sun', legende: pv(done ? t.fiber : t.refFiber, t.zFiber) + ' g ' + T("Ballaststoffe")}],
      mitte: {zahl: done && t.kcal !== null ? fmt(t.kcal, 0) : '0', unter: T("ernaehrung2.he.vonkcal", {z: nf0(t.zKcal)})}});
    /* PB-2: Legt log_meal (Schnell, Coach) den Tag an, stehen alle Mahlzeiten der Vorlage als `ausgelassen` im Dokument und `basis` ist „offen“.
       Das Feld bleibt, wie es ist (Auto-Füllen und Auswertung lesen es); nur die Anzeige ändert sich: kein „ohne …“, sondern „Vorlage noch offen“. */
    const offen = done && log.basis === 'offen' && log.auswerten !== false && !log.geprueft && !!t.ref && refMeals(t.ref).length > 0;
    const chips = done ? autoChips(log, offen) : [];
    if(offen) chips.push('<button type="button" class="vl-chip offen" data-act="ergaenzen">' + esc(T("er.he.chip.offen")) + '</button>');
    if(done && !offen){
      (Array.isArray(log.ausgelassen) ? log.ausgelassen : []).forEach(k => chips.push(`<span class="vl-chip skip">${T("ohne {log}", {log: esc(slotLabel(log, k))})}</span>`));
      (Array.isArray(log.extra) ? log.extra : []).map(extraText).filter(Boolean).forEach(x => chips.push(`<span class="vl-chip extra">+ ${esc(x)}</span>`));
    }
    const refLabel = t.ref ? vorlageName(t.ref) : T("ernaehrung2.he.standardtag");
    const alt = !done ? beispieltagList.filter(x => x.id !== (t.ref && t.ref.id) && refMeals(x).length) : [];
    const altHtml = alt.length > 0 ? `<div class="hd-alt"><span>${T("Oder wie:")}</span>${alt.map(x => `<button type="button" class="chip" data-act="use" data-tagid="${esc(x.id)}" aria-label="${T("Heute wie {refName} erfassen", {refName: esc(vorlageName(x))})}">${esc(vorlageName(x))}</button>`).join('')}</div>` : '';
    const cta = offen ? V.btn({art: 'big', text: T("ernaehrung2.he.cta.std", {name: refLabel}), klein: T("ernaehrung2.he.tipp1"), act: 'ergaenzen'}) : done ? V.btn({art: 'big', text: T("ernaehrung2.he.cta.mahlzeit"), act: 'quick'}) : V.btn({art: 'big', text: T("ernaehrung2.he.cta.std", {name: refLabel}), klein: T("ernaehrung2.he.tipp1"), act: 'std'});
    /* PB-8: die Kachel „Lebensmittel“ heißt „Suchen“ (der Reiter „Lebensmittel“ ist die Datenbank) */
    const tSuchen = {icon: 'suche', text: T("er.he.act.suchen"), act: 'foods'};
    const tiles = V.acts(offen
      ? [{icon: 'blitz', text: T("ernaehrung2.he.act.schnell"), act: 'quick'}, {icon: 'regler', text: T("Bearbeiten"), act: 'edit'}, tSuchen]
      : done
      ? [{icon: 'regler', text: T("Bearbeiten"), act: 'edit'}, {icon: 'ernaehrung', text: T("ernaehrung2.he.act.vorlage"), act: 'tpl'}, tSuchen]
      : [{icon: 'blitz', text: T("ernaehrung2.he.act.schnell"), act: 'quick'}, {icon: 'regler', text: T("ernaehrung2.he.act.abw"), act: 'dev'}, tSuchen]);
    const scanBtn = BL.essenscodeUi ? V.btn({art: 'side', text: T("ec.scan.label"), act: 'scan'}) : '';
    const liste = done ? heuteListe(log) : [];
    const listeHtml = liste.length ? `<div class="hd-liste${liste.some(x => x.zeit) ? '' : ' no-t'}" role="group" aria-label="${esc(T("ernaehrung2.he.liste"))}">${liste.map(x => V.row(x)).join('')}</div>` : '';
    box.className = 'hd-card';
    box.innerHTML = '<div class="hd-kopf">'+kopf+'</div>'+rings+(chips.length ? `<div class="vl-chips">${chips.join('')}</div>` : '')+(done && log.notiz ? `<div class="nz">${esc(log.notiz)}</div>` : '')+
      cta + tiles + scanBtn + altHtml + '<div class="hd-hint" id="hdHint"></div>' + listeHtml;
    renderHeuteHint();
    // Auto-Füllen: Hinweis, was morgen mit diesem Tag geschieht
    const af = autoState();
    if(af.on && af.ok && (!done || log.basis === 'offen')) box.insertAdjacentHTML('beforeend', '<p class="small hd-af-note">' + esc(done ? T("auto.er.heute.basis") : T("auto.er.heute.offen", {vorlage: af.name})) + '</p>');
    BL.ui.setContext(root, done && t.kcal !== null ? T("heute {kcal} kcal", {kcal: fmt(t.kcal, 0)}) : T("heute offen"));
    renderHeuteChart();
  }
  /* ---------- Supplements im Ernährungsbereich (Auftrag 21.11.2026) ----------
     Heute: Karte „Einnahme heute“ aus core/77-ext-log.js (BL.intake.karte), Tipp auf ein Paket öffnet das Blatt zum Abhaken.
     Verlauf: je Tag Chip „Supplements n/m · v“ und im aufgeklappten Tag die Pakete mit Namen (aus sp_log; Version aus sp_plan nach Datum).
     Plan: aktueller Supplement-Plan mit Version und Liste früherer Versionen (core/77-sp-plan.js). */
  const spZeitLabel = z => { try{ return BL.intake.zeitLabel(z); }catch(e){ return z; } };
  const spOrder = list => { try{ return BL.intake.orderZeiten(list); }catch(e){ return list.slice(); } };
  function spVersionAt(datum){ try{ return BL.spPlan ? BL.spPlan.versionAt(spPlans, datum) : null; }catch(e){ return null; } }
  function spName(id, v){
    if(spItems[id]) return spItems[id].name || id;
    let n = null; if(v && v.pakete) Object.keys(v.pakete).forEach(z => (v.pakete[z] || []).forEach(e => { if(e.id === id) n = e.name; }));
    return n || id;
  }
  /* Tag aus sp_log: {n genommen, m geplant, v Version, pakete:[{zeit, quelle, items:[{name, ok}]}]} oder null */
  function spDay(datum){
    const ls = spLogs.filter(l => l && l.datum === datum && l.items && typeof l.items === 'object');
    if(!ls.length) return null;
    const v = spVersionAt(datum), by = {}; ls.forEach(l => { by[l.zeit] = l; });
    let n = 0, m = 0;
    const pakete = spOrder(Object.keys(by)).map(z => {
      const l = by[z], items = Object.keys(l.items).map(id => ({name: spName(id, v), ok: l.items[id] === true})).sort((a, b) => a.name.localeCompare(b.name, LOC()));
      items.forEach(i => { m++; if(i.ok) n++; });
      return {zeit: z, quelle: l.quelle || '', items};
    });
    return {n, m, v, pakete};
  }
  function spChip(sp){ return T("Supplements {n}/{m}", {n: sp.n, m: sp.m}) + (sp.v ? ' · v' + sp.v.version : ''); }
  function spDayHtml(sp){
    return sp.pakete.map(p => {
      const auto = p.quelle === 'auto' ? ' · ' + T("automatisch") : p.quelle === 'training' ? ' · ' + T("beim Training") : '';
      return `<div class="meal-t"><span>${esc(spZeitLabel(p.zeit))}${esc(auto)}</span><span class="mono">${p.items.filter(i => i.ok).length}/${p.items.length}</span></div>` +
        p.items.map(i => `<div class="row${i.ok ? '' : ' sp-nein'}"><span>${esc(i.name)}${i.ok ? '' : ' · ' + esc(T("nicht genommen"))}</span></div>`).join('');
    }).join('');
  }
  function renderHeuteSupp(){
    const box = $('#hdSupp'); if(!box) return;
    const K = BL.intake && BL.intake.karte;
    if(!K || !K.when()){ box.hidden = true; box.innerHTML = ''; return; }
    box.innerHTML = K.html(); box.hidden = false;
    const card = box.firstElementChild; if(card) K.bind(card);
  }
  BL.on('ext:heute:rows', () => safe(renderHeuteSupp));
  function spPaketeHtml(pakete, mitDosis){
    return spOrder(Object.keys(pakete || {})).map(z => `<div class="meal-t"><span>${esc(spZeitLabel(z))}</span><span class="mono">${(pakete[z] || []).length}</span></div>` +
      (pakete[z] || []).map(e => `<div class="row"><span>${esc(e.name)}${mitDosis && e.dosierung ? `<small>${esc(e.dosierung)}</small>` : ''}</span></div>`).join('')).join('');
  }
  function spAenderung(a){
    if(!a) return '';
    const t = [];
    if(a.plus && a.plus.length) t.push(T("neu: {namen}", {namen: a.plus.join(', ')}));
    if(a.minus && a.minus.length) t.push(T("weg: {namen}", {namen: a.minus.join(', ')}));
    if(a.geaendert && a.geaendert.length) t.push(T("geändert: {namen}", {namen: a.geaendert.join(', ')}));
    return t.join(' · ');
  }
  function renderSpPlan(){
    const box = $('#spPlanBox'); if(!box) return;
    const row = $('#spPlanRow');
    if(!loaded.sp_plan || !spPlans.length){ box.hidden = true; box.innerHTML = ''; if(row){ row.hidden = true; row.innerHTML = ''; } return; }
    const vs = spPlans, cur = vs[vs.length - 1], alt = vs.slice(0, -1).reverse();
    const bis = i => { const nx = vs[i + 1]; if(!nx) return ''; const d = new Date(nx.ab + 'T12:00:00'); d.setDate(d.getDate() - 1); return localISO(d); };
    const total = Object.keys(cur.pakete || {}).reduce((s, z) => s + (cur.pakete[z] || []).length, 0);
    const curA = spAenderung(cur.aenderung);
    const altHtml = alt.map(v => {
      const i = vs.indexOf(v), b = bis(i), a = spAenderung(v.aenderung) || T("erste erfasste Version");
      return `<details class="bl2-fold sp-ver"><summary><span>${esc(T("Version {v}", {v: v.version}))} · ${esc(fmtDate(v.ab))}${b && b !== v.ab ? '–' + esc(fmtDate(b)) : ''}<small>${esc(a)}</small></span><i class="bl2-chev" aria-hidden="true"></i></summary><div class="bl2-fold-b">${spPaketeHtml(v.pakete, v.quelle !== 'nachbau')}${v.quelle === 'nachbau' ? `<p class="note">${esc(T("Aus deinen Tageseinträgen nachgebaut. Die Dosis von damals ist nicht gespeichert."))}</p>` : ''}</div></details>`;
    }).join('');
    if(row){ row.hidden = false; row.innerHTML = `<button class="row" type="button" data-sp-zum><span class="row-ic">${BL.ui.icon('supplements')}</span><span class="row-t"><b>${esc(T("Supplement-Plan"))}</b><small>${esc(T("Version {v} · seit {datum}", {v: cur.version, datum: fmtDate(cur.ab)}))}</small></span><span class="row-v">${esc(String(total))}</span><i class="chev" aria-hidden="true"></i></button>`; }
    box.hidden = false;
    box.innerHTML = `<div class="hd-kopf"><h2 class="bl2-say">${esc(T("Supplement-Plan"))}</h2><p class="bl2-sub">${esc(T("Version {v} · gültig seit {datum} · {n} Einträge", {v: cur.version, datum: fmtDate(cur.ab), n: total}))}</p>${curA ? `<p class="bl2-sub">${esc(curA)}</p>` : ''}</div>` +
      `<div class="sp-akt">${spPaketeHtml(cur.pakete, true)}</div>` +
      (cur.quelle === 'nachbau' ? `<p class="note">${esc(T("Aus deinen Tageseinträgen nachgebaut. Die Dosis von damals ist nicht gespeichert."))}</p>` : '') +
      `<p class="note">${esc(T("Jede Änderung an deinen Supplements schreibt eine neue Version. Alte Versionen bleiben erhalten."))}</p>` +
      (alt.length ? `<details class="bl2-fold sp-alt"><summary><span>${esc(T("Frühere Versionen ({n})", {n: alt.length}))}</span><i class="bl2-chev" aria-hidden="true"></i></summary><div class="bl2-fold-b">${altHtml}</div></details>` : '') +
      `<button type="button" class="ghost" data-sp-verwalten>${esc(T("Supplements verwalten"))}</button>`;
  }
  $('#spPlanRow').addEventListener('click', e => { if(e.target.closest && e.target.closest('[data-sp-zum]')){ const b = $('#spPlanBox'); if(b && !b.hidden) b.scrollIntoView({behavior: 'smooth', block: 'start'}); } });
  $('#spPlanBox').addEventListener('click', e => { if(e.target.closest && e.target.closest('[data-sp-verwalten]')){ try{ BL.nav.go('supplements:verwalten'); }catch(x){ BL.nav.go('supplements'); } } });

  // Hinweis-Zeile „n Tage zu prüfen“ (Ernährungs-Check, core/79-er-check.js): führt in den Reiter Verlauf, wo der Check seinen Platz hat
  function renderHeuteHint(){
    const h = $('#hdHint'); if(!h) return;
    let n = 0; try{ n = BL.erCheck && BL.erCheck.state ? BL.erCheck.state().eintraege.length : 0; }catch(e){}
    h.innerHTML = n > 0 ? BL.ui.v2.hint({text: T("ernaehrung2.he.offen", {n: n}), zaehler: T("ernaehrung2.he.nachtragen"), act: 'offen'}) : '';
  }
  BL.on('er:check', () => safe(renderHeuteHint));
  // Auto-Füllen (core/78-autofill.js): Zustand und Schalter „Automatisch wie Vorlage erfassen“ im Reiter Heute
  function autoState(){
    const A = BL.autofill, c = A ? A.get().er : {an: false, seit: null, vorlage: 'standard'};
    const ref = beispieltagList.find(x => x.id === c.vorlage || tagName(x) === c.vorlage) || null;
    const name = ref ? tagName(ref) : c.vorlage;
    return {A, c, ref, name, on: !!(A && c.an), ok: !!(ref && refMeals(ref).length)};
  }
  let afFocus = false, afHtml = '';
  function renderHeuteAuto(){
    const box = $('#hdAuto'); if(!box) return;
    const st = autoState(), c = st.c;
    if(!st.A || !(loaded.beispieltag && (st.ref || beispieltagList.length))){ box.hidden = true; afHtml = ''; return; }
    const alts = beispieltagList.filter(x => refMeals(x).length);
    const sub = st.on ? T("auto.er.sub.an", {datum: fmtDate(c.seit || todayISO()), vorlage: esc(st.name)}) : T("auto.er.sub.aus", {vorlage: esc(st.name)});
    const warn = st.on && !st.ref ? T("auto.er.keineVorlage", {vorlage: esc(c.vorlage)}) : st.on && !st.ok ? T("auto.er.keineMahlzeiten", {vorlage: esc(st.name)}) : '';
    const html = '<label class="hd-af" for="afEr"><span class="t"><b>' + esc(T("auto.er.title")) + '</b><small>' + sub + '</small></span><input type="checkbox" class="switch" id="afEr"' + (st.on ? ' checked' : '') + '></label>' +
      (alts.length > 1 ? '<div class="hd-alt"><span>' + esc(T("auto.er.vorlage")) + '</span>' + alts.map(x => '<button type="button" class="chip" data-af-vorlage="' + esc(x.id) + '" aria-pressed="' + (x.id === (st.ref && st.ref.id)) + '">' + esc(tagName(x)) + '</button>').join('') + '</div>' : '') +
      (warn ? '<p class="note hd-af-warn">' + warn + '</p>' : '');
    box.hidden = false;
    if(html === afHtml) return;
    afHtml = html; box.innerHTML = html;
    if(afFocus){ afFocus = false; const sw = $('#afEr'); if(sw) try{ sw.focus({preventScroll: true}); }catch(e){} }
  }
  $('#hdAuto').addEventListener('change', e => {
    const sw = e.target.closest && e.target.closest('#afEr'); if(!sw || !BL.autofill) return;
    afFocus = true;
    BL.autofill.set('er', {an: sw.checked}).catch(() => { sw.checked = !sw.checked; afFocus = false; toast(T("Speichern fehlgeschlagen.")); });
  });
  $('#hdAuto').addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-af-vorlage]'); if(!b || !BL.autofill) return;
    afFocus = false; BL.autofill.set('er', {vorlage: b.dataset.afVorlage}).catch(() => toast(T("Speichern fehlgeschlagen.")));
  });
  BL.on('autofill', () => { safe(renderHeute); });
  function renderHeuteChart(){
    const chartBox = $('#hdChartBox'), c = $('#hdChart'); if(!chartBox) return;
    const days = Array.from({length: 7}, (_, i) => isoDaysAgo(6 - i));
    chartBox.hidden = !days.some(d => logById(d));
    if(chartBox.hidden) return;
    c.dataset.w = String(c.clientWidth);
    vlBarChart(c, {kind:'k', key:'kcal', zielKey:'ziel_kcal', h:112, step:500, unit:'kcal', dec:0, label:T("Kalorien pro Tag"), days});
  }
  // Zeilen zu den Unterseiten Vorschläge und Einkäufe sowie der Nährstoff-Check; ohne Daten entfallen sie
  function renderHeuteRows(){
    const box = $('#hdRows'); if(!box) return;
    const nVs = vorschlaege.filter(v => v.typ === 'vorschlag' && ['offen', 'probiere'].includes(v.status || 'offen')).length;
    const row = (tab, ic, title, sub, val) => `<button class="row" type="button" data-tab-go="${tab}"><span class="row-ic">${BL.ui.icon(ic)}</span><span class="row-t"><b>${esc(title)}</b><small>${esc(sub)}</small></span>${val ? `<span class="row-v">${esc(val)}</span>` : ''}<i class="chev" aria-hidden="true"></i></button>`;
    box.hidden = !vorschlaege.length && !einkaeufe.length;
    box.innerHTML = row('vorschlaege', 'check', T("Vorschläge"), T("Ergänzungen für Nährstofflücken"), nVs ? T("{nVs} offen", {nVs: nVs}) : T("keine offen")) +
      row('einkaeufe', 'ernaehrung', T("Einkäufe"), T("Was du gekauft hast, nach Laden und Termin"), einkaeufe.length ? String(einkaeufe.length) : '');
    const chk = $('#hdCheck'), sum = $('#hdCheckSum');
    chk.hidden = !beispieltag;
    if(checkStat){ sum.textContent = checkStat.gap ? T("{gap} Lücken", {gap: checkStat.gap}) : checkStat.lo ? T("{lo} knapp", {lo: checkStat.lo}) : T("gedeckt"); sum.className = 'pill ' + (checkStat.gap ? 'warn' : checkStat.lo ? 'open' : 'ok'); }
    else { sum.textContent = '–'; sum.className = 'pill'; }
  }
  // „Heute wie Standard“: dieselbe Speicherfunktion wie der Dialog (saveVlLog) mit allen Mahlzeiten des Referenztags gehakt, ohne Dialog.
  // Das Dokument ernaehrung_log/{Datum} hat dadurch exakt das bisherige Format. Neu (D3 E): Toast mit „Rückgängig“ (löscht den eben angelegten Tag, solange er unverändert ist).
  // opt.leise: keine Meldungen und kein Dialog (Aufruf von Heute: „Als Nächstes“); Ergebnis {ok, datum, erfasst, name, undo} oder {ok:false, grund}
  async function logTodayStandard(refId, opt){
    opt = opt || {};
    const fail = (grund, msg) => { if(!opt.leise && msg) toast(msg); return {ok: false, grund}; };
    if(vlSaving) return fail('beschaeftigt');
    /* Abnahme D3 E: Der Tagesdialog ist offen (z. B. im Verlauf begonnen, dann nach Heute gewechselt): nicht still seine Felder überschreiben und schließen */
    if($('#vlModalBackdrop').classList.contains('open')) return fail('dialog');
    if(!db) return fail('db', T("Keine Datenbank-Verbindung."));
    const ref = refId ? beispieltagList.find(t => t.id === refId) : stdRef();
    if(refId && !ref){ renderHeute(); return fail('ref', T("Diese Vorlage gibt es nicht mehr.")); }
    if(!ref || !(loaded.beispieltag && loaded.lebensmittel && loaded.ernaehrung_log)) return fail('laden', T("Referenztage und Lebensmittel sind noch nicht geladen."));
    if(!refMeals(ref).length) return fail('leer', ref.id === 'standard' ? T("Der Standard-Tag hat noch keine Mahlzeiten mit Lebensmitteln. Lege sie im Plan an.") : T("„{name}\" hat noch keine Mahlzeiten mit Lebensmitteln. Lege sie im Plan an.", {name: tagName(ref)}));
    const iso = todayISO();
    if(logById(iso)){ if(!opt.leise) openVlModal(iso); return {ok: false, grund: 'vorhanden'}; }   // heute gibt es schon einen Eintrag: nicht überschreiben, sondern bearbeiten
    vlEditId = null; vlOrigRef = null;
    const dat = $('#vlDatum'); dat.max = iso; dat.value = iso; dat.readOnly = false;
    const sel = $('#vlRef'); sel.innerHTML = beispieltagList.map(x => `<option value="${esc(x.id)}">${esc(tagName(x))}</option>`).join(''); sel.value = ref.id;
    $('#vlNotiz').value = '';
    buildVlMeals();   // ohne bestehenden Eintrag sind alle Mahlzeiten gehakt
    vlQuiet = true;
    try{ await saveVlLog(); }finally{ vlQuiet = false; }
    let doc = null;
    try{ const sn = await db.doc('ernaehrung_log/' + iso).get(); doc = sn && sn.exists !== false && typeof sn.data === 'function' ? sn.data() : null; }catch(e){ console.warn(e); }
    renderHeute();
    if(!doc || !doc.erfasst) return {ok: false, grund: 'speichern'};
    const res = {ok: true, datum: iso, erfasst: doc.erfasst, name: tagName(ref), undo: () => undoTodayStandard(iso, doc)};
    if(!opt.leise) standardToast(res);
    return res;
  }
  /* PB-2: Tipp auf „Wie {Vorlage} erfassen“ bei einem Tag mit offener Vorlage (basis „offen“): ergänzt die Mahlzeiten der Vorlage, die Extras bleiben.
     Wie das Auto-Füllen (buildDayDoc), aber auf Tipp. Toast mit „Rückgängig“ stellt das vorherige Dokument wieder her, solange der Tag unverändert ist. */
  async function ergaenzeVorlage(){
    if(vlSaving) return;
    if(!db){ toast(T("Keine Datenbank-Verbindung.")); return; }
    const E = BL.toolsWrite && BL.toolsWrite.er, iso = todayISO(), cur = logById(iso);
    if(!E || !cur || cur.basis !== 'offen' || cur.geprueft || cur.auswerten === false) return;
    const ref = refDocOf(cur) || stdRef();
    if(!ref || !refMeals(ref).length){ toast(T("Referenztage und Lebensmittel sind noch nicht geladen.")); return; }
    vlSaving = true;
    try{
      const path = 'ernaehrung_log/' + iso, sn = await db.doc(path).get(), prev = sn && sn.exists !== false && typeof sn.data === 'function' ? sn.data() : null;
      if(!prev || prev.basis !== 'offen' || prev.geprueft || prev.auswerten === false) return;
      const foods = await E.loadFoods(db);
      const doc = E.buildDayDoc({datum: iso, ref, foods, ausgelassen: [], extraFertig: prev.extra || [], notiz: prev.notiz || '', quelle: 'app'}).doc;
      doc.extras_manuell = true;
      const vorher = JSON.parse(JSON.stringify(prev)), nachher = JSON.parse(JSON.stringify(doc));
      await db.doc(path).set(nachher);
      vlOpen.add(iso);
      renderHeute(); renderVl();
      BL.ui.toast(T("ernaehrung2.he.erfasst.toast", {name: vorlageName(ref)}), {kind: 'ok', action: {label: T("ernaehrung2.he.rueckg"), onTap: async () => {
        try{
          const c = await db.doc(path).get(), now = c && c.exists !== false && typeof c.data === 'function' ? c.data() : null;
          const ohneId = o => JSON.stringify(sortKeys(Object.assign({}, o, {id: undefined})));
          if(!now || ohneId(now) !== ohneId(nachher)){ BL.ui.toast(T("ernaehrung2.he.undo.geaendert"), {kind: 'bad'}); return; }
          await db.doc(path).set(vorher);
          BL.ui.toast(T("er.he.undo.offen"), {kind: 'ok'});
        }catch(e){ console.error(e); BL.ui.toast(T("Speichern fehlgeschlagen."), {kind: 'bad'}); }
      }}});
    }catch(e){ console.error(e); toast(T("Speichern fehlgeschlagen.")); }
    finally{ vlSaving = false; }
  }
  function standardToast(res){
    BL.ui.toast(T("ernaehrung2.he.erfasst.toast", {name: res.name}), {kind: 'ok', action: {label: T("ernaehrung2.he.rueckg"), onTap: res.undo}});
  }
  // Rückgängig: nur der eben angelegte Tag wird gelöscht, und nur solange das gespeicherte Dokument inhaltlich genau dem eben geschriebenen entspricht.
  // Abnahme D3 E: frisch aus der Datenbank gelesen und ganz verglichen (nicht nur „erfasst“ aus dem Zwischenspeicher): log_meal („Mahlzeit hinzufügen“, Chat) ergänzt Extras, ohne „erfasst“ zu ändern.
  async function undoTodayStandard(iso, saved){
    if(!db) return {ok: false};
    let cur = null;
    try{ const sn = await db.doc('ernaehrung_log/' + iso).get(); cur = sn && sn.exists !== false && typeof sn.data === 'function' ? sn.data() : null; }
    catch(e){ console.error(e); BL.ui.toast(T("Löschen fehlgeschlagen."), {kind: 'bad'}); return {ok: false}; }
    if(!cur) return {ok: true};
    const ohneId = o => { const c = Object.assign({}, o); delete c.id; return JSON.stringify(sortKeys(c)); };
    if(cur.geprueft || ohneId(cur) !== ohneId(saved)){ BL.ui.toast(T("ernaehrung2.he.undo.geaendert"), {kind: 'bad'}); return {ok: false}; }
    try{ await db.doc('ernaehrung_log/' + iso).delete(); vlOpen.delete(iso); BL.ui.toast(T("ernaehrung2.he.undo.ok"), {kind: 'ok'}); return {ok: true}; }
    catch(e){ console.error(e); BL.ui.toast(T("Löschen fehlgeschlagen."), {kind: 'bad'}); return {ok: false}; }
  }
  BL.er = Object.assign(BL.er || {}, {erfasseStandard: opt => logTodayStandard(null, opt)});
  BL.er.openQuick = opt => openQuick(opt);
  $('#hdToday').addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-act]'); if(!b) return;
    const a = b.dataset.act;
    if(a === 'std') logTodayStandard(); else if(a === 'ergaenzen') ergaenzeVorlage(); else if(a === 'use') logTodayStandard(b.dataset.tagid); else if(a === 'tpl') openTplModal(todayISO()); else if(a === 'dev') openVlModal(null); else if(a === 'edit') openVlModal(todayISO()); else if(a === 'plan') showTab('tag'); else if(a === 'quick') openQuick();
    else if(a === 'scan'){ if(BL.essenscodeUi) BL.essenscodeUi.openScan(BL.nav.root('er')); }
    else if(a === 'foods'){ showTab('lebensmittel'); const q = $('#lmSearch'); if(q) try{ q.focus(); }catch(x){} }
    else if(a === 'offen') showTab('verlauf');
  });
  $('#hdChart').addEventListener('click', e => { const g = e.target.closest && e.target.closest('[data-d]'); if(g){ showTab('verlauf'); jumpToVlDay(g.dataset.d); } });
  if(typeof ResizeObserver !== 'undefined') new ResizeObserver(() => { const w = $('#hdChart').clientWidth; if(w > 0 && Math.abs(w - (+$('#hdChart').dataset.w || 0)) > 2 && loaded.ernaehrung_log) safe(renderHeuteChart); }).observe($('#hdChart'));
  // ---------- Profil-Warnungen (Allergene, Ernährungsform, Konzepte, Abneigungen; Plan E.5) ----------
  const algName = k => T('er.q.al.' + k);
  function foodForCheck(f, isBase){
    if(isBase) return {id: f.id, name: f.de, kat: f.kat, alg: f.alg, tags: f.tags};
    return {id: f.id, name: f.name, kat: f.kategorie, basis_id: f.basis_id, allergene: Array.isArray(f.allergene) ? f.allergene : undefined, tags: Array.isArray(f.tags) ? f.tags : undefined};
  }
  const checkFoodP = (f, isBase) => (prof && BL.nutri) ? BL.nutri.checkFood(foodForCheck(f, isBase), prof) : null;
  function warnTexts(r){
    const out = [];
    ((r && r.warnungen) || []).forEach(w => {
      if(w.typ === 'allergen') out.push({k:'allergen', sicher: !!w.sicher, text: T(w.sicher ? 'er.q.warn.enthaelt' : 'er.q.warn.enthaelt.v', {a: algName(w.key)})});
      else if(w.typ === 'form') out.push({k:'form', sicher: !!w.sicher, text: T(w.sicher ? 'er.q.warn.form' : 'er.q.warn.form.v', {form: BL.nutri.formName(w.form)})});
      else if(w.typ === 'konzept'){ const c = BL.nutri.concepts({alle:true}).find(x => x.key === w.konzept); out.push({k:'konzept', text: T('er.q.warn.konzept', {k: c ? c.name : w.konzept})}); }
      else if(w.typ === 'abneigung') out.push({k:'abneigung', text: T('er.q.warn.abneigung')});
    });
    return out;
  }
  // Kleines Kennzeichen für Listen: nur Allergene und Ernährungsform (Konzepte und Abneigungen stehen im Schnell-Erfassen-Sheet)
  function warnBadge(f){
    const r = checkFoodP(f, false); if(!r) return '';
    const w = warnTexts(r).filter(x => x.k === 'allergen' || x.k === 'form'); if(!w.length) return '';
    return ` <span class="badge warn" title="${esc(w.map(x => x.text).join('; '))}">${esc(w[0].text)}${w.length > 1 ? ' +' + (w.length - 1) : ''}</span>`;
  }
  // Vorschläge: passt der Vorschlag zur Ernährungsform bzw. zu den Allergenen? (nur Markierung, nichts wird gelöscht)
  function vsMismatch(v, f){
    if(!prof || !BL.nutri) return null;
    const food = {id: v.lebensmittel_ref || '', name: v.titel, basis_id: f && f.basis_id, kat: f && f.kategorie,
      allergene: f && Array.isArray(f.allergene) ? f.allergene : undefined,
      tags: Array.isArray(v.tags) ? v.tags : (f && Array.isArray(f.tags) ? f.tags : undefined)};
    const w = warnTexts(BL.nutri.checkFood(food, prof)).filter(x => x.k !== 'konzept');
    return w.length ? w : null;
  }

  // ---------- Schnell erfassen (Plan F.1) ----------
  // Ein Sheet: Suche in eigenen Lebensmitteln und Basis-DB, Zuletzt und Favoriten, Menge, Mahlzeit, Speichern. Geschrieben wird über das Werkzeug log_meal
  // (BL.guard.wrapTools: gleiche Wege und Journal wie beim Coach), damit „Rückgängig“ geht. Gewählte Basis-Zeilen legt BL.nutri.adopt als lebensmittel/<basis_id> an.
  const QK_MEALS = [['Frühstück', 'er.q.m.fr'], ['Mittagessen', 'er.q.m.mi'], ['Abendessen', 'er.q.m.ab'], ['Snack', 'er.q.m.sn']];
  const QK_HAND_KAT = ['Nüsse/Samen', 'Obst'];
  const QK_STAR = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 3.6l2.6 5.3 5.8.9-4.2 4.1 1 5.8L12 16.9 6.8 19.7l1-5.8-4.2-4.1 5.8-.9z"/></svg>';
  const qk = {h: null, body: null, step: 'list', q: '', sel: null, chip: 0, free: '', meal: 'Frühstück', saving: false, done: null, pre: null,
    code: false, items: [], codeId: null, codeName: '', until: 0, back: 'list'};   // code: Code-Modus (Essens-Codes, „Neuer Code“); items: gesammelte Lebensmittel des Codes
  function qkDefaultMeal(){ const m = new Date().getHours() * 60 + new Date().getMinutes(); return m < 630 ? 'Frühstück' : m < 900 ? 'Mittagessen' : m < 1050 ? 'Snack' : m < 1290 ? 'Abendessen' : 'Snack'; }
  const qkOwn = () => lebensmittel.filter(f => !f.ausgeschlossen);
  function qkRecent(){
    const out = [], seen = new Set();
    for(const log of logs){
      const items = [...((log.extra || []).slice().reverse()), ...allItems({mahlzeiten: log.mahlzeiten, extra: []})];
      for(const it of items){
        if(!it || !it.ref || seen.has(it.ref)) continue;
        const f = lebensmittel.find(x => x.id === it.ref); if(!f || f.ausgeschlossen) continue;
        seen.add(it.ref); out.push({f, pre: num(it.f)});
        if(out.length >= 12) return out;
      }
    }
    return out;
  }
  function qkPortions(sel){
    const f = sel.food, chips = [];
    const add = (label, fac, text) => { if(fac > 0 && !chips.some(c => Math.abs(c.f - fac) < 1e-6)) chips.push({label, f: fac, text}); };
    let unit = 'g', base = 100, kat = '';
    if(sel.quelle === 'basis'){
      const pi = BL.nutri.portionInfo(f); kat = f.kat; add(pi.text, pi.g / 100, pi.text);
      [50, 100, 150, 200].forEach(g => add(fmtAmt(g) + ' g', g / 100, fmtAmt(g) + ' g'));
    } else {
      const pb = portionBase(f); unit = pb.unit; base = pb.base; kat = f.kategorie || '';
      if(unit === 'g' || unit === 'ml'){
        [...new Set([50, 100, 150, 200, base])].sort((a, b) => a - b).forEach(a => add(fmtAmt(a) + ' ' + unit, a / base, fmtAmt(a) + ' ' + unit));
        const i = chips.findIndex(c => Math.abs(c.f - 1) < 1e-6); if(i > 0) chips.unshift(chips.splice(i, 1)[0]);
      } else [1, 2, 3].forEach(n => { const t = unit === T('Portion') ? n + ' ×' : n + ' ' + unit; add(t, n, t); });
    }
    if((unit === 'g') && QK_HAND_KAT.includes(kat)) add(T('er.q.hand'), 30 / base, T('er.q.hand'));
    return {chips, unit, base};
  }
  function qkFactor(){
    const sel = qk.sel; if(!sel) return null;
    const p = sel.portions;
    if(qk.free !== ''){
      const v = Number(String(qk.free).replace(',', '.'));
      if(!isFinite(v) || v <= 0) return null;
      const fac = v / p.base; if(fac < 0.01 || fac > 50) return null;
      return {f: fac, text: fmtAmt(v) + ' ' + p.unit};
    }
    const c = p.chips[qk.chip] || p.chips[0]; return c ? {f: c.f, text: c.text} : null;
  }
  function qkSelect(quelle, id, pre){
    const food = quelle === 'basis' ? BL.nutri.byId(id) : lebensmittel.find(x => x.id === id);
    if(!food) return;
    const sel = {quelle, id, food, name: quelle === 'basis' ? food.de : food.name}; sel.portions = qkPortions(sel);
    qk.sel = sel; qk.chip = 0; qk.free = '';
    if(pre){
      const i = sel.portions.chips.findIndex(c => Math.abs(c.f - pre) < 1e-6);
      if(i >= 0) qk.chip = i; else qk.free = String(Math.round(pre * sel.portions.base * 10) / 10);
    }
    qk.step = 'detail'; qkRender();
  }
  const qkIsFav = (quelle, id) => { const f = quelle === 'basis' ? lebensmittel.find(x => x.id === id || x.basis_id === id) : lebensmittel.find(x => x.id === id); return !!(f && f.favorit); };
  async function qkToggleFav(quelle, id){
    if(!db) return;
    try{
      let own = quelle === 'basis' ? lebensmittel.find(x => x.id === id || x.basis_id === id) : lebensmittel.find(x => x.id === id), oid = own && own.id, val = !(own && own.favorit);
      if(!own){ const r = await BL.nutri.adopt(id); if(!r.ok) throw new Error(r.grund); oid = r.id; own = lebensmittel.find(x => x.id === oid); val = true; }
      await db.doc('lebensmittel/' + oid).update({favorit: val});
      if(own) own.favorit = val;
      qkRender();
    }catch(e){ console.error(e); toast(T("Speichern fehlgeschlagen.")); }
  }
  function qkRowHtml(quelle, id, name, kcal, prot, portionText, pre, isBase){
    const fav = qkIsFav(quelle, id), f = isBase ? BL.nutri.byId(id) : lebensmittel.find(x => x.id === id);
    const wt = f ? warnTexts(checkFoodP(f, isBase)) : [], wmark = wt.some(x => x.k === 'allergen' || x.k === 'form');
    return `<div class="qk-row"><button type="button" class="qk-pick" data-qk="pick" data-q="${quelle}" data-id="${esc(id)}"${pre ? ` data-pre="${pre}"` : ''}>
        <span class="qk-t"><b>${esc(name)}${isBase ? ` <span class="badge est">${T("er.q.basis")}</span>` : ''}${wmark ? ` <span class="badge warn" title="${esc(wt.map(x => x.text).join('; '))}">${T("er.q.warn.kurz")}</span>` : ''}</b>
        <small>${fmt(kcal, 0)} kcal · ${fmt(prot)} g ${T("Protein")} · ${esc(portionText)}</small></span></button>
      <button type="button" class="qk-star" data-qk="star" data-q="${quelle}" data-id="${esc(id)}" aria-pressed="${fav}" aria-label="${esc(T('er.q.fav', {name}))}">${QK_STAR}</button></div>`;
  }
  function qkListHtml(){
    const q = qk.q.trim(); let html = '';
    if(q){
      const own = qkOwn(), res = BL.nutri.search(q, {eigene: own, limit: 24});
      // Basis-Zeilen, die es als eigenes Lebensmittel schon gibt (gleiche Id, basis_id oder gleicher Name), erscheinen nicht doppelt
      const adopted = new Set(own.map(f => f.basis_id).filter(Boolean).concat(own.map(f => f.id))), names = new Set(own.map(f => BL.nutri.fold(f.name)));
      const rows = res.filter(r => r.quelle === 'eigen' || !(adopted.has(r.id) || names.has(BL.nutri.fold(r.name))));
      html = rows.length ? `<div class="qk-list">${rows.map(r => qkRowHtml(r.quelle === 'eigen' ? 'eigen' : 'basis', r.id, r.name, r.je_portion.kcal, r.je_portion.protein_g, r.je_portion.portion, 0, r.quelle !== 'eigen')).join('')}</div>`
        : `<div class="empty-note">${T("er.q.nichts")}</div>`;
    } else {
      const favs = qkOwn().filter(f => f.favorit).sort((a, b) => String(a.name).localeCompare(String(b.name), 'de'));
      const rec = qkRecent();
      if(favs.length) html += `<h3 class="section-label">${T("er.q.favoriten")}</h3><div class="qk-list">${favs.map(f => qkRowHtml('eigen', f.id, f.name, f.kcal, f.protein_g, f.portion || '', 0, false)).join('')}</div>`;
      if(rec.length) html += `<h3 class="section-label">${T("er.q.zuletzt")}</h3><div class="qk-list">${rec.map(r => qkRowHtml('eigen', r.f.id, r.f.name, r.f.kcal, r.f.protein_g, r.f.portion || '', r.pre, false)).join('')}</div>`;
      if(!html) html = `<div class="empty-note">${T("er.q.leer")}</div>`;
    }
    return qkTray() + html + (qk.code ? '' : `<button type="button" class="btn ghost wide qk-label" data-qk="label">${T("er.q.etikett")}</button>`);
  }
  // Essens-Codes: gesammelte Lebensmittel des neuen Codes (nur im Code-Modus)
  function qkTray(){
    if(!qk.code) return '';
    const rows = qk.items.map((it, i) => `<div class="qk-row"><span class="qk-t" style="padding:8px 4px;flex:1"><b>${esc(it.name)}</b><small>${esc(it.menge_text)}</small></span><button type="button" class="btn ghost sm" data-qk="codedrop" data-i="${i}" aria-label="${esc(T('ec.q.entfernen', {name: it.name}))}">${T("ec.q.entfernen.kurz")}</button></div>`).join('');
    return `<div class="qk-tray" role="group" aria-label="${esc(T('ec.q.tray', {n: qk.items.length}))}"><h3 class="section-label">${T("ec.q.tray", {n: qk.items.length})}</h3>${rows ? `<div class="qk-list">${rows}</div>` : `<div class="empty-note">${T("ec.q.tray.leer")}</div>`}`
      + `<button type="button" class="primary wide" data-qk="codename"${qk.items.length ? '' : ' disabled'}>${T("ec.q.code.weiter")}</button></div>`;
  }
  function qkDetailHtml(){
    const s = qk.sel, p = s.portions, isBase = s.quelle === 'basis';
    const chips = p.chips.map((c, i) => `<button type="button" class="qk-chip" data-qk="chip" data-i="${i}" aria-pressed="${qk.free === '' && i === qk.chip}">${esc(c.label)}</button>`).join('');
    const meals = QK_MEALS.map(([de, key]) => `<button type="button" class="qk-chip" data-qk="meal" data-m="${esc(de)}" aria-pressed="${qk.meal === de}">${T(key)}</button>`).join('');
    return `<button type="button" class="linkbtn" data-qk="back">‹ ${T("er.q.zurueck")}</button>
      <div class="qk-name"><b>${esc(s.name)}</b>${isBase ? ` <span class="badge est">${T("er.q.basis")}</span>` : ''}
        <button type="button" class="qk-star" data-qk="star" data-q="${s.quelle}" data-id="${esc(s.id)}" aria-pressed="${qkIsFav(s.quelle, s.id)}" aria-label="${esc(T('er.q.fav', {name: s.name}))}">${QK_STAR}</button></div>
      <div class="qk-sum" id="qkSum" aria-live="polite"></div>
      <div class="qk-warns" id="qkWarns" role="status"></div>
      <div class="section-label">${T("er.q.menge")}</div>
      <div class="qk-chips" role="group" aria-label="${esc(T('er.q.menge'))}">${chips}</div>
      <div class="qk-free"><input type="text" inputmode="decimal" id="qkFree" value="${esc(qk.free)}" placeholder="${esc(T('er.q.eigene'))}" aria-label="${esc(T('er.q.eigene'))}"><span>${esc(p.unit)}</span></div>
      <div class="section-label">${T("er.q.mahlzeit")}</div>
      <div class="qk-chips" role="group" aria-label="${esc(T('er.q.mahlzeit'))}">${meals}</div>
      ${qk.code ? `<button type="button" class="primary wide qk-save" id="qkSave" data-qk="codeadd">${T("ec.q.zumcode")}</button>`
        : `<button type="button" class="primary wide qk-save" id="qkSave" data-qk="save">${T("er.q.speichern")}</button><button type="button" class="btn ghost wide qk-codebtn" id="qkCode" data-qk="codename1">${T("ec.q.alscode")}</button>`}`;
  }
  function qkDetailLive(){
    const s = qk.sel; if(!s || !qk.body) return;
    const x = qkFactor(), sum = $('#qkSum', qk.body), save = $('#qkSave', qk.body), warn = $('#qkWarns', qk.body);
    const f = s.food, k = x ? num(f.kcal) : null, pr = x ? num(f.protein_g) : null;
    sum.textContent = x ? T("er.q.summe", {kcal: k === null ? '—' : fmt(k * x.f, 0), p: pr === null ? '—' : fmt(pr * x.f), text: x.text}) : T("er.q.menge_ung");
    save.disabled = !x || qk.saving;
    const cb = $('#qkCode', qk.body); if(cb) cb.disabled = !x || qk.saving;
    const wt = warnTexts(checkFoodP(f, s.quelle === 'basis'));
    warn.innerHTML = wt.map(w => `<div class="qk-warn ${w.k}${w.sicher === false ? ' vermutet' : ''}">${esc(w.text)}</div>`).join('');
    $$('.qk-chip[data-qk="chip"]', qk.body).forEach((b, i) => b.setAttribute('aria-pressed', String(qk.free === '' && i === qk.chip)));
    $$('.qk-chip[data-qk="meal"]', qk.body).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.m === qk.meal)));
  }
  function qkDoneHtml(){
    const d = qk.done;
    return `<div class="qk-done"><svg class="qk-check" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="23" pathLength="100"/><path d="M15 27l8 8 15-17" pathLength="100"/></svg>
      <div class="qk-done-t" role="status"><b>${T("er.q.gespeichert")}</b><span>${esc(T('er.q.gespeichert.t', {name: d.name, text: d.text, meal: d.mealName, kcal: d.kcal}))}</span>${d.proposal ? `<small>${T("er.q.ohne_undo")}</small>` : ''}</div>
      <div class="qk-done-a">${d.id ? `<button type="button" class="btn ghost" data-qk="undo">${T("er.q.undo")}</button>` : ''}<button type="button" class="btn primary" data-qk="more">${T("er.q.noch")}</button><button type="button" class="btn ghost" data-sheet-close>${T("er.q.fertig")}</button></div></div>`;
  }
  // Essens-Codes: Namen abfragen, speichern, Ergebnis mit großem Code
  function qkCodeNameHtml(){
    return `<button type="button" class="linkbtn" data-qk="codeback">‹ ${T("er.q.zurueck")}</button>
      <div class="section-label">${T("ec.q.name.titel")}</div>
      <div class="qk-tray-list">${qk.items.map(it => `<div class="qk-sum">${esc(it.name)} · ${esc(it.menge_text)}</div>`).join('')}</div>
      <div class="qk-free"><input type="text" id="qkCodeName" maxlength="60" autocomplete="off" value="${esc(qk.codeName)}" placeholder="${esc(T('ec.q.name.ph'))}" aria-label="${esc(T('ec.q.name.titel'))}"></div>
      <button type="button" class="primary wide" id="qkCodeSave" data-qk="codesave">${T("ec.q.code.speichern")}</button>`;
  }
  function qkCodeDoneHtml(){
    const d = qk.done;
    return `<div class="qk-done"><div class="qk-done-t" role="status"><b>${esc(T('ec.q.code.gespeichert', {name: d.name}))}</b><span>${T("ec.q.code.hinweis")}</span></div>
      <div class="ec-qr" style="display:grid;justify-items:center;padding:12px;border-radius:14px;background:#fff;border:1px solid var(--line)">${BL.essenscode.svg(BL.essenscode.text(d.id), {name: d.name}).replace('<svg ', '<svg style="width:min(70vw,260px);height:auto" ')}</div>
      <div class="qk-done-a"><button type="button" class="btn primary" data-qk="codelist">${T("ec.title")}</button><button type="button" class="btn ghost" data-sheet-close>${T("er.q.fertig")}</button></div></div>`;
  }
  // Rückgabe true, wenn der Tipp angenommen wird; danach 1,5 s keine weitere Annahme (schreibende Knöpfe)
  function qkOnce(){ const t = Date.now(), p = (typeof performance !== 'undefined' && performance.now) ? performance.now() : t; if(p < qk.until) return false; qk.until = p + 1500; return true; }
  // Lebensmittel der aktuellen Auswahl als Code-Zeile (Basis-Lebensmittel werden wie beim Speichern übernommen)
  async function qkCodeItem(){
    const x = qkFactor(), s = qk.sel; if(!x || !s) return null;
    let id = s.id;
    if(s.quelle === 'basis'){ const r = await BL.nutri.adopt(s.id); if(!r.ok) throw new Error(r.grund || 'adopt'); id = r.id; }
    return {ref: id, name: s.name, f: Math.round(x.f * 10000) / 10000, menge_text: x.text};
  }
  async function qkCodeSave(){
    const inp = $('#qkCodeName', qk.body), name = inp ? inp.value.trim() : '';
    if(!name){ toast(T("ec.msg.name")); if(inp) inp.focus(); return; }
    if(!qk.items.length || !qkOnce()) return;   // schreibt: danach 1,5 s keine zweite Annahme
    qk.codeName = name;
    try{
      const r = await BL.essenscode.speichere({name, items: qk.items, mahlzeit: qk.meal});
      if(!r.ok) throw new Error(r.grund);
      qk.done = {id: r.id, name}; qk.step = 'codedone'; qk.items = []; qk.codeName = '';
    }catch(e){ console.error(e); toast(T("Speichern fehlgeschlagen.")); }
    qkRender();
  }
  function qkRender(){
    const b = qk.body; if(!b) return;
    const head = $('.qk-head', b), cont = $('.qk-cont', b);
    head.hidden = qk.step !== 'list';
    if(qk.step === 'list'){ qkLast = qkListHtml(); cont.innerHTML = qkLast; }
    else if(qk.step === 'detail'){ cont.innerHTML = qkDetailHtml(); qkDetailLive(); }
    else if(qk.step === 'codename'){ cont.innerHTML = qkCodeNameHtml(); }
    else if(qk.step === 'codedone'){ cont.innerHTML = qkCodeDoneHtml(); }
    else { cont.innerHTML = qkDoneHtml(); }
    cont.classList.remove('qk-in'); void cont.offsetWidth; cont.classList.add('qk-in');
  }
  async function qkSave(){
    if(qk.saving || !qk.sel) return;
    const x = qkFactor(); if(!x) return;
    if(!db){ toast(T("Keine Datenbank-Verbindung.")); return; }
    const s = qk.sel; qk.saving = true; qkDetailLive();
    try{
      let id = s.id;
      if(s.quelle === 'basis'){ const r = await BL.nutri.adopt(s.id); if(!r.ok) throw new Error(r.grund || 'adopt'); id = r.id; }
      const tool = BL.toolsWrite && BL.toolsWrite.tool('log_meal'); if(!tool) throw new Error('log_meal');
      const w = BL.guard.wrapTools([tool], {chat: '', maxCalls: 3})[0];
      const res = await w.execute({items: [{ref: id, f: Math.round(x.f * 10000) / 10000, menge_text: x.text}], mahlzeit: qk.meal});
      let eid = '', proposal = false;
      if(res && res.status === 'eingetragen') eid = res.eintrag_id;
      else if(res && res.status === 'wartet_auf_bestaetigung'){   // direkte Einträge sind in den Einstellungen aus: die eigene Eingabe gilt als Bestätigung
        const a = await BL.guard.proposals.apply(res.vorschlag_id); if(!a || !a.ok) throw new Error((a && a.fehler) || 'apply'); proposal = true;
      } else if(res && res.fehler) throw new Error(res.fehler);
      const f = s.food, k = num(f.kcal);
      qk.done = {id: eid, proposal, name: s.name, text: x.text, mealName: T((QK_MEALS.find(m => m[0] === qk.meal) || QK_MEALS[3])[1]), kcal: k === null ? '—' : fmt(k * x.f, 0)};
      qk.step = 'done';
    }catch(e){ console.error(e); toast(T("Speichern fehlgeschlagen.")); }
    finally{ qk.saving = false; qkRender(); }
  }
  async function qkUndo(){
    const d = qk.done; if(!d || !d.id) return;
    try{
      const r = await BL.guard.proposals.undo(d.id);
      if(r && r.ok){ qk.done = null; qk.step = 'list'; qk.sel = null; qkRender(); toast(T("er.q.zurueckgenommen")); }
      else toast((r && r.fehler) || T("Speichern fehlgeschlagen."));
    }catch(e){ console.error(e); toast(T("Speichern fehlgeschlagen.")); }
  }
  function qkLabel(){
    const h = qk.h; if(h) h.close();
    const root = BL.nav.root('er');
    const toCoach = () => BL.nav.go('coach', {prompt: T("er.q.etikett.prompt")});
    if(BL.handoff && BL.handoff.importOrCoach) BL.handoff.importOrCoach('lebensmittel', toCoach, root); else toCoach();
  }
  function openQuick(opt){
    if(!db){ toast(T("Keine Datenbank-Verbindung.")); return; }
    if(!(loaded.lebensmittel && loaded.ernaehrung_log)){ toast(T("Referenztage und Lebensmittel sind noch nicht geladen.")); return; }
    if(qk.h && !qk.h.closed) return;
    Object.assign(qk, {step: 'list', q: '', sel: null, chip: 0, free: '', meal: qkDefaultMeal(), saving: false, done: null, code: !!(opt && opt.code), items: [], codeName: '', back: 'list'});
    qk.h = BL.ui.sheet(BL.nav.root('er'), {title: qk.code ? T("ec.neu") : T("er.q.title"), cls: 'qk-sheet',
      html: `<div class="qk-head"><input type="search" id="qkQ" class="qk-q" placeholder="${esc(T('er.q.suche'))}" aria-label="${esc(T('er.q.suche'))}" autocomplete="off" enterkeyhint="search"></div><div class="qk-cont"></div>`,
      onClose: () => { qk.body = null; qk.h = null; },
      bind: (body, h) => {
        qk.body = body; qkRender();
        body.addEventListener('input', e => {
          if(e.target.id === 'qkQ'){ qk.q = e.target.value; qkLast = qkListHtml(); $('.qk-cont', body).innerHTML = qkLast; }
          else if(e.target.id === 'qkFree'){ qk.free = e.target.value.trim(); qkDetailLive(); }
        });
        body.addEventListener('click', e => {
          const b = e.target.closest && e.target.closest('[data-qk]'); if(!b) return;
          const a = b.dataset.qk;
          if(a === 'pick') qkSelect(b.dataset.q, b.dataset.id, num(b.dataset.pre));
          else if(a === 'star') qkToggleFav(b.dataset.q, b.dataset.id);
          else if(a === 'chip'){ qk.chip = +b.dataset.i; qk.free = ''; const fi = $('#qkFree', body); if(fi) fi.value = ''; qkDetailLive(); }
          else if(a === 'meal'){ qk.meal = b.dataset.m; qkDetailLive(); }
          else if(a === 'back'){ qk.step = 'list'; qk.sel = null; qkRender(); const qi = $('#qkQ', body); if(qi){ qi.value = qk.q; qi.focus(); } }
          else if(a === 'save') qkSave();
          else if(a === 'undo') qkUndo();
          else if(a === 'more'){ qk.step = 'list'; qk.sel = null; qk.q = ''; qk.done = null; const qi = $('#qkQ', body); if(qi) qi.value = ''; qkRender(); if(qi) qi.focus(); }
          else if(a === 'label') qkLabel();
          else if(a === 'codeadd'){ qkCodeItem().then(it => { if(!it) return; qk.items.push(it); qk.step = 'list'; qk.sel = null; qk.q = ''; qkRender(); const qi = $('#qkQ', body); if(qi) qi.value = ''; }).catch(err => { console.error(err); toast(T("Speichern fehlgeschlagen.")); }); }
          else if(a === 'codedrop'){ qk.items.splice(+b.dataset.i, 1); qkRender(); }
          else if(a === 'codename'){ qk.back = 'list'; qk.step = 'codename'; qkRender(); }
          else if(a === 'codename1'){ qkCodeItem().then(it => { if(!it) return; qk.items = [it]; qk.codeName = qk.sel ? qk.sel.name : ''; qk.back = 'detail'; qk.step = 'codename'; qkRender(); }).catch(err => { console.error(err); toast(T("Speichern fehlgeschlagen.")); }); }
          else if(a === 'codeback'){ qk.step = qk.back === 'detail' ? 'detail' : 'list'; if(qk.back === 'detail') qk.items = []; qkRender(); }
          else if(a === 'codesave') qkCodeSave();
          else if(a === 'codelist'){ const root = BL.nav.root('er'); qk.h.close(); BL.essenscodeUi.openList(root); }
        });
        body.addEventListener('keydown', e => { if(e.key === 'Enter' && e.target && e.target.id === 'qkCodeName'){ e.preventDefault(); qkCodeSave(); } });
      }});
  }
  // Nach Änderungen an den Lebensmitteln (z. B. Favorit über die Datenbank) die Liste im offenen Sheet auffrischen
  let qkLast = '';
  function qkRefresh(){
    if(!(qk.h && !qk.h.closed && qk.body && qk.step === 'list')) return;
    const h = qkListHtml(); if(h === qkLast) return; qkLast = h; $('.qk-cont', qk.body).innerHTML = h;
  }

  // Zeile(n) aus anderen Paketen im Tab Einkäufe (Slot ernaehrung:einkaeufe:actions; ohne Einträge bleibt der Container leer und unsichtbar)
  function renderEkActions(){
    const c = $('#ekActions'); if(!c || !BL.ui || !BL.ui.ext) return;
    BL.ui.ext.render('ernaehrung:einkaeufe:actions', c, {root: BL.nav.root('er')}).then(() => { c.hidden = !c.children.length; }).catch(() => { c.hidden = !c.children.length; });
  }
  if(BL.ui && BL.ui.ext) BL.ui.ext.on('ernaehrung:einkaeufe:actions', renderEkActions);

  // Einkauf oder Bon einlesen (Eintrag in ernaehrung:plus, Quellen-Blatt): liegt in core/93-handoff.js, damit die Suche die Aktion auch kennt, bevor Ernährung einmal geöffnet war

  // Kopf-„+“: Schnell, Tag, Lebensmittel; Einkauf/Bon (40) und Barcode (65) kommen über den Erweiterungspunkt ernaehrung:plus
  function openPlus(){
    BL.ui.menuSheet(BL.nav.root('er'), {title: T("Hinzufügen"), slot: 'ernaehrung:plus', items: [
      {label: T("er.q.title"), icon: 'plus', onTap: () => openQuick()},
      {label: T("Tag erfassen"), icon: 'ernaehrung', onTap: () => openVlModal(null)},
      {label: T("Lebensmittel anlegen"), icon: 'plus', onTap: () => { showTab('lebensmittel'); openLmModal(null); }}]});
  }
  BL.ui.setAction(BL.nav.root('er'), {icon: 'plus', label: T("Hinzufügen"), onTap: openPlus});

  // ----- Listener (einmalig) -----
  $('#vlRange').addEventListener('click', e => {
    const b = e.target.closest('button[data-days]'); if(!b) return;
    vlDays = +b.dataset.days; vlOlder = false; renderVl();
  });
  $('#vlAddBtn').addEventListener('click', () => openVlModal(null));
  $('#vlMore').addEventListener('click', e => { const s = e.target.closest('[data-more]'); if(s){ vlOlder = s.dataset.more === '1'; renderVlList(); } });
  $('#vlMore').addEventListener('keydown', e => { const s = e.target.closest('[data-more]'); if(s && (e.key === 'Enter' || e.key === ' ')){ e.preventDefault(); vlOlder = s.dataset.more === '1'; renderVlList(); } });
  $('#vlList').addEventListener('click', e => {
    const ed = e.target.closest('[data-edit]'); if(ed){ openVlModal(ed.dataset.edit); return; }
    const au = e.target.closest('[data-aus]'); if(au){ const l = logById(au.dataset.aus); if(l && BL.erCheck) BL.erCheck.antwort(au.dataset.aus, zaehlt(l) ? 'aus' : 'doch'); return; }
    const tp = e.target.closest('[data-tpl]'); if(tp){ openTplModal(tp.dataset.tpl); return; }
    const dl = e.target.closest('[data-del]'); if(dl){ vlArmed(dl, T("Löschen"), () => deleteVlLog(dl.dataset.del)); return; }
    const h = e.target.closest('.head'); if(h) toggleVlCard(h.closest('.vl-day'));
  });
  $('#vlList').addEventListener('keydown', e => {
    if(e.target.classList && e.target.classList.contains('head') && (e.key === 'Enter' || e.key === ' ')){ e.preventDefault(); toggleVlCard(e.target.closest('.vl-day')); }
  });
  ['#vlChartK', '#vlChartP'].forEach(sel => {
    $(sel).addEventListener('click', e => { const g = e.target.closest('[data-d]'); if(g) jumpToVlDay(g.dataset.d); });
    $(sel).addEventListener('keydown', e => { const g = e.target.closest('[data-d]'); if(g && (e.key === 'Enter' || e.key === ' ')){ e.preventDefault(); jumpToVlDay(g.dataset.d); } });
  });
  // Charts neu zeichnen, wenn sich die Breite ändert (auch beim Sichtbarwerden des Tabs); Guard gegen Schleifen: nur bei > 2 px Unterschied
  const vlResized = () => { const w = $('#vlChartK').clientWidth; if(w > 0 && Math.abs(w - vlLastW) > 2 && loaded.ernaehrung_log) safe(renderVlCharts); };
  if(typeof ResizeObserver !== 'undefined') new ResizeObserver(vlResized).observe($('#vlChartK'));
  let vlResizeT = null; window.addEventListener('resize', () => { clearTimeout(vlResizeT); vlResizeT = setTimeout(vlResized, 150); });
  $('#vlCancelBtn').addEventListener('click', closeVlModal);
  $('#vlModalBackdrop').addEventListener('click', e => { if(e.target.id === 'vlModalBackdrop') closeVlModal(); });
  $('#vlSaveBtn').addEventListener('click', saveVlLog);
  $('#vlDeleteBtn').addEventListener('click', () => {
    const id = vlEditId; if(!id) return;
    vlArmed($('#vlDeleteBtn'), T("Löschen"), () => { closeVlModal(); deleteVlLog(id); });
  });
  ['input', 'change'].forEach(ev => $('#vlDatum').addEventListener(ev, () => { updateVlOverwrite(); updateVlSum(); }));
  $('#vlRef').addEventListener('change', () => {
    try{ localStorage.setItem('ernaehrung_logRef', $('#vlRef').value); }catch(e){}
    buildVlMeals(); updateVlOverwrite(); updateVlSum();
  });
  $('#vlMeals').addEventListener('change', e => {
    const i = e.target.closest && e.target.closest('input[data-key]'); if(!i) return;
    const l = i.closest('.vl-meal'); if(l) l.classList.toggle('off', !i.checked);
    updateVlSum();
  });

  document.addEventListener('keydown', e=>{ if(e.key==='Escape'){ closeLmModal(); closeTagModal(); closeVlModal(); closeTplModal(); } });
  /* Protokolle: Wechsel des Ernährungsprotokolls ändert die Vorlage des Tages (Heute-Ring, Knopf „Wie … erfassen“) */
  BL.on('protokolle', () => { try{ render(); }catch(e){} });

  init();
})();
