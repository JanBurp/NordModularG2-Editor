import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { effectScope, nextTick } from 'vue';
import { useDeviceStore } from '@/store/device';
import { useSlotsStore } from '@/store/slots';
import { useMidiStore } from '@/store/midi';
import { useUiStore } from '@/store/ui';
import { defaultPatchParams } from '@/store/slotHelpers';
import { PATCH_PARAM_KEYS, patchParamKey, patchParamSection } from '@/types/patch';

const sent: number[][] = [];
let inbound: ((data: Uint8Array) => void) | null = null;
vi.mock('../webMidi', () => ({
	initMidi: vi.fn().mockResolvedValue(undefined),
	sendMidi: (_port: string, bytes: number[]) => sent.push(bytes),
	onMidiMessage: (_port: string, cb: (data: Uint8Array) => void) => {
		inbound = cb;
		return () => (inbound = null);
	},
}));

const { useCcMirror, sendMirrorSnapshot } = await import('../ccMirror');

function setup() {
	const device = useDeviceStore();
	device.device = { synthName: 'Test G2', mode: 'Patch', slots: [], midi: { slots: { A: 1, B: 2, C: 17, D: 4, global: 16 } } } as any;
	const slots = useSlotsStore();
	const variation = () => ({ fx: {}, voice: {}, patch: defaultPatchParams() });
	slots.slots.A.patch = { description: { variation: 0 }, areas: [] } as any;
	slots.slots.A.variations = Array.from({ length: 10 }, variation) as any;
	slots.slots.A.controllers = [
		{ cc: 20, location: 2, moduleIndex: 1, paramIndex: 0 }, // morph 1 dial
		{ cc: 7, location: 2, moduleIndex: 2, paramIndex: 0 }, // patch volume
	];
	const midi = useMidiStore();
	Object.assign(midi.addProfile(), { mirror: true, inPort: 'In', outPort: 'Out' });
	const profile = midi.profiles[0];
	const scope = effectScope();
	scope.run(() => useCcMirror());
	return { slots, midi, scope, profile };
}

beforeEach(() => {
	setActivePinia(createPinia());
	(globalThis as any).window = { cli: { run: vi.fn().mockResolvedValue(undefined) } };
	sent.length = 0;
	inbound = null;
});

describe('patch section helpers', () => {
	it('maps section + local index both ways', () => {
		expect(patchParamKey(2, 0)).toBe('patchVol');
		expect(patchParamKey(5, 2)).toBe('rate');
		expect(patchParamKey(7, 1)).toBe('sustain');
		expect(patchParamKey(2, 2)).toBeUndefined(); // past the section's end
		expect(patchParamKey(1, 0)).toBeUndefined(); // morph section is not a patch setting
		expect(patchParamSection('arpType')).toEqual({ section: 6, local: 2 });
		expect(patchParamSection('octaveShift')).toEqual({ section: 7, local: 0 });
	});

	it('round-trips every patch setting', () => {
		for (const key of PATCH_PARAM_KEYS) {
			const at = patchParamSection(key)!;
			expect(patchParamKey(at.section, at.local)).toBe(key);
		}
	});
});

describe('G2-CC mirror', () => {
	it('sends a changed assigned value on the slot channel', async () => {
		const { slots } = setup();
		await nextTick();
		sent.length = 0;
		slots.slots.A.variations![0].patch.morphDials[0] = 127;
		await nextTick();
		expect(sent).toEqual([[0xb0, 20, 127]]);
	});

	it('applies a received CC and does not echo it back', async () => {
		const { slots } = setup();
		await nextTick();
		sent.length = 0;
		inbound!(new Uint8Array([0xb0, 7, 64]));
		expect(slots.slots.A.variations![0].patch.patchVol).toBe(64);
		await nextTick();
		expect(sent).toEqual([]);
	});

	it('ignores CCs on a channel no slot uses', async () => {
		const { slots } = setup();
		inbound!(new Uint8Array([0xb5, 7, 10]));
		expect(slots.slots.A.variations![0].patch.patchVol).toBe(100);
	});

	it('sends a full snapshot on request and on variation change', async () => {
		setup();
		await nextTick();
		sent.length = 0;
		sendMirrorSnapshot(useMidiStore().profiles[0].id);
		expect(sent).toHaveLength(2);
		sent.length = 0;
		useUiStore().variation = 1; // slot A is the focused slot
		await nextTick();
		expect(sent).toHaveLength(2);
	});

	it("leaves a CC the profile maps itself to the profile's mapping", async () => {
		const { slots, midi, profile } = setup();
		midi.setMapping(profile.id, { target: 'morph:0', msg: 'cc', channel: 1, number: 7, mode: 'absolute' });
		await nextTick();
		sent.length = 0;
		inbound!(new Uint8Array([0xb0, 7, 64]));
		expect(slots.slots.A.variations![0].patch.patchVol).toBe(100);
		slots.slots.A.variations![0].patch.patchVol = 50;
		await nextTick();
		expect(sent).toEqual([]);
	});

	it('ignores input while Learn waits on the profile', async () => {
		const { slots, midi, profile } = setup();
		midi.startLearn(profile.id, 'morph:0');
		inbound!(new Uint8Array([0xb0, 7, 64]));
		expect(slots.slots.A.variations![0].patch.patchVol).toBe(100);
	});

	it('does nothing with the mirror off', async () => {
		const { slots, profile } = setup();
		profile.mirror = false;
		await nextTick();
		sent.length = 0;
		expect(inbound).toBeNull();
		slots.slots.A.variations![0].patch.morphDials[0] = 127;
		await nextTick();
		expect(sent).toEqual([]);
	});

	it('runs/stops the clock on CC#80 of the Global channel', () => {
		setup();
		const device = useDeviceStore();
		const spy = vi.spyOn(device, 'setClockRunning').mockResolvedValue();
		inbound!(new Uint8Array([0xbf, 80, 127]));
		inbound!(new Uint8Array([0xbf, 80, 0]));
		expect(spy.mock.calls).toEqual([[true], [false]]);
	});

	it('plays a Global-channel CC into the focused slot in Patch mode', () => {
		const { slots } = setup();
		inbound!(new Uint8Array([0xbf, 7, 0]));
		expect(slots.slots.A.variations![0].patch.patchVol).toBe(0);
	});

	it('plays a Global-channel CC into the keyboard slots in Performance mode', () => {
		const { slots } = setup();
		const device = useDeviceStore();
		device.device!.mode = 'Performance';
		device.device!.slots = [{ slot: 'A', active: true, key: false }] as any;
		inbound!(new Uint8Array([0xbf, 7, 0]));
		expect(slots.slots.A.variations![0].patch.patchVol).toBe(100);
		device.device!.slots = [{ slot: 'A', active: true, key: true }] as any;
		inbound!(new Uint8Array([0xbf, 7, 0]));
		expect(slots.slots.A.variations![0].patch.patchVol).toBe(0);
	});

	it('never sends for a slot with an invalid channel', async () => {
		const { slots } = setup();
		slots.slots.C.patch = { description: { variation: 0 }, areas: [] } as any;
		slots.slots.C.variations = slots.slots.A.variations!.map((v) => ({ ...v, patch: { ...v.patch } })) as any;
		slots.slots.C.controllers = [{ cc: 21, location: 2, moduleIndex: 2, paramIndex: 0 }];
		await nextTick();
		sendMirrorSnapshot(useMidiStore().profiles[0].id);
		expect(sent.some((b) => b[1] === 21)).toBe(false);
	});

	it('sends nothing to a profile without an output port', async () => {
		const { slots, profile } = setup();
		profile.outPort = '';
		await nextTick();
		sent.length = 0;
		slots.slots.A.variations![0].patch.morphDials[0] = 127;
		await nextTick();
		sendMirrorSnapshot(profile.id);
		expect(sent).toEqual([]);
	});
});
