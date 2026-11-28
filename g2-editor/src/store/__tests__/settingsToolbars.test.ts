import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { createPersistedState } from 'pinia-plugin-persistedstate';
import { useSettingsStore } from '@/store/settings';
import { DEFAULT_TOOLBAR_LAYOUTS, moveItem, newSpacerId, validLayout } from '@/constants/toolbarLayouts';

beforeEach(() => setActivePinia(createPinia()));

describe('toolbar layout helpers', () => {
	it('moveItem moves one id to the target index', () => {
		expect(moveItem(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd']);
		expect(moveItem(['a', 'b', 'c', 'd'], 3, 1)).toEqual(['a', 'd', 'b', 'c']);
	});

	it('newSpacerId counts on from the highest spacer of either kind', () => {
		expect(newSpacerId(['a'], 'space')).toBe('space:0');
		expect(newSpacerId(['flex:0', 'space:3'], 'flex')).toBe('flex:4');
	});

	it('validLayout drops unknown items and keeps spacers', () => {
		expect(validLayout('patch', ['patchName', 'gone', 'space:2', 'flex:5', 'undoNewInit'])).toEqual(['patchName', 'space:2', 'flex:5']);
		expect(validLayout('status', ['settings', 'nope'])).toEqual(['settings']);
	});
});

describe('settings toolbar layouts', () => {
	it('starts with independent copies of the defaults', () => {
		const store = useSettingsStore();
		store.toolbarLayouts.classic.push('paramPages');
		expect(DEFAULT_TOOLBAR_LAYOUTS.classic).not.toContain('paramPages');
	});

	it('resetToolbarLayout resets only that bar', () => {
		const store = useSettingsStore();
		store.setToolbarLayout('classic', ['morphGroups']);
		store.setToolbarLayout('compact', ['loadMeter']);
		store.resetToolbarLayout('classic');
		expect(store.toolbarLayouts.classic).toEqual(DEFAULT_TOOLBAR_LAYOUTS.classic);
		expect(store.toolbarLayouts.compact).toEqual(['loadMeter']);
	});

	it('miniMutatorShown follows the on-screen extended layout and the patch bar', () => {
		const store = useSettingsStore();
		expect(store.miniMutatorShown).toBe(true); // default classic layout has it
		store.toolbarMode = 'compact';
		expect(store.miniMutatorShown).toBe(false); // default compact layout doesn't
		store.setToolbarLayout('compact', ['miniMutator']);
		expect(store.miniMutatorShown).toBe(true);
		store.toolbarMode = 'hidden';
		expect(store.miniMutatorShown).toBe(false);
		store.setToolbarLayout('patch', ['miniMutatorRow']);
		expect(store.miniMutatorShown).toBe(true);
	});

	it('paramPagesBarShown: the user choice, but only one Parameter Pages on screen', () => {
		const store = useSettingsStore();
		store.showParamPages = true;
		expect(store.paramPagesBarShown).toBe(true); // classic default has no paramPages item
		store.toolbarMode = 'compact';
		expect(store.paramPagesBarShown).toBe(false); // compact default has it
		store.toolbarMode = 'hidden';
		expect(store.paramPagesBarShown).toBe(true);
		store.showParamPages = false;
		expect(store.paramPagesBarShown).toBe(false);
	});
});

describe('settings restore (afterRestore)', () => {
	// A save from before the editable toolbars: showMiniMutator, no toolbarLayouts.
	function restore(saved: object) {
		const pinia = createPinia();
		pinia.use(createPersistedState({ storage: { getItem: () => JSON.stringify(saved), setItem: () => {} } }));
		createApp({}).use(pinia); // plugins only run once pinia is installed in an app
		setActivePinia(pinia);
		return useSettingsStore();
	}

	it('a hidden Mini Mutator stays hidden', () => {
		const store = restore({ showMiniMutator: false });
		expect(store.toolbarLayouts.classic).not.toContain('miniMutator');
		expect(store.miniMutatorShown).toBe(false);
		expect('showMiniMutator' in store.$state).toBe(false);
	});

	it('a shown Mini Mutator keeps the default layout', () => {
		const store = restore({ showMiniMutator: true });
		expect(store.toolbarLayouts.classic).toEqual(DEFAULT_TOOLBAR_LAYOUTS.classic);
	});
});
