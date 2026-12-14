/* OAuth: Discovery, Registrierung (DCR), Anmeldeablauf für App und KI-Clients, Tokens, Refresh-Rotation, Ressourcentrennung. */
import { describe, expect, it } from "vitest";
import { API, APP_REDIRECT, AI_REDIRECT, BASE, MCP, authorize, bearer, exchange, fetchW, freshEmail, getApi, loginAi, loginApp, pkce, refresh, register, rpc } from "../helpers";

describe("Discovery", () => {
  it("liefert die Metadaten des Authorization Servers (S256, CIMD, Registrierung)", async () => {
    const r = await fetchW("/.well-known/oauth-authorization-server");
    expect(r.status).toBe(200);
    const m = (await r.json()) as Record<string, any>;
    expect(m.issuer).toBe(BASE);
    expect(m.authorization_endpoint).toBe(BASE + "/authorize");
    expect(m.token_endpoint).toBe(BASE + "/oauth/token");
    expect(m.registration_endpoint).toBe(BASE + "/oauth/register");
    expect(m.code_challenge_methods_supported).toEqual(["S256"]);
    expect(m.client_id_metadata_document_supported).toBe(true);
    expect(m.authorization_response_iss_parameter_supported).toBe(true);
    expect(m.token_endpoint_auth_methods_supported).toContain("none");
    expect(m.grant_types_supported).toEqual(expect.arrayContaining(["authorization_code", "refresh_token"]));
    expect(m.scopes_supported).toEqual(expect.arrayContaining(["baseline.read", "baseline.propose", "baseline.sync", "offline_access"]));
  });

  it("liefert die geschützte Ressource pfadbezogen und als Alias an der Wurzel", async () => {
    const mcp = (await (await fetchW("/.well-known/oauth-protected-resource/mcp")).json()) as Record<string, any>;
    expect(mcp.resource).toBe(MCP);
    expect(mcp.authorization_servers).toEqual([BASE]);
    const root = (await (await fetchW("/.well-known/oauth-protected-resource")).json()) as Record<string, any>;
    expect(root.resource).toBe(MCP);
    const api = (await (await fetchW("/.well-known/oauth-protected-resource/api")).json()) as Record<string, any>;
    expect(api.resource).toBe(API);
    expect((await fetchW("/.well-known/oauth-protected-resource/anderes")).status).toBe(404);
  });

  it("antwortet ohne Token mit 401 und WWW-Authenticate samt resource_metadata", async () => {
    const m = await fetchW("/mcp", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    expect(m.status).toBe(401);
    const h = m.headers.get("WWW-Authenticate") ?? "";
    expect(h).toContain("Bearer");
    expect(h).toContain(BASE + "/.well-known/oauth-protected-resource/mcp");
    expect(h).toContain("baseline.read");
    const a = await fetchW("/api/state");
    expect(a.status).toBe(401);
    expect(a.headers.get("WWW-Authenticate")).toContain("/.well-known/oauth-protected-resource/api");
  });

  it("erlaubt CORS-Preflight für Browser-Clients (Inspector)", async () => {
    const r = await fetchW("/mcp", { method: "OPTIONS", headers: { Origin: "http://localhost:6274", "Access-Control-Request-Method": "POST" } });
    expect(r.status).toBe(204);
    expect(r.headers.get("Access-Control-Allow-Headers")).toContain("Authorization");
    expect(r.headers.get("Access-Control-Expose-Headers")).toContain("WWW-Authenticate");
  });
});

describe("Registrierung (DCR)", () => {
  it("registriert KI-Clients mit https-Redirect und den App-Client mit app.baselinehealth://auth", async () => {
    const a = await register(AI_REDIRECT, "Claude");
    expect(a.status).toBe(201);
    expect(typeof a.body.client_id).toBe("string");
    expect(a.body.client_secret).toBeUndefined();
    const b = await register(APP_REDIRECT, "Baseline App");
    expect(b.status).toBe(201);
    expect(b.body.redirect_uris).toEqual([APP_REDIRECT]);
  });

  it("lehnt unsichere und fremde Redirect-URIs ab", async () => {
    for (const uri of ["http://evil.example/cb", "evil.app://auth", "app.baselinehealth://anders", "javascript:alert(1)", "https://x.example/cb#frag"]) {
      const r = await register(uri, "Böse");
      expect(r.status, uri).toBe(400);
      expect(["invalid_redirect_uri", "invalid_client_metadata"], uri).toContain(r.body.error);
    }
    const none = await fetchW("/oauth/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ client_name: "ohne" }) });
    expect(none.status).toBe(400);
  });

  it("erlaubt Loopback-Redirects (Inspector, Desktop-Clients) und lehnt unbekannte Authentifizierungsmethoden ab", async () => {
    expect((await register("http://localhost:6274/oauth/callback", "Inspector")).status).toBe(201);
    expect((await register("http://127.0.0.1:33418/callback", "Desktop")).status).toBe(201);
    const bad = await register(AI_REDIRECT, "X", { token_endpoint_auth_method: "private_key_jwt" });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toBe("invalid_client_metadata");
  });

  it("begrenzt Registrierungen je Absender (21. in einer Stunde: 429)", async () => {
    const ip = "198.51.100.77";
    let last = 0;
    for (let i = 0; i < 21; i++) last = (await register(AI_REDIRECT, "Menge " + i, {}, ip)).status;
    expect(last).toBe(429);
  });
});

describe("Anmeldung der App (kein Einwilligungsschritt)", () => {
  it("vergibt nur baseline.sync und offline_access, ohne Einwilligungsseite", async () => {
    const email = freshEmail("app");
    const reg = await register(APP_REDIRECT, "Baseline App");
    const clientId = reg.body.client_id as string;
    const f = await authorize({ clientId, redirectUri: APP_REDIRECT, scope: "baseline.sync offline_access baseline.read", resource: API, email });
    expect(f.consentShown).toBe(false);
    expect(f.location.startsWith("app.baselinehealth://auth?")).toBe(true);
    const t = await exchange({ clientId, redirectUri: APP_REDIRECT, code: f.code, verifier: f.verifier, resource: API });
    expect(t.status).toBe(200);
    expect(t.body.token_type.toLowerCase()).toBe("bearer");
    expect(t.body.expires_in).toBe(28800);
    expect((t.body.scope ?? "").split(" ").sort()).toEqual(["baseline.sync", "offline_access"]);
    expect(t.body.refresh_token).toBeTruthy();
  });

  it("gibt dem App-Token Zugriff auf /api, aber nicht auf /mcp", async () => {
    const { token } = await loginApp();
    expect((await getApi(token.access_token, "/state")).status).toBe(200);
    const m = await rpc(token.access_token, "tools/list");
    expect([401, 403]).toContain(m.status);
  });

  it("rotiert Refresh-Tokens: nach Verwendung des neuen ist das alte ungültig", async () => {
    const { token, clientId } = await loginApp();
    const r1 = await refresh({ clientId, refreshToken: token.refresh_token!, resource: API });
    expect(r1.status).toBe(200);
    expect(r1.body.refresh_token).toBeTruthy();
    expect(r1.body.refresh_token).not.toBe(token.refresh_token);
    expect((await getApi(r1.body.access_token, "/state")).status).toBe(200);
    /* Der Provider hält das vorherige Token bis zur ersten Verwendung des neuen gültig (verlorene Antwort); danach nicht mehr */
    const r2 = await refresh({ clientId, refreshToken: r1.body.refresh_token!, resource: API });
    expect(r2.status).toBe(200);
    const r3 = await refresh({ clientId, refreshToken: token.refresh_token!, resource: API });
    expect(r3.status).toBe(400);
    expect(r3.body.error).toBe("invalid_grant");
  });

  it("verlangt resource=…/api für die App und weist …/mcp ab", async () => {
    const reg = await register(APP_REDIRECT, "Baseline App");
    const { challenge } = await pkce();
    const q = new URLSearchParams({ response_type: "code", client_id: reg.body.client_id as string, redirect_uri: APP_REDIRECT, scope: "baseline.sync", state: "z", code_challenge: challenge, code_challenge_method: "S256", resource: MCP });
    const r = await fetchW("/authorize?" + q);
    expect(r.status).toBe(302);
    expect(r.headers.get("Location")).toContain("error=invalid_target");
  });
});

describe("Anmeldung von KI-Clients (mit Einwilligung)", () => {
  it("zeigt die Einwilligung und vergibt gewählte Scopes", async () => {
    const email = freshEmail("ki");
    const reg = await register(AI_REDIRECT, "Claude");
    const clientId = reg.body.client_id as string;
    const f = await authorize({ clientId, redirectUri: AI_REDIRECT, scope: "baseline.read baseline.propose offline_access", resource: MCP, email });
    expect(f.consentShown).toBe(true);
    const t = await exchange({ clientId, redirectUri: AI_REDIRECT, code: f.code, verifier: f.verifier, resource: MCP });
    expect(t.status).toBe(200);
    expect((t.body.scope ?? "").split(" ").sort()).toEqual(["baseline.propose", "baseline.read", "offline_access"]);
  });

  it("vergibt nur Lesen, wenn die Vorschlags-Option abgewählt wird", async () => {
    const { token } = await loginAi(freshEmail("ki"), "baseline.read baseline.propose offline_access", ["baseline.read"]);
    expect((token.scope ?? "").split(" ")).not.toContain("baseline.propose");
    const list = await rpc(token.access_token, "tools/list");
    expect(list.status).toBe(200);
    const call = await rpc(token.access_token, "tools/call", { name: "propose_config", arguments: { patch: { x: 1 } } });
    expect(JSON.stringify(call.body)).toMatch(/scope|forbidden|insufficient/i);
  });

  it("verweigert Zugriff, wenn die Einwilligung abgelehnt wird (access_denied)", async () => {
    const reg = await register(AI_REDIRECT, "Claude");
    const f = await authorize({ clientId: reg.body.client_id as string, redirectUri: AI_REDIRECT, scope: "baseline.read", resource: MCP, email: freshEmail("ki"), approve: false });
    expect(f.code).toBe("");
    expect(new URL(f.location).searchParams.get("error")).toBe("access_denied");
    expect(new URL(f.location).searchParams.get("state")).toBe(f.state);
  });

  it("gibt KI-Clients nie baseline.sync (invalid_scope) und nur die MCP-Ressource (invalid_target)", async () => {
    const reg = await register(AI_REDIRECT, "Claude");
    const clientId = reg.body.client_id as string;
    const { challenge } = await pkce();
    const base = { response_type: "code", client_id: clientId, redirect_uri: AI_REDIRECT, state: "z", code_challenge: challenge, code_challenge_method: "S256" };
    const sync = await fetchW("/authorize?" + new URLSearchParams({ ...base, scope: "baseline.read baseline.sync", resource: MCP }));
    expect(sync.headers.get("Location")).toContain("error=invalid_scope");
    const api = await fetchW("/authorize?" + new URLSearchParams({ ...base, scope: "baseline.read", resource: API }));
    expect(api.headers.get("Location")).toContain("error=invalid_target");
  });

  it("verbindet Clients ohne resource-Parameter mit der MCP-Ressource", async () => {
    const reg = await register(AI_REDIRECT, "Älterer Client");
    const clientId = reg.body.client_id as string;
    const f = await authorize({ clientId, redirectUri: AI_REDIRECT, scope: "baseline.read", resource: "", email: freshEmail("alt") });
    const t = await exchange({ clientId, redirectUri: AI_REDIRECT, code: f.code, verifier: f.verifier });
    expect(t.status).toBe(200);
    const list = await rpc(t.body.access_token, "tools/list");
    expect(list.status).toBe(200);
    expect((await getApi(t.body.access_token, "/state")).status).not.toBe(200);
  });

  it("lässt die App resource weglassen und bindet das Token dann an /api", async () => {
    const reg = await register(APP_REDIRECT, "Baseline App");
    const clientId = reg.body.client_id as string;
    const f = await authorize({ clientId, redirectUri: APP_REDIRECT, scope: "baseline.sync offline_access", resource: "", email: freshEmail("app") });
    const t = await exchange({ clientId, redirectUri: APP_REDIRECT, code: f.code, verifier: f.verifier });
    expect(t.status).toBe(200);
    expect((await getApi(t.body.access_token, "/state")).status).toBe(200);
    expect([401, 403]).toContain((await rpc(t.body.access_token, "tools/list")).status);
  });

  it("lehnt falschen PKCE-Verifier und doppelte Code-Einlösung ab", async () => {
    const reg = await register(AI_REDIRECT, "Claude");
    const clientId = reg.body.client_id as string;
    const f = await authorize({ clientId, redirectUri: AI_REDIRECT, scope: "baseline.read", resource: MCP, email: freshEmail("ki") });
    const bad = await exchange({ clientId, redirectUri: AI_REDIRECT, code: f.code, verifier: "x".repeat(50), resource: MCP });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toBe("invalid_grant");
    const f2 = await authorize({ clientId, redirectUri: AI_REDIRECT, scope: "baseline.read", resource: MCP, email: freshEmail("ki") });
    const ok = await exchange({ clientId, redirectUri: AI_REDIRECT, code: f2.code, verifier: f2.verifier, resource: MCP });
    expect(ok.status).toBe(200);
    const again = await exchange({ clientId, redirectUri: AI_REDIRECT, code: f2.code, verifier: f2.verifier, resource: MCP });
    expect(again.status).toBe(400);
  });

  it("erlaubt dem KI-Token keinen Zugriff auf /api", async () => {
    const { token } = await loginAi(freshEmail("ki"));
    const r = await getApi(token.access_token, "/state");
    expect([401, 403]).toContain(r.status);
  });

  it("lehnt einen Token-Tausch mit falscher Ressource ab", async () => {
    const reg = await register(AI_REDIRECT, "Claude");
    const clientId = reg.body.client_id as string;
    const f = await authorize({ clientId, redirectUri: AI_REDIRECT, scope: "baseline.read", resource: MCP, email: freshEmail("ki") });
    const bad = await exchange({ clientId, redirectUri: AI_REDIRECT, code: f.code, verifier: f.verifier, resource: API });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toMatch(/invalid_target|invalid_grant/);
  });

  it("akzeptiert kein Token im Query-String", async () => {
    const { token } = await loginAi(freshEmail("ki"));
    const r = await fetchW("/mcp?access_token=" + encodeURIComponent(token.access_token), { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) });
    expect(r.status).toBe(401);
  });

  it("weist ungültige Bearer-Tokens mit 401 ab", async () => {
    const r = await fetchW("/api/state", { headers: bearer("falsch.token.wert") });
    expect(r.status).toBe(401);
  });
});
