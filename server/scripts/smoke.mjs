#!/usr/bin/env node
/* Rauchtest für einen laufenden Baseline-Cloud-Server (lokal oder deployt).
   Aufruf:  node scripts/smoke.mjs [BASE_URL]      (Standard: $BASE_URL oder http://127.0.0.1:8787)
   Prüft: Gesundheitsprüfung, Ressourcen-Metadaten, Authorization-Server-Metadaten (S256, CIMD, Registrierung),
   401 mit WWW-Authenticate ohne Token, Seiten für Datenschutz und Verbinden. Exit 0 = alles grün. */

const color = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (c, s) => (color ? `\x1b[${c}m${s}\x1b[0m` : s);

export async function smoke(baseArg) {
  const base = String(baseArg || process.env.BASE_URL || "http://127.0.0.1:8787").replace(/\/+$/, "");
  const results = [];
  const check = async (name, fn) => {
    try { await fn(); results.push({ name, ok: true }); }
    catch (e) { results.push({ name, ok: false, why: e instanceof Error ? e.message : String(e) }); }
  };
  const need = (cond, msg) => { if (!cond) throw new Error(msg); };
  const get = (p, init) => fetch(base + p, { redirect: "manual", ...init });

  await check("GET /healthz liefert 200 mit ok:true", async () => {
    const r = await get("/healthz");
    need(r.status === 200, "Status " + r.status);
    need((await r.json()).ok === true, "ok fehlt");
  });
  await check("Ressourcen-Metadaten nennen " + base + "/mcp", async () => {
    const r = await get("/.well-known/oauth-protected-resource");
    need(r.status === 200, "Status " + r.status);
    const m = await r.json();
    need(m.resource === base + "/mcp", "resource ist " + m.resource);
    need(Array.isArray(m.authorization_servers) && m.authorization_servers.includes(base), "authorization_servers passt nicht");
  });
  await check("Authorization-Server-Metadaten: S256, CIMD, Registrierung, none", async () => {
    const r = await get("/.well-known/oauth-authorization-server");
    need(r.status === 200, "Status " + r.status);
    const m = await r.json();
    need(m.issuer === base, "issuer ist " + m.issuer);
    need(JSON.stringify(m.code_challenge_methods_supported) === '["S256"]', "PKCE-Methoden: " + JSON.stringify(m.code_challenge_methods_supported));
    need(m.client_id_metadata_document_supported === true, "CIMD nicht angekündigt");
    need(m.registration_endpoint === base + "/oauth/register", "registration_endpoint fehlt");
    need((m.token_endpoint_auth_methods_supported || []).includes("none"), "Authentifizierungsmethode none fehlt");
    need((m.scopes_supported || []).includes("baseline.read"), "Scopes fehlen");
  });
  await check("POST /mcp ohne Token: 401 mit WWW-Authenticate und resource_metadata", async () => {
    const r = await get("/mcp", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }) });
    need(r.status === 401, "Status " + r.status);
    const h = r.headers.get("www-authenticate") || "";
    need(/^Bearer/i.test(h) && h.includes("resource_metadata="), "WWW-Authenticate: " + h);
  });
  await check("Datenschutzerklärung und Verbindungsseite sind erreichbar", async () => {
    for (const p of ["/privacy", "/connect"]) {
      const r = await get(p);
      need(r.status === 200, p + " liefert " + r.status);
    }
  });

  const failed = results.filter((r) => !r.ok);
  for (const r of results) console.log(`  ${r.ok ? paint("32", "OK    ") : paint("31", "FEHLER")} ${r.name}${r.ok ? "" : "  (" + r.why + ")"}`);
  console.log(failed.length ? paint("31", `Rauchtest fehlgeschlagen: ${failed.length} von ${results.length}.`) : paint("32", `Rauchtest bestanden (${results.length} Prüfungen) für ${base}.`));
  return failed.length === 0;
}

import { fileURLToPath } from "node:url";
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  smoke(process.argv[2]).then((ok) => process.exit(ok ? 0 : 1), (e) => { console.error("Rauchtest nicht ausführbar:", e instanceof Error ? e.message : e); process.exit(1); });
}
