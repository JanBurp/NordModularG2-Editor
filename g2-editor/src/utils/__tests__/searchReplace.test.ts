import { describe, expect, it } from 'vitest';
import { getAllModules } from '@/renderer/nmg2mods';
import { MORPH_NAMES, type Patch } from '@/types/patch';
import { paramValueLabel, parseUxNumber } from '@/utils/moduleControls';
import {
	buildMatcher,
	collectItems,
	computeReplacements,
	computeValueChanges,
	compileQuery,
	isRenameItem,
	itemKey,
	matchesItem,
	parseQuery,
	searchItems,
	type ParamCondition,
	type ParamContext,
	type Query,
	splitMatches,
	type RenameItem,
	type SearchItem,
	type ValueItem,
} from '../searchReplace';

const findMatches = (items: SearchItem[], re: RegExp, conditions: ParamCondition[] = []) => items.filter((i) => matchesItem(i, re, conditions));

const labelled = getAllModules().find((m) => (m.params ?? []).some((p) => p.label?.length === 4))!;
const labelParam = labelled.params!.findIndex((p) => p.label?.length === 4);
const plain = getAllModules().find((m) => !(m.params ?? []).some((p) => p.label))!;

function makePatch(): Patch {
	return {
		areas: [
			{ modules: [{ index: 3, type: plain.id, horiz: 0, vert: 0, uname: 'FxOsc' }] },
			{
				modules: [
					{ index: 2, type: plain.id, horiz: 1, vert: 0, uname: 'Osc B' },
					{
						index: 1,
						type: labelled.id,
						horiz: 0,
						vert: 5,
						paramLabels: [{ paramIndex: labelParam, isString: true, paramLen: 29, labels: ['Mic'] }],
					},
				],
			},
		],
		morphParamLabels: [{ paramIndex: 9, isString: true, paramLen: 8, labels: ['OscMod'] }],
	} as unknown as Patch;
}

const re = (term: string, caseSensitive = false, regex = false) => buildMatcher(term, { caseSensitive, regex }) as RegExp;
const texts = (items: SearchItem[]) => items.map((i) => i.text);
const names = (items: SearchItem[]) => items.filter(isRenameItem);

describe('buildMatcher', () => {
	it('returns null for an empty term and an error for an invalid regex', () => {
		expect(buildMatcher('', { caseSensitive: false, regex: false })).toBeNull();
		expect(buildMatcher('(', { caseSensitive: false, regex: true })).toHaveProperty('error');
	});

	it('escapes regex characters in literal mode', () => {
		expect(re('.').test('a')).toBe(false);
		expect(re('.', false, true).test('a')).toBe(true);
	});
});

describe('collectItems', () => {
	it('lists VA (by column, then row), then FX, then all 8 morph groups', () => {
		const items = collectItems(makePatch());
		expect(items[0]).toMatchObject({ kind: 'module', area: 'voice', moduleIndex: 1, text: labelled.short });
		expect(items.find((i) => i.kind === 'module' && i.area === 'fx')).toMatchObject({ moduleIndex: 3, text: 'FxOsc' });
		expect(texts(items.filter((i) => i.kind === 'morph'))).toEqual([MORPH_NAMES[0], 'OscMod', ...MORPH_NAMES.slice(2)]);
	});

	it('lists only renamable params, custom label first, else the default name', () => {
		const params = collectItems(makePatch()).filter((i) => i.kind === 'param' && i.paramIndex === labelParam);
		expect(texts(params)).toEqual(['Mic', ...labelled.params![labelParam].label!.slice(1)]);
	});
});

describe('findMatches', () => {
	it('honours case sensitivity', () => {
		const items = names(collectItems(makePatch()));
		expect(texts(findMatches(items, re('osc')))).toEqual(['Osc B', 'FxOsc', 'OscMod']);
		expect(texts(findMatches(items, re('osc', true)))).toEqual([]);
	});
});

describe('computeReplacements', () => {
	it('replaces every occurrence, with $1 groups in regex mode', () => {
		const items = findMatches(names(collectItems(makePatch())), re('Osc (\\w)', true, true)) as RenameItem[];
		const { changes } = computeReplacements(items, re('Osc (\\w)', true, true), 'Vco-$1');
		expect(changes).toEqual([{ kind: 'module', area: 'voice', moduleIndex: 2, text: 'Vco-B' }]);
	});

	it('skips too long, empty module names and non-ASCII, and leaves unchanged items out', () => {
		const items: RenameItem[] = [
			{ kind: 'module', area: 'voice', moduleIndex: 1, text: 'Osc' },
			{ kind: 'param', area: 'voice', moduleIndex: 1, paramIndex: 0, labelIndex: 0, text: 'Osc' },
			{ kind: 'morph', groupIndex: 0, text: 'Osc' },
		];
		expect(computeReplacements(items, re('Osc'), '').skipped.map((s) => s.reason)).toEqual(['empty name']);
		expect(computeReplacements(items, re('Osc'), 'Oscillator').skipped.map((s) => s.item.kind)).toEqual(['param', 'morph']);
		expect(computeReplacements(items, re('Osc'), 'Ösc').skipped.map((s) => s.reason)).toEqual(['non-ASCII', 'non-ASCII', 'non-ASCII']);
		expect(computeReplacements(items, re('Osc'), 'Osc').changes).toEqual([]);
	});

	it('numbers the matches with {n}, from the given start, and keeps a literal #', () => {
		const items: RenameItem[] = [
			{ kind: 'module', area: 'voice', moduleIndex: 1, text: 'Osc' },
			{ kind: 'module', area: 'voice', moduleIndex: 2, text: 'Osc' },
		];
		expect(texts(computeReplacements(items, re('Osc'), 'Vco{n}').changes)).toEqual(['Vco1', 'Vco2']);
		expect(texts(computeReplacements(items, re('Osc'), 'V #{n}', 5).changes)).toEqual(['V #5', 'V #6']);
	});
});

describe('module types', () => {
	it('lists each module type, also for a renamed module', () => {
		const types = collectItems(makePatch()).filter((i) => i.kind === 'type');
		expect(types.find((i) => i.area === 'voice' && i.moduleIndex === 2)?.text).toBe(`${plain.short} ${plain.long}`);
	});
});

// Module 1 (labelled) has one param at 100, morphed, on a knob and on CC 7.
const knobbed = labelParam;
const paramContext: ParamContext = {
	variation: {
		voice: { 1: labelled.params!.map((_, i) => (i === knobbed ? 100 : 0)) },
		fx: {},
		patch: { morphAssignments: [{ groupIndex: 1, location: 1, moduleIndex: 1, paramIndex: knobbed, range: 10 }] },
	} as never,
	paramPages: [{ slotIndex: 24 + 8 + 2, location: 1, moduleIndex: 1, paramIndex: knobbed, isLed: 0 }],
	controllers: [{ cc: 7, location: 1, moduleIndex: 1, paramIndex: knobbed }],
};

describe('parameters', () => {
	const params = () => collectItems(makePatch(), paramContext).filter((i): i is ValueItem => i.kind === 'value');
	const find = (term: string) => {
		const q = parseQuery(term);
		return findMatches(params(), q.text ? re(q.text) : /(?:)/g, q.conditions) as ValueItem[];
	};

	it('are only listed with a ParamContext, with value and assignments', () => {
		expect(collectItems(makePatch()).some((i) => i.kind === 'value')).toBe(false);
		expect(params().find((i) => i.paramIndex === knobbed)).toMatchObject({
			text: labelled.params![knobbed].name,
			value: 100,
			morph: [MORPH_NAMES[1], 'OscMod'],
			knob: ['2B3'],
			cc: [7],
		});
	});

	it('parseQuery cuts value and assignment conditions from the name', () => {
		expect(parseQuery('Attack  >64 morph:').text).toBe('Attack');
		expect(parseQuery('Attack >64 morph:').conditions).toHaveLength(2);
		expect(parseQuery('a>b').conditions).toHaveLength(0);
	});

	it('filter on value and assignment', () => {
		const hit = [{ paramIndex: knobbed }];
		expect(find('>64')).toMatchObject(hit);
		expect(find('=0').every((i) => i.paramIndex !== knobbed)).toBe(true);
		expect(find('morph:oscmod')).toMatchObject(hit);
		expect(find('morph:wheel')).toEqual([]);
		expect(find('knob:2b3')).toMatchObject(hit);
		expect(find('cc:7')).toMatchObject(hit);
		expect(find('cc:8')).toEqual([]);
		expect(find('free:').every((i) => i.paramIndex !== knobbed)).toBe(true);
		expect(find(`${labelled.params![knobbed].name} cc:`)).toMatchObject(hit);
	});

	it('computeValueChanges sets raw values and raw steps with #, within the range, skipping unchanged', () => {
		const item = { area: 'voice', moduleIndex: 1, paramIndex: 0, value: 100, low: 0, high: 127 } as ValueItem;
		expect(computeValueChanges([item], '#64').changes).toEqual([{ area: 'voice', moduleId: 1, paramIdx: 0, value: 64 }]);
		expect(computeValueChanges([item], '#+=50').changes[0].value).toBe(127);
		expect(computeValueChanges([item], '#-=10').changes[0].value).toBe(90);
		expect(computeValueChanges([item], '#100')).toEqual({ changes: [], skipped: [] });
	});
});

// Shown values: FltLP's Freq (13.75Hz at raw 0, 554.4Hz at 64, 21.1kHz at 127) and its Kbt switch (Off at 0).
describe('parameter display values', () => {
	const flt = getAllModules().find((m) => m.short === 'FltLP')!;
	const FREQ = flt.params!.findIndex((p) => p.name === 'Freq');
	const KBT = flt.params!.findIndex((p) => p.name === 'Kbt');
	const values = (freq: number) => flt.params!.map((_, i) => (i === FREQ ? freq : 0));
	const items = () =>
		collectItems(
			{ areas: [{ modules: [] }, { modules: [0, 64, 127].map((_, i) => ({ index: i + 1, type: flt.id, horiz: 0, vert: i * 3 })) }] } as unknown as Patch,
			{ variation: { voice: { 1: values(0), 2: values(64), 3: values(127) }, fx: {}, patch: { morphAssignments: [] } } as never },
		).filter((i): i is ValueItem => i.kind === 'value');
	const find = (term: string) => {
		const q = parseQuery(term);
		// regex ^name$: "Freq" alone would also find FreqMod
		return (findMatches(items(), q.text ? re(`^${q.text}$`, false, true) : /(?:)/g, q.conditions) as ValueItem[]).map((i) => `${i.moduleIndex}:${i.text}`);
	};
	const freqOf = (moduleIndex: number) => items().find((i) => i.moduleIndex === moduleIndex && i.paramIndex === FREQ)!;

	it('items carry the shown value', () => {
		expect(freqOf(2).display).toBe('554.4Hz');
		expect(items().find((i) => i.paramIndex === KBT)!.display).toBe('Off');
	});

	it('compare the shown value, unit-scaled when a unit is typed', () => {
		expect(find('Freq >1kHz')).toEqual(['3:Freq']);
		expect(find('Freq <100Hz')).toEqual(['1:Freq']);
		expect(find('Freq >=554.4Hz')).toEqual(['2:Freq', '3:Freq']);
	});

	it('= matches to the precision typed, labels exactly', () => {
		expect(find('Freq =554')).toEqual(['2:Freq']);
		expect(find('Freq =0.55kHz')).toEqual(['2:Freq']);
		expect(find('Freq =0.5kHz')).toEqual([]);
		expect(find('Kbt =off')).toEqual(['1:Kbt', '2:Kbt', '3:Kbt']);
		expect(find('Kbt !=Off')).toEqual([]);
	});

	it('< and > compare exactly, = keeps the precision typed', () => {
		expect(find('Freq >21kHz')).toEqual(['3:Freq']); // 21.10kHz
		expect(find('Freq =21kHz')).toEqual(['3:Freq']);
		expect(find('Freq <554.5Hz')).toEqual(['1:Freq', '2:Freq']);
	});

	it('a number without a unit counts in the base unit (Hz)', () => {
		expect(find('Freq >500')).toEqual(['2:Freq', '3:Freq']); // 554.4Hz and 21.1kHz
		expect(find('Freq <=21100')).toEqual(['1:Freq', '2:Freq', '3:Freq']);
		expect(find('Freq =21')).toEqual([]); // 21 Hz, not 21.10kHz
	});

	it('>#n compares the raw value', () => {
		expect(find('Freq >#64')).toEqual(['3:Freq']);
		expect(find('Freq =#0')).toEqual(['1:Freq']);
	});

	it('Replace sets a shown value, nearest available; a number without a unit counts in Hz', () => {
		const label = (replacement: string) => paramValueLabel(flt, FREQ, values(computeValueChanges([freqOf(2)], replacement).changes[0].value));
		expect(label('1kHz')).toBe('987.8Hz'); // the nearest to 1 kHz
		expect(label('1000')).toBe('987.8Hz');
		expect(parseUxNumber(label('1500'))).toBeCloseTo(1500, -2); // 1500 Hz, not 1.5 Hz
	});

	it('Replace += / -= changes the shown value; without a unit in Hz', () => {
		const plus1k = computeValueChanges([freqOf(2)], '+=1kHz').changes[0].value;
		expect(parseUxNumber(paramValueLabel(flt, FREQ, values(plus1k)))).toBeCloseTo(1554, -2);
		const plus100 = computeValueChanges([freqOf(2)], '+=100').changes[0].value;
		expect(parseUxNumber(paramValueLabel(flt, FREQ, values(plus100)))).toBeCloseTo(654, -2);
		const top = computeValueChanges([freqOf(3)], '-=1200').changes[0].value; // 21.10kHz − 1200 Hz, also on a kHz value
		expect(paramValueLabel(flt, FREQ, values(top))).toBe('19.9kHz');
		expect(computeValueChanges([freqOf(3)], '-=1.2').changes).toEqual([]); // 1.2 Hz: nearest is still 21.10kHz
	});

	it('Replace skips values a parameter does not have', () => {
		const { changes, skipped } = computeValueChanges([freqOf(2)], 'Saw');
		expect(changes).toEqual([]);
		expect(skipped.map((s) => s.reason)).toEqual(['no such value']);
		expect(computeValueChanges([freqOf(2)], '+=abc').skipped.map((s) => s.reason)).toEqual(['not a number']);
	});
});

describe('splitMatches', () => {
	it('marks every found run, ignoring zero-length regex matches', () => {
		expect(splitMatches('OscOsc B', re('osc'))).toEqual([
			{ text: 'Osc', hit: true },
			{ text: 'Osc', hit: true },
			{ text: ' B', hit: false },
		]);
		expect(splitMatches('Osc', re('x*', false, true))).toEqual([{ text: 'Osc', hit: false }]);
	});
});

describe('combined queries: | either, & in one module, ! not, type:/name:', () => {
	const run = (term: string, scope: SearchItem['kind'][] = ['module'], regex = false) =>
		searchItems(collectItems(makePatch(), paramContext), compileQuery(term, { caseSensitive: false, regex }, scope) as Query);
	const found = (term: string, scope?: SearchItem['kind'][]) => run(term, scope).matches.map((i) => `${i.kind}:${i.text}`);

	it('operators need spaces around them; an empty part (while typing) is left out', () => {
		expect((compileQuery('S&H', { caseSensitive: false, regex: false }, ['module']) as Query).branches).toHaveLength(1);
		expect(found('Osc|B')).toEqual([]);
		expect(found('Osc & ')).toEqual(found('Osc'));
		expect((compileQuery('!=0', { caseSensitive: false, regex: false }, ['module']) as Query).branches[0].target.not).toBe(false);
	});

	it('| finds either, in patch order', () => {
		expect(found('FxOsc | Osc B')).toEqual(['module:Osc B', 'module:FxOsc']);
	});

	it('& filters modules by the earlier parts and finds the last part; ! excludes', () => {
		expect(found('cc:7 & name:')).toEqual([`module:${labelled.short}`]);
		expect(found('name: & !cc:7')).toEqual(['module:Osc B', 'module:FxOsc']);
		expect(found(`name:${labelled.short} & cc:`).map((t) => t.split(':')[0])).toEqual(['value']);
	});

	it('Morph Group labels belong to no module, so a part with & never finds them', () => {
		expect(found('Osc', ['module', 'morph'])).toContain('morph:OscMod');
		expect(found('Osc & !cc:7', ['module', 'morph'])).toEqual(['module:Osc B', 'module:FxOsc']);
	});

	it('type: searches module types whatever the scope', () => {
		expect(found(`type:${plain.short}`, ['morph'])).toEqual([`type:${plain.short} ${plain.long}`, `type:${plain.short} ${plain.long}`]);
	});

	it('only parts finding names highlight', () => {
		const q = (term: string) => compileQuery(term, { caseSensitive: false, regex: false }, ['module']) as Query;
		expect(splitMatches('OscFilt', q('Osc | type:Filt').highlight)).toEqual([
			{ text: 'Osc', hit: true },
			{ text: 'Filt', hit: false },
		]);
		expect(splitMatches('OscFilt', q('Osc | Filt >#0').highlight)).toEqual([
			{ text: 'Osc', hit: true },
			{ text: 'Filt', hit: false },
		]);
		expect(splitMatches('OscFilt', q('type:Osc').highlight)).toEqual([{ text: 'OscFilt', hit: false }]);
	});

	it('Replace uses the pattern that found each item ($1 per branch)', () => {
		const { matches, reOf } = run('Osc (B) | (Fx)Osc', ['module'], true);
		const { changes } = computeReplacements(matches as RenameItem[], (i) => reOf.get(itemKey(i))!, '$1x');
		expect(texts(changes)).toEqual(['Bx', 'Fxx']);
	});
});

describe('edge cases', () => {
	const run = (term: string, scope: SearchItem['kind'][] = ['module'], ctx: ParamContext = paramContext) =>
		searchItems(collectItems(makePatch(), ctx), compileQuery(term, { caseSensitive: false, regex: false }, scope) as Query).matches;

	it('an empty Replace changes no parameter value', () => {
		const item = { area: 'voice', moduleIndex: 1, paramIndex: 0, value: 100, low: 0, high: 127, display: '100', options: () => [] } as unknown as ValueItem;
		expect(computeValueChanges([item], '')).toEqual({ changes: [], skipped: [] });
		expect(computeValueChanges([item], '  ')).toEqual({ changes: [], skipped: [] });
	});

	it('a part with only ! finds every item of the scope in the other modules', () => {
		expect(texts(run('!Osc B'))).toEqual([labelled.short, 'FxOsc']); // VA first, then FX
	});

	it('type: and name: combine with &', () => {
		expect(run(`name:FxOsc & type:${plain.short}`)).toMatchObject([{ kind: 'type', area: 'fx', moduleIndex: 3 }]);
	});

	it('knob: ignores LED assignments, free: then finds the param', () => {
		const led: ParamContext = { ...paramContext, paramPages: paramContext.paramPages!.map((k) => ({ ...k, isLed: 1 })), controllers: [] };
		const morphless = { ...led, variation: { ...led.variation!, patch: { morphAssignments: [] } } as never };
		expect(run('knob:', ['module'], led)).toEqual([]);
		expect(run('free:', ['module'], morphless)).toContainEqual(expect.objectContaining({ kind: 'value', moduleIndex: 1, paramIndex: knobbed }));
	});

	it('{n} works next to regex groups', () => {
		const items: RenameItem[] = [
			{ kind: 'module', area: 'voice', moduleIndex: 1, text: 'Osc' },
			{ kind: 'module', area: 'voice', moduleIndex: 2, text: 'Osc' },
		];
		expect(texts(computeReplacements(items, re('(O)sc', false, true), '$1-{n}').changes)).toEqual(['O-1', 'O-2']);
	});
});
