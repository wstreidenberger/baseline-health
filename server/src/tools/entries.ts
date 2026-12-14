/* propose_entry: Prüfung der Eingabe einer Eintragsart, bevor sie als Vorschlag gespeichert wird.
   Die Felder, Typen und Aufzählungen kommen aus defs.json (erzeugt aus den direkten log_*-Werkzeugen der App, 41-tools-write.js);
   dazu kommen ein paar Mindestprüfungen je Art, die dem Modell einen Tippfehler sofort zurückmelden. Maßgeblich bleibt die App:
   sie prüft beim Abholen und beim Übernehmen noch einmal gegen ihre lokalen Daten (Übungskatalog, Lebensmittel-Datenbank, Gerätewerte).
   Keine Laufzeitabhängigkeiten; reine Funktionen. */

export interface EntryProp {
  type?: string;
  enum?: unknown[];
  description?: string;
  items?: EntryProp;
  properties?: Record<string, EntryProp>;
  required?: string[];
}
export interface EntrySchema { type?: string; properties?: Record<string, EntryProp>; required?: string[] }
export type EntryCheck = { ok: true; input: Record<string, unknown> } | { ok: false; fehler: string };
type Rec = Record<string, unknown>;

/** Obergrenze für die Eingabe eines Eintrags (Vorschläge allgemein: 64 KB) */
export const ENTRY_MAX_BYTES = 16 * 1024;
const STR_MAX = 2000;
const DEPTH_MAX = 6;
const ARRAY_MAX = 100;
const BAD_KEYS = new Set(["__proto__", "constructor", "prototype"]);

const isObj = (v: unknown): v is Rec => !!v && typeof v === "object" && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === "string";
const nonEmpty = (v: unknown, max: number): boolean => isStr(v) && v.trim().length > 0 && v.length <= max;
const inRange = (v: unknown, lo: number, hi: number): boolean => isNum(v) && v >= lo && v <= hi;

const YMD = /^(\d{4})-(\d{2})-(\d{2})$/;
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
/** JJJJ-MM-TT, echtes Kalenderdatum, ab 2000, höchstens ein Tag nach dem heutigen UTC-Datum (Zeitzonen-Toleranz; die App prüft genauer) */
export function dateProblem(s: string, now: number = Date.now()): string | null {
  const m = YMD.exec(s);
  if (!m) return "datum muss JJJJ-MM-TT sein, z. B. " + new Date(now).toISOString().slice(0, 10) + ".";
  const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (new Date(t).toISOString().slice(0, 10) !== s) return "datum ist kein gültiges Kalenderdatum.";
  if (s < "2000-01-01") return "Das Datum liegt zu weit zurück.";
  if (t > now + 36 * 3600 * 1000) return "Das Datum liegt in der Zukunft.";
  return null;
}

/** Tiefe, Textlängen, Listenlängen und verbotene Schlüssel */
function scan(v: unknown, depth: number, path: string): string | null {
  if (depth > DEPTH_MAX) return `${path} ist zu tief verschachtelt.`;
  if (isStr(v)) return v.length > STR_MAX ? `${path} ist zu lang (höchstens ${STR_MAX} Zeichen).` : null;
  if (Array.isArray(v)) {
    if (v.length > ARRAY_MAX) return `${path} hat zu viele Einträge (höchstens ${ARRAY_MAX}).`;
    for (let i = 0; i < v.length; i++) { const e = scan(v[i], depth + 1, `${path}[${i}]`); if (e) return e; }
    return null;
  }
  if (isObj(v)) {
    for (const k of Object.keys(v)) {
      if (BAD_KEYS.has(k)) return `${path} enthält das unzulässige Feld ${k}.`;
      const e = scan(v[k], depth + 1, `${path}.${k}`); if (e) return e;
    }
  }
  return null;
}

function typeOk(p: EntryProp, v: unknown): boolean {
  switch (p.type) {
    case "string": return isStr(v);
    case "number": return isNum(v);
    case "integer": return isNum(v) && Number.isInteger(v);
    case "boolean": return typeof v === "boolean";
    case "array": return Array.isArray(v);
    case "object": return isObj(v);
    default: return true;
  }
}
const typeName: Record<string, string> = { string: "Text", number: "Zahl", integer: "ganze Zahl", boolean: "true oder false", array: "Liste", object: "Objekt" };

/** Elemente einer Liste von Objekten mit name oder ref */
function foodItems(list: unknown, label: string, max: number, mustHave: boolean): string | null {
  if (!Array.isArray(list)) return `${label} muss eine Liste sein.`;
  if (mustHave && !list.length) return `${label} fehlt: mindestens ein Lebensmittel angeben.`;
  if (list.length > max) return `Höchstens ${max} Einträge in ${label}.`;
  for (const it of list) {
    if (!isObj(it) || !(nonEmpty(it.ref, 120) || nonEmpty(it.name, 120))) return `Jeder Eintrag in ${label} braucht ref oder name.`;
    if (it.f != null && !inRange(it.f, 0.01, 50)) return "f (Portionen) muss eine Zahl zwischen 0,01 und 50 sein.";
  }
  return null;
}

/* Mindestprüfungen je Art; Grenzen wie in 41-tools-write.js */
const EXTRA: Record<string, (i: Rec) => string | null> = {
  wellbeing(i) {
    if (!["werte", "symptome", "notiz", "morgen"].some((k) => i[k] !== undefined)) return "Mindestens eines von werte, symptome, notiz oder morgen angeben.";
    if (i.werte !== undefined) {
      const w = i.werte as Rec;
      if (!Object.keys(w).length) return "werte darf nicht leer sein.";
      for (const [k, v] of Object.entries(w)) if (!inRange(v, 1, 5)) return `werte.${k} muss eine Zahl von 1 bis 5 sein.`;
    }
    if (i.symptome !== undefined) {
      const s = i.symptome as unknown[];
      if (s.length > 20) return "Höchstens 20 Symptome.";
      for (const x of s) {
        if (!isObj(x) || !nonEmpty(x.tag, 60)) return "Jedes Symptom braucht einen Text tag.";
        if (x.staerke != null && !inRange(x.staerke, 1, 3)) return "staerke muss 1 bis 3 sein.";
      }
    }
    if (i.morgen !== undefined) {
      const m = i.morgen as Rec;
      if (m.kss != null && !inRange(m.kss, 1, 9)) return "morgen.kss muss 1 bis 9 sein.";
      if (m.erholt != null && !inRange(m.erholt, 1, 5)) return "morgen.erholt muss 1 bis 5 sein.";
      if (m.qualitaet != null && !inRange(m.qualitaet, 1, 5)) return "morgen.qualitaet muss 1 bis 5 sein.";
    }
    return null;
  },
  intake(i) {
    /* zeit: eine der Standardzeiten oder eine weitere Einnahmezeit aus den Daten der App (freier Text); die App prüft beim Übernehmen, ob ein aktiver Eintrag sie hat */
    if (i.zeit !== undefined && !nonEmpty(i.zeit, 80)) return "zeit ist Text mit höchstens 80 Zeichen.";
    if (i.items === undefined) return null;
    const l = i.items as unknown[];
    if (l.length > 60) return "Höchstens 60 Einträge in items.";
    return l.every((x) => nonEmpty(x, 80)) ? null : "items enthält nur Namen oder Ids (Text).";
  },
  injection(i) {
    if (!nonEmpty(i.praeparat, 80)) return "praeparat fehlt.";
    if (i.dosis_mg != null && !inRange(i.dosis_mg, 0.001, 100000)) return "dosis_mg muss eine positive Zahl sein.";
    if (i.zeit != null && !(isStr(i.zeit) && HM.test(i.zeit))) return "zeit muss HH:MM sein.";
    return null;
  },
  measurement(i) {
    const art = i.art as string;
    if (art === "groesse") return "Die Körpergröße ist Konfiguration: nutze propose_config mit patch {profile:{groesse_cm: Zahl}}.";
    if (i.zeit != null && !(isStr(i.zeit) && HM.test(i.zeit))) return "zeit muss HH:MM sein.";
    const need = (k: string, lo: number, hi: number, unit: string) => (inRange(i[k], lo, hi) ? null : `${k} (${unit}) muss eine Zahl zwischen ${lo} und ${hi} sein.`);
    switch (art) {
      case "gewicht": return need("wert", 20, 400, "kg");
      case "koerperfett": return need("wert", 2, 70, "%");
      case "vo2max": return need("wert", 10, 100, "ml/min/kg");
      case "taille": return need("wert", 30, 250, "cm");
      case "blutdruck": {
        const e = need("sys", 60, 260, "mmHg") || need("dia", 30, 160, "mmHg") || (i.puls != null ? need("puls", 25, 250, "1/min") : null);
        if (e) return e;
        return (i.sys as number) > (i.dia as number) ? null : "sys muss größer als dia sein.";
      }
      case "griffkraft": {
        if (i.links_kg == null && i.rechts_kg == null) return "links_kg und/oder rechts_kg angeben.";
        return (i.links_kg != null ? need("links_kg", 1, 150, "kg") : null) || (i.rechts_kg != null ? need("rechts_kg", 1, 150, "kg") : null);
      }
      case "koerperzusammensetzung": {
        const f = i.felder;
        if (!isObj(f) || !Object.keys(f).length) return "felder fehlt (z. B. {koerperfett_pct, fettfreie_masse_kg}).";
        for (const [k, v] of Object.entries(f)) if (!(isNum(v) || (k === "viszeralfett_einheit" && isStr(v)))) return `felder.${k} muss eine Zahl sein.`;
        return null;
      }
      default: return null;
    }
  },
  meal(i) { return foodItems(i.items, "items", 20, true); },
  day(i) {
    if (i.ausgelassen !== undefined && ((i.ausgelassen as unknown[]).length > 20 || !(i.ausgelassen as unknown[]).every((x) => nonEmpty(x, 80)))) return "ausgelassen: höchstens 20 Mahlzeiten (Schlüssel oder Name).";
    return i.extra !== undefined ? foodItems(i.extra, "extra", 30, false) : null;
  },
  set(i) {
    if (!nonEmpty(i.uebung, 120)) return "uebung fehlt.";
    if (i.wdh == null && i.sekunden == null) return "wdh (oder bei Zeitübungen sekunden) angeben.";
    if (i.wdh != null && !inRange(i.wdh, 1, 1000)) return "wdh muss zwischen 1 und 1000 liegen.";
    if (i.sekunden != null && !inRange(i.sekunden, 1, 3600)) return "sekunden muss zwischen 1 und 3600 liegen.";
    return i.kg != null && !inRange(i.kg, 0, 1000) ? "kg muss zwischen 0 und 1000 liegen." : null;
  },
  session(i) {
    const l = i.uebungen as unknown[];
    if (!l.length) return "uebungen fehlt.";
    if (l.length > 15) return "Höchstens 15 Übungen je Einheit.";
    for (const u of l) {
      if (!isObj(u) || !nonEmpty(u.name, 120) || !Array.isArray(u.saetze) || !u.saetze.length) return "Jede Übung braucht name und saetze.";
      if (u.saetze.length > 12) return "Höchstens 12 Sätze je Übung.";
      for (const z of u.saetze) {
        if (!isObj(z) || (z.wdh == null && z.sekunden == null)) return "Jeder Satz braucht wdh (oder sekunden).";
        if ((z.wdh != null && !inRange(z.wdh, 1, 1000)) || (z.sekunden != null && !inRange(z.sekunden, 1, 3600)) || (z.kg != null && !inRange(z.kg, 0, 1000))) return "Satz außerhalb des zulässigen Bereichs (wdh 1-1000, sekunden 1-3600, kg 0-1000).";
      }
    }
    return null;
  },
  eeg_night(i) {
    if (!(isStr(i.start) && HM.test(i.start))) return "start muss HH:MM sein.";
    if (!(isStr(i.ende) && HM.test(i.ende))) return "ende muss HH:MM sein.";
    for (const k of ["tief_min", "rem_min", "leicht_min", "wach_min"]) if (i[k] != null && !inRange(i[k], 0, 900)) return `${k} muss eine Zahl zwischen 0 und 900 sein.`;
    if (i.schlafhilfe_min != null && !inRange(i.schlafhilfe_min, 0, 960)) return "schlafhilfe_min muss eine Zahl zwischen 0 und 960 sein.";   // wie die App
    for (const k of ["score", "intensitaet", "stille_pct"]) if (i[k] != null && !inRange(i[k], 0, 100)) return `${k} muss eine Zahl zwischen 0 und 100 sein.`;
    for (const k of ["hf_mittel", "hf_min"]) if (i[k] != null && !inRange(i[k], 30, 200)) return `${k} muss eine Zahl zwischen 30 und 200 sein.`;
    if (i.position !== undefined) {
      const p = i.position as Rec;
      for (const [k, v] of Object.entries(p)) {
        if (!["aufrecht", "links", "ruecken", "rechts", "bauch"].includes(k)) return `position.${k} ist unbekannt (aufrecht, links, ruecken, rechts, bauch).`;
        if (!inRange(v, 0, 960)) return `position.${k} muss eine Zahl zwischen 0 und 960 sein.`;
      }
    }
    return null;
  },
  note(i) {
    if (!nonEmpty(i.text, STR_MAX)) return "text fehlt.";
    return i.bezug != null && (!isStr(i.bezug) || i.bezug.length > 120) ? "bezug ist zu lang (höchstens 120 Zeichen)." : null;
  },
};

/** Kurzliste der Felder für Fehlermeldungen */
export function fieldNames(schema: EntrySchema): string {
  const req = new Set(schema.required ?? []);
  return Object.keys(schema.properties ?? {}).map((k) => k + (req.has(k) ? "*" : "")).join(", ");
}

/**
 * Prüft die Eingabe der Art `art` gegen `schema` (inputSchema des log_*-Werkzeugs).
 * Felder mit führendem Unterstrich (private Felder der App-Werkzeuge) werden stillschweigend entfernt, unbekannte Felder abgelehnt.
 */
export function validateEntry(art: string, raw: unknown, schema: EntrySchema, now: number = Date.now()): EntryCheck {
  const bad = (m: string): EntryCheck => ({ ok: false, fehler: m });
  if (!isObj(raw)) return bad(`input muss ein Objekt mit den Feldern der Art "${art}" sein. Felder: ${fieldNames(schema)}.`);
  const props = schema.properties ?? {};
  const input: Rec = {};
  const unknown: string[] = [];
  for (const [k, v] of Object.entries(raw)) {
    if (k.startsWith("_")) continue; /* private Felder und __proto__ */
    if (!Object.hasOwn(props, k)) { unknown.push(k); continue; } /* hasOwn: "constructor" & Co. sind keine Felder */
    if (v === undefined || v === null) continue;
    input[k] = v;
  }
  if (unknown.length) return bad(`Unbekannte Felder für "${art}": ${unknown.slice(0, 6).join(", ")}. Erlaubt: ${fieldNames(schema)} (* = Pflicht).`);
  for (const k of schema.required ?? []) if (input[k] === undefined) return bad(`${k} fehlt (Pflichtfeld der Art "${art}"). Felder: ${fieldNames(schema)}.`);
  for (const [k, v] of Object.entries(input)) {
    const p = props[k];
    if (!typeOk(p, v)) return bad(`${k} muss ${typeName[p.type ?? ""] ?? "ein gültiger Wert"} sein.`);
    if (p.enum && !p.enum.includes(v)) return bad(`${k} muss einer von ${p.enum.join(", ")} sein.`);
    const deep = scan(v, 1, k);
    if (deep) return bad(deep);
  }
  if (input.datum !== undefined) { const d = dateProblem(input.datum as string, now); if (d) return bad(d); }
  const extra = Object.hasOwn(EXTRA, art) ? EXTRA[art](input) : null;
  if (extra) return bad(extra);
  if (JSON.stringify(input).length > ENTRY_MAX_BYTES) return bad(`Der Eintrag ist zu groß (höchstens ${ENTRY_MAX_BYTES / 1024} KB).`);
  return { ok: true, input };
}
