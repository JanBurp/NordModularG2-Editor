// Copyright (C) 2026 Jan den Besten
// SPDX-License-Identifier: AGPL-3.0-or-later

// MIDI controllers driving the editor (not the G2): Learn, matching, takeover modes and value
// feedback to the controller. Profiles are global to all device views; only the active view
// (connectedDevices.selfActive, the last focused one) reacts and sends feedback.

import { computed, shallowRef, watch } from 'vue';
import { useConnectedDevicesStore } from '@/store/connectedDevices';
import { useDeviceStore } from '@/store/device';
import { useUiStore } from '@/store/ui';
import { useSlotsStore } from '@/store/slots';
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

// Learn's guess from the first two values of the learned CC: an endless encoder repeats its step
// value (1/127 or 63/65), an absolute knob never sends the same value twice in a row.
export function learnMode(first: number, next: number): MappingMode {
	if (first !== next) return 'absolute';
	if (first === 1 || first === 127) return 'rel2c';
	if (first === 63 || first === 65) return 'relBin';
	return 'absolute';
}

// Target groups resent whenever the slot or variation changes.
const SNAPSHOT_GROUPS = ['Morph', 'Parameter Pages'];

// Module name that receives a forwarded note's velocity (see sendVelocity).
const VELOCITY_MODULE_NAME = 'Velocity';

const feedbackKey = (p: ControllerProfile, m: MidiMapping) => `${p.id}|${m.msg}|${m.channel}|${m.number}`;

// Once per device view (App.vue).
export function useMidiControl(ctx: TargetContext): void {
	const midi = useMidiStore();
	const devices = useConnectedDevicesStore();
	const device = useDeviceStore();
	const ui = useUiStore();
	const slotsStore = useSlotsStore();

	const targets = buildTargets(ctx);
	const byId = new Map(targets.map((t) => [t.id, t]));
	midiTargets.value = targets;

	const pickup = new Map<string, { identity: string; latched: boolean; lastCC: number | null }>();
	const lastIn = new Map<string, number>(); // feedback key → value just received (not echoed back)
	let learnProbe: { profileId: string; target: string; value: number } | null = null; // just-learned CC, for learnMode

	// The G2's USB note input (play-note) is one key: a note-on while another is held is ignored and
	// leaves the held note stuck (hardware-verified 2026-11-25). So forwarding is mono, last-note
	// priority: the newest held key sounds (the previous one is released first), and releasing it
	// falls back to the newest key still held.
	const heldKeys: { note: number; velocity: number }[] = []; // keys down on the controller, oldest first
	let forwardedNote: number | null = null;

	// play-note has no velocity (the G2 plays 127). A patch can still follow it: a module named
	// "Velocity" in the voice area (e.g. a Constant into an S&H clocked by the Keyboard gate, see
	// test-patches/MidiHack.pch2) gets the key's velocity as its first param just before the note-on,
	// in every keyed slot. Sent straight to the G2: no undo step, the patch keeps its stored value.
	function sendVelocity(velocity: number): void {
		for (const { slot, key } of device.device?.slots ?? []) {
			const patch = key ? slotsStore.slots[slot].patch : null;
			const mod = patch?.areas[1]?.modules.find((m) => m.uname === VELOCITY_MODULE_NAME);
			if (mod)
				void window.cli.run(['set-param', slot, 'va', String(mod.index), '0', String(velocity), String(patch!.mode?.variation ?? 0)]).catch(() => {});
		}
	}

	function sound(key: { note: number; velocity: number } | null): void {
		if (key?.note === forwardedNote) return;
		if (forwardedNote !== null) void device.playNote(forwardedNote, false);
		forwardedNote = key?.note ?? null;
		if (key && device.connected) {
			sendVelocity(key.velocity);
			void device.playNote(key.note, true);
		}
	}

	function forwardNote(note: number, velocity: number): void {
		const i = heldKeys.findIndex((k) => k.note === note);
		if (i >= 0) heldKeys.splice(i, 1);
		if (velocity > 0) heldKeys.push({ note, velocity });
		sound(heldKeys.at(-1) ?? null);
	}

	function onMessage(profileId: string, data: Uint8Array): void {
		if (!devices.selfActive) return;
		const profile = midi.profiles.find((p) => p.id === profileId);
		const m = parseMessage(data);
		if (!profile?.enabled || !m) return;

		const learning = midi.learning;
		if (learning?.profileId === profile.id && (m.msg === 'cc' || m.value > 0)) {
			midi.setMapping(profile.id, { target: learning.target, msg: m.msg, channel: m.channel, number: m.number, mode: 'absolute' });
			midi.cancelLearn();
			learnProbe = m.msg === 'cc' ? { profileId: profile.id, target: learning.target, value: m.value } : null;
			return;
		}

		const mapping = profile.mappings.find((x) => x.msg === m.msg && x.channel === m.channel && x.number === m.number);
		if (!mapping) {
			if (m.msg === 'note' && profile.noteForward && m.channel === profile.noteChannel) forwardNote(m.number, m.value);
			return;
		}
		if (learnProbe?.profileId === profile.id && learnProbe.target === mapping.target) {
			mapping.mode = learnMode(learnProbe.value, m.value);
			learnProbe = null;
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
	// focused param shows up as a changed value, so the controller follows the focus. A slot or
	// variation change also resends the Morph and Parameter Pages knobs, so the controller shows
	// the new slot/variation even where a value happens to be the same.
	watch(
		() => [feedback.value, devices.selfActive, midi.profiles.map((p) => p.outPort).join('\n'), `${ui.slotInFocus}:${ui.variation}`] as const,
		([now, active, ports, where], [prev, prevActive, prevPorts, prevWhere]) => {
			const full = active !== prevActive || ports !== prevPorts;
			const moved = where !== prevWhere;
			for (const [key, f] of now) {
				const resend = full || (moved && SNAPSHOT_GROUPS.includes(byId.get(f.mapping.target)?.group ?? ''));
				if (!resend && prev.get(key)?.value === f.value) continue;
				if (!resend && lastIn.get(key) === f.value) {
					lastIn.delete(key);
					continue;
				}
				send(f);
			}
		},
	);
}
