/* Coach-Guthaben: Konfiguration aus den Umgebungsvariablen (mit Defaults) und Zugriffsprüfung. */
import { coachAllowlist, type AuthProps, type Env } from "../env";

export type CoachMode = "off" | "allowlist" | "all";

export interface CoachConfig {
  mode: CoachMode;
  model: string;
  maxTokens: number;
  dailyRequests: number;
  globalDailyRequests: number;
  monthlyPoints: number;
  maxBodyBytes: number;
  maxImages: number;
  pdf: boolean;
  maxMessages: number;
  timeoutMs: number;
}

/** Ganzzahl aus einer Variable; ungültig oder nicht positiv → Default (min = kleinster erlaubter Wert) */
function num(v: string | undefined, def: number, min = 1): number {
  const n = Number((v ?? "").trim());
  return Number.isFinite(n) && Number.isInteger(n) && n >= min ? n : def;
}

export function coachConfig(env: Env): CoachConfig {
  const m = (env.COACH_MODE || "off").trim().toLowerCase();
  return {
    /* unbekannter Wert = aus (sicherer Standard) */
    mode: m === "all" || m === "allowlist" ? m : "off",
    model: (env.COACH_MODEL || "").trim() || "claude-sonnet-5-5",
    maxTokens: num(env.COACH_MAX_TOKENS, 12000),
    dailyRequests: num(env.COACH_DAILY_REQUESTS, 80),
    globalDailyRequests: num(env.COACH_GLOBAL_DAILY_REQUESTS, 1000),
    monthlyPoints: num(env.COACH_MONTHLY_POINTS, 3_000_000),
    maxBodyBytes: num(env.COACH_MAX_BODY_KB, 1536) * 1024,
    maxImages: num(env.COACH_MAX_IMAGES, 3, 0),
    pdf: (env.COACH_PDF || "0").trim() === "1",
    maxMessages: num(env.COACH_MAX_MESSAGES, 80),
    timeoutMs: num(env.COACH_TIMEOUT_MS, 120000, 100),
  };
}

export type CoachAccess = "ok" | "disabled" | "not_allowed";

/** Aus (oder ohne Schlüssel) → disabled; Allowlist ohne Treffer → not_allowed */
export function coachAccess(env: Env, props: Pick<AuthProps, "email">): CoachAccess {
  const cfg = coachConfig(env);
  if (cfg.mode === "off" || !env.ANTHROPIC_API_KEY) return "disabled";
  if (cfg.mode === "allowlist") {
    const mail = (props.email || "").trim().toLowerCase();
    if (!mail || !coachAllowlist(env).includes(mail)) return "not_allowed";
  }
  return "ok";
}
