import { defineStore } from 'pinia';
import {
	LENGTH_PARAM,
	SEQ_ROW1,
	SEQ_ROW2,
	SEQ_TYPES,
	computeSeqChanges,
	findSeqChains,
	neutralKnobs,
	seqSettings,
	type SeqKnob,
	type SeqModule,
} from '../renderer/seqAdjuster';
import { useSlotsStore } from './slots';
import { useUiStore } from './ui';
import { areaConfig, type ParamChange } from './slotHelpers';
import type { SlotLabel } from '../types';

// Sequencer Adjuster: see renderer/seqAdjuster.ts. The snapshot (`chains`) is taken by commit(): on the same
// occasions as the Patch Adjuster's, when the targets or cables change, and when a target step is edited
// some other way (`drift`), since these knobs can't be inverted like the Patch Adjuster's.

const key = (c: { area: string; moduleId: number; paramIdx: number }) => `${c.area}:${c.moduleId}:${c.paramIdx}`;
let rowToggles = 0; // unique undo key per Row toggle (see setRows)

// The Seq modules of the focused slot per area (live params) and the selected ones (null = none selected: every
// chain is a target). Only the selection's area when it has selected Seq modules.
function liveTargets(): { area: 'voice' | 'fx'; modules: SeqModule[]; selected: Set<number> | null }[] {
	const slotsStore = useSlotsStore();
	const ui = useUiStore();
	const entry = slotsStore.slots[ui.slotInFocus];
	const vState = entry?.variations?.[ui.variation];
	if (!entry?.patch || !vState) return [];
	const perArea = (['voice', 'fx'] as const).map((area) => ({
		area,
		modules: (entry.patch!.areas[areaConfig(area).areaIdx]?.modules ?? [])
			.filter((m) => SEQ_TYPES.has(m.type) && vState[area][m.index])
			.map((m) => ({ area, id: m.index, type: m.type, params: vState[area][m.index] })),
	}));
	const selArea = ui.selectedModulesArea === 'va' ? 'voice' : ui.selectedModulesArea;
	const sel = perArea.find((a) => a.area === selArea);
	const selected = new Set(sel?.modules.filter((m) => ui.selectedModules.includes(m.id)).map((m) => m.id));
	if (sel && selected.size) return [{ ...sel, selected }];
	return perArea.filter((a) => a.modules.length).map((a) => ({ ...a, selected: null }));
}

export const useSeqAdjusterStore = defineStore('seqAdjuster', {
	state: () => ({
		knobs: neutralKnobs(),
		rows: SEQ_ROW1 | SEQ_ROW2, // rows the knobs act on
		chains: [] as SeqModule[][], // snapshot
		seed: 0,
		generation: 0, // bumped by commit(): undo of a move from an older snapshot only restores the params
		lastWritten: {} as Record<string, number>,
		frozen: {} as Record<string, number>, // steps of the rows switched off (and Length with no row on), by key()
	}),
	getters: {
		hasTargets: (s) => s.chains.length > 0,
		settings: (s) => seqSettings(s.knobs, Math.max(16, ...s.chains.map((c) => c.length * 16)), s.rows),
		// A target step differs from what the snapshot and the knobs say it should be (edited elsewhere).
		drift(s): boolean {
			const live = new Map(liveTargets().flatMap((a) => a.modules.map((m) => [`${a.area}:${m.id}`, m.params])));
			return s.chains.some((c) =>
				c.some((m) => {
					const params = live.get(`${m.area}:${m.id}`);
					return !params || m.params.some((v, i) => (i < 32 || i === LENGTH_PARAM) && (s.lastWritten[`${m.area}:${m.id}:${i}`] ?? v) !== params[i]);
				}),
			);
		},
	},
	actions: {
		commit() {
			const slotsStore = useSlotsStore();
			const entry = slotsStore.slots[useUiStore().slotInFocus];
			// a selected module brings the modules linked to it
			this.chains = liveTargets().flatMap(({ area, modules, selected }) =>
				findSeqChains(
					modules.map((m) => ({ ...m, params: [...m.params] })),
					entry?.patch?.areas[areaConfig(area).areaIdx]?.cableList ?? [],
				).filter((c) => !selected || c.some((m) => selected.has(m.id))),
			);
			this.knobs = neutralKnobs();
			this.lastWritten = {};
			this.frozen = {};
			this.seed = Math.floor(Math.random() * 2 ** 32);
			this.generation++;
		},

		setKnob(knob: SeqKnob, value: number) {
			const from = this.knobs[knob];
			this.knobs[knob] = value;
			this._write(`seqAdjuster:${knob}`, from, value, (v) => (this.knobs[knob] = v));
		},

		// A row switched off keeps what the knobs made of it, and the lengths too when no row is left on (Length then
		// does nothing); switched back on it follows the knobs from the snapshot again. Undo/redo puts the frozen steps
		// back too, so every toggle is its own undo step.
		setRows(rows: number) {
			const from = this.rows;
			const before = { ...this.frozen };
			const after = { ...this.frozen };
			for (const m of this.chains.flat()) {
				for (let i = 0; i < 32; i++) this._freeze(after, m, i, i < 16 ? SEQ_ROW1 : SEQ_ROW2, from, rows);
				this._freeze(after, m, LENGTH_PARAM, SEQ_ROW1 | SEQ_ROW2, from, rows);
			}
			this.rows = rows;
			this.frozen = after;
			this._write(`seqAdjuster:rows:${++rowToggles}`, from, rows, (v) => {
				this.rows = v;
				this.frozen = v === from ? before : after;
			});
		},

		// Freezes param i when all of its `bits` go off, unfreezes it when one comes back on.
		_freeze(frozen: Record<string, number>, m: SeqModule, i: number, bits: number, from: number, to: number) {
			const k = key({ area: m.area, moduleId: m.id, paramIdx: i });
			if (from & bits && !(to & bits) && this.lastWritten[k] !== undefined) frozen[k] = this.lastWritten[k];
			if (to & bits && !(from & bits)) delete frozen[k];
		},

		// Writes every target step for the current knobs; one undo entry per drag. Undo/redo puts the control back too.
		_write(label: string, from: number, to: number, restoreControl: (v: number) => void) {
			const { slotInFocus: slot, variation } = useUiStore();
			const changes = this._compute();
			if (!changes.length) return;
			const generation = this.generation;
			void useSlotsStore().setParamsMulti(changes, variation, `${label}:${variation}`, undefined, {
				from,
				to,
				restore: (v) => this._restore(slot, variation, generation, () => restoreControl(v)),
			});
		},

		_compute(): ParamChange[] {
			const changes = computeSeqChanges(this.chains, this.knobs, this.rows, this.seed).map((c) => ({ ...c, value: this.frozen[key(c)] ?? c.value }));
			this.lastWritten = Object.fromEntries(changes.map((c) => [key(c), c.value]));
			return changes;
		},

		_restore(slot: SlotLabel, variation: number, generation: number, restoreControl: () => void) {
			const ui = useUiStore();
			if (ui.slotInFocus !== slot || ui.variation !== variation || generation !== this.generation) return;
			restoreControl();
			this._compute(); // the restored params are what these knobs produce
		},
	},
});
