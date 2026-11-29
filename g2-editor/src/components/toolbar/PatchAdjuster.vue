<template>
	<AdjusterKnobs :groups="groups" :in-toolbar="inToolbar" data-testid="patch-adjuster" @change="(knob, v) => adjuster.setKnob(knob as AdjusterKnob, v)" />
</template>

<script setup lang="ts">
	import { computed } from 'vue';
	import AdjusterKnobs from './AdjusterKnobs.vue';
	import { ADJUSTER_KNOBS, type AdjusterKnob } from '../../renderer/patchAdjusterMap';
	import { usePatchAdjusterStore } from '../../store/patchAdjuster';

	withDefaults(defineProps<{ inToolbar?: boolean }>(), { inToolbar: false });

	const adjuster = usePatchAdjusterStore();
	const knobs = computed(() => ADJUSTER_KNOBS.map(({ knob, label }) => ({ id: knob, label, value: adjuster.knobs[knob] })));
	const groups = computed(() => [knobs.value.slice(0, 4), knobs.value.slice(4)]); // Attack…Release, Mod. Rate…Effects
</script>
