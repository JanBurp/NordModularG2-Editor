<template>
	<div class="flex flex-col h-full overflow-hidden text-xs text-content-primary bg-surface-0">
		<!-- Button row (same buttons as the original editor's Parameter Overview window). A narrow panel puts the View
		     group on its own row; the spacer stays on the first row, so every wrapped row is left-aligned. -->
		<div class="flex flex-wrap gap-1 p-2 border-b border-line-default shrink-0">
			<div class="flex gap-1">
				<Button variant="default" size="small" :disabled="midiTargets.every((t) => ccFor(t) !== undefined)" @click="assignMidi">Assign MIDI</Button>
				<Button variant="default" size="small" :disabled="midiTargets.every((t) => ccFor(t) === undefined)" @click="clearMidi">Clear MIDI</Button>
			</div>
			<div class="flex-1" />
			<div class="flex flex-wrap gap-1">
				<Button variant="toggle" size="small" :active="viewMidi" @click="viewMidi = !viewMidi">View MIDI</Button>
				<Button
					variant="toggle"
					size="small"
					:active="settings.overviewShowValues"
					data-testid="overview-show-values"
					@click="settings.overviewShowValues = !settings.overviewShowValues"
					>Show Values</Button
				>
				<Button variant="toggle" size="small" :active="viewButtons" @click="viewButtons = !viewButtons">View Buttons</Button>
				<Button variant="toggle" size="small" :active="uiStore.globalPagesActive" @click="toggleGlobalPages()">Global Pages</Button>
			</div>
		</div>

		<!-- Pages A-E, each with banks 1-3 of 8 knobs, always 8 per line. Responsive on the side panel's width
		     (@container in SidePanel): from 520px the original editor's layout; narrower drops the bank numbers
		     and tightens the gaps, below 420px also the paddings; narrower still only shrinks the cells ("OscWav…"). -->
		<div ref="listRef" class="flex-1 overflow-y-auto select-none flex flex-col p-1 gap-1.5 @[420px]:p-2 @[420px]:gap-2">
			<div v-for="(letter, page) in PAGE_LETTERS" :key="letter">
				<div class="mb-0.5">
					<span class="text-content-muted mr-1">{{ letter }}</span>
					<span class="text-content-secondary">{{ PAGE_NAMES[page] }}</span>
				</div>
				<div class="border border-line-default rounded-xs flex flex-col p-0.5 gap-0.5 @[420px]:px-1.5 @[420px]:py-1 @[520px]:gap-1">
					<div v-for="bank in BANK_COUNT" :key="bank" class="flex items-end @[520px]:gap-1.5">
						<span class="hidden @[520px]:inline w-2 text-content-muted pb-0.5">{{ bank }}</span>
						<div class="flex-1 min-w-0 grid grid-cols-4 gap-0.5 @[520px]:gap-2">
							<div v-for="pair in 4" :key="pair" class="min-w-0 grid grid-cols-2 gap-px @[520px]:gap-1">
								<ParamOverviewCell
									v-for="cell in pages[page][bank - 1].slice((pair - 1) * 2, pair * 2)"
									:key="cell.slotIndex"
									:cell="cell"
									:text="displayText(cell)"
									:value-text="settings.overviewShowValues ? valueText(cell) : undefined"
									:show-meter="!!cell.assignment?.isLed && !viewMidi && !viewButtons"
									:target="editTarget(cell)"
									:focused="focusedSlot === cell.slotIndex"
									class="cursor-grab"
									:data-cell-slot="cell.slotIndex"
									:data-cell-global="uiStore.globalPagesActive ? '' : undefined"
									:draggable="altHeld"
									@change="(v: number) => setCellValue(cell.assignment!, v, editTarget(cell)!.paramIndex)"
									@focus="(on: boolean) => onCellFocus(cell, on)"
									@dragstart="onKnobDragStart(cell, $event)"
									@dragover.prevent
									@drop.prevent="onKnobDrop(cell, $event)"
									@contextmenu.prevent="onCellContextMenu(cell, $event)"
									@mouseenter="showHint(editTarget(cell) ? 'paramOverviewCell' : 'paramPageCell')"
									@mouseleave="clearHint"
								/>
							</div>
						</div>
					</div>
				</div>
			</div>
		</div>
	</div>
</template>

<script setup lang="ts">
	import { ref, computed, onMounted, onUnmounted, watch } from 'vue';
	import Button from '../toolbar/Button.vue';
	import ParamOverviewCell from './ParamOverviewCell.vue';
	import { useSlotsStore } from '../../store/slots';
	import { useUiStore } from '../../store/ui';
	import { useSettingsStore } from '../../store/settings';
	import { useAltHeld } from '../../composables/useParamPageAssign';
	import { useParamPageCells, BLANK, type Cell, type EditTarget, type PageAssignment } from '../../composables/useParamPageCells';
	import { isFormField } from '../../utils/focus';
	import { useStatusHint } from '../../composables/useStatusHint';
	import { PAGE_LETTERS, PAGE_NAMES, BANK_COUNT, KNOBS_PER_PAGE, knobMapParams } from '../../renderer/paramPages';
	import type { SlotLabel } from '../../types';

	const slotsStore = useSlotsStore();
	const uiStore = useUiStore();
	const settings = useSettingsStore();
	const { altHeld } = useAltHeld();
	const { showHint, clearHint } = useStatusHint();
	const {
		assignmentSlot,
		resolveModule,
		buttonParamIndexFor,
		currentAssignments,
		buildPageCells,
		toggleGlobalPages,
		setCellValue,
		onCellContextMenu,
		onKnobDragStart,
		onKnobDrop,
	} = useParamPageCells();

	const viewMidi = ref(false);
	const viewButtons = ref(false);

	// pages[page][bank] = the 8 cells of that page/bank row
	const pages = computed(() => PAGE_LETTERS.map((_, page) => Array.from({ length: BANK_COUNT }, (_, bank) => buildPageCells(bank, page))));

	type ParamTarget = { slot: SlotLabel; location: 0 | 1 | 2; moduleIndex: number; paramIndex: number };

	function ccFor(t: ParamTarget): number | undefined {
		return slotsStore.slots[t.slot].controllers.find((c) => c.location === t.location && c.moduleIndex === t.moduleIndex && c.paramIndex === t.paramIndex)
			?.cc;
	}

	// The CC on the knob (or, under View Buttons, the button) param
	function ccText(cell: Cell, a: PageAssignment): string {
		if (a.isLed) return BLANK;
		const paramIndex = viewButtons.value ? cell.buttonParamIndex : a.paramIndex;
		const cc = ccFor({ slot: assignmentSlot(a), location: a.location, moduleIndex: a.moduleIndex, paramIndex });
		return cc === undefined ? '---' : `CC# ${cc}`;
	}

	// First line: the param name, or its CC under View MIDI (with Show Values the CC goes on the value line instead)
	function displayText(cell: Cell): string {
		const a = cell.assignment;
		if (!a) return BLANK;
		if (viewButtons.value && !cell.hasButton) return BLANK;
		if (viewMidi.value && !settings.overviewShowValues) return ccText(cell, a);
		return viewButtons.value ? cell.buttonLabel : cell.paramLabel;
	}

	// Second line (settings.overviewShowValues): the knob's value, or the button's under View Buttons, or the CC under View MIDI
	function valueText(cell: Cell): string {
		const a = cell.assignment;
		if (!a || (viewButtons.value && !cell.hasButton)) return BLANK;
		if (viewMidi.value) return ccText(cell, a);
		if (a.isLed) return BLANK;
		return viewButtons.value ? cell.buttonValueLabel : cell.valueLabel;
	}

	// What the mouse, arrow keys and MIDI "Focused parameter" change: the knob shown, or under View Buttons
	// its button (double-click: the button's lowest value). Only with Show Values; nothing under View MIDI, on a meter,
	// or on a momentary trigger button (pressCellButton's 1→0 pulse; a drag would leave it at 1).
	function editTarget(cell: Cell): EditTarget | null {
		const a = cell.assignment;
		if (!a || a.isLed || viewMidi.value || !settings.overviewShowValues) return null;
		if (viewButtons.value) {
			if (!cell.hasButton || cell.buttonIsTrigger) return null;
			return { paramIndex: cell.buttonParamIndex, value: cell.buttonValue, max: cell.buttonHigh, defaultValue: cell.buttonLow };
		}
		return { paramIndex: a.paramIndex, value: cell.value, max: cell.high, defaultValue: cell.defaultValue };
	}

	// The selected cell (slotIndex), moved with Shift+arrows like the canvas module selection. Only with
	// Show Values: then it keeps the keys and MIDI "Focused parameter" until a click elsewhere, also in hover mode.
	const focusedSlot = ref<number | null>(null);
	const listRef = ref<HTMLElement | null>(null);

	watch(
		() => settings.overviewShowValues,
		(on) => !on && (focusedSlot.value = null),
	);

	function onCellFocus(cell: Cell, on: boolean) {
		if (on) focusedSlot.value = cell.slotIndex;
		else if (focusedSlot.value === cell.slotIndex) focusedSlot.value = null;
	}

	// Shift+Left/Right: the previous/next editable cell in reading order (on across banks and pages);
	// Shift+Up/Down: the nearest editable cell above/below in the same column. Stays put when there's none.
	function onWindowKeydown(e: KeyboardEvent) {
		if (focusedSlot.value === null || !e.shiftKey || e.altKey || isFormField(document.activeElement)) return;
		const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -KNOBS_PER_PAGE, ArrowDown: KNOBS_PER_PAGE }[e.key];
		if (step === undefined) return;
		const cells = pages.value.flat(2); // reading order: page, bank, knob
		let i = cells.findIndex((c) => c.slotIndex === focusedSlot.value);
		if (i < 0 || !editTarget(cells[i])) return; // no visible focus (e.g. View MIDI): leave the keys to the canvas
		e.preventDefault();
		e.stopImmediatePropagation(); // not also useModuleKeyboard's module navigation
		for (i += step; i >= 0 && i < cells.length; i += step) {
			if (!editTarget(cells[i])) continue;
			focusedSlot.value = cells[i].slotIndex;
			listRef.value?.querySelector(`[data-cell-slot="${focusedSlot.value}"]`)?.scrollIntoView({ block: 'nearest' });
			return;
		}
	}
	onMounted(() => window.addEventListener('keydown', onWindowKeydown, true));
	onUnmounted(() => window.removeEventListener('keydown', onWindowKeydown, true));

	const midiTargets = computed(() =>
		knobMapParams(currentAssignments(), assignmentSlot, (a) => buttonParamIndexFor(a, resolveModule(a))).filter((t) => t.slot),
	);

	function bySlot(targets: ParamTarget[]): Map<SlotLabel, ParamTarget[]> {
		const map = new Map<SlotLabel, ParamTarget[]>();
		for (const t of targets) map.set(t.slot, [...(map.get(t.slot) ?? []), t]);
		return map;
	}

	// Assigns the lowest free CC to every knob-mapped param that has none yet, in knob order.
	async function assignMidi() {
		for (const [slot, targets] of bySlot(midiTargets.value.filter((t) => ccFor(t) === undefined))) {
			await slotsStore.autoAssignMidiCC(slot, targets);
		}
	}

	// Reversal of Assign MIDI: removes only the CCs on knob-mapped params, not every CC in the patch.
	async function clearMidi() {
		for (const [slot, targets] of bySlot(midiTargets.value)) {
			const ccs = targets.map(ccFor).filter((cc) => cc !== undefined);
			if (ccs.length > 0) await slotsStore.deassignMidiCCs(slot, ccs);
		}
	}
</script>
