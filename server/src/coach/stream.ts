/* Coach-Guthaben: reicht den Anthropic-Stream Byte für Byte durch und liest dabei nur die Token-Zähler mit (nie Inhalte speichern). */
import type { Usage } from "./usage";

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);

/** Fehlerereignis, mit dem ein abgebrochener Upstream-Stream für die App sauber endet */
export const STREAM_ABORT_EVENT =
  'event: error\ndata: {"type":"error","error":{"type":"api_error","message":"Verbindung zum KI-Anbieter abgebrochen"}}\n\n';

/** Was beim Ende des Stroms über den Verbrauch bekannt ist: started = message_start gelesen (Input und Cache sind dann exakt),
   final = message_delta gelesen (auch Output ist dann der endgültige, kumulative Wert). Ohne final ist der Output unbekannt. */
export interface TapResult { usage: Usage; started: boolean; final: boolean }

/**
 * Umhüllt den Upstream-Stream. `onDone` wird genau einmal gerufen (Ende, Fehler oder Abbruch durch die App) mit dem bis dahin
 * gelesenen Verbrauch. `onCancel` läuft, wenn die App den Stream abbricht (dort den Upstream-Aufruf abbrechen).
 */
export function tapUsage(upstream: ReadableStream<Uint8Array>, onDone: (r: TapResult) => void, onCancel?: () => void): ReadableStream<Uint8Array> {
  const reader = upstream.getReader();
  const dec = new TextDecoder();
  const u: Usage = { input_tokens: 0, output_tokens: 0, cache_read: 0, cache_write: 0 };
  let buf = "";
  let finished = false, started = false, final = false;
  const finish = () => { if (!finished) { finished = true; onDone({ usage: { ...u }, started, final }); } };

  const take = (o: Record<string, unknown> | undefined, delta: boolean) => {
    if (!o) return;
    /* Werte sind kumulativ (message_delta) bzw. Startwerte (message_start): überschreiben, nie addieren */
    const i = num(o.input_tokens), out = num(o.output_tokens), cr = num(o.cache_read_input_tokens), cw = num(o.cache_creation_input_tokens);
    if (i !== null && (!delta || i > 0)) u.input_tokens = i;
    if (out !== null) u.output_tokens = out;
    if (cr !== null && (!delta || cr > 0)) u.cache_read = cr;
    if (cw !== null && (!delta || cw > 0)) u.cache_write = cw;
  };
  const line = (l: string) => {
    if (!l.startsWith("data:")) return;
    let j: any;
    try { j = JSON.parse(l.slice(5).trim()); } catch { return; }
    if (!j || typeof j !== "object") return;
    if (j.type === "message_start") { started = true; take(j.message?.usage, false); }
    else if (j.type === "message_delta") { final = true; take(j.usage, true); }
  };
  const feed = (chunk: Uint8Array) => {
    buf += dec.decode(chunk, { stream: true });
    let at: number;
    while ((at = buf.indexOf("\n")) >= 0) { line(buf.slice(0, at).replace(/\r$/, "")); buf = buf.slice(at + 1); }
    /* Schutz vor endlosen Zeilen ohne Umbruch */
    if (buf.length > 1 << 20) buf = "";
  };

  const enc = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async pull(ctrl) {
      try {
        const { done, value } = await reader.read();
        if (done) { if (buf) line(buf.replace(/\r$/, "")); finish(); ctrl.close(); return; }
        feed(value);
        ctrl.enqueue(value);
      } catch {
        /* Upstream bricht nach Beginn ab: der Stream endet mit einem Fehlerereignis statt still abzureißen */
        finish();
        try { ctrl.enqueue(enc.encode(STREAM_ABORT_EVENT)); ctrl.close(); } catch { /* bereits geschlossen */ }
      }
    },
    async cancel(reason) {
      finish();
      try { onCancel?.(); } catch { /* ignorieren */ }
      try { await reader.cancel(reason); } catch { /* ignorieren */ }
    },
  });
}
