import { beforeEach, describe, expect, it } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { useWheelInteraction } from '../useWheelInteraction';
import { useSettingsStore } from '../../store/settings';

// Mouse notch: wheelDeltaY is ±120 whatever deltaY the OS reports. Trackpad: wheelDeltaY === -3 * deltaY.
function mouseWheel(deltaY: number, timeStamp = 0) {
	return { deltaY, wheelDeltaY: -Math.sign(deltaY) * 120, timeStamp, preventDefault() {} } as unknown as WheelEvent;
}
function trackpadWheel(deltaY: number, timeStamp = 0) {
	return { deltaY, wheelDeltaY: -3 * deltaY, timeStamp, preventDefault() {} } as unknown as WheelEvent;
}

function setup(start = 64) {
	let value = start;
	const { onWheel } = useWheelInteraction(
		() => value,
		(v) => (value = v),
	);
	return { onWheel, value: () => value };
}

describe('useWheelInteraction', () => {
	beforeEach(() => setActivePinia(createPinia()));

	it('moves a mouse notch exactly 1 step at sensitivity 0.25 and 1, whatever the delta', () => {
		const settings = useSettingsStore();
		for (const sens of [0.25, 1]) {
			settings.wheelSensitivity = sens;
			const w = setup();
			w.onWheel(mouseWheel(100));
			expect(w.value()).toBe(65);
			w.onWheel(mouseWheel(-347));
			expect(w.value()).toBe(64);
		}
	});

	it('scales mouse notches above sensitivity 1', () => {
		useSettingsStore().wheelSensitivity = 3;
		const w = setup();
		w.onWheel(mouseWheel(4));
		expect(w.value()).toBe(67);
	});

	it('reverses the direction', () => {
		useSettingsStore().wheelReverse = true;
		const w = setup();
		w.onWheel(mouseWheel(100));
		expect(w.value()).toBe(63);
	});

	it('accumulates trackpad deltas, dropping leftovers after idle', () => {
		const w = setup();
		w.onWheel(trackpadWheel(6, 0));
		expect(w.value()).toBe(64);
		w.onWheel(trackpadWheel(6, 10));
		expect(w.value()).toBe(65); // 12 → 1 step, 2 left over
		w.onWheel(trackpadWheel(8, 1000)); // leftover dropped: 8 < 10
		expect(w.value()).toBe(65);
	});
});
