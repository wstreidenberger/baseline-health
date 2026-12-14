/* Client-Regeln (Plan 4.6): Registrierung (DCR), Einstufung App/KI, erlaubte Scopes, Anzeigenamen. */
import type { ClientInfo, ClientRegistrationCallbackOptions, ClientRegistrationCallbackResult } from "@cloudflare/workers-oauth-provider";
import type { Env } from "../env";
import { AI_SCOPES, APP_SCOPES, isDev, isLoopbackHost } from "../env";
import { audit, clientIp, hit, rlKey } from "../db";

export type ClientKind = "app" | "ai";

/** Erlaubte Redirect-URIs einer Registrierung: https, Loopback, App-Schema (app.baselinehealth://auth) */
export function redirectAllowed(uri: string, env: Env): boolean {
  let u: URL;
  try { u = new URL(uri); } catch { return false; }
  if (u.hash || u.username || u.password) return false;
  if (u.protocol === "https:") return true;
  if (u.protocol === "http:") return isLoopbackHost(u.hostname);
  return u.protocol === (env.APP_SCHEME || "app.baselinehealth") + ":" && u.hostname === "auth";
}

export function isAppRedirect(uri: string, env: Env): boolean {
  try {
    const u = new URL(uri);
    if (u.protocol === (env.APP_SCHEME || "app.baselinehealth") + ":") return u.hostname === "auth";
    /* Web-Entwicklung der App: http://127.0.0.1:<port>/index.html bzw. localhost, nur im Entwicklungsmodus */
    return isDev(env) && u.protocol === "http:" && isLoopbackHost(u.hostname) && u.pathname === "/index.html";
  } catch { return false; }
}

/** "app", wenn der Client sich mit dem App-Redirect anmeldet; sonst "ai" (Claude, ChatGPT, Inspector …). Maßgeblich ist der Redirect der Anfrage. */
export function clientKindFor(redirectUri: string, env: Env): ClientKind {
  return isAppRedirect(redirectUri, env) ? "app" : "ai";
}
export const allowedScopes = (kind: ClientKind): string[] => (kind === "app" ? APP_SCOPES : AI_SCOPES.concat(["offline_access"]));

/** Gekürzter Anzeigename; Fallback Host des Redirects (claude.ai -> Claude, chatgpt.com -> ChatGPT) */
export function displayName(client: Pick<ClientInfo, "clientName" | "redirectUris"> | null, redirectUri: string, kind: ClientKind): string {
  if (kind === "app") return "Baseline App";
  const n = (client?.clientName || "").replace(/[\u0000-\u001f]/g, "").trim().slice(0, 40);
  let host = "";
  try { host = new URL(redirectUri).hostname; } catch { /* leer */ }
  if (host === "claude.ai" || host.endsWith(".claude.ai")) return n && /claude/i.test(n) ? n : "Claude";
  if (host === "chatgpt.com" || host === "chat.openai.com") return n && /chatgpt|openai/i.test(n) ? n : "ChatGPT";
  return n || host || "KI-Client";
}

/** Register-Callback des OAuth-Providers */
export function registrationPolicy(env: Env) {
  return async ({ clientMetadata, request }: ClientRegistrationCallbackOptions): Promise<ClientRegistrationCallbackResult | void> => {
    const uris = clientMetadata["redirect_uris"];
    if (!Array.isArray(uris) || !uris.length || !uris.every((u) => typeof u === "string" && redirectAllowed(u, env))) {
      return { code: "invalid_redirect_uri", description: "redirect_uris müssen https, Loopback oder " + (env.APP_SCHEME || "app.baselinehealth") + "://auth sein", status: 400 };
    }
    const method = clientMetadata["token_endpoint_auth_method"];
    if (method !== undefined && typeof method === "string" && !(method === "none" || method.startsWith("client_secret_"))) {
      return { code: "invalid_client_metadata", description: "token_endpoint_auth_method nicht erlaubt", status: 400 };
    }
    const rl = await hit(env, await rlKey(env, "dcr", clientIp(request)), 20, 3600);
    if (!rl.ok) return { code: "temporarily_unavailable", description: "Zu viele Registrierungen, bitte später erneut versuchen", status: 429 };
    /* dcr-Ereignis ohne Nutzerbezug */
    await audit(env, "dcr", { client: typeof clientMetadata["client_name"] === "string" ? (clientMetadata["client_name"] as string) : null });
    return undefined;
  };
}
