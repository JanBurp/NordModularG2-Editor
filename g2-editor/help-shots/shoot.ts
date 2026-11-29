import type { Locator, Page } from '@playwright/test';
import path from 'path';

const SHOTS_DIR = path.join(__dirname, '..', '..', 'docs', 'public', 'help', 'shots');

/** Screenshots `target` (the whole page, or the area around one or more locators) as
 *  docs/public/help/shots/<name>-light.png and -dark.png. */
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
		const right = Math.max(...boxes.map((b) => b.x + b.width)) + pad;
		const bottom = Math.max(...boxes.map((b) => b.y + b.height)) + pad;
		await page.screenshot({ path: file, clip: { x, y, width: right - x, height: bottom - y } });
	}
}
