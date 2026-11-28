<template>
	<div class="flex items-center gap-1.5">
		<ToolBarLabel>Voice Mode:</ToolBarLabel>
		<Select v-model="voiceSelection" :options="voiceOptions" title="Voice mode / count" class="w-18" />
	</div>
</template>

<script setup lang="ts">
	import { computed } from 'vue';
	import ToolBarLabel from '../ToolBarLabel.vue';
	import Select from '../../common/Select.vue';
	import { useSlotsStore } from '../../../store/slots';
	import { useUiStore } from '../../../store/ui';
	import { VOICES } from '../../../types/patch';

	const slotsStore = useSlotsStore();
	const uiStore = useUiStore();
	const currentPatch = computed(() => slotsStore.getPatchForSlot(uiStore.slotInFocus));

	// One dropdown for monopoly + voices: 0 = Mono, 1 = Legato, 2 + voices = poly with that many voices.
	const MONO_ID = 0;
	const LEGATO_ID = 1;
	const POLY_BASE_ID = 2;

	const voiceSelection = computed({
		get: () => {
			const desc = currentPatch.value?.description;
			if (!desc || desc.monopoly === 1) return MONO_ID;
			if (desc.monopoly === 2) return LEGATO_ID;
			return POLY_BASE_ID + desc.voices;
		},
		set: (val: number | string) => {
			if (!currentPatch.value?.description) return;
			const id = Number(val);
			slotsStore.setPatchDescriptionField('monopoly', id === MONO_ID ? 1 : id === LEGATO_ID ? 2 : 0);
			if (id >= POLY_BASE_ID) slotsStore.setPatchDescriptionField('voices', id - POLY_BASE_ID);
			slotsStore.setPatchDescription();
		},
	});
	const assignedVoices = computed(() => slotsStore.assignedVoicesForSlot(uiStore.slotInFocus));
	const voiceOptions = computed(() => {
		const desc = currentPatch.value?.description;
		const isPoly = !!desc && desc.monopoly === 0;
		// 1 voice equals Mono, so "1" is only listed when a loaded patch is poly with a single voice
		const poly = VOICES.slice(isPoly && desc.voices === 0 ? 0 : 1).map((v) => ({
			id: POLY_BASE_ID + v.id,
			name: isPoly && v.id === desc.voices ? `${v.name} (${assignedVoices.value})` : v.name,
		}));
		return [{ id: MONO_ID, name: 'Mono' }, { id: LEGATO_ID, name: 'Legato' }, ...poly];
	});
</script>
