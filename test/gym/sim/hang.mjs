/* Bei Hänger: mehrfach anhalten und die Funktionsnamen samt Stelle sammeln */
export async function hangWatch(page) {
  const cdp = await page.context().newCDPSession(page); await cdp.send('Debugger.enable');
  const seen = {}; let got = 0;
  cdp.on('Debugger.paused', async (e) => { got++;
    for (const f of e.callFrames.slice(0, 8)) { const k = f.functionName + '@' + f.location.lineNumber + ':' + f.location.columnNumber; if (!seen[k]) { let src = ''; try { const s = (await cdp.send('Debugger.getScriptSource', { scriptId: f.location.scriptId })).scriptSource.split('\n')[f.location.lineNumber]; src = s.slice(Math.max(0, f.location.columnNumber - 150), f.location.columnNumber + 200); } catch (x) { src = '?'; } seen[k] = { n: 0, src }; } seen[k].n++; }
    cdp.send('Debugger.resume').catch(() => {}); });
  return async () => { for (let i = 0; i < 25; i++) { await cdp.send('Debugger.pause').catch(() => {}); await new Promise((r) => setTimeout(r, 150)); } return seen; };
}
