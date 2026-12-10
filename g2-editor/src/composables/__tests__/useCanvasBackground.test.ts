import { describe, it, expect } from 'vitest';
import { canvasBackground } from '../useCanvasBackground';
import { CANVAS_BACKGROUND_COLORS } from '@/constants/colors';

const bg = (id: string, own: { color?: string; image?: string } = {}) => ({ id, color: own.color ?? '', image: own.image ?? '' });

describe('canvasBackground', () => {
	it('default (or unknown) keeps the theme colour', () => {
		expect(canvasBackground(bg('default'), null)).toEqual({});
		expect(canvasBackground(bg('gone'), null)).toEqual({});
	});

	it('a preset colour', () => {
		expect(canvasBackground(bg('navy'), null)).toEqual({ color: CANVAS_BACKGROUND_COLORS.navy });
	});

	it('a preset image tiles at its own size', () => {
		const { tile } = canvasBackground(bg('clavia'), null);
		expect(tile).toMatchObject({ width: 256, height: 126 });
		expect(tile?.href).toBeTruthy();
	});

	it('a module-grid preset is drawn per cell, on the column and row edges', () => {
		const { grid, tile } = canvasBackground(bg('grid'), null);
		const svg = grid!(2, 3);
		expect(svg).toContain('M0 0V48M256 0V48M512 0V48'); // column edges
		expect(svg).toContain('M0 48H512'); // last row edge
		expect(tile?.href).toMatch(/^data:image\/svg\+xml,/); // preview
	});

	it('own image tiles at its loaded size, and shows the theme until it is loaded', () => {
		const image = 'data:image/png;base64,AA';
		expect(canvasBackground(bg('custom', { image }), [40, 20])).toEqual({ tile: { href: image, width: 40, height: 20 } });
		expect(canvasBackground(bg('custom', { image }), null)).toEqual({});
		expect(canvasBackground(bg('custom'), [40, 20])).toEqual({});
	});

	it('own colour, and the theme without one', () => {
		expect(canvasBackground(bg('color', { color: '#123456' }), null)).toEqual({ color: '#123456' });
		expect(canvasBackground(bg('color'), null)).toEqual({});
	});
});
