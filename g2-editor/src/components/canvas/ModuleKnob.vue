<template>
	<g
		:transform="`translate(${param.x}, ${param.y})`"
		class="knob-control"
		:data-value="value"
		:style="{ cursor }"
		@mousedown="onMouseDown"
		@touchstart.passive="onMouseDown"
		@wheel="onWheel"
		@contextmenu.stop.prevent="emit('paramContextMenu', props.paramIndex, $event)"
	>
		<!-- Invisible hit area for easier grabbing -->
		<circle :r="radius + 4" :cx="radius + 2" :cy="radius + 2" fill="transparent" class="hit-area" />

		<!-- Main circle with radial gradient -->
		<circle
			ref="knobCircle"
			:r="radius"
			:cx="radius + 2"
			:cy="radius + 2"
			fill="url(#g120)"
			:stroke="PANEL.line"
			stroke-width="0.5"
			:class="{ dragging: isDragging }"
		/>

		<MorphKnobOverlay :radius="radius" :value="value" :color="morphColor" :morph-range="morphRange" :max="max" />

		<!-- Bottom-left tick mark -->
		<line x1="0.5" :y1="radius + 9.5" x2="2.5" :y2="radius + 7.5" :stroke="PANEL.line" />

		<!-- Bottom-right tick mark -->
		<line :x1="radius * 2 + 3.5" :y1="radius + 9.5" :x2="radius * 2 + 1.5" :y2="radius + 7.5" :stroke="PANEL.line" />

		<!-- Rotating indicator line -->
		<line
			:x1="radius + 2"
			:y1="radius + 2"
			:x2="radius + 2"
			:y2="2"
			:stroke="PANEL.ink"
			stroke-width="2"
			:transform="`rotate(${angle} ${radius + 2} ${radius + 2})`"
		/>

		<!-- Highlighted param: a circle around the knob -->
		<ParamHighlight v-if="highlight" :x="param.x" :y="param.y" :circle="{ cx: radius + 2, cy: radius + 2, r: radius }" />

		<!-- Reset indicator triangle (only for KnobReset) -->
		<KnobResetMarker v-if="isReset" :radius="radius" :value="value" @reset="resetToCenter()" />
	</g>
</template>
<script setup lang="ts">
	import ParamHighlight from './ParamHighlight.vue';
	import { PANEL } from '@/constants/colors';
	import { computed, ref, toRef } from 'vue';
	import type { ModuleParam } from '../../types';
	import { useKnob } from '../../composables/useKnob';
	import { getParam } from '../../renderer/parammap';
	import { getParamDefault } from '../../renderer/nmg2mods';
	import MorphKnobOverlay from '../common/MorphKnobOverlay.vue';
	import KnobResetMarker from '../common/KnobResetMarker.vue';

	const props = defineProps<{
		param: ModuleParam;
		value: number;
		paramIndex: number;
		highlight?: boolean;
		morphColor?: 'red' | 'blue' | null;
		morphRange?: number;
	}>();

	const emit = defineEmits<{
		change: [index: number, value: number];
		paramContextMenu: [paramIndex: number, event: MouseEvent];
	}>();

	const knobCircle = ref<Element | null>(null);
	const max = computed(() => getParam(props.param.type)?.high ?? 127);
	const { radius, angle, isReset, isDragging, cursor, onMouseDown, onWheel, resetToCenter } = useKnob(
		toRef(props, 'value'),
		computed(() => props.param.n),
		(value) => emit('change', props.paramIndex, value),
		knobCircle,
		max,
		() => getParamDefault(props.param),
	);
</script>
<style scoped>
	.knob-control {
		user-select: none;
	}

	.knob-control:hover .hit-area + circle {
		stroke: v-bind('PANEL.hover');
		stroke-width: 1;
	}

	.knob-control circle.dragging {
		stroke: v-bind('PANEL.dragging');
		stroke-width: 1.5;
	}
</style>
