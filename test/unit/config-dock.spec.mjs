/* Konfiguration Schema 2 (src/core/20-config.js, docs/PLAN-1.7-MENUE.md Abschnitt 3 und 19): Feld dock, Migration von Schema 1, Presets, dockKeys, Namen.
   Läuft ohne Browser: 00-head.js und 20-config.js in einem vm-Kontext mit Stub für localStorage und Datenbank. Nur synthetische Eingaben
   plus das Fixture test/fixtures/config-ui-sample.json (Profilwerte dort Beispielwerte). */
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
  vm.runInContext(['src/core/00-head.js', 'src/core/20-config.js'].map(read).join('\n'), ctx, { filename: 'config-vm.js' });
  ctx.BL.store = async () => ({ doc: () => ({ get: async () => ({ exists: false }), set: async (d) => { writes.push(plain(d)); }, onSnapshot: () => () => {} }) });
  return { BL: ctx.BL, store, writes };
}
/* gespeicherte Konfiguration v1 laden (wie beim App-Start: Cache -> upgradeSaved -> merge) */
async function loadSaved(saved) {
  const env = makeEnv();
  env.store['bl.config.cache'] = JSON.stringify(saved);
  env.BL.store = async () => null;
  const cfg = await env.BL.config.load();
  return { ...env, cfg };
}
const mods = (order, hidden = []) => {
  const m = {};
  order.forEach((k, i) => { m[k] = { visible: !hidden.includes(k), label: k, order: i }; });
  return m;
};

test('Fixture Nutzer: Dock, Reihenfolge, Preset und Sichtbarkeit bleiben, Name wird „Supps & Meds“', async () => {
  const { BL, cfg } = await loadSaved(FIXTURE);
  expect(cfg.version).toBe(2);
  expect(cfg.preset).toBe('alles');
  expect(cfg.dock).toEqual(['training', 'koerper', 'ernaehrung']);
  expect(BL.config.dockKeys(cfg)).toEqual(['uebersicht', 'training', 'koerper', 'ernaehrung', 'coach']);
  /* Reihenfolge und Sichtbarkeit unverändert (Preset „alles“ erzwingt dieselbe Reihenfolge wie gespeichert); ab 1.8 rückt alles hinter Supps & Meds um einen Platz, dort steht „Haut & Pflege“ */
  /* 2.35.0: „roadmap“ aus der Fixture entfällt bei der Migration */
  expect(cfg.modules.roadmap).toBeUndefined();
  for (const k of Object.keys(FIXTURE.modules).filter((x) => x !== 'roadmap')) {
    const verschoben = FIXTURE.modules[k].order > FIXTURE.modules.supplements.order ? 1 : 0;
    expect(cfg.modules[k].order, 'order ' + k).toBe(FIXTURE.modules[k].order + verschoben);
    expect(cfg.modules[k].visible, 'visible ' + k).toBe(FIXTURE.modules[k].visible);
  }
  expect(cfg.modules.pflege).toMatchObject({ visible: true, order: FIXTURE.modules.supplements.order + 1 });
  expect(cfg.modules.pflege.label).toBe('Haut & Pflege');
  expect(BL.config.dockKeys(cfg)).not.toContain('pflege');
  expect(cfg.modules.supplements.label).toBe('Supps & Meds');
  expect(cfg.modules.training.label).toBe('Training');
  /* übrige Felder unberührt */
  expect(cfg.overview.ring3).toBe(FIXTURE.overview.ring3);
  expect(cfg.ai.model).toBe(FIXTURE.ai.model);
});

test('Migration: benanntes Preset ergibt das Dock des Presets', async () => {
  for (const [name, dock] of [['alles', ['training', 'koerper', 'ernaehrung']], ['kraftsport', ['training', 'koerper', 'ernaehrung']], ['abnehmen', ['ernaehrung', 'koerper', 'training']], ['longevity', ['koerper', 'blutwerte', 'supplements']]]) {
    const { cfg } = await loadSaved({ version: 1, preset: name, modules: mods(['uebersicht', 'training', 'koerper', 'ernaehrung', 'coach', 'ziele', 'fotos', 'supplements', 'blutwerte', 'roadmap']) });
    expect(cfg.dock, name).toEqual(dock);
  }
});

test('Migration: custom mit „ziele“ auf Platz 1 behält das bisherige Dock (ziele und supplements verdrängen nichts)', async () => {
  /* ältere Konfigurationen setzen ziele direkt hinter uebersicht (order 1) */
  const saved = { version: 1, preset: 'custom', modules: mods(['uebersicht', 'ziele', 'training', 'koerper', 'ernaehrung', 'coach', 'supplements', 'blutwerte', 'fotos', 'roadmap']) };
  const { BL, cfg } = await loadSaved(saved);
  expect(cfg.preset).toBe('custom');
  expect(cfg.dock).toEqual(['training', 'koerper', 'ernaehrung']);
  expect(BL.config.dockKeys(cfg)).toEqual(['uebersicht', 'training', 'koerper', 'ernaehrung', 'coach']);
});

test('Migration: custom mit ausgeblendetem „koerper“ und Blutwerten vorn (altes Dock: kleinste Reihenfolge unter den vier dock-fähigen)', async () => {
  const saved = { version: 1, preset: 'custom', modules: mods(['uebersicht', 'blutwerte', 'training', 'koerper', 'ernaehrung', 'coach', 'ziele', 'fotos', 'supplements', 'roadmap'], ['koerper']) };
  const { BL, cfg } = await loadSaved(saved);
  expect(cfg.dock).toEqual(['blutwerte', 'training', 'ernaehrung']);
  expect(BL.config.dockKeys(cfg)).toEqual(['uebersicht', 'blutwerte', 'training', 'ernaehrung', 'coach']);
});

test('Migration: vorhandenes Feld dock bleibt; ungültige Einträge fallen weg', async () => {
  const saved = { version: 2, preset: 'custom', dock: ['ziele', 'supplements', 'unbekannt', 'ziele', 'training', 'koerper'], modules: mods(['uebersicht', 'training', 'koerper', 'ernaehrung', 'coach', 'ziele', 'fotos', 'supplements', 'blutwerte', 'roadmap']) };
  const { cfg } = await loadSaved(saved);
  expect(cfg.dock).toEqual(['ziele', 'supplements', 'training']);
});

test('Migration der Namen: nur der alte Standardname wird ersetzt', async () => {
  const base = () => ({ version: 1, preset: 'custom', modules: mods(['uebersicht', 'training', 'koerper', 'ernaehrung', 'coach', 'ziele', 'fotos', 'supplements', 'blutwerte', 'roadmap']) });
  const a = base(); a.modules.supplements.label = 'Supplements';
  expect((await loadSaved(a)).cfg.modules.supplements.label).toBe('Supps & Meds');
  const b = base(); b.modules.supplements.label = 'Mein Zeug';
  expect((await loadSaved(b)).cfg.modules.supplements.label).toBe('Mein Zeug');
  const c = base(); c.modules.supplements.label = 'Einnahme';
  expect((await loadSaved(c)).cfg.modules.supplements.label).toBe('Einnahme');
});

test('Standardwerte: Schema 2, Dock Training · Körper · Ernährung, Name „Supps & Meds“', () => {
  const { BL } = makeEnv();
  const d = BL.config.defaults();
  expect(d.version).toBe(2);
  expect(plain(d.dock)).toEqual(['training', 'koerper', 'ernaehrung']);
  expect(d.modules.supplements.label).toBe('Supps & Meds');
  expect(plain(BL.config.dockEligible)).toEqual(['training', 'koerper', 'ernaehrung', 'supplements', 'pflege', 'blutwerte', 'ziele', 'protokolle']);   /* 2.32.0: Protokolle */
  expect(plain(BL.config.schema.dock)).toEqual(plain(BL.config.dockEligible));
});

test('Presets tragen ein Dock; longevity legt Supps & Meds hinter Blutwerte', () => {
  const { BL } = makeEnv();
  const P = plain(BL.config.presets);
  expect(P.alles.dock).toEqual(['training', 'koerper', 'ernaehrung']);
  expect(P.kraftsport.dock).toEqual(['training', 'koerper', 'ernaehrung']);
  expect(P.abnehmen.dock).toEqual(['ernaehrung', 'koerper', 'training']);
  expect(P.longevity.dock).toEqual(['koerper', 'blutwerte', 'supplements']);
  const o = Object.keys(P.longevity.modules).sort((a, b) => P.longevity.modules[a].order - P.longevity.modules[b].order);
  expect(o.indexOf('supplements')).toBe(o.indexOf('blutwerte') + 1);
});

test('save: dock wird validiert (unbekannt, doppelt, mehr als drei, kein Array)', async () => {
  const { BL } = makeEnv();
  let r = await BL.config.save({ dock: ['ziele', 'xyz', 'ziele', 'supplements', 'blutwerte', 'training'] });
  expect(r.cfg.dock).toEqual(['ziele', 'supplements', 'blutwerte']);
  expect(r.dropped.sort()).toEqual(['dock.training', 'dock.xyz', 'dock.ziele']);
  r = await BL.config.save({ dock: 'training' });
  expect(r.dropped).toContain('dock');
  expect(BL.config.get().dock).toEqual(['ziele', 'supplements', 'blutwerte']);   /* unverändert */
  r = await BL.config.save({ dock: [] });
  expect(r.cfg.dock).toEqual([]);
  expect(BL.config.dockKeys()).toEqual(['uebersicht', 'coach']);
});

test('save: ein Dock-Patch ersetzt die Liste, macht das Preset zu custom und ist ein Layout-Wechsel', async () => {
  const { BL, writes } = makeEnv();
  expect(BL.config.get().preset).toBe('alles');
  const r = await BL.config.save({ dock: ['supplements', 'ziele'] });
  expect(r.cfg.preset).toBe('custom');
  expect(BL.config.dockKeys()).toEqual(['uebersicht', 'supplements', 'ziele', 'coach']);
  expect(writes.at(-1).dock).toEqual(['supplements', 'ziele']);
  expect(writes.at(-1).version).toBe(2);
});

test('dockKeys: ausgeblendete Bereiche fehlen im Dock, bleiben aber in dock und kehren zurück', async () => {
  const { BL } = makeEnv();
  await BL.config.save({ dock: ['supplements', 'training', 'koerper'] });
  await BL.config.save({ modules: { supplements: { visible: false } } });
  expect(BL.config.get().dock).toEqual(['supplements', 'training', 'koerper']);
  expect(BL.config.dockKeys()).toEqual(['uebersicht', 'training', 'koerper', 'coach']);
  await BL.config.save({ modules: { supplements: { visible: true } } });
  expect(BL.config.dockKeys()).toEqual(['uebersicht', 'supplements', 'training', 'koerper', 'coach']);
});

test('dockKeys: Reihenfolge der Module (order) beeinflusst das Dock nicht mehr', async () => {
  const { BL } = makeEnv();
  await BL.config.save({ modules: { ziele: { order: 1 }, blutwerte: { order: 2 } } });
  expect(BL.config.dockKeys()).toEqual(['uebersicht', 'training', 'koerper', 'ernaehrung', 'coach']);
});

test('applyPreset schreibt das Dock des Presets', async () => {
  const { BL } = makeEnv();
  await BL.config.applyPreset('longevity');
  const c = BL.config.get();
  expect(c.preset).toBe('longevity');
  expect(c.dock).toEqual(['koerper', 'blutwerte', 'supplements']);
  expect(BL.config.dockKeys()).toEqual(['uebersicht', 'koerper', 'blutwerte', 'supplements', 'coach']);
  await BL.config.applyPreset('alles');
  expect(BL.config.get().dock).toEqual(['training', 'koerper', 'ernaehrung']);
});

test('Import einer Konfiguration ohne dock: Standard-Dock, Preset custom', async () => {
  const { BL } = makeEnv();
  const r = await BL.config.importJSON(JSON.stringify({ modules: { koerper: { visible: false } } }));
  expect(r.cfg.preset).toBe('custom');
  expect(r.cfg.dock).toEqual(['training', 'koerper', 'ernaehrung']);
  expect(BL.config.dockKeys()).toEqual(['uebersicht', 'training', 'ernaehrung', 'coach']);
});

test('Coach-Schema nennt dock und den Namen „Supps & Meds“', () => {
  const t = read('src/core/40-tools.js');
  expect(t).toContain('dock:string[] (bis zu drei aus training, koerper, ernaehrung, supplements, blutwerte, ziele');
  expect(t).toContain('supplements (Supps & Meds');
});

test('Haut & Pflege: Migration fügt „pflege“ sichtbar hinter Supps & Meds ein, dock und übrige Reihenfolge bleiben', async () => {
  const saved = { version: 2, preset: 'custom', dock: ['training', 'koerper', 'supplements'], modules: mods(['uebersicht', 'training', 'koerper', 'ernaehrung', 'coach', 'ziele', 'fotos', 'supplements', 'blutwerte', 'roadmap']) };
  const { BL, cfg } = await loadSaved(saved);
  expect(cfg.dock).toEqual(['training', 'koerper', 'supplements']);
  expect(BL.config.dockKeys(cfg)).not.toContain('pflege');
  const o = Object.keys(cfg.modules).sort((a, b) => cfg.modules[a].order - cfg.modules[b].order);
  expect(o).toEqual(['uebersicht', 'training', 'koerper', 'ernaehrung', 'coach', 'ziele', 'fotos', 'supplements', 'pflege', 'blutwerte']);
  expect(new Set(o.map((k) => cfg.modules[k].order)).size).toBe(o.length);
  expect(cfg.modules.pflege.visible).toBe(true);
});

test('Haut & Pflege: ausgeblendetes supplements, vorhandenes pflege und fehlendes supplements', async () => {
  /* vorhandenes pflege bleibt unverändert (auch ausgeblendet) */
  const a = { version: 2, preset: 'custom', dock: ['training'], modules: mods(['uebersicht', 'training', 'koerper', 'ernaehrung', 'coach', 'ziele', 'fotos', 'supplements', 'pflege', 'blutwerte', 'roadmap'], ['pflege']) };
  const ra = await loadSaved(a);
  expect(ra.cfg.modules.pflege.visible).toBe(false);
  expect(ra.cfg.modules.pflege.order).toBe(8);
  /* supplements fehlt: pflege kommt ans Ende, ohne Reihenfolge-Doppelung */
  const mm = mods(['uebersicht', 'training', 'koerper', 'ernaehrung', 'coach', 'ziele', 'fotos', 'blutwerte', 'roadmap']);
  const rb = await loadSaved({ version: 2, preset: 'custom', dock: ['training'], modules: mm });
  const ords = Object.keys(rb.cfg.modules).map((k) => rb.cfg.modules[k].order);
  expect(new Set(ords).size).toBe(ords.length);
  expect(rb.cfg.modules.pflege.order).toBe(Math.max(...ords));
});

test('Haut & Pflege: alle Presets enthalten „pflege“ sichtbar hinter Supps & Meds, nie im Dock', () => {
  const { BL } = makeEnv();
  const P = plain(BL.config.presets);
  for (const name of ['alles', 'kraftsport', 'abnehmen', 'longevity']) {
    const o = Object.keys(P[name].modules).sort((a, b) => P[name].modules[a].order - P[name].modules[b].order);
    expect(o.indexOf('pflege'), name).toBe(o.indexOf('supplements') + 1);
    expect(P[name].modules.pflege.visible, name).toBe(true);
    expect(P[name].dock, name).not.toContain('pflege');
  }
  const d = BL.config.defaults();
  expect(d.modules.pflege).toMatchObject({ visible: true, label: 'Haut & Pflege', order: d.modules.supplements.order + 1 });
  expect(plain(BL.config.schema.modules)).toContain('pflege');
});

test('Haut & Pflege: dockEligible hat sieben Einträge, dock ["pflege"] ist gültig, drei Plätze bleiben die Grenze', async () => {
  const { BL } = makeEnv();
  expect(BL.config.dockEligible.length).toBe(8);   /* 2.32.0: plus Protokolle */
  const r = await BL.config.save({ dock: ['pflege'] });
  expect(r.cfg.dock).toEqual(['pflege']);
  expect(r.dropped).toEqual([]);
  expect(BL.config.dockKeys(r.cfg)).toEqual(['uebersicht', 'pflege', 'coach']);
  const r4 = await BL.config.save({ dock: ['training', 'koerper', 'ernaehrung', 'pflege'] });
  expect(r4.cfg.dock).toEqual(['training', 'koerper', 'ernaehrung']);
  expect(r4.dropped).toEqual(['dock.pflege']);
  /* ausgeblendet: nicht im Dock, bleibt in cfg.dock */
  await BL.config.save({ dock: ['pflege'] });
  const r5 = await BL.config.save({ modules: { pflege: false } });
  expect(r5.cfg.dock).toEqual(['pflege']);
  expect(BL.config.dockKeys(r5.cfg)).toEqual(['uebersicht', 'coach']);
});

/* Behebung 1.7.0 (F-3, F-4): Migration einmalig, „Konfiguration als JSON“ läuft durch dieselbe Migration */
test('F-3 Eigener Name „Supplements“ bleibt vergebbar: Schema 2 wird nicht umbenannt, Schema 1 einmalig', async () => {
  /* Schema 1 (Fixture Nutzer): „Supplements“ wird „Supps & Meds“ */
  const a = await loadSaved(FIXTURE);
  expect(a.cfg.modules.supplements.label).toBe('Supps & Meds');
  /* Der Nutzer vergibt „Supplements“ selbst: speichern (Schema 2), erneut durch upgradeSaved (onSnapshot / Neustart) */
  const { BL, writes } = makeEnv();
  await BL.config.save({ modules: { supplements: { label: 'Supplements' } } });
  const saved = writes[writes.length - 1];
  expect(saved.version).toBe(2);
  expect(saved.modules.supplements.label).toBe('Supplements');
  const b = await loadSaved(saved);
  expect(b.cfg.modules.supplements.label, 'nach dem Neuladen').toBe('Supplements');
  /* wiederholtes Laden einer Schema-2-Konfiguration ändert nichts */
  const c = await loadSaved(b.cfg);
  expect(c.cfg.modules.supplements.label).toBe('Supplements');
  /* Fixture mit Schema 2 und altem Namen: Name bleibt (gilt als selbst vergeben) */
  const d = await loadSaved({ ...FIXTURE, version: 2, dock: ['training', 'koerper', 'ernaehrung'] });
  expect(d.cfg.modules.supplements.label).toBe('Supplements');
  /* alte Namen „Übersicht“/„Körper & Schlaf“ aus Schema 1 werden weiter einmalig umbenannt */
  const e = await loadSaved({ ...FIXTURE, modules: { ...FIXTURE.modules, uebersicht: { ...FIXTURE.modules.uebersicht, label: 'Übersicht' } } });
  expect(e.cfg.modules.uebersicht.label).toBe('Heute');
});

test('F-4 „Konfiguration als JSON“ (importJSON) läuft durch dieselbe Migration wie das Laden', async () => {
  const { BL } = makeEnv();
  const r = await BL.config.importJSON(JSON.stringify(FIXTURE));   /* Datei aus 1.6.0 (Schema 1) */
  expect(r.cfg.modules.supplements.label).toBe('Supps & Meds');
  expect(r.cfg.dock).toEqual(['training', 'koerper', 'ernaehrung']);
  expect(r.cfg.preset).toBe('alles');
  expect(r.cfg.version).toBe(2);
  /* ab 1.8 rückt alles hinter Supps & Meds um einen Platz, dort steht „Haut & Pflege“ (wie im Test der Migration oben) */
  expect(r.cfg.modules.roadmap).toBeUndefined();
  for (const k of Object.keys(FIXTURE.modules).filter((x) => x !== 'roadmap')) {
    const verschoben = FIXTURE.modules[k].order > FIXTURE.modules.supplements.order ? 1 : 0;
    expect(r.cfg.modules[k].order, 'order ' + k).toBe(FIXTURE.modules[k].order + verschoben);
  }
  expect(r.cfg.modules.pflege.order).toBe(FIXTURE.modules.supplements.order + 1);
  /* Datei aus 1.7 (Schema 2) mit eigenem Namen „Supplements“: bleibt */
  const env2 = makeEnv();
  const r2 = await env2.BL.config.importJSON(JSON.stringify({ ...FIXTURE, version: 2, dock: ['training', 'koerper', 'ernaehrung'] }));
  expect(r2.cfg.modules.supplements.label).toBe('Supplements');
});

test('2.35.0: Roadmap entfällt – gespeichertes Modul „roadmap“ und Dock-Eintrag verschwinden, übrige Reihenfolge bleibt', async () => {
  const saved = { version: 2, preset: 'custom', dock: ['training', 'roadmap', 'koerper'], modules: mods(['uebersicht', 'training', 'koerper', 'ernaehrung', 'coach', 'ziele', 'fotos', 'supplements', 'pflege', 'blutwerte', 'roadmap']) };
  const { BL, cfg } = await loadSaved(saved);
  expect(cfg.modules.roadmap).toBeUndefined();
  expect(cfg.dock).toEqual(['training', 'koerper']);
  expect(BL.config.dockKeys(cfg)).not.toContain('roadmap');
  const def = await loadSaved(null);
  expect(Object.keys(def.cfg.modules)).not.toContain('roadmap');
});
