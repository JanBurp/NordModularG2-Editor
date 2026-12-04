import { _electron as electron, expect, test } from '@playwright/test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { editorPage, sendMenuActionTo, setDesktopSize } from '../e2e/fixtures/electron';
import { CONTEXT, shoot, sidePanel } from './shoot';

// Shots that need a connected G2: `npm run docs:shots:g2`. They only read from the G2 (lists, settings, load):
// nothing is uploaded or stored. For a real Meter Graph, put a sounding patch with VU meters in slot A first.
// Without G2_SHOTS these are skipped and the existing images are kept.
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

		await shoot(page, 'connection', status, { pad: CONTEXT });

		const meter = page.locator('[data-testid="load-meter"]:visible').first();
		await shoot(page, 'load-meter', meter, { pad: CONTEXT });
		await meter.click();
		await expect(page.getByTestId('load-details')).toBeVisible();
		await shoot(page, 'load-details', [meter, page.getByTestId('load-details')], { pad: CONTEXT, hover: true });
		await meter.click();

		// Meter Graph: slot A should hold a sounding patch with VU meters (e.g. a sequencer), so the lines move
		const graph = page.getByTestId('meter-graph');
		if (!(await graph.isVisible())) await menu('toggle-meter-graph');
		await expect(graph).toBeVisible();
		const addAll = graph.getByRole('button', { name: 'Add all VU' });
		if (await addAll.isEnabled()) await addAll.click();
		await graph.getByRole('button', { name: '10s', exact: true }).click();
		await page.waitForTimeout(15_000);
		await shoot(page, 'meter-graph', graph, { pad: CONTEXT });
		await menu('toggle-meter-graph');

		await menu('toggle-browser');
		await sidePanel(page).getByText('Patches', { exact: true }).first().click();
		await page.waitForTimeout(2000);
		// Only Patch Bank 7 open
		const collapseAll = sidePanel(page).getByTitle('Collapse All').first();
		if (await collapseAll.isVisible()) await collapseAll.click();
		await sidePanel(page).getByText('Bank 7', { exact: true }).click();
		await page.waitForTimeout(300);
		await shoot(page, 'browser', sidePanel(page), { pad: CONTEXT });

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
		await page.getByTestId('bank-grid-left').getByRole('combobox').selectOption('7');
		await page.getByTestId('bank-grid-right').getByRole('combobox').selectOption('2');
		await page.waitForTimeout(500);
		await shoot(page, 'bank-organizer');
		await menu('toggle-bank-organizer');
	} finally {
		await app.close().catch(() => undefined);
		fs.rmSync(userData, { recursive: true, force: true });
	}
});
