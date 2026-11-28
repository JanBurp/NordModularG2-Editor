<template>
	<!-- hides below 980px (steps: ExtendedToolBar.vue); short window: the mini meter -->
	<div class="@max-[980px]/toolbar:hidden" :class="short ? 'self-center' : 'self-stretch'">
		<CPU :mini="short" />
	</div>
</template>

<script setup lang="ts">
	import CPU from '../CPU.vue';
	import { useShortWindow } from '../../../composables/useShortWindow';

	const short = useShortWindow();
</script>
