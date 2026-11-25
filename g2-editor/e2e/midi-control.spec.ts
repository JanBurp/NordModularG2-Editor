import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/electron';

// MIDI controllers driving the editor (Web MIDI). Headless runs have no MIDI ports, so a fake
// MIDIAccess stands in for the controller: window.__midiIn(bytes) is a message from it, and
// window.__midiOut collects what the editor sends back.
async function stubMidi(page: Page): Promise<void> {
	await page.evaluate(() => {
		const w = window as unknown as { __midiOut: number[][]; __midiIn: (bytes: number[]) => void };
		w.__midiOut = [];
		const input: any = { name: 'Fake In', state: 'connected', onmidimessage: null, open: () => Promise.resolve(), close: () => Promise.resolve() };
		const output = { name: 'Fake Out', state: 'connected', send: (b: number[]) => w.__midiOut.push(Array.from(b)) };
		const access = { inputs: new Map([['in', input]]), outputs: new Map([['out', output]]), onstatechange: null };
		Object.defineProperty(navigator, 'requestMIDIAccess', { value: () => Promise.resolve(access), configurable: true });
		w.__midiIn = (bytes) => input.onmidimessage?.call(input, { data: new Uint8Array(bytes) });
	});
}

const midiIn = (page: Page, bytes: number[]) => page.evaluate((b) => (window as any).__midiIn(b), bytes);
const midiOut = (page: Page) => page.evaluate(() => (window as any).__midiOut as number[][]);
const settingsRow = (page: Page, label: string) => page.getByTestId('settings-row').filter({ has: page.getByText(label, { exact: true }) });

test.describe('MIDI control of the editor', () => {
	test('Web MIDI is available in the renderer', async ({ page }) => {
		const result = await page.evaluate(() =>
			navigator.requestMIDIAccess({ sysex: false }).then(
				(a) => ({ ok: true, inputs: a.inputs.size }),
				(e: Error) => ({ ok: false, error: String(e) }),
			),
		);
		expect(result.ok).toBe(true);
	});

	test('a learned controller button selects a variation and gets LED feedback', async ({ page, sendMenuAction }) => {
		await sendMenuAction('new-patch');
		await expect(page.locator('[data-testid="variation-0"]')).toHaveClass(/btn-active/);
		await stubMidi(page);

		await sendMenuAction('open-midi-settings'); // Setup → MIDI Ports & Controllers
		await page.getByRole('button', { name: 'Add controller' }).click();
		await settingsRow(page, 'MIDI In / Out').locator('select').first().selectOption('Fake In');
		await settingsRow(page, 'MIDI In / Out').locator('select').last().selectOption('Fake Out');

		// The assignments table starts folded
		const row = page.locator('[data-testid="midi-mapping"][data-target="variation:1"]');
		await expect(row).toHaveCount(0);
		await page.locator('[data-testid="midi-assignments"]').click();
		await row.getByRole('button', { name: 'Learn' }).click();
		await expect(row.getByRole('button', { name: 'Learn' })).toHaveClass(/animate-pulse/);
		await midiIn(page, [0x90, 61, 100]); // note on, channel 1
		await expect(row.getByRole('button', { name: 'Learn' })).not.toHaveClass(/animate-pulse/);
		await expect(row.locator('select').first()).toHaveValue('note');

		await midiIn(page, [0x90, 61, 100]);
		await expect(page.locator('[data-testid="variation-1"]')).toHaveClass(/btn-active/);
		await expect.poll(() => midiOut(page)).toContainEqual([0x90, 61, 127]);

		// Another variation turns the LED off again
		await page.locator('[data-testid="variation-2"]').click();
		await expect.poll(() => midiOut(page)).toContainEqual([0x80, 61, 0]);

		// The mapping is persisted (shared by all device views)
		const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('midi') ?? '{}'));
		expect(stored.profiles[0].mappings).toEqual([{ target: 'variation:1', msg: 'note', channel: 1, number: 61, mode: 'absolute' }]);
	});
});
