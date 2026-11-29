import { describe, expect, it } from 'vitest';
import {
	applyDensity,
	chainLengths,
	computeSeqChanges,
	euclid,
	findSeqChains,
	knobZone,
	neutralKnobs,
	quantizeLevels,
	quantizeNote,
	rotate,
	SCALES,
	seqKnobDisplay,
	seqSettings,
	shuffled,
	splitLength,
	spread,
	waveAt,
	type SeqModule,
} from '../seqAdjuster';

const SEQ_NOTE = 121;
const SEQ_EVENT = 144;
const SEQ_LEV = 146;
const SEQ_CTR = 154;

// 16 values, 16 events, Loop, Length(33), rest
function mod(id: number, type: number, values: number[] = [], events: number[] = [], length = 16): SeqModule {
	const p = Array(38).fill(0);
	values.forEach((v, i) => (p[i] = v));
	events.forEach((v, i) => (p[16 + i] = v));
	p[33] = length - 1;
	return { area: 'voice', id, type, params: p };
}
const linkCable = (from: number, to: number) => ({ colour: 0, smod: from, scon: 0, dmod: to, dcon: 1, dir: 1 });
const pick = (changes: { moduleId: number; paramIdx: number; value: number }[], id: number, from: number, n: number) =>
	Array.from({ length: n }, (_, i) => changes.find((c) => c.moduleId === id && c.paramIdx === from + i)!.value);
// knob value at the start of zone z of n (inverse of knobZone)
const zone = (z: number, n: number) => 1 + Math.ceil((z * 127) / n);
const knobs = (k: Partial<ReturnType<typeof neutralKnobs>>) => ({ ...neutralKnobs(), ...k });

describe('step operations', () => {
	it('euclid spreads the hits evenly', () => {
		expect(euclid(8, 3).join('')).toBe('10010010');
		expect(euclid(16, 4).join('')).toBe('1000100010001000');
		expect(euclid(5, 0).join('')).toBe('00000');
		expect(euclid(5, 5).join('')).toBe('11111');
	});

	it('rotate wraps both ways', () => {
		expect(rotate([1, 2, 3, 4], 1)).toEqual([4, 1, 2, 3]);
		expect(rotate([1, 2, 3, 4], -1)).toEqual([2, 3, 4, 1]);
		expect(rotate([1, 2, 3, 4], 9)).toEqual([4, 1, 2, 3]);
	});

	it('density only adds or only removes, monotonically', () => {
		const order = shuffled(8, 42);
		const base = [1, 0, 1, 0, 1, 0, 1, 0];
		expect(applyDensity(base, 0, order)).toEqual(base);
		expect(applyDensity(base, -1, order)).toEqual(Array(8).fill(0));
		expect(applyDensity(base, 1, order)).toEqual(Array(8).fill(1));
		const half = applyDensity(base, 0.5, order);
		expect(half.filter(Boolean)).toHaveLength(6);
		applyDensity(base, 0.25, order).forEach((v, i) => v && expect(half[i]).toBe(1));
	});

	it('shuffled is a deterministic permutation', () => {
		expect(shuffled(16, 7)).toEqual(shuffled(16, 7));
		expect([...shuffled(16, 7)].sort((a, b) => a - b)).toEqual([...Array(16).keys()]);
	});

	it('waves run -1..+1', () => {
		expect(waveAt(0, 0.25)).toBeCloseTo(1);
		expect(waveAt(1, 0)).toBeCloseTo(0);
		expect(waveAt(1, 0.25)).toBeCloseTo(1);
		expect(waveAt(1, 0.75)).toBeCloseTo(-1);
		expect(waveAt(2, 0)).toBe(-1);
		expect(waveAt(3, 0.1)).toBe(1);
		expect(waveAt(3, 0.6)).toBe(-1);
	});

	it('spread scales around the average', () => {
		expect(spread([0, 10], 0)).toEqual([5, 5]);
		expect(spread([0, 10], 2)).toEqual([-5, 15]);
	});

	it('quantize: levels and scales (C = multiple of 12)', () => {
		expect(quantizeLevels(70, 2)).toBe(127);
		expect(quantizeLevels(60, 2)).toBe(0);
		expect(quantizeNote(61, SCALES[0].notes)).toBe(60); // C# → C (tie goes down)
		expect(quantizeNote(66, SCALES[0].notes)).toBe(65); // F# → F
		expect(quantizeNote(63, SCALES[1].notes)).toBe(63); // Eb is in C minor
		expect(quantizeNote(70, SCALES[6].notes)).toBe(72);
	});

	it('knob zones: 0 = off, then n equal zones', () => {
		expect(knobZone(0, 4)).toBeNull();
		expect(knobZone(1, 4)).toBe(0);
		expect(knobZone(127, 4)).toBe(3);
	});

	it('splitLength divides evenly, at least 1 and at most 16 per module', () => {
		expect(splitLength(19, 2)).toEqual([10, 9]);
		expect(splitLength(1, 3)).toEqual([1, 1, 1]);
		expect(splitLength(99, 2)).toEqual([16, 16]);
	});
});

describe('chains', () => {
	it('follows Link → Rst in play order, whatever the module order', () => {
		const [a, b, c, d] = [mod(1, SEQ_EVENT), mod(2, SEQ_NOTE), mod(3, SEQ_LEV), mod(4, SEQ_CTR)];
		const chains = findSeqChains([b, c, a, d], [linkCable(1, 2), linkCable(2, 3)]);
		expect(chains.map((ch) => ch.map((m) => m.id))).toEqual([[1, 2, 3], [4]]);
	});

	it('ignores Link → Loop (closing the ring) and SeqCtr out 0 (its value output)', () => {
		const a = mod(1, SEQ_EVENT);
		const b = mod(2, SEQ_EVENT);
		const ctrA = mod(3, SEQ_CTR);
		const ctrB = mod(4, SEQ_CTR);
		const loop = { ...linkCable(2, 1), dcon: 2 };
		const chains = findSeqChains([a, b, ctrA, ctrB], [linkCable(1, 2), loop, linkCable(3, 4)]);
		expect(chains.map((ch) => ch.map((m) => m.id))).toEqual([[1, 2], [3], [4]]);
	});

	it('a closed Link → Rst ring still yields every module once', () => {
		const chains = findSeqChains([mod(1, SEQ_EVENT), mod(2, SEQ_EVENT)], [linkCable(1, 2), linkCable(2, 1)]);
		expect(
			chains
				.flat()
				.map((m) => m.id)
				.sort(),
		).toEqual([1, 2]);
	});
});

describe('computeSeqChanges', () => {
	const ROW1 = 1;

	it('neutral knobs give the snapshot back', () => {
		const a = mod(1, SEQ_NOTE, [60, 62, 64], [1, 0, 1], 12);
		const changes = computeSeqChanges([[a]], neutralKnobs(), ROW1, 1);
		changes.forEach((c) => expect(c.value).toBe(a.params[c.paramIdx]));
		expect(changes).toHaveLength(33); // 32 steps + Length
	});

	it('Length: centre keeps, left shortens to 1 step per module, right lengthens to 16 per module', () => {
		const chain = [mod(1, SEQ_EVENT, [], [], 8), mod(2, SEQ_EVENT, [], [], 4)];
		expect(chainLengths(chain, 0)).toEqual([8, 4]);
		expect(chainLengths(chain, -1)).toEqual([1, 1]);
		expect(chainLengths(chain, 1)).toEqual([16, 16]);
		expect(chainLengths(chain, 0.5)).toEqual([11, 11]); // 12 + 10
		expect(chainLengths([mod(3, SEQ_CTR)], -1)).toEqual([16]);
		const longer = computeSeqChanges([chain], knobs({ length: 127 }), ROW1, 1);
		expect(longer.find((c) => c.moduleId === 2 && c.paramIdx === 33)!.value).toBe(15);
		expect(seqKnobDisplay('length', seqSettings(knobs({ length: 127 }), 32), [chain])).toBe('32');
		expect(seqKnobDisplay('length', seqSettings(neutralKnobs(), 32), [chain])).toBe('keep');
	});

	it('Pulses make one Euclidean pattern across a linked chain', () => {
		const a = mod(1, SEQ_EVENT);
		const b = mod(2, SEQ_EVENT);
		// longest = 32: Pulses knob 1 + 126 × 5/32 ≈ 5 hits
		const changes = computeSeqChanges([[a, b]], knobs({ pulses: 1 + Math.round((126 * 5) / 32) }), ROW1, 1);
		const row = [...pick(changes, 1, 0, 16), ...pick(changes, 2, 0, 16)];
		expect(row.join('')).toBe(euclid(32, 5).join(''));
		expect(pick(changes, 2, 16, 16)).toEqual(Array(16).fill(0)); // Row 1 only
	});

	it('Length shortens a 32-step chain to 12 + 12; steps beyond the length are left alone', () => {
		const a = mod(1, SEQ_EVENT, [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
		const b = mod(2, SEQ_EVENT);
		// k = (47 - 64) / 64: 32 - round(0.266 × 30) = 24
		const changes = computeSeqChanges([[a, b]], knobs({ length: 47, pulses: 1 + Math.round((126 * 3) / 32) }), ROW1, 1);
		expect(changes.find((c) => c.moduleId === 1 && c.paramIdx === 33)!.value).toBe(11);
		expect(changes.find((c) => c.moduleId === 2 && c.paramIdx === 33)!.value).toBe(11);
		expect([...pick(changes, 1, 0, 12), ...pick(changes, 2, 0, 12)].join('')).toBe(euclid(24, 3).join(''));
		expect(pick(changes, 1, 12, 4)).toEqual([1, 1, 1, 1]);
	});

	it('SeqEvent rows follow the checkboxes; other modules always use their event row', () => {
		const ev = mod(1, SEQ_EVENT, [1], [1]);
		const note = mod(2, SEQ_NOTE, [60], [1]);
		const k = knobs({ rotate: 64 + 4 }); // +1 step (64 + 63/16 ≈ 4 for longest 16)
		const row2 = computeSeqChanges([[ev], [note]], k, 2, 1);
		expect(pick(row2, 1, 0, 2)).toEqual([1, 0]);
		expect(pick(row2, 1, 16, 2)).toEqual([0, 1]);
		expect(pick(row2, 2, 16, 2)).toEqual([0, 1]);
		const both = computeSeqChanges([[ev]], k, 3, 1);
		expect([...pick(both, 1, 0, 2), ...pick(both, 1, 16, 2)]).toEqual([0, 1, 0, 1]);
		const none = computeSeqChanges([[ev], [note]], k, 0, 1);
		expect([...pick(none, 1, 0, 2), ...pick(none, 1, 16, 2)]).toEqual([1, 0, 1, 0]);
		expect(pick(none, 2, 16, 2)).toEqual([0, 1]);
	});

	it('Rotate moves events and values alike; Spread and Quantize on notes', () => {
		const n = mod(1, SEQ_NOTE, [60, 61, 62, 63], [1, 0, 0, 0], 4);
		const rotated = computeSeqChanges([[n]], knobs({ rotate: 64 + 4 }), ROW1, 1);
		expect(pick(rotated, 1, 0, 4)).toEqual([63, 60, 61, 62]);
		expect(pick(rotated, 1, 16, 4)).toEqual([0, 1, 0, 0]);
		const flat = computeSeqChanges([[n]], knobs({ spread: 0 }), ROW1, 1);
		expect(pick(flat, 1, 0, 4)).toEqual([62, 62, 62, 62]); // 61.5 rounds up
		const major = computeSeqChanges([[n]], knobs({ quantize: 1 }), ROW1, 1);
		expect(pick(major, 1, 0, 4)).toEqual([60, 60, 62, 62]);
	});

	it('Wave fills values over the full range and notes ±12 around their average', () => {
		const lev = mod(1, SEQ_LEV, [], [], 4);
		const saw = computeSeqChanges([[lev]], knobs({ wave: zone(8, 16) }), ROW1, 1); // zone 8 = Saw×1
		expect(pick(saw, 1, 0, 4)).toEqual([0, 32, 64, 95]);
		const note = mod(2, SEQ_NOTE, [60, 60, 60, 60], [], 4);
		const sqr = computeSeqChanges([[note]], knobs({ wave: zone(12, 16) }), ROW1, 1); // Sqr×1
		expect(pick(sqr, 2, 0, 4)).toEqual([72, 72, 48, 48]);
	});
});
