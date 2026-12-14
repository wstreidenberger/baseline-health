import { defineConfig, devices } from '@playwright/test';

/* Tests laufen gegen den Web-Build (www/ bzw. $BL_WWW). Port per BL_PORT, damit parallele Läufe sich nicht stören. */
const port = Number(process.env.BL_PORT || 4173);
const www = process.env.BL_WWW || 'www';

export default defineConfig({
  testDir: 'test',
  testMatch: '**/*.spec.mjs',
  testIgnore: ['**/artifact/**', '**/cam/**', '**/gym/**'],   // Gym-Tests: playwright.gym.config.mjs (Touch-Handy)
    // Artifact-Tests: playwright.artifact.config.mjs gegen www-artifact/; Cam-Tests: playwright.cam.config.mjs
  outputDir: 'test-results/artifacts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60000,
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
