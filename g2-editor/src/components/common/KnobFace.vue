<template>
	<!-- Invisible hit area for easier grabbing -->
	<circle :r="radius + 4" :cx="c" :cy="c" fill="transparent" class="hit-area" />

	<!-- Main circle (fill per Control Style; must follow .hit-area for ModuleKnob's hover style) -->
	<circle
		ref="circle"
		:r="radius"
		:cx="c"
		:cy="c"
		:style="{ fill: BODY_FILL[controlStyle] }"
		:stroke="PANEL.line"
		stroke-width="0.5"
		class="knob-body"
		:class="{ dragging }"
	/>

	<!-- Indented: dished face -->
	<circle v-if="controlStyle === 'indented'" :r="radius * 0.72" :cx="c" :cy="c" fill="url(#knobConcave)" pointer-events="none" />

	<MorphKnobOverlay :radius="radius" :value="value" :color="morphColor" :morph-range="morphRange" :max="max" />

	<!-- Bottom-left and bottom-right tick marks -->
	<line x1="0.5" :y1="radius + 9.5" x2="2.5" :y2="radius + 7.5" :stroke="PANEL.line" />
	<line :x1="radius * 2 + 3.5" :y1="radius + 9.5" :x2="radius * 2 + 1.5" :y2="radius + 7.5" :stroke="PANEL.line" />

	<!-- Rotating indicator: a dot (Dot) or a line -->
	<circle v-if="controlStyle === 'dot'" :cx="c" :cy="5" r="1.6" :fill="PANEL.ink" pointer-events="none" :transform="`rotate(${angle} ${c} ${c})`" />
	<line v-else :x1="c" :y1="c" :x2="c" :y2="2" :stroke="PANEL.ink" stroke-width="2" :transform="`rotate(${angle} ${c} ${c})`" />
</template>
<script setup lang="ts">
	// A knob's drawing in the chosen Control Style (Settings → Styling), shared by the module knobs (ModuleKnob.vue)
	// and the toolbar/pane knobs (Knob.vue). Gradients: SvgGradientDefs.vue.
	import { computed, ref } from 'vue';
	import { CONTROL_STYLE, PANEL } from '@/constants/colors';
	import { useSettingsStore, type ControlStyle } from '@/store/settings';
	import MorphKnobOverlay from './MorphKnobOverlay.vue';

	const props = defineProps<{
		radius: number;
		angle: number;
		value: number;
		max: number;
		dragging: boolean;
		morphColor?: 'red' | 'blue' | null;
		morphRange?: number;
	}>();

	// Body fill per Control Style
	const BODY_FILL: Record<ControlStyle, string> = {
		classic: 'url(#g120)',
		indented: 'url(#knobConvex)',
		flat: CONTROL_STYLE.flat,
		dot: CONTROL_STYLE.face,
	};
	const settings = useSettingsStore();
	const controlStyle = computed(() => settings.controlStyle);
	const c = computed(() => props.radius + 2); // centre

	const circle = ref<SVGCircleElement | null>(null);
	defineExpose({ circle });
</script>
<style scoped>
	.knob-body.dragging {
		stroke: v-bind('PANEL.dragging');
		stroke-width: 1.5;
	}
</style>
