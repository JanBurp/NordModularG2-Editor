import type { DeviceStatus } from '../store/device';

export type SlotLabel = 'A' | 'B' | 'C' | 'D';

export type NativeEditCommand = 'cut' | 'copy' | 'paste' | 'selectAll' | 'delete' | 'undo' | 'redo';

export type MenuAction =
	| 'new-patch'
	| 'new-performance'
	| 'new-to-A'
	| 'new-to-B'
	| 'new-to-C'
	| 'new-to-D'
	| 'open'
	| 'open-performance'
	| 'open-to-A'
	| 'open-to-B'
	| 'open-to-C'
	| 'open-to-D'
	| 'save'
	| 'save-as'
	| 'save-all'
	| 'save-from-A'
	| 'save-from-B'
	| 'save-from-C'
	| 'save-from-D'
	| 'save-init-1'
	| 'save-init-2'
	| 'delete'
	| 'delete-unused-modules'
	| 'delete-unused-cables'
	| 'select-all'
	| 'paste-params'
	| 'toggle-modules'
	| 'toggle-library'
	| 'save-to-library'
	| 'toggle-browser'
	| 'toggle-settings'
	| 'toggle-svg-viewer'
	| 'toggle-keyboard'
	| 'toggle-meter-graph'
	| 'toggle-patch-mutator'
	| 'toggle-bank-organizer'
	| 'area-voice'
	| 'area-fx'
	| 'area-split'
	| 'toggle-status-bar'
	| 'slot-A'
	| 'slot-B'
	| 'slot-C'
	| 'slot-D'
	| 'variation-1'
	| 'variation-2'
	| 'variation-3'
	| 'variation-4'
	| 'variation-5'
	| 'variation-6'
	| 'variation-7'
	| 'variation-8'
	| 'show-module-help'
	| 'undo'
	| 'redo'
	| 'zoom-in'
	| 'zoom-out'
	| 'zoom-reset'
	| 'open-patch-settings'
	| 'open-performance-settings'
	| 'open-synth-settings'
	| 'open-midi-settings'
	| 'download-to-slot'
	| 'download-performance'
	| 'upload-active-slot'
	| 'store-in-synth'
	| 'bank-upload'
	| 'bank-download'
	| 'send-controller-snapshot'
	| 'dump-one'
	| 'toggle-search-replace';

// What a device view reports about itself, for the device groups in every toolbar (see electron/main.ts).
export interface DeviceSummary {
	name: string | null;
	status: DeviceStatus;
	perfMode: boolean;
	selectedSlot: number | null;
	slotsActive: boolean[];
	slotsKeyed: boolean[];
}

export interface ConnectedDeviceInfo extends DeviceSummary {
	viewId: number;
	detached: boolean;
	active: boolean; // the view MIDI controllers drive (last focused)
}

// A toolbar button clicked in another device's group, run in that device's view.
export type DeviceAction = { kind: 'slot'; slot: number; mod: 'none' | 'shift' | 'ctrl' } | { kind: 'perf'; shift: boolean };

export interface MenuState {
	connected: boolean;
	canUndo: boolean;
	canRedo: boolean;
	hasSelection: boolean;
	canCopyToVariations: boolean; // a selection, and not auditioning in the Patch Mutator
	hasClipboard: boolean;
	canPasteParams: boolean;
	hasCurrentPatch: boolean;
	hasPerformanceContext: boolean;
	isPerformanceMode: boolean;
	showStatusBar: boolean;
}

export interface SlotInfo {
	slot: SlotLabel;
	bank: number;
	patch: number;
	name: string;
	active: boolean;
	key: boolean;
	hold: boolean;
	range: { lower: number; upper: number };
	midiChannel?: number; // 0x11 slot byte 7 (official SetMidiChannel), 0-based; 16 = off
}

export interface Slots {
	A: SlotInfo | null;
	B: SlotInfo | null;
	C: SlotInfo | null;
	D: SlotInfo | null;
}

export interface PerformanceData {
	name: string;
	focus: string;
	rangeEnable: boolean;
	bpm: number;
	clockRunning: boolean;
	knobSourceGlobal?: boolean; // Parameter Pages source: false = Patch, true = Global (SHIFT+GLOBAL)
	category?: number; // 0x11 header byte 0, patch category table (0-15)
	clockKbdTrig?: boolean; // 0x11 header byte 4 (a bool in the official reader; name from G2Alike)
}

export interface Device {
	synthName: string;
	virtual?: boolean; // the virtual G2 (daemon --virtual): the G2Alike sound engine, no USB
	mode: string;
	perfBank: number;
	perfLoc: number;
	memProtect: boolean;
	globalOctaveShiftActive: boolean;
	globalOctaveShift: number;
	performance: PerformanceData | null;
	slots: SlotInfo[];
	midi: {
		slots: { A: number; B: number; C: number; D: number; global: number };
		sysex: number;
		local: boolean;
		prgch: number;
		ctrlsRecv: boolean;
		ctrlsSend: boolean;
		clkse: boolean;
		clkre: boolean;
	};
	tuning: { semi: number; cent: number };
	pedal: { polarity: boolean; gain: number };
}

export interface ParamDefinition {
	names?: string[];
	width?: number;
	height?: number;
	low: number;
	high: number;
	def: number;
	defin?: string[];
	comments?: string;
	mode?: string;
	bmp?: string;
	w?: number;
	maskh?: number;
	rows?: number;
	img?: string;
	h?: number;
	imgShift?: [number, number]; // [dx, dy] to centre img frames in a box larger/smaller than the frame
	trigger?: boolean;
	graph?: boolean | string;
}

export interface ModuleJack {
	name: string;
	colour: string;
	x: number;
	y: number;
}

export type {
	ModuleInstance,
	ModuleParam,
	ModuleMode,
	ModuleInput,
	ModuleOutput,
	ModulePage,
	ModuleDefinition,
	JackDragInfo,
	VisualElement,
	ParamLabel,
} from './module';
export type {
	Patch,
	Area,
	Cable,
	PatchDescription,
	PatchParamVariation,
	VariationState,
	MidiCCAssignment,
	MorphAssignment,
	ParamPageAssignment,
	GlobalParamPageAssignment,
} from './patch';
export { NUM_VARIATIONS } from './patch';
export type { CliService } from './cli';

export interface ContextMenuSwatch {
	color: string;
	image?: string; // drawn over the colour, tiled at its own size
	label?: string; // text inside the swatch
	title?: string; // tooltip
	action: () => void;
	fullWidth?: boolean;
}

export interface ContextMenuItem {
	type?: 'item' | 'separator' | 'swatches' | 'header'; // header: a muted section title
	label?: string;
	hint?: string; // dimmed text after the label
	icon?: string;
	disabled?: boolean;
	action?: () => void;
	children?: ContextMenuItem[];
	swatches?: ContextMenuSwatch[];
	bgColor?: string;
}
