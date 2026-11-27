import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { useSlotsStore } from '@/store/slots';
import { useUiStore } from '@/store/ui';
import { defaultPatchParams } from '@/store/slotHelpers';
import { MORPH_MODE_OPTIONS, PATCH_PARAM_MAX } from '@/types/patch';
import { applyAssignedParam, playingVariation, readAssignedParam } from '../assignedParam';

beforeEach(() => {
	setActivePinia(createPinia());
	(globalThis as any).window = { cli: { run: vi.fn().mockResolvedValue(undefined) } };
	const slots = useSlotsStore();
	// Module 5 in FX is a 4-Out (type 3): param 0 Destination, param 2 Pad.
	slots.slots.B.patch = { description: { variation: 3 }, areas: [{ modules: [{ index: 5, type: 3 }] }, { modules: [] }] } as any;
	slots.slots.B.variations = Array.from({ length: 10 }, () => ({ fx: { 5: [1, 0, 2] }, voice: {}, patch: defaultPatchParams() })) as any;
});

describe('readAssignedParam', () => {
	it('reads Morph Group dials and modes', () => {
		const v = useSlotsStore().slots.B.variations![0].patch;
		v.morphDials[2] = 99;
		v.morphModes[1] = 1;
		expect(readAssignedParam('B', 0, 2, 1, 2)).toEqual({ value: 99, max: 127 });
		expect(readAssignedParam('B', 0, 2, 1, 9)).toEqual({ value: 1, max: MORPH_MODE_OPTIONS[1].length - 1 });
	});

	it('reads patch settings by section and local index', () => {
		expect(readAssignedParam('B', 0, 2, 2, 0)).toEqual({ value: 100, max: 127 }); // patch volume
		expect(readAssignedParam('B', 0, 2, 7, 0)).toEqual({ value: expect.any(Number), max: PATCH_PARAM_MAX.octaveShift });
	});

	it("reads a module param with its type's maximum", () => {
		const r = readAssignedParam('B', 0, 0, 5, 2);
		expect(r?.value).toBe(2);
		expect(r!.max).toBeGreaterThan(0);
	});

	it('returns null for anything unknown', () => {
		expect(readAssignedParam('B', 0, 0, 6, 0)).toBeNull(); // no such module
		expect(readAssignedParam('B', 0, 0, 5, 9)).toBeNull(); // no such param
		expect(readAssignedParam('B', 0, 2, 9, 0)).toBeNull(); // no such section
		expect(readAssignedParam('B', 0, 2, 1, 16)).toBeNull(); // past the morph modes
		expect(readAssignedParam('C', 0, 2, 2, 0)).toBeNull(); // empty slot
	});
});

describe('applyAssignedParam', () => {
	it('routes each location to its store action, on the given slot', () => {
		const slots = useSlotsStore();
		const morph = vi.spyOn(slots, 'setMorphParam').mockImplementation(() => {});
		const patch = vi.spyOn(slots, 'setPatchParam').mockResolvedValue();
		const param = vi.spyOn(slots, 'setParam').mockResolvedValue();
		applyAssignedParam('B', 4, 2, 1, 3, 10);
		applyAssignedParam('B', 4, 2, 1, 11, 1);
		applyAssignedParam('B', 4, 2, 6, 2, 3);
		applyAssignedParam('B', 4, 1, 7, 0, 5);
		applyAssignedParam('B', 4, 0, 5, 2, 1);
		expect(morph.mock.calls).toEqual([
			[4, 3, 'dial', 10, 'B'],
			[4, 3, 'mode', 1, 'B'],
		]);
		expect(patch.mock.calls).toEqual([[4, 'arpType', 3, 'B']]);
		expect(param.mock.calls).toEqual([
			[7, 0, 5, 4, 'voice', false, 'B'],
			[5, 2, 1, 4, 'fx', false, 'B'],
		]);
	});
});

describe('playingVariation', () => {
	it("is the editor's variation for the focused slot, else the patch's own", () => {
		const ui = useUiStore();
		ui.slotInFocus = 'A';
		ui.variation = 6;
		expect(playingVariation('A')).toBe(6);
		expect(playingVariation('B')).toBe(3);
		expect(playingVariation('C')).toBe(0);
	});
});
