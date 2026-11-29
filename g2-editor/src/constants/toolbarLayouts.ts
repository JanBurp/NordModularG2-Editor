import { PANE_TAB_OPTIONS } from './ui';

// User-editable toolbars (right-click a bar → Edit Toolbar…). A layout is the ordered list of the VISIBLE item ids;
// spacers are 'space:<n>' (fixed gap) and 'flex:<n>' (pushes the items after it to the right).
export type ToolbarLayoutKey = 'classic' | 'compact' | 'patch' | 'status';

const EXTENDED_ITEMS: Record<string, string> = {
	undoNewInit: 'Undo / New / Init',
	modulePicker: 'Module Picker',
	paramPages: 'Parameter Pages',
	loadMeter: 'Load Meter',
	loadMeterBars: 'Load Meter (narrow)',
	miniMutator: 'Mini Mutator',
	patchAdjuster: 'Patch Adjuster',
	seqAdjuster: 'Sequencer Adjuster',
	morphGroups: 'Morph Groups',
};

// id → label of every item a bar can show, in the dialog's order for the unchecked ones
export const TOOLBAR_ITEMS: Record<ToolbarLayoutKey, Record<string, string>> = {
	classic: EXTENDED_ITEMS,
	compact: EXTENDED_ITEMS,
	patch: {
		patchName: 'Patch Name',
		category: 'Category',
		voiceMode: 'Voice Mode',
		variations: 'Variations',
		colorPicker: 'Module Color',
		cableVisibility: 'Cable Visibility',
		patchLevel: 'Patch Level',
		loadMeterSmall: 'Load Meter (small)',
		miniMutatorRow: 'Mini Mutator (one row)',
	},
	status: Object.fromEntries(PANE_TAB_OPTIONS.map((o) => [o.value, o.label])),
};

export const DEFAULT_TOOLBAR_LAYOUTS: Record<ToolbarLayoutKey, string[]> = {
	classic: ['undoNewInit', 'modulePicker', 'loadMeter', 'miniMutator', 'morphGroups'],
	compact: ['undoNewInit', 'paramPages', 'loadMeter', 'morphGroups'],
	patch: ['patchName', 'category', 'voiceMode', 'variations', 'colorPicker', 'cableVisibility', 'flex:0', 'patchLevel'],
	status: ['browser', 'modules', 'midicc', 'overview', 'text'],
};

export const isSpacer = (id: string) => id.startsWith('space:') || id.startsWith('flex:');

// The item at `from` moved to index `to` (a new array).
export function moveItem(ids: string[], from: number, to: number): string[] {
	const out = [...ids];
	out.splice(to, 0, ...out.splice(from, 1));
	return out;
}

// `kind:<n>` with n one higher than any spacer id already in the layout.
export function newSpacerId(ids: string[], kind: 'space' | 'flex'): string {
	const n = Math.max(-1, ...ids.filter(isSpacer).map((id) => Number(id.split(':')[1]))) + 1;
	return `${kind}:${n}`;
}

// Saved layouts keep only ids that still exist (spacers always do).
export const validLayout = (key: ToolbarLayoutKey, ids: string[]) => ids.filter((id) => isSpacer(id) || id in TOOLBAR_ITEMS[key]);
