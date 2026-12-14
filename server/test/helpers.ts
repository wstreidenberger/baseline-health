/* Gemeinsame Hilfen der Worker-Tests: Aufrufe gegen den Worker, PKCE, vollständiger Anmeldeablauf (DCR, /authorize, E-Mail-Code, Einwilligung, Token). */
import { env as realEnv, exports } from "cloudflare:workers";
import worker from "../src/index";
import type { Env } from "../src/env";

export const BASE = "http://127.0.0.1:8787";
export const APP_REDIRECT = "app.baselinehealth://auth";
export const AI_REDIRECT = "https://claude.ai/api/mcp/auth_callback";
export const MCP = BASE + "/mcp";
export const API = BASE + "/api";

let ipCounter = 0;
/** Eindeutige Absenderadresse je Aufruf, damit die Missbrauchsgrenzen einzelner Tests nicht andere Tests treffen */
export const freshIp = (): string => `10.${(ipCounter >> 16) & 255}.${(ipCounter >> 8) & 255}.${ipCounter++ & 255}`;
let mailCounter = 0;
export const freshEmail = (prefix = "nutzer"): string => `${prefix}${Date.now().toString(36)}${mailCounter++}@example.test`;

/* Umgebungs-Überschreibung für einzelne Tests (EMAIL_MODE, EMAIL_ALLOWLIST, DEV_MODE, Bindings …): Der Worker wird dann
   direkt mit einer abgewandelten Umgebung aufgerufen; Datenbank, KV und Durable Objects bleiben dieselben. */
let override: Partial<Record<keyof Env, unknown>> | null = null;
export function useEnv(over: Partial<Record<keyof Env, unknown>>): void { override = over; }
export function resetEnv(): void { override = null; }
const pendingCtx: Promise<unknown>[] = [];
const ctxStub = { waitUntil(p: Promise<unknown>) { pendingCtx.push(Promise.resolve(p).catch(() => {})); }, passThroughOnException() {}, props: {} } as unknown as ExecutionContext;
/** Wartet auf alle waitUntil-Aufgaben, die der Worker bei Aufrufen mit useEnv() gestartet hat (Buchungen, Protokoll) */
export async function settleCtx(): Promise<void> {
  while (pendingCtx.length) await Promise.all(pendingCtx.splice(0));
}

export function fetchW(pathOrUrl: string, init: RequestInit = {}): Promise<Response> {
  const url = pathOrUrl.startsWith("http") ? pathOrUrl : BASE + pathOrUrl;
  const headers = new Headers(init.headers);
  if (!headers.has("CF-Connecting-IP")) headers.set("CF-Connecting-IP", freshIp());
  const req = new Request(url, { ...init, headers, redirect: "manual" });
  if (!override) return exports.default.fetch(req);
  const over = override;
  const env = new Proxy(realEnv as unknown as Env, { get: (t, k) => (k in over ? (over as never)[k] : (t as never)[k]) });
  return worker.fetch(req, env, ctxStub);
}

const b64url = (buf: ArrayBuffer | Uint8Array): string => {
  const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  for (const x of u) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
export async function pkce(): Promise<{ verifier: string; challenge: string }> {
  const raw = crypto.getRandomValues(new Uint8Array(48));
  const verifier = b64url(raw);
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  return { verifier, challenge };
}

export async function register(redirectUri: string, name = "Test-Client", extra: Record<string, unknown> = {}, ip?: string): Promise<{ status: number; body: Record<string, unknown> }> {
  const r = await fetchW("/oauth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(ip ? { "CF-Connecting-IP": ip } : {}) },
    body: JSON.stringify({ client_name: name, redirect_uris: [redirectUri], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], ...extra }),
  });
  return { status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, unknown> };
}

export const formBody = (o: Record<string, string | string[]>): URLSearchParams => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) for (const x of Array.isArray(v) ? v : [v]) p.append(k, x);
  return p;
};
const postForm = (path: string, o: Record<string, string | string[]>, cookie?: string, ip?: string) =>
  fetchW(path, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", ...(cookie ? { Cookie: cookie } : {}), ...(ip ? { "CF-Connecting-IP": ip } : {}) }, body: formBody(o) });

const grab = (html: string, re: RegExp): string => {
  const m = html.match(re);
  if (!m) throw new Error("Muster nicht gefunden: " + re + " in " + html.slice(0, 300));
  return m[1];
};
export const cookieFrom = (res: Response): string => (res.headers.get("Set-Cookie") || "").split(";")[0];

export interface FlowOptions {
  clientId: string;
  redirectUri: string;
  scope: string;
  resource: string;
  email: string;
  /** false = Einwilligung ablehnen; Liste = nur diese optionalen Scopes ankreuzen; undefined = alle */
  approve?: boolean | string[];
  state?: string;
  ip?: string;
}
export interface FlowResult {
  code: string;
  state: string;
  verifier: string;
  rid: string;
  consentShown: boolean;
  location: string;
}

/** Anmeldung per E-Mail-Code für eine laufende Autorisierung (rid); gibt das Sitzungs-Cookie zurück */
export async function emailLogin(rid: string, email: string, ip: string = freshIp()): Promise<string> {
  const mail = await postForm("/login/email/start", { rid, email }, undefined, ip);
  if (mail.status !== 303) throw new Error("E-Mail-Start: " + mail.status);
  const dev = await fetchW("/dev/last-code?email=" + encodeURIComponent(email));
  const code = ((await dev.json()) as { code: string }).code;
  const ver = await postForm("/login/email/verify", { rid, code }, undefined, ip);
  if (ver.status !== 303) throw new Error("Code-Prüfung: " + ver.status);
  return cookieFrom(ver);
}
export const ridFrom = (html: string): string => grab(html, /name="rid" value="([^"]+)"/);
export { postForm };

/** Ganzer Ablauf bis zum Autorisierungscode: Start, Anmeldung per E-Mail-Code (Dev-Abruf), ggf. Einwilligung */
export async function authorize(o: FlowOptions): Promise<FlowResult> {
  const ip = o.ip ?? freshIp();
  const { verifier, challenge } = await pkce();
  const state = o.state ?? "zustand" + Math.random().toString(36).slice(2);
  const q = new URLSearchParams({ response_type: "code", client_id: o.clientId, redirect_uri: o.redirectUri, scope: o.scope, state, code_challenge: challenge, code_challenge_method: "S256" });
  if (o.resource) q.set("resource", o.resource);
  const start = await fetchW("/authorize?" + q, { headers: { "CF-Connecting-IP": ip } });
  if (start.status !== 200) throw new Error("authorize-Start: " + start.status + " " + (start.headers.get("Location") ?? (await start.text()).slice(0, 200)));
  const rid = ridFrom(await start.text());
  const cookie = await emailLogin(rid, o.email, ip);
  const resumed = await fetchW("/authorize?rid=" + rid, { headers: { Cookie: cookie, "CF-Connecting-IP": ip } });
  let final = resumed;
  let consentShown = false;
  if (resumed.status === 200) {
    consentShown = true;
    /* Browser prüfen form-action auch für die Weiterleitung nach dem POST: das Ziel muss in der CSP der Einwilligung stehen */
    const csp = resumed.headers.get("Content-Security-Policy") ?? "";
    const target = new URL(o.redirectUri);
    const src = target.protocol === "https:" || target.protocol === "http:" ? target.origin : target.protocol;
    if (!csp.includes("form-action 'self' " + src)) throw new Error("CSP der Einwilligung erlaubt das Weiterleitungsziel nicht: " + csp);
    const form: Record<string, string | string[]> = { rid };
    if (o.approve === false) form.decision = "deny";
    else {
      form.decision = "approve";
      if (Array.isArray(o.approve)) form.scope = o.approve;
      else form.scope = ["baseline.read", "baseline.propose"];
    }
    final = await postForm("/authorize/decision", form, cookie, ip);
  }
  const location = final.headers.get("Location") ?? "";
  if (final.status !== 302 || !location) throw new Error("kein Redirect: " + final.status);
  const u = new URL(location);
  return { code: u.searchParams.get("code") ?? "", state: u.searchParams.get("state") ?? "", verifier, rid, consentShown, location };
}

export interface TokenSet { access_token: string; refresh_token?: string; token_type: string; expires_in: number; scope?: string }
export async function exchange(o: { clientId: string; redirectUri: string; code: string; verifier: string; resource?: string }): Promise<{ status: number; body: TokenSet & { error?: string; error_description?: string } }> {
  const f: Record<string, string> = { grant_type: "authorization_code", code: o.code, redirect_uri: o.redirectUri, client_id: o.clientId, code_verifier: o.verifier };
  if (o.resource) f.resource = o.resource;
  const r = await postForm("/oauth/token", f);
  return { status: r.status, body: (await r.json()) as never };
}
export async function refresh(o: { clientId: string; refreshToken: string; resource?: string }) {
  const f: Record<string, string> = { grant_type: "refresh_token", refresh_token: o.refreshToken, client_id: o.clientId };
  if (o.resource) f.resource = o.resource;
  const r = await postForm("/oauth/token", f);
  return { status: r.status, body: (await r.json()) as TokenSet & { error?: string } };
}

/** App-Anmeldung (kein Einwilligungsschritt) und KI-Anmeldung als Kurzformen */
export async function loginApp(email = freshEmail("app")): Promise<{ token: TokenSet; clientId: string; email: string }> {
  const reg = await register(APP_REDIRECT, "Baseline App");
  const clientId = reg.body.client_id as string;
  const f = await authorize({ clientId, redirectUri: APP_REDIRECT, scope: "baseline.sync offline_access", resource: API, email });
  const t = await exchange({ clientId, redirectUri: APP_REDIRECT, code: f.code, verifier: f.verifier, resource: API });
  if (t.status !== 200) throw new Error("Token (App): " + t.status + " " + JSON.stringify(t.body));
  return { token: t.body, clientId, email };
}
export async function loginAi(email: string, scope = "baseline.read baseline.propose offline_access", approve: FlowOptions["approve"] = undefined, name = "Claude"): Promise<{ token: TokenSet; clientId: string }> {
  const reg = await register(AI_REDIRECT, name);
  const clientId = reg.body.client_id as string;
  const f = await authorize({ clientId, redirectUri: AI_REDIRECT, scope, resource: MCP, email, approve });
  const t = await exchange({ clientId, redirectUri: AI_REDIRECT, code: f.code, verifier: f.verifier, resource: MCP });
  if (t.status !== 200) throw new Error("Token (KI): " + t.status + " " + JSON.stringify(t.body));
  return { token: t.body, clientId };
}

export const bearer = (t: string): Record<string, string> => ({ Authorization: "Bearer " + t });

/* ---------- MCP über JSON-RPC (zustandslos) ---------- */
let rpcId = 1;
export async function rpc(token: string, method: string, params: unknown = {}): Promise<{ status: number; body: any; headers: Headers }> {
  const r = await fetchW(MCP, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", "MCP-Protocol-Version": "2025-06-18", ...bearer(token) },
    body: JSON.stringify({ jsonrpc: "2.0", id: rpcId++, method, params }),
  });
  const text = await r.text();
  let body: any = null;
  if ((r.headers.get("Content-Type") || "").includes("text/event-stream")) {
    const line = text.split("\n").find((l) => l.startsWith("data:"));
    body = line ? JSON.parse(line.slice(5).trim()) : null;
  } else { try { body = JSON.parse(text); } catch { body = text; } }
  return { status: r.status, body, headers: r.headers };
}
export async function callTool(token: string, name: string, args: Record<string, unknown> = {}): Promise<{ isError: boolean; data: any; raw: string }> {
  const r = await rpc(token, "tools/call", { name, arguments: args });
  const res = r.body?.result;
  if (!res) throw new Error("tools/call ohne Ergebnis: " + JSON.stringify(r.body).slice(0, 300));
  const raw = res.content?.[0]?.text ?? "";
  let data: any = raw;
  try { data = JSON.parse(raw); } catch { /* Klartext */ }
  return { isError: !!res.isError, data, raw };
}

/* ---------- Sync-Hilfen ---------- */
export const putCache = (token: string, body: unknown, extra: Record<string, string> = {}) =>
  fetchW(API + "/cache", { method: "PUT", headers: { "Content-Type": "application/json", ...bearer(token), ...extra }, body: typeof body === "string" ? body : JSON.stringify(body) });
export const getApi = (token: string, path: string) => fetchW(API + path, { headers: bearer(token) });

/* ---------- synthetischer Tool-Cache (test/fixtures/cache-sample.json, keine echten Daten) ---------- */
import sampleJson from "./fixtures/cache-sample.json";
export interface SampleCache { stand: string; app?: { version?: string; platform?: string }; koerperdaten: boolean; items: { tool: string; variant: string; hash: string; data: unknown }[] }
export function sampleCache(over: Partial<SampleCache> = {}): SampleCache {
  const base = JSON.parse(JSON.stringify(sampleJson)) as SampleCache;
  return { ...base, stand: new Date().toISOString(), ...over };
}

/* ---------- Coach-Guthaben: Upstream-Mock und Stream-Hilfen ---------- */
import { vi } from "vitest";

/** Erzeugt einen Anthropic-SSE-Text aus Ereignissen ({event?, data}); ohne event wird data.type genutzt */
export function anthSSE(events: Record<string, unknown>[]): string {
  return events.map((d) => `event: ${String(d.type)}\ndata: ${JSON.stringify(d)}\n\n`).join("");
}
/** Typischer Antwortstrom mit Text und Verbrauch */
export function anthReply(text = "Hallo", usage: { in?: number; out?: number; cr?: number; cw?: number } = {}): string {
  const u = { input_tokens: usage.in ?? 100, cache_creation_input_tokens: usage.cw ?? 0, cache_read_input_tokens: usage.cr ?? 0, output_tokens: 1 };
  return anthSSE([
    { type: "message_start", message: { id: "msg_1", type: "message", role: "assistant", content: [], model: "claude-test-5", usage: u } },
    { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
    { type: "content_block_delta", index: 0, delta: { type: "text_delta", text } },
    { type: "content_block_stop", index: 0 },
    { type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: usage.out ?? 20 } },
    { type: "message_stop" },
  ]);
}

export interface UpstreamCall { url: string; headers: Record<string, string>; body: any; signal?: AbortSignal | null }
export type UpstreamReply = Response | Error | ((call: UpstreamCall, init: RequestInit) => Response | Promise<Response>);
/** Ersetzt fetch für api.anthropic.com; andere URLs gehen unverändert durch. Antworten in Reihenfolge, die letzte wiederholt sich. */
export function mockAnthropic(queue: UpstreamReply[] = [() => new Response(anthReply(), { headers: { "content-type": "text/event-stream" } })]): { calls: UpstreamCall[]; restore: () => void } {
  const calls: UpstreamCall[] = [];
  const real = globalThis.fetch;
  let i = 0;
  const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!url.startsWith("https://api.anthropic.com/")) return real(input as never, init);
    const h: Record<string, string> = {};
    new Headers(init?.headers).forEach((v, k) => { h[k] = v; });
    let body: any = null;
    try { body = JSON.parse(String(init?.body ?? "")); } catch { /* kein JSON */ }
    const call: UpstreamCall = { url, headers: h, body, signal: init?.signal };
    calls.push(call);
    const r = queue[Math.min(i++, queue.length - 1)];
    if (r instanceof Error) throw r;
    return typeof r === "function" ? r(call, init ?? {}) : r.clone();
  });
  return { calls, restore: () => spy.mockRestore() };
}
export const sseResponse = (text: string, status = 200, headers: Record<string, string> = {}) => new Response(text, { status, headers: { "content-type": "text/event-stream", ...headers } });

export const coachPost = (token: string, body: unknown, extra: Record<string, string> = {}) =>
  fetchW(API + "/coach/messages", { method: "POST", headers: { "Content-Type": "application/json", ...bearer(token), ...extra }, body: typeof body === "string" ? body : JSON.stringify(body) });

/** Liest einen SSE-Antworttext vollständig und zerlegt ihn in Ereignisse */
export async function readSSE(res: Response): Promise<{ raw: string; events: { event: string; data: any }[] }> {
  const raw = await res.text();
  const events = raw.split("\n\n").filter(Boolean).map((blk) => {
    const ev = /^event: (.*)$/m.exec(blk)?.[1] ?? "";
    const d = /^data: (.*)$/m.exec(blk)?.[1];
    let data: any = null; try { data = d ? JSON.parse(d) : null; } catch { /* kein JSON */ }
    return { event: ev, data };
  });
  return { raw, events };
}
