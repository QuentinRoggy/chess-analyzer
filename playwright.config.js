import { defineConfig } from '@playwright/test';

// CHROME_PATH : utiliser un Chrome déjà installé au lieu de celui de Playwright.
const launchOptions = process.env.CHROME_PATH
  ? { executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] }
  : {};
const phone = { hasTouch: true, isMobile: true, deviceScaleFactor: 2 };

export default defineConfig({
  testDir: 'test/e2e',
  timeout: 120_000,
  expect: { timeout: 20_000 },
  workers: process.env.CI ? 2 : 1, // Stockfish occupe déjà plusieurs cœurs
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: 'http://127.0.0.1:8081', launchOptions, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    { name: 'ordinateur', use: { viewport: { width: 1360, height: 860 } } },
    { name: 'telephone', use: { viewport: { width: 390, height: 844 }, ...phone } },
  ],
  webServer: [
    { command: 'node test/e2e/fake-chesscom.mjs', url: 'http://127.0.0.1:9912/ping' },
    {
      command: 'node dev-server.mjs',
      url: 'http://127.0.0.1:8081/',
      env: { PORT: '8081', CHESS_API: 'http://127.0.0.1:9912/pub/' },
    },
  ],
});
