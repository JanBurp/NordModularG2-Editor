import { describe, expect, it } from 'vitest';
import { applyIncoming, fromCC, relativeDelta, toCC } from '../scale';

describe('toCC / fromCC', () => {
	it('matches the official controller-value formula', () => {
		expect(toCC(0, 127)).toBe(0);
		expect(toCC(127, 127)).toBe(127);
		expect(toCC(1, 1)).toBe(64);
		expect(toCC(23, 23)).toBe(122);
	});

	it.each([1, 2, 4, 23, 127, 128, 210])('round-trips every controller position for max %i', (max) => {
		for (let cc = 0; cc < 128; cc++) {
			const v = fromCC(cc, max);
			expect(v).toBeGreaterThanOrEqual(0);
			expect(v).toBeLessThanOrEqual(max);
			// sending the value back must not move a controller that sits in this value's bucket
			expect(fromCC(toCC(v, max), max)).toBe(v);
			if (max >= 127) expect(toCC(v, max)).toBe(cc);
		}
		expect(fromCC(127, max)).toBe(max);
		expect(fromCC(0, max)).toBe(0);
	});
});

describe('relativeDelta', () => {
	it('decodes the three encoder encodings', () => {
		expect(relativeDelta('rel2c', 1)).toBe(1);
		expect(relativeDelta('rel2c', 127)).toBe(-1);
		expect(relativeDelta('relBin', 65)).toBe(1);
		expect(relativeDelta('relBin', 63)).toBe(-1);
		expect(relativeDelta('relSign', 3)).toBe(3);
		expect(relativeDelta('relSign', 67)).toBe(-3);
	});
});

describe('applyIncoming', () => {
	const fresh = () => ({ latched: false, lastCC: null as number | null });

	it('absolute jumps', () => {
		expect(applyIncoming('absolute', 0, 100, 127, fresh())).toBe(0);
	});

	it('relative steps and clamps', () => {
		expect(applyIncoming('rel2c', 2, 10, 127, fresh())).toBe(12);
		expect(applyIncoming('rel2c', 127, 0, 127, fresh())).toBe(0);
		expect(applyIncoming('relBin', 70, 125, 127, fresh())).toBe(127);
	});

	it('pickup ignores the knob until it reaches the current value', () => {
		const p = fresh();
		expect(applyIncoming('pickup', 10, 64, 127, p)).toBeNull();
		expect(applyIncoming('pickup', 40, 64, 127, p)).toBeNull();
		expect(applyIncoming('pickup', 70, 64, 127, p)).toBe(70); // crossed 64
		expect(applyIncoming('pickup', 0, 64, 127, p)).toBe(0); // latched: follows freely
	});

	it('pickup takes over on an exact hit', () => {
		const p = fresh();
		expect(applyIncoming('pickup', 64, 64, 127, p)).toBe(64);
		expect(p.latched).toBe(true);
	});

	it('pickup latches when the knob jumps across the value downwards', () => {
		const p = fresh();
		expect(applyIncoming('pickup', 100, 64, 127, p)).toBeNull();
		expect(applyIncoming('pickup', 20, 64, 127, p)).toBe(20);
	});

	it('pickup compares in controller units for small ranges', () => {
		const p = fresh();
		expect(applyIncoming('pickup', 0, 1, 1, p)).toBeNull(); // value 1 sits at CC 64
		expect(applyIncoming('pickup', 64, 1, 1, p)).toBe(1);
	});

	it.each(['rel2c', 'relBin', 'relSign'] as const)('%s clamps at both ends', (mode) => {
		const up = mode === 'relBin' ? 127 : 63;
		const down = mode === 'rel2c' ? 65 : mode === 'relBin' ? 0 : 127;
		expect(applyIncoming(mode, up, 3, 4, fresh())).toBe(4);
		expect(applyIncoming(mode, down, 3, 4, fresh())).toBe(0);
	});
});
