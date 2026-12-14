/* X7: liest die drei Texttabellen aus docs/PLAN-EXVIS-2.md („Bauplan X7“, Abschnitt „Texte“) und liefert {de, en}.
   Aufruf zum Schreiben: node tools/exvis2-x7-texte.mjs schreiben  (hängt die Schlüssel an src/i18n/parts/exvis2.{de,en}.json an oder ersetzt sie). Die Unit-Tests benutzen parse(). */
import fs from 'node:fs';
export function parse(root = '.') {
  const plan = fs.readFileSync(root + '/docs/PLAN-EXVIS-2.md', 'utf8');
  const i0 = plan.indexOf('## Bauplan X7: Seitheben Maschine'), i1 = plan.indexOf('### Risiken', i0), txt = plan.slice(plan.indexOf('### Texte', i0), i1);
  const de = {}, en = {}; let prefix = null;
  for (const l of txt.split('\n')) {
    const h = /^\*\*Tabelle \d: /.test(l); if (h) { prefix = null; continue; }
    const hp = /^\| Schlüssel `(exvis2\.[a-z_]+)\.` \|/.exec(l); if (hp) { prefix = hp[1] + '.'; continue; }
    if (!l.startsWith('| `')) continue;
    const cells = l.replace(/^\| /, '').split(' | ').slice(0, 3).map((c) => c.replace(/ \|$/, '')); if (cells.length < 3) throw new Error('Zeile nicht lesbar: ' + l.slice(0, 80));
    const m = [null, cells[0].replace(/ \(ohne Vorsatz der Übung\)$/, ''), cells[1], cells[2]];
    let keys = m[1].match(/`[^`]+`/g).map((k) => k.slice(1, -1)), full = /^exvis2\.ui\./.test(keys[0]);
    if (keys.length > 1) { const base = keys[0].replace(/\.[a-z]$/, '.'); keys = [keys[0]].concat(keys.slice(1).map((k) => base + k.slice(1))); }
    const dd = keys.length > 1 ? m[2].split(' / ') : [m[2]], ee = keys.length > 1 ? m[3].split(' / ') : [m[3]];
    if (dd.length !== keys.length || ee.length !== keys.length) throw new Error('Zahl der Teile: ' + keys.join(','));
    keys.forEach((k, n) => { const key = full ? k : (prefix || (() => { throw new Error('Vorsatz fehlt'); })()) + k; de[key] = dd[n]; en[key] = ee[n]; });
  }
  return { de, en };
}
if (process.argv[2] === 'schreiben') {
  const t = parse('.');
  for (const lg of ['de', 'en']) {
    const f = 'src/i18n/parts/exvis2.' + lg + '.json', o = JSON.parse(fs.readFileSync(f, 'utf8'));
    for (const k of Object.keys(o)) if (/^exvis2\.seitm(_[rs])?\./.test(k) || k === 'exvis2.ui.wert.ellbogenhub') delete o[k];
    Object.assign(o, t[lg]); fs.writeFileSync(f, JSON.stringify(o, null, 1) + '\n');
    console.log(lg, Object.keys(t[lg]).length, 'Schlüssel');
  }
}
