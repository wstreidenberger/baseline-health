import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

const here = path.dirname(fileURLToPath(import.meta.url));
/* src/generated/privacy.ts wird vom Worker importiert und ist nicht eingecheckt */
execFileSync(process.execPath, [path.join(here, "scripts", "build-privacy.mjs")], { stdio: "ignore" });

export default defineConfig({
  test: {
    projects: [
      {
        plugins: [
          cloudflareTest(async () => {
            const migrations = await readD1Migrations(path.join(here, "migrations"));
            return {
              wrangler: { configPath: "./wrangler.toml" },
              miniflare: {
                bindings: {
                  TEST_MIGRATIONS: migrations,
                  DEV_MODE: "1",
                  EMAIL_MODE: "log",
                  EMAIL_ALLOWLIST: "",
                  GOOGLE_CLIENT_ID: "test-google-client.apps.googleusercontent.com",
                  GOOGLE_CLIENT_SECRET: "test-google-secret",
                  RESEND_API_KEY: "re_test_key",
                  SESSION_SECRET: "test-session-secret-0123456789abcdef0123456789",
                  CODE_PEPPER: "test-code-pepper-0123456789abcdef0123456789",
                  ANTHROPIC_API_KEY: "test-anthropic-key-0123456789",
                  COACH_MODE: "all",
                  COACH_MODEL: "claude-test-5",
                  COACH_DAILY_REQUESTS: "5",
                  COACH_GLOBAL_DAILY_REQUESTS: "50",
                  COACH_MONTHLY_POINTS: "100000",
                },
              },
            };
          }),
        ],
        test: {
          name: "workers",
          include: ["test/unit/**/*.spec.ts"],
          setupFiles: ["./test/setup.ts"],
          testTimeout: 30000,
        },
      },
      {
        test: {
          name: "e2e",
          include: ["test/integration/**/*.spec.ts"],
          environment: "node",
          testTimeout: 60000,
          hookTimeout: 180000,
          globalSetup: ["./test/integration/global-setup.ts"],
        },
      },
    ],
  },
});
