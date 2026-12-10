// Patch canvas background (Settings → Editor Options, and the empty canvas's context menu): the theme colour,
// a preset or own colour, or a preset or own image, tiled.
import { computed, ref, watch } from 'vue';
import { useSettingsStore } from '@/store/settings';
import { CANVAS_BACKGROUNDS, type CanvasBackground, type GridDrawing } from '@/constants/canvasBackgrounds';
import { CANVAS_BACKGROUND_COLORS } from '@/constants/colors';
import { showToast } from './useToast';
import type { ContextMenuItem, ContextMenuSwatch } from '@/types';

type BackgroundSetting = { id: string; color: string; image: string };
export type BackgroundTile = { href: string; width: number; height: number };

/** The canvas background: a colour, or an image tiled at its size in canvas units (it scales with the zoom); neither =
 *  the theme colour. An own image needs its loaded size. A module-grid drawing (grid) is drawn per cell instead of
 *  tiled, as pattern tiles drift off the grid at zooms where a column isn't whole device pixels; its tile is the preview. */
export function canvasBackground(
	{ id, color, image }: BackgroundSetting,
	imageSize: [number, number] | null,
): { color?: string; tile?: BackgroundTile; grid?: GridDrawing } {
	if (id === 'color' && color) return { color };
	if (id === 'custom') return image && imageSize ? { tile: { href: image, width: imageSize[0], height: imageSize[1] } } : {};
	const bg = CANVAS_BACKGROUNDS.find((b) => b.id === id);
	if (bg?.color) return { color: bg.color };
	if (bg?.image && bg.size) return { tile: { href: bg.image, width: bg.size[0], height: bg.size[1] }, ...(bg.grid && { grid: bg.grid }) };
	return {};
}

// One hidden colour input for the whole app: the menu closes while the OS colour panel is open, so the input can't live in it.
let colorInput: HTMLInputElement | null = null;
function openColorPicker(current: string, onPick: (hex: string) => void) {
	if (!colorInput) {
		colorInput = document.createElement('input');
		colorInput.type = 'color';
		colorInput.style.cssText = 'position:fixed;left:50%;top:50%;width:0;height:0;opacity:0;pointer-events:none';
		document.body.appendChild(colorInput);
	}
	colorInput.value = current;
	colorInput.oninput = () => onPick(colorInput!.value);
	colorInput.click();
}

export function useCanvasBackground() {
	const settings = useSettingsStore();
	// The own image (a file in userData, loaded as a data URL) and its size, for its tile
	const image = ref('');
	const imageSize = ref<[number, number] | null>(null);
	watch(
		() => settings.canvasBackgroundImage,
		async (name) => {
			image.value = '';
			imageSize.value = null;
			const src = name ? await window.electronAPI.readCanvasBackground(name) : null;
			if (!src || name !== settings.canvasBackgroundImage) return;
			image.value = src;
			const img = document.createElement('img');
			img.onload = () => (imageSize.value = [img.naturalWidth, img.naturalHeight]);
			img.src = src;
		},
		{ immediate: true },
	);
	const setting = computed(() => ({ id: settings.canvasBackground, color: settings.canvasBackgroundColor, image: image.value }));

	const background = computed(() => canvasBackground(setting.value, imageSize.value));
	// Preview of the current background (Settings row)
	const previewStyle = computed(() => {
		const { color, tile } = background.value;
		if (tile) return { backgroundImage: `url("${tile.href}")`, backgroundSize: `${tile.width}px ${tile.height}px` };
		return { backgroundColor: color ?? 'var(--color-surface-2)' };
	});

	function pickColor() {
		openColorPicker(settings.canvasBackgroundColor || CANVAS_BACKGROUND_COLORS.clavia, (hex) => settings.setCanvasBackground('color', hex));
	}

	async function chooseImage() {
		const result = await window.electronAPI.chooseCanvasBackground();
		if (result.success && result.name) settings.setCanvasBackground('custom', result.name);
		else if (result.error) showToast(result.error);
	}

	function menuItems(): ContextMenuItem[] {
		const set = (id: string) => () => settings.setCanvasBackground(id);
		const swatch = (b: CanvasBackground): ContextMenuSwatch => ({ color: b.color ?? 'transparent', image: b.image, title: b.label, action: set(b.id) });
		const colors = CANVAS_BACKGROUNDS.filter((b) => b.color).map(swatch);
		const images = CANVAS_BACKGROUNDS.filter((b) => b.image).map(swatch);
		if (settings.canvasBackgroundColor) colors.push({ color: settings.canvasBackgroundColor, title: 'Own colour', action: set('color') });
		if (image.value) images.push({ color: 'transparent', image: image.value, title: 'Own image', action: set('custom') });
		return [
			{
				type: 'swatches',
				swatches: [{ color: 'var(--color-surface-2)', label: 'Default', title: 'The theme colour', fullWidth: true, action: set('default') }],
			},
			{ type: 'header', label: 'Colours' },
			{ type: 'swatches', swatches: colors },
			{ label: 'Pick Colour…', action: pickColor },
			{ type: 'separator' },
			{ type: 'header', label: 'Images (tiled)' },
			{ type: 'swatches', swatches: images },
			{ label: 'Choose Image File…', action: () => void chooseImage() },
		];
	}

	return { background, previewStyle, menuItems };
}
