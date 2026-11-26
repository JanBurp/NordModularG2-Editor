import { dropModuleOnCanvas, getStatusCounts, knobOf, setKnobRaw } from './helpers';
import { expect, test } from './fixtures/electron';

const OSC_A = 97;
const FLT_LP = 87;

test.describe('find & replace', () => {
	test('finds module names, Replace All renames them as one undo step', async ({ page, sendMenuAction }) => {
		await sendMenuAction('new-patch');
		await dropModuleOnCanvas(page, OSC_A, 0, 0);
		await dropModuleOnCanvas(page, OSC_A, 1, 0);
		const canvas = page.locator('[data-testid="canvas-va"]');
		const names = canvas.locator('[data-module-short="OscA"] > text');

		await sendMenuAction('toggle-search-replace');
		await page.getByTestId('search-term').fill('osca');
		await expect(page.getByTestId('search-count')).toHaveText(/Voice 2\/0\s+FX 0\/0\s+Morph 0/);
		await expect(canvas.locator('tspan.search-hit')).toHaveText(['OscA', 'OscA']); // only the found part

		// Module names only: unticking Modules leaves nothing to find
		await page.getByTitle('Search module names').click();
		await expect(page.getByTestId('search-count')).toHaveText(/^Voice 0\s+FX 0\s+Morph 0$/); // module counts hidden
		await page.getByTitle('Search module names').click();
		await expect(page.getByTestId('search-count')).toHaveText(/Voice 2\/0\s+FX 0\/0\s+Morph 0/);

		await page.getByTestId('search-replacement').fill('Vco');
		await page.getByTestId('search-replace-all').click();
		await expect(names.filter({ hasText: /^\s*Vco\d+\s*$/ })).toHaveCount(2);
		await expect(page.getByTestId('search-count')).toHaveText(/Voice 0\/0\s+FX 0\/0\s+Morph 0/);

		await sendMenuAction('undo');
		await expect(names.filter({ hasText: /^\s*OscA\d+\s*$/ })).toHaveCount(2);
	});

	test('Replace moves on to the next match, also when the result still matches', async ({ page, sendMenuAction }) => {
		await sendMenuAction('new-patch');
		await dropModuleOnCanvas(page, OSC_A, 0, 0);
		await dropModuleOnCanvas(page, OSC_A, 1, 0);
		const names = page.locator('[data-testid="canvas-va"] [data-module-short="OscA"] > text');

		await sendMenuAction('toggle-search-replace');
		await page.getByTestId('search-term').fill('osca');
		await page.getByTestId('search-term').press('Enter');
		const replacement = page.getByTestId('search-replacement');
		await replacement.fill('OscAX');
		await replacement.press('Enter');
		await replacement.press('Enter');
		await expect(names.filter({ hasText: /^\s*OscAX\d+\s*$/ })).toHaveCount(2);
	});

	test('{n} numbers the replaced names, Types finds renamed modules, found modules are the selection', async ({ page, sendMenuAction }) => {
		await sendMenuAction('new-patch');
		await dropModuleOnCanvas(page, OSC_A, 0, 0);
		await dropModuleOnCanvas(page, OSC_A, 1, 0);
		await dropModuleOnCanvas(page, FLT_LP, 0, 4);
		const canvas = page.locator('[data-testid="canvas-va"]');

		await sendMenuAction('toggle-search-replace');
		await page.getByTitle('Regular expression').click();
		await page.getByTestId('search-term').fill('osca\\d+');
		await page.getByTestId('search-replacement').fill('Vco{n}');
		await page.getByTestId('search-replace-all').click();
		const names = canvas.locator('[data-module-short="OscA"] > text');
		await expect(names.filter({ hasText: /^\s*Vco1\s*$/ })).toHaveCount(1);
		await expect(names.filter({ hasText: /^\s*Vco2\s*$/ })).toHaveCount(1);

		await page.getByTitle('Regular expression').click();
		await page.getByTitle('Search module types').click();
		await page.getByTestId('search-term').fill('Osc A');
		await expect(page.getByTestId('search-count')).toHaveText(/Voice 0\/2\/0\s+FX 0\/0\/0/);
		await expect(canvas.locator('[data-module-short="OscA"].selected')).toHaveCount(2);
		await expect(canvas.locator('[data-module-short="FltLP"].selected')).toHaveCount(0);
	});

	test('Params: finds parameters by shown value, Replace sets a shown value as one undo step', async ({ page, sendMenuAction }) => {
		await sendMenuAction('new-patch');
		await dropModuleOnCanvas(page, FLT_LP, 0, 0);
		await dropModuleOnCanvas(page, FLT_LP, 1, 0);
		await setKnobRaw(page, 'FltLP', 0, 100); // Freq 4.435kHz
		const before = await knobOf(page, 'FltLP', 1).getAttribute('data-value');

		await sendMenuAction('toggle-search-replace');
		await expect(page.getByTestId('search-term')).toHaveAttribute('placeholder', 'Name, label or morph');
		await expect(page.getByTestId('search-replacement')).toHaveAttribute('placeholder', 'New name, {n} = number');
		await page.getByTitle('Search parameter names').click();
		await expect(page.getByTestId('search-term')).toHaveAttribute('placeholder', 'Name, param, label or morph');
		await page.getByTestId('search-term').fill('Freq >2kHz');
		await expect(page.getByTestId('search-count')).toHaveText(/^Voice 1\s+FX 0$/);
		await expect(page.getByTestId('search-replacement')).toHaveAttribute('placeholder', 'Value: 440Hz, +=1 or #64'); // conditions: params only
		await expect(page.locator('[data-testid="canvas-va"] .param-highlight circle')).toHaveCount(1); // circled like a selected param

		// Either FltLP1's Freq, or the name of the module without such a Freq
		await page.getByTestId('search-term').fill('Freq >2kHz | !Freq >2kHz & name:');
		await expect(page.getByTestId('search-count')).toHaveText(/^Voice 1\/1\s+FX 0\/0$/);
		await expect(page.locator('[data-testid="canvas-va"] [data-module-short="FltLP"].selected')).toHaveCount(2);
		await page.getByTestId('search-term').fill('Freq >2kHz');
		await page.getByTestId('search-term').press('Tab');
		await expect(page.getByTestId('search-replacement')).toBeFocused();
		await page.getByTestId('search-replacement').press('Shift+Tab');
		await expect(page.getByTestId('search-term')).toBeFocused();
		await page.getByTestId('search-replacement').fill('440Hz');
		await page.getByTestId('search-replace-all').click();
		await expect(knobOf(page, 'FltLP', 0)).toHaveAttribute('data-value', '60'); // 440.03Hz
		await expect(knobOf(page, 'FltLP', 1)).toHaveAttribute('data-value', before!);

		await sendMenuAction('undo');
		await expect(knobOf(page, 'FltLP', 0)).toHaveAttribute('data-value', '100');
	});

	test('stepping to a found knob shows its arrows, also with Focus on hover', async ({ page, sendMenuAction }) => {
		await sendMenuAction('new-patch');
		await dropModuleOnCanvas(page, FLT_LP, 0, 0);
		await dropModuleOnCanvas(page, FLT_LP, 1, 0);
		await sendMenuAction('toggle-settings');
		await page
			.getByTestId('settings-row')
			.filter({ has: page.getByText('Focus on hover', { exact: true }) })
			.getByRole('checkbox')
			.click();
		await sendMenuAction('toggle-settings');

		await sendMenuAction('toggle-search-replace');
		await page.getByTitle('Search parameter names').click();
		await page.getByTestId('search-term').fill('Freq >#0');
		await expect(page.locator('[data-testid="canvas-va"] .param-highlight circle')).toHaveCount(2);
		await expect(page.locator('[data-testid="canvas-va"] .knob-spin-v')).toHaveCount(0);
		await page.getByTestId('search-term').press('Enter');
		await expect(page.locator('[data-testid="canvas-va"] .knob-spin-v')).toHaveCount(1);
	});

	test('split view: stepping to a found FX param selects in FX and puts its arrows there', async ({ page, sendMenuAction }) => {
		await sendMenuAction('new-patch');
		await page.locator('[data-testid="area-2"]').click();
		await dropModuleOnCanvas(page, FLT_LP, 0, 0, 'va');
		await dropModuleOnCanvas(page, FLT_LP, 0, 0, 'fx');

		await sendMenuAction('toggle-search-replace');
		await page.getByTitle('Search parameter names').click();
		await page.getByTestId('search-term').fill('Freq >#0');
		await page.getByTestId('search-term').press('Enter'); // the VA Freq
		await expect(page.locator('[data-testid="canvas-va"] .knob-spin-v')).toHaveCount(1);
		await page.getByTestId('search-term').press('Enter'); // the FX Freq
		await expect(page.locator('[data-testid="canvas-fx"] .knob-spin-v')).toHaveCount(1);
		await expect(page.locator('[data-testid="canvas-va"] .knob-spin-v')).toHaveCount(0);
	});

	test('moving the mouse onto the canvas leaves Find, so Delete deletes the found (selected) modules', async ({ page, sendMenuAction }) => {
		await sendMenuAction('new-patch');
		await dropModuleOnCanvas(page, OSC_A, 0, 0);
		await dropModuleOnCanvas(page, OSC_A, 1, 0);
		await dropModuleOnCanvas(page, FLT_LP, 0, 4);

		await sendMenuAction('toggle-search-replace');
		await page.getByTestId('search-term').fill('osca');
		await expect(page.getByTestId('search-term')).toBeFocused();
		await expect(page.getByTestId('search-hint')).toContainText('Move the mouse onto the patch');
		await page.locator('[data-testid="canvas-va"] [data-module-short="FltLP"]').hover();
		await expect(page.getByTestId('search-term')).not.toBeFocused();
		await expect(page.getByTestId('search-hint')).toContainText('Delete, Copy, Move as normal');

		await sendMenuAction('delete');
		await expect.poll(async () => (await getStatusCounts(page)).voiceModules).toBe(1);
		await expect(page.getByTestId('search-term')).toHaveValue('osca');
		await expect(page.getByTestId('search-hint')).toHaveCount(0); // nothing found any more

		await sendMenuAction('undo');
		await expect.poll(async () => (await getStatusCounts(page)).voiceModules).toBe(3);
	});
});
