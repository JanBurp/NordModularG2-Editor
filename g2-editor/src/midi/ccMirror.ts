// Copyright (C) 2026 Jan den Besten
// SPDX-License-Identifier: AGPL-3.0-or-later

// G2-CC mirror: the editor sends and receives the MIDI CCs the patches in slots A-D have assigned,
// translated to/from the USB param stream, so a host sees the G2 as a MIDI device without DIN cables.
// Like the G2 itself (manual p.142) it sends on the slot channels only; a CC received on the Global
// channel acts like the G2's own keyboard (the keyboard slots), and CC#80 there runs/stops the clock.

import { computed, watch } from 'vue';
import type { SlotLabel } from '@/types';
import { SLOT_LABELS } from '@/constants';
import { useDeviceStore } from '@/store/device';
import { useSlotsStore } from '@/store/slots';
import { useUiStore } from '@/store/ui';
import { useMidiStore, type MirrorConfig } from '@/store/midi';
import { applyAssignedParam, playingVariation, readAssignedParam, type ParamLocation } from '@/store/assignedParam';
import { fromCC, toCC } from './scale';
import { initMidi, onMidiMessage, sendMidi } from './webMidi';

const CLOCK_RUN_CC = 80;
const OFF = 17; // synth-settings channel value for Off (1-based channels)

const valid = (ch: number | null | undefined): ch is number => !!ch && ch >= 1 && ch <= 16;

export function mirrorChannel(cfg: MirrorConfig, midiSlots: Record<SlotLabel, number> | undefined, slot: SlotLabel): number | null {
	const ch = cfg.channelOverride[slot] ?? midiSlots?.[slot] ?? OFF;
	return valid(ch) ? ch : null;
}

let snapshot: () => void = () => {};
// The Settings "Send snapshot" button: every assigned CC's current value.
export function sendMirrorSnapshot(): void {
	snapshot();
}

// Once per device view (App.vue).
export function useCcMirror(): void {
	const device = useDeviceStore();
	const slotsStore = useSlotsStore();
	const ui = useUiStore();
	const midi = useMidiStore();

	const config = computed(() => {
		const name = device.device?.synthName;
		return name ? midi.mirror[name] : undefined;
	});
	const channelOf = (slot: SlotLabel) => (config.value ? mirrorChannel(config.value, device.device?.midi.slots, slot) : null);

	// Last value received per "channel:cc": the param change it causes must not be sent back.
	const lastIn = new Map<string, number>();

	// Every assigned CC's current value, as "channel:cc" → 0..127.
	const outgoing = computed(() => {
		const out = new Map<string, number>();
		if (!config.value?.enabled || !config.value.outPort) return out;
		for (const slot of SLOT_LABELS) {
			const ch = channelOf(slot);
			if (!ch) continue;
			const variation = playingVariation(slot);
			for (const c of slotsStore.slots[slot].controllers) {
				const r = readAssignedParam(slot, variation, c.location, c.moduleIndex, c.paramIndex);
				if (r) out.set(`${ch}:${c.cc}`, toCC(r.value, r.max));
			}
		}
		return out;
	});

	function send(key: string, value: number): void {
		const [ch, cc] = key.split(':').map(Number);
		sendMidi(config.value!.outPort, [0xb0 | (ch - 1), cc, value]);
	}

	snapshot = () => {
		for (const [key, value] of outgoing.value) send(key, value);
	};

	// A full snapshot when the context changes (patch load, slot focus, variation, port/channels);
	// otherwise only the CCs whose value changed, by whatever path (edit, undo, Mutator, G2 front panel).
	watch(
		() =>
			[
				outgoing.value,
				SLOT_LABELS.map((s) => slotsStore.slots[s].patch),
				SLOT_LABELS.map(playingVariation),
				ui.slotInFocus,
				config.value?.outPort,
			] as const,
		([now, patches, variations, focus, port], [prev, prevPatches, prevVariations, prevFocus, prevPort]) => {
			const full =
				focus !== prevFocus || port !== prevPort || patches.some((p, i) => p !== prevPatches[i]) || variations.some((v, i) => v !== prevVariations[i]);
			for (const [key, value] of now) {
				if (!full && prev.get(key) === value) continue;
				if (!full && lastIn.get(key) === value) {
					lastIn.delete(key);
					continue;
				}
				send(key, value);
			}
		},
	);

	function keyboardSlots(): SlotLabel[] {
		if (!device.isHardwarePerformanceMode) return [ui.slotInFocus];
		return (device.device?.slots ?? []).filter((s) => s.active && s.key).map((s) => s.slot);
	}

	function onMessage(data: Uint8Array): void {
		if ((data[0] & 0xf0) !== 0xb0 || data.length < 3) return;
		const ch = (data[0] & 0x0f) + 1;
		const cc = data[1];
		const value7 = data[2];
		const global = device.device?.midi.slots.global;
		const targets = new Set(SLOT_LABELS.filter((s) => channelOf(s) === ch));
		if (valid(global) && global === ch) {
			if (cc === CLOCK_RUN_CC) return void device.setClockRunning(value7 >= 64);
			for (const s of keyboardSlots()) targets.add(s);
		}
		for (const slot of targets) {
			const variation = playingVariation(slot);
			for (const c of slotsStore.slots[slot].controllers) {
				if (c.cc !== cc) continue;
				const loc = c.location as ParamLocation;
				const r = readAssignedParam(slot, variation, loc, c.moduleIndex, c.paramIndex);
				if (!r) continue;
				const value = fromCC(value7, r.max);
				if (value === r.value) continue;
				const outCh = channelOf(slot);
				if (outCh) lastIn.set(`${outCh}:${cc}`, toCC(value, r.max));
				applyAssignedParam(slot, variation, loc, c.moduleIndex, c.paramIndex, value);
			}
		}
	}

	watch(
		() => (config.value?.enabled ? config.value.inPort : ''),
		(port, _old, onCleanup) => {
			if (!port) return;
			onCleanup(onMidiMessage(port, onMessage));
		},
		{ immediate: true },
	);
	watch(
		() => !!config.value?.enabled,
		(on) => on && void initMidi(),
		{ immediate: true },
	);
}
