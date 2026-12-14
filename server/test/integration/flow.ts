/* Hilfen der End-zu-Ende-Tests (reines Node, echte HTTP-Aufrufe gegen den lokal laufenden Worker). */
import { randomBytes, createHash } from "node:crypto";

export const AI_REDIRECT = "http://127.0.0.1:6274/oauth/callback"; /* wie der MCP Inspector */
export const APP_REDIRECT = "app.baselinehealth://auth";

export const b64u = (b: Buffer): string => b.toString("base64url");
export function pkce() {
  const verifier = b64u(randomBytes(48));
  return { verifier, challenge: b64u(createHash("sha256").update(verifier).digest()) };
}
export const uniqueEmail = (p = "e2e") => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}@example.test`;

const cookieOf = (r: Response) => (r.headers.get("set-cookie") || "").split(";")[0];

/** Führt die Browser-Schritte aus (Anmeldeseite, E-Mail-Code über den Entwicklungsabruf, ggf. Einwilligung) und gibt die Rückkehr-URL zurück */
export async function browserLogin(base: string, authorizeUrl: string | URL, email: string, scopes: string[] = ["baseline.read", "baseline.propose"]): Promise<URL> {
  const start = await fetch(authorizeUrl, { redirect: "manual" });
  if (start.status !== 200) throw new Error("authorize: " + start.status + " " + (start.headers.get("location") ?? ""));
  const rid = (await start.text()).match(/name="rid" value="([^"]+)"/)![1];
  const form = (o: Record<string, string | string[]>) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(o)) for (const x of Array.isArray(v) ? v : [v]) p.append(k, x); return p; };
  const post = (path: string, body: URLSearchParams, cookie?: string) => fetch(base + path, { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded", ...(cookie ? { cookie } : {}) }, body });
  const s = await post("/login/email/start", form({ rid, email }));
  if (s.status !== 303) throw new Error("login/email/start: " + s.status);
  const code = ((await (await fetch(base + "/dev/last-code?email=" + encodeURIComponent(email))).json()) as { code: string }).code;
  const v = await post("/login/email/verify", form({ rid, code }));
  if (v.status !== 303) throw new Error("login/email/verify: " + v.status);
  const cookie = cookieOf(v);
  let r = await fetch(base + "/authorize?rid=" + rid, { redirect: "manual", headers: { cookie } });
  if (r.status === 200) r = await post("/authorize/decision", form({ rid, decision: "approve", scope: scopes }), cookie);
  const loc = r.headers.get("location");
  if (r.status !== 302 || !loc) throw new Error("kein Redirect: " + r.status);
  return new URL(loc);
}

/** Token der App (Sync-API) über den echten Ablauf: DCR, Anmeldung ohne Einwilligung, Code-Tausch */
export async function appToken(base: string, email: string): Promise<{ access_token: string; refresh_token: string; scope: string }> {
  const reg = await (await fetch(base + "/oauth/register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client_name: "Baseline App", redirect_uris: [APP_REDIRECT], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] }) })).json() as { client_id: string };
  const { verifier, challenge } = pkce();
  const q = new URLSearchParams({ response_type: "code", client_id: reg.client_id, redirect_uri: APP_REDIRECT, scope: "baseline.sync offline_access", state: "z", code_challenge: challenge, code_challenge_method: "S256", resource: base + "/api" });
  const back = await browserLogin(base, base + "/authorize?" + q, email);
  const t = await fetch(base + "/oauth/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "authorization_code", code: back.searchParams.get("code")!, redirect_uri: APP_REDIRECT, client_id: reg.client_id, code_verifier: verifier, resource: base + "/api" }) });
  if (t.status !== 200) throw new Error("token: " + t.status + " " + (await t.text()));
  return (await t.json()) as never;
}
