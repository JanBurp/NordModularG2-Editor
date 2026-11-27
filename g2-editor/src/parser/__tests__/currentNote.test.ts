import { describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { PatchParser, parseCurrentVoices, playedNotes } from '../nmg2PatchParser';

// Packs [value, bits] fields MSB-first, like the G2's bit streams.
function pack(fields: [number, number][]): Uint8Array {
	const bits = fields.flatMap(([v, n]) => Array.from({ length: n }, (_, i) => (v >> (n - 1 - i)) & 1));
	const out = new Uint8Array(Math.ceil(bits.length / 8));
	bits.forEach((b, i) => (out[i >> 3] |= b << (7 - (i & 7))));
	return out;
}
const voice = (note: number, attack: number, release: number): [number, number][] => [
	[note, 7],
	[attack, 7],
	[release, 7],
];

describe('C_CURRENT_NOTE_2 ($69)', () => {
	it('reads the last key event and one entry per voice (count stored as count-1)', () => {
		const data = pack([...voice(62, 100, 0), [2, 5], ...voice(60, 90, 30), ...voice(62, 100, 0), ...voice(64, 0, 0)]);
		expect(parseCurrentVoices(data)).toEqual({
			last: { note: 62, attack: 100, release: 0 },
			voices: [
				{ note: 60, attack: 90, release: 30 },
				{ note: 62, attack: 100, release: 0 },
				{ note: 64, attack: 0, release: 0 },
			],
		});
	});

	it('playedNotes skips never-played voices and duplicates', () => {
		expect(
			playedNotes([
				{ note: 60, attack: 90, release: 0 },
				{ note: 64, attack: 0, release: 0 },
				{ note: 60, attack: 50, release: 0 },
				{ note: 67, attack: 1, release: 0 },
			]),
		).toEqual([60, 67]);
	});

	it('throws on a truncated section', () => {
		expect(() => parseCurrentVoices(pack([...voice(60, 1, 0), [3, 5], ...voice(60, 1, 0)]))).toThrow(RangeError);
	});

	it('a parsed patch carries its stored notes', () => {
		const file = path.join(fileURLToPath(new URL('.', import.meta.url)), '../../../../test-patches/SimplePatch.pch2');
		const b = fs.readFileSync(file);
		expect(new PatchParser(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)).parse().currentNotes).toEqual([45]);
	});
});
