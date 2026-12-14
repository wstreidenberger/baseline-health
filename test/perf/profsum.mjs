/* Auswertung eines .cpuprofile: Eigenzeit und Gesamtzeit je Funktion (Name:Zeile im Build). Aufruf: node test/perf/profsum.mjs <datei> [anzahl] */
import fs from 'node:fs';
const [, , datei, nArg] = process.argv; const N = Number(nArg || 25);
const p = JSON.parse(fs.readFileSync(datei, 'utf8'));
const byId = new Map(p.nodes.map((n) => [n.id, n]));
const self = new Map(); p.samples.forEach((id, i) => { self.set(id, (self.get(id) || 0) + (p.timeDeltas[i] || 0) / 1000); });
const parent = new Map(); p.nodes.forEach((n) => (n.children || []).forEach((c) => parent.set(c, n.id)));
const key = (n) => (n.callFrame.functionName || '(anon)') + ':' + (n.callFrame.lineNumber + 1) + (n.callFrame.url && !/index\.html/.test(n.callFrame.url) ? ' ' + n.callFrame.url.slice(-30) : '');
const sAgg = new Map(), iAgg = new Map();
for (const [id, t] of self) {
  const n = byId.get(id); sAgg.set(key(n), (sAgg.get(key(n)) || 0) + t);
  const seen = new Set(); let cur = id;
  while (cur != null) { const k = key(byId.get(cur)); if (!seen.has(k)) { seen.add(k); iAgg.set(k, (iAgg.get(k) || 0) + t); } cur = parent.get(cur); }
}
const total = [...self.values()].reduce((a, b) => a + b, 0);
const top = (m) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, N).map(([k, v]) => v.toFixed(0).padStart(6) + '  ' + k).join('\n');
console.log('Gesamt ' + total.toFixed(0) + ' ms\n-- Eigenzeit --\n' + top(sAgg) + '\n-- Gesamtzeit --\n' + top(iAgg));
