import { beforeEach, describe, expect, it } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { profileFromFile, profileToFile, useMidiStore } from '../midi';

describe('MIDI controller profile files', () => {
	beforeEach(() => setActivePinia(createPinia()));

	function sample() {
		const midi = useMidiStore();
		const p = midi.addProfile();
		Object.assign(p, { name: 'BCR2000', inPort: 'BCR In', outPort: 'BCR Out', noteForward: true, mirror: true });
		midi.setMapping(p.id, { target: 'morph:0', msg: 'cc', channel: 2, number: 81, mode: 'pickup' });
		midi.setMapping(p.id, { target: 'variation:1', msg: 'note', channel: 10, number: 36, mode: 'absolute' });
		return p;
	}

	it('round-trips ports, note settings and mappings, without name or id', () => {
		const p = sample();
		const json = profileToFile(p);
		expect(json).not.toContain('BCR2000');
		expect(json).not.toContain(p.id);
		expect(profileFromFile(json)).toEqual({ inPort: 'BCR In', outPort: 'BCR Out', noteForward: true, mirror: true, mappings: p.mappings });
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

describe('MIDI store', () => {
	beforeEach(() => setActivePinia(createPinia()));

	it('one message drives one target, and a target has one mapping', () => {
		const midi = useMidiStore();
		const p = midi.addProfile();
		midi.setMapping(p.id, { target: 'a', msg: 'cc', channel: 1, number: 10, mode: 'absolute' });
		midi.setMapping(p.id, { target: 'b', msg: 'cc', channel: 1, number: 11, mode: 'absolute' });
		midi.setMapping(p.id, { target: 'a', msg: 'cc', channel: 1, number: 12, mode: 'absolute' }); // same target
		midi.setMapping(p.id, { target: 'c', msg: 'cc', channel: 1, number: 11, mode: 'pickup' }); // same message
		expect(p.mappings.map((m) => `${m.target}:${m.number}`)).toEqual(['a:12', 'c:11']);
		midi.setMapping(p.id, { target: 'd', msg: 'note', channel: 1, number: 12, mode: 'absolute' }); // note ≠ cc
		expect(p.mappings).toHaveLength(3);
		midi.removeMapping(p.id, 'a');
		expect(p.mappings.map((m) => m.target)).toEqual(['c', 'd']);
	});

	it('removing a profile cancels its Learn', () => {
		const midi = useMidiStore();
		const p = midi.addProfile();
		const q = midi.addProfile();
		midi.startLearn(q.id, 'a');
		midi.removeProfile(p.id);
		expect(midi.learning).not.toBeNull();
		midi.removeProfile(q.id);
		expect(midi.learning).toBeNull();
		expect(midi.profiles).toEqual([]);
	});

	it.each([
		['number', 128],
		['mode', 'fast'],
		['msg', 'pitchbend'],
		['channel', 0],
	])('rejects a mapping with a bad %s', (field, value) => {
		const midi = useMidiStore();
		const p = midi.addProfile();
		midi.setMapping(p.id, { target: 'a', msg: 'cc', channel: 1, number: 10, mode: 'absolute' });
		const f = JSON.parse(profileToFile(p));
		f.mappings[0][field] = value;
		expect(() => profileFromFile(JSON.stringify(f))).toThrow('invalid');
	});
});
