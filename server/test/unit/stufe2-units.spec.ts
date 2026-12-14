/* Stufe 2 (PLAN-STUFE2 F11), reine Bausteine: neue Cache-Varianten, Körperwerte-Menge, defs.json-Konsistenz,
   Guardrail-Texte und die Prüfung der Eingaben von propose_entry. */
import { describe, expect, it } from "vitest";
import { CACHE_TOOLS, isAllowedVariant, isKoerperTool, KOERPER_TOOLS, MEASUREMENT_ARTS, pickVariant, TOOL_SPECS, VARIANT_COUNT } from "../../src/tools/variants";
import { dateProblem, ENTRY_MAX_BYTES, validateEntry } from "../../src/tools/entries";
import { INSTRUCTIONS, REGELN, SUFFIX_ENTRY, SUFFIX_PROPOSE, SUFFIX_READ } from "../../src/tools/texts";
import { DEFS, ENTRIES } from "../../src/mcp/server";
import { LIMITS } from "../../src/env";

const all = (t: string) => TOOL_SPECS[t].variants;
const today = () => new Date().toISOString().slice(0, 10);

describe("Cache-Varianten der Stufe 2", () => {
  it("kennt genau die Paare aus F11, insgesamt höchstens 40", () => {
    expect(all("get_wellbeing")).toEqual(["days=14", "days=30"]);
    expect(all("get_intake")).toEqual(["days=30"]);
    expect(all("get_injections")).toEqual(["days=90"]);
    expect(all("get_experiments")).toEqual(["-"]);
    expect(all("get_longevity")).toEqual(["-"]);
    expect(all("get_measurements")).toEqual(["art=gewicht", "art=blutdruck", "art=griffkraft", "art=vo2max", "art=kz", "art=taille"]);
    expect(all("get_notes")).toEqual(["days=30"]);
    expect(VARIANT_COUNT).toBe(32);
    expect(VARIANT_COUNT).toBeLessThanOrEqual(40);
    expect(VARIANT_COUNT).toBeLessThanOrEqual(LIMITS.cacheItems);
    /* Variantennamen passen in das Feld variant der Sync-API (höchstens 20 Zeichen) */
    for (const t of CACHE_TOOLS) for (const v of all(t)) expect(v.length, t + ":" + v).toBeLessThanOrEqual(20);
  });

  it("nennt die Werkzeuge mit Körperwerten", () => {
    expect(KOERPER_TOOLS.slice().sort()).toEqual(["get_body", "get_longevity", "get_measurements", "get_wellbeing"]);
    expect(isKoerperTool("get_wellbeing")).toBe(true);
    expect(isKoerperTool("get_intake")).toBe(false);
    expect(isKoerperTool("gibt_es_nicht")).toBe(false);
    /* ohne Freigabe bleiben 19 der 32 Paare */
    expect(KOERPER_TOOLS.reduce((n, t) => n + all(t).length, 0)).toBe(13);
  });

  it("rundet get_wellbeing auf 14 oder 30 Tage", () => {
    expect(pickVariant("get_wellbeing", {}, all("get_wellbeing"))).toEqual({ variant: "days=14", roundedTo: 14 });
    expect(pickVariant("get_wellbeing", { days: 7 }, all("get_wellbeing"))?.variant).toBe("days=14");
    expect(pickVariant("get_wellbeing", { days: 15 }, all("get_wellbeing"))?.variant).toBe("days=30");
    expect(pickVariant("get_wellbeing", { days: 90 }, all("get_wellbeing"))).toEqual({ variant: "days=30", roundedTo: 30 });
  });

  it("liefert bei Werkzeugen mit nur einer Variante immer diese und nennt den Zeitraum", () => {
    for (const [tool, days] of [["get_intake", 30], ["get_injections", 90], ["get_notes", 30]] as const) {
      for (const asked of [undefined, 1, 7, 30, 365]) {
        const p = pickVariant(tool, asked === undefined ? {} : { days: asked }, all(tool));
        expect(p, tool + asked).toEqual({ variant: `days=${days}`, roundedTo: days });
      }
    }
  });

  it("wählt get_measurements nach Messart mit festem Zeitraum von 90 Tagen", () => {
    for (const art of ["gewicht", "blutdruck", "griffkraft", "vo2max"]) expect(pickVariant("get_measurements", { art }, all("get_measurements"))).toEqual({ variant: "art=" + art, roundedTo: 90 });
    expect(pickVariant("get_measurements", { art: "gewicht", days: 7 }, all("get_measurements"))?.roundedTo).toBe(90);
    /* taille und koerperzusammensetzung: der lange Name läuft als art=kz (Variantennamen sind auf 20 Zeichen begrenzt) */
    expect(pickVariant("get_measurements", { art: "taille" }, all("get_measurements"))).toEqual({ variant: "art=taille", roundedTo: 90 });
    expect(pickVariant("get_measurements", { art: "koerperzusammensetzung" }, all("get_measurements"))).toEqual({ variant: "art=kz", roundedTo: 90 });
    expect(pickVariant("get_measurements", { art: "kz" }, all("get_measurements"))).toBeNull();
    expect(pickVariant("get_measurements", { art: "constructor" }, all("get_measurements"))).toBeNull();
    expect(pickVariant("get_measurements", {}, all("get_measurements"))).toBeNull();
    expect(pickVariant("get_measurements", { art: "gewicht" }, ["art=blutdruck"])).toBeNull();
    expect(MEASUREMENT_ARTS).toEqual(["gewicht", "blutdruck", "griffkraft", "vo2max", "koerperzusammensetzung", "taille"]);
  });

  it("liefert get_experiments und get_longevity ohne Variante", () => {
    expect(pickVariant("get_experiments", { status: "laeuft" }, ["-"])).toEqual({ variant: "-" });
    expect(pickVariant("get_longevity", {}, ["-"])).toEqual({ variant: "-" });
  });

  it("erlaubt nur die neuen Paare, nicht die der nicht zwischengespeicherten Werkzeuge", () => {
    expect(isAllowedVariant("get_wellbeing", "days=30")).toBe(true);
    expect(isAllowedVariant("get_wellbeing", "days=7")).toBe(false);
    expect(isAllowedVariant("get_measurements", "art=vo2max")).toBe(true);
    expect(isAllowedVariant("get_measurements", "art=taille")).toBe(true);
    expect(isAllowedVariant("get_measurements", "art=kz")).toBe(true);
    expect(isAllowedVariant("get_measurements", "art=koerperzusammensetzung")).toBe(false);
    expect(isAllowedVariant("get_measurements", "days=90")).toBe(false);
    expect(isAllowedVariant("get_notes", "days=30")).toBe(true);
    for (const nicht of ["get_experiment", "get_reminders", "propose_entry", "log_wellbeing"]) expect(CACHE_TOOLS).not.toContain(nicht);
  });
});

describe("defs.json und Schnittstelle", () => {
  it("stimmt mit den Varianten und Körperwerte-Markierungen überein", () => {
    for (const d of DEFS.filter((x) => x.appTool && !x.mutates)) {
      expect(d.variants, d.name).toEqual(TOOL_SPECS[d.name].variants);
      expect(!!d.koerper, d.name).toBe(!!TOOL_SPECS[d.name].koerper);
    }
  });

  it("hat propose_entry mit einer Art je direktem log_*-Werkzeug der App", () => {
    const def = DEFS.find((d) => d.name === "propose_entry")!;
    expect(def.mutates).toBe(true);
    expect(def.appTool).toBeNull();
    const direct = ["log_day", "log_meal", "log_wellbeing", "log_intake", "log_injection", "log_measurement", "log_set", "log_session", "add_note", "log_eeg_night"];
    expect(Object.values(ENTRIES).map((e) => e.appTool).sort()).toEqual(direct.slice().sort());
    expect(Object.keys(ENTRIES).sort()).toEqual(["day", "eeg_night", "injection", "intake", "meal", "measurement", "note", "session", "set", "wellbeing"]);
    const props = def.inputSchema.properties as Record<string, { enum?: string[] }>;
    expect(props.art.enum!.slice().sort()).toEqual(Object.keys(ENTRIES).sort());
    expect(def.inputSchema.required).toEqual(["art", "input"]);
    for (const art of Object.keys(ENTRIES)) expect(def.description, art).toContain("- " + art + ":");
    /* keine Reste der App-Namen in der Beschreibung für den Connector */
    for (const app of direct) expect(def.description, app).not.toContain(app);
    expect(def.description).not.toContain("Wird sofort gespeichert");
  });

  it("enthält die Lese-Werkzeuge der Stufe 2 mit dem Schema der App", () => {
    const by = (n: string) => DEFS.find((d) => d.name === n)!;
    expect(by("get_measurements").inputSchema.required).toEqual(["art"]);
    expect(Object.keys(by("get_measurements").inputSchema.properties)).toEqual(["art", "days"]);
    expect(Object.keys(by("get_wellbeing").inputSchema.properties)).toEqual(["days"]);
    expect(Object.keys(by("get_experiments").inputSchema.properties)).toEqual(["status"]);
    expect(Object.keys(by("get_longevity").inputSchema.properties)).toEqual([]);
    expect(DEFS.map((d) => d.name)).toHaveLength(26);
  });
});

describe("Guardrail-Texte", () => {
  it("nennen Arztvorbehalt, Notfall und selbst erfasste Daten, ohne Diagnose oder Therapie zu geben", () => {
    expect(INSTRUCTIONS).toMatch(/keine Diagnosen/);
    expect(INSTRUCTIONS).toMatch(/keine Therapieempfehlungen/);
    expect(INSTRUCTIONS).toMatch(/Selbst erfasste Daten/);
    expect(INSTRUCTIONS).toMatch(/112/);
    expect(INSTRUCTIONS).toMatch(/0800 111 0 111/);
    expect(INSTRUCTIONS).toMatch(/propose_entry/);
    /* die ersten 512 Zeichen stehen für sich (ChatGPT): Grundsatz und Lesen/Vorschlag */
    expect(INSTRUCTIONS.slice(0, 512)).toMatch(/Selbst erfasste Daten/);
    expect(INSTRUCTIONS.slice(0, 512)).toMatch(/Vorschlag/);
    expect(REGELN.join(" ")).toMatch(/Therapieempfehlungen/);
    expect(REGELN.join(" ")).toMatch(/selbst erfasst/);
    for (const s of [SUFFIX_READ, SUFFIX_PROPOSE, SUFFIX_ENTRY]) expect(s).toMatch(/Arztvorbehalt/);
    expect(SUFFIX_READ).toMatch(/Selbst erfasste Daten/);
    expect(SUFFIX_ENTRY).toMatch(/Selbst erfasste Daten/);
    expect(SUFFIX_ENTRY).toMatch(/nie Empfohlenes/);
  });
});

describe("Eingabeprüfung von propose_entry", () => {
  const check = (art: string, input: unknown) => validateEntry(art, input, ENTRIES[art].inputSchema);
  const ok = (art: string, input: unknown) => {
    const r = check(art, input);
    if (!r.ok) throw new Error(art + ": " + r.fehler);
    return r.input;
  };
  const bad = (art: string, input: unknown): string => {
    const r = check(art, input);
    if (r.ok) throw new Error("sollte abgelehnt werden: " + art + " " + JSON.stringify(input));
    return r.fehler;
  };

  it("nimmt gültige Eingaben jeder Art an", () => {
    ok("wellbeing", { werte: { energie: 4, stress: 2 }, symptome: [{ tag: "Test", staerke: 2 }], notiz: "x", morgen: { kss: 3, erholt: 4, qualitaet: 5 }, datum: today() });
    ok("intake", { zeit: "Morgens" });
    ok("intake", { zeit: "Sleep", items: ["Testmittel"], genommen: false });
    ok("intake", { zeit: "Training abends" });         /* weitere Einnahmezeit aus den Daten der App (freier Text) */
    ok("injection", { praeparat: "Testpräparat", dosis_mg: 10, dosis_text: "10 mg", stelle: "Bauch", zeit: "08:30", notiz: "x" });
    ok("measurement", { art: "gewicht", wert: 80.5 });
    ok("measurement", { art: "blutdruck", sys: 120, dia: 80, puls: 60, zeit: "07:30" });
    ok("measurement", { art: "griffkraft", links_kg: 40 });
    ok("measurement", { art: "vo2max", wert: 45, methode: "Test" });
    ok("measurement", { art: "koerperzusammensetzung", felder: { koerperfett_pct: 18, viszeralfett_einheit: "level" } });
    ok("measurement", { art: "taille", wert: 90 });
    ok("note", { text: "Eine Notiz", bezug: "exp1" });
    ok("meal", { items: [{ ref: "hafer", f: 1.5 }, { name: "Apfel", menge_text: "1 Stück" }], mahlzeit: "Frühstück" });
    ok("set", { uebung: "Testübung", kg: 20, wdh: 8 });
    ok("set", { uebung: "Planke", sekunden: 45 });
    ok("day", {});
    ok("day", { ausgelassen: ["abend"], extra: [{ name: "Apfel" }], notiz: "x" });
    ok("session", { uebungen: [{ name: "Testübung", saetze: [{ kg: 20, wdh: 8 }] }], loc: "home" });
    ok("eeg_night", { start: "23:10", ende: "07:05", tief_min: 50.5, rem_min: 100, leicht_min: 280, wach_min: 40, score: 70, intensitaet: 40, position: { links: 120, ruecken: 200 }, geraet: "muse_s" });
  });

  it("prüft die Muse-Schlafnacht (eeg_night)", () => {
    const base = { start: "23:10", ende: "07:05", tief_min: 50, rem_min: 100, leicht_min: 280, wach_min: 40 };
    ok("eeg_night", base);
    expect(bad("eeg_night", { ...base, start: "23.10" })).toMatch(/start muss HH:MM/);
    expect(bad("eeg_night", { ...base, ende: "7:05" })).toMatch(/ende muss HH:MM/);
    expect(bad("eeg_night", { ...base, score: 101 })).toMatch(/score muss eine Zahl zwischen 0 und 100/);
    expect(bad("eeg_night", { ...base, tief_min: 901 })).toMatch(/tief_min/);
    expect(bad("eeg_night", { ...base, hf_mittel: 20 })).toMatch(/hf_mittel/);
    expect(bad("eeg_night", { ...base, position: { oben: 5 } })).toMatch(/position/);
    expect(bad("eeg_night", { ...base, tief_min: undefined })).toMatch(/tief_min fehlt/);
    expect(bad("eeg_night", { ...base, datum: "2999-01-01" })).toMatch(/Zukunft/);
  });

  it("entfernt private Felder mit Unterstrich und lehnt unbekannte Felder ab", () => {
    expect(ok("note", { text: "x", _id: "../boese", _sid: "y" })).toEqual({ text: "x" });
    expect(bad("note", { text: "x", quelle: "manuell" })).toMatch(/Unbekannte Felder.*quelle/);
    expect(bad("intake", { zeit: "Morgens", dosis: 5 })).toMatch(/Erlaubt: datum, zeit\*, items, genommen/);
    expect(ok("note", { text: "x", bezug: null })).toEqual({ text: "x" }); /* null zählt als nicht gesetzt */
    /* __proto__ auf oberster Ebene fällt unter die privaten Felder; tiefer verschachtelt wird es abgelehnt; constructor ist ein unbekanntes Feld */
    expect(ok("note", JSON.parse('{"text":"x","__proto__":{"a":1}}'))).toEqual({ text: "x" });
    expect(bad("note", { text: "x", constructor: 1 })).toMatch(/Unbekannte Felder.*constructor/);
    expect(bad("measurement", { art: "koerperzusammensetzung", felder: JSON.parse('{"__proto__":1}') })).toMatch(/felder enthält das unzulässige Feld __proto__/);
  });

  it("verlangt Pflichtfelder, Typen und Aufzählungswerte", () => {
    expect(bad("note", {})).toMatch(/text fehlt/);
    expect(bad("intake", { items: ["a"] })).toMatch(/zeit fehlt/);
    expect(bad("intake", { zeit: 5 })).toMatch(/zeit muss Text sein/);
    expect(bad("intake", { zeit: "x".repeat(81) })).toMatch(/höchstens 80 Zeichen/);
    expect(bad("injection", { dosis_mg: 5 })).toMatch(/praeparat fehlt/);
    expect(bad("injection", { praeparat: "x", dosis_mg: "viel" })).toMatch(/dosis_mg muss Zahl sein/);
    expect(bad("set", { uebung: "x", wdh: 8.5 })).toMatch(/wdh muss ganze Zahl sein/);
    expect(bad("measurement", { wert: 80 })).toMatch(/art fehlt/);
    expect(bad("measurement", { art: "puls", wert: 80 })).toMatch(/einer von gewicht/);
    expect(bad("meal", {})).toMatch(/items fehlt/);
    expect(bad("session", { uebungen: "viele" })).toMatch(/Liste/);
    expect(bad("wellbeing", "text")).toMatch(/Objekt/);
    expect(bad("wellbeing", [1])).toMatch(/Objekt/);
    expect(bad("wellbeing", null)).toMatch(/Objekt/);
  });

  it("prüft Wertebereiche je Art", () => {
    expect(bad("wellbeing", {})).toMatch(/Mindestens eines/);
    expect(bad("wellbeing", { werte: { energie: 7 } })).toMatch(/werte\.energie muss eine Zahl von 1 bis 5/);
    expect(bad("wellbeing", { werte: {} })).toMatch(/nicht leer/);
    expect(bad("wellbeing", { symptome: [{ staerke: 1 }] })).toMatch(/tag/);
    expect(bad("wellbeing", { symptome: [{ tag: "x", staerke: 5 }] })).toMatch(/staerke/);
    expect(bad("wellbeing", { morgen: { kss: 10 } })).toMatch(/kss/);
    expect(bad("measurement", { art: "gewicht", wert: 5 })).toMatch(/zwischen 20 und 400/);
    expect(bad("measurement", { art: "blutdruck", sys: 80, dia: 90 })).toMatch(/sys muss größer als dia/);
    expect(bad("measurement", { art: "blutdruck", sys: 120 })).toMatch(/dia/);
    expect(bad("measurement", { art: "griffkraft" })).toMatch(/links_kg und\/oder rechts_kg/);
    expect(bad("measurement", { art: "koerperzusammensetzung" })).toMatch(/felder fehlt/);
    expect(bad("measurement", { art: "groesse", wert: 180 })).toMatch(/propose_config/);
    expect(bad("measurement", { art: "gewicht", wert: 80, zeit: "25:00" })).toMatch(/HH:MM/);
    expect(bad("injection", { praeparat: "x", zeit: "8 Uhr" })).toMatch(/HH:MM/);
    expect(bad("set", { uebung: "x" })).toMatch(/wdh/);
    expect(bad("set", { uebung: "x", wdh: 5000 })).toMatch(/wdh muss zwischen/);
    expect(bad("meal", { items: [{ f: 1 }] })).toMatch(/ref oder name/);
    expect(bad("meal", { items: Array.from({ length: 21 }, () => ({ name: "x" })) })).toMatch(/Höchstens 20/);
    expect(bad("session", { uebungen: [{ name: "x", saetze: [] }] })).toMatch(/name und saetze/);
    expect(bad("session", { uebungen: Array.from({ length: 16 }, () => ({ name: "x", saetze: [{ wdh: 5 }] })) })).toMatch(/Höchstens 15/);
    expect(bad("session", { uebungen: [{ name: "x", saetze: [{ kg: 5 }] }] })).toMatch(/wdh/);
    expect(bad("intake", { zeit: "Morgens", items: [1] })).toMatch(/Namen oder Ids/);
  });

  it("prüft das Datum: Format, Kalender, Zukunft (mit einem Tag Zeitzonen-Spielraum), Untergrenze", () => {
    const now = Date.parse("2026-11-03T12:00:00Z");
    expect(dateProblem("2026-11-03", now)).toBeNull();
    expect(dateProblem("2026-11-04", now)).toBeNull(); /* lokale Zeit kann voraus sein */
    expect(dateProblem("2026-11-06", now)).toMatch(/Zukunft/);
    expect(dateProblem("2026-02-30", now)).toMatch(/Kalenderdatum/);
    expect(dateProblem("3.11.2026", now)).toMatch(/JJJJ-MM-TT/);
    expect(dateProblem("1999-12-31", now)).toMatch(/zu weit zurück/);
    expect(bad("note", { text: "x", datum: "morgen" })).toMatch(/JJJJ-MM-TT/);
    expect(bad("note", { text: "x", datum: "2999-01-01" })).toMatch(/Zukunft/);
  });

  it("begrenzt Textlänge, Tiefe, Listen und Gesamtgröße", () => {
    expect(bad("note", { text: "x".repeat(2001) })).toMatch(/zu lang/);
    expect(bad("wellbeing", { symptome: Array.from({ length: 21 }, () => ({ tag: "x" })) })).toMatch(/Höchstens 20/);
    expect(bad("measurement", { art: "koerperzusammensetzung", felder: { a: { b: { c: { d: { e: { f: { g: 1 } } } } } } } })).toMatch(/verschachtelt|Zahl/);
    expect(bad("wellbeing", { notiz: "x", morgen: { kss: 3, a: Array.from({ length: 101 }, () => 1) } })).toMatch(/zu viele Einträge/);
    /* 8 Notizen zu je 2000 Zeichen ergäben weit mehr als die erlaubten 16 KB, ein einzelnes Feld ist aber schon begrenzt */
    expect(ENTRY_MAX_BYTES).toBe(16 * 1024);
    const many = Array.from({ length: 12 }, (_, i) => ({ tag: "t" + i, text: "y".repeat(1900) }));
    expect(bad("wellbeing", { symptome: many })).toMatch(/zu groß/);
    expect(ENTRY_MAX_BYTES).toBeLessThan(LIMITS.proposalInputBytes);
  });
});
