<template>
	<rect pointer-events="none" :x="ve.x" :y="ve.y" :width="ve.w" height="14" :fill="PANEL.valueBg" />
	<text
		v-if="ve.ref !== undefined"
		pointer-events="none"
		:x="(ve.x || 0) + (ve.w || 0) / 2"
		:y="(ve.y || 0) + 10"
		:fill="PANEL.valueText"
		font-size="8"
		text-anchor="middle"
	>
		{{ formatParamDisplay(moduleDef, Array.isArray(ve.ref) ? ve.ref[0] : ve.ref, values, modes) }}
	</text>
</template>
<script setup lang="ts">
	import { PANEL } from '@/constants/colors';
	import type { VisualElement, ModuleDefinition } from '../../types';
	import { formatParamDisplay } from '@/utils/moduleControls';

	defineProps<{
		ve: VisualElement;
		moduleDef: ModuleDefinition;
		values: number[];
		modes?: number[];
	}>();
</script>
