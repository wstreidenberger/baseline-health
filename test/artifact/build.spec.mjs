/* Artifact-Ziel: Aufbau der Ausgabe (PLAN-ARTIFACT 9.8), ohne Browser. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { FIXTURE, realExport } from './helpers.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');
const WWW = path.resolve(ROOT, process.env.BL_WWW || 'www-artifact');
const frag = () => fs.readFileSync(path.join(WWW, 'artifact.html'), 'utf8');

test.describe('Artifact: Build-Ausgabe', () => {
  test('artifact.html: Fragment unter 16 MB mit Titel, Meta, Inline-Schriften und db-Backend', () => {
    const f = frag();
    expect(Buffer.byteLength(f)).toBeLessThan(16 * 1000 * 1000);   /* Grenze = hartes Limit des Viewers (16 MB; dezimal gerechnet, damit es auch bei MB = 10^6 hält). Verlauf: Stufe 1 2,5 MB; Stufe 2 ca. 3,3 MB; 1.4 Schlaf/Bons ca. 4,0 MiB; Körpermaße/DEXA und EEG am 06.11. ca. 4,2 MB. Richtwert 4,5 MiB am 07.11. auf Wunsch aufgehoben. */
    expect(f.startsWith('<title>Baseline</title>')).toBe(true);
    expect(f.includes('claude:viewport-fit-sides')).toBe(true);
    expect((f.match(/@font-face[^}]*data:font\/woff2/g) || []).length).toBeGreaterThanOrEqual(3);
    for (const cap of ['db', 'sample', 'mcp', 'downloads']) expect(new RegExp('use\\("' + cap + '"\\)').test(f), 'use("' + cap + '")').toBe(true);
    expect(f.includes('window.claude.use("db")'), 'window.claude.use("db")').toBe(true);
    expect(/target:\s*"artifact"/.test(f)).toBe(true);
  });

  test('artifact.html: keine externen Skripte, Stylesheets, Schriften und kein native.js', () => {
    const f = frag();
    expect(/<script[^>]*\ssrc=/i.test(f)).toBe(false);
    expect(/<link[\s>]/i.test(f)).toBe(false);
    expect(f.includes('fonts.googleapis')).toBe(false);
    expect(f.includes('native.js')).toBe(false);
    expect(f.includes('<!doctype')).toBe(false);
    expect(f.includes('<body')).toBe(false);
  });

  test('index.html: Skelett des Viewers plus Fragment', () => {
    const idx = fs.readFileSync(path.join(WWW, 'index.html'), 'utf8');
    expect(idx.startsWith('<!doctype html>')).toBe(true);
    expect(idx.includes('<body>\n' + frag().slice(0, 40))).toBe(true);
    expect(idx.endsWith('</html>') || idx.trimEnd().endsWith('</html>')).toBe(true);
  });

  test('keine persönlichen Daten in der Ausgabe', () => {
    const f = frag();
    for (const m of f.match(/\{\{OWNER_[A-Z_]+\}\}/g) || []) throw new Error('unersetzter Platzhalter: ' + m);
    expect(f.includes('https://anivahealth.com?ref=')).toBe(true);
    expect(/"format":\s*"baseline-export"/.test(f)).toBe(false);
    expect(/sk-ant-/.test(f)).toBe(false);
  });
  test('KNOWN-Liste: jede im Code und in den Daten verwendete Collection ist eingetragen', () => {
    const known = new Set((/var KNOWN = \[([\s\S]*?)\];/.exec(fs.readFileSync(path.join(ROOT, 'src/artifact/core/12-store-artifact.js'), 'utf8'))[1].match(/"([a-z0-9_]+)"/g) || []).map((x) => x.slice(1, -1)));
    expect(known.size).toBeGreaterThan(30);
    const walk = (d, o = []) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) { if (f.name !== 'artifact') walk(p, o); } else if (p.endsWith('.js')) o.push(p); } return o; };
    const prefixes = new Set(['']), names = new Set();
    for (const f of walk(path.join(ROOT, 'src'))) {
      const t = fs.readFileSync(f, 'utf8');
      for (const m of t.matchAll(/BL\.store\(\s*["']([a-z0-9_]*)["']\s*\)/g)) prefixes.add(m[1]);
      for (const m of t.matchAll(/(?:var|const|let)\s+PFX\s*=\s*["']([a-z0-9_]*)["']/g)) prefixes.add(m[1]);   // Module halten ihr Präfix in PFX
      for (const m of t.matchAll(/\.collection\(\s*["']([a-z0-9_]+)["']\s*\)/g)) names.add(m[1]);
      for (const m of t.matchAll(/\.doc\(\s*["']([a-z0-9_]+)\/[^"']*["']/g)) names.add(m[1]);
    }
    names.delete('coll');   // Platzhalter in der Dokumentation von 10-store.js
    const fehlt = [...names].filter((n) => !known.has(n) && ![...prefixes].some((p) => known.has(p + n)));
    expect(fehlt, 'nicht in KNOWN eingetragen: ' + fehlt.join(', ')).toEqual([]);
    for (const exp of [FIXTURE, realExport()].filter(Boolean)) {
      const fehltD = Object.keys(exp.collections).filter((n) => !known.has(n));
      expect(fehltD, 'Collections der Daten fehlen in KNOWN: ' + fehltD.join(', ')).toEqual([]);
    }
  });
});
