import type { Page } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { dropModuleOnCanvas, hoverContextMenuItem, openContextMenu, clickContextMenuItem } from '../e2e/helpers';
import { expect, test } from '../e2e/fixtures/electron';
import { shoot } from './shoot';

// One test per help page; each writes <name>-light.png and <name>-dark.png to docs/public/help/shots.
const TEST_PATCHES = path.join(__dirname, '..', '..', 'test-patches');
const MOD = { OscA: 97, Out2: 4, FltClassic: 92 } as const;

const canvas = (page: Page) => page.getByTestId('canvas-va');
const sidePanel = (page: Page) => page.getByTestId('side-panel');
const modules = (page: Page, short: string) => canvas(page).locator(`[data-module-short="${short}"]`);

async function open(page: Page, sendMenuAction: (a: string) => Promise<void>, mockOpenPatch: (f: string) => Promise<void>, file: string) {
	await mockOpenPatch(file);
	await sendMenuAction('open');
	await expect(canvas(page).locator('[data-module-short]').first()).toBeVisible();
}

test('home-editor', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, 'Clavia demo.pch2');
	await shoot(page, 'home-editor');
});

test('workspace', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, 'Mixturtrautonium.pch2');
	await sendMenuAction('toggle-modules');
	await expect(sidePanel(page)).toBeVisible();
	await shoot(page, 'workspace');
});

test('toolbar-edit', async ({ page, sendMenuAction }) => {
	await sendMenuAction('new-patch');
	const bar = page.getByTestId('mini-mutator');
	await bar.click({ button: 'right', position: { x: 2, y: 2 } });
	await page.getByRole('menuitem', { name: 'Edit Toolbar…' }).click();
	const dialog = page.getByRole('dialog');
	await expect(dialog).toBeVisible();
	await shoot(page, 'toolbar-edit', dialog, { pad: 8 });
});

test('patching-quickadd', async ({ page, sendMenuAction }) => {
	await sendMenuAction('new-patch');
	await dropModuleOnCanvas(page, MOD.OscA, 0, 0);
	const box = (await canvas(page).boundingBox())!;
	await page.mouse.dblclick(box.x + 400, box.y + 60);
	const search = page.getByPlaceholder('Add module...');
	await search.fill('filt');
	const popup = page.locator('div.w-80', { has: search });
	await page.waitForTimeout(300);
	await shoot(page, 'patching-quickadd', popup, { pad: 8, hover: true });
});

test('patching-module-menu', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, 'KindaScary demo.pch2');
	const osc = modules(page, 'OscC').first();
	await openContextMenu(page, osc.locator('text').first());
	const menu = page.getByTestId('context-menu');
	await shoot(page, 'patching-module-menu', [osc, menu], { pad: 8 });
});

test('morphs', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, 'Mixturtrautonium.pch2');
	await shoot(page, 'morphs-groups', [page.getByText('Group 1', { exact: true }).first(), page.getByTestId('morph-limit')], { pad: 8 });
	await sendMenuAction('toggle-morph-panel');
	const pane = page.getByTestId('morph-pane');
	await expect(pane).toBeVisible();
	await shoot(page, 'morphs', [pane.getByTestId('morph-pane-title'), pane.getByTestId('morph-row').last()], { pad: 10 });
});

test('variations', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, 'KindaScary demo.pch2');
	const knob = modules(page, 'OscC').first().locator('[data-param-index="0"]');
	await openContextMenu(page, knob);
	await hoverContextMenuItem(page, 'Copy to Variations');
	await page.waitForTimeout(200);
	await shoot(page, 'variations', [knob, ...(await page.getByTestId('context-menu').all())], { pad: 8, hover: true });
});

test('parameter-overview', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, 'Clavia demo.pch2');
	await sendMenuAction('toggle-parameter-overview');
	await page.waitForTimeout(300);
	await shoot(page, 'parameter-overview', sidePanel(page));
});

test('mini-mutator', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, 'Mixturtrautonium.pch2');
	await shoot(page, 'mini-mutator', page.getByTestId('mini-mutator'), { pad: 6 });
});

test('sequencers', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, 'Mixturtrautonium.pch2');
	await sendMenuAction('toggle-patch-mutator');
	await expect(page.getByTestId('seq-adjuster')).toBeVisible();
	await shoot(page, 'seq-adjuster', page.getByTestId('seq-adjuster'), { pad: 6 });
	await sendMenuAction('toggle-patch-mutator');
	const seq = modules(page, 'SeqNote').first();
	await seq.getByTestId('seqnote-magnifier-button').click();
	await shoot(page, 'seqnote', seq, { pad: 4 });
});

test('bank-organizer', async ({ app, page, sendMenuAction }) => {
	const userData = await app.evaluate(() => process.env.TEST_USER_DATA as string);
	const dir = path.join(userData, 'bank-storage');
	fs.mkdirSync(dir, { recursive: true });
	const files = ['Analogue NL2', 'Clavia demo', 'DXBass FM4', 'KindaScary demo', 'mogBass demo', 'Thunderstorm demo', 'Mixturtrautonium'];
	for (const [i, n] of files.entries()) fs.copyFileSync(path.join(TEST_PATCHES, `${n}.pch2`), path.join(dir, `${encodeURIComponent(n)}__0${i}.pch2`));
	await sendMenuAction('toggle-bank-organizer');
	await expect(page.getByTestId('storage-item')).toHaveCount(files.length);
	await shoot(page, 'bank-organizer');
});

test('library', async ({ app, page, sendMenuAction }) => {
	const userData = await app.evaluate(() => process.env.TEST_USER_DATA as string);
	const lib = path.join(userData, 'library');
	for (const [group, items] of Object.entries({ Bass: ['DXBass FM4', 'mogBass demo'], Drums: ['DrumSynthPresets'], '': ['SimplePatch', 'PitchPlay'] })) {
		fs.mkdirSync(path.join(lib, group), { recursive: true });
		for (const n of items) fs.copyFileSync(path.join(TEST_PATCHES, `${n}.pch2`), path.join(lib, group, `${n}.pch2`));
	}
	await sendMenuAction('new-patch');
	await sendMenuAction('toggle-library');
	await expect(page.getByTestId('library-pane')).toBeVisible();
	await shoot(page, 'library', sidePanel(page));
});

test('meters', async ({ page, sendMenuAction }) => {
	await sendMenuAction('new-patch');
	await dropModuleOnCanvas(page, MOD.Out2, 0, 0);
	const meters = modules(page, '2-Out').getByTestId('vu-meter');
	for (const i of [0, 1]) {
		await openContextMenu(page, meters.nth(i));
		await clickContextMenuItem(page, 'Show in Meter Graph');
	}
	await expect(page.getByTestId('meter-graph')).toBeVisible();
	await shoot(page, 'meter-graph', page.getByTestId('meter-graph'));
	await page.locator('[data-testid="load-meter"]:visible').first().click();
	await expect(page.getByTestId('load-details')).toBeVisible();
	await shoot(page, 'load-details', [page.locator('[data-testid="load-meter"]:visible').first(), page.getByTestId('load-details')], { pad: 6, hover: true });
});

test('module-extras', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, 'DrumSynthPresets.pch2');
	const drum = modules(page, 'DrumSynth').first();
	await drum.getByTestId('drumsynth-preset-open').click();
	const dropdown = page.getByTestId('drumsynth-preset-dropdown');
	await expect(dropdown).toBeVisible();
	await shoot(page, 'drumsynth', [drum, dropdown], { pad: 6 });
});

test('keyboard', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, 'KindaScary demo.pch2');
	await sendMenuAction('toggle-keyboard');
	await expect(page.getByTestId('virtual-keyboard')).toBeVisible();
	await shoot(page, 'keyboard', page.getByTestId('virtual-keyboard'), { pad: 4 });
});

test('options', async ({ page, sendMenuAction }) => {
	await sendMenuAction('new-patch');
	await sendMenuAction('toggle-settings');
	await page.waitForTimeout(300);
	await shoot(page, 'options', sidePanel(page));
});

test('midi', async ({ page, sendMenuAction }) => {
	await sendMenuAction('new-patch');
	await sendMenuAction('open-midi-settings');
	await sidePanel(page).getByRole('button', { name: 'Add controller' }).click();
	const profile = page.getByTestId('midi-profile').first();
	await expect(profile).toBeVisible();
	await shoot(page, 'midi', profile, { pad: 6 });
});

test('find-replace', async ({ page, sendMenuAction, mockOpenPatch }) => {
	await open(page, sendMenuAction, mockOpenPatch, 'Clavia demo.pch2');
	await sendMenuAction('toggle-search-replace');
	await page.getByTestId('search-term').fill('smooth');
	await page.waitForTimeout(300);
	await shoot(page, 'find-replace', [page.getByTestId('search-term'), page.getByTestId('search-replace-all'), page.getByTestId('search-close')], { pad: 8 });
	await shoot(page, 'find-replace-canvas', await canvas(page).locator('[data-module-short]').all(), { pad: 4 });
});
