import { beforeEach, describe, expect, it } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { profileFromFile, profileToFile, useMidiStore } from '../midi';

describe('MIDI controller profile files', () => {
	beforeEach(() => setActivePinia(createPinia()));

	function sample() {
		const midi = useMidiStore();
		const p = midi.addProfile();
		Object.assign(p, { name: 'BCR2000', inPort: 'BCR In', outPort: 'BCR Out', noteForward: true, noteChannel: 3, mirror: true });
		midi.setMapping(p.id, { target: 'morph:0', msg: 'cc', channel: 2, number: 81, mode: 'pickup' });
		midi.setMapping(p.id, { target: 'variation:1', msg: 'note', channel: 10, number: 36, mode: 'absolute' });
		return p;
	}

	it('round-trips ports, note settings and mappings, without name or id', () => {
		const p = sample();
		const json = profileToFile(p);
		expect(json).not.toContain('BCR2000');
		expect(json).not.toContain(p.id);
		expect(profileFromFile(json)).toEqual({ inPort: 'BCR In', outPort: 'BCR Out', noteForward: true, noteChannel: 3, mirror: true, mappings: p.mappings });
	});

	it('reads a file without the mirror switch as mirror off', () => {
		const f = JSON.parse(profileToFile(sample()));
		delete f.mirror;
		expect(profileFromFile(JSON.stringify(f)).mirror).toBe(false);
	});

	it('rejects files that are not a valid profile', () => {
		expect(() => profileFromFile('{}')).toThrow('not a MIDI controller profile');
		const bad = JSON.parse(profileToFile(sample()));
		bad.mappings[0].channel = 17;
		expect(() => profileFromFile(JSON.stringify(bad))).toThrow('invalid');
		expect(() => profileFromFile('not json')).toThrow();
	});

	it('import replaces a profile with the same name (keeping its On switch), else adds one named after the file', () => {
		const midi = useMidiStore();
		const p = sample();
		const json = profileToFile(p);
		p.enabled = false;
		p.mappings = [];
		midi.importProfile('BCR2000', json);
		expect(midi.profiles).toHaveLength(1);
		expect(midi.profiles[0].mappings).toHaveLength(2);
		expect(midi.profiles[0].enabled).toBe(false);

		midi.importProfile('Launch Control', json);
		expect(midi.profiles.map((x) => x.name)).toEqual(['BCR2000', 'Launch Control']);
		expect(midi.profiles[1].enabled).toBe(true);
		expect(midi.profiles[1].inPort).toBe('BCR In');
	});
});
