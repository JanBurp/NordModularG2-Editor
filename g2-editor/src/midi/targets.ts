// Copyright (C) 2026 Jan den Besten
// SPDX-License-Identifier: AGPL-3.0-or-later

// What a MIDI controller can drive in the editor. Every target only calls existing editor actions,
// so a controller does exactly what the matching mouse/keyboard action does.

import { computed } from 'vue';
import { SLOT_LABELS } from '@/constants';
import { useDeviceStore } from '@/store/device';
import { useMutatorStore } from '@/store/mutator';
import { usePatchAdjusterStore } from '@/store/patchAdjuster';
import { useSeqAdjusterStore } from '@/store/seqAdjuster';
import { useUiStore } from '@/store/ui';
import { useSettingsStore } from '@/store/settings';
import { useCableVisibility } from '@/composables/useCableVisibility';
import { applyAssignedParam, readAssignedParam, type ParamLocation } from '@/store/assignedParam';
import { useParamPageCells } from '@/composables/useParamPageCells';
import { useValueHint } from '@/composables/useValueHint';
import { keyTargetKnob } from '@/composables/useKeyTargetKnob';
import { PATCH_MORPH_MODULE_ID } from '@/parser/constants';
import { MORPH_NAMES, PATCH_PARAM_KEYS, PATCH_PARAM_MAX, patchParamSection, type PatchParamVariation } from '@/types/patch';
import { KNOBS_PER_PAGE, PAGE_LETTERS } from '@/renderer/paramPages';
import { ADJUSTER_KNOBS } from '@/renderer/patchAdjusterMap';
import { SEQ_KNOBS, SEQ_ROW1, SEQ_ROW2 } from '@/renderer/seqAdjuster';
import { clamp } from '@/utils/math';

type Value = { value: number; max: number };

interface TargetBase {
	id: string;
	group: string;
	label: string;
}
// A knob/fader target: 0..max. `identity` changes when the knob starts controlling something
// else (focus moved, other page), which resets soft takeover.
export interface ContinuousTarget extends TargetBase {
	kind: 'continuous';
	get: () => Value | null;
	set: (value: number) => void;
	identity: () => string;
}
// A button target. `on` drives the controller's LED, if any.
interface ButtonTarget extends TargetBase {
	kind: 'button';
	press: (down: boolean) => void;
	on?: () => boolean;
}
export type MidiTarget = ContinuousTarget | ButtonTarget;

// Actions that live in App.vue's composables rather than in a store.
export interface TargetContext {
	selectSlot: (index: number) => void;
	cycleSlot: (direction: 1 | -1) => void;
	selectVariation: (index: number) => void;
	navigateModule: (key: 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight') => void;
	navigateParam: (direction: 1 | -1) => void;
	undo: () => void;
	redo: () => void;
}

const VARIATIONS = 8;
const BANKS = 3;
const BPM_MIN = 30;
const BPM_MAX = 240;
const OCT_MIN = -2;
const OCT_MAX = 2;
const ZOOM_MIN = 0.25; // settings.setCanvasZoom's range
const ZOOM_MAX = 3;
const ZOOM_STEP = 0.05;

const PATCH_SETTING_LABELS: Partial<Record<keyof PatchParamVariation, string>> = {
	glide: 'Glide type',
	glideTime: 'Glide time',
	bend: 'Bend on/off',
	semi: 'Bend range',
	vibrato: 'Vibrato source',
	cents: 'Vibrato depth',
	rate: 'Vibrato rate',
	arpeggiator: 'Arpeggiator on/off',
	arpTime: 'Arp time',
	arpType: 'Arp mode',
	octaves: 'Arp octaves',
	octaveShift: 'Octave shift',
	sustain: 'Sustain pedal',
};

// A press-only button.
// The order of the groups in the Settings assignments table.
const GROUP_ORDER = [
	'Patch',
	'Clock',
	'Global',
	'Focus',
	'Morph',
	'Parameter Pages',
	'Slots',
	'Variations',
	'Patch Settings',
	'Adjuster',
	'Sequencer Adjuster',
	'Mini Mutator',
	'Mutator',
	'Editor',
];

const button = (id: string, group: string, label: string, action: () => unknown, on?: () => boolean): ButtonTarget => ({
	id,
	group,
	label,
	kind: 'button',
	press: (down) => down && void action(),
	on,
});

export function buildTargets(ctx: TargetContext): MidiTarget[] {
	const ui = useUiStore();
	const device = useDeviceStore();
	const mutator = useMutatorStore();
	const adjuster = usePatchAdjusterStore();
	const seq = useSeqAdjusterStore();
	const pages = useParamPageCells();
	const valueHint = useValueHint();
	const settings = useSettingsStore();
	const cables = useCableVisibility();

	const where = () => `${ui.slotInFocus}:${ui.variation}`;

	// A param of the focused slot, at location 2 (patch settings) or a module param.
	const patchTarget = (id: string, group: string, label: string, module: number, param: number): ContinuousTarget => ({
		id,
		group,
		label,
		kind: 'continuous',
		get: () => readAssignedParam(ui.slotInFocus, ui.variation, 2, module, param),
		set: (v) => applyAssignedParam(ui.slotInFocus, ui.variation, 2, module, param, v),
		identity: where,
	});

	const targets: MidiTarget[] = [];

	// Focused parameter: the arrow keys' target, a toolbar knob or Overview cell (it takes the keys first, see useKeyTargetKnob.ts) or a canvas param.
	targets.push({
		id: 'focus',
		group: 'Focus',
		label: 'Focused parameter',
		kind: 'continuous',
		get: () => {
			if (keyTargetKnob.value) return keyTargetKnob.value.get();
			const t = ui.keyTargetParam;
			return t ? readAssignedParam(ui.slotInFocus, ui.variation, t.area === 'va' ? 1 : 0, t.moduleId, t.paramIndex) : null;
		},
		set: (v) => {
			if (keyTargetKnob.value) return keyTargetKnob.value.change(v);
			const t = ui.keyTargetParam;
			if (!t) return;
			applyAssignedParam(ui.slotInFocus, ui.variation, t.area === 'va' ? 1 : 0, t.moduleId, t.paramIndex, v);
			valueHint.changed({ moduleIndex: t.moduleId, paramIndex: t.paramIndex, area: t.area });
		},
		identity: () => {
			if (keyTargetKnob.value) return `${where()}:knob:${keyTargetKnob.value.id}`;
			const t = ui.keyTargetParam;
			return t ? `${where()}:${t.area}:${t.moduleId}:${t.paramIndex}` : '';
		},
	});
	targets.push(
		button('navParamNext', 'Focus', 'Next parameter', () => ctx.navigateParam(1)),
		button('navParamPrev', 'Focus', 'Previous parameter', () => ctx.navigateParam(-1)),
		button('navModuleUp', 'Focus', 'Module up', () => ctx.navigateModule('ArrowUp')),
		button('navModuleDown', 'Focus', 'Module down', () => ctx.navigateModule('ArrowDown')),
		button('navModuleLeft', 'Focus', 'Module left', () => ctx.navigateModule('ArrowLeft')),
		button('navModuleRight', 'Focus', 'Module right', () => ctx.navigateModule('ArrowRight')),
	);

	// Morph Groups.
	MORPH_NAMES.forEach((name, i) => targets.push(patchTarget(`morph:${i}`, 'Morph', `Morph ${i + 1} (${name})`, PATCH_MORPH_MODULE_ID, i)));

	// Parameter Pages: the 8 knobs and buttons of the page on display.
	const cells = computed(() =>
		ui.globalPagesActive
			? pages.buildPageCells(ui.selectedGlobalParamBank, ui.displayedGlobalParamPage)
			: pages.buildPageCells(ui.selectedParamBank, ui.displayedParamPage),
	);
	for (let k = 0; k < KNOBS_PER_PAGE; k++) {
		targets.push({
			id: `pageKnob:${k}`,
			group: 'Parameter Pages',
			label: `Page knob ${k + 1}`,
			kind: 'continuous',
			get: () => {
				const a = cells.value[k]?.assignment;
				if (!a || ('isLed' in a && a.isLed)) return null;
				return readAssignedParam(pages.assignmentSlot(a), ui.variation, a.location as ParamLocation, a.moduleIndex, a.paramIndex);
			},
			set: (v) => {
				const a = cells.value[k]?.assignment;
				if (a) applyAssignedParam(pages.assignmentSlot(a), ui.variation, a.location as ParamLocation, a.moduleIndex, a.paramIndex, v);
			},
			identity: () => {
				const c = cells.value[k];
				const a = c?.assignment;
				return a ? `${where()}:${c.slotIndex}:${pages.assignmentSlot(a)}:${a.location}:${a.moduleIndex}:${a.paramIndex}` : '';
			},
		});
	}
	for (let k = 0; k < KNOBS_PER_PAGE; k++) {
		targets.push({
			id: `pageButton:${k}`,
			group: 'Parameter Pages',
			label: `Page button ${k + 1}`,
			kind: 'button',
			press: (down) => {
				const c = cells.value[k];
				if (c) pages.pressCellButton(c, down);
			},
			on: () => {
				const c = cells.value[k];
				return !!c?.hasButton && c.buttonValue > c.buttonLow;
			},
		});
	}
	const bank = () => (ui.globalPagesActive ? ui.selectedGlobalParamBank : ui.selectedParamBank);
	const page = () => (ui.globalPagesActive ? ui.displayedGlobalParamPage : ui.displayedParamPage);
	for (let b = 0; b < BANKS; b++)
		targets.push(
			button(
				`bank:${b}`,
				'Parameter Pages',
				`Bank ${b + 1}`,
				() => pages.selectBank(b),
				() => bank() === b,
			),
		);
	PAGE_LETTERS.forEach((letter, p) =>
		targets.push(
			button(
				`page:${p}`,
				'Parameter Pages',
				`Page ${letter}`,
				() => pages.selectPage(p),
				() => page() === p,
			),
		),
	);
	targets.push(
		button('bankNext', 'Parameter Pages', 'Next bank', () => pages.selectBank((bank() + 1) % BANKS)),
		button('bankPrev', 'Parameter Pages', 'Previous bank', () => pages.selectBank((bank() + BANKS - 1) % BANKS)),
		button('pageNext', 'Parameter Pages', 'Next page', () => pages.selectPage((page() + 1) % PAGE_LETTERS.length)),
		button('pagePrev', 'Parameter Pages', 'Previous page', () => pages.selectPage((page() + PAGE_LETTERS.length - 1) % PAGE_LETTERS.length)),
		button(
			'globalPages',
			'Parameter Pages',
			'Global pages on/off',
			() => pages.toggleGlobalPages(),
			() => ui.globalPagesActive,
		),
	);

	// Slots and variations.
	SLOT_LABELS.forEach((label, i) =>
		targets.push(
			button(
				`slot:${i}`,
				'Slots',
				`Slot ${label}`,
				() => ctx.selectSlot(i),
				() => ui.slotInFocus === label,
			),
		),
	);
	targets.push(
		button('slotNext', 'Slots', 'Next slot', () => ctx.cycleSlot(1)),
		button('slotPrev', 'Slots', 'Previous slot', () => ctx.cycleSlot(-1)),
	);
	for (let v = 0; v < VARIATIONS; v++) {
		targets.push(
			button(
				`variation:${v}`,
				'Variations',
				`Variation ${v + 1}`,
				() => ctx.selectVariation(v),
				() => ui.variation === v,
			),
		);
	}
	targets.push(
		button('variationNext', 'Variations', 'Next variation', () => ctx.selectVariation((ui.variation + 1) % VARIATIONS)),
		button('variationPrev', 'Variations', 'Previous variation', () => ctx.selectVariation((ui.variation + VARIATIONS - 1) % VARIATIONS)),
	);

	// Patch Adjuster (focused slot/variation), the knobs of the Mutator pane. 0..127, centre 64.
	for (const { knob, label } of ADJUSTER_KNOBS)
		targets.push({
			id: `adjuster:${knob}`,
			group: 'Adjuster',
			label,
			kind: 'continuous',
			get: () => ({ value: adjuster.knobs[knob], max: 127 }),
			set: (v) => adjuster.setKnob(knob, v),
			identity: where,
		});

	// Sequencer Adjuster (focused slot/variation), the knobs and event-row checkboxes of its pane. 0..127.
	for (const { knob, label } of SEQ_KNOBS)
		targets.push({
			id: `seqAdjuster:${knob}`,
			group: 'Sequencer Adjuster',
			label,
			kind: 'continuous',
			get: () => ({ value: seq.knobs[knob], max: 127 }),
			set: (v) => seq.setKnob(knob, v),
			identity: where,
		});
	[SEQ_ROW1, SEQ_ROW2].forEach((bit, i) =>
		targets.push(
			button(
				`seqAdjuster:row${i + 1}`,
				'Sequencer Adjuster',
				`Event row ${i + 1}`,
				() => seq.setRows(seq.rows ^ bit),
				() => (seq.rows & bit) !== 0,
			),
		),
	);

	// Patch Mutator (focused slot), the same actions as its pane. Knobs 0..127 like the pane's knobs.
	const mutatorKnob = (id: string, label: string, get: () => number, set: (v: number) => void, group = 'Mutator'): ContinuousTarget => ({
		id: `${group === 'Mutator' ? 'mutator' : 'miniMutator'}:${id}`,
		group,
		label,
		kind: 'continuous',
		get: () => ({ value: Math.round(get() * 127), max: 127 }),
		set: (v) => set(v / 127),
		identity: () => `${ui.slotInFocus}`,
	});

	// Mini Mutator (focused slot/variation): rewrites the current variation in place, like its toolbar item.
	targets.push(
		button('miniMutate', 'Mini Mutator', 'Mutate', () => mutator.mutateCurrent('mutate')),
		button('miniRandomize', 'Mini Mutator', 'Randomize', () => mutator.mutateCurrent('randomize')),
		mutatorKnob(
			'prob',
			'Probability',
			() => mutator.current.prob,
			(v) => mutator.setProb(v),
			'Mini Mutator',
		),
	);
	const MUTATOR_BOXES = ['Mother', 'Child 1', 'Child 2', 'Child 3', 'Child 4', 'Child 5', 'Child 6', 'Father'];
	const boxRef = (n: number) => (n === 0 ? { kind: 'mother', index: 0 } : n === 7 ? { kind: 'father', index: 0 } : { kind: 'child', index: n - 1 });
	targets.push(
		button('mutatorMutate', 'Mutator', 'Mutate', () => mutator.mutate()),
		button('mutatorRandomize', 'Mutator', 'Randomize', () => mutator.randomize()),
		button('mutatorInterpolate', 'Mutator', 'Interpolate', () => mutator.breed('interpolate')),
		button('mutatorCross', 'Mutator', 'Cross', () => mutator.breed('cross')),
		mutatorKnob(
			'prob',
			'Probability',
			() => mutator.current.prob,
			(v) => mutator.setProb(v),
		),
		mutatorKnob(
			'range',
			'Range',
			() => mutator.current.range / 0.5,
			(v) => mutator.setRange(v * 0.5),
		),
		mutatorKnob(
			'cross',
			'Cross amount',
			() => mutator.current.cross,
			(v) => mutator.setCross(v),
		),
		button(
			'mutatorLink',
			'Mutator',
			'Link on/off',
			() => mutator.toggleLink(),
			() => mutator.current.link,
		),
		...MUTATOR_BOXES.map((name, n) =>
			button(
				`mutatorBox:${n}`,
				'Mutator',
				`Audition ${name}`,
				() => mutator.focusNumber(n + 1),
				() => mutator.focus?.kind === boxRef(n).kind && mutator.focus.index === boxRef(n).index,
			),
		),
		button('mutatorToMother', 'Mutator', 'Focused sound to Mother', () => mutator.assignParent('mother')),
		button('mutatorToFather', 'Mutator', 'Focused sound to Father', () => mutator.assignParent('father')),
		button('mutatorStore', 'Mutator', 'Store focused sound', () => mutator.storeFocused()),
	);

	// Patch level and settings (focused slot).
	const vol = patchParamSection('patchVol')!;
	const mute = patchParamSection('activeMuted')!;
	targets.push(patchTarget('patchVol', 'Patch', 'Patch volume', vol.section, vol.local));
	targets.push(
		button(
			'patchMute',
			'Patch',
			'Patch mute on/off',
			() => {
				const r = readAssignedParam(ui.slotInFocus, ui.variation, 2, mute.section, mute.local);
				if (r) applyAssignedParam(ui.slotInFocus, ui.variation, 2, mute.section, mute.local, r.value ? 0 : 1);
			},
			() => !!readAssignedParam(ui.slotInFocus, ui.variation, 2, mute.section, mute.local)?.value,
		),
	);
	for (const key of PATCH_PARAM_KEYS) {
		const label = PATCH_SETTING_LABELS[key];
		const at = patchParamSection(key);
		if (label && at && PATCH_PARAM_MAX[key] !== undefined) targets.push(patchTarget(`patch:${key}`, 'Patch Settings', label, at.section, at.local));
	}

	// Master clock and global settings.
	targets.push({
		id: 'bpm',
		group: 'Clock',
		label: 'Tempo (BPM)',
		kind: 'continuous',
		get: () => (device.device ? { value: clamp(device.bpm, BPM_MIN, BPM_MAX) - BPM_MIN, max: BPM_MAX - BPM_MIN } : null),
		set: (v) => void device.setBpm(v + BPM_MIN),
		identity: () => 'bpm',
	});
	const octave = () => device.device?.globalOctaveShift ?? 0;
	targets.push(
		button(
			'clockRun',
			'Clock',
			'Clock run/stop',
			() => device.setClockRunning(!device.clockRunning),
			() => device.clockRunning,
		),
		button('octaveUp', 'Global', 'Global octave up', () => device.setGlobalOctaveShift(Math.min(octave() + 1, OCT_MAX))),
		button('octaveDown', 'Global', 'Global octave down', () => device.setGlobalOctaveShift(Math.max(octave() - 1, OCT_MIN))),
		button(
			'octaveActive',
			'Global',
			'Global octave shift on/off',
			() => device.setGlobalOctaveShiftActive(!device.device?.globalOctaveShiftActive),
			() => !!device.device?.globalOctaveShiftActive,
		),
		button(
			'perfMode',
			'Global',
			'Patch/Performance mode',
			() => device.togglePerfMode(),
			() => device.isHardwarePerformanceMode,
		),
	);

	// Editor.
	targets.push(
		button('undo', 'Editor', 'Undo', () => ctx.undo()),
		button('redo', 'Editor', 'Redo', () => ctx.redo()),
		{
			id: 'zoom',
			group: 'Editor',
			label: 'Zoom',
			kind: 'continuous',
			get: () => ({ value: Math.round((settings.canvasZoom - ZOOM_MIN) / ZOOM_STEP), max: Math.round((ZOOM_MAX - ZOOM_MIN) / ZOOM_STEP) }),
			set: (v) => settings.setCanvasZoom(ZOOM_MIN + v * ZOOM_STEP),
			identity: () => 'zoom',
		},
		button('zoomIn', 'Editor', 'Zoom in', () => settings.zoomIn()),
		button('zoomOut', 'Editor', 'Zoom out', () => settings.zoomOut()),
		button('zoomReset', 'Editor', 'Zoom reset', () => settings.resetCanvasZoom()),
		button(
			'cablesShowHide',
			'Editor',
			'Show/hide cables',
			() => cables.toggleShowHideAll(),
			() => cables.allCablesVisible.value,
		),
		button('cablesShake', 'Editor', 'Shake cables', () => ui.shakeCables()),
		...(
			[
				[1, 'Voice'],
				[2, 'Split'],
				[0, 'FX'],
			] as const
		).map(([mode, name]) =>
			button(
				`area:${name.toLowerCase()}`,
				'Editor',
				`Area: ${name}`,
				() => ui.setAreaMode(mode),
				() => ui.area === mode,
			),
		),
	);

	// Stable sort: the targets keep their order within a group.
	return targets.sort((x, y) => GROUP_ORDER.indexOf(x.group) - GROUP_ORDER.indexOf(y.group));
}
