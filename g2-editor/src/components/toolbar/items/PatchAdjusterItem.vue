<template>
	<!-- Patch Adjuster in the ExtendedToolBar: the same knobs as the Patch Mutator pane's section (shared store).
	     Box like the Mini Mutator; fixed height (not h-full) so a wrapped toolbar doesn't stretch it. -->
	<div
		class="rounded bg-surface-2 px-1 py-0.5 flex flex-col gap-1"
		:class="{ 'h-22 justify-between': !short }"
		data-testid="toolbar-adjuster"
		data-hint-bounds
	>
		<button
			type="button"
			class="flex items-center justify-between gap-1 text-xs/3 text-content-secondary hover:text-content-primary cursor-pointer"
			data-testid="toolbar-adjuster-open"
			@click="settings.toggleMutatorSection('patchAdjusterOpen')"
			@mouseenter="showHint('paneAdjuster')"
			@mouseleave="clearHint"
		>
			<span>Patch Adjuster</span>
			<Icon name="expand" class="w-3 h-3" />
		</button>
		<PatchAdjuster in-toolbar />
	</div>
</template>

<script setup lang="ts">
	import PatchAdjuster from '../PatchAdjuster.vue';
	import Icon from '../../common/Icon.vue';
	import { useSettingsStore } from '../../../store/settings';
	import { useStatusHint } from '../../../composables/useStatusHint';
	import { useShortWindow } from '../../../composables/useShortWindow';

	const settings = useSettingsStore();
	const { showHint, clearHint } = useStatusHint();
	const short = useShortWindow();
</script>
