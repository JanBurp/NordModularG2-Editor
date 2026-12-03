import { ref, computed, onUnmounted } from 'vue';
import type { ClipboardEntry } from '@/types/patch';
import type { Ref, ComputedRef } from 'vue';
import { getModule } from '../renderer/nmg2mods';
import { useUiStore } from '../store/ui';
import { MODULE_WIDTH, MODULE_ROW_HEIGHT } from '@/constants';
import { isGrabModifierPressed } from '../utils/platform';
import { clientToSvgPoint } from '../renderer/svgUtils';

type DragState = {
	indices: number[];
	startPosByIndex: Map<number, { horiz: number; vert: number }>;
	anchorIndex: number;
	dxPx: number;
	dyPx: number;
};

type ModuleDragInfo = {
	moduleIndex: number;
	clientX: number;
	clientY: number;
};

type DragGhost = { idx: number; x: number; y: number; height: number };

type AreaKey = 'va' | 'fx';

function canvasSvg(area: AreaKey): SVGSVGElement | null {
	return document.querySelector<SVGSVGElement>(`[data-canvas-area="${area}"] svg`);
}

export function useModuleDrag(
	getModules: () => any[],
	onMove: (info: { indices: number[]; dCol: number; dRow: number; anchorIndex: number; isCopy: boolean }) => void,
	onModuleClick: (index: number, shiftKey: boolean) => void,
	getZoom: () => number,
	// Modules dropped on an element marked data-library-drop (the Library pane) instead of on the canvas.
	onLibraryDrop: (indices: number[]) => void,
	// Copy of the dragged modules, for a drag released over another G2's window (useRemoteModuleDrop.ts)
	getDragEntry: (indices: number[]) => ClipboardEntry,
	// The canvas area the drag starts in; in split view the drop goes to the other area once the pointer crosses the split bar.
	sourceArea: AreaKey,
	onAreaDrop: (entry: ClipboardEntry, target: { col: number; row: number; area: AreaKey }, isCopy: boolean) => void,
): {
	dragState: Ref<DragState | null>;
	dragGhosts: ComputedRef<DragGhost[]>;
	overLibrary: Ref<boolean>;
	handleModuleDragStart: (info: ModuleDragInfo) => void;
	clearModuleDrag: () => void;
} {
	const ui = useUiStore();
	const dragState = ref<DragState | null>(null);
	// The pointer is over the Library pane: the canvas clips the ghost there, so it's drawn above it (PatchCanvas.vue).
	const overLibrary = ref(false);

	let dragModuleIndex: number | null = null;
	let dragStartClientX = 0;
	let dragStartClientY = 0;
	let dragMoved = false;
	// Built on the first exit from the window; while set, the pointer is outside it.
	let remoteEntry: ClipboardEntry | null = null;
	// Area the drop goes to (split view only), and the pointer's offset from the dragged block's top-left in canvas units.
	let targetArea: AreaKey = sourceArea;
	let grabOffset = { x: 0, y: 0 };
	let areaEntry: ClipboardEntry | null = null;
	// Set while the drop goes to the other area (its ghost is then drawn there, via ui.remoteDrag).
	const areaDrop = ref<{ col: number; row: number; area: AreaKey } | null>(null);

	const dragGhosts = computed<DragGhost[]>(() => {
		const drag = dragState.value;
		if (!drag || areaDrop.value) return [];
		return drag.indices
			.map((idx) => {
				const start = drag.startPosByIndex.get(idx);
				const mod = getModules().find((m) => m.index === idx);
				if (!start || !mod) return null;
				const height = (getModule(mod.type)?.height ?? 2) * MODULE_ROW_HEIGHT;
				return {
					idx,
					x: start.horiz * MODULE_WIDTH + drag.dxPx,
					y: start.vert * MODULE_ROW_HEIGHT + drag.dyPx,
					height,
				};
			})
			.filter((g): g is DragGhost => g !== null);
	});

	function handleModuleDragStart(info: ModuleDragInfo) {
		dragModuleIndex = info.moduleIndex;
		dragStartClientX = info.clientX;
		dragStartClientY = info.clientY;
		dragMoved = false;
		window.addEventListener('mousemove', onModuleDragMove);
		window.addEventListener('mouseup', onModuleDragEnd, true); // capture: a jack's own mouseup stops propagation (ModuleJack.vue)
		window.addEventListener('keydown', updateCopyCursor);
		window.addEventListener('keyup', updateCopyCursor);
	}

	// Copy vs move is decided on mouseup, so the cursor follows the modifier live — also on key
	// press/release while the mouse stands still.
	function updateCopyCursor(e: MouseEvent | KeyboardEvent) {
		if (dragMoved) document.body.style.cursor = isGrabModifierPressed(e) ? 'copy' : '';
	}

	function onModuleDragMove(e: MouseEvent) {
		if (dragModuleIndex === null) return;
		const dxPx = (e.clientX - dragStartClientX) / getZoom();
		const dyPx = (e.clientY - dragStartClientY) / getZoom();
		if (!dragMoved) {
			if (Math.hypot(dxPx, dyPx) < 5) return;
			const sel = ui.selectedModules;
			const indices = sel.includes(dragModuleIndex) ? [...sel] : [dragModuleIndex];
			const startPosByIndex = new Map<number, { horiz: number; vert: number }>();
			for (const id of indices) {
				const m = getModules().find((x) => x.index === id);
				if (m) startPosByIndex.set(id, { horiz: m.horiz, vert: m.vert });
			}
			if (startPosByIndex.size === 0) return;
			const startPt = clientToSvgPoint(canvasSvg(sourceArea), dragStartClientX, dragStartClientY);
			const starts = [...startPosByIndex.values()];
			grabOffset = {
				x: (startPt?.x ?? 0) - Math.min(...starts.map((p) => p.horiz)) * MODULE_WIDTH,
				y: (startPt?.y ?? 0) - Math.min(...starts.map((p) => p.vert)) * MODULE_ROW_HEIGHT,
			};
			dragState.value = { indices, startPosByIndex, anchorIndex: dragModuleIndex, dxPx: 0, dyPx: 0 };
			dragMoved = true;
			ui.draggingModules = true;
		}
		dragState.value = { ...dragState.value!, dxPx, dyPx };
		overLibrary.value = isOverLibrary(e);
		updateCopyCursor(e);
		updateAreaTarget(e);
		if (isOutsideWindow(e)) {
			remoteEntry ??= getDragEntry(dragState.value.indices);
			window.electronAPI?.drag?.move(e.screenX, e.screenY, remoteEntry);
		} else if (remoteEntry) {
			remoteEntry = null;
			window.electronAPI?.drag?.leave();
		}
	}

	// Split view: the split bar decides the drop area; on the bar itself the previous area stays.
	// In the other area the ghost is drawn by that canvas, through ui.remoteDrag (PatchCanvas.vue).
	function updateAreaTarget(e: MouseEvent) {
		if (isOutsideWindow(e)) return clearAreaGhost();
		const bar = ui.area === 2 ? document.querySelector('[data-area-split-bar]')?.getBoundingClientRect() : null;
		if (!bar) targetArea = sourceArea;
		else if (e.clientY < bar.top) targetArea = 'va';
		else if (e.clientY > bar.bottom) targetArea = 'fx';
		const pt = targetArea !== sourceArea ? clientToSvgPoint(canvasSvg(targetArea), e.clientX, e.clientY) : null;
		if (!pt) {
			clearAreaGhost();
			return;
		}
		areaEntry ??= getDragEntry(dragState.value!.indices);
		areaDrop.value = {
			col: Math.max(0, Math.round((pt.x - grabOffset.x) / MODULE_WIDTH)),
			row: Math.max(0, Math.round((pt.y - grabOffset.y) / MODULE_ROW_HEIGHT)),
			area: targetArea,
		};
		ui.remoteDrag = { ...areaDrop.value, entry: areaEntry };
	}

	function clearAreaGhost() {
		if (!areaDrop.value) return;
		areaDrop.value = null;
		ui.remoteDrag = null;
	}

	function resetAreaDrag() {
		clearAreaGhost();
		areaEntry = null;
		targetArea = sourceArea;
	}

	function isOverLibrary(e: MouseEvent) {
		return !!(e.target as Element | null)?.closest?.('[data-library-drop]');
	}

	function isOutsideWindow(e: MouseEvent) {
		return e.clientX < 0 || e.clientY < 0 || e.clientX >= window.innerWidth || e.clientY >= window.innerHeight;
	}

	function onModuleDragEnd(e: MouseEvent) {
		window.removeEventListener('mousemove', onModuleDragMove);
		window.removeEventListener('mouseup', onModuleDragEnd, true);
		window.removeEventListener('keydown', updateCopyCursor);
		window.removeEventListener('keyup', updateCopyCursor);
		document.body.style.cursor = '';
		const moduleIndex = dragModuleIndex;
		dragModuleIndex = null;
		const drag = dragState.value;
		const areaTarget = areaDrop.value;
		const entry = areaEntry;
		resetAreaDrag();
		dragState.value = null;
		overLibrary.value = false;
		ui.draggingModules = false;
		if (drag && isOverLibrary(e)) {
			onLibraryDrop(drag.indices);
		} else if (drag && isOutsideWindow(e)) {
			// Always a copy: the source patch stays untouched.
			window.electronAPI?.drag?.drop(e.screenX, e.screenY, remoteEntry ?? getDragEntry(drag.indices));
		} else if (areaTarget && entry) {
			onAreaDrop(entry, areaTarget, isGrabModifierPressed(e));
		} else if (drag && moduleIndex !== null) {
			const anchorStart = drag.startPosByIndex.get(drag.anchorIndex)!;
			const anchorTargetCol = Math.max(0, Math.round(anchorStart.horiz + drag.dxPx / MODULE_WIDTH));
			const anchorTargetRow = Math.max(0, Math.round(anchorStart.vert + drag.dyPx / MODULE_ROW_HEIGHT));
			const dCol = anchorTargetCol - anchorStart.horiz;
			const dRow = anchorTargetRow - anchorStart.vert;
			if (dCol !== 0 || dRow !== 0) {
				onMove({ indices: drag.indices, dCol, dRow, anchorIndex: drag.anchorIndex, isCopy: isGrabModifierPressed(e) });
			}
		} else if (moduleIndex !== null) {
			onModuleClick(moduleIndex, e.shiftKey);
		}
		dragMoved = false;
		remoteEntry = null;
	}

	function clearModuleDrag() {
		dragState.value = null;
		overLibrary.value = false;
		ui.draggingModules = false;
		dragModuleIndex = null;
		dragMoved = false;
		if (remoteEntry) window.electronAPI?.drag?.leave();
		remoteEntry = null;
		resetAreaDrag();
		document.body.style.cursor = '';
		window.removeEventListener('mousemove', onModuleDragMove);
		window.removeEventListener('mouseup', onModuleDragEnd, true);
		window.removeEventListener('keydown', updateCopyCursor);
		window.removeEventListener('keyup', updateCopyCursor);
	}

	onUnmounted(() => {
		clearModuleDrag();
	});

	return { dragState, dragGhosts, overLibrary, handleModuleDragStart, clearModuleDrag };
}
