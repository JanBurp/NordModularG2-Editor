<template>
	<!-- The parent puts the drag/drop/context-menu handlers on this root (attribute fallthrough) -->
	<div ref="rootRef" class="min-w-0">
		<!-- a continuation dash-run: only the dashes are clipped, the run's closing "]" always stays visible -->
		<div v-if="cell.moduleHeader.startsWith('—')" class="flex justify-center font-bold">
			<span class="min-w-0 overflow-hidden whitespace-nowrap">{{ cell.moduleHeader.replace(']', '') }}</span>
			<span v-if="cell.moduleHeader.endsWith(']')" class="shrink-0">]</span>
		</div>
		<div v-else class="truncate font-bold text-center">{{ cell.moduleHeader }}</div>
		<!-- Drag (and wheel, on the selected cell only, so the list still scrolls) adjusts the value like a toolbar knob (useKnob.ts); a click (or hover, with
		     settings.hoverKeyTarget) also makes it the arrow keys' and MIDI "Focused parameter"'s target.
		     Under Alt the box goes pointer-events-none, so the Alt+drag assign/swap starts on the root instead. -->
		<div
			ref="boxRef"
			:class="{ 'pointer-events-none': altHeld }"
			:style="{ cursor: target ? cursor : undefined }"
			@mousedown="onBoxMouseDown"
			@wheel="target && focused && onWheel($event)"
			@mouseenter="target && onMouseEnter($event)"
			@mouseleave="onMouseLeave"
		>
			<VuMeterBar v-if="showMeter" :value="cell.value" :label="cell.paramLabel" />
			<div
				v-else
				class="param-display px-px! text-[0.92em]"
				:class="{ 'param-display-empty': !cell.assignment, 'cursor-[inherit]!': target, 'ring-1 ring-content-primary': isKeyTarget }"
			>
				<div class="truncate">{{ text }}</div>
				<div v-if="valueText !== undefined" class="truncate">{{ valueText }}</div>
			</div>
		</div>
	</div>
</template>

<script setup lang="ts">
	import { computed, ref } from 'vue';
	import VuMeterBar from '../common/VuMeterBar.vue';
	import { useKnob } from '../../composables/useKnob';
	import { useAltHeld } from '../../composables/useParamPageAssign';
	import { useKeyTargetKnob } from '../../composables/useKeyTargetKnob';
	import type { Cell, EditTarget } from '../../composables/useParamPageCells';

	const props = defineProps<{
		cell: Cell;
		text: string;
		valueText?: string; // second line; undefined = not shown
		showMeter: boolean;
		target: EditTarget | null; // what drag/wheel/keys/MIDI change; null = not editable (e.g. Show Values off)
		focused: boolean; // the pane's selected cell: keeps the keys/MIDI focus, moved with Shift+arrows
	}>();
	const emit = defineEmits<{ change: [value: number]; focus: [on: boolean] }>();

	const { altHeld } = useAltHeld();
	const rootRef = ref<HTMLElement | null>(null);
	const boxRef = ref<HTMLElement | null>(null);
	const { cursor, onMouseDown, onWheel } = useKnob(
		computed(() => props.target?.value ?? 0),
		computed(() => 'KnobMedium'),
		(value) => emit('change', value),
		boxRef,
		computed(() => props.target?.max ?? 127),
		() => props.target?.defaultValue ?? 0,
	);
	const { isKeyTarget, select, onMouseEnter, onMouseLeave } = useKeyTargetKnob(
		() => ({ value: props.target?.value ?? 0, max: props.target?.max ?? 127 }),
		(value) => emit('change', value),
		rootRef,
		boxRef,
		() => !!props.target,
		computed({ get: () => props.focused, set: (on) => emit('focus', on) }),
		true,
	);

	function onBoxMouseDown(e: MouseEvent) {
		if (!props.target) return;
		select();
		onMouseDown(e);
	}
</script>
