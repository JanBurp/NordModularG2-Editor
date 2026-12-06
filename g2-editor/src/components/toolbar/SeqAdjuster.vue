<template>
	<!-- Rows the knobs act on, Events (Length, Pulses, Density) | Rotate (events and values alike) and
	     Values/Notes (Wave, Spread, Quantize). Dimmed without Seq modules. -->
	<AdjusterKnobs
		:groups="groups"
		:in-toolbar="inToolbar"
		:class="{ 'opacity-50 pointer-events-none': !seq.hasTargets }"
		data-testid="seq-adjuster"
		@change="(knob, v) => seq.setKnob(knob as SeqKnob, v)"
	>
		<template #control>
			<div
				class="flex flex-col gap-0.5 leading-none"
				title="Rows the knobs act on: 1 = values/notes (events on Seq Event), 2 = events"
				data-testid="seq-adjuster-rows"
			>
				<label v-for="(bit, i) in [SEQ_ROW1, SEQ_ROW2]" :key="bit" class="flex items-center gap-1">
					<CheckBox :model-value="(seq.rows & bit) !== 0" class="w-3! h-3!" @update:model-value="seq.setRows(seq.rows ^ bit)" />
					{{ i + 1 }}
				</label>
			</div>
		</template>
	</AdjusterKnobs>
</template>

<script setup lang="ts">
	import { computed } from 'vue';
	import AdjusterKnobs from './AdjusterKnobs.vue';
	import CheckBox from '../common/CheckBox.vue';
	import { SEQ_KNOBS, SEQ_ROW1, SEQ_ROW2, seqKnobDisplay, type SeqKnob } from '../../renderer/seqAdjuster';
	import { useSeqAdjusterStore } from '../../store/seqAdjuster';

	withDefaults(defineProps<{ inToolbar?: boolean }>(), { inToolbar: false });

	const seq = useSeqAdjusterStore();
	const knobs = computed(() =>
		SEQ_KNOBS.map(({ knob, label, centred }) => ({
			id: knob,
			label,
			centred,
			value: seq.knobs[knob],
			display: seqKnobDisplay(knob, seq.settings, seq.chains),
		})),
	);
	const rows = { id: 'rows', label: 'Row', value: 0, custom: true };
	// two groups of four, like the Patch Adjuster, so the columns line up with its knobs above
	const groups = computed(() => [[rows, ...knobs.value.slice(0, 3)], knobs.value.slice(3)]); // Row…Density, Rotate…Quantize
</script>
