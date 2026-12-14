/* Reine Funktionen und Bausteine: Variantenwahl, Client-Regeln, Sitzungs-Cookie, E-Mail-Hilfen, ID-Token, Aufräumen, Jurisdiktion. */
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { CACHE_TOOLS, isAllowedVariant, pickVariant, TOOL_SPECS } from "../../src/tools/variants";
import { allowedScopes, clientKindFor, displayName, isAppRedirect, redirectAllowed } from "../../src/auth/clients";
import { makeSessionCookie, readSession } from "../../src/auth/session";
import { maskEmail, normalizeEmail, emailAllowed } from "../../src/auth/email";
import { verifyIdToken } from "../../src/auth/google";
import { b64urlEncodeText, randomBase62, randomDigits, safeEqual } from "../../src/util/crypto";
import { audit, cleanup, createUser, hit, inactiveUsers, rlKey } from "../../src/db";
import { userStore } from "../../src/do/user-store";
import { devAllowed, originOf, type Env } from "../../src/env";
import { DEFS } from "../../src/mcp/server";
import { freshEmail } from "../helpers";

const E = env as unknown as Env;
const req = (url: string, headers: Record<string, string> = {}) => new Request(url, { headers });

describe("Variantenwahl", () => {
  const all = (t: string) => TOOL_SPECS[t].variants;
  it("rundet auf die nächste größere Variante, sonst auf die größte", () => {
    expect(pickVariant("get_training", { days: 20 }, all("get_training"))).toEqual({ variant: "days=28", roundedTo: 28 });
    expect(pickVariant("get_training", { days: 28 }, all("get_training"))?.variant).toBe("days=28");
    expect(pickVariant("get_training", { days: 1 }, all("get_training"))?.variant).toBe("days=7");
    expect(pickVariant("get_training", { days: 9999 }, all("get_training"))?.variant).toBe("days=120");
    expect(pickVariant("get_training", {}, all("get_training"))?.variant).toBe("days=28");
    expect(pickVariant("get_training", { days: NaN }, all("get_training"))?.variant).toBe("days=28");
    expect(pickVariant("get_body", { days: 31 }, all("get_body"))?.variant).toBe("days=60");
  });
  it("nutzt nur vorhandene Varianten und kennt alle=0/1", () => {
    expect(pickVariant("get_training", { days: 20 }, ["days=60", "days=7"])?.variant).toBe("days=60");
    expect(pickVariant("get_training", { days: 90 }, ["days=7"])?.variant).toBe("days=7");
    expect(pickVariant("get_training", {}, [])).toBeNull();
    expect(pickVariant("get_goals", { alle: true }, ["alle=0", "alle=1"])?.variant).toBe("alle=1");
    expect(pickVariant("get_goals", {}, ["alle=0", "alle=1"])?.variant).toBe("alle=0");
    expect(pickVariant("get_goals", { alle: true }, ["alle=0"])).toBeNull();
    expect(pickVariant("get_profile", { irgendwas: 1 }, ["-"])?.variant).toBe("-");
    expect(pickVariant("unbekannt", {}, ["-"])).toBeNull();
  });
  it("erlaubt nur bekannte Werkzeug-Varianten-Paare", () => {
    expect(isAllowedVariant("get_training", "days=120")).toBe(true);
    expect(isAllowedVariant("get_training", "days=3")).toBe(false);
    expect(isAllowedVariant("get_goals", "-")).toBe(false);
    expect(isAllowedVariant("propose_config", "-")).toBe(false);
  });
  it("deckt jedes Lese-Werkzeug aus defs.json mit Cache ab (außer Status und Vorschläge)", () => {
    const reads = DEFS.filter((d) => !d.mutates && d.appTool).map((d) => d.name).sort();
    expect(CACHE_TOOLS.slice().sort()).toEqual(reads);
    for (const d of DEFS.filter((x) => x.appTool && !x.mutates)) expect(d.variants, d.name).toEqual(TOOL_SPECS[d.name].variants);
  });
});

describe("Client-Regeln", () => {
  it("erlaubt https, Loopback und das App-Schema, sonst nichts", () => {
    expect(redirectAllowed("https://claude.ai/api/mcp/auth_callback", E)).toBe(true);
    expect(redirectAllowed("http://127.0.0.1:5000/cb", E)).toBe(true);
    expect(redirectAllowed("http://localhost/cb", E)).toBe(true);
    expect(redirectAllowed("app.baselinehealth://auth", E)).toBe(true);
    for (const bad of ["http://example.com/cb", "app.baselinehealth://other", "other://auth", "https://u:p@example.com/cb", "https://example.com/cb#x", "nicht-url", ""]) expect(redirectAllowed(bad, E), bad).toBe(false);
  });
  it("stuft nur den App-Redirect (und im Entwicklungsmodus die lokale Web-App) als App ein", () => {
    expect(clientKindFor("app.baselinehealth://auth", E)).toBe("app");
    expect(clientKindFor("https://claude.ai/api/mcp/auth_callback", E)).toBe("ai");
    expect(clientKindFor("http://127.0.0.1:5173/index.html", E)).toBe("app"); /* DEV_MODE=1 im Test */
    const prod = { ...E, DEV_MODE: "0" } as Env;
    expect(isAppRedirect("http://127.0.0.1:5173/index.html", prod)).toBe(false);
    expect(clientKindFor("http://127.0.0.1:5173/index.html", prod)).toBe("ai");
    expect(isAppRedirect("http://127.0.0.1:5173/anders.html", E)).toBe(false);
  });
  it("trennt die erlaubten Scopes strikt", () => {
    expect(allowedScopes("app").sort()).toEqual(["baseline.sync", "offline_access"]);
    expect(allowedScopes("ai")).not.toContain("baseline.sync");
    expect(allowedScopes("ai")).toEqual(expect.arrayContaining(["baseline.read", "baseline.propose"]));
  });
  it("kürzt und bereinigt Anzeigenamen", () => {
    expect(displayName({ clientName: "Mein\u0007Client mit einem sehr sehr langen Namen der gekürzt wird", redirectUris: [] }, "https://x.example/cb", "ai").length).toBeLessThanOrEqual(40);
    expect(displayName(null, "https://claude.ai/cb", "ai")).toBe("Claude");
    expect(displayName(null, "https://chatgpt.com/cb", "ai")).toBe("ChatGPT");
    expect(displayName({ clientName: "Evil", redirectUris: [] }, "https://claude.ai/cb", "ai")).toBe("Claude");
    expect(displayName(null, "app.baselinehealth://auth", "app")).toBe("Baseline App");
    expect(displayName(null, "https://unbekannt.example/cb", "ai")).toBe("unbekannt.example");
  });
});

describe("Sitzungs-Cookie", () => {
  it("gilt nur für die eigene rid und scheitert bei Fälschung oder Ablauf", async () => {
    const rid = randomBase62(22);
    const raw = await makeSessionCookie(E, req("http://127.0.0.1:8787/"), rid, "nutzer1");
    expect(raw).toMatch(/HttpOnly/);
    expect(raw).toMatch(/SameSite=Lax/);
    expect(raw).not.toMatch(/Secure/);
    const pair = raw.split(";")[0];
    expect(await readSession(E, req("http://127.0.0.1:8787/", { Cookie: pair }), rid)).toEqual({ uid: "nutzer1" });
    expect(await readSession(E, req("http://127.0.0.1:8787/", { Cookie: pair }), randomBase62(22))).toBeNull();
    expect(await readSession(E, req("http://127.0.0.1:8787/", { Cookie: pair.replace(/.(.)$/, (m, z) => (m[0] === "x" ? "y" : "x") + z) }), rid)).toBeNull();   // vorletztes Zeichen: das letzte Base64url-Zeichen einer 32-Byte-Signatur trägt nur 4 Bit, ein Tausch dort blieb in rund 1 von 16 Läufen gültig
    const secure = await makeSessionCookie(E, req("https://cloud.example.test/"), rid, "nutzer1");
    expect(secure).toMatch(/^__Host-bl_s_/);
    expect(secure).toMatch(/; Secure/);
    /* abgelaufen */
    const name = pair.split("=")[0];
    const payload = b64urlEncodeText(JSON.stringify({ rid, uid: "nutzer1", exp: 1 }));
    const { hmacSign } = await import("../../src/util/crypto");
    const sig = await hmacSign(E.SESSION_SECRET, payload);
    expect(await readSession(E, req("http://127.0.0.1:8787/", { Cookie: `${name}=${payload}.${sig}` }), rid)).toBeNull();
  });
});

describe("E-Mail-Hilfen und ID-Token", () => {
  it("normalisiert, maskiert und prüft Freigaben", () => {
    expect(normalizeEmail("  Name@Example.TEST ")).toBe("name@example.test");
    for (const bad of ["", "a@b", "a b@c.de", "a@@c.de", "<x>@c.de", "x".repeat(250) + "@c.de"]) expect(normalizeEmail(bad), bad).toBeNull();
    expect(maskEmail("name@example.test")).toBe("n***@example.test");
    expect(emailAllowed({ ...E, EMAIL_ALLOWLIST: "A@x.de, b@x.de" } as Env, "a@X.de")).toBe(true);
    expect(emailAllowed({ ...E, EMAIL_ALLOWLIST: "a@x.de" } as Env, "c@x.de")).toBe(false);
    expect(emailAllowed({ ...E, EMAIL_ALLOWLIST: "" } as Env, "c@x.de")).toBe(true);
  });
  it("prüft ID-Token-Ansprüche", () => {
    const enc = (o: unknown) => b64urlEncodeText(JSON.stringify(o));
    const mk = (c: Record<string, unknown>) => enc({ alg: "none" }) + "." + enc(c) + ".x";
    const ok = { iss: "accounts.google.com", aud: [E.GOOGLE_CLIENT_ID], exp: Math.floor(Date.now() / 1000) + 60, nonce: "n", email_verified: "true", sub: "s", email: "A@X.de" };
    expect(verifyIdToken(E, mk(ok), "n")).toEqual({ sub: "s", email: "a@x.de" });
    expect(() => verifyIdToken(E, "kein.jwt", "n")).toThrow();
    expect(() => verifyIdToken(E, mk({ ...ok, email_verified: false }), "n")).toThrow(/verifiziert/);
  });
  it("erzeugt Zufallswerte in der richtigen Form", () => {
    expect(randomDigits(6)).toMatch(/^\d{6}$/);
    expect(randomBase62(22)).toMatch(/^[0-9A-Za-z]{22}$/);
    expect(new Set(Array.from({ length: 50 }, () => randomBase62(22))).size).toBe(50);
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
  });
});

describe("Adressen und Entwicklungsmodus", () => {
  it("leitet die Adresse aus der Anfrage ab, BASE_URL überschreibt", () => {
    expect(originOf(E, req("https://baseline-cloud.konto.workers.dev/mcp"))).toBe("https://baseline-cloud.konto.workers.dev");
    expect(originOf({ ...E, BASE_URL: "https://cloud.example.test/" } as Env, req("https://x.workers.dev/"))).toBe("https://cloud.example.test");
  });
  it("erlaubt Entwicklungsfunktionen nur mit DEV_MODE und Loopback-Host", () => {
    expect(devAllowed(E, req("http://127.0.0.1:8787/"))).toBe(true);
    expect(devAllowed(E, req("https://baseline-cloud.konto.workers.dev/"))).toBe(false);
    expect(devAllowed({ ...E, DEV_MODE: "0" } as Env, req("http://127.0.0.1:8787/"))).toBe(false);
  });
});

describe("Jurisdiktion", () => {
  it("bricht in Produktion ab, wenn die EU-Jurisdiktion nicht verfügbar ist (kein stilles Ausweichen)", () => {
    const prod = new Proxy(E, { get: (t, k) => (k === "DEV_MODE" ? "0" : (t as never)[k]) }) as Env;
    /* Miniflare kennt keine Jurisdiktionen; mit DEV_MODE=0 muss der Zugriff deshalb scheitern, mit DEV_MODE=1 ausweichen */
    let threw = false;
    try { userStore(prod, "irgendwer"); } catch { threw = true; }
    expect(threw).toBe(true);
    expect(() => userStore(E, "irgendwer")).not.toThrow();
  });
});

describe("Datenbank-Helfer", () => {
  it("zählt Rate-Limits im festen Fenster und setzt sie nach Ablauf zurück", async () => {
    const key = await rlKey(E, "test", randomBase62(8));
    expect((await hit(E, key, 2, 60)).ok).toBe(true);
    expect((await hit(E, key, 2, 60)).ok).toBe(true);
    const third = await hit(E, key, 2, 60);
    expect(third.ok).toBe(false);
    expect(third.retryAfter).toBeGreaterThan(0);
    await E.DB.prepare("UPDATE ratelimit SET window_start=window_start-120 WHERE key=?").bind(key).run();
    expect((await hit(E, key, 2, 60)).ok).toBe(true);
    expect(key).not.toMatch(/@/);
  });

  it("räumt abgelaufene Codes, Anmeldungen, altes Protokoll und Zähler auf", async () => {
    const old = Math.floor(Date.now() / 1000) - 100 * 86400;
    await E.DB.prepare("INSERT INTO audit(ts,user_id,event) VALUES(?,?,?)").bind(old, null, "sync").run();
    await E.DB.prepare("INSERT INTO ratelimit(key,window_start,count) VALUES('alt:1',?,1)").bind(old).run();
    await E.DB.prepare("INSERT INTO pending_auth(id,request,client_kind,created) VALUES('P'||hex(randomblob(8)),'{}','ai',?)").bind(old).run();
    await E.DB.prepare("INSERT INTO login_codes(id,rid,email,code_hash,created,expires) VALUES('C'||hex(randomblob(8)),'r','x@y.de','h',?,?)").bind(old, old + 600).run();
    const r = await cleanup(E);
    expect(r.audit).toBeGreaterThanOrEqual(1);
    expect(r.ratelimit).toBeGreaterThanOrEqual(1);
    expect(r.pending).toBeGreaterThanOrEqual(1);
    expect(r.codes).toBeGreaterThanOrEqual(1);
  });

  it("findet Konten, die 18 Monate unberührt sind", async () => {
    const u = await createUser(E, { email: freshEmail("alt"), emailVerified: true });
    const longAgo = Math.floor(Date.now() / 1000) - 600 * 86400;
    await E.DB.prepare("UPDATE users SET created=?, last_login=?, last_sync=NULL WHERE id=?").bind(longAgo, longAgo, u.id).run();
    const fresh = await createUser(E, { email: freshEmail("neu"), emailVerified: true });
    const ids = (await inactiveUsers(E, 100)).map((x) => x.id);
    expect(ids).toContain(u.id);
    expect(ids).not.toContain(fresh.id);
  });

  it("schneidet Protokollfelder ab und lässt Fehler nicht durchschlagen", async () => {
    await audit(E, "sync", { client: "x".repeat(100), detail: "y".repeat(200) });
    const row = await E.DB.prepare("SELECT client, detail FROM audit ORDER BY id DESC LIMIT 1").first<{ client: string; detail: string }>();
    expect(row!.client.length).toBe(40);
    expect(row!.detail.length).toBe(80);
  });
});
