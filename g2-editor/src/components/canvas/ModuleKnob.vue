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
		<KnobFace
			ref="face"
			:radius="radius"
			:angle="angle"
			:value="value"
			:max="max"
			:dragging="isDragging"
			:morph-color="morphColor"
			:morph-range="morphRange"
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
	import KnobFace from '../common/KnobFace.vue';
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

	const face = ref<InstanceType<typeof KnobFace> | null>(null);
	const knobCircle = computed(() => face.value?.circle ?? null);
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

	.knob-control:hover :deep(.knob-body) {
		stroke: v-bind('PANEL.hover');
		stroke-width: 1;
	}
</style>
