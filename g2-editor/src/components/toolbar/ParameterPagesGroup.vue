<template>
	<ToolBarLabel v-if="!compact">Param<br />Pages:</ToolBarLabel>
	<!-- full toolbar (data-tight, useToolbarTight): tighter cells, no page names -->
	<div class="flex items-center gap-4 group-data-tight/toolbar:gap-2" :class="{ 'gap-2!': compact }">
		<div
			v-for="cell in cells"
			:key="cell.slotIndex"
			class="flex flex-col items-center w-16 gap-1 select-none cursor-pointer"
			:class="{ 'w-14!': compact }"
			:data-cell-slot="cell.slotIndex"
			:data-cell-global="uiStore.globalPagesActive ? '' : undefined"
			:draggable="altHeld"
			@dragstart="onKnobDragStart(cell, $event)"
			@contextmenu.prevent="onCellContextMenu(cell, $event)"
			@dragover.prevent
			@drop.prevent="onKnobDrop(cell, $event)"
			@mouseenter="showHint('paramPageCell')"
			@mouseleave="clearHint"
		>
			<span class="text-xs w-full truncate text-center font-bold">{{ cell.moduleHeader }}</span>

			<!-- The display box is always a drag source (click-and-hold, like the original editor's
			     Parameter Overview); its dragstart bubbles to the cell's @dragstart handler. -->
			<div
				class="param-display w-full"
				:class="{ 'param-display-empty': !cell.assignment }"
				draggable="true"
				@mouseenter="showHint('paramPageDisplay')"
				@mouseleave="showHint('paramPageCell')"
			>
				<div class="text-xs truncate">{{ cell.paramLabel }}</div>
				<!-- Compact (ExtendedToolBar) has no room below a meter: it takes this line's space instead -->
				<div v-if="!(compact && cell.assignment?.isLed)" class="text-xs truncate">{{ cell.valueLabel }}</div>
			</div>

			<!-- The whole cell column is both the Alt+drag source (:draggable/@dragstart above) and the drop
			     target (data-cell-slot, @drop above); style.css's .alt-assign rules give it the grab cursor.
			     The Knob inside goes pointer-events-none under Alt, so the gesture never races useKnob.ts's
			     value-drag. Empty slots drag too: dropping one on a canvas param assigns that param here. -->
			<div
				@mousedown.capture="onKnobMorphMouseDown(cell, $event)"
				@mouseenter="showHint(cell.assignment?.location === 2 ? 'paramPageMorphKnob' : 'paramPageKnob')"
				@mouseleave="showHint('paramPageCell')"
				class="-mb-1"
				:class="{ 'opacity-40': !cell.assignment }"
			>
				<!-- Unassigned slots render the same Knob, just at value 0, dimmed and inert (the display
				     box above stays at full strength so the empty slots remain visible). The wrapper keeps its own pointer events, so the assign
				     drag/drop still works on empty cells. -->
				<VuMeterRound v-if="cell.assignment?.isLed" :value="cell.value" :label="cell.paramLabel" :extra-height="compact ? TEXT_XS_LINE : 0" />
				<Knob
					v-else
					:value="cell.value"
					:class="{ 'pointer-events-none': altHeld || !cell.assignment }"
					:colorVariant="cell.morphColor"
					:morphRange="cell.morphRange"
					:max="cell.high"
					:default-value="cell.defaultValue"
					@change="(v) => onKnobChange(cell.assignment!, v)"
				/>
			</div>

			<!-- hasButton is false for unassigned cells too, so it alone gates the button's liveness
			     and dimming. -->
			<template v-if="!compact">
				<span class="text-xs w-full truncate text-center" :class="{ 'opacity-40': !cell.hasButton }">{{ cell.buttonLabel }}</span>
				<div
					class="btn btn-xs w-full truncate text-center"
					:class="{ 'opacity-40': !cell.hasButton, 'pointer-events-none': altHeld || !cell.hasButton }"
					@mousedown="onButtonMouseDown(cell)"
					@click="onButtonClick(cell)"
					@mouseenter="showHint('paramPageButton')"
					@mouseleave="showHint('paramPageCell')"
				>
					{{ cell.buttonValueLabel }}
				</div>
			</template>
		</div>
	</div>

	<!-- compact (ExtendedToolBar): fixed height; full bar: the taller cells' height -->
	<div class="self-stretch flex flex-col justify-between" :class="{ 'h-22': compact }">
		<Button variant="toggle" :active="uiStore.globalPagesActive" hint="globalPages" @click="onToggleGlobalPages()" data-testid="global-pages-toggle">
			Global
		</Button>

		<BtnGroup
			:model-value="(uiStore.globalPagesActive ? uiStore.selectedGlobalParamBank : uiStore.selectedParamBank) + 1"
			:options="bankOptions"
			variant="variation"
			testIdPrefix="param-bank"
			@update:model-value="(v) => onBankSelect((v as number) - 1)"
		/>
	</div>
	<div class="flex gap-2" :class="compact ? 'h-22' : 'self-stretch'">
		<BtnGroup
			:model-value="uiStore.globalPagesActive ? uiStore.displayedGlobalParamPage : uiStore.displayedParamPage"
			:options="pageOptions"
			variant="variation"
			:size="compact ? 'xs' : 'normal'"
			vertical
			:stretch="!compact"
			testIdPrefix="param-page"
			@update:model-value="(v) => onPageSelect(v as number)"
			class="w-8"
		/>
		<!-- one name per page button, centred on it (same flex-1 split as the stretched buttons) -->
		<div v-if="!compact" class="flex group-data-tight/toolbar:hidden flex-col text-content-muted">
			<div v-for="name in PAGE_NAMES" :key="name" class="flex-1 flex items-center">{{ name }}</div>
		</div>
	</div>
</template>

<script setup lang="ts">
	import { computed } from 'vue';
	import ToolBarLabel from './ToolBarLabel.vue';
	import BtnGroup from './BtnGroup.vue';
	import Button from './Button.vue';
	import Knob from '../common/Knob.vue';
	import VuMeterRound from '../common/VuMeterRound.vue';

	const { compact = false } = defineProps<{ compact?: boolean }>();
	import { useSlotsStore } from '../../store/slots';
	import { useUiStore } from '../../store/ui';
	import { useAltHeld } from '../../composables/useParamPageAssign';
	import { useParamPageCells, type Cell, type PageAssignment } from '../../composables/useParamPageCells';
	import { useMorphRangeDrag } from '../../composables/useMorphRangeDrag';
	import { useStatusHint } from '../../composables/useStatusHint';
	import { isGrabModifierPressed } from '../../utils/platform';
	import { PAGE_LETTERS, PAGE_NAMES } from '../../renderer/paramPages';
	import { isSwitch, isSpinner, isSpinnerH } from '../../utils/moduleControls';
	import { applyAssignedParam, type ParamLocation } from '../../store/assignedParam';

	const slotsStore = useSlotsStore();
	const uiStore = useUiStore();
	const { altHeld } = useAltHeld();
	const { startDrag: startMorphRangeDrag } = useMorphRangeDrag();
	const { showHint, clearHint } = useStatusHint();
	const {
		assignmentSlot,
		resolveModule,
		buildPageCells,
		toggleGlobalPages: onToggleGlobalPages,
		selectBank: onBankSelect,
		selectPage: onPageSelect,
		pressCellButton,
		onCellContextMenu,
		onKnobDragStart,
		onKnobDrop,
	} = useParamPageCells();

	const TEXT_XS_LINE = 16; // px, line height of the display's dropped text-xs line

	const pageOptions = PAGE_LETTERS.map((label, value) => ({ label, value, hint: 'paramPage' as const }));
	const bankOptions = [1, 2, 3].map((value) => ({ label: String(value), value, hint: 'paramBank' as const }));

	const cells = computed<Cell[]>(() =>
		uiStore.globalPagesActive
			? buildPageCells(uiStore.selectedGlobalParamBank, uiStore.displayedGlobalParamPage)
			: buildPageCells(uiStore.selectedParamBank, uiStore.displayedParamPage),
	);

	function onKnobChange(a: PageAssignment, value: number) {
		applyAssignedParam(assignmentSlot(a), uiStore.variation, a.location as ParamLocation, a.moduleIndex, a.paramIndex, value);
	}

	// Cmd(mac)/Ctrl-drag a knob to set its morph range for the currently-selected toolbar group,
	// mirroring Module.vue's onParamMorphMouseDown exactly (same useMorphRangeDrag.ts gesture: a plain
	// Cmd/Ctrl+click toggles assign/deassign, dragging past the threshold sets the range instead).
	// Captured on the wrapper (not the Knob itself) so it fires before useKnob.ts's own value-drag —
	// startMorphRangeDrag no-ops (and doesn't stopPropagation) unless the grab modifier is actually held.
	function onKnobMorphMouseDown(cell: Cell, e: MouseEvent) {
		const a = cell.assignment;
		if (!a || a.location === 2 || !isGrabModifierPressed(e)) return;
		const location = a.location; // narrowed to 0 | 1 for the closures below
		const slot = assignmentSlot(a);
		const groupIndex = uiStore.selectedMorphGroup;
		const variation = uiStore.variation;
		// Buttons/switches/spinners always get the fixed max range (no drag needed for those) — same
		// rule Module.vue applies, based on the knob's own param (not buttonParamIndex).
		const param = resolveModule(a)?.moduleDef?.params?.[a.paramIndex];
		const isFixedRange = param ? isSwitch(param.n) || isSpinner(param.n) || isSpinnerH(param.n) : false;
		startMorphRangeDrag(a.moduleIndex, a.paramIndex, a.location === 1 ? 'va' : 'fx', e, {
			isAssigned: () => cell.morphColor === 'red',
			getRange: () => cell.morphRange ?? 0,
			// Freshly assigned params start at the full parameter range (matches the real editor); the
			// user then Cmd/Ctrl-drags to narrow it.
			onAssign: () => slotsStore.assignParamToMorphGroup(slot, variation, groupIndex, location, a.moduleIndex, a.paramIndex, 127),
			onDeassign: () => slotsStore.deassignParamFromMorphGroup(slot, variation, groupIndex, location, a.moduleIndex, a.paramIndex),
			onRangeChange: isFixedRange
				? undefined
				: (range) => slotsStore.setMorphAssignmentRange(slot, variation, groupIndex, location, a.moduleIndex, a.paramIndex, range),
		});
	}

	// Momentary triggers (e.g. TrigBtn) press on mousedown and release on mouseup, listened for on window so
	// letting go outside the button (or the app window) still releases; other buttons cycle on click.
	function onButtonMouseDown(cell: Cell) {
		if (!cell.assignment || !cell.buttonIsTrigger) return;
		pressCellButton(cell, true);
		window.addEventListener('mouseup', () => pressCellButton(cell, false), { once: true });
	}

	function onButtonClick(cell: Cell) {
		if (!cell.buttonIsTrigger) pressCellButton(cell, true);
	}
</script>
