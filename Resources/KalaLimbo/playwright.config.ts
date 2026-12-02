import { defineConfig, devices } from '@playwright/test';

const nodeEnv =
  (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!nodeEnv.CI,
  retries: nodeEnv.CI ? 1 : 0,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173/kalalimbo/',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        channel: nodeEnv.CI ? undefined : 'chrome',
        launchOptions: {
          args: [
            '--use-fake-ui-for-media-stream',
            '--use-fake-device-for-media-stream',
            '--autoplay-policy=no-user-gesture-required',
          ],
        },
      },
    },
  ],
  webServer: {
    command: 'npm run build && npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
    env: {
      ...nodeEnv,
      VITE_BASE_PATH: '/kalalimbo/',
    } as Record<string, string>,
    url: 'http://127.0.0.1:4173/kalalimbo/',
    reuseExistingServer: !nodeEnv.CI,
    timeout: 60000,
  },
});
