/* Design 2.0, Stufe D3 Paket S (docs/PLAN-2.0-DESIGN-D3.md, „Bauplan Paket S“): reine Regeln von BL.supps (Stand, nächstes Paket, Sätze der vier Reiter, Uhrzeiten wie Heute),
   Schlüssel sp2.* in allen zehn Sprachen, medizinische Texte (inj.*, intake.adh.*, auto.*) unverändert gegen den Stand 2.3.0. Ohne Browser. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
function env(files) {
  const ctx = { console, JSON, Date, Math, Promise, setTimeout, clearTimeout, document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], documentElement: { getAttribute: () => null, setAttribute() {} } }, localStorage: { getItem: () => null, setItem() {}, removeItem() {} } };
  ctx.window = ctx; vm.createContext(ctx);
  vm.runInContext(files.map(read).join('\n'), ctx, { filename: 'supps2-vm.js' });
  return ctx;
}
const plain = (x) => JSON.parse(JSON.stringify(x));
const BL = env(['src/core/00-head.js', 'src/core/61-dial-math.js', 'src/core/67-heute.js', 'src/core/69-supps.js']).BL;
const S = BL.supps, HZ = BL.heute;
const LANGS = ['de', 'en', 'es', 'fr', 'it', 'nl', 'pl', 'pt-BR', 'ru', 'tr'];
const part = (ns, l) => JSON.parse(read(`src/i18n/parts/${ns}.${l}.json`));
/* kleiner Text-Setzer: Platzhalter {name} und {n, plural, one {…} other {…}} (nur die Kategorien one und other; # = Zahl) */
function fmt(t, p) {
  p = p || {};
  const pl = (n, body) => { const m = /one \{([^}]*)\}(?: few \{[^}]*\})?(?: many \{[^}]*\})? other \{([^}]*)\}/.exec(body); return (n === 1 ? m[1] : m[2]).replace(/#/g, String(n)); };
  return t.replace(/\{(\w+), plural, ((?:[a-z]+ \{[^}]*\} ?)+)\}/g, (_, k, body) => pl(p[k], body)).replace(/\{(\w+)\}/g, (_, k) => (p[k] == null ? '{' + k + '}' : String(p[k])));
}
const de = part('sp2', 'de'), en = part('sp2', 'en');
const txt = (dict, s) => fmt(dict[s.key], s.p);
const P = (zeit, gesamt, genommen, extra) => Object.assign({ zeit, label: zeit, gesamt, genommen, angenommen: false }, extra || {});

test.describe('Stand der Pakete', () => {
  test('genommen, angenommen, offen: Zahlen und nächstes Paket', () => {
    const st = S.stand([P('Morgens', 2, 2), P('Mittags', 1, 0), P('Sleep', 2, 2, { angenommen: true }), P('Pre-Workout', 1, 0)]);
    expect(plain({ ...st, naechstes: st.naechstes && st.naechstes.zeit })).toEqual({ gesamt: 4, genommen: 1, angenommen: 1, offen: 2, naechstes: 'Mittags' });
  });
  test('ein angenommenes Paket ist nie „genommen“', () => {
    const st = S.stand([P('Sleep', 3, 3, { angenommen: true })]);
    expect(st.genommen).toBe(0); expect(st.angenommen).toBe(1); expect(st.offen).toBe(0); expect(st.naechstes).toBeNull();
  });
  test('Pakete ohne Einträge zählen nicht', () => {
    expect(S.stand([P('Morgens', 0, 0)]).gesamt).toBe(0);
    expect(S.stand([]).gesamt).toBe(0); expect(S.stand(null).gesamt).toBe(0);
  });
  test('nächstes Paket: früheste übliche Zeit, nicht die Listenfolge', () => {
    const Z = HZ.zeiten(null, NaN);   // Morgens 09:00, Mittags 13:00, Training 17:00, Sleep 19:30
    const l = [P('Sleep', 1, 0), P('Mittags', 1, 0), P('Morgens', 1, 0)];
    expect(S.naechstes(l, Z).zeit).toBe('Morgens');
    expect(S.naechstes([P('Sleep', 1, 0), P('Mittags', 1, 0)], Z).zeit).toBe('Mittags');
  });
  test('gleiche Zeit: die Reihenfolge der Liste entscheidet', () => {
    const Z = HZ.zeiten(null, NaN);   // „Frühstück“ und „Morgens“ liegen beide auf Morgens
    expect(S.naechstes([P('Frühstück', 1, 0), P('Morgens', 1, 0)], Z).zeit).toBe('Frühstück');
    expect(S.naechstes([P('Morgens', 1, 0), P('Frühstück', 1, 0)], Z).zeit).toBe('Morgens');
  });
  test('erledigte Pakete sind nie das nächste', () => {
    const Z = HZ.zeiten(null, NaN);
    expect(S.naechstes([P('Morgens', 1, 1), P('Mittags', 1, 0)], Z).zeit).toBe('Mittags');
    expect(S.naechstes([P('Morgens', 1, 1)], Z)).toBeNull();
  });
});

test.describe('Antwort-Satz Heute (fünf Regeln in fester Reihenfolge)', () => {
  const Z = HZ.zeiten(null, NaN);
  test('1 kein aktiver Eintrag: „Noch keine Einträge.“, Knopf Eintrag anlegen, keine Unterzeile', () => {
    const r = S.satzHeute({ aktive: 0, pakete: [], Z });
    expect(plain(r)).toEqual({ art: 'keine', key: 'sp2.he.keine', p: {}, unter: null, aktion: 'anlegen', naechstes: null });
    expect(txt(de, r)).toBe('Noch keine Einträge.'); expect(txt(en, r)).toBe('No entries yet.');
  });
  test('2 aktive Einträge, aber kein Paket: „Heute kein Paket fällig.“, Unterzeile nennt den Reiter, keine Hauptaktion', () => {
    const r = S.satzHeute({ aktive: 5, pakete: [], Z });
    expect(r.art).toBe('keinpaket'); expect(r.aktion).toBeNull();
    expect(txt(de, r)).toBe('Heute kein Paket fällig.'); expect(fmt(de[r.unter.key], r.unter.p)).toBe('Deine 5 aktiven Einträge stehen unter „Aktuell“.');
    expect(fmt(de[S.satzHeute({ aktive: 1, pakete: [], Z }).unter.key], { n: 1 })).toBe('Dein aktiver Eintrag steht unter „Aktuell“.');
  });
  test('3 offene Pakete: Zahl, Einzahl, Unterzeile mit dem nächsten Paket, Hauptaktion nehmen', () => {
    const l = [P('Morgens', 3, 1, { label: 'Morgens' }), P('Mittags', 1, 0, { label: 'Mittags' }), P('Sleep', 2, 2)];
    const r = S.satzHeute({ aktive: 6, pakete: l, Z });
    expect(r.art).toBe('offen'); expect(r.aktion).toBe('nehmen'); expect(r.naechstes.zeit).toBe('Morgens');
    expect(txt(de, r)).toBe('Noch 2 Pakete offen.'); expect(fmt(de[r.unter.key], r.unter.p)).toBe('Als Nächstes: Morgens, 2 Einträge.');
    expect(txt(en, r)).toBe('2 packages still open.'); expect(fmt(en[r.unter.key], r.unter.p)).toBe('Next up: Morgens, 2 entries.');
    const eins = S.satzHeute({ aktive: 1, pakete: [P('Mittags', 1, 0, { label: 'Mittags' })], Z });
    expect(txt(de, eins)).toBe('Noch 1 Paket offen.'); expect(fmt(de[eins.unter.key], eins.unter.p)).toBe('Als Nächstes: Mittags, 1 Eintrag.');
    expect(txt(en, eins)).toBe('1 package still open.');
  });
  test('4 nichts offen, ein Paket nur angenommen: „Heute nichts mehr offen.“, nie „genommen“, Anhang ist der bestehende Text', () => {
    const r = S.satzHeute({ aktive: 4, pakete: [P('Morgens', 2, 2), P('Sleep', 2, 2, { angenommen: true })], Z });
    expect(r.art).toBe('nichts'); expect(r.aktion).toBeNull();
    expect(txt(de, r)).toBe('Heute nichts mehr offen.'); expect(fmt(de[r.unter.key], r.unter.p)).toBe('1 Paket angenommen');
    expect(r.unter.anhang).toBe('auto.sp.angenommen');
    expect(fmt(part('auto', 'de')[r.unter.anhang], {})).toBe('wird morgen automatisch eingetragen');
    expect(txt(de, r)).not.toMatch(/genommen/);
    expect(txt(en, r)).toBe('Nothing open today.');
  });
  test('5 alle Pakete genommen: „Alles genommen.“, Unterzeile Zahl der Pakete', () => {
    const r = S.satzHeute({ aktive: 4, pakete: [P('Morgens', 2, 2), P('Sleep', 2, 2)], Z });
    expect(r.art).toBe('alles'); expect(r.aktion).toBeNull();
    expect(txt(de, r)).toBe('Alles genommen.'); expect(fmt(de[r.unter.key], r.unter.p)).toBe('2 Pakete heute.');
    expect(txt(en, r)).toBe('All taken.'); expect(fmt(en[r.unter.key], r.unter.p)).toBe('2 packages today.');
    expect(fmt(de[S.satzHeute({ aktive: 1, pakete: [P('Morgens', 1, 1)], Z }).unter.key], { m: 1 })).toBe('1 Paket heute.');
  });
  test('Reihenfolge: offen gewinnt vor angenommen und vor „alles“; kein Satz hat mehr als sechs Wörter (de und en, Zahlen 1 und 12)', () => {
    expect(S.satzHeute({ aktive: 3, pakete: [P('Morgens', 1, 0), P('Sleep', 1, 1, { angenommen: true })], Z }).art).toBe('offen');
    for (const [dict, l] of [[de, 'de'], [en, 'en']]) {
      for (const n of [1, 12]) {
        const f = [S.satzHeute({ aktive: 0, pakete: [], Z }), S.satzHeute({ aktive: n, pakete: [], Z }), S.satzAktuell({ aktive: n, eintraege: n, kaeufe: 2 }), S.satzAktuell({ aktive: 0, eintraege: 0, kaeufe: 0 }), S.satzVerwalten({ eintraege: n, filter: 'x', treffer: n }), S.satzVerwalten({ eintraege: 0 }), S.satzInj({ letzte: null }), S.satzInj({ letzte: { praeparat: 'A', stunden: 100 } })];
        for (let i = 1; i <= n && i <= 12; i += 11) f.push(S.satzHeute({ aktive: 5, pakete: Array.from({ length: i }, (_, k) => P('Z' + k, 1, 0)), Z }));
        f.push(S.satzHeute({ aktive: 2, pakete: [P('M', 1, 1)], Z }), S.satzHeute({ aktive: 2, pakete: [P('M', 1, 1, { angenommen: true })], Z }));
        for (const s of f) {
          const t = s.ago ? fmt(dict[s.key], { ago: 'vor 3 Tagen' }) : txt(dict, s);
          expect(S.woerter(t), l + ': ' + t).toBeLessThanOrEqual(S.WOERTER_MAX);
          expect(t).not.toMatch(/\b(undefined|null|NaN)\b|\{/);
        }
      }
    }
  });
});

test.describe('Sätze Aktuell, Verwalten, Injektionen', () => {
  test('Aktuell: Einträge aktiv, Einzahl, leer mit Knopf, Unterzeile', () => {
    const r = S.satzAktuell({ aktive: 12, eintraege: 15, kaeufe: 7 });
    expect(txt(de, r)).toBe('12 Einträge aktiv.'); expect(fmt(de[r.unter.key], r.unter.p)).toBe('15 Einträge · 7 erfasste Käufe'); expect(r.aktion).toBeNull();
    expect(txt(de, S.satzAktuell({ aktive: 1, eintraege: 1, kaeufe: 1 }))).toBe('1 Eintrag aktiv.');
    expect(fmt(de['sp2.ak.unter'], { x: 1, y: 1 })).toBe('1 Eintrag · 1 erfasster Kauf');
    const leer = S.satzAktuell({ aktive: 0, eintraege: 0, kaeufe: 0 });
    expect(txt(de, leer)).toBe('Noch kein aktiver Eintrag.'); expect(leer.aktion).toBe('anlegen'); expect(leer.unter).toBeNull();
    expect(txt(en, S.satzAktuell({ aktive: 2, eintraege: 2, kaeufe: 0 }))).toBe('2 entries active.');
  });
  test('Verwalten: Anzahl, Filter und Treffer, leer, Hauptaktion immer Eintrag anlegen', () => {
    const r = S.satzVerwalten({ eintraege: 15, filter: 'Nur aktiv', treffer: 12 });
    expect(txt(de, r)).toBe('15 Einträge.'); expect(fmt(de[r.unter.key], r.unter.p)).toBe('Nur aktiv · 12 Treffer'); expect(r.aktion).toBe('anlegen');
    expect(txt(de, S.satzVerwalten({ eintraege: 1, filter: 'Alle', treffer: 1 }))).toBe('1 Eintrag.');
    const leer = S.satzVerwalten({ eintraege: 0, filter: 'Alle', treffer: 0 });
    expect(txt(de, leer)).toBe('Noch kein Eintrag.'); expect(leer.unter).toBeNull();
    expect(fmt(en[r.unter.key], r.unter.p)).toBe('Nur aktiv · 12 matches');
  });
  test('Injektionen: „Zuletzt vor …“ aus den bestehenden Texten inj.ago.*, Unterzeile Präparat, Dosis, Datum, Stelle', () => {
    const l = { praeparat: 'Test-Mittel', dosis: '250 mg', wann: '01.11., 09:00', stelle: 'Bauch links', stunden: 3 * 24 + 2 };
    const r = S.satzInj({ letzte: l });
    expect(r.art).toBe('zuletzt'); expect(r.ago).toEqual({ key: 'inj.ago.d', p: { n: 3 } }); expect(r.aktion).toBe('protokollieren');
    const inj = part('inj', 'de');
    expect(fmt(de[r.key], { ago: fmt(inj[r.ago.key], r.ago.p) })).toBe('Zuletzt vor 3 Tagen.');
    expect(fmt(en[r.key], { ago: fmt(part('inj', 'en')[r.ago.key], r.ago.p) })).toBe('Last injection 3 days ago.');
    expect(r.unter.raw).toBe('Test-Mittel · 250 mg · 01.11., 09:00 · Bauch links');
    expect(S.satzInj({ letzte: { ...l, stunden: 5 } }).ago).toEqual({ key: 'inj.ago.h', p: { n: 5 } });
    expect(S.satzInj({ letzte: { ...l, stunden: 0.2 } }).ago.p.n).toBe(1);
    const leer = S.satzInj({ letzte: null });
    expect(txt(de, leer)).toBe('Noch keine Injektion erfasst.'); expect(leer.unter).toEqual({ key: 'inj.hero.leer' }); expect(leer.aktion).toBe('protokollieren');
    expect(txt(en, leer)).toBe('No injection recorded yet.');
  });
});

test.describe('Uhr: gleiche Zeiten wie Heute', () => {
  const cfg = { tagesuhr: { zeiten: { morgens: '07:30', mittags: '12:15', training: '18:00' } } };
  const starts = [23 * 60, 23 * 60 + 30, 0 * 60 + 15];
  test('uhrZeiten ist BL.heute.zeiten mit dem Median der Bettzeiten', () => {
    expect(plain(S.uhrZeiten(cfg, starts))).toEqual(plain(HZ.zeiten(cfg, HZ.bettMedian(starts))));
    expect(plain(S.uhrZeiten(null, []))).toEqual(plain(HZ.zeiten(null, NaN)));
  });
  test('eine Marke liegt auf der Minute, die Heute dem Paket gibt (Einstellung und Bettzeit wirken)', () => {
    const Z = S.uhrZeiten(cfg, starts);
    const l = [P('Morgens', 1, 0), P('Mittags', 1, 1), P('Sleep', 1, 0), P('Post Workout', 1, 0)];
    const m = S.marken(l, Z, 220);
    expect(m.reduce((a, x) => a + x.n, 0)).toBe(4);
    for (const p of l) {
      const mk = m.find((x) => x.pakete.includes(p));
      expect(mk).toBeTruthy();
      if (mk.n === 1) expect(mk.zeit).toBe(HZ.paketZeit(p.zeit, Z));
      else expect(Math.abs(mk.zeit - HZ.paketZeit(p.zeit, Z))).toBeLessThan(60);
    }
    expect(m.find((x) => x.pakete.includes(l[0])).zeit).toBe(7 * 60 + 30);
    expect(m.find((x) => x.pakete.includes(l[1])).zustand).toBe('erledigt');
  });
  test('nahe Marken bündeln wie auf Heute: Zähler und gemeinsamer Zustand', () => {
    const Z = HZ.zeiten(null, NaN);
    const m = S.marken([P('Morgens', 1, 1), P('Frühstück', 1, 0)], Z, 220);   // beide auf 09:00
    expect(m.length).toBe(1); expect(m[0].n).toBe(2); expect(m[0].zustand).toBe('offen');
    expect(S.marken([], Z, 220)).toEqual([]);
  });
});

test.describe('Texte: zehn Sprachen, medizinische Texte unverändert', () => {
  const keys = Object.keys(de);
  test('sp2.*: alle Schlüssel in allen zehn Sprachen, gleiche Platzhalter, kein „undefined“ oder „null“', () => {
    const ph = (t) => [...new Set((t.match(/\{(\w+)(?:,|\})/g) || []).map((x) => x.replace(/[{,}]/g, '')))].sort().join(',');
    for (const l of LANGS) {
      const d = part('sp2', l);
      expect(Object.keys(d).sort(), l).toEqual(keys.slice().sort());
      for (const k of keys) {
        expect(d[k].trim(), l + ' ' + k).not.toBe('');
        expect(d[k], l + ' ' + k).not.toMatch(/\b(undefined|null)\b/);
        expect(ph(d[k]), l + ' ' + k).toBe(ph(de[k]));
      }
    }
  });
  test('inj.*, intake.adh.*, auto.*, „(Rx)“ wörtlich wie im Stand 2.3.0 (56b3be8), alle zehn Sprachen', () => {
    let ok = true;
    try { execSync('git cat-file -e 56b3be8', { cwd: ROOT, stdio: 'ignore' }); } catch (e) { ok = false; }
    test.skip(!ok, 'Stand 56b3be8 nicht im Repository (flacher Klon)');
    const old = (ns, l) => JSON.parse(execSync(`git show 56b3be8:src/i18n/parts/${ns}.${l}.json`, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 24 }));
    /* 2.29.0 (Protokolle, Auftrag Nutzer 22.11.2026): Verb „protokollieren“ heißt „eintragen“; kein medizinischer Inhalt */
    const AUSNAHMEN = { 'de inj.plus': 'Injektion eintragen', 'de inj.form.title': 'Injektion eintragen' };
    let n = 0;
    for (const l of LANGS) {
      for (const [ns, pre] of [['inj', 'inj.'], ['intake', 'intake.adh.'], ['auto', 'auto.']]) {
        const o = old(ns, l), c = part(ns, l);
        for (const k of Object.keys(o).filter((x) => x.startsWith(pre))) { if (AUSNAHMEN[l + ' ' + k]) { expect(c[k], l + ' ' + k).toBe(AUSNAHMEN[l + ' ' + k]); n++; continue; } expect(c[k], l + ' ' + k).toBe(o[k]); n++; }
      }
    }
    expect(n).toBeGreaterThan(300);
    /* der Zusatz „(Rx)“ steht im Quelltext des Moduls an denselben Stellen wie vorher */
    const cnt = (s) => (s.match(/" \(Rx\)"/g) || []).length;
    expect(cnt(read('src/modules/sp/script.js'))).toBe(cnt(execSync('git show 56b3be8:src/modules/sp/script.js', { cwd: ROOT, encoding: 'utf8' })));
  });
});
