<template>
	<div class="flex items-center gap-2">
		<BtnGroup
			:model-value="uiStore.variation"
			:options="VARIATION_OPTIONS"
			variant="variation"
			testIdPrefix="variation"
			draggable
			@update:model-value="onVariationSelect"
			@btn-dragstart="onVariationDragStart"
			@btn-drop="onVariationDrop"
			@btn-contextmenu="onVariationContextMenu"
		/>
	</div>
</template>

<script setup lang="ts">
	import { ref } from 'vue';
	import BtnGroup from '../BtnGroup.vue';
	import { useSlotsStore } from '../../../store/slots';
	import { useUiStore } from '../../../store/ui';
	import { useContextMenu } from '../../../composables/useContextMenu';
	import { VARIATION_OPTIONS } from '../../../constants';

	const emit = defineEmits<{ select: [value: string | number | (string | number)[]] }>();

	const slotsStore = useSlotsStore();
	const uiStore = useUiStore();
	const { open: openContextMenu } = useContextMenu();
	const dragFrom = ref<number | null>(null);

	function onVariationSelect(v: string | number | (string | number)[]) {
		const idx = v as number;
		if (idx === 8) {
			slotsStore.copyVariation(8, uiStore.variation);
			return;
		}
		emit('select', idx);
	}

	function onVariationDragStart(v: string | number) {
		dragFrom.value = v as number;
	}

	async function onVariationDrop(v: string | number) {
		const target = v as number;
		if (dragFrom.value === null || dragFrom.value === target) return;
		const from = dragFrom.value;
		dragFrom.value = null;
		await slotsStore.copyVariation(from, target);
	}

	function onVariationContextMenu(v: string | number, event: MouseEvent) {
		const varIdx = v as number;
		const items: { type?: 'separator'; label?: string; action?: () => void }[] = VARIATION_OPTIONS.filter(
			(opt) => opt.value !== varIdx && opt.value !== 8,
		).map((opt) => ({ label: `Copy to ${opt.label.trim()}`, action: () => slotsStore.copyVariation(varIdx, opt.value) }));
		if (varIdx !== 8) {
			items.push({ type: 'separator' });
			items.push({ label: 'Copy to INIT', action: () => slotsStore.copyVariation(varIdx, 8) });
			items.push({ type: 'separator' });
			items.push({ label: 'Set to Init', action: () => slotsStore.copyVariation(8, varIdx) });
		}
		openContextMenu(event, items);
	}
</script>
