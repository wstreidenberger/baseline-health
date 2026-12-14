/* Plan-Generator (BL.plangen) und Werkzeug generate_plan – Arbeitspaket S1 (PLAN-TRAINING.md, Abschnitt 9.1, Tests T1 bis T6).
   Teil 1 läuft ohne Browser: 45-plangen.js wird in einem vm-Kontext geladen, die Muskeltabelle (EXMAP) kommt aus modules/tl/script.js.
   Teil 2 läuft gegen den Web-Build: planPrepare (cycle, meta, Sicherung), Werkzeug generate_plan als Vorschlagskarte, Premium-Kennungen.
   Nur synthetische Eingaben, keine Gesundheitsdaten. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { openApp, setMock, co, st, goTo, openCoach, grantConsent, sendText, idle } from '../helpers/c-helpers.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const plain = (x) => JSON.parse(JSON.stringify(x));

/* Objektliteral `var NAME = {...}` aus einer Quelldatei lesen (Klammern zählen, Zeichenketten überspringen) */
function grab(src, name) {
  const at = src.search(new RegExp('var ' + name + '\\s*=\\s*\\{'));
  if (at < 0) throw new Error(name + ' nicht gefunden');
  const i = src.indexOf('{', at);
  let depth = 0, q = null;
  for (let j = i; j < src.length; j++) {
    const ch = src[j];
    if (q) { if (ch === '\\') j++; else if (ch === q) q = null; continue; }
    if (ch === '"' || ch === "'") q = ch;
    else if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) return new Function('return (' + src.slice(i, j + 1) + ')')();
  }
  throw new Error(name + ' nicht abgeschlossen');
}

const TL = read('src/modules/tl/script.js');
const EXMAP = grab(TL, 'EXMAP');
const HOME_EX = grab(TL, 'HOME_EX');
const TL_MODES = grab(TL, 'MODES');
const GROUPS = new Function('return ' + TL.match(/var GROUPS\s*=\s*(\[[^\]]*\])/)[1])();
const EXVIS_NAMES = new Set([...read('src/data/exvis.js').matchAll(/MAP\["([^"]+)"\]\s*=/g)].map((m) => m[1]));

function loadPG() {
  const ctx = { BL: { exvis: { muscles: EXMAP } }, window: {}, console };
  vm.runInNewContext(read('src/core/45-plangen.js'), ctx, { filename: '45-plangen.js' });
  return ctx.BL.plangen;
}
const PG = loadPG();

const MAIN = ['Brust', 'Schultern', 'Latissimus', 'Oberer Rücken', 'Quadrizeps', 'Beinbeuger', 'Gesäß', 'Bizeps', 'Trizeps'];
const EMOJI_PRONE = /[↔-↙↩↪⌚-⏿Ⓜ☀-➿⤴⤵⬀-⯿\u{1F000}-\u{1FFFF}️‍]/u;
const base = (o) => Object.assign({ tage: 3, level: 'fortgeschritten', zeit: 60, ziele: ['muskelaufbau'], ausstattung: 'studio', einschraenkungen: [] }, o || {});
const namesOf = (p) => { const s = new Set(); p.blocks.forEach((b) => b.rotate.forEach((v) => v.forEach((n) => s.add(n)))); return s; };
const dayNames = (p, i) => PG.dayExercises(p, i).map((e) => e.name);

test.describe('T1 Übungskatalog des Generators', () => {
  test('jede Übung steht in EXMAP (tl) und in BL.exvis, Gruppen und Gewichtsarten stimmen mit dem Trainingslog überein', () => {
    const bad = [];
    Object.keys(PG.CATALOG).forEach((n) => {
      const c = PG.CATALOG[n];
      if (!EXMAP[n]) bad.push('nicht in EXMAP: ' + n);
      if (!EXVIS_NAMES.has(n)) bad.push('nicht in exvis: ' + n);
      if (!GROUPS.includes(c.grp)) bad.push('unbekannte Gruppe: ' + n);
      if (c.hx) {
        const h = HOME_EX[n];
        if (!h) bad.push('hx ohne HOME_EX: ' + n);
        else { if (h.grp !== c.grp) bad.push('HOME_EX-Gruppe: ' + n); if (h.kind !== c.kind) bad.push('HOME_EX-Art: ' + n + ' ' + h.kind + ' vs ' + c.kind); }
      }
      if (!c.hx && HOME_EX[n]) bad.push('HOME_EX-Eintrag ohne hx: ' + n);
    });
    Object.keys(HOME_EX).forEach((n) => { if (!PG.CATALOG[n]) bad.push('HOME_EX-Übung fehlt im Generator-Katalog: ' + n); });
    expect(bad).toEqual([]);
  });

  test('Muster verweisen nur auf Katalogübungen, „Butterfly“ und „Reverse Pulldown eng“ sind enthalten, „Trizeps Pushdown“ nicht', () => {
    const bad = [], PURE = ['hipacc', 'fly', 'vpress', 'latraise', 'reardelt', 'biceps', 'triceps', 'core'];   /* Muster ohne Ersatzübungen aus Nachbarmustern */
    Object.keys(PG.PATTERNS).forEach((p) => ['gym', 'home'].forEach((k) => {
      const lst = PG.PATTERNS[p][k];
      if (new Set(lst).size !== lst.length) bad.push('Dublette in ' + p + '.' + k);
      lst.forEach((n) => {
        const c = PG.CATALOG[n];
        if (!c) bad.push(p + '.' + k + ': ' + n);
        else if (PURE.includes(p) && c.pat !== p) bad.push('Muster ' + p + ' enthält ' + n + ' (' + c.pat + ')');
        if (k === 'home' && c.loc !== 'home') bad.push('home-Liste enthält Studio-Übung: ' + n);
      });
    }));
    expect(bad).toEqual([]);
    expect(PG.CATALOG['Butterfly']).toBeTruthy();
    expect(PG.CATALOG['Reverse Pulldown eng']).toBeTruthy();
    expect(PG.CATALOG['Trizeps Pushdown']).toBeUndefined();
  });
});

test.describe('T1b Laden ohne Browser', () => {
  test('45-plangen.js läuft in einem leeren vm-Kontext (BL ohne exvis) und liefert einen vollständigen Plan', () => {
    const ctx = { BL: {}, window: {}, console };
    vm.runInNewContext(read('src/core/45-plangen.js'), ctx, { filename: '45-plangen.js' });
    const g = ctx.BL.plangen.generate(base());
    expect(g.plan.cycle.days).toHaveLength(3);
    expect(g.plan.blocks.length).toBeGreaterThan(3);
    expect(Object.keys(g.plan.meta.volumen)).toEqual(expect.arrayContaining(MAIN));
    expect(typeof ctx.BL.plangen.VERSION).toBe('number');
  });
});

test.describe('T2 Modi', () => {
  test('die Modi stimmen mit MODES im Trainingslog überein (Volumen, Reserve, Wiederholungen, Pausen)', () => {
    const pick = (m) => plain({ vol: m.vol, rir: m.rir, C: m.C, I: m.I });
    Object.keys(PG.MODES).forEach((k) => {
      if (TL_MODES[k]) expect(pick(PG.MODES[k]), 'Modus ' + k).toEqual(pick(TL_MODES[k]));
      else expect(k, 'Modus ' + k + ' fehlt im Trainingslog (nur „einstieg“ darf noch fehlen)').toBe('einstieg');
    });
    Object.keys(TL_MODES).forEach((k) => expect(PG.MODES[k], 'Modus ' + k + ' fehlt im Generator').toBeTruthy());
  });

  test('Modus „einstieg“: 8 bis 12 harte Sätze, 2–3 Wdh Reserve, Grundübungen 8–12 Wdh mit 90 s, Isolation 10–15 Wdh mit 60 s', () => {
    expect(plain(PG.MODES.einstieg)).toMatchObject({ vol: [8, 12], rir: '2–3', C: { a: 8, b: 12, rest: 90 }, I: { a: 10, b: 15, rest: 60 } });
  });
});

test.describe('T3 Matrix aller Eingaben', () => {
  test('5625 Pläne: Katalog, Zeit, Volumen, Einschränkungen, Ausstattung, Zyklus', () => {
    const GZ = [['muskelaufbau'], ['kraft'], ['fettabbau', 'muskelaufbau'], ['gesundheit', 'ausdauer'], ['muskelaufbau', 'kraft', 'fettabbau', 'gesundheit', 'ausdauer']];
    const LIM = [[], ['schulter'], ['knie'], ['ruecken'], ['schulter', 'knie', 'ruecken']];
    const AV = { schulter: [], knie: [], ruecken: [] };
    Object.entries(PG.CATALOG).forEach(([n, c]) => c.avoid.forEach((k) => AV[k].push(n)));
    const viol = {};
    const bad = (k, a, extra) => { (viol[k] = viol[k] || []).push(JSON.stringify(a) + (extra ? ' ' + extra : '')); };
    const cov = { a: 9, b: 9, c: 9 };
    const strict = { n: 0, fail: 0 };
    let n = 0;

    for (const tage of [2, 3, 4, 5, 6]) for (const level of ['einsteiger', 'fortgeschritten', 'erfahren']) for (const zeit of [30, 45, 60, 75, 90])
      for (const ausstattung of ['studio', 'homegym', 'beides']) for (const ziele of GZ) for (const einschraenkungen of LIM) {
        const a = { tage, level, zeit, ziele, ausstattung, einschraenkungen };
        let r;
        try { r = PG.generate(a); } catch (e) { bad('wirft', a, e.message); continue; }
        n++;
        const p = r.plan, meta = p.meta, goal = p.goal;

        /* Katalog: nur EXMAP und exvis, Blöcke konsistent */
        const names = new Set();
        p.blocks.forEach((b) => b.rotate.forEach((v) => {
          if (!v.length) bad('leere Variante', a);
          if (new Set(v).size !== v.length) bad('Dublette in einer Variante', a);
          v.forEach((x) => { names.add(x); if (!PG.CATALOG[x] || PG.CATALOG[x].grp !== b.grp) bad('Gruppe passt nicht zum Block', a, x); if (!p.catalog[x]) bad('Katalogeintrag fehlt', a, x); });
        }));
        Object.keys(p.catalog).forEach((x) => names.add(x));
        names.forEach((x) => { if (!EXMAP[x]) bad('nicht in EXMAP', a, x); if (!EXVIS_NAMES.has(x)) bad('nicht in exvis', a, x); if (x === 'Trizeps Pushdown') bad('alter Eintrag Trizeps Pushdown', a); });

        /* Zeit und Mindestzahl der Übungen */
        const minEx = (zeit === 30 || goal === 'kraft') ? 2 : 3;
        p.cycle.days.forEach((d, i) => {
          const ex = PG.dayExercises(p, i), est = PG.estimateSeconds(ex, goal, p.catalog);
          if (est > zeit * 60 - 120) bad('Zeitbudget überschritten', a, d.name + ' ' + est);
          if (ex.length < minEx) bad('zu wenige Übungen', a, d.name + ' ' + ex.length);
          if (meta.dauer_min[d.name] > zeit) bad('Dauer über der Zeit', a, d.name);
        });
        if (PG.dayExercises(p, 0).length < (goal === 'kraft' || zeit === 30 ? 2 : 3)) bad('Tag 0 zu kurz', a);

        /* Volumen: Hinweis zu jedem Defizit, nichts weit über dem Zielbereich, Tabelle = Zählung des Trainingslogs */
        const v = meta.volumen, w = PG.weeklyVolume(p);
        let sum = 0, minr = 9;
        MAIN.forEach((m) => {
          const lo = v[m].ziel[0];
          sum += Math.min(1, v[m].ist / lo); minr = Math.min(minr, v[m].ist / lo);
          if ((v[m].status === 'niedrig') !== (v[m].ist < lo)) bad('Status stimmt nicht', a, m);
          if (v[m].status === 'niedrig' && !meta.hinweise.some((h) => h.includes(m))) bad('Defizit ohne Hinweis', a, m);
        });
        Object.keys(v).forEach((m) => {
          if (v[m].ist > v[m].ziel[1] + 4) bad('mehr als 4 Sätze über der Obergrenze', a, m + ' ' + v[m].ist);
          if (Math.abs(w[m] - v[m].ist) > 0.06) bad('meta.volumen weicht von weeklyVolume ab', a, m);
        });
        const mean = sum / MAIN.length;
        cov.c = Math.min(cov.c, mean);
        if (zeit >= 45) cov.b = Math.min(cov.b, mean);
        if (zeit >= 60 && tage >= 3) cov.a = Math.min(cov.a, mean);
        /* strenge Abdeckung (alle 9 Hauptmuskeln im Zielbereich) gilt nur, wo Zeit, Tage und Ausstattung es hergeben */
        if (tage === 6 && level !== 'einsteiger' && zeit >= 60 && ausstattung !== 'homegym' && !einschraenkungen.includes('ruecken')) { strict.n++; if (minr < 0.999) { strict.fail++; bad('strenge Abdeckung', a, minr.toFixed(2)); } }

        /* Einschränkungen und Ausstattung */
        einschraenkungen.forEach((k) => AV[k].forEach((x) => { if (names.has(x)) bad('gemiedene Übung im Plan', a, x); }));
        if (ausstattung === 'homegym') namesOf(p).forEach((x) => { if (PG.CATALOG[x].loc !== 'home') bad('Studio-Übung im Homegym-Plan', a, x); });
        if (ausstattung === 'beides') namesOf(p).forEach((x) => {
          if (PG.CATALOG[x].loc !== 'gym') return;
          const hasAlt = Object.keys(p.catalog).some((y) => y !== x && p.catalog[y].grp === p.catalog[x].grp && PG.CATALOG[y].pat === PG.CATALOG[x].pat && PG.CATALOG[y].loc === 'home');
          const sameGrp = Object.keys(p.catalog).some((y) => y !== x && p.catalog[y].grp === p.catalog[x].grp && PG.CATALOG[y].loc === 'home');
          if (!hasAlt && !sameGrp) bad('beides: keine Ersatzübung für zu Hause', a, x);
        });

        /* Zyklus */
        const want = (tage === 2 || (tage === 3 && level === 'einsteiger')) ? 2 : tage === 3 ? 3 : (tage === 6 && level === 'einsteiger') ? 5 : tage;
        if (p.cycle.days.length !== want) bad('Länge des Zyklus', a, String(p.cycle.days.length));
        if (meta.tage_pro_woche !== (tage === 6 && level === 'einsteiger' ? 5 : tage)) bad('tage_pro_woche', a, String(meta.tage_pro_woche));
        p.cycle.days.forEach((d) => Object.entries(d.pick).forEach(([k, i]) => { const b = p.blocks.find((x) => x.key === k); if (!b || !b.rotate[i]) bad('ungültige Variante im Zyklus', a, k); }));
        if (JSON.stringify(p).length >= 60000) bad('Plan zu groß', a);
        if (r.zusammenfassung.tage_liste.length !== want) bad('tage_liste', a);

        /* Texte: keine Emojis, keine Platzhalter */
        meta.hinweise.forEach((h) => { if (EMOJI_PRONE.test(h) || /TODO/.test(h)) bad('Hinweistext', a, h.slice(0, 40)); });
        if (einschraenkungen.length && !meta.hinweise.some((h) => h.includes('ärztlich'))) bad('Hinweis „ärztlich“ fehlt', a);
        if (ziele.includes('ausdauer') && !meta.hinweise.some((h) => h.includes('Zone 2'))) bad('Ausdauer-Hinweis fehlt', a);
      }

    expect(n).toBe(5625);
    Object.keys(viol).forEach((k) => expect(viol[k].length, k + ' (' + viol[k].length + '): ' + viol[k].slice(0, 4).join(' || ')).toBe(0));
    /* Abdeckung: gemessene Untergrenzen der mittleren Erfüllung der 9 Hauptmuskeln (Anteil am unteren Zielwert, höchstens 1) */
    expect(cov.a, 'Zeit ab 60 und ab 3 Tage').toBeGreaterThanOrEqual(0.7);
    expect(cov.b, 'Zeit ab 45').toBeGreaterThanOrEqual(0.3);
    expect(cov.c, 'alle').toBeGreaterThanOrEqual(0.17);
    expect(strict.n).toBe(180);
    expect(strict.fail).toBe(0);
  });
});

test.describe('T4 Determinismus', () => {
  test('gleiche Eingabe, gleiches Ergebnis (außer meta.erstellt); die Eingabe wird nicht verändert', () => {
    const inp = base({ tage: 5, level: 'erfahren', zeit: 75, ziele: ['muskelaufbau', 'ausdauer'], ausstattung: 'beides', einschraenkungen: ['knie'] });
    const before = JSON.stringify(inp);
    const x = PG.generate(inp), y = PG.generate(inp);
    delete x.plan.meta.erstellt; delete y.plan.meta.erstellt;
    expect(JSON.stringify(x)).toBe(JSON.stringify(y));
    expect(JSON.stringify(inp)).toBe(before);
    const z = PG.generate(base({ tage: 5, level: 'erfahren', zeit: 75, ziele: ['muskelaufbau', 'ausdauer'], ausstattung: 'beides', einschraenkungen: ['knie'] }));
    delete z.plan.meta.erstellt;
    expect(JSON.stringify(z)).toBe(JSON.stringify(x));
  });
});

test.describe('T5 Eingabeprüfung und Hilfsfunktionen', () => {
  test('validate: fehlende und ungültige Angaben', () => {
    const e = PG.validate({});
    expect(e.ok).toBe(false);
    expect(e.fehler.join(' ')).toMatch(/tage/);
    expect(e.fehler.join(' ')).toMatch(/level/);
    expect(e.fehler.join(' ')).toMatch(/zeit/);
    expect(PG.validate(null).ok).toBe(false);
    const t9 = PG.validate(base({ tage: 9 }));
    expect(t9.ok).toBe(false);
    expect(t9.a.tage).toBe(6);
    expect(PG.validate(base({ tage: 1 })).ok).toBe(false);
    expect(PG.validate(base({ level: 'profi' })).ok).toBe(false);
    expect(PG.validate(base({ zeit: 500 })).ok).toBe(false);
    expect(PG.validate(base({ ausstattung: 'xyz' })).ok).toBe(false);
    expect(() => PG.generate(base({ tage: 9 }))).toThrow(/ung/);
    expect(() => PG.generate({})).toThrow();
  });

  test('validate: Korrekturen (Runden, Text als Zahl, unbekannte Werte, Standardwerte)', () => {
    const a = PG.validate({ tage: '4', level: 'einsteiger', zeit: 50, ziele: ['kraft', 'xx', 'kraft'], schwerpunkt: 'fettabbau', ausstattung: '', einschraenkungen: ['knie', 'zz', 'knie'] });
    expect(a.ok).toBe(true);
    expect(a.a).toMatchObject({ tage: 4, zeit: 45, ziele: ['kraft'], schwerpunkt: null, ausstattung: 'studio' });
    expect(plain(a.a.einschraenkungen)).toEqual(['knie']);
    const k = a.korrekturen.join(' | ');
    expect(k).toMatch(/zeit auf 45/);
    expect(k).toMatch(/Ziele verworfen/);
    expect(k).toMatch(/schwerpunkt/);
    expect(k).toMatch(/Studio angenommen/);
    expect(PG.validate(base({ tage: 3.4 })).a.tage).toBe(3);
    expect(plain(PG.validate(base({ ziele: [] })).a.ziele)).toEqual(['gesundheit']);
    expect(PG.validate(base({ ziele: ['kraft', 'muskelaufbau'], schwerpunkt: 'muskelaufbau' })).a.schwerpunkt).toBe('muskelaufbau');
    /* die normalisierte Eingabe enthält nie t oder v (sie wird mit {v, t} zu config/trainingsprofil zusammengesetzt) */
    const keys = Object.keys(PG.validate(base({ tage: 3 })).a);
    expect(keys).not.toContain('t');
    expect(keys).not.toContain('v');
  });

  test('goalFor: Ziel und Level bestimmen den Modus', () => {
    const g = (o) => PG.goalFor(PG.validate(base(o)).a);
    expect(g({ level: 'einsteiger', ziele: ['kraft'] })).toBe('einstieg');
    expect(g({ level: 'erfahren', ziele: ['kraft'] })).toBe('kraft');
    expect(g({ level: 'erfahren', ziele: ['fettabbau'] })).toBe('aufbau_defizit');
    expect(g({ level: 'fortgeschritten', ziele: ['muskelaufbau'] })).toBe('maingaining');
    expect(g({ level: 'erfahren', ziele: ['muskelaufbau'] })).toBe('aufbau');
    expect(g({ level: 'erfahren', ziele: ['gesundheit'] })).toBe('erhalt');
    expect(g({ level: 'erfahren', ziele: ['ausdauer'] })).toBe('erhalt');
    expect(g({ level: 'erfahren', ziele: ['muskelaufbau', 'kraft'] })).toBe('kraft');
    expect(g({ level: 'erfahren', ziele: ['muskelaufbau', 'kraft'], schwerpunkt: 'muskelaufbau' })).toBe('aufbau');
    expect(g({ level: 'erfahren', ziele: ['fettabbau', 'muskelaufbau'] })).toBe('aufbau_defizit');
  });

  test('splitFor: Tage und Level bestimmen den Split', () => {
    const s = (tage, level) => { const r = PG.splitFor(PG.validate(base({ tage, level })).a); return [r.id, r.days.length, r.perWeek]; };
    expect(s(2, 'erfahren')).toEqual(['ganzkoerper_ab', 2, 2]);
    expect(s(3, 'einsteiger')).toEqual(['ganzkoerper_ab', 2, 3]);
    expect(s(3, 'fortgeschritten')).toEqual(['ganzkoerper_abc', 3, 3]);
    expect(s(4, 'erfahren')).toEqual(['ober_unter', 4, 4]);
    expect(s(5, 'erfahren')).toEqual(['ppl_ul', 5, 5]);
    expect(s(6, 'fortgeschritten')).toEqual(['ppl2', 6, 6]);
    expect(s(5, 'einsteiger')).toEqual(['ober_unter_gk', 5, 5]);
    expect(s(6, 'einsteiger')).toEqual(['ober_unter_gk', 5, 5]);
  });

  test('estimateSeconds: wächst mit Sätzen, kennt Namen und Objekte, Einstieg rechnet länger aufwärmen', () => {
    expect(PG.estimateSeconds([], 'erhalt')).toBe(PG.TIME.warmGen);
    expect(PG.estimateSeconds([], 'einstieg')).toBe(PG.TIME.warmGenEinstieg);
    const e2 = PG.estimateSeconds([{ typ: 'C', sets: 2, warm: 0, kind: 'kg' }], 'aufbau');
    const e4 = PG.estimateSeconds([{ typ: 'C', sets: 4, warm: 0, kind: 'kg' }], 'aufbau');
    expect(e4).toBeGreaterThan(e2);
    expect(PG.estimateSeconds([{ typ: 'C', sets: 3, warm: 2, kind: 'kg' }], 'aufbau')).toBeGreaterThan(PG.estimateSeconds([{ typ: 'C', sets: 3, warm: 0, kind: 'kg' }], 'aufbau'));
    expect(PG.estimateSeconds(['Beinpresse'], 'aufbau')).toBeGreaterThan(PG.TIME.warmGen);
    expect(PG.estimateSeconds([{ typ: 'C', sets: 3, warm: 0, kind: 'kg' }], 'kraft')).toBeGreaterThan(PG.estimateSeconds([{ typ: 'C', sets: 3, warm: 0, kind: 'kg' }], 'aufbau'));
  });
});

test.describe('T6 Schnappschüsse einzelner Eingaben', () => {
  test('3 Tage, fortgeschritten, 60 min, Muskelaufbau, Studio: Ganzkörper A/B/C, Maingaining, Tag A mit Beinpresse, Brustmaschine eng, Pulldown mittel', () => {
    const g = PG.generate(base());
    expect(g.plan.goal).toBe('maingaining');
    expect(g.plan.meta.split).toBe('ganzkoerper_abc');
    expect(g.zusammenfassung.tage_liste.map((d) => d.name)).toEqual(['Ganzkörper A', 'Ganzkörper B', 'Ganzkörper C']);
    const a = dayNames(g.plan, 0);
    expect(a).toEqual(expect.arrayContaining(['Beinpresse', 'Brustmaschine eng', 'Pulldown mittel']));
    expect(g.plan.homeInit).toBe(2);
    expect(g.plan.cycle.name).toBe('Ganzkörper A/B/C');
  });

  test('4 Tage, erfahren, 75 min, Studio und zu Hause: Ober/Unter im Modus Aufbau, gleiche Übungen am Tag A und B wechseln', () => {
    const g = PG.generate(base({ tage: 4, level: 'erfahren', zeit: 75, ausstattung: 'beides' }));
    expect(g.plan.meta.split).toBe('ober_unter');
    expect(g.plan.goal).toBe('aufbau');
    expect(g.plan.cycle.days).toHaveLength(4);
    expect(dayNames(g.plan, 0).join('|')).not.toBe(dayNames(g.plan, 2).join('|'));
    /* Studio-Übungen haben für zu Hause eine Ersatzübung */
    g.zusammenfassung.tage_liste.forEach((d) => d.uebungen.forEach((u) => { if (PG.CATALOG[u.name].loc === 'gym' && u.name !== 'Beinpresse' && u.name !== 'Butterfly') expect(u.home || u.alternativen.length, u.name).toBeTruthy(); }));
  });

  test('2 Tage, Einsteiger, 45 min, Gesundheit, Homegym, Knie: keine Kniebelastung, Goblet Squat als Kniebeuge', () => {
    const g = PG.generate(base({ tage: 2, level: 'einsteiger', zeit: 45, ziele: ['gesundheit'], ausstattung: 'homegym', einschraenkungen: ['knie'] }));
    expect(g.plan.goal).toBe('einstieg');
    const all = new Set([...namesOf(g.plan), ...Object.keys(g.plan.catalog)]);
    ['Beinstrecker', 'Bulgarian Split Squat', 'Ausfallschritte', 'Wandsitz', 'Beinpresse einbeinig'].forEach((x) => expect(all.has(x), x).toBe(false));
    expect(dayNames(g.plan, 0)).toContain('Goblet Squat');
    expect(g.plan.meta.hinweise.some((h) => h.includes('Beinpresse und Goblet Squat nur im schmerzfreien'))).toBe(true);
    all.forEach((x) => expect(PG.CATALOG[x].loc, x).toBe('home'));
  });

  test('5 und 6 Tage als Einsteiger: 5 Einheiten, Ober/Unter plus Ganzkörper, kein PPL; bei 6 Tagen ein Hinweis', () => {
    const g5 = PG.generate(base({ tage: 5, level: 'einsteiger' }));
    expect(g5.plan.cycle.days).toHaveLength(5);
    expect(g5.plan.meta.split).toBe('ober_unter_gk');
    expect(g5.plan.cycle.days.map((d) => d.name).join(' ')).not.toMatch(/Push|Pull/);
    const g6 = PG.generate(base({ tage: 6, level: 'einsteiger' }));
    expect(g6.plan.cycle.days).toHaveLength(5);
    expect(g6.plan.meta.tage_pro_woche).toBe(5);
    expect(g6.zusammenfassung.hinweise.some((h) => h.includes('6 Tage sind für Einsteiger nicht nötig'))).toBe(true);
    expect(PG.generate(base({ tage: 3, level: 'einsteiger' })).zusammenfassung.hinweise.some((h) => h.includes('A, B, A'))).toBe(true);
  });

  test('6 Tage, erfahren, 90 min, Kraft: Push/Pull/Beine zweimal, Kraft-Modus, Grundübungen überwiegend mit 4 Sätzen', () => {
    const g = PG.generate(base({ tage: 6, level: 'erfahren', zeit: 90, ziele: ['kraft'] }));
    expect(g.plan.goal).toBe('kraft');
    expect(g.plan.meta.split).toBe('ppl2');
    expect(g.plan.cycle.days).toHaveLength(6);
    const c = [...namesOf(g.plan)].filter((n) => PG.CATALOG[n].typ === 'C' && PG.CATALOG[n].pat !== 'core');
    expect(c.length).toBeGreaterThan(4);
    c.forEach((n) => { expect(g.plan.catalog[n].sets, n).toBeGreaterThanOrEqual(3); expect(g.plan.catalog[n].sets, n).toBeLessThanOrEqual(5); expect(g.plan.catalog[n].rest, n).toBe(180); });
    expect(c.filter((n) => g.plan.catalog[n].sets === 4).length / c.length).toBeGreaterThanOrEqual(0.5);
    expect(g.zusammenfassung.hinweise.some((h) => h.includes('Kraft-Modus'))).toBe(true);
  });

  test('wenig Zeit: 30 Minuten halten das Budget und nennen den Grund im Hinweis', () => {
    const g = PG.generate(base({ tage: 3, zeit: 30 }));
    g.plan.cycle.days.forEach((d, i) => expect(PG.estimateSeconds(PG.dayExercises(g.plan, i), g.plan.goal, g.plan.catalog)).toBeLessThanOrEqual(30 * 60 - 120));
    expect(g.plan.meta.hinweise.some((h) => h.startsWith('Zeit knapp'))).toBe(true);
  });

  test('Katalogeinträge: HOME_EX-Übungen als Heimübung mit Art, Studio-Übungen mit Schrittweite, Sätze und Pausen nach Modus', () => {
    const g = PG.generate(base({ tage: 4, level: 'erfahren', zeit: 75, ausstattung: 'beides' }));
    const cat = g.plan.catalog, M = PG.MODES[g.plan.goal];
    expect(cat['Goblet Squat']).toMatchObject({ grp: 'Beine', home: true, kind: 'db' });
    expect(cat['Klimmzug']).toMatchObject({ home: true, kind: 'bw' });
    expect(cat['Beinpresse'].home).toBeUndefined();
    expect(cat['Beinpresse'].step).toBe(5);
    expect(cat['Beinpresse'].rest).toBe(M.C.rest);
    expect(cat['Trizeps Pushdown Seil'].rest).toBe(M.I.rest);
    Object.keys(PG.CATALOG).filter((n) => PG.CATALOG[n].hx).forEach((n) => expect(cat[n], 'HOME_EX-Übung ' + n + ' fehlt im Katalog').toBeTruthy());
  });
});

/* ------------------------------------------------------------------ Teil 2: Web-Build ------------------------------------------------------------------ */

const PLAN_IN = { tage: 3, level: 'fortgeschritten', zeit: 60, ziele: ['muskelaufbau'], ausstattung: 'studio', einschraenkungen: [] };

test.describe('Werkzeuge und Plan speichern', () => {
  test('der Katalog im Build enthält alle Generator-Übungen, die Muskeltabelle stimmt mit EXMAP überein, Version und Matrix laufen im Browser', async ({ page }) => {
    const errors = await openApp(page);
    const r = await page.evaluate(({ exmap }) => {
      const PG = BL.plangen, bad = [];
      Object.keys(PG.CATALOG).forEach((n) => {
        if (!BL.exvis.names.includes(n)) bad.push('exvis: ' + n);
        if (JSON.stringify(BL.exvis.muscles[n]) !== JSON.stringify(exmap[n])) bad.push('Muskeln: ' + n);
      });
      const g = PG.generate({ tage: 4, level: 'erfahren', zeit: 75, ziele: ['muskelaufbau'], ausstattung: 'studio', einschraenkungen: [] });
      const w = PG.weeklyVolume(g.plan);
      Object.keys(g.plan.meta.volumen).forEach((m) => { if (Math.abs(w[m] - g.plan.meta.volumen[m].ist) > 0.06) bad.push('Volumen: ' + m); });
      return { bad, v: PG.VERSION, gen: g.plan.meta.generator };
    }, { exmap: EXMAP });
    expect(r.bad).toEqual([]);
    expect(r.v).toBe(1);
    expect(r.gen).toBe('plangen');
    expect(errors).toEqual([]);
  });

  test('planPrepare: cycle und meta werden übernommen, ungültige Varianten entfallen, ohne cycle entfällt der alte, die Sicherung enthält den bisherigen Plan', async ({ page }) => {
    const errors = await openApp(page);
    const r = await page.evaluate(async () => {
      const t = BL.tools.list().find((x) => x.name === 'save_training_plan'), s = await BL.store();
      const plan = {
        blocks: [{ grp: 'Brust', key: 'brust', rotate: [['Liegestütze'], ['Kurzhantel Bankdrücken']] }, { grp: 'Rücken', key: 'ruecken', rotate: [['Klimmzug']] }],
        cycle: { name: 'Test', days: [{ name: 'A', pick: { brust: 0, ruecken: 0 } }, { name: 'B', pick: { brust: 1, ruecken: 7, zzz: 0 } }, { name: 'X', pick: { zzz: 1 } }] },
        meta: { generator: 'andere', erstellt: '2026-01-01' }
      };
      const pv = await t.preview({ plan });
      const out1 = await t.execute({ plan });
      const d1 = (await s.doc('config/plan').get()).data();
      const noBackup = !(await s.doc('config/plan_backup').get()).exists;
      /* zweiter Plan ohne cycle und meta */
      const out2 = await t.execute({ plan: { blocks: [{ grp: 'Beine', rotate: [['Goblet Squat']] }] } });
      const d2 = (await s.doc('config/plan').get()).data();
      const bk = (await s.doc('config/plan_backup').get()).data();
      /* kaputter cycle */
      await t.execute({ plan: { blocks: [{ grp: 'Beine', key: 'beine', rotate: [['Goblet Squat']] }], cycle: { days: 'nein' }, meta: 'text' } });
      const d3 = (await s.doc('config/plan').get()).data();
      return { pv: pv.titel, out1, c1: d1.cycle, m1: d1.meta, noBackup, out2, c2: d2.cycle, m2: d2.meta, bkCycle: bk.plan.cycle, bkBlocks: bk.plan.blocks.length, c3: d3.cycle, m3: d3.meta };
    });
    expect(r.pv).toMatch(/2 Einheiten im Zyklus/);
    expect(r.out1.einheiten_im_zyklus).toBe(2);
    expect(r.c1.name).toBe('Test');
    expect(r.c1.days).toEqual([{ name: 'A', pick: { brust: 0, ruecken: 0 } }, { name: 'B', pick: { brust: 1 } }]);
    expect(r.m1).toMatchObject({ generator: 'andere', erstellt: '2026-01-01' });
    expect(r.noBackup).toBe(true);
    expect(r.out2.backup).toBe(true);
    expect(r.out2.einheiten_im_zyklus).toBeNull();
    expect(r.c2).toBeUndefined();
    expect(r.m2).toBeUndefined();
    expect(r.bkBlocks).toBe(2);
    expect(r.bkCycle.days).toHaveLength(2);
    expect(r.c3).toBeUndefined();
    expect(r.m3).toBeUndefined();
    expect(errors).toEqual([]);
  });

  test('generate_plan steht in der Werkzeugliste als schreibendes Werkzeug; check und preview weisen ungültige Angaben ab', async ({ page }) => {
    const errors = await openApp(page);
    const r = await page.evaluate(async () => {
      const t = BL.tools.list().find((x) => x.name === 'generate_plan');
      if (!t) return { da: false };
      const out = { da: true, mutates: t.mutates === true, req: t.inputSchema.required, props: Object.keys(t.inputSchema.properties), hasCheck: typeof t.check === 'function' };
      const err = async (f) => { try { await f(); return null; } catch (e) { return String(e.message || e); } };
      out.checkBad = await err(() => t.check({ tage: 9, level: 'einsteiger', zeit: 45, ziele: ['kraft'], ausstattung: 'studio' }));
      out.previewBad = await err(() => t.preview({ tage: 9, level: 'einsteiger', zeit: 45, ziele: ['kraft'], ausstattung: 'studio' }));
      out.checkOk = await err(() => t.check({ tage: 3, level: 'einsteiger', zeit: 45, ziele: ['kraft'], ausstattung: 'studio' }));
      const pv = await t.preview({ tage: 3, level: 'fortgeschritten', zeit: 60, ziele: ['muskelaufbau'], ausstattung: 'studio', einschraenkungen: ['knie'] });
      out.titel = pv.titel; out.zeilen = pv.zeilen; out.kind = pv.kind;
      out.planDavor = (await (await BL.store()).doc('config/plan').get()).exists;
      return out;
    });
    expect(r.da).toBe(true);
    expect(r.mutates).toBe(true);
    expect(r.req).toEqual(['tage', 'level', 'zeit', 'ziele', 'ausstattung']);
    expect(r.props).toEqual(expect.arrayContaining(['tage', 'level', 'zeit', 'ziele', 'schwerpunkt', 'ausstattung', 'einschraenkungen']));
    expect(r.hasCheck).toBe(true);
    expect(r.checkBad).toMatch(/tage/);
    expect(r.previewBad).toMatch(/ungültig/);
    expect(r.checkOk).toBeNull();
    expect(r.titel).toBe('Trainingsplan erzeugen: Ganzkörper A/B/C, 3 Tage');
    expect(r.zeilen[0]).toMatch(/^Modus Maingaining, 60 min je Einheit/);
    expect(r.zeilen.join('\n')).toContain('Ganzkörper A: ');
    expect(r.zeilen.join('\n')).toContain('Es gab noch keinen Plan.');
    expect(r.zeilen.join('\n')).toMatch(/ärztlich/);
    expect(r.zeilen.length).toBeLessThanOrEqual(40);
    expect(r.kind).toBe('plan');
    expect(r.planDavor).toBe(false);          // die Vorschau schreibt nichts
    expect(errors).toEqual([]);
  });

  test('ganze Matrix läuft durch planPrepare (Vorschau von generate_plan wirft nie)', async ({ page }) => {
    test.setTimeout(240000);
    const errors = await openApp(page);
    const r = await page.evaluate(async () => {
      const t = BL.tools.list().find((x) => x.name === 'generate_plan');
      const GZ = [['muskelaufbau'], ['kraft'], ['fettabbau', 'muskelaufbau'], ['gesundheit', 'ausdauer'], ['muskelaufbau', 'kraft', 'fettabbau', 'gesundheit', 'ausdauer']];
      const LIM = [[], ['schulter'], ['knie'], ['ruecken'], ['schulter', 'knie', 'ruecken']];
      let n = 0; const fail = [];
      for (const tage of [2, 3, 4, 5, 6]) for (const level of ['einsteiger', 'fortgeschritten', 'erfahren']) for (const zeit of [30, 45, 60, 75, 90])
        for (const ausstattung of ['studio', 'homegym', 'beides']) for (const ziele of GZ) for (const einschraenkungen of LIM) {
          const a = { tage, level, zeit, ziele, ausstattung, einschraenkungen };
          try { const pv = await t.preview(a); if (!pv.zeilen.length || pv.zeilen.length > 40) fail.push('Zeilen ' + JSON.stringify(a)); n++; } catch (e) { fail.push(JSON.stringify(a) + ' ' + e.message); }
        }
      return { n, fail: fail.slice(0, 5) };
    });
    expect(r.fail).toEqual([]);
    expect(r.n).toBe(5625);
    expect(errors).toEqual([]);
  });

  test('Speichern eines erzeugten Plans behält Gerätedaten vorhandener Übungen, ersetzt Sätze und Pausen, legt Sicherung und Trainingsprofil an', async ({ page }) => {
    const errors = await openApp(page);
    const r = await page.evaluate(async (inp) => {
      const s = await BL.store();
      await s.doc('config/plan').set({
        blocks: [{ grp: 'Beine', rotate: [['Beinpresse']] }],
        catalog: { Beinpresse: { grp: 'Beine', sets: 9, rest: 30, warm: 0, device: 'Gerät 7', stack: [10, 20, 30], step: 7.5, myo: true } },
        goal: 'erhalt', t: 1
      });
      const t = BL.tools.list().find((x) => x.name === 'generate_plan');
      const out = await t.execute(inp);
      const plan = (await s.doc('config/plan').get()).data();
      const prof = (await s.doc('config/trainingsprofil').get()).data();
      const bk = (await s.doc('config/plan_backup').get()).data();
      const g = BL.plangen.generate(inp);
      const tr = await BL.tools.list().find((x) => x.name === 'get_training').execute({});
      return { out, bp: plan.catalog.Beinpresse, goal: plan.goal, cycle: plan.cycle, meta: plan.meta, prof, bkGoal: bk.plan.goal, bkSets: bk.plan.catalog.Beinpresse.sets, gSets: g.plan.catalog.Beinpresse.sets, gRest: g.plan.catalog.Beinpresse.rest,
        trCycle: tr.plan && tr.plan.cycle, trGoal: tr.plan && tr.plan.goal, nBlocks: plan.blocks.length };
    }, PLAN_IN);
    expect(r.out).toMatchObject({ ok: true, backup: true, einheiten_im_zyklus: 3, split: 'Ganzkörper A/B/C', modus: 'Maingaining' });
    expect(r.out.hinweise.length).toBeGreaterThan(0);
    expect(r.bp).toMatchObject({ device: 'Gerät 7', stack: [10, 20, 30], step: 7.5, myo: true });
    expect(r.bp.sets).toBe(r.gSets);
    expect(r.bp.rest).toBe(r.gRest);
    expect(r.goal).toBe('maingaining');
    expect(r.cycle.days).toHaveLength(3);
    expect(r.nBlocks).toBeGreaterThan(3);
    expect(r.meta).toMatchObject({ generator: 'plangen', split: 'ganzkoerper_abc', tage_pro_woche: 3 });
    expect(r.meta.antworten).toMatchObject({ tage: 3, level: 'fortgeschritten', zeit: 60, ausstattung: 'studio' });
    expect(r.prof).toMatchObject({ v: 1, tage: 3, level: 'fortgeschritten', zeit: 60, ziele: ['muskelaufbau'], ausstattung: 'studio' });
    expect(typeof r.prof.t).toBe('number');
    expect(r.bkGoal).toBe('erhalt');
    expect(r.bkSets).toBe(9);
    expect(r.trCycle.days).toHaveLength(3);
    expect(r.trGoal).toBe('maingaining');
    expect(errors).toEqual([]);
  });

  test('BL.tools.savePlan speichert einen erzeugten Plan aus jeder Stichprobe der Matrix ohne Fehler', async ({ page }) => {
    const errors = await openApp(page);
    const r = await page.evaluate(async () => {
      const s = await BL.store(), res = [];
      for (const a of [
        { tage: 2, level: 'einsteiger', zeit: 30, ziele: ['gesundheit'], ausstattung: 'homegym', einschraenkungen: ['schulter', 'knie', 'ruecken'] },
        { tage: 4, level: 'erfahren', zeit: 90, ziele: ['kraft'], ausstattung: 'beides', einschraenkungen: [] },
        { tage: 6, level: 'fortgeschritten', zeit: 75, ziele: ['muskelaufbau', 'ausdauer'], ausstattung: 'studio', einschraenkungen: ['ruecken'] },
        { tage: 6, level: 'einsteiger', zeit: 60, ziele: ['fettabbau'], ausstattung: 'studio', einschraenkungen: [] }
      ]) {
        const g = BL.plangen.generate(a), out = await BL.tools.savePlan(g.plan), d = (await s.doc('config/plan').get()).data();
        res.push({ einheiten: out.einheiten_im_zyklus, cycle: d.cycle.days.length, blocks: d.blocks.length, split: d.meta.split, goal: d.goal });
      }
      return res;
    });
    expect(r.map((x) => [x.einheiten, x.cycle, x.split, x.goal])).toEqual([[2, 2, 'ganzkoerper_ab', 'einstieg'], [4, 4, 'ober_unter', 'kraft'], [6, 6, 'ppl2', 'maingaining'], [5, 5, 'ober_unter_gk', 'einstieg']]);
    r.forEach((x) => expect(x.blocks).toBeGreaterThan(2));
    expect(errors).toEqual([]);
  });

  test('Premium-Kennungen plan_generator, plan_ki_verfeinern und plan_varianten_plus sind kostenlos und freigeschaltet', async ({ page }) => {
    const errors = await openApp(page);
    const r = await page.evaluate(() => ['plan_generator', 'plan_ki_verfeinern', 'plan_varianten_plus'].map((id) => ({ id, da: !!BL.premium.FEATURES[id], tier: BL.premium.FEATURES[id] && BL.premium.FEATURES[id].tier, has: BL.premium.has(id), label: BL.premium.FEATURES[id] && BL.premium.FEATURES[id].label })));
    r.forEach((x) => { expect(x.da, x.id).toBe(true); expect(x.tier, x.id).toBe('free'); expect(x.has, x.id).toBe(true); expect(x.label.length, x.id).toBeGreaterThan(3); });
    expect(errors).toEqual([]);
  });
});

test.describe('Einstellungen', () => {
  test('die Premium-Liste in den Einstellungen nennt die drei Plan-Funktionen als kostenlos', async ({ page }) => {
    const errors = await openApp(page);
    await goTo(page, 'einstellungen');
    await expect(st(page).locator('#kiState')).not.toHaveText('…', { timeout: 10000 });
    for (const label of ['Plan-Assistent', 'Plan mit KI verfeinern', 'Zusätzliche Varianten']) {
      const row = st(page).locator('#prList .item', { hasText: label });
      await expect(row, label).toHaveCount(1);
      await expect(row.locator('.stamp')).toHaveText('kostenlos');
    }
    expect(errors).toEqual([]);
  });
});

test.describe('generate_plan im Coach', () => {
  test('der Coach schlägt den Plan als Karte vor: bis „Übernehmen“ wird nichts gespeichert, danach Plan, Zyklus und Trainingsprofil', async ({ page }) => {
    const errors = await openApp(page);
    await grantConsent(page);
    await setMock(page, [
      { toolCalls: [{ name: 'generate_plan', input: PLAN_IN }] },
      'Ich schlage einen Ganzkörperplan mit drei Einheiten vor.',
      'Der Plan ist gespeichert.'
    ]);
    await openCoach(page);
    await sendText(page, 'Erstelle mir einen Trainingsplan.');
    const card = co(page).locator('.prop[data-tool="generate_plan"]');
    await expect(card).toBeVisible({ timeout: 15000 });
    await expect(card).toHaveAttribute('data-status', 'offen');
    await expect(card).toContainText('Trainingsplan erzeugen');
    await expect(card).toContainText('Ganzkörper A');
    await idle(page);
    const before = await page.evaluate(async () => { const s = await BL.store(); return { plan: (await s.doc('config/plan').get()).exists, prof: (await s.doc('config/trainingsprofil').get()).exists }; });
    expect(before).toEqual({ plan: false, prof: false });
    await card.locator('[data-act="apply"]').click();
    await expect(co(page).locator('.prop[data-tool="generate_plan"]')).toHaveAttribute('data-status', 'uebernommen', { timeout: 15000 });
    const after = await page.evaluate(async () => {
      const s = await BL.store();
      const plan = (await s.doc('config/plan').get()).data(), prof = (await s.doc('config/trainingsprofil').get()).data();
      return { goal: plan.goal, days: plan.cycle.days.length, gen: plan.meta.generator, tage: prof.tage, level: prof.level, backup: (await s.doc('config/plan_backup').get()).exists };
    });
    expect(after).toEqual({ goal: 'maingaining', days: 3, gen: 'plangen', tage: 3, level: 'fortgeschritten', backup: false });
    expect(errors).toEqual([]);
  });
});
