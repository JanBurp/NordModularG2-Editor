// Live time cursor in LFO/Env graphs (GraphCursor.vue), estimated from the module's LED edges.
// No G2 message carries the real LFO phase / env position; hardware-measured LED semantics:
// LFO LED = wave above its centre line, Env/Operator LED = gate input, LEDs sampled every ~39 ms.
import type { LedEdge } from '@/store/led';
import { lfoPeriodSeconds } from '@/renderer/paramText';
import type { EnvCursorInfo, LfoCursorInfo } from './graphFunctions';

const LED_TICK = 0.039; // s; timing uncertainty of every LED edge
const FAST_PERIOD = 0.3; // s; below this the LED edges alias: free-run at the param rate, no resync
const RATE_UNCERTAINTY = 0.05; // sideband growth per cycle since the last LED resync (5 % of the width)

// x in graph px; band = half-width (px) of the sidebands that show the estimate's uncertainty.
export type CursorPos = { x: number; band: number };

// Env: runs the segments from the gate rise. While the gate is on it waits at the end of the sustain
// segment, and from the gate fall it runs the segments after it. Hidden at the end. The graph's x axis
// is not linear in time, so the elapsed time is mapped per segment.
export function envCursorX(info: EnvCursorInfo, edge: LedEdge, now: number): number | null {
	if (!edge.rise) return null;
	const t = (now - edge.rise) / 1000;
	const hold = info.segs.findIndex((s) => s.seconds < 0);
	let segs = info.segs;
	let elapsed = t;
	if (hold >= 0) {
		const gate = edge.fall > edge.rise ? (edge.fall - edge.rise) / 1000 : Infinity;
		if (t >= gate) {
			segs = info.segs.slice(hold + 1);
			elapsed = t - gate;
		} else {
			segs = info.segs.slice(0, hold);
			const pre = segs.reduce((a, s) => a + s.seconds, 0);
			if (t >= pre) return info.segs[hold].x1;
		}
	}
	for (const s of segs) {
		if (elapsed < s.seconds) return s.x0 + (s.x1 - s.x0) * (elapsed / s.seconds);
		elapsed -= s.seconds;
	}
	return null;
}

// LFO: moves one graph width per period. It resyncs on every LED rise/fall (to riseX/fallX) and keeps
// its position when the period changes (Rate/Range/tempo edits), so only the speed changes. Period = the
// param period, or the measured rise-to-rise time when that differs > 10 % (rate inputs, Kbt); a
// measurement from before the last param change is ignored. Fast LFOs (< FAST_PERIOD) free-run at the
// param rate without resyncing and without sidebands. Hidden when inactive or when the LED hasn't
// changed for 2.5 periods (at least 1 s).
export class LfoCursorTracker {
	private anchorX = 0;
	private anchorT = 0; // ms
	private syncT = 0; // ms, last LED resync (sideband growth)
	private period = 0; // s, currently used
	private paramPeriod = 0;
	private paramSince = 0; // ms, when paramPeriod took effect
	private seen = 0; // ms, newest LED edge already used

	update(info: LfoCursorInfo, edge: LedEdge, now: number, w: number, masterBpm: number): CursorPos | null {
		const last = Math.max(edge.rise, edge.fall);
		if (!info.active || !last || (info.range === 4 && !masterBpm)) return null;
		const paramPeriod = lfoPeriodSeconds(info.rate, info.range, masterBpm);
		if (paramPeriod !== this.paramPeriod) {
			this.paramPeriod = paramPeriod;
			this.paramSince = now;
		}
		const fast = paramPeriod < FAST_PERIOD;
		const measured = edge.prevRise > this.paramSince ? (edge.rise - edge.prevRise) / 1000 : 0;
		const period = !fast && measured >= FAST_PERIOD && Math.abs(measured / paramPeriod - 1) > 0.1 ? measured : paramPeriod;
		if (now - last > Math.max(2.5 * period, 1) * 1000) {
			this.seen = 0;
			return null;
		}
		if (this.period && period !== this.period) this.anchor(this.xAt(now, w), now);
		this.period = period;
		if (last > this.seen && (!fast || !this.seen)) {
			this.anchor(edge.rise >= edge.fall ? info.riseX : info.fallX, last);
			this.syncT = last;
		}
		this.seen = last;
		const cycles = (now - this.syncT) / 1000 / period;
		return { x: this.xAt(now, w), band: fast ? 0 : Math.min(w / 4, (LED_TICK / period + RATE_UNCERTAINTY * cycles) * w) };
	}

	private anchor(x: number, t: number): void {
		this.anchorX = x;
		this.anchorT = t;
	}

	private xAt(now: number, w: number): number {
		const x = (this.anchorX + ((now - this.anchorT) / 1000 / this.period) * w) % w;
		return x < 0 ? x + w : x;
	}
}
