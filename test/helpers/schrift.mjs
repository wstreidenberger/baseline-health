/* Nachbildung der Android-Systemschrift (Faktor f): vergrößert alle font-size-Angaben in Stilen, auch in Shadow-Roots. Verfahren aus plan-2311/werkzeug/schrift-shots.spec.mjs. */
export const schriftSkala = (f) => `(() => { const F=${f};
  const fix = (css) => css.replace(/(font-size\\s*:\\s*)([\\d.]+)(px|rem)/g, (m,a,n,u)=>a+(+n*(u==='rem'?16:1)*F).toFixed(2)+'px')
    .replace(/(font\\s*:[^;}]*?)(\\b[\\d.]+)(px|rem)(\\s*\\/|\\s+[a-zA-Z"'])/g, (m,a,n,u,b)=>a+(+n*(u==='rem'?16:1)*F).toFixed(2)+'px'+b);
  const doStyle = (s) => { if (s.__fx) return; s.__fx=1; s.textContent = fix(s.textContent); };
  const walk = (root) => { root.querySelectorAll('style').forEach(doStyle); (root.adoptedStyleSheets||[]).forEach((sh)=>{ if(sh.__fx) return; sh.__fx=1; const t=[...sh.cssRules].map(r=>r.cssText).join('\\n'); sh.replaceSync(fix(t)); });
    root.querySelectorAll('[style*="font"]').forEach((e)=>{ if(e.__fx) return; e.__fx=1; e.setAttribute('style', fix(e.getAttribute('style'))); });
    root.querySelectorAll('*').forEach((e)=>{ if(e.shadowRoot) walk(e.shadowRoot); }); };
  walk(document); new MutationObserver(()=>walk(document)).observe(document,{subtree:true,childList:true});
  document.querySelectorAll('*').forEach((e)=>{ if(e.shadowRoot) new MutationObserver(()=>walk(e.shadowRoot)).observe(e.shadowRoot,{subtree:true,childList:true}); });
})()`;
export const setzeSchrift = (page, f) => page.evaluate(schriftSkala(f));
