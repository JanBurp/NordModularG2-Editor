<template>
	<!-- Envelope and tone: two groups of four. A narrower side panel (@container in SidePanel) first shrinks the
	     knob spacing and labels (cqw); only below ~420px does the tone group wrap onto a second row.
	     inToolbar: fixed sizes (cqw would resolve against the whole toolbar), one row. -->
	<div
		class="flex select-none"
		:class="inToolbar ? 'gap-x-4 text-xs/3' : 'flex-wrap gap-x-[clamp(0.5rem,4cqw,1.5rem)] gap-y-3 pt-2 text-[clamp(9px,2cqw,12px)]'"
		data-testid="patch-adjuster"
	>
		<div v-for="(group, g) in GROUPS" :key="g" class="flex">
			<div
				v-for="{ knob, label } in group"
				:key="knob"
				class="flex flex-col items-center"
				:class="inToolbar ? 'w-15 gap-1.5' : 'w-[clamp(2.75rem,10.5cqw,4rem)] gap-2'"
			>
				<Knob type="KnobReset" :value="adjuster.knobs[knob]" @change="(v) => adjuster.setKnob(knob, v)" />
				<span class="leading-none whitespace-nowrap">{{ label }}</span>
			</div>
		</div>
	</div>
</template>

<script setup lang="ts">
	import Knob from '../common/Knob.vue';
	import { ADJUSTER_KNOBS } from '../../renderer/patchAdjusterMap';
	import { usePatchAdjusterStore } from '../../store/patchAdjuster';

	withDefaults(defineProps<{ inToolbar?: boolean }>(), { inToolbar: false });

	const GROUPS = [ADJUSTER_KNOBS.slice(0, 4), ADJUSTER_KNOBS.slice(4)]; // Attack…Release, Mod. Rate…Effects
	const adjuster = usePatchAdjusterStore();
</script>
