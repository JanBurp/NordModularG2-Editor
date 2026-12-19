import fs from 'fs';
import path from 'path';
import { createCable, dropModuleOnCanvas, hoverContextMenuItem, openContextMenu } from '../e2e/helpers';
import { expect, test } from '../e2e/fixtures/electron';
import { ANALOGUE, BASICS, CONTEXT, SHOTS_DIR, TEST_PATCHES, WELCOME, canvas, modules, open, shoot, sidePanel, userData } from './shoot';

// Help for the editor's own features; basics.shots.ts has the ones the original editor has too.
const MOD = { SeqNote: 121, SeqLev: 146, Keyboard: 1, '2-Out': 4, Driver: 35, EnvD: 55, Res: 56 } as const;

// The G2 photo for the home page is not in the repository (private/ is ignored): without it the composite is skipped.
const G2_PHOTO = path.join(__dirname, '..', '..', 'private', 'NordG2-transparent.png');

test('home-editor', async ({ page, browser, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, WELCOME);
	await shoot(page, 'home-editor');
	// home-editor is only the background of the home composite: read it, then remove it from the site.
	const editors = { light: '', dark: '' };
	for (const theme of ['light', 'dark'] as const) {
		const file = path.join(SHOTS_DIR, `home-editor-${theme}.png`);
		editors[theme] = `data:image/png;base64,${fs.readFileSync(file).toString('base64')}`;
		fs.rmSync(file);
	}
	if (!fs.existsSync(G2_PHOTO)) return;
	// Home: the editor with a G2 in front of it, in both themes
	const g2 = `data:image/png;base64,${fs.readFileSync(G2_PHOTO).toString('base64')}`;
	const composite = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 2 });
	for (const theme of ['light', 'dark'] as const) {
		const editor = editors[theme];
		await composite.setContent(
			`<body style="margin:0;overflow:hidden"><img src="${editor}" style="position:absolute;width:1600px;height:900px">` +
				`<img src="${g2}" style="position:absolute;left:130px;top:-150px;width:1680px"></body>`,
		);
		await composite.waitForLoadState('load');
		await composite.screenshot({ path: path.join(SHOTS_DIR, `home-${theme}.png`) });
	}
	await composite.close();
});

test('workspace', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, ANALOGUE);
	await sendMenuAction('toggle-modules');
	await expect(sidePanel(page)).toBeVisible();
	await shoot(page, 'workspace');
});

test('toolbar-edit', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, WELCOME);
	await page.getByTestId('mini-mutator').click({ button: 'right', position: { x: 2, y: 2 } });
	await page.getByRole('menuitem', { name: 'Edit Toolbar…' }).click();
	const dialog = page.getByRole('dialog');
	await expect(dialog).toBeVisible();
	await shoot(page, 'toolbar-edit', dialog, { pad: 8 });
});

test('patching', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, BASICS);
	const osc = modules(page, 'OscB').first();
	await openContextMenu(page, osc.locator('text').first());
	await shoot(page, 'patching-module-menu', [osc, page.getByTestId('context-menu')], { pad: 8 });
	await page.keyboard.press('Escape');

	await page.keyboard.press('m');
	const search = page.getByPlaceholder('Add module...');
	await search.fill('filt');
	await page.waitForTimeout(300);
	await shoot(page, 'patching-quickadd', page.locator('div.w-80', { has: search }), { pad: 8, hover: true });
});

test('morphs', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, ANALOGUE);
	await shoot(page, 'morphs-groups', [page.getByText('Group 1', { exact: true }).first(), page.getByTestId('morph-limit')], {
		pad: CONTEXT,
	});
	await sendMenuAction('toggle-morph-panel');
	const pane = page.getByTestId('morph-pane');
	await expect(pane).toBeVisible();
	await shoot(page, 'morphs', [pane.getByTestId('morph-pane-title'), pane.getByTestId('morph-row').last()], { pad: CONTEXT });
});

test('variations', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, BASICS);
	const knob = modules(page, 'OscB').first().locator('[data-param-index="0"]');
	await openContextMenu(page, knob);
	await hoverContextMenuItem(page, 'Copy to Variations');
	await page.waitForTimeout(200);
	await shoot(page, 'variations', [knob, ...(await page.getByTestId('context-menu').all())], { pad: 8, hover: true });
});

test('parameter-overview', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, WELCOME);
	await sendMenuAction('toggle-parameter-overview');
	await page.waitForTimeout(300);
	await shoot(page, 'parameter-overview', sidePanel(page), { pad: CONTEXT });
	// Show Values, one cell focused
	await page.getByTestId('overview-show-values').click();
	await sidePanel(page).locator('[data-cell-slot]').first().locator('.param-display').click();
	await page.mouse.move(0, 0);
	await page.waitForTimeout(300);
	await shoot(page, 'parameter-overview-values', sidePanel(page), { pad: CONTEXT });
});

test('mini-mutator', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, ANALOGUE);
	await shoot(page, 'mini-mutator', page.getByTestId('mini-mutator'), { pad: CONTEXT });
});

test('patch-mutator', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, ANALOGUE);
	await sendMenuAction('toggle-patch-mutator');
	const pane = page.locator('[data-mutator-pane]');
	await expect(pane).toBeVisible();
	await pane.getByRole('button', { name: 'Randomize', exact: true }).click();
	await pane.press('o'); // child 1 → Mother
	await pane.getByRole('button', { name: 'Mutate', exact: true }).click();
	await expect(pane.getByTestId('mutator-children').getByTestId('muta-chromosome')).toHaveCount(6);
	const adjuster = sidePanel(page).getByTestId('patch-adjuster');
	await adjuster.scrollIntoViewIfNeeded(); // opening the pane scrolls to the Mutator
	await shoot(page, 'patch-adjuster', adjuster, { pad: CONTEXT });
	await pane.scrollIntoViewIfNeeded();
	await shoot(page, 'patch-mutator', pane, { pad: CONTEXT });
});

test('sequence-adjuster', async ({ page, sendMenuAction }) => {
	await sendMenuAction('new-patch');
	await dropModuleOnCanvas(page, MOD.SeqLev, 0, 0);
	await dropModuleOnCanvas(page, MOD.SeqNote, 0, 9);
	await sendMenuAction('toggle-patch-mutator');
	const adjuster = sidePanel(page).getByTestId('seq-adjuster');
	await expect(adjuster).toBeVisible();
	// Pulses (2nd knob) and Wave (5th knob) up: Euclidean steps and a wave in the values
	for (const [n, dy] of [
		[1, -60],
		[4, -40],
	] as const) {
		const box = (await adjuster.locator('.knob-svg').nth(n).boundingBox())!;
		await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
		await page.mouse.down();
		await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + dy, { steps: 5 });
		await page.mouse.up();
	}
	await shoot(page, 'seq-adjuster', adjuster, { pad: CONTEXT });
	await shoot(page, 'seq-adjuster-modules', [modules(page, 'SeqLev'), modules(page, 'SeqNote')], { pad: 4 });
});

test('hidden-modules', async ({ page, sendMenuAction }) => {
	// Driver and Resonator (Options → Hidden Modules) as a waveguide loop: Res Drv → Driver In, Driver Out → Res In
	await sendMenuAction('new-patch');
	await sendMenuAction('toggle-settings');
	await sidePanel(page).getByText('Hidden Modules', { exact: true }).locator('xpath=..').getByRole('checkbox').click();
	await sendMenuAction('toggle-settings');
	const picker = page.locator('[data-toolbar]').nth(1);
	await picker.getByRole('button', { name: 'Filter', exact: true }).click();
	await page.waitForTimeout(200);
	await shoot(page, 'hidden-modules-picker', [picker.getByRole('button', { name: 'Filter', exact: true }), picker.locator('[draggable="true"]').last()], {
		pad: CONTEXT,
	});
	for (const [id, row] of [
		[MOD.Keyboard, 0],
		[MOD.EnvD, 2],
		[MOD.Driver, 4],
		[MOD.Res, 7],
		[MOD['2-Out'], 12],
	] as const)
		await dropModuleOnCanvas(page, id, 0, row);
	const cable = async (from: string, o: number, to: string, i: number) =>
		createCable(page, { moduleShort: from, jackType: 'output', connectorIdx: o }, { moduleShort: to, jackType: 'input', connectorIdx: i });
	await cable('Keyboard', 1, 'EnvD', 0); // Gate → Trig
	await cable('EnvD', 0, 'Driver', 1); // Env → Excitation
	await cable('Res', 0, 'Driver', 0); // Drv → In
	await cable('Driver', 0, 'Res', 0); // Out → In
	await cable('Res', 1, '2-Out', 0);
	await cable('Res', 1, '2-Out', 1);
	await page.waitForTimeout(300);
	await shoot(page, 'hidden-modules', [modules(page, 'Keyboard'), modules(page, '2-Out')], { pad: 8 });
});

test('library', async ({ app, page, sendMenuAction }) => {
	// A few small building blocks (from a real library), in two groups
	fs.cpSync(path.join(__dirname, 'library'), path.join(await userData(app), 'library'), { recursive: true });
	await sendMenuAction('new-patch');
	await sendMenuAction('toggle-library');
	await expect(page.getByTestId('library-pane')).toBeVisible();
	await shoot(page, 'library', sidePanel(page), { pad: CONTEXT });
});

test('vu-meters', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, WELCOME);
	const meters = modules(page, '2-Out').first().getByTestId('vu-meter');
	// Both meters of the 2-Out onto Page E3 (unused in this patch), knobs 1 and 2
	for (const i of [0, 1]) {
		await openContextMenu(page, meters.nth(i));
		await hoverContextMenuItem(page, 'Assign to Page');
		await hoverContextMenuItem(page, 'Page E3');
		await page.getByRole('menuitem', { name: new RegExp(`^Knob ${i + 1}`) }).click();
	}
	await sendMenuAction('toggle-parameter-pages');
	await page.getByTestId('param-page-4').first().click();
	await page.getByTestId('param-bank-3').first().click();
	await page.waitForTimeout(300);
	await shoot(page, 'vu-pages', await page.locator('[data-cell-slot]:visible').all(), { pad: CONTEXT });
});

test('midi-cc', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, WELCOME);
	await sendMenuAction('toggle-midi-cc-panel');
	const rows = sidePanel(page).getByTestId('cc-row');
	await expect(rows.first()).toBeVisible();
	await shoot(page, 'midi-cc', [sidePanel(page).getByText('MIDI Learn', { exact: false }), rows.nth(24)], { pad: CONTEXT });
	const knob = modules(page, 'OscB').first().locator('[data-param-index="0"]');
	await openContextMenu(page, knob);
	await hoverContextMenuItem(page, 'Assign CC…');
	await page.waitForTimeout(200);
	await shoot(page, 'midi-cc-assign', [knob, ...(await page.getByTestId('context-menu').all())], { pad: 8, hover: true });
});

test('options', async ({ app, page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, WELCOME);
	// A taller window, so all Editor Options fit
	await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(1600, 1500));
	await sendMenuAction('toggle-settings');
	await page.waitForTimeout(500);
	const options = page.getByText('Editor Options', { exact: true }).locator('xpath=../..'); // the Collapsible
	await shoot(page, 'options', options);
});

test('midi', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, WELCOME);
	await sendMenuAction('open-midi-settings');
	await sidePanel(page).getByRole('button', { name: 'Add controller' }).click();
	const profile = page.getByTestId('midi-profile').first();
	await expect(profile).toBeVisible();
	await shoot(page, 'midi', profile, { pad: 6 });
	await profile.getByTestId('midi-assignments').click();
	await shoot(page, 'midi-assignments', profile.locator('table').first(), { pad: 6 });
});

test('find-replace', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, WELCOME);
	await sendMenuAction('toggle-search-replace');
	await page.getByTestId('search-term').fill('osc');
	await page.waitForTimeout(300);
	await shoot(page, 'find-replace', [page.getByTestId('search-term'), page.getByTestId('search-replace-all'), page.getByTestId('search-count')], { pad: 8 });
	await shoot(page, 'find-replace-canvas', await canvas(page).locator('[data-module-short]').all(), { pad: 4 });
});
