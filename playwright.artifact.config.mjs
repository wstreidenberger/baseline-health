import { defineConfig, devices } from '@playwright/test';

/* Tests des Artifact-Ziels (BL_TARGET=artifact): laufen gegen www-artifact/ bzw. $BL_WWW mit einem simulierten window.claude (test/artifact/fake-claude.mjs).
   Port per BL_PORT. Echte Daten nur über die Umgebungsvariable BL_REAL_EXPORT (Pfad zur Exportdatei), nie im Repo. */
const port = Number(process.env.BL_PORT || 4174);
const www = process.env.BL_WWW || 'www-artifact';

export default defineConfig({
  testDir: 'test/artifact',
  testMatch: '**/*.spec.mjs',
  outputDir: 'test-results/artifact',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90000,
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    viewport: { width: 375, height: 812 },
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    trace: 'off'
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 375, height: 812 }, ...(process.env.BL_CHROME ? { launchOptions: { executablePath: process.env.BL_CHROME } } : {}) } }],
  webServer: {
    command: `npx http-server ${www} -p ${port} -a 127.0.0.1 -c-1 -s`,
    url: `http://127.0.0.1:${port}/index.html`,
    reuseExistingServer: true,
    timeout: 30000
  }
});
