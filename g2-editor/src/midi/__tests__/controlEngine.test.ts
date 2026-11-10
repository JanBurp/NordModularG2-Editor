import { describe, expect, it } from 'vitest';
import { learnMode, parseMessage } from '../controlEngine';

describe('parseMessage', () => {
	it('reads CC, note on and note off (as velocity 0)', () => {
		expect(parseMessage(new Uint8Array([0xb2, 21, 100]))).toEqual({ msg: 'cc', channel: 3, number: 21, value: 100 });
		expect(parseMessage(new Uint8Array([0x90, 60, 90]))).toEqual({ msg: 'note', channel: 1, number: 60, value: 90 });
		expect(parseMessage(new Uint8Array([0x8f, 60, 64]))).toEqual({ msg: 'note', channel: 16, number: 60, value: 0 });
	});

	it('ignores other messages', () => {
		expect(parseMessage(new Uint8Array([0xe0, 0, 64]))).toBeNull();
		expect(parseMessage(new Uint8Array([0xf8]))).toBeNull();
	});
});

describe('learnMode', () => {
	it('picks a relative mode only when the first two values repeat an encoder step', () => {
		expect(learnMode(1, 1)).toBe('rel2c');
		expect(learnMode(127, 127)).toBe('rel2c');
		expect(learnMode(65, 65)).toBe('relBin');
		expect(learnMode(63, 63)).toBe('relBin');
		expect(learnMode(127, 126)).toBe('absolute');
		expect(learnMode(63, 64)).toBe('absolute');
		expect(learnMode(40, 40)).toBe('absolute');
	});
});
