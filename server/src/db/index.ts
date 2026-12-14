/* D1-Zugriffe: Konten, Anmeldecodes, laufende Anmeldungen, Rate-Limits, Protokoll (ohne Inhalte). */
import type { Env } from "../env";
import { LIMITS } from "../env";
import { now, randomBase62, sha256Hex } from "../util/crypto";
import { periodOf } from "../coach/usage";

export interface UserRow { id: string; email: string | null; email_verified: number; google_sub: string | null; created: number; last_login: number | null; last_sync: number | null }
export interface PendingRow { id: string; request: string; client_kind: "app" | "ai" | "delete"; created: number; user_id: string | null; email: string | null; google_state: string | null; google_verifier: string | null; google_nonce: string | null }
export interface CodeRow { id: string; rid: string; email: string; code_hash: string; created: number; expires: number; attempts: number; used: number }

/* ---------- Konten ---------- */
export const getUserById = (env: Env, id: string) => env.DB.prepare("SELECT * FROM users WHERE id=?").bind(id).first<UserRow>();
export const getUserByEmail = (env: Env, email: string) => env.DB.prepare("SELECT * FROM users WHERE email=?").bind(email).first<UserRow>();
export const getUserByGoogleSub = (env: Env, sub: string) => env.DB.prepare("SELECT * FROM users WHERE google_sub=?").bind(sub).first<UserRow>();

export async function createUser(env: Env, p: { email: string | null; emailVerified: boolean; googleSub?: string | null }): Promise<UserRow> {
  const id = randomBase62(22);
  const t = now();
  await env.DB.prepare("INSERT INTO users(id,email,email_verified,google_sub,created,last_login) VALUES(?,?,?,?,?,?)")
    .bind(id, p.email, p.emailVerified ? 1 : 0, p.googleSub ?? null, t, t).run();
  return (await getUserById(env, id))!;
}
export const touchLogin = (env: Env, id: string) => env.DB.prepare("UPDATE users SET last_login=? WHERE id=?").bind(now(), id).run();
export const touchSync = (env: Env, id: string) => env.DB.prepare("UPDATE users SET last_sync=? WHERE id=?").bind(now(), id).run();
export const linkGoogle = (env: Env, id: string, sub: string) => env.DB.prepare("UPDATE users SET google_sub=?, email_verified=1 WHERE id=?").bind(sub, id).run();
export const markEmailVerified = (env: Env, id: string) => env.DB.prepare("UPDATE users SET email_verified=1 WHERE id=?").bind(id).run();

/** Löscht Konto, Anmeldecodes und anonymisiert das Protokoll des Nutzers */
export async function deleteUserRecords(env: Env, user: { id: string; email: string | null }): Promise<void> {
  const stmts = [
    env.DB.prepare("DELETE FROM pending_auth WHERE user_id=?").bind(user.id),
    env.DB.prepare("DELETE FROM coach_usage WHERE user_id=?").bind(user.id),
    env.DB.prepare("UPDATE audit SET user_id='gelöscht', client=NULL WHERE user_id=?").bind(user.id),
    env.DB.prepare("DELETE FROM users WHERE id=?").bind(user.id),
  ];
  if (user.email) {
    stmts.push(env.DB.prepare("DELETE FROM login_codes WHERE email=?").bind(user.email));
    stmts.push(env.DB.prepare("DELETE FROM pending_auth WHERE email=?").bind(user.email));
  }
  await env.DB.batch(stmts);
}

/* ---------- laufende Anmeldungen ---------- */
export async function createPending(env: Env, p: { request: unknown; kind: PendingRow["client_kind"] }): Promise<string> {
  const id = randomBase62(22);
  await env.DB.prepare("INSERT INTO pending_auth(id,request,client_kind,created) VALUES(?,?,?,?)").bind(id, JSON.stringify(p.request), p.kind, now()).run();
  return id;
}
export async function getPending(env: Env, id: string): Promise<PendingRow | null> {
  if (!/^[0-9A-Za-z]{22}$/.test(id)) return null;
  const r = await env.DB.prepare("SELECT * FROM pending_auth WHERE id=?").bind(id).first<PendingRow>();
  if (!r) return null;
  if (r.created + LIMITS.pendingTtlSec < now()) { await deletePending(env, id); return null; }
  return r;
}
export const deletePending = (env: Env, id: string) => env.DB.prepare("DELETE FROM pending_auth WHERE id=?").bind(id).run();
export const setPendingEmail = (env: Env, id: string, email: string) => env.DB.prepare("UPDATE pending_auth SET email=? WHERE id=?").bind(email, id).run();
export const setPendingUser = (env: Env, id: string, userId: string) => env.DB.prepare("UPDATE pending_auth SET user_id=? WHERE id=?").bind(userId, id).run();
export const setPendingGoogle = (env: Env, id: string, g: { state: string; verifier: string; nonce: string }) =>
  env.DB.prepare("UPDATE pending_auth SET google_state=?, google_verifier=?, google_nonce=? WHERE id=?").bind(g.state, g.verifier, g.nonce, id).run();
export async function takePendingByGoogleState(env: Env, state: string): Promise<PendingRow | null> {
  const r = await env.DB.prepare("SELECT * FROM pending_auth WHERE google_state=?").bind(state).first<PendingRow>();
  if (!r) return null;
  /* Zustand ist einmalig verwendbar */
  await env.DB.prepare("UPDATE pending_auth SET google_state=NULL, google_verifier=NULL, google_nonce=NULL WHERE id=?").bind(r.id).run();
  if (r.created + LIMITS.pendingTtlSec < now()) { await deletePending(env, r.id); return null; }
  return r;
}

/* ---------- Anmeldecodes ---------- */
export async function codeHash(env: Env, rid: string, code: string): Promise<string> {
  return sha256Hex(env.CODE_PEPPER + "|" + rid + "|" + code);
}
export async function insertCode(env: Env, p: { rid: string; email: string; code: string }): Promise<void> {
  const t = now();
  const h = await codeHash(env, p.rid, p.code);
  /* ältere, noch offene Codes dieser Anmeldung ungültig machen: nur der neueste zählt */
  await env.DB.batch([
    env.DB.prepare("UPDATE login_codes SET used=1 WHERE rid=? AND used=0").bind(p.rid),
    env.DB.prepare("INSERT INTO login_codes(id,rid,email,code_hash,created,expires) VALUES(?,?,?,?,?,?)").bind(randomBase62(22), p.rid, p.email, h, t, t + LIMITS.loginCodeTtlSec),
  ]);
}
export const activeCode = (env: Env, rid: string) =>
  env.DB.prepare("SELECT * FROM login_codes WHERE rid=? AND used=0 AND expires>? ORDER BY created DESC LIMIT 1").bind(rid, now()).first<CodeRow>();
export const bumpAttempts = (env: Env, id: string) => env.DB.prepare("UPDATE login_codes SET attempts=attempts+1 WHERE id=?").bind(id).run();
export const useCode = (env: Env, id: string) => env.DB.prepare("UPDATE login_codes SET used=1 WHERE id=?").bind(id).run();

/* ---------- Rate-Limits (festes Fenster) ---------- */
export async function hit(env: Env, key: string, limit: number, windowSec: number): Promise<{ ok: boolean; retryAfter: number }> {
  const t = now();
  const r = await env.DB.prepare(
    `INSERT INTO ratelimit(key,window_start,count) VALUES(?1,?2,1)
     ON CONFLICT(key) DO UPDATE SET
       count = CASE WHEN window_start + ?3 <= ?2 THEN 1 ELSE count + 1 END,
       window_start = CASE WHEN window_start + ?3 <= ?2 THEN ?2 ELSE window_start END
     RETURNING count, window_start`,
  ).bind(key, t, windowSec).first<{ count: number; window_start: number }>();
  if (!r) return { ok: true, retryAfter: 0 };
  return { ok: r.count <= limit, retryAfter: Math.max(1, r.window_start + windowSec - t) };
}
/** Schlüsselbestandteil aus Netzadresse oder E-Mail: gehasht, damit keine Klartextadressen in der Tabelle liegen */
export async function rlKey(env: Env, scope: string, value: string): Promise<string> {
  return scope + ":" + (await sha256Hex(env.CODE_PEPPER + "|rl|" + value)).slice(0, 24);
}
export const clientIp = (request: Request): string => request.headers.get("CF-Connecting-IP") || request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() || "local";

/* ---------- Protokoll (nie Inhalte) ---------- */
export type AuditEvent = "login_email" | "login_google" | "grant" | "sync" | "tool_call" | "proposal_new" | "proposal_status" | "export" | "account_delete" | "dcr" | "login_failed" | "coach" | "coach_denied";
export async function audit(env: Env, event: AuditEvent, p: { userId?: string | null; client?: string | null; detail?: string | null } = {}): Promise<void> {
  try {
    await env.DB.prepare("INSERT INTO audit(ts,user_id,event,client,detail) VALUES(?,?,?,?,?)")
      .bind(now(), p.userId ?? null, event, p.client ? p.client.slice(0, 40) : null, p.detail ? p.detail.slice(0, 80) : null).run();
  } catch { /* Protokoll darf nie eine Anfrage scheitern lassen */ }
}
export async function auditFor(env: Env, userId: string, limit = 200): Promise<{ ts: number; event: string; client: string | null }[]> {
  const r = await env.DB.prepare("SELECT ts,event,client FROM audit WHERE user_id=? ORDER BY ts DESC, id DESC LIMIT ?").bind(userId, limit).all<{ ts: number; event: string; client: string | null }>();
  return r.results;
}

/* ---------- Aufräumen (Cron) ---------- */
export async function cleanup(env: Env): Promise<{ codes: number; pending: number; audit: number; ratelimit: number; coach: number }> {
  const t = now();
  const a = await env.DB.prepare("DELETE FROM login_codes WHERE expires < ?").bind(t - 3600).run();
  const b = await env.DB.prepare("DELETE FROM pending_auth WHERE created < ?").bind(t - LIMITS.pendingTtlSec * 2).run();
  const c = await env.DB.prepare("DELETE FROM audit WHERE ts < ?").bind(t - LIMITS.auditRetentionDays * 86400).run();
  const d = await env.DB.prepare("DELETE FROM ratelimit WHERE window_start < ?").bind(t - 86400).run();
  /* Coach-Verbrauch: Monate, die länger als 3 Monate zurückliegen (periodOf liefert "YYYY-MM", sortiert wie ein Datum) */
  const cutoff = new Date(t * 1000);
  cutoff.setUTCDate(1);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - 3);
  const e = await env.DB.prepare("DELETE FROM coach_usage WHERE period < ?").bind(periodOf(Math.floor(cutoff.getTime() / 1000))).run();
  return { codes: a.meta.changes ?? 0, pending: b.meta.changes ?? 0, audit: c.meta.changes ?? 0, ratelimit: d.meta.changes ?? 0, coach: e.meta.changes ?? 0 };
}
/** Konten ohne Anmeldung oder Sync seit 18 Monaten */
export async function inactiveUsers(env: Env, limit = 20): Promise<UserRow[]> {
  const cutoff = now() - LIMITS.inactiveAccountDays * 86400;
  const r = await env.DB.prepare("SELECT * FROM users WHERE MAX(COALESCE(last_login,0), COALESCE(last_sync,0), created) < ? LIMIT ?").bind(cutoff, limit).all<UserRow>();
  return r.results;
}
