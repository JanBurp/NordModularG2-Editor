import { defineStore } from 'pinia';
import {
	LENGTH_PARAM,
	SEQ_ROW1,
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

// The selected Seq modules, or every Seq module of the focused slot when none is selected; live params.
function liveTargets(): { area: 'voice' | 'fx'; modules: SeqModule[] }[] {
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
	const selected = perArea
		.filter((a) => a.area === selArea)
		.map((a) => ({ area: a.area, modules: a.modules.filter((m) => ui.selectedModules.includes(m.id)) }))
		.filter((a) => a.modules.length);
	return selected.length ? selected : perArea.filter((a) => a.modules.length);
}

export const useSeqAdjusterStore = defineStore('seqAdjuster', {
	state: () => ({
		knobs: neutralKnobs(),
		rows: SEQ_ROW1, // SeqEvent rows the event knobs act on (SEQ_ROW1 | SEQ_ROW2)
		chains: [] as SeqModule[][], // snapshot
		seed: 0,
		generation: 0, // bumped by commit(): undo of a move from an older snapshot only restores the params
		lastWritten: {} as Record<string, number>,
	}),
	getters: {
		hasTargets: (s) => s.chains.length > 0,
		settings: (s) => seqSettings(s.knobs, Math.max(16, ...s.chains.map((c) => c.length * 16))),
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
			this.chains = liveTargets().flatMap(({ area, modules }) =>
				findSeqChains(
					modules.map((m) => ({ ...m, params: [...m.params] })),
					entry?.patch?.areas[areaConfig(area).areaIdx]?.cableList ?? [],
				),
			);
			this.knobs = neutralKnobs();
			this.lastWritten = {};
			this.seed = Math.floor(Math.random() * 2 ** 32);
			this.generation++;
		},

		setKnob(knob: SeqKnob, value: number) {
			const from = this.knobs[knob];
			this.knobs[knob] = value;
			this._write(`seqAdjuster:${knob}`, from, value, (v) => (this.knobs[knob] = v));
		},

		setRows(rows: number) {
			const from = this.rows;
			this.rows = rows;
			this._write('seqAdjuster:rows', from, rows, (v) => (this.rows = v));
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
			const changes = computeSeqChanges(this.chains, this.knobs, this.rows, this.seed);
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
