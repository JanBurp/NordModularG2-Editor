import { defineConfig } from '@playwright/test';

// Screenshots for the online help (docs/public/help/shots), in light and dark: `npm run docs:shots`.
export default defineConfig({
	testDir: './help-shots',
	testMatch: '*.shots.ts',
	timeout: 60_000,
	workers: 4,
	reporter: 'list',
});
