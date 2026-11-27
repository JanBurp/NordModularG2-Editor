import { computed, watch } from 'vue';
import { usePatchAdjusterStore } from '@/store/patchAdjuster';
import { useSlotsStore } from '@/store/slots';
import { useUiStore } from '@/store/ui';

// Once per device view (App.vue), so the Adjuster also commits while its pane is closed (MIDI targets).
export function usePatchAdjusterCommit(): void {
	const adjuster = usePatchAdjusterStore();
	const slotsStore = useSlotsStore();
	const ui = useUiStore();

	// Commit points of the original (ResetUntouchedData): variation/slot focus change, and any param
	// dump — a patch load or module add/delete. Not the patch object itself: mutations like move or
	// recolour replace it too, and those must not re-centre the knobs.
	const moduleSet = computed(() =>
		slotsStore.slots[ui.slotInFocus]?.patch?.areas.map((a) => a.modules.map((m) => `${m.index}:${m.type}`).join(',')).join('|'),
	);

	watch([() => ui.slotInFocus, () => ui.variation, () => slotsStore.slots[ui.slotInFocus]?.name, moduleSet], () => adjuster.commit());
	adjuster.commit();
}
