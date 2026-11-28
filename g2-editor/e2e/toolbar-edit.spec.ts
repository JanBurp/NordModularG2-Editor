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
		// now last: right of the Mini Mutator
		const meter = (await bar.getByTestId('load-meter').boundingBox())!;
		const mini = (await bar.getByTestId('mini-mutator').boundingBox())!;
		expect(meter.x).toBeGreaterThan(mini.x);
	});

	test('a flexible space pushes the items after it to the right edge', async ({ page }) => {
		const bar = extendedBar(page);
		await menu(page, bar, 'Edit Toolbar…');
		// Mini Mutator last, then a flexible space before it
		await item(page, 'miniMutator').getByRole('checkbox').click();
		await dialog(page).getByRole('button', { name: '+ Flexible Space' }).click();
		await item(page, 'miniMutator').getByRole('checkbox').click();
		await closeDialog(page);
		const barBox = (await bar.boundingBox())!;
		const mini = (await bar.getByTestId('mini-mutator').boundingBox())!;
		expect(barBox.x + barBox.width - (mini.x + mini.width)).toBeLessThan(20); // only the bar's padding
	});

	test('Reset to Default restores only that bar and toolbar mode', async ({ page, sendMenuAction }) => {
		const bar = extendedBar(page);
		await menu(page, bar, 'Edit Toolbar…');
		await item(page, 'miniMutator').getByRole('checkbox').click();
		await closeDialog(page);
		await menu(page, patchBar(page), 'Edit Toolbar…');
		await item(page, 'patchLevel').getByRole('checkbox').click();
		await closeDialog(page);
		await expect(bar.getByTestId('mini-mutator')).toHaveCount(0);

		await sendMenuAction('toggle-extended-toolbar'); // classic → compact: its own, untouched layout
		await expect(bar.getByTestId('mini-mutator')).toBeVisible();
		await sendMenuAction('toggle-extended-toolbar'); // → hidden
		await sendMenuAction('toggle-extended-toolbar'); // → classic

		await menu(page, extendedBar(page), 'Reset Toolbar to Default');
		await expect(extendedBar(page).getByTestId('mini-mutator')).toBeVisible();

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
});
