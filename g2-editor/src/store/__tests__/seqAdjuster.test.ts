import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { useSeqAdjusterStore } from '@/store/seqAdjuster';
import { useSlotsStore } from '@/store/slots';
import { useUiStore } from '@/store/ui';
import { useHistoryStore } from '@/store/history';

const SEQ_EVENT = 144;
const SEQ_NOTE = 121;
const ENV_ADSR = 20;

beforeEach(() => {
	setActivePinia(createPinia());
	(globalThis as any).window = { cli: { run: vi.fn().mockResolvedValue(undefined), runBatch: vi.fn().mockResolvedValue([]) } };
});

const params = (steps: number[] = [], length = 16) => {
	const p = Array(38).fill(0);
	steps.forEach((v, i) => (p[i] = v));
	p[33] = length - 1;
	return p;
};

// Slot A, voice area: 1 = SeqEvent → (Link → Rst) 2 = SeqEvent, 3 = SeqNote, 4 = EnvADSR.
function setup() {
	const slots = useSlotsStore();
	slots.slots.A.patch = {
		description: { variation: 0 },
		areas: [
			{ modules: [], cableList: [] },
			{
				modules: [
					{ index: 1, type: SEQ_EVENT },
					{ index: 2, type: SEQ_EVENT },
					{ index: 3, type: SEQ_NOTE },
					{ index: 4, type: ENV_ADSR },
				],
				cableList: [{ colour: 0, smod: 1, scon: 0, dmod: 2, dcon: 1, dir: 1 }],
			},
		],
	} as any;
	slots.slots.A.variations = [{ fx: {}, voice: { 1: params([1]), 2: params(), 3: params([60, 61, 62, 63], 4), 4: [0, 1, 2, 3, 4] }, patch: {} } as any];
	const seq = useSeqAdjusterStore();
	seq.commit();
	return { slots, seq, voice: () => slots.slots.A.variations![0].voice };
}

describe('Sequencer Adjuster store', () => {
	it('targets all Seq modules when none is selected, chained by Link → Rst', () => {
		const { seq } = setup();
		expect(seq.chains.map((c) => c.map((m) => m.id))).toEqual([[1, 2], [3]]);
	});

	it('targets only the selected Seq modules', () => {
		const { seq } = setup();
		useUiStore().selectModules([3, 4], 'va');
		seq.commit();
		expect(seq.chains.map((c) => c.map((m) => m.id))).toEqual([[3]]);
	});

	it('a selected module brings the modules linked to it', () => {
		const { seq } = setup();
		useUiStore().selectModules([2], 'va');
		seq.commit();
		expect(seq.chains.map((c) => c.map((m) => m.id))).toEqual([[1, 2]]);
	});

	it('a knob writes the steps and centre/off gives the snapshot back', () => {
		const { seq, voice } = setup();
		seq.setKnob('rotate', 64 + 2); // +1 of 32 steps
		expect(voice()[1][0]).toBe(0);
		expect(voice()[1][1]).toBe(1);
		seq.setKnob('rotate', 64);
		expect(voice()[1][0]).toBe(1);
		expect(voice()[1][1]).toBe(0);
		expect(seq.drift).toBe(false);
	});

	it('one undo entry per drag; undo puts the knob back', async () => {
		const { slots, seq, voice } = setup();
		seq.setKnob('rotate', 66);
		seq.setKnob('rotate', 67); // +2 of 32 steps
		expect(useHistoryStore().slots.A.past).toHaveLength(1);
		expect(voice()[3].slice(0, 4)).not.toEqual([60, 61, 62, 63]);
		await slots.undo();
		expect(voice()[3].slice(0, 4)).toEqual([60, 61, 62, 63]);
		expect(seq.knobs.rotate).toBe(64);
		expect(seq.drift).toBe(false);
		await slots.redo();
		expect(seq.knobs.rotate).toBe(67);
		expect(seq.drift).toBe(false);
	});

	it('switching a row off keeps its values, also when the knobs move on', () => {
		const { seq, voice } = setup();
		seq.setKnob('rotate', 64 + 2); // +1 of 32 steps
		expect(voice()[3].slice(0, 4)).toEqual([63, 60, 61, 62]);
		seq.setRows(2); // row 1 (the SeqNote values) off
		expect(voice()[3].slice(0, 4)).toEqual([63, 60, 61, 62]);
		seq.setKnob('rotate', 64);
		expect(voice()[3].slice(0, 4)).toEqual([63, 60, 61, 62]);
		expect(seq.drift).toBe(false);
	});

	it('with no row on Length does nothing and the lengths stay as they were', () => {
		const { seq, voice } = setup();
		seq.setKnob('length', 0); // every module to 1 step
		expect(voice()[3][33]).toBe(0);
		seq.setRows(0);
		expect(voice()[3][33]).toBe(0);
		seq.setKnob('length', 64);
		expect(voice()[3][33]).toBe(0);
		expect(seq.drift).toBe(false);
	});

	it('undo of switching a row off puts its snapshot back', async () => {
		const { slots, seq, voice } = setup();
		seq.setKnob('rotate', 64 + 2);
		seq.setRows(2);
		await slots.undo();
		expect(seq.rows).toBe(3);
		expect(voice()[3].slice(0, 4)).toEqual([63, 60, 61, 62]);
		expect(seq.drift).toBe(false);
		await slots.redo(); // row 1 off again, its rotated values kept
		expect(seq.rows).toBe(2);
		expect(voice()[3].slice(0, 4)).toEqual([63, 60, 61, 62]);
		await slots.undo();
		seq.setKnob('rotate', 64); // row 1 is back under the knobs: centre = the original
		expect(voice()[3].slice(0, 4)).toEqual([60, 61, 62, 63]);
	});

	it('switching a row back on keeps its steps and follows the knobs from the snapshot again', async () => {
		const { slots, seq, voice } = setup();
		seq.setKnob('rotate', 64 + 2);
		seq.setRows(2);
		seq.setRows(3);
		expect(voice()[3].slice(0, 4)).toEqual([63, 60, 61, 62]); // not rotated twice
		expect(seq.drift).toBe(false);
		await slots.undo(); // row 1 off again, frozen
		expect(seq.rows).toBe(2);
		expect(voice()[3].slice(0, 4)).toEqual([63, 60, 61, 62]);
		await slots.redo();
		expect(seq.rows).toBe(3);
		expect(voice()[3].slice(0, 4)).toEqual([63, 60, 61, 62]);
		seq.setKnob('rotate', 64);
		expect(voice()[3].slice(0, 4)).toEqual([60, 61, 62, 63]);
	});

	it('Length is not applied twice when a row comes back on', () => {
		const { seq, voice } = setup();
		seq.setKnob('length', 32); // shorter
		const len = voice()[3][33];
		expect(len).toBeLessThan(3);
		seq.setRows(0);
		seq.setRows(3);
		expect(voice()[3][33]).toBe(len);
		expect(seq.drift).toBe(false);
	});

	it('a Row checkbox is an undoable step too', async () => {
		const { slots, seq } = setup();
		seq.setRows(1);
		await slots.undo();
		expect(seq.rows).toBe(3);
	});

	it('a step edited elsewhere is drift (the composable then commits a new snapshot)', () => {
		const { seq, voice } = setup();
		seq.setKnob('rotate', 70);
		voice()[3][0] = 99;
		expect(seq.drift).toBe(true);
		seq.commit();
		expect(seq.drift).toBe(false);
		expect(seq.knobs.rotate).toBe(64);
	});
});
