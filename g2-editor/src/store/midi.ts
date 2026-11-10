// Copyright (C) 2026 Jan den Besten
// SPDX-License-Identifier: AGPL-3.0-or-later

import { defineStore } from 'pinia';
import type { SlotLabel } from '@/types';
import type { MappingMode } from '@/midi/scale';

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
