/* Remote-MCP-Server (Streamable HTTP) unter /mcp. Werkzeuge werden aus tools/defs.json registriert:
   Lese-Tools liefern die zwischengespeicherten Ausgaben der App-Werkzeuge, propose_*-Tools legen nur Vorschläge an. */
import { createMcpHandler, McpServer, requireScopes, type StandardSchemaWithJSON } from "@modelcontextprotocol/server";
import { insufficientScope, type OAuthResourceContext } from "@cloudflare/workers-oauth-provider";
import * as z from "zod";
import defsJson from "../tools/defs.json";
import { HINWEIS_ALT, HINWEIS_EINTRAG, HINWEIS_EINTRAG_DOPPELT, HINWEIS_KEIN_CACHE, HINWEIS_KOERPER, HINWEIS_VARIANTE, HINWEIS_VORSCHLAG, INSTRUCTIONS, REGELN, SUFFIX_ENTRY, SUFFIX_PROPOSE, SUFFIX_READ } from "../tools/texts";
import { CACHE_TOOLS, MEASUREMENT_ARTS } from "../tools/variants";
import { validateEntry, type EntrySchema } from "../tools/entries";
import { userStore, type ProposalStatus, type UserStoreApi } from "../do/user-store";
import { audit, hit, rlKey } from "../db";
import { LIMITS, SCOPE_PROPOSE, SCOPE_READ, VERSION, type AuthProps, type Env } from "../env";

export interface ToolDef {
  name: string;
  description: string;
  descriptionPrefix?: string;
  inputSchema: { type: "object"; properties: Record<string, JsonProp>; required?: string[] };
  mutates: boolean;
  appTool: string | null;
  variants: string[];
  /** Körperwerte: nur mit Freigabe im Cache (spiegelt TOOL_SPECS) */
  koerper?: boolean;
  /** propose_entry: Eintragsart -> App-Werkzeug (log_*) und dessen Eingabeschema */
  entries?: Record<string, { appTool: string; inputSchema: EntrySchema }>;
}
interface JsonProp { type?: string; description?: string; enum?: string[]; items?: JsonProp; properties?: Record<string, JsonProp> }
export const DEFS = defsJson as unknown as ToolDef[];

const PROPOSE_TO_APP: Record<string, string> = Object.fromEntries(DEFS.filter((d) => d.mutates && d.appTool).map((d) => [d.name, d.appTool as string]));
const APP_TO_PROPOSE: Record<string, string> = Object.fromEntries(Object.entries(PROPOSE_TO_APP).map(([a, b]) => [b, a]));
/* propose_entry: Eintragsart <-> App-Werkzeug (der Vorschlag trägt den Namen des log_*-Werkzeugs als tool) */
export const ENTRIES: Record<string, { appTool: string; inputSchema: EntrySchema }> = DEFS.find((d) => d.name === "propose_entry")?.entries ?? {};
const ART_OF_APP_TOOL: Record<string, string> = Object.fromEntries(Object.entries(ENTRIES).map(([art, e]) => [e.appTool, art]));
for (const appTool of Object.keys(ART_OF_APP_TOOL)) APP_TO_PROPOSE[appTool] = "propose_entry";

/* ---------- JSON-Schema (defs.json) -> zod zur Validierung; beworben wird exakt das Schema aus defs.json ---------- */
function zodFor(p: JsonProp): z.ZodType {
  let t: z.ZodType;
  switch (p.type) {
    case "integer": t = z.number().int(); break;
    case "number": t = z.number(); break;
    case "boolean": t = z.boolean(); break;
    case "string": t = p.enum ? z.enum(p.enum as [string, ...string[]]) : z.string(); break;
    case "array": t = z.array(p.items ? zodFor(p.items) : z.unknown()); break;
    case "object": t = z.record(z.string(), z.unknown()); break;
    default: t = z.unknown();
  }
  return t;
}
function toolSchema(def: ToolDef): StandardSchemaWithJSON {
  const shape: Record<string, z.ZodType> = {};
  const req = new Set(def.inputSchema.required ?? []);
  for (const [k, p] of Object.entries(def.inputSchema.properties)) shape[k] = req.has(k) ? zodFor(p) : zodFor(p).optional();
  const validator = z.object(shape);
  const json = def.inputSchema;
  const std = (validator as unknown as { "~standard": Record<string, unknown> })["~standard"];
  return { "~standard": { ...std, jsonSchema: { input: () => json, output: () => json } } } as unknown as StandardSchemaWithJSON;
}

type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };
const ok = (o: unknown): ToolResult => ({ content: [{ type: "text", text: JSON.stringify(o) }] });
const fail = (text: string): ToolResult => ({ content: [{ type: "text", text }], isError: true });

const iso = (ms: number) => new Date(ms).toISOString();

/** Aufruf zählen (Rate-Limit je Nutzer: 120 Aufrufe/15 min) und protokollieren (nur Werkzeugname) */
async function tick(env: Env, p: AuthProps, tool: string): Promise<ToolResult | null> {
  const rl = await hit(env, await rlKey(env, "tool", p.userId), 120, 900);
  if (!rl.ok) return fail(`Zu viele Anfragen. Bitte in ${rl.retryAfter} Sekunden erneut versuchen.`);
  await audit(env, "tool_call", { userId: p.userId, client: p.clientName, detail: tool });
  return null;
}

/** propose_entry: Eintrag prüfen und als Vorschlag mit dem Namen des log_*-Werkzeugs ablegen (nie direkt schreiben) */
async function proposeEntry(env: Env, p: AuthProps, store: UserStoreApi, args: Record<string, unknown>): Promise<ToolResult> {
  const art = typeof args.art === "string" ? args.art : "";
  const entry = Object.hasOwn(ENTRIES, art) ? ENTRIES[art] : undefined;
  if (!entry) return fail(`Unbekannte Eintragsart "${art}". Erlaubt: ${Object.keys(ENTRIES).join(", ")}.`);
  const v = validateEntry(art, args.input, entry.inputSchema);
  if (!v.ok) return fail(v.fehler);
  /* Wiederholter Aufruf (z. B. nach einem Timeout): derselbe Eintrag wartet schon, dann keinen zweiten anlegen */
  const text = JSON.stringify(v.input);
  for (const status of ["offen", "abgeholt"] as const) {
    const same = (await store.listProposals(status, true)).find((r) => r.tool === entry.appTool && JSON.stringify(r.input) === text);
    if (same) return ok({ status: "wartet_auf_bestaetigung", vorschlag_id: same.id, art, hinweis: HINWEIS_EINTRAG_DOPPELT });
  }
  const res = await store.addProposal({ tool: entry.appTool, input: v.input, source: p.clientName });
  if (!res.ok) {
    return fail(res.reason === "zu_gross" ? `Der Vorschlag ist zu groß (höchstens ${LIMITS.proposalInputBytes / 1024} KB).` : `Es gibt schon ${LIMITS.proposalsOpenMax} offene Vorschläge. Der Nutzer soll sie zuerst in der App übernehmen oder verwerfen.`);
  }
  await audit(env, "proposal_new", { userId: p.userId, client: p.clientName, detail: "propose_entry:" + art });
  return ok({ status: "wartet_auf_bestaetigung", vorschlag_id: res.id, art, hinweis: HINWEIS_EINTRAG });
}

function buildServer(env: Env, p: AuthProps): McpServer {
  const store = userStore(env, p.userId);
  const server = new McpServer({ name: "baseline", version: VERSION }, { instructions: INSTRUCTIONS });

  for (const def of DEFS) {
    const isRead = !def.mutates;
    const description = def.description + (isRead ? SUFFIX_READ : def.name === "propose_entry" ? SUFFIX_ENTRY : SUFFIX_PROPOSE);
    const base = {
      title: def.name,
      description,
      inputSchema: toolSchema(def),
      annotations: isRead
        ? { readOnlyHint: true, openWorldHint: false }
        : { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      scopeChallenge: isRead ? requireScopes(SCOPE_READ) : requireScopes(SCOPE_READ, SCOPE_PROPOSE),
    };

    server.registerTool(def.name, base, async (rawArgs: unknown) => {
      let args = (rawArgs ?? {}) as Record<string, unknown>;
      const limited = await tick(env, p, def.name);
      if (limited) return limited;

      if (def.name === "get_sync_status") {
        const c = await store.listCache();
        const stand = c.stand;
        const alter = stand ? Math.max(0, Math.round((Date.now() - Math.min(Date.parse(stand) || Date.now(), Date.now())) / 60000)) : null;
        return ok({
          stand, alter_minuten: alter, koerperdaten: c.koerperdaten, app: c.app,
          verfuegbar: c.items.map((i) => (i.variant === "-" ? i.tool : `${i.tool}:${i.variant}`)),
          hinweis: !stand ? HINWEIS_KEIN_CACHE : alter !== null && alter > LIMITS.staleHours * 60 ? HINWEIS_ALT : undefined,
          regeln: REGELN,
        });
      }

      if (def.name === "get_proposals") {
        const status = (typeof args.status === "string" ? args.status : "alle") as ProposalStatus | "alle";
        const rows = await store.listProposals(status, false);
        return ok({ anzahl: rows.length, vorschlaege: rows.map((r) => ({ id: r.id, werkzeug: APP_TO_PROPOSE[r.tool] ?? r.tool, ...(ART_OF_APP_TOOL[r.tool] ? { art: ART_OF_APP_TOOL[r.tool] } : {}), status: r.status, erstellt: iso(r.created), von: r.source })) });
      }

      if (CACHE_TOOLS.includes(def.name)) {
        const r = await store.getTool(def.name, args);
        if (!r.ok) {
          if (r.reason === "kein_cache") return ok({ fehler: "Noch keine Daten synchronisiert", hinweis: HINWEIS_KEIN_CACHE });
          if (r.reason === "koerper_nicht_freigegeben") return ok({ fehler: "Körperwerte nicht freigegeben", hinweis: HINWEIS_KOERPER });
          if (def.name === "get_measurements") return ok({ fehler: `Für diese Messart liegt noch nichts auf dem Server (App öffnen und synchronisieren). Verfügbar: ${MEASUREMENT_ARTS.join(", ")}.`, stand: r.stand });
          return ok({ fehler: "Diese Auswertung liegt nicht im Cache", hinweis: HINWEIS_VARIANTE, stand: r.stand });
        }
        let data = r.data;
        /* get_config nennt in seinem Schema-Text das App-Werkzeug set_config; hier heißt es propose_config */
        if (def.name === "get_config" && data && typeof data === "object" && typeof (data as Record<string, unknown>).schema === "string") {
          data = { ...(data as Record<string, unknown>), schema: ((data as Record<string, unknown>).schema as string).split("set_config(").join("propose_config(") };
        }
        /* get_experiments: der Cache hält die ungefilterte Liste; status filtert hier */
        if (def.name === "get_experiments" && typeof args.status === "string" && data && Array.isArray((data as Record<string, unknown>).experimente)) {
          const list = ((data as Record<string, unknown>).experimente as { status?: unknown }[]).filter((x) => x && x.status === args.status);
          data = { ...(data as Record<string, unknown>), anzahl: list.length, experimente: list, filter_status: args.status };
        }
        /* get_training_sessions: der Cache hält 14 Tage; days und seit (JJJJ-MM-TT) filtern hier */
        if (def.name === "get_training_sessions" && data && Array.isArray((data as Record<string, unknown>).sessions)) {
          const d0 = new Date(Date.now() - Math.max(1, Math.min(14, typeof args.days === "number" ? Math.round(args.days) : 14)) * 864e5).toISOString().slice(0, 10);
          const seit = typeof args.seit === "string" && /^\d{4}-\d{2}-\d{2}$/.test(args.seit) && args.seit > d0 ? args.seit : d0;
          const list = ((data as Record<string, unknown>).sessions as { date?: unknown }[]).filter((x) => x && typeof x.date === "string" && x.date >= seit);
          data = { ...(data as Record<string, unknown>), seit, anzahl: list.length, sessions: list };
        }
        const base: Record<string, unknown> = data && typeof data === "object" && !Array.isArray(data) ? { ...(data as Record<string, unknown>) } : { daten: data };
        base.stand = r.stand;
        if (r.roundedTo !== undefined) base.zeitraum_gerundet_auf = r.roundedTo;
        if (r.alterMinuten > LIMITS.staleHours * 60) base.hinweis_stand = HINWEIS_ALT;
        return ok(base);
      }

      if (def.name === "propose_entry") return proposeEntry(env, p, store, args);

      /* propose_* */
      const appTool = def.appTool as string;
      let input: Record<string, unknown> = { ...args };
      if (def.name === "propose_config") {
        const patch = { ...(args.patch as Record<string, unknown>) };
        delete patch.ai; /* KI-Einstellungen (Anbieter/Endpunkt) dürfen nie von außen vorgeschlagen werden */
        input = { patch };
      }
      if (def.name === "propose_training_plan") {
        const plan = args.plan as Record<string, unknown>;
        if (!Array.isArray(plan.blocks) || !plan.blocks.length) return fail("plan.blocks muss eine nicht leere Liste sein.");
      }
      if (def.name === "propose_import" && Array.isArray(args.rows) && args.rows.length > LIMITS.importRowsMax) {
        return fail(`Zu viele Zeilen (${args.rows.length}); höchstens ${LIMITS.importRowsMax} je Vorschlag.`);
      }
      const res = await store.addProposal({ tool: appTool, input, source: p.clientName });
      if (!res.ok) {
        return fail(res.reason === "zu_gross" ? `Der Vorschlag ist zu groß (höchstens ${LIMITS.proposalInputBytes / 1024} KB).` : `Es gibt schon ${LIMITS.proposalsOpenMax} offene Vorschläge. Der Nutzer soll sie zuerst in der App übernehmen oder verwerfen.`);
      }
      await audit(env, "proposal_new", { userId: p.userId, client: p.clientName, detail: def.name });
      return ok({ status: "wartet_auf_bestaetigung", vorschlag_id: res.id, hinweis: HINWEIS_VORSCHLAG });
    });
  }
  return server;
}

/** Eintritt für geschützte /mcp-Anfragen (Token ist vom OAuth-Provider bereits geprüft) */
export async function mcpFetch(request: Request, env: Env, ctx: OAuthResourceContext<AuthProps>): Promise<Response> {
  const p = ctx.props;
  const auth = ctx.auth;
  if (!p || p.kind !== "ai") return new Response(JSON.stringify({ error: "forbidden" }), { status: 403, headers: { "Content-Type": "application/json" } });
  if (!auth.scope.includes(SCOPE_READ)) return insufficientScope(auth, [SCOPE_READ, SCOPE_PROPOSE]);
  /* Werkzeug-Aufrufe sind klein (Vorschläge höchstens 64 KB); alles Größere wird nicht gelesen */
  if (Number(request.headers.get("Content-Length") || 0) > 1024 * 1024) return new Response(JSON.stringify({ error: "payload_too_large" }), { status: 413, headers: { "Content-Type": "application/json" } });
  const handler = createMcpHandler(() => buildServer(env, p), {
    legacy: "stateless",
    onerror: (e) => console.warn("mcp_error", e.name),
  });
  return handler.fetch(request, {
    authInfo: { token: "", clientId: auth.clientId ?? p.clientName, scopes: auth.scope, expiresAt: auth.expiresAt ?? Math.floor(Date.now() / 1000) + 300 },
  });
}
