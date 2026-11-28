<template>
	<!-- The items and their order are the user's (right-click → Edit Toolbar…). Groups are spaced by gap (no dividers),
	     so wrapped rows start flush left; the default's flexible space keeps Patch Level at the far right. -->
	<ToolBar class="gap-x-4!" data-hint-bounds @contextmenu="onContextMenu">
		<ToolbarItems
			layout="patch"
			:components="COMPONENTS"
			:item-props="{
				patchName: { name: patchName, onClick: () => emit('patchNameClick') },
				variations: { onSelect: (v: string | number | (string | number)[]) => emit('variationClick', v) },
				loadMeterSmall: { mini: true },
				miniMutatorRow: { row: true },
			}"
		/>
	</ToolBar>
	<ToolbarEditDialog v-model="editing" layout="patch" />
</template>

<script setup lang="ts">
	import ToolBar from './ToolBar.vue';
	import ToolbarItems from './ToolbarItems.vue';
	import ToolbarEditDialog from './ToolbarEditDialog.vue';
	import CableVisibilitySelector from './CableVisibilitySelector.vue';
	import CPU from './CPU.vue';
	import MiniMutator from './MiniMutator.vue';
	import ColorPicker from '../common/ColorPicker.vue';
	import PatchNameField from './items/PatchNameField.vue';
	import CategorySelect from './items/CategorySelect.vue';
	import VoiceModeSelect from './items/VoiceModeSelect.vue';
	import VariationButtons from './items/VariationButtons.vue';
	import PatchLevelGroup from './items/PatchLevelGroup.vue';
	import { useToolbarEdit } from '../../composables/useToolbarEdit';

	defineProps<{ patchName: string }>();
	const emit = defineEmits<{
		variationClick: [value: string | number | (string | number)[]];
		patchNameClick: [];
	}>();

	const COMPONENTS = {
		patchName: PatchNameField,
		category: CategorySelect,
		voiceMode: VoiceModeSelect,
		variations: VariationButtons,
		colorPicker: ColorPicker,
		cableVisibility: CableVisibilitySelector,
		patchLevel: PatchLevelGroup,
		loadMeterSmall: CPU,
		miniMutatorRow: MiniMutator,
	};

	const { editing, onContextMenu } = useToolbarEdit('patch');
</script>
