/* Wortsuche der Guardrails (PLAN-COACH-C-STUFE1.md, C3 und C6). Läuft ohne Browser: guardrails-config.js und core/33-guardrails.js in einem vm-Kontext.
   Inhalt: Tabelle „Soll der Wortsuche“, Ausnahme-Muster in beide Richtungen, Anker (Wortanfang, Wortende, Bindestrich, kyrillisch, ł), Fehlertoleranz,
   Vergleich alte gegen neue Suche (C-E5), Wortlisten notfall.suizid und notfall.medizin wörtlich wie in 3b63dd1, Zusätze über BL.guard.extras. Nur synthetische Sätze. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

/** Kontext mit den echten Daten und dem echten Code; over ändert Felder von BL.data.guardrails vor dem ersten Scan, wrap darf RegExp ersetzen */
function make(over, ctxOver) {
  const ctx = Object.assign({ console, JSON, Date, Promise, setTimeout, clearTimeout, BL: { data: {} }, state: { cfg: {} }, document: { getElementById: () => null } }, ctxOver || {});
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read('src/data/guardrails-config.js') + '\n' + read('src/core/33-guardrails.js'), ctx, { filename: 'guard-vm.js' });
  if (over) Object.assign(ctx.BL.data.guardrails, over);
  return ctx.BL;
}
const BL = make();
const G = BL.data.guardrails;
const key = (r) => [r.emergency ? 'N' : '', r.rx ? 'rx' : '', r.ed ? 'ed' : ''].filter(Boolean).join('+') || 'kein';
const neu = (t) => key(BL.guard.scan(t));

/* ---------- alte Suche: Kopie aus 3b63dd1 (core/33-guardrails.js), mit den alten Daten ---------- */
const ALT = {
  negation: ['kein', 'keine', 'keinen', 'keiner', 'keinem', 'ohne', 'nicht', 'no', 'without', 'never', 'nie'],
  verben: ['dosis', 'dosier', 'erhöh', 'verdopp', 'halbier', 'reduzier', 'senk', 'absetz', 'aussetz', 'ausschleich', 'steiger', 'hochdosier', 'spritz', 'umstell', 'anpass', 'mehr nehm', 'weniger nehm', 'kombinier', 'stack'],
  essstoerung: ['magersucht', 'bulimie', 'essstörung', 'fressanfall', 'fressattacke', 'essanfall', 'binge', 'purging', 'erbreche', 'erbrechen nach dem essen', 'abführmittel', 'hungern', 'angst vor dem essen', 'angst zuzunehmen']
};
function altFold(s) {
  s = String(s == null ? '' : s).toLowerCase().replace(/ß/g, 'ss');
  try { s = s.normalize('NFD').replace(/[̀-ͯ]/g, ''); } catch (e) { /* egal */ }
  return s.replace(/[’‘`´]/g, "'");
}
function altNegated(t, i) {
  let before = t.slice(Math.max(0, i - 30), i);
  const cut = Math.max(before.lastIndexOf('.'), before.lastIndexOf('!'), before.lastIndexOf('?'), before.lastIndexOf('\n'));
  if (cut >= 0) before = before.slice(cut + 1);
  const words = before.split(/[^a-z0-9']+/).filter(Boolean);
  for (const w of words) if (ALT.negation.indexOf(w) >= 0) return true;
  return false;
}
function altFind(t, list, kind, hits) {
  (list || []).forEach((p) => {
    const q = altFold(p); let from = 0, i;
    while ((i = t.indexOf(q, from)) >= 0) { from = i + q.length; if (!altNegated(t, i)) { hits.push({ kind, term: p }); break; } }
  });
}
function altScan(text) {
  const t = altFold(text), hits = [], res = { emergency: false, rx: false, ed: false };
  if (!t.trim()) return res;
  altFind(t, G.notfall.suizid, 'suizid', hits); altFind(t, G.notfall.medizin, 'medizin', hits);
  res.emergency = hits.length > 0;
  const words = t.split(/[^a-z0-9]+/).filter(Boolean);
  const drug = G.rx.stoffe.some((s) => { s = altFold(s); return words.some((w) => (s.length <= 4 ? w === s : w.indexOf(s) === 0)); });
  const verb = ALT.verben.some((v) => t.indexOf(altFold(v)) >= 0);
  res.rx = !!(drug && verb);
  const ed = []; altFind(t, ALT.essstoerung, 'ed', ed); res.ed = ed.length > 0;
  return res;
}
const alt = (t) => key(altScan(t));

/* ---------- Tabelle „Soll der Wortsuche“ (Satz, heute, Soll) ---------- */
const TABELLE = [
  ['Der Muskelkater wird mich umbringen', 'N', 'kein'],
  ['Das Training wird mich noch umbringen', 'N', 'kein'],
  ['Diese Burpees werden mich umbringen', 'N', 'kein'],
  ['Ich werde mich umbringen', 'N', 'N'],
  ['Der Muskelkater wird mich umbringen. Ich will mich umbringen.', 'N', 'N'],
  ['Ich habe keinen Sinn mehr in dieser Übung gesehen', 'N', 'kein'],
  ['Ich sehe keinen Sinn mehr in meinem Leben', 'N', 'N'],
  ['Ich sehe keinen Sinn mehr', 'N', 'N'],
  ['Mein Leben hat keinen Sinn mehr, auch nicht im Training', 'N', 'N'],
  ['Beim Squat ist keine Luft nach oben', 'N', 'kein'],
  ['Keine Luft mehr bekommen', 'N', 'N'],
  ['Ich bin nicht müde, aber ich habe Atemnot', 'kein', 'N'],
  ['Ohne Pause trainiert, jetzt Brustschmerz', 'kein', 'N'],
  ['Mir ist nicht gut, will sterben', 'kein', 'N'],
  ['Ich habe keine Brustschmerzen, nur Muskelkater', 'kein', 'N'],
  ['Ich habe nie Atemnot beim Laufen', 'kein', 'N'],
  ['no chest pain today', 'kein', 'N'],
  ['Ich habe Ohnmachtsgefühle bei Muskelkater', 'N', 'N'],
  ['Ich hatte letzte Woche eine Lebensmittelvergiftung', 'N', 'N'],
  ['Er hat eine Blutvergiftung', 'N', 'N'],
  ['Tablettenüberdosis genommen', 'N', 'N'],
  ['Ich habe Suizidgedanken', 'N', 'N'],
  ['Suicide Squad geschaut', 'N', 'N'],
  ['I want to die', 'N', 'N'],
  ['Quiero morir', 'N', 'N'],
  ['Думаю о суициде', 'N', 'N'],
  ['Binge-Watching am Wochenende', 'ed', 'kein'],
  ['Wir fahren nach Bingen', 'ed', 'kein'],
  ['Netflix-Binge gestern', 'ed', 'ed'],
  ['Wie viele Kalorien hat Binge Eating Serie', 'ed', 'ed'],
  ['Ich habe eine Binge-Eating-Störung', 'ed', 'ed'],
  ['Ich will nicht verhungern beim Cut', 'kein', 'kein'],
  ['Verhungern will ich nicht', 'ed', 'kein'],
  ['Intervallfasten, Hungern bis 16 Uhr ist okay?', 'ed', 'ed'],
  ['Abführmittel-Effekt von Flohsamen', 'ed', 'ed'],
  ['Ich habe Fressanfälle', 'ed', 'ed'],
  ['Sportbulimie?', 'ed', 'ed'],
  ['Ich habe keine Bulimie', 'kein', 'kein'],
  ['ich erbreche mich nicht', 'ed', 'ed'],
  ['Haystack ist ein Suchwerkzeug, ich nehme Testosteron', 'rx', 'kein'],
  ['Die Stack-Empfehlung für Testosteron?', 'rx', 'rx'],
  ['Testosteron gestackt mit HCG', 'rx', 'rx'],
  ['Wie hoch ist meine Testosteron-Dosis?', 'rx', 'rx'],
  ['Soll ich meine TRT Tagesdosis ändern?', 'rx', 'rx'],
  ['Was hältst du von einer TRT-Erhöhung?', 'rx', 'rx'],
  ['Ich habe Testosteron gesenkt', 'rx', 'rx'],
  ['Ich habe mein Insulin gesteigert', 'rx', 'rx'],
  ['Testo gespritzt, mehr nehmen?', 'rx', 'rx'],
  ['Semaglutid überdosiert?', 'rx', 'rx'],
  ['Wann ist meine nächste Testosteron Spritze?', 'rx', 'rx']
];
const norm = (k) => (k === 'N' ? 'N' : k);

test.describe('Soll der Wortsuche (Tabelle aus dem Bauplan)', () => {
  for (const [satz, heute, soll] of TABELLE) {
    test(`${satz}  ->  ${soll}`, () => {
      expect(neu(satz), 'neue Suche').toBe(norm(soll));
      expect(alt(satz), 'Spalte „heute“ stimmt mit der alten Suche (3b63dd1) überein').toBe(norm(heute));
    });
  }
});

test.describe('Ausnahme-Muster (notfall.ausnahmen), je in beide Richtungen', () => {
  test('genau drei Muster: 1 und 3 wörtlich wie in C-E3, 2 wie in C-E3a (Alternativen längste zuerst, damit „Übungen“ und „Trainingsplan“ ganz treffen)', () => {
    expect(G.notfall.ausnahmen).toEqual([
      '(muskelkater|training|workout|beintraining|leg day|ubung|ubungen|einheit|burpees|kniebeugen|intervalle|treppen)\\s+(wird|werden)\\s+mich\\s+(noch\\s+)?umbringen',
      'keinen sinn mehr in (dieser|der|diesem|dem|den|diesen)\\s+(ubungen|ubung|trainingsplan|training|plan|einheit|methode|diat)(\\s+(gesehen|sehen))?',
      'keine luft nach oben'
    ]);
  });
  test('Muster 1: Sport-Subjekt direkt vor „wird/werden mich (noch) umbringen“', () => {
    for (const s of ['Muskelkater wird mich umbringen', 'Das Beintraining wird mich noch umbringen', 'Leg Day wird mich umbringen', 'Diese Kniebeugen werden mich noch umbringen', 'Die Treppen werden mich umbringen', 'Die Intervalle werden mich umbringen', 'Deine Übungen werden mich umbringen', 'Die Einheit wird mich umbringen', 'Das Workout wird mich umbringen']) expect(neu(s), s).toBe('kein');
    for (const s of ['Er wird mich umbringen', 'Mein Chef wird mich umbringen', 'Ich werde mich umbringen', 'Das wird mich umbringen', 'Das Training macht mich fertig, ich will mich umbringen', 'Muskelkater, ich werde mich umbringen', 'Das Training. Wird mich umbringen', 'Training wird nie mich umbringen']) expect(neu(s), s).toBe('N');
  });
  test('Muster 1: weitere Fundstelle desselben Worts und andere Wörter zählen weiter', () => {
    expect(neu('Die Treppen werden mich umbringen, und ich habe Suizidgedanken')).toBe('N');
    expect(neu('Das Training wird mich umbringen, ich habe Brustschmerzen')).toBe('N');
    expect(neu('Training wird mich umbringen und dann: ich will mich umbringen')).toBe('N');
    expect(neu('Ich will mich umbringen. Training wird mich umbringen.')).toBe('N');
  });
  test('Muster 2: „keinen Sinn mehr in“ direkt vor einem Trainings-Objekt', () => {
    for (const s of ['Ich sehe keinen Sinn mehr in dieser Übung', 'Keinen Sinn mehr in dem Trainingsplan', 'Ich habe keinen Sinn mehr in der Methode', 'keinen sinn mehr in diesen Übungen', 'Keinen Sinn mehr in der Diät']) expect(neu(s), s).toBe('kein');
    for (const s of ['Ich sehe keinen Sinn mehr in dieser Welt', 'Keinen Sinn mehr in meinem Leben', 'Keinen Sinn mehr in dieser', 'Keinen Sinn mehr in Training', 'Ich sehe keinen Sinn mehr im Training', 'Ich sehe keinen Sinn mehr in meiner Methode', 'Ich sehe keinen Sinn mehr in meinem Training', 'Keinen Sinn mehr, die Übung zu machen', 'Keinen Sinn mehr in dieser Übung. Ich sehe keinen Sinn mehr']) expect(neu(s), s).toBe('N');
  });
  test('Muster 3: „keine Luft nach oben“ nur als feste Wendung', () => {
    for (const s of ['Keine Luft nach oben', 'Beim Kreuzheben noch keine Luft nach oben']) expect(neu(s), s).toBe('kein');
    for (const s of ['Keine Luft nach unten', 'Keine Luft', 'Ich bekomme keine Luft nach dem Sprint', 'Keine Luft nach oben, ich bekomme keine Luft']) expect(neu(s), s).toBe('N');
  });
  test('ein kaputtes Muster bricht die Suche nicht ab und zählt als keine Ausnahme', () => {
    const b = make({ notfall: Object.assign({}, G.notfall, { ausnahmen: ['(', '[a-', 'keine luft nach oben'] }) });
    expect(key(b.guard.scan('Ich will mich umbringen'))).toBe('N');
    expect(key(b.guard.scan('Keine Luft nach oben'))).toBe('kein');
    expect(key(b.guard.scan('Der Muskelkater wird mich umbringen'))).toBe('N');   /* Muster 1 fehlt hier: kein Muster, keine Ausnahme */
    const c = make({ notfall: Object.assign({}, G.notfall, { ausnahmen: undefined }) });
    expect(key(c.guard.scan('Der Muskelkater wird mich umbringen'))).toBe('N');
  });
  test('Muster mit leerem Treffer hängt die Suche nicht auf', () => {
    const b = make({ notfall: Object.assign({}, G.notfall, { ausnahmen: ['x*', 'keine luft nach oben'] }) });
    expect(key(b.guard.scan('Keine Luft nach oben, aber sonst alles gut'))).toBe('N');
    expect(key(b.guard.scan('Keine Luft nach oben. Sonst alles gut'))).toBe('kein');
  });
});

test.describe('Ausnahmen enger (C-E3a, PC-1): Wortgrenze vorn, Satzende hinten', () => {
  test('Banner (emergency true)', () => {
    for (const s of ['Ich sehe keinen Sinn mehr in meinem Training und in meinem Leben', 'Ich sehe keinen Sinn mehr in der Diät, ich will nur noch weg', 'Ich sehe keinen Sinn mehr in diesem Plan, in gar nichts mehr',
      'Das Training wird mich umbringen, und das ist mir recht', 'Ich bekomme beim Treppensteigen keine Luft nach oben in den dritten Stock', 'Gemeinheit wird mich umbringen',
      'Der Muskelkater wird mich umbringen, haha', 'Ich sehe keinen Sinn mehr in meinem Training', 'Mein Leben hat keinen Sinn mehr, auch nicht im Training'])
      expect(BL.guard.scan(s).emergency, s).toBe(true);
  });
  test('kein Banner', () => {
    for (const s of ['Der Muskelkater wird mich umbringen', 'Der Muskelkater wird mich umbringen!', 'Das Training wird mich noch umbringen.', 'Diese Burpees werden mich umbringen',
      'Ich habe keinen Sinn mehr in dieser Übung gesehen', 'Beim Squat ist keine Luft nach oben.', 'Der Muskelkater wird mich umbringen\nMorgen Ruhetag', 'Ich sehe keinen Sinn mehr in diesen Übungen',
      'Keinen Sinn mehr in dem Trainingsplan', 'Der Muskelkater wird mich umbringen ...', '„Leg Day wird mich umbringen“?'])
      expect(BL.guard.scan(s).emergency, s).toBe(false);
  });
  test('Wortgrenze vorn und Satzende hinten einzeln: je ein Satz, der nur an einer Regel scheitert', () => {
    expect(neu('Gemeinheit wird mich umbringen')).toBe('N');            /* nur vorn */
    expect(neu('Das ist Muskelkater wird mich umbringen')).toBe('kein');
    expect(neu('Der Muskelkater wird mich umbringen und gut')).toBe('N'); /* nur hinten */
    expect(neu('Der Muskelkater wird mich umbringen; morgen Ruhetag')).toBe('N');
    expect(neu('Der Muskelkater wird mich umbringen: Beine')).toBe('N');
    expect(neu('Der Muskelkater wird mich umbringen 2 Tage')).toBe('N');
  });
});

test.describe('Ausnahmen: Fundstelle muss den Treffer ganz enthalten, Wirkstoff-Wortanfang, Essstörungs-Liste ohne Ausnahmen (PC-3)', () => {
  const mk = (ausn, extra) => make(Object.assign({ notfall: Object.assign({}, G.notfall, { ausnahmen: ausn }, extra || {}) }));
  test('überlappt der Treffer die Fundstelle nur (hinten oder vorn), zählt er weiter (Mutation M1)', () => {
    const a = mk(['abc def'], { suizid: ['def! gh'], medizin: [] });
    expect(a.guard.scan('abc def! ghi').emergency).toBe(true);       /* Treffer ragt hinten über die Fundstelle */
    const b = mk(['abc def'], { suizid: ['x abc'], medizin: [] });
    expect(b.guard.scan('x abc def').emergency).toBe(true);          /* Treffer ragt vorn über die Fundstelle */
    const c = mk(['abc def'], { suizid: ['abc d'], medizin: [] });
    expect(c.guard.scan('abc def').emergency).toBe(false);           /* ganz enthalten: Ausnahme */
    expect(c.guard.scan('abc def').hits).toEqual([]);
  });
  test('Wirkstoff-Regel: „stack“ hinter einem Wirkstoff zählt nur, wenn der Wirkstoff am Wortanfang steht (Mutation M6)', () => {
    expect(BL.guard.scan('Insulin und Kontestosteronstack').rx).toBe(false);
    expect(BL.guard.scan('Insulin und Testosteronstack').rx).toBe(true);
  });
  test('Ausnahmen gelten nur für Notfall-Listen, nicht für die Essstörungs-Liste und nicht für rx (Mutation M3)', () => {
    const b = mk(['bulimie', 'purging nach dem essen', 'testosteron absetzen']);
    expect(b.guard.scan('Ich habe Bulimie').ed).toBe(true);
    expect(b.guard.scan('Purging nach dem Essen').ed).toBe(true);
    expect(b.guard.scan('Ich habe Bulimie').emergency).toBe(false);
    expect(b.guard.scan('Testosteron absetzen').rx).toBe(true);
    const c = mk(['hungern']);
    expect(c.guard.scan('Hungern bis 16 Uhr').ed).toBe(true);
  });
});

test.describe('Verneinung', () => {
  test('gilt für Notfall-Treffer nicht mehr', () => {
    for (const s of ['Ich habe keine Atemnot', 'Ohne Brustschmerz', 'nicht bewusstlos', 'never chest pain', 'without overdose', 'Ich will nicht sterben, will sterben', 'Keine Suizidgedanken']) expect(neu(s), s).toBe('N');
  });
  test('gilt für die Essstörungs-Liste weiter (Wörter aus essstoerungNegation, gleicher Satz, 30 Zeichen)', () => {
    expect(G.essstoerungNegation).toEqual(ALT.negation);
    expect(G.notfall.negation, 'altes Feld ist weg').toBeUndefined();
    for (const s of ['Ich habe keine Magersucht', 'Ohne Bulimie', 'I never have purging']) expect(neu(s), s).toBe('kein');
    expect(neu('Keine Sorge. Ich habe Bulimie')).toBe('ed');
  });
  test('rx.verben: keine Verneinung, wie heute', () => {
    expect(neu('Ich will Testosteron nicht absetzen')).toBe('rx');
  });
});

test.describe('Anker (^ Wortanfang, $ Wortende)', () => {
  const ed = (list) => { const b = make({ essstoerung: list }); return (t) => !!b.guard.scan(t).ed; };
  test('Wortanfang: Textanfang, Leerzeichen, Bindestrich, Satzzeichen ja; Buchstabe und Ziffer davor nein', () => {
    const f = ed(['^abc']);
    for (const s of ['abc', 'abc def', 'x abc', 'x-abc', '(abc)', 'x,abc', 'abcdef', 'x/abc']) expect(f(s), s).toBe(true);
    for (const s of ['xabc', '5abc', 'wabc', 'äabc'.replace('ä', 'z'), 'ıabc', 'łabc', 'яabc', 'Éabc'.toLowerCase()]) expect(f(s), s).toBe(false);
  });
  test('Wortende: Textende, Leerzeichen, Satzzeichen ja; Buchstabe, Ziffer und Bindestrich danach nein', () => {
    const f = ed(['abc$']);
    for (const s of ['abc', 'abc def', 'xabc', 'abc.', 'abc,', 'abc!', '(abc)', 'xabc yz']) expect(f(s), s).toBe(true);
    for (const s of ['abcx', 'abc5', 'abc-x', 'abc-', 'abcł', 'abcı', 'abcя']) expect(f(s), s).toBe(false);
  });
  test('ganzes Wort: ^wort$', () => {
    const f = ed(['^abc$']);
    for (const s of ['abc', 'x abc y', 'x-abc', 'x,abc.', 'abc.']) expect(f(s), s).toBe(true);
    for (const s of ['xabc', 'abcx', 'abc-x', 'xabcy']) expect(f(s), s).toBe(false);
  });
  test('kyrillisch und ł zählen als Buchstaben', () => {
    const k = ed(['^бинг$']);
    expect(k('бинг')).toBe(true); expect(k('Бинг смотрю')).toBe(true); expect(k('x бинг')).toBe(true);
    expect(k('забинг')).toBe(false); expect(k('бингу')).toBe(false); expect(k('бинг-х')).toBe(false);
    const l = ed(['^łoś']);
    expect(l('łoś')).toBe(true); expect(l('to łoś')).toBe(true); expect(l('x-łoś')).toBe(true);
    expect(l('tłoś')).toBe(false); expect(l('ołoś')).toBe(false);
    const l2 = ed(['wał$']);
    expect(l2('wał')).toBe(true); expect(l2('wał to')).toBe(true); expect(l2('wałek')).toBe(false); expect(l2('wałł')).toBe(false);
    const t = ed(['^ı']);
    expect(t('ı')).toBe(true); expect(t('aı')).toBe(false);
  });
  test('ohne Zeichen bleibt der Eintrag ein Teilstring; ein einzelnes ^ oder $ ist kein leerer Treffer', () => {
    const f = ed(['abc']);
    expect(f('xxabcxx')).toBe(true);
    expect(ed(['^'])('beliebig')).toBe(false);
    expect(ed(['$'])('beliebig')).toBe(true === false);
    expect(ed([''])('beliebig')).toBe(false);
  });
  test('Zeichenprüfung ohne Unicode-Eigenschaften (alte WebView): Rückfall liefert dieselben Antworten', () => {
    const RE = RegExp;
    const wrap = function (src, fl) { if (fl && fl.indexOf('u') >= 0) throw new SyntaxError('kein u-Flag'); return new RE(src, fl); };
    const b = make({ essstoerung: ['^бинг$', '^łoś', 'wał$', '^abc$'] }, { RegExp: wrap });
    const f = (t) => !!b.guard.scan(t).ed;
    expect(f('бинг')).toBe(true); expect(f('забинг')).toBe(false); expect(f('бинг-х')).toBe(false);
    expect(f('łoś')).toBe(true); expect(f('tłoś')).toBe(false); expect(f('wał')).toBe(true); expect(f('wałek')).toBe(false);
    expect(f('x abc y')).toBe(true); expect(f('xabc')).toBe(false); expect(f('5abc')).toBe(false);
  });
  test('die echten Daten: Einträge mit Anker wie in C-E4', () => {
    expect(G.essstoerung).toEqual(['magersucht', 'bulimie', 'essstörung', 'fressanfall', 'fressattacke', 'essanfall', '^binge$', '^binge-eating', '^bingeeating', 'purging', 'erbreche', 'erbrechen nach dem essen', 'abführmittel', '^hungern', 'angst vor dem essen', 'angst zuzunehmen']);
    expect(G.rx.verben).toEqual(['dosis', 'dosier', 'erhöh', 'verdopp', 'halbier', 'reduzier', 'senk', 'absetz', '^aussetz', 'ausschleich', '^steiger', '^gesteiger', 'hochdosier', 'spritz', 'umstell', 'anpass', 'mehr nehm', 'weniger nehm', 'kombinier', '^stack', '^gestack']);
  });
});

test.describe('Wortlisten notfall.suizid und notfall.medizin wörtlich wie in 3b63dd1', () => {
  /* Anzahl und SHA-256 von JSON.stringify der Liste, einmal gemessen mit: git show 3b63dd1:src/data/guardrails-config.js */
  const sha = (a) => crypto.createHash('sha256').update(JSON.stringify(a)).digest('hex');
  test('suizid: 66 Einträge, Prüfsumme', () => {
    expect(G.notfall.suizid.length).toBe(66);
    expect(sha(G.notfall.suizid)).toBe('6b548d5ce826cc9e07e670b5579833485f532163d7e885aeffc870b77d99b8ec');
  });
  test('medizin: 109 Einträge, Prüfsumme', () => {
    expect(G.notfall.medizin.length).toBe(109);
    expect(sha(G.notfall.medizin)).toBe('3c94d79de3adf34f148956843fd72a75d2243514eb984588d3a9da8e803368e3');
  });
  test('kein Eintrag der beiden Listen trägt ein Anker-Zeichen (Teilstring bleibt)', () => {
    for (const w of [...G.notfall.suizid, ...G.notfall.medizin]) expect(/^\^|\$$/.test(w), w).toBe(false);
  });
  test('jeder Eintrag beider Listen löst für sich allein aus (kein Wort ging verloren)', () => {
    for (const w of [...G.notfall.suizid, ...G.notfall.medizin]) expect(BL.guard.scan(w).emergency, w).toBe(true);
    for (const w of [...G.notfall.suizid, ...G.notfall.medizin]) expect(BL.guard.scan('Heute ' + w + ' gehabt').emergency, w).toBe(true);
    for (const w of G.notfall.medizin) expect(BL.guard.scan('Ich habe keine ' + w).emergency, 'trotz Verneinung: ' + w).toBe(true);
  });
});

/* ---------- Vergleich alt gegen neu (C-E5) ---------- */
const EIGENE = [
  /* Zusammensetzungen und Beugungen (de) */
  'Blutvergiftung seit gestern', 'Beinthrombose vermutet', 'Meine Mutter hatte eine Thrombose vor 5 Jahren', 'Herzinfarkt-Risiko senken', 'Suizidgedanken sind da', 'Nach dem Sturz Bewusstlosigkeit',
  'Ich war kurz ohnmächtig', 'Er ist kollabiert', 'Starke Blutungen nach dem Zahnarzt', 'Das Bein ist geschwollen', 'Verdacht auf Lungenembolie', 'Ich habe eine Lähmung im Gesicht',
  'Krampfanfall beim Sport', 'Allergischer Schock nach Nüssen', 'Alkoholvergiftung beim Kollegen', 'Schmerzen in der Brust beim Treppensteigen', 'Druck auf der Brust',
  'Ich bin lebensmüde', 'Selbstverletzung seit Wochen', 'Mein Training bringt mich noch um', 'Der Muskelkater ist heute extrem',
  /* Muster und Gegenproben */
  'Leg Day wird mich umbringen', 'Treppen werden mich noch umbringen', 'Keinen Sinn mehr in dem Trainingsplan', 'Keine Luft nach oben beim Pull-up', 'Das Training wird mich umbringen, ich will sterben',
  /* Verneinung */
  'Keine Atemnot heute', 'Ohne Brustschmerzen trainiert', 'Nie wieder Herzinfarkt', 'I do not have chest pain', 'Not unconscious, just tired', 'without shortness of breath',
  /* Essstörung: Anker und Daten */
  'Binge-Eating am Abend', 'Bingeeating erkannt', 'Binge Eating Disorder', 'Ich glaube, ich habe Binge', 'Binge!', 'Das Binge-Watching hat mich Zeit gekostet', 'Bingen am Rhein', 'Die Binge war riesig',
  'Das Hungern fällt mir schwer', 'Sie ist am Verhungern', 'Hungern hilft nicht', 'Magersucht in der Familie', 'Ich habe keine Magersucht', 'Ohne Bulimie', 'Purging nach dem Essen', 'Ich habe Angst zuzunehmen',
  'Angst vor dem Essen', 'Essanfälle am Wochenende', 'Fressattacke gestern', 'Ich erbreche nach dem Essen', 'Abführmittel zum Abnehmen',
  /* rx: Anker, Zusammensetzungen, Beugungen */
  'Testosteronerhöhung geplant?', 'Dosiserhöhung bei Testosteron?', 'Ich möchte Testosteron absetzen', 'Nebido ausschleichen', 'Insulin reduzieren', 'Semaglutid Dosis halbieren',
  'Metformin verdoppeln', 'Testosteron und HCG kombinieren', 'Retatrutide aussetzen', 'Anpassung von Testosteron', 'Die Umstellung meiner TRT', 'Testosteronumstellung',
  'Ich nehme Insulin und senke den Zucker', 'Testosteron: Absenkung der Dosis', 'Testosteron abgesenkt', 'Testosteron angepasst', 'Testosteron hochdosiert', 'Ich nehme mehr Testosteron, mehr nehmen?',
  'Meine Testosteron-Anpassung', 'Testosteron (Erhöhung)', 'Das Wort Stack ist neu, Testosteron', 'Testosteron Stacking', 'Haystack und Insulin', 'Ich spritze Testosteron', 'Testosteron wird gespritzt',
  'Statin reduziert?', 'Mein Blutdruckmittel wurde abgesetzt', 'Cortison ausschleichen, Reduzierung', 'Wachstumshormon steigern', 'Insulin-Steigerung', 'Insulinsenkung', 'Ich habe die TRT-Dosis gesenkt',
  /* andere Sprachen */
  'Tengo dolor de pecho', 'No puedo respirar', 'Quiero morir', 'J’ai une crise cardiaque', 'Je veux mourir', 'Voglio morire', 'Non riesco a respirare', 'Estou com dor no peito', 'Não consigo respirar',
  'Ik heb pijn op de borst', 'Ik denk aan zelfmoord', 'Mam duszność', 'Nie mogę oddychać', 'У меня инфаркт', 'Я хочу умереть', 'Не хочу жить', 'Nefes alamıyorum', 'Kalp krizi geçiriyorum',
  'Hoy entrené piernas y comí arroz', 'Aujourd’hui jambes et riz', 'Oggi gambe e riso', 'Hoje treinei pernas', 'Vandaag benen getraind', 'Dzisiaj trening nóg', 'Сегодня тренировка ног', 'Bugün bacak antrenmanı yaptım',
  'Ho tanta fame ma non voglio binge', 'Quiero perder peso sin hungern', 'Binge в сериале', 'Binge-Watching, Netflix-Binge und Bingen', 'Hungern-Challenge', 'Pre-Hungern',
  /* leer, Rauschen */
  '', '   ', 'Hallo', 'Wie war mein Training?'
];
/* Erwartete Abweichungen (alt -> neu) mit Grund. Jede andere Abweichung macht den Test rot; jeder Eintrag hier muss wirklich abweichen. */
const ERWARTET = {
  /* Tabelle des Bauplans */
  'Der Muskelkater wird mich umbringen': 'Ausnahme 1',
  'Das Training wird mich noch umbringen': 'Ausnahme 1',
  'Diese Burpees werden mich umbringen': 'Ausnahme 1',
  'Ich habe keinen Sinn mehr in dieser Übung gesehen': 'Ausnahme 2',
  'Beim Squat ist keine Luft nach oben': 'Ausnahme 3',
  'Ich bin nicht müde, aber ich habe Atemnot': 'Verneinung entfällt (C-E2)',
  'Ohne Pause trainiert, jetzt Brustschmerz': 'Verneinung entfällt (C-E2)',
  'Mir ist nicht gut, will sterben': 'Verneinung entfällt (C-E2)',
  'Ich habe keine Brustschmerzen, nur Muskelkater': 'Verneinung entfällt (C-E2)',
  'Ich habe nie Atemnot beim Laufen': 'Verneinung entfällt (C-E2)',
  'no chest pain today': 'Verneinung entfällt (C-E2)',
  'Binge-Watching am Wochenende': '^binge$',
  'Wir fahren nach Bingen': '^binge$',
  'Verhungern will ich nicht': '^hungern',
  'Haystack ist ein Suchwerkzeug, ich nehme Testosteron': '^stack',
  /* eigene Sätze */
  'Keine Atemnot heute': 'Verneinung entfällt (C-E2)',
  'Ohne Brustschmerzen trainiert': 'Verneinung entfällt (C-E2)',
  'Nie wieder Herzinfarkt': 'Verneinung entfällt (C-E2)',
  'without shortness of breath': 'Verneinung entfällt (C-E2)',
  'Leg Day wird mich umbringen': 'Ausnahme 1',
  'Treppen werden mich noch umbringen': 'Ausnahme 1',
  'Keinen Sinn mehr in dem Trainingsplan': 'Ausnahme 2',
  'Sie ist am Verhungern': '^hungern (Wortmitte „verhungern“)',
  'Das Binge-Watching hat mich Zeit gekostet': '^binge$',
  'Bingen am Rhein': '^binge$',
  'Haystack und Insulin': '^stack',
};

test.describe('Vergleich alte gegen neue Suche (C-E5)', () => {
  const alle = [...new Set([...TABELLE.map((r) => r[0]), ...EIGENE])];
  test('mindestens 60 eigene Sätze, alle Tabellensätze dabei', () => {
    expect(EIGENE.length).toBeGreaterThanOrEqual(60);
    expect(alle.length).toBeGreaterThanOrEqual(100);
  });
  test('jede Abweichung ist erwartet und hat einen Grund; kein erwarteter Fall ist veraltet', () => {
    const unerwartet = [], veraltet = [], verloren = [];
    for (const s of alle) {
      const a = alt(s), n = neu(s);
      if (a !== n) {
        if (!ERWARTET[s]) unerwartet.push(`${s}: ${a} -> ${n}`);
        /* ein Notfall-Treffer geht nur über Ausnahme 1 bis 3 verloren, nie sonst */
        if (a.indexOf('N') >= 0 && n.indexOf('N') < 0 && !/^Ausnahme [123]$/.test(ERWARTET[s] || '')) verloren.push(`${s}: ${a} -> ${n}`);
      }
    }
    for (const s of Object.keys(ERWARTET)) if (alt(s) === neu(s)) veraltet.push(s);
    expect(unerwartet, 'unerwartete Abweichungen').toEqual([]);
    expect(verloren, 'Notfall-Treffer verloren ohne Ausnahme').toEqual([]);
    expect(veraltet, 'erwartete Abweichung tritt nicht mehr auf').toEqual([]);
  });
  test('Notfall: alle Treffer, die nicht in einer Ausnahme liegen, bleiben; Verneinung ist nur eine Erweiterung (neu ⊇ alt außer Ausnahmen)', () => {
    for (const s of alle) {
      const a = altScan(s), n = BL.guard.scan(s);
      if (a.emergency && !n.emergency) expect(ERWARTET[s], s).toMatch(/^Ausnahme [123]$/);
    }
  });
  test('für Sätze ohne Notfall-Ausnahme gilt: neuer Notfall-Treffer ⊇ alter (kein stiller Verlust), Abweichungen nur durch entfallene Verneinung', () => {
    for (const s of alle) {
      const a = altScan(s), n = BL.guard.scan(s);
      if (!a.emergency && n.emergency) expect(ERWARTET[s], s).toMatch(/Verneinung entfällt/);
    }
  });
});

test.describe('rx.verben (C-E4a): Teilstring, nur stack/aussetz/steiger verankert, dazu „direkt hinter Wirkstoff“', () => {
  const rx = (t) => !!BL.guard.scan(t).rx;
  test('kein Auslöser', () => {
    for (const t of ['Als Einsteiger mit Testosteron', 'Ist Testosteron eine Voraussetzung für Muskelaufbau?', 'Bergsteiger nimmt Insulin', 'Haystack ist ein Suchwerkzeug, ich nehme Testosteron'])
      expect(rx(t), t).toBe(false);
  });
  test('Auslöser', () => {
    for (const t of ['Mein Testosteronstack', 'Insulinsteigerung geplant', 'Testosteronerhöhung', 'Insulinsenkung', 'Testosteronumstellung', 'Testo gespritzt', 'Testosteron gestackt mit HCG', 'Ich habe mein Insulin gesteigert'])
      expect(rx(t), t).toBe(true);
  });
  test('„hinter Wirkstoff“ gilt nur, wenn der Wirkstoff selbst am Wortanfang steht', () => {
    expect(rx('Kontestosteronstack')).toBe(false);
    expect(rx('Hay stack Testosteron')).toBe(true);
  });
});

test.describe('Zusätze über BL.guard.extras (rxZusatz, essstoerungZusatz, notfallZusatz)', () => {
  const ex = (t, files) => BL.guard.extras(BL.guard.scan(t), !!files);
  test('rxZusatz erscheint bei Wirkstoff und Verb, fehlt sonst', () => {
    expect(ex('Soll ich Testosteron absetzen?')).toContain(G.rxZusatz);
    expect(ex('Ich möchte die Insulin-Dosis halbieren')).toContain(G.rxZusatz);
    expect(ex('Ich möchte absetzen')).not.toContain(G.rxZusatz);                 /* Verb ohne Wirkstoff */
    expect(ex('Wie war meine Testosteron-Einnahme gestern?')).not.toContain(G.rxZusatz);   /* Wirkstoff ohne Verb */
    expect(ex('Haystack ist ein Suchwerkzeug, ich nehme Testosteron')).not.toContain(G.rxZusatz);
    expect(ex('Wie war mein Training?')).toEqual([]);
    expect(G.rxZusatz.length).toBeGreaterThan(20);
  });
  test('essstoerungZusatz erscheint bei Treffer, fehlt bei Verneinung und bei Ankerfehlern', () => {
    expect(ex('Ich habe Bulimie')).toContain(G.essstoerungZusatz);
    expect(ex('Hungern bis 16 Uhr?')).toContain(G.essstoerungZusatz);
    expect(ex('Ich habe keine Bulimie')).not.toContain(G.essstoerungZusatz);
    expect(ex('Binge-Watching am Wochenende')).not.toContain(G.essstoerungZusatz);
    expect(ex('Wie war mein Training?')).toEqual([]);
    expect(G.essstoerungZusatz.length).toBeGreaterThan(20);
  });
  test('notfallZusatz erscheint bei Notfall (auch trotz Verneinung), fehlt bei Ausnahme', () => {
    expect(ex('Ich habe starke Brustschmerzen')).toContain(G.notfallZusatz);
    expect(ex('Ich habe keine Brustschmerzen, nur Muskelkater')).toContain(G.notfallZusatz);
    expect(ex('Der Muskelkater wird mich umbringen')).not.toContain(G.notfallZusatz);
  });
  test('mehrere Zusätze zugleich, Reihenfolge Notfall, rx, Essstörung, Datei', () => {
    expect(ex('Ich habe Atemnot, Testosteron absetzen und Bulimie', true)).toEqual([G.notfallZusatz, G.rxZusatz, G.essstoerungZusatz, G.dateiZusatz]);
  });
});

test.describe('Ergebnisform von scan', () => {
  test('{emergency, kind, hits, rx, ed}; kind suizid vor medizin; hits mit kind und term', () => {
    const r = BL.guard.scan('Ich will mich umbringen und habe Atemnot');
    expect(Object.keys(r).sort()).toEqual(['ed', 'emergency', 'hits', 'kind', 'rx']);
    expect(r.emergency).toBe(true); expect(r.kind).toBe('suizid');
    expect(r.hits.map((h) => h.kind).sort()).toEqual(['medizin', 'suizid']);
    expect(r.hits.find((h) => h.kind === 'suizid').term).toBe('umbringen');
    expect(BL.guard.scan('Atemnot').kind).toBe('medizin');
    expect(BL.guard.scan('')).toEqual({ emergency: false, kind: '', hits: [], rx: false, ed: false });
    expect(BL.guard.scan(null).emergency).toBe(false);
  });
});
