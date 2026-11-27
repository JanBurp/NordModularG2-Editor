<template>
	<!-- Mini Patch Mutator: rewrites the current variation in place (selected modules, or the whole patch).
	     Stacked to use the ExtendedToolBar's height; short window: buttons side by side. -->
	<div class="h-full rounded flex flex-col items-stretch gap-2" data-testid="mini-mutator" data-hint-bounds>
		<span class="text-xs/3 text-center text-content-secondary">Mutator</span>
		<div class="h-6 flex items-center gap-1 text-xs" @mouseenter="showHint('miniMutateProb')" @mouseleave="clearHint">
			<span class="param-display w-10 text-center">{{ Math.round(mutator.current.prob * 100) }}%</span>
			<Knob :value="Math.round(mutator.current.prob * 127)" :default-value="Math.round(DEFAULT_PROB * 127)" @change="(v) => mutator.setProb(v / 127)" />
		</div>
		<div class="gap-1" :class="short ? 'grid grid-cols-2' : 'flex flex-col'">
			<Button variant="default" size="xs" hint="miniMutate" :disabled="!hasPatch" @click="mutator.mutateCurrent('mutate')">Mutate</Button>
			<Button variant="default" size="xs" hint="miniRandomize" :disabled="!hasPatch" @click="mutator.mutateCurrent('randomize')">Randomize</Button>
		</div>
	</div>
</template>

<script setup lang="ts">
	import { computed } from 'vue';
	import Button from './Button.vue';
	import Knob from '../common/Knob.vue';
	import { useMutatorStore } from '../../store/mutator';
	import { useSlotsStore } from '../../store/slots';
	import { useUiStore } from '../../store/ui';
	import { useStatusHint } from '../../composables/useStatusHint';
	import { useShortWindow } from '../../composables/useShortWindow';
	import { DEFAULT_PROB } from '../../renderer/mutator';

	const mutator = useMutatorStore();
	const slots = useSlotsStore();
	const uiStore = useUiStore();
	const { showHint, clearHint } = useStatusHint();
	const short = useShortWindow();

	const hasPatch = computed(() => !!slots.slots[uiStore.slotInFocus].variations);
</script>
