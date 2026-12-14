/* Täglicher Cron: Aufräumen und Löschung inaktiver Konten (18 Monate). */
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import worker from "../../src/index";
import { userStore } from "../../src/do/user-store";
import type { Env } from "../../src/env";
import { freshEmail, getApi, loginApp, putCache, sampleCache } from "../helpers";

const E = env as unknown as Env;

async function runCron(): Promise<void> {
  const pending: Promise<unknown>[] = [];
  const ctx = { waitUntil: (p: Promise<unknown>) => { pending.push(p); }, passThroughOnException() {}, props: {} } as unknown as ExecutionContext;
  await worker.scheduled!({ cron: "17 3 * * *", scheduledTime: Date.now(), type: "scheduled", noRetry() {} } as unknown as ScheduledController, E, ctx);
  await Promise.all(pending);
}

describe("Cron", () => {
  it("löscht Konten ohne Anmeldung und Sync seit 18 Monaten samt Daten und Tokens, lässt aktive unberührt", async () => {
    const stale = await loginApp(freshEmail("alt"));
    const active = await loginApp(freshEmail("aktiv"));
    await putCache(stale.token.access_token, sampleCache());
    await putCache(active.token.access_token, sampleCache());
    const staleId = ((await (await getApi(stale.token.access_token, "/state")).json()) as any).user.id as string;
    const activeId = ((await (await getApi(active.token.access_token, "/state")).json()) as any).user.id as string;

    const longAgo = Math.floor(Date.now() / 1000) - 600 * 86400;
    await E.DB.prepare("UPDATE users SET created=?, last_login=?, last_sync=? WHERE id=?").bind(longAgo, longAgo, longAgo, staleId).run();

    await runCron();

    expect(await E.DB.prepare("SELECT id FROM users WHERE id=?").bind(staleId).first()).toBeNull();
    expect((await userStore(E, staleId).stats()).items).toBe(0);
    expect((await getApi(stale.token.access_token, "/state")).status).toBe(401);
    expect(await E.DB.prepare("SELECT id FROM users WHERE id=?").bind(activeId).first()).not.toBeNull();
    expect((await getApi(active.token.access_token, "/state")).status).toBe(200);
  });

  it("räumt abgelaufene Anmeldungen und alte Zähler auf", async () => {
    const old = Math.floor(Date.now() / 1000) - 3 * 86400;
    await E.DB.prepare("INSERT INTO pending_auth(id,request,client_kind,created) VALUES('CRONTEST0000000000000a','{}','ai',?)").bind(old).run();
    await E.DB.prepare("INSERT INTO ratelimit(key,window_start,count) VALUES('cron:alt',?,1)").bind(old).run();
    await runCron();
    expect(await E.DB.prepare("SELECT id FROM pending_auth WHERE id='CRONTEST0000000000000a'").first()).toBeNull();
    expect(await E.DB.prepare("SELECT key FROM ratelimit WHERE key='cron:alt'").first()).toBeNull();
  });
});
