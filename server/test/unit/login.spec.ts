/* Anmeldung: E-Mail-Code (Grenzen, Modi, Versand), Google-OIDC (gemockter Token-Endpunkt), Sitzungsbindung, Kontolöschung im Web, Seiten. */
import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AI_REDIRECT, APP_REDIRECT, API, MCP, authorize, cookieFrom, emailLogin, exchange, fetchW, freshEmail, freshIp, getApi, pkce, postForm, register, resetEnv, ridFrom, useEnv,
} from "../helpers";

afterEach(() => { resetEnv(); vi.restoreAllMocks(); });

/** Startet eine KI-Autorisierung bis zur Anmeldeseite und gibt rid und Clientdaten zurück */
async function begin(redirect = AI_REDIRECT, resource = MCP, scope = "baseline.read", name = "Claude") {
  const reg = await register(redirect, name);
  const clientId = reg.body.client_id as string;
  const { challenge, verifier } = await pkce();
  const q = new URLSearchParams({ response_type: "code", client_id: clientId, redirect_uri: redirect, scope, state: "s1", code_challenge: challenge, code_challenge_method: "S256", resource });
  const r = await fetchW("/authorize?" + q);
  expect(r.status).toBe(200);
  return { rid: ridFrom(await r.text()), clientId, verifier, html: "" };
}

describe("E-Mail-Code", () => {
  it("zählt falsche Eingaben und sperrt den Code nach 5 Versuchen", async () => {
    const { rid } = await begin();
    const email = freshEmail("code");
    await postForm("/login/email/start", { rid, email });
    const right = ((await (await fetchW("/dev/last-code?email=" + encodeURIComponent(email))).json()) as { code: string }).code;
    const wrong = right === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++) {
      const r = await postForm("/login/email/verify", { rid, code: wrong });
      expect(r.status).toBe(400);
      expect(await r.text()).toContain("nicht richtig");
    }
    const locked = await postForm("/login/email/verify", { rid, code: right });
    expect(locked.status).toBe(429);
    expect(await locked.text()).toContain("Zu viele falsche Eingaben");
  });

  it("lehnt abgelaufene Codes ab und lässt nur den neuesten Code gelten", async () => {
    const { rid } = await begin();
    const email = freshEmail("code");
    const dev = async () => ((await (await fetchW("/dev/last-code?email=" + encodeURIComponent(email))).json()) as { code: string }).code;
    await postForm("/login/email/start", { rid, email });
    const first = await dev();
    await postForm("/login/email/start", { rid, email });
    const second = await dev();
    if (first !== second) {
      const old = await postForm("/login/email/verify", { rid, code: first });
      expect(old.status).toBe(400);
    }
    await env.DB.prepare("UPDATE login_codes SET expires=1 WHERE rid=?").bind(rid).run();
    const late = await postForm("/login/email/verify", { rid, code: second });
    expect(late.status).toBe(400);
    expect(await late.text()).toMatch(/abgelaufen|ungültig/);
  });

  it("speichert Codes nur als Hash und bindet sie an die Anmeldung (rid)", async () => {
    const { rid } = await begin();
    const email = freshEmail("code");
    await postForm("/login/email/start", { rid, email });
    const code = ((await (await fetchW("/dev/last-code?email=" + encodeURIComponent(email))).json()) as { code: string }).code;
    const row = await env.DB.prepare("SELECT code_hash FROM login_codes WHERE rid=?").bind(rid).first<{ code_hash: string }>();
    expect(row!.code_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(row!.code_hash).not.toContain(code);
    /* derselbe Code in einer anderen Anmeldung gilt nicht */
    const other = await begin();
    await postForm("/login/email/start", { rid: other.rid, email: freshEmail("code") });
    const r = await postForm("/login/email/verify", { rid: other.rid, code });
    expect(r.status).toBe(400);
  });

  it("begrenzt Code-Anforderungen: 4. je Adresse in 15 Minuten und 11. je Absender in einer Stunde", async () => {
    const { rid } = await begin();
    const email = freshEmail("rate");
    const statuses: number[] = [];
    for (let i = 0; i < 4; i++) statuses.push((await postForm("/login/email/start", { rid, email }, undefined, freshIp())).status);
    expect(statuses).toEqual([303, 303, 303, 429]);
    const ip = "203.0.113.50";
    let last: Response | undefined;
    for (let i = 0; i < 11; i++) last = await postForm("/login/email/start", { rid, email: freshEmail("ip") }, undefined, ip);
    expect(last!.status).toBe(429);
    expect(last!.headers.get("Retry-After")).toBeTruthy();
  });

  it("antwortet bei nicht freigeschalteten Adressen genauso und versendet nichts", async () => {
    useEnv({ EMAIL_ALLOWLIST: "erlaubt@example.test" });
    const { rid } = await begin();
    const ok = await postForm("/login/email/start", { rid, email: "erlaubt@example.test" });
    const no = await postForm("/login/email/start", { rid, email: "fremd@example.test" });
    expect(ok.status).toBe(303);
    expect(no.status).toBe(303);
    expect(no.headers.get("Location")).toBe(ok.headers.get("Location"));
    resetEnv();
    expect((await fetchW("/dev/last-code?email=fremd%40example.test")).status).toBe(404);
    expect((await fetchW("/dev/last-code?email=erlaubt%40example.test")).status).toBe(200);
  });

  it("weist ungültige Adressen und abgelaufene Anmeldungen ab", async () => {
    const { rid } = await begin();
    const bad = await postForm("/login/email/start", { rid, email: "keine-adresse" });
    expect(bad.status).toBe(400);
    const gone = await postForm("/login/email/start", { rid: "A".repeat(22), email: freshEmail() });
    expect(gone.status).toBe(410);
    await env.DB.prepare("UPDATE pending_auth SET created=1 WHERE id=?").bind(rid).run();
    const expired = await fetchW("/authorize?rid=" + rid);
    expect(expired.status).toBe(410);
  });

  it("bietet E-Mail-Anmeldung ohne Entwicklungsmodus nur über einen echten Versanddienst an", async () => {
    const { rid } = await begin();
    useEnv({ DEV_MODE: "0" });
    expect((await fetchW("/dev/last-code?email=x%40example.test")).status).toBe(404);
    const r = await postForm("/login/email/start", { rid, email: freshEmail() });
    expect(r.status).toBe(400);
    expect(await r.text()).toContain("nicht eingerichtet");
    /* die Anmeldeseite zeigt dann nur Google */
    const page = await (await fetchW("/authorize?rid=" + rid)).text();
    expect(page).not.toContain("/login/email/start");
    expect(page).toContain("/login/google/start");
  });
});

describe("E-Mail-Versand", () => {
  it("sendet über Resend mit Schlüssel im Header und ohne Code im Fehlerfall", async () => {
    const sent: { url: string; init: RequestInit }[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : (input as Request).url;
      sent.push({ url, init: init ?? {} });
      return new Response(JSON.stringify({ id: "mail_1" }), { status: 200 });
    });
    useEnv({ EMAIL_MODE: "resend", EMAIL_FROM: "Baseline <onboarding@resend.dev>", DEV_MODE: "0" });
    const { rid } = await begin();
    const email = freshEmail("mail");
    const r = await postForm("/login/email/start", { rid, email });
    expect(r.status).toBe(303);
    const call = sent.find((s) => s.url === "https://api.resend.com/emails")!;
    expect(call).toBeTruthy();
    expect((call.init.headers as Record<string, string>).Authorization).toBe("Bearer re_test_key");
    const body = JSON.parse(String(call.init.body));
    expect(body.to).toEqual([email]);
    expect(body.from).toBe("Baseline <onboarding@resend.dev>");
    expect(body.text).toMatch(/\d{3} \d{3}/);

    vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("kaputt", { status: 500 }));
    const { rid: rid2 } = await begin();
    const fail = await postForm("/login/email/start", { rid: rid2, email: freshEmail("mail") });
    expect(fail.status).toBe(502);
    const page = await fail.text();
    expect(page).toContain("fehlgeschlagen");
    expect(page).not.toContain("re_test_key");
  });

  it("sendet über das Binding von Cloudflare Email Service", async () => {
    const send = vi.fn(async () => ({}));
    useEnv({ EMAIL_MODE: "cloudflare", EMAIL: { send }, EMAIL_FROM: "Baseline <login@cloud.example.test>", DEV_MODE: "0" });
    const { rid } = await begin();
    const email = freshEmail("cf");
    const r = await postForm("/login/email/start", { rid, email });
    expect(r.status).toBe(303);
    expect(send).toHaveBeenCalledTimes(1);
    const m = (send.mock.calls[0] as unknown[])[0] as Record<string, any>;
    expect(m.to).toBe(email);
    expect(m.from).toEqual({ email: "login@cloud.example.test", name: "Baseline" });
    expect(m.subject).toMatch(/Anmeldecode/);
  });
});

/* ---------- Google ---------- */
const jwt = (claims: Record<string, unknown>) => {
  const enc = (o: unknown) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return enc({ alg: "RS256" }) + "." + enc(claims) + ".sig";
};

async function googleLogin(claims: (nonce: string) => Record<string, unknown>, opts: { redirect?: string; resource?: string; scope?: string } = {}) {
  const redirect = opts.redirect ?? APP_REDIRECT;
  const b = await begin(redirect, opts.resource ?? API, opts.scope ?? "baseline.sync");
  const start = await fetchW("/login/google/start?rid=" + b.rid);
  expect(start.status).toBe(302);
  const auth = new URL(start.headers.get("Location")!);
  const state = auth.searchParams.get("state")!;
  const nonce = auth.searchParams.get("nonce")!;
  const tokenCalls: URLSearchParams[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : (input as Request).url;
    if (url === "https://oauth2.googleapis.com/token") {
      tokenCalls.push(new URLSearchParams(String(init?.body)));
      return new Response(JSON.stringify({ id_token: jwt(claims(nonce)) }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response("nicht gemockt", { status: 404 });
  });
  const cb = await fetchW("/login/google/callback?" + new URLSearchParams({ code: "google-code", state }));
  return { auth, state, nonce, cb, tokenCalls, b };
}
const goodClaims = (nonce: string, over: Record<string, unknown> = {}) => ({
  iss: "https://accounts.google.com", aud: "test-google-client.apps.googleusercontent.com", exp: Math.floor(Date.now() / 1000) + 600,
  nonce, email_verified: true, sub: "g-" + Math.random().toString(36).slice(2), email: freshEmail("g"), ...over,
});

describe("Google-Anmeldung", () => {
  it("leitet mit PKCE (S256), state, nonce und den Scopes openid email zu Google", async () => {
    const b = await begin();
    const r = await fetchW("/login/google/start?rid=" + b.rid);
    expect(r.status).toBe(302);
    const u = new URL(r.headers.get("Location")!);
    expect(u.origin + u.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(u.searchParams.get("client_id")).toBe("test-google-client.apps.googleusercontent.com");
    expect(u.searchParams.get("redirect_uri")).toBe("http://127.0.0.1:8787/login/google/callback");
    expect(u.searchParams.get("scope")).toBe("openid email");
    expect(u.searchParams.get("code_challenge_method")).toBe("S256");
    expect(u.searchParams.get("state")!.length).toBeGreaterThanOrEqual(32);
    expect(u.searchParams.get("nonce")!.length).toBeGreaterThanOrEqual(32);
    expect(u.searchParams.get("client_secret")).toBeNull();
  });

  it("meldet mit gültigem ID-Token an, tauscht Code samt Verifier und schließt die App-Anmeldung ab", async () => {
    const claims = (nonce: string) => goodClaims(nonce);
    const g = await googleLogin(claims);
    expect(g.cb.status).toBe(303);
    expect(g.cb.headers.get("Location")).toBe("/authorize?rid=" + g.b.rid);
    const tc = g.tokenCalls[0];
    expect(tc.get("grant_type")).toBe("authorization_code");
    expect(tc.get("client_secret")).toBe("test-google-secret");
    expect(tc.get("code_verifier")!.length).toBeGreaterThanOrEqual(43);
    expect(tc.get("redirect_uri")).toBe("http://127.0.0.1:8787/login/google/callback");
    const done = await fetchW("/authorize?rid=" + g.b.rid, { headers: { Cookie: cookieFrom(g.cb) } });
    expect(done.status).toBe(302);
    expect(done.headers.get("Location")!.startsWith("app.baselinehealth://auth?code=")).toBe(true);
  });

  it("verknüpft ein Google-Konto mit dem E-Mail-Konto derselben Adresse", async () => {
    const email = freshEmail("verknuepft");
    /* zuerst per E-Mail-Code */
    const reg = await register(APP_REDIRECT, "Baseline App");
    const f = await authorize({ clientId: reg.body.client_id as string, redirectUri: APP_REDIRECT, scope: "baseline.sync", resource: API, email });
    const t1 = await exchange({ clientId: reg.body.client_id as string, redirectUri: APP_REDIRECT, code: f.code, verifier: f.verifier, resource: API });
    const id1 = ((await (await getApi(t1.body.access_token, "/state")).json()) as any).user.id;
    /* dann per Google mit derselben Adresse */
    const g = await googleLogin((nonce) => goodClaims(nonce, { email, sub: "g-link-" + Date.now() }));
    const done = await fetchW("/authorize?rid=" + g.b.rid, { headers: { Cookie: cookieFrom(g.cb) } });
    const code = new URL(done.headers.get("Location")!).searchParams.get("code")!;
    const clientId = g.b.clientId;
    const t2 = await exchange({ clientId, redirectUri: APP_REDIRECT, code, verifier: g.b.verifier, resource: API });
    expect(t2.status).toBe(200);
    const id2 = ((await (await getApi(t2.body.access_token, "/state")).json()) as any).user.id;
    expect(id2).toBe(id1);
    const row = await env.DB.prepare("SELECT google_sub FROM users WHERE id=?").bind(id1).first<{ google_sub: string }>();
    expect(row!.google_sub).toMatch(/^g-link-/);
  });

  it("lehnt unverifizierte Adressen, falsche Zielgruppe, falsche nonce, fremden Aussteller und abgelaufene Tokens ab", async () => {
    const cases: [string, (n: string) => Record<string, unknown>][] = [
      ["email_verified", (n) => goodClaims(n, { email_verified: false })],
      ["aud", (n) => goodClaims(n, { aud: "anderer-client" })],
      ["nonce", () => goodClaims("falsche-nonce")],
      ["iss", (n) => goodClaims(n, { iss: "https://evil.example" })],
      ["exp", (n) => goodClaims(n, { exp: Math.floor(Date.now() / 1000) - 10 })],
      ["claims", (n) => goodClaims(n, { sub: "" })],
    ];
    for (const [name, claims] of cases) {
      const g = await googleLogin(claims);
      expect(g.cb.status, name).toBe(400);
      expect(g.cb.headers.get("Set-Cookie"), name).toBeNull();
      vi.restoreAllMocks();
    }
  });

  it("macht state einmalig verwendbar und weist unbekannten state ab", async () => {
    const g = await googleLogin((n) => goodClaims(n));
    expect(g.cb.status).toBe(303);
    const again = await fetchW("/login/google/callback?" + new URLSearchParams({ code: "x", state: g.state }));
    expect(again.status).toBe(400);
    const unknown = await fetchW("/login/google/callback?" + new URLSearchParams({ code: "x", state: "gibt-es-nicht" }));
    expect(unknown.status).toBe(400);
    const abort = await begin();
    const st = new URL((await fetchW("/login/google/start?rid=" + abort.rid)).headers.get("Location")!).searchParams.get("state")!;
    const denied = await fetchW("/login/google/callback?" + new URLSearchParams({ error: "access_denied", state: st }));
    expect(denied.status).toBe(400);
    expect(await denied.text()).toContain("abgebrochen");
  });

  it("meldet Google-Anmeldung als nicht eingerichtet, wenn kein Client-Geheimnis gesetzt ist", async () => {
    useEnv({ GOOGLE_CLIENT_SECRET: "" });
    const b = await begin();
    const r = await fetchW("/login/google/start?rid=" + b.rid);
    expect(r.status).toBe(400);
  });
});

describe("Sitzungsbindung", () => {
  it("nimmt Einwilligungen nur mit dem Cookie der eigenen Anmeldung an", async () => {
    const email = freshEmail("bindung");
    const reg = await register(AI_REDIRECT, "Claude");
    const clientId = reg.body.client_id as string;
    const mk = async () => {
      const { challenge } = await pkce();
      const q = new URLSearchParams({ response_type: "code", client_id: clientId, redirect_uri: AI_REDIRECT, scope: "baseline.read", state: "s", code_challenge: challenge, code_challenge_method: "S256", resource: MCP });
      return ridFrom(await (await fetchW("/authorize?" + q)).text());
    };
    const ridA = await mk();
    const ridB = await mk();
    const cookieA = await emailLogin(ridA, email);
    const consent = await fetchW("/authorize?rid=" + ridA, { headers: { Cookie: cookieA } });
    expect(consent.status).toBe(200);
    const body = { rid: ridA, decision: "approve", scope: ["baseline.read"] };
    expect((await postForm("/authorize/decision", body)).status).toBe(400); /* ohne Cookie */
    expect((await postForm("/authorize/decision", { ...body, rid: ridB }, cookieA)).status).toBe(400); /* Cookie einer anderen Anmeldung */
    expect((await postForm("/authorize/decision", body, cookieA.replace(/\.[^.]*$/, ".gefaelscht"))).status).toBe(400); /* verfälscht */
    expect((await postForm("/authorize/decision", body, cookieA)).status).toBe(302);
  });

  it("zeigt Client-Namen maskiert an", async () => {
    const redirect = "https://client.example/callback";
    const reg = await register(redirect, `<script>alert("x")</script>`);
    const { challenge } = await pkce();
    const q = new URLSearchParams({ response_type: "code", client_id: reg.body.client_id as string, redirect_uri: redirect, scope: "baseline.read", state: "s", code_challenge: challenge, code_challenge_method: "S256", resource: MCP });
    const html = await (await fetchW("/authorize?" + q)).text();
    expect(html).not.toContain("<script>alert");
    expect(html).toContain("&#60;script&#62;");
  });
});

describe("Konto im Web löschen", () => {
  it("löscht nach Anmeldung und Bestätigung Konto und Daten", async () => {
    const email = freshEmail("webdel");
    const reg = await register(APP_REDIRECT, "Baseline App");
    const f = await authorize({ clientId: reg.body.client_id as string, redirectUri: APP_REDIRECT, scope: "baseline.sync", resource: API, email });
    const t = await exchange({ clientId: reg.body.client_id as string, redirectUri: APP_REDIRECT, code: f.code, verifier: f.verifier, resource: API });
    expect((await getApi(t.body.access_token, "/state")).status).toBe(200);

    const page = await fetchW("/account/delete");
    expect(page.status).toBe(200);
    const rid = ridFrom(await page.text());
    const cookie = await emailLogin(rid, email);
    const confirm = await fetchW("/authorize?rid=" + rid, { headers: { Cookie: cookie } });
    expect(confirm.status).toBe(200);
    expect(await confirm.text()).toContain("Endgültig löschen");
    expect((await postForm("/account/delete", { rid }, undefined)).status).toBe(400); /* ohne Cookie */
    const done = await postForm("/account/delete", { rid }, cookie);
    expect(done.status).toBe(200);
    expect(await done.text()).toContain("Konto gelöscht");
    expect(await env.DB.prepare("SELECT id FROM users WHERE email=?").bind(email).first()).toBeNull();
    expect((await getApi(t.body.access_token, "/state")).status).toBe(401);
  });
});

describe("Eingabegrenzen", () => {
  it("weist übergroße Formulare ab", async () => {
    const r = await fetchW("/login/email/start", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", "Content-Length": String(100 * 1024) }, body: "rid=x&email=" + "a".repeat(100 * 1024 - 12) });
    expect(r.status).toBe(413);
  });
});

describe("Seiten", () => {
  it("liefert Start, Verbinden, Gesundheitsprüfung und Datenschutz mit Sicherheitsheadern", async () => {
    const home = await fetchW("/");
    expect(home.status).toBe(200);
    expect(home.headers.get("Content-Security-Policy")).toContain("default-src 'none'");
    expect(home.headers.get("X-Frame-Options")).toBe("DENY");
    expect(home.headers.get("Cache-Control")).toBe("no-store");
    const connect = await (await fetchW("/connect")).text();
    expect(connect).toContain("http://127.0.0.1:8787/mcp");
    const health = (await (await fetchW("/healthz")).json()) as any;
    expect(health.ok).toBe(true);
    const priv = await fetchW("/privacy");
    expect(priv.status).toBe(200);
    expect((await priv.text()).length).toBeGreaterThan(200);
    expect((await fetchW("/privacy?lang=en")).status).toBe(200);
    expect((await fetchW("/gibt-es-nicht")).status).toBe(404);
  });
});
