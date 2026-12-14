/* Abschaltbare Bereiche (Paket A, docs/PLAN-2.0-PAKET-A.md): Kern BL.bereiche (src/core/21-bereiche.js) und das Feld config/ui.bereiche (src/core/20-config.js).
   Läuft ohne Browser: 00-head.js, 20-config.js und 21-bereiche.js in einem vm-Kontext mit Stub für localStorage und Datenbank. Nur synthetische Eingaben. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const plain = (x) => JSON.parse(JSON.stringify(x));
const FIXTURE = JSON.parse(read('test/fixtures/config-ui-sample.json'));

function makeEnv() {
  const store = {};
  const writes = [];
  const ctx = {
    console, JSON, Date, Promise, setTimeout, clearTimeout,
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
    document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] }
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(['src/core/00-head.js', 'src/core/20-config.js', 'src/core/21-bereiche.js'].map(read).join('\n'), ctx, { filename: 'bereiche-vm.js' });
  ctx.BL.store = async () => ({ doc: () => ({ get: async () => ({ exists: false }), set: async (d) => { writes.push(plain(d)); }, onSnapshot: () => () => {} }) });
  const events = [];
  ctx.BL.on('bereiche:changed', (b) => events.push(plain(b)));
  return { BL: ctx.BL, store, writes, events };
}
async function loadSaved(saved) {
  const env = makeEnv();
  env.store['bl.config.cache'] = JSON.stringify(saved);
  env.BL.store = async () => null;
  await env.BL.config.load();
  return env;
}

/* Sprungziele, die BL.nav kennt: VIEW in 60-nav.js plus die per BL.nav.register angemeldeten (wie nav-tokens.spec.mjs) */
function knownTokens() {
  const nav = read('src/core/60-nav.js');
  const viewBlock = /var VIEW = \{([\s\S]*?)\};/.exec(nav)[1];
  const set = new Set([...viewBlock.matchAll(/"?([a-z-]+)"?\s*:\s*\["[a-z]+"/g)].map((m) => m[1]));
  for (const f of fs.readdirSync(path.join(ROOT, 'src/core')).filter((x) => x.endsWith('.js'))) {
    const src = read('src/core/' + f);
    const areas = /var AREAS = \[(.*)\];/.exec(src);
    if (areas) for (const m of areas[1].matchAll(/\["[a-z]{2}", "([a-z-]+)", /g)) set.add(m[1]);
    for (const m of src.matchAll(/BL\.nav\.register\(\{[^}]*token: "([a-z-]+)"/g)) set.add(m[1]);
  }
  return [...set];
}

test('Kern: Namen, Normalisierung, fehlendes Feld und kaputte Werte ergeben alle an', () => {
  const { BL } = makeEnv();
  expect(BL.bereiche.ALLE).toEqual(['training', 'health', 'skin', 'coach']);
  expect(BL.bereiche.DATEN).toEqual(['training', 'health', 'skin']);
  const alle = { training: true, health: true, skin: true, coach: true };
  for (const roh of [undefined, null, 'x', 5, [], {}, { training: 'nein' }]) expect(plain(BL.bereiche.normalisiere(roh)), String(roh)).toEqual(alle);
  expect(plain(BL.bereiche.normalisiere({ training: false, health: true }))).toEqual({ training: false, health: true, skin: true, coach: true });
  /* E2: kein Datenbereich an -> alle Datenbereiche an, Coach folgt der Angabe */
  expect(plain(BL.bereiche.normalisiere({ training: false, health: false, skin: false, coach: true }))).toEqual(alle);
  expect(plain(BL.bereiche.normalisiere({ training: false, health: false, skin: false, coach: false }))).toEqual({ ...alle, coach: false });
});

test('Zuordnung: Module, Sprungziele, Ziele und Erinnerungen nach E5, E14 und A-12', () => {
  const { BL } = makeEnv();
  const b = BL.bereiche;
  expect(b.vonModul('training')).toBe('training');
  for (const k of ['koerper', 'ernaehrung', 'supplements', 'blutwerte']) expect(b.vonModul(k), k).toBe('health');
  expect(b.vonModul('pflege')).toBe('skin');
  expect(b.vonModul('coach')).toBe('coach');
  for (const k of ['uebersicht', 'ziele', 'fotos', 'einstellungen', 'nirgends']) expect(b.vonModul(k), k).toBeNull();
  for (const t of ['abruf', 'checkin', 'eeg', 'koerpermasse', 'longevity', 'baselinecheck', 'report', 'ernaehrungsprofil']) expect(b.vonToken(t), t).toBe('health');
  expect(b.vonToken('training:train')).toBe('training');
  expect(b.vonToken('#koerper/schlaf')).toBe('health');
  for (const t of ['uebersicht', 'ziele', 'fotos', 'experimente', 'einstellungen', 'profil', 'import', 'cloud', 'einrichtung', 'design-muster']) expect(b.vonToken(t), t).toBeNull();
  expect(b.vonZiel({ typ: 'kraft' })).toBe('training');
  expect(b.vonZiel({ typ: 'gewohnheit', tracking: 'training' })).toBe('training');
  expect(b.vonZiel({ typ: 'gewohnheit', tracking: 'manuell' })).toBeNull();
  for (const t of ['gewicht', 'koerperwert', 'blutmarker']) expect(b.vonZiel({ typ: t }), t).toBe('health');
  expect(b.vonZiel({ typ: 'frei' })).toBeNull();
  for (const t of ['einnahme', 'injektion', 'checkin', 'bluttest']) expect(b.vonErinnerung(t), t).toBe('health');
  expect(b.vonErinnerung('training')).toBe('training');
  expect(b.vonErinnerung('pflege')).toBe('skin');
  expect(b.vonErinnerung('frei')).toBeNull();
  expect(b.vonErinnerung('test')).toBeNull();
});

test('Vollständigkeit: jedes Modul aus DEFAULT_MODULES und jedes Sprungziel von BL.nav ist zugeordnet oder steht unter „übergreifend“', () => {
  const { BL } = makeEnv();
  for (const [k] of BL.config.moduleDefaults) {
    const ok = BL.bereiche.vonModul(k) !== null || BL.bereiche.UEBERGREIFEND.includes(k);
    expect(ok, 'Modul ' + k + ' ist weder zugeordnet noch übergreifend').toBe(true);
  }
  const tokens = knownTokens();
  expect(tokens.length).toBeGreaterThanOrEqual(25);
  for (const t of tokens) {
    const ok = BL.bereiche.vonToken(t) !== null || BL.bereiche.UEBERGREIFEND.includes(t);
    expect(ok, 'Sprungziel ' + t + ' ist weder zugeordnet noch übergreifend').toBe(true);
  }
  /* die Liste „übergreifend“ enthält nichts, was zugleich zugeordnet ist */
  for (const t of BL.bereiche.UEBERGREIFEND) { expect(BL.bereiche.vonToken(t), t).toBeNull(); expect(BL.bereiche.vonModul(t), t).toBeNull(); }
});

test('Ohne Feld: alle an, BL.config.zeigt folgt dem Haken (Fixture Nutzer)', async () => {
  const { BL } = await loadSaved(FIXTURE);
  const cfg = BL.config.get();
  expect(plain(cfg.bereiche)).toEqual({ training: true, health: true, skin: true, coach: true });
  expect(BL.bereiche.alleAn()).toBe(true);
  for (const k of Object.keys(cfg.modules)) expect(BL.config.zeigt(k), k).toBe(!!cfg.modules[k].visible);
  expect(BL.config.dockKeys(cfg)).toEqual(['uebersicht', 'training', 'koerper', 'ernaehrung', 'coach']);
});

test('setze: schaltet einen Bereich, zeigt folgt, Haken und Voreinstellung bleiben, Ereignis kommt genau einmal', async () => {
  const env = await loadSaved(FIXTURE);
  const { BL, events } = env;
  const vor = plain(BL.config.get());
  const r = await BL.bereiche.setze('health', false);
  expect(r.ok).toBe(true);
  const c = BL.config.get();
  expect(c.bereiche.health).toBe(false);
  expect(BL.bereiche.an('health')).toBe(false);
  expect(c.preset).toBe(vor.preset);                       /* A-4: kein „Eigene“ */
  expect(plain(c.modules)).toEqual(vor.modules);            /* E6: Haken unberührt */
  expect(plain(c.dock)).toEqual(vor.dock);
  for (const k of ['koerper', 'ernaehrung', 'supplements', 'blutwerte']) expect(BL.config.zeigt(k), k).toBe(false);
  for (const k of ['training', 'pflege', 'coach', 'uebersicht', 'ziele']) expect(BL.config.zeigt(k), k).toBe(vor.modules[k].visible);
  expect(BL.config.dockKeys()).toEqual(['uebersicht', 'training', 'coach']);
  expect(events).toHaveLength(1);
  expect(events[0].health).toBe(false);
  /* wieder an: alles wie vorher */
  await BL.bereiche.setze('health', true);
  expect(plain(BL.config.get().modules)).toEqual(vor.modules);
  expect(BL.config.dockKeys()).toEqual(['uebersicht', 'training', 'koerper', 'ernaehrung', 'coach']);
  expect(events).toHaveLength(2);
  /* unveränderter Wert löst nichts aus */
  await BL.bereiche.setze('health', true);
  expect(events).toHaveLength(2);
});

test('Ein Voreinstellungs-Wechsel ändert die Bereiche nicht, ein Bereichs-Schalter ändert die Voreinstellung nicht', async () => {
  const { BL } = await loadSaved(FIXTURE);
  await BL.bereiche.setze('skin', false);
  await BL.config.applyPreset('kraftsport');
  expect(BL.config.get().preset).toBe('kraftsport');
  expect(BL.config.get().bereiche.skin).toBe(false);
  await BL.bereiche.setze('coach', false);
  expect(BL.config.get().preset).toBe('kraftsport');
  await BL.config.applyPreset('longevity');
  expect(plain(BL.config.get().bereiche)).toEqual({ training: true, health: true, skin: false, coach: false });
});

test('E2: der letzte Datenbereich lässt sich nicht ausschalten, Coach allein geht nicht', async () => {
  const { BL, events } = await loadSaved(FIXTURE);
  expect((await BL.bereiche.setze('training', false)).ok).toBe(true);
  expect((await BL.bereiche.setze('skin', false)).ok).toBe(true);
  const r = await BL.bereiche.setze('health', false);
  expect(r).toEqual({ ok: false, grund: 'letzter' });
  expect(BL.config.get().bereiche.health).toBe(true);
  /* Coach darf aus, wenn ein Datenbereich bleibt; ein Datenbereich allein reicht */
  expect((await BL.bereiche.setze('coach', false)).ok).toBe(true);
  expect(plain(BL.config.get().bereiche)).toEqual({ training: false, health: true, skin: false, coach: false });
  /* auch über config.save: ein Patch, der keinen Datenbereich übrig ließe, wird verworfen */
  const s = await BL.config.save({ bereiche: { health: false } });
  expect(s.dropped.join(' ')).toContain('bereiche');
  expect(BL.config.get().bereiche.health).toBe(true);
  /* setzeAlle: nur Coach an ist verboten */
  expect((await BL.bereiche.setzeAlle({ training: false, health: false, skin: false, coach: true })).ok).toBe(false);
  expect((await BL.bereiche.setzeAlle({ training: true, health: true, skin: true, coach: true })).ok).toBe(true);
  expect(BL.bereiche.alleAn()).toBe(true);
  expect(events.length).toBeGreaterThanOrEqual(3);
  expect((await BL.bereiche.setze('unsinn', false)).ok).toBe(false);
});

test('merge verwirft unbekannte Schlüssel und Nicht-Wahrheitswerte im Feld bereiche', async () => {
  const { BL } = makeEnv();
  const r = await BL.config.save({ bereiche: { training: 'nein', quatsch: true, skin: false } });
  expect(r.dropped).toEqual(expect.arrayContaining(['bereiche.training', 'bereiche.quatsch']));
  expect(plain(BL.config.get().bereiche)).toEqual({ training: true, health: true, skin: false, coach: true });
  expect((await BL.config.save({ bereiche: 'alle' })).dropped).toContain('bereiche');
  expect(BL.config.schema.bereiche).toEqual(['training', 'health', 'skin', 'coach']);
});

test('reset behält die Bereiche, Voreinstellung und Haken gehen auf Standard', async () => {
  const { BL } = await loadSaved(FIXTURE);
  await BL.bereiche.setze('skin', false);
  await BL.config.reset();
  expect(plain(BL.config.get().bereiche)).toEqual({ training: true, health: true, skin: false, coach: true });
  expect(BL.config.get().preset).toBe('alles');
});

test('A-7: bereiche:changed bei Wiederherstellung (Import), Änderung von außen und reset; nicht bei gleichem Stand', async () => {
  const { BL, events } = await loadSaved(FIXTURE);
  const c0 = BL.config.get();
  const mit = { ...plain(c0), bereiche: { training: true, health: false, skin: true, coach: false } };
  await BL.config.importJSON(JSON.stringify(mit));
  expect(plain(BL.config.get().bereiche)).toEqual({ training: true, health: false, skin: true, coach: false });
  expect(events).toHaveLength(1);
  await BL.config.importJSON(JSON.stringify(mit));
  expect(events).toHaveLength(1);
  /* eine Sicherung ohne das Feld (alter Export) bringt alle an zurück und meldet es */
  const ohne = plain(c0); delete ohne.bereiche;
  await BL.config.importJSON(JSON.stringify(ohne));
  expect(BL.bereiche.alleAn()).toBe(true);
  expect(events).toHaveLength(2);
  /* Neuladen mit gespeichertem Stand */
  const env2 = makeEnv();
  env2.store['bl.config.cache'] = JSON.stringify({ ...FIXTURE, bereiche: { training: false, health: true, skin: true, coach: true } });
  env2.BL.store = async () => null;
  await env2.BL.config.load();
  expect(env2.events).toHaveLength(1);
  expect(env2.BL.bereiche.an('training')).toBe(false);
});

test('Zuordnung nach Typ: zielAn und erinnerungAn folgen den Bereichen', async () => {
  const { BL } = await loadSaved(FIXTURE);
  await BL.bereiche.setze('training', false);
  expect(BL.bereiche.zielAn({ typ: 'kraft' })).toBe(false);
  expect(BL.bereiche.zielAn({ typ: 'gewicht' })).toBe(true);
  expect(BL.bereiche.zielAn({ typ: 'frei' })).toBe(true);
  expect(BL.bereiche.erinnerungAn('training')).toBe(false);
  expect(BL.bereiche.erinnerungAn('einnahme')).toBe(true);
  expect(BL.bereiche.erinnerungAn('frei')).toBe(true);
  expect(BL.bereiche.aus()).toEqual(['training']);
});

/* Drift-Schutz (Plan „Kern BL.bereiche“): Leser des Modul-Hakens gehen über BL.config.zeigt. Direkt lesen dürfen nur der Kern der Konfiguration, die Einstellungs-Karte „Module“ (st)
   und die Coach-Werkzeuge (40-tools.js, Agent B: get_config meldet zeigt(k), A-6). Jeder weitere Leser von .visible ist ein Fehler. */
test('Kein weiterer direkter Leser von modules[k].visible außerhalb der Ausnahmen', () => {
  const ERLAUBT = new Set(['src/core/20-config.js', 'src/core/21-bereiche.js', 'src/modules/st/script.js', 'src/core/40-tools.js']);
  const funde = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      const rel = dir + '/' + e.name;
      if (e.isDirectory()) { walk(rel); continue; }
      if (!rel.endsWith('.js') || ERLAUBT.has(rel)) continue;
      read(rel).split('\n').forEach((z, i) => { if (/\.visible\b/.test(z) && !/focus-visible/.test(z) && !/config\.zeigt ?/.test(z)) funde.push(rel + ':' + (i + 1) + '  ' + z.trim().slice(0, 100)); });
    }
  };
  walk('src');
  expect(funde, 'Direkte Leser von .visible (BL.config.zeigt nutzen):\n' + funde.join('\n')).toEqual([]);
});

test('Erweiterungen: Anmelder mit Feld bereich tragen einen gültigen Bereich (A-3)', () => {
  const gueltig = new Set(['training', 'health', 'skin', 'coach']);
  let n = 0;
  for (const f of fs.readdirSync(path.join(ROOT, 'src/core')).filter((x) => x.endsWith('.js'))) {
    for (const m of read('src/core/' + f).matchAll(/ext\.add\([^,]+, \{id: "[^"]+", bereich: "([^"]+)"/g)) { n++; expect(gueltig.has(m[1]), f + ' ' + m[1]).toBe(true); }
  }
  expect(n).toBeGreaterThanOrEqual(30);
});
