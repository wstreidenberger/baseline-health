/* Versand des Anmeldecodes. Modi (EMAIL_MODE):
   off         kein E-Mail-Login
   log         nur im Entwicklungsmodus auf Loopback-Hosts: Code wird angezeigt bzw. unter /dev/last-code abrufbar
   cloudflare  Cloudflare Email Service (Binding EMAIL, Workers Paid für beliebige Empfänger, Absenderdomain nötig)
   resend      Resend-API (RESEND_API_KEY; mit eigener Domain beliebige Empfänger, ohne Domain nur die eigene Adresse über onboarding@resend.dev)
   EMAIL_ALLOWLIST beschränkt alle Modi auf bestimmte Adressen. */
import type { Env } from "../env";
import { devAllowed, emailAllowlist } from "../env";

export function emailEnabled(env: Env, request: Request): boolean {
  switch ((env.EMAIL_MODE || "off").toLowerCase()) {
    case "log": return devAllowed(env, request);
    case "cloudflare": return !!env.EMAIL && !!env.EMAIL_FROM;
    case "resend": return !!env.RESEND_API_KEY && !!env.EMAIL_FROM;
    default: return false;
  }
}
export function emailRestricted(env: Env): boolean { return emailAllowlist(env).length > 0; }
export function emailAllowed(env: Env, address: string): boolean {
  const list = emailAllowlist(env);
  return list.length === 0 || list.includes(address.toLowerCase());
}
export function normalizeEmail(raw: string): string | null {
  const e = raw.trim().toLowerCase();
  if (e.length < 5 || e.length > 254) return null;
  if (!/^[^\s@<>()",;:\\]+@[^\s@<>()",;:\\]+\.[^\s@<>()",;:\\]{2,}$/.test(e)) return null;
  return e;
}
export function maskEmail(e: string): string {
  const [u, d] = e.split("@");
  if (!u || !d) return "***";
  return u.slice(0, 1) + "***@" + d;
}
const spaced = (code: string) => code.slice(0, 3) + " " + code.slice(3);

function parseFrom(from: string): string | { email: string; name?: string } {
  const m = from.match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
  return m ? { email: m[2], name: m[1] || undefined } : from.trim();
}

export function mailBody(code: string): { subject: string; text: string; html: string } {
  const c = spaced(code);
  return {
    subject: "Dein Baseline-Anmeldecode",
    text: `Dein Code: ${c}\n\nEr ist 10 Minuten gültig. Wenn du das nicht angefordert hast, ignoriere diese Nachricht.`,
    html: `<p>Dein Code:</p><p style="font-size:28px;letter-spacing:4px;font-family:monospace"><strong>${c}</strong></p><p>Er ist 10 Minuten gültig. Wenn du das nicht angefordert hast, ignoriere diese Nachricht.</p>`,
  };
}

/** Sendet den Code. Wirft bei Fehlern (ohne Adresse oder Code in der Meldung). */
export async function sendCode(env: Env, request: Request, to: string, code: string): Promise<void> {
  const mode = (env.EMAIL_MODE || "off").toLowerCase();
  const body = mailBody(code);
  if (mode === "log") {
    if (!devAllowed(env, request)) throw new Error("E-Mail-Modus log ist nur im Entwicklungsmodus erlaubt");
    await env.OAUTH_KV.put("dev:code:" + to, code, { expirationTtl: 600 });
    console.log("[dev] Anmeldecode für", maskEmail(to), "erzeugt");
    return;
  }
  if (mode === "cloudflare") {
    if (!env.EMAIL) throw new Error("Binding EMAIL fehlt");
    await env.EMAIL.send({ to, from: parseFrom(env.EMAIL_FROM), subject: body.subject, text: body.text, html: body.html });
    return;
  }
  if (mode === "resend") {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: "Bearer " + env.RESEND_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ from: env.EMAIL_FROM, to: [to], subject: body.subject, text: body.text, html: body.html }),
    });
    if (!res.ok) throw new Error("Resend antwortete mit Status " + res.status);
    return;
  }
  throw new Error("E-Mail-Versand nicht konfiguriert");
}

/** Nur Entwicklungsmodus: zuletzt erzeugter Code */
export async function devLastCode(env: Env, email: string): Promise<string | null> {
  return env.OAUTH_KV.get("dev:code:" + email.toLowerCase());
}
