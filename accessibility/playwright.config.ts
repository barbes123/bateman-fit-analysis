import { defineConfig, devices } from '@playwright/test';

/**
 * Accessibility checks run against a locally running Vite instance. Start it
 * separately with `npm run dev`, then run `npm run test:a11y`.
 */
export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { outputFolder: '../playwright-report/accessibility', open: 'never' }]],
  use: {
    ...devices['Desktop Chrome'],
    baseURL: 'http://127.0.0.1:3000',
    trace: 'retain-on-failure',
  },
  outputDir: '../test-results/accessibility',
});
