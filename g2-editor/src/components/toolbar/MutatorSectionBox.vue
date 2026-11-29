<template>
	<!-- A Patch Mutator pane section in a toolbar (Mini Mutator, Patch/Sequencer Adjuster): a box, background like the load meter
	     (CPU.vue), whose title opens/closes that section. Short window: no fixed height; row: everything on one line
	     (fits a one-row bar like the PatchToolBar). -->
	<!-- fixed height like ToolBarGroup (h-21): h-full would stretch it over every row once the toolbar wraps -->
	<div
		class="rounded bg-surface-2 px-1 flex"
		:class="row ? 'items-center gap-2 h-6' : ['flex-col items-stretch gap-1 py-0.5', { 'h-22': !short }]"
		:data-testid="testid"
		data-hint-bounds
	>
		<button
			type="button"
			class="flex items-center justify-between gap-1 text-xs/3 text-content-secondary hover:text-content-primary cursor-pointer"
			:data-testid="`${testid}-open`"
			@click="settings.toggleMutatorSection(section)"
			@mouseenter="showHint(hint)"
			@mouseleave="clearHint"
		>
			<span>{{ label }}</span>
			<Icon name="expand" class="w-3 h-3" />
		</button>
		<slot />
	</div>
</template>

<script setup lang="ts">
	import Icon from '../common/Icon.vue';
	import { useSettingsStore } from '../../store/settings';
	import { useStatusHint } from '../../composables/useStatusHint';
	import { useShortWindow } from '../../composables/useShortWindow';
	import type { StatusHintKey } from '../../constants/statusHints';

	withDefaults(
		defineProps<{
			label: string;
			section: 'patchMutatorOpen' | 'patchAdjusterOpen' | 'seqAdjusterOpen';
			hint: StatusHintKey;
			testid: string; // the box's; its title button gets `${testid}-open`
			row?: boolean;
		}>(),
		{ row: false },
	);

	const settings = useSettingsStore();
	const { showHint, clearHint } = useStatusHint();
	const short = useShortWindow();
</script>
