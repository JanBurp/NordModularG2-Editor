<template>
	<!-- hides first when the bar is full (steps: ExtendedToolBar.vue); short window: a 2×2 grid -->
	<div class="gap-1.5 -ml-1 group-data-tight/toolbar:hidden" :class="short ? 'grid grid-cols-2' : 'flex flex-col'">
		<UndoRedo />
		<Button variant="default" size="xs" hint="newPatch" @click="patchFile.newPatch()">New</Button>
		<Button variant="default" size="xs" hint="initPatch" @click="patchFile.loadInitPatch(1)">Init 1</Button>
		<Button variant="default" size="xs" hint="initPatch" @click="patchFile.loadInitPatch(2)">Init 2</Button>
	</div>
</template>

<script setup lang="ts">
	import Button from '../Button.vue';
	import UndoRedo from '../UndoRedo.vue';
	import { usePatchFile } from '../../../composables/usePatchFile';
	import { useShortWindow } from '../../../composables/useShortWindow';

	const patchFile = usePatchFile();
	const short = useShortWindow();
</script>
