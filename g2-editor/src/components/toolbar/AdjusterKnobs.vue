<template>
	<!-- The knob grid of the Patch and Sequencer Adjusters: two groups of four. A narrower side panel (@container in
	     SidePanel) first shrinks the knob spacing (cqw); only when the knobs no longer fit at their minimum width
	     (wide enough for "Quantize") does the second group wrap onto a second row. inToolbar: fixed sizes (cqw would resolve against the whole toolbar), one row, and the value
	     text only as a tooltip. -->
	<div class="flex select-none" :class="inToolbar ? 'gap-x-4 text-xs/3' : 'flex-wrap gap-x-[clamp(0.5rem,4cqw,1.5rem)] gap-y-3 pt-2 text-xs'">
		<div v-for="(group, g) in groups" :key="g" class="flex">
			<div
				v-for="k in group"
				:key="k.id"
				class="flex flex-col items-center"
				:class="inToolbar ? 'w-15 gap-1.5' : 'w-[clamp(3.25rem,10.5cqw,4rem)] gap-2'"
				:title="inToolbar ? k.display : undefined"
			>
				<!-- custom control in the knob's place (knob-sized, so the labels line up) -->
				<div v-if="k.custom" class="h-[26px] flex flex-col justify-center"><slot name="control" :item="k" /></div>
				<Knob
					v-else
					:type="k.centred === false ? 'KnobMedium' : 'KnobReset'"
					:default-value="k.centred === false ? 0 : undefined"
					:value="k.value"
					@change="(v) => emit('change', k.id, v)"
				/>
				<span class="leading-none whitespace-nowrap">{{ k.label }}</span>
				<span v-if="k.display !== undefined && !inToolbar" class="leading-none whitespace-nowrap text-content-muted">{{ k.display }}</span>
			</div>
		</div>
	</div>
</template>

<script setup lang="ts">
	import Knob from '../common/Knob.vue';

	export interface AdjusterKnobItem {
		id: string;
		label: string;
		value: number;
		display?: string; // value text, under the label (toolbar: tooltip)
		centred?: boolean; // default true: KnobReset (64 = neutral); false: neutral fully left (0)
		custom?: boolean; // the `control` slot instead of a knob (value unused)
	}

	withDefaults(defineProps<{ groups: AdjusterKnobItem[][]; inToolbar?: boolean }>(), { inToolbar: false });
	const emit = defineEmits<{ change: [id: string, value: number] }>();
</script>
