<template>
	<g v-if="pos">
		<defs v-if="pos.band > 0">
			<linearGradient :id="bandId">
				<stop offset="0" :stop-color="GRAPH_COLORS.cursor" stop-opacity="0" />
				<stop offset="0.5" :stop-color="GRAPH_COLORS.cursor" :stop-opacity="GRAPH_COLORS.cursorBandOpacity" />
				<stop offset="1" :stop-color="GRAPH_COLORS.cursor" stop-opacity="0" />
			</linearGradient>
		</defs>
		<rect v-if="pos.band > 0" :x="pos.x - pos.band" y="0" :width="pos.band * 2" :height="h" :fill="`url(#${bandId})`" />
		<line :x1="pos.x" y1="0" :x2="pos.x" :y2="h" :stroke="GRAPH_COLORS.cursor" stroke-width="1" />
	</g>
</template>
<script setup lang="ts">
	// Live time cursor in an LFO/Env graph, estimated from the module's LED edges (see graphCursor.ts).
	import { computed, useId } from 'vue';
	import type { EnvCursorInfo, LfoCursorInfo } from './graphFunctions';
	import { envCursorX, LfoCursorTracker, type CursorPos } from './graphCursor';
	import type { LedEdge } from '@/store/led';
	import { useAnimationClock } from '@/composables/useAnimationClock';
	import { useDeviceStore } from '@/store/device';
	import { GRAPH_COLORS } from '@/constants/colors';

	const props = defineProps<{ info: LfoCursorInfo | EnvCursorInfo; edge: LedEdge; w: number; h: number }>();

	const now = useAnimationClock();
	const device = useDeviceStore();
	const bandId = `graph-cursor-band-${useId()}`;
	const lfo = new LfoCursorTracker();

	const pos = computed((): CursorPos | null => {
		if (props.info.kind === 'lfo') return lfo.update(props.info, props.edge, now.value, props.w, device.bpm);
		const x = envCursorX(props.info, props.edge, now.value);
		return x === null ? null : { x, band: 0 };
	});
</script>
