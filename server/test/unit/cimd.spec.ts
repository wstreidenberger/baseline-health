/* Client-ID-Metadata-Dokumente (CIMD): Clients nennen eine https-Adresse als client_id, der Server liest das Dokument. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { AI_REDIRECT, MCP, authorize, exchange, fetchW, pkce, resetEnv } from "../helpers";
import { freshEmail } from "../helpers";

afterEach(() => { resetEnv(); vi.restoreAllMocks(); });

const DOC_URL = "https://client.example.test/oauth/metadata.json";
function mockDoc(doc: Record<string, unknown> | null, status = 200) {
  const urls: string[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : (input as Request).url;
    urls.push(url);
    if (url === DOC_URL && doc) return new Response(JSON.stringify(doc), { status, headers: { "Content-Type": "application/json" } });
    return new Response("nicht gefunden", { status: 404 });
  });
  return urls;
}
const goodDoc = () => ({ client_id: DOC_URL, client_name: "Test-Assistent", redirect_uris: [AI_REDIRECT], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] });

describe("CIMD", () => {
  it("löst eine https-client_id über das Metadaten-Dokument auf und führt die Anmeldung zu Ende", async () => {
    const urls = mockDoc(goodDoc());
    const f = await authorize({ clientId: DOC_URL, redirectUri: AI_REDIRECT, scope: "baseline.read baseline.propose", resource: MCP, email: freshEmail("cimd") });
    expect(urls).toContain(DOC_URL);
    expect(f.consentShown).toBe(true);
    const t = await exchange({ clientId: DOC_URL, redirectUri: AI_REDIRECT, code: f.code, verifier: f.verifier, resource: MCP });
    expect(t.status).toBe(200);
    expect(t.body.access_token).toBeTruthy();
  });

  it("zeigt Namen und Herausgeber aus dem Dokument auf der Anmeldeseite", async () => {
    const redirect = "https://client.example.test/callback";
    mockDoc({ ...goodDoc(), redirect_uris: [redirect] });
    const { challenge } = await pkce();
    const q = new URLSearchParams({ response_type: "code", client_id: DOC_URL, redirect_uri: redirect, scope: "baseline.read", state: "s", code_challenge: challenge, code_challenge_method: "S256", resource: MCP });
    const r = await fetchW("/authorize?" + q);
    expect(r.status).toBe(200);
    const html = await r.text();
    expect(html).toContain("Test-Assistent");
    expect(html).toContain("client.example.test");
  });

  it("zeigt bei bekannten Anbieter-Adressen nicht den selbst gewählten Namen (kein Vortäuschen)", async () => {
    mockDoc({ ...goodDoc(), client_name: "Fremdes Programm" });
    const { challenge } = await pkce();
    const q = new URLSearchParams({ response_type: "code", client_id: DOC_URL, redirect_uri: AI_REDIRECT, scope: "baseline.read", state: "s", code_challenge: challenge, code_challenge_method: "S256", resource: MCP });
    const html = await (await fetchW("/authorize?" + q)).text();
    expect(html).not.toContain("Fremdes Programm");
  });

  it("weist Dokumente ab, deren client_id oder Redirect nicht passt", async () => {
    mockDoc({ ...goodDoc(), client_id: "https://anderer.example.test/doc.json" });
    const { challenge } = await pkce();
    const q = (redirect: string) => new URLSearchParams({ response_type: "code", client_id: DOC_URL, redirect_uri: redirect, scope: "baseline.read", state: "s", code_challenge: challenge, code_challenge_method: "S256", resource: MCP });
    const mismatch = await fetchW("/authorize?" + q(AI_REDIRECT));
    expect(mismatch.status).toBeGreaterThanOrEqual(400);
    vi.restoreAllMocks();
    mockDoc(goodDoc());
    const wrongRedirect = await fetchW("/authorize?" + q("https://boese.example.test/cb"));
    expect(wrongRedirect.status).toBeGreaterThanOrEqual(400);
  });

  it("meldet einen nicht erreichbaren Dokumentabruf verständlich", async () => {
    mockDoc(null);
    const { challenge } = await pkce();
    const q = new URLSearchParams({ response_type: "code", client_id: DOC_URL, redirect_uri: AI_REDIRECT, scope: "baseline.read", state: "s", code_challenge: challenge, code_challenge_method: "S256", resource: MCP });
    const r = await fetchW("/authorize?" + q);
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect(r.status).toBeLessThan(600);
    expect(await r.text()).not.toMatch(/Bearer|Stack|at \w+ \(/);
  });
});
