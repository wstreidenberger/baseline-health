/* K5: Regel "keine Emojis". Android stellt manche Zeichen je nach Schrift als Farb-Emoji dar (Zahnrad U+2699, Warnzeichen U+26A0,
   Haken U+2713, Kreuz U+2715, schräge Pfeile U+2197/U+2198 u. a.). Der Test durchsucht alle Quelltexte unter src/ nach Zeichen,
   die als Emoji gezeichnet werden können, und prüft, dass das Training-Modul stattdessen Inline-SVG-Symbole verwendet. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/* Emoji-fähige Bereiche: Verschiedenes/Dingbats (U+2600-27BF), Pfeile mit Emoji-Variante (U+2194-2199, U+21A9-21AA),
   technische Symbole (U+231A-23FF), Pfeile/Symbole (U+2B00-2BFF), Emoji-Ebenen (U+1F000-1FFFF), Variation Selector-16, ZWJ */
const EMOJI_PRONE = /[↔-↙↩↪⌚-⏿Ⓜ☀-➿⤴⤵⬀-⯿\u{1F000}-\u{1FFFF}️‍]/u;

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(js|mjs|html|css|json)$/.test(e.name)) out.push(p);
  }
  return out;
}

test.describe('Keine Emoji-Zeichen in der Oberfläche (K5)', () => {
  test('src/ enthält keine Zeichen, die Android als Emoji darstellen kann', () => {
    const hits = [];
    for (const f of walk(path.join(ROOT, 'src'))) {
      const lines = fs.readFileSync(f, 'utf8').split('\n');
      lines.forEach((l, i) => {
        const m = l.match(EMOJI_PRONE);
        if (m) hits.push(path.relative(ROOT, f) + ':' + (i + 1) + ' U+' + m[0].codePointAt(0).toString(16).toUpperCase());
      });
    }
    expect(hits, 'Emoji-anfällige Zeichen gefunden:\n' + hits.join('\n')).toEqual([]);
  });

  test('Modul-Quellen und Vorlagen nutzen die SVG-Symbole des Trainings', () => {
    const tpl = fs.readFileSync(path.join(ROOT, 'src/modules/tl/template.html'), 'utf8');
    expect(tpl, 'Das Zahnrad entfällt seit 1.9 (B3)').not.toContain('class="gear"');
    const js = fs.readFileSync(path.join(ROOT, 'src/modules/tl/script.js'), 'utf8');
    expect(js).toContain("ico('warn')");
    expect(js).toContain("ico('check')");
    expect(js).toContain("ico('x')");
  });
});
