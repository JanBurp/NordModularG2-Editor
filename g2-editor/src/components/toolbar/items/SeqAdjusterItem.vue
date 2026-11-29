<template>
	<!-- Sequencer Adjuster in the ExtendedToolBar: the same knobs as the Patch Mutator pane's section (shared store). -->
	<MutatorSectionBox label="Sequencer Adjuster" section="seqAdjusterOpen" hint="paneSeqAdjuster" testid="toolbar-seq-adjuster" class="justify-between">
		<SeqAdjuster in-toolbar />
	</MutatorSectionBox>
</template>

<script setup lang="ts">
	import SeqAdjuster from '../SeqAdjuster.vue';
	import MutatorSectionBox from '../MutatorSectionBox.vue';
</script>
