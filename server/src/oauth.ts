/* OAuth-Aufbau: ein Authorization Server (Tokens, Discovery, DCR, CIMD) und zwei geschützte Ressourcen im selben Worker.
   - https://<host>/mcp  (Scopes baseline.read, baseline.propose)  für Claude, ChatGPT und andere MCP-Clients
   - https://<host>/api  (Scope baseline.sync)                    nur für die Baseline-App
   Getrennte Audiences verhindern, dass ein KI-Token die Sync-API oder ein App-Token den MCP-Server nutzen kann.
   Die Instanzen werden je Anfrage gebaut (reine Konfigurationsobjekte; der Zustand liegt in KV). */
import { OAuthAuthorizationServer, OAuthResourceServer, type OAuthHelpers, type OAuthResourceContext } from "@cloudflare/workers-oauth-provider";
import type { AuthProps, Env } from "./env";
import { ALL_SCOPES, AI_SCOPES, SCOPE_SYNC, apiResource, mcpResource, originOf } from "./env";
import { registrationPolicy } from "./auth/clients";
import { mcpFetch } from "./mcp/server";
import { apiApp } from "./api/app";

const DAY = 86400;

export function buildAuthServer(env: Env, origin: string): OAuthAuthorizationServer<Env> {
  const ttl = Math.max(60, Number(env.ACCESS_TOKEN_TTL) || 28800);
  return new OAuthAuthorizationServer<Env>({
    issuer: origin,
    resources: [mcpResource(origin), apiResource(origin)],
    /* Clients ohne resource-Parameter sind ältere MCP-Clients */
    defaultResource: mcpResource(origin),
    authorizeEndpoint: "/authorize",
    tokenEndpoint: "/oauth/token",
    clientRegistrationEndpoint: "/oauth/register",
    scopesSupported: ALL_SCOPES,
    accessTokenTTL: ttl,
    refreshTokenTTL: 180 * DAY,
    clientRegistrationTTL: 365 * DAY,
    clientIdMetadataDocumentEnabled: true,
    allowPrivateUseRedirectUris: true,
    clientRegistrationCallback: registrationPolicy(env),
    onError: ({ code, status, internal }) => {
      /* nur Codes, nie Beschreibungen oder Anfrageinhalte */
      if (status >= 500) console.warn("oauth_error", code, status, internal?.category, internal?.reason);
    },
  });
}

/** Cron hat keine Anfrage: Der Aussteller wird nur für Aufräumarbeiten gebraucht, nicht für Tokens */
export const cronOrigin = (env: Env): string => (env.BASE_URL || "").replace(/\/+$/, "") || "https://baseline-cloud.invalid";

export function oauthHelpers(env: Env, request: Request): OAuthHelpers {
  return buildAuthServer(env, originOf(env, request)).getOAuthApi(env);
}

/** Geschützte Ressourcen: validateToken fragt den Authorization Server dieses Workers */
export function buildResourceServers(env: Env, origin: string, as: OAuthAuthorizationServer<Env>) {
  const validate = () => (resource: string, token: string) => as.validateToken<AuthProps>(resource, token, env);
  const mcp = new OAuthResourceServer<Env, AuthProps>({
    resourceMetadata: { resource: mcpResource(origin), authorization_servers: [origin], bearer_methods_supported: ["header"], resource_name: "Baseline" },
    requiredScopes: AI_SCOPES,
    validateToken: validate,
    handler: { fetch: (req, e, ctx) => mcpFetch(req, e, ctx as OAuthResourceContext<AuthProps>) },
  });
  const api = new OAuthResourceServer<Env, AuthProps>({
    resourceMetadata: { resource: apiResource(origin), authorization_servers: [origin], bearer_methods_supported: ["header"], resource_name: "Baseline App API" },
    requiredScopes: [SCOPE_SYNC],
    validateToken: validate,
    handler: { fetch: (req, e, ctx) => apiApp.fetch(req, e, ctx) },
  });
  return { mcp, api };
}
