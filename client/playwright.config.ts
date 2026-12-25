import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;
// The dev server with the component samples of `/_kit`.
const KIT_PORT = 4174;
const KIT_SPEC = 'kit.spec.ts';
const isCI = Boolean(process.env['CI']);
// Set to test a running deployment (for example the container) instead of `vite preview`.
const externalBaseUrl = process.env['E2E_BASE_URL'];

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  reporter: isCI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: externalBaseUrl ?? `http://localhost:${String(PORT)}`,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', testIgnore: KIT_SPEC, use: { ...devices['Desktop Chrome'] } },
    // A deployment has no component samples.
    ...(externalBaseUrl === undefined
      ? [
          {
            name: 'kit',
            testMatch: KIT_SPEC,
            use: {
              ...devices['Desktop Chrome'],
              baseURL: `http://127.0.0.1:${String(KIT_PORT)}`,
            },
          },
        ]
      : []),
  ],
  // The production bundle served by `vite preview`, with the API mocked by MSW.
  webServer: externalBaseUrl
    ? undefined
    : [
        {
          command: 'pnpm exec vite build && pnpm exec vite preview',
          url: `http://localhost:${String(PORT)}`,
          reuseExistingServer: !isCI,
          env: { APP_ENABLE_MOCKS: 'true' },
          timeout: 120_000,
        },
        {
          command: `pnpm exec vite --mode kit --port ${String(KIT_PORT)}`,
          url: `http://127.0.0.1:${String(KIT_PORT)}`,
          reuseExistingServer: !isCI,
          env: { APP_ENABLE_MOCKS: 'true' },
          timeout: 120_000,
        },
      ],
});
