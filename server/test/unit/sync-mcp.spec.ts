/* Sync-API der App und MCP-Werkzeuge: Roundtrip mit synthetischem Tool-Cache, Grenzen, Vorschläge, Export, Löschung. */
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import defs from "../../src/tools/defs.json";
import { userStore } from "../../src/do/user-store";
import { API, MCP, bearer, callTool, fetchW, freshEmail, getApi, loginAi, loginApp, putCache, rpc, sampleCache } from "../helpers";

const DEFS = defs as { name: string; description: string; inputSchema: unknown; mutates: boolean }[];
const KOERPER = ["get_body", "get_wellbeing", "get_longevity", "get_measurements"];

async function setup(opts: { koerperdaten?: boolean; sync?: boolean } = {}) {
  const email = freshEmail("sync");
  const app = await loginApp(email);
  const ai = await loginAi(email);
  if (opts.sync !== false) {
    const r = await putCache(app.token.access_token, sampleCache({ koerperdaten: opts.koerperdaten ?? true }));
    expect(r.status).toBe(200);
  }
  const state = (await (await getApi(app.token.access_token, "/state")).json()) as any;
  return { email, app: app.token.access_token, ai: ai.token.access_token, userId: state.user.id as string };
}

describe("Sync-API", () => {
  it("speichert den Cache vollständig und meldet den Zustand", async () => {
    const email = freshEmail("sync");
    const { token } = await loginApp(email);
    const r = await putCache(token.access_token, sampleCache());
    expect(r.status).toBe(200);
    const body = (await r.json()) as any;
    expect(body).toMatchObject({ ok: true, stored: 32, removed: 0, dropped: 0, proposals_open: 0 });
    const st = (await (await getApi(token.access_token, "/state")).json()) as any;
    expect(st.items).toHaveLength(32);
    expect(st.koerperdaten).toBe(true);
    expect(st.user.email).toBe(email);
    expect(st.grants.map((g: any) => g.kind)).toContain("app");
    expect(st.server.origin).toBe("http://127.0.0.1:8787");
  });

  it("ersetzt beim erneuten Senden: Fehlendes wird entfernt, Körperwerte nur mit Freigabe", async () => {
    const { token } = await loginApp(freshEmail("sync"));
    await putCache(token.access_token, sampleCache());
    const r = await putCache(token.access_token, sampleCache({ koerperdaten: false }));
    const body = (await r.json()) as any;
    expect(body.dropped).toBe(13); /* get_body 4, get_wellbeing 2, get_longevity 1, get_measurements 6 */
    expect(body.stored).toBe(19);
    expect(body.removed).toBe(13);
    const st = (await (await getApi(token.access_token, "/state")).json()) as any;
    expect(st.items.some((i: any) => KOERPER.includes(i.tool))).toBe(false);
    expect(st.koerperdaten).toBe(false);
  });

  it("verlangt gültigen Zugriff", async () => {
    expect((await fetchW(API + "/cache", { method: "PUT", body: "{}" })).status).toBe(401);
    expect((await fetchW(API + "/state", { headers: bearer("kein-token") })).status).toBe(401);
  });

  it("prüft Eingaben: Werkzeug, Variante, Doppelte, Zeitpunkt, JSON, Größe", async () => {
    const { token } = await loginApp(freshEmail("sync"));
    const t = token.access_token;
    const item = (tool: string, variant: string, data: unknown = { a: 1 }) => ({ tool, variant, hash: "abcdef0123456789", data });
    const send = async (body: unknown) => putCache(t, body);

    expect((await send(sampleCache({ items: [item("delete_everything", "-")] }))).status).toBe(400);
    expect((await send(sampleCache({ items: [item("get_training", "days=3")] }))).status).toBe(400);
    expect((await send(sampleCache({ items: [item("get_profile", "-"), item("get_profile", "-")] }))).status).toBe(400);
    expect((await send(sampleCache({ stand: "gestern" }))).status).toBe(400);
    expect((await send("{kaputt")).status).toBe(400);
    expect((await send({ stand: new Date().toISOString(), items: [] })).status).toBe(400); /* koerperdaten fehlt */
    expect((await send(sampleCache({ items: [item("get_profile", "-", null)] }))).status).toBe(400);
    expect((await send(sampleCache({ items: [item("get_profile", "-", { text: "x".repeat(25 * 1024) })] }))).status).toBe(400);
    const many = Array.from({ length: 41 }, (_, i) => item("get_profile", "-" + i));
    expect((await send(sampleCache({ items: many }))).status).toBe(400);
    const big = await putCache(t, "x".repeat(520 * 1024));
    expect(big.status).toBe(413);
    const big2 = await putCache(t, "{}", { "Content-Length": String(600 * 1024) });
    expect(big2.status).toBe(413);
    /* Anfrage ohne Content-Length (Datenstrom) wird beim Lesen begrenzt */
    const chunk = new Uint8Array(64 * 1024).fill(32);
    let sent = 0;
    const stream = new ReadableStream<Uint8Array>({ pull(ctrl) { if (sent >= 12) ctrl.close(); else { sent++; ctrl.enqueue(chunk); } } });
    const streamed = await fetchW(API + "/cache", { method: "PUT", headers: { "Content-Type": "application/json", ...bearer(t) }, body: stream, duplex: "half" } as RequestInit);
    expect(streamed.status).toBe(413);
    const huge = await fetchW(API + "/proposals/abcdefgh/status", { method: "POST", headers: { "Content-Type": "application/json", ...bearer(t) }, body: JSON.stringify({ status: "abgeholt", note: "x".repeat(5000) }) });
    expect(huge.status).toBe(413);
    /* nichts davon hat gespeichert */
    const st = (await (await getApi(t, "/state")).json()) as any;
    expect(st.items).toHaveLength(0);
  });

  it("begrenzt PUT /api/cache auf 60 Aufrufe je 15 Minuten", async () => {
    const { token } = await loginApp(freshEmail("sync"));
    const small = sampleCache({ items: [] });
    let last = 0;
    for (let i = 0; i < 61; i++) last = (await putCache(token.access_token, small)).status;
    expect(last).toBe(429);
  });
});

describe("MCP-Werkzeuge", () => {
  it("listet alle 26 Werkzeuge mit Hinweisen und dem Schema aus defs.json", async () => {
    const { ai } = await setup({ sync: false });
    const r = await rpc(ai, "tools/list");
    expect(r.status).toBe(200);
    const tools = r.body.result.tools as any[];
    expect(tools.map((t) => t.name).sort()).toEqual(DEFS.map((d) => d.name).sort());
    expect(tools).toHaveLength(26);
    for (const t of tools) {
      const d = DEFS.find((x) => x.name === t.name)!;
      expect(t.inputSchema, t.name).toMatchObject(d.inputSchema as object);
      if (d.mutates) expect(t.annotations?.readOnlyHint, t.name).toBe(false);
      else expect(t.annotations?.readOnlyHint, t.name).toBe(true);
      expect(t.annotations?.destructiveHint === true, t.name).toBe(false);
      expect(t.description.startsWith(d.description), t.name).toBe(true);
    }
    expect(tools.find((t) => t.name === "propose_config").description).toMatch(/VORSCHLAG/);
  });

  it("meldet Serverinfo und Anweisungen bei initialize", async () => {
    const { ai } = await setup({ sync: false });
    const r = await rpc(ai, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } });
    expect(r.status).toBe(200);
    expect(r.body.result.serverInfo.name).toBe("baseline");
    expect(String(r.body.result.instructions)).toMatch(/Baseline/);
  });

  it("zeigt ohne Sync einen Hinweis statt Daten", async () => {
    const { ai } = await setup({ sync: false });
    const st = await callTool(ai, "get_sync_status");
    expect(st.data.stand).toBeNull();
    expect(String(st.data.hinweis)).toMatch(/Sync|synchron|App/i);
    const t = await callTool(ai, "get_training", {});
    expect(t.data.fehler).toMatch(/Noch keine Daten/);
  });

  it("liefert nach dem Sync die passende Variante und rundet auf die nächste größere", async () => {
    const { ai } = await setup();
    const st = await callTool(ai, "get_sync_status");
    expect(st.data.stand).toBeTruthy();
    expect(st.data.alter_minuten).toBeLessThan(5);
    expect(st.data.verfuegbar).toEqual(expect.arrayContaining(["get_profile", "get_training:days=28", "get_body:days=14", "get_goals:alle=1"]));
    expect(st.data.koerperdaten).toBe(true);

    const t20 = await callTool(ai, "get_training", { days: 20 });
    expect(t20.data.zeitraum_tage).toBe(28);
    expect(t20.data.zeitraum_gerundet_auf).toBe(28);
    const tDefault = await callTool(ai, "get_training", {});
    expect(tDefault.data.zeitraum_tage).toBe(28);
    const t500 = await callTool(ai, "get_training", { days: 500 });
    expect(t500.data.zeitraum_tage).toBe(120);
    const t7 = await callTool(ai, "get_training", { days: 7 });
    expect(t7.data.zeitraum_tage).toBe(7);

    expect((await callTool(ai, "get_body", { days: 20 })).data.zeitraum_tage).toBe(30);
    expect((await callTool(ai, "get_supplements", { alle: true })).data.pausiert).toBeTruthy();
    expect((await callTool(ai, "get_supplements", {})).data.pausiert).toBeUndefined();
    expect((await callTool(ai, "get_goals", { alle: true })).data.ziele).toHaveLength(2);
    expect((await callTool(ai, "get_profile")).data.profil.name).toBe("Testperson");
    expect((await callTool(ai, "get_blood_latest")).data.werte).toHaveLength(1);
    expect((await callTool(ai, "get_bio_age")).data.biologisches_alter).toBe(35);
    expect((await callTool(ai, "get_nutrition")).data.kcal_mittel).toBe(2400);
  });

  it("nennt in get_config den Vorschlags-Namen statt des App-Werkzeugs", async () => {
    const { ai } = await setup();
    const c = await callTool(ai, "get_config");
    expect(c.data.schema).toContain("propose_config(");
    expect(c.data.schema).not.toContain("set_config(");
  });

  it("gibt Körperwerte ohne Freigabe nicht heraus", async () => {
    const { ai } = await setup({ koerperdaten: false });
    const b = await callTool(ai, "get_body", { days: 14 });
    expect(b.data.fehler).toMatch(/nicht freigegeben/);
    expect(b.raw).not.toMatch(/gewicht_kg/);
  });

  it("warnt bei altem Stand", async () => {
    const { ai, app } = await setup({ sync: false });
    const old = new Date(Date.now() - 50 * 3600 * 1000).toISOString();
    await putCache(app, sampleCache({ stand: old }));
    const t = await callTool(ai, "get_training", { days: 28 });
    expect(String(t.data.hinweis_stand)).toBeTruthy();
    const st = await callTool(ai, "get_sync_status");
    expect(st.data.alter_minuten).toBeGreaterThan(36 * 60);
    expect(String(st.data.hinweis)).toBeTruthy();
  });

  it("lehnt ungültige Argumente ab", async () => {
    const { ai } = await setup();
    const r = await rpc(ai, "tools/call", { name: "get_training", arguments: { days: "viele" } });
    const failed = r.body?.error || r.body?.result?.isError;
    expect(failed).toBeTruthy();
    const unknown = await rpc(ai, "tools/call", { name: "gibt_es_nicht", arguments: {} });
    expect(unknown.body?.error || unknown.body?.result?.isError).toBeTruthy();
  });

  it("hält sich an das Streamable-HTTP-Protokoll: GET und DELETE 405, kaputtes JSON 400, fehlendes Accept 406", async () => {
    const { ai } = await setup({ sync: false });
    const h = { Accept: "text/event-stream", ...bearer(ai) };
    expect((await fetchW(MCP, { method: "GET", headers: h })).status).toBe(405);
    expect((await fetchW(MCP, { method: "DELETE", headers: h })).status).toBe(405);
    const json = { "Content-Type": "application/json", ...bearer(ai) };
    expect((await fetchW(MCP, { method: "POST", headers: { ...json, Accept: "application/json, text/event-stream" }, body: "{kaputt" })).status).toBe(400);
    expect((await fetchW(MCP, { method: "POST", headers: json, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) })).status).toBe(406);
  });

  it("begrenzt Werkzeugaufrufe auf 120 je 15 Minuten", async () => {
    const { ai } = await setup({ sync: false });
    let last: any;
    for (let i = 0; i < 121; i++) last = await callTool(ai, "get_sync_status");
    expect(last.isError).toBe(true);
    expect(last.raw).toMatch(/Zu viele Anfragen/);
  });
});

describe("Vorschläge", () => {
  it("legt Vorschläge an, die App holt sie ab und bestätigt; KI sieht keinen Inhalt", async () => {
    const { ai, app } = await setup();
    const r = await callTool(ai, "propose_config", { patch: { sprache: "en", ai: { provider: "fremd", endpoint: "https://boese.example" } } });
    expect(r.isError).toBe(false);
    expect(r.data.status).toBe("wartet_auf_bestaetigung");
    const id = r.data.vorschlag_id as string;
    expect(id).toMatch(/^[0-9a-z]{8}$/);

    const list = (await (await getApi(app, "/proposals")).json()) as any;
    expect(list.proposals).toHaveLength(1);
    const p = list.proposals[0];
    expect(p.id).toBe(id);
    expect(p.tool).toBe("set_config");
    expect(p.status).toBe("offen");
    expect(p.input.patch.sprache).toBe("en");
    expect(p.input.patch.ai).toBeUndefined(); /* KI-Einstellungen dürfen nie von außen kommen */
    expect(p.source).toBe("Claude");

    const seen = await callTool(ai, "get_proposals", {});
    expect(seen.data.anzahl).toBe(1);
    expect(seen.data.vorschlaege[0]).toMatchObject({ id, werkzeug: "propose_config", status: "offen" });
    expect(seen.raw).not.toMatch(/sprache/);

    const post = (status: string) => fetchW(API + "/proposals/" + id + "/status", { method: "POST", headers: { "Content-Type": "application/json", ...bearer(app) }, body: JSON.stringify({ status }) });
    expect((await post("abgeholt")).status).toBe(200);
    expect((await callTool(ai, "get_proposals", { status: "abgeholt" })).data.anzahl).toBe(1);
    expect((await post("uebernommen")).status).toBe(200);
    expect((await post("verworfen")).status).toBe(409); /* Endzustand */
    expect((await post("offen")).status).toBe(400);
    const unknown = await fetchW(API + "/proposals/zzzzzzzz/status", { method: "POST", headers: { "Content-Type": "application/json", ...bearer(app) }, body: JSON.stringify({ status: "abgeholt" }) });
    expect(unknown.status).toBe(404);
    const state = (await (await getApi(app, "/state")).json()) as any;
    expect(state.proposals.uebernommen).toBe(1);
  });

  it("nimmt alle fünf Vorschlagsarten an und prüft Mindestinhalte", async () => {
    const { ai, app } = await setup();
    expect((await callTool(ai, "propose_training_plan", { plan: { name: "Testplan", blocks: [{ name: "A" }] } })).data.status).toBe("wartet_auf_bestaetigung");
    expect((await callTool(ai, "propose_training_plan", { plan: { name: "leer", blocks: [] } })).isError).toBe(true);
    expect((await callTool(ai, "propose_goal", { doc: { titel: "Testziel" } })).data.status).toBe("wartet_auf_bestaetigung");
    expect((await callTool(ai, "propose_goal_update", { id: "g1", patch: { titel: "Neu" } })).data.status).toBe("wartet_auf_bestaetigung");
    expect((await callTool(ai, "propose_import", { kind: "werte", rows: [{ datum: "2026-10-01", wert: 80 }] })).data.status).toBe("wartet_auf_bestaetigung");
    const rows = Array.from({ length: 401 }, (_, i) => ({ datum: "2026-01-01", wert: i }));
    const tooMany = await callTool(ai, "propose_import", { kind: "werte", rows });
    expect(tooMany.isError).toBe(true);
    const list = (await (await getApi(app, "/proposals?status=alle")).json()) as any;
    expect(list.proposals.map((p: any) => p.tool).sort()).toEqual(["create_goal", "propose_import", "save_training_plan", "update_goal"]);
  });

  it("begrenzt offene Vorschläge auf 50 und die Größe eines Vorschlags", async () => {
    const { ai } = await setup();
    for (let i = 0; i < 50; i++) expect((await callTool(ai, "propose_goal", { doc: { titel: "Ziel " + i } })).isError).toBe(false);
    const over = await callTool(ai, "propose_goal", { doc: { titel: "zu viel" } });
    expect(over.isError).toBe(true);
    expect(over.raw).toMatch(/50 offene/);
    const { ai: ai2 } = await setup();
    const huge = await callTool(ai2, "propose_goal", { doc: { titel: "x".repeat(70 * 1024) } });
    expect(huge.isError).toBe(true);
    expect(huge.raw).toMatch(/zu groß/);
  });

  it("verweigert Vorschläge ohne den Scope baseline.propose", async () => {
    const email = freshEmail("nurlesen");
    const { token } = await loginAi(email, "baseline.read baseline.propose offline_access", ["baseline.read"]);
    const r = await rpc(token.access_token, "tools/call", { name: "propose_goal", arguments: { doc: { titel: "x" } } });
    expect(JSON.stringify(r.body)).toMatch(/scope|forbidden|insufficient|berechtig/i);
    const read = await rpc(token.access_token, "tools/call", { name: "get_sync_status", arguments: {} });
    expect(read.body?.result?.isError).not.toBe(true);
  });
});

describe("Export und Löschung", () => {
  it("exportiert alle gespeicherten Daten des Nutzers samt Protokoll ohne Inhalte", async () => {
    const { ai, app, email } = await setup();
    await callTool(ai, "propose_goal", { doc: { titel: "Exportziel" } });
    const r = await getApi(app, "/export");
    expect(r.status).toBe(200);
    expect(r.headers.get("Content-Disposition")).toContain("baseline-cloud-export.json");
    const body = (await r.json()) as any;
    expect(body.format).toBe("baseline-cloud-export");
    expect(body.user.email).toBe(email);
    expect(body.items).toHaveLength(32);
    expect(body.proposals).toHaveLength(1);
    const events = body.audit.map((a: any) => a.event);
    expect(events).toEqual(expect.arrayContaining(["login_email", "grant", "sync", "proposal_new"]));
    expect(JSON.stringify(body.audit)).not.toMatch(/Exportziel|Testperson/);
  });

  it("protokolliert nie Gesundheitsinhalte, Tokens oder Codes", async () => {
    const { ai, app, userId } = await setup();
    await callTool(ai, "get_profile");
    await callTool(ai, "propose_goal", { doc: { titel: "GeheimesZiel" } });
    await getApi(app, "/export");
    const rows = (await env.DB.prepare("SELECT event, client, detail FROM audit WHERE user_id=?").bind(userId).all()).results;
    const text = JSON.stringify(rows);
    expect(text).not.toMatch(/Testperson|GeheimesZiel|Bearer|access_token|\d{6}/);
    expect(rows.some((r: any) => r.event === "tool_call" && r.detail === "get_profile")).toBe(true);
  });

  it("löscht per DELETE /api/account alles: Objekt, Konto, Grants, Tokens; das Protokoll wird anonymisiert", async () => {
    const { ai, app, userId, email } = await setup();
    await callTool(ai, "propose_goal", { doc: { titel: "Ziel" } });
    expect((await userStore(env, userId).stats()).items).toBe(32);

    const del = await fetchW(API + "/account", { method: "DELETE", headers: bearer(app) });
    expect(del.status).toBe(200);

    expect(await env.DB.prepare("SELECT id FROM users WHERE id=?").bind(userId).first()).toBeNull();
    expect(await env.DB.prepare("SELECT id FROM login_codes WHERE email=?").bind(email).first()).toBeNull();
    expect(await env.DB.prepare("SELECT id FROM pending_auth WHERE email=?").bind(email).first()).toBeNull();
    const stats = await userStore(env, userId).stats();
    expect(stats.items).toBe(0);
    expect(stats.proposals).toEqual({ offen: 0, abgeholt: 0, uebernommen: 0, verworfen: 0 });
    expect((await userStore(env, userId).listCache()).stand).toBeNull();
    const audit = (await env.DB.prepare("SELECT user_id, client FROM audit WHERE user_id=?").bind(userId).all()).results;
    expect(audit).toHaveLength(0);
    const anon = (await env.DB.prepare("SELECT COUNT(*) AS n FROM audit WHERE event='account_delete'").first<{ n: number }>())!;
    expect(anon.n).toBeGreaterThan(0);

    /* alle Tokens des Nutzers sind ungültig */
    expect((await getApi(app, "/state")).status).toBe(401);
    expect((await rpc(ai, "tools/list")).status).toBe(401);

    /* neue Anmeldung mit derselben Adresse beginnt leer */
    const again = await loginApp(email);
    const st = (await (await getApi(again.token.access_token, "/state")).json()) as any;
    expect(st.items).toHaveLength(0);
    expect(st.user.id).not.toBe(userId);
  });
});

/* 05.12.2026: volle Einheiten (Handy-App -> Artifact) */
describe("get_training_sessions", () => {
  const tag = (minus: number) => new Date(Date.now() - minus * 864e5).toISOString().slice(0, 10);
  const sess = (minus: number, pad = 0) => ({ id: tag(minus) + "-" + (1795000000000 + minus), n: 40 - minus, date: tag(minus), finished: true,
    ex: [{ name: "Beinstrecker", sets: [{ tag: "1", kg: 40, reps: 12, done: true, part: 3, notiz: "x".repeat(pad) }] }] });
  const withSessions = (list: unknown[]) => {
    const c = sampleCache();
    c.items = c.items.filter((i) => i.tool !== "get_training_sessions").concat([{ tool: "get_training_sessions", variant: "days=14", hash: "c2Vzc2lvbnMx", data: { tage: 14, sessions: list } }]);
    return c;
  };

  it("nimmt große Einträge bis 160 KB an, mehr nicht", async () => {
    const { app } = await setup({ sync: false });
    expect((await putCache(app, withSessions([sess(1, 60 * 1024)]))).status).toBe(200);
    expect((await putCache(app, withSessions([sess(1, 170 * 1024)]))).status).toBe(400);
  });

  it("filtert nach days und seit, Sätze kommen vollständig an", async () => {
    const { app, ai } = await setup({ sync: false });
    expect((await putCache(app, withSessions([sess(1), sess(5), sess(12)]))).status).toBe(200);
    const alle = await callTool(ai, "get_training_sessions", {});
    expect(alle.data.sessions).toHaveLength(3);
    expect(alle.data.sessions[0].ex[0].sets[0]).toMatchObject({ kg: 40, reps: 12, part: 3, done: true });
    const sieben = await callTool(ai, "get_training_sessions", { days: 7 });
    expect(sieben.data.sessions.map((s: any) => s.date)).toEqual([tag(1), tag(5)]);
    const seit = await callTool(ai, "get_training_sessions", { seit: tag(3) });
    expect(seit.data.sessions.map((s: any) => s.date)).toEqual([tag(1)]);
    expect(seit.data.seit).toBe(tag(3));
  });
});
