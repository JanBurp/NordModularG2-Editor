import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { effectScope, nextTick, reactive, type EffectScope } from 'vue';
import { DeviceStatus, useDeviceStore } from '@/store/device';
import { useMidiStore, type ControllerProfile } from '@/store/midi';
import { useConnectedDevicesStore } from '@/store/connectedDevices';
import { useSlotsStore } from '@/store/slots';
import type { MidiTarget } from '../targets';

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

// Fake targets: one knob (0..127), one button with an LED; the real ones need the whole editor.
const knob = reactive({ value: 64, identity: 'a' });
const pressed: boolean[] = [];
const led = reactive({ on: false });
vi.mock('../targets', () => ({
	buildTargets: (): MidiTarget[] => [
		{
			id: 'knob',
			group: 'Morph',
			label: 'Knob',
			kind: 'continuous',
			get: () => ({ value: knob.value, max: 127 }),
			set: (v: number) => (knob.value = v),
			identity: () => knob.identity,
		},
		{ id: 'btn', group: 'Slots', label: 'Button', kind: 'button', press: (down: boolean) => pressed.push(down), on: () => led.on },
	],
}));

const { learnMode, parseMessage, useMidiControl } = await import('../controlEngine');

describe('parseMessage', () => {
	it('reads CC, note on and note off (as velocity 0)', () => {
		expect(parseMessage(new Uint8Array([0xb2, 21, 100]))).toEqual({ msg: 'cc', channel: 3, number: 21, value: 100 });
		expect(parseMessage(new Uint8Array([0x90, 60, 90]))).toEqual({ msg: 'note', channel: 1, number: 60, value: 90 });
		expect(parseMessage(new Uint8Array([0x8f, 60, 64]))).toEqual({ msg: 'note', channel: 16, number: 60, value: 0 });
	});

	it('ignores other messages', () => {
		expect(parseMessage(new Uint8Array([0xe0, 0, 64]))).toBeNull();
		expect(parseMessage(new Uint8Array([0xf8]))).toBeNull();
	});
});

describe('learnMode', () => {
	it('picks a relative mode only when the first two values repeat an encoder step', () => {
		expect(learnMode(1, 1)).toBe('rel2c');
		expect(learnMode(127, 127)).toBe('rel2c');
		expect(learnMode(65, 65)).toBe('relBin');
		expect(learnMode(63, 63)).toBe('relBin');
		expect(learnMode(127, 126)).toBe('absolute');
		expect(learnMode(63, 64)).toBe('absolute');
		expect(learnMode(40, 40)).toBe('absolute');
	});
});

describe('useMidiControl', () => {
	let profile: ControllerProfile;
	let run: ReturnType<typeof vi.fn>;
	let scope: EffectScope;

	beforeEach(() => {
		setActivePinia(createPinia());
		run = vi.fn().mockResolvedValue(undefined);
		(globalThis as any).window = { cli: { run } };
		sent.length = 0;
		pressed.length = 0;
		inbound = null;
		knob.value = 64;
		knob.identity = 'a';
		led.on = false;
		profile = Object.assign(useMidiStore().addProfile(), { inPort: 'In', outPort: 'Out' });
		const ctx = { selectSlot() {}, cycleSlot() {}, selectVariation() {}, navigateModule() {}, navigateParam() {}, undo() {}, redo() {} };
		scope = effectScope();
		scope.run(() => useMidiControl(ctx));
	});
	afterEach(() => scope.stop());

	const cc = (n: number, v: number, ch = 1) => inbound!(new Uint8Array([0xb0 | (ch - 1), n, v]));
	const noteOn = (n: number, v = 100) => inbound!(new Uint8Array([0x90, n, v]));
	const noteOff = (n: number) => inbound!(new Uint8Array([0x80, n, 0]));
	const map = (target: string, msg: 'cc' | 'note', number: number, mode: 'absolute' | 'pickup' | 'rel2c' = 'absolute') =>
		useMidiStore().setMapping(profile.id, { target, msg, channel: 1, number, mode });

	it('Learn maps the next CC and guesses the mode from the next value', () => {
		const midi = useMidiStore();
		midi.startLearn(profile.id, 'knob');
		cc(20, 1);
		expect(midi.learning).toBeNull();
		expect(profile.mappings).toEqual([{ target: 'knob', msg: 'cc', channel: 1, number: 20, mode: 'absolute' }]);
		cc(20, 1);
		expect(profile.mappings[0].mode).toBe('rel2c');
		expect(knob.value).toBe(65);
	});

	it('Learn ignores a note-off', () => {
		const midi = useMidiStore();
		midi.startLearn(profile.id, 'btn');
		noteOff(36);
		expect(midi.learning).not.toBeNull();
		noteOn(36);
		expect(profile.mappings[0]).toMatchObject({ target: 'btn', msg: 'note', number: 36 });
	});

	it('presses a button on a note-on or a CC of 64 and up', () => {
		map('btn', 'cc', 30);
		cc(30, 127);
		cc(30, 10);
		expect(pressed).toEqual([true, false]);
		map('btn', 'note', 36);
		noteOn(36);
		noteOff(36);
		expect(pressed).toEqual([true, false, true, false]);
	});

	it('absolute sets the knob; pickup waits for the knob to reach the value and again after the target changes', () => {
		map('knob', 'cc', 20);
		cc(20, 0);
		expect(knob.value).toBe(0);
		map('knob', 'cc', 20, 'pickup');
		knob.value = 64;
		cc(20, 10);
		expect(knob.value).toBe(64);
		cc(20, 64);
		cc(20, 70);
		expect(knob.value).toBe(70);
		knob.identity = 'b';
		cc(20, 0);
		expect(knob.value).toBe(70);
	});

	it('ignores a disabled profile and an inactive view', () => {
		map('knob', 'cc', 20);
		profile.enabled = false;
		cc(20, 0);
		expect(knob.value).toBe(64);
		profile.enabled = true;
		useConnectedDevicesStore().list = [{ viewId: 1, active: false } as any];
		useConnectedDevicesStore().selfId = 1 as any;
		cc(20, 0);
		expect(knob.value).toBe(64);
	});

	it('sends feedback for changed values, but not the value just received', async () => {
		map('knob', 'cc', 20);
		map('btn', 'note', 36);
		await nextTick();
		sent.length = 0;
		knob.value = 127;
		led.on = true;
		await nextTick();
		expect(sent).toEqual([
			[0xb0, 20, 127],
			[0x90, 36, 127],
		]);
		sent.length = 0;
		cc(20, 10);
		expect(knob.value).toBe(10);
		await nextTick();
		expect(sent).toEqual([]);
		led.on = false;
		await nextTick();
		expect(sent).toEqual([[0x80, 36, 0]]);
	});

	it('gives relative mappings no feedback', async () => {
		map('knob', 'cc', 20, 'rel2c');
		await nextTick();
		sent.length = 0;
		knob.value = 0;
		await nextTick();
		expect(sent).toEqual([]);
	});

	describe('note forward', () => {
		beforeEach(() => {
			profile.noteForward = true;
			const device = useDeviceStore();
			device.status = DeviceStatus.Connected;
			device.device = { slots: [{ slot: 'A', key: true, active: true }], midi: { slots: {} } } as any;
		});
		const playNotes = () =>
			run.mock.calls
				.map((c) => c[0])
				.filter((a) => a[0] === 'play-note')
				.map((a) => `${a[1]}:${a[2]}`);
		const flush = () => new Promise((r) => setTimeout(r, 150)); // note-ons wait 50 ms after a note-off

		it('is mono with last-note priority', async () => {
			noteOn(60);
			noteOn(64);
			noteOff(64);
			noteOff(60);
			await flush();
			expect(playNotes()).toEqual(['60:1', '60:0', '64:1', '64:0', '60:1', '60:0']);
		});

		it('does not forward a mapped note', async () => {
			map('btn', 'note', 60);
			noteOn(60);
			await flush();
			expect(playNotes()).toEqual([]);
		});

		it("sends the velocity to a keyed slot's Velocity module before the note-on", async () => {
			const slots = useSlotsStore();
			slots.slots.A.patch = { areas: [{ modules: [] }, { modules: [{ uname: 'Velocity', index: 5 }] }], mode: { variation: 2 } } as any;
			noteOn(60, 90);
			await flush();
			const calls = run.mock.calls.map((c) => c[0].join(' '));
			expect(calls.slice(0, 2)).toEqual(['set-param A va 5 0 90 2', 'play-note 60 1']);
		});
	});
});
