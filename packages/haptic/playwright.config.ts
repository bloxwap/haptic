import { defineConfig, devices } from '@playwright/test';

const explicitPort = process.env.HAPTIC_TEST_PORT;
const port = explicitPort ? Number(explicitPort) : undefined;
const reuseExistingServer = process.env.PW_REUSE_SERVER === '1';

export default defineConfig({
  testDir: 'test/browser',
  use: {
    ...(port !== undefined ? { baseURL: `http://127.0.0.1:${port}` } : {}),
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
  webServer: port !== undefined
    ? { command: 'node test/browser/server.mjs', port, env: { PORT: String(port) }, reuseExistingServer }
    : {
        command: 'node test/browser/server.mjs',
        env: { PORT: '0' },
        reuseExistingServer: false,
        wait: { stdout: /Fixture server: (?<playwright_test_base_url>http:\/\/127\.0\.0\.1:\d+)/ },
      },
});
