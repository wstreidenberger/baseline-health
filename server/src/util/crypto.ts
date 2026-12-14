/* Kleine Krypto- und Zufallshelfer (Web Crypto). */
const enc = new TextEncoder();
const B62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

export function randomBytes(n: number): Uint8Array {
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  return b;
}
/** Zufalls-ID aus Base62 ohne Modulo-Verzerrung (Rejection Sampling) */
export function randomBase62(len: number): string {
  let out = "";
  while (out.length < len) {
    for (const x of randomBytes(len * 2)) {
      if (x < 248) { out += B62[x % 62]; if (out.length === len) break; }
    }
  }
  return out;
}
/** Zufallsziffern (z. B. 6-stelliger Anmeldecode), gleichverteilt */
export function randomDigits(len: number): string {
  let out = "";
  while (out.length < len) {
    for (const x of randomBytes(len * 2)) {
      if (x < 250) { out += String(x % 10); if (out.length === len) break; }
    }
  }
  return out;
}
export function toHex(buf: ArrayBuffer | Uint8Array): string {
  const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  for (const x of u) s += x.toString(16).padStart(2, "0");
  return s;
}
export async function sha256Hex(text: string): Promise<string> {
  return toHex(await crypto.subtle.digest("SHA-256", enc.encode(text)));
}
export function b64url(buf: ArrayBuffer | Uint8Array): string {
  const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  for (const x of u) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function b64urlToBytes(s: string): Uint8Array {
  const p = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  const bin = atob(p);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}
export function b64urlDecodeText(s: string): string {
  return new TextDecoder().decode(b64urlToBytes(s));
}
export function b64urlEncodeText(s: string): string {
  return b64url(enc.encode(s));
}
async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
export async function hmacSign(secret: string, data: string): Promise<string> {
  return b64url(await crypto.subtle.sign("HMAC", await hmacKey(secret), enc.encode(data)));
}
export async function hmacVerify(secret: string, data: string, sig: string): Promise<boolean> {
  try { return await crypto.subtle.verify("HMAC", await hmacKey(secret), b64urlToBytes(sig), enc.encode(data)); }
  catch { return false; }
}
/** Zeitkonstanter Vergleich zweier Strings */
export function safeEqual(a: string, b: string): boolean {
  const x = enc.encode(a), y = enc.encode(b);
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return d === 0;
}
export const now = (): number => Math.floor(Date.now() / 1000);
