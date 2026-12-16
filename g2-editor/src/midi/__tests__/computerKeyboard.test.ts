import { describe, expect, it } from 'vitest';
import { computerKeyNote, KEY_OFFSETS, US_KEY_LABEL } from '../computerKeyboard';

describe('computerKeyNote', () => {
	it('maps the home row to white keys and the row above to black keys', () => {
		const white = ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon', 'Quote'];
		expect(white.map((c) => computerKeyNote(c, 48))).toEqual([48, 50, 52, 53, 55, 57, 59, 60, 62, 64, 65]);
		const black = ['KeyW', 'KeyE', 'KeyT', 'KeyY', 'KeyU', 'KeyO', 'KeyP'];
		expect(black.map((c) => computerKeyNote(c, 48))).toEqual([49, 51, 54, 56, 58, 61, 63]);
	});

	it('plays relative to the base note', () => {
		expect(computerKeyNote('KeyA', 0)).toBe(0);
		expect(computerKeyNote('KeyK', 60)).toBe(72);
	});

	it('plays nothing beyond note 127', () => {
		expect(computerKeyNote('KeyF', 120)).toBe(125);
		expect(computerKeyNote('KeyG', 120)).toBe(127);
		expect(computerKeyNote('KeyH', 120)).toBeNull();
	});

	it('ignores unmapped keys', () => {
		for (const code of ['KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyQ', 'Space', 'Digit1']) expect(computerKeyNote(code, 48)).toBeNull();
	});
});

describe('US_KEY_LABEL', () => {
	it('labels every mapped key', () => {
		expect(Object.keys(US_KEY_LABEL)).toEqual(Object.keys(KEY_OFFSETS));
		expect(US_KEY_LABEL.KeyA).toBe('A');
		expect(US_KEY_LABEL.Semicolon).toBe(';');
		expect(US_KEY_LABEL.Quote).toBe("'");
	});
});
