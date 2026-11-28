<template>
	<!-- The items and their order are the user's (right-click → Edit Toolbar…, one layout per toolbar mode).
	     Narrowing steps, by the toolbar's width (@container/toolbar in ToolBar.vue), each carried by its item:
	       < 1550px  the Undo/New/Init column hides
	       < 1489px  every ToolBarLabel hides, so PatchToolBar.vue keeps to one row
	       < 1414px  the load meter becomes two vertical bars, VA | FX (CPU.vue)
	       then      the ModulePicker shrinks, icons scaled so every module stays visible, down to its flex basis
	       < 980px   the load meter hides
	       then      the groups wrap (sooner with more items shown, e.g. the Patch Adjuster: the user's choice)
	     Spacing is gap, not margins, so wrapped rows start flush left.
	     Short window (useShortWindow): slim rows — Undo/New/Init as a 2×2 grid, mini load meter; ModulePicker and
	     MorphGroups slim themselves. -->
	<ToolBar class="gap-x-2!" @contextmenu="onContextMenu">
		<ToolbarItems :layout="layout" :components="COMPONENTS" :item-props="{ paramPages: { compact: true }, miniMutatorRow: { row: true } }" />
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
	import MiniMutator from './MiniMutator.vue';
	import UndoNewInit from './items/UndoNewInit.vue';
	import LoadMeter from './items/LoadMeter.vue';
	import PatchAdjusterItem from './items/PatchAdjusterItem.vue';
	import { useToolbarEdit } from '../../composables/useToolbarEdit';

	const props = defineProps<{ layout: 'classic' | 'compact' }>();

	const COMPONENTS = {
		undoNewInit: UndoNewInit,
		modulePicker: ModulePicker,
		paramPages: ParameterPagesGroup, // compact: no label, narrow cells (the separate Parameter Pages bar has the full one)
		loadMeter: LoadMeter,
		miniMutator: MiniMutator,
		miniMutatorRow: MiniMutator,
		patchAdjuster: PatchAdjusterItem,
		morphGroups: MorphGroups,
	};

	const { editing, onContextMenu } = useToolbarEdit(() => props.layout);
</script>
