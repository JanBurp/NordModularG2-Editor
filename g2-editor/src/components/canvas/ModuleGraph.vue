<template>
	<g class="graph">
		<rect :x="ve.x" :y="ve.y" :width="ve.w" :height="ve.h" :fill="ve.type === 'graphenv' ? colors.bgEnv : colors.bg" />

		<svg v-if="result" :x="(ve.x ?? 0) + 0.5" :y="ve.y" :width="ve.w" :height="ve.h" overflow="hidden" style="overflow: hidden">
			<template v-if="result.kind === 'path'">
				<line
					v-if="result.zeroLine"
					x1="0"
					:y1="(ve.h ?? 0) / 2"
					:x2="ve.w ?? 0"
					:y2="(ve.h ?? 0) / 2"
					:stroke="colors.dimLine"
					:stroke-opacity="colors.dimLineOpacity"
					stroke-width="0.5"
				/>
				<path
					v-if="result.dimmed"
					:d="result.dimmed"
					:transform="result.transform"
					:stroke="colors.dimLine"
					:stroke-opacity="colors.dimLineOpacity"
					stroke-width="0.5"
					fill="none"
				/>
				<path v-if="result.dFill" :d="result.dFill" :transform="result.transform" stroke="none" :fill="result.fill ?? 'none'" />
				<path v-if="result.d" :d="result.d" :transform="result.transform" :stroke="colors.curveStroke" :fill="strokePathFill" />
				<GraphCursor
					v-if="settings.showGraphCursor && device.status === DeviceStatus.Connected && result.cursor && ledEdge"
					:info="result.cursor"
					:edge="ledEdge"
					:w="ve.w ?? 0"
					:h="ve.h ?? 0"
				/>
				<text v-if="result.label" :x="result.label.x" :y="result.label.y" :fill="colors.label" font-size="9" text-anchor="end">
					{{ result.label.text }}
				</text>
			</template>
			<template v-else-if="result.kind === 'dx'">
				<path :d="result.d" :stroke="colors.dxLine" fill="none" />
				<g v-for="node in result.nodes" :key="node.label" :transform="`translate(${node.x},${node.y})`">
					<rect width="18" height="11" :fill="colors.dxNodeBg" />
					<text x="6.5" y="9" :fill="colors.dxNodeText" font-size="9">{{ node.label }}</text>
				</g>
			</template>
		</svg>
	</g>
</template>
<script setup lang="ts">
	import { computed } from 'vue';
	import type { VisualElement } from '../../types';
	import { getGraph } from './graphFunctions';
	import GraphCursor from './GraphCursor.vue';
	import type { LedEdge } from '@/store/led';
	import { GRAPH_COLORS } from '../../constants/colors';
	import { useSettingsStore } from '@/store/settings';
	import { useDeviceStore, DeviceStatus } from '@/store/device';

	const props = defineProps<{
		ve: VisualElement;
		lv?: number[];
		modes?: number[];
		moduleId?: number;
		ledEdge?: LedEdge; // the module's LED edges, for the LFO/Env time cursor
	}>();

	const colors = GRAPH_COLORS;
	const settings = useSettingsStore();
	const device = useDeviceStore();

	const result = computed(() => getGraph(props.ve, props.lv, props.modes, props.moduleId));

	const strokePathFill = computed(() => {
		const r = result.value;
		if (!r || r.kind !== 'path') return 'none';
		if (r.dFill) return 'none';
		if (r.fill !== undefined) return r.fill;
		return props.ve.type === 'graphenv' ? colors.areaFill : 'none';
	});
</script>
<style scoped>
	.graph {
		pointer-events: none;
	}
</style>
