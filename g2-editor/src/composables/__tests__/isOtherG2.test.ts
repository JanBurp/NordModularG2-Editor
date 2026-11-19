import { describe, expect, it } from 'vitest';
import { isOtherG2 } from '../useG2';

// After a reconnect at another address the editor re-sends its patches only to the G2 it lost.
describe('isOtherG2', () => {
	it('same name: the same G2', () => {
		expect(isOtherG2('Blue Engine', 'Blue Engine')).toBe(false);
	});

	it('another name: another G2', () => {
		expect(isOtherG2('Blue Engine', 'The Burp')).toBe(true);
	});

	it('both unnamed count as the same G2 (no question asked)', () => {
		expect(isOtherG2('', '')).toBe(false);
	});

	it('an unnamed G2 is another one than a named one', () => {
		expect(isOtherG2('Blue Engine', '')).toBe(true);
	});

	it('name unknown on either side: assume the same G2', () => {
		expect(isOtherG2(undefined, 'The Burp')).toBe(false);
		expect(isOtherG2('Blue Engine', undefined)).toBe(false);
	});
});
