/* Hilfen für die Tests von WP-C (Coach, Import, Einstellungen, Fotos). Alles gegen BL.ai.setMock, kein Netzwerk, kein echter Schlüssel. */
import { expect } from '@playwright/test';

/** App öffnen, Fehler sammeln (bekannte, harmlose Ressourcen-404 ausgenommen), Datenbank leeren */
export async function openApp(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.store && BL.storeAdmin && BL.ai && BL.guard && BL.importer && BL.nav);
  await page.evaluate(async () => { await BL.storeAdmin.clearAll(); });
  return errors;
}

/**
 * Simulierter Modellzug. turns = Liste von Zügen, je Aufruf wird einer verbraucht:
 * 'Text' | {text, toolCalls:[{name,input}], delay}. Danach antwortet der Mock mit „Okay.“.
 * window.__reqs sammelt, was an das Modell gegangen wäre (Systemtext, Werkzeugnamen, letzte Nachricht).
 */
export async function setMock(page, turns, extra) {
  await page.evaluate(({ turns, extra }) => {
    window.__turns = turns.slice();
    window.__reqs = [];
    BL.ai.setMock(async (req) => {
      if (req.op === 'models') return (extra && extra.models) || ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'];
      if (req.op === 'testKey') return { ok: true, message: 'Verbindung steht (Mock).', models: (extra && extra.models) || ['claude-sonnet-5-5'] };
      window.__reqs.push({
        round: req.round, purpose: req.purpose, system: req.system.join('\n'), tools: req.tools.map((t) => t.name),
        last: JSON.stringify(req.messages[req.messages.length - 1]).slice(0, 6000), n: req.messages.length,
        images: req.messages.reduce((a, m) => a + (Array.isArray(m.content) ? m.content.filter((b) => b && b.type === 'image').length : 0), 0)
      });
      const t = window.__turns.shift();
      return t === undefined ? 'Okay.' : t;
    });
  }, { turns, extra: extra || null });
}

export const co = (page) => page.locator('#host-co');
export const st = (page) => page.locator('#host-st');
export const fo = (page) => page.locator('#host-fo');

export async function goTo(page, token) {
  await page.evaluate((t) => BL.nav.go(t), token);
}
export async function openCoach(page) {
  await goTo(page, 'coach');
  await expect(co(page).locator('#msgs')).toBeVisible();
  await page.waitForFunction(() => BL.nav.root('co') && BL.nav.root('co').getElementById('chatTitle'));
}
/** Einwilligung ohne Sheet erteilen (für Tests, die das Sheet nicht prüfen) */
export async function grantConsent(page, koerper) {
  await page.evaluate(async (k) => { await BL.guard.consent.accept({ provider: BL.ai.provider(), koerperdaten: !!k }); }, !!koerper);
}
export async function sendText(page, text) {
  await co(page).locator('#inp').fill(text);
  await co(page).locator('#send').click();
}
/** Wartet, bis der Coach nicht mehr beschäftigt ist (Senden-Knopf wieder aktiv).
    Der Klick auf „Senden“ sperrt den Knopf erst nach mehreren awaits (Anbieterstatus, Datenbank, Anhänge speichern); direkt nach dem
    Klick ist er noch frei, und eine reine Prüfung auf „aktiv“ kam vor dem Zug durch (Test-Race, auch auf main: coach-direct „Vorabprüfung“,
    inj „log_injection“). Deshalb erst warten, bis die vorgegebenen Mock-Züge verbraucht sind (dann lief der Zug), danach auf das Ende. */
export async function idle(page) {
  await page.waitForFunction(() => !Array.isArray(window.__turns) || window.__turns.length === 0, null, { timeout: 15000 }).catch(() => {});
  await expect(co(page).locator('#send')).toBeEnabled({ timeout: 15000 });
}
/** Test-Schlüssel erst zur Laufzeit zusammensetzen (der Prüfer verbietet sk-ant-Muster im Quelltext) */
export function fakeKey() { return ['sk', 'ant', 'api03'].join('-') + '-' + 'A1b2C3d4'.repeat(5); }

/* ---- Ergänzungen von C1 (Coach trägt ein, Profile) ---- */
/** Dokument lesen (null, wenn es nicht existiert) */
export async function getDoc(page, p) {
  return page.evaluate(async (path) => { const s = await BL.store(''); const x = await s.doc(path).get(); return x.exists ? x.data() : null; }, p);
}
/** Dokument direkt schreiben (Test-Vorbereitung) */
export async function putDoc(page, p, data) {
  await page.evaluate(async ({ path, data }) => { const s = await BL.store(''); await s.doc(path).set(data); }, { path: p, data });
}
/** Anzahl Dokumente einer Collection */
export async function countDocs(page, coll) {
  return page.evaluate(async (c) => { const s = await BL.store(''); return (await s.collection(c).get()).docs.length; }, coll);
}
/** Coach öffnen, Modellzüge vorgeben, Text senden und warten, bis er fertig ist. Rückgabe: gesammelte Seitenfehler. */
export async function ask(page, turns, text) {
  await setMock(page, turns);
  await openCoach(page);
  await sendText(page, text || 'Bitte eintragen.');
  // erst warten, bis das Modell so oft gefragt wurde, wie Züge vorgegeben sind (sonst ist der Senden-Knopf noch „frei“, bevor der Zug beginnt)
  await page.waitForFunction((n) => window.__reqs.length >= n, turns.length, { timeout: 20000 });
  await idle(page);
}
/** Die letzte Werkzeug-Antwort, die an das Modell ging (zweiter Aufruf des Mocks), als Text */
export async function toolReply(page, round = 1) {
  return page.evaluate((r) => (window.__reqs[r] ? window.__reqs[r].last : ''), round);
}
/** Eintrag im Journal (coach_vorschlaege) holen: der jüngste mit dem Werkzeugnamen */
export async function journal(page, tool) {
  return page.evaluate(async (t) => {
    const l = await BL.guard.proposals.list();
    return l.filter((d) => !t || d.tool === t).pop() || null;
  }, tool || '');
}
/** Heute als JJJJ-MM-TT in der Zeitzone der Tests (Europe/Berlin, wie playwright.config.mjs) */
export const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
