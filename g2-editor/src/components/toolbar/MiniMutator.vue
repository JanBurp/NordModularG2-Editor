<template>
	<!-- Mini Patch Mutator: rewrites the current variation in place (selected modules, or the whole patch).
	     Stacked to use the ExtendedToolBar's height; short window: buttons side by side; row: everything on one line
	     (fits a one-row bar like the PatchToolBar). Background like the load meter (CPU.vue); buttons a shade darker so they stand out from it. -->
	<!-- fixed height like ToolBarGroup (h-21): h-full would stretch it over every row once the toolbar wraps -->
	<div
		class="rounded bg-surface-2 px-1 py-0.5 flex"
		:class="row ? 'items-center gap-2 py-0 h-6' : ['flex-col items-stretch gap-1', { 'h-22': !short }]"
		data-testid="mini-mutator"
		data-hint-bounds
	>
		<button
			type="button"
			class="flex items-center justify-between gap-1 text-xs/3 text-content-secondary hover:text-content-primary cursor-pointer"
			data-testid="mini-mutator-open"
			@click="toggleMutatorPane"
			@mouseenter="showHint('paneMutator')"
			@mouseleave="clearHint"
		>
			<span>Mutator</span>
			<Icon name="expand" class="w-3 h-3" />
		</button>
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
	</div>
</template>

<script setup lang="ts">
	import { computed } from 'vue';
	import Button from './Button.vue';
	import Knob from '../common/Knob.vue';
	import Icon from '../common/Icon.vue';
	import { useMutatorStore } from '../../store/mutator';
	import { useSlotsStore } from '../../store/slots';
	import { useUiStore } from '../../store/ui';
	import { useSettingsStore } from '../../store/settings';
	import { useStatusHint } from '../../composables/useStatusHint';
	import { useShortWindow } from '../../composables/useShortWindow';
	import { DEFAULT_PROB } from '../../renderer/mutator';

	withDefaults(defineProps<{ row?: boolean }>(), { row: false });

	const mutator = useMutatorStore();
	const slots = useSlotsStore();
	const uiStore = useUiStore();
	const { showHint, clearHint } = useStatusHint();
	const short = useShortWindow();
	const settings = useSettingsStore();

	const BTN = 'bg-surface-1! enabled:hover:bg-surface-3!';

	// Toggles the big Patch Mutator: closes the side panel when it's on screen, else opens its tab with the section expanded.
	function toggleMutatorPane() {
		if (settings.patchMutatorVisible) return settings.toggleSidebar('mutator');
		settings.patchMutatorOpen = true;
		if (settings.rightPaneTab !== 'mutator' || !settings.showRightPane) settings.toggleSidebar('mutator');
	}

	const hasPatch = computed(() => !!slots.slots[uiStore.slotInFocus].variations);
</script>
