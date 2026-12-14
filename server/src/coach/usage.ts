/* Coach-Guthaben: Verbrauchszähler je Nutzer und Monat (D1, nur Zahlen, nie Inhalte) und lesende Sicht auf die Tageszähler. */
import type { Env } from "../env";
import { now } from "../util/crypto";

export interface Usage { input_tokens: number; output_tokens: number; cache_read: number; cache_write: number }
export interface UsageRow extends Usage { period: string; requests: number }

/** Abrechnungsmonat (UTC) als "YYYY-MM" */
export function periodOf(t: number = now()): string {
  return new Date(t * 1000).toISOString().slice(0, 7);
}
/** Sekunden bis zum Beginn des nächsten Monats (UTC) */
export function secondsToNextPeriod(t: number = now()): number {
  const d = new Date(t * 1000);
  const next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) / 1000;
  return Math.max(1, Math.ceil(next - t));
}
/** Punkte nach Preisverhältnis (Sonnet-Annahme): Input 1, Cache-Schreiben 1,25, Cache-Lesen 0,1, Output 5 */
export function points(u: Usage): number {
  return Math.ceil(u.input_tokens + 1.25 * u.cache_write + 0.1 * u.cache_read + 5 * u.output_tokens);
}

const empty = (period: string): UsageRow => ({ period, requests: 0, input_tokens: 0, output_tokens: 0, cache_read: 0, cache_write: 0 });

export async function readUsage(env: Env, userId: string, period: string = periodOf()): Promise<UsageRow> {
  const r = await env.DB.prepare("SELECT period,requests,input_tokens,output_tokens,cache_read,cache_write FROM coach_usage WHERE user_id=? AND period=?").bind(userId, period).first<UsageRow>();
  return r ?? empty(period);
}
export async function listUsage(env: Env, userId: string): Promise<UsageRow[]> {
  const r = await env.DB.prepare("SELECT period,requests,input_tokens,output_tokens,cache_read,cache_write FROM coach_usage WHERE user_id=? ORDER BY period DESC").bind(userId).all<UsageRow>();
  return r.results;
}

/** Bucht eine Anfrage samt Token-Verbrauch auf den aktuellen Monat (Upsert) */
export async function bookUsage(env: Env, userId: string, u: Usage): Promise<void> {
  const t = now();
  await env.DB.prepare(
    `INSERT INTO coach_usage(user_id,period,requests,input_tokens,output_tokens,cache_read,cache_write,updated) VALUES(?1,?2,1,?3,?4,?5,?6,?7)
     ON CONFLICT(user_id,period) DO UPDATE SET requests=requests+1, input_tokens=input_tokens+?3, output_tokens=output_tokens+?4,
       cache_read=cache_read+?5, cache_write=cache_write+?6, updated=?7`,
  ).bind(userId, periodOf(t), u.input_tokens, u.output_tokens, u.cache_read, u.cache_write, t).run();
}

/**
 * Reserviert vor dem Upstream-Aufruf in EINER Anweisung (atomar, auch bei parallelen Anfragen) eine Anfrage samt geschätztem Verbrauch
 * auf den aktuellen Monat. Rückgabe: Periode der Reservierung und die Punkte VOR dieser Reservierung (einschließlich der noch offenen
 * Reservierungen anderer, gleichzeitig laufender Anfragen). Die Reservierung wird danach mit settleUsage durch den echten Verbrauch
 * ersetzt oder mit releaseUsage zurückgenommen; bleibt sie stehen (Worker beendet), ist das zugunsten des Betreibers.
 */
export async function reserveUsage(env: Env, userId: string, est: Usage): Promise<{ period: string; before: number }> {
  const t = now();
  const period = periodOf(t);
  const r = await env.DB.prepare(
    `INSERT INTO coach_usage(user_id,period,requests,input_tokens,output_tokens,cache_read,cache_write,updated) VALUES(?1,?2,1,?3,?4,0,0,?5)
     ON CONFLICT(user_id,period) DO UPDATE SET requests=requests+1, input_tokens=input_tokens+?3, output_tokens=output_tokens+?4, updated=?5
     RETURNING input_tokens, output_tokens, cache_read, cache_write`,
  ).bind(userId, period, est.input_tokens, est.output_tokens, t).first<Usage>();
  if (!r) return { period, before: 0 };
  const before = points({ input_tokens: r.input_tokens - est.input_tokens, output_tokens: r.output_tokens - est.output_tokens, cache_read: r.cache_read, cache_write: r.cache_write });
  return { period, before };
}
/** Nimmt eine Reservierung vollständig zurück (Anfrage abgewiesen oder von Anthropic mit Fehler beantwortet) */
export async function releaseUsage(env: Env, userId: string, period: string, est: Usage): Promise<void> {
  await env.DB.prepare(
    "UPDATE coach_usage SET requests=MAX(0,requests-1), input_tokens=MAX(0,input_tokens-?3), output_tokens=MAX(0,output_tokens-?4), updated=?5 WHERE user_id=?1 AND period=?2",
  ).bind(userId, period, est.input_tokens, est.output_tokens, now()).run();
}
/** Ersetzt eine Reservierung durch den tatsächlich gebuchten Verbrauch (die Anfrage selbst ist mit der Reservierung schon gezählt) */
export async function settleUsage(env: Env, userId: string, period: string, est: Usage, actual: Usage): Promise<void> {
  await env.DB.prepare(
    `UPDATE coach_usage SET input_tokens=MAX(0,input_tokens+?3), output_tokens=MAX(0,output_tokens+?4), cache_read=cache_read+?5, cache_write=cache_write+?6, updated=?7
     WHERE user_id=?1 AND period=?2`,
  ).bind(userId, period, actual.input_tokens - est.input_tokens, actual.output_tokens - est.output_tokens, actual.cache_read, actual.cache_write, now()).run();
}

/** Liest einen Rate-Limit-Zähler, ohne ihn zu erhöhen */
export async function peekLimit(env: Env, key: string, limit: number, windowSec: number): Promise<{ used: number; remaining: number; resetsIn: number }> {
  const t = now();
  const r = await env.DB.prepare("SELECT count, window_start FROM ratelimit WHERE key=?").bind(key).first<{ count: number; window_start: number }>();
  if (!r || r.window_start + windowSec <= t) return { used: 0, remaining: limit, resetsIn: 0 };
  return { used: r.count, remaining: Math.max(0, limit - r.count), resetsIn: Math.max(1, r.window_start + windowSec - t) };
}
