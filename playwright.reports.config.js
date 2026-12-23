import { defineConfig } from '@playwright/test';
import config from './playwright.config.js';

// This opt-in browser contract never uses a real Supabase client or sends an email.
const url = 'http://127.0.0.1:4174';
export default defineConfig({
  ...config,
  testMatch: '**/venue-reports.pilot.js',
  outputDir: 'test-results/reports-pilot',
  reporter: 'list',
  use: { ...config.use, baseURL: url },
  webServer: {
    ...config.webServer,
    url,
    command: config.webServer.command.replaceAll('dist-e2e', 'dist-ssr/reports-pilot').replaceAll('4173', '4174'),
    env: { ...config.webServer.env, VITE_VENUE_REPORTS: '1' },
  },
});
