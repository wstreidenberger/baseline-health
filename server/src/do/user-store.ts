/* Durable Object UserStore: ein SQLite-Objekt je Nutzer (Jurisdiktion eu) mit den Gesundheitsinhalten.
   Enthält ausschließlich: Tool-Cache (fertige, auf ~6 KB gekappte Ausgaben der App), Vorschläge und Metadaten.
   Kein Rohdatenbestand. Löschen = storage.deleteAll(). */
import { DurableObject } from "cloudflare:workers";
import type { Env } from "../env";
import { LIMITS, isDev } from "../env";
import { isKoerperTool, pickVariant } from "../tools/variants";

export interface CacheItem { tool: string; variant: string; hash: string; data: unknown }
export interface PutCacheBody { stand: string; app?: { version?: string; platform?: string }; koerperdaten: boolean; items: CacheItem[] }
export type ProposalStatus = "offen" | "abgeholt" | "uebernommen" | "verworfen";
export interface ProposalRow { id: string; tool: string; input?: unknown; source: string; status: ProposalStatus; created: number; updated: number; note: string | null }

export type GetToolResult =
  | { ok: true; data: unknown; variant: string; roundedTo?: number; stand: string; alterMinuten: number; app: { version?: string; platform?: string } | null }
  | { ok: false; reason: "kein_cache" | "variante_fehlt" | "koerper_nicht_freigegeben"; stand: string | null };

const TERMINAL: ProposalStatus[] = ["uebernommen", "verworfen"];

function newProposalId(): string {
  const b = new Uint8Array(8);
  crypto.getRandomValues(b);
  let s = "";
  for (const x of b) s += (x % 36).toString(36); /* leichte Verzerrung irrelevant: nur Kennung, kein Geheimnis */
  return s;
}

export class UserStore extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => this.ensureSchema());
  }

  private ensureSchema(): void {
    const sql = this.ctx.storage.sql;
    sql.exec("CREATE TABLE IF NOT EXISTS cache(key TEXT PRIMARY KEY, tool TEXT NOT NULL, variant TEXT NOT NULL, hash TEXT NOT NULL, data TEXT NOT NULL, bytes INTEGER NOT NULL, updated INTEGER NOT NULL)");
    sql.exec("CREATE TABLE IF NOT EXISTS proposals(id TEXT PRIMARY KEY, tool TEXT NOT NULL, input TEXT NOT NULL, source TEXT NOT NULL, status TEXT NOT NULL, created INTEGER NOT NULL, updated INTEGER NOT NULL, note TEXT)");
    sql.exec("CREATE INDEX IF NOT EXISTS proposals_status ON proposals(status, created)");
    sql.exec("CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT NOT NULL)");
  }

  private meta(key: string): string | null {
    const r = this.ctx.storage.sql.exec("SELECT value FROM meta WHERE key=?", key).toArray();
    return r.length ? String(r[0].value) : null;
  }
  private setMeta(key: string, value: string): void {
    this.ctx.storage.sql.exec("INSERT INTO meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", key, value);
  }

  /** Vollersatz des Tool-Cache. Was nicht mitkommt, wird gelöscht (z. B. die Körperwerte-Werkzeuge nach Abschalten der Körperdaten). */
  async putCache(body: PutCacheBody): Promise<{ stored: number; removed: number; proposalsOpen: number }> {
    const sql = this.ctx.storage.sql;
    const t = Date.now();
    let removed = 0;
    this.ctx.storage.transactionSync(() => {
      const before = new Set(sql.exec("SELECT key FROM cache").toArray().map((r) => String(r.key)));
      const keep = new Set<string>();
      for (const it of body.items) {
        const key = it.tool + "|" + it.variant;
        keep.add(key);
        const text = JSON.stringify(it.data);
        sql.exec(
          "INSERT INTO cache(key,tool,variant,hash,data,bytes,updated) VALUES(?,?,?,?,?,?,?) ON CONFLICT(key) DO UPDATE SET hash=excluded.hash, data=excluded.data, bytes=excluded.bytes, updated=excluded.updated",
          key, it.tool, it.variant, it.hash, text, text.length, t,
        );
      }
      for (const k of before) if (!keep.has(k)) { sql.exec("DELETE FROM cache WHERE key=?", k); removed++; }
      this.setMeta("stand", body.stand);
      this.setMeta("app", JSON.stringify(body.app ?? null));
      this.setMeta("koerperdaten", body.koerperdaten ? "1" : "0");
      this.setMeta("synced", String(t));
    });
    return { stored: body.items.length, removed, proposalsOpen: this.countOpen() };
  }

  private countOpen(): number {
    return Number(this.ctx.storage.sql.exec("SELECT COUNT(*) AS n FROM proposals WHERE status='offen'").one().n);
  }

  async getTool(tool: string, args: Record<string, unknown>): Promise<GetToolResult> {
    const stand = this.meta("stand");
    if (!stand) return { ok: false, reason: "kein_cache", stand: null };
    if (isKoerperTool(tool) && this.meta("koerperdaten") !== "1") return { ok: false, reason: "koerper_nicht_freigegeben", stand };
    const rows = this.ctx.storage.sql.exec("SELECT variant FROM cache WHERE tool=?", tool).toArray().map((r) => String(r.variant));
    const pick = pickVariant(tool, args, rows);
    if (!pick) return { ok: false, reason: "variante_fehlt", stand };
    const row = this.ctx.storage.sql.exec("SELECT data FROM cache WHERE key=?", tool + "|" + pick.variant).one();
    const ageMs = Date.now() - Math.min(Date.parse(stand) || Date.now(), Date.now());
    let app: { version?: string; platform?: string } | null = null;
    try { app = JSON.parse(this.meta("app") || "null"); } catch { app = null; }
    return { ok: true, data: JSON.parse(String(row.data)), variant: pick.variant, roundedTo: pick.roundedTo, stand, alterMinuten: Math.max(0, Math.round(ageMs / 60000)), app };
  }

  async listCache(): Promise<{ stand: string | null; koerperdaten: boolean; app: { version?: string; platform?: string } | null; synced: number | null; items: { tool: string; variant: string; bytes: number; updated: number }[] }> {
    const items = this.ctx.storage.sql.exec("SELECT tool,variant,bytes,updated FROM cache ORDER BY tool,variant").toArray()
      .map((r) => ({ tool: String(r.tool), variant: String(r.variant), bytes: Number(r.bytes), updated: Number(r.updated) }));
    let app = null;
    try { app = JSON.parse(this.meta("app") || "null"); } catch { app = null; }
    const synced = this.meta("synced");
    return { stand: this.meta("stand"), koerperdaten: this.meta("koerperdaten") === "1", app, synced: synced ? Number(synced) : null, items };
  }

  async addProposal(p: { tool: string; input: unknown; source: string }): Promise<{ ok: true; id: string } | { ok: false; reason: "zu_gross" | "zu_viele_offen" }> {
    const text = JSON.stringify(p.input ?? null);
    if (text.length > LIMITS.proposalInputBytes) return { ok: false, reason: "zu_gross" };
    if (this.countOpen() >= LIMITS.proposalsOpenMax) return { ok: false, reason: "zu_viele_offen" };
    const t = Date.now();
    let id = newProposalId();
    while (this.ctx.storage.sql.exec("SELECT 1 FROM proposals WHERE id=?", id).toArray().length) id = newProposalId();
    this.ctx.storage.sql.exec("INSERT INTO proposals(id,tool,input,source,status,created,updated,note) VALUES(?,?,?,?,?,?,?,NULL)", id, p.tool, text, p.source.slice(0, 40), "offen", t, t);
    return { ok: true, id };
  }

  async listProposals(status?: ProposalStatus | "alle", withInput = false): Promise<ProposalRow[]> {
    const where = status && status !== "alle" ? "WHERE status=?" : "";
    const args = status && status !== "alle" ? [status] : [];
    return this.ctx.storage.sql.exec(`SELECT id,tool,input,source,status,created,updated,note FROM proposals ${where} ORDER BY created DESC LIMIT 200`, ...args).toArray().map((r) => {
      const row: ProposalRow = { id: String(r.id), tool: String(r.tool), source: String(r.source), status: String(r.status) as ProposalStatus, created: Number(r.created), updated: Number(r.updated), note: r.note == null ? null : String(r.note) };
      if (withInput) row.input = JSON.parse(String(r.input));
      return row;
    });
  }

  async setProposalStatus(id: string, status: ProposalStatus, note?: string): Promise<{ ok: boolean; reason?: "nicht_gefunden" | "endgueltig" }> {
    const r = this.ctx.storage.sql.exec("SELECT status FROM proposals WHERE id=?", id).toArray();
    if (!r.length) return { ok: false, reason: "nicht_gefunden" };
    const cur = String(r[0].status) as ProposalStatus;
    if (cur === status) return { ok: true };
    if (TERMINAL.includes(cur)) return { ok: false, reason: "endgueltig" };
    if (status === "offen") return { ok: false, reason: "endgueltig" };
    this.ctx.storage.sql.exec("UPDATE proposals SET status=?, updated=?, note=? WHERE id=?", status, Date.now(), note ? note.slice(0, 200) : null, id);
    return { ok: true };
  }

  async exportAll(): Promise<{ stand: string | null; app: unknown; koerperdaten: boolean; items: { tool: string; variant: string; hash: string; updated: number; data: unknown }[]; proposals: ProposalRow[] }> {
    const items = this.ctx.storage.sql.exec("SELECT tool,variant,hash,updated,data FROM cache ORDER BY tool,variant").toArray()
      .map((r) => ({ tool: String(r.tool), variant: String(r.variant), hash: String(r.hash), updated: Number(r.updated), data: JSON.parse(String(r.data)) }));
    let app: unknown = null;
    try { app = JSON.parse(this.meta("app") || "null"); } catch { app = null; }
    return { stand: this.meta("stand"), app, koerperdaten: this.meta("koerperdaten") === "1", items, proposals: await this.listProposals("alle", true) };
  }

  async deleteAll(): Promise<void> {
    await this.ctx.storage.deleteAll();
    this.ensureSchema();
  }

  async stats(): Promise<{ items: number; proposals: Record<string, number> }> {
    const items = Number(this.ctx.storage.sql.exec("SELECT COUNT(*) AS n FROM cache").one().n);
    const proposals: Record<string, number> = { offen: 0, abgeholt: 0, uebernommen: 0, verworfen: 0 };
    for (const r of this.ctx.storage.sql.exec("SELECT status, COUNT(*) AS n FROM proposals GROUP BY status").toArray()) proposals[String(r.status)] = Number(r.n);
    return { items, proposals };
  }
}

/** Aufrufbare Methoden des Objekts (RPC-Typen von workers-types können "unknown"-Felder nicht abbilden, daher eine schlichte Form) */
export type UserStoreApi = Pick<UserStore, "putCache" | "getTool" | "listCache" | "addProposal" | "listProposals" | "setProposalStatus" | "exportAll" | "deleteAll" | "stats">;

/** Namensraum der Nutzer-Objekte in der EU-Jurisdiktion. Die lokale Laufzeit (Miniflare, wrangler dev --local) kennt keine
    Jurisdiktionen und wirft; nur im Entwicklungsmodus (DEV_MODE=1) wird dann der gewöhnliche Namensraum genutzt.
    In Produktion bricht der Zugriff ab, statt Daten still außerhalb der EU abzulegen. */
function euNamespace(env: Env): DurableObjectNamespace<UserStore> {
  try {
    return env.USER_STORE.jurisdiction("eu");
  } catch (e) {
    if (isDev(env)) return env.USER_STORE;
    throw e;
  }
}

/** Zugriff auf das Nutzer-Objekt in der EU-Jurisdiktion (nie eine Nutzer-ID aus dem Request) */
export function userStore(env: Env, userId: string): UserStoreApi {
  const ns = euNamespace(env);
  return ns.get(ns.idFromName(userId)) as unknown as UserStoreApi;
}
