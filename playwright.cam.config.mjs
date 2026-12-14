import { defineConfig, devices } from '@playwright/test';

/* Tests der Aufnahme-Seite cam/index.html (Progress Cam, Paket P7): statisch ausgeliefert, Fake-Kamera in Chromium.
   Port per BL_PORT (Standard 4390). Aufruf: npx playwright test -c playwright.cam.config.mjs --workers=1 */
const port = Number(process.env.BL_PORT || 4390);

export default defineConfig({
  testDir: 'test/cam',
  testMatch: '**/*.spec.mjs',
  outputDir: 'test-results/cam',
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
    permissions: ['camera'],
    launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
    trace: 'off'
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 375, height: 812 } } }],
  webServer: {
    command: `npx http-server cam -p ${port} -a 127.0.0.1 -c-1 -s`,
    url: `http://127.0.0.1:${port}/index.html`,
    reuseExistingServer: true,
    timeout: 30000
  }
});
