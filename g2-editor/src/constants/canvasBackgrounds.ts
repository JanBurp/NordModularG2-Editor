// Patch canvas background presets: colours, images tiled at their size (scaled with the canvas zoom), or
// module-grid drawings.
import { CANVAS_BACKGROUND_COLORS as C } from './colors';
import { MODULE_WIDTH as W, MODULE_ROW_HEIGHT as H } from './ui';
import claviaTile from '@/assets/backgrounds/clavia-g2.jpg';
import dotsTile from '@/assets/backgrounds/dots.svg';
import noiseTile from '@/assets/backgrounds/noise.svg';
import aluminiumTile from '@/assets/backgrounds/aluminium.svg';
import woodTile from '@/assets/backgrounds/wood.svg';
import blackPanelTile from '@/assets/backgrounds/black-panel.svg';

/** SVG markup over cols × rows module cells, in canvas units. */
export type GridDrawing = (cols: number, rows: number) => string;

export type CanvasBackground = { id: string; label: string; color?: string; image?: string; size?: [number, number]; grid?: GridDrawing };

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

// Lines on the column and row edges
const moduleGrid: GridDrawing = (cols, rows) => {
	const [w, h] = [cols * W, rows * H];
	const rowLines = range(rows + 1)
		.map((r) => `M0 ${r * H}H${w}`)
		.join('');
	const colLines = range(cols + 1)
		.map((c) => `M${c * W} 0V${h}`)
		.join('');
	return `<rect width="${w}" height="${h}" fill="#9a9aa2"/><path d="${rowLines}" stroke="#86868e"/><path d="${colLines}" stroke="#6a6a72" stroke-width="2"/>`;
};

// Two rails per column edge, one under each module's edge, with a round hole per row
const rackRails: GridDrawing = (cols, rows) => {
	const [w, h] = [cols * W, rows * H];
	const railXs = range(cols).flatMap((c) => [c * W + 1, c * W + W - 9]);
	const rails = railXs.map((x) => `M${x} 0h8V${h}h-8z`).join('');
	const holes = railXs.flatMap((x) => range(rows).map((r) => `M${x + 1.5} ${r * H + 8}a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0`)).join('');
	return `<rect width="${w}" height="${h}" fill="#26272b"/><path d="${rails}" fill="#b4b7bc"/><path d="${holes}" fill="#1c1c1f"/>`;
};

// A grid drawing as an image, for the menu and Settings previews
function gridPreview(grid: GridDrawing, cols: number, rows: number): string {
	return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${cols * W}" height="${rows * H}">${grid(cols, rows)}</svg>`)}`;
}

export const CANVAS_BACKGROUNDS: CanvasBackground[] = [
	{ id: 'clavia-grey', label: 'Clavia grey', color: C.clavia },
	{ id: 'light-grey', label: 'Light grey', color: C.lightGrey },
	{ id: 'mid-grey', label: 'Mid grey', color: C.midGrey },
	{ id: 'beige', label: 'Beige', color: C.beige },
	{ id: 'slate', label: 'Slate', color: C.slate },
	{ id: 'navy', label: 'Navy', color: C.navy },
	{ id: 'dark-green', label: 'Dark green', color: C.darkGreen },
	{ id: 'black', label: 'Black', color: C.black },
	// The official editor's patch background (JPEG resource 254 of the v1.41 Windows editor)
	{ id: 'clavia', label: 'Clavia (original)', image: claviaTile, size: [256, 126] },
	{ id: 'dots', label: 'Dots', image: dotsTile, size: [16, 16] },
	{ id: 'grid', label: 'Module grid', image: gridPreview(moduleGrid, 1, 1), size: [W, H], grid: moduleGrid },
	{ id: 'noise', label: 'Noise', image: noiseTile, size: [128, 128] },
	// Modular-rack looks (Eurorack, VCV Rack)
	{ id: 'rack-rails', label: 'Rack rails', image: gridPreview(rackRails, 1, 1), size: [W, H], grid: rackRails },
	{ id: 'aluminium', label: 'Brushed aluminium', image: aluminiumTile, size: [256, 64] },
	{ id: 'wood', label: 'Wood', image: woodTile, size: [256, 256] },
	{ id: 'black-panel', label: 'Black panel', image: blackPanelTile, size: [64, 64] },
];
