import { defineConfig, devices } from '@playwright/test';

/* Gym-Simulation (Nachttest 26./27.11.2026): Trainings-App wie am Handy im Gym, gegen den Artifact-Build (www-artifact/) mit simuliertem window.claude.
   Daten: Kopie von des Nutzers Trainingsdaten nur über BL_REAL_EXPORT (Pfad außerhalb des Repos), sonst synthetisches Fixture. Nie in die echte DB.
   Parallel: jeder Lauf eigener BL_PORT. Testordner per BL_GYM_DIR (Standard test/gym). */
const port = Number(process.env.BL_PORT || 4180);
const www = process.env.BL_WWW || 'www-artifact';

export default defineConfig({
  testDir: process.env.BL_GYM_DIR || 'test/gym',
  testMatch: '**/*.spec.mjs',
  outputDir: 'test-results/gym-' + port,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120000,
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    viewport: { width: 375, height: 812 },
    hasTouch: true,
    isMobile: true,
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    trace: 'off'
  },
  projects: [{ name: 'handy', use: { ...devices['Desktop Chrome'], viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1, ...(process.env.BL_CHROME ? { launchOptions: { executablePath: process.env.BL_CHROME } } : {}) } }],
  webServer: {
    command: `npx http-server ${www} -p ${port} -a 127.0.0.1 -c-1 -s`,
    url: `http://127.0.0.1:${port}/index.html`,
    reuseExistingServer: true,
    timeout: 30000
  }
});
