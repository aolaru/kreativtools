const { defineConfig, devices } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests/e2e',
  timeout: 30_000,
  fullyParallel: true,
  workers: process.env.CI ? 2 : undefined,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [['list'], ['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'on-first-retry',
  },
  webServer: {
    command: 'python3 -m http.server 4173',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', testMatch: /(?:pdf-(?:metadata|improvements|pages)|consolidated-features|data-safety|export-fidelity|tool-session|finder|sample-library|tools-menu|base64|json-validator|xml-validator|test-lab|ai-tools)\.spec\.js/, use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', testMatch: /(?:pdf-(?:metadata|improvements|pages)|consolidated-features|data-safety|export-fidelity|tool-session|finder|sample-library|tools-menu|base64|json-validator|xml-validator|test-lab|ai-tools)\.spec\.js/, use: { ...devices['Desktop Safari'] } },
  ],
});
