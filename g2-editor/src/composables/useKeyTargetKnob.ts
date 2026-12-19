// The arrow keys' (and MIDI "Focused parameter"'s) target among the editor's own knobs: a toolbar
// Knob.vue or a Parameter Overview cell. It takes the keys when it's hovered (settings.hoverKeyTarget),
// or when it's selected (clicked) and nothing else (toolbar knob or canvas param) is hovered.
import { computed, onMounted, onUnmounted, ref, shallowRef, watch, type Ref } from 'vue';
import { clamp } from '@/utils/math';
import { blurFocusedControl, isFormField } from '@/utils/focus';
import { useSettingsStore } from '@/store/settings';
import { useUiStore } from '@/store/ui';

export type KeyTargetKnob = { id: number; get: () => { value: number; max: number }; change: (value: number) => void };
// The knob the arrow keys change right now, for the MIDI "Focused parameter" (midi/targets.ts).
export const keyTargetKnob = shallowRef<KeyTargetKnob | null>(null);

const ALT_STEP = 16; // same big step as ALT+ArrowUp/Down in useModuleKeyboard
let nextKnobId = 0;
let mountedCount = 0;

// Every knob that's a key target now, latest last: a hovered toolbar knob claims over the Overview's sticky
// cell, and when it lets go the cell gets the keys (and MIDI) back.
const claimants: KeyTargetKnob[] = [];
function release(k: KeyTargetKnob) {
	const i = claimants.indexOf(k);
	if (i >= 0) claimants.splice(i, 1);
	if (keyTargetKnob.value === k) keyTargetKnob.value = claimants.at(-1) ?? null;
}
function claim(k: KeyTargetKnob) {
	release(k);
	claimants.push(k);
	keyTargetKnob.value = k;
}

// One listener for all knobs, so the arrow keys always change the same knob as MIDI (keyTargetKnob).
// Capture phase + stopImmediatePropagation so the canvas handler (useModuleKeyboard) doesn't also act on the arrow key.
// Shift+arrows are navigation (useModuleKeyboard, or the Parameter Overview's own), never a value change.
function onWindowKeydown(e: KeyboardEvent) {
	const k = keyTargetKnob.value;
	if (!k || e.shiftKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
	if (isFormField(document.activeElement)) return;
	const { value, max } = k.get();
	const delta = (e.key === 'ArrowUp' ? 1 : -1) * (e.altKey ? ALT_STEP : 1);
	const newValue = clamp(value + delta, 0, max);
	if (newValue !== value) k.change(newValue);
	e.preventDefault();
	e.stopImmediatePropagation();
}

export function useKeyTargetKnob(
	get: () => { value: number; max: number },
	change: (value: number) => void,
	rootEl: Readonly<Ref<Element | null>>, // a mousedown outside it deselects
	hoverEl: Readonly<Ref<Element | null>>, // the element carrying onMouseEnter/onMouseLeave
	enabled: () => boolean = () => true,
	selected: Ref<boolean> = ref(false), // owned by the caller when it moves the selection itself (Parameter Overview)
	// Sticky focus (Parameter Overview): the selection keeps the keys while the mouse hovers elsewhere,
	// and with settings.hoverKeyTarget a hover selects instead of only targeting while hovered.
	stickyFocus = false,
) {
	const settings = useSettingsStore();
	const uiStore = useUiStore();
	const knobId = nextKnobId++;

	const isKeyTarget = computed(() => {
		if (!enabled()) return false;
		if (stickyFocus && selected.value) return true;
		const hoverMode = settings.hoverKeyTarget && (uiStore.hoveredKnob !== null || uiStore.hoveredParam !== null);
		return hoverMode ? uiStore.hoveredKnob === knobId : selected.value;
	});
	const asKeyTarget: KeyTargetKnob = { id: knobId, get, change };
	watch(isKeyTarget, (on) => (on ? claim(asKeyTarget) : release(asKeyTarget)));

	function onMouseEnter(e: MouseEvent) {
		if (!settings.hoverKeyTarget || e.buttons !== 0) return;
		if (stickyFocus) selected.value = true;
		uiStore.hoveredKnob = knobId;
		uiStore.selectedParamByCursor = false; // like a hovered canvas param: the mouse takes over
		blurFocusedControl();
	}
	// Alt+drag assign makes the knob pointer-events-none while Alt is held, which fires a mouseleave
	// with the pointer still on it; keep the hover then and release it once the pointer really leaves.
	function isPointerInside(e: MouseEvent) {
		const r = hoverEl.value?.getBoundingClientRect();
		return !!r && e.clientX >= r.left && e.clientX < r.right && e.clientY >= r.top && e.clientY < r.bottom;
	}
	function releaseHover() {
		window.removeEventListener('mousemove', onMaskedMouseMove);
		if (uiStore.hoveredKnob === knobId) uiStore.hoveredKnob = null;
	}
	function onMaskedMouseMove(e: MouseEvent) {
		if (!isPointerInside(e)) releaseHover();
	}
	function onMouseLeave(e: MouseEvent) {
		if (uiStore.hoveredKnob === knobId && isPointerInside(e)) window.addEventListener('mousemove', onMaskedMouseMove);
		else releaseHover();
	}

	// A mousedown anywhere outside this knob deselects it.
	function onWindowMouseDown(e: MouseEvent) {
		if (!rootEl.value?.contains(e.target as Node)) selected.value = false;
	}

	onMounted(() => {
		window.addEventListener('mousedown', onWindowMouseDown);
		if (mountedCount++ === 0) window.addEventListener('keydown', onWindowKeydown, true);
	});
	onUnmounted(() => {
		window.removeEventListener('mousedown', onWindowMouseDown);
		if (--mountedCount === 0) window.removeEventListener('keydown', onWindowKeydown, true);
		releaseHover();
		release(asKeyTarget);
	});

	return { isKeyTarget, select: () => (selected.value = true), onMouseEnter, onMouseLeave };
}
