// Copyright (C) 2026 Jan den Besten
// SPDX-License-Identifier: AGPL-3.0-or-later

import { defineStore } from 'pinia';
import type { SlotLabel } from '@/types';
import { RELATIVE_MODES, type MappingMode } from '@/midi/scale';

// G2-CC mirror: the editor sends and receives the patches' MIDI CC assignments itself, translated
// to/from the USB param stream. Per G2 (keyed by synth name); channels follow the G2's synth
// settings unless overridden (1-16).
export interface MirrorConfig {
	enabled: boolean;
	inPort: string;
	outPort: string;
	channelOverride: Record<SlotLabel, number | null>;
}

// One controller message bound to one editor target (see midi/targets.ts for the ids).
export interface MidiMapping {
	target: string;
	msg: 'cc' | 'note';
	channel: number; // 1-16
	number: number; // CC or note number
	mode: MappingMode;
}

// A MIDI controller that drives the editor (not the G2). Global to all device views; only the
// active view reacts to it.
export interface ControllerProfile {
	id: string;
	name: string;
	enabled: boolean;
	inPort: string;
	outPort: string;
	noteForward: boolean; // notes on noteChannel play the G2 (play-note over USB)
	noteChannel: number; // 1-16
	mappings: MidiMapping[];
}

// A profile on disk (<name>.g2midi): everything but the name (the file name), id and On switch.
type ProfileFile = Pick<ControllerProfile, 'inPort' | 'outPort' | 'noteForward' | 'noteChannel' | 'mappings'>;
const FILE_FORMAT = 'g2-editor-midi-profile';
const MODES: readonly MappingMode[] = ['absolute', 'pickup', ...RELATIVE_MODES];

export function profileToFile(p: ControllerProfile): string {
	const { inPort, outPort, noteForward, noteChannel, mappings } = p;
	return JSON.stringify({ format: FILE_FORMAT, version: 1, inPort, outPort, noteForward, noteChannel, mappings }, null, '\t');
}

const isInt = (v: unknown, min: number, max: number) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;

// Throws on anything that is not a profile file, so a broken file never ends up in the settings.
export function profileFromFile(json: string): ProfileFile {
	const f = JSON.parse(json);
	if (f?.format !== FILE_FORMAT) throw new Error('not a MIDI controller profile');
	const ok =
		typeof f.inPort === 'string' &&
		typeof f.outPort === 'string' &&
		typeof f.noteForward === 'boolean' &&
		isInt(f.noteChannel, 1, 16) &&
		Array.isArray(f.mappings) &&
		f.mappings.every(
			(m: MidiMapping) =>
				typeof m?.target === 'string' &&
				(m.msg === 'cc' || m.msg === 'note') &&
				isInt(m.channel, 1, 16) &&
				isInt(m.number, 0, 127) &&
				MODES.includes(m.mode),
		);
	if (!ok) throw new Error('invalid MIDI controller profile');
	const mappings = f.mappings.map(({ target, msg, channel, number, mode }: MidiMapping) => ({ target, msg, channel, number, mode }));
	return { inPort: f.inPort, outPort: f.outPort, noteForward: f.noteForward, noteChannel: f.noteChannel, mappings };
}

export function defaultMirror(): MirrorConfig {
	return { enabled: false, inPort: '', outPort: '', channelOverride: { A: null, B: null, C: null, D: null } };
}

export const useMidiStore = defineStore('midi', {
	state: () => ({
		mirror: {} as Record<string, MirrorConfig>,
		profiles: [] as ControllerProfile[],
		// Learn: the profile and target waiting for the next controller message (not persisted).
		learning: null as { profileId: string; target: string } | null,
	}),
	actions: {
		mirrorFor(synthName: string): MirrorConfig {
			if (!this.mirror[synthName]) this.mirror[synthName] = defaultMirror();
			return this.mirror[synthName];
		},
		addProfile(): ControllerProfile {
			const p: ControllerProfile = {
				id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
				name: `Controller ${this.profiles.length + 1}`,
				enabled: true,
				inPort: '',
				outPort: '',
				noteForward: false,
				noteChannel: 1,
				mappings: [],
			};
			this.profiles.push(p);
			return p;
		},
		// A profile with the same name is replaced (keeping its On switch), otherwise one is added.
		importProfile(name: string, json: string) {
			const data = profileFromFile(json);
			const existing = this.profiles.find((p) => p.name === name);
			if (existing) Object.assign(existing, data);
			else Object.assign(this.addProfile(), data, { name });
		},
		removeProfile(id: string) {
			this.profiles = this.profiles.filter((p) => p.id !== id);
			if (this.learning?.profileId === id) this.learning = null;
		},
		// One controller message drives one target per profile, and a target has one mapping.
		setMapping(profileId: string, mapping: MidiMapping) {
			const p = this.profiles.find((x) => x.id === profileId);
			if (!p) return;
			p.mappings = p.mappings.filter(
				(m) => m.target !== mapping.target && !(m.msg === mapping.msg && m.channel === mapping.channel && m.number === mapping.number),
			);
			p.mappings.push(mapping);
		},
		removeMapping(profileId: string, target: string) {
			const p = this.profiles.find((x) => x.id === profileId);
			if (p) p.mappings = p.mappings.filter((m) => m.target !== target);
		},
		startLearn(profileId: string, target: string) {
			this.learning = { profileId, target };
		},
		cancelLearn() {
			this.learning = null;
		},
	},
	persist: { paths: ['mirror', 'profiles'] },
});
