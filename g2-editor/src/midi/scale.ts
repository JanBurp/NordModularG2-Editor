// Copyright (C) 2026 Jan den Besten
// SPDX-License-Identifier: AGPL-3.0-or-later

import { clamp } from '@/utils/math';

// A param value (0..max) as a 7-bit MIDI controller value: the official editor's
// HintViewParamControllerValue formula, (value << 7) / (max + 1).
export function toCC(value: number, max: number): number {
	return Math.floor((value << 7) / (max + 1));
}

// Inverse of toCC: a value whose toCC is exactly cc, so echoing a value back never moves a controller
// that was just turned. Up to 128 steps a CC may own no value, then the highest value below it is
// taken; wider ranges (several values per CC) take the lowest, so 0 and max are both reachable.
export function fromCC(cc: number, max: number): number {
	const steps = max + 1;
	return steps <= 128 ? Math.ceil(((cc + 1) * steps) / 128) - 1 : Math.ceil((cc * steps) / 128);
}

export type MappingMode = 'absolute' | 'pickup' | 'rel2c' | 'relBin' | 'relSign';
export const RELATIVE_MODES: readonly MappingMode[] = ['rel2c', 'relBin', 'relSign'];

// The step an endless encoder sends, per the three common encodings:
// rel2c   two's complement (1..63 up, 127..65 down)
// relBin  binary offset   (65..127 up, 63..0 down, 64 = none)
// relSign sign bit        (1..63 up, 65..127 down as 64+n)
export function relativeDelta(mode: MappingMode, cc: number): number {
	switch (mode) {
		case 'rel2c':
			return cc < 64 ? cc : cc - 128;
		case 'relBin':
			return cc - 64;
		case 'relSign':
			return cc < 64 ? cc : -(cc - 64);
		default:
			return 0;
	}
}

// What a received CC does to a continuous target, or null to ignore it.
// pickup: the knob only takes over once it reaches or crosses the current value (soft takeover);
// `latched` carries that state between messages and resets when the target changes.
export function applyIncoming(mode: MappingMode, cc: number, current: number, max: number, pickup: { latched: boolean; lastCC: number | null }): number | null {
	if (RELATIVE_MODES.includes(mode)) return clamp(current + relativeDelta(mode, cc), 0, max);
	const value = fromCC(cc, max);
	if (mode === 'absolute') return value;
	if (!pickup.latched) {
		const here = toCC(current, max);
		const prev = pickup.lastCC;
		pickup.lastCC = cc;
		const reached = cc === here || (prev !== null && (prev - here) * (cc - here) < 0);
		if (!reached) return null;
		pickup.latched = true;
	}
	pickup.lastCC = cc;
	return value;
}

// A relative-encoder guess for Learn: endless encoders send small steps around 0/64.
export function looksRelative(cc: number): boolean {
	return cc === 1 || cc === 127 || cc === 63 || cc === 65;
}
