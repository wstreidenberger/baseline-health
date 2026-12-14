/* Umgebung, Konstanten und gemeinsame Typen des Workers "baseline-cloud". */
import type { UserStore } from "./do/user-store";

/** Minimale Form der Versandschnittstelle von Cloudflare Email Service (Binding send_email, Beta) */
export interface EmailBinding {
  send(message: { to: string | string[]; from: string | { email: string; name?: string }; subject: string; text?: string; html?: string }): Promise<unknown>;
}

export interface Env {
  OAUTH_KV: KVNamespace;
  DB: D1Database;
  USER_STORE: DurableObjectNamespace<UserStore>;
  EMAIL?: EmailBinding;

  BASE_URL: string;
  GOOGLE_CLIENT_ID: string;
  EMAIL_MODE: string;
  EMAIL_FROM: string;
  EMAIL_ALLOWLIST: string;
  APP_SCHEME: string;
  ACCESS_TOKEN_TTL: string;
  DEV_MODE: string;

  /* Geheimnisse (wrangler secret put) */
  SESSION_SECRET: string;
  CODE_PEPPER: string;
  GOOGLE_CLIENT_SECRET?: string;
  RESEND_API_KEY?: string;
  /* Coach-Guthaben (Anthropic-API-Schlüssel des Betreibers, nur als Wrangler-Secret) */
  ANTHROPIC_API_KEY?: string;

  /* Coach-Guthaben: Einstellungen (alle optional, Defaults in coach/config.ts) */
  COACH_MODE?: string;
  COACH_ALLOWLIST?: string;
  COACH_MODEL?: string;
  COACH_MAX_TOKENS?: string;
  COACH_DAILY_REQUESTS?: string;
  COACH_GLOBAL_DAILY_REQUESTS?: string;
  COACH_MONTHLY_POINTS?: string;
  COACH_MAX_BODY_KB?: string;
  COACH_MAX_IMAGES?: string;
  COACH_PDF?: string;
  COACH_MAX_MESSAGES?: string;
  COACH_TIMEOUT_MS?: string;
}

/** Props, die beim Freigeben des Zugriffs im Grant liegen (vom OAuth-Provider verschlüsselt) und den Handlern als ctx.props dienen */
export interface AuthProps {
  userId: string;
  email: string;
  scopes: string[];
  clientName: string;
  kind: "app" | "ai";
}

export const SCOPE_READ = "baseline.read";
export const SCOPE_PROPOSE = "baseline.propose";
export const SCOPE_SYNC = "baseline.sync";
export const SCOPE_OFFLINE = "offline_access";
export const AI_SCOPES = [SCOPE_READ, SCOPE_PROPOSE];
export const APP_SCOPES = [SCOPE_SYNC, SCOPE_OFFLINE];
export const ALL_SCOPES = [SCOPE_READ, SCOPE_PROPOSE, SCOPE_SYNC, SCOPE_OFFLINE];

export const VERSION = "1.0.0";

/** Grenzen (Plan 2.2 und 4.7) */
export const LIMITS = {
  cacheBodyBytes: 512 * 1024,
  cacheItems: 40,
  cacheItemBytes: 24 * 1024,
  proposalInputBytes: 64 * 1024,
  proposalsOpenMax: 50,
  importRowsMax: 400,
  staleHours: 36,
  loginCodeTtlSec: 600,
  loginCodeAttempts: 5,
  pendingTtlSec: 1800,
  sessionTtlSec: 1200,
  auditRetentionDays: 90,
  inactiveAccountDays: 548, /* 18 Monate */
} as const;

/** Kanonische Adressen der beiden geschützten Ressourcen (Token-Audience) */
export function originOf(env: Env, request: Request): string {
  const base = (env.BASE_URL || "").trim().replace(/\/+$/, "");
  return base || new URL(request.url).origin;
}
export const mcpResource = (origin: string) => origin + "/mcp";
export const apiResource = (origin: string) => origin + "/api";

export const isDev = (env: Env): boolean => env.DEV_MODE === "1";
export function isLoopbackHost(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]" || hostname === "::1";
}
/** Entwicklungsfunktionen (Code-Anzeige, Dev-Redirects) nur mit DEV_MODE=1 UND Loopback-Host */
export function devAllowed(env: Env, request: Request): boolean {
  return isDev(env) && isLoopbackHost(new URL(request.url).hostname);
}

export function emailAllowlist(env: Env): string[] {
  return (env.EMAIL_ALLOWLIST || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
}

/** Kommagetrennte Adressen, die das Coach-Guthaben nutzen dürfen (nur bei COACH_MODE=allowlist) */
export function coachAllowlist(env: Env): string[] {
  return (env.COACH_ALLOWLIST || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
}
