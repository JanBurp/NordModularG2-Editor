import type { MidiCCAssignment, ParamPageAssignment, Patch, RenameChange, VariationState } from '@/types/patch';
import { MORPH_NAMES } from '@/types/patch';
import type { ModuleDefinition } from '@/types';
import { getModule, getParamDefault } from '@/renderer/nmg2mods';
import { getParam } from '@/renderer/parammap';
import { PAGE_LETTERS, slotIndexToBankPageKnob } from '@/renderer/paramPages';
import { morphGroupName, type ParamChange } from '@/store/slotHelpers';
import { matchParamValues, paramValueLabel, paramValueOptions, parseUxNumber, uxUnitScale, type ParamValueOption } from '@/utils/moduleControls';

// Find & Replace over the names the G2 stores per patch: module names, switch-param button labels
// and Morph Group labels (a RenameChange carrying the item's current text), plus two search-only kinds:
// module types (found even when renamed) and parameters, by name, value and assignment.
type ModuleRef = { area: 'voice' | 'fx'; moduleIndex: number };
export type TypeItem = ModuleRef & { kind: 'type'; text: string };
export type ValueItem = ModuleRef & {
	kind: 'value';
	paramIndex: number;
	text: string; // the parameter name
	value: number; // raw, in the searched variation
	display: string; // the value as the module shows it ("440.00Hz", "-6.0dB", "Saw")
	options: () => ParamValueOption[]; // every raw value with its label, for Replace
	low: number;
	high: number;
	morph: string[]; // assigned Morph Groups: default and custom name
	knob: string[]; // Parameter Pages knobs, "1A1" = bank 1, page A, knob 1
	cc: number[];
};
export type SearchItem = RenameChange | TypeItem | ValueItem;
export type RenameItem = RenameChange;
export const isRenameItem = (i: SearchItem): i is RenameItem => i.kind === 'module' || i.kind === 'param' || i.kind === 'morph';

export interface SearchOptions {
	caseSensitive: boolean;
	regex: boolean;
}

// Hardware/file limits: module names 16 bytes, param and morph labels 7 (see cli/src/g2_device.c).
const MAX_LEN = { module: 16, param: 7, morph: 7 } as const;

export function buildMatcher(term: string, { caseSensitive, regex }: SearchOptions): RegExp | { error: string } | null {
	if (!term) return null;
	try {
		return new RegExp(regex ? term : term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), caseSensitive ? 'g' : 'gi');
	} catch (err) {
		return { error: (err as Error).message };
	}
}

// What parameter items need: the searched variation's values and morphs, and the patch's knobs and MIDI CCs.
export interface ParamContext {
	variation?: VariationState;
	paramPages?: ParamPageAssignment[];
	controllers?: MidiCCAssignment[];
}

// Every searchable item of the patch in canvas reading order: VA then FX (by column, then row), then morph groups.
// Parameter items only when a ParamContext is given (they are many and change with every knob turn).
export function collectItems(patch: Patch, params?: ParamContext): SearchItem[] {
	const items: SearchItem[] = [];
	const at = <T extends { location: number; moduleIndex: number; paramIndex: number }>(list: T[] | undefined, area: 'voice' | 'fx', m: number, p: number) =>
		(list ?? []).filter((a) => a.location === (area === 'voice' ? 1 : 0) && a.moduleIndex === m && a.paramIndex === p);
	for (const [area, areaIdx] of [
		['voice', 1],
		['fx', 0],
	] as const) {
		const mods = [...(patch.areas[areaIdx]?.modules ?? [])].sort((a, b) => a.horiz - b.horiz || a.vert - b.vert);
		for (const mod of mods) {
			const def = getModule(mod.type);
			items.push({ kind: 'module', area, moduleIndex: mod.index, text: mod.uname ?? def?.short ?? '' });
			if (def) items.push({ kind: 'type', area, moduleIndex: mod.index, text: `${def.short} ${def.long}` });
			def?.params?.forEach((p, paramIndex) => {
				const custom = mod.paramLabels?.find((pl) => pl.paramIndex === paramIndex)?.labels ?? [];
				p.label?.forEach((name, labelIndex) =>
					items.push({ kind: 'param', area, moduleIndex: mod.index, paramIndex, labelIndex, text: custom[labelIndex] || name }),
				);
				if (!params) return;
				const range = getParam(p.type);
				const values = params.variation?.[area][mod.index] ?? def.params!.map(getParamDefault);
				items.push({
					kind: 'value',
					area,
					moduleIndex: mod.index,
					paramIndex,
					text: p.name,
					value: values[paramIndex],
					display: paramValueLabel(def, paramIndex, values, mod.modes),
					options: () => paramValueOptions(def as ModuleDefinition, paramIndex, values, mod.modes),
					low: range?.low ?? 0,
					high: range?.high ?? 127,
					morph: at(params.variation?.patch.morphAssignments, area, mod.index, paramIndex).flatMap((a) => [
						MORPH_NAMES[a.groupIndex],
						morphGroupName(patch, a.groupIndex),
					]),
					knob: at(
						params.paramPages?.filter((k) => !k.isLed),
						area,
						mod.index,
						paramIndex,
					).map((k) => {
						const { bank, page, knob } = slotIndexToBankPageKnob(k.slotIndex);
						return `${bank + 1}${PAGE_LETTERS[page]}${knob + 1}`;
					}),
					cc: at(params.controllers, area, mod.index, paramIndex).map((c) => c.cc),
				});
			});
		}
	}
	MORPH_NAMES.forEach((_, groupIndex) => items.push({ kind: 'morph', groupIndex, text: morphGroupName(patch, groupIndex) }));
	return items;
}

export type ParamCondition = (item: ValueItem) => boolean;

// A typed value: a number (optionally with a unit, compared unit-scaled then) or a label such as "Saw".
const UX_QUERY = /^-?\s*x?[+\-±]?\d*\.?\d+\s*[a-z%]*$/i;
const COMPARE = {
	'=': (d: number) => d === 0,
	'!=': (d: number) => d !== 0,
	'<': (d: number) => d < 0,
	'>': (d: number) => d > 0,
	'<=': (d: number) => d <= 0,
	'>=': (d: number) => d >= 0,
} as const;

// The test of a value condition on a parameter. #n compares the raw value; a number compares the shown value,
// unit-scaled, without a unit in the base unit (>500 finds 554.40Hz and 1.32kHz; >200 finds 1.2s), = and != to
// the precision typed (=554 matches 554.40Hz, =1.3kHz matches 1.32kHz); other text an exact label (=Saw).
function valueCondition(op: keyof typeof COMPARE, raw: boolean, typed: string): ParamCondition {
	const cmp = COMPARE[op];
	if (raw) return (i) => cmp(Math.sign(i.value - Number(typed)));
	if (!UX_QUERY.test(typed)) return (i) => (op === '=' || op === '!=') && cmp(i.display.trim().toLowerCase() === typed.toLowerCase() ? 0 : 1);
	const target = parseUxNumber(typed)!;
	const tolerance = op === '=' || op === '!=' ? 0.5 * 10 ** -(typed.match(/\.(\d+)/)?.[1].length ?? 0) * uxUnitScale(typed) : 0;
	return (i) => {
		const n = parseUxNumber(i.display);
		if (n === null) return op === '!=';
		return cmp(Math.abs(n - target) < tolerance ? 0 : Math.sign(n - target));
	};
}

// Splits the Find text into the name to match and parameter conditions: a value test (=440Hz, >1kHz, <=-6dB,
// =Saw, !=Off on the shown value, >#64 on the raw value) or an assignment (morph:, morph:Wheel, knob:,
// knob:1A1, cc:, cc:7, free:). Conditions limit the search to parameters; Find with only conditions matches
// every parameter name.
const VALUE_TOKEN = /^(!=|<=|>=|=|<|>)(?:#(\d+)|([^#].*))$/;
const ASSIGN_TOKEN = /^(morph|knob|cc|free):(.*)$/i;
export function parseQuery(term: string): { text: string; conditions: ParamCondition[] } {
	const conditions: ParamCondition[] = [];
	const text = term
		.split(/(\s+)/)
		.filter((part) => {
			const v = VALUE_TOKEN.exec(part);
			if (v) {
				conditions.push(valueCondition(v[1] as keyof typeof COMPARE, v[2] !== undefined, v[2] ?? v[3]));
				return false;
			}
			const a = ASSIGN_TOKEN.exec(part);
			if (!a) return true;
			const kind = a[1].toLowerCase() as 'morph' | 'knob' | 'cc' | 'free';
			const want = a[2].toLowerCase();
			if (kind === 'free') conditions.push((i) => !i.morph.length && !i.knob.length && !i.cc.length);
			else conditions.push((i) => i[kind].some((x) => !want || String(x).toLowerCase() === want));
			return false;
		})
		.join('')
		.trim();
	return { text, conditions };
}

// Does an item match a name and parameter conditions? (Conditions only match parameters.)
function matchesItem(item: SearchItem, re: RegExp, conditions: ParamCondition[]): boolean {
	if (conditions.length && item.kind !== 'value') return false;
	re.lastIndex = 0;
	return re.test(item.text) && (item.kind !== 'value' || conditions.every((c) => c(item)));
}

export function findMatches(items: SearchItem[], re: RegExp, conditions: ParamCondition[] = []): SearchItem[] {
	return items.filter((item) => matchesItem(item, re, conditions));
}

// The Find text with operators, spaces around them (so S&H, or a regex a|b, stay plain text):
//   A | B   either: the matches of A and those of B
//   A & B   both in one module: the earlier parts filter the modules, the last part's items are found
//           (OscB & Freq >1kHz: the Freq params above 1kHz of modules named OscB)
//   !A      not: a module without a match of A (Osc & !Noise); not the found part
//   type:A, name:A   this part searches module types / module names, whatever the scope buttons
type Kind = SearchItem['kind'];
export interface QueryPart {
	not: boolean;
	kinds: Kind[];
	re: RegExp;
	conditions: ParamCondition[];
}
export interface Query {
	branches: { target: QueryPart; filters: QueryPart[] }[];
	highlight: RegExp; // the found names' parts, for highlighting
	kinds: Kind[]; // what is found
	needsValues: boolean; // a part searches parameters
}

const matchAll = () => /(?:)/g;

// `scope`: the kinds a part without type:/name: or conditions searches (the scope buttons).
export function compileQuery(term: string, options: SearchOptions, scope: Kind[]): Query | { error: string } | null {
	const branches: Query['branches'] = [];
	for (const either of term.split(/\s+\|\s+/)) {
		const parts: QueryPart[] = [];
		for (let raw of either.split(/\s+&\s+/)) {
			raw = raw.trim();
			const not = /^!(?!=)/.test(raw);
			if (not) raw = raw.slice(1).trim();
			const prefix = /^(type|name):\s*/i.exec(raw);
			if (prefix) raw = raw.slice(prefix[0].length);
			if (!raw && !prefix) continue; // an empty part, e.g. while typing "Osc & "
			const { text, conditions } = parseQuery(raw);
			const re = text ? buildMatcher(text, options) : matchAll();
			if (!(re instanceof RegExp)) return re;
			const kinds: Kind[] = prefix ? [prefix[1].toLowerCase() === 'type' ? 'type' : 'module'] : conditions.length ? ['value'] : scope;
			parts.push({ not, kinds, re, conditions });
		}
		if (!parts.length) continue;
		let t = parts.length - 1;
		while (t >= 0 && parts[t].not) t--;
		const target = t >= 0 ? parts[t] : { not: false, kinds: scope, re: matchAll(), conditions: [] };
		branches.push({ target, filters: parts.filter((p) => p !== target) });
	}
	if (!branches.length) return null;
	// Only parts finding names (module names, labels, Morph Groups) highlight: types and parameters aren't shown as text.
	const names = branches.filter((b) => b.target.kinds.some((k) => k === 'module' || k === 'param' || k === 'morph'));
	const sources = [...new Set(names.map((b) => b.target.re.source).filter((src) => src !== '(?:)'))];
	return {
		branches,
		highlight: sources.length ? new RegExp(sources.map((src) => `(?:${src})`).join('|'), options.caseSensitive ? 'g' : 'gi') : matchAll(),
		kinds: [...new Set(branches.flatMap((b) => b.target.kinds))],
		needsValues: branches.some((b) => [b.target, ...b.filters].some((p) => p.kinds.includes('value'))),
	};
}

// The found items, in `items` order, and per item (itemKey) the name pattern that found it (for Replace's $1).
export function searchItems(items: SearchItem[], query: Query): { matches: SearchItem[]; reOf: Map<string, RegExp> } {
	const byModule = new Map<string, SearchItem[]>();
	for (const i of items) {
		if (i.kind === 'morph') continue;
		const key = `${i.area}:${i.moduleIndex}`;
		if (!byModule.has(key)) byModule.set(key, []);
		byModule.get(key)!.push(i);
	}
	const test = (p: QueryPart, i: SearchItem) => p.kinds.includes(i.kind) && matchesItem(i, p.re, p.conditions);
	const reOf = new Map<string, RegExp>();
	for (const { target, filters } of query.branches) {
		const moduleOk = new Map<string, boolean>();
		for (const i of items) {
			const key = itemKey(i);
			if (reOf.has(key) || !test(target, i)) continue;
			if (filters.length) {
				if (i.kind === 'morph') continue; // a Morph Group belongs to no module
				const mod = `${i.area}:${i.moduleIndex}`;
				if (!moduleOk.has(mod))
					moduleOk.set(
						mod,
						filters.every((f) => byModule.get(mod)!.some((m) => test(f, m)) !== f.not),
					);
				if (!moduleOk.get(mod)) continue;
			}
			reOf.set(key, target.re);
		}
	}
	return { matches: items.filter((i) => reOf.has(itemKey(i))), reOf };
}

export interface SkippedItem {
	item: SearchItem;
	newText: string;
	reason: string;
}

// The renamed items, minus those the G2 can't store (too long, empty module name, non-ASCII), which are reported instead.
// {n} in the replacement is the item's number among the matches, counting from `first`: Osc{n} → Osc1, Osc2…
// `re`: the name pattern, or per item the one that found it.
export function computeReplacements(
	matches: RenameItem[],
	re: RegExp | ((item: RenameItem) => RegExp),
	replacement: string,
	first = 1,
): { changes: RenameChange[]; skipped: SkippedItem[] } {
	const changes: RenameChange[] = [];
	const skipped: SkippedItem[] = [];
	for (const [i, item] of matches.entries()) {
		const newText = item.text.replace(typeof re === 'function' ? re(item) : re, replacement.split('{n}').join(String(first + i)));
		if (newText === item.text) continue;
		const reason =
			newText.length > MAX_LEN[item.kind]
				? `longer than ${MAX_LEN[item.kind]}`
				: item.kind === 'module' && newText === ''
					? 'empty name'
					: /[^\x20-\x7e]/.test(newText)
						? 'non-ASCII'
						: null;
		if (reason) skipped.push({ item, newText, reason });
		else changes.push({ ...item, text: newText });
	}
	return { changes, skipped };
}

// The raw value whose shown value is nearest to `target` (unit-scaled: Hz, ms), or undefined for non-numeric labels.
function nearestRaw(i: ValueItem, target: number): number | undefined {
	return i
		.options()
		.map((o) => ({ raw: o.raw, n: parseUxNumber(o.label) }))
		.filter((o): o is { raw: number; n: number } => o.n !== null)
		.sort((a, b) => Math.abs(a.n - target) - Math.abs(b.n - target) || a.raw - b.raw)[0]?.raw;
}

// The raw value Replace gives a found parameter, or why it can't. Numbers count as in Find: unit-scaled,
// without a unit in the base unit (Hz, ms):
// - 440Hz, -6dB, +12, 1500, Saw: the shown value, nearest available (as the Set Value dialog);
// - +=1, -=3dB, +=100: a change of the shown value (+=100 on 1.32kHz = 1.42kHz);
// - #64, #+=10, #-=5: a raw value or raw steps, clamped to the param's range.
function newValue(i: ValueItem, replacement: string): number | string {
	const t = replacement.trim();
	const raw = /^#(\+=|-=)?(\d+)$/.exec(t);
	if (raw) {
		const n = Number(raw[2]);
		return Math.min(i.high, Math.max(i.low, raw[1] === '+=' ? i.value + n : raw[1] === '-=' ? i.value - n : n));
	}
	const rel = /^(\+=|-=)\s*(.+)$/.exec(t);
	if (rel) {
		const current = parseUxNumber(i.display);
		if (current === null || !UX_QUERY.test(rel[2])) return 'not a number';
		return nearestRaw(i, current + (rel[1] === '+=' ? 1 : -1) * parseUxNumber(rel[2])!) ?? 'not a number';
	}
	return matchParamValues(i.options(), t)[0]?.raw ?? 'no such value';
}

// The changed values for found parameters (unchanged ones left out), and those Replace can't set.
export function computeValueChanges(matches: ValueItem[], replacement: string): { changes: ParamChange[]; skipped: SkippedItem[] } {
	const changes: ParamChange[] = [];
	const skipped: SkippedItem[] = [];
	if (!replacement.trim()) return { changes, skipped }; // an empty Replace leaves values alone (it would pick the lowest)
	for (const i of matches) {
		const value = newValue(i, replacement);
		if (typeof value === 'string') skipped.push({ item: i, newText: replacement.trim(), reason: value });
		else if (value !== i.value) changes.push({ area: i.area, moduleId: i.moduleIndex, paramIdx: i.paramIndex, value });
	}
	return { changes, skipped };
}

// Stable identity of an item, for highlight lookups.
export function itemKey(item: SearchItem): string {
	if (item.kind === 'morph') return `morph:${item.groupIndex}`;
	const base = `${item.area}:${item.moduleIndex}`;
	if (item.kind === 'param') return `param:${base}:${item.paramIndex}:${item.labelIndex}`;
	if (item.kind === 'value') return `value:${base}:${item.paramIndex}`;
	return `${item.kind}:${base}`;
}

// Splits text into matched / unmatched runs, for highlighting only the found part.
export function splitMatches(text: string, re: RegExp): { text: string; hit: boolean }[] {
	const parts: { text: string; hit: boolean }[] = [];
	let last = 0;
	for (const m of text.matchAll(re)) {
		if (!m[0]) continue; // a zero-length match has nothing to highlight
		if (m.index > last) parts.push({ text: text.slice(last, m.index), hit: false });
		parts.push({ text: m[0], hit: true });
		last = m.index + m[0].length;
	}
	if (last < text.length) parts.push({ text: text.slice(last), hit: false });
	return parts;
}
