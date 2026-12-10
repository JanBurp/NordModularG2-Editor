<template>
	<!-- Rounded corners (Settings → Module corners) clip the background and its edge gradients -->
	<g :style="radius > 0 ? { clipPath: `inset(0 round ${radius}px)` } : undefined">
		<!-- Main background rect with currentColor for fill inheritance -->
		<rect width="256" :height="height" :fill="moduleColor" stroke="none" />

		<!-- Edge gradient bars, b px wide (Settings → Module edge size) -->
		<template v-if="b > 0">
			<!-- Bottom gradient bar -->
			<rect width="256" :height="b" :transform="`translate(0, ${height - b})`" fill="url(#g119)" />

			<!-- Top gradient bar -->
			<rect width="256" :height="b" fill="url(#g118)" />

			<!-- Right side gradient -->
			<path :d="`M256,0 l0,${height - 1} ${-b},${-b} 0,${-(height - b)}z`" fill="url(#g117)" />

			<!-- Left side gradient -->
			<path :d="`M0,0 l0,${height - 1} ${b},${-b} 0,${-(height - b)}z`" fill="url(#g116)" />
		</template>
	</g>
</template>

<script setup lang="ts">
	import { computed } from 'vue';
	import { MODULE_COLORS } from '../../constants';
	import { useSettingsStore } from '../../store/settings';

	const props = defineProps<{
		height: number;
		colour: number;
	}>();

	const settings = useSettingsStore();
	const b = computed(() => settings.moduleBevel);
	const radius = computed(() => settings.moduleCornerRadius);
	const moduleColor = computed(() => MODULE_COLORS[props.colour] || MODULE_COLORS[0]);
</script>
