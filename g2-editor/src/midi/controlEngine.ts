// Copyright (C) 2026 Jan den Besten
// SPDX-License-Identifier: AGPL-3.0-or-later

// MIDI controllers driving the editor (not the G2): Learn, matching, takeover modes and value
// feedback to the controller. Profiles are global to all device views; only the active view
// (connectedDevices.selfActive, the last focused one) reacts and sends feedback.

import { computed, shallowRef, watch } from 'vue';
import { useConnectedDevicesStore } from '@/store/connectedDevices';
import { useDeviceStore } from '@/store/device';
import { useMidiStore, type ControllerProfile, type MidiMapping } from '@/store/midi';
import { RELATIVE_MODES, applyIncoming, toCC, type MappingMode } from './scale';
import { buildTargets, type MidiTarget, type TargetContext } from './targets';
import { initMidi, onMidiMessage, sendMidi } from './webMidi';

// The targets of this view, for the Settings mapping table.
export const midiTargets = shallowRef<MidiTarget[]>([]);

type Message = { msg: 'cc' | 'note'; channel: number; number: number; value: number };

export function parseMessage(data: Uint8Array): Message | null {
	if (data.length < 3) return null;
	const status = data[0] & 0xf0;
	const channel = (data[0] & 0x0f) + 1;
	if (status === 0xb0) return { msg: 'cc', channel, number: data[1], value: data[2] };
	if (status === 0x90) return { msg: 'note', channel, number: data[1], value: data[2] };
	if (status === 0x80) return { msg: 'note', channel, number: data[1], value: 0 };
	return null;
}

// Learn's guess: the first step of an endless encoder.
export function learnMode(m: Message): MappingMode {
	if (m.msg !== 'cc') return 'absolute';
	if (m.value === 1 || m.value === 127) return 'rel2c';
	if (m.value === 63 || m.value === 65) return 'relBin';
	return 'absolute';
}

const feedbackKey = (p: ControllerProfile, m: MidiMapping) => `${p.id}|${m.msg}|${m.channel}|${m.number}`;

// Once per device view (App.vue).
export function useMidiControl(ctx: TargetContext): void {
	const midi = useMidiStore();
	const devices = useConnectedDevicesStore();
	const device = useDeviceStore();

	const targets = buildTargets(ctx);
	const byId = new Map(targets.map((t) => [t.id, t]));
	midiTargets.value = targets;

	const pickup = new Map<string, { identity: string; latched: boolean; lastCC: number | null }>();
	const lastIn = new Map<string, number>(); // feedback key → value just received (not echoed back)

	function onMessage(profileId: string, data: Uint8Array): void {
		if (!devices.selfActive) return;
		const profile = midi.profiles.find((p) => p.id === profileId);
		const m = parseMessage(data);
		if (!profile?.enabled || !m) return;

		const learning = midi.learning;
		if (learning?.profileId === profile.id && (m.msg === 'cc' || m.value > 0)) {
			midi.setMapping(profile.id, { target: learning.target, msg: m.msg, channel: m.channel, number: m.number, mode: learnMode(m) });
			midi.cancelLearn();
			return;
		}

		const mapping = profile.mappings.find((x) => x.msg === m.msg && x.channel === m.channel && x.number === m.number);
		if (!mapping) {
			if (m.msg === 'note' && profile.noteForward && m.channel === profile.noteChannel) void device.playNote(m.number, m.value > 0);
			return;
		}
		const target = byId.get(mapping.target);
		if (!target) return;
		if (target.kind === 'button') return target.press(m.value >= 64 || (m.msg === 'note' && m.value > 0));

		const current = target.get();
		if (!current) return;
		const key = feedbackKey(profile, mapping);
		const identity = target.identity();
		let state = pickup.get(key);
		if (!state || state.identity !== identity) pickup.set(key, (state = { identity, latched: false, lastCC: null }));
		const value = applyIncoming(mapping.mode, m.value, current.value, current.max, state);
		if (value === null) return;
		if (value === current.value) return;
		lastIn.set(key, toCC(value, current.max));
		target.set(value);
	}

	// Inputs of the enabled profiles; the profile is looked up per message, so edits apply at once.
	watch(
		() =>
			midi.profiles
				.filter((p) => p.enabled && p.inPort)
				.map((p) => [p.id, p.inPort] as const)
				.flat()
				.join('\n'),
		(_key, _old, onCleanup) => {
			const offs = midi.profiles.filter((p) => p.enabled && p.inPort).map((p) => onMidiMessage(p.inPort, (data) => onMessage(p.id, data)));
			if (offs.length) void initMidi();
			onCleanup(() => offs.forEach((off) => off()));
		},
		{ immediate: true },
	);

	// Value per mapped control, as the controller should show it: 0..127 (buttons 0/127 for an LED).
	// Relative encoders get none: they have no position.
	const feedback = computed(() => {
		const out = new Map<string, { profile: ControllerProfile; mapping: MidiMapping; value: number }>();
		if (!devices.selfActive) return out;
		for (const profile of midi.profiles) {
			if (!profile.enabled || !profile.outPort) continue;
			for (const mapping of profile.mappings) {
				const target = byId.get(mapping.target);
				if (!target || RELATIVE_MODES.includes(mapping.mode)) continue;
				let value: number | null = null;
				if (target.kind === 'continuous') {
					const v = target.get();
					if (v) value = toCC(v.value, v.max);
				} else if (target.on) value = target.on() ? 127 : 0;
				if (value !== null) out.set(feedbackKey(profile, mapping), { profile, mapping, value });
			}
		}
		return out;
	});

	function send(f: { profile: ControllerProfile; mapping: MidiMapping; value: number }): void {
		const { mapping: m, value } = f;
		const ch = m.channel - 1;
		if (m.msg === 'cc') sendMidi(f.profile.outPort, [0xb0 | ch, m.number, value]);
		else sendMidi(f.profile.outPort, value > 0 ? [0x90 | ch, m.number, value] : [0x80 | ch, m.number, 0]);
	}

	// Everything when this view becomes active or a port changes, otherwise what changed — a new
	// focused param shows up as a changed value, so the controller follows the focus.
	watch(
		() => [feedback.value, devices.selfActive, midi.profiles.map((p) => p.outPort).join('\n')] as const,
		([now, active, ports], [prev, prevActive, prevPorts]) => {
			const full = active !== prevActive || ports !== prevPorts;
			for (const [key, f] of now) {
				if (!full && prev.get(key)?.value === f.value) continue;
				if (!full && lastIn.get(key) === f.value) {
					lastIn.delete(key);
					continue;
				}
				send(f);
			}
		},
	);
}
