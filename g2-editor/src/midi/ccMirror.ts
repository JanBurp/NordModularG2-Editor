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
import { useConnectedDevicesStore } from '@/store/connectedDevices';
import { useMidiStore, type ControllerProfile } from '@/store/midi';
import { applyAssignedParam, playingVariation, readAssignedParam, type ParamLocation } from '@/store/assignedParam';
import { fromCC, toCC } from './scale';
import { initMidi, onMidiMessage, sendMidi } from './webMidi';

const CLOCK_RUN_CC = 80;

const valid = (ch: number | null | undefined): ch is number => !!ch && ch >= 1 && ch <= 16;

// A CC the profile maps itself drives the editor, not the patch: the profile's mapping wins.
const owned = (p: ControllerProfile, ch: number, cc: number) => p.mappings.some((m) => m.msg === 'cc' && m.channel === ch && m.number === cc);

let snapshot: (profileId: string) => void = () => {};
// The Settings "Send snapshot" button: every assigned CC's current value to one profile.
export function sendMirrorSnapshot(profileId: string): void {
	snapshot(profileId);
}

// Once per device view (App.vue). Runs on the ports of every enabled profile with the mirror on;
// like the controllers, only the active view reacts.
export function useCcMirror(): void {
	const device = useDeviceStore();
	const devices = useConnectedDevicesStore();
	const slotsStore = useSlotsStore();
	const ui = useUiStore();
	const midi = useMidiStore();

	const mirrors = computed(() => (devices.selfActive ? midi.profiles.filter((p) => p.enabled && p.mirror) : []));
	const channelOf = (slot: SlotLabel) => {
		const ch = device.device?.midi.slots[slot];
		return valid(ch) ? ch : null;
	};

	// Last value received per "profile|channel:cc": the param change it causes must not be sent back.
	const lastIn = new Map<string, number>();

	// Every assigned CC's current value, as "channel:cc" → 0..127.
	const outgoing = computed(() => {
		const out = new Map<string, number>();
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

	function send(p: ControllerProfile, key: string, value: number): void {
		const [ch, cc] = key.split(':').map(Number);
		if (!owned(p, ch, cc)) sendMidi(p.outPort, [0xb0 | (ch - 1), cc, value]);
	}

	snapshot = (profileId) => {
		const p = mirrors.value.find((x) => x.id === profileId);
		if (p?.outPort) for (const [key, value] of outgoing.value) send(p, key, value);
	};

	// A full snapshot when the context changes (patch load, slot focus, variation, mirror ports);
	// otherwise only the CCs whose value changed, by whatever path (edit, undo, Mutator, G2 front panel).
	watch(
		() =>
			[
				outgoing.value,
				SLOT_LABELS.map((s) => slotsStore.slots[s].patch),
				SLOT_LABELS.map(playingVariation),
				ui.slotInFocus,
				mirrors.value.map((p) => `${p.id}:${p.outPort}`).join('\n'),
			] as const,
		([now, patches, variations, focus, ports], [prev, prevPatches, prevVariations, prevFocus, prevPorts]) => {
			const full =
				focus !== prevFocus ||
				ports !== prevPorts ||
				patches.some((p, i) => p !== prevPatches[i]) ||
				variations.some((v, i) => v !== prevVariations[i]);
			for (const p of mirrors.value) {
				if (!p.outPort) continue;
				for (const [key, value] of now) {
					if (!full && prev.get(key) === value) continue;
					const inKey = `${p.id}|${key}`;
					if (!full && lastIn.get(inKey) === value) {
						lastIn.delete(inKey);
						continue;
					}
					send(p, key, value);
				}
			}
		},
	);

	function keyboardSlots(): SlotLabel[] {
		if (!device.isHardwarePerformanceMode) return [ui.slotInFocus];
		return (device.device?.slots ?? []).filter((s) => s.active && s.key).map((s) => s.slot);
	}

	function onMessage(profileId: string, data: Uint8Array): void {
		if ((data[0] & 0xf0) !== 0xb0 || data.length < 3) return;
		const p = mirrors.value.find((x) => x.id === profileId);
		const ch = (data[0] & 0x0f) + 1;
		const cc = data[1];
		if (!p || midi.learning?.profileId === p.id || owned(p, ch, cc)) return;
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
				if (outCh) lastIn.set(`${p.id}|${outCh}:${cc}`, toCC(value, r.max));
				applyAssignedParam(slot, variation, loc, c.moduleIndex, c.paramIndex, value);
			}
		}
	}

	// Inputs of the mirror profiles; the profile is looked up per message, so edits apply at once.
	watch(
		() => mirrors.value.map((p) => `${p.id}:${p.inPort}`).join('\n'),
		(_key, _old, onCleanup) => {
			const offs = mirrors.value.filter((p) => p.inPort).map((p) => onMidiMessage(p.inPort, (data) => onMessage(p.id, data)));
			if (mirrors.value.length) void initMidi();
			onCleanup(() => offs.forEach((off) => off()));
		},
		{ immediate: true },
	);
}
