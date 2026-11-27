<template>
	<g
		:transform="`translate(${param.x}, ${param.y})`"
		class="knob-spin-h"
		@mousedown="onMouseDown"
		@touchstart.passive="onMouseDown"
		@wheel="onWheel"
		@contextmenu.stop.prevent="emit('paramContextMenu', props.paramIndex, $event)"
	>
		<use href="#KnobSpinH" width="20" height="10" />
		<rect v-if="morphColor" x="0" y="-2" width="20" height="2" :fill="morphColorHex(morphColor)" pointer-events="none" />
		<ParamHighlight v-if="highlight" :x="param.x" :y="param.y" :box="{ x: 0, y: 0, width: 20, height: 10 }" />
	</g>
</template>
<script setup lang="ts">
	import ParamHighlight from './ParamHighlight.vue';
	import type { ModuleParam } from '../../types';
	import { useSpinnerHoldInteraction } from '../../composables/useSpinnerHoldInteraction';
	import { useWheelInteraction } from '../../composables/useWheelInteraction';
	import { morphColorHex } from '../../utils/morphColors';

	const props = defineProps<{
		param: ModuleParam;
		value: number;
		paramIndex: number;
		highlight?: boolean;
		morphColor?: 'red' | 'blue' | null;
	}>();

	const emit = defineEmits<{
		change: [index: number, value: number];
		paramContextMenu: [paramIndex: number, event: MouseEvent];
	}>();

	const { onMouseDown } = useSpinnerHoldInteraction(
		'KnobSpinH',
		props.paramIndex,
		() => props.value,
		(index, value) => emit('change', index, value),
	);

	const { onWheel } = useWheelInteraction(
		() => props.value,
		(value) => emit('change', props.paramIndex, value),
	);
</script>
<style scoped>
	.knob-spin-h {
		cursor: pointer;
		user-select: none;
	}
</style>
