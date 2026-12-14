/* Baseline Cloud: Worker-Eintritt. Routing:
   /.well-known/*, /oauth/*   OAuth-Authorization-Server (Discovery, Token, Registrierung)
   /mcp                        Remote-MCP-Server (Audience https://<host>/mcp)
   /api/*                      Sync-API der App (Audience https://<host>/api)
   alles übrige                öffentliche Seiten (Anmeldung, Einwilligung, Datenschutz, Kontolöschung) */
import { OAuthError } from "@cloudflare/workers-oauth-provider";
import type { Env } from "./env";
import { originOf } from "./env";
import { buildAuthServer, buildResourceServers, cronOrigin } from "./oauth";
import { publicApp } from "./public/app";
import { cleanup, inactiveUsers } from "./db";
import { deleteAccount } from "./account";

export { UserStore } from "./do/user-store";

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept, MCP-Protocol-Version, Mcp-Session-Id, Last-Event-ID",
  "Access-Control-Expose-Headers": "WWW-Authenticate, Retry-After, Mcp-Session-Id",
  "Access-Control-Max-Age": "86400",
};
function withCors(res: Response): Response {
  const h = new Headers(res.headers);
  for (const [k, v] of Object.entries(CORS)) if (!h.has(k)) h.set(k, v);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

const isApi = (p: string) => p === "/api" || p.startsWith("/api/");
const isMcp = (p: string) => p === "/mcp" || p.startsWith("/mcp/");

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    const origin = originOf(env, request);
    const apiLike = isApi(path) || isMcp(path) || path.startsWith("/.well-known/") || path.startsWith("/oauth/");

    if (apiLike && request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });

    try {
      if (apiLike) {
        const as = buildAuthServer(env, origin);
        const rs = buildResourceServers(env, origin, as);
        if (isMcp(path)) return withCors(await rs.mcp.fetch(request, env, ctx));
        if (isApi(path)) return withCors(await rs.api.fetch(request, env, ctx));
        if (path.startsWith("/.well-known/oauth-protected-resource")) {
          const rest = path.slice("/.well-known/oauth-protected-resource".length);
          if (rest === "" || rest === "/") {
            /* Clients ohne pfadbezogene Suche: PRM des MCP-Servers */
            const alias = new Request(origin + "/.well-known/oauth-protected-resource/mcp", request);
            return withCors(await rs.mcp.fetch(alias, env, ctx));
          }
          if (rest === "/mcp") return withCors(await rs.mcp.fetch(request, env, ctx));
          if (rest === "/api") return withCors(await rs.api.fetch(request, env, ctx));
          return withCors(new Response("Not found", { status: 404 }));
        }
        return withCors(await as.fetch(request, env, ctx));
      }
      return await publicApp.fetch(request, env, ctx);
    } catch (e) {
      if (e instanceof OAuthError) return withCors(new Response(JSON.stringify({ error: e.code, error_description: e.description }), { status: e.statusCode ?? 400, headers: { "Content-Type": "application/json" } }));
      console.error("unhandled", e instanceof Error ? e.name : "unbekannt");
      return new Response("Internal Server Error", { status: 500 });
    }
  },

  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil((async () => {
      await cleanup(env);
      /* abgelaufene OAuth-Daten in KV (fortsetzbar) */
      const as = buildAuthServer(env, cronOrigin(env));
      const cursor = (await env.OAUTH_KV.get("purge-cursor")) ?? undefined;
      const r = await as.purgeExpiredData(env, { batchSize: 100, cursor });
      if (r.cursor) await env.OAUTH_KV.put("purge-cursor", r.cursor); else await env.OAUTH_KV.delete("purge-cursor");
      /* inaktive Konten (18 Monate) löschen */
      const oauth = as.getOAuthApi(env);
      for (const u of await inactiveUsers(env)) await deleteAccount(env, oauth, u.id);
    })());
  },
} satisfies ExportedHandler<Env>;
