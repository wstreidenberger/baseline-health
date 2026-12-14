/* Auswahl der zwischengespeicherten Variante je Werkzeug (Plan 2.2/2.5, PLAN-STUFE2 F11). Reine Funktionen, ohne Laufzeitabhängigkeiten.
   Schnittstelle zur App: Die Paare (Werkzeug, Variante) unten sind genau die, die PUT /api/cache annimmt. */

export interface ToolSpec {
  /** Varianten in aufsteigender Reihenfolge, "-" = keine Variante */
  variants: string[];
  /** Parametername, der die Variante wählt: "days" (nächste Variante >= Wert), "alle" (Boolean), "art" (Messart) oder null */
  param: "days" | "alle" | "art" | null;
  /** Standardzeitraum bei param "days", wenn die Anfrage keinen nennt (der Standard des App-Werkzeugs) */
  defaultDays?: number;
  /** param "art": Zeitraum in Tagen, den jede Variante abdeckt (steht nicht im Variantennamen) */
  fixedDays?: number;
  /** Körperwerte: nur mit Freigabe (koerperdaten:true beim Sync) speichern und herausgeben */
  koerper?: boolean;
  /** Eigene Größengrenze je Eintrag in Bytes (sonst LIMITS.cacheItemBytes) */
  maxBytes?: number;
}

export const TOOL_SPECS: Record<string, ToolSpec> = {
  get_profile: { variants: ["-"], param: null },
  get_config: { variants: ["-"], param: null },
  get_blood_latest: { variants: ["-"], param: null },
  get_bio_age: { variants: ["-"], param: null },
  get_nutrition: { variants: ["-"], param: null },
  get_supplements: { variants: ["alle=0", "alle=1"], param: "alle" },
  get_goals: { variants: ["alle=0", "alle=1"], param: "alle" },
  get_training: { variants: ["days=7", "days=14", "days=28", "days=60", "days=120"], param: "days", defaultDays: 28 },
  /* 05.12.2026: volle Einheiten (alle Sätze) für den Abgleich Handy-App -> Artifact; seit/days filtert der MCP-Server */
  get_training_sessions: { variants: ["days=14"], param: "days", defaultDays: 14, maxBytes: 160 * 1024 },
  get_body: { variants: ["days=7", "days=14", "days=30", "days=60"], param: "days", defaultDays: 14, koerper: true },
  /* Stufe 2 (F11) */
  get_wellbeing: { variants: ["days=14", "days=30"], param: "days", defaultDays: 14, koerper: true },
  get_intake: { variants: ["days=30"], param: "days", defaultDays: 7 },
  get_injections: { variants: ["days=90"], param: "days", defaultDays: 30 },
  get_experiments: { variants: ["-"], param: null },
  get_longevity: { variants: ["-"], param: null, koerper: true },
  get_measurements: { variants: ["art=gewicht", "art=blutdruck", "art=griffkraft", "art=vo2max", "art=kz", "art=taille"], param: "art", fixedDays: 90, koerper: true },
  get_notes: { variants: ["days=30"], param: "days", defaultDays: 30 },
};

/** Spezifikation eines Werkzeugs; nur eigene Schlüssel ("constructor" und Co. sind keine Werkzeuge) */
const specOf = (tool: string): ToolSpec | undefined => (Object.hasOwn(TOOL_SPECS, tool) ? TOOL_SPECS[tool] : undefined);

/** Werkzeuge, die der Cache enthalten darf */
export const CACHE_TOOLS = Object.keys(TOOL_SPECS);

/** Werkzeuge mit Körperwerten: ohne koerperdaten:true beim Sync werden sie verworfen und nie ausgeliefert */
export const KOERPER_TOOLS = CACHE_TOOLS.filter((t) => TOOL_SPECS[t].koerper);
export const isKoerperTool = (tool: string): boolean => !!specOf(tool)?.koerper;

/** Anzahl aller erlaubten (Werkzeug, Variante)-Paare */
export const VARIANT_COUNT = CACHE_TOOLS.reduce((n, t) => n + TOOL_SPECS[t].variants.length, 0);

/** Größengrenze eines Cache-Eintrags in Bytes */
export const itemLimit = (tool: string, fallback: number): number => specOf(tool)?.maxBytes ?? fallback;

export function isAllowedVariant(tool: string, variant: string): boolean {
  const s = specOf(tool);
  return !!s && s.variants.includes(variant);
}

const dayNum = (v: string) => Number(v.split("=")[1]);

/** Variantennamen sind auf 20 Zeichen begrenzt (api/app.ts): "koerperzusammensetzung" läuft als "art=kz" */
const ART_VARIANT: Record<string, string> = { koerperzusammensetzung: "kz" };
const VARIANT_ART: Record<string, string> = Object.fromEntries(Object.entries(ART_VARIANT).map(([a, v]) => [v, a]));

/** Messarten, für die get_measurements im Cache liegt (aus den Varianten "art=<art>", Kurznamen aufgelöst) */
export const MEASUREMENT_ARTS = TOOL_SPECS.get_measurements.variants.map((v) => { const k = v.split("=")[1]; return VARIANT_ART[k] ?? k; });

/** Wählt aus den vorhandenen Varianten diejenige, die zur Anfrage passt. null = nichts Passendes im Cache. */
export function pickVariant(tool: string, args: Record<string, unknown> | undefined, available: string[]): { variant: string; roundedTo?: number } | null {
  const spec = specOf(tool);
  if (!spec) return null;
  const have = spec.variants.filter((v) => available.includes(v));
  if (!have.length) return null;
  if (spec.param === null) return { variant: have[0] };
  if (spec.param === "alle") {
    const want = args && args.alle === true ? "alle=1" : "alle=0";
    return have.includes(want) ? { variant: want } : null;
  }
  if (spec.param === "art") {
    const art = args && typeof args.art === "string" ? args.art : "";
    if (Object.hasOwn(VARIANT_ART, art)) return null; /* "kz" ist nur der Variantenname, nicht die Messart */
    const want = "art=" + (Object.hasOwn(ART_VARIANT, art) ? ART_VARIANT[art] : art);
    /* Der Zeitraum ist je Messart fest; nennt die Anfrage einen anderen, steht das in zeitraum_gerundet_auf */
    return have.includes(want) ? { variant: want, roundedTo: spec.fixedDays } : null;
  }
  const raw = args && typeof args.days === "number" && isFinite(args.days) ? Math.round(args.days) : spec.defaultDays!;
  const days = Math.max(1, raw);
  /* nächste Variante >= Anfrage, sonst die größte vorhandene */
  const exact = have.find((v) => dayNum(v) >= days);
  const v = exact ?? have[have.length - 1];
  return { variant: v, roundedTo: dayNum(v) };
}
