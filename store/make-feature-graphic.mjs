/* Erzeugt die Feature-Grafik für den Play-Store-Eintrag (1024 x 500).
   Ausgabe: store/feature-graphic.svg + .png (Deutsch) und store/feature-graphic-en.svg + .png (Englisch).
   Die SVG-Dateien sind eigenständig (Schriften als Base64 eingebettet, Strichfigur aus data/exvis.js).
   Die PNG-Dateien sind 24 Bit ohne Alphakanal, wie die Play Console es verlangt.
   Aufruf: node store/make-feature-graphic.mjs   (benötigt Playwright-Chromium und sharp aus node_modules) */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { chromium } from 'playwright';
import sharp from 'sharp';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = import.meta.dirname;

function font(pkg, file) { return fs.readFileSync(path.join(ROOT, 'node_modules/@fontsource', pkg, 'files', file)).toString('base64'); }
const FONTS = `
@font-face{font-family:'Inter';font-weight:800;src:url(data:font/woff2;base64,${font('inter', 'inter-latin-800-normal.woff2')}) format('woff2')}
@font-face{font-family:'Inter';font-weight:600;src:url(data:font/woff2;base64,${font('inter', 'inter-latin-600-normal.woff2')}) format('woff2')}
@font-face{font-family:'JetBrains Mono';font-weight:600;src:url(data:font/woff2;base64,${font('jetbrains-mono', 'jetbrains-mono-latin-600-normal.woff2')}) format('woff2')}`;

/* Strichfigur aus der Übungsdarstellung (Pose B des Klimmzugs) */
const ctx = { document: {} };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'src/data/exvis.js'), 'utf8'), ctx);
const frame = ctx.BL.exvis.frame('pullup', 0.62, {});
const STROKE = { t: 7, l: 5, s: 4, h: 3.5, g: 2.5, gw: 3.5, cab: 1.6 };
function pathEl(m) {
  const k = m.c.split(' ');
  const w = k.includes('pad') ? 6 : STROKE[k[0]] || 4;
  const col = k.includes('acc') ? '#3B82F6' : k[0] === 'g' || k[0] === 'gw' ? '#9CA3AF' : k[0] === 'cab' ? '#6B7280' : '#F3F4F6';
  return `<path d="${m.d}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${k.includes('far') ? ' opacity=".38"' : ''}/>`;
}
const figure = ['M8 177.5L232 177.5'].map((d) => `<path d="${d}" fill="none" stroke="#9CA3AF" stroke-width="2.5" stroke-linecap="round"/>`).join('')
  + frame.fixed.map(pathEl).join('') + frame.mv.map(pathEl).join('');

const TEXT = {
  de: { eyebrow: 'GESUNDHEIT · TRAINING · LOKAL', tag: 'Alles lokal. Mit eigenem KI-Coach.', chips: ['Training', 'Schlaf', 'Blutwerte', 'Ernährung'], foot: 'KEIN KONTO · KEINE WERBUNG' },
  en: { eyebrow: 'HEALTH · TRAINING · LOCAL', tag: 'All local. With your own AI coach.', chips: ['Training', 'Sleep', 'Blood tests', 'Nutrition'], foot: 'NO ACCOUNT · NO ADS' }
};

function svg(lang) {
  const t = TEXT[lang];
  let x = 64; const chips = t.chips.map((c) => {
    const w = Math.round(c.length * 10.2 + 34); const s = `<g transform="translate(${x} 382)"><rect width="${w}" height="38" rx="19" fill="none" stroke="#374151" stroke-width="1.5"/><text x="${w / 2}" y="24.5" text-anchor="middle" font-family="JetBrains Mono, monospace" font-weight="600" font-size="14" letter-spacing="1" fill="#D1D5DB">${c.toUpperCase()}</text></g>`;
    x += w + 10; return s;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="500" viewBox="0 0 1024 500" role="img" aria-label="Baseline: ${t.tag}">
<style>${FONTS}</style>
<defs><pattern id="dots" width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.3" fill="#243040"/></pattern></defs>
<rect width="1024" height="500" fill="#0F141B"/>
<rect width="1024" height="500" fill="url(#dots)"/>
<text x="64" y="132" font-family="JetBrains Mono, monospace" font-weight="600" font-size="16" letter-spacing="2.4" fill="#9CA3AF">${t.eyebrow}</text>
<rect x="56" y="196" width="450" height="46" rx="6" fill="#3B82F6" fill-opacity=".34"/>
<text x="60" y="262" font-family="Inter, sans-serif" font-weight="800" font-size="116" letter-spacing="-4.5" fill="#F3F4F6">Baseline</text>
<text x="64" y="324" font-family="Inter, sans-serif" font-weight="600" font-size="30" letter-spacing="-0.5" fill="#D1D5DB">${t.tag}</text>
${chips}
<text x="64" y="466" font-family="JetBrains Mono, monospace" font-weight="600" font-size="13" letter-spacing="2" fill="#6B7280">${t.foot}</text>
<g>
<rect x="636" y="58" width="324" height="384" rx="22" fill="#1A222D" stroke="#2B3644" stroke-width="1.5"/>
<g transform="translate(646 88) scale(1.28)">${figure}</g>
<path d="M664 392H730L748 352L774 424L798 332L816 392H900" fill="none" stroke="#3B82F6" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
<circle cx="928" cy="392" r="8" fill="#60A5FA"/>
</g>
</svg>
`;
}

const browser = await chromium.launch();
try {
  for (const [lang, base] of [['de', 'feature-graphic'], ['en', 'feature-graphic-en']]) {
    const file = path.join(OUT, base + '.svg');
    fs.writeFileSync(file, svg(lang));
    const page = await browser.newPage({ viewport: { width: 1024, height: 500 }, deviceScaleFactor: 1 });
    await page.goto('file://' + file);
    await page.waitForTimeout(300);
    const buf = await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: 1024, height: 500 } });
    await page.close();
    await sharp(buf).flatten({ background: '#0F141B' }).removeAlpha().png().toFile(path.join(OUT, base + '.png'));
    console.log('geschrieben:', base + '.svg', base + '.png');
  }
} finally { await browser.close(); }
