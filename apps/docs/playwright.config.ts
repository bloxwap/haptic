import { defineConfig, devices } from '@playwright/test';

const remote = process.env.DOCS_URL;
const explicitPort = process.env.DOCS_PORT;
const port = explicitPort ? Number(explicitPort) : undefined;
const reuseExistingServer = process.env.PW_REUSE_SERVER === '1';

export default defineConfig({
  testDir: 'test',
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 6 : undefined,
  use: {
    ...(remote ? { baseURL: remote } : port !== undefined ? { baseURL: `http://127.0.0.1:${port}/haptic/` } : {}),
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    { name: 'mobile-chromium', use: { ...devices['Pixel 7'] } },
  ],
  webServer: remote
    ? undefined
    : port !== undefined
      ? { command: 'node scripts/preview.mjs', port, env: { PORT: String(port) }, reuseExistingServer }
      : {
          command: 'node scripts/preview.mjs',
          env: { PORT: '0' },
          reuseExistingServer: false,
          wait: { stdout: /Static docs: (?<playwright_test_base_url>http:\/\/127\.0\.0\.1:\d+\S*)/ },
        },
});
