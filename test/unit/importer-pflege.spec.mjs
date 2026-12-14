/* Pflege-Etikett (Import-Art pf_produkte, Plan 1.8 P4): Normalisierung imPf, Dubletten, Commit, Hilfen.
   Läuft ohne Browser: 08-util-day.js, 82-care.js und 34-importer.js in einem vm-Kontext mit BL-Stub und Speicher im Arbeitsspeicher.
   Nur synthetische Eingaben. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { mergeI18n } from '../../build/i18n-merge.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const plain = (x) => JSON.parse(JSON.stringify(x));
const I18N = mergeI18n(ROOT);

const FIXED = Date.parse('2026-11-08T10:00:00');
class FixedDate extends Date {
  constructor(...a) { if (a.length === 0) super(FIXED); else super(...a); }
  static now() { return FIXED; }
}

function makeStore(init) {
  const db = JSON.parse(JSON.stringify(init || {}));
  const snap = (c, id) => ({ id, exists: !!(db[c] && db[c][id] !== undefined), data: () => JSON.parse(JSON.stringify(db[c][id])) });
  const all = (c) => ({ docs: Object.keys(db[c] || {}).map((id) => snap(c, id)) });
  const parts = (p) => { const i = p.indexOf('/'); return [p.slice(0, i), p.slice(i + 1)]; };
  return {
    db,
    collection: (c) => ({ get: async () => all(c) }),
    doc: (p) => {
      const [c, id] = parts(p);
      return {
        get: async () => snap(c, id),
        set: async (v) => { (db[c] = db[c] || {})[id] = JSON.parse(JSON.stringify(v)); },
        update: async (v) => { Object.assign(db[c][id], JSON.parse(JSON.stringify(v))); },
        delete: async () => { if (db[c]) delete db[c][id]; }
      };
    }
  };
}

function load(opts = {}) {
  const store = makeStore(opts.db);
  const events = [], toasts = [], navs = [], L = {};
  const BL = {
    emit: (...a) => { events.push(a); (L[a[0]] || []).forEach((fn) => fn(...a.slice(1))); },
    on: (ev, fn) => { (L[ev] = L[ev] || []).push(fn); return () => {}; }, store: async () => store, data: {},
    t: (key, params) => { const m = I18N.maps.de; let s = m[key]; if (s === undefined) return key; if (params) { s = s.replace(/\{(\w+), plural, one \{([^}]*)\} other \{([^}]*)\}\}/g, (x, k, one, other) => (params[k] === 1 ? one : other).replace('#', params[k])); Object.keys(params).forEach((k) => { s = s.split('{' + k + '}').join(String(params[k])); }); } return s; },
    ui: { esc: (s) => String(s), toast: (t, o) => toasts.push([t, o]) },
    nav: { go: (...a) => navs.push(a) }, i18n: { date: (s) => s },
    premium: opts.premium, handoff: opts.handoff, ai: opts.ai
  };
  const gdFold = (s) => String(s == null ? '' : s).toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/[̀-ͯ]/g, '');
  const ctx = vm.createContext({
    BL, console, Math, Date: FixedDate, JSON, Object, Array, isFinite, String, Number, Promise, Set, Error, RegExp, setTimeout, clearTimeout, setInterval, clearInterval,
    sessionStorage: { getItem: () => null },
    clone: (o) => JSON.parse(JSON.stringify(o)), isObj: (x) => !!x && typeof x === 'object' && !Array.isArray(x), pad2: (n) => (n < 10 ? '0' : '') + n,
    gdFold, gdRand: (n) => 'abcdefghij'.slice(0, n),
    rows: (snap) => (snap && snap.docs ? snap.docs : []).filter((d) => d.exists !== false).map((d) => Object.assign({ id: d.id }, d.data())),
    need: async () => store
  });
  for (const f of ['08-util-day.js', '82-care.js', '34-importer.js']) vm.runInContext(read('src/core/' + f), ctx, { filename: f });
  return { BL, I: BL.importer, store, events, toasts, navs, fire: (ev, ...a) => (L[ev] || []).forEach((fn) => fn(...a)) };
}

const ROW = { name: 'Testcreme Tagespflege', marke: 'Beispielmarke', typ: 'creme', stellen: ['gesicht'], inci: ['Aqua', 'Glycerin', 'Cetearyl Alcohol', 'Parfum'] };
const rowsOf = async (I, list) => (await I.validate('pf_produkte', list)).rows;

test.describe('Pflege-Etikett: Normalisierung', () => {
  test('Art ist registriert, Spalten, Prompt, Hilfe', () => {
    const { I } = load();
    expect(I.kinds).toContain('pf_produkte');
    expect(I.labels.pf_produkte).toBeTruthy();
    expect(I.columns('pf_produkte').map((c) => c.k)).toEqual(['name', 'marke', 'typText', 'stellenText', 'inciN']);
    expect(I.columns('pf_produkte').map((c) => c.l)).toEqual(['Name', 'Marke', 'Typ', 'Körperstelle', 'Inhaltsstoffe']);
    const p = I.prompt('pf_produkte');
    expect(p).toContain("kind 'pf_produkte'");
    expect(p).toContain('Reihenfolge');
    expect(p).toMatch(/keine Bewertung/i);
    expect(I.help()).toContain('pf_produkte:');
  });

  test('Listen und Auswahlwerte stimmen mit BL.care überein', () => {
    const { BL, I } = load();
    const p = I.prompt('pf_produkte');
    for (const t of BL.care.TYPEN) expect(p, t).toContain(t);
    for (const s of BL.care.STELLEN) expect(p, s).toContain(s);
  });

  test('gültige Zeile: neu, Slug-ID, Anzeige-Felder', async () => {
    const { I } = load();
    const v = await I.validate('pf_produkte', [ROW]);
    expect(v.ok).toBe(true);
    const r = v.rows[0];
    expect(r._status).toBe('neu');
    expect(r.id).toBe('testcreme_tagespflege');
    expect(r.typ).toBe('creme'); expect(plain(r.stellen)).toEqual(['gesicht']);
    expect(r.inciN).toBe(4); expect(r.typText).toBe('Creme'); expect(r.stellenText).toBe('Gesicht');
    expect(v.zaehler.neu).toBe(1);
    expect(v.warnungen.join(' ')).toContain('Keine Bewertung durch die App');
  });

  test('Name fehlt -> Fehler', async () => {
    const { I } = load();
    const v = await I.validate('pf_produkte', [{ marke: 'X', inci: ['Aqua'] }, { name: '   ' }]);
    expect(v.rows.map((r) => r._status)).toEqual(['fehler', 'fehler']);
    expect(v.rows[0]._fehler).toBe('Name fehlt');
    expect(v.ok).toBe(false);
  });

  test('Typ unbekannt -> sonstiges (mit Hinweis); Schreibweisen mit Umlaut und Großbuchstaben', async () => {
    const { I } = load();
    const [a, b, c] = await rowsOf(I, [{ ...ROW, name: 'A', typ: 'Zahnbürste' }, { ...ROW, name: 'B', typ: 'Spülung' }, { ...ROW, name: 'C', typ: '' }]);
    expect(a.typ).toBe('sonstiges'); expect(a._warn.join(' ')).toContain('Zahnbürste');
    expect(b.typ).toBe('spuelung');
    expect(c.typ).toBe('sonstiges'); expect(c._warn.join(' ')).not.toContain('unbekannt');
  });

  test('Stellen leer oder unbekannt -> sonstiges, keine Ableitung aus dem Typ', async () => {
    const { I } = load();
    const [leer, fehlt, unbek, teil, text, doppelt] = await rowsOf(I, [
      { ...ROW, name: 'A', typ: 'shampoo', stellen: [] },
      { ...ROW, name: 'B', typ: 'zahnpasta', stellen: undefined },
      { ...ROW, name: 'C', stellen: ['fuesse'] },
      { ...ROW, name: 'D', stellen: ['Körper', 'nase', 'gesicht'] },
      { ...ROW, name: 'E', stellen: 'Haare; Gesicht' },
      { ...ROW, name: 'F', stellen: ['haare', 'haare'] }
    ]);
    expect(plain(leer.stellen)).toEqual(['sonstiges']);
    expect(plain(fehlt.stellen)).toEqual(['sonstiges']);
    expect(plain(unbek.stellen)).toEqual(['sonstiges']); expect(unbek._warn.join(' ')).toContain('fuesse');
    expect(plain(teil.stellen)).toEqual(['gesicht', 'koerper']); expect(teil._warn.join(' ')).toContain('nase');
    expect(plain(text.stellen)).toEqual(['gesicht', 'haare']);
    expect(plain(doppelt.stellen)).toEqual(['haare']);
  });

  test('INCI aus Liste, Text mit Kommas, Semikolons, Zeilen; Kopfzeile und Schlusspunkt weg', async () => {
    const { I } = load();
    const [liste, kommas, zeilen, kopf, leer] = await rowsOf(I, [
      { ...ROW, name: 'A', inci: [' Aqua ', '', 'Glycerin'] },
      { ...ROW, name: 'B', inci: 'Aqua, Glycerin, Parfum' },
      { ...ROW, name: 'C', inci: 'Aqua\nGlycerin;\r\nParfum' },
      { ...ROW, name: 'D', inci: 'Ingredients: Aqua, Glycerin, Parfum.' },
      { ...ROW, name: 'E', inci: [] }
    ]);
    expect(plain(liste.inci)).toEqual(['Aqua', 'Glycerin']);
    expect(plain(kommas.inci)).toEqual(['Aqua', 'Glycerin', 'Parfum']);
    expect(plain(zeilen.inci)).toEqual(['Aqua', 'Glycerin', 'Parfum']);
    expect(plain(kopf.inci)).toEqual(['Aqua', 'Glycerin', 'Parfum']);
    expect(leer.inciN).toBe(0); expect(leer._warn.join(' ')).toContain('Keine Inhaltsstoffe');
    expect(leer._status).toBe('neu');
  });

  test('INCI-Grenzen: 151 Einträge -> 150, Eintrag über 80 Zeichen gekürzt; Reihenfolge bleibt', async () => {
    const { I } = load();
    const viele = Array.from({ length: 151 }, (_, i) => 'Stoff' + (i + 1));
    const [a, b] = await rowsOf(I, [{ ...ROW, name: 'A', inci: viele }, { ...ROW, name: 'B', inci: ['x'.repeat(90), 'Aqua'] }]);
    expect(a.inci.length).toBe(150); expect(a.inci[0]).toBe('Stoff1'); expect(a.inci[149]).toBe('Stoff150');
    expect(a._warn.join(' ')).toContain('151');
    expect(b.inci[0].length).toBe(80); expect(b._warn.join(' ')).toContain('80');
  });

  test('Name, Marke und Stoffe sind Daten: Markup bleibt Text, Länge begrenzt', async () => {
    const { I } = load();
    const [r] = await rowsOf(I, [{ name: '<b>Creme</b> ' + 'a'.repeat(200), marke: 'M'.repeat(100), inci: ['<script>x</script>'] }]);
    expect(r.name.length).toBe(120); expect(r.marke.length).toBe(60);
    expect(r.id).toMatch(/^[a-z0-9_]{1,52}$/);
    expect(r.inci[0]).toBe('<script>x</script>');
  });

  test('gleicher Name zweimal in einer Liste: zweite ID mit Suffix', async () => {
    const { I } = load();
    const v = await rowsOf(I, [{ ...ROW }, { ...ROW }]);
    expect(v.map((r) => r.id)).toEqual(['testcreme_tagespflege', 'testcreme_tagespflege_2']);
  });

  test('Dublette nach Name (Marke gleich oder leer) mit Diff; andere Marke ist keine Dublette', async () => {
    const db = { pf_produkte: { creme_ab12: { name: 'Testcreme Tagespflege', marke: '', typ: 'sonstiges', stellen: ['sonstiges'], inci: ['Aqua'], inci_quelle: 'manuell', status: 'pausiert', rx: false } } };
    const { I } = load({ db });
    const [d, anders] = await rowsOf(I, [{ ...ROW }, { ...ROW, marke: 'Andere' }].map((x, i) => (i === 1 ? { ...x, name: 'Testcreme Tagespflege' } : x)));
    expect(d._status).toBe('dublette'); expect(d.id).toBe('creme_ab12');
    expect(d._vorhanden.status).toBe('pausiert');
    const diff = d._diff.join(' | ');
    expect(diff).toContain('Inhaltsstoffe: 1 → 4'); expect(diff).toContain('Marke: Beispielmarke'); expect(diff).toContain('Typ: Creme'); expect(diff).toContain('Gesicht');
    // Existierende Marke leer: die zweite Zeile (andere Marke) ist wegen leerer Alt-Marke ebenfalls Dublette
    expect(anders._status).toBe('dublette');
    const db2 = { pf_produkte: { x: { name: 'Testcreme Tagespflege', marke: 'Eigene', typ: 'creme', stellen: ['gesicht'], inci: [] } } };
    const w = await load({ db: db2 }).I.validate('pf_produkte', [{ ...ROW, marke: 'Fremde' }]);
    expect(w.rows[0]._status).toBe('neu'); expect(w.rows[0].id).toBe('testcreme_tagespflege');
  });

  test('Dublette ohne Unterschied: „Aktualisieren“ meldet „Keine Unterschiede“', async () => {
    const db = { pf_produkte: { a: { name: ROW.name, marke: ROW.marke, typ: 'creme', stellen: ['gesicht'], inci: ROW.inci } } };
    const { I } = load({ db });
    const [r] = await rowsOf(I, [{ ...ROW, _modus: 'ueberschreiben' }]);
    expect(r._status).toBe('dublette'); expect(r._fehler).toBe('Keine Unterschiede');
  });

  test('editRaw schreibt Felder zurück, setMode setzt _modus', () => {
    const { I } = load();
    const raw = I.editRaw('pf_produkte', { ...ROW }, null, 'name', 'Neu');
    expect(raw.name).toBe('Neu'); expect(raw.marke).toBe('Beispielmarke');
    expect(I.setMode(raw, 'ueberschreiben')._modus).toBe('ueberschreiben');
  });
});

test.describe('Pflege-Etikett: Schreiben', () => {
  test('applyInput schreibt pf_produkte mit quelle import, inci_quelle foto_ki, aktiv; kein Foto, kein Rx; Import-Eintrag und Ereignis', async () => {
    const { I, store, events } = load();
    const res = await I.applyInput({ kind: 'pf_produkte', quelle: 'Etikett', rows: [ROW] });
    expect(res.ok).toBe(true); expect(res.geschrieben).toBe(1); expect(res.ids).toEqual(['testcreme_tagespflege']);
    const d = store.db.pf_produkte.testcreme_tagespflege;
    expect(d.name).toBe(ROW.name); expect(d.marke).toBe('Beispielmarke'); expect(d.typ).toBe('creme');
    expect(d.stellen).toEqual(['gesicht']); expect(d.inci).toEqual(ROW.inci);
    expect(d.quelle).toBe('import'); expect(d.inci_quelle).toBe('foto_ki'); expect(d.status).toBe('aktiv');
    expect(d.rx).toBe(false); expect(d.hat_bild).toBe(false); expect(d.thumb).toBe(null);
    expect(d).not.toHaveProperty('sp_item');
    expect(store.db.pf_img).toBeUndefined();
    expect(Object.keys(store.db.importe || {}).length).toBe(1);
    expect(events.some((e) => e[0] === 'import' && e[1].kind === 'pf_produkte' && e[1].n === 1)).toBe(true);
  });

  test('ohne Inhaltsstoffe: inci_quelle leer; Stellen leer -> sonstiges wird geschrieben', async () => {
    const { I, store } = load();
    await I.applyInput({ kind: 'pf_produkte', rows: [{ name: 'Nur Name', stellen: [] }] });
    const d = store.db.pf_produkte.nur_name;
    expect(d.inci).toEqual([]); expect(d.inci_quelle).toBe('leer'); expect(d.stellen).toEqual(['sonstiges']); expect(d.typ).toBe('sonstiges');
  });

  test('Dublette wird ohne „Aktualisieren“ nicht geschrieben', async () => {
    const db = { pf_produkte: { a: { name: ROW.name, marke: '', typ: 'creme', stellen: ['gesicht'], inci: ['Aqua'], inci_quelle: 'manuell', status: 'aktiv', rx: false, notiz: 'meine Notiz', t: 1, erstellt: '2026-01-01T00:00:00.000Z' } } };
    const { I, store } = load({ db });
    const res = await I.applyInput({ kind: 'pf_produkte', rows: [ROW] });
    expect(res.ok).toBe(false);
    expect(store.db.pf_produkte.a.inci).toEqual(['Aqua']);
  });

  test('Aktualisieren: INCI ersetzt, Marke/Typ/Stellen ergänzt, Rest (Status, Rx, Notiz, Foto) bleibt', async () => {
    const db = { pf_produkte: { a: { name: ROW.name, marke: '', typ: 'sonstiges', stellen: ['haare'], inci: ['Aqua'], inci_quelle: 'manuell', status: 'pausiert', rx: true, notiz: 'meine Notiz', thumb: 'data:image/jpeg;base64,AAAA', hat_bild: true, t: 1, erstellt: '2026-01-01T00:00:00.000Z', quelle: 'app' } } };
    const { I, store } = load({ db });
    const res = await I.applyInput({ kind: 'pf_produkte', rows: [{ ...ROW, _modus: 'ueberschreiben' }] });
    expect(res.ok).toBe(true); expect(res.ids).toEqual(['a']);
    const d = store.db.pf_produkte.a;
    expect(d.inci).toEqual(ROW.inci); expect(d.inci_quelle).toBe('foto_ki');
    expect(d.marke).toBe('Beispielmarke'); expect(d.typ).toBe('creme'); expect(d.stellen.sort()).toEqual(['gesicht', 'haare']);
    expect(d.status).toBe('pausiert'); expect(d.rx).toBe(true); expect(d.notiz).toBe('meine Notiz');
    expect(d.thumb).toBe('data:image/jpeg;base64,AAAA'); expect(d.hat_bild).toBe(true);
    expect(d.erstellt).toBe('2026-01-01T00:00:00.000Z'); expect(d.quelle).toBe('app');
    expect(Object.keys(store.db.pf_produkte)).toEqual(['a']);
  });

  test('preview: Titel, Zeilentext, Rohzeilen', async () => {
    const { I } = load();
    const p = await I.preview({ kind: 'pf_produkte', rows: [ROW], hinweise: ['Rückseite unscharf'] });
    expect(p.titel).toContain('Pflegeprodukte'); expect(p.titel).toContain('1 neu');
    expect(p.zeilen[0]).toContain('Testcreme Tagespflege'); expect(p.zeilen[0]).toContain('4 INCI'); expect(p.zeilen[0]).toContain('neu');
    expect(p.import.warnungen.join(' ')).toContain('Rückseite unscharf');
    expect(p.import.rows[0]).not.toHaveProperty('_raw');
  });
});

test.describe('Pflege-Etikett: Start, Toast, Übergabe', () => {
  test('startPf mit eigener KI: Premium-Schranke, dann Coach mit Art und Foto', async () => {
    const gates = [];
    const handoff = { importOrCoach: async (kind, fn) => { expect(kind).toBe('pf_produkte'); await fn(); return { ok: true, mode: 'key' }; } };
    const { I, navs } = load({ premium: { gate: (id, fn) => { gates.push(id); fn(); return true; } }, handoff, ai: { supports: async () => true } });
    const foto = { name: 'etikett.jpg', mime: 'image/jpeg', base64: 'AAAA' };
    const r = await I.startPf({}, { foto });
    expect(r.ok).toBe(true); expect(gates).toEqual(['coach_import']);
    expect(plain(navs)).toEqual([['coach', { importKind: 'pf_produkte', attach: [foto] }]]);
  });

  test('startPf gesperrt (Premium): kein Sprung, kein Aufruf der Übergabe', async () => {
    let called = 0;
    const { I, navs } = load({ premium: { gate: () => false }, handoff: { importOrCoach: async () => { called++; } } });
    const r = await I.startPf({}, { foto: { base64: 'AAAA' } });
    expect(r).toEqual({ ok: false, reason: 'premium' }); expect(called).toBe(0); expect(navs.length).toBe(0);
  });

  test('startPf ohne eigene KI: Übergabe an Claude-Sitzung, kein Coach-Sprung', async () => {
    const handoff = { importOrCoach: async () => ({ ok: true, mode: 'connector' }) };
    const { I, navs } = load({ handoff, ai: { supports: async () => true } });
    const r = await I.startPf({}, { foto: { base64: 'AAAA' } });
    expect(r.mode).toBe('connector'); expect(navs.length).toBe(0);
  });

  test('startPf ohne Bild-KI: Meldung statt Sprung', async () => {
    const handoff = { importOrCoach: async (k, fn) => { await fn(); return { ok: true, mode: 'key' }; } };
    const { I, navs, toasts } = load({ handoff, ai: { supports: async () => false, humanError: () => 'Bilder gehen hier nicht' } });
    await I.startPf({}, { foto: { base64: 'AAAA' } });
    expect(navs.length).toBe(0); expect(toasts[0][0]).toBe('Bilder gehen hier nicht');
  });

  test('Toast nach dem Übernehmen: ein Produkt mit „Öffnen“, mehrere ohne Produkt-ID; andere Arten lösen keinen Toast aus', async () => {
    const { I, toasts, navs, fire } = load();
    fire('import', { kind: 'werte', n: 3, ids: ['a'] });
    expect(toasts.length).toBe(0);
    fire('import', { kind: 'pf_produkte', n: 1, ids: ['p1'] });
    expect(toasts[0][0]).toBe('Produkt übernommen'); expect(toasts[0][1].action.label).toBe('Öffnen');
    toasts[0][1].action.onTap();
    expect(plain(navs[0])).toEqual(['pflege:produkte']);
    fire('import', { kind: 'pf_produkte', n: 2, ids: ['p1', 'p2'] });
    expect(toasts[1][0]).toBe('2 Produkte übernommen');
    expect(I).toBeTruthy();
  });

  test('Handoff-Text was("pf_produkte") steht im Quelltext und in de', async () => {
    const src = read('src/core/93-handoff.js');
    expect(src).toContain('case "pf_produkte": return T("pfimp.was");');
    expect(I18N.maps.de['pfimp.was']).toBe('das Etikett eines Pflegeprodukts');
  });
});
