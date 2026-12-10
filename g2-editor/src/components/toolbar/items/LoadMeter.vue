<template>
	<!-- hides when that keeps the bar on one row with the picker shrunk (steps: ExtendedToolBar.vue); short window: the mini meter -->
	<div class="group-data-tighter/toolbar:hidden" :class="short ? 'self-center' : 'self-stretch'">
		<CPU :mini="short" :bars="bars" />
	</div>
</template>

<script setup lang="ts">
	import CPU from '../CPU.vue';
	import { useShortWindow } from '../../../composables/useShortWindow';

	defineProps<{ bars?: boolean }>(); // the narrow version: two vertical bars, VA | FX
	const short = useShortWindow();
</script>
