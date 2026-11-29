import { _electron as electron, expect, test } from '@playwright/test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { editorPage, sendMenuActionTo, setDesktopSize } from '../e2e/fixtures/electron';
import { shoot, sidePanel } from './shoot';

// Shots that need a connected G2: `npm run docs:shots:g2`. They only read from the G2 (lists, settings, load):
// nothing is uploaded or stored. Without G2_SHOTS these are skipped and the existing images are kept.
test.skip(!process.env.G2_SHOTS, 'needs a connected G2 (npm run docs:shots:g2)');

test('connected', async () => {
	test.setTimeout(180_000);
	const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'g2-shots-'));
	const app = await electron.launch({
		args: [path.join(__dirname, '..')],
		env: { ...process.env, NODE_ENV: 'test', HEADLESS: '1', TEST_USER_DATA: userData } as Record<string, string>,
	});
	try {
		const page = await editorPage(app);
		await setDesktopSize(app);
		const status = page.getByTestId('connection-status');
		await expect(status).toContainText('connected', { timeout: 60_000 });
		await page.waitForTimeout(3000); // slots, lists and load arrive after the connect
		const menu = (a: string) => sendMenuActionTo(app, a);

		await shoot(page, 'connection', status, { pad: 6 });

		const meter = page.locator('[data-testid="load-meter"]:visible').first();
		await shoot(page, 'load-meter', meter, { pad: 6 });
		await meter.click();
		await expect(page.getByTestId('load-details')).toBeVisible();
		await shoot(page, 'load-details', [meter, page.getByTestId('load-details')], { pad: 6, hover: true });
		await meter.click();

		await menu('toggle-browser');
		await sidePanel(page).getByText('Patches', { exact: true }).first().click();
		await page.waitForTimeout(2000);
		await shoot(page, 'browser', sidePanel(page));

		for (const [action, name] of [
			['open-synth-settings', 'synth-settings'],
			['open-performance-settings', 'perf-settings'],
		] as const) {
			await menu(action);
			await page.waitForTimeout(800);
			await shoot(page, name, sidePanel(page));
		}

		await menu('toggle-bank-organizer');
		await expect(page.getByTestId('bank-organizer')).toBeVisible();
		await page.waitForTimeout(2000);
		await shoot(page, 'bank-organizer');
		await menu('toggle-bank-organizer');
	} finally {
		await app.close().catch(() => undefined);
		fs.rmSync(userData, { recursive: true, force: true });
	}
});
