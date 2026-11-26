import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { useUiStore } from '@/store/ui';
import { useSlotsStore } from '@/store/slots';
import type { SlotLabel } from '@/store/slots';
import { useHistoryStore } from '@/store/history';
import { insertEntry, moveEntryToArea, usePatchClipboard } from '../usePatchClipboard';

function makeModule(index: number, overrides: Record<string, unknown> = {}) {
	return { index, type: 1, horiz: 0, vert: 0, pcnt: 2, lv: [0, 0], modes: [0], ...overrides };
}

// getAreaModules/getAreaCables are Pinia getters (not spy-able directly), so tests seed the
// underlying patch state they read from instead.
function seedArea(slotsStore: ReturnType<typeof useSlotsStore>, slot: SlotLabel, areaIdx: 0 | 1, modules: any[], cableList: any[] = []) {
	if (!slotsStore.slots[slot].patch) {
		slotsStore.slots[slot].patch = {
			areas: [
				{ name: '', modules: [], cableList: [], paramaterDataOfs: 0 },
				{ name: '', modules: [], cableList: [], paramaterDataOfs: 0 },
			],
		} as any;
	}
	slotsStore.slots[slot].patch!.areas[areaIdx].modules = modules;
	slotsStore.slots[slot].patch!.areas[areaIdx].cableList = cableList;
}

beforeEach(() => {
	setActivePinia(createPinia());
	(globalThis as any).window = {
		cli: { run: vi.fn().mockResolvedValue(undefined) },
		electronAPI: {
			clipboard: {
				write: vi.fn().mockResolvedValue(undefined),
				read: vi.fn().mockResolvedValue(null),
			},
		},
		addEventListener: vi.fn(),
		removeEventListener: vi.fn(),
	};
});

describe('usePatchClipboard — copy/cut writes through the OS clipboard', () => {
	it('copySelection writes the ClipboardEntry via window.electronAPI.clipboard.write', () => {
		const uiStore = useUiStore();
		const slotsStore = useSlotsStore();
		seedArea(slotsStore, 'A', 1, [makeModule(0), makeModule(1)]);
		uiStore.selectModules([0, 1], 'va');

		const { copySelection } = usePatchClipboard();
		copySelection();

		expect(window.electronAPI.clipboard.write).toHaveBeenCalledTimes(1);
		const written = (window.electronAPI.clipboard.write as any).mock.calls[0][0];
		expect(written.modules).toHaveLength(2);
		expect(written.area).toBe('va');
		expect(uiStore.clipboard).toEqual(written);
	});

	it('copySelection copies the live (edited) params and the morph assignments', () => {
		const uiStore = useUiStore();
		const slotsStore = useSlotsStore();
		seedArea(slotsStore, 'A', 1, [makeModule(1)]);
		const morph = { groupIndex: 3, location: 1, moduleIndex: 1, paramIndex: 0, range: 50 };
		slotsStore.slots['A'].variations = [{ fx: {}, voice: { 1: [70, 80] }, patch: { morphAssignments: [morph] } }] as any;
		uiStore.selectModules([1], 'va');

		usePatchClipboard().copySelection();

		const written = (window.electronAPI.clipboard.write as any).mock.calls[0][0];
		expect(written.modules[0].lv).toEqual([70, 80]);
		expect(written.morphs).toEqual([[morph]]);
	});

	it('copySelection does nothing when there is no selection', () => {
		useUiStore().selectModules([], 'va');
		const { copySelection } = usePatchClipboard();
		copySelection();
		expect(window.electronAPI.clipboard.write).not.toHaveBeenCalled();
	});
});

describe('usePatchClipboard — pasteClipboard/pasteParams prefer the OS clipboard', () => {
	it('pasteClipboard reads via clipboard.read() and no-ops when it resolves null and there is no local fallback', async () => {
		(window.electronAPI.clipboard.read as any).mockResolvedValue(null);
		const slotsStore = useSlotsStore();
		const pasteSpy = vi.spyOn(slotsStore, 'paste').mockResolvedValue(undefined as any);

		const { pasteClipboard } = usePatchClipboard();
		(window.electronAPI.clipboard.read as any).mockClear(); // drop the on-creation refresh read
		await pasteClipboard();

		expect(window.electronAPI.clipboard.read).toHaveBeenCalledTimes(1);
		expect(pasteSpy).not.toHaveBeenCalled();
	});

	it('pasteClipboard applies the entry returned by clipboard.read() even though uiStore.clipboard is empty (cross-window copy)', async () => {
		const entry = {
			modules: [makeModule(0, { horiz: 3, vert: 3 })],
			cables: [],
			area: 'va' as const,
			copiedVariation: 0,
		};
		(window.electronAPI.clipboard.read as any).mockResolvedValue(entry);
		const slotsStore = useSlotsStore();
		seedArea(slotsStore, 'A', 1, []);
		const pasteSpy = vi.spyOn(slotsStore, 'paste').mockResolvedValue(undefined as any);
		const nmg2mods = await import('@/renderer/nmg2mods');
		vi.spyOn(nmg2mods, 'getModule').mockReturnValue({ height: 2 } as any);

		const { pasteClipboard } = usePatchClipboard();
		await pasteClipboard();

		expect(pasteSpy).toHaveBeenCalledTimes(1);
	});

	it('pasteParams reads via clipboard.read() and no-ops when it resolves null', async () => {
		(window.electronAPI.clipboard.read as any).mockResolvedValue(null);
		const slotsStore = useSlotsStore();
		const pasteParamsSpy = vi.spyOn(slotsStore, 'pasteParams').mockResolvedValue(undefined as any);

		const { pasteParams } = usePatchClipboard();
		await pasteParams();

		expect(pasteParamsSpy).not.toHaveBeenCalled();
	});
});

describe('insertEntry (drop from another G2 window)', () => {
	it('places the block with its top-left module at the given cell and area, ignoring lastMousePos', async () => {
		const uiStore = useUiStore();
		uiStore.lastMousePos = { col: 9, row: 9, area: 'va' };
		const slotsStore = useSlotsStore();
		seedArea(slotsStore, 'A', 0, []);
		const pasteSpy = vi.spyOn(slotsStore, 'paste').mockResolvedValue(undefined as any);
		const nmg2mods = await import('@/renderer/nmg2mods');
		vi.spyOn(nmg2mods, 'getModule').mockReturnValue({ height: 2 } as any);
		const entry = {
			modules: [makeModule(4, { horiz: 3, vert: 3 }), makeModule(5, { horiz: 4, vert: 6 })],
			cables: [],
			area: 'va' as const,
			copiedVariation: 0,
		} as any;

		await insertEntry(entry, { col: 1, row: 2, area: 'fx' });

		const [entries, , area] = pasteSpy.mock.calls[0];
		expect(area).toBe('fx');
		expect(entries.map((e: any) => [e.col, e.row])).toEqual([
			[1, 2],
			[2, 5],
		]);
	});
});

describe('usePatchClipboard — hasClipboard', () => {
	it('starts false when uiStore.clipboard is empty', () => {
		const { hasClipboard } = usePatchClipboard();
		expect(hasClipboard.value).toBe(false);
	});

	it('becomes true immediately after a local copySelection()', () => {
		const slotsStore = useSlotsStore();
		seedArea(slotsStore, 'A', 1, [makeModule(0)]);
		useUiStore().selectModules([0], 'va');

		const { copySelection, hasClipboard } = usePatchClipboard();
		expect(hasClipboard.value).toBe(false);
		copySelection();
		expect(hasClipboard.value).toBe(true);
	});

	it('registers a window "focus" listener that refreshes from clipboard.read()', () => {
		usePatchClipboard();
		expect(window.addEventListener).toHaveBeenCalledWith('focus', expect.any(Function));
	});

	it('refreshes to true on a simulated window-focus event when another window copied something', async () => {
		(window.electronAPI.clipboard.read as any).mockResolvedValue({
			modules: [makeModule(0)],
			cables: [],
			area: 'va',
			copiedVariation: 0,
		});

		const { hasClipboard } = usePatchClipboard();
		expect(hasClipboard.value).toBe(false);

		const focusHandler = (window.addEventListener as any).mock.calls.find((c: any[]) => c[0] === 'focus')[1];
		await focusHandler();

		expect(hasClipboard.value).toBe(true);
	});

	it('refreshes from clipboard.read() on creation, without a focus event (freshly opened window)', async () => {
		(window.electronAPI.clipboard.read as any).mockResolvedValue({
			modules: [makeModule(0)],
			cables: [],
			area: 'va',
			copiedVariation: 0,
		});

		const { hasClipboard } = usePatchClipboard();
		await vi.waitFor(() => expect(hasClipboard.value).toBe(true));
	});

	// hasClipboard is backed by uiStore.hasClipboard (a Pinia field), not a per-call local ref —
	// two independent usePatchClipboard() instances (e.g. Module.vue's context menu vs the
	// toolbar's menu-state watcher) must observe the same flip instead of each owning a stale copy.
	it('is shared across independent usePatchClipboard() instances via the store', () => {
		const slotsStore = useSlotsStore();
		seedArea(slotsStore, 'A', 1, [makeModule(0)]);
		useUiStore().selectModules([0], 'va');

		const first = usePatchClipboard();
		const second = usePatchClipboard();
		expect(first.hasClipboard.value).toBe(false);
		expect(second.hasClipboard.value).toBe(false);

		first.copySelection();

		expect(second.hasClipboard.value).toBe(true);
	});
});

describe('moveEntryToArea (module drag across the split bar)', () => {
	const entryOf = (modules: any[], area: 'va' | 'fx') => ({ modules, cables: [], area, copiedVariation: 0, morphs: [], knobs: [], midi: [] }) as any;

	it('a move deletes the originals first, then pastes them into the other area with their assignments, as one undo step', async () => {
		const slotsStore = useSlotsStore();
		seedArea(slotsStore, 'A', 1, [makeModule(3)]);
		seedArea(slotsStore, 'A', 0, []);
		const calls: string[] = [];
		const delSpy = vi.spyOn(slotsStore, 'deleteSelection').mockImplementation(async () => void calls.push('delete'));
		const pasteSpy = vi.spyOn(slotsStore, 'paste').mockImplementation(async () => void calls.push('paste'));
		const groupSpy = vi.spyOn(useHistoryStore(), 'group');

		await moveEntryToArea(entryOf([makeModule(3, { horiz: 2, vert: 4 })], 'va'), 'va', { col: 1, row: 1, area: 'fx' }, false);

		expect(calls).toEqual(['delete', 'paste']);
		expect(groupSpy).toHaveBeenCalledTimes(1);
		expect(delSpy.mock.calls[0].slice(0, 3)).toEqual([[3], [], 'voice']);
		const [, , area, , assignments] = pasteSpy.mock.calls[0];
		expect(area).toBe('fx');
		expect(assignments).toEqual({ knobs: [], midi: [] });
	});

	it('a failing paste after the delete shows a toast and leaves one undo step', async () => {
		const slotsStore = useSlotsStore();
		seedArea(slotsStore, 'A', 1, [makeModule(3)]);
		seedArea(slotsStore, 'A', 0, []);
		const hist = useHistoryStore();
		vi.spyOn(slotsStore, 'deleteSelection').mockImplementation(async () => hist.record('A', { undo: async () => {}, redo: async () => {} }));
		vi.spyOn(slotsStore, 'paste').mockImplementation(async () => {
			hist.record('A', { undo: async () => {}, redo: async () => {} });
			throw new Error('NACK');
		});
		vi.spyOn(console, 'error').mockImplementation(() => {});

		await moveEntryToArea(entryOf([makeModule(3)], 'va'), 'va', { col: 0, row: 0, area: 'fx' }, false);

		expect(hist.slots['A'].past).toHaveLength(1);
		const { useToast } = await import('../useToast');
		expect(useToast().toasts.map((t) => t.message)).toContain('Moving the modules failed — Undo restores them.');
	});

	it('a copy only pastes, without knob/MIDI CC assignments', async () => {
		const slotsStore = useSlotsStore();
		seedArea(slotsStore, 'A', 0, []);
		const delSpy = vi.spyOn(slotsStore, 'deleteSelection').mockResolvedValue(undefined);
		const pasteSpy = vi.spyOn(slotsStore, 'paste').mockResolvedValue(undefined as any);

		await moveEntryToArea(entryOf([makeModule(3)], 'va'), 'va', { col: 0, row: 0, area: 'fx' }, true);

		expect(delSpy).not.toHaveBeenCalled();
		expect(pasteSpy.mock.calls[0][2]).toBe('fx');
		expect(pasteSpy.mock.calls[0][4]).toBeUndefined();
	});

	it('modules not allowed in the target area (Fx-In in Voice) stay where they are', async () => {
		const slotsStore = useSlotsStore();
		seedArea(slotsStore, 'A', 1, []);
		const delSpy = vi.spyOn(slotsStore, 'deleteSelection').mockResolvedValue(undefined);
		const pasteSpy = vi.spyOn(slotsStore, 'paste').mockResolvedValue(undefined as any);

		await moveEntryToArea(entryOf([makeModule(3, { type: 127 })], 'fx'), 'fx', { col: 0, row: 0, area: 'va' }, false);

		expect(delSpy).not.toHaveBeenCalled();
		expect(pasteSpy).not.toHaveBeenCalled();
	});

	it('with Fx-In left out, the other modules still land where their ghost was', async () => {
		const slotsStore = useSlotsStore();
		seedArea(slotsStore, 'A', 0, [makeModule(1, { type: 127 }), makeModule(2, { horiz: 2, vert: 3 })]);
		seedArea(slotsStore, 'A', 1, []);
		vi.spyOn(slotsStore, 'deleteSelection').mockResolvedValue(undefined);
		const pasteSpy = vi.spyOn(slotsStore, 'paste').mockResolvedValue(undefined as any);

		const modules = [makeModule(1, { type: 127 }), makeModule(2, { horiz: 2, vert: 3 })];
		await moveEntryToArea(entryOf(modules, 'fx'), 'fx', { col: 5, row: 1, area: 'va' }, false);

		const [entries] = pasteSpy.mock.calls[0];
		expect(entries.map((e: any) => [e.col, e.row])).toEqual([[7, 4]]);
	});

	it('a full target area cancels the move without deleting anything', async () => {
		const slotsStore = useSlotsStore();
		seedArea(
			slotsStore,
			'A',
			0,
			Array.from({ length: 127 }, (_, i) => makeModule(i + 1)),
		);
		const delSpy = vi.spyOn(slotsStore, 'deleteSelection').mockResolvedValue(undefined);
		const pasteSpy = vi.spyOn(slotsStore, 'paste').mockResolvedValue(undefined as any);

		await moveEntryToArea(entryOf([makeModule(3)], 'va'), 'va', { col: 0, row: 0, area: 'fx' }, false);

		expect(delSpy).not.toHaveBeenCalled();
		expect(pasteSpy).not.toHaveBeenCalled();
	});
});
