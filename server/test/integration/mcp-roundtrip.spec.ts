/* Inspector-ähnlicher Roundtrip mit dem offiziellen MCP-Client gegen `wrangler dev --local`:
   Discovery, Registrierung (DCR), OAuth mit PKCE und Einwilligung, tools/list, Lesen, Vorschlag, Sync der App, Löschung. */
import { Client, StreamableHTTPClientTransport, UnauthorizedError, type OAuthClientProvider } from "@modelcontextprotocol/client";
import { beforeAll, describe, expect, inject, it } from "vitest";
import { AI_REDIRECT, appToken, browserLogin, uniqueEmail } from "./flow";
import sample from "../fixtures/cache-sample.json";

const base = inject("baseUrl");

/** OAuth-Anbieter des Test-Clients; der "Browser" meldet automatisch an und merkt sich die Rückkehr-Parameter */
class AutoProvider implements OAuthClientProvider {
  info: any; tok: any; verifier = ""; back: URLSearchParams | null = null; registered = false;
  constructor(private email: string) {}
  get redirectUrl() { return AI_REDIRECT; }
  get clientMetadata() { return { client_name: "Test Inspector", redirect_uris: [AI_REDIRECT], grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none" } as any; }
  clientInformation() { return this.info; }
  saveClientInformation(i: any) { this.info = i; this.registered = true; }
  tokens() { return this.tok; }
  saveTokens(t: any) { this.tok = t; }
  saveCodeVerifier(v: string) { this.verifier = v; }
  codeVerifier() { return this.verifier; }
  async redirectToAuthorization(url: URL) {
    const loc = await browserLogin(base, url, this.email);
    this.back = loc.searchParams;
  }
}

const text = (r: any) => JSON.parse(r.content[0].text);

describe("Entdeckung", () => {
  it("veröffentlicht Metadaten für Claude, ChatGPT und den Inspector", async () => {
    const as = await (await fetch(base + "/.well-known/oauth-authorization-server")).json() as any;
    expect(as.issuer).toBe(base);
    expect(as.code_challenge_methods_supported).toEqual(["S256"]);
    expect(as.client_id_metadata_document_supported).toBe(true);
    expect(as.registration_endpoint).toBe(base + "/oauth/register");
    const prm = await (await fetch(base + "/.well-known/oauth-protected-resource/mcp")).json() as any;
    expect(prm.resource).toBe(base + "/mcp");
    expect(prm.authorization_servers).toEqual([base]);
    const un = await fetch(base + "/mcp", { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body: "{}" });
    expect(un.status).toBe(401);
    expect(un.headers.get("www-authenticate")).toContain("resource_metadata=");
  });
});

describe("MCP mit OAuth, Sync und Löschung", () => {
  const email = uniqueEmail("rt");
  const provider = new AutoProvider(email);
  let client: Client;
  let app: { access_token: string };
  let userId = "";

  beforeAll(async () => {
    const url = new URL(base + "/mcp");
    const first = new StreamableHTTPClientTransport(url, { authProvider: provider });
    const probe = new Client({ name: "e2e", version: "1" });
    await expect(probe.connect(first)).rejects.toBeInstanceOf(UnauthorizedError);
    expect(provider.registered).toBe(true); /* Registrierung (DCR) ist gelaufen */
    expect(provider.back?.get("code")).toBeTruthy();
    expect(provider.back?.get("iss")).toBe(base);
    await first.finishAuth(provider.back!);
    const second = new StreamableHTTPClientTransport(url, { authProvider: provider });
    client = new Client({ name: "e2e", version: "1" });
    await client.connect(second);
    app = await appToken(base, email);
    userId = ((await (await fetch(base + "/api/state", { headers: { authorization: "Bearer " + app.access_token } })).json()) as any).user.id;
  });

  it("listet 26 Werkzeuge mit Hinweisen", async () => {
    const { tools } = await client.listTools();
    expect(tools).toHaveLength(26);
    expect(tools.filter((t) => t.annotations?.readOnlyHint)).toHaveLength(19);
    expect(tools.map((t) => t.name)).toEqual(expect.arrayContaining(["get_sync_status", "get_training", "get_wellbeing", "get_measurements", "propose_config", "propose_import", "propose_entry"]));
  });

  it("zeigt vor dem Sync einen leeren Stand", async () => {
    const st = text(await client.callTool({ name: "get_sync_status", arguments: {} }));
    expect(st.stand).toBeNull();
  });

  it("nimmt den synthetischen Cache der App an und liefert ihn über MCP", async () => {
    const body = { ...sample, stand: new Date().toISOString() };
    const put = await fetch(base + "/api/cache", { method: "PUT", headers: { authorization: "Bearer " + app.access_token, "content-type": "application/json" }, body: JSON.stringify(body) });
    expect(put.status).toBe(200);
    expect(((await put.json()) as any).stored).toBe(32);
    const st = text(await client.callTool({ name: "get_sync_status", arguments: {} }));
    expect(st.stand).toBeTruthy();
    expect(st.verfuegbar).toContain("get_training:days=28");
    const t = text(await client.callTool({ name: "get_training", arguments: { days: 20 } }));
    expect(t.zeitraum_tage).toBe(28);
    expect(t.zeitraum_gerundet_auf).toBe(28);
    const g = text(await client.callTool({ name: "get_goals", arguments: {} }));
    expect(g.ziele).toHaveLength(1);
  });

  it("legt einen Vorschlag an; die App sieht ihn, die KI nicht den Inhalt", async () => {
    const r = text(await client.callTool({ name: "propose_config", arguments: { patch: { sprache: "en" } } }));
    expect(r.status).toBe("wartet_auf_bestaetigung");
    const list = (await (await fetch(base + "/api/proposals", { headers: { authorization: "Bearer " + app.access_token } })).json()) as any;
    expect(list.proposals).toHaveLength(1);
    expect(list.proposals[0]).toMatchObject({ id: r.vorschlag_id, tool: "set_config", status: "offen" });
    expect(list.proposals[0].input).toEqual({ patch: { sprache: "en" } });
    const seen = text(await client.callTool({ name: "get_proposals", arguments: {} }));
    expect(seen.anzahl).toBe(1);
    expect(JSON.stringify(seen)).not.toContain("sprache");
    const done = await fetch(base + "/api/proposals/" + r.vorschlag_id + "/status", { method: "POST", headers: { authorization: "Bearer " + app.access_token, "content-type": "application/json" }, body: JSON.stringify({ status: "uebernommen" }) });
    expect(done.status).toBe(200);
  });

  it("bleibt lokal schnell: PUT /api/cache mit rund 100 KB unter 300 ms, Werkzeugaufruf unter 200 ms (Median)", async () => {
    const big = { ...sample, stand: new Date().toISOString(), items: sample.items.map((i) => ({ ...i, data: { ...(i.data as object), fuell: "x".repeat(5500) } })) };
    const bytes = JSON.stringify(big).length;
    expect(bytes).toBeGreaterThan(90 * 1024);
    expect(bytes).toBeLessThan(512 * 1024);
    const median = (a: number[]) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
    const put: number[] = [], call: number[] = [];
    for (let i = 0; i < 5; i++) {
      let t = performance.now();
      const r = await fetch(base + "/api/cache", { method: "PUT", headers: { authorization: "Bearer " + app.access_token, "content-type": "application/json" }, body: JSON.stringify(big) });
      put.push(performance.now() - t);
      expect(r.status).toBe(200);
      t = performance.now();
      await client.callTool({ name: "get_training", arguments: { days: 28 } });
      call.push(performance.now() - t);
    }
    console.info(`Leistung lokal: PUT ${bytes} Byte Median ${median(put).toFixed(0)} ms, Werkzeugaufruf Median ${median(call).toFixed(0)} ms`);
    expect(median(put)).toBeLessThan(300);
    expect(median(call)).toBeLessThan(200);
  });

  it("trennt die Token: KI-Token auf /api und App-Token auf /mcp werden abgewiesen", async () => {
    const ai = (provider.tokens() as { access_token: string }).access_token;
    expect([401, 403]).toContain((await fetch(base + "/api/state", { headers: { authorization: "Bearer " + ai } })).status);
    const r = await fetch(base + "/mcp", { method: "POST", headers: { authorization: "Bearer " + app.access_token, "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) });
    expect([401, 403]).toContain(r.status);
  });

  it("exportiert und löscht das Konto vollständig", async () => {
    const exp = (await (await fetch(base + "/api/export", { headers: { authorization: "Bearer " + app.access_token } })).json()) as any;
    expect(exp.user.id).toBe(userId);
    expect(exp.items).toHaveLength(32);
    const del = await fetch(base + "/api/account", { method: "DELETE", headers: { authorization: "Bearer " + app.access_token } });
    expect(del.status).toBe(200);
    expect((await fetch(base + "/api/state", { headers: { authorization: "Bearer " + app.access_token } })).status).toBe(401);
    await expect(client.callTool({ name: "get_sync_status", arguments: {} })).rejects.toThrow();
  });
});
