/* Kontolöschung: Durable Object leeren, alle OAuth-Grants widerrufen, Konto und Anmeldereste löschen, Protokoll anonymisieren. Idempotent. */
import type { OAuthHelpers } from "@cloudflare/workers-oauth-provider";
import type { Env } from "./env";
import { audit, deleteUserRecords, getUserById } from "./db";
import { userStore } from "./do/user-store";

export async function deleteAccount(env: Env, oauth: OAuthHelpers, userId: string): Promise<void> {
  const user = await getUserById(env, userId);
  await userStore(env, userId).deleteAll();
  let cursor: string | undefined;
  do {
    const page = await oauth.listUserGrants(userId, { limit: 100, cursor });
    for (const g of page.items) await oauth.revokeGrant(g.id, userId);
    cursor = page.cursor;
  } while (cursor);
  await deleteUserRecords(env, { id: userId, email: user?.email ?? null });
  await audit(env, "account_delete");
}

/** Verbundene Anwendungen eines Nutzers (nur Name, Art und Datum) */
export async function listConnections(oauth: OAuthHelpers, userId: string): Promise<{ clientName: string; kind: string; created: number }[]> {
  const out: { clientName: string; kind: string; created: number }[] = [];
  let cursor: string | undefined;
  do {
    const page = await oauth.listUserGrants(userId, { limit: 100, cursor });
    for (const g of page.items) {
      const m = (g.metadata ?? {}) as { clientName?: string; kind?: string };
      out.push({ clientName: m.clientName || "unbekannt", kind: m.kind || "ai", created: g.createdAt });
    }
    cursor = page.cursor;
  } while (cursor);
  return out;
}
