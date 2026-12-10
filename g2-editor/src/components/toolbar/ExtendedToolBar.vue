<template>
	<!-- The items and their order are the user's (right-click → Edit Toolbar…, one layout per toolbar mode).
	     Narrowing steps, each carried by its item:
	       full      the Undo/New/Init column hides once the items no longer fit at full size (data-tight, useToolbarTight;
	                 every bar decides for itself, so in PatchToolBar.vue the ToolBarLabels hide the same way)
	       then      the ModulePicker shrinks, icons scaled so every module stays visible, down to its flex basis
	       wraps     the load meter hides if that keeps the items on one row (data-tighter; both versions: full, and narrow =
	                 two vertical bars VA | FX)
	       then      the groups wrap (sooner with more items shown, e.g. the Patch Adjuster: the user's choice)
	     Spacing is gap, not margins, so wrapped rows start flush left.
	     Short window (useShortWindow): slim rows — Undo/New/Init as a 2×2 grid, mini load meter; ModulePicker and
	     MorphGroups slim themselves. -->
	<ToolBar class="gap-x-2!" @contextmenu="onContextMenu">
		<ToolbarItems :layout="layout" :components="COMPONENTS" :item-props="{ paramPages: { compact: true }, loadMeterBars: { bars: true } }" />
	</ToolBar>
	<ToolbarEditDialog v-model="editing" :layout="layout" />
</template>

<script setup lang="ts">
	import ToolBar from './ToolBar.vue';
	import ToolbarItems from './ToolbarItems.vue';
	import ToolbarEditDialog from './ToolbarEditDialog.vue';
	import ModulePicker from './ModulePicker.vue';
	import MorphGroups from './MorphGroups.vue';
	import ParameterPagesGroup from './ParameterPagesGroup.vue';
	import UndoNewInit from './items/UndoNewInit.vue';
	import LoadMeter from './items/LoadMeter.vue';
	import MiniMutator from './MiniMutator.vue';
	import PatchAdjusterItem from './items/PatchAdjusterItem.vue';
	import SeqAdjusterItem from './items/SeqAdjusterItem.vue';
	import { useToolbarEdit } from '../../composables/useToolbarEdit';

	const props = defineProps<{ layout: 'classic' | 'compact' }>();

	const COMPONENTS = {
		undoNewInit: UndoNewInit,
		modulePicker: ModulePicker,
		paramPages: ParameterPagesGroup, // compact: no label, narrow cells; shown, it replaces the separate Parameter Pages bar
		loadMeter: LoadMeter,
		loadMeterBars: LoadMeter,
		miniMutator: MiniMutator,
		patchAdjuster: PatchAdjusterItem,
		seqAdjuster: SeqAdjusterItem,
		morphGroups: MorphGroups,
	};

	const { editing, onContextMenu } = useToolbarEdit(() => props.layout);
</script>
