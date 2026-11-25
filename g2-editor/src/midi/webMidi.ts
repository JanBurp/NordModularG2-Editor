// Copyright (C) 2026 Jan den Besten
// SPDX-License-Identifier: AGPL-3.0-or-later

// Web MIDI (Chromium: CoreMIDI / WinMM / ALSA) for this view. Ports are referenced by name, because
// port ids are not stable across sessions. An input is only opened while something listens to it:
// on Windows a port can be open in one application at a time.

import { ref } from 'vue';

export type MidiListener = (data: Uint8Array) => void;

export const midiInputs = ref<string[]>([]);
export const midiOutputs = ref<string[]>([]);
export const midiAvailable = ref<boolean | null>(null); // null until requested
export const midiPortErrors = ref<Record<string, string>>({}); // port name → why it could not be opened

let access: MIDIAccess | null = null;
let requested: Promise<void> | null = null;
const listeners = new Map<string, Set<MidiListener>>();

function dispatch(this: MIDIInput, e: MIDIMessageEvent): void {
	if (!e.data || !this.name) return;
	for (const cb of listeners.get(this.name) ?? []) cb(e.data);
}

function refresh(): void {
	if (!access) return;
	const ins = [...access.inputs.values()];
	midiInputs.value = ins.flatMap((p) => (p.name && p.state === 'connected' ? [p.name] : []));
	midiOutputs.value = [...access.outputs.values()].flatMap((p) => (p.name && p.state === 'connected' ? [p.name] : []));
	for (const input of ins) {
		const wanted = !!input.name && (listeners.get(input.name)?.size ?? 0) > 0;
		if (wanted && input.onmidimessage !== dispatch) {
			input.onmidimessage = dispatch;
			input.open().then(
				() => {
					const { [input.name!]: _, ...rest } = midiPortErrors.value;
					midiPortErrors.value = rest;
				},
				(err: unknown) => {
					midiPortErrors.value = { ...midiPortErrors.value, [input.name!]: String((err as Error)?.message ?? err) };
				},
			);
		} else if (!wanted && input.onmidimessage) {
			input.onmidimessage = null;
			void input.close();
		}
	}
}

// Listener changes come in bursts (a watcher unsubscribes every port, then subscribes them again):
// refresh once afterwards, so a port that is still wanted is never closed and reopened. Its close()
// is async and could finish after the open(), leaving the port closed.
let refreshQueued = false;
function queueRefresh(): void {
	if (refreshQueued) return;
	refreshQueued = true;
	void Promise.resolve().then(() => {
		refreshQueued = false;
		refresh();
	});
}

// The first request at startup can stay pending forever (seen in Electron on macOS 2026-11-25, no error),
// while a later one is granted. So ask again every REQUEST_RETRY_MS until one of them settles.
const REQUEST_RETRY_MS = 2000;
function requestAccess(): Promise<MIDIAccess> {
	if (!navigator.requestMIDIAccess) return Promise.reject(new Error('Web MIDI unavailable'));
	return new Promise((resolve, reject) => {
		let settled = false;
		const attempt = () => {
			if (settled) return;
			navigator
				.requestMIDIAccess({ sysex: false })
				.then(resolve, reject)
				.finally(() => (settled = true));
			setTimeout(attempt, REQUEST_RETRY_MS);
		};
		attempt();
	});
}

export function initMidi(): Promise<void> {
	if (!requested) {
		requested = requestAccess()
			.then((a) => {
				access = a;
				a.onstatechange = refresh;
				midiAvailable.value = true;
				refresh();
			})
			.catch((err: unknown) => {
				console.warn('Web MIDI unavailable:', err);
				midiAvailable.value = false;
			});
	}
	return requested;
}

// Listen to an input port by name; returns the unsubscribe. Works for ports that appear later.
export function onMidiMessage(portName: string, cb: MidiListener): () => void {
	let set = listeners.get(portName);
	if (!set) listeners.set(portName, (set = new Set()));
	set.add(cb);
	queueRefresh();
	return () => {
		set.delete(cb);
		if (set.size === 0) listeners.delete(portName);
		queueRefresh();
	};
}

export function sendMidi(portName: string, bytes: number[]): void {
	if (!access || !portName) return;
	for (const out of access.outputs.values()) {
		if (out.name === portName && out.state === 'connected') {
			out.send(bytes);
			return;
		}
	}
}
