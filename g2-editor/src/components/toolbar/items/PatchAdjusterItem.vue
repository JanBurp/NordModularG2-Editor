<template>
	<!-- Patch Adjuster in the ExtendedToolBar: the same knobs as the Patch Mutator pane's section (shared store). -->
	<MutatorSectionBox label="Patch Adjuster" section="patchAdjusterOpen" hint="paneAdjuster" testid="toolbar-adjuster" class="justify-between">
		<PatchAdjuster in-toolbar />
	</MutatorSectionBox>
</template>

<script setup lang="ts">
	import PatchAdjuster from '../PatchAdjuster.vue';
	import MutatorSectionBox from '../MutatorSectionBox.vue';
</script>
