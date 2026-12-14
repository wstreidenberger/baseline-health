var PFX="hc_";

/* Datenabruf: Verbindung zu Health Connect / Apple Health (BL.health), Anzeige von hc_schlaf / hc_tage / hc_blutdruck,
   manuelle Blutdruck-Eingabe und Datei-Import der Health-Sync-CSV. Der Abruf selbst und das Mapping liegen in
   core/70-health.js und core/71-health-map.js; die CSV-Parser unten sind für Dateien gedacht, die nicht über das Gerät kommen. */
(() => {
  const H = BL.health, M = BL.healthMap;
  /* Übersetzung (Schlüssel = deutscher Text, Übersetzungen in src/i18n/parts/hc.<lang>.json); Fehler dürfen die Ansicht nie blockieren */
  const T = (k, p) => { try { return BL.t(k, p); } catch (e) { return k; } };
  const TD = k => { try { return BL.i18n.tn(k, k); } catch (e) { return k; } };   // Datennamen (Typen aus Dateien): nur bekannte Namen werden übersetzt
  const LOC = () => { try { return BL.i18n.locale(); } catch (e) { return 'de-DE'; } };
  /* Meldungen aus core/70-health.js kommen deutsch: bekannte Sätze werden übersetzt, alles andere bleibt unverändert */
  const coreT = s => {
    if (typeof s !== 'string' || !s) return s;
    const d = BL.i18n.tn(s, null); if (d != null) return d;
    let m = /^Abruf fehlgeschlagen \(([\s\S]*)\)$/.exec(s); if (m) return T('Abruf fehlgeschlagen ({grund})', {grund: m[1]});
    m = /^Gesundheitsdaten: ([\s\S]+) …$/.exec(s); if (m) return T('Gesundheitsdaten: {name} …', {name: TD(m[1])});
    m = /^([^:]{1,40}): ([\s\S]+)$/.exec(s); if (m) return TD(m[1]) + ': ' + coreT(m[2]);
    return s;
  };
  const $ = id => document.getElementById(id);
  const msgAt = (id, text, kind) => { const m = $(id); m.textContent = text || ''; m.className = 'msg' + (kind ? ' ' + kind : ''); m.hidden = !text; };
  const msg = (text, kind) => msgAt('msg', text, kind);
  const pad = n => String(n).padStart(2, '0');
  const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const hm = d => pad(d.getHours()) + ':' + pad(d.getMinutes());
  const dur = min => Math.floor(min / 60) + ' h ' + pad(Math.round(min % 60)) + ' min';
  const fmtDate = s => { const [y, m, d] = s.split('-'); return new Date(+y, m - 1, +d).toLocaleDateString(LOC(), {weekday: 'short', day: '2-digit', month: '2-digit'}); };
  const fmtWhen = ms => new Date(ms).toLocaleString(LOC(), {dateStyle: 'short', timeStyle: 'short'});
  const safeId = M.safeId;
  const isNum = v => typeof v === 'number' && isFinite(v);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const NAMES = {steps: T('Schritte'), heartRate: T('Puls'), restingHeartRate: T('Ruhepuls'), heartRateVariability: T('HRV'), sleep: T('Schlaf'), oxygenSaturation: T('SpO2'),
    respiratoryRate: T('Atmung'), weight: T('Gewicht'), bodyFat: T('Körperfett'), bloodPressure: T('Blutdruck'), totalCalories: T('Gesamtkalorien'),
    vo2Max: T('VO2max'), bloodGlucose: T('Glukose'), height: T('Größe')};

  let db = null, busy = false, conn = null;
  const state = {schlaf: [], tage: [], bp: [], glu: [], status: null};

  // ---------- Verbindung ----------
  function setBusy(on) {
    busy = on;
    ['btnConnect', 'btnFetch', 'btnFull', 'btnPerm'].forEach(id => { if (on) $(id).disabled = true; });
    if (!on) renderConn();
  }
  async function refreshConn() {
    const [av, st] = await Promise.all([H.available(), H.status()]);
    conn = {av, st}; renderConn();
  }
  function renderConn() {
    if (!conn) return;
    const {av, st} = conn;
    const ios = av.platform === 'ios';
    const web = av.platform === 'web' && !H.mockActive();
    $('srcName').textContent = web ? T('Health Connect (Android) oder Apple Health (iOS)') : H.datenquelle();
    $('mockNote').hidden = !H.mockActive();
    $('btnSettings').hidden = !(H.hasSettings ? H.hasSettings() : !(ios || web));
    $('btnSettings').textContent = T('Health-Connect-Einstellungen');
    const chips = $('connChips'); chips.replaceChildren();
    let text;
    if (!av.ok) text = coreT(av.reason) || T('Gesundheitsdaten sind hier nicht verfügbar.');
    else if (!st.verbunden) text = T('Noch nicht verbunden. Tippe auf „Verbinden“, damit Baseline Schlaf, Puls, Gewicht und weitere Werte lesen darf. Es gibt keinen Schreibzugriff.');
    else {
      text = H.datenquelle() + ': ' + (st.zusammenfassung ? coreT(st.zusammenfassung) + '.' : T('{n} von {m} Datentypen erlaubt (nur lesen).', {n: st.gewaehrt.length, m: H.TYPES.length}));
      for (const t of st.verweigert) { const c = document.createElement('span'); c.className = 'pill warn'; c.textContent = T('{name} nicht erlaubt', {name: NAMES[t] || TD(t)}); chips.append(c); }
      if (st.history === false) text += ' ' + T('Ohne Zugriff auf ältere Daten sind nur die letzten 30 Tage lesbar; erlaube den Verlauf in den Health-Connect-Einstellungen.');
      if (st.hinweis) text += ' ' + coreT(st.hinweis);
    }
    $('connText').textContent = text;
    // Genau ein Primärknopf: Verbinden (nach der Verbindung weg), sonst Jetzt abrufen. Der Rest liegt im Overflow-Sheet (Mehr).
    const ready = av.ok && st.verbunden;
    $('btnConnect').hidden = !(av.ok && !st.verbunden);
    $('btnConnect').disabled = busy;
    $('btnFetch').hidden = av.ok && !st.verbunden;
    $('btnFetch').disabled = busy || !ready;
    $('btnFull').disabled = busy || !ready;
    $('btnPerm').hidden = !ready;
    $('btnPerm').disabled = busy;
    renderSatz();
  }
  // Satz der Daten-Seite (D3 K): Aussage über Verbindung und Aktualität, nie im Widerspruch zur Zeile darunter
  function renderSatz() {
    if (!conn) return;
    const st = state.status, h = st && st.t ? (Date.now() - st.t) / 3600000 : null;
    const r = BL.koerper.datenSatz({ok: conn.av.ok, verbunden: conn.st.verbunden, stunden: h, tage: h == null ? null : Math.floor(h / 24)});
    $('h-conn').textContent = T(r.key, r.p);
    $('h-conn').dataset.art = r.art;
  }
  async function doConnect() {
    if (busy) return;
    msg('');
    try { await H.connect(); await refreshConn(); msg(conn.st.verbunden ? T('Verbunden.') : T('Es wurde nichts erlaubt. Tippe auf „Verbinden“, um es erneut zu versuchen.'), conn.st.verbunden ? 'ok' : 'warn'); if (conn.st.verbunden) doSync(false); }
    catch (e) { msg(coreT(H.humanError(e)), 'bad'); refreshConn(); }
  }
  async function doSync(full) {
    if (busy) return;
    setBusy(true); msg(T('Rufe Gesundheitsdaten ab …'), 'warn');
    try { await H.sync({full, onProgress: t => msg(coreT(t), 'warn')}); }   // das Ergebnis meldet das Ereignis „health“
    catch (e) { msg(coreT(H.humanError(e)), 'bad'); }
    finally { setBusy(false); refreshConn(); }
  }
  function showResult(res) {
    if (!res) return;
    if (res.nichtVerfuegbar || res.nichtVerbunden) { msg((res.fehler || []).map(coreT).join(' '), 'warn'); return; }
    const parts = [T('{n} Tageswerte', {n: res.tage}), T('{n} Nächte', {n: res.schlaf}), T('{n} Blutdruckmessungen', {n: res.bp})];
    const art = res.erst ? T('Erstimport') : res.voll ? T('Neu eingelesen') : T('Aktualisiert');
    let t = (res.von ? T('{art} ({von} bis {bis}): {teile}', {art, von: fmtDate(res.von), bis: fmtDate(res.bis), teile: parts.join(', ')}) : T('{art}: {teile}', {art, teile: parts.join(', ')})) + (res.entfernt ? ', ' + T('{n} überholte Einträge entfernt', {n: res.entfernt}) : '') + '.';
    if (res.hinweise && res.hinweise.length) t += ' ' + res.hinweise.map(coreT).join(' ');
    if (res.fehler && res.fehler.length) msg(t + ' ' + T('Probleme: {liste}', {liste: res.fehler.map(coreT).join(' · ')}), 'bad');
    else msg(t, res.hinweise && res.hinweise.length ? 'warn' : 'ok');
  }

  // ---------- CSV (Health Sync) ----------
  function parseCsv(text) {
    const lines = text.split(/\r?\n/).filter(l => l.trim());
    if (!lines.length) return {head: [], rows: []};
    const sep = (lines[0].match(/;/g) || []).length > (lines[0].match(/,/g) || []).length ? ';' : ',';
    const split = l => { const out = []; let cur = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === sep && !q) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out.map(s => s.trim()); };
    return {head: split(lines[0]), rows: lines.slice(1).map(split), sep};
  }
  const parseTs = s => { const m = /^(\d{4})[.\-\/](\d{2})[.\-\/](\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(s || ''); return m ? new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)) : null; };
  const num = (s, sep) => { if (s == null || s === '') return NaN; const v = sep === ';' ? s.replace(/\./g, '').replace(',', '.') : s; return /^-?\d+(\.\d+)?$/.test(v) ? parseFloat(v) : NaN; };

  // Schlaf: Health Sync schreibt pro Nacht bis zu zwei Aufzeichnungen ohne Quellenspalte hintereinander in die Datei:
  //  - Withings Sleep Analyzer: durchgehend 60-Sekunden-Zeilen
  //  - Fitbit (Google Health): Phasen-Blöcke unterschiedlicher Länge
  // Jede Aufzeichnung ist ein zeitlich aufsteigender Abschnitt; springt die Zeit zurück, beginnt die nächste.
  // Fitbit hat Vorrang; Withings nur für Nächte ohne Fitbit-Aufzeichnung.
  function sleepSessions(csv) {
    const iStage = csv.head.findIndex(h => /stadium|stage/i.test(h));
    const iDur = csv.head.findIndex(h => /sekunden|seconds|secondes|dauer|duration/i.test(h));
    const all = [];
    for (const r of csv.rows) {
      const t = parseTs(r[0]); if (!t) continue;
      const sec = iDur >= 0 ? num(r[iDur], csv.sep) || 60 : 60;
      all.push({t, sec, st: (r[iStage] || '').toLowerCase()});
    }
    // Ketten aus >= 30 aufeinanderfolgenden 60-s-Zeilen im Minutentakt = passive Minutenaufzeichnung, Rest = Fitbit-Blöcke
    const isPassive = new Array(all.length).fill(false);
    for (let i = 0; i < all.length;) {
      let j = i;
      while (j + 1 < all.length && all[j].sec === 60 && all[j + 1].sec === 60 && all[j + 1].t - all[j].t === 60000) j++;
      if (all[i].sec === 60 && j - i + 1 >= 30) for (let k = i; k <= j; k++) isPassive[k] = true;
      i = j + 1;
    }
    const runs = [all.filter((x, i) => !isPassive[i]), all.filter((x, i) => isPassive[i])];
    const toSessions = (rows, src) => {
      const minutes = new Map();
      for (const {t, sec, st} of rows) {
        const k = /deep|tief/.test(st) ? 'deep' : /rem/.test(st) ? 'rem' : /light|leicht/.test(st) ? 'light' : /awake|wach|out/.test(st) ? 'awake' : 'other';
        const m0 = Math.floor(t.getTime() / 60000);
        for (let m = m0; m < m0 + Math.max(1, Math.round(sec / 60)); m++) minutes.set(m, k);
      }
      const sessions = []; let cur = null;
      for (const m of [...minutes.keys()].sort((a, b) => a - b)) {
        const t = new Date(m * 60000), end = new Date((m + 1) * 60000);
        if (!cur || t - cur.end > 60 * 60000) { cur = {start: t, end, deep: 0, rem: 0, light: 0, awake: 0, other: 0}; sessions.push(cur); }
        cur.end = end; cur[minutes.get(m)]++;
      }
      return sessions.filter(s => s.deep + s.rem + s.light + s.other >= 20).map(s => ({
        id: ymd(s.end) + '_' + pad(s.start.getHours()) + pad(s.start.getMinutes()) + '_' + src,
        datum: ymd(s.end), start: s.start.getTime(), ende: s.end.getTime(), src,
        tief: Math.round(s.deep), rem: Math.round(s.rem), leicht: Math.round(s.light), wach: Math.round(s.awake), sonst: Math.round(s.other),
        schlaf: Math.round(s.deep + s.rem + s.light + s.other)
      }));
    };
    const google = toSessions(runs[0], 'google'), withings = toSessions(runs[1], 'withings');
    const overlaps = (a, b) => a.start < b.ende && b.start < a.ende;
    return google.concat(withings.filter(w => !google.some(g => overlaps(g, w))));
  }

  // Allgemein: Zahlen-Spalten je Tag zusammenfassen
  // Mehrere Datenquellen (z. B. Handy + Fitbit) je Tag: nur die Quelle mit den meisten Messwerten zählen
  function dailyStats(csv, typ, prio) {
    const iSrc = csv.head.findIndex(h => /datenquelle|quelle|source/i.test(h));
    const cols = csv.head.map((h, i) => i).filter(i => i > 0 && i !== iSrc && !/^zeit$|^time$|kommentar|comment/i.test(csv.head[i]));
    const bySrc = {}, seen = new Set();
    for (const r of csv.rows) {
      const t = parseTs(r[0]); if (!t) continue;
      const key = r.join('|'); if (seen.has(key)) continue; seen.add(key); // exakte Doppelzeilen
      const d = ymd(t); const src = iSrc >= 0 ? r[iSrc] || '' : '';
      const day = (bySrc[d] || (bySrc[d] = {}))[src] || (bySrc[d][src] = {});
      for (const i of cols) {
        const v = num(r[i], csv.sep); if (isNaN(v)) continue;
        const f = day[csv.head[i]] || (day[csv.head[i]] = {n: 0, sum: 0, min: Infinity, max: -Infinity});
        f.n++; f.sum += v; f.min = Math.min(f.min, v); f.max = Math.max(f.max, v);
      }
    }
    const count = f => Math.max(0, ...Object.values(f).map(x => x.n));
    return Object.entries(bySrc).map(([datum, srcs]) => {
      const [quelle, felder] = Object.entries(srcs).sort((a, b) => count(b[1]) - count(a[1]))[0];
      if (!Object.keys(felder).length) return null;
      for (const k in felder) { const f = felder[k]; f.avg = Math.round(f.sum / f.n * 10) / 10; f.sum = Math.round(f.sum * 10) / 10; }
      return {id: safeId(typ + '__' + datum), typ, datum, felder, n: count(felder), prio: iSrc >= 0 ? 3 : prio, datenquelle: quelle.replace(/^com\.android\.healthconnect\.phone.*/, 'Handy').replace(/^com\.fitbit.*/, 'Fitbit')};
    }).filter(Boolean);
  }

  // Blutdruck: einzelne Messungen, doppelte Zeitstempel zusammenfassen
  function bpReadings(csv) {
    const col = re => csv.head.findIndex(h => re.test(h));
    const iSys = col(/systol/i), iDia = col(/diastol/i), iPuls = col(/^puls|pulse|herzfreq/i);
    if (iSys < 0 || iDia < 0) return [];
    const out = new Map();
    for (const r of csv.rows) {
      const t = parseTs(r[0]); if (!t) continue;
      const sys = num(r[iSys], csv.sep), dia = num(r[iDia], csv.sep);
      if (!(sys > 0 && dia > 0)) continue;
      const puls = iPuls >= 0 ? num(r[iPuls], csv.sep) : NaN;
      const id = ymd(t) + 'T' + pad(t.getHours()) + pad(t.getMinutes()) + pad(t.getSeconds());
      const prev = out.get(id);
      out.set(id, {id, datum: ymd(t), zeit: hm(t), t: t.getTime(), sys: Math.round(sys), dia: Math.round(dia), puls: puls > 0 ? Math.round(puls) : (prev && prev.puls) || null});
    }
    return [...out.values()];
  }

  // Typ steht vorne im Dateinamen: "Schritte 2026.09.26 …", "RHF 2026.08.27-… ", "Schritte August 2026 …", "Schritte 38-2026 …"
  const TYP_NAMES = {RHF: 'Ruhepuls'};
  function typFromName(name, fallback) {
    const m = /^(.+?)\s+(\d{4}\.\d{2}\.\d{2}|\d{1,2}-\d{4}|(?:Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember|January|February|March|May|June|July|October|December) \d{4})/.exec(name);
    const t = m ? m[1].trim() : fallback;
    return TYP_NAMES[t] || t;
  }

  async function importCsv(file) {
    const quelle = 'datei:' + safeId(file.name.replace(/\.csv$/i, ''));
    const typ = typFromName(file.name.replace(/\.csv$/i, ''), file.name.replace(/\.csv$/i, '').replace(/\s*\d.*$/, '').trim() || 'Daten');
    const csv = parseCsv((file.text || '').replace(/^﻿/, ''));
    if (!csv.head.length) throw new Error(T('Datei ist leer'));
    let n = 0;
    if (/schlaf|sleep/i.test(typ)) {
      // alte Sitzungen aus dieser Datei entfernen; Sitzungen, die ein Gerät schon liefert, bleiben unangetastet
      for (const d of (await db.collection('schlaf').where('quelle', '==', quelle).get()).docs) await db.collection('schlaf').doc(d.id).delete();
      const dev = (await db.collection('schlaf').get()).docs.map(d => d.data()).filter(x => M.isDeviceSrc(x.quelle));
      for (const s of sleepSessions(csv)) {
        if (dev.some(x => M.sleepOverlap(x, s))) continue;
        await db.collection('schlaf').doc(s.id).set({...s, quelle}); n++;
      }
    } else if (/blutdruck/i.test(typ)) {
      const existing = {};
      (await db.collection('blutdruck').get()).docs.forEach(d => { existing[d.id] = d.data(); });
      for (const b of bpReadings(csv)) {
        const ex = existing[b.id];
        if (ex && ex.sys === b.sys && ex.dia === b.dia && (ex.puls || !b.puls)) continue;
        if (ex && (ex.quelle === 'manuell' || M.isDeviceSrc(ex.quelle))) continue;
        await db.collection('blutdruck').doc(b.id).set({...b, puls: b.puls || (ex && ex.puls) || null, quelle}); n++;
      }
    } else {
      const existing = {};
      (await db.collection('tage').where('typ', '==', typ).get()).docs.forEach(d => { existing[d.id] = d.data(); });
      // Priorität: Datei mit Quellenspalte (3) > gemischte Tagesdatei (1); Geräte-Tage (4) werden nie überschrieben
      for (const d of dailyStats(csv, typ, 1)) {
        const ex = existing[d.id];
        const exPrio = ex ? (ex.prio || (ex.datenquelle ? 3 : 1)) : 0;
        if (ex && (exPrio > d.prio || (exPrio === d.prio && ex.n > d.n))) continue;
        await db.collection('tage').doc(d.id).set({...d, quelle}); n++;
      }
    }
    await db.collection('dateien').doc(safeId(quelle)).set({name: file.name, typ, importiert: Date.now(), zeilen: csv.rows.length, eintraege: n});
    return {typ, n};
  }
  async function doCsv() {
    if (!db || busy) return;
    msgAt('csvMsg', '');
    let files;
    try { files = await BL.files.pickFiles({types: ['text/csv', 'text/comma-separated-values', 'application/vnd.ms-excel', 'text/plain', '.csv'], multiple: true, as: 'text'}); }
    catch (e) { msgAt('csvMsg', T('Dateiauswahl nicht möglich: {e}', {e: (e && e.message) || T('unbekannter Fehler')}), 'bad'); return; }
    if (!files || !files.length) return;
    const ok = [], bad = [];
    for (const f of files) {
      msgAt('csvMsg', T('Lese {name} …', {name: f.name}), 'warn');
      try { const r = await importCsv(f); ok.push(T('{name} ({typ}: {n} Einträge)', {name: f.name, typ: TD(r.typ), n: r.n})); }
      catch (e) { bad.push(f.name + ': ' + ((e && e.message) || T('Fehler'))); }
    }
    msgAt('csvMsg', (ok.length ? T('Importiert: {liste}.', {liste: ok.join(', ')}) + ' ' : '') + (bad.length ? T('Nicht lesbar: {liste}', {liste: bad.join(' · ')}) : ''), bad.length ? 'bad' : 'ok');
    BL.ui.toast(bad.length ? T('CSV-Import: {n} Datei(en) nicht lesbar.', {n: bad.length}) : T('CSV importiert: {n} Datei(en).', {n: ok.length}), {kind: bad.length ? 'bad' : 'ok'});
    try { BL.emit('health', {ok: ['Datei'], fehler: [], hinweise: [], tage: 0, schlaf: 0, bp: 0, entfernt: 0, datei: true}); } catch (e) {}
  }

  // ---------- Blutdruck eintragen (Formular im Sheet; erreichbar über „Eintragen“ und das „+“ von Körper) ----------
  let bpSheet = null, lastWarn = '';
  const bpMsg = t => { const m = $('bpMsg'); m.textContent = t || ''; m.hidden = !t; };
  // Hinweise erscheinen im Sheet (sichtbar) und wie bisher in der Meldungszeile der Karte
  const bpWarn = t => { lastWarn = t; bpMsg(t); msg(t, 'warn'); };
  function openBp() {
    if (bpSheet && !bpSheet.closed) return;
    const now = new Date(); $('bpDate').value = ymd(now); $('bpTime').value = hm(now); bpMsg('');
    bpSheet = BL.ui.sheet(BL.nav.root('hc'), {title: T('Blutdruck eintragen'), node: $('bpBox'), onClose: () => { bpMsg(''); if (lastWarn && $('msg').textContent === lastWarn) msg(''); lastWarn = ''; }});
  }
  async function saveBp(ev) {
    ev.preventDefault();
    if (!db) { bpWarn(T('Die Datenbank ist nicht verfügbar.')); return; }
    const d = $('bpDate').value, tm = $('bpTime').value, sys = Math.round(+$('bpSys').value), dia = Math.round(+$('bpDia').value), puls = $('bpPuls').value === '' ? null : Math.round(+$('bpPuls').value);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !/^\d{2}:\d{2}$/.test(tm)) { bpWarn(T('Bitte Datum und Uhrzeit angeben.')); return; }
    if (!(sys >= 60 && sys <= 260 && dia >= 30 && dia <= 160 && sys > dia)) { bpWarn(T('Bitte plausible Werte eintragen (systolisch 60 bis 260, diastolisch 30 bis 160, systolisch größer als diastolisch).')); return; }
    if (puls != null && !(puls >= 25 && puls <= 230)) { bpWarn(T('Der Puls muss zwischen 25 und 230 liegen.')); return; }
    const [y, mo, dd] = d.split('-').map(Number), [hh, mi] = tm.split(':').map(Number);
    const t = new Date(y, mo - 1, dd, hh, mi, 0).getTime();
    const id = M.ymd(t) + 'T' + M.hhmmss(t);
    try {
      const ex = (await db.collection('blutdruck').doc(id).get());
      if (ex.exists && ex.data().quelle !== 'manuell') { bpWarn(T('Zu diesem Zeitpunkt gibt es schon eine Messung vom Gerät.')); return; }
      await db.collection('blutdruck').doc(id).set({id, datum: M.ymd(t), zeit: M.hm(t), t, sys, dia, puls, quelle: 'manuell'});
      $('bpSys').value = $('bpDia').value = $('bpPuls').value = '';
      lastWarn = ''; bpMsg('');
      msg(puls ? T('Blutdruck gespeichert: {sys}/{dia}, Puls {puls}.', {sys, dia, puls}) : T('Blutdruck gespeichert: {sys}/{dia}.', {sys, dia}), 'ok');
      if (bpSheet && !bpSheet.closed) bpSheet.close();
      BL.ui.toast(T('Blutdruck gespeichert: {sys}/{dia}.', {sys, dia}), {kind: 'ok'});
      try { BL.emit('health', {ok: ['Blutdruck'], fehler: [], hinweise: [], tage: 0, schlaf: 0, bp: 1, entfernt: 0, manuell: true}); } catch (e) {}
    } catch (e) { bpWarn(T('Speichern fehlgeschlagen.')); }
  }

  // ---------- Anzeige ----------
  const srcLabel = n => n.src === 'withings' ? 'Withings' : n.geraet === 'withings' ? T('Withings (über Health Connect)') : n.geraet === 'fitbit' || !n.geraet ? 'Fitbit' : T('Gerät');
  // Quelle samt Grund der Nachtwahl (M.pickSleep): Fitbit, Fitbit (2 Teile), Withings – Fitbit-Nacht unvollständig (303 min ohne Daten), Withings – nur passiv
  const srcText = p => {
    const n = p.nacht;
    if (p.grund === 'fitbit' || p.grund === 'nur_fitbit') {
      const base = n.teile > 1 ? T('sleep.grund.fitbit_teile', {n: n.teile}) : srcLabel(n);
      return p.unsicher ? base + ' – ' + T('sleep.grund.ohne_daten', {min: Math.round(M.sleepCompleteness(n, null).ohneDaten_min)}) : base;
    }
    if (p.grund === 'fitbit_unvollstaendig_luecke') return T('sleep.grund.withings_luecke', {min: Math.round(M.sleepCompleteness(p.alt.fitbit, p.alt.withings).ohneDaten_min)});
    if (p.grund === 'fitbit_unvollstaendig_kurz') return T('sleep.grund.withings_kurz');
    return T('sleep.grund.withings_passiv');
  };
  function renderSleep() {
    const box = $('sleep');
    // Nacht je Aufwachtag nach der gemeinsamen Quellenregel (M.pickSleep): Teile einer Fitbit-Nacht zusammengeführt, Fitbit solange vollständig, sonst Withings; Nickerchen getrennt
    const nights = Object.values(M.pickSleep(state.schlaf)).map(p => ({...p.nacht, datum: p.datum, nap: p.napMin, pick: p}))
      .filter(n => n.start).sort((a, b) => b.datum.localeCompare(a.datum)).slice(0, 14);
    if (!nights.length) {
      const p = document.createElement('p'); p.className = 'bl2-empty'; p.append(document.createTextNode(T('Noch keine Schlafdaten. Tippe auf „Jetzt abrufen“.')));
      const f = $('btnFetch');
      if (f && !f.hidden && !f.disabled) { const b = document.createElement('button'); b.type = 'button'; b.className = 'bl2-btn side'; b.textContent = f.textContent; b.addEventListener('click', () => f.click()); p.append(b); }
      box.replaceChildren(p); return;
    }
    const maxTotal = Math.max(...nights.map(n => n.tief + n.rem + n.leicht + n.wach)) || 1;
    const wrap = document.createElement('div'); wrap.className = 'tbl-wrap';
    const t = document.createElement('table'); t.className = 'table';
    t.innerHTML = '<thead><tr><th>' + T('Nacht bis') + '</th><th>' + T('Bett – Auf') + '</th><th class="num">' + T('Schlaf') + '</th><th>' + T('Phasen') + '</th><th class="num">' + T('Tief') + '</th><th class="num">REM</th><th class="num">' + T('Leicht') + '</th><th class="num">' + T('Wach') + '</th><th class="num">' + T('Nickerchen') + '</th><th>' + T('Quelle') + '</th></tr></thead>';
    const tb = document.createElement('tbody');
    for (const n of nights) {
      const tr = document.createElement('tr');
      const cell = (txt, cls) => { const td = document.createElement('td'); if (cls) td.className = cls; td.textContent = txt; tr.append(td); };
      cell(fmtDate(n.datum)); cell(hm(new Date(n.start)) + ' – ' + hm(new Date(n.ende)), 'num'); cell(dur(n.schlaf), 'num');
      const td = document.createElement('td'); const st = document.createElement('div'); st.className = 'stack';
      const total = n.tief + n.rem + n.leicht + n.wach; st.style.width = Math.max(40, Math.round(220 * total / maxTotal)) + 'px';
      for (const [k, v, name] of [['deep', n.tief, T('Tief')], ['rem', n.rem, 'REM'], ['light', n.leicht, T('Leicht')], ['awake', n.wach, T('Wach')]]) {
        if (!v) continue; const sp = document.createElement('span'); sp.style.flex = v + ' 0 0'; sp.style.background = 'var(--' + k + ')'; sp.title = name + ': ' + dur(v); st.append(sp);
      }
      td.append(st); tr.append(td);
      cell(n.tief + ' min', 'num'); cell(n.rem + ' min', 'num'); cell(n.leicht + ' min', 'num'); cell(n.wach + ' min', 'num');
      cell(n.nap ? '+ ' + dur(n.nap) : '–', 'num');
      cell(srcText(n.pick));
      tb.append(tr);
    }
    t.append(tb); wrap.append(t); box.replaceChildren(wrap);
  }
  function renderOther() {
    const box = $('other');
    const byTyp = {};
    for (const d of state.tage) (byTyp[d.typ] || (byTyp[d.typ] = [])).push(d);
    const typs = Object.keys(byTyp).sort();
    $('fOther').hidden = !typs.length;   // ohne Daten kein zweiter Leerzustand
    if (!typs.length) { box.innerHTML = ''; return; }
    const grid = document.createElement('div'); grid.className = 'grid';
    // Bekannte Typen: welches Feld, wie zusammengefasst, welche Einheit
    const KNOWN = {
      'Schritte': {field: 'Schritte', agg: 'sum', unit: T('Schritte am Tag')},
      'Verbrannte Energie': {field: 'Gesamtkalorien', agg: 'sum', unit: T('kcal gesamt am Tag')},
      'Ruhepuls': {field: 'Ruheherzfrequenz', agg: 'avg', unit: T('Ruhepuls in bpm')},
      'Puls': {field: null, agg: 'avg', unit: T('Puls Ø in bpm (min–max)'), range: true},
      'Gewicht': {field: 'Gewicht', agg: 'avg', unit: T('Gewicht in kg'), dec: 1},
      'HRV': {field: 'HRV (Nacht, RMSSD)', agg: 'avg', unit: T('HRV im Schlaf (RMSSD) in ms')},
      'SpO2': {field: 'SpO2 (%)', agg: 'avg', unit: T('SpO2 im Schlaf Ø in % (min–max)'), range: true, dec: 1},
      'Hauttemperatur': {field: 'Abweichung (°C)', agg: 'avg', unit: T('Hauttemperatur, Abweichung zur Basis in °C'), dec: 2, signed: true},
      'Atmung': {field: null, agg: 'avg', unit: T('Atemfrequenz Ø pro Minute'), dec: 1},
      'VO2max': {field: 'VO2max (ml/min/kg)', agg: 'avg', unit: BL.t('hc.vo2.einheit'), dec: 1},
      'Größe': {field: 'Größe (cm)', agg: 'avg', unit: BL.t('hc.hoehe.einheit'), dec: 1}
    };
    const ORDER = ['Schritte', 'Ruhepuls', 'Puls', 'HRV', 'Gewicht', 'Verbrannte Energie', 'Atmung', 'SpO2', 'Hauttemperatur', 'VO2max', 'Größe'];
    typs.sort((a, b) => (ORDER.indexOf(a) + 1 || 99) - (ORDER.indexOf(b) + 1 || 99));
    for (const typ of typs) {
      const days = byTyp[typ].sort((a, b) => b.datum.localeCompare(a.datum)).slice(0, 7);
      const known = KNOWN[typ];
      const keys = Object.keys(days[0].felder || {});
      const field = known && known.field && keys.includes(known.field) ? known.field : keys.find(k => !/sekunden|seconds|secondes|dauer/i.test(k)) || keys[0];
      const exact = known && (!known.field || known.field === field);
      const card = document.createElement('details'); card.className = 'card sm';
      const h = document.createElement('summary');
      const hn = document.createElement('span'); hn.className = 'typ'; hn.textContent = TD(typ);
      const hv = document.createElement('span'); hv.className = 'num latest'; h.append(hn, hv);
      const lab = document.createElement('div'); lab.className = 'lbl'; lab.textContent = exact ? known.unit : T('{feld} · Summe / Ø', {feld: field || ''});
      const dl = document.createElement('dl');
      for (const d of days) {
        const f = d.felder[field]; if (!f) continue;
        const dt = document.createElement('dt'); dt.textContent = fmtDate(d.datum);
        const dd = document.createElement('dd');
        const fmt = v => known && known.dec ? (known.signed && v > 0 ? '+' : '') + Number(v).toLocaleString(LOC(), {minimumFractionDigits: known.dec, maximumFractionDigits: known.dec}) : Math.round(v).toLocaleString(LOC());
        dd.textContent = exact ? fmt(f[known.agg]) + (known.range ? ' (' + Math.round(f.min) + '–' + Math.round(f.max) + ')' : '') : f.sum.toLocaleString(LOC()) + ' / ' + f.avg.toLocaleString(LOC());
        if (d.datenquelle) dd.title = T('Quelle: {name}', {name: TD(d.datenquelle)});
        dl.append(dt, dd);
      }
      const firstDd = dl.querySelector('dd'); hv.textContent = firstDd ? firstDd.textContent : '';   // neuester Wert in der Kopfzeile
      /* 2.41.5: liegt der neueste Wert länger als 2 Tage zurück, steht sein Datum in der Kopfzeile (Puls vom 27.10., Energie vom 24.07. sahen aktuell aus) */
      if (firstDd && days[0] && days[0].datum) { const [yy, mm, dd0] = days[0].datum.split('-'), alt = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(+yy, mm - 1, +dd0).getTime()) / 864e5); if (alt > 2) hv.textContent += ' · ' + T('Stand {zeit}', {zeit: fmtDate(days[0].datum)}); }
      card.append(h, lab);
      if (typ === 'Gewicht' && exact) {   /* O4: Gewicht als Linie über bis zu 60 Tage, dann die letzten 7 Tage als Zahlen */
        const pts = byTyp[typ].filter(d => d.felder && d.felder[field] && isNum(d.felder[field][known.agg])).sort((a, b) => b.datum.localeCompare(a.datum)).slice(0, 60)
          .map(d => { const [yy, mm, dd] = d.datum.split('-'); return [new Date(+yy, mm - 1, +dd).getTime(), d.felder[field][known.agg]]; });
        if (pts.length >= 2) { const f = document.createElement('div'); f.innerHTML = trendSvg([{cls: 's1', name: T('Gewicht'), pts}], {titel: T('Gewicht in kg, letzte {n} Tage mit Wert', {n: pts.length})}); card.append(f); card.open = true; }
      }
      card.append(dl); grid.append(card);
    }
    box.replaceChildren(grid);
  }
  // ---------- Glukose (hc_glukose): Tageskurve und Kennzahlen des neuesten Tages; rein beschreibend ----------
  const GLU_MIN = 40, GLU_MAX = 300, GLU_LO = 70, GLU_HI = 180;
  const fnum = (v, d) => BL.i18n.num(v, {d: d == null ? 0 : d});
  function gluSvg(punkte) {
    const W = 320, H = 130, L = 30, R = 6, T = 6, B = 18, iw = W - L - R, ih = H - T - B;
    const x = m => L + iw * (m / 1440), y = v => T + ih * (1 - (Math.min(GLU_MAX, Math.max(GLU_MIN, v)) - GLU_MIN) / (GLU_MAX - GLU_MIN));
    const pts = punkte.filter(p => Array.isArray(p) && isNum(p[0]) && isNum(p[1])).sort((a, b) => a[0] - b[0]);
    let d = '', last = -1e9;
    for (const p of pts) { d += (p[0] - last > 45 ? 'M' : 'L') + x(p[0]).toFixed(1) + ' ' + y(p[1]).toFixed(1) + ' '; last = p[0]; }
    const ticks = [0, 6, 12, 18, 24].map(h => '<text x="' + x(h * 60).toFixed(1) + '" y="' + (H - 4) + '" text-anchor="middle" class="gt">' + h + '</text>').join('');
    const yt = [GLU_LO, GLU_HI].map(v => '<text x="' + (L - 4) + '" y="' + (y(v) + 3).toFixed(1) + '" text-anchor="end" class="gt">' + v + '</text>').join('');
    return '<svg class="glu-ch" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + BL.t('hc.glu.kurve') + '" preserveAspectRatio="xMidYMid meet">' +
      '<rect x="' + L + '" y="' + y(GLU_HI).toFixed(1) + '" width="' + iw + '" height="' + (y(GLU_LO) - y(GLU_HI)).toFixed(1) + '" class="gband"/>' +
      '<path d="' + d.trim() + '" class="gline" fill="none"/>' + yt + ticks + '</svg>';
  }
  function renderGlu() {
    const sec = $('gluSec'), box = $('glu');
    const rows = state.glu.filter(r => r && r.datum && Array.isArray(r.punkte) && r.punkte.length).sort((a, b) => b.datum.localeCompare(a.datum));
    sec.hidden = !rows.length;
    if (!rows.length) { box.replaceChildren(); return; }
    const r = rows[0], k = r.kennzahlen || {};
    const cell = (lbl, val) => '<div class="gk"><dt>' + lbl + '</dt><dd>' + val + '</dd></div>';
    const figs = [];
    if (isNum(k.mittel)) figs.push(cell(BL.t('hc.glu.mittel'), fnum(k.mittel) + ' mg/dl'));
    if (isNum(k.cv)) figs.push(cell(BL.t('hc.glu.cv'), fnum(k.cv, 1) + ' %'));
    if (isNum(k.tir_70_180)) figs.push(cell(BL.t('hc.glu.tir'), fnum(k.tir_70_180) + ' %'));
    if (isNum(k.min) && isNum(k.max)) figs.push(cell(BL.t('hc.glu.spanne'), fnum(k.min) + '–' + fnum(k.max)));
    box.innerHTML = '<div class="card"><div class="lbl">' + BL.t('hc.glu.tag', {datum: BL.i18n.date(r.datum, 'short')}) + '</div>' + gluSvg(r.punkte) +
      '<dl class="gkpi">' + figs.join('') + '<div class="gk" id="gluGmi" hidden><dt>' + BL.t('hc.glu.gmi') + '</dt><dd></dd></div></dl>' +
      '<p class="note">' + BL.t('hc.glu.hinweis') + '</p></div>';
    try {
      const L = BL.measure && BL.measure.latest ? BL.measure.latest() : null;   // ohne Argument: Speicher mit vollen Sammlungsnamen
      Promise.resolve(L).then(res => {
        const g = res && res.glukose;
        const el = box.querySelector('#gluGmi');
        if (el && g && isNum(g.gmi)) { el.hidden = false; el.querySelector('dd').textContent = fnum(g.gmi, 1) + ' %' + (g.tage ? ' (' + BL.t('hc.glu.tage', {n: g.tage}) + ')' : ''); }
      }).catch(() => {});
    } catch (e) { /* GMI ist optional */ }
  }
  /* O4 (24.11.2026): Verlauf als Linie (Gewicht, Blutdruck). Runde y-Schritte (1, 2, 5 × 10ⁿ), Einheit an der Achse, letzter Punkt betont, Legende ab zwei Linien */
  function trendSvg(series, o) {
    const W = 320, H = 150, L = 36, R = 10, Tp = 10, B = 22, iw = W - L - R, ih = H - Tp - B;
    const all = series.flatMap(sr => sr.pts); if (all.length < 2) return '';
    const ts = all.map(p => p[0]), vs = all.map(p => p[1]);
    let lo = Math.min(...vs), hi = Math.max(...vs); if (hi - lo < 1e-9) { lo -= 1; hi += 1; }
    const raw = (hi - lo) / 3, mag = Math.pow(10, Math.floor(Math.log10(raw))), step = [1, 2, 5, 10].map(k => k * mag).find(x => x >= raw) || 10 * mag;
    lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
    const t0 = Math.min(...ts), t1 = Math.max(...ts) === t0 ? t0 + 1 : Math.max(...ts);
    const x = t => L + iw * (t - t0) / (t1 - t0), y = v => Tp + ih * (1 - (v - lo) / (hi - lo));
    const dec = step < 1 ? 1 : 0, num = v => Number(v).toLocaleString(LOC(), {minimumFractionDigits: dec, maximumFractionDigits: dec});
    let g = '';
    for (let v = lo; v <= hi + step / 2; v += step) g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v).toFixed(1) + '" y2="' + y(v).toFixed(1) + '" class="tgrid"/><text x="' + (L - 4) + '" y="' + (y(v) + 4).toFixed(1) + '" text-anchor="end" class="tt">' + num(v) + '</text>';
    const dLab = t => new Date(t).toLocaleDateString(LOC(), {day: '2-digit', month: '2-digit'});
    g += '<text x="' + L + '" y="' + (H - 5) + '" class="tt">' + dLab(t0) + '</text><text x="' + (W - R) + '" y="' + (H - 5) + '" text-anchor="end" class="tt">' + dLab(t1) + '</text>';
    for (const sr of series) {
      const pts = sr.pts.slice().sort((a, b) => a[0] - b[0]); if (!pts.length) continue;
      g += '<path d="' + pts.map((p, i) => (i ? 'L' : 'M') + x(p[0]).toFixed(1) + ' ' + y(p[1]).toFixed(1)).join(' ') + '" class="tline ' + sr.cls + '" fill="none"/>';
      const e = pts[pts.length - 1]; g += '<circle cx="' + x(e[0]).toFixed(1) + '" cy="' + y(e[1]).toFixed(1) + '" r="3.5" class="tdot ' + sr.cls + '"/>';
    }
    const leg = series.length > 1 ? '<div class="tleg">' + series.map(sr => '<span><i class="' + sr.cls + '"></i>' + esc(sr.name) + '</span>').join('') + '</div>' : '';
    return '<figure class="trend"><figcaption class="lbl">' + esc(o.titel) + '</figcaption><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(o.titel) + '">' + g + '</svg>' + leg + '</figure>';
  }
  function bpTable(rows) {
    const wrap = document.createElement('div'); wrap.className = 'tbl-wrap';
    const t = document.createElement('table'); t.className = 'table';
    t.innerHTML = '<thead><tr><th>' + T('Datum') + '</th><th>' + T('Uhrzeit') + '</th><th class="num">' + T('Sys') + '</th><th class="num">' + T('Dia') + '</th><th class="num">' + T('Puls') + '</th><th>' + T('Quelle') + '</th><th></th></tr></thead>';
    const tb = document.createElement('tbody');
    for (const r of rows) {
      const tr = document.createElement('tr');
      for (const [v, c] of [[fmtDate(r.datum)], [r.zeit, 'num'], [r.sys, 'num'], [r.dia, 'num'], [r.puls || '–', 'num'], [r.quelle === 'manuell' ? T('manuell') : r.quelle === 'baseline-app' ? 'Baseline-App' : M.isDeviceSrc(r.quelle) ? T('Gerät') : T('Datei')]]) { const td = document.createElement('td'); if (c) td.className = c; td.textContent = v; tr.append(td); }
      const act = document.createElement('td');
      if (r.quelle === 'manuell') {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'btn ghost sm'; b.textContent = T('Löschen'); b.setAttribute('aria-label', T('Messung vom {datum} {zeit} löschen', {datum: fmtDate(r.datum), zeit: r.zeit}));
        const emitBp = () => BL.emit('health', {ok: ['Blutdruck'], fehler: [], hinweise: [], tage: 0, schlaf: 0, bp: 0, entfernt: 1, manuell: true});
        b.addEventListener('click', async () => {
          b.disabled = true;
          try {
            await db.collection('blutdruck').doc(r.id).delete(); emitBp();
            /* Gelöscht mit Rückgängig (6 s): der Datensatz wird wieder geschrieben */
            BL.ui.toast(T('Messung {sys}/{dia} gelöscht.', {sys: r.sys, dia: r.dia}), {action: {label: T('Rückgängig'), onTap: async () => { try { await db.collection('blutdruck').doc(r.id).set(r); emitBp(); } catch (e) { msg(T('Rückgängig fehlgeschlagen.'), 'bad'); } }}});
          } catch (e) { b.disabled = false; msg(T('Löschen fehlgeschlagen.'), 'bad'); }
        });
        act.append(b);
      }
      tr.append(act);
      tb.append(tr);
    }
    t.append(tb); wrap.append(t); return wrap;
  }
  function renderBp() {
    const box = $('bp');
    const rows = state.bp.slice().sort((a, b) => b.t - a.t).slice(0, 15);
    $('fBp').classList.toggle('is-leer', !rows.length);   // Leerzustand: Satz, darunter der eine Knopf „Eintragen“ (D3 K Auflage S-2)
    if (!rows.length) { const p = document.createElement('p'); p.className = 'bl2-empty'; p.textContent = T('Noch keine Blutdruckmessungen.'); box.replaceChildren(p); return; }
    const parts = [];
    { const verlauf = state.bp.slice().sort((a, b) => b.t - a.t).slice(0, 30).filter(r => isNum(r.sys) && isNum(r.dia));
      if (verlauf.length >= 2) { const f = document.createElement('div'); f.innerHTML = trendSvg([{cls: 's1', name: T('Systolisch'), pts: verlauf.map(r => [r.t, r.sys])}, {cls: 's2', name: T('Diastolisch'), pts: verlauf.map(r => [r.t, r.dia])}], {titel: T('Blutdruck in mmHg, letzte {n} Messungen', {n: verlauf.length})}); parts.push(f); } }
    parts.push(bpTable(rows.slice(0, 5)));
    if (rows.length > 5) {
      const more = document.createElement('details'); more.className = 'card sm';
      const sm = document.createElement('summary'); sm.textContent = T('Ältere Messungen ({n})', {n: rows.length - 5});
      more.append(sm, bpTable(rows.slice(5))); parts.push(more);
    }
    box.replaceChildren(...parts);
  }
  function renderStatus() {
    const s = state.status; renderSatz();
    if (!s) { $('last').textContent = T('Letzter Abruf: noch keiner'); return; }
    const typen = s.gh_typen && s.gh_typen.length ? T('{n} Datentypen', {n: s.gh_typen.length}) : T('keine Datentypen');
    const neu = (s.gh_tage || 0) + (s.gh_schlaf || 0) + (s.bp || 0);
    const qu = Array.isArray(s.schlaf_quellen) && s.schlaf_quellen.length ? ' · ' + T('sleep.quellen', {liste: s.schlaf_quellen.map(q => (q.id || q.name) + ' (' + q.n + ')').join(', ')}) : '';
    $('last').textContent = T('Letzter Abruf: {wann}', {wann: fmtWhen(s.t)}) + ' · ' + typen + ' · ' + T('{n} Einträge neu', {n: neu}) + (s.fehler && s.fehler.length ? ' · ' + T('{n} Hinweis(e)', {n: s.fehler.length}) : '') + qu;
  }

  /* Abruf vom Gerät gehört zum Feature health_sync (Premium-Gate; aktuell kostenlos) */
  const gated = fn => () => { if (BL.premium) BL.premium.gate('health_sync', fn); else fn(); };
  $('btnConnect').addEventListener('click', gated(doConnect));
  $('btnPerm').addEventListener('click', gated(doConnect));
  $('btnFetch').addEventListener('click', gated(() => doSync(false)));
  $('btnFull').addEventListener('click', gated(() => doSync(true)));
  $('btnSettings').addEventListener('click', async () => { try { await H.openSettings(); } catch (e) { msg(coreT(H.humanError(e)), 'bad'); } });
  $('btnCsv').addEventListener('click', doCsv);
  $('bpForm').addEventListener('submit', saveBp);
  $('btnBp').addEventListener('click', openBp);
  // Overflow: die weniger häufigen Aktionen im Sheet; Aktionen mit Meldung schließen es, damit die Meldung der Karte sichtbar ist
  // Abruf-Einstellungen (bis 1.8 unter Einstellungen → Gesundheitsdaten): automatischer Abruf und Zeitraum; ohne Schreibzugriff der Health-Schicht bleibt der Block versteckt
  async function renderAbruf() {
    const box = $('hcAbrufBox'); if (!box) return;
    if (!H || typeof H.setSettings !== 'function' || typeof H.getSettings !== 'function') { box.hidden = true; return; }
    box.hidden = false;
    try { const set = await H.getSettings(); $('hcAuto').checked = set.autoSync !== false; $('hcDays').value = String(set.tage); if (!$('hcDays').value) $('hcDays').value = '120'; } catch (e) { /* Standard bleibt */ }
  }
  $('hcAuto').addEventListener('change', async () => {
    try { await H.setSettings({autoSync: $('hcAuto').checked}); msgAt('hcAbrufMsg', T('Gespeichert.'), 'ok'); } catch (e) { msgAt('hcAbrufMsg', T('Nicht gespeichert.'), 'bad'); }
  });
  $('hcDays').addEventListener('change', async () => {
    try { await H.setSettings({tage: Number($('hcDays').value)}); msgAt('hcAbrufMsg', T('Gespeichert. Gilt für den nächsten Abruf.'), 'ok'); } catch (e) { msgAt('hcAbrufMsg', T('Nicht gespeichert.'), 'bad'); }
  });
  $('btnMore').addEventListener('click', () => {
    msgAt('hcAbrufMsg', ''); renderAbruf();
    BL.ui.sheet(BL.nav.root('hc'), {title: T('Weitere Aktionen'), node: $('hcMenu'), bind: (body, h) => {
      body.addEventListener('click', e => { if (e.target.closest && e.target.closest('#btnFull,#btnPerm,#btnSettings')) h.close(); });
    }});
  });
  BL.on('lang', () => { renderGlu(); renderOther(); });
  BL.on('hc:more', () => $('btnMore').click());   // aus der Suche: Blatt „Weitere Aktionen“ (Auto-Abruf, Zeitraum)
  BL.on('hc:bp', openBp);   // vom „+“ in Körper (pz)
  BL.ui.setAction(BL.nav.root('hc'), {icon: 'plus', label: 'Blutdruck eintragen', onTap: openBp});
  { const now = new Date(); $('bpDate').value = ymd(now); $('bpTime').value = hm(now); }
  BL.on('health:state', s => { if (s.running) { setBusy(true); msg(coreT(s.msg), 'warn'); } else if (busy) setBusy(false); });
  BL.on('health', res => { if (res && !res.manuell && !res.datei) showResult(res); refreshConn(); });

  (async () => {
    refreshConn();
    db = await BL.store(PFX);
    if (!db) { msg(T('Die Datenbank ist nicht verfügbar.'), 'bad'); return; }
    db.collection('schlaf').onSnapshot(s => { state.schlaf = s.docs.map(d => d.data()); renderSleep(); });
    db.collection('blutdruck').onSnapshot(s => { state.bp = s.docs.map(d => ({...d.data(), id: d.id})); renderBp(); });
    db.collection('tage').onSnapshot(s => { state.tage = s.docs.map(d => d.data()); renderOther(); });
    db.collection('glukose').onSnapshot(s => { state.glu = s.docs.map(d => d.data()); renderGlu(); });
    db.doc('status/letzter_abruf').onSnapshot(s => { state.status = s.exists ? s.data() : null; renderStatus(); });
  })();
})();
