import type { Page } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { clickContextMenuItem, dropModuleOnCanvas, hoverContextMenuItem, openContextMenu } from '../e2e/helpers';
import { expect, test } from '../e2e/fixtures/electron';
import { shoot } from './shoot';

// One test per help topic; each writes <name>-light.png and <name>-dark.png to docs/public/help/shots.
// Only these patches are used in the shots:
const WELCOME = '-- Welcome G2 --.pch2';
const ANALOGUE = 'Analogue NL2.pch2';
const BASICS = 'Basics  NL2.pch2';

const TEST_PATCHES = path.join(__dirname, '..', '..', 'test-patches');
const MOD = { SeqNote: 121, SeqLev: 146 } as const;

const canvas = (page: Page) => page.getByTestId('canvas-va');
const sidePanel = (page: Page) => page.getByTestId('side-panel');
const modules = (page: Page, short: string) => canvas(page).locator(`[data-module-short="${short}"]`);
const userData = (app: import('@playwright/test').ElectronApplication) => app.evaluate(() => process.env.TEST_USER_DATA as string);

async function open(page: Page, sendMenuAction: (a: string) => Promise<void>, mockOpenPatch: (f: string) => Promise<void>, file: string) {
	await mockOpenPatch(file);
	await sendMenuAction('open');
	await expect(canvas(page).locator('[data-module-short]').first()).toBeVisible();
}

test('home-editor', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, WELCOME);
	await shoot(page, 'home-editor');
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
	await shoot(page, 'morphs-groups', [page.getByText('Group 1', { exact: true }).first(), page.getByTestId('morph-limit')], { pad: 8 });
	await sendMenuAction('toggle-morph-panel');
	const pane = page.getByTestId('morph-pane');
	await expect(pane).toBeVisible();
	await shoot(page, 'morphs', [pane.getByTestId('morph-pane-title'), pane.getByTestId('morph-row').last()], { pad: 10 });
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
	await shoot(page, 'parameter-overview', sidePanel(page));
});

test('mini-mutator', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, ANALOGUE);
	await shoot(page, 'mini-mutator', page.getByTestId('mini-mutator'), { pad: 6 });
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
	await shoot(page, 'patch-adjuster', adjuster, { pad: 6 });
	await pane.scrollIntoViewIfNeeded();
	await shoot(page, 'patch-mutator', pane, { pad: 6 });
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
	await shoot(page, 'seq-adjuster', adjuster, { pad: 6 });
	await shoot(page, 'seq-adjuster-modules', [modules(page, 'SeqLev'), modules(page, 'SeqNote')], { pad: 4 });
});

test('bank-organizer', async ({ app, page, sendMenuAction }) => {
	const dir = path.join(await userData(app), 'bank-storage');
	fs.mkdirSync(dir, { recursive: true });
	for (const [i, f] of [WELCOME, ANALOGUE, BASICS].entries())
		fs.copyFileSync(path.join(TEST_PATCHES, f), path.join(dir, `${encodeURIComponent(f.replace('.pch2', ''))}__0${i}.pch2`));
	// Bank 1: a real bank list; bank 2: the help patches. Set in the browser store, as a connected G2's list would.
	const bank1 = fs
		.readFileSync(path.join(TEST_PATCHES, 'banks-test', 'PatchBank1.pchList'), 'latin1')
		.split('\n')
		.map((l) => /^(\d+):(\d+): (.*)$/.exec(l))
		.filter((m) => m !== null)
		.map((m) => ({ bank: +m[1], location: +m[2], name: m[3] }));
	const bank2 = ['-- Welcome G2 --', 'Analogue NL2', 'Basics  NL2'].map((name, i) => ({ bank: 2, location: i + 1, name }));
	const cats = ['synth', 'pad', 'synth', 'fx', 'sequencer', 'bass', 'drum', 'lead'];
	await page.evaluate(
		({ entries, cats }) => {
			const pinia = (document.querySelector('#app') as any).__vue_app__.config.globalProperties.$pinia;
			const browser = pinia._s.get('browser');
			browser.synthPatches = entries.map((e: any, i: number) => ({ ...e, category: cats[i % cats.length] }));
			browser.flashUsage = 430;
		},
		{ entries: [...bank1, ...bank2], cats },
	);
	await sendMenuAction('toggle-bank-organizer');
	await expect(page.getByTestId('storage-item')).toHaveCount(3);
	await shoot(page, 'bank-organizer');
});

test('library', async ({ app, page, sendMenuAction }) => {
	const lib = path.join(await userData(app), 'library');
	for (const [group, files] of Object.entries({ Synths: [ANALOGUE, BASICS], '': [WELCOME] })) {
		fs.mkdirSync(path.join(lib, group), { recursive: true });
		for (const f of files) fs.copyFileSync(path.join(TEST_PATCHES, f), path.join(lib, group, f));
	}
	await sendMenuAction('new-patch');
	await sendMenuAction('toggle-library');
	await expect(page.getByTestId('library-pane')).toBeVisible();
	await shoot(page, 'library', sidePanel(page));
});

test('cpu', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, WELCOME);
	const meter = page.locator('[data-testid="load-meter"]:visible').first();
	await shoot(page, 'load-meter', meter, { pad: 6 });
	await meter.click();
	await expect(page.getByTestId('load-details')).toBeVisible();
	await shoot(page, 'load-details', [meter, page.getByTestId('load-details')], { pad: 6, hover: true });
});

test('vu-meters', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, WELCOME);
	const meters = modules(page, '2-Out').first().getByTestId('vu-meter');
	for (const i of [0, 1]) {
		await openContextMenu(page, meters.nth(i));
		await clickContextMenuItem(page, 'Show in Meter Graph');
	}
	await expect(page.getByTestId('meter-graph')).toBeVisible();
	await shoot(page, 'meter-graph', page.getByTestId('meter-graph'));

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
	await shoot(page, 'vu-pages', await page.locator('[data-cell-slot]:visible').all(), { pad: 6 });
});

test('midi-cc', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, WELCOME);
	await sendMenuAction('toggle-midi-cc-panel');
	const rows = sidePanel(page).getByTestId('cc-row');
	await expect(rows.first()).toBeVisible();
	await shoot(page, 'midi-cc', [sidePanel(page).getByText('MIDI Learn', { exact: false }), rows.nth(24)]);
	const knob = modules(page, 'OscB').first().locator('[data-param-index="0"]');
	await openContextMenu(page, knob);
	await hoverContextMenuItem(page, 'Assign CC…');
	await page.waitForTimeout(200);
	await shoot(page, 'midi-cc-assign', [knob, ...(await page.getByTestId('context-menu').all())], { pad: 8, hover: true });
});

test('options', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, WELCOME);
	await sendMenuAction('toggle-settings');
	await page.waitForTimeout(300);
	await shoot(page, 'options', sidePanel(page));
});

test('midi', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, WELCOME);
	await sendMenuAction('open-midi-settings');
	await sidePanel(page).getByRole('button', { name: 'Add controller' }).click();
	const profile = page.getByTestId('midi-profile').first();
	await expect(profile).toBeVisible();
	await shoot(page, 'midi', profile, { pad: 6 });
});

test('find-replace', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, WELCOME);
	await sendMenuAction('toggle-search-replace');
	await page.getByTestId('search-term').fill('osc');
	await page.waitForTimeout(300);
	await shoot(page, 'find-replace', [page.getByTestId('search-term'), page.getByTestId('search-replace-all'), page.getByTestId('search-close')], { pad: 8 });
	await shoot(page, 'find-replace-canvas', await canvas(page).locator('[data-module-short]').all(), { pad: 4 });
});
