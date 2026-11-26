<template>
	<!-- The highlighted param's frame (box) or circle, PARAM_HIGHLIGHT.gap outside the control, drawn into PatchCanvas's
	     top layer so nothing paints over it (SVG has no z-index); in place when there is no such layer. -->
	<Teleport :to="onTop ? layer : undefined" :disabled="!onTop">
		<g :transform="transform" class="param-highlight" fill="none" :stroke="PANEL.highlight" :stroke-width="PARAM_HIGHLIGHT.width" pointer-events="none">
			<rect v-if="box" :x="box.x - gap" :y="box.y - gap" :width="box.width + 2 * gap" :height="box.height + 2 * gap" />
			<circle v-if="circle" :cx="circle.cx" :cy="circle.cy" :r="circle.r + gap" />
		</g>
	</Teleport>
</template>

<script setup lang="ts">
	import { computed, inject, type Ref } from 'vue';
	import { PANEL, PARAM_HIGHLIGHT } from '@/constants/colors';

	// x, y: the control's offset in its module (its own translate); box/circle: the control, in its own coordinates.
	const props = withDefaults(
		defineProps<{
			x?: number;
			y?: number;
			box?: { x: number; y: number; width: number; height: number };
			circle?: { cx: number; cy: number; r: number };
		}>(),
		{ x: 0, y: 0, box: undefined, circle: undefined },
	);
	const gap = PARAM_HIGHLIGHT.gap;

	const layer = inject<Ref<SVGGElement | null> | null>('paramHighlightLayer', null);
	const origin = inject<Ref<{ x: number; y: number }> | null>('moduleOrigin', null);
	const onTop = computed(() => !!layer?.value && !!origin);
	const transform = computed(() => (onTop.value ? `translate(${origin!.value.x + props.x}, ${origin!.value.y + props.y})` : undefined));
</script>
