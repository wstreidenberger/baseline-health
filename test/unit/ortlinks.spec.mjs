/* 2.35.0 (B9): Orte in Hinweistexten werden Links (core/63-ortlinks.js); der Text bleibt wörtlich. Läuft ohne Browser (vm). */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ctx = { console, JSON, Math };
ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(['src/core/00-head.js', 'src/core/63-ortlinks.js'].map((p) => fs.readFileSync(path.join(ROOT, p), 'utf8')).join('\n'), ctx);
const P = (t) => JSON.parse(JSON.stringify(ctx.BL.ortLinks.parts(t)));
const links = (t) => P(t).filter((x) => x.goto).map((x) => [x.text, x.goto]);

test('Einstellungen mit Unterseite', () => {
  expect(links('API-Schlüssel unter Einstellungen → KI hinterlegen.')).toEqual([['Einstellungen → KI', 'einstellungen:kicloud']]);
  expect(links('Einschalten unter Einstellungen, Bereiche.')).toEqual([['Einstellungen, Bereiche', 'einstellungen:bereiche']]);
  expect(links('eigenen Schlüssel unter Einstellungen, KI & Cloud, Erweitert eintragen')).toEqual([['Einstellungen, KI & Cloud', 'einstellungen:kicloud']]);
  expect(links('Trage in den Einstellungen unter „KI“ einen Anbieter ein.')).toEqual([['Einstellungen unter „KI“', 'einstellungen:kicloud']]);
});

test('Orte in Anführungszeichen', () => {
  expect(links('Noch nicht verbunden. Öffne „Datenabruf“ und tippe auf „Verbinden“.')).toEqual([['„Datenabruf“', 'abruf']]);
  expect(links('Melde dich zuerst unter „Cloud“ an.')).toEqual([['„Cloud“', 'cloud']]);
});

test('Text bleibt wörtlich, fremde Orte bleiben Text', () => {
  const t = 'Erlaube ihn in den Android-Einstellungen unter Apps, Baseline, Berechtigungen.';
  expect(links(t)).toEqual([]);
  expect(links('claude.ai im Browser, Einstellungen, Apps (bzw. Apps & Connectors)')).toEqual([]);
  const s = 'Siehe Einstellungen, Sicherheit und „Ziele“.';
  expect(P(s).map((x) => x.text).join('')).toBe(s);
});

test('P6 (24.11.): Datenbereich „Einstellungen und Pläne“ ist kein Ort', () => {
  expect(links('Einstellungen und Pläne')).toEqual([]);
  expect(links('Das Alter stammt aus deinem Geburtsdatum in den Einstellungen.')).toEqual([['Einstellungen', 'einstellungen']]);
});
