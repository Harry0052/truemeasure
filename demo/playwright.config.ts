import { defineConfig } from '@playwright/test';

// BASE_URL points the same tests at the deployed site (CI smoke job); otherwise the local build is served.
const live = process.env.BASE_URL;
const port = Number(process.env.DEMO_PORT ?? 4173);
const local = `http://127.0.0.1:${port}/`;

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  retries: live ? 2 : 0,
  reporter: [['list']],
  use: { baseURL: live ?? local, trace: 'off', colorScheme: 'light' },
  webServer: live
    ? undefined
    : { command: 'npm run preview', url: local, reuseExistingServer: false, timeout: 60_000 },
});
