/* Google-Anmeldung per OpenID Connect (Authorization Code mit PKCE), nur zur Identität: Scopes "openid email".
   Der ID-Token kommt direkt vom Token-Endpunkt über TLS (OIDC Core 3.1.3.7); iss, aud, exp, nonce und email_verified werden geprüft. */
import type { Env } from "../env";
import { b64url, b64urlDecodeText, now } from "../util/crypto";

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";

export const googleEnabled = (env: Env): boolean => !!env.GOOGLE_CLIENT_ID && !!env.GOOGLE_CLIENT_SECRET;
export const googleRedirectUri = (origin: string): string => origin + "/login/google/callback";

export async function googleAuthUrl(env: Env, origin: string, p: { state: string; verifier: string; nonce: string }): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(p.verifier));
  const u = new URL(AUTH_URL);
  u.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
  u.searchParams.set("redirect_uri", googleRedirectUri(origin));
  u.searchParams.set("response_type", "code");
  u.searchParams.set("scope", "openid email");
  u.searchParams.set("state", p.state);
  u.searchParams.set("nonce", p.nonce);
  u.searchParams.set("code_challenge", b64url(digest));
  u.searchParams.set("code_challenge_method", "S256");
  u.searchParams.set("prompt", "select_account");
  return u.toString();
}

export interface GoogleIdentity { sub: string; email: string }
export class GoogleError extends Error {}

export async function googleExchange(env: Env, origin: string, p: { code: string; verifier: string; nonce: string }): Promise<GoogleIdentity> {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: p.code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET || "",
      redirect_uri: googleRedirectUri(origin), grant_type: "authorization_code", code_verifier: p.verifier,
    }),
  });
  if (!res.ok) throw new GoogleError("token_exchange_failed:" + res.status);
  const tok = (await res.json()) as { id_token?: string };
  if (!tok.id_token) throw new GoogleError("kein_id_token");
  return verifyIdToken(env, tok.id_token, p.nonce);
}

export function verifyIdToken(env: Env, idToken: string, nonce: string): GoogleIdentity {
  const parts = idToken.split(".");
  if (parts.length !== 3) throw new GoogleError("id_token_format");
  let c: Record<string, unknown>;
  try { c = JSON.parse(b64urlDecodeText(parts[1])); } catch { throw new GoogleError("id_token_format"); }
  if (c.iss !== "https://accounts.google.com" && c.iss !== "accounts.google.com") throw new GoogleError("iss");
  const aud = Array.isArray(c.aud) ? c.aud : [c.aud];
  if (!aud.includes(env.GOOGLE_CLIENT_ID)) throw new GoogleError("aud");
  if (typeof c.exp !== "number" || c.exp < now()) throw new GoogleError("exp");
  if (c.nonce !== nonce) throw new GoogleError("nonce");
  if (c.email_verified !== true && c.email_verified !== "true") throw new GoogleError("email_nicht_verifiziert");
  if (typeof c.sub !== "string" || !c.sub || typeof c.email !== "string" || !c.email) throw new GoogleError("claims");
  return { sub: c.sub, email: c.email.toLowerCase() };
}
