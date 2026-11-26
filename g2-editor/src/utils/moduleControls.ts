import { MidiNote, OscFreq, adsrL, adsrT, filterFreq, filterFreq1, filterFreq2, getParam, lfoP, pitchShuttle, rateBPM, rateLo } from '../renderer/parammap';

import type { ModuleDefinition } from '../types';
import { clamp } from './math';

export const paramFormattingFunctions: Record<string, (i: number) => string> = {
	adsrT,
	adsrL: (i) => String(adsrL(i)),
	lfoP: (i) => String(lfoP(i)),
	rateBPM,
	pitchShuttle,
	filterFreq,
	filterFreq1,
	filterFreq2,
	MidiNote,
};

export const paramFormattingFunctionsWithArgs: Record<string, (i: number, con: unknown, tw: unknown) => string | undefined> = {
	OscFreq,
	rateLo,
};

export function isKnob(n: string): boolean {
	return ['KnobBig', 'KnobMedium', 'KnobSmall', 'KnobReset'].includes(n);
}

export function isSlider(n: string): boolean {
	// 'KnobSeqSlider' (SeqNote's Seq1StepN params) is rendered by SeqNotePianoRoll instead — see
	// Module.vue's `instance.type === 121` branch.
	return ['KnobSlider'].includes(n);
}

export function isSwitch(n: string): boolean {
	return n?.startsWith('SwM') || n === 'levelshift';
}

export function isSpinner(n: string): boolean {
	return n === 'KnobSpin';
}

export function isSpinnerH(n: string): boolean {
	return n === 'KnobSpinH';
}

export const definReplacements: Record<string, string> = {
	'{+-}': '±',
	'{00}': '∞',
};

export function applyDefinReplacements(label: string, extraReplacements?: Record<string, string>): string {
	const replacements = extraReplacements ? { ...definReplacements, ...extraReplacements } : definReplacements;

	let result = label;
	for (const [from, to] of Object.entries(replacements)) {
		result = result.split(from).join(to);
	}
	return result;
}

export function parseDefin(defin: string[]): Array<{ numVal: number; label: string }> {
	if (!defin || defin.length === 0) return [];
	return defin[0]
		.split(',')
		.map((s) => {
			const [v, label] = s.split('~').map((p) => p.trim());
			return { numVal: Number(v), label };
		})
		.sort((a, b) => a.numVal - b.numVal);
}

export function calcDefinOptions(
	value: number,
	options: Array<{ numVal: number; label: string }>,
	extraReplacements?: Record<string, string>,
	isClkMode?: boolean,
): string {
	const exact = options.find((o) => o.numVal === value);
	if (exact) return applyDefinReplacements(exact.label, extraReplacements);

	if (isClkMode) {
		let nearest = options[0];
		let minDist = Math.abs(value - options[0].numVal);
		for (const opt of options) {
			const dist = Math.abs(value - opt.numVal);
			if (dist <= minDist) {
				minDist = dist;
				nearest = opt;
			}
		}
		return applyDefinReplacements(nearest.label, extraReplacements);
	}

	for (let i = 0; i < options.length - 1; i++) {
		const curr = options[i];
		const next = options[i + 1];
		if (value > curr.numVal && value < next.numVal) {
			const currNum = parseFloat(curr.label.replace(/^[^\d]+/, ''));
			const nextNum = parseFloat(next.label.replace(/^[^\d]+/, ''));
			if (!isNaN(currNum) && !isNaN(nextNum)) {
				const t = (value - curr.numVal) / (next.numVal - curr.numVal);
				const resultNum = currNum + t * (nextNum - currNum);
				const nextPostfix = next.label.replace(/^(\D*\d+\.?\d*)/, '').replace(/^(\.\d+)/, '');
				const nextHasDecimalAndPostfix = /\.\d/.test(next.label) && nextPostfix.length > 0;
				const hasDecimal = resultNum % 1 !== 0 || nextHasDecimalAndPostfix;
				const formatted = hasDecimal ? resultNum.toFixed(1) : String(Math.round(resultNum));
				const currNumericMatch = curr.label.match(/^(\D*)(\d+\.?\d*)(.*)$/);
				const currHasNumeric = currNumericMatch && currNumericMatch[2].length > 0 && /^-?\d/.test(curr.label);
				const prefix = currHasNumeric ? (curr.label.match(/^(\D*)/)?.[1] ?? '') : (next.label.match(/^(\D*)/)?.[1] ?? '');
				const postfix = currHasNumeric
					? curr.label.replace(/^(\D*\d+\.?\d*)/, '').replace(/^(\.\d+)/, '')
					: next.label.replace(/^(\D*\d+\.?\d*)/, '').replace(/^(\.\d+)/, '');
				return applyDefinReplacements(`${prefix}${formatted}${postfix}`, extraReplacements);
			}
			return applyDefinReplacements(String(value), extraReplacements);
		}
	}

	return applyDefinReplacements(String(value), extraReplacements);
}

export function formatValue(value: number, paramType: string): string {
	const p = getParam(paramType);
	if (!p) return String(value);

	if (p.f && paramFormattingFunctions[p.f]) {
		try {
			return paramFormattingFunctions[p.f](value) || String(value);
		} catch {
			return String(value);
		}
	}
	if (p.defin && p.defin.length > 0) {
		const options = parseDefin(p.defin);
		return calcDefinOptions(value, options);
	}

	return String(value);
}

function getContextFromRef(
	refIndices: number[],
	params: ModuleDefinition['params'] | undefined,
	modeValues: number[] | undefined,
	modeDefs: ModuleDefinition['modes'] | undefined,
	values: number[],
	paramCount: number,
): Record<string, number> {
	const context: Record<string, number> = {};
	if (!params) return context;
	for (let i = 1; i < refIndices.length; i++) {
		const idx = refIndices[i];
		if (idx < paramCount) {
			const param = params[idx];
			if (param) {
				context[param.type] = values[idx] ?? 64;
			}
		} else {
			const modeIdx = idx - paramCount;
			const modeDef = modeDefs?.[modeIdx];
			const modeValue = modeValues?.[modeIdx];
			if (modeDef && modeValue !== undefined) {
				context[modeDef.type] = modeValue;
			}
		}
	}
	return context;
}

function getDefinIndexFromContext(context: Record<string, number>, comments: string | undefined, maxIndex: number): { definIndex: number; isClkMode: boolean } {
	if (!comments) return { definIndex: 0, isClkMode: false };
	const match = comments.match(/Determined by \[(\w+)\]/);
	if (!match) return { definIndex: 0, isClkMode: false };

	const delayRangeParam = match[1];
	const delayValue = context[delayRangeParam];
	if (delayValue === undefined) return { definIndex: 0, isClkMode: false };

	const andByMatch = comments.match(/and(?: by)? \[(\w+)\]/);
	if (andByMatch) {
		const timeClkParam = andByMatch[1];
		const timeClkValue = context[timeClkParam];
		if (timeClkValue !== undefined) {
			if (timeClkValue === 1) {
				return { definIndex: maxIndex, isClkMode: true };
			}
			return { definIndex: Math.min(delayValue, maxIndex), isClkMode: false };
		}
	}

	return { definIndex: Math.min(delayValue, maxIndex), isClkMode: false };
}

export function formatCombinedValue(
	refIndices: number[],
	funcName: string | undefined,
	params: ModuleDefinition['params'],
	values: number[],
	modeValues?: number[],
	modeDefs?: ModuleDefinition['modes'],
): string {
	if (!params) return '';

	const paramCount = params.length;
	const firstParam = params[refIndices[0]];
	if (!firstParam) return '';

	const p = getParam(firstParam.type);
	if (!p) return '';

	const formatFunc = funcName || p.f;

	if (formatFunc && paramFormattingFunctionsWithArgs[formatFunc]) {
		try {
			const controls: { l: number; p: unknown }[] = [];

			params.forEach((param, idx) => {
				controls[idx] = {
					l: values[idx] ?? 64,
					p: getParam(param.type),
				};
			});

			const tw = {
				ca: refIndices,
			};

			const result = paramFormattingFunctionsWithArgs[formatFunc](0, controls, tw);

			if (result && result !== 'undefined') {
				return result;
			}
		} catch (e) {
			console.error('Format error:', formatFunc, e);
		}
	}

	if (p.defin && p.defin.length > 1) {
		const context = getContextFromRef(refIndices, params, modeValues, modeDefs, values, paramCount);
		const { definIndex, isClkMode } = getDefinIndexFromContext(context, p.comments, p.defin.length - 1);
		const options = parseDefin([p.defin[definIndex]]);
		const value = values[refIndices[0]] ?? 64;
		return calcDefinOptions(value, options, undefined, isClkMode);
	}

	return refIndices.map((idx) => values[idx] ?? 64).join(' ');
}

// The text a param shows on the module: the combined display it leads (e.g. Osc Freq =
// [coarse, fine, FreqMode], so the mode param drives the text), else its own formatted value.
export function formatParamDisplay(moduleDef: ModuleDefinition, paramIndex: number, values: number[], modes?: number[]): string {
	const param = moduleDef.params?.[paramIndex];
	if (!param) return String(values[paramIndex] ?? '');
	const combined = moduleDef.ve?.find((e) => e.type === 'valueDisplay' && Array.isArray(e.ref) && e.ref[0] === paramIndex);
	if (combined) return formatCombinedValue(combined.ref as number[], combined.func, moduleDef.params, values, modes, moduleDef.modes);
	return formatValue(values[paramIndex] ?? 64, param.type);
}

// A param's display text at `value` (the other params of a combined display from `values`).
// Combined displays pad between values (e.g. Osc Freq's three nbsp); one space keeps hints compact.
function hintDisplay(moduleDef: ModuleDefinition, paramIndex: number, values: number[], modes: number[] | undefined, value: number): string {
	// SeqNote steps (params 0-15) are MIDI notes, not the bipolar semitone offset FreqCoarse shows.
	if (moduleDef.short === 'SeqNote' && paramIndex < 16) return MidiNote(value);
	const v = [...values];
	v[paramIndex] = value;
	return formatParamDisplay(moduleDef, paramIndex, v, modes).replace(/\s+/g, ' ');
}

// Morph start and end as the official editor shows them: a 0..127 param's value and value + range
// (clamped); a discrete param (selector) its whole range.
function morphEnds(moduleDef: ModuleDefinition, paramIndex: number, values: number[], range: number): [number, number] {
	const param = moduleDef.params?.[paramIndex];
	const p = param && getParam(param.type);
	const value = values[paramIndex] ?? 64;
	if (!p) return [value, value];
	return p.high === 127 ? [value, clamp(value + range, p.low, p.high)] : [p.low, p.high];
}

// Value hint text (F5 and the hover/change hint), as the official editor's GetHintTextWithMorph:
// the display text, a "(raw)" second line for 0..127 params, and "start -- end" when the param is
// morphed in the focused group.
export function formatParamHint(moduleDef: ModuleDefinition, paramIndex: number, values: number[], modes?: number[], morphRange?: number): string {
	const param = moduleDef.params?.[paramIndex];
	const p = param && getParam(param.type);
	const display = (v: number) => hintDisplay(moduleDef, paramIndex, values, modes, v);
	const value = values[paramIndex] ?? 64;
	let text = display(value);
	let raw = String(value);
	if (morphRange) {
		const [a, b] = morphEnds(moduleDef, paramIndex, values, morphRange);
		text = `${display(a)} -- ${display(b)}`;
		raw = `${a} -- ${b}`;
	}
	return p?.low === 0 && p.high === 127 ? `${text}\n(${raw})` : text;
}

// Morph values hint (official HintViewParamMorphValues, shown while a morph knob is held).
export function formatMorphValues(moduleDef: ModuleDefinition, paramIndex: number, values: number[], modes: number[] | undefined, range: number): string {
	const [a, b] = morphEnds(moduleDef, paramIndex, values, range);
	return `${hintDisplay(moduleDef, paramIndex, values, modes, a)} -- ${hintDisplay(moduleDef, paramIndex, values, modes, b)}`;
}

export interface ParamValueOption {
	raw: number;
	label: string;
}

// The label a param shows at its value in `values`: a selector's name, else the module's display text
// (mode-dependent displays such as Osc FreqMode or the Delay range use the other params and `modes`).
export function paramValueLabel(moduleDef: ModuleDefinition, paramIndex: number, values: number[], modes?: number[]): string {
	const p = moduleDef.params?.[paramIndex];
	const def = p && getParam(p.type);
	const raw = values[paramIndex];
	return ((def?.names?.length ?? 0) > 1 && def!.names![raw - def!.low]) || formatParamDisplay(moduleDef, paramIndex, values, modes);
}

// Every raw value low..high of a param with the label the module would show for it.
export function paramValueOptions(moduleDef: ModuleDefinition, paramIndex: number, values: number[], modes?: number[]): ParamValueOption[] {
	const p = moduleDef.params?.[paramIndex];
	const def = p && getParam(p.type);
	if (!def) return [];
	const v = [...values];
	const result: ParamValueOption[] = [];
	for (let raw = def.low; raw <= def.high; raw++) {
		v[paramIndex] = raw;
		result.push({ raw, label: paramValueLabel(moduleDef, paramIndex, v, modes) });
	}
	return result;
}

// Unit multipliers to a common base (Hz, ms); anything else (dB, BPM, %, …) is taken as-is.
const UX_UNIT_SCALE: Record<string, number> = { k: 1000, khz: 1000, s: 1000 };
const UX_NUMBER = /^(-?)\s*x?([+\-±]?)(\d*\.?\d+)\s*([a-z%]*)/i;

// Leading number of a display label or typed query ("440.00Hz", "1.5s", "±32", "-30 dB", "x1.5", "- x1.00").
// `scaled` normalises the unit; unscaled compares the bare numbers.
export function parseUxNumber(text: string, scaled = true): number | null {
	const m = text.trim().match(UX_NUMBER);
	if (!m) return null;
	const n = parseFloat(m[3]) * ((m[1] === '-') !== (m[2] === '-') ? -1 : 1);
	return scaled ? n * uxUnitScale(text) : n;
}

// The multiplier of a label's unit to the common base ("1.32kHz" → 1000, "440Hz" → 1, "-6dB" → 1).
export function uxUnitScale(text: string): number {
	return UX_UNIT_SCALE[text.trim().match(UX_NUMBER)?.[4].toLowerCase() ?? ''] ?? 1;
}

// Typed query → matching param values. "#64" picks raw value 64; a plain number (optionally with
// a unit) lists the nearest values — unit-normalised only when the query has a unit, so "1.3"
// also finds "1.32kHz"; anything else ("C#3", "Bip", "1/16", "3:1") is a substring match.
// Identical labels are collapsed to their first raw value.
export function matchParamValues(options: ParamValueOption[], query: string): ParamValueOption[] {
	const q = query.trim();
	const seen = new Set<string>();
	const firstOfLabel = options.filter((o) => !seen.has(o.label) && !!seen.add(o.label));
	if (!q) return firstOfLabel;

	const raw = q.match(/^#(\d+)$/);
	if (raw) return options.filter((o) => o.raw === Number(raw[1]));

	const numeric = q.match(/^-?\s*x?[+\-±]?\d*\.?\d+\s*[a-z%]*$/i);
	if (numeric) {
		const scaled = /[a-z%]$/i.test(q);
		const target = parseUxNumber(q, scaled)!;
		const nearest = firstOfLabel
			.map((o) => ({ o, n: parseUxNumber(o.label, scaled) }))
			.filter((x): x is { o: ParamValueOption; n: number } => x.n !== null)
			.sort((a, b) => Math.abs(a.n - target) - Math.abs(b.n - target) || a.o.raw - b.o.raw)
			.map((x) => x.o);
		// Non-numeric labels (e.g. note names "C#3"): fall through to the substring match
		if (nearest.length) return nearest;
	}

	const lower = q.toLowerCase();
	return firstOfLabel.filter((o) => o.label.toLowerCase().includes(lower));
}
