/* Öffentliche Seiten: Start, Verbinden, Datenschutz, Anmeldung (E-Mail-Code, Google), Einwilligung, Kontolöschung, Dev-Hilfen. */
import { Hono, type Context } from "hono";
import { AuthorizationError, CimdFetchError, authorizationErrorRedirect, type AuthRequest, type OAuthHelpers } from "@cloudflare/workers-oauth-provider";
import { AI_SCOPES, APP_SCOPES, SCOPE_OFFLINE, SCOPE_READ, SCOPE_SYNC, VERSION, apiResource, devAllowed, mcpResource, originOf, type AuthProps, type Env } from "../env";
import {
  audit, bumpAttempts, activeCode, clientIp, createPending, createUser, deletePending, getPending, getUserByEmail, getUserByGoogleSub, getUserById, hit, insertCode, linkGoogle,
  markEmailVerified, rlKey, setPendingEmail, setPendingGoogle, setPendingUser, takePendingByGoogleState, touchLogin, useCode, codeHash, type PendingRow, type UserRow,
} from "../db";
import { clearSessionCookie, makeSessionCookie, readSession } from "../auth/session";
import { allowedScopes, clientKindFor, displayName } from "../auth/clients";
import { devLastCode, emailAllowed, emailEnabled, emailRestricted, maskEmail, normalizeEmail, sendCode } from "../auth/email";
import { GoogleError, googleAuthUrl, googleEnabled, googleExchange } from "../auth/google";
import { randomBase62, randomDigits, safeEqual } from "../util/crypto";
import { deleteAccount } from "../account";
import { oauthHelpers } from "../oauth";
import { codePage, connectPage, consentPage, deleteConfirmPage, deleteDonePage, errorPage, homePage, loginPage } from "./pages";
import { PRIVACY_DE, PRIVACY_EN } from "../generated/privacy";

type C = Context<{ Bindings: Env }>;
export const publicApp = new Hono<{ Bindings: Env }>();

const HEADERS_HTML = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
};
const html = (body: string, status = 200, extra: Record<string, string | string[]> = {}): Response => {
  const h = new Headers(HEADERS_HTML);
  for (const [k, v] of Object.entries(extra)) for (const x of Array.isArray(v) ? v : [v]) h.append(k, x);
  return new Response(body, { status, headers: h });
};
/** Ziel der Weiterleitung nach dem Absenden der Einwilligung als CSP-Quelle: Chrome prüft form-action auch für die
    Weiterleitung nach dem POST. Mit nur 'self' blockiert der Browser den Sprung zurück zu Claude/ChatGPT, obwohl der Server die
    Freigabe schon erteilt hat; ein zweiter Klick endet dann in "Sitzung abgelaufen". */
export function formActionSource(redirectUri: string): string {
  try {
    const u = new URL(redirectUri);
    if (u.protocol === "https:" || u.protocol === "http:") return u.origin;
    return /^[a-z][a-z0-9+.-]*:$/i.test(u.protocol) ? u.protocol : "";
  } catch { return ""; }
}
const htmlWithFormTarget = (body: string, redirectUri: string, status = 200): Response => {
  const h = new Headers(HEADERS_HTML);
  const src = formActionSource(redirectUri);
  h.set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'" + (src ? " " + src : "") + "; frame-ancestors 'none'; base-uri 'none'");
  return new Response(body, { status, headers: h });
};
/** Weiterleitungsziel einer laufenden Anmeldung (für form-action auf Seiten, deren POST am Ende zum Client zurückleitet) */
const redirectOf = (p: { request?: string | null }): string => { try { return String((JSON.parse(p.request || "{}") as { redirectUri?: string }).redirectUri || ""); } catch { return ""; } };
const redirect = (location: string, extraCookie?: string): Response => {
  const h = new Headers({ Location: location, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
  if (extraCookie) h.append("Set-Cookie", extraCookie);
  return new Response(null, { status: 303, headers: h });
};

/* Formulare sind klein; größere Anfragen werden abgewiesen, bevor sie gelesen werden */
publicApp.use("*", async (c, next) => {
  if (c.req.method === "POST" && Number(c.req.header("Content-Length") || 0) > 16 * 1024) return html(errorPage("Anfrage zu groß", "Die Anfrage ist zu groß."), 413);
  await next();
});

/* ---------- einfache Seiten ---------- */
publicApp.get("/", (c) => html(homePage(originOf(c.env, c.req.raw))));
publicApp.get("/connect", (c) => html(connectPage(originOf(c.env, c.req.raw))));
publicApp.get("/healthz", (c) => c.json({ ok: true, version: VERSION }, 200, { "Cache-Control": "no-store" }));
publicApp.get("/privacy", (c) => {
  const en = c.req.query("lang") === "en";
  const host = new URL(originOf(c.env, c.req.raw)).host;
  const body = (en ? PRIVACY_EN : PRIVACY_DE).split("{{CLOUD_HOST}}").join(host).split("{{EMAIL_PROVIDER}}").join(emailProviderName(c.env));
  /* Datenschutzerklärung enthält eigenes Markup mit Inline-Stilen */
  return new Response(body, { headers: { ...HEADERS_HTML, "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:; frame-ancestors 'none'" } });
});
function emailProviderName(env: Env): string {
  const m = (env.EMAIL_MODE || "").toLowerCase();
  return m === "cloudflare" ? "Cloudflare Email Service (Cloudflare, Inc.)" : m === "resend" ? "Resend (Resend, Inc., USA)" : "kein E-Mail-Dienst";
}

/* ---------- Dev-Hilfe ---------- */
publicApp.get("/dev/last-code", async (c) => {
  if (!devAllowed(c.env, c.req.raw)) return c.notFound();
  const email = (c.req.query("email") || "").toLowerCase();
  const code = email ? await devLastCode(c.env, email) : null;
  return code ? c.json({ code }) : c.json({ error: "kein Code" }, 404);
});

/* ---------- Autorisierung ---------- */
interface View { client: string; redirectHost: string; domain?: string; loopback: boolean; kind: "app" | "ai" | "delete"; req: AuthRequest | null }

async function describe(oauth: OAuthHelpers, p: PendingRow): Promise<View> {
  if (p.client_kind === "delete") return { client: "", redirectHost: "", loopback: false, kind: "delete", req: null };
  const req = JSON.parse(p.request) as AuthRequest;
  const info = await oauth.lookupClient(req.clientId);
  const d = await oauth.describeConsent(req);
  return { client: displayName(info, req.redirectUri, p.client_kind), redirectHost: d.redirectHost, domain: d.clientDomain, loopback: d.redirectIsLoopback, kind: p.client_kind, req };
}

function loginHtml(c: C, rid: string, v: View, error?: string, status = 200): Response {
  const del = v.kind === "delete";
  return html(loginPage({
    rid, heading: del ? "Anmelden, um das Konto zu löschen" : "Bei Baseline anmelden",
    clientName: del ? undefined : v.client, redirectHost: v.redirectHost, clientDomain: v.domain, loopback: v.loopback,
    emailEnabled: emailEnabled(c.env, c.req.raw), emailRestricted: emailRestricted(c.env), googleEnabled: googleEnabled(c.env), error, deleteMode: del,
  }), status);
}

/** Fehler beim Auswerten der Autorisierungsanfrage: sicher umleiten oder lokal anzeigen */
function authError(e: unknown): Response {
  if (e instanceof AuthorizationError) {
    if (e.redirectTo) return new Response(null, { status: 302, headers: { Location: e.redirectTo, "Cache-Control": "no-store" } });
    return html(errorPage("Anfrage ungültig", e.description || "Die Anmeldeanfrage ist ungültig."), 400);
  }
  if (e instanceof CimdFetchError) return html(errorPage("Anwendung nicht überprüfbar", "Die Beschreibung der anfragenden Anwendung konnte nicht abgerufen werden. Bitte später erneut versuchen."), 502);
  throw e;
}

publicApp.get("/authorize", async (c) => {
  const url = new URL(c.req.url);
  const rid = url.searchParams.get("rid");
  if (rid && !url.searchParams.has("client_id")) return resume(c, rid);
  return start(c);
});

async function start(c: C): Promise<Response> {
  const env = c.env;
  const origin = originOf(env, c.req.raw);
  const oauth = oauthHelpers(env, c.req.raw);
  let req: AuthRequest;
  try { req = await oauth.parseAuthRequest(c.req.raw); } catch (e) { return authError(e); }
  const kind = clientKindFor(req.redirectUri, env);
  /* App und KI-Clients sind getrennt: eigene Ressource, eigene Scopes */
  const wantResource = kind === "app" ? apiResource(origin) : mcpResource(origin);
  /* Die App darf resource weglassen; sie bekommt dann ihre eigene Ressource (/api). Die Standard-Ressource des Servers (/mcp) gilt nur für KI-Clients. */
  if (kind === "app" && !new URL(c.req.url).searchParams.has("resource")) req = { ...req, resource: wantResource };
  if (req.resource !== wantResource) {
    return new Response(null, { status: 302, headers: { Location: authorizationErrorRedirect(req, "invalid_target", kind === "app" ? `Die App muss resource=${wantResource} anfordern` : `KI-Clients müssen resource=${wantResource} anfordern`) } });
  }
  const allowed = allowedScopes(kind);
  let scope = (req.scope || []).filter((s) => allowed.includes(s));
  if (!scope.length) scope = kind === "app" ? APP_SCOPES.slice() : AI_SCOPES.slice();
  if (kind === "app" && !scope.includes(SCOPE_SYNC)) scope.push(SCOPE_SYNC);
  if (kind === "ai" && !scope.includes(SCOPE_READ)) scope.push(SCOPE_READ);
  if ((req.scope || []).includes(SCOPE_SYNC) && kind === "ai") {
    return new Response(null, { status: 302, headers: { Location: authorizationErrorRedirect(req, "invalid_scope", "Dieser Client darf baseline.sync nicht anfordern") } });
  }
  req = { ...req, scope };
  const rid = await createPending(env, { request: req, kind });
  const view = await describe(oauth, { id: rid, request: JSON.stringify(req), client_kind: kind } as PendingRow);
  return loginHtml(c, rid, view);
}

async function resume(c: C, rid: string): Promise<Response> {
  const env = c.env;
  const p = await getPending(env, rid);
  if (!p) return html(errorPage("Anmeldung abgelaufen", "Diese Anmeldung ist abgelaufen oder ungültig.", "Bitte die Verbindung in der App, in Claude oder in ChatGPT neu starten."), 410);
  const oauth = oauthHelpers(env, c.req.raw);
  let view: View;
  try { view = await describe(oauth, p); } catch (e) { return authError(e); }
  const sess = await readSession(env, c.req.raw, rid);
  if (!sess || sess.uid !== p.user_id) return loginHtml(c, rid, view);
  const user = await getUserById(env, sess.uid);
  if (!user) return loginHtml(c, rid, view, "Das Konto existiert nicht mehr. Bitte erneut anmelden.");

  if (view.kind === "delete") return html(deleteConfirmPage({ rid, email: user.email ?? "Google-Konto" }));
  if (view.kind === "app") return complete(c, p, view, user, view.req!.scope);
  return htmlWithFormTarget(consentPage({ rid, clientName: view.client, clientDomain: view.domain, redirectHost: view.redirectHost, loopback: view.loopback, email: user.email ?? "", requested: view.req!.scope }), view.req!.redirectUri);
}

async function complete(c: C, p: PendingRow, view: View, user: UserRow, granted: string[]): Promise<Response> {
  const env = c.env;
  const oauth = oauthHelpers(env, c.req.raw);
  const req = view.req!;
  const kind = view.kind as "app" | "ai";
  const props: AuthProps = { userId: user.id, email: user.email ?? "", scopes: granted, clientName: view.client, kind };
  const { redirectTo } = await oauth.completeAuthorization({ request: req, userId: user.id, metadata: { clientName: view.client, kind }, scope: granted, props });
  await deletePending(env, p.id);
  await audit(env, "grant", { userId: user.id, client: view.client, detail: kind });
  return new Response(null, { status: 302, headers: { Location: redirectTo, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "Set-Cookie": clearSessionCookie(c.req.raw, p.id) } });
}

publicApp.post("/authorize/decision", async (c) => {
  const env = c.env;
  const form = await c.req.formData();
  const rid = String(form.get("rid") || "");
  const p = await getPending(env, rid);
  const sess = p ? await readSession(env, c.req.raw, rid) : null;
  if (!p || !sess || sess.uid !== p.user_id || p.client_kind !== "ai") {
    return html(errorPage("Sitzung abgelaufen", "Die Anmeldung ist abgelaufen oder gehört zu einem anderen Browser.", "Bitte die Verbindung neu starten."), 400);
  }
  const req = JSON.parse(p.request) as AuthRequest;
  if (form.get("decision") !== "approve") {
    await deletePending(env, rid);
    return new Response(null, { status: 302, headers: { Location: authorizationErrorRedirect(req, "access_denied", "Der Nutzer hat den Zugriff abgelehnt"), "Cache-Control": "no-store", "Set-Cookie": clearSessionCookie(c.req.raw, rid) } });
  }
  const user = await getUserById(env, sess.uid);
  if (!user) return html(errorPage("Konto nicht gefunden", "Das Konto existiert nicht mehr."), 400);
  const allowed = allowedScopes("ai");
  const ticked = form.getAll("scope").map(String).filter((s) => allowed.includes(s) && (req.scope || []).includes(s));
  const granted = Array.from(new Set([SCOPE_READ, ...ticked, ...((req.scope || []).includes(SCOPE_OFFLINE) ? [SCOPE_OFFLINE] : [])]));
  let view: View;
  try { view = await describe(oauthHelpers(env, c.req.raw), p); } catch (e) { return authError(e); }
  return complete(c, p, view, user, granted);
});

/* ---------- E-Mail-Code ---------- */
publicApp.post("/login/email/start", async (c) => {
  const env = c.env;
  const form = await c.req.formData();
  const rid = String(form.get("rid") || "");
  const p = await getPending(env, rid);
  if (!p) return html(errorPage("Anmeldung abgelaufen", "Diese Anmeldung ist abgelaufen. Bitte neu starten."), 410);
  const view = await describe(oauthHelpers(env, c.req.raw), p).catch(() => null);
  if (!view) return html(errorPage("Anfrage ungültig", "Die Anmeldeanfrage ist nicht mehr gültig."), 400);
  if (!emailEnabled(env, c.req.raw)) return loginHtml(c, rid, view, "Die Anmeldung per E-Mail-Code ist auf diesem Server nicht eingerichtet.", 400);
  const email = normalizeEmail(String(form.get("email") || ""));
  if (!email) return loginHtml(c, rid, view, "Bitte eine gültige E-Mail-Adresse eingeben.", 400);

  const r1 = await hit(env, await rlKey(env, "mail", email), 3, 900);
  const r2 = await hit(env, await rlKey(env, "mailip", clientIp(c.req.raw)), 10, 3600);
  if (!r1.ok || !r2.ok) {
    const wait = Math.max(r1.ok ? 0 : r1.retryAfter, r2.ok ? 0 : r2.retryAfter);
    return html(errorPage("Zu viele Anfragen", "Es wurden zu viele Codes angefordert. Bitte später erneut versuchen."), 429, { "Retry-After": String(wait) });
  }
  await setPendingEmail(env, rid, email);
  /* Antwort ist immer gleich: keine Aussage, ob die Adresse existiert oder freigeschaltet ist */
  if (emailAllowed(env, email)) {
    const code = randomDigits(6);
    await insertCode(env, { rid, email, code });
    try { await sendCode(env, c.req.raw, email, code); }
    catch (e) {
      console.warn("mail_send_failed", e instanceof Error ? e.message.slice(0, 60) : "unbekannt");
      return loginHtml(c, rid, view, "Der Versand des Codes ist fehlgeschlagen. Bitte später erneut versuchen.", 502);
    }
  }
  return redirect("/login/email?rid=" + encodeURIComponent(rid));
});

publicApp.get("/login/email", async (c) => {
  const env = c.env;
  const rid = c.req.query("rid") || "";
  const p = await getPending(env, rid);
  if (!p || !p.email) return html(errorPage("Anmeldung abgelaufen", "Diese Anmeldung ist abgelaufen. Bitte neu starten."), 410);
  const dev = devAllowed(env, c.req.raw) ? await devLastCode(env, p.email) : null;
  /* Nach dem Code-POST leitet die Kette (verify -> /authorize -> complete) bei App-Clients direkt zum Client: Ziel in form-action */
  return htmlWithFormTarget(codePage({ rid, maskedEmail: maskEmail(p.email), devCode: dev ?? undefined }), redirectOf(p));
});

publicApp.post("/login/email/verify", async (c) => {
  const env = c.env;
  const form = await c.req.formData();
  const rid = String(form.get("rid") || "");
  const p = await getPending(env, rid);
  if (!p || !p.email) return html(errorPage("Anmeldung abgelaufen", "Diese Anmeldung ist abgelaufen. Bitte neu starten."), 410);
  const again = (msg: string, status = 400) => htmlWithFormTarget(codePage({ rid, maskedEmail: maskEmail(p.email!), error: msg }), redirectOf(p), status);
  const ipl = await hit(env, await rlKey(env, "verifyip", clientIp(c.req.raw)), 30, 3600);
  if (!ipl.ok) return html(errorPage("Zu viele Versuche", "Bitte später erneut versuchen."), 429, { "Retry-After": String(ipl.retryAfter) });
  const code = String(form.get("code") || "").replace(/\s+/g, "");
  if (!/^\d{6}$/.test(code)) return again("Bitte den 6-stelligen Code eingeben.");
  const row = await activeCode(env, rid);
  if (!row) return again("Der Code ist abgelaufen oder ungültig. Bitte einen neuen Code anfordern.");
  if (row.attempts >= 5) return again("Zu viele falsche Eingaben. Bitte einen neuen Code anfordern.", 429);
  if (!safeEqual(row.code_hash, await codeHash(env, rid, code))) {
    await bumpAttempts(env, row.id);
    await audit(env, "login_failed", { detail: "code" });
    return again("Der Code ist nicht richtig.");
  }
  await useCode(env, row.id);
  let user = await getUserByEmail(env, row.email);
  if (!user) user = await createUser(env, { email: row.email, emailVerified: true });
  else if (!user.email_verified) await markEmailVerified(env, user.id);
  await touchLogin(env, user.id);
  await setPendingUser(env, rid, user.id);
  await audit(env, "login_email", { userId: user.id });
  return redirect("/authorize?rid=" + encodeURIComponent(rid), await makeSessionCookie(env, c.req.raw, rid, user.id));
});

/* ---------- Google ---------- */
publicApp.get("/login/google/start", async (c) => {
  const env = c.env;
  const rid = c.req.query("rid") || "";
  const p = await getPending(env, rid);
  if (!p) return html(errorPage("Anmeldung abgelaufen", "Diese Anmeldung ist abgelaufen. Bitte neu starten."), 410);
  if (!googleEnabled(env)) return html(errorPage("Google-Anmeldung nicht eingerichtet", "Auf diesem Server ist die Anmeldung mit Google nicht aktiviert."), 400);
  const state = randomBase62(32), verifier = randomBase62(64), nonce = randomBase62(32);
  await setPendingGoogle(env, rid, { state, verifier, nonce });
  return new Response(null, { status: 302, headers: { Location: await googleAuthUrl(env, originOf(env, c.req.raw), { state, verifier, nonce }), "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
});

publicApp.get("/login/google/callback", async (c) => {
  const env = c.env;
  const state = c.req.query("state") || "";
  const p = state ? await takePendingByGoogleState(env, state) : null;
  if (!p) return html(errorPage("Anmeldung abgelaufen", "Die Google-Anmeldung ist abgelaufen oder ungültig. Bitte neu starten."), 400);
  return finishGoogle(c, p);
});

async function finishGoogle(c: C, p: PendingRow): Promise<Response> {
  const env = c.env;
  const rid = p.id;
  const back = async (msg: string) => {
    const view = await describe(oauthHelpers(env, c.req.raw), p).catch(() => null);
    return view ? loginHtml(c, rid, view, msg, 400) : html(errorPage("Anmeldung fehlgeschlagen", msg), 400);
  };
  if (c.req.query("error")) return back("Die Anmeldung mit Google wurde abgebrochen.");
  const code = c.req.query("code");
  if (!code || !p.google_verifier || !p.google_nonce) return back("Die Google-Anmeldung ist ungültig. Bitte erneut versuchen.");
  let id;
  try { id = await googleExchange(env, originOf(env, c.req.raw), { code, verifier: p.google_verifier, nonce: p.google_nonce }); }
  catch (e) {
    console.warn("google_login_failed", e instanceof GoogleError ? e.message.slice(0, 40) : "unbekannt");
    await audit(env, "login_failed", { detail: "google" });
    return back(e instanceof GoogleError && e.message === "email_nicht_verifiziert" ? "Die Google-Adresse ist nicht verifiziert." : "Die Anmeldung mit Google ist fehlgeschlagen.");
  }
  let user = await getUserByGoogleSub(env, id.sub);
  if (!user) {
    const byMail = await getUserByEmail(env, id.email);
    if (byMail) {
      if (byMail.google_sub && byMail.google_sub !== id.sub) return back("Diese E-Mail-Adresse ist bereits mit einem anderen Google-Konto verknüpft.");
      await linkGoogle(env, byMail.id, id.sub);
      user = byMail;
    } else user = await createUser(env, { email: id.email, emailVerified: true, googleSub: id.sub });
  }
  await touchLogin(env, user.id);
  await setPendingUser(env, rid, user.id);
  await audit(env, "login_google", { userId: user.id });
  return redirect("/authorize?rid=" + encodeURIComponent(rid), await makeSessionCookie(env, c.req.raw, rid, user.id));
}

/* ---------- Konto löschen (Web) ---------- */
publicApp.get("/account/delete", async (c) => {
  const env = c.env;
  const rid = await createPending(env, { request: {}, kind: "delete" });
  const view: View = { client: "", redirectHost: "", loopback: false, kind: "delete", req: null };
  return loginHtml(c, rid, view);
});
publicApp.post("/account/delete", async (c) => {
  const env = c.env;
  const form = await c.req.formData();
  const rid = String(form.get("rid") || "");
  const p = await getPending(env, rid);
  const sess = p ? await readSession(env, c.req.raw, rid) : null;
  if (!p || !sess || sess.uid !== p.user_id || p.client_kind !== "delete") return html(errorPage("Sitzung abgelaufen", "Bitte die Löschung neu starten."), 400);
  await deleteAccount(env, oauthHelpers(env, c.req.raw), sess.uid);
  await deletePending(env, rid);
  return html(deleteDonePage(), 200, { "Set-Cookie": clearSessionCookie(c.req.raw, rid) });
});
