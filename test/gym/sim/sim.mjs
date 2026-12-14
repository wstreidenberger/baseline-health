/* Ganze Einheit simulieren (03.12.2026): des Nutzers Training mit Kopie seiner Daten wie am Handy durchspielen und nach jedem Schritt das Layout prüfen.
   Nur gegen das simulierte window.claude (sessionStorage), nie gegen die echte Datenbank. */
import { tl, rootEval, closeFeedback, dbSessions, openSession } from '../gym.mjs';

/** Layout-Prüfung der Trainingsansicht: Elemente rechts/links außerhalb, waagrechtes Scrollen, Knöpfe unter der unteren Leiste oder abgeschnitten.
    Gibt eine Liste kurzer Befunde zurück (leer = in Ordnung). */
export const audit = (page) => page.evaluate(() => {
  const r = BL.nav.root('tl'); const W = window.innerWidth, H = window.innerHeight; const out = [];
  const de = document.scrollingElement || document.documentElement;
  if (de.scrollWidth > W + 1) out.push('Seite waagrecht scrollbar: ' + de.scrollWidth + ' > ' + W);
  const name = (e) => { const t = (e.getAttribute('aria-label') || e.textContent || e.value || e.placeholder || '').replace(/\s+/g, ' ').trim().slice(0, 40); const a = [...e.attributes].filter((x) => x.name.startsWith('data-')).map((x) => x.name + (x.value ? '=' + x.value.slice(0, 12) : '')).slice(0, 2).join(' '); return e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : '') + (a ? '[' + a + ']' : '') + ' „' + t + '“'; };
  const clipX = (e) => { /* sichtbarer waagrechter Bereich: Vorfahren mit overflow-x != visible schneiden ab */
    let L = 0, R = W; for (let p = e.parentElement || (e.getRootNode() && e.getRootNode().host); p; p = p.parentElement || (p.getRootNode && p.getRootNode().host)) { const cs = getComputedStyle(p); if (cs.overflowX !== 'visible') { const b = p.getBoundingClientRect(); L = Math.max(L, b.left); R = Math.min(R, b.right); if (cs.overflowX === 'auto' || cs.overflowX === 'scroll') return null; } if (p === document.body) break; } return [L, R]; };
  const vis = (e) => { const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) return false; const b = e.getBoundingClientRect(); return b.width > 2 && b.height > 2; };
  const all = [...r.querySelectorAll('button, input, select, textarea, [role=button], .set, .card, .partq, .sheet, .fb, h1, h2, h3, .exname, .rmeta, #aim-txt, .toast')];
  const bar = r.getElementById('bar'); const barTop = bar && vis(bar) ? bar.getBoundingClientRect().top : H;
  const inter = [];
  const stuck = (e) => { for (let p = e; p && p !== document.body; p = p.parentElement || (p.getRootNode && p.getRootNode().host)) { const ps = getComputedStyle(p).position; if (ps === 'sticky' || ps === 'fixed') return true; } return false; };
  /* Zahl im Feld breiter als das Feld (abgeschnitten) */
  for (const e of r.querySelectorAll('input[data-f], input[data-df]')) { if (!vis(e)) continue; const t = e.value || e.placeholder; if (!t) continue;
    const cs = getComputedStyle(e); const m = document.createElement('span'); m.style.cssText = 'position:absolute;left:-9999px;visibility:hidden;white-space:pre'; r.appendChild(m);
    ['fontFamily', 'fontWeight', 'fontStyle', 'letterSpacing', 'fontVariantNumeric', 'fontFeatureSettings'].forEach((k) => { m.style[k] = cs[k]; }); m.style.setProperty('font-size', cs.fontSize); m.textContent = t; m.__fx = 1;
    const k0 = parseFloat(getComputedStyle(m).fontSize) / parseFloat(cs.fontSize); const tw = m.getBoundingClientRect().width / (k0 || 1); m.remove(); const _ =0, avail = e.getBoundingClientRect().width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - parseFloat(cs.borderLeftWidth) - parseFloat(cs.borderRightWidth);
    if (tw > avail + 1) out.push('Zahl abgeschnitten (' + Math.round(tw) + ' > ' + Math.round(avail) + ' px): ' + name(e)); }
  for (const e of all) {
    if (!vis(e)) continue; const b = e.getBoundingClientRect();
    if (b.bottom < 0 || b.top > H) continue;
    const c = clipX(e); if (c === null) continue;
    if (b.right > W + 1) out.push('rechts außerhalb (' + Math.round(b.right - W) + ' px): ' + name(e));
    else if (b.left < -1) out.push('links außerhalb (' + Math.round(-b.left) + ' px): ' + name(e));
    if (e.matches('button, input, [role=button]')) {
      if (bar && !bar.contains(e) && !e.closest('.sheet, .ov, [role=dialog]') && b.top < barTop - 4 && b.bottom > barTop + 4 && b.top > 0) {
        const cx = b.left + b.width / 2, cy = (b.top + Math.min(b.bottom, barTop)) / 2; const hit = r.elementFromPoint(cx, Math.max(cy, b.top + 2));
        if (hit && !e.contains(hit) && !hit.contains(e)) out.push('Knopf halb unter der Leiste: ' + name(e));
      }
      if (e.matches('button') && e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflow !== 'visible') out.push('Knopftext abgeschnitten: ' + name(e));
      if (b.top >= 0 && b.bottom <= barTop) inter.push([e, b]);
    }
  }
  /* sich überlappende Knöpfe (sichtbar, keiner im anderen) */
  for (let i = 0; i < inter.length; i++) for (let j = i + 1; j < inter.length; j++) {
    const [a, A] = inter[i], [b, B] = inter[j]; if (a.contains(b) || b.contains(a)) continue;
    if ((a.matches('[data-rpm]') && b.matches('[data-f]')) || (b.matches('[data-rpm]') && a.matches('[data-f]'))) continue;   /* ± liegen gewollt im Wdh-Feld */
    if (stuck(a) !== stuck(b)) continue;   /* feste Kopfzeile über gescrolltem Inhalt */
    const ox = Math.min(A.right, B.right) - Math.max(A.left, B.left), oy = Math.min(A.bottom, B.bottom) - Math.max(A.top, B.top);
    if (ox > 4 && oy > 4) out.push('Knöpfe überlappen: ' + name(a) + ' / ' + name(b));
  }
  return [...new Set(out)];
});

/** Zustand der Live-Ansicht kurz */
export const live = (page) => rootEval(page, (r) => {
  const f = r.querySelector('.focus'); const rows = f ? [...f.querySelectorAll('.set')] : [];
  const cur = rows.findIndex((x) => x.classList.contains('zqcur') && !x.classList.contains('on'));
  const open = rows.findIndex((x) => !x.classList.contains('on'));
  const tabs = [...r.querySelectorAll('.sstabs [data-ssgo]')].map((b) => [b.dataset.ssgo, b.getAttribute('aria-pressed'), b.textContent.trim()]);
  const segs = [...r.querySelectorAll('.segs [data-jump]')].map((b) => ({ j: b.dataset.jump, ex: b.dataset.ex, cls: b.className, n: (b.getAttribute('aria-label') || '').split(',')[0] }));
  return { cur, open, n: rows.length, part: !!r.querySelector('.focus .partq'), fb: !!r.querySelector('[data-fbdone]'), tabs, segs, title: (r.querySelector('.sstabs [aria-pressed="true"] span') || r.querySelector('.focus .exname') || {}).textContent };
});

/** Ein echter Fingertipp auf ein Element; prüft vorher, ob an der Stelle wirklich dieses Element liegt. Gibt null oder einen Befund zurück. */
export async function fingerTap(page, loc, what) {
  const D = process.env.BL_SIM_DEBUG ? (m) => console.log('    fT', what, m) : () => {};
  D('scroll'); await loc.scrollIntoViewIfNeeded({ timeout: 3000 }).catch(() => {}); D('box');
  const b = await loc.boundingBox({ timeout: 3000 }).catch(() => null); if (!b) return what + ': nicht sichtbar';
  const x = b.x + b.width / 2, y = b.y + b.height / 2;
  const hit = await loc.evaluate((el, [x, y]) => { const e = el.getRootNode().elementFromPoint(x, y); return !e ? 'nichts' : (el === e || el.contains(e)) ? 'ok' : (e.id || e.className || e.tagName); }, [x, y]);
  D('hit ' + hit + ' ' + Math.round(x) + ',' + Math.round(y)); await page.touchscreen.tap(x, y); D('tapped'); await page.waitForTimeout(150); D('done');
  return hit === 'ok' ? null : what + ': Tipp trifft ' + hit + ' statt des Knopfs';
}

/** Werte, die das Training liefert, mit dem DB-Stand vergleichen: jede abgehakte Zeile der UI muss in der offenen Einheit stehen */
export async function compareDb(page) {
  await page.waitForTimeout(1500);
  const s = await openSession(page) || (await dbSessions(page))[0];
  return s;
}
export { closeFeedback };
