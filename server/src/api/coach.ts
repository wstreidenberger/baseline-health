/* Coach-Guthaben: Proxy zur Anthropic-Messages-API mit dem Schlüssel des Betreibers (Wrangler-Secret ANTHROPIC_API_KEY).
   Der Schlüssel verlässt den Worker nie: nicht in Antworten, nicht in Logs, nicht in die App. Inhalte werden nicht gespeichert,
   nur Zähler (D1 coach_usage) und ein Protokolleintrag ohne Inhalte. Zugriff: App-Token (Middleware in app.ts). */
import type { Context, Hono } from "hono";
import type { AuthProps, Env } from "../env";
import { audit, hit, rlKey } from "../db";
import { sha256Hex } from "../util/crypto";
import { readLimited } from "../util/http";
import { coachAccess, coachConfig } from "../coach/config";
import { sanitizeRequest, type SanitizedBody } from "../coach/policy";
import { tapUsage, type TapResult } from "../coach/stream";
import { peekLimit, points, readUsage, releaseUsage, reserveUsage, secondsToNextPeriod, settleUsage, type Usage } from "../coach/usage";

type Vars = { Variables: { props: AuthProps } };
type App = Hono<{ Bindings: Env } & Vars>;

/** Version der Anthropic-API; muss zu ANTH_VERSION im Client (src/core/31-ai-anthropic.js) passen */
export const ANTHROPIC_VERSION = "2026-10-21";
const UPSTREAM = "https://api.anthropic.com/v1/messages";
const DAY = 86400;

const NO_STORE = { "Cache-Control": "no-store" };
const json = (c: Context, body: unknown, status = 200, headers: Record<string, string> = {}) => c.json(body as never, status as never, { ...NO_STORE, ...headers });
const err = (c: Context, status: number, error: string, extra: { detail?: string; scope?: string; retryAfter?: number } = {}) => {
  const body: Record<string, unknown> = { error };
  if (extra.detail) body.detail = extra.detail;
  if (extra.scope) body.scope = extra.scope;
  return json(c, body, status, extra.retryAfter ? { "Retry-After": String(extra.retryAfter) } : {});
};

/** Entfernt Schlüsselreste aus Texten, die an die App gehen */
function scrub(text: string, env: Env): string {
  let t = text.replace(/sk-ant-\S+/g, "[entfernt]");
  if (env.ANTHROPIC_API_KEY) t = t.split(env.ANTHROPIC_API_KEY).join("[entfernt]");
  return t.slice(0, 300);
}

const globalKey = (env: Env) => rlKey(env, "coach", "global");

async function userPseudonym(env: Env, userId: string): Promise<string> {
  return (await sha256Hex(env.CODE_PEPPER + "|coach|" + userId)).slice(0, 32);
}

async function denied(c: Context, p: AuthProps, detail: string): Promise<void> {
  await audit(c.env, "coach_denied", { userId: p.userId, client: p.clientName, detail });
}

export function registerCoachRoutes(apiApp: App): void {
  /* ---------- GET /api/coach/status ---------- */
  apiApp.get("/api/coach/status", async (c) => {
    const p = c.get("props");
    const env = c.env;
    const cfg = coachConfig(env);
    const access = coachAccess(env, p);
    const [day, glob, month] = await Promise.all([
      peekLimit(env, await rlKey(env, "coach", p.userId), cfg.dailyRequests, DAY),
      peekLimit(env, await globalKey(env), cfg.globalDailyRequests, DAY),
      readUsage(env, p.userId),
    ]);
    const pts = points(month);
    const out: Record<string, unknown> = { enabled: access === "ok" };
    if (access !== "ok") out.reason = access;
    return json(c, {
      ...out,
      model: access === "ok" ? cfg.model : "",
      limits: { daily_requests: cfg.dailyRequests, monthly_points: cfg.monthlyPoints, max_tokens: cfg.maxTokens, max_images: cfg.maxImages, pdf: cfg.pdf, max_body_kb: Math.floor(cfg.maxBodyBytes / 1024) },
      today: { requests: day.used, remaining: day.remaining, resets_in: day.resetsIn },
      month: { period: month.period, requests: month.requests, input_tokens: month.input_tokens, output_tokens: month.output_tokens, cache_read: month.cache_read, cache_write: month.cache_write, points: pts, remaining: Math.max(0, cfg.monthlyPoints - pts) },
      global_today: { remaining: glob.remaining },
    });
  });

  /* ---------- POST /api/coach/messages ---------- */
  apiApp.post("/api/coach/messages", async (c) => {
    const p = c.get("props");
    const env = c.env;
    const cfg = coachConfig(env);

    /* 1. Freigabe */
    const access = coachAccess(env, p);
    if (access === "disabled") { await denied(c, p, "reason=disabled"); return err(c, 403, "coach_disabled"); }
    if (access === "not_allowed") { await denied(c, p, "reason=not_allowed"); return err(c, 403, "coach_not_allowed"); }

    /* 2. Größe und Form der Anfrage */
    const declared = Number(c.req.header("Content-Length") || 0);
    if (declared > cfg.maxBodyBytes) return err(c, 413, "payload_too_large");
    const text = await readLimited(c.req.raw, cfg.maxBodyBytes);
    if (text === null) return err(c, 413, "payload_too_large");
    let raw: unknown;
    try { raw = JSON.parse(text); } catch { return err(c, 400, "invalid_json"); }
    const san = sanitizeRequest(raw, cfg);
    if (!san.ok) return err(c, 400, san.error, { detail: san.detail });

    /* 3. Kontingente. Der Monat wird zuerst nur gelesen: eine abgewiesene Anfrage soll keinen Tages- oder Globalzähler verbrauchen. */
    const monthDenied = async () => { await denied(c, p, "scope=month"); return err(c, 429, "quota_exceeded", { scope: "month", retryAfter: secondsToNextPeriod() }); };
    if (points(await readUsage(env, p.userId)) >= cfg.monthlyPoints) return monthDenied();
    const day = await hit(env, await rlKey(env, "coach", p.userId), cfg.dailyRequests, DAY);
    if (!day.ok) { await denied(c, p, "scope=day"); return err(c, 429, "quota_exceeded", { scope: "day", retryAfter: day.retryAfter }); }
    const glob = await hit(env, await globalKey(env), cfg.globalDailyRequests, DAY);
    if (!glob.ok) { await denied(c, p, "scope=global"); return err(c, 429, "quota_exceeded", { scope: "global", retryAfter: glob.retryAfter }); }
    /* Monat atomar reservieren (Schätzung: Input ≈ Zeichen/4, Output = max_tokens), damit gleichzeitige Anfragen die Reservierungen
       der anderen sehen und das Monatskontingent nicht parallel überlaufen. Danach wird die Reservierung durch den echten Verbrauch
       ersetzt (Stream-Ende) oder zurückgenommen (Fehler vor dem Stream). */
    const est: Usage = { input_tokens: estimateInput(san.body), output_tokens: san.body.max_tokens, cache_read: 0, cache_write: 0 };
    const rsv = await reserveUsage(env, p.userId, est);
    const release = () => releaseUsage(env, p.userId, rsv.period, est).catch(() => { console.warn("coach_release_failed"); });
    if (rsv.before >= cfg.monthlyPoints) { await release(); return monthDenied(); }

    /* 4. Anfrage an Anthropic: feste Header, keine Header der App; Pseudonym statt Konto-ID */
    const upstreamBody = JSON.stringify({ ...san.body, metadata: { user_id: await userPseudonym(env, p.userId) } });
    const up = new AbortController();
    const clientSignal = c.req.raw.signal;
    if (clientSignal) { if (clientSignal.aborted) up.abort(); else clientSignal.addEventListener("abort", () => up.abort(), { once: true }); }
    /* Zeitlimit gilt nur bis zum Eintreffen der Antwort-Header; ein laufender Stream wird nicht abgewürgt */
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; up.abort(); }, cfg.timeoutMs);
    let res: Response;
    try {
      res = await fetch(UPSTREAM, {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": env.ANTHROPIC_API_KEY as string, "anthropic-version": ANTHROPIC_VERSION },
        body: upstreamBody,
        signal: up.signal,
      });
    } catch {
      clearTimeout(timer);
      await release();
      if (timedOut) return err(c, 504, "upstream_timeout");
      console.warn("coach_unreachable");
      return err(c, 502, "upstream_unreachable");
    }
    clearTimeout(timer);

    if (!res.ok || !res.body) {
      await release();
      return res.ok ? err(c, 502, "upstream_error") : upstreamError(c, res, env);
    }

    /* 5. Stream unverändert durchreichen, Verbrauch nach dem Ende buchen. Ohne Endstand (message_delta fehlt: Abbruch durch die App
       oder durch Anthropic) ist der Output unbekannt, Anthropic berechnet ihn aber bis zum Abbruch: dann bleibt die Output-Reservierung
       (max_tokens) stehen, sonst ließe sich das Monatskontingent durch Abbrechen kurz vor dem Ende umgehen. Ohne message_start ebenso der Input. */
    const done = (r: TapResult) => {
      const u: Usage = {
        input_tokens: r.started ? r.usage.input_tokens : Math.max(r.usage.input_tokens, est.input_tokens),
        output_tokens: r.final ? r.usage.output_tokens : Math.max(r.usage.output_tokens, est.output_tokens),
        cache_read: r.usage.cache_read, cache_write: r.usage.cache_write,
      };
      const work = (async () => {
        await settleUsage(env, p.userId, rsv.period, est, u);
        await audit(env, "coach", { userId: p.userId, client: p.clientName, detail: `in=${u.input_tokens} out=${u.output_tokens} cr=${u.cache_read} cw=${u.cache_write}` + (r.final ? "" : " abbruch") });
      })().catch(() => { console.warn("coach_booking_failed"); });
      try { c.executionCtx.waitUntil(work); } catch { /* ohne Ausführungskontext läuft die Buchung ohne Absicherung weiter */ }
    };
    const body = tapUsage(res.body, done, () => up.abort());
    return new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
  });
}

/** Grobe Input-Schätzung für die Reservierung: Text etwa Zeichen/4; Bilddaten (base64) zählen nicht nach Länge, sondern pauschal
   1600 Token je Bild (Obergrenze bei längster Kante 1568 px); PDF-Daten vorsichtig nach Länge. */
function estimateInput(body: SanitizedBody): number {
  let images = 0;
  const strip = (k: string, v: unknown) => {
    if (k === "data" && typeof v === "string") return "";
    if (v && typeof v === "object" && (v as { type?: unknown }).type === "image") images++;
    return v;
  };
  const pdf = JSON.stringify(body.messages).match(/"media_type":"application\/pdf","data":"[^"]*"/g)?.join("").length ?? 0;
  return Math.ceil(JSON.stringify(body, strip).length / 4) + images * 1600 + Math.ceil(pdf / 4);
}

/** Bildet eine Fehlerantwort von Anthropic auf die eigenen Codes ab (nie Upstream-Text außer bei 400, dann bereinigt) */
async function upstreamError(c: Context, res: Response, env: Env): Promise<Response> {
  const st = res.status;
  if (st === 400) {
    let msg = "";
    try { const j = (await res.json()) as { error?: { message?: unknown } }; if (typeof j?.error?.message === "string") msg = j.error.message; } catch { /* ohne Text */ }
    return err(c, 400, "upstream_rejected", { detail: scrub(msg, env) || undefined });
  }
  await res.body?.cancel().catch(() => {});
  if (st === 401 || st === 403 || st === 404) {
    console.warn("coach_upstream", st);
    return err(c, 502, "upstream_config", { detail: "Status " + st });
  }
  if (st === 413) return err(c, 413, "payload_too_large");
  if (st === 429 || st === 503 || st === 529) {
    const ra = Number(res.headers.get("retry-after"));
    return err(c, st, "upstream_busy", { retryAfter: Number.isFinite(ra) && ra > 0 ? Math.min(Math.ceil(ra), 3600) : 30 });
  }
  console.warn("coach_upstream", st);
  return err(c, 502, "upstream_error");
}

