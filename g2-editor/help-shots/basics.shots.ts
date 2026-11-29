import { expect, test } from '../e2e/fixtures/electron';
import { openContextMenu, selectModule } from '../e2e/helpers';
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
});

test('parameter-pages', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, WELCOME);
	await sendMenuAction('toggle-parameter-pages');
	await expect(page.getByTestId('global-pages-toggle').first()).toBeVisible();
	await shoot(page, 'parameter-pages', page.locator('[data-toolbar]', { has: page.getByTestId('global-pages-toggle') }).first());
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
