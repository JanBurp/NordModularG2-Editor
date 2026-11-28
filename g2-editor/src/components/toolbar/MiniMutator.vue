<template>
	<!-- Mini Patch Mutator: rewrites the current variation in place (selected modules, or the whole patch).
	     Stacked to use the ExtendedToolBar's height; short window: buttons side by side; row: everything on one line.
	     Buttons a shade darker than the box so they stand out from it. -->
	<MutatorSectionBox label="Mutator" section="patchMutatorOpen" hint="paneMutator" testid="mini-mutator" :row="row">
		<div class="h-6 flex items-center justify-between gap-1 text-xs" @mouseenter="showHint('miniMutateProb')" @mouseleave="clearHint">
			<span class="param-display w-10 text-center">{{ Math.round(mutator.current.prob * 100) }}%</span>
			<Knob
				class="-mr-0.75 -mb-0.5"
				:value="Math.round(mutator.current.prob * 127)"
				:default-value="Math.round(DEFAULT_PROB * 127)"
				@change="(v) => mutator.setProb(v / 127)"
			/>
		</div>
		<div class="gap-1" :class="short || row ? 'grid grid-cols-2' : 'flex flex-col'">
			<Button variant="default" size="xs" :class="BTN" hint="miniMutate" :disabled="!hasPatch" @click="mutator.mutateCurrent('mutate')">Mutate</Button>
			<Button variant="default" size="xs" :class="BTN" hint="miniRandomize" :disabled="!hasPatch" @click="mutator.mutateCurrent('randomize')"
				>Randomize</Button
			>
		</div>
	</MutatorSectionBox>
</template>

<script setup lang="ts">
	import { computed } from 'vue';
	import Button from './Button.vue';
	import Knob from '../common/Knob.vue';
	import MutatorSectionBox from './MutatorSectionBox.vue';
	import { useMutatorStore } from '../../store/mutator';
	import { useSlotsStore } from '../../store/slots';
	import { useUiStore } from '../../store/ui';
	import { useStatusHint } from '../../composables/useStatusHint';
	import { useShortWindow } from '../../composables/useShortWindow';
	import { DEFAULT_PROB } from '../../renderer/mutator';

	withDefaults(defineProps<{ row?: boolean }>(), { row: false });

	const mutator = useMutatorStore();
	const slots = useSlotsStore();
	const uiStore = useUiStore();
	const { showHint, clearHint } = useStatusHint();
	const short = useShortWindow();

	const BTN = 'bg-surface-1! enabled:hover:bg-surface-3!';

	const hasPatch = computed(() => !!slots.slots[uiStore.slotInFocus].variations);
</script>
