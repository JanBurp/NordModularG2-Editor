import { beforeEach, describe, expect, it } from 'vitest';
import { nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { readFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { Patch } from '@/types/patch';
import { PatchParser } from '@/parser/nmg2PatchParser';
import { getModule } from '@/renderer/nmg2mods';
import { moduleLedKeys } from '@/renderer/ledLayout';
import { ledGroupLit, parseLedBytes, parseVolumeBytes, recordLedEdges, unchangedLedKeys, useLedStore, type LedEdge, type LedEntry } from '@/store/led';
import { useSlotsStore } from '@/store/slots';

// Lists are built VA-first then FX (see buildLedListForSlot), so the byte streams
// must be consumed in that same order. These tests lock that ordering in.

describe('parseVolumeBytes', () => {
	it('skips the start-index byte and maps each 16-bit value (low byte first) in list order, VA before FX', () => {
		const stripList: LedEntry[] = [
			{ area: 'va', moduleIndex: 3, key: 'ledArray-0' },
			{ area: 'va', moduleIndex: 5, key: 'ledArray-0' },
			{ area: 'fx', moduleIndex: 1, key: 'vu-0' },
		];
		const data = [0, 7, 0, 0x7f, 0x30, 9, 0];
		const result = parseVolumeBytes(stripList, data);
		expect(result.get('va-3-ledArray-0')).toBe(7);
		expect(result.get('va-5-ledArray-0')).toBe(0x307f);
		expect(result.get('fx-1-vu-0')).toBe(9);
	});

	it('stops when the strip list is exhausted (ignores trailing bytes)', () => {
		const stripList: LedEntry[] = [{ area: 'va', moduleIndex: 0, key: 'ledArray-0' }];
		const result = parseVolumeBytes(stripList, [0, 4, 0, 8, 0]);
		expect(result.get('va-0-ledArray-0')).toBe(4);
		expect(result.size).toBe(1);
	});
});

// Values as a G2 sent them (captured 2026-12-14)
describe('ledGroupLit', () => {
	const lit = (v: number, count: number) => Array.from({ length: count }, (_, i) => ledGroupLit(v, i, count));
	it('reads an index: Mux8-1 on In8, FlipFlop at rest', () => {
		expect(lit(0x0007, 8)).toEqual([false, false, false, false, false, false, false, true]);
		expect(lit(0x0000, 2)).toEqual([true, false]);
	});
	it('reads 0x3000 | bits as a bitmask: ADConv', () => {
		expect(lit(0x3048, 8)).toEqual([false, false, false, true, false, false, true, false]);
		expect(lit(0x3000, 8).some(Boolean)).toBe(false);
	});
	it('lights all for 0xfff and none for an index out of range (a parked sequencer, nothing received)', () => {
		expect(lit(0x0fff, 8).every(Boolean)).toBe(true);
		expect(lit(0x0010, 16).some(Boolean)).toBe(false);
		expect(lit(255, 16).some(Boolean)).toBe(false);
	});
});

describe('led_data values', () => {
	// A gated EnvADSR's LED as a G2 sent it (captured 2026-12-14): 0, 3, 0, 1, 0, 3
	it('reads 1, 2 and 3 as on, as the official editor', () => {
		const ledList: LedEntry[] = [0, 1, 2, 3].map((i) => ({ area: 'va' as const, moduleIndex: i, key: 'led-0' }));
		const r = parseLedBytes(ledList, [0, 0b11_10_01_00]);
		expect([0, 1, 2, 3].map((i) => r.get(`va-${i}-led-0`))).toEqual([false, true, true, true]);
	});

	it('records a rise on 0 → 3 and a fall on 3 → 0, none on 3 → 1', () => {
		const edges = new Map<string, LedEdge>();
		const k = 'va-1-led-0';
		recordLedEdges(edges, new Map([[k, 0]]), new Map([[k, 3]]), 100);
		recordLedEdges(edges, new Map([[k, 3]]), new Map([[k, 1]]), 140);
		recordLedEdges(edges, new Map([[k, 1]]), new Map([[k, 0]]), 180);
		expect(edges.get(k)).toEqual({ rise: 100, prevRise: 0, fall: 180 });
	});
});

describe('parseLedBytes', () => {
	it('skips the leading byte and unpacks 2 bits per LED (4 per byte) in list order', () => {
		const ledList: LedEntry[] = [
			{ area: 'va', moduleIndex: 2, key: 'led-0' },
			{ area: 'fx', moduleIndex: 4, key: 'led-0' },
			{ area: 'fx', moduleIndex: 4, key: 'led-1' },
		];
		// leading byte ignored; byte 0b00_01_00_01: led0=1 (on), led1=0, led2=1 (on)
		const result = parseLedBytes(ledList, [0xff, 0b00010001]);
		expect(result.get('va-2-led-0')).toBe(true);
		expect(result.get('fx-4-led-0')).toBe(false);
		expect(result.get('fx-4-led-1')).toBe(true);
	});

	it('returns empty for too-short data', () => {
		const ledList: LedEntry[] = [{ area: 'va', moduleIndex: 0, key: 'led-0' }];
		expect(parseLedBytes(ledList, [0x00]).size).toBe(0);
	});
});

describe('unchangedLedKeys', () => {
	it('keeps LEDs whose index still holds the same module type, drops removed and replaced ones', () => {
		const prev: LedEntry[] = [
			{ area: 'va', moduleIndex: 1, key: 'led-0', moduleType: 190 },
			{ area: 'va', moduleIndex: 2, key: 'led-0', moduleType: 190 },
			{ area: 'va', moduleIndex: 3, key: 'led-0', moduleType: 190 },
		];
		const next: LedEntry[] = [
			{ area: 'va', moduleIndex: 1, key: 'led-0', moduleType: 190 }, // unchanged
			{ area: 'va', moduleIndex: 2, key: 'led-0', moduleType: 23 }, // replaced (patch load)
			{ area: 'va', moduleIndex: 4, key: 'led-0', moduleType: 190 }, // new
		];
		expect([...unchangedLedKeys(prev, next)]).toEqual(['va-1-led-0']);
	});
});

// test-patches/led-groups-reference.pch2 (ClkGen → DrumSynth → Compressor → 2-Out, BinCounter, ADConv and
// Mux8-1 from a Constant, 8Counter, FlipFlop) and one volume_data frame a G2 sent for it, Compressor
// threshold 0 (captured 2026-12-14)
describe('led-groups-reference.pch2 on hardware', () => {
	const FRAME = [0, 0xff, 0x33, 6, 0, 6, 0, 0x30, 0x30, 0x48, 0x30, 7, 0, 0, 0, 0, 0, ...new Array(64).fill(0)];
	const fixture = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '../../../../test-patches/led-groups-reference.pch2');
	const patch = new PatchParser(new Uint8Array(readFileSync(fixture)).buffer).parse() as Patch;
	const strips: LedEntry[] = [...patch.areas[1].modules]
		.sort((a, b) => a.index - b.index)
		.flatMap((m) => moduleLedKeys(getModule(m.type)!).strips.map((key) => ({ area: 'va' as const, moduleIndex: m.index, key })));
	const values = parseVolumeBytes(strips, FRAME);
	const lit = (index: number, key: string, count: number) =>
		Array.from({ length: count }, (_, i) => (ledGroupLit(values.get(`va-${index}-${key}`)!, i, count) ? 1 : 0)).join('');

	it('decodes each group as the official editor does', () => {
		expect(lit(3, 'ledGroup-0', 10)).toBe('1111111111'); // Compressor: 0x33ff, full gain reduction
		expect(lit(5, 'ledArray-0', 8)).toBe('00001100'); // BinCounter: 0x3030, count 48
		expect(lit(6, 'ledArray-0', 8)).toBe('00010010'); // ADConv: 0x3048
		expect(lit(8, 'ledArray-0', 8)).toBe('00000001'); // Mux8-1: index 7 (In8)
		expect(lit(9, 'ledArray-0', 8)).toBe('10000000'); // 8Counter: index 0
		expect(values.get('va-4-vu-0')).toBe(6); // 2-Out meters
		expect(values.get('va-4-vu-1')).toBe(6);
	});
});

// The G2 sends led_data and volume_data only on a change, so a rebuilt list must keep the values it has.
describe('LEDs and meters when a slot changes', () => {
	const [LFO_B, OUT_2, IN_2] = [190, 4, 170];
	const mods = (...types: [index: number, type: number][]) => types.map(([index, type]) => ({ index, type }));
	const patchOf = (modules: ReturnType<typeof mods>) =>
		({
			areas: [
				{ modules: [], cableList: [] },
				{ modules, cableList: [] },
			],
		}) as any;
	const meters = (index: number) => [0, 1].map((i) => useLedStore().getStripValue('va', index, `vu-${i}`));
	const frames = () => {
		useLedStore().parseLedData('A', [0, 1]);
		useLedStore().parseVolumeData('A', [0, 7, 0, 5, 0]);
	};

	beforeEach(async () => {
		setActivePinia(createPinia());
		useLedStore();
		useSlotsStore().slots.A.patch = patchOf(mods([1, LFO_B], [3, OUT_2]));
		await nextTick();
		frames();
	});

	it('a reload of the same patch keeps them', async () => {
		useSlotsStore().slots.A.patch = patchOf(mods([1, LFO_B], [3, OUT_2]));
		await nextTick();
		expect(useLedStore().getLedState('va', 1, 'led-0')).toBe(true);
		expect(meters(3)).toEqual([7, 5]);
	});

	it('an edit keeps them per module; a new module, or another type on an index, has none', async () => {
		const area = useSlotsStore().slots.A.patch!.areas[1];
		area.modules = mods([1, LFO_B], [2, IN_2], [3, OUT_2]) as any;
		await nextTick();
		expect(useLedStore().getLedState('va', 1, 'led-0')).toBe(true);
		expect(meters(2)).toEqual([255, 255]);
		expect(meters(3)).toEqual([7, 5]);
		area.modules = mods([1, LFO_B], [3, IN_2]) as any;
		await nextTick();
		expect(meters(3)).toEqual([255, 255]);
	});

	it('a frame that arrives before its patch is read with the new lists', async () => {
		useLedStore().parseVolumeData('A', [0, 1, 0, 2, 0, 3, 0, 4, 0]);
		useSlotsStore().slots.A.patch = patchOf(mods([1, IN_2], [2, OUT_2]));
		await nextTick();
		expect([meters(1), meters(2)]).toEqual([
			[1, 2],
			[3, 4],
		]);
	});

	it('a patch from a file starts without values', async () => {
		useSlotsStore().loadPatchFile('A', patchOf(mods([1, IN_2])), 'x');
		await nextTick();
		expect(meters(1)).toEqual([255, 255]);
	});
});
