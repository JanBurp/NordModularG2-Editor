import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { buildTargets, type ContinuousTarget } from '../targets';
import { usePatchAdjusterStore } from '@/store/patchAdjuster';
import { useUiStore } from '@/store/ui';
import { ADJUSTER_KNOBS } from '@/renderer/patchAdjusterMap';

beforeEach(() => {
	setActivePinia(createPinia());
	(globalThis as any).window = { cli: { run: vi.fn().mockResolvedValue(undefined), runBatch: vi.fn().mockResolvedValue([]) } };
});

function adjusterTargets(): ContinuousTarget[] {
	const ctx = {
		selectSlot: vi.fn(),
		cycleSlot: vi.fn(),
		selectVariation: vi.fn(),
		navigateModule: vi.fn(),
		navigateParam: vi.fn(),
		undo: vi.fn(),
		redo: vi.fn(),
	};
	return buildTargets(ctx).filter((t): t is ContinuousTarget => t.group === 'Adjuster');
}

describe('Adjuster targets', () => {
	it('has one continuous target per Adjuster knob', () => {
		const targets = adjusterTargets();
		expect(targets.map((t) => [t.id, t.label, t.kind])).toEqual(ADJUSTER_KNOBS.map(({ knob, label }) => [`adjuster:${knob}`, label, 'continuous']));
	});

	it('get follows the store knob, 0..127', () => {
		const timbre = adjusterTargets().find((t) => t.id === 'adjuster:timbre')!;
		expect(timbre.get()).toEqual({ value: 64, max: 127 });
		usePatchAdjusterStore().knobs.timbre = 100;
		expect(timbre.get()).toEqual({ value: 100, max: 127 });
	});

	it('set calls setKnob', () => {
		const adjuster = usePatchAdjusterStore();
		const spy = vi.spyOn(adjuster, 'setKnob').mockImplementation(() => {});
		adjusterTargets()
			.find((t) => t.id === 'adjuster:release')!
			.set(90);
		expect(spy).toHaveBeenCalledWith('release', 90);
	});

	it('identity changes with focused slot and variation', () => {
		const ui = useUiStore();
		const attack = adjusterTargets()[0];
		const start = attack.identity();
		ui.variation = (ui.variation + 1) % 8;
		const afterVariation = attack.identity();
		expect(afterVariation).not.toBe(start);
		ui.slotInFocus = ui.slotInFocus === 'A' ? 'B' : 'A';
		expect(attack.identity()).not.toBe(afterVariation);
	});
});
