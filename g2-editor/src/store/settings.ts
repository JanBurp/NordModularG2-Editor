import { clamp } from '@/utils/math';
import { defineStore } from 'pinia';
import type { PatchSortMode } from '@/utils/sortPatches';
import type { SearchItem } from '@/utils/searchReplace';
import { DEFAULT_TOOLBAR_LAYOUTS, validLayout, type ToolbarLayoutKey } from '@/constants/toolbarLayouts';

export type ThemeMode = 'system' | 'light' | 'dark';
export type PaneTab = 'browser' | 'modules' | 'library' | 'midicc' | 'morph' | 'overview' | 'mutator' | 'text' | 'settings' | '';
export type KnobMode = 'vertical' | 'horizontal' | 'circular';
export type ControlStyle = 'classic' | 'indented' | 'flat' | 'dot';
type ToolbarMode = 'hidden' | 'classic' | 'compact';
export type SettingsSection = 'Patch Settings' | 'Performance Settings' | 'Synth Settings' | 'Editor Settings' | 'MIDI Settings';
export type CableConnectMode = 'drag' | 'click';
export type CableStyle = '3d' | 'outline' | 'flat';
type RecentFile = { path: string; kind: 'patch' | 'performance' };

const MAX_RECENT_FILES = 20;

// Wide side-panel panes (Overview, Mutator, Settings) are user-resizable; the others have a fixed width
export const WIDE_PANE_TABS: PaneTab[] = ['overview', 'morph', 'mutator', 'settings'];
export const DEFAULT_WIDE_PANE_WIDTH = 600;
export const MIN_WIDE_PANE_WIDTH = 300; // the Mutator's narrow layout
export const DEFAULT_METER_GRAPH_HEIGHT = 180; // px
export const DEFAULT_MODULE_BEVEL = 4; // px, the module's edge gradient bars
export const MAX_MODULE_CORNER_RADIUS = 12; // px

export const useSettingsStore = defineStore('settings', {
	state: () => ({
		path: '' as string,
		hidden_modules: false as boolean,
		categoriesExpanded: true as boolean,
		theme: 'system' as ThemeMode,
		cableGravity: 50 as number,
		cableOpacity: 90 as number,
		cableThickness: 1.5 as number,
		cableStyle: '3d' as CableStyle,
		cableMagneticRadius: 96 as number,
		cableConnectMode: 'drag' as CableConnectMode,
		autoSuggestCable: false as boolean,
		dimUnusedModules: false as boolean,
		showGraphCursor: false as boolean, // LFO/Env/Operator graphs: estimated live time cursor (GraphCursor.vue)
		rightPaneTab: '' as PaneTab,
		showRightPane: false as boolean,
		widePaneWidth: DEFAULT_WIDE_PANE_WIDTH as number, // px, user-dragged (WIDE_PANE_TABS)
		settingsSection: null as SettingsSection | null,
		toolbarMode: 'classic' as ToolbarMode,
		showVirtualKeyboard: false as boolean,
		showStoredNotes: true as boolean, // Virtual Keyboard: grey dots for the G2's stored (last played) notes
		pollPlayingNotes: true as boolean, // Virtual Keyboard: poll the G2 for keys played on it (black dots)
		computerKeyboard: false as boolean, // Virtual Keyboard: play notes with the computer keys (Caps Lock switches it)
		computerKeyboardBase: 48 as number, // Virtual Keyboard: the note computer key A plays, a C (C3); Z/X and << >> move it
		showMeterGraph: false as boolean,
		showSearchReplace: false as boolean, // Find & Replace toolbar (Tools → Find & Replace)
		// Find & Replace options: the scope buttons (in toolbar order, also of the counter), Match case, Regular expression
		searchInclude: { module: true, type: false, value: false, param: true, morph: true } as Record<SearchItem['kind'], boolean>,
		searchCaseSensitive: false as boolean,
		searchRegex: false as boolean,
		meterGraphHeight: DEFAULT_METER_GRAPH_HEIGHT as number,
		showParamPages: false as boolean,
		overviewShowValues: false as boolean, // Parameter Overview: a value line under each param name
		showStatusBar: true as boolean,
		patchAdjusterOpen: true as boolean, // collapsible sections of the Patch Mutator pane
		patchMutatorOpen: true as boolean,
		seqAdjusterOpen: true as boolean,
		patchMutatorKeysOpen: true as boolean,
		// visible items per bar, in order (constants/toolbarLayouts.ts)
		toolbarLayouts: Object.fromEntries(Object.entries(DEFAULT_TOOLBAR_LAYOUTS).map(([k, ids]) => [k, [...ids]])) as Record<ToolbarLayoutKey, string[]>,
		browserSortMode: 'location' as PatchSortMode,
		organizerSortModes: ['location', 'location'] as [PatchSortMode, PatchSortMode], // Bank Organizer left/right column
		organizerSortLinked: false as boolean, // both columns use the same sort
		browserView: 'patches' as 'disk' | 'patches' | 'performances',
		browserCollapsedBanks: [] as number[],
		knobMode: 'vertical' as KnobMode,
		controlStyle: 'classic' as ControlStyle, // look of knobs (KnobFace.vue) and buttons, switches, mode selectors, spinners (ControlBox.vue)
		knobSensitivity: 1 as number,
		knobReturnCursor: false as boolean, // knob drag hides the cursor (Pointer Lock); it reappears where the drag started
		wheelReverse: false as boolean,
		wheelSensitivity: 1 as number,
		wheelPreventScroll: false as boolean,
		hoverKeyTarget: false as boolean, // arrow keys change the hovered param instead of the selected one
		canvasZoom: 1 as number,
		canvasBackground: 'default' as string, // 'default' (theme colour), a CANVAS_BACKGROUNDS id, 'color' or 'custom'
		canvasBackgroundColor: '' as string, // the user's own colour, for 'color'
		canvasBackgroundImage: '' as string, // the user's own image (its copy's file name in userData), for 'custom'
		moduleBevel: DEFAULT_MODULE_BEVEL as number, // 0 = flat modules
		moduleCornerRadius: 0 as number, // px, 0 = square corners
		showModuleGraphics: true as boolean, // module panel lines, paths and symbols (not those of controls)
		recentFiles: [] as RecentFile[],
		bankFolder: '' as string,
		storageFolder: '' as string, // Bank Organizer's Temporary Storage; '' = userData/bank-storage
		libraryFolder: '' as string, // Library pane's folder; '' = userData/library
		libraryFavorites: [] as string[], // Library items' paths relative to the library folder
		libraryFavoritesOnly: false as boolean,
	}),
	getters: {
		// The big Patch Mutator section is on screen
		patchMutatorVisible: (s) => s.showRightPane && s.rightPaneTab === 'mutator' && s.patchMutatorOpen,
		// The ExtendedToolBar's items on screen (none when hidden)
		extendedToolbarItems: (s): string[] => (s.toolbarMode === 'hidden' ? [] : s.toolbarLayouts[s.toolbarMode]),
		// A Mini Mutator is on screen (its U/N keys only work then): in the ExtendedToolBar or the PatchToolBar
		miniMutatorShown(): boolean {
			return this.extendedToolbarItems.includes('miniMutator') || this.toolbarLayouts.patch.includes('miniMutatorRow');
		},
		// The separate Parameter Pages bar: the user's choice, unless the ExtendedToolBar already shows them
		paramPagesBarShown(): boolean {
			return this.showParamPages && !this.extendedToolbarItems.includes('paramPages');
		},
	},
	actions: {
		addRecentFile(path: string, kind: RecentFile['kind']) {
			this.recentFiles = [{ path, kind }, ...this.recentFiles.filter((f) => f.path !== path)].slice(0, MAX_RECENT_FILES);
			// IPC uses structured clone, which chokes on Pinia's reactive Proxy — send plain objects.
			window.electronAPI?.updateRecentFiles(this.recentFiles.map((f) => ({ ...f })));
		},
		cycleToolbarMode() {
			const order: ToolbarMode[] = ['hidden', 'classic', 'compact'];
			this.toolbarMode = order[(order.indexOf(this.toolbarMode) + 1) % order.length];
		},
		toggleVirtualKeyboard() {
			this.showVirtualKeyboard = !this.showVirtualKeyboard;
		},
		toggleShowStoredNotes() {
			this.showStoredNotes = !this.showStoredNotes;
		},
		togglePollPlayingNotes() {
			this.pollPlayingNotes = !this.pollPlayingNotes;
		},
		toggleComputerKeyboard() {
			this.computerKeyboard = !this.computerKeyboard;
		},
		setComputerKeyboardBase(note: number) {
			this.computerKeyboardBase = clamp(Math.round(note / 12) * 12, 0, 120);
		},
		toggleMeterGraph() {
			this.showMeterGraph = !this.showMeterGraph;
		},
		toggleSearchReplace() {
			this.showSearchReplace = !this.showSearchReplace;
		},
		toggleParamPages() {
			this.showParamPages = !this.showParamPages;
		},
		setToolbarLayout(key: ToolbarLayoutKey, ids: string[]) {
			this.toolbarLayouts[key] = ids;
		},
		resetToolbarLayout(key: ToolbarLayoutKey) {
			this.toolbarLayouts[key] = [...DEFAULT_TOOLBAR_LAYOUTS[key]];
		},
		setShowStatusBar(value: boolean) {
			this.showStatusBar = value;
		},
		// Toggles a section of the Patch Mutator pane from a toolbar (Mini Mutator, Patch/Sequencer Adjuster): closes the side
		// panel when that section is on screen, else opens the pane with the section expanded.
		toggleMutatorSection(section: 'patchMutatorOpen' | 'patchAdjusterOpen' | 'seqAdjusterOpen') {
			const paneShown = this.showRightPane && this.rightPaneTab === 'mutator';
			if (paneShown && this[section]) return this.toggleSidebar('mutator');
			this[section] = true;
			if (!paneShown) this.toggleSidebar('mutator');
		},
		toggleSidebar(tab: PaneTab) {
			if (this.rightPaneTab === tab) {
				this.showRightPane = !this.showRightPane;
				if (this.showRightPane === false) {
					this.rightPaneTab = '';
				}
			} else {
				this.rightPaneTab = tab;
				this.showRightPane = true;
			}
		},
		openSettingsSection(section: SettingsSection) {
			if (this.showRightPane && this.rightPaneTab === 'settings' && this.settingsSection === section) {
				this.showRightPane = false;
				this.rightPaneTab = '';
				this.settingsSection = null;
				return;
			}
			this.rightPaneTab = 'settings';
			this.showRightPane = true;
			this.settingsSection = section;
		},
		setPath(value: string) {
			this.path = value;
		},
		setBankFolder(value: string) {
			this.bankFolder = value;
		},
		setStorageFolder(value: string) {
			this.storageFolder = value;
		},
		setLibraryFolder(value: string) {
			this.libraryFolder = value;
		},
		setHiddenModules(value: boolean) {
			this.hidden_modules = value;
		},
		setCategoriesExpanded(value: boolean) {
			this.categoriesExpanded = value;
		},
		setTheme(value: ThemeMode) {
			this.theme = value;
			window.electronAPI?.setTheme(value);
		},
		setCableGravity(value: number) {
			this.cableGravity = clamp(value, 0, 200);
		},
		setCableOpacity(value: number) {
			this.cableOpacity = clamp(value, 0, 100);
		},
		setCableThickness(value: number) {
			this.cableThickness = clamp(value, 0, 3);
		},
		setCableStyle(value: CableStyle) {
			this.cableStyle = value;
		},
		setCableMagneticRadius(value: number) {
			this.cableMagneticRadius = clamp(value, 0, 115);
		},
		setCableConnectMode(value: CableConnectMode) {
			this.cableConnectMode = value;
		},
		setAutoSuggestCable(value: boolean) {
			this.autoSuggestCable = value;
		},
		setDimUnusedModules(value: boolean) {
			this.dimUnusedModules = value;
		},
		setShowGraphCursor(value: boolean) {
			this.showGraphCursor = value;
		},
		setKnobMode(value: KnobMode) {
			this.knobMode = value;
		},
		setControlStyle(value: ControlStyle) {
			this.controlStyle = value;
		},
		setKnobSensitivity(value: number) {
			this.knobSensitivity = clamp(value, 0.1, 4);
		},
		setKnobReturnCursor(value: boolean) {
			this.knobReturnCursor = value;
		},
		setWheelReverse(value: boolean) {
			this.wheelReverse = value;
		},
		setWheelSensitivity(value: number) {
			this.wheelSensitivity = clamp(value, 0.25, 4);
		},
		setWheelPreventScroll(value: boolean) {
			this.wheelPreventScroll = value;
		},
		setHoverKeyTarget(value: boolean) {
			this.hoverKeyTarget = value;
		},
		setCanvasZoom(value: number) {
			this.canvasZoom = clamp(value, 0.25, 3);
		},
		zoomIn() {
			this.setCanvasZoom(this.canvasZoom + 0.1);
		},
		zoomOut() {
			this.setCanvasZoom(this.canvasZoom - 0.1);
		},
		setWidePaneWidth(px: number) {
			this.widePaneWidth = Math.max(MIN_WIDE_PANE_WIDTH, Math.round(px));
		},
		setCanvasBackground(id: string, value?: string) {
			this.canvasBackground = id;
			if (value === undefined) return;
			if (id === 'color') this.canvasBackgroundColor = value;
			else if (id === 'custom') this.canvasBackgroundImage = value;
		},
		setModuleBevel(value: number) {
			this.moduleBevel = clamp(value, 0, DEFAULT_MODULE_BEVEL * 3);
		},
		setModuleCornerRadius(value: number) {
			this.moduleCornerRadius = clamp(value, 0, MAX_MODULE_CORNER_RADIUS);
		},
		setShowModuleGraphics(value: boolean) {
			this.showModuleGraphics = value;
		},
		resetCanvasZoom() {
			this.canvasZoom = 1;
		},
	},
	persist: {
		// Restored state bypasses the setters; re-clamp values whose range has shrunk.
		afterRestore: ({ store }) => {
			store.setCableGravity(store.cableGravity);
			store.setCableThickness(store.cableThickness);
			store.setKnobSensitivity(store.knobSensitivity);
			store.setComputerKeyboardBase(store.computerKeyboardBase);
			// Renamed from blocksFolder: keep a folder chosen under the old name.
			const state = store.$state as { blocksFolder?: string };
			if (state.blocksFolder && !store.libraryFolder) store.setLibraryFolder(state.blocksFolder);
			delete state.blocksFolder;
			// Replaced by the Mini Mutator being an item of the editable toolbars (only in saves from before them).
			const old = store.$state as { showMiniMutator?: boolean };
			const hideMiniMutator = old.showMiniMutator === false;
			delete old.showMiniMutator;
			// Drop items that no longer exist; a bar missing from an old save gets its default.
			const saved = store.toolbarLayouts as Partial<Record<ToolbarLayoutKey, string[]>>;
			for (const key of Object.keys(DEFAULT_TOOLBAR_LAYOUTS) as ToolbarLayoutKey[]) {
				const ids = saved[key] ? validLayout(key, saved[key]) : [...DEFAULT_TOOLBAR_LAYOUTS[key]];
				store.toolbarLayouts[key] = hideMiniMutator ? ids.filter((id) => id !== 'miniMutator') : ids;
			}
		},
	},
});
