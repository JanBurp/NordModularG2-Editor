<template>
	<!-- Foldable category header (Modules pane categories, MIDI mapping groups); the parent handles @click -->
	<div
		class="flex items-center gap-2 py-2 px-1 cursor-pointer text-xs font-semibold text-content-secondary border-b border-line-subtle hover:text-content-primary"
	>
		<span class="w-3 text-content-muted"><Icon :name="open ? 'chevronDown' : 'chevronRight'" class="w-2.5 h-2.5" /></span>
		{{ label }}
		<span class="font-normal text-content-muted text-xs">({{ count }})</span>
	</div>
</template>

<script setup lang="ts">
	import Icon from './Icon.vue';

	defineProps<{ open: boolean; label: string; count: number | string }>();
</script>
