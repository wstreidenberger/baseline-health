/* Stufe 2 über die echte Schnittstelle (Worker, Durable Object, D1): neue Lese-Werkzeuge mit Cache-Varianten, Körperwerte-Freigabe,
   Vorschläge mit propose_entry (Scope, Grenzen, Status-Übergänge, Doppelte), Guardrail-Texte in tools/list. Alle Daten sind synthetisch. */
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import defs from "../../src/tools/defs.json";
import { userStore } from "../../src/do/user-store";
import { ENTRIES } from "../../src/mcp/server";
import { KOERPER_TOOLS, TOOL_SPECS, VARIANT_COUNT } from "../../src/tools/variants";
import { API, bearer, callTool, fetchW, freshEmail, getApi, loginAi, loginApp, putCache, rpc, sampleCache } from "../helpers";

const DEFS = defs as { name: string; description: string; mutates: boolean }[];
const today = () => new Date().toISOString().slice(0, 10);

async function setup(opts: { koerperdaten?: boolean; sync?: boolean } = {}) {
  const email = freshEmail("st2");
  const app = await loginApp(email);
  const ai = await loginAi(email);
  if (opts.sync !== false) {
    const r = await putCache(app.token.access_token, sampleCache({ koerperdaten: opts.koerperdaten ?? true }));
    expect(r.status).toBe(200);
  }
  const state = (await (await getApi(app.token.access_token, "/state")).json()) as any;
  return { email, app: app.token.access_token, ai: ai.token.access_token, userId: state.user.id as string };
}
/** Ablehnung durch die Schemaprüfung (JSON-RPC-Fehler) oder als Werkzeugfehler */
const failed = (r: { body: any }): boolean => !!(r.body?.error || r.body?.result?.isError);
const proposals = async (app: string, status = "alle") => ((await (await getApi(app, "/proposals?status=" + status)).json()) as any).proposals as any[];
const setStatus = (app: string, id: string, status: string) =>
  fetchW(API + "/proposals/" + id + "/status", { method: "POST", headers: { "Content-Type": "application/json", ...bearer(app) }, body: JSON.stringify({ status }) });

describe("Fixture", () => {
  it("deckt genau die erlaubten (Werkzeug, Variante)-Paare ab", () => {
    const pairs = sampleCache().items.map((i) => i.tool + "|" + i.variant).sort();
    const allowed = Object.entries(TOOL_SPECS).flatMap(([t, s]) => s.variants.map((v) => t + "|" + v)).sort();
    expect(pairs).toEqual(allowed);
    expect(pairs).toHaveLength(VARIANT_COUNT);
    expect(pairs.length).toBeLessThanOrEqual(40);
  });
});

describe("Lese-Werkzeuge der Stufe 2", () => {
  it("zeigt die neuen Auswertungen unter get_sync_status", async () => {
    const { ai } = await setup();
    const st = await callTool(ai, "get_sync_status");
    expect(st.data.verfuegbar).toHaveLength(VARIANT_COUNT);
    expect(st.data.verfuegbar).toEqual(expect.arrayContaining([
      "get_wellbeing:days=14", "get_wellbeing:days=30", "get_intake:days=30", "get_injections:days=90", "get_experiments", "get_longevity",
      "get_measurements:art=gewicht", "get_measurements:art=blutdruck", "get_measurements:art=griffkraft", "get_measurements:art=vo2max", "get_measurements:art=kz", "get_measurements:art=taille", "get_notes:days=30",
    ]));
  });

  it("liefert get_wellbeing mit Rundung auf 14 oder 30 Tage", async () => {
    const { ai } = await setup();
    const d = await callTool(ai, "get_wellbeing", {});
    expect(d.data.tage).toBe(14);
    expect(d.data.zeitraum_gerundet_auf).toBe(14);
    expect(d.data.eintraege).toHaveLength(3);
    expect(d.data.morgen_check[0].kss).toBe(3);
    const w = await callTool(ai, "get_wellbeing", { days: 20 });
    expect(w.data.tage).toBe(30);
    expect(w.data.zeitraum_gerundet_auf).toBe(30);
    expect(w.data.anzahl).toBe(5);
    expect((await callTool(ai, "get_wellbeing", { days: 999 })).data.zeitraum_gerundet_auf).toBe(30);
    expect(w.data.stand).toBeTruthy();
  });

  it("liefert get_intake, get_injections und get_notes aus ihrer einzigen Variante und nennt den Zeitraum", async () => {
    const { ai } = await setup();
    for (const days of [undefined, 7, 30]) {
      const i = await callTool(ai, "get_intake", days ? { days } : {});
      expect(i.data.zeitraum_gerundet_auf).toBe(30);
      expect(i.data.adhaerenz_30t).toBe(91);
      expect(i.data.tage).toHaveLength(2);
    }
    const inj = await callTool(ai, "get_injections", { days: 30 });
    expect(inj.data.zeitraum_gerundet_auf).toBe(90);
    expect(inj.data.anzahl).toBe(2);
    expect(inj.data.faellig[0].praeparat).toBe("Testpräparat");
    const n = await callTool(ai, "get_notes", {});
    expect(n.data.zeitraum_gerundet_auf).toBe(30);
    expect(n.data.notizen).toHaveLength(2);
  });

  it("liefert get_experiments und filtert nach status", async () => {
    const { ai } = await setup();
    const all = await callTool(ai, "get_experiments", {});
    expect(all.data.anzahl).toBe(2);
    expect(all.data.zeitraum_gerundet_auf).toBeUndefined();
    const run = await callTool(ai, "get_experiments", { status: "laeuft" });
    expect(run.data.anzahl).toBe(1);
    expect(run.data.experimente.map((e: any) => e.id)).toEqual(["exp1"]);
    expect(run.data.filter_status).toBe("laeuft");
    expect((await callTool(ai, "get_experiments", { status: "geplant" })).data.experimente).toEqual([]);
    expect(failed(await rpc(ai, "tools/call", { name: "get_experiments", arguments: { status: "unbekannt" } }))).toBe(true);
  });

  it("liefert get_longevity", async () => {
    const { ai } = await setup();
    const l = await callTool(ai, "get_longevity");
    expect(l.data.vo2max.wert).toBe(45);
    expect(l.data.griffkraft.rechts_kg).toBe(44);
  });

  it("liefert get_measurements je Messart mit festem Zeitraum von 90 Tagen", async () => {
    const { ai } = await setup();
    const g = await callTool(ai, "get_measurements", { art: "gewicht" });
    expect(g.data).toMatchObject({ art: "gewicht", anzahl: 2, zeitraum_gerundet_auf: 90 });
    expect((await callTool(ai, "get_measurements", { art: "gewicht", days: 7 })).data.zeitraum_gerundet_auf).toBe(90);
    const bd = (await callTool(ai, "get_measurements", { art: "blutdruck" })).data;
    expect(bd).toMatchObject({ format: 2, anzahl: 1, gezeigt: 1, felder: ["zeit", "sys", "dia", "puls", "quelle"] });
    expect(bd.werte[0].slice(0, 4)).toEqual(["2026-10-29T07:30:14", 120, 78, 60]);
    expect((await callTool(ai, "get_measurements", { art: "griffkraft" })).data.werte[0].links_kg).toBe(42);
    expect((await callTool(ai, "get_measurements", { art: "vo2max" })).data.werte[0].wert).toBe(45);
    /* taille und koerperzusammensetzung liegen als art=taille und art=kz im Cache */
    expect((await callTool(ai, "get_measurements", { art: "taille" })).data).toMatchObject({ art: "taille", zeitraum_gerundet_auf: 90 });
    expect((await callTool(ai, "get_measurements", { art: "taille" })).data.werte[0].taille_cm).toBe(88);
    const kz = await callTool(ai, "get_measurements", { art: "koerperzusammensetzung" });
    expect(kz.data.art).toBe("koerperzusammensetzung");
    expect(kz.data.werte[0].koerperfett_pct).toBe(18);
    /* fehlt der Eintrag (älterer Stand der App), sagt der Server klar, was zu tun ist */
    const { ai: ai2, app: app2 } = await setup({ sync: false });
    await putCache(app2, sampleCache({ items: sampleCache().items.filter((i) => i.variant !== "art=taille") }));
    const miss = await callTool(ai2, "get_measurements", { art: "taille" });
    expect(miss.data.fehler).toMatch(/noch nichts auf dem Server/);
    expect(miss.data.fehler).toMatch(/gewicht, blutdruck, griffkraft, vo2max, koerperzusammensetzung, taille/);
    /* art ist Pflicht und eine Aufzählung */
    expect(failed(await rpc(ai, "tools/call", { name: "get_measurements", arguments: {} }))).toBe(true);
    expect(failed(await rpc(ai, "tools/call", { name: "get_measurements", arguments: { art: "puls" } }))).toBe(true);
  });

  it("warnt bei altem Stand auch bei den neuen Werkzeugen", async () => {
    const { ai, app } = await setup({ sync: false });
    await putCache(app, sampleCache({ stand: new Date(Date.now() - 50 * 3600 * 1000).toISOString() }));
    for (const [name, args] of [["get_notes", {}], ["get_wellbeing", {}], ["get_experiments", {}], ["get_measurements", { art: "gewicht" }]] as const) {
      expect(String((await callTool(ai, name, args)).data.hinweis_stand), name).toMatch(/36 Stunden/);
    }
  });

  it("sagt ohne Sync, was zu tun ist", async () => {
    const { ai } = await setup({ sync: false });
    for (const [name, args] of [["get_wellbeing", {}], ["get_intake", {}], ["get_injections", {}], ["get_experiments", {}], ["get_longevity", {}], ["get_measurements", { art: "gewicht" }], ["get_notes", {}]] as const) {
      expect((await callTool(ai, name, args)).data.fehler, name).toMatch(/Noch keine Daten/);
    }
  });
});

describe("Körperwerte der Stufe 2", () => {
  const koerperCalls = [["get_body", { days: 14 }], ["get_wellbeing", {}], ["get_longevity", {}], ["get_measurements", { art: "gewicht" }]] as const;

  it("gibt ohne Freigabe nichts davon heraus und speichert es nicht", async () => {
    const { ai, app, userId } = await setup({ koerperdaten: false });
    for (const [name, args] of koerperCalls) {
      const r = await callTool(ai, name, args);
      expect(r.data.fehler, name).toMatch(/nicht freigegeben/);
      expect(r.raw, name).not.toMatch(/Testsymptom|koerperfett_pct|gewicht_kg|"sys"|vo2max/);
    }
    /* alles andere bleibt verfügbar */
    for (const [name, args] of [["get_intake", {}], ["get_injections", {}], ["get_experiments", {}], ["get_notes", {}]] as const) expect((await callTool(ai, name, args)).data.fehler, name).toBeUndefined();
    const st = (await (await getApi(app, "/state")).json()) as any;
    expect(st.items).toHaveLength(VARIANT_COUNT - 13);
    expect(st.items.some((i: any) => KOERPER_TOOLS.includes(i.tool))).toBe(false);
    const cache = await userStore(env, userId).listCache();
    expect(cache.items.some((i) => KOERPER_TOOLS.includes(i.tool))).toBe(false);
    expect(cache.koerperdaten).toBe(false);
  });

  it("verwirft die Körperwerte beim Sync ohne Freigabe und meldet die Zahl", async () => {
    const { app } = await setup({ sync: false });
    const r = (await (await putCache(app, sampleCache({ koerperdaten: false }))).json()) as any;
    expect(r).toMatchObject({ ok: true, stored: 19, dropped: 13, removed: 0 });
  });

  it("entfernt Körperwerte, sobald die Freigabe zurückgenommen wird", async () => {
    const { ai, app } = await setup({ koerperdaten: true });
    expect((await callTool(ai, "get_wellbeing", {})).data.eintraege).toHaveLength(3);
    const r = (await (await putCache(app, sampleCache({ koerperdaten: false }))).json()) as any;
    expect(r).toMatchObject({ stored: 19, removed: 13, dropped: 13 });
    expect((await callTool(ai, "get_wellbeing", {})).data.fehler).toMatch(/nicht freigegeben/);
    expect((await callTool(ai, "get_measurements", { art: "gewicht" })).data.fehler).toMatch(/nicht freigegeben/);
    expect((await callTool(ai, "get_notes", {})).data.notizen).toHaveLength(2);
  });
});

describe("Sync-API und neue Paare", () => {
  it("nimmt alle 32 Paare an und lehnt nicht erlaubte ab", async () => {
    const { app } = await setup({ sync: false });
    const ok = await putCache(app, sampleCache());
    expect(((await ok.json()) as any).stored).toBe(VARIANT_COUNT);
    const item = (tool: string, variant: string) => ({ tool, variant, hash: "abcdef0123456789", data: { a: 1 } });
    for (const [tool, variant] of [["get_measurements", "art=koerperzusammensetzung"], ["get_measurements", "days=90"], ["get_wellbeing", "days=7"], ["get_notes", "days=7"], ["get_experiment", "-"], ["get_reminders", "-"], ["get_intake", "-"]]) {
      expect((await putCache(app, sampleCache({ items: [item(tool, variant)] }))).status, tool + ":" + variant).toBe(400);
    }
    /* der Zustand blieb unverändert */
    const st = (await (await getApi(app, "/state")).json()) as any;
    expect(st.items).toHaveLength(VARIANT_COUNT);
  });

  it("bleibt unter den Grenzen: 32 Einträge zu je 6 KB passen in 512 KB", async () => {
    const { app } = await setup({ sync: false });
    const big = sampleCache({ items: sampleCache().items.map((i) => ({ ...i, data: { ...(i.data as object), fuell: "x".repeat(6000) } })) });
    const body = JSON.stringify(big);
    expect(body.length).toBeLessThan(512 * 1024);
    expect(((await (await putCache(app, body)).json()) as any).stored).toBe(VARIANT_COUNT);
  });
});

describe("propose_entry", () => {
  const VALID: Record<string, Record<string, unknown>> = {
    wellbeing: { datum: today(), werte: { energie: 4, stress: 2 }, symptome: [{ tag: "Testsymptom", staerke: 1 }], notiz: "Testnotiz", morgen: { kss: 3, erholt: 4, qualitaet: 4 } },
    intake: { datum: today(), zeit: "Morgens", items: ["Testmittel A"], genommen: true },
    injection: { datum: today(), praeparat: "Testpräparat", dosis_mg: 10, stelle: "Bauch links", zeit: "08:00" },
    measurement: { datum: today(), art: "gewicht", wert: 80.5 },
    note: { datum: today(), text: "Testnotiz", bezug: "exp1" },
    meal: { datum: today(), items: [{ name: "Haferflocken", menge_text: "50 g" }], mahlzeit: "Frühstück" },
    set: { datum: today(), uebung: "Testübung", kg: 20, wdh: 8 },
    day: { datum: today(), ausgelassen: ["abend"], extra: [{ name: "Apfel" }] },
    session: { datum: today(), uebungen: [{ name: "Testübung", saetze: [{ kg: 20, wdh: 8 }, { kg: 20, wdh: 7 }] }], loc: "gym" },
    eeg_night: { datum: today(), start: "23:10", ende: "07:05", tief_min: 50, rem_min: 100, leicht_min: 280, wach_min: 40 },
  };
  const note = (text: string, extra: Record<string, unknown> = {}) => ({ art: "note", input: { text, ...extra } });

  it("steht mit Hinweisen in tools/list: nicht schreibgeschützt, Vorschlag, Arztvorbehalt", async () => {
    const { ai } = await setup({ sync: false });
    const tools = (await rpc(ai, "tools/list")).body.result.tools as any[];
    const t = tools.find((x) => x.name === "propose_entry");
    expect(t).toBeTruthy();
    expect(t.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: false });
    expect(t.inputSchema.required).toEqual(["art", "input"]);
    expect(t.inputSchema.properties.art.enum.slice().sort()).toEqual(Object.keys(ENTRIES).sort());
    expect(t.description).toMatch(/^VORSCHLAG/);
    expect(t.description).toMatch(/Selbst erfasste Daten/);
    expect(t.description).toMatch(/Arztvorbehalt/);
    expect(t.description).toMatch(/nie Empfohlenes/);
  });

  it("legt für jede der zehn Arten einen Vorschlag mit dem Namen des log_*-Werkzeugs und der Herkunft an", async () => {
    const { ai, app } = await setup({ sync: false }); /* braucht keinen Cache */
    const ids: Record<string, string> = {};
    for (const art of Object.keys(ENTRIES)) {
      const r = await callTool(ai, "propose_entry", { art, input: VALID[art] });
      expect(r.isError, art + " " + r.raw).toBe(false);
      expect(r.data.status).toBe("wartet_auf_bestaetigung");
      expect(r.data.vorschlag_id).toMatch(/^[0-9a-z]{8}$/);
      expect(r.data.art).toBe(art);
      expect(r.data.hinweis).toMatch(/erst nach dem Übernehmen/);
      ids[art] = r.data.vorschlag_id;
    }
    const list = await proposals(app, "offen");
    expect(list).toHaveLength(10);
    for (const art of Object.keys(ENTRIES)) {
      const p = list.find((x) => x.id === ids[art]);
      expect(p, art).toBeTruthy();
      expect(p.tool).toBe(ENTRIES[art].appTool);
      expect(p.input).toEqual(VALID[art]);
      expect(p.source).toBe("Claude");
      expect(p.status).toBe("offen");
      expect(new Date(p.created).getTime()).toBeGreaterThan(Date.now() - 60000);
    }
    expect(list.map((p) => p.tool).sort()).toEqual(["add_note", "log_day", "log_eeg_night", "log_injection", "log_intake", "log_meal", "log_measurement", "log_session", "log_set", "log_wellbeing"]);
  });

  it("zeigt der KI in get_proposals Art und Status, nie den Inhalt", async () => {
    const { ai } = await setup({ sync: false });
    await callTool(ai, "propose_entry", note("GEHEIMNOTIZ-4711"));
    await callTool(ai, "propose_entry", { art: "measurement", input: { art: "gewicht", wert: 77.7 } });
    await callTool(ai, "propose_goal", { doc: { titel: "Testziel" } });
    const seen = await callTool(ai, "get_proposals", {});
    expect(seen.data.anzahl).toBe(3);
    const byTool = Object.fromEntries(seen.data.vorschlaege.map((v: any) => [v.art ?? v.werkzeug, v]));
    expect(byTool.note).toMatchObject({ werkzeug: "propose_entry", status: "offen", von: "Claude" });
    expect(byTool.measurement.werkzeug).toBe("propose_entry");
    expect(byTool.propose_goal.art).toBeUndefined();
    expect(seen.raw).not.toMatch(/GEHEIMNOTIZ|77\.7/);
  });

  it("durchläuft die Status-Übergänge: offen, abgeholt, übernommen oder verworfen sind endgültig", async () => {
    const { ai, app } = await setup({ sync: false });
    const a = (await callTool(ai, "propose_entry", note("Eins"))).data.vorschlag_id as string;
    const b = (await callTool(ai, "propose_entry", note("Zwei"))).data.vorschlag_id as string;
    expect((await setStatus(app, a, "abgeholt")).status).toBe(200);
    expect((await proposals(app, "offen")).map((p) => p.id)).toEqual([b]);
    expect((await callTool(ai, "get_proposals", { status: "abgeholt" })).data.vorschlaege[0]).toMatchObject({ id: a, art: "note" });
    expect((await setStatus(app, a, "uebernommen")).status).toBe(200);
    expect((await setStatus(app, a, "uebernommen")).status).toBe(200); /* gleicher Zustand ist in Ordnung */
    expect((await setStatus(app, a, "verworfen")).status).toBe(409);
    expect((await setStatus(app, a, "abgeholt")).status).toBe(409);
    expect((await setStatus(app, a, "offen")).status).toBe(400);
    /* direkt verwerfen ohne Abholen */
    expect((await setStatus(app, b, "verworfen")).status).toBe(200);
    expect((await setStatus(app, b, "uebernommen")).status).toBe(409);
    expect((await callTool(ai, "get_proposals", { status: "uebernommen" })).data.anzahl).toBe(1);
    expect((await callTool(ai, "get_proposals", { status: "verworfen" })).data.vorschlaege[0]).toMatchObject({ id: b, werkzeug: "propose_entry" });
    expect((await callTool(ai, "get_proposals", { status: "offen" })).data.anzahl).toBe(0);
    const state = (await (await getApi(app, "/state")).json()) as any;
    expect(state.proposals).toMatchObject({ offen: 0, abgeholt: 0, uebernommen: 1, verworfen: 1 });
    expect((await setStatus(app, "zzzzzzzz", "abgeholt")).status).toBe(404);
  });

  it("legt denselben Eintrag nicht doppelt an, solange er wartet", async () => {
    const { ai, app } = await setup({ sync: false });
    const first = await callTool(ai, "propose_entry", note("Doppelt"));
    const again = await callTool(ai, "propose_entry", note("Doppelt"));
    expect(again.data.vorschlag_id).toBe(first.data.vorschlag_id);
    expect(again.data.hinweis).toMatch(/kein zweiter/);
    expect(await proposals(app)).toHaveLength(1);
    /* anderer Inhalt oder andere Art: neuer Vorschlag */
    expect((await callTool(ai, "propose_entry", note("Doppelt", { bezug: "x" }))).data.vorschlag_id).not.toBe(first.data.vorschlag_id);
    /* abgeholt wartet noch auf die Bestätigung: weiter dieselbe Kennung */
    await setStatus(app, first.data.vorschlag_id, "abgeholt");
    expect((await callTool(ai, "propose_entry", note("Doppelt"))).data.vorschlag_id).toBe(first.data.vorschlag_id);
    expect(await proposals(app)).toHaveLength(2);
    /* nach der Entscheidung ist ein erneuter Vorschlag wieder ein neuer */
    await setStatus(app, first.data.vorschlag_id, "uebernommen");
    const fresh = await callTool(ai, "propose_entry", note("Doppelt"));
    expect(fresh.data.vorschlag_id).not.toBe(first.data.vorschlag_id);
    expect(await proposals(app)).toHaveLength(3);
  });

  it("verweigert den Vorschlag ohne den Scope baseline.propose und speichert nichts", async () => {
    const email = freshEmail("nurlesen");
    const app = await loginApp(email);
    const { token } = await loginAi(email, "baseline.read baseline.propose offline_access", ["baseline.read"]);
    const r = await rpc(token.access_token, "tools/call", { name: "propose_entry", arguments: note("Nicht erlaubt") });
    expect(JSON.stringify(r.body)).toMatch(/scope|forbidden|insufficient|berechtig/i);
    expect(r.body?.result?.isError === true || r.body?.error || r.status === 403).toBeTruthy();
    expect(await proposals(app.token.access_token)).toHaveLength(0);
    /* Lesen geht weiter */
    expect((await rpc(token.access_token, "tools/call", { name: "get_proposals", arguments: {} })).body?.result?.isError).not.toBe(true);
  });

  it("nimmt kein App-Token und keinen Aufruf ohne Anmeldung an", async () => {
    const { app } = await setup({ sync: false });
    const r = await rpc(app, "tools/call", { name: "propose_entry", arguments: note("x") });
    expect([401, 403]).toContain(r.status);
    const none = await rpc("kein-token", "tools/call", { name: "propose_entry", arguments: note("x") });
    expect(none.status).toBe(401);
  });

  it("meldet Fehler verständlich und legt dann nichts an", async () => {
    const { ai, app } = await setup({ sync: false });
    const fail = async (args: Record<string, unknown>) => {
      const r = await callTool(ai, "propose_entry", args);
      expect(r.isError, JSON.stringify(args)).toBe(true);
      return r.raw;
    };
    expect(await fail({ art: "note", input: {} })).toMatch(/text fehlt/);
    expect(await fail({ art: "note", input: { text: "x", foo: 1 } })).toMatch(/Unbekannte Felder.*foo.*Erlaubt: .*text\*/);
    expect(await fail({ art: "wellbeing", input: { werte: { energie: 9 } } })).toMatch(/1 bis 5/);
    expect(await fail({ art: "measurement", input: { art: "groesse", wert: 180 } })).toMatch(/propose_config/);
    expect(await fail({ art: "measurement", input: { art: "blutdruck", sys: 70, dia: 90 } })).toMatch(/sys muss größer als dia/);
    expect(await fail({ art: "note", input: { text: "x", datum: "2999-01-01" } })).toMatch(/Zukunft/);
    expect(await fail({ art: "note", input: { text: "x", datum: "gestern" } })).toMatch(/JJJJ-MM-TT/);
    expect(await fail({ art: "intake", input: { zeit: 5 } })).toMatch(/zeit muss Text sein/);
    expect(failed(await rpc(ai, "tools/call", { name: "propose_entry", arguments: { art: "note", input: "Text statt Objekt" } }))).toBe(true);
    /* eine unbekannte Art lehnt schon die Schemaprüfung des Servers ab */
    const bogus = await rpc(ai, "tools/call", { name: "propose_entry", arguments: { art: "diagnose", input: { text: "x" } } });
    expect(failed(bogus)).toBe(true);
    const noInput = await rpc(ai, "tools/call", { name: "propose_entry", arguments: { art: "note" } });
    expect(failed(noInput)).toBe(true);
    expect(await proposals(app)).toHaveLength(0);
  });

  it("entfernt private Felder und lässt quelle nicht zu", async () => {
    const { ai, app } = await setup({ sync: false });
    const r = await callTool(ai, "propose_entry", { art: "note", input: { text: "Mit privatem Feld", _id: "../sessions/x", _sid: "boese" } });
    expect(r.isError).toBe(false);
    const p = (await proposals(app))[0];
    expect(p.input).toEqual({ text: "Mit privatem Feld" });
    expect((await callTool(ai, "propose_entry", { art: "note", input: { text: "y", quelle: "manuell" } })).isError).toBe(true);
  });

  it("begrenzt die Größe eines Eintrags auf 16 KB und die offenen Vorschläge auf 50", async () => {
    const { ai, app } = await setup({ sync: false });
    const symptome = Array.from({ length: 12 }, (_, i) => ({ tag: "t" + i, text: "y".repeat(1900) }));
    const big = await callTool(ai, "propose_entry", { art: "wellbeing", input: { symptome } });
    expect(big.isError).toBe(true);
    expect(big.raw).toMatch(/zu groß.*16 KB/);
    const long = await callTool(ai, "propose_entry", { art: "note", input: { text: "z".repeat(2001) } });
    expect(long.isError).toBe(true);
    for (let i = 0; i < 50; i++) expect((await callTool(ai, "propose_entry", note("Notiz " + i))).isError, "Notiz " + i).toBe(false);
    const over = await callTool(ai, "propose_entry", note("Notiz 51"));
    expect(over.isError).toBe(true);
    expect(over.raw).toMatch(/50 offene/);
    /* die 50 offenen zählen auch für andere Vorschläge; nach dem Verwerfen einer ist wieder Platz */
    expect((await callTool(ai, "propose_goal", { doc: { titel: "Ziel" } })).isError).toBe(true);
    const first = (await proposals(app, "offen"))[0];
    expect((await setStatus(app, first.id, "verworfen")).status).toBe(200);
    expect((await callTool(ai, "propose_entry", note("Notiz 51"))).isError).toBe(false);
  });

  it("protokolliert nur Art und Werkzeug, nie den Inhalt", async () => {
    const { ai, userId } = await setup({ sync: false });
    await callTool(ai, "propose_entry", note("GEHEIMNOTIZ-4711"));
    await callTool(ai, "propose_entry", { art: "measurement", input: { art: "gewicht", wert: 77.7 } });
    const rows = (await env.DB.prepare("SELECT event, client, detail FROM audit WHERE user_id=?").bind(userId).all()).results as any[];
    const text = JSON.stringify(rows);
    expect(text).not.toMatch(/GEHEIMNOTIZ|77\.7|Bearer|access_token/);
    expect(rows.filter((r) => r.event === "proposal_new").map((r) => r.detail).sort()).toEqual(["propose_entry:measurement", "propose_entry:note"]);
    expect(rows.filter((r) => r.event === "tool_call" && r.detail === "propose_entry")).toHaveLength(2);
  });

  it("zählt auf das Rate-Limit der Werkzeugaufrufe (120 je 15 Minuten)", async () => {
    const { ai } = await setup({ sync: false });
    let last: any;
    for (let i = 0; i < 121; i++) last = await callTool(ai, "propose_entry", { art: "note", input: { text: "x" } });
    expect(last.isError).toBe(true);
    expect(last.raw).toMatch(/Zu viele Anfragen/);
  });
});

describe("Guardrail-Texte in tools/list und initialize", () => {
  it("tragen an jedem Werkzeug den passenden Hinweis, an keinem eine Therapie- oder Dosisempfehlung", async () => {
    const { ai } = await setup({ sync: false });
    const tools = (await rpc(ai, "tools/list")).body.result.tools as any[];
    expect(tools).toHaveLength(DEFS.length);
    for (const t of tools) {
      const d = DEFS.find((x) => x.name === t.name)!;
      expect(t.description.startsWith(d.description), t.name).toBe(true);
      expect(t.description, t.name).toMatch(/Arztvorbehalt/);
      if (d.mutates) {
        expect(t.description, t.name).toMatch(/^VORSCHLAG/);
        expect(t.annotations.readOnlyHint, t.name).toBe(false);
      } else {
        expect(t.description, t.name).toMatch(/Selbst erfasste Daten/);
        expect(t.description, t.name).toMatch(/Notfall zuerst 112/);
        expect(t.annotations.readOnlyHint, t.name).toBe(true);
      }
      /* Beschreibungen sagen nie, dass der Connector sofort speichert oder eine Behandlung empfiehlt */
      expect(t.description, t.name).not.toMatch(/Wird sofort gespeichert|empfehle (dir|Ihnen)|Therapieempfehlung:/i);
    }
  });

  it("liefern in initialize die Anweisungen mit Notfallnummern und Arztvorbehalt", async () => {
    const { ai } = await setup({ sync: false });
    const r = await rpc(ai, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } });
    const text = String(r.body.result.instructions);
    expect(text).toMatch(/Selbst erfasste Daten/);
    expect(text).toMatch(/keine Therapieempfehlungen/);
    expect(text).toMatch(/Notruf 112/);
    expect(text).toMatch(/0800 111 0 111/);
    expect(text).toMatch(/propose_entry/);
  });

  it("nennen im Status die Regeln einschließlich Selbsterfassung und Nachfragen", async () => {
    const { ai } = await setup({ sync: false });
    const st = await callTool(ai, "get_sync_status");
    const regeln = (st.data.regeln as string[]).join(" ");
    expect(regeln).toMatch(/Therapieempfehlungen/);
    expect(regeln).toMatch(/selbst erfasst/);
    expect(regeln).toMatch(/nachfragen/);
  });
});
