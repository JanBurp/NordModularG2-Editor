#!/usr/bin/env node
/*
 * Generates src/renderer/paramTypeIds.ts from the official v1.62 editor:
 * - PARAM_TYPE_IDS: the official param-type id for every module param. Used by the Patch Mutator
 *   (curves, Quick Lock categories, permanently locked params) and the Patch Adjuster (knob mapping).
 * - PARAM_TEXT: the official ParamText function that shows each param's value, and its arguments
 *   (e.g. Reverb Time = ReverbTime(Time, Room Type)). Used by paramText.ts.
 *
 * Usage: node scripts/generate-param-type-ids.js "<path>/Nord Modular G2 OS v1.62 Update.dmg" <panl dir>
 * (<panl dir> = the official module layout files, other-approaches/.../graphics and more/panl)
 *
 * Layout (i386 slice): `_k<Name>ModuleInfo` +0x00 module type, +0x04 ParamData ptr,
 * +0x18 param count (byte). ParamData record stride 0x1c: name[11] +0x00, max +0x0b,
 * default +0x0c, dependent text function id +0x11 (ParamText::GetDual/TripleDependencyTextFunction),
 * official param-type id +0x12, dependencies +0x13/+0x14 (0xff = none; < 0x80 = param index,
 * 0x80 + n = mode n). Record order = nmg2mods.ts params order.
 *
 * PANL layouts (matched to nmg2mods.ts by module Name = short): a TextField with Dependencies shows
 * `Text Func` applied to those params ("S<n>" = mode n); a TextField without them shows its knob's
 * `InfoFunc`. Text sources per param, first wins: PANL TextField, binary dependency bytes, knob InfoFunc.
 *
 * Fully regenerates the output file — never hand-edit paramTypeIds.ts.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const [dmg, panlDir] = process.argv.slice(2);
if (!dmg || !panlDir) {
	console.error('Usage: node scripts/generate-param-type-ids.js <path-to-v1.62-update.dmg> <panl dir>');
	process.exit(1);
}

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'g2-param-types-'));
const mnt = path.join(work, 'mnt');
const bin = path.join(work, 'editor-i386');
fs.mkdirSync(mnt);
execFileSync('hdiutil', ['attach', '-readonly', '-nobrowse', '-mountpoint', mnt, dmg], { stdio: 'ignore' });
try {
	execFileSync('lipo', ['-thin', 'i386', path.join(mnt, 'Nord Modular G2 Editor.app/Contents/MacOS/Nord Modular G2 Editor'), '-output', bin]);
} finally {
	execFileSync('hdiutil', ['detach', mnt], { stdio: 'ignore' });
}

// vm address → file offset, from the LC_SEGMENT load commands
const segs = [];
for (const block of execFileSync('otool', ['-l', bin], { encoding: 'utf8' }).split('Load command').slice(1)) {
	if (!/cmd LC_SEGMENT\n/.test(block)) continue;
	const num = (k) => Number(block.match(new RegExp(`\\n\\s*${k} (\\S+)`))[1]);
	segs.push({ vm: num('vmaddr'), size: num('vmsize'), off: num('fileoff') });
}
const fileOff = (addr) => {
	const s = segs.find((s) => addr >= s.vm && addr < s.vm + s.size);
	if (!s) throw new Error(`address 0x${addr.toString(16)} not in any segment`);
	return s.off + addr - s.vm;
};

const hex = (n) => `0x${n.toString(16).padStart(2, '0')}`;
const data = fs.readFileSync(bin);
const table = new Map();
for (const line of execFileSync('nm', [bin], { encoding: 'utf8', maxBuffer: 64 << 20 }).split('\n')) {
	const m = line.match(/^([0-9a-f]+) [sSdD] _k(\w+)ModuleInfo$/);
	if (!m) continue;
	const info = fileOff(parseInt(m[1], 16));
	const type = data.readUInt32LE(info);
	const count = data[info + 0x18];
	const params = data.readUInt32LE(info + 4);
	const ids = [];
	const deps = {};
	for (let p = 0; p < count; p++) {
		const rec = fileOff(params) + p * 0x1c;
		ids.push(data[rec + 0x12]);
		const d = [data[rec + 0x13], data[rec + 0x14]].filter((b) => b !== 0xff);
		if (d.length > 0) deps[p] = [data[rec + 0x11], p, ...d];
	}
	table.set(type, { name: m[2], ids, deps });
}
fs.rmSync(work, { recursive: true, force: true });

// PANL layouts → [text function id, ...argument refs] per param. Two PANL files reuse a module name
// for a module we don't have (739 LevCLevMult "LevMult" has a knob, ours has none; 831 FXDelay
// "Delay"); a few names differ. A module missing from the binary (Resonator) gets its texts from PANL only.
const SKIP = new Set(['739.txt', '831.txt']);
const ALIAS = { Compress: 'Compressor', Eq3band: 'Eq3Band', Resonator: 'Res' };
const typeByShort = {};
for (const m of fs.readFileSync(path.join(__dirname, '../src/renderer/nmg2mods.ts'), 'utf8').matchAll(/\{ id: (\d+), short: "([^"]+)"/g))
	typeByShort[m[2]] = Number(m[1]);
const ref = (t) => (/^[sS]/.test(t) ? 0x80 + Number(t.slice(1)) : Number(t));
for (const file of fs.readdirSync(panlDir).sort()) {
	if (SKIP.has(file)) continue;
	const text = fs.readFileSync(path.join(panlDir, file), 'latin1');
	const name = text.match(/\n\s*Name:"([^"]+)"/)?.[1];
	const type = typeByShort[ALIAS[name] ?? name];
	if (type === undefined) continue;
	if (!table.has(type)) table.set(type, { name: ALIAS[name] ?? name, ids: [], deps: {} });
	const entry = table.get(type);
	const fields = {};
	const infos = {};
	for (const block of text.split('<#').slice(1)) {
		const prop = (k) => block.match(new RegExp(`${k}:"?([^"\r\n]*)`))?.[1];
		if (block.startsWith('TextField')) {
			const args = prop('Dependencies').split(',').filter(Boolean).map(ref);
			// a field counts for its MasterRef only if it shows that param (FltPhase's field shows param 1)
			const master = args.includes(Number(prop('MasterRef'))) ? Number(prop('MasterRef')) : args.length === 1 ? args[0] : undefined;
			if (master !== undefined && args.length <= 3) fields[master] ??= [Number(prop('Text Func')), ...args];
		} else if (block.startsWith('Knob') || block.startsWith('ButtonIncDec'))
			infos[Number(prop('CodeRef'))] ??= [Number(prop('InfoFunc')), Number(prop('CodeRef'))];
	}
	entry.text = { ...infos, ...entry.deps, ...fields };
}

const lines = [...table.entries()]
	.sort((a, b) => a[0] - b[0])
	.filter(([, v]) => v.ids.length > 0)
	.map(([type, v]) => `\t${type}: [${v.ids.map(hex).join(', ')}], // ${v.name}`);
const textLines = [...table.entries()]
	.sort((a, b) => a[0] - b[0])
	.map(([type, v]) => [type, v, Object.entries({ ...v.deps, ...v.text })])
	.filter(([, , t]) => t.length > 0)
	.map(([type, v, t]) => `\t${type}: { ${t.map(([p, a]) => `${p}: [${a.map(hex).join(', ')}]`).join(', ')} }, // ${v.name}`);

const out = `// GENERATED by scripts/generate-param-type-ids.js from the official Mac editor v1.62 — do not edit.
// Official param-type id per module param (index = nmg2mods.ts param index), keyed by module type.
export const PARAM_TYPE_IDS: Record<number, number[]> = {
${lines.join('\n')}
};

// Official value text per module param: [ParamText function id, ...argument refs], keyed by module
// type then param index. 1/2/3 arguments = single/dual/triple dependency function; ref < 0x80 =
// param index, 0x80 + n = mode n.
export const PARAM_TEXT: Record<number, Record<number, number[]>> = {
${textLines.join('\n')}
};
`;
fs.writeFileSync(path.join(__dirname, '../src/renderer/paramTypeIds.ts'), out);
console.log(`Wrote ${lines.length} modules`);
