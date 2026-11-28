<template>
	<div class="flex items-center gap-1.5">
		<ToolBarLabel>Cat:</ToolBarLabel>
		<Select v-model="selectedCategory" :options="soundCategories" title="Sound Category" />
	</div>
</template>

<script setup lang="ts">
	import { computed } from 'vue';
	import ToolBarLabel from '../ToolBarLabel.vue';
	import Select from '../../common/Select.vue';
	import { useSlotsStore } from '../../../store/slots';
	import { useUiStore } from '../../../store/ui';
	import { SOUND_CATEGORIES as soundCategories } from '../../../constants';

	const slotsStore = useSlotsStore();
	const uiStore = useUiStore();
	const currentPatch = computed(() => slotsStore.getPatchForSlot(uiStore.slotInFocus));

	const selectedCategory = computed({
		get: () => currentPatch.value?.description?.category ?? 0,
		set: (val: number) => {
			if (currentPatch.value?.description) {
				slotsStore.setPatchDescriptionField('category', Number(val));
				slotsStore.setPatchDescription();
			}
		},
	});
</script>
