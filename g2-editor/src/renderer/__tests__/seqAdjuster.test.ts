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
	spread,
	waveMorph,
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

	it('wave morph: Sin → Tri → Saw → InvSaw → Sqr → one-step pulse, -1..+1', () => {
		const at = (t: number, n = 8) => Array.from({ length: n }, (_, i) => +waveMorph(t, i / n, n).toFixed(3) + 0);
		expect(at(0, 4)).toEqual([-1, 0, 1, 0]); // Sin (-cos)
		expect(at(1, 4)).toEqual([-1, 0, 1, 0]); // Tri, same phase
		expect(at(1.5, 4)).toEqual([0, 0.25, 0.5, -0.25]); // halfway Tri → Saw: the left values rise, the centre drops
		expect(at(2, 4)).toEqual([1, 0.5, 0, -0.5]); // Saw (falling)
		expect(at(2.5, 4)).toEqual(at(1, 4)); // halfway Saw → InvSaw: peak in the middle, not flat
		expect(at(3, 4)).toEqual([-1, -0.5, 0, 0.5]); // InvSaw (rising)
		expect(at(4)).toEqual([-1, -1, -1, -1, 1, 1, 1, 1]); // Sqr, low first like InvSaw
		expect(at(3.5, 4)).toEqual([-1, -0.75, 0.5, 0.75]); // halfway InvSaw → Sqr: still rising
		expect(at(5)).toEqual([-1, -1, -1, -1, -1, -1, -1, 1]); // the last step
		expect(at(4.5)).toEqual([-1, -1, -1, -1, -1, 1, 1, 1]); // narrowing
		expect(at(5, 5)).toEqual([-1, -1, -1, -1, 1]);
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
});

describe('chains', () => {
	it('follows Link → Rst in play order, whatever the module order', () => {
		const [a, b, c, d] = [mod(1, SEQ_EVENT), mod(2, SEQ_NOTE), mod(3, SEQ_LEV), mod(4, SEQ_CTR)];
		const chains = findSeqChains([b, c, a, d], [linkCable(1, 2), linkCable(2, 3)]);
		expect(chains.map((ch) => ch.map((m) => m.id))).toEqual([[1, 2, 3], [4]]);
	});

	it('Link → Loop closing the ring keeps the first module first; SeqCtr out 0 (its value output) is no link', () => {
		const a = mod(1, SEQ_EVENT);
		const b = mod(2, SEQ_EVENT);
		const ctrA = mod(3, SEQ_CTR);
		const ctrB = mod(4, SEQ_CTR);
		const loop = { ...linkCable(2, 1), dcon: 2 };
		const chains = findSeqChains([a, b, ctrA, ctrB], [linkCable(1, 2), loop, linkCable(3, 4)]);
		expect(chains.map((ch) => ch.map((m) => m.id))).toEqual([[3], [4], [1, 2]]); // rings after the chains with a head
	});

	it('Link → Loop chains too: a ring starts at the module reached through its Loop input', () => {
		const loopCable = (from: number, to: number) => ({ ...linkCable(from, to), dcon: 2 });
		const [a, b, c] = [mod(1, SEQ_LEV), mod(2, SEQ_LEV), mod(3, SEQ_LEV)];
		const ring = findSeqChains([c, b, a], [linkCable(1, 2), linkCable(2, 3), loopCable(3, 1)]);
		expect(ring.map((ch) => ch.map((m) => m.id))).toEqual([[1, 2, 3]]);
		// two modules, each Link → the other's Loop (Rst driven by a clock divider)
		const pair = findSeqChains([mod(4, SEQ_LEV), mod(5, SEQ_LEV)], [loopCable(4, 5), loopCable(5, 4)]);
		expect(pair.map((ch) => ch.map((m) => m.id))).toEqual([[4, 5]]);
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
	const ROW2 = 2;
	const BOTH = 3;
	// knob value nearest the Wave morph anchor t (0..5)
	const waveKnob = (t: number) => 1 + Math.ceil((126 * t) / 5); // first knob value of anchor t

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
		expect(chainLengths(chain, 0.5)).toEqual([16, 6]); // 12 + 10: the first module fills up first
		expect(chainLengths(chain, -0.5)).toEqual([6, 1]); // 12 - 5: the last module down to 1, then the first
		expect(chainLengths([mod(3, SEQ_CTR)], -1)).toEqual([16]);
		const longer = computeSeqChanges([chain], knobs({ length: 127 }), ROW1, 1);
		expect(longer.find((c) => c.moduleId === 2 && c.paramIdx === 33)!.value).toBe(15);
		expect(seqKnobDisplay('length', seqSettings(knobs({ length: 127 }), 32), [chain])).toBe('32');
		expect(seqKnobDisplay('length', seqSettings(neutralKnobs(), 32), [chain])).toBe('keep');
		const off = computeSeqChanges([chain], knobs({ length: 0 }), 0, 1); // no row on: lengths kept
		expect(off.filter((c) => c.paramIdx === 33).map((c) => c.value)).toEqual([7, 3]);
		expect(seqKnobDisplay('length', seqSettings(knobs({ length: 0 }), 32, 0), [chain])).toBe('keep');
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

	it('Length shortening refits the Euclid pattern and the wave to the playing steps', () => {
		const a = mod(1, SEQ_EVENT);
		const b = mod(2, SEQ_EVENT);
		const pulses = 1 + Math.round((126 * 3) / 32);
		// k = (47 - 64) / 64: 32 - round(0.266 × 30) = 24 = 16 + 8
		const cut = computeSeqChanges([[a, b]], knobs({ length: 47, pulses }), ROW1, 1);
		expect(cut.find((c) => c.moduleId === 1 && c.paramIdx === 33)!.value).toBe(15);
		expect(cut.find((c) => c.moduleId === 2 && c.paramIdx === 33)!.value).toBe(7);
		expect([...pick(cut, 1, 0, 16), ...pick(cut, 2, 0, 8)].join('')).toBe(euclid(24, 3).join(''));
		expect(pick(cut, 2, 8, 8)).toEqual(Array(8).fill(0)); // steps beyond the length are left alone

		// Length 30: 16 - round(0.531 × 15) = 8 steps; the Saw fits those 8, the silent ones are left alone
		const saw = mod(3, SEQ_LEV, Array(16).fill(50));
		const sawCut = computeSeqChanges([[saw]], knobs({ wave: waveKnob(2), length: 30 }), ROW1, 1);
		expect(sawCut.find((c) => c.paramIdx === 33)!.value).toBe(7);
		expect(pick(sawCut, 3, 0, 16)).toEqual([127, 111, 95, 79, 64, 48, 32, 16, ...Array(8).fill(50)]);
	});

	it('the row checkboxes choose the rows of every Seq module: 1 = values (events on SeqEvent), 2 = events', () => {
		const ev = mod(1, SEQ_EVENT, [1], [1]);
		const note = mod(2, SEQ_NOTE, [60], [1]);
		const k = knobs({ rotate: 64 + 4 }); // +1 step (64 + 63/16 ≈ 4 for longest 16)
		const row1 = computeSeqChanges([[ev], [note]], k, ROW1, 1);
		expect([...pick(row1, 1, 0, 2), ...pick(row1, 1, 16, 2)]).toEqual([0, 1, 1, 0]);
		expect([...pick(row1, 2, 0, 2), ...pick(row1, 2, 16, 2)]).toEqual([0, 60, 1, 0]);
		const row2 = computeSeqChanges([[ev], [note]], k, ROW2, 1);
		expect([...pick(row2, 1, 0, 2), ...pick(row2, 1, 16, 2)]).toEqual([1, 0, 0, 1]);
		expect([...pick(row2, 2, 0, 2), ...pick(row2, 2, 16, 2)]).toEqual([60, 0, 0, 1]);
		const both = computeSeqChanges([[ev], [note]], k, BOTH, 1);
		expect([...pick(both, 1, 0, 2), ...pick(both, 1, 16, 2)]).toEqual([0, 1, 0, 1]);
		expect([...pick(both, 2, 0, 2), ...pick(both, 2, 16, 2)]).toEqual([0, 60, 0, 1]);
		const none = computeSeqChanges([[ev], [note]], knobs({ rotate: 68, wave: 127, pulses: 127 }), 0, 1);
		none.forEach((c) => expect(c.value).toBe((c.moduleId === 1 ? ev : note).params[c.paramIdx]));
	});

	it('Rotate moves events and values alike; Spread and Quantize on notes', () => {
		const n = mod(1, SEQ_NOTE, [60, 61, 62, 63], [1, 0, 0, 0], 4);
		const rotated = computeSeqChanges([[n]], knobs({ rotate: 64 + 4 }), BOTH, 1);
		expect(pick(rotated, 1, 0, 4)).toEqual([63, 60, 61, 62]);
		expect(pick(rotated, 1, 16, 4)).toEqual([0, 1, 0, 0]);
		const flat = computeSeqChanges([[n]], knobs({ spread: 0 }), ROW1, 1);
		expect(pick(flat, 1, 0, 4)).toEqual([62, 62, 62, 62]); // 61.5 rounds up
		const major = computeSeqChanges([[n]], knobs({ quantize: 1 }), ROW1, 1);
		expect(pick(major, 1, 0, 4)).toEqual([60, 60, 62, 62]);
	});

	it('Wave fills values over the full range and notes ±12 around their average', () => {
		const lev = mod(1, SEQ_LEV, [], [], 4);
		const saw = computeSeqChanges([[lev]], knobs({ wave: waveKnob(2) }), ROW1, 1);
		expect(pick(saw, 1, 0, 4)).toEqual([127, 95, 64, 32]);
		const note = mod(2, SEQ_NOTE, [60, 60, 60, 60], [], 4);
		const sqr = computeSeqChanges([[note]], knobs({ wave: waveKnob(4) }), ROW1, 1);
		expect(pick(sqr, 2, 0, 4)).toEqual([48, 48, 72, 72]);
	});

	it('Euclid and Wave run over a whole linked chain (32 steps)', () => {
		const chain = [mod(1, SEQ_LEV), mod(2, SEQ_LEV)];
		const inv = computeSeqChanges([chain], knobs({ wave: waveKnob(3), pulses: 1 + Math.round((126 * 4) / 32) }), BOTH, 1);
		const values = [...pick(inv, 1, 0, 16), ...pick(inv, 2, 0, 16)];
		expect(values[0]).toBe(0);
		expect(values[16]).toBe(64); // module 2 continues the ramp
		values.slice(1).forEach((v, i) => expect(v).toBeGreaterThan(values[i]));
		expect([...pick(inv, 1, 16, 16), ...pick(inv, 2, 16, 16)].join('')).toBe(euclid(32, 4).join(''));
	});

	it('Rotate only moves the steps that play: 12 + 1 of a linked chain wrap over 13', () => {
		const a = mod(
			1,
			SEQ_LEV,
			[...Array(16).keys()].map((i) => i + 1),
			[],
			12,
		);
		const b = mod(2, SEQ_LEV, Array(16).fill(50), [1], 1);
		const r = computeSeqChanges([[a, b]], knobs({ rotate: 64 + 2 }), BOTH, 1); // +1 step (63/32 ≈ 2 for longest 32)
		expect(pick(r, 1, 0, 16)).toEqual([50, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 14, 15, 16]);
		expect(pick(r, 2, 0, 16)).toEqual([12, ...Array(15).fill(50)]);
		expect(pick(r, 2, 16, 2)).toEqual([0, 0]); // events: 13 playing, the hit on B's step 1 moves to A's step 1
		expect(pick(r, 1, 16, 1)).toEqual([1]);
	});

	it('Spread only uses the steps that play: their average, the silent ones untouched', () => {
		const a = mod(1, SEQ_LEV, [10, 20, 30, 40, 120, 120, 120, 120], [], 8);
		// Length 27: 8 - round(0.578 × 7) = 4 playing steps
		const flat = computeSeqChanges([[a]], knobs({ spread: 0, length: 27 }), ROW1, 1);
		expect(flat.find((c) => c.paramIdx === 33)!.value).toBe(3);
		expect(pick(flat, 1, 0, 8)).toEqual([25, 25, 25, 25, 120, 120, 120, 120]);
	});

	it('Quantize only the steps that play', () => {
		const a = mod(1, SEQ_LEV, [10, 20, 30, 40, 60, 60, 60, 60], [], 8);
		// Length 27: 4 playing steps; Quantize 1 = 12 levels (step 127/11 ≈ 11.5)
		const q = computeSeqChanges([[a]], knobs({ quantize: 1, length: 27 }), ROW1, 1);
		expect(pick(q, 1, 0, 8)).toEqual([12, 23, 35, 35, 60, 60, 60, 60]); // quantized, the silent 60s would become 58
	});

	it('Wave knob: 0 = off, every anchor reachable, the rest shown as a morph', () => {
		const show = (wave: number) => seqKnobDisplay('wave', seqSettings(knobs({ wave }), 16), []);
		expect(show(0)).toBe('off');
		expect([0, 1, 2, 3, 4, 5].map((t) => show(waveKnob(t)))).toEqual(['Sin', 'Tri', 'Saw', 'InvSaw', 'Sqr', 'Pulse']);
		[0, 1, 2, 3, 4, 5].forEach((i) => expect(show(waveKnob(1) + i)).toBe('Tri')); // holds for 6 knob values
		expect(show(waveKnob(1) + 6)).toBe('Tri›Saw');
	});
});
