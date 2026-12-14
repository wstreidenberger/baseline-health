/* Design 2.0, Stufe D2 (docs/PLAN-2.0-DESIGN-D2.md): Rechenhilfen von „Heute“ (BL.heute): Antwort-Satz je Bedingung, Bündeln der Marken (Auflage S-1),
   übliche Zeiten, Median der Bettzeiten, Sortierung, Als Nächstes; H-4 (kein „undefined“ im aria-label); Konfiguration tagesuhr. Läuft ohne Browser (vm). */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
function env(files, extra = {}) {
  const store = {};
  const ctx = {
    console, JSON, Date, Promise, Math, setTimeout, clearTimeout,
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
    document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], documentElement: { getAttribute: () => null, setAttribute: () => {} } },
    ...extra
  };
  ctx.window = ctx; vm.createContext(ctx);
  vm.runInContext(files.map(read).join('\n'), ctx, { filename: 'heute2-vm.js' });
  return ctx;
}
const plain = (x) => JSON.parse(JSON.stringify(x));
const ctx = env(['src/core/00-head.js', 'src/core/61-dial-math.js', 'src/core/67-heute.js']);
const H = ctx.BL.heute, M = ctx.BL.dialMath;
const m = (hhmm) => M.toMin(hhmm);

test.describe('Antwort-Satz: erste zutreffende Regel gewinnt', () => {
  test('Daten älter als 36 h: „Daten abrufen.“ mit Tagen im Grund, vor allen anderen Regeln', () => {
    const r = H.satz({ datenStunden: 40, abrufTage: 2, band: 'rot', empfehlung: 'x', trainingstag: true });
    expect(r.art).toBe('abrufen'); expect(r.satz).toBe('heute2.satz.abrufen'); expect(r.grund).toEqual({ key: 'heute2.grund.abrufen', p: { n: 2 } });
    expect(H.satz({ datenStunden: 36 }).art).not.toBe('abrufen');   // genau 36 h gilt noch nicht als alt
  });
  /* Einstufung nur aus der bestehenden Empfehlung (pz): „locker“ gilt in jedem Band; eine „Pause“ gibt es in der bestehenden Logik nicht */
  const LOCKER = 'Heute nur locker trainieren (Z1–Z2): HRV seit 2 Tagen unter deiner Basis.';
  test('Erholung niedrig (rot) ohne HRV-Regel: „Intensität senken.“ (bestehende Empfehlung „Intensität reduzieren“), Grund aus den Werten', () => {
    const r = H.satz({ datenStunden: 5, band: 'rot', score: 31.6, empfehlung: 'Erholung niedrig: Intensität reduzieren.', trainingstag: true });
    expect(r.art).toBe('reduzieren'); expect(r.satz).toBe('heute2.satz.reduzieren'); expect(r.grund).toEqual({ key: 'heute2.grund.reduzieren', p: { score: 32 } });
    expect(H.satz({ band: 'rot', empfehlung: 'x' }).grund).toEqual({ key: 'heute2.grund.reduzieren0', p: { score: null } });
  });
  test('HRV-Hinweis „locker“: „Locker trainieren.“ in jedem Band (rot, gelb, grün) mit kurzem Grund aus Erholung und Tagen, nie „Pause“', () => {
    for (const band of ['rot', 'gelb', 'gruen']) {
      const r = H.satz({ datenStunden: 5, band, score: 40, empfehlung: LOCKER, trainingstag: true });
      expect(r.art, band).toBe('locker'); expect(r.satz).toBe('heute2.satz.locker'); expect(r.grund, band).toEqual({ key: 'heute2.grund.locker', p: { score: 40, n: 2 } });
    }
    expect(H.satz({ band: 'gelb', empfehlung: LOCKER }).grund).toEqual({ key: 'heute2.grund.locker0', p: { score: null, n: 2 } });
  });
  test('es gibt keinen Satz „Pause“ mehr (Katalog de/en)', () => {
    const de = JSON.parse(read('src/i18n/parts/heute2.de.json')), en = JSON.parse(read('src/i18n/parts/heute2.en.json'));
    expect(Object.keys(de).filter((k) => /pause/.test(k))).toEqual([]); expect(Object.keys(en).filter((k) => /pause/.test(k))).toEqual([]);
    for (const k of ['heute2.satz.reduzieren', 'heute2.grund.locker', 'heute2.grund.locker0', 'heute2.grund.reduzieren', 'heute2.grund.reduzieren0']) { expect(de[k], k).toBeTruthy(); expect(en[k], k).toBeTruthy(); }
  });
  test('grün/gelb ohne Hinweis: nie „locker“ oder „senken“ (Satz und Grund widersprechen sich nie)', () => {
    for (const band of ['gruen', 'gelb']) { const r = H.satz({ datenStunden: 5, band, score: 70, empfehlung: 'Gut erholt: normales Training möglich.', trainingstag: true, titel: 'A' }); expect(['locker', 'reduzieren']).not.toContain(r.art); }
  });
  test('Trainingstag, Erholung gut: „Heute trainieren.“ mit dem Namen der Einheit', () => {
    const r = H.satz({ datenStunden: 5, band: 'gruen', empfehlung: 'Gut erholt: normales Training möglich.', trainingstag: true, titel: 'Schultern, Bizeps, Trizeps' });
    expect(r.art).toBe('trainieren'); expect(r.grund).toEqual({ raw: 'Schultern, Bizeps, Trizeps' });
  });
  test('kein Trainingstag: „Heute frei.“; schon trainiert nennt das im Grund', () => {
    expect(H.satz({ band: 'gruen', trainingstag: false }).art).toBe('frei');
    expect(H.satz({ trainingstag: true, trainiert: true }).grund).toEqual({ key: 'heute2.grund.trainiert' });
  });
  test('ohne Einstufung (keine Gesundheitsdaten) gilt der neutrale Satz', () => {
    expect(H.satz({ band: null, datenStunden: null, trainingstag: true, titel: 'A' }).art).toBe('trainieren');
    expect(H.satz({ band: null, trainingstag: false }).art).toBe('frei');
    expect(H.satz({}).art).toBe('frei');
  });
  test('Sätze haben höchstens drei Wörter (de und en)', () => {
    const de = JSON.parse(read('src/i18n/parts/heute2.de.json')), en = JSON.parse(read('src/i18n/parts/heute2.en.json'));
    for (const k of Object.keys(de).filter((x) => x.startsWith('heute2.satz.'))) {
      expect(de[k].split(/\s+/).length, k).toBeLessThanOrEqual(3);
      expect(en[k].split(/\s+/).length, k).toBeLessThanOrEqual(3);
    }
  });
});

test.describe('Übliche Zeiten und Bettzeit', () => {
  test('Vorgaben: Morgens 09:00, Abend = Bettzeit minus 3 h, Check-in 09:00, Ernährung 20:00, Training 17:00; Schlafen ohne Daten 22:30', () => {
    const Z = plain(H.zeiten({}, NaN));
    expect(Z).toEqual({ morgens: m('09:00'), mittags: m('13:00'), abend: m('19:30'), checkin: m('09:00'), ernaehrung: m('20:00'), training: m('17:00'), schlafen: m('22:30') });
  });
  test('eigene Zeiten steuern die Lage; ein gesetzter Abend gilt statt Bettzeit minus 3 h', () => {
    const cfg = { tagesuhr: { zeiten: { morgens: '07:15', training: '06:30', abend: '21:00' } } };
    const Z = H.zeiten(cfg, m('23:30'));
    expect(Z.morgens).toBe(m('07:15')); expect(Z.training).toBe(m('06:30')); expect(Z.abend).toBe(m('21:00')); expect(Z.schlafen).toBe(m('23:30'));
    expect(H.zeiten({ tagesuhr: { zeiten: { abend: null } } }, m('23:30')).abend).toBe(m('20:30'));
  });
  test('Abend-Paket nach Mitternacht-Bettzeit rechnet über 00:00 (00:30 minus 3 h = 21:30)', () => {
    expect(H.zeiten({}, m('00:30')).abend).toBe(m('21:30'));
  });
  test('Median der Bettzeiten über Mitternacht: 23:30, 00:20, 23:50 -> 23:50; ohne Werte NaN; nur die letzten 14', () => {
    expect(H.bettMedian([m('23:30'), m('00:20'), m('23:50')])).toBe(m('23:50'));
    expect(H.bettMedian([])).toBeNaN();
    const many = Array(20).fill(m('01:00')).concat(Array(14).fill(m('22:00')));
    expect(H.bettMedian(many)).toBe(m('22:00'));
  });
  test('Paketzeiten: Morgens, Mittags, Sleep = Abend; Pre-Workout vor, Post Workout nach dem Training; eigene Namen nach Stichwort', () => {
    const Z = H.zeiten({}, NaN);
    expect(H.paketZeit('Morgens', Z)).toBe(m('09:00')); expect(H.paketZeit('Sleep', Z)).toBe(m('19:30'));
    expect(H.paketZeit('Pre-Workout', Z)).toBe(m('16:30')); expect(H.paketZeit('Post Workout', Z)).toBe(m('18:00'));
    expect(H.paketZeit('Training morgens', Z)).toBe(m('09:00')); expect(H.paketZeit('Etwas anderes', Z)).toBe(m('19:30'));
  });
});

test.describe('Marken bündeln (Auflage S-1)', () => {
  const P = (zeit, name) => ({ zeit: m(zeit), name, zustand: 'offen' });
  test('zwei Marken zur selben Uhrzeit werden eine Marke mit Zähler 2 und behalten beide Punkte', () => {
    const g = H.buendeln([P('09:00', 'A'), P('09:00', 'B'), P('17:00', 'C')], 310);
    expect(g.map((x) => x.n)).toEqual([2, 1]); expect(g[0].punkte.map((p) => p.name)).toEqual(['A', 'B']);
  });
  test('Mindestabstand folgt der Trefferfläche: 310 px etwa 85 min, 280 px etwa 94 min', () => {
    expect(H.minGrad(310, 44) * 4).toBeCloseTo(84.8, 0); expect(H.minGrad(280, 44) * 4).toBeCloseTo(93.9, 0);
    expect(H.buendeln([P('09:00', 'A'), P('10:20', 'B')], 310).length).toBe(1);   // 80 min < 85 min: gebündelt
  });
  test('knapp getrennte Marken bleiben getrennt, knapp zu nahe werden gebündelt (je nach Uhrgröße)', () => {
    const a = H.buendeln([P('09:00', 'A'), P('10:30', 'B')], 310), b = H.buendeln([P('09:00', 'A'), P('10:30', 'B')], 280);
    expect(a.length).toBe(2); expect(b.length).toBe(1);   // 90 min: bei 310 px frei, bei 280 px (94 min) gebündelt
  });
  test('über Mitternacht: 23:50 und 00:10 bilden eine Marke; die Lage liegt dazwischen (00:00)', () => {
    const g = H.buendeln([P('00:10', 'A'), P('23:50', 'B')], 310);
    expect(g.length).toBe(1); expect(g[0].n).toBe(2); expect(g[0].zeit).toBe(0);
  });
  test('Kette: drei Punkte in Abständen unter der Grenze werden eine Marke', () => {
    expect(H.buendeln([P('09:00', 'A'), P('10:00', 'B'), P('11:00', 'C')], 310).map((x) => x.n)).toEqual([3]);
  });
  test('Trefferflächen gebündelter Marken überdecken sich nie: Abstand der Ergebnis-Marken mindestens 44 px', () => {
    for (const size of [280, 310]) {
      const pts = []; for (let i = 0; i < 48; i++) pts.push(P(M.hhmm(i * 30), 'p' + i));
      const g = H.buendeln(pts, size), R = 120 * size / 310;
      for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
        const d = Math.abs(g[i].zeit - g[j].zeit), dd = Math.min(d, 1440 - d) * Math.PI / 720, chord = 2 * R * Math.sin(dd / 2);
        expect(chord, `${size} ${g[i].zeit}/${g[j].zeit}`).toBeGreaterThanOrEqual(43);   // Mittelung kann um Bruchteile abweichen
      }
    }
  });
});

test.describe('Zeitliste und Als Nächstes', () => {
  const it = (zeit, zustand, art = 'x', name = zeit) => ({ zeit: m(zeit), zustand, art, name });
  test('erledigte Punkte stehen unten, der Rest in Zeitfolge; Sortierung ändert die Eingabe nicht', () => {
    const inp = [it('17:00', 'offen'), it('09:00', 'erledigt'), it('08:00', 'offen'), it('20:00', 'erledigt')];
    const s = H.sortieren(inp);
    expect(s.map((x) => M.hhmm(x.zeit))).toEqual(['08:00', '17:00', '09:00', '20:00']);
    expect(inp.map((x) => M.hhmm(x.zeit))).toEqual(['17:00', '09:00', '08:00', '20:00']);
  });
  test('Als Nächstes: frühester offener Punkt, Schlafen zählt nicht; nichts offen -> null', () => {
    expect(H.naechster([it('17:00', 'offen'), it('09:00', 'erledigt'), it('08:30', 'offen')]).name).toBe('08:30');
    expect(H.naechster([it('22:30', 'offen', 'schlafen'), it('09:00', 'erledigt')])).toBeNull();
    expect(H.naechster([])).toBeNull();
  });
});

test.describe('H-4: kein „undefined“ im aria-label', () => {
  const c2 = env(['src/core/00-head.js', 'src/core/61-dial-math.js']);
  c2.BL.ui = { esc: (s) => String(s), icon: () => '' };
  c2.BL.t = (k, p) => k + (p ? JSON.stringify(p) : '');
  vm.runInContext(read('src/core/63-ui-v2.js'), c2);
  const V = c2.BL.ui.v2;
  const labels = (html) => [...html.matchAll(/aria-label="([^"]*)"/g)].map((x) => x[1]);
  test('cmp, old, rings ohne Name, Wert oder Beschriftung', () => {
    for (const html of [V.cmp({}), V.cmp({ wert: 3 }), V.cmp({ name: 'A' }), V.old({}), V.old({ wert: undefined, datum: undefined }), V.rings({ ringe: [{ wert: 0.5 }] }), V.rings({ ringe: [{}] })]) {
      for (const l of labels(html)) { expect(l).not.toMatch(/undefined|null|NaN/); }
    }
  });
  test('Vergleich gegen ein Ziel nennt „Ziel“ statt „Schnitt“', () => {
    const h = V.cmp({ name: 'Schlaf', wert: 6, schnitt: 8, vergleich: 'ziel', text: '6:00', schnittText: '8:00', max: 9 });
    expect(h).toContain('ui2.cmp.ziel'); expect(h).not.toContain('ui2.cmp.avg');
  });
});

test.describe('Konfiguration: übliche Zeiten', () => {
  const src = read('src/core/20-config.js');
  test('Schlüssel und Prüfung sind im Schema (HH:MM, abend null = automatisch)', () => {
    expect(src).toContain('TAGESUHR_KEYS = ["morgens","mittags","abend","checkin","ernaehrung","training"]');
    expect(src).toMatch(/\^\(\[01\]\\d\|2\[0-3\]\):\[0-5\]\\d\$/);
  });
  test('Schlüssel in der Konfiguration und in BL.heute stimmen überein', () => {
    expect(H.TAGESUHR_KEYS).toEqual(['morgens', 'mittags', 'abend', 'checkin', 'ernaehrung', 'training']);
  });
});

/* Paket A (A-5): Antwort-Satz je Kombination der Bereiche; Texte in parts/bereiche.<lang>.json */
test.describe('Antwort-Satz je Bereichs-Kombination (Paket A, A-5)', () => {
  const LOCKER = 'Heute nur locker trainieren (Z1–Z2): HRV seit 2 Tagen unter deiner Basis.';
  const base = { datenStunden: 5, abrufTage: 1, band: 'rot', score: 31.6, empfehlung: LOCKER, trainingstag: true, titel: 'Beine', offen: 3, gesamt: 5 };
  test('Gesundheit und Training an (oder Felder fehlen): wie bisher', () => {
    expect(H.satz(base).art).toBe('locker');
    expect(H.satz({ ...base, gesundheit: true, training: true }).art).toBe('locker');
    expect(H.satz({ datenStunden: 40, abrufTage: 2, gesundheit: true, training: true }).art).toBe('abrufen');
  });
  test('Training an, Gesundheit aus: nur „trainieren“ und „frei“, nie „abrufen“ oder Erholung', () => {
    const o = { ...base, gesundheit: false, training: true };
    expect(H.satz({ ...o, datenStunden: 90 }).art).toBe('trainieren');
    expect(H.satz(o).satz).toBe('heute2.satz.trainieren');
    expect(H.satz(o).grund).toEqual({ raw: 'Beine' });
    expect(H.satz({ ...o, trainingstag: false }).art).toBe('frei');
    expect(H.satz({ ...o, trainiert: true }).grund).toEqual({ key: 'heute2.grund.trainiert' });
    for (const band of ['rot', 'gelb', 'gruen', null]) { const r = H.satz({ ...o, band, trainingstag: false }); expect(['trainieren', 'frei']).toContain(r.art); }
  });
  test('Gesundheit an, Training aus: Daten alt, dann Band rot, gelb, grün; ohne Einstufung die offenen Punkte', () => {
    const o = { gesundheit: true, training: false, trainingstag: true, empfehlung: LOCKER, score: 55.4, schlafText: '7:12', offen: 2, gesamt: 4, datenStunden: 5 };
    expect(H.satz({ ...o, band: 'gruen', datenStunden: 50, abrufTage: 2 }).art).toBe('abrufen');
    const rot = H.satz({ ...o, band: 'rot' });
    expect(rot.satz).toBe('heute2.satz.erholung.niedrig');
    expect(rot.grund).toEqual({ key: 'heute2.grund.erholung.schlaf', p: { score: 55, schlaf: '7:12' } });
    expect(H.satz({ ...o, band: 'gelb' }).satz).toBe('heute2.satz.erholung.mittel');
    expect(H.satz({ ...o, band: 'gruen', schlafText: '' }).satz).toBe('heute2.satz.erholung.gut');
    expect(H.satz({ ...o, band: 'gruen', schlafText: '' }).grund).toEqual({ key: 'heute2.grund.erholung', p: { score: 55 } });
    expect(H.satz({ ...o, band: null }).satz).toBe('heute2.satz.offen');
    for (const r of [H.satz({ ...o, band: 'rot' }), H.satz({ ...o, band: 'gruen' })]) expect(r.art).not.toMatch(/^(locker|reduzieren|trainieren|frei)$/);
  });
  test('Weder Gesundheit noch Training: Noch n offen, Alles erledigt, Heute nichts fällig', () => {
    const o = { gesundheit: false, training: false, band: 'rot', datenStunden: 99, trainingstag: true };
    const a = H.satz({ ...o, offen: 3, gesamt: 5 }); expect(a).toMatchObject({ art: 'offen', satz: 'heute2.satz.offen', n: 3, grund: null });
    expect(H.satz({ ...o, offen: 1, gesamt: 2 }).n).toBe(1);
    expect(H.satz({ ...o, offen: 0, gesamt: 2 }).satz).toBe('heute2.satz.erledigt');
    expect(H.satz({ ...o, offen: 0, gesamt: 0 }).satz).toBe('heute2.satz.nichts');
    expect(H.satz({ gesundheit: false, training: false }).satz).toBe('heute2.satz.nichts');
  });
  test('Texte in de und en: vorhanden, Sätze höchstens drei Wörter, Einzahl „Noch 1 offen.“', () => {
    const de = JSON.parse(read('src/i18n/parts/bereiche.de.json')), en = JSON.parse(read('src/i18n/parts/bereiche.en.json'));
    for (const k of ['heute2.satz.erholung.niedrig', 'heute2.satz.erholung.mittel', 'heute2.satz.erholung.gut', 'heute2.satz.offen', 'heute2.satz.erledigt', 'heute2.satz.nichts', 'heute2.grund.erholung', 'heute2.grund.erholung.schlaf']) {
      expect(de[k], k).toBeTruthy(); expect(en[k], k).toBeTruthy();
      if (k.startsWith('heute2.satz.')) { expect(de[k].split(/\s+/).length, k).toBeLessThanOrEqual(3); expect(en[k].split(/\s+/).length, k).toBeLessThanOrEqual(3); }
    }
    expect(de['heute2.satz.offen'].replace('{n}', '1')).toBe('Noch 1 offen.');
  });
});
