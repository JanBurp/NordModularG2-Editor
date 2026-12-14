<template>
	<template v-if="ve.type === 'ledGroup'">
		<rect
			v-for="(led, i) in ve.leds as any"
			:key="i"
			:x="led.x + 1"
			:y="led.y"
			:width="ve.w"
			height="6.5"
			:fill="ledGroupLit(activeStep, i, (ve.leds as any).length) ? LED.on : LED.off"
			:stroke="PANEL.ink"
			pointer-events="none"
		/>
	</template>
	<template v-else-if="ve.type === 'ledArray'">
		<rect
			v-for="i in ve.cnt || 1"
			:key="`led-${i}`"
			:x="(ve.x || 0) + 1 + (Number(i) - 1) * (Number(ve.xo) || 0)"
			:y="ve.y"
			:width="ve.w"
			height="6.5"
			:fill="ledGroupLit(activeStep, i - 1, Number(ve.cnt) || 1) ? LED.on : LED.off"
			:stroke="PANEL.ink"
			pointer-events="none"
		/>
	</template>
	<rect v-else pointer-events="none" :x="(ve.x || 0) + 1" :y="ve.y" :width="ve.w" height="6.5" :fill="ledOn ? LED.on : LED.off" :stroke="PANEL.ink" />
</template>
<script setup lang="ts">
	import { LED, PANEL } from '@/constants/colors';
	import type { VisualElement } from '../../types';
	import { ledGroupLit } from '@/store/led';
	defineProps<{
		ve: VisualElement;
		ledOn: boolean;
		activeStep: number;
	}>();
</script>
