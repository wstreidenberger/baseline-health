#!/usr/bin/env node
/* ===================================================================
   bundle-native.mjs – bündelt src/native/plugins.js (Capacitor-Plugins -> window.Cap) mit esbuild nach $BL_WWW/native.js (PLAN.md 2.4)
   =================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const ROOT = path.resolve(import.meta.dirname, '..');
if (process.env.BL_TARGET === 'artifact') { console.log('native.js: übersprungen (BL_TARGET=artifact)'); process.exit(0); }   // das Artifact hat kein native.js
const WWW = path.resolve(ROOT, process.env.BL_WWW || 'www');
const out = path.join(WWW, 'native.js');

try {
  const r = await build({
    entryPoints: [path.join(ROOT, 'src/native/plugins.js')],
    bundle: true, format: 'iife', target: 'es2020', minify: true, write: false, logLevel: 'warning',
    outfile: out, legalComments: 'none'
  });
  fs.mkdirSync(WWW, { recursive: true });
  const tmp = `${out}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, r.outputFiles[0].contents);
  fs.renameSync(tmp, out);
  console.log(`native.js: ${path.relative(ROOT, out)} ${(r.outputFiles[0].contents.length / 1024).toFixed(1)} KB`);
} catch (e) {
  console.error('FEHLER beim Bündeln von src/native/plugins.js: ' + (e.message || e));
  process.exit(1);
}
