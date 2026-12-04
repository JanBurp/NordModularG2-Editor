import { expect, test } from '../e2e/fixtures/electron';
import type { Locator } from '@playwright/test';
import { hoverContextMenuItem, openContextMenu, selectModule } from '../e2e/helpers';
import { ANALOGUE, BASICS, CONTEXT, WELCOME, canvas, modules, open, shoot, sidePanel } from './shoot';

// Help for what the original editor has too: one short shot per topic.
const toolbars = (page: import('@playwright/test').Page) => page.locator('[data-toolbar]');

test('overview', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, WELCOME);
	await sendMenuAction('toggle-modules');
	await expect(sidePanel(page)).toBeVisible();
	await shoot(page, 'overview');
});

test('toolbars', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, WELCOME);
	await shoot(page, 'perf-toolbar', toolbars(page).first());
	await shoot(page, 'extended-toolbar', toolbars(page).nth(1));
	await shoot(page, 'patch-toolbar', toolbars(page).nth(2));
	await shoot(page, 'variation-buttons', [page.getByTestId('variation-0'), page.getByTestId('variation-8')], { pad: CONTEXT });
	await shoot(page, 'new-init', [page.getByRole('button', { name: 'New', exact: true }), page.getByRole('button', { name: 'Init 2', exact: true })], {
		pad: CONTEXT,
	});
	// ⌘/Ctrl T cycles the Extended Toolbar: hidden → version 1 (module picker) → version 2 (Parameter Pages)
	await sendMenuAction('toggle-extended-toolbar');
	await page.waitForTimeout(300);
	await shoot(page, 'extended-toolbar-2', toolbars(page).nth(1));
});

test('patch-area', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, ANALOGUE);
	await sendMenuAction('area-split');
	await page.waitForTimeout(300);
	await shoot(page, 'patch-area');
});

test('modules', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, BASICS);
	await sendMenuAction('toggle-modules');
	await expect(sidePanel(page)).toBeVisible();
	await shoot(page, 'modules-pane', sidePanel(page), { pad: CONTEXT });
	await selectModule(page, 'OscB', 0);
	await sendMenuAction('show-module-help');
	await page.waitForTimeout(400);
	await shoot(page, 'module-help', sidePanel(page));
});

test('adding-modules', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, BASICS);
	// Module picker in the toolbar, with the preview of the hovered icon
	const picker = page.locator('[tabindex="0"]').filter({ has: page.getByRole('button', { name: 'Osc', exact: true }) });
	await picker.getByRole('button', { name: 'Osc', exact: true }).click();
	await picker.locator('[draggable="true"]').nth(1).hover();
	const preview = page.locator('div.fixed.z-50.pointer-events-none.shadow-lg');
	await expect(preview).toBeVisible();
	await shoot(page, 'module-picker', [picker, preview], { pad: 8, hover: true });

	// Right-click an empty spot near the top of the patch (so the menu opens downwards): add a module there.
	// Only the top of the menus: the first categories and the first Osc modules.
	const spot = await canvas(page).evaluate((el) => {
		const { left, right, top } = el.getBoundingClientRect();
		const svg = el.querySelector('svg')!;
		for (let x = left + 20; x < right; x += 20) {
			const hit = document.elementFromPoint(x, top + 40);
			if (hit === svg || (hit?.parentNode === svg && hit.tagName === 'text')) return { x, y: top + 40 };
		}
		throw new Error('no empty spot near the top of the patch');
	});
	await page.mouse.click(spot.x, spot.y, { button: 'right' });
	await page.waitForSelector('[data-testid="context-menu"]', { state: 'visible' });
	await hoverContextMenuItem(page, 'Osc');
	const items = page.getByRole('menuitem');
	await shoot(
		page,
		'add-module-menu',
		[items.filter({ hasText: 'In/Out' }), items.filter({ hasText: 'Osc A' }), items.filter({ hasText: 'Osc Phase Mod' })],
		{
			pad: 8,
			hover: true,
		},
	);
});

test('parameters', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, BASICS);
	const osc = modules(page, 'OscB').first();
	const knob = osc.locator('[data-param-index="0"]');
	await knob.click({ modifiers: ['Shift'] });
	const dialog = page.getByTestId('param-edit-dialog');
	await expect(dialog).toBeVisible();
	await shoot(page, 'set-value', [osc, dialog], { pad: 8 });
	await page.keyboard.press('Escape');
	await page.keyboard.down('F5');
	await page.waitForTimeout(300);
	await shoot(page, 'param-values', osc, { pad: CONTEXT });
	await page.keyboard.up('F5');
});

test('cables', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, BASICS);
	const jack = canvas(page).locator('[data-jack^="output"]').first();
	await openContextMenu(page, jack);
	await shoot(page, 'cable-menu', [jack, page.getByTestId('context-menu')], { pad: CONTEXT });
	await hoverContextMenuItem(page, 'Set Cable Color');
	await shoot(page, 'cable-color', [jack, ...(await page.getByTestId('context-menu').all())], { pad: 8, hover: true });
	await page.keyboard.press('Escape');

	// A cable on its way from an output jack to the nearest input jack at the right (hover: parking the mouse
	// would move the cable)
	const center = async (l: Locator) => {
		const b = (await l.boundingBox())!;
		return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
	};
	const start = await center(jack);
	const inputs = canvas(page).locator('[data-jack^="input"]');
	let to = inputs.first();
	let best = Infinity;
	for (const input of await inputs.all()) {
		const c = await center(input);
		const d = Math.hypot(c.x - start.x, c.y - start.y);
		if (c.x > start.x + 100 && d < best) [to, best] = [input, d];
	}
	await page.mouse.move(start.x, start.y);
	await page.mouse.down();
	const end = await center(to);
	await page.mouse.move(end.x - 20, end.y - 20, { steps: 10 });
	await page.waitForTimeout(200);
	await shoot(page, 'cable-add', [jack, to], { pad: CONTEXT, hover: true });
	await page.mouse.up();
});

test('cable-options', async ({ app, page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, BASICS);
	const toolbar = page.getByTestId('cable-toggle-all').locator('..');
	await shoot(page, 'cable-toolbar', toolbar, { pad: 8 });
	// A taller window, so all Editor Options fit
	await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(1600, 1500));
	await sendMenuAction('toggle-settings');
	await page.waitForTimeout(500);
	await shoot(page, 'cable-options', [page.getByText('Cable rendering:'), page.getByText('Auto-suggest Cable (experimental)')], { pad: 4 });
});

test('parameter-pages', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, WELCOME);
	await sendMenuAction('toggle-parameter-pages');
	await expect(page.getByTestId('global-pages-toggle').first()).toBeVisible();
	// Only the Parameter Pages group of the toolbar: from its label to the page names
	const toolbar = page.locator('[data-toolbar]', { has: page.getByTestId('global-pages-toggle') }).first();
	await shoot(
		page,
		'parameter-pages',
		[toolbar.getByText('Pages:'), toolbar.locator('[data-cell-slot]').first(), toolbar.getByText('Effect', { exact: true })],
		{
			pad: CONTEXT,
		},
	);
});

test('patch-notes', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, WELCOME);
	await sendMenuAction('toggle-text-panel');
	await page.getByPlaceholder('Patch notes…').fill('Welcome to the G2!\n\nWheel: vibrato\nKnob 1: filter cutoff\nVariation 2: brighter, faster LFO');
	await page.mouse.click(5, 5); // blur, so no cursor is shown
	await shoot(page, 'patch-notes', sidePanel(page), { pad: CONTEXT });
});

test('keyboard', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, WELCOME);
	await sendMenuAction('toggle-keyboard');
	await expect(page.getByTestId('virtual-keyboard')).toBeVisible();
	await shoot(page, 'keyboard', page.getByTestId('virtual-keyboard'), { pad: 4 });
});

test('settings', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, WELCOME);
	await sendMenuAction('open-patch-settings');
	await page.waitForTimeout(400);
	await shoot(page, 'patch-settings', sidePanel(page)); // Synth and Performance Settings: connected.shots.ts
});

test('key-commands', async ({ page, sendMenuAction }) => {
	await sendMenuAction('new-patch');
	await sendMenuAction('show-key-commands');
	const dialog = page.getByRole('dialog', { name: 'Keyboard Shortcuts' });
	await expect(dialog).toBeVisible();
	await shoot(page, 'key-commands', dialog);
});
