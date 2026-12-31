/**
 * NMW.1F.C.1142.7EA — Configuração de testes E2E compatível com Playwright.
 * Referência: https://github.com/microsoft/playwright
 *
 * Para executar em ambiente com @playwright/test instalado:
 *   npm run test:e2e
 * Para smoke test HTTP imediato sem Chromium:
 *   npm run test:smoke
 */
const baseURL = process.env.E2E_BASE_URL || 'http://127.0.0.1:3000';

/** @type {import('@playwright/test').PlaywrightTestConfig} */
export default {
  testDir: './e2e',
  testMatch: /.*\.spec\.(mjs|js|ts)/,
  timeout: 30_000,
  expect: {
    timeout: 8_000,
  },
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  projects: [
    {
      name: 'chromium-desktop',
      use: { viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'chromium-mobile',
      use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
    },
  ],
  webServer: {
    command: 'npm run dev',
    url: `${baseURL}/health`,
    reuseExistingServer: true,
    timeout: 60_000,
  },
};
