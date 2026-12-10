import { useSettingsStore } from '@/store/settings';
import { clamp } from '@/utils/math';

// Amount of accumulated trackpad delta needed to move the value by one step (at sensitivity 1).
const WHEEL_DELTA_PER_STEP = 10;
// Leftover trackpad delta older than this is dropped, so a new gesture starts from zero.
const ACCUMULATOR_IDLE_MS = 300;

// Chromium heuristic: trackpad wheel events report wheelDeltaY === -3 * deltaY; mouse-wheel notches don't.
export function isTrackpadWheel(e: WheelEvent) {
	const wheelDeltaY = (e as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY;
	return wheelDeltaY !== undefined && wheelDeltaY === -3 * e.deltaY;
}

// Generic wheel-to-value-step handler shared by knobs and sliders. Independent of
// KnobMode (vertical/horizontal/circular) since it only reacts to the wheel's deltaY.
// A mouse-wheel notch moves a fixed number of steps (1 up to sensitivity 1), whatever delta the OS
// reports (it varies with platform and acceleration); trackpad deltas accumulate for smooth control.
export function useWheelInteraction(getValue: () => number, onChange: (value: number) => void, getMax: () => number = () => 127, min = 0) {
	const settings = useSettingsStore();
	let accumulated = 0;
	let lastTime = 0;

	function onWheel(event: WheelEvent) {
		event.preventDefault();
		const delta = settings.wheelReverse ? -event.deltaY : event.deltaY;
		let steps: number;
		if (isTrackpadWheel(event)) {
			if (event.timeStamp - lastTime > ACCUMULATOR_IDLE_MS) accumulated = 0;
			lastTime = event.timeStamp;
			accumulated += delta * settings.wheelSensitivity;
			steps = Math.trunc(accumulated / WHEEL_DELTA_PER_STEP);
			accumulated -= steps * WHEEL_DELTA_PER_STEP;
		} else {
			steps = Math.sign(delta) * Math.max(1, Math.round(settings.wheelSensitivity));
		}
		if (steps === 0) return;

		const newValue = clamp(getValue() + steps, min, getMax());
		if (newValue !== getValue()) onChange(newValue);
	}

	return { onWheel };
}
