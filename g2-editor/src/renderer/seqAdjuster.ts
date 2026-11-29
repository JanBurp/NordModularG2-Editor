// Sequencer Adjuster: knobs that reshape the steps of the Seq modules, always computed from a snapshot
// (like the Patch Adjuster), so moves never compound and every knob in its neutral position leaves the snapshot alone.
// Linked sequencers (Link output → next module's Rst input) are treated as one long sequence.

import type { Cable } from '../types';
import type { ParamChange } from '../store/slotHelpers';
import { findDrivingOutputCable } from '../parser/cableGraph';

export const SEQ_NOTE = 121;
export const SEQ_EVENT = 144;
const SEQ_VAL = 145;
const SEQ_LEV = 146;
const SEQ_CTR = 154; // no Link output and no Length: not chainable, always 16 steps

export const SEQ_TYPES = new Set([SEQ_NOTE, SEQ_EVENT, SEQ_VAL, SEQ_LEV, SEQ_CTR]);
const CHAINABLE = new Set([SEQ_NOTE, SEQ_EVENT, SEQ_VAL, SEQ_LEV]);

const STEPS = 16;
const ROW2 = 16; // params 16–31: second row (events on every Seq module)
export const LENGTH_PARAM = 33; // SeqLen 0..15 = 1..16 steps
const LINK_OUT = 0;
const RST_IN = 1;
const VALUE_MAX = 127; // LevBipUni and FreqCoarse

export type SeqKnob = 'length' | 'pulses' | 'density' | 'rotate' | 'wave' | 'spread' | 'quantize';

// centred: KnobReset (64 = neutral), else neutral fully left (0)
export const SEQ_KNOBS: { knob: SeqKnob; label: string; centred: boolean }[] = [
	{ knob: 'length', label: 'Length', centred: true },
	{ knob: 'pulses', label: 'Pulses', centred: false },
	{ knob: 'density', label: 'Density', centred: true },
	{ knob: 'rotate', label: 'Rotate', centred: true }, // events and values alike
	{ knob: 'wave', label: 'Wave', centred: false },
	{ knob: 'spread', label: 'Spread', centred: true },
	{ knob: 'quantize', label: 'Quantize', centred: false },
];

export type SeqKnobs = Record<SeqKnob, number>;
export const neutralKnobs = (): SeqKnobs => Object.fromEntries(SEQ_KNOBS.map((k) => [k.knob, k.centred ? 64 : 0])) as SeqKnobs;

// Event rows of SeqEvent the event knobs act on (bit mask). The other Seq modules have one event row (params 16–31).
export const SEQ_ROW1 = 1;
export const SEQ_ROW2 = 2;

export interface SeqModule {
	area: 'voice' | 'fx';
	id: number;
	type: number;
	params: number[];
}

// ── step operations ─────────────────────────────────────────────────────────────

// Euclidean rhythm: k hits spread as evenly as possible over n steps, first step on. E(3,8) = x..x..x.
export function euclid(n: number, k: number): number[] {
	return Array.from({ length: n }, (_, i) => ((i * k) % n < k ? 1 : 0));
}

// Every element moves r places to the right (wrapping); negative r moves left.
export function rotate<T>(seq: T[], r: number): T[] {
	const n = seq.length;
	return seq.map((_, i) => seq[(((i - r) % n) + n) % n]);
}

// d < 0 turns that fraction of the hits off, d > 0 that fraction of the rests on, both in `order` (a
// fixed shuffle), so dragging further only ever adds to what has already changed.
export function applyDensity(seq: number[], d: number, order: number[]): number[] {
	const out = [...seq];
	const from = d < 0 ? 1 : 0;
	const candidates = order.filter((i) => i < seq.length && seq[i] === from);
	candidates.slice(0, Math.round(Math.abs(d) * candidates.length)).forEach((i) => (out[i] = 1 - from));
	return out;
}

export const WAVES = ['Sin', 'Tri', 'Saw', 'Sqr'] as const;
const WAVE_CYCLES = 4;

// One of WAVES at phase p (in cycles), -1..+1.
export function waveAt(shape: number, p: number): number {
	const f = p - Math.floor(p);
	if (shape === 0) return Math.sin(2 * Math.PI * f);
	if (shape === 1) return 1 - 4 * Math.abs(((f + 0.25) % 1) - 0.5);
	if (shape === 2) return 2 * f - 1;
	return f < 0.5 ? 1 : -1;
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / (xs.length || 1);

// Moves every value away from (factor > 1) or toward (factor < 1) the average.
export function spread(seq: number[], factor: number): number[] {
	const m = mean(seq);
	return seq.map((v) => m + (v - m) * factor);
}

export const VALUE_LEVELS = [12, 8, 6, 5, 4, 3, 2];
// Semitones above C; FreqCoarse is a MIDI note number (0 = C-1, 64 = E4), so C is a multiple of 12.
export const SCALES: { name: string; notes: number[] }[] = [
	{ name: 'Major', notes: [0, 2, 4, 5, 7, 9, 11] },
	{ name: 'Minor', notes: [0, 2, 3, 5, 7, 8, 10] },
	{ name: 'Dorian', notes: [0, 2, 3, 5, 7, 9, 10] },
	{ name: 'Pent. maj', notes: [0, 2, 4, 7, 9] },
	{ name: 'Pent. min', notes: [0, 3, 5, 7, 10] },
	{ name: 'Whole', notes: [0, 2, 4, 6, 8, 10] },
	{ name: 'Octave', notes: [0] },
];

// Value v on `levels` evenly spaced levels over 0..max.
export function quantizeLevels(v: number, levels: number, max = VALUE_MAX): number {
	const step = max / (levels - 1);
	return Math.round(Math.round(v / step) * step);
}

// Nearest note of the scale (ties go down).
export function quantizeNote(v: number, scale: number[]): number {
	const n = Math.round(v);
	for (let d = 0; d < 12; d++) {
		for (const c of [n - d, n + d]) if (c >= 0 && c <= VALUE_MAX && scale.includes(((c % 12) + 12) % 12)) return c;
	}
	return n;
}

// Deterministic shuffle of 0..n-1 (mulberry32), so a Density drag is stable until the next snapshot.
export function shuffled(n: number, seed: number): number[] {
	let s = seed >>> 0;
	const rnd = () => {
		s = (s + 0x6d2b79f5) >>> 0;
		let t = s;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
	const out = Array.from({ length: n }, (_, i) => i);
	for (let i = n - 1; i > 0; i--) {
		const j = Math.floor(rnd() * (i + 1));
		[out[i], out[j]] = [out[j], out[i]];
	}
	return out;
}

// ── knob → setting ──────────────────────────────────────────────────────────────

// Off-at-left knobs: 0 = off, 1..127 → index 0..n-1.
export const knobZone = (v: number, n: number): number | null => (v === 0 ? null : Math.min(n - 1, Math.floor(((v - 1) * n) / 127)));
// Centred knobs: 64 = 0, fully left = -1, fully right = +1.
const knobOffset = (v: number) => (v - 64) / (v < 64 ? 64 : 63);

export interface SeqSettings {
	length: number; // -1..+1: shorter / longer than the snapshot (see chainLengths)
	pulses: number | null;
	rotate: number;
	density: number; // -1..+1
	wave: { shape: number; cycles: number } | null;
	spread: number; // factor 0..3
	quantize: number | null; // index into VALUE_LEVELS / SCALES
}

// `longest` = steps of the longest possible chain (16 × its modules): the range of Pulses and Rotate.
export function seqSettings(k: SeqKnobs, longest: number): SeqSettings {
	const wave = knobZone(k.wave, WAVES.length * WAVE_CYCLES);
	const spreadK = knobOffset(k.spread);
	return {
		length: knobOffset(k.length),
		pulses: k.pulses === 0 ? null : Math.round(((k.pulses - 1) / 126) * longest),
		rotate: Math.round(knobOffset(k.rotate) * longest),
		density: knobOffset(k.density),
		wave: wave === null ? null : { shape: Math.floor(wave / WAVE_CYCLES), cycles: (wave % WAVE_CYCLES) + 1 },
		spread: spreadK < 0 ? 1 + spreadK : 1 + 2 * spreadK,
		quantize: knobZone(k.quantize, VALUE_LEVELS.length),
	};
}

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

// Text under each knob: Length shows the steps of the first chain, Quantize scale names when it has a SeqNote.
export function seqKnobDisplay(knob: SeqKnob, s: SeqSettings, chains: SeqModule[][]): string {
	switch (knob) {
		case 'length':
			return s.length === 0 || !chains.length ? 'keep' : String(chainLengths(chains[0], s.length).reduce((a, b) => a + b, 0));
		case 'pulses':
			return s.pulses === null ? 'keep' : String(s.pulses);
		case 'rotate':
			return signed(s.rotate);
		case 'density':
			return `${signed(Math.round(s.density * 100))}%`;
		case 'spread':
			return `×${s.spread.toFixed(1)}`;
		case 'wave':
			return s.wave === null ? 'off' : `${WAVES[s.wave.shape]}×${s.wave.cycles}`;
		case 'quantize':
			if (s.quantize === null) return 'off';
			return chains.some((c) => c.some((m) => m.type === SEQ_NOTE)) ? SCALES[s.quantize].name : `${VALUE_LEVELS[s.quantize]} lev`;
	}
}

// ── chains ──────────────────────────────────────────────────────────────────────

// The modules of one area in play order: a module whose Rst input is driven by another target's Link output
// follows it. A module linked from several others stays with the first; the rest start their own chain.
export function findSeqChains(modules: SeqModule[], cables: Cable[]): SeqModule[][] {
	const byId = new Map(modules.map((m) => [m.id, m]));
	const next = new Map<number, SeqModule>();
	const linked = new Set<number>();
	for (const m of modules) {
		if (!CHAINABLE.has(m.type)) continue;
		const c = findDrivingOutputCable(cables, m.id, RST_IN);
		const prev = c && c.scon === LINK_OUT ? byId.get(c.smod) : undefined;
		if (!prev || !CHAINABLE.has(prev.type) || prev === m || next.has(prev.id)) continue;
		next.set(prev.id, m);
		linked.add(m.id);
	}
	const chains: SeqModule[][] = [];
	const seen = new Set<number>();
	const walk = (head: SeqModule) => {
		const chain: SeqModule[] = [];
		for (let m: SeqModule | undefined = head; m && !seen.has(m.id); m = next.get(m.id)) {
			seen.add(m.id);
			chain.push(m);
		}
		chains.push(chain);
	};
	modules.filter((m) => !linked.has(m.id)).forEach(walk);
	modules.filter((m) => !seen.has(m.id)).forEach(walk); // closed rings (no head)
	return chains;
}

const moduleLength = (m: SeqModule) => (m.type === SEQ_CTR ? STEPS : m.params[LENGTH_PARAM] + 1);

// Total `total` over n modules as evenly as possible, at least 1 each (19 over 2 → 10 + 9).
export function splitLength(total: number, n: number): number[] {
	const t = Math.min(STEPS * n, Math.max(n, total));
	return Array.from({ length: n }, (_, i) => Math.floor(t / n) + (i < t % n ? 1 : 0));
}

// Step count of each module of a chain for the Length offset k: 0 = the snapshot's; otherwise the chain's total
// moves toward n (k = -1) or 16·n (k = +1) and is divided evenly. SeqCtr always has 16 steps.
export function chainLengths(chain: SeqModule[], k: number): number[] {
	const lengths = chain.map(moduleLength);
	if (k === 0 || chain[0].type === SEQ_CTR) return lengths;
	const n = chain.length;
	const base = lengths.reduce((a, b) => a + b, 0);
	return splitLength(k < 0 ? base - Math.round(-k * (base - n)) : base + Math.round(k * (STEPS * n - base)), n);
}

// ── the whole computation ───────────────────────────────────────────────────────

type Pos = { m: SeqModule; idx: number };

export function computeSeqChanges(chains: SeqModule[][], knobs: SeqKnobs, rows: number, seed: number): ParamChange[] {
	const longest = Math.max(STEPS, ...chains.map((c) => c.length * STEPS));
	const s = seqSettings(knobs, longest);
	const values = new Map<SeqModule, number[]>(chains.flat().map((m) => [m, [...m.params]]));
	const set = (p: Pos, v: number) => (values.get(p.m)![p.idx] = v);

	chains.forEach((chain, ci) => {
		const lengths = chainLengths(chain, s.length);
		chain.forEach((m, i) => m.type !== SEQ_CTR && (values.get(m)![LENGTH_PARAM] = lengths[i] - 1));

		// The active steps of the chain that have a param at `offset(m)` (undefined = module has no such row).
		const lane = (offset: (m: SeqModule) => number | undefined): Pos[] =>
			chain.flatMap((m, i) => {
				const o = offset(m);
				return o === undefined ? [] : Array.from({ length: lengths[i] }, (_, step) => ({ m, idx: o + step }));
			});

		// Events: baseline → Euclid → Density → Rotate
		const eventRows = (m: SeqModule): number[] =>
			m.type !== SEQ_EVENT ? [ROW2] : [rows & SEQ_ROW1 ? 0 : -1, rows & SEQ_ROW2 ? ROW2 : -1].filter((o) => o >= 0);
		[0, 1].forEach((li) => {
			const pos = lane((m) => eventRows(m)[li]);
			if (!pos.length) return;
			let seq = s.pulses === null ? pos.map((p) => p.m.params[p.idx]) : euclid(pos.length, Math.min(s.pulses, pos.length));
			if (s.density) seq = applyDensity(seq, s.density, shuffled(pos.length, seed + ci * 2 + li));
			seq = rotate(seq, s.rotate);
			pos.forEach((p, i) => set(p, seq[i]));
		});

		// Values/notes: baseline → Wave → Rotate → Spread → Quantize
		const pos = lane((m) => (m.type === SEQ_EVENT ? undefined : 0));
		if (!pos.length) return;
		let seq = pos.map((p) => p.m.params[p.idx]);
		if (s.wave) {
			const { shape, cycles } = s.wave;
			const m = mean(seq);
			seq = pos.map((p, i) => {
				const w = waveAt(shape, (i / pos.length) * cycles);
				return p.m.type === SEQ_NOTE ? m + 12 * w : (VALUE_MAX / 2) * (1 + w);
			});
		}
		seq = spread(rotate(seq, s.rotate), s.spread);
		pos.forEach((p, i) => {
			let v = Math.min(VALUE_MAX, Math.max(0, Math.round(seq[i])));
			if (s.quantize !== null) v = p.m.type === SEQ_NOTE ? quantizeNote(v, SCALES[s.quantize].notes) : quantizeLevels(v, VALUE_LEVELS[s.quantize]);
			set(p, v);
		});
	});

	// Every step and Length param of every target, so the param set (the undo coalesce key) stays the same.
	return chains.flat().flatMap((m) => {
		const v = values.get(m)!;
		const idxs = [...Array(2 * STEPS).keys(), ...(m.type === SEQ_CTR ? [] : [LENGTH_PARAM])];
		return idxs.map((paramIdx) => ({ area: m.area, moduleId: m.id, paramIdx, value: v[paramIdx] }));
	});
}
