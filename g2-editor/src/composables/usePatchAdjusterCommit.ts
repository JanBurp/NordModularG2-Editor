import { computed, watch } from 'vue';
import { usePatchAdjusterStore } from '@/store/patchAdjuster';
import { useSeqAdjusterStore } from '@/store/seqAdjuster';
import { useSlotsStore } from '@/store/slots';
import { useUiStore } from '@/store/ui';

// Once per device view (App.vue), so the Adjusters also commit while their pane is closed (MIDI targets).
export function usePatchAdjusterCommit(): void {
	const adjuster = usePatchAdjusterStore();
	const seqAdjuster = useSeqAdjusterStore();
	const slotsStore = useSlotsStore();
	const ui = useUiStore();

	// Commit points of the original (ResetUntouchedData): variation/slot focus change, and any param
	// dump — a patch load or module add/delete. Not the patch object itself: mutations like move or
	// recolour replace it too, and those must not re-centre the knobs.
	const moduleSet = computed(() =>
		slotsStore.slots[ui.slotInFocus]?.patch?.areas.map((a) => a.modules.map((m) => `${m.index}:${m.type}`).join(',')).join('|'),
	);
	const commitPoints = [() => ui.slotInFocus, () => ui.variation, () => slotsStore.slots[ui.slotInFocus]?.name, moduleSet];

	watch(commitPoints, () => {
		adjuster.commit();
		seqAdjuster.commit();
	});
	adjuster.commit();
	seqAdjuster.commit();

	// Sequencer Adjuster only: its targets follow the selection, and its chains the Link cables.
	const cables = computed(() =>
		slotsStore.slots[ui.slotInFocus]?.patch?.areas
			.map((a) => a.cableList.map((c) => `${c.smod}:${c.scon}:${c.dmod}:${c.dcon}:${c.dir}`).join(','))
			.join('|'),
	);
	watch([() => ui.selectedModules.join(','), () => ui.selectedModulesArea, cables], () => seqAdjuster.commit());
	// A step edited elsewhere (canvas, hardware, undo of another edit): new snapshot. After a macrotask, because
	// undo/redo of an adjuster move first restores the params and only then (after an await) its knob.
	watch(
		() => seqAdjuster.drift,
		(drift) => drift && setTimeout(() => seqAdjuster.drift && seqAdjuster.commit()),
	);
}
