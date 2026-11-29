import type { ElectronApplication, Locator, Page } from '@playwright/test';
import path from 'path';
import { expect } from '../e2e/fixtures/electron';

// Margin around a small item or a side panel: enough of the editor to see where it is.
// Not for full-width strips (toolbars): they are their own context.
export const CONTEXT = 40;

export const SHOTS_DIR = path.join(__dirname, '..', '..', 'docs', 'public', 'help', 'shots');

/** Screenshots `target` (the whole page, or the area around one or more locators) as
 *  docs/public/help/shots/<name>-light.png and -dark.png. `pad` adds a margin of the editor around a small
 *  item, so the reader sees where it is (cut off at the window's edges). */
export async function shoot(page: Page, name: string, target?: Locator | Locator[], opts: { pad?: number; hover?: boolean } = {}): Promise<void> {
	// Park the mouse so no hover state ends up in the shot, unless the hover is the point.
	if (!opts.hover) await page.mouse.move(0, 0);
	for (const colorScheme of ['light', 'dark'] as const) {
		await page.emulateMedia({ colorScheme });
		await page.waitForTimeout(150);
		const file = path.join(SHOTS_DIR, `${name}-${colorScheme}.png`);
		if (!target) {
			await page.screenshot({ path: file });
			continue;
		}
		const boxes = await Promise.all((Array.isArray(target) ? target : [target]).map(async (l) => (await l.boundingBox())!));
		const pad = opts.pad ?? 0;
		const x = Math.max(0, Math.min(...boxes.map((b) => b.x)) - pad);
		const y = Math.max(0, Math.min(...boxes.map((b) => b.y)) - pad);
		const [w, h] = await page.evaluate(() => [window.innerWidth, window.innerHeight]);
		const right = Math.min(w, Math.max(...boxes.map((b) => b.x + b.width)) + pad);
		const bottom = Math.min(h, Math.max(...boxes.map((b) => b.y + b.height)) + pad);
		await page.screenshot({ path: file, clip: { x, y, width: right - x, height: bottom - y } });
	}
}

// The shots use only these patches.
export const WELCOME = '-- Welcome G2 --.pch2';
export const ANALOGUE = 'Analogue NL2.pch2';
export const BASICS = 'Basics  NL2.pch2';
export const TEST_PATCHES = path.join(__dirname, '..', '..', 'test-patches');

export const canvas = (page: Page) => page.getByTestId('canvas-va');
export const sidePanel = (page: Page) => page.getByTestId('side-panel');
export const modules = (page: Page, short: string) => canvas(page).locator(`[data-module-short="${short}"]`);
export const userData = (app: ElectronApplication) => app.evaluate(() => process.env.TEST_USER_DATA as string);

export async function open(page: Page, sendMenuAction: (a: string) => Promise<void>, mockOpenPatch: (f: string) => Promise<void>, file: string) {
	await mockOpenPatch(file);
	await sendMenuAction('open');
	await expect(canvas(page).locator('[data-module-short]').first()).toBeVisible();
}
