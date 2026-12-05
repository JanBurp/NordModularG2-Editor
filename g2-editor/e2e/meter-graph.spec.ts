import { createCable, dropModuleOnCanvas } from './helpers';
import { evaluateWithRetry, expect, test } from './fixtures/electron';
import { DEFAULT_METER_GRAPH_HEIGHT } from '../src/store/settings';

const MOD = { Out2: 4, In2: 170 } as const; // 2-Out, 2-In: two level meters each

test.describe('Meter Graph', () => {
	test('the graph shows the connected level meters of the patch; chips hide them', async ({ page, sendMenuAction }) => {
		await sendMenuAction('new-patch');
		await dropModuleOnCanvas(page, MOD.In2, 0, 0);
		await dropModuleOnCanvas(page, MOD.Out2, 1, 0);
		await sendMenuAction('toggle-meter-graph');

		const graph = page.getByTestId('meter-graph');
		const traces = page.getByTestId('meter-graph-trace');
		await expect(graph).toBeVisible();
		await expect(traces).toHaveCount(0);

		// 2-In OutL → 2-Out InL: both meters above those jacks
		await createCable(page, { moduleShort: '2-In', jackType: 'output', connectorIdx: 0 }, { moduleShort: '2-Out', jackType: 'input', connectorIdx: 0 });
		await expect(traces).toHaveCount(2);
		await expect(traces.first()).toContainText(/^2-In\d* \[L\]/);
		await expect(page.getByTestId('meter-graph-group')).toHaveCount(1);
		await expect(page.getByTestId('meter-graph-group')).toContainText(/^Voice:/);
		await expect(traces.first().getByTestId('meter-graph-vu')).toBeVisible();
		await createCable(page, { moduleShort: '2-In', jackType: 'output', connectorIdx: 1 }, { moduleShort: '2-Out', jackType: 'input', connectorIdx: 1 });
		await expect(traces).toHaveCount(4);

		// No way to add or remove meters
		await expect(graph.getByRole('button', { name: 'Add all VU' })).toHaveCount(0);
		await expect(graph.getByRole('button', { name: 'Remove all' })).toHaveCount(0);
		await expect(traces.first().getByRole('button')).toHaveCount(0);

		// Clicking a chip hides its line (chip dimmed), clicking again shows it
		await traces.first().click();
		await expect(traces.first()).toHaveClass(/opacity-40/);
		await traces.first().click();
		await expect(traces.first()).not.toHaveClass(/opacity-40/);

		// Clicking the area label hides the whole group, clicking again shows it
		const voice = page.getByTestId('meter-graph-group-label').first();
		await voice.click();
		for (let i = 0; i < 4; i++) await expect(traces.nth(i)).toHaveClass(/opacity-40/);
		await voice.click();
		for (let i = 0; i < 4; i++) await expect(traces.nth(i)).not.toHaveClass(/opacity-40/);

		// Hovering a chip frames its module, hovering a module highlights its chips
		const highlight = page.locator('[data-testid="meter-graph-module-highlight"]');
		await traces.first().hover();
		await expect(highlight).toHaveCount(1);
		await expect(page.locator('[data-testid="canvas-va"] [data-module-short="2-In"] [data-testid="meter-graph-module-highlight"]')).toHaveCount(1);
		await page.locator('[data-testid="canvas-va"] [data-module-short="2-Out"] [data-testid="vu-meter"]').first().hover();
		await expect(highlight).toHaveCount(1);
		await expect(traces.nth(2)).toHaveClass(/bg-surface-3/);
		await expect(traces.nth(0)).not.toHaveClass(/bg-surface-3/);

		// Menu toggle hides and shows it again, traces kept
		await sendMenuAction('toggle-meter-graph');
		await expect(graph).toHaveCount(0);
		await sendMenuAction('toggle-meter-graph');
		await expect(traces).toHaveCount(4);
	});

	test('dragging the top edge resizes the graph, double-click resets it', async ({ page, sendMenuAction }) => {
		await sendMenuAction('toggle-meter-graph');
		const graph = page.getByTestId('meter-graph');
		const height = async () => Math.round((await graph.boundingBox())!.height);
		await expect.poll(height).toBe(DEFAULT_METER_GRAPH_HEIGHT);

		// Up = taller
		const box = (await page.getByTestId('meter-graph-splitbar').boundingBox())!;
		const x = box.x + box.width / 2;
		const y = box.y + box.height / 2;
		await page.mouse.move(x, y);
		await page.mouse.down();
		await page.mouse.move(x, y - 100, { steps: 5 });
		await page.mouse.up();
		await expect.poll(height).toBe(DEFAULT_METER_GRAPH_HEIGHT + 100);

		await page.getByTestId('meter-graph-splitbar').dblclick();
		await expect.poll(height).toBe(DEFAULT_METER_GRAPH_HEIGHT);
	});

	test('Tools menu: Meter Graph sits below Bank Organizer, on Cmd/Ctrl+4', async ({ app }) => {
		// Only macOS has an application menu to inspect (elsewhere it is per window)
		test.skip(process.platform !== 'darwin', 'native application menu is macOS-only');
		const tools = await evaluateWithRetry(app, ({ Menu }) =>
			Menu.getApplicationMenu()
				?.items.find((i) => i.label === 'Tools')
				?.submenu?.items.map((i) => ({ label: i.label, accelerator: i.accelerator })),
		);
		const i = tools!.findIndex((t) => t.label === 'Meter Graph');
		expect(tools![i - 1].label).toBe('Bank Organizer');
		expect(tools![i].accelerator).toBe('CommandOrControl+4');
	});
});
