import { nextTick } from 'vue';
import { useUiStore } from '@/store/ui';

// Bring a module into view: show its area (unless split), select it (unless `select` is false) and scroll the canvas to it.
export async function revealModule(area: 'voice' | 'fx', moduleIndex: number, select = true): Promise<void> {
	const uiStore = useUiStore();
	const target = area === 'voice' ? 1 : 0;
	if (uiStore.area !== 2 && uiStore.area !== target) uiStore.setAreaMode(target);
	const location = area === 'voice' ? 'va' : 'fx';
	if (select) uiStore.selectModules([moduleIndex], location);
	await nextTick();
	document
		.querySelector(`[data-testid="canvas-${location}"] [data-module-idx="${moduleIndex}"]`)
		?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
}
