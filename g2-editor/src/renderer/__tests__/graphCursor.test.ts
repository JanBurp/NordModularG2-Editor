import { describe, expect, it } from 'vitest';
import { getModule } from '@/renderer/nmg2mods';
import { envTimeSeconds, lfoPeriodSeconds, officialParamText } from '@/renderer/paramText';
import { getGraph, type EnvCursorInfo, type LfoCursorInfo } from '@/components/canvas/graphFunctions';
import { envCursorX, LfoCursorTracker } from '@/components/canvas/graphCursor';
import { recordLedEdges, type LedEdge } from '@/store/led';
import type { VisualElement } from '@/types';

// Hardware-measured 2026-12-03 (Red Engine, patch "LFO-ENV-timers"): see memory project_lfo_env_led_semantics.

const LFOB = 190;
const LFOSHPA = 25;

function cursorOf(type: number, values: Record<number, number>): LfoCursorInfo | EnvCursorInfo {
	const def = getModule(type)!;
	const ve = def.ve!.find((v: VisualElement) => v.type === 'graph' || v.type === 'graphenv') as VisualElement;
	const lv = def.params!.map((p: { def?: number }) => p.def ?? 0);
	for (const [i, v] of Object.entries(values)) lv[Number(i)] = v;
	const r = getGraph(ve, lv, [], type);
	if (r?.kind !== 'path' || !r.cursor) throw new Error('no cursor');
	return r.cursor;
}

const edge = (rise: number, fall = 0, prevRise = 0): LedEdge => ({ rise, fall, prevRise });

describe('lfoPeriodSeconds', () => {
	it('matches the official LFOFreq texts for Sub/Lo/Hi (to their shown precision)', () => {
		const off: string[] = [];
		for (const range of [0, 1, 2]) {
			for (let v = 0; v < 128; v++) {
				const text = officialParamText(LFOB, 0, [v, 0, range])!;
				const n = parseFloat(text);
				const halfDigit = 0.5 * 10 ** -(text.match(/\.(\d+)/)?.[1].length ?? 0);
				const p = lfoPeriodSeconds(v, range, 120);
				if (Math.abs((text.endsWith('Hz') ? 1 / p : p) - n) > halfDigit * 1.001) off.push(`${range}/${v}: ${text} vs ${p}`);
			}
		}
		expect(off).toEqual([]);
	});

	it('BPM range = one beat, Clk range = the sync note value at the master tempo (hardware-measured)', () => {
		expect(lfoPeriodSeconds(64, 1, 120)).toBeCloseTo(1.556, 2); // measured 1.556 s
		expect(lfoPeriodSeconds(64, 3, 0)).toBeCloseTo(0.5, 6); // 120 BPM
		expect(lfoPeriodSeconds(64, 4, 120)).toBeCloseTo(0.75, 6); // 1/4D, measured 0.746 s
		expect(lfoPeriodSeconds(0, 4, 120)).toBeCloseTo(128, 6); // 64/1
		expect(lfoPeriodSeconds(127, 4, 120)).toBeCloseTo(1 / 48, 6); // 1/64T
	});
});

describe('envTimeSeconds', () => {
	it('follows the official EnvTime table', () => {
		expect(envTimeSeconds(0)).toBeCloseTo(0.0005, 6);
		expect(envTimeSeconds(54)).toBeCloseTo(0.456, 6);
		expect(envTimeSeconds(64)).toBeCloseTo(1.02, 6);
		expect(envTimeSeconds(127)).toBe(45);
		for (let v = 1; v < 128; v++) expect(envTimeSeconds(v)).toBeGreaterThan(envTimeSeconds(v - 1));
	});
});

describe('LFO cursor rise point', () => {
	it('LfoB rises at the graph start, shifted by Phase', () => {
		for (const wave of [0, 1, 2, 3]) expect((cursorOf(LFOB, { 4: wave }) as LfoCursorInfo).riseX).toBeCloseTo(0, 6);
		expect((cursorOf(LFOB, { 6: 64 }) as LfoCursorInfo).riseX).toBeCloseTo(26, 6); // 180°: half a cycle later (measured)
	});

	it('LfoShpA Sine starts at its minimum (rises at 90°, measured), Sqr rises at 0 with any width', () => {
		expect((cursorOf(LFOSHPA, { 11: 0, 5: 64 }) as LfoCursorInfo).riseX).toBeCloseTo(13, 1);
		expect((cursorOf(LFOSHPA, { 11: 5, 5: 20 }) as LfoCursorInfo).riseX).toBeCloseTo(0, 6);
	});

	it('falls where the wave crosses back down: half a cycle later, or at the Sqr width (measured duty)', () => {
		expect((cursorOf(LFOB, {}) as LfoCursorInfo).fallX).toBeCloseTo(26, 6);
		expect((cursorOf(LFOSHPA, { 11: 0, 5: 64 }) as LfoCursorInfo).fallX).toBeCloseTo(39, 1);
		expect((cursorOf(LFOSHPA, { 11: 5, 5: 20 }) as LfoCursorInfo).fallX / 52).toBeCloseTo(0.16, 2);
	});
});

describe('LfoCursorTracker', () => {
	const lfo: LfoCursorInfo = { kind: 'lfo', riseX: 13, fallX: 39, rate: 64, range: 1, active: 1 };
	const P = lfoPeriodSeconds(64, 1, 120) * 1000;
	const at = (t: LfoCursorTracker, e: LedEdge, now: number, info = lfo) => t.update(info, e, now, 52, 120);

	it('advances one graph width per period from the rise point, wrapping', () => {
		const t = new LfoCursorTracker();
		expect(at(t, edge(1000), 1000 + P / 4)!.x).toBeCloseTo(26, 6);
		expect(at(t, edge(1000), 1000 + P)!.x).toBeCloseTo(13, 6);
	});

	it('resyncs on the fall to fallX', () => {
		const t = new LfoCursorTracker();
		at(t, edge(1000), 1100);
		expect(at(t, edge(1000, 1200), 1200)!.x).toBeCloseTo(39, 6);
	});

	it('keeps its position and changes only the speed when the Rate changes', () => {
		const t = new LfoCursorTracker();
		const x1 = at(t, edge(1000), 1000 + P / 4)!.x; // 26
		const fast = { ...lfo, rate: 76 }; // one octave up: half the period
		expect(at(t, edge(1000), 1000 + P / 4, fast)!.x).toBeCloseTo(x1, 6);
		expect(at(t, edge(1000), 1000 + P / 4 + P / 8, fast)!.x).toBeCloseTo(x1 + 13, 6);
	});

	it('uses the measured period when it differs > 10 %, but not one measured before a param change', () => {
		const t = new LfoCursorTracker();
		at(t, edge(500), 600);
		expect(at(t, edge(5000, 0, 3000), 5500)!.x).toBeCloseTo(26, 6); // 2 s measured
		const u = new LfoCursorTracker();
		at(u, edge(4000), 4100); // param period seen from 4100 on: the 3000→5000 measurement is older
		expect(at(u, edge(5000, 0, 3000), 5000 + P / 4)!.x).toBeCloseTo(26, 6);
	});

	it('sidebands grow with the cycles since the last LED resync', () => {
		const t = new LfoCursorTracker();
		const b0 = at(t, edge(1000), 1000)!.band;
		const b1 = at(t, edge(1000), 1000 + P)!.band;
		expect(b0).toBeCloseTo((0.039 / (P / 1000)) * 52, 6);
		expect(b1).toBeCloseTo(b0 + 0.05 * 52, 6);
	});

	it('fast LFOs free-run at the param rate: no resync, no sidebands', () => {
		const t = new LfoCursorTracker();
		const fast = { ...lfo, range: 2 }; // 10 Hz
		const p = lfoPeriodSeconds(64, 2, 120) * 1000;
		expect(at(t, edge(1000), 1000 + p / 4, fast)).toEqual({ x: expect.closeTo(26, 6), band: 0 });
		expect(at(t, edge(1050, 1020), 1000 + p / 2, fast)!.x).toBeCloseTo(39, 6); // later edges ignored
	});

	it('hidden when inactive, stalled, or never seen', () => {
		expect(at(new LfoCursorTracker(), edge(1000), 1100, { ...lfo, active: 0 })).toBeNull();
		expect(at(new LfoCursorTracker(), edge(1000), 1000 + P * 3)).toBeNull();
		expect(at(new LfoCursorTracker(), edge(0), 1000)).toBeNull();
	});
});

describe('envCursorX', () => {
	// EnvADSR: Attack 0 (0.5 ms), Decay 54 (456 ms), Sustain, Release 54 (456 ms).
	const adsr = cursorOf(20, { 1: 0, 2: 54, 3: 100, 4: 54 }) as EnvCursorInfo;

	it('segments in time order with the sustain hold', () => {
		expect(adsr.segs.map((s) => s.seconds)).toEqual([0.0005, 0.456, -1, 0.456]);
		adsr.segs.forEach((s, i) => i && expect(s.x0).toBeCloseTo(adsr.segs[i - 1].x1, 6));
	});

	it('runs to sustain, waits at its end while the gate is on, releases from the fall, then hides', () => {
		const [, decay, sustain, release] = adsr.segs;
		expect(envCursorX(adsr, edge(1000), 1000.5 + 228)).toBeCloseTo((decay.x0 + decay.x1) / 2, 6);
		expect(envCursorX(adsr, edge(1000), 5000)).toBe(sustain.x1);
		expect(envCursorX(adsr, edge(1000, 3000), 3228)).toBeCloseTo((release.x0 + release.x1) / 2, 6);
		expect(envCursorX(adsr, edge(1000, 3000), 3500)).toBeNull();
		expect(envCursorX(adsr, edge(1000, 1100), 1100 + 228)).toBeCloseTo((release.x0 + release.x1) / 2, 6); // released during decay
	});

	it('Operator: DX7 stage times (hardware-measured), sustain hold at L3, RateScale', () => {
		const op = (r1: number, r4: number, rs = 0) =>
			(cursorOf(180, { 7: rs, 8: r1, 9: 99, 10: 99, 11: 99, 12: 99, 13: 99, 14: r4, 15: 0 }) as EnvCursorInfo).segs.map((s) => s.seconds);
		// attack 0→99 measured (minus ~50 ms latency): R1 20/30/40 = 4.6/1.47/0.53 s
		expect(op(20, 30)[0]).toBeCloseTo(4.6, 0);
		expect(op(30, 30)[0]).toBeCloseTo(1.47, 0);
		expect(op(40, 30)[0]).toBeCloseTo(0.53, 1);
		expect(op(30, 30).slice(1, 4)).toEqual([0, 0, -1]);
		// release: the VU read silent at ≈ level 56, so 43 of 99 units: R4 20/30/40 = 13.9/4.0/1.5 s
		const to56 = (r4: number, rs = 0) => op(99, r4, rs)[4] * (43 / 99);
		expect(to56(20) / 13.9).toBeCloseTo(1, 0);
		expect(to56(30) / 4.0).toBeCloseTo(1, 0);
		expect(to56(40) / 1.5).toBeCloseTo(1, 0);
		// RateScale with the Note input unconnected: RS 7 ≈ 8× faster (0.5 s), RS 3 ≈ 2× (2.0 s)
		expect(to56(30, 7)).toBeCloseTo(0.5, 1);
		expect(to56(30, 3) / 2.0).toBeCloseTo(1, 0);
	});

	it('without sustain (EnvD) ignores the gate fall', () => {
		const envd = cursorOf(55, { 0: 54 }) as EnvCursorInfo;
		const decay = envd.segs[1];
		expect(envCursorX(envd, edge(1000, 1040), 1000.5 + 228)).toBeCloseTo((decay.x0 + decay.x1) / 2, 6);
	});
});

describe('recordLedEdges', () => {
	it('records 0→1 rises (keeping the previous one) and 1→0 falls; 3 (unknown) is no edge', () => {
		const edges = new Map<string, LedEdge>();
		const m = (v: number) => new Map([['k', v]]);
		recordLedEdges(edges, m(3), m(1), 10);
		expect(edges.size).toBe(0);
		recordLedEdges(edges, m(1), m(0), 20);
		recordLedEdges(edges, m(0), m(1), 30);
		recordLedEdges(edges, m(1), m(0), 40);
		recordLedEdges(edges, m(0), m(1), 50);
		expect(edges.get('k')).toEqual({ rise: 50, prevRise: 30, fall: 40 });
	});
});
