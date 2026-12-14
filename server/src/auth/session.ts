/* Kurzlebiges Anmelde-Cookie: bindet den Browser an genau eine laufende Autorisierung (rid) und den angemeldeten Nutzer.
   HMAC-SHA-256 mit SESSION_SECRET; HttpOnly, SameSite=Lax; 20 Minuten. Pro rid ein eigenes Cookie, damit mehrere Tabs parallel arbeiten. */
import type { Env } from "../env";
import { LIMITS } from "../env";
import { b64urlDecodeText, b64urlEncodeText, hmacSign, hmacVerify, now } from "../util/crypto";

const cookieName = (rid: string, secure: boolean) => (secure ? "__Host-" : "") + "bl_s_" + rid.slice(0, 12);

export async function makeSessionCookie(env: Env, request: Request, rid: string, uid: string): Promise<string> {
  const secure = new URL(request.url).protocol === "https:";
  const payload = b64urlEncodeText(JSON.stringify({ rid, uid, exp: now() + LIMITS.sessionTtlSec }));
  const sig = await hmacSign(env.SESSION_SECRET, payload);
  return `${cookieName(rid, secure)}=${payload}.${sig}; Path=/; Max-Age=${LIMITS.sessionTtlSec}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}
export function clearSessionCookie(request: Request, rid: string): string {
  const secure = new URL(request.url).protocol === "https:";
  return `${cookieName(rid, secure)}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}
/** Prüft das Cookie für genau diese rid. Gibt die Nutzer-ID zurück oder null. */
export async function readSession(env: Env, request: Request, rid: string): Promise<{ uid: string } | null> {
  const secure = new URL(request.url).protocol === "https:";
  const name = cookieName(rid, secure);
  const header = request.headers.get("Cookie") || "";
  let value: string | null = null;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) { value = part.slice(i + 1).trim(); break; }
  }
  if (!value) return null;
  const dot = value.indexOf(".");
  if (dot < 1) return null;
  const payload = value.slice(0, dot), sig = value.slice(dot + 1);
  if (!(await hmacVerify(env.SESSION_SECRET, payload, sig))) return null;
  try {
    const o = JSON.parse(b64urlDecodeText(payload)) as { rid: string; uid: string; exp: number };
    if (o.rid !== rid || typeof o.uid !== "string" || o.exp < now()) return null;
    return { uid: o.uid };
  } catch { return null; }
}
