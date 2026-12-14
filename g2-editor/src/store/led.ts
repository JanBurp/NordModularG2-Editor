import { defineStore } from 'pinia';
import { ref, reactive, watch } from 'vue';
import type { Patch } from '@/types';
import type { SlotLabel } from '@/store/slots';
import { useSlotsStore } from '@/store/slots';
import { useUiStore } from '@/store/ui';
import { getModule } from '@/renderer/nmg2mods';

export interface LedEntry {
	area: 'fx' | 'va';
	moduleIndex: number;
	// Per-type visual-element key, matching Module.vue (e.g. 'led-0', 'ledArray-0', 'vu-0', 'ledGroup-0').
	key: string;
	moduleType?: number; // set for led_data LEDs, see unchangedLedKeys
}

const stateKey = (e: LedEntry): string => `${e.area}-${e.moduleIndex}-${e.key}`;

// Pure parsers, ordered exactly as the hardware streams the bytes (see buildLedListForSlot).

// led_data (0x39): one leading byte, then 2 bits per single LED, 4 LEDs per byte. Any value but 0 is on:
// the official editor lights a panel LED for 1-3 (CPnlLed::SetValue → SetColor), and a G2 sends 3 as well as
// 1 for a lit envelope, Operator, DrumSynth or Invert LED (captured 2026-12-14). Sent only on a change (LEDs
// sampled every ~39 ms).
export function parseLedValues(ledList: LedEntry[], data: number[]): Map<string, number> {
	const result = new Map<string, number>();
	if (data.length < 2) return result;
	let idx = 0;
	for (let i = 1; i < data.length && idx < ledList.length; i++) {
		const byte = data[i];
		for (let bits = 0; bits < 4 && idx < ledList.length; bits++) {
			result.set(stateKey(ledList[idx++]), (byte >> (bits * 2)) & 0x03);
		}
	}
	return result;
}

const ledStatesOf = (values: Map<string, number>): Map<string, boolean> => new Map([...values].map(([k, v]) => [k, v !== 0]));

export function parseLedBytes(ledList: LedEntry[], data: number[]): Map<string, boolean> {
	return ledStatesOf(parseLedValues(ledList, data));
}

// Arrival times (performance.now() ms, 0 = never) of an LED's last 0→1 / 1→0 changes, and the 0→1
// before that. Drives the LFO/Env graph cursors.
export interface LedEdge {
	rise: number;
	prevRise: number;
	fall: number;
}

// Records the 0→1 / 1→0 changes between two led_data value maps into `edges`.
export function recordLedEdges(edges: Map<string, LedEdge>, prev: Map<string, number>, next: Map<string, number>, now: number): void {
	for (const [key, v] of next) {
		const old = prev.get(key);
		if (old === 0 && v !== 0) {
			const e = edges.get(key);
			edges.set(key, { rise: now, prevRise: e?.rise ?? 0, fall: e?.fall ?? 0 });
		} else if (old !== undefined && old !== 0 && v === 0) {
			const e = edges.get(key) ?? { rise: 0, prevRise: 0, fall: 0 };
			edges.set(key, { ...e, fall: now });
		}
	}
}

// Keys of the LEDs that still belong to a module of the same type after a list rebuild. The edges and
// values of the others are dropped, so a module that reuses an index (delete + add, patch load) doesn't
// inherit them.
export function unchangedLedKeys(prev: LedEntry[], next: LedEntry[]): Set<string> {
	const prevType = new Map(prev.map((e) => [stateKey(e), e.moduleType]));
	return new Set(next.filter((e) => prevType.get(stateKey(e)) === e.moduleType).map(stateKey));
}

// volume_data (0x3A): data[0] = the first entry's index (always 0), then one 16-bit value per strip entry,
// low byte first (official CSynthPort::InterruptHandleBlinkData). Value = level for a VU meter, the step
// for a sequencer, and a multi-LED group's value for the rest (see ledGroupLit).
export function parseVolumeBytes(stripList: LedEntry[], data: number[]): Map<string, number> {
	const result = new Map<string, number>();
	let idx = 0;
	for (let i = 1; i < data.length && idx < stripList.length; i += 2) {
		result.set(stateKey(stripList[idx++]), data[i] | ((data[i + 1] ?? 0) << 8));
	}
	return result;
}

// Whether LED i of a multi-LED group (`count` LEDs) is lit for a volume_data value, as the official
// CPanel::Blink decodes it: 0x3000 | bits = a bitmask (groups under 12 LEDs; ADConv, BinCounter),
// 0xfff = all on, otherwise the index of the one lit LED (Mux, 8Counter, FlipFlop, a sequencer step);
// an index out of range (our 255 = nothing received) lights none. Hardware-captured 2026-12-14.
export function ledGroupLit(value: number, i: number, count: number): boolean {
	if ((value & 0x3000) === 0x3000) return count < 12 && ((value >> i) & 1) === 1;
	if (value === 0xfff) return true;
	return value === i;
}

type SlotLedData = {
	ledList: LedEntry[];
	stripList: LedEntry[];
	ledStates: Map<string, boolean>;
	stripValues: Map<string, number>;
	ledValues: Map<string, number>; // raw values of the last led_data; kept across list rebuilds for unchanged modules
	ledEdges: Map<string, LedEdge>;
};

function makeSlotData(): SlotLedData {
	return {
		ledList: [],
		stripList: [],
		ledStates: new Map(),
		stripValues: new Map(),
		ledValues: new Map(),
		ledEdges: new Map(),
	};
}

export const useLedStore = defineStore('led', () => {
	const slotData = reactive<Record<SlotLabel, SlotLedData>>({
		A: makeSlotData(),
		B: makeSlotData(),
		C: makeSlotData(),
		D: makeSlotData(),
	});

	const lastLedData = ref<{ slot: SlotLabel; data: number[] } | null>(null);

	const slotsStore = useSlotsStore();
	const uiStore = useUiStore();

	// Build the ordered LED lists for a slot, mirroring the hardware byte order:
	// area VA (areas[1]) before FX (areas[0]), modules by index ascending, then visual-element order.
	function buildLedListForSlot(slot: SlotLabel, patch: Patch): void {
		const d = slotData[slot];

		const ledList: LedEntry[] = [];
		const stripList: LedEntry[] = [];

		for (const [areaIdx, areaName] of [[1, 'va'] as const, [0, 'fx'] as const]) {
			const area = patch.areas[areaIdx];
			if (!area) continue;
			const sortedMods = [...area.modules].sort((a, b) => a.index - b.index);
			for (const mod of sortedMods) {
				const modDef = getModule(mod.type);
				if (!modDef) continue;

				const ves = modDef.ve || [];
				// In sequencer modules the lone `led` is the Park LED, which the hardware groups with the step
				// `ledArray` (one strip entry) rather than streaming it as a single `led_data` LED. So a single
				// `led` only counts in led_data when the module has no step array. (Sequencers are the only
				// module class with both a `led` and a `ledArray`.)
				const hasStepArray = ves.some((v: any) => v.type === 'ledArray');

				let ledIdx = 0;
				let ledArrayIdx = 0;
				let vuIdx = 0;
				let ledGroupIdx = 0;
				for (const ve of ves) {
					if (ve.type === 'led') {
						if (!hasStepArray) ledList.push({ area: areaName, moduleIndex: mod.index, key: `led-${ledIdx++}`, moduleType: mod.type });
					} else if (ve.type === 'ledArray') {
						stripList.push({ area: areaName, moduleIndex: mod.index, key: `ledArray-${ledArrayIdx++}` });
					} else if (ve.type === 'vu') {
						stripList.push({ area: areaName, moduleIndex: mod.index, key: `vu-${vuIdx++}` });
					} else if (ve.type === 'ledGroup') {
						stripList.push({ area: areaName, moduleIndex: mod.index, key: `ledGroup-${ledGroupIdx++}` });
					}
				}
			}
		}

		const keep = unchangedLedKeys(d.ledList, ledList);
		const kept = <T>(m: Map<string, T>) => new Map([...m].filter(([k]) => keep.has(k)));
		d.ledEdges = kept(d.ledEdges);
		d.ledValues = kept(d.ledValues);
		d.ledList = ledList;
		d.stripList = stripList;
		d.ledStates = new Map();
		d.stripValues = new Map();
	}

	function parseLedData(slot: SlotLabel, data: number[]): void {
		lastLedData.value = { slot, data };
		const d = slotData[slot];
		const values = parseLedValues(d.ledList, data);
		const edges = new Map(d.ledEdges);
		recordLedEdges(edges, d.ledValues, values, performance.now());
		d.ledValues = values;
		d.ledEdges = edges;
		d.ledStates = ledStatesOf(values);
	}

	function parseVolumeData(slot: SlotLabel, data: number[]): void {
		slotData[slot].stripValues = parseVolumeBytes(slotData[slot].stripList, data);
	}

	function getLedState(area: 'fx' | 'va', moduleIndex: number, key: string): boolean {
		return slotData[uiStore.slotInFocus].ledStates.get(`${area}-${moduleIndex}-${key}`) ?? false;
	}

	function getLedEdge(area: 'fx' | 'va', moduleIndex: number, key: string): LedEdge | undefined {
		return slotData[uiStore.slotInFocus].ledEdges.get(`${area}-${moduleIndex}-${key}`);
	}

	function getStripValue(area: 'fx' | 'va', moduleIndex: number, key: string, slot: SlotLabel = uiStore.slotInFocus): number {
		return slotData[slot].stripValues.get(`${area}-${moduleIndex}-${key}`) ?? 255;
	}

	for (const slotLabel of ['A', 'B', 'C', 'D'] as SlotLabel[]) {
		watch(
			[
				() => slotsStore.slots[slotLabel].patch,
				() => slotsStore.slots[slotLabel].loading,
				() => slotsStore.slots[slotLabel].patch?.areas?.[0]?.modules,
				() => slotsStore.slots[slotLabel].patch?.areas?.[1]?.modules,
			],
			([patch, loading]) => {
				if (patch && !loading) buildLedListForSlot(slotLabel, patch as Patch);
			},
			{ immediate: true },
		);
	}

	return {
		parseLedData,
		parseVolumeData,
		getLedState,
		getLedEdge,
		getStripValue,
	};
});
