<template>
	<!-- Flat (also for Dot, a knob-only style): no outline, inset half a pixel so neighbouring buttons keep a gap -->
	<rect
		v-if="style === 'flat' || style === 'dot'"
		class="flat"
		:x="x + 0.5"
		:y="y + 0.5"
		:width="width - 1"
		:height="height - 1"
		:fill="fill"
		stroke="none"
	/>
	<rect v-else :x="x" :y="y" :width="width" :height="height" :fill="fill" :stroke="PANEL.line" />

	<!-- Indented: bevel, raised when off, pressed in when on -->
	<g v-if="style === 'indented'" fill="none" stroke-opacity="0.4" pointer-events="none">
		<path :d="`M${x + 1},${y + height - 1} V${y + 1} H${x + width - 1}`" :stroke="on ? CONTROL_STYLE.shadow : CONTROL_STYLE.light" />
		<path :d="`M${x + width - 1},${y + 1} V${y + height - 1} H${x + 1}`" :stroke="on ? CONTROL_STYLE.light : CONTROL_STYLE.shadow" />
	</g>
</template>
<script setup lang="ts">
	// The box of a module button, switch, mode selector or spinner in the chosen Control Style (Settings → Styling);
	// knobs: KnobFace.vue.
	import { computed } from 'vue';
	import { CONTROL_STYLE, PANEL } from '@/constants/colors';
	import { useSettingsStore } from '@/store/settings';

	withDefaults(
		defineProps<{
			x?: number;
			y?: number;
			width: number;
			height: number;
			fill: string;
			on?: boolean; // the button's on state (Indented draws it pressed in); leave out for boxes without one
		}>(),
		{ x: 0, y: 0, on: false },
	);

	const settings = useSettingsStore();
	const style = computed(() => settings.controlStyle);
</script>
