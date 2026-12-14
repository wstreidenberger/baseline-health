/* HTML-Seiten des Workers (deutsch, dunkel, ohne externe Ressourcen, ohne Skripte). Alles Fremde (Client-Namen, Adressen) wird maskiert. */

export const esc = (s: unknown): string => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const CSS = `
:root{--paper:#0F141B;--surface:#1A222D;--surface2:#222c39;--ink:#E8EDF4;--muted:#9AA7B8;--line:#2c3746;--accent:#3B82F6;--accent-ink:#fff;--warn:#F59E0B;--bad:#F87171;--ok:#34D399}
@media(prefers-color-scheme:light){:root{--paper:#F4F6F9;--surface:#fff;--surface2:#eef2f7;--ink:#111827;--muted:#556070;--line:#d6dde7;--accent:#2563EB;--bad:#B91C1C;--ok:#047857;--warn:#B45309}}
*{box-sizing:border-box}
html{color-scheme:dark light}
body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.5 Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-text-size-adjust:100%}
main{max-width:34rem;margin:0 auto;padding:2rem 1rem 3rem}
h1{font-size:1.35rem;line-height:1.25;margin:0 0 .5rem}
h2{font-size:1.05rem;margin:1.5rem 0 .5rem}
p{margin:.5rem 0}
.card{background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:1.1rem 1.1rem 1.2rem;margin:1rem 0}
.muted{color:var(--muted);font-size:.9rem}
label{display:block;font-weight:600;margin:.9rem 0 .3rem}
input[type=email],input[type=text]{width:100%;padding:.75rem .8rem;border-radius:10px;border:1px solid var(--line);background:var(--surface2);color:var(--ink);font:inherit}
input[type=text].code{font-size:1.6rem;letter-spacing:.35em;text-align:center;font-variant-numeric:tabular-nums}
input:focus-visible,button:focus-visible,a:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
.btn{display:inline-block;width:100%;margin-top:.8rem;padding:.8rem 1rem;border-radius:10px;border:1px solid var(--line);background:var(--surface2);color:var(--ink);font:inherit;font-weight:600;text-align:center;text-decoration:none;cursor:pointer}
.btn.primary{background:var(--accent);border-color:var(--accent);color:var(--accent-ink)}
.btn.danger{background:transparent;border-color:var(--bad);color:var(--bad)}
.row{display:flex;gap:.6rem}.row .btn{width:100%}
.err{color:var(--bad);margin:.6rem 0;font-weight:600}
.note{border-left:3px solid var(--warn);padding:.2rem .8rem;margin:.8rem 0;color:var(--ink)}
.scope{display:flex;gap:.6rem;align-items:flex-start;margin:.7rem 0;font-weight:400}
.scope input{margin-top:.3rem;width:1.1rem;height:1.1rem}
.kv{display:grid;grid-template-columns:auto 1fr;gap:.2rem .8rem;margin:.6rem 0}
.kv dt{color:var(--muted)}.kv dd{margin:0;word-break:break-all}
code,.mono{font-family:"JetBrains Mono",ui-monospace,Menlo,Consolas,monospace;font-size:.92em}
.url{display:block;padding:.7rem .8rem;border-radius:10px;border:1px dashed var(--line);background:var(--surface2);word-break:break-all;user-select:all;margin:.6rem 0}
.sep{display:flex;align-items:center;gap:.8rem;color:var(--muted);margin:1.1rem 0 .3rem}.sep:before,.sep:after{content:"";flex:1;border-top:1px solid var(--line)}
a{color:var(--accent)}
ol{padding-left:1.2rem}li{margin:.35rem 0}
`;

export function layout(title: string, body: string, lang = "de"): string {
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><meta name="referrer" content="no-referrer"><title>${esc(title)}</title><style>${CSS}</style></head><body><main>${body}</main></body></html>`;
}

export function errorPage(title: string, message: string, hint = ""): string {
  return layout(title, `<h1>${esc(title)}</h1><div class="card"><p role="alert">${esc(message)}</p>${hint ? `<p class="muted">${esc(hint)}</p>` : ""}</div>`);
}

export interface LoginView {
  rid: string;
  heading: string;
  clientName?: string;
  redirectHost?: string;
  clientDomain?: string;
  loopback?: boolean;
  emailEnabled: boolean;
  emailRestricted: boolean;
  googleEnabled: boolean;
  error?: string;
  deleteMode?: boolean;
}

export function loginPage(v: LoginView): string {
  const who = v.clientName
    ? `<p><strong>${esc(v.clientName)}</strong> möchte sich mit deinem Baseline-Konto verbinden.</p>` +
      `<dl class="kv"><dt>Weiterleitung an</dt><dd>${esc(v.redirectHost || "")}</dd>${v.clientDomain ? `<dt>Herausgeber</dt><dd>${esc(v.clientDomain)}</dd>` : ""}</dl>`
    : "";
  const warn = v.loopback ? `<p class="note">Die Weiterleitung geht an eine App auf diesem Gerät. Fahre nur fort, wenn du die Anmeldung gerade selbst gestartet hast.</p>` : "";
  const google = v.googleEnabled ? `<a class="btn primary" href="/login/google/start?rid=${encodeURIComponent(v.rid)}">Mit Google anmelden</a>` : "";
  const email = v.emailEnabled
    ? `${v.googleEnabled ? `<div class="sep">oder</div>` : ""}<form method="post" action="/login/email/start"><input type="hidden" name="rid" value="${esc(v.rid)}"><label for="email">E-Mail-Adresse</label><input id="email" name="email" type="email" inputmode="email" autocomplete="email" required maxlength="254"><button class="btn ${v.googleEnabled ? "" : "primary"}" type="submit">Code per E-Mail senden</button></form>${v.emailRestricted ? `<p class="muted">Der E-Mail-Code ist nur für freigeschaltete Adressen verfügbar.</p>` : ""}`
    : "";
  const none = !v.googleEnabled && !v.emailEnabled ? `<p class="err" role="alert">Auf diesem Server ist keine Anmeldeart eingerichtet.</p>` : "";
  return layout(v.heading, `<h1>${esc(v.heading)}</h1><div class="card">${who}${warn}${v.error ? `<p class="err" role="alert" aria-live="polite">${esc(v.error)}</p>` : ""}${google}${email}${none}</div><p class="muted">Baseline Cloud speichert nur Zusammenfassungen deiner App-Daten, wenn du es dort einschaltest. <a href="/privacy">Datenschutz</a></p>`);
}

export function codePage(p: { rid: string; maskedEmail: string; error?: string; devCode?: string }): string {
  return layout("Code eingeben", `<h1>Code eingeben</h1><div class="card"><p>Wir haben einen 6-stelligen Code an <strong>${esc(p.maskedEmail)}</strong> gesendet, falls die Adresse gültig ist. Er gilt 10 Minuten.</p>${p.devCode ? `<p class="note">Entwicklungsmodus: Code <code>${esc(p.devCode)}</code></p>` : ""}${p.error ? `<p class="err" role="alert" aria-live="polite">${esc(p.error)}</p>` : ""}<form method="post" action="/login/email/verify"><input type="hidden" name="rid" value="${esc(p.rid)}"><label for="code">Code</label><input id="code" class="code" name="code" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]*" maxlength="9" required autofocus><button class="btn primary" type="submit">Anmelden</button></form><p class="muted"><a href="/authorize?rid=${encodeURIComponent(p.rid)}">Andere Anmeldeart oder neuen Code anfordern</a></p></div>`);
}

export interface ConsentView {
  rid: string;
  clientName: string;
  clientDomain?: string;
  redirectHost: string;
  loopback: boolean;
  email: string;
  requested: string[];
}
const SCOPE_TEXT: Record<string, { label: string; text: string }> = {
  "baseline.read": { label: "Lesen", text: "Profil, Training, Blutwerte, Ernährung, Supplements, Ziele und App-Konfiguration; Körperwerte nur, wenn du sie in der App freigegeben hast." },
  "baseline.propose": { label: "Vorschläge anlegen", text: "Änderungen an Einstellungen, Trainingsplan, Zielen oder Importe vorschlagen. Nichts wird ohne deine Bestätigung in der Baseline-App übernommen." },
};
export function consentPage(v: ConsentView): string {
  const rows = Object.entries(SCOPE_TEXT).filter(([k]) => v.requested.includes(k) || k === "baseline.read").map(([k, s]) => {
    const required = k === "baseline.read";
    return `<label class="scope"><input type="checkbox" name="scope" value="${esc(k)}" checked${required ? " disabled" : ""}><span><strong>${esc(s.label)}</strong>${required ? ` <span class="muted">(erforderlich)</span>` : ""}<br><span class="muted">${esc(s.text)}</span></span></label>`;
  }).join("");
  return layout("Zugriff erlauben", `<h1>Zugriff auf deine Baseline-Daten erlauben?</h1><div class="card"><p><strong>${esc(v.clientName)}</strong> möchte auf das Baseline-Konto <strong>${esc(v.email)}</strong> zugreifen.</p><dl class="kv"><dt>Weiterleitung an</dt><dd>${esc(v.redirectHost)}</dd>${v.clientDomain ? `<dt>Herausgeber</dt><dd>${esc(v.clientDomain)}</dd>` : `<dt>Name</dt><dd>vom Programm selbst angegeben, nicht geprüft</dd>`}</dl>${v.loopback ? `<p class="note">Die Weiterleitung geht an eine App auf deinem Computer. Erlaube nur, wenn du die Verbindung gerade selbst gestartet hast.</p>` : ""}<form method="post" action="/authorize/decision"><input type="hidden" name="rid" value="${esc(v.rid)}">${rows}<p class="muted">Der Anbieter dieser KI verarbeitet die Daten, die sie abruft, nach eigenen Datenschutzbestimmungen. Du kannst den Zugriff jederzeit in der App beenden (Serverdaten löschen).</p><div class="row"><button class="btn" name="decision" value="deny" type="submit">Ablehnen</button><button class="btn primary" name="decision" value="approve" type="submit">Erlauben</button></div></form></div>`);
}

export function deleteConfirmPage(p: { rid: string; email: string; error?: string }): string {
  return layout("Konto löschen", `<h1>Konto und Serverdaten löschen</h1><div class="card"><p>Angemeldet als <strong>${esc(p.email)}</strong>.</p><p>Gelöscht werden alle auf dem Server gespeicherten Zusammenfassungen, Vorschläge, verbundene Anwendungen (Claude, ChatGPT, App) und das Konto selbst. Das kann nicht rückgängig gemacht werden. Die Daten auf deinem Gerät bleiben unverändert.</p>${p.error ? `<p class="err" role="alert">${esc(p.error)}</p>` : ""}<form method="post" action="/account/delete"><input type="hidden" name="rid" value="${esc(p.rid)}"><button class="btn danger" type="submit">Endgültig löschen</button></form></div>`);
}
export function deleteDonePage(): string {
  return layout("Konto gelöscht", `<h1>Konto gelöscht</h1><div class="card"><p>Dein Konto und alle Serverdaten wurden gelöscht. Verbundene Anwendungen haben keinen Zugriff mehr.</p><p class="muted">Protokolleinträge ohne Inhalte werden anonymisiert und nach 90 Tagen entfernt.</p></div>`);
}

export function homePage(origin: string): string {
  return layout("Baseline Cloud", `<h1>Baseline Cloud</h1><div class="card"><p>Optionaler Server der Baseline-App: Er hält Zusammenfassungen deiner Daten bereit, damit Claude oder ChatGPT sie in deinem eigenen Konto abfragen können. Ohne dass du es in der App einschaltest, wird nichts übertragen.</p><p><a class="btn primary" href="/connect">Mit Claude oder ChatGPT verbinden</a></p><p><a class="btn" href="/privacy">Datenschutzerklärung</a></p><p><a class="btn" href="/account/delete">Konto und Serverdaten löschen</a></p></div><p class="muted mono">${esc(origin)}</p>`);
}

export function connectPage(origin: string): string {
  const url = origin + "/mcp";
  return layout("Verbinden", `<h1>Baseline mit Claude oder ChatGPT verbinden</h1><div class="card"><p>Connector-Adresse (genau so eintragen, mit <code>/mcp</code> am Ende):</p><code class="url">${esc(url)}</code><h2>Claude</h2><ol><li>Auf claude.ai im Browser: <a href="https://claude.ai/customize/connectors" rel="noopener noreferrer">Customize &gt; Connectors</a> öffnen.</li><li>&bdquo;+&ldquo; &gt; &bdquo;Add custom connector&ldquo;, Name <em>Baseline</em>, die Adresse oben einfügen.</li><li>Anmeldung mit demselben Konto wie in der App, dann &bdquo;Erlauben&ldquo;.</li><li>Im Chat über &bdquo;+&ldquo; &gt; Connectors &bdquo;Baseline&ldquo; einschalten.</li></ol><h2>ChatGPT</h2><ol><li>Nur im Web, mit Plus, Pro, Business, Enterprise oder Edu: Einstellungen &gt; Apps &gt; Erweitert &gt; Entwicklermodus einschalten.</li><li><a href="https://chatgpt.com/plugins" rel="noopener noreferrer">chatgpt.com/plugins</a> &gt; &bdquo;+&ldquo; &gt; &bdquo;Add custom MCP server&ldquo;, Adresse oben einfügen, Authentifizierung <em>OAuth</em>.</li><li>Anmeldung und &bdquo;Erlauben&ldquo;, dann im Chat mit <code>@Baseline</code> ansprechen.</li></ol><p class="muted">Die Anbieter verarbeiten abgerufene Daten nach ihren eigenen Datenschutzbestimmungen. Zugriff beenden: in der App &bdquo;Sync beenden und Serverdaten löschen&ldquo; oder <a href="/account/delete">hier</a>.</p></div>`);
}
