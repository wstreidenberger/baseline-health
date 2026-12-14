/* Tempo-Messung: synthetischer großer Datenbestand (kein echter Export).
   Basis test/fixtures/export-sample.json; zusätzlich ältere Einheiten (Kopien mit früherem Datum) und ältere Gesundheits-Tage,
   damit die Datenmenge etwa des Nutzers echter Datenbank entspricht (Stand 05.12.2026: rund 3 300 Dokumente, 3 MB). */
import fs from 'node:fs';
const DAY = 86400000;
export function grosseDaten({ extraSessions = 80, extraTage = 240 } = {}) {
  const f = JSON.parse(fs.readFileSync(new URL('../fixtures/export-sample.json', import.meta.url), 'utf8'));
  const c = f.collections;
  const vorlagen = Object.values(c.sessions).filter((s) => !s.fake && s.ex && s.ex.length > 3);
  const erste = Math.min(...vorlagen.map((s) => Date.parse(s.date)));
  for (let i = 1; i <= extraSessions; i++) {
    const v = JSON.parse(JSON.stringify(vorlagen[i % vorlagen.length]));
    const t = erste - i * 2 * DAY;
    const shift = t - Date.parse(v.date);
    v.date = new Date(t).toISOString().slice(0, 10);
    v.t = (v.t || t) + shift;
    v.n = 0;
    v.ex.forEach((e) => e.sets.forEach((s) => { if (s.at) s.at += shift; if (typeof s.kg === 'number') s.kg = Math.round(s.kg * (0.8 + 0.2 * (1 - i / extraSessions)) * 2) / 2; }));
    v.id = v.date + '-' + v.t;
    c.sessions[v.id] = v;
  }
  /* Nummern neu vergeben wie in der App (nach Datum) */
  Object.values(c.sessions).filter((s) => !s.fake).sort((a, b) => a.date.localeCompare(b.date)).forEach((s, i) => { s.n = i + 1; });
  const tage = Object.values(c.hc_tage);
  const erstT = tage.map((x) => x.datum).sort()[0];
  const proTag = {}; tage.forEach((x) => { (proTag[x.datum] = proTag[x.datum] || []).push(x); });
  const tagListe = Object.keys(proTag).sort();
  for (let i = 1; i <= extraTage; i++) {
    const d = new Date(Date.parse(erstT) - i * DAY).toISOString().slice(0, 10);
    for (const x of proTag[tagListe[i % tagListe.length]]) { const y = JSON.parse(JSON.stringify(x)); y.datum = d; y.id = y.typ + '__' + d; c.hc_tage[y.id] = y; }
  }
  return f;
}

/** Alle Datumsangaben (JJJJ-MM-TT und Millisekunden-Zeitstempel) um volle Tage verschieben, damit „heute“ der echte heutige Tag ist (keine Uhr-Attrappe nötig) */
export function verschiebe(f, vonISO, bisISO = new Date().toISOString().slice(0, 10)) {
  const tage = Math.round((Date.parse(bisISO) - Date.parse(vonISO)) / DAY);
  const ms = tage * DAY;
  const d = (x) => new Date(Date.parse(x + 'T12:00:00Z') + ms).toISOString().slice(0, 10);
  const txt = JSON.stringify(f).replace(/\b(20\d\d-[01]\d-[0-3]\d)\b/g, (m) => d(m)).replace(/\b(1[78]\d{11})\b/g, (m) => String(Number(m) + ms));
  return JSON.parse(txt);
}
