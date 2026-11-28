import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures/electron';

// Editable toolbars (constants/toolbarLayouts.ts): right-click a bar → Edit Toolbar… / Reset Toolbar to Default.
// Reordering (drag) is covered by the moveItem unit test: Playwright's dragTo can pick the wrong source.

const extendedBar = (page: Page) => page.locator('[data-toolbar]').nth(1);
const patchBar = (page: Page) => page.locator('[data-toolbar]').nth(2);
const dialog = (page: Page) => page.getByTestId('toolbar-edit');
const item = (page: Page, id: string) => dialog(page).getByTestId(`toolbar-item-${id}`);

async function menu(page: Page, target: Locator, label: string) {
	await target.click({ button: 'right', position: { x: 2, y: 2 } });
	await page.getByRole('menuitem', { name: label }).click();
}
const closeDialog = (page: Page) => page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();

test.describe('Editable toolbars', () => {
	test.beforeEach(async ({ sendMenuAction }) => {
		await sendMenuAction('new-patch');
	});

	test('an unchecked item disappears and comes back at the end when checked again', async ({ page }) => {
		const bar = extendedBar(page);
		await expect(bar.getByTestId('load-meter')).toBeVisible();
		await menu(page, bar, 'Edit Toolbar…');
		await item(page, 'loadMeter').getByRole('checkbox').click();
		await expect(bar.getByTestId('load-meter')).toHaveCount(0);
		await item(page, 'loadMeter').getByRole('checkbox').click();
		await closeDialog(page);
		await expect(bar.getByTestId('load-meter')).toBeVisible();
		// now last: right of the Morph Groups
		const meter = (await bar.getByTestId('load-meter').boundingBox())!;
		const morph = (await bar.locator('[data-morph-group]').last().boundingBox())!;
		expect(meter.x).toBeGreaterThan(morph.x);
	});

	test('a flexible space pushes the items after it to the right edge', async ({ page }) => {
		const bar = extendedBar(page);
		await menu(page, bar, 'Edit Toolbar…');
		// load meter last, then a flexible space before it
		await item(page, 'loadMeter').getByRole('checkbox').click();
		await dialog(page).getByRole('button', { name: '+ Flexible Space' }).click();
		await item(page, 'loadMeter').getByRole('checkbox').click();
		await closeDialog(page);
		const barBox = (await bar.boundingBox())!;
		const meter = (await bar.getByTestId('load-meter').boundingBox())!;
		expect(barBox.x + barBox.width - (meter.x + meter.width)).toBeLessThan(20); // only the bar's padding
	});

	test('Reset to Default restores only that bar and toolbar mode', async ({ page, sendMenuAction }) => {
		const bar = extendedBar(page);
		await menu(page, bar, 'Edit Toolbar…');
		await item(page, 'loadMeter').getByRole('checkbox').click();
		await closeDialog(page);
		await menu(page, patchBar(page), 'Edit Toolbar…');
		await item(page, 'patchLevel').getByRole('checkbox').click();
		await closeDialog(page);
		await expect(bar.getByTestId('load-meter')).toHaveCount(0);

		await sendMenuAction('toggle-extended-toolbar'); // classic → compact: its own, untouched layout
		await expect(bar.getByTestId('load-meter')).toBeVisible();
		await sendMenuAction('toggle-extended-toolbar'); // → hidden
		await sendMenuAction('toggle-extended-toolbar'); // → classic

		await menu(page, extendedBar(page), 'Reset Toolbar to Default');
		await expect(extendedBar(page).getByTestId('load-meter')).toBeVisible();

		await menu(page, patchBar(page), 'Edit Toolbar…');
		await expect(item(page, 'patchLevel').getByRole('checkbox')).toHaveAttribute('aria-checked', 'false'); // patch bar not reset
		await dialog(page).getByRole('button', { name: 'Reset to Default' }).click();
		await expect(item(page, 'patchLevel').getByRole('checkbox')).toHaveAttribute('aria-checked', 'true');
		await closeDialog(page);
	});

	test('PatchToolBar takes the small load meter and the one-row Mini Mutator, both one row high', async ({ page }) => {
		const bar = patchBar(page);
		await menu(page, bar, 'Edit Toolbar…');
		await item(page, 'loadMeterSmall').getByRole('checkbox').click();
		await item(page, 'miniMutatorRow').getByRole('checkbox').click();
		await closeDialog(page);
		await expect(bar.getByTestId('load-meter')).toBeVisible();
		await expect(bar.getByTestId('mini-mutator')).toBeVisible();
		for (const id of ['load-meter', 'mini-mutator']) expect((await bar.getByTestId(id).boundingBox())!.height).toBeLessThanOrEqual(32);
	});

	test('ExtendedToolBar offers the full and the narrow load meter, at any width', async ({ page }) => {
		const bar = extendedBar(page);
		await expect(bar.getByTestId('area-counts-va')).toBeVisible();
		await expect(bar.getByTestId('load-meter-bars')).toHaveCount(0);
		await menu(page, bar, 'Edit Toolbar…');
		await item(page, 'loadMeter').getByRole('checkbox').click();
		await item(page, 'loadMeterBars').getByRole('checkbox').click();
		await closeDialog(page);
		await expect(bar.getByTestId('load-meter-bars')).toBeVisible();
		await expect(bar.getByTestId('area-counts-va')).toHaveCount(0);
	});

	test('StatusBar side-panel buttons can be added', async ({ page }) => {
		const status = page.locator('.status-bar');
		await expect(status.getByRole('button', { name: 'Settings', exact: true })).toHaveCount(0);
		await status.getByText('Click for keyboard shortcuts').click({ button: 'right' });
		await page.getByRole('menuitem', { name: 'Edit Side Panel Buttons…' }).click();
		await expect(dialog(page).getByRole('button', { name: '+ Space' })).toHaveCount(0);
		await item(page, 'settings').getByRole('checkbox').click();
		await closeDialog(page);
		await expect(status.getByRole('button', { name: 'Settings', exact: true })).toBeVisible();
	});

	test("Patch Adjuster in the toolbar: its knobs and the pane's move together", async ({ page }) => {
		const bar = extendedBar(page);
		await menu(page, bar, 'Edit Toolbar…');
		await item(page, 'patchAdjuster').getByRole('checkbox').click();
		await closeDialog(page);

		// the common Knob shows its value only as the pointer line's rotation
		const pointer = (scope: Locator) => scope.getByTestId('patch-adjuster').locator('.knob-svg line[transform]').first();
		const toolbarPointer = pointer(bar);
		const centred = await toolbarPointer.getAttribute('transform');
		const box = (await bar.getByTestId('patch-adjuster').locator('.knob-svg').first().boundingBox())!;
		await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
		await page.mouse.down();
		await page.mouse.move(box.x + box.width / 2, box.y - 30, { steps: 5 });
		await page.mouse.up();
		await expect(toolbarPointer).not.toHaveAttribute('transform', centred!);
		const moved = await toolbarPointer.getAttribute('transform');

		await bar.getByTestId('toolbar-adjuster-open').click(); // opens the Patch Mutator pane at its Adjuster section
		await expect(pointer(page.getByTestId('side-panel'))).toHaveAttribute('transform', moved!);
	});
});
