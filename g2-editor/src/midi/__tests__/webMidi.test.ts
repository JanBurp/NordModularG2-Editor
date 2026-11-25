import { describe, expect, it, vi } from 'vitest';

function fakeInput(name: string) {
	return {
		name,
		state: 'connected',
		onmidimessage: null as unknown,
		open: vi.fn().mockResolvedValue(undefined),
		close: vi.fn().mockResolvedValue(undefined),
	};
}

describe('webMidi', () => {
	it('keeps a port open when its listeners are replaced in one go, and opens every listened port', async () => {
		const a = fakeInput('A');
		const b = fakeInput('B');
		const access = {
			inputs: new Map([
				['a', a],
				['b', b],
			]),
			outputs: new Map(),
			onstatechange: null,
		};
		vi.stubGlobal('navigator', { requestMIDIAccess: () => Promise.resolve(access) });
		const { initMidi, onMidiMessage } = await import('../webMidi');
		await initMidi();

		const offA = onMidiMessage('A', () => {});
		await Promise.resolve();
		expect(a.open).toHaveBeenCalledTimes(1);

		// a watcher re-subscribing: off everything, then on again, plus a second controller
		offA();
		const seen: string[] = [];
		onMidiMessage('A', () => seen.push('A'));
		onMidiMessage('B', () => seen.push('B'));
		await Promise.resolve();
		expect(a.close).not.toHaveBeenCalled();
		expect(b.open).toHaveBeenCalledTimes(1);

		(a.onmidimessage as (e: unknown) => void).call(a, { data: new Uint8Array([0xb0, 1, 2]) });
		(b.onmidimessage as (e: unknown) => void).call(b, { data: new Uint8Array([0xb0, 1, 2]) });
		expect(seen).toEqual(['A', 'B']);
	});
});
