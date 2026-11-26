import { beforeEach, describe, expect, it, vi } from 'vitest';

// No jsdom in this project (vitest environment: 'node'): stub what the store/composable chain touches.
vi.hoisted(() => {
	(globalThis as any).document = { activeElement: null, createElement: () => ({}), querySelector: () => null };
	(globalThis as any).window = { electronAPI: { isMac: false }, cli: { run: () => Promise.resolve(undefined), runBatch: () => Promise.resolve([]) } };
});

import { nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { getAllModules, getParamDefault } from '@/renderer/nmg2mods';
import { useUiStore } from '@/store/ui';
import { useSlotsStore } from '@/store/slots';
import { useSettingsStore } from '@/store/settings';
import { useHistoryStore } from '@/store/history';
import { useSearchReplace } from '../useSearchReplace';

// useSearchReplace is a singleton holding the stores it was created with, so one Pinia for the whole file.
setActivePinia(createPinia());

const flt = getAllModules().find((m) => m.short === 'FltLP')!;
const FREQ = flt.params!.findIndex((p) => p.name === 'Freq');
const mod = (index: number, uname: string) => ({ index, type: flt.id, horiz: 0, vert: 0, uname, colour: 0, modes: [] });
const settle = () => new Promise((r) => setTimeout(r, 0)); // reveal() runs fire-and-forget

// Module 1 in both areas, so an area mix-up selects / targets the wrong one. FBar height 300 = split view.
function seed(split: boolean) {
	const slots = useSlotsStore();
	slots.slots['A'].patch = {
		description: { height: split ? 300 : 600 },
		areas: [
			{ modules: [mod(1, 'Osc F')], cableList: [] },
			{ modules: [mod(1, 'Osc V')], cableList: [] },
		],
	} as any;
	const values = () => flt.params!.map(getParamDefault);
	slots.slots['A'].variations = [{ fx: { 1: values() }, voice: { 1: values() }, patch: { morphAssignments: [] } }] as any;
}

beforeEach(() => {
	const settings = useSettingsStore();
	settings.showSearchReplace = true;
	settings.searchRegex = false;
	settings.searchInclude = { module: true, type: false, value: false, param: false, morph: false };
	const s = useSearchReplace();
	s.term.value = '';
	s.replacement.value = '';
	useUiStore().selectModules([], 'va');
});

describe('useSearchReplace', () => {
	it('selects the found modules of the active area', async () => {
		seed(false);
		useSearchReplace().term.value = 'Osc';
		await nextTick();
		expect(useUiStore().selectedModules).toEqual([1]);
		expect(useUiStore().selectedModulesArea).toBe('va');
	});

	it('split view: stepping to an FX match selects in FX and targets its param there', async () => {
		seed(true);
		useSettingsStore().searchRegex = true;
		const s = useSearchReplace();
		s.term.value = '^Freq$ >=#0';
		await nextTick();
		expect(s.matches.value.map((m) => m.kind !== 'morph' && m.area)).toEqual(['voice', 'fx']);
		s.next();
		await settle();
		s.next();
		await settle();
		const ui = useUiStore();
		expect(ui.selectedModulesArea).toBe('fx');
		expect(ui.keyTargetParam).toEqual({ moduleId: 1, paramIndex: FREQ, area: 'fx' });
	});

	it('an empty Replace leaves found parameter values alone', async () => {
		seed(false);
		const slots = useSlotsStore();
		const spy = vi.spyOn(slots, 'setParamsMulti');
		const s = useSearchReplace();
		s.term.value = 'Freq >=#0';
		await nextTick();
		expect(s.matches.value.length).toBeGreaterThan(0);
		await s.replaceAll();
		expect(spy).not.toHaveBeenCalled();
	});

	it('a Replace of names and values is one undo step', async () => {
		seed(false);
		useSettingsStore().searchInclude = { module: true, type: false, value: true, param: false, morph: false };
		const slots = useSlotsStore();
		const s = useSearchReplace();
		// Either part: the module names with "Osc", the Freq params.
		s.term.value = 'Osc | Freq >=#0';
		s.replacement.value = '#10';
		await nextTick();
		const kinds = s.matches.value.map((m) => m.kind);
		expect(kinds).toContain('module');
		expect(kinds).toContain('value');
		const hist = useHistoryStore();
		const before = hist.slots['A'].past.length;
		await s.replaceAll();
		expect(hist.slots['A'].past.length).toBe(before + 1);
		expect(slots.slots['A'].variations![0].voice[1][FREQ]).toBe(10);
		expect(slots.slots['A'].patch!.areas[1].modules[0].uname).toBe('#10 V');
		await hist.popUndo('A')!.undo();
		expect(slots.slots['A'].variations![0].voice[1][FREQ]).toBe(getParamDefault(flt.params![FREQ]));
		expect(slots.slots['A'].patch!.areas[1].modules[0].uname).toBe('Osc V');
	});
});
