/* Drift-Test: src/tools/defs.json gegen die App-Quellen (src/core/40-tools.js, 41-tools-write.js, 50-goals.js, 34-importer.js).
   Der Server liest zur Laufzeit keine App-Quellen; defs.json wird mit `npm run defs` erzeugt. Dieser Test fällt auf, sobald die App
   ein Werkzeug ändert, hinzufügt oder direkt macht, ohne dass defs.json neu erzeugt wurde.
   Läuft nur, wenn die App-Quellen neben dem Server liegen (im Repo der Fall); sonst wird er übersprungen. */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(here, "..", "..");
const appSrc = path.resolve(serverRoot, "..", "src", "core", "41-tools-write.js");
const haveApp = fs.existsSync(appSrc);

interface Def {
  name: string; description: string; mutates: boolean; appTool: string | null; variants: string[]; koerper?: boolean;
  inputSchema: { properties: Record<string, unknown>; required?: string[] };
  entries?: Record<string, { appTool: string; inputSchema: { properties: Record<string, unknown>; required?: string[] } }>;
}
const defs = JSON.parse(fs.readFileSync(path.join(serverRoot, "src", "tools", "defs.json"), "utf8")) as Def[];

/* Werkzeuge der App, die der Connector bewusst (noch) nicht hat: eine neue Zeile hier ist eine Entscheidung, kein Zufall */
const READ_NOT_CACHED = ["get_experiment", "get_reminders", "get_protocols"]; /* get_experiment braucht eine id, get_reminders ist nicht Teil von F11, get_protocols (2.29.0) nur im App-Coach, Connector später */
const PROPOSE_NOT_IN_CONNECTOR = ["propose_change", "propose_delete", "propose_experiment", "propose_report", "propose_reminder", "propose_protocol_switch", "propose_geraetestufen", "propose_lebensmittel"]; /* propose_protocol_switch (2.29.0) und propose_geraetestufen (2.28.0): nur App-Coach; propose_lebensmittel (2.35.0): nur App-Coach */

/* Vorschlags-Werkzeuge der App, die der Connector unter gleichem Namen anbietet */
const PROPOSE_IN_CONNECTOR = ["propose_nutrition_profile"];

interface AppTool { name: string; description: string; inputSchema: { properties: Record<string, unknown>; required?: string[] }; koerper?: boolean }
function loadWriteTools() {
  const box = { BL: {} as { toolsWrite?: { DIRECT: string[]; PROPOSE: string[]; READ: string[]; tool(n: string): AppTool | null } } };
  vm.runInNewContext(fs.readFileSync(appSrc, "utf8"), box);
  return box.BL.toolsWrite!;
}

describe.skipIf(!haveApp)("defs.json gegen die App-Quellen", () => {
  it("stimmt mit der Erzeugung aus den App-Quellen überein (npm run defs:check)", () => {
    const out = execFileSync(process.execPath, [path.join(serverRoot, "scripts", "gen-defs.mjs"), "--check"], { cwd: serverRoot, encoding: "utf8" });
    expect(out).toMatch(/stimmt mit den App-Quellen überein \(26 Werkzeuge\)/);
  });

  it("hat in propose_entry für jedes direkte App-Werkzeug genau eine Art", () => {
    const tw = loadWriteTools();
    const entry = defs.find((d) => d.name === "propose_entry")!;
    const arts = Object.values(entry.entries!).map((e) => e.appTool);
    expect(arts.slice().sort()).toEqual(tw.DIRECT.slice().sort());
    for (const e of Object.values(entry.entries!)) {
      const app = tw.tool(e.appTool)!;
      expect(Object.keys(e.inputSchema.properties), e.appTool).toEqual(Object.keys(app.inputSchema.properties));
      expect(e.inputSchema.required ?? [], e.appTool).toEqual(app.inputSchema.required ?? []);
    }
  });

  it("führt jedes lesende App-Werkzeug aus 41-tools-write.js mit gleichem Namen, required und gleichen Eigenschaften", () => {
    const tw = loadWriteTools();
    const cached = tw.READ.filter((n) => !READ_NOT_CACHED.includes(n));
    expect(cached.slice().sort()).toEqual(defs.filter((d) => d.appTool && !d.mutates && tw.READ.includes(d.name)).map((d) => d.name).sort());
    for (const name of cached) {
      const app = tw.tool(name)!;
      const d = defs.find((x) => x.name === name)!;
      expect(d.description, name).toBe(app.description);
      expect(Object.keys(d.inputSchema.properties), name).toEqual(Object.keys(app.inputSchema.properties));
      expect(d.inputSchema.required ?? [], name).toEqual(app.inputSchema.required ?? []);
      expect(!!d.koerper, name).toBe(!!app.koerper);
      expect(d.mutates, name).toBe(false);
    }
  });

  it("kennt alle Vorschlags-Werkzeuge der App und nennt die, die der Connector (noch) nicht hat", () => {
    const tw = loadWriteTools();
    expect(tw.PROPOSE.slice().sort()).toEqual(PROPOSE_NOT_IN_CONNECTOR.concat(PROPOSE_IN_CONNECTOR).sort());
    for (const n of PROPOSE_NOT_IN_CONNECTOR) expect(defs.some((d) => d.name === n), n).toBe(false);
    for (const n of PROPOSE_IN_CONNECTOR) {
      const d = defs.find((x) => x.name === n)!;
      expect(d.mutates, n).toBe(true);
      expect(d.appTool, n).toBe(n);
      expect(Object.keys(d.inputSchema.properties), n).toEqual(Object.keys(tw.tool(n)!.inputSchema.properties));
    }
  });
});
