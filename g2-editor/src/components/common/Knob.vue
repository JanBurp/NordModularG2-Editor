<template>
	<div ref="wrapperEl" class="knob-wrapper" :style="{ cursor, position: 'relative', zIndex: isKeyTarget ? 10 : undefined }">
		<svg
			ref="svgEl"
			:width="radius + 16"
			:height="radius + 16"
			class="knob-svg"
			style="overflow: visible"
			@mousedown="onKnobMouseDown"
			@touchstart.passive="onMouseDown"
			@wheel="onWheel"
			@mouseenter="onMouseEnter"
			@mouseleave="onMouseLeave"
		>
			<!-- Offset group: matches ModuleKnob coordinate space, shifted by (1,4) for padding -->
			<g>
				<KnobFace
					ref="face"
					:radius="radius"
					:angle="angle"
					:value="value"
					:max="max ?? 127"
					:dragging="isDragging"
					:morph-color="colorVariant"
					:morph-range="morphRange"
				/>
				<KnobResetMarker v-if="isReset" :radius="radius" :value="value" @reset="resetToCenter()" />
				<!-- Increment/decrement spinner, also the arrow-key target indicator (selected, or hovered with settings.hoverKeyTarget) -->
				<!-- pointer-events="all" keeps it clickable when ParameterPagesGroup sets pointer-events-none on the Knob during
				     Alt (Alt+drag assign); .prevent stops that draggable wrapper from starting a drag from the spinner. -->
				<g
					v-if="isKeyTarget"
					class="knob-spin-v"
					pointer-events="all"
					:transform="`translate(${radius - 8}, ${radius * 2 + SPIN_OFFSET_Y})`"
					@mousedown.stop.prevent="onSpinMouseDown"
				>
					<use href="#KnobSpinV" width="20" height="10" />
				</g>
			</g>
		</svg>
	</div>
</template>
<script setup lang="ts">
	import { computed, ref } from 'vue';
	import { useKnob } from '../../composables/useKnob';
	import { useKeyTargetKnob } from '../../composables/useKeyTargetKnob';
	import { useSpinnerHoldInteraction } from '../../composables/useSpinnerHoldInteraction';
	import KnobFace from './KnobFace.vue';
	import KnobResetMarker from './KnobResetMarker.vue';

	const props = defineProps<{
		value: number;
		type?: string; // 'KnobBig' | 'KnobMedium' | 'KnobSmall' | 'KnobReset' | 'KnobResetSmall'
		colorVariant?: 'red' | 'blue' | null; // Morph Groups: red = selected group, blue = a different group
		morphRange?: number; // selected group's morph range, when colorVariant === 'red' (see ModuleKnob.vue)
		max?: number; // assigned param's own range (parammap `high`), default 0..127
		defaultValue?: number; // value set by a double-click, default 64
	}>();

	const emit = defineEmits<{
		change: [value: number];
	}>();

	// Distance below the knob's bottom edge to the spinner's top edge; lower = closer to the knob.
	const SPIN_OFFSET_Y = 0;

	const face = ref<InstanceType<typeof KnobFace> | null>(null);
	const knobCircle = computed(() => face.value?.circle ?? null);
	const wrapperEl = ref<HTMLElement | null>(null);
	const svgEl = ref<SVGSVGElement | null>(null);
	const { isKeyTarget, select, onMouseEnter, onMouseLeave } = useKeyTargetKnob(
		() => ({ value: props.value, max: props.max ?? 127 }),
		(value) => emit('change', value),
		wrapperEl,
		svgEl,
	);
	const { radius, angle, isReset, isDragging, cursor, onMouseDown, onWheel, resetToCenter } = useKnob(
		computed(() => props.value),
		computed(() => props.type ?? 'KnobMedium'),
		(value) => emit('change', value),
		knobCircle,
		computed(() => props.max ?? 127),
		() => props.defaultValue ?? 64,
	);

	const { onMouseDown: onSpinMouseDown } = useSpinnerHoldInteraction(
		'KnobSpinV',
		0,
		() => props.value,
		(_index, value) => emit('change', value),
	);

	function onKnobMouseDown(event: MouseEvent) {
		select();
		onMouseDown(event);
	}
</script>
<style scoped>
	.knob-wrapper {
		display: block;
		user-select: none;
	}

	.knob-spin-v {
		cursor: pointer;
	}
</style>
