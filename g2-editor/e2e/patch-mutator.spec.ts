import { dropModuleOnCanvas } from './helpers';
import { expect, test } from './fixtures/electron';

const MOD = { OscA: 97 } as const;

test.describe('Patch Mutator', () => {
	test('Randomize fills the six children; Mutate breeds new children from the Mother', async ({ page, sendMenuAction }) => {
		await sendMenuAction('new-patch');
		await dropModuleOnCanvas(page, MOD.OscA, 0, 0);

		await sendMenuAction('toggle-patch-mutator');
		const pane = page.locator('[data-mutator-pane]');
		await expect(pane).toBeVisible();
		// Only a filled MutaBox draws its chromosome
		const children = pane.getByTestId('mutator-children').getByTestId('muta-chromosome');
		const mutate = pane.getByRole('button', { name: 'Mutate', exact: true });
		const mother = pane.getByTestId('mutator-mother').getByTestId('muta-chromosome');
		const childPaths = () => children.evaluateAll((els) => els.map((e) => e.getAttribute('points')));
		await expect(children).toHaveCount(0);
		await expect(mother).toHaveCount(0);
		await expect(mutate).toBeDisabled();

		await pane.getByRole('button', { name: 'Randomize', exact: true }).click();
		await expect(children).toHaveCount(6);

		// Child 1 is focused after Randomize; "O" copies the focused sound to Mother (pane key command)
		const randomized = await childPaths();
		await pane.press('o');
		await expect(mother).toHaveCount(1);
		await expect(mutate).toBeEnabled();

		// Mutate replaces the children with mutations of the Mother
		await mutate.click();
		await expect.poll(childPaths).not.toEqual(randomized);
		await expect(children).toHaveCount(6);
	});
});

test.describe('Sequencer Adjuster', () => {
	test('a knob reshapes the SeqNote steps, and undo restores them', async ({ page, sendMenuAction, mockOpenPatch }) => {
		await mockOpenPatch('Mixturtrautonium.pch2'); // two SeqNote modules
		await sendMenuAction('open');
		const steps = page.locator('[data-testid="canvas-va"] [data-module-short="SeqNote"]').first().locator('[data-testid="seqnote-step"]');
		await expect(steps).toHaveCount(16);
		const values = () => steps.evaluateAll((els) => els.map((e) => e.getAttribute('data-value')));
		const before = await values();

		await sendMenuAction('toggle-patch-mutator');
		const adjuster = page.getByTestId('side-panel').getByTestId('seq-adjuster');
		await expect(adjuster).toBeVisible();
		// Spread (6th knob) fully left: every step at its sequence's average
		const box = (await adjuster.locator('.knob-svg').nth(5).boundingBox())!;
		await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
		await page.mouse.down();
		await page.mouse.move(box.x + box.width / 2, box.y + 300, { steps: 5 });
		await page.mouse.up();
		await expect.poll(async () => new Set(await values()).size).toBe(1);
		await expect(adjuster).toContainText('×0.0');

		await sendMenuAction('undo');
		await expect.poll(values).toEqual(before);
	});
});
