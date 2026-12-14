/* Sync-API der Baseline-App (Scope baseline.sync, Audience https://<host>/api). */
import { Hono, type Context } from "hono";
import { insufficientScope, type OAuthResourceContext } from "@cloudflare/workers-oauth-provider";
import * as z from "zod";
import { LIMITS, SCOPE_SYNC, VERSION, originOf, type AuthProps, type Env } from "../env";
import { audit, auditFor, getUserById, hit, rlKey, touchSync } from "../db";
import { userStore, type ProposalStatus } from "../do/user-store";
import { CACHE_TOOLS, isAllowedVariant, isKoerperTool, itemLimit } from "../tools/variants";
import { deleteAccount, listConnections } from "../account";
import { oauthHelpers } from "../oauth";
import { listUsage } from "../coach/usage";
import { readLimited } from "../util/http";
import { registerCoachRoutes } from "./coach";

type Vars = { Variables: { props: AuthProps } };
export const apiApp = new Hono<{ Bindings: Env } & Vars>();

const NO_STORE = { "Cache-Control": "no-store" };
const json = (c: Context, body: unknown, status = 200, headers: Record<string, string> = {}) => c.json(body as never, status as never, { ...NO_STORE, ...headers });
const err = (c: Context, status: number, error: string, detail?: string, headers: Record<string, string> = {}) => json(c, detail ? { error, detail } : { error }, status, headers);

/* Zugriffsprüfung: Scope baseline.sync und App-Grant */
apiApp.use("*", async (c, next) => {
  const ctx = c.executionCtx as unknown as OAuthResourceContext<AuthProps>;
  const props = ctx?.props;
  if (!props || props.kind !== "app") return err(c, 403, "forbidden");
  if (!ctx.auth.scope.includes(SCOPE_SYNC)) return insufficientScope(ctx.auth, [SCOPE_SYNC]);
  c.set("props", props);
  /* allgemeines Limit je Nutzer */
  const rl = await hit(c.env, await rlKey(c.env, "api", props.userId), 600, 900);
  if (!rl.ok) return err(c, 429, "rate_limited", undefined, { "Retry-After": String(rl.retryAfter) });
  await next();
});

/* ---------- PUT /api/cache ---------- */
const ItemSchema = z.object({
  tool: z.string().max(40),
  variant: z.string().max(20),
  hash: z.string().regex(/^[A-Za-z0-9+/_=-]{8,128}$/),
  data: z.unknown(),
});
const CacheSchema = z.object({
  stand: z.string().max(40).refine((s) => !isNaN(Date.parse(s)), "stand muss ein ISO-Zeitpunkt sein"),
  app: z.object({ version: z.string().max(40).optional(), platform: z.string().max(40).optional() }).optional(),
  koerperdaten: z.boolean(),
  items: z.array(ItemSchema).max(LIMITS.cacheItems),
});

apiApp.put("/api/cache", async (c) => {
  const p = c.get("props");
  const rl = await hit(c.env, await rlKey(c.env, "sync", p.userId), 60, 900);
  if (!rl.ok) return err(c, 429, "rate_limited", undefined, { "Retry-After": String(rl.retryAfter) });
  const declared = Number(c.req.header("Content-Length") || 0);
  if (declared > LIMITS.cacheBodyBytes) return err(c, 413, "payload_too_large");
  const text = await readLimited(c.req.raw, LIMITS.cacheBodyBytes);
  if (text === null) return err(c, 413, "payload_too_large");
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return err(c, 400, "invalid_json"); }
  const parsed = CacheSchema.safeParse(raw);
  if (!parsed.success) return err(c, 400, "invalid_cache", parsed.error.issues[0]?.path.join(".") + ": " + parsed.error.issues[0]?.message);
  const body = parsed.data;

  const seen = new Set<string>();
  const items = [];
  let dropped = 0;
  for (const it of body.items) {
    if (!CACHE_TOOLS.includes(it.tool)) return err(c, 400, "invalid_cache", `Werkzeug nicht erlaubt: ${it.tool}`);
    if (!isAllowedVariant(it.tool, it.variant)) return err(c, 400, "invalid_cache", `Variante nicht erlaubt: ${it.tool}:${it.variant}`);
    if (it.data === undefined || it.data === null) return err(c, 400, "invalid_cache", `data fehlt: ${it.tool}:${it.variant}`);
    const key = it.tool + "|" + it.variant;
    if (seen.has(key)) return err(c, 400, "invalid_cache", `doppelt: ${it.tool}:${it.variant}`);
    seen.add(key);
    const maxB = itemLimit(it.tool, LIMITS.cacheItemBytes);
    if (JSON.stringify(it.data).length > maxB) return err(c, 400, "invalid_cache", `zu groß (> ${maxB / 1024} KB): ${it.tool}:${it.variant}`);
    /* Körperwerte nie speichern, solange der Nutzer sie nicht freigegeben hat */
    if (isKoerperTool(it.tool) && !body.koerperdaten) { dropped++; continue; }
    items.push({ tool: it.tool, variant: it.variant, hash: it.hash, data: it.data });
  }
  const res = await userStore(c.env, p.userId).putCache({ stand: body.stand, app: body.app, koerperdaten: body.koerperdaten, items });
  await touchSync(c.env, p.userId);
  await audit(c.env, "sync", { userId: p.userId, client: p.clientName, detail: String(items.length) });
  return json(c, { ok: true, stored: res.stored, removed: res.removed, dropped, stand: body.stand, proposals_open: res.proposalsOpen });
});

/* ---------- GET /api/state ---------- */
apiApp.get("/api/state", async (c) => {
  const p = c.get("props");
  const [user, cache, stats, grants] = await Promise.all([
    getUserById(c.env, p.userId), userStore(c.env, p.userId).listCache(), userStore(c.env, p.userId).stats(), listConnections(oauthHelpers(c.env, c.req.raw), p.userId),
  ]);
  if (!user) return err(c, 401, "invalid_token");
  return json(c, {
    user: { id: user.id, email: user.email, created: new Date(user.created * 1000).toISOString() },
    stand: cache.stand, koerperdaten: cache.koerperdaten, app: cache.app,
    synchronisiert: cache.synced ? new Date(cache.synced).toISOString() : null,
    items: cache.items.map((i) => ({ tool: i.tool, variant: i.variant, bytes: i.bytes, updated: new Date(i.updated).toISOString() })),
    proposals: { offen: stats.proposals.offen, abgeholt: stats.proposals.abgeholt, uebernommen: stats.proposals.uebernommen, verworfen: stats.proposals.verworfen },
    grants: grants.map((g) => ({ clientName: g.clientName, kind: g.kind, created: new Date(g.created * 1000).toISOString() })),
    server: { version: VERSION, origin: originOf(c.env, c.req.raw) },
  });
});

/* ---------- Vorschläge ---------- */
const STATUS = ["offen", "abgeholt", "uebernommen", "verworfen"] as const;
apiApp.get("/api/proposals", async (c) => {
  const p = c.get("props");
  const q = c.req.query("status") || "offen";
  if (q !== "alle" && !(STATUS as readonly string[]).includes(q)) return err(c, 400, "invalid_status");
  const rows = await userStore(c.env, p.userId).listProposals(q as ProposalStatus | "alle", true);
  return json(c, { proposals: rows.map((r) => ({ id: r.id, tool: r.tool, input: r.input, source: r.source, status: r.status, created: new Date(r.created).toISOString() })) });
});
apiApp.post("/api/proposals/:id/status", async (c) => {
  const p = c.get("props");
  let body: { status?: string; note?: string };
  try {
    const text = await readLimited(c.req.raw, 4096);
    if (text === null) return err(c, 413, "payload_too_large");
    body = JSON.parse(text);
  } catch { return err(c, 400, "invalid_json"); }
  if (!body || typeof body !== "object") return err(c, 400, "invalid_json");
  const st = body.status;
  if (st !== "abgeholt" && st !== "uebernommen" && st !== "verworfen") return err(c, 400, "invalid_status");
  const id = c.req.param("id");
  if (!/^[0-9a-z]{8}$/.test(id)) return err(c, 404, "not_found");
  const r = await userStore(c.env, p.userId).setProposalStatus(id, st, typeof body.note === "string" ? body.note : undefined);
  if (!r.ok) return err(c, r.reason === "nicht_gefunden" ? 404 : 409, r.reason === "nicht_gefunden" ? "not_found" : "conflict", r.reason);
  await audit(c.env, "proposal_status", { userId: p.userId, client: p.clientName, detail: st });
  return json(c, { ok: true });
});

/* ---------- Export (Auskunft/Portabilität) ---------- */
apiApp.get("/api/export", async (c) => {
  const p = c.get("props");
  const [user, data, log, coachUsage] = await Promise.all([getUserById(c.env, p.userId), userStore(c.env, p.userId).exportAll(), auditFor(c.env, p.userId), listUsage(c.env, p.userId)]);
  if (!user) return err(c, 401, "invalid_token");
  await audit(c.env, "export", { userId: p.userId, client: p.clientName });
  return json(c, {
    format: "baseline-cloud-export", version: 1, exportiert: new Date().toISOString(),
    user: { id: user.id, email: user.email, created: new Date(user.created * 1000).toISOString() },
    stand: data.stand, app: data.app, koerperdaten: data.koerperdaten, items: data.items,
    proposals: data.proposals.map((r) => ({ ...r, created: new Date(r.created).toISOString(), updated: new Date(r.updated).toISOString() })),
    coach_usage: coachUsage,
    audit: log.map((a) => ({ ts: new Date(a.ts * 1000).toISOString(), event: a.event, client: a.client })),
  }, 200, { "Content-Disposition": 'attachment; filename="baseline-cloud-export.json"' });
});

/* ---------- Konto löschen ---------- */
apiApp.delete("/api/account", async (c) => {
  const p = c.get("props");
  await deleteAccount(c.env, oauthHelpers(c.env, c.req.raw), p.userId);
  return json(c, { ok: true });
});

registerCoachRoutes(apiApp);

apiApp.all("*", (c) => err(c, 404, "not_found"));
