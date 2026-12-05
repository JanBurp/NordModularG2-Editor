import { beforeEach, describe, expect, it } from 'vitest';
import { nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { useMeterGraphStore, BUFFER_CAPACITY, type MeterId } from '@/store/meterGraph';
import { useSlotsStore } from '@/store/slots';
import { useLedStore } from '@/store/led';
import { getModule } from '@/renderer/nmg2mods';
import { vuStripKey } from '@/utils/vuLevel';

const OUT_2 = 4; // 2-Out: vu elements at x 205, 231 (element order = LED order)
const IN_2 = 170; // 2-In: outputs OutL/R, a meter above each
const IN_4 = 171; // 4-In: vu elements listed right to left (x 231, 205, 179, 153)
const MIX4_1B = 19; // Mix4-1B: one meter

const cable = (scon: number, dcon: number) => ({ colour: 0, smod: 1, scon, dmod: 2, dcon, dir: 1 });
const meter = (ledNo: number, moduleIndex: number): MeterId => ({ slot: 'A', location: 1, moduleIndex, ledNo });

beforeEach(() => setActivePinia(createPinia()));

// Slot A, voice area: module 1 = 2-In, module 2 = 2-Out, cabled 2-In out N → 2-Out in N for each N in `wired`.
const patchWith = (wired: number[]) =>
	({
		description: {},
		text: '',
		areas: [
			{ modules: [], cableList: [] },
			{
				modules: [
					{ index: 1, type: IN_2, horiz: 0, vert: 0 },
					{ index: 2, type: OUT_2, horiz: 1, vert: 0 },
				],
				cableList: wired.map((n) => cable(n, n)),
			},
		],
	}) as any;

async function setup(wired = [0]) {
	const slots = useSlotsStore();
	const led = useLedStore();
	const store = useMeterGraphStore();
	slots.slots.A.patch = patchWith(wired);
	await nextTick();
	return { slots, led, store };
}

const ids = (store: ReturnType<typeof useMeterGraphStore>) => store.traces.map((t) => `${t.moduleIndex}.${t.ledNo}`);

describe('vuStripKey', () => {
	it('maps a LED number (rank by x) to the vu element-order key', () => {
		expect(vuStripKey(getModule(OUT_2), 0)).toBe('vu-0');
		expect(vuStripKey(getModule(IN_4), 0)).toBe('vu-3');
		expect(vuStripKey(getModule(IN_4), 3)).toBe('vu-0');
		expect(vuStripKey(getModule(OUT_2), 2)).toBeNull();
	});
});

describe('meterGraph store', () => {
	it('shows the connected meters of the patch, in distinct colours', async () => {
		const { store } = await setup();
		expect(ids(store)).toEqual(['1.0', '2.0']);
		expect(store.traces[0].color).not.toBe(store.traces[1].color);
	});

	it('labels: meter in brackets, L/R for 2 meters, by number for more, none for one; no area prefix', async () => {
		const { slots, store } = await setup();
		expect(store.label(meter(0, 2))).toBe('2-Out [L]');
		expect(store.label(meter(1, 1))).toBe('2-In [R]');
		const fx = slots.slots.A.patch!.areas[0].modules as any[];
		fx.push({ index: 3, type: IN_4 }, { index: 4, type: MIX4_1B, uname: 'Sum' });
		expect(store.label({ slot: 'A', location: 0, moduleIndex: 3, ledNo: 2 })).toBe('4-In [3]');
		expect(store.label({ slot: 'A', location: 0, moduleIndex: 4, ledNo: 0 })).toBe('Sum');
	});

	it('orders traces as in the patch: Voice then FX, by column, row, meter', async () => {
		const { slots, store } = await setup();
		const p = slots.slots.A.patch!;
		p.areas[0].modules.push({ index: 3, type: IN_2, horiz: 0, vert: 0 } as any, { index: 4, type: OUT_2, horiz: 0, vert: 2 } as any);
		p.areas[0].cableList.push({ colour: 0, smod: 3, scon: 1, dmod: 4, dcon: 1, dir: 1 } as any);
		p.areas[1].modules[0].horiz = 2; // 2-In right of the 2-Out now
		await nextTick();
		expect(store.traces.map((t) => `${t.location}:${t.moduleIndex}.${t.ledNo}`)).toEqual(['1:2.0', '1:1.0', '0:3.1', '0:4.1']);
	});

	it('isHovered matches every meter of the hovered module', async () => {
		const { store } = await setup([0, 1]);
		store.hovered = { slot: 'A', location: 1, moduleIndex: 2 };
		expect(store.traces.filter(store.isHovered).map((t) => t.id)).toEqual(['A-1-2-0', 'A-1-2-1']);
	});

	it('level reads the live meter, 255 once the meter is gone', async () => {
		const { led, store } = await setup();
		led.parseVolumeData('A', [0, 50, 0, 120, 0, 90, 0, 30]);
		const key = vuStripKey(getModule(OUT_2), 0)!;
		expect(store.level(meter(0, 2))).toBe(led.getStripValue('va', 2, key, 'A'));
		expect(store.level(meter(0, 9))).toBe(255);
	});

	it('follows patching: a new cable adds traces, existing ones keep colour, hidden state and samples', async () => {
		const { slots, store } = await setup();
		store.toggleHidden([meter(0, 1)]);
		store.record('A', 1);
		const before = Object.fromEntries(store.traces.map((t) => [t.id, t.color]));
		slots.slots.A.patch!.areas[1].cableList.push(cable(1, 1));
		await nextTick();
		expect(ids(store)).toEqual(['1.0', '1.1', '2.0', '2.1']);
		for (const [id, color] of Object.entries(before)) expect(store.traces.find((t) => t.id === id)!.color).toBe(color);
		expect(new Set(store.traces.map((t) => t.color)).size).toBe(4);
		expect(store.traces[0].hidden).toBe(true);
		expect(store.buffers.get(store.traces[0].id)!.count).toBe(1);
	});

	it('drops a trace and its buffer when its cable or module goes', async () => {
		const { slots, store } = await setup([0, 1]);
		slots.slots.A.patch!.areas[1].cableList.pop();
		await nextTick();
		expect(ids(store)).toEqual(['1.0', '2.0']);
		expect(store.buffers.size).toBe(2);
		slots.slots.A.patch!.areas[1].modules = [];
		await nextTick();
		expect(store.traces).toHaveLength(0);
		expect(store.buffers.size).toBe(0);
	});

	it('records the live level of each trace of the slot', async () => {
		const { led, store } = await setup();
		led.parseVolumeData('A', [0, 50, 0, 120, 0, 90, 0, 30]);
		store.record('A', 1000);
		store.record('B', 1001); // other slot: ignored
		for (const tr of store.traces) {
			const b = store.buffers.get(tr.id)!;
			expect(b.count).toBe(1);
			expect(b.t[0]).toBe(1000);
			expect(b.v[0]).toBe(led.getStripValue('va', tr.moduleIndex, vuStripKey(getModule(tr.moduleIndex === 1 ? IN_2 : OUT_2), tr.ledNo)!, 'A'));
		}
	});

	it('wraps the ring buffer at its capacity', async () => {
		const { store } = await setup();
		for (let i = 0; i < BUFFER_CAPACITY + 5; i++) store.record('A', i);
		const b = store.buffers.get(store.traces[0].id)!;
		expect(b.count).toBe(BUFFER_CAPACITY);
		expect(b.head).toBe(5);
		expect(b.t[4]).toBe(BUFFER_CAPACITY + 4);
	});

	it('clear empties buffers but keeps traces', async () => {
		const { store } = await setup();
		store.record('A', 1);
		const b = store.buffers.get(store.traces[0].id)!;
		expect(b.count).toBe(1);
		store.clear();
		expect(b.count).toBe(0);
		expect(store.traces).toHaveLength(2);
	});

	it('toggleHidden on a group: hides all when any is shown, else shows all', async () => {
		const { store } = await setup([0, 1]);
		const all = [...store.traces];
		store.toggleHidden([all[0]]);
		store.toggleHidden(all);
		expect(store.traces.map((t) => t.hidden)).toEqual([true, true, true, true]);
		store.toggleHidden(all);
		expect(store.traces.map((t) => t.hidden)).toEqual([false, false, false, false]);
	});

	it('toggleHidden hides without dropping samples', async () => {
		const { store } = await setup();
		store.toggleHidden([meter(0, 2)]);
		expect(store.traces[1].hidden).toBe(true);
		store.record('A', 1);
		expect(store.buffers.get(store.traces[1].id)!.count).toBe(1);
		store.toggleHidden([meter(0, 2)]);
		expect(store.traces[1].hidden).toBe(false);
	});
});
