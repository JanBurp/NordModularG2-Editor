import { ref, onUnmounted, type Ref } from 'vue';

// One shared requestAnimationFrame loop: `now` (performance.now() ms) updates every frame while at
// least one component uses it.
const now = ref(performance.now());
let users = 0;
let frame = 0;

function tick(): void {
	now.value = performance.now();
	frame = requestAnimationFrame(tick);
}

export function useAnimationClock(): Readonly<Ref<number>> {
	if (users++ === 0) frame = requestAnimationFrame(tick);
	onUnmounted(() => {
		if (--users === 0) cancelAnimationFrame(frame);
	});
	return now;
}
