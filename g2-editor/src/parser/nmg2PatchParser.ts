/**
 * prf2 file is very similar but contains extra section type 0x11 at beginning which contains slot names and slot data
 */

import type {
	Area,
	Cable,
	Patch,
	PatchDescription,
	PatchParamVariation,
	MidiCCAssignment,
	ParamPageAssignment,
	GlobalParamPageAssignment,
} from '../types/patch';
import type { ModuleInstance, ParamLabel } from '../types/module';
import { NUM_VARIATIONS } from '../types/patch';
import { defaultPatchParams } from '../store/slotHelpers';

import { SectionType, PATCH_MORPH_MODULE_ID } from './constants';
import { getDefaultParamValues, getModule } from '../renderer/nmg2mods';
import { SLOT_LABELS } from '../constants';
import { SEQNOTE_MODULE_TYPE, type PianoRollView } from '../renderer/pianoRoll';
import { convertSlotToCurrent, FILE_VERSION_CURRENT, FILE_VERSION_OLDEST } from './fileVersion';

export type {
	ModuleInstance,
	ParamLabel,
	Area,
	Cable,
	Patch,
	PatchDescription,
	PatchParamVariation,
	MidiCCAssignment,
	ParamPageAssignment,
	GlobalParamPageAssignment,
};

// Strips a .pch2/.prf2's file header ([name][0x00][version][file type]) and returns the section
// bytes — including the trailing 2-byte CRC — as a hex string, the `rawHex` form the serializer
// takes as its template.
export function stripFileHeader(bytes: number[] | Uint8Array): string {
	let ofs = 0;
	while (ofs < bytes.length && bytes[ofs] !== 0) ofs++;
	return Array.from((bytes as any).slice(ofs + 3))
		.map((b: unknown) => (b as number).toString(16).padStart(2, '0'))
		.join('');
}

// Reads bits MSB-first from a byte array, advancing an internal offset — mirrors BitWriter's
// bit-accumulation logic (nmg2PatchSerializer.ts) in reverse. Shared by G2Parser.getBits (which
// resets/reuses one instance across an entire file's worth of sections) and parseGlobalKnobsChunk
// (which reads a single standalone chunk).
class BitReader {
	private data: Uint8Array = new Uint8Array(0);
	bitofs = 0;

	reset(data: Uint8Array): void {
		this.data = data;
		this.bitofs = 0;
	}

	read(numbits: number, label: string): number {
		if (this.bitofs + numbits > this.data.length * 8)
			throw new RangeError(`${label}: read past end of section (bit ${this.bitofs}, requesting ${numbits}, section is ${this.data.length * 8} bits)`);
		let rv = (this.data[this.bitofs >> 3] >> (7 - (this.bitofs & 7))) & 1;
		this.bitofs++;
		while (numbits > 1) {
			rv = (rv << 1) | ((this.data[this.bitofs >> 3] >> (7 - (this.bitofs & 7))) & 1);
			this.bitofs++;
			numbits--;
		}
		return rv;
	}
}

export interface CurrentVoice {
	note: number;
	attack: number; // note-on velocity; 0 = voice never played (idle default 64/0/0)
	release: number; // note-off velocity
}

// C_CURRENT_NOTE_2 ($69) section data: the G2's last key event, then one {note, attack, release}
// entry per voice (7 bits each, count stored as count-1). A key press overwrites a voice's note and
// attack and sets `last` to it. A key release sets only last.note (attack kept, release velocity in
// the voice's release field); there is no held flag. Hardware-captured 2026-11-25.
export function parseCurrentVoices(data: Uint8Array): { last: CurrentVoice; voices: CurrentVoice[] } {
	const r = new BitReader();
	r.reset(data);
	const entry = (): CurrentVoice => ({ note: r.read(7, 'currentNote'), attack: r.read(7, 'currentNote'), release: r.read(7, 'currentNote') });
	const last = entry();
	const count = r.read(5, 'currentNote') + 1;
	return { last, voices: Array.from({ length: count }, entry) };
}

// The distinct notes of the voices that were ever played.
export function playedNotes(voices: CurrentVoice[]): number[] {
	return [...new Set(voices.filter((v) => v.attack > 0).map((v) => v.note))];
}

// Reads one knob-slot record: a presence bit, then (when present) location/moduleIndex/isLed/
// paramIndex, plus — for the Global Knobs variant — a trailing 2-bit slot field (0-3 = A-D).
// Shared by G2Parser.parseKnobs and parseGlobalKnobsChunk, which differ only in that trailing
// field. Returns null when the slot's presence bit is unset.
// Patch settings (0x4d area 2) entries 2-7 by parameter position; entry 1 (Morph) holds the 8 dials
// then the 8 modes.
const PATCH_SETTINGS_FIELDS: Record<number, readonly (keyof Omit<PatchParamVariation, 'morphDials' | 'morphModes' | 'morphAssignments'>)[]> = {
	2: ['patchVol', 'activeMuted'],
	3: ['glide', 'glideTime'],
	4: ['bend', 'semi'],
	5: ['vibrato', 'cents', 'rate'],
	6: ['arpeggiator', 'arpTime', 'arpType', 'octaves'],
	7: ['octaveShift', 'sustain'],
};

// A G2 name field: up to 16 Latin-1 characters, NUL-terminated only when shorter than 16 (same
// rule as the CLI's parse_name). Returns the name and the offset just past the field.
function readName(data: Uint8Array, ofs: number): [string, number] {
	let str = '';
	for (let i = 0; i < 16 && ofs < data.length; i++) {
		const c = data[ofs++];
		if (c === 0) break;
		str += String.fromCharCode(c);
	}
	return [str, ofs];
}

function readKnobSlotRecord(
	reader: BitReader,
	hasSlotField: boolean,
	label: string,
): { location: 0 | 1 | 2; moduleIndex: number; isLed: number; paramIndex: number; slotBits: number } | null {
	const assigned = reader.read(1, label);
	if (!assigned) return null;
	const location = reader.read(2, label) as 0 | 1 | 2;
	const moduleIndex = reader.read(8, label);
	const isLed = reader.read(2, label);
	const paramIndex = reader.read(7, label);
	const slotBits = hasSlotField ? reader.read(2, label) : 0;
	return { location, moduleIndex, isLed, paramIndex, slotBits };
}

// Parses a raw C_KNOBS_GLOBAL ($5f) chunk payload — same 16-bit-count + per-slot-entry layout as
// parseKnobs (see G2Parser.parseKnobs below), plus a trailing 2-bit slot field (0-3 = A-D) per
// entry, since a Global Page slot can target a module in any of the 4 patches (see
// GlobalParamPageAssignment in types/patch.ts). Exported standalone (not a G2Parser method)
// because it's also used to decode the live get-global-knobs CLI response, which hands back just
// this chunk's bytes, not a whole pch2/prf2 file to wrap in a G2Parser instance.
export function parseGlobalKnobsChunk(data: Uint8Array): GlobalParamPageAssignment[] {
	const reader = new BitReader();
	reader.reset(data);
	const count = reader.read(16, 'parseGlobalKnobsChunk');
	const list: GlobalParamPageAssignment[] = [];
	for (let slotIndex = 0; slotIndex < count; slotIndex++) {
		const rec = readKnobSlotRecord(reader, true, 'parseGlobalKnobsChunk');
		if (!rec) continue;
		list.push({
			slotIndex,
			slot: SLOT_LABELS[rec.slotBits],
			location: rec.location,
			moduleIndex: rec.moduleIndex,
			isLed: rec.isLed,
			paramIndex: rec.paramIndex,
		});
	}
	return list;
}

class G2Area implements Area {
	name: string;
	modules: ModuleInstance[] = [];
	cableList: Cable[] = [];
	paramaterDataOfs = 0;
	nummod?: number;
	numcab?: number;
	[key: string]: unknown;

	constructor(name: string) {
		this.name = name;
	}
}

class G2Parser {
	private areas: G2Area[] = [new G2Area('fx'), new G2Area('voice')];
	private slots: string[] = [];
	private slotMeta: Array<{
		active: boolean;
		key: boolean;
		hold: boolean;
		bank: number;
		patch: number;
		rangeLow: number;
		rangeHigh: number;
		midiChannel: number;
	}> = [];
	private perfSettings = { focus: 0, knobSourceGlobal: false, rangeEnable: false, bpm: 0, clockRunning: false, category: 0, clockKbdTrig: false };
	private aof = 0;
	private textpad: string[] = [];
	private reader = new BitReader();
	private patchParamsData: PatchParamVariation[][] = [];
	private morphParamLabelsData: ParamLabel[][] = [];
	private morphKeyboardAssignData: number[][] = [];
	private pd: (PatchDescription | null)[] = [];
	private currentNotes: number[][] = [];
	// CONTROLLERS ($60) and C_KNOBS ($62) are both per-patch, so both are stored per-slot-index
	// here (mirroring patchParamsData) — a .prf2's 4 slots would otherwise collide. controllersData
	// used to be a single shared list: the last slot parsed won, and every slot was then
	// re-serialized with that one's MIDI-CC assignments, corrupting three of four slots on
	// Performance → Download.
	private controllersData: MidiCCAssignment[][] = [];
	private knobsData: ParamPageAssignment[][] = [];
	// Performance-scoped (not per-slot, unlike knobsData) — see GlobalParamPageAssignment.
	private globalKnobsData: GlobalParamPageAssignment[] = [];
	// Per area: the file's param values (module index → [variation] → values) and the modules
	// skipped for an unknown type. Kept apart from `lv` until an old file version is converted.
	private values: Map<number, number[][]>[] = [];
	private unknown: { index: number; type: number }[][] = [];
	readonly data: ArrayBuffer;
	ofs = 0;

	constructor(data: ArrayBuffer) {
		this.data = data;

		const g2section: Record<number, [string, (data: Uint8Array) => string | undefined | void]> = {
			[SectionType.PATCH_DESC]: ['Patch Description', (d) => this.parsePatchDesc(d)],
			[SectionType.CURRENT_NOTE]: [
				'Current Notes',
				(d) => {
					this.currentNotes[this.aof >> 1] = playedNotes(parseCurrentVoices(d).voices);
				},
			],
			[SectionType.MODULE_NAMES]: ['Module Names', (d) => this.parseModuleNames(d)],
			[SectionType.MODULE_LIST]: ['Module List', (d) => this.parseModuleList(d)],
			[SectionType.SEPARATOR]: ['Text Pad', (d) => this.parseTextPad(d)],
			[SectionType.PERF_DATA]: ['Perf data', (d) => this.parsePrfData(d)],
			[SectionType.CABLE_LIST]: ['Cable List', (d) => this.parseCableList(d)],
			[SectionType.PARAMETERS]: ['Parameters', (d) => this.parseModuleParameters(d)],
			[SectionType.PARAM_NAMES]: ['Param Names', (d) => this.parseParamNames(d)],
			[SectionType.CONTROLLERS]: ['Controllers', (d) => this.parseControllers(d)],
			[SectionType.KNOBS]: ['Knobs', (d) => this.parseKnobs(d)],
			[SectionType.MORPH_PARAMS]: ['Morph Parameters', (d) => this.parseMorphParameters(d)],
			[SectionType.KNOBS_GLOBAL]: [
				'Global Knobs',
				(d) => {
					this.globalKnobsData = parseGlobalKnobsChunk(d);
				},
			],
		};

		const hdr = new Uint8Array(data, 0, Math.min(320, data.byteLength));
		const str = new TextDecoder('latin1').decode(hdr);
		let ofs = str.indexOf('\0');
		const textHdrLen = ofs + 3;
		const filedata = new DataView(data, ofs + 3, data.byteLength - ofs - 5);
		this.ofs = ofs;
		const maxofs = filedata.byteLength;
		ofs = 0;
		while (ofs < maxofs) {
			const type = filedata.getInt8(ofs);
			const siz = filedata.getInt16(ofs + 1);
			if (type in g2section) {
				g2section[type][1]?.(new Uint8Array(data, textHdrLen + ofs + 3, siz));
			}
			ofs += siz + 3;
			if (type == SectionType.SEPARATOR) {
				if (ofs < maxofs) {
					this.areas.push(new G2Area('fx'));
					this.areas.push(new G2Area('voice'));
					this.aof += 2;
				}
			}
		}
		// An older file format is converted like the official editor does (see fileVersion.ts).
		// Hardware data is wrapped as version 23, so it is never converted.
		this.version = new Uint8Array(data)[textHdrLen - 2] ?? 0;
		for (let slot = 0; slot < this.areas.length / 2; slot++) {
			const areas = [slot * 2, slot * 2 + 1].map((i) => ({
				modules: this.areas[i].modules,
				cableList: this.areas[i].cableList,
				values: (this.values[i] ??= new Map()),
				unknown: this.unknown[i] ?? [],
			}));
			const ok = convertSlotToCurrent(
				{
					areas,
					patchParams: this.patchParamsData[slot] ?? [],
					knobs: (this.knobsData[slot] ??= []),
					controllers: (this.controllersData[slot] ??= []),
					globalKnobs: this.globalKnobsData,
					slot: this.slots.length ? SLOT_LABELS[slot] : undefined,
				},
				this.version,
			);
			if (!ok) console.error(`File format ${this.version} is older than ${FILE_VERSION_OLDEST} and is read without conversion`);
		}
		// A file can hold fewer variations than 9 (format 13/14 files have 8). The official reader starts
		// from default values, so a missing variation gets the module's defaults and the default patch settings.
		for (const params of this.patchParamsData) if (params) for (let v = 0; v < NUM_VARIATIONS; v++) params[v] ??= defaultPatchParams();
		this.areas.forEach((area, i) => {
			for (const m of area.modules) {
				const vars = this.values[i]?.get(m.index);
				if (vars && m.pcnt) for (let v = 0; v < NUM_VARIATIONS; v++) vars[v] ??= getDefaultParamValues(m.type);
			}
			for (const m of area.modules)
				this.values[i]?.get(m.index)?.forEach((vals, v) => {
					for (let p = 0; p < Math.min(vals.length, m.pcnt); p++) m.lv[v * m.pcnt + p] = vals[p];
				});
		});
	}

	// The file format version (the byte after the text header's NUL).
	version = 0;

	getAllModules(areaIdx: number): ModuleInstance[] {
		return this.areas[areaIdx].modules;
	}

	getAllCables(areaIdx: number): Cable[] {
		return this.areas[areaIdx].cableList;
	}

	getTextPad(slot: number): string | null {
		return this.textpad[slot] ?? null;
	}

	getArea(areaIndex: number): G2Area {
		return this.areas[areaIndex];
	}

	getUrl(): string {
		const blob = new Blob([this.data], { type: 'application/octet-binary' });
		return URL.createObjectURL(blob);
	}

	isPrf2(): string[] {
		return this.slots;
	}

	getCurrentNotes(slot: number): number[] | null {
		return this.currentNotes[slot] ?? null;
	}

	getpd(slot: number): PatchDescription | null {
		return this.pd[slot] ?? null;
	}

	getPatchParams(slot: number): PatchParamVariation[] | null {
		return this.patchParamsData[slot] ?? null;
	}

	getMorphParamLabels(slot: number): ParamLabel[] | null {
		return this.morphParamLabelsData[slot] ?? null;
	}

	getMorphKeyboardAssign(slot = 0): number[] | null {
		return this.morphKeyboardAssignData[slot] ?? null;
	}

	getModuleArray(areaIdx: number, basename: string): ModuleInstance[] {
		const array: ModuleInstance[] = [];
		let i = 0;
		let m: ModuleInstance | null;
		while ((m = this.getModuleByName(areaIdx, basename + i))) {
			i += 1;
			array.push(m);
		}
		return array;
	}

	private getBits(numbits: number, initialData?: Uint8Array): number {
		if (initialData) this.reader.reset(initialData);
		return this.reader.read(numbits, 'getBits');
	}

	private findModule(areaIdx: number, index: number): ModuleInstance | null {
		for (let i = 0; i < this.areas[areaIdx].modules.length; i++) {
			if (this.areas[areaIdx].modules[i].index == index) return this.areas[areaIdx].modules[i];
		}
		return null;
	}

	private setModuleName(areaIdx: number, index: number, name: string): void {
		const m = this.findModule(this.aof + areaIdx, index);
		if (m) m.uname = name;
	}

	private parseModuleNames(data: Uint8Array): string {
		const areaIdx = this.getBits(2, data);
		this.getBits(6);
		const nummod = this.getBits(8);
		let ofs = 2;
		for (let i = 0; i < nummod; i++) {
			const index = data[ofs];
			const [str, next] = readName(data, ofs + 1);
			ofs = next;
			this.setModuleName(areaIdx, index, str);
		}
		return 'Area=' + areaIdx + ':Count=' + nummod;
	}

	private parseParamNames(data: Uint8Array): string {
		const areaIdx = this.getBits(2, data);
		const nummod = this.getBits(8);
		// area 2 = morph-group labels, added alongside areas 0/1 (fx/voice) below.
		if (areaIdx > 2) return 'Area=' + areaIdx;
		for (let i = 0; i < nummod; i++) {
			const modIdx = this.getBits(8);
			const moduleLen = this.getBits(8);
			const entries: ParamLabel[] = [];
			const moduleEndBit = this.reader.bitofs + moduleLen * 8;
			let bytesRemaining = moduleLen;
			while (bytesRemaining >= 2) {
				const isString = this.getBits(8);
				const paramLen = this.getBits(8);
				// A too-short set-module-labels leaves a garbage tail in the device's fixed-size block; stop there.
				if (paramLen + 2 > bytesRemaining) break;
				const paramIndex = paramLen > 0 ? this.getBits(8) : 0;
				bytesRemaining -= paramLen > 0 ? 3 : 2;
				const entry: ParamLabel = {
					paramIndex,
					isString: isString === 1,
					paramLen,
					labels: [],
				};
				if (paramLen - 1 > 0) {
					const labelCount = Math.min(
						Math.floor((paramLen - 1) / 7),
						Math.floor(bytesRemaining / 7), // clamp: guards against corrupt paramLen
					);
					for (let j = 0; j < labelCount; j++) {
						let str = '';
						for (let k = 0; k < 7; k++) {
							const c = this.getBits(8);
							if (c) str += String.fromCharCode(c);
						}
						entry.labels.push(str);
						bytesRemaining -= 7;
					}
				}
				entries.push(entry);
			}
			this.reader.bitofs = moduleEndBit;
			if (entries.length > 0) {
				if (areaIdx === 2) {
					if (modIdx === PATCH_MORPH_MODULE_ID) this.morphParamLabelsData[this.aof >> 1] = entries;
				} else {
					const m = this.findModule(this.aof + areaIdx, modIdx);
					if (m) {
						// SeqNote's Magnifier/Octave-offset widgets (CPnlNoteSeqZoom/CPnlNoteSeqOffset in the
						// original editor) persist through this same generic container, as two positional,
						// unlabeled byte entries (isString=false, paramLen=1) — zoom first, then octave
						// offset. Peel those off into pianoRollView; any real label entries (e.g. a renamed
						// jack) are left in paramLabels as before.
						const viewEntries = m.type === SEQNOTE_MODULE_TYPE ? entries.filter((e) => !e.isString && e.paramLen === 1) : [];
						if (viewEntries.length >= 2) {
							const [zoomEntry, offsetEntry] = viewEntries;
							m.pianoRollView = { zoom: zoomEntry.paramIndex as PianoRollView['zoom'], octaveOffset: offsetEntry.paramIndex };
							const remaining = entries.filter((e) => e !== zoomEntry && e !== offsetEntry);
							if (remaining.length > 0) m.paramLabels = remaining;
						} else {
							m.paramLabels = entries;
						}
					}
				}
			}
		}
		return 'Area=' + areaIdx + ':Count=' + nummod;
	}

	private parseModuleList(data: Uint8Array): string {
		const areaIdx = this.getBits(2, data);
		const nummod = this.getBits(8);
		for (let i = 0; i < nummod; i++) {
			const modtype = this.getBits(8);
			const modDef = getModule(modtype);
			// An unknown type is still read field by field, so the modules after it stay aligned.
			const mod = (modDef ? Object.create(modDef) : {}) as ModuleInstance;
			mod.pcnt = modDef?.params?.length || 0;
			mod.lv = Array(mod.pcnt * 9);
			mod.index = this.getBits(8);
			mod.type = modtype;
			mod.horiz = this.getBits(7);
			mod.vert = this.getBits(7);
			mod.colour = this.getBits(8);
			mod.uprate = this.getBits(1);
			mod.mutaLock = this.getBits(1);
			this.getBits(6);
			const nmodes = this.getBits(4);
			mod.modes = [];
			for (let j = 0; j < nmodes; j++) mod.modes.push(this.getBits(6));
			if (!modDef) {
				console.error(`Module type ${modtype} not found in module definitions`);
				(this.unknown[this.aof + areaIdx] ??= []).push({ index: mod.index, type: modtype });
				continue;
			}
			this.areas[this.aof + areaIdx].modules.push(mod);
		}
		return 'Area=' + areaIdx + ':Count=' + nummod;
	}

	private parseTextPad(data: Uint8Array): void {
		let str = '';
		for (let i = 0; i < data.length; i++) str += String.fromCharCode(data[i]);
		this.textpad[this.aof >> 1] = str;
	}

	private parseModuleParameters(data: Uint8Array): string {
		const areaIdx = this.getBits(2, data);
		const nummod = this.getBits(8);
		const numvar = this.getBits(8);
		if (areaIdx === 2) {
			const varCount = numvar;
			const slotIdx = this.aof >> 1;
			const params: PatchParamVariation[] = [];
			const vp = (v: number): PatchParamVariation => {
				if (!params[v])
					params[v] = {
						patchVol: 0,
						activeMuted: 0,
						glide: 0,
						glideTime: 0,
						bend: 0,
						semi: 0,
						vibrato: 0,
						cents: 0,
						rate: 0,
						arpeggiator: 0,
						arpTime: 0,
						arpType: 0,
						octaveShift: 0,
						sustain: 0,
						octaves: 0,
						morphDials: [0, 0, 0, 0, 0, 0, 0, 0],
						morphModes: [0, 0, 0, 0, 0, 0, 0, 0],
						morphAssignments: [],
					};
				return params[v];
			};
			// The official reader (R_ModuleParamData) has one layout for every area: entries of
			// [index:8][paramCount:7] then per variation [variation:8][paramCount × 7]. For patch
			// settings an entry index names the group (1 = Morph … 7 = octave shift/sustain). Reading
			// the counts from the file keeps an unexpected entry or count from misaligning the rest.
			for (let i = 0; i < nummod; i++) {
				const id = this.getBits(8);
				const paramCount = this.getBits(7);
				for (let v = 0; v < varCount; v++) {
					const target = vp(this.getBits(8));
					for (let p = 0; p < paramCount; p++) {
						const value = this.getBits(7);
						if (id === 1) {
							if (p < 8) target.morphDials[p] = value;
							else if (p < 16) target.morphModes[p - 8] = value;
						} else {
							const key = PATCH_SETTINGS_FIELDS[id]?.[p];
							if (key) target[key] = value;
						}
					}
				}
			}
			this.patchParamsData[slotIdx] = params;
			return 'Patch settings: varCount=' + varCount;
		}
		if (areaIdx > 2) return 'Area=' + areaIdx;
		this.areas[this.aof + areaIdx].paramaterDataOfs = data.byteOffset;
		this.areas[this.aof + areaIdx].nummod = nummod;
		const values = (this.values[this.aof + areaIdx] ??= new Map());
		for (let i = 0; i < nummod; i++) {
			const index = this.getBits(8);
			const paramcnt = this.getBits(7);
			const vars: number[][] = [];
			for (let v = 0; v < numvar; v++) {
				const vals = (vars[this.getBits(8)] = [] as number[]);
				for (let p = 0; p < paramcnt; p++) vals.push(this.getBits(7));
			}
			// Copied into `lv` after the whole file is read; a module that's absent (unknown type)
			// is still read through, so the next one stays aligned.
			values.set(index, vars);
		}
		return 'Area=' + areaIdx + ':ModuleCount=' + nummod + ':VariationCount=' + numvar;
	}

	// Per-parameter Morph Group assignment ($65, "C_MORPH_PARAM" in the reference Delphi editor).
	// A separate top-level chunk from the PARAMETERS/$4d section above (which only holds the morph
	// dial/mode values, patch volume, glide, etc.) — reverse-engineered from BVE.NMG2File.pas
	// (TMorphParameters.Read/Write). Presence of a record is the assignment; a record's Range is
	// never 0 (Delphi deletes the record when Range hits 0).
	private parseMorphParameters(data: Uint8Array): string {
		const slotIdx = this.aof >> 1;
		const params = this.patchParamsData[slotIdx];
		if (!params) return 'Morph Parameters: no matching PARAMETERS section';
		const variationCount = this.getBits(8, data);
		const morphCount = this.getBits(4); // NMORPHS, always 8
		// One 2-bit keyboard-morph-assign value per morph group — morphCount of them, so 16 bits
		// in practice. The reference writer (G2Editor.c CMorphMapData_11::WriteStream) emits
		// exactly this; an earlier reading of a flat 20 stole 4 bits from the first variation's
		// index and paid them back with a filler between variations, leaving the chunk 4 bits
		// too long (which the G2 rejects — see the serializer).
		const keyboardAssign: number[] = [];
		for (let i = 0; i < morphCount; i++) keyboardAssign.push(this.getBits(2));
		this.morphKeyboardAssignData[slotIdx] = keyboardAssign;
		let total = 0;
		for (let i = 0; i < variationCount; i++) {
			const variationIndex = this.getBits(8);
			for (let j = 0; j < morphCount; j++) this.getBits(7); // per-morph reserved, always 0
			const morphParamCount = this.getBits(8);
			const target = params[variationIndex];
			for (let j = 0; j < morphParamCount; j++) {
				const location = this.getBits(2) as 0 | 1;
				const moduleIndex = this.getBits(8);
				const paramIndex = this.getBits(7);
				const groupIndex = this.getBits(4);
				const raw = this.getBits(8);
				const range = raw > 127 ? raw - 256 : raw;
				target?.morphAssignments.push({ groupIndex, location, moduleIndex, paramIndex, range });
			}
			total += morphParamCount;
		}
		return 'Morph Parameters: count=' + total;
	}

	private parseCableList(data: Uint8Array): string {
		const areaIdx = this.getBits(2, data);
		this.getBits(6);
		const numcab = this.getBits(16);
		if (areaIdx > 1) return 'Patch settings, whatever';
		this.areas[this.aof + areaIdx].numcab = numcab;
		const cableList: Cable[] = [];
		for (let i = 0; i < numcab; i++) {
			const cable: Cable = {
				colour: this.getBits(3),
				smod: this.getBits(8),
				scon: this.getBits(6),
				dir: this.getBits(1),
				dmod: this.getBits(8),
				dcon: this.getBits(6),
			};
			cableList.push(cable);
		}
		this.areas[this.aof + areaIdx].cableList = cableList;
		return 'Area=' + areaIdx + ':CableCount=' + numcab;
	}

	private parsePrfData(data: Uint8Array): void {
		// 0x11 section: 8-byte header, then 4 × (name, see readName, then 10 bytes extra data)
		// 10 bytes: active, key, hold, bank, patch, rangeLow, rangeHigh, midiChannel, 2×padding
		// Header (official CPerformanceHeader_11): [category, focus<<2 | knobSource, rangeEnable, bpm, clockKbdTrig, clockRun, 0, 0]
		this.perfSettings = {
			focus: (data[1] >> 2) & 0x3,
			knobSourceGlobal: (data[1] & 0x3) !== 0,
			rangeEnable: data[2] !== 0,
			bpm: data[3],
			clockRunning: (data[5] & 1) !== 0,
			category: data[0],
			clockKbdTrig: data[4] !== 0,
		};
		let ofs = 8;
		const slotNames: string[] = [];
		this.slotMeta.length = 0;
		for (let i = 0; i < 4; i++) {
			const [str, next] = readName(data, ofs);
			ofs = next;
			if (ofs + 10 <= data.length) {
				this.slotMeta.push({
					active: data[ofs] !== 0,
					key: data[ofs + 1] !== 0,
					hold: data[ofs + 2] !== 0,
					bank: data[ofs + 3],
					patch: data[ofs + 4],
					rangeLow: data[ofs + 5],
					rangeHigh: data[ofs + 6],
					midiChannel: data[ofs + 7],
				});
			}
			ofs += 10;
			slotNames.push(str);
		}
		this.slots.length = 0;
		this.slots.push(...slotNames);
	}

	getSlotMeta() {
		return this.slotMeta;
	}

	getPerfSettings() {
		return this.perfSettings;
	}

	getControllers(slot = 0): MidiCCAssignment[] {
		return this.controllersData[slot] ?? [];
	}

	private parseControllers(data: Uint8Array): void {
		const count = this.getBits(7, data);
		const list: MidiCCAssignment[] = [];
		for (let i = 0; i < count; i++) {
			const cc = this.getBits(7);
			const location = this.getBits(2) as 0 | 1 | 2;
			const moduleIndex = this.getBits(8);
			const paramIndex = this.getBits(7);
			list.push({ cc, location, moduleIndex, paramIndex });
		}
		this.controllersData[this.aof >> 1] = list;
	}

	getKnobs(slot: number): ParamPageAssignment[] | null {
		return this.knobsData[slot] ?? null;
	}

	// Parameter Pages knob assignments ($62, "C_KNOBS" in the reference Delphi editor). Fixed-size
	// array of 120 slots (3 Banks x 5 Pages x 8 Knobs, see renderer/paramPages.ts) — the 16-bit count
	// is always 120, and slot position (not a stored field) is the slot's address. Each slot is a
	// single presence bit, followed by 20 bits of assignment data when present. Reverse-engineered
	// from BVE.NMG2File.pas's TKnob.Read/TKnobList.Read, cross-validated against decompiled
	// G2Editor.c's NSFile_V11::CKnobMapData_11::WriteStream. Per-patch, like CONTROLLERS ($60), not
	// per-variation like MORPH_PARAMS ($65).
	private parseKnobs(data: Uint8Array): void {
		const count = this.getBits(16, data);
		const list: ParamPageAssignment[] = [];
		for (let slotIndex = 0; slotIndex < count; slotIndex++) {
			const rec = readKnobSlotRecord(this.reader, false, 'getBits');
			if (!rec) continue;
			list.push({ slotIndex, location: rec.location, moduleIndex: rec.moduleIndex, isLed: rec.isLed, paramIndex: rec.paramIndex });
		}
		this.knobsData[this.aof >> 1] = list;
	}

	getGlobalKnobs(): GlobalParamPageAssignment[] {
		return this.globalKnobsData;
	}

	private parsePatchDesc(data: Uint8Array): void {
		const description_attrs: Record<string, number> = {
			voices: 5,
			height: 14,
			octaveShift: 3,
			red: 1,
			blue: 1,
			yellow: 1,
			orange: 1,
			green: 1,
			purple: 1,
			white: 1,
			monopoly: 2,
			variation: 8,
			category: 8,
		};
		this.getBits(7 * 8 + 5, data);
		for (const a in description_attrs) description_attrs[a] = this.getBits(description_attrs[a]);
		this.pd[this.aof >> 1] = description_attrs as unknown as PatchDescription;
	}

	private getModuleByName(areaIdx: number, name: string): ModuleInstance | null {
		for (let i = 0; i < this.areas[areaIdx].modules.length; i++) if (this.areas[areaIdx].modules[i].uname == name) return this.areas[areaIdx].modules[i];
		return null;
	}
}

export class PatchParser {
	private patcher: G2Parser;

	constructor(buffer: ArrayBuffer) {
		this.patcher = new G2Parser(buffer);
	}

	// Builds the Patch object for one slot (0 for a plain .pch2; 0-3 for a .prf2's four slots).
	// Shared by parse() and parsePrf2(), which differ only in which slot(s) they build and how
	// many slots' worth of areas exist — a slot's areas always sit at [slot*2, slot*2+1].
	private buildPatchForSlot(slot: number, controllers: MidiCCAssignment[]): Patch {
		const paramPages = this.patcher.getKnobs(slot);
		return {
			areas: [this.patcher.getArea(slot * 2), this.patcher.getArea(slot * 2 + 1)],
			description: this.patcher.getpd(slot) ?? undefined,
			currentNotes: this.patcher.getCurrentNotes(slot) ?? undefined,
			patchParams: this.patcher.getPatchParams(slot) ?? undefined,
			controllers: controllers.length > 0 ? controllers : undefined,
			paramPages: paramPages && paramPages.length > 0 ? paramPages : undefined,
			text: this.patcher.getTextPad(slot) ?? undefined,
			morphParamLabels: this.patcher.getMorphParamLabels(slot) ?? undefined,
			morphKeyboardAssign: this.patcher.getMorphKeyboardAssign(slot) ?? undefined,
		};
	}

	// The file's format version when it is older than the current one (the parser has converted
	// it), else null.
	get oldFileVersion(): number | null {
		return this.patcher.version < FILE_VERSION_CURRENT ? this.patcher.version : null;
	}

	parse(): Patch {
		const controllers = this.patcher.getControllers();
		return this.buildPatchForSlot(0, controllers);
	}

	parsePrf2(): {
		slotNames: string[];
		patches: Patch[];
		slotMeta: ReturnType<G2Parser['getSlotMeta']>;
		settings: ReturnType<G2Parser['getPerfSettings']>;
		globalParamPages: GlobalParamPageAssignment[];
	} | null {
		const slotNames = this.patcher.isPrf2();
		if (slotNames.length === 0) return null;
		return {
			slotNames,
			patches: [0, 1, 2, 3].map((slot) => this.buildPatchForSlot(slot, this.patcher.getControllers(slot))),
			slotMeta: this.patcher.getSlotMeta(),
			settings: this.patcher.getPerfSettings(),
			globalParamPages: this.patcher.getGlobalKnobs(),
		};
	}
}
