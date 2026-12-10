<template>
	<!-- flex-wrap: narrow windows reflow onto extra lines instead of clipping; @container/toolbar: children adapt to the bar's width (named, so nested containers can still query it);
	     group/toolbar + data-tight (useToolbarTight): items hide only when the bar is really full -->
	<div
		ref="bar"
		data-toolbar
		class="group/toolbar @container/toolbar flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-1 bg-surface-1 border-b border-line-subtle"
	>
		<slot />
	</div>
</template>

<script setup lang="ts">
	import { ref } from 'vue';
	import { useToolbarTight } from '../../composables/useToolbarTight';

	const bar = ref<HTMLElement | null>(null);
	useToolbarTight(bar);
</script>
