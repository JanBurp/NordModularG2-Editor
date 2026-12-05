// Meter Graph: every connected level meter of each slot's patch (the set "Assign VU meters" picks,
// meterRows), recorded over time from the live volume_data stream and plotted by MeterGraph.vue.
import { defineStore } from 'pinia';
import { ref, markRaw, watch } from 'vue';
import { useSlotsStore } from '@/store/slots';
import { useLedStore } from '@/store/led';
import { getModule } from '@/renderer/nmg2mods';
import { meterRows } from '@/renderer/vuAutoAssign';
import { vuStripKey, vuMetersByLedNo } from '@/utils/vuLevel';
import { SLOT_LABELS } from '@/constants';
import { METER_GRAPH } from '@/constants/colors';
import type { SlotLabel } from '@/types';

// Same tuple a Parameter Page meter assignment uses (isLed=1, paramIndex = ledNo).
export interface MeterId {
	slot: SlotLabel;
	location: 0 | 1;
	moduleIndex: number;
	ledNo: number;
}

interface Trace extends MeterId {
	id: string;
	color: string;
	hidden: boolean; // temporarily not drawn (still recorded)
}

// Ring buffer of (time ms, raw level 0..127 / 255 = off) samples. Not reactive: the graph polls it per frame.
export interface SampleBuffer {
	t: Float64Array;
	v: Uint8Array;
	head: number; // next write index
	count: number;
}

export const WINDOW_OPTIONS = [10, 30, 60, 300] as const;
export type WindowSec = (typeof WINDOW_OPTIONS)[number];
export const BUFFER_CAPACITY = 20000; // 5 min at up to ~65 samples/s

const meterKey = (m: MeterId): string => `${m.slot}-${m.location}-${m.moduleIndex}-${m.ledNo}`;

export const useMeterGraphStore = defineStore('meterGraph', () => {
	const slotsStore = useSlotsStore();
	const ledStore = useLedStore();

	const traces = ref<Trace[]>([]);
	const windowSec = ref<WindowSec>(10);
	const buffers = markRaw(new Map<string, SampleBuffer>());

	function findModule(m: MeterId) {
		return slotsStore.slots[m.slot].patch?.areas[m.location]?.modules.find((mod) => mod.index === m.moduleIndex);
	}

	// led store key of the meter, or null once its module/meter is gone
	function stripKey(m: MeterId): string | null {
		const mod = findModule(m);
		return mod ? vuStripKey(getModule(mod.type), m.ledNo) : null;
	}

	// Chip label: module name, plus the meter in brackets when the module has more than one:
	// [L]/[R] for the stereo ones (2 meters), else its number. The area is the chip group's heading.
	function label(m: MeterId): string {
		const mod = findModule(m);
		const def = mod ? getModule(mod.type) : undefined;
		const name = mod ? mod.uname || def?.short || String(m.moduleIndex) : String(m.moduleIndex);
		const count = vuMetersByLedNo(def).length;
		const meter = count <= 1 ? '' : count === 2 ? (m.ledNo === 0 ? ' [L]' : ' [R]') : ` [${m.ledNo + 1}]`;
		return `${name}${meter}`;
	}

	// Current raw level of the meter (255 = off / gone), as the module's own meter shows it
	function level(m: MeterId): number {
		const key = stripKey(m);
		return key ? ledStore.getStripValue(m.location === 1 ? 'va' : 'fx', m.moduleIndex, key, m.slot) : 255;
	}

	// The traces follow each slot's connected meters. A meter that stays keeps its colour, hidden
	// state and samples; a new one gets the first colour not yet used in its slot.
	function sync(meters: MeterId[]) {
		const old = new Map(traces.value.map((t) => [t.id, t]));
		const ids = new Set(meters.map(meterKey));
		const used = new Set(traces.value.filter((t) => ids.has(t.id)).map((t) => `${t.slot}${t.color}`));
		traces.value = meters.map((m) => {
			const id = meterKey(m);
			const kept = old.get(id);
			if (kept) return kept;
			const color = METER_GRAPH.traces.find((c) => !used.has(`${m.slot}${c}`)) ?? METER_GRAPH.traces[used.size % METER_GRAPH.traces.length];
			used.add(`${m.slot}${color}`);
			buffers.set(id, { t: new Float64Array(BUFFER_CAPACITY), v: new Uint8Array(BUFFER_CAPACITY), head: 0, count: 0 });
			return { ...m, id, color, hidden: false };
		});
		for (const id of buffers.keys()) if (!ids.has(id)) buffers.delete(id);
	}

	// In patch order: Voice area, then FX; by column, row, then meter left to right
	const connectedMeters = (): MeterId[] =>
		SLOT_LABELS.flatMap((slot) => {
			const patch = slotsStore.slots[slot].patch;
			if (!patch) return [];
			const pos = (m: MeterId) => findModule(m) ?? { horiz: 0, vert: 0 };
			return meterRows(patch)
				.flat()
				.map((m) => ({ slot, ...m }))
				.sort((a, b) => b.location - a.location || pos(a).horiz - pos(b).horiz || pos(a).vert - pos(b).vert || a.ledNo - b.ledNo);
		});

	// The module under the mouse, on the canvas or as a chip: both get highlighted
	const hovered = ref<Omit<MeterId, 'ledNo'> | null>(null);
	const isHovered = (m: Omit<MeterId, 'ledNo'>) =>
		hovered.value?.slot === m.slot && hovered.value.location === m.location && hovered.value.moduleIndex === m.moduleIndex;

	watch(
		() => connectedMeters().map(meterKey).join(),
		() => sync(connectedMeters()),
		{ immediate: true },
	);

	// Hides the meters if any of them is shown, else shows them all (one chip, or a whole area group)
	function toggleHidden(meters: MeterId[]) {
		const ids = new Set(meters.map(meterKey));
		const hide = traces.value.some((t) => ids.has(t.id) && !t.hidden);
		traces.value = traces.value.map((t) => (ids.has(t.id) ? { ...t, hidden: hide } : t));
	}

	function clear() {
		for (const b of buffers.values()) {
			b.head = 0;
			b.count = 0;
		}
	}

	// Called for every volume_data message, after the led store parsed it.
	function record(slot: SlotLabel, now: number) {
		for (const tr of traces.value) {
			if (tr.slot !== slot) continue;
			const b = buffers.get(tr.id);
			if (!b || !stripKey(tr)) continue;
			b.t[b.head] = now;
			b.v[b.head] = level(tr);
			b.head = (b.head + 1) % BUFFER_CAPACITY;
			b.count = Math.min(b.count + 1, BUFFER_CAPACITY);
		}
	}

	return { traces, windowSec, buffers, hovered, isHovered, label, level, toggleHidden, clear, record };
});
