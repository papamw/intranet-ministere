import { defineConfig } from '@playwright/test';

/** Parcours de bout en bout avec la vraie API et la vraie base : l'application doit déjà tourner (FULLSTACK_URL). */
export default defineConfig({
  testDir: './e2e',
  testMatch: /fullstack\.spec\.ts/,
  workers: 1,
  retries: 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: process.env.FULLSTACK_URL ?? 'http://localhost:8080',
    browserName: 'chromium',
    viewport: { width: 1440, height: 900 },
  },
});
