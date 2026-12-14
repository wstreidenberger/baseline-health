/* scripts/setup.mjs gegen eine wrangler-Attrappe: alle 9 Schritte, Idempotenz, Domain-Variante, Geheimnisse nur über stdin. */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..", "..");
const script = path.join(root, "scripts", "setup.mjs");
const fake = path.join(here, "fake-wrangler.mjs");

let dir = "";
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), "bl-setup-test-")); });

function run(args: string[], extraEnv: Record<string, string> = {}) {
  const r = spawnSync(process.execPath, [script, ...args], {
    cwd: root, encoding: "utf8", input: "", timeout: 60000,
    env: { ...process.env, NO_COLOR: "1", BL_SETUP_WRANGLER: fake, BL_SETUP_OUT: dir, FAKE_WR_STATE: path.join(dir, "fake-state.json"), FAKE_WR_LOG: path.join(dir, "calls.log"), ...extraEnv },
  });
  return { code: r.status, out: (r.stdout || "") + (r.stderr || "") };
}
const calls = () => (fs.existsSync(path.join(dir, "calls.log")) ? fs.readFileSync(path.join(dir, "calls.log"), "utf8").split("\n").filter(Boolean) : []);
const fakeState = () => JSON.parse(fs.readFileSync(path.join(dir, "fake-state.json"), "utf8"));
const cfg = () => fs.readFileSync(path.join(dir, "wrangler.deploy.toml"), "utf8");

describe("setup.mjs --dry-run", () => {
  it("zeigt alle 9 Schritte und führt nichts aus", () => {
    const r = run(["--dry-run"]);
    expect(r.code).toBe(0);
    for (let i = 1; i <= 9; i++) expect(r.out).toContain(`[${i}/9]`);
    expect(r.out).toContain("wrangler d1 create baseline-cloud --jurisdiction=eu");
    expect(r.out).toContain("wrangler kv namespace create baseline-cloud-OAUTH_KV");
    expect(r.out).toContain("wrangler secret put GOOGLE_CLIENT_SECRET".replace("GOOGLE_CLIENT_SECRET", "SESSION_SECRET"));
    expect(calls()).toEqual([]);
    expect(fs.existsSync(path.join(dir, "wrangler.deploy.toml"))).toBe(false);
  });
});

describe("setup.mjs gegen die Attrappe", () => {
  it("richtet alles ein: Konto-Anmeldung, KV, D1 (eu), Migrationen, Geheimnisse, zwei Deploys, Zusammenfassung", () => {
    const r = run(["--google-client-id", "test-client.apps.googleusercontent.com", "--no-smoke"]);
    expect(r.code).toBe(0);
    for (let i = 1; i <= 9; i++) expect(r.out).toContain(`[${i}/9]`);
    const c = calls();
    expect(c).toContain("kv namespace create baseline-cloud-OAUTH_KV");
    expect(c).toContain("d1 create baseline-cloud --jurisdiction=eu");
    expect(c.some((x) => x.startsWith("d1 migrations apply baseline-cloud --remote -c "))).toBe(true);
    expect(c.filter((x) => x.startsWith("secret put ")).map((x) => x.split(" ")[2]).sort()).toEqual(["CODE_PEPPER", "SESSION_SECRET"]);
    expect(c.filter((x) => x.startsWith("deploy"))).toHaveLength(2); /* zweiter Deploy trägt BASE_URL ein */
    const st = fakeState();
    expect(st.deploys.map((d: any) => d.baseUrl)).toEqual(["", "https://baseline-cloud.testkonto.workers.dev"]);

    const toml = cfg();
    expect(toml).not.toMatch(/__OAUTH_KV_ID__|__D1_ID__/);
    expect(toml).toContain(`id = "${st.kv[0].id}"`);
    expect(toml).toContain(`database_id = "${st.d1[0].uuid}"`);
    expect(toml).toContain('GOOGLE_CLIENT_ID = "test-client.apps.googleusercontent.com"');
    expect(toml).toContain('BASE_URL = "https://baseline-cloud.testkonto.workers.dev"');
    expect(toml).toContain('DEV_MODE = "0"');
    expect(toml).toContain('EMAIL_MODE = "off"');
    expect(toml).not.toMatch(/^\[\[routes\]\]/m);
    expect(toml).not.toMatch(/^\[\[send_email\]\]/m);
    expect(toml).toContain("workers_dev = true");

    /* Zusammenfassung */
    expect(r.out).toContain("https://baseline-cloud.testkonto.workers.dev/mcp");
    expect(r.out).toContain("https://baseline-cloud.testkonto.workers.dev/login/google/callback");
    expect(r.out).toContain("https://baseline-cloud.testkonto.workers.dev/account/delete");
    expect(r.out).toContain('"cloudUrl": "https://baseline-cloud.testkonto.workers.dev"');
    /* ohne Terminal kann das Google-Geheimnis nicht abgefragt werden: klarer Hinweis statt Absturz */
    expect(r.out).toMatch(/Noch setzen:.*GOOGLE_CLIENT_SECRET/);

    /* Geheimnisse: Werte nur über stdin, nie in Argumenten, Ausgabe oder Konfiguration */
    expect(Object.keys(st.secrets).sort()).toEqual(["CODE_PEPPER", "SESSION_SECRET"]);
    for (const v of Object.values(st.secrets) as string[]) {
      expect(v).toMatch(/^[A-Za-z0-9+/]{43}=$/);
      expect(c.join("\n")).not.toContain(v);
      expect(r.out).not.toContain(v);
      expect(toml).not.toContain(v);
      expect(fs.readFileSync(path.join(dir, ".setup-state.json"), "utf8")).not.toContain(v);
    }
  });

  it("ist idempotent: zweiter Lauf legt nichts neu an, setzt keine Geheimnisse und deployt einmal", () => {
    run(["--google-client-id", "test-client.apps.googleusercontent.com", "--no-smoke"]);
    const before = calls().length;
    const secretsBefore = JSON.stringify(fakeState().secrets);
    const r = run(["--no-smoke"]);
    expect(r.code).toBe(0);
    const c = calls().slice(before);
    expect(c.some((x) => x.startsWith("kv namespace create"))).toBe(false);
    expect(c.some((x) => x.startsWith("d1 create"))).toBe(false);
    expect(c.some((x) => x.startsWith("secret put"))).toBe(false);
    expect(c.filter((x) => x.startsWith("deploy"))).toHaveLength(1);
    expect(JSON.stringify(fakeState().secrets)).toBe(secretsBefore);
    expect(r.out).toContain("übersprungen");
    expect(cfg()).toContain('GOOGLE_CLIENT_ID = "test-client.apps.googleusercontent.com"'); /* aus dem gemerkten Zustand */
  });

  it("erneuert Geheimnisse nur mit --rotate", () => {
    run(["--no-smoke"]);
    const first = fakeState().secrets.SESSION_SECRET;
    run(["--no-smoke"]);
    expect(fakeState().secrets.SESSION_SECRET).toBe(first);
    run(["--no-smoke", "--rotate"]);
    expect(fakeState().secrets.SESSION_SECRET).not.toBe(first);
  });

  it("schaltet die Domain-Variante ohne Codeänderung zu: Custom Domain, E-Mail-Binding, nur ein Deploy", () => {
    const r = run(["--domain", "cloud.example.test", "--email", "cloudflare", "--email-from", "Baseline <login@example.test>", "--email-allow", "a@example.test", "--no-smoke"]);
    expect(r.code).toBe(0);
    const toml = cfg();
    expect(toml).toContain('[[routes]]\npattern = "cloud.example.test"\ncustom_domain = true');
    expect(toml).toContain('[[send_email]]\nname = "EMAIL"');
    expect(toml).toContain("workers_dev = false");
    expect(toml).toContain('BASE_URL = "https://cloud.example.test"');
    expect(toml).toContain('EMAIL_MODE = "cloudflare"');
    expect(toml).toContain('EMAIL_FROM = "Baseline <login@example.test>"');
    expect(toml).toContain('EMAIL_ALLOWLIST = "a@example.test"');
    expect(calls().filter((x) => x.startsWith("deploy"))).toHaveLength(1);
    expect(r.out).toContain("https://cloud.example.test/mcp");
  });

  it("verlangt für resend den API-Schlüssel und für Google das Client-Geheimnis (nie aus Dateien)", () => {
    const r = run(["--email", "resend", "--google-client-id", "x.apps.googleusercontent.com", "--no-smoke"]);
    expect(r.out).toMatch(/GOOGLE_CLIENT_SECRET/);
    expect(r.out).toMatch(/RESEND_API_KEY/);
    expect(r.out).toContain("onboarding@resend.dev");
    expect(cfg()).toContain('EMAIL_MODE = "resend"');
    expect(Object.keys(fakeState().secrets)).not.toContain("RESEND_API_KEY");
  });

  it("übernimmt Client-ID und Secret aus der heruntergeladenen Google-JSON (--google-json), ohne das Secret anzuzeigen oder zu speichern", () => {
    const gj = path.join(dir, "client_secret_test.apps.googleusercontent.com.json");
    fs.writeFileSync(gj, JSON.stringify({ web: { client_id: "123-abc.apps.googleusercontent.com", client_secret: "TEST-geheim-123", redirect_uris: ["https://x.workers.dev/login/google/callback"] } }));
    const r = run(["--google-json", gj, "--no-smoke"]);
    expect(r.code).toBe(0);
    expect(fakeState().secrets.GOOGLE_CLIENT_SECRET).toBe("TEST-geheim-123");
    expect(cfg()).toContain('GOOGLE_CLIENT_ID = "123-abc.apps.googleusercontent.com"');
    expect(r.out).not.toContain("TEST-geheim-123");
    expect(fs.readFileSync(path.join(dir, ".setup-state.json"), "utf8")).not.toContain("TEST-geheim-123");
    expect(cfg()).not.toContain("TEST-geheim-123");
    expect(r.out).toMatch(/enthält das Google-Secret/);
  });

  it("lehnt eine Datei ohne client_secret ab", () => {
    const gj = path.join(dir, "kaputt.json");
    fs.writeFileSync(gj, JSON.stringify({ web: { client_id: "123-abc.apps.googleusercontent.com" } }));
    const r = run(["--google-json", gj, "--no-smoke"]);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/client_secret fehlt/);
  });

  it("behandelt E-Mail-Modus log als lokal-only und lässt ihn auf dem Server aus", () => {
    const r = run(["--email", "log", "--no-smoke"]);
    expect(r.out).toMatch(/log funktioniert nur lokal/);
    expect(cfg()).toContain('EMAIL_MODE = "off"');
  });

  it("meldet sich bei Bedarf an (wrangler login) und warnt bei D1 außerhalb der EU", () => {
    const first = run(["--no-smoke"], { FAKE_LOGGED_OUT: "1" });
    expect(first.code).toBe(0);
    expect(calls()).toContain("login");
    const second = run(["--no-smoke"], { FAKE_JURISDICTION: "fedramp" });
    expect(second.out).toMatch(/Jurisdiktion "fedramp", nicht eu/);
    expect(second.out).toMatch(/Es wird nichts automatisch gelöscht/);
  });

  it("--check ändert nichts und meldet fehlende Anmeldung verständlich", () => {
    const r = run(["--check"], { FAKE_LOGGED_OUT: "1" });
    expect(r.code).toBe(0);
    expect(r.out).toContain("nicht angemeldet");
    expect(calls()).not.toContain("login");
    expect(fs.existsSync(path.join(dir, "wrangler.deploy.toml"))).toBe(false);
  });

  it("--check nach Einrichtung zeigt den Status ohne zu schreiben", () => {
    run(["--google-client-id", "x.apps.googleusercontent.com", "--no-smoke"]);
    const n = calls().length;
    const r = run(["--check", "--no-smoke"]);
    expect(r.code).toBe(0);
    expect(r.out).toContain("[9/9]");
    const c = calls().slice(n);
    expect(c.some((x) => /^(kv namespace create|d1 create|secret put|deploy|d1 migrations apply|login)/.test(x))).toBe(false);
  });
});

describe("setup.mjs --coach", () => {
  it("Trockenlauf zeigt ANTHROPIC_API_KEY als verdeckte Eingabe und die Coach-Variablen, ohne etwas auszuführen", () => {
    const r = run(["--dry-run", "--coach", "allowlist", "--coach-allow", "a@x.de"]);
    expect(r.code).toBe(0);
    expect(r.out).toContain("wrangler secret put ANTHROPIC_API_KEY");
    expect(r.out).toMatch(/\(verdeckte Eingabe\) \| npx wrangler secret put ANTHROPIC_API_KEY/);
    expect(r.out).toContain("COACH_MODE=allowlist");
    expect(r.out).toContain("COACH_ALLOWLIST=a@x.de");
    expect(calls()).toEqual([]);
  });
  it("ohne Terminal: Coach-Variablen in der Deploy-Konfiguration, Schlüssel als TODO und nie gesetzt", () => {
    const r = run(["--coach", "allowlist", "--coach-allow", "A@x.de, b@y.de", "--coach-model", "claude-test-5", "--no-smoke"]);
    expect(r.code).toBe(0);
    const toml = cfg();
    expect(toml).toContain('COACH_MODE = "allowlist"');
    expect(toml).toContain('COACH_ALLOWLIST = "a@x.de,b@y.de"');
    expect(toml).toContain('COACH_MODEL = "claude-test-5"');
    expect(r.out).toMatch(/Noch setzen:.*secret put ANTHROPIC_API_KEY/);
    expect(r.out).toContain("Spend-Limit");
    expect(Object.keys(fakeState().secrets)).not.toContain("ANTHROPIC_API_KEY");
    expect(fs.readFileSync(path.join(dir, ".setup-state.json"), "utf8")).toContain('"coachMode": "allowlist"');
  });
  it("Standardlauf: Coach aus, genau die zwei Geheimnisse, kein Schlüssel-Hinweis", () => {
    const r = run(["--no-smoke"]);
    expect(r.code).toBe(0);
    expect(Object.keys(fakeState().secrets).sort()).toEqual(["CODE_PEPPER", "SESSION_SECRET"]);
    expect(cfg()).toContain('COACH_MODE = "off"');
    expect(cfg()).toContain('COACH_ALLOWLIST = ""');
    expect(r.out).not.toContain("ANTHROPIC_API_KEY");
  });
  it("lehnt ungültige Angaben ab", () => {
    for (const a of [["--coach", "alle"], ["--coach", "allowlist"], ["--coach", "allowlist", "--coach-allow", "keine-adresse"], ["--coach", "all", "--coach-model", "mit leerzeichen"]]) {
      const r = run(["--dry-run", ...a]);
      expect(r.code).toBe(1);
      expect(r.out).toMatch(/--coach/);
    }
  });
});

describe("Hilfsfunktionen", () => {
  it("rendert die Deploy-Konfiguration und prüft Argumente", async () => {
    const mod: any = await import(pathToFileURL(script).href);
    const tpl = fs.readFileSync(path.join(root, "wrangler.toml"), "utf8");
    const out: string = mod.renderDeployConfig(tpl, { kvId: "a".repeat(32), d1Id: "b".repeat(8), baseUrl: "", googleClientId: 'x"y', emailMode: "off", emailFrom: "", emailAllow: "", domain: "" });
    expect(out).toContain('GOOGLE_CLIENT_ID = "x\\"y"');
    expect(out).not.toContain("# ---- vom Setup ergänzt ----");
    expect(() => mod.parseArgs(["--unbekannt"])).toThrow(/Unbekannte Option/);
    expect(() => mod.parseArgs(["--domain"])).toThrow(/fehlt der Wert/);
    expect(mod.parseArgs(["--domain=a.b", "--rotate"]).values.domain).toBe("a.b");
    expect(() => mod.planFromOptions(mod.parseArgs(["--email", "post"]), {})).toThrow(/off, cloudflare, resend oder log/);
  });
});
