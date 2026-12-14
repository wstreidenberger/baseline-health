/* 2.35.0 (B12): Coach-Markdown wie im Claude-Chat und Diagramme aus ```chart-Blöcken (core/65-chatmd.js). Läuft ohne Browser (vm). */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const ctx = { console, JSON, Math, Date };
ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(['src/core/00-head.js', 'src/core/65-chatmd.js'].map(read).join('\n'), ctx);
const C = ctx.BL.chatmd;

test('Markdown: Überschriften, Zitat, Trennlinie, Aufgaben, Links nur http(s)', () => {
  const h = C.md('## Titel\n> Zitat\n\n---\n- [x] erledigt\n- [ ] offen\n[Quelle](https://example.org/a) und [böse](javascript:alert(1)) **fett** ~~alt~~');
  expect(h).toContain('<h2>Titel</h2>');
  expect(h).toContain('<blockquote><p>Zitat</p></blockquote>');
  expect(h).toContain('<hr>');
  expect(h).toContain('class="task done"');
  expect(h).toContain('<a href="https://example.org/a" target="_blank" rel="noopener noreferrer">Quelle</a>');
  expect(h).not.toContain('href="javascript');
  expect(h).toContain('<b>fett</b>');
  expect(h).toContain('<s>alt</s>');
});

test('Markdown: kein HTML aus dem Text, Code bleibt wörtlich', () => {
  const h = C.md('<img src=x onerror=alert(1)> `**nicht fett**`\n```\n<b>x</b>\n```');
  expect(h).not.toContain('<img');
  expect(h).toContain('<code>**nicht fett**</code>');
  expect(h).toContain('&lt;b&gt;x&lt;/b&gt;');
});

test('Diagramm: Linie, Balken, Donut als SVG mit Beschriftung', () => {
  const line = C.md('```chart\n{"type":"line","title":"Gewicht","unit":"kg","labels":["1.11","8.11","15.11"],"series":[{"name":"Gewicht","data":[82.1,81.4,80.9]}]}\n```');
  expect(line).toContain('<figure class="ch">');
  expect(line).toContain('<svg');
  expect(line).toContain('Gewicht');
  expect((line.match(/<circle/g) || []).length).toBe(3);
  const bar = C.chart({ type: 'bar', labels: ['Mo', 'Di'], series: [{ name: 'A', data: [1, 2] }, { name: 'B', data: [3, 4] }] });
  expect((bar.match(/<rect/g) || []).length).toBe(4);
  expect(bar).toContain('class="ch-leg"');
  const don = C.chart({ type: 'donut', labels: ['Eiweiß', 'Fett', 'KH'], unit: 'g', series: [{ data: [150, 70, 200] }] });
  expect((don.match(/<path/g) || []).length).toBe(3);
  expect(don).toContain('420');
});

test('Diagramm: kaputtes oder unfertiges JSON bleibt Codeblock', () => {
  expect(C.md('```chart\n{"type":"line",\n```')).toContain('<pre><code data-lang="chart">');
  expect(C.md('```chart\n{"type":"line","series":[{"data":[1,2]}]}')).toContain('<pre>');   // Antwort läuft noch: Block nicht geschlossen
  expect(C.chart({ series: [{ data: ['x'] }] })).toBe('');
});

test('Achsenwerte: schöne Schritte', () => {
  expect(JSON.parse(JSON.stringify(C.ticks(0, 9)))).toEqual([0, 2, 4, 6, 8, 10]);
  expect(JSON.parse(JSON.stringify(C.ticks(80.5, 82.3)))).toEqual([80.5, 81, 81.5, 82, 82.5]);
});
