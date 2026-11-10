// Copyright (C) 2026 Jan den Besten
// SPDX-License-Identifier: AGPL-3.0-or-later

// Read/write a param addressed the way the G2 addresses assignable params (MIDI CC table, Parameter
// Pages): location 0 = FX, 1 = Voice, 2 = patch settings (module = section, 1 = Morph Groups).

import type { SlotLabel } from '@/types';
import { MORPH_MODE_OPTIONS, PATCH_PARAM_MAX, patchParamKey } from '@/types/patch';
import { getModule } from '@/renderer/nmg2mods';
import { getParam } from '@/renderer/parammap';
import { useSlotsStore } from './slots';
import { useUiStore } from './ui';
import { PATCH_MORPH_MODULE_ID } from '@/parser/constants';

export type ParamLocation = 0 | 1 | 2;

// The variation the G2 plays in a slot: the focused slot's may be the Mutator's live variation.
export function playingVariation(slot: SlotLabel): number {
	const ui = useUiStore();
	if (slot === ui.slotInFocus) return ui.variation;
	return useSlotsStore().slots[slot].patch?.description?.variation ?? 0;
}

export function readAssignedParam(
	slot: SlotLabel,
	variation: number,
	location: ParamLocation,
	moduleIndex: number,
	paramIndex: number,
): { value: number; max: number } | null {
	const entry = useSlotsStore().slots[slot];
	const v = entry?.variations?.[variation];
	if (!v) return null;
	if (location === 2) {
		if (moduleIndex === PATCH_MORPH_MODULE_ID) {
			if (paramIndex < 8) return { value: v.patch.morphDials[paramIndex] ?? 0, max: 127 };
			const options = MORPH_MODE_OPTIONS[paramIndex - 8];
			return options ? { value: v.patch.morphModes[paramIndex - 8] ?? 0, max: options.length - 1 } : null;
		}
		const key = patchParamKey(moduleIndex, paramIndex);
		const max = key && PATCH_PARAM_MAX[key];
		return key && max !== undefined ? { value: v.patch[key] as number, max } : null;
	}
	const mod = entry.patch?.areas[location]?.modules.find((m) => m.index === moduleIndex);
	const paramType = mod && getModule(mod.type)?.params?.[paramIndex]?.type;
	const max = paramType !== undefined ? getParam(paramType)?.high : undefined;
	if (max === undefined) return null;
	return { value: v[location === 1 ? 'voice' : 'fx']?.[moduleIndex]?.[paramIndex] ?? 0, max };
}

export function applyAssignedParam(slot: SlotLabel, variation: number, location: ParamLocation, moduleIndex: number, paramIndex: number, value: number): void {
	const slotsStore = useSlotsStore();
	if (location === 2) {
		if (moduleIndex === PATCH_MORPH_MODULE_ID) {
			if (paramIndex < 8) slotsStore.setMorphParam(variation, paramIndex, 'dial', value, slot);
			else slotsStore.setMorphParam(variation, paramIndex - 8, 'mode', value, slot);
			return;
		}
		const key = patchParamKey(moduleIndex, paramIndex);
		if (key) void slotsStore.setPatchParam(variation, key, value, slot);
		return;
	}
	void slotsStore.setParam(moduleIndex, paramIndex, value, variation, location === 1 ? 'voice' : 'fx', false, slot);
}
