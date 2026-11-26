import { describe, expect, it } from 'vitest';
import { getModule } from '@/renderer/nmg2mods';
import { formatParamDisplay } from '@/utils/moduleControls';

// Expected strings follow the official v1.62 editor (ParamText::* in G2Editor.c) — see paramText.ts.
// `deps` sets other params by index; `modes` the module's modes.
function text(type: number, param: number, value: number, deps: Record<number, number> = {}, modes: number[] = [0]): string {
	const def = getModule(type)!;
	const values = def.params!.map(() => 0);
	for (const [i, v] of Object.entries(deps)) values[Number(i)] = v;
	values[param] = value;
	return formatParamDisplay(def, param, values, modes);
}

describe('official dependent value texts', () => {
	it('Reverb Time scales with Room Type', () => {
		expect(text(12, 0, 64, {}, [0])).toBe('1.512s');
		expect(text(12, 0, 1, {}, [1])).toBe('47.2ms');
		expect(text(12, 0, 127, {}, [3])).toBe('12.00s');
	});

	it('Delay Time per range, Dly8 shows the tap spacing, Clk = sync ratio', () => {
		expect(text(172, 0, 1, {}, [0])).toBe('0.05m'); // DlySingleA 5 ms
		expect(text(176, 0, 26, {}, [0])).toBe('102m'); // DelayA 500 ms
		expect(text(182, 0, 127, {}, [2])).toBe('1.351s'); // DlyStereo 1.35 s
		expect(text(181, 0, 127, {}, [6])).toBe('338m'); // DlyEight 2.7 s / 8
		expect(text(176, 0, 3, { 5: 1 }, [0])).toBe('1/64T'); // DelayA TimeClk = Clk
	});

	it('LFO Rate per range', () => {
		expect(text(26, 0, 0, { 7: 0 })).toBe('699s');
		expect(text(26, 0, 0, { 7: 1 })).toBe('62.9s');
		expect(text(26, 0, 127, { 7: 2 })).toBe('392Hz');
		expect(text(26, 0, 64, { 7: 3 })).toBe('120');
		expect(text(190, 0, 64, { 2: 4 })).toBe('1/4D');
	});

	it('Logic Time, FreqShift, Glide, LevAmp per mode param', () => {
		expect(text(42, 0, 0, { 2: 1 })).toBe('1.04m');
		expect(text(98, 0, 32, { 2: 0 })).toBe('0.14Hz');
		expect(text(158, 0, 64, { 2: 0 })).toBe('511m');
		expect(text(158, 0, 64, { 2: 1 })).toBe('480m/oct');
		expect(text(81, 0, 64, { 1: 0 })).toBe('x1.00');
		expect(text(81, 0, 127, { 1: 1 })).toBe('12.0');
	});

	it('Mixer level: 0..100 in Lin/Exp, dB in dB mode', () => {
		expect(text(19, 0, 126, { 4: 0 })).toBe('98.4');
		expect(text(19, 0, 64, { 4: 2 })).toBe('-17.6');
		expect(text(19, 0, 0, { 4: 2 })).toBe('-∞');
	});

	it('Bip/Uni levels', () => {
		expect(text(43, 0, 65, { 1: 0 })).toBe('1'); // Constant Bip
		expect(text(43, 0, 33, { 1: 1 })).toBe('16.5'); // Constant Uni
		expect(text(145, 0, 127, { 34: 1 })).toBe('64'); // SeqVal Uni (BiUniPolCompact)
		expect(text(145, 0, 33, { 34: 1 })).toBe('16.'); // official compact odd step
		expect(text(52, 0, 32, { 10: 0 })).toBe('16.0'); // EnvMulti Uni output
		expect(text(52, 0, 32, { 10: 4 })).toBe('-32'); // EnvMulti Bip output
	});

	it('ClkGen Rate: "--" when off, Master when synced', () => {
		expect(text(68, 0, 64, { 1: 0 })).toBe('--');
		expect(text(68, 0, 64, { 1: 1 })).toBe('120BPM');
		expect(text(68, 0, 64, { 1: 1, 2: 1 })).toBe('Master');
	});

	it('single-dependency texts (PANL knob InfoFunc / text field)', () => {
		expect(text(20, 1, 127)).toBe('45.0s'); // EnvADSR Attack: EnvelopeTime table
		expect(text(20, 3, 64)).toBe('32.0'); // EnvADSR Sustain: UniPol
		expect(text(49, 0, 127)).toBe('21.1kHz'); // FltMulti Freq: FilterCutOff2
		expect(text(190, 6, 127)).toBe('357'); // LfoB Phase
		expect(text(121, 0, 60)).toBe('C4'); // SeqNote step: Semitone
		expect(text(57, 2, 16)).toBe('This'); // Automate Ch: PatchMIDIOutChannel
	});

	it('Osc Coarse follows FreqMode (OscFreqDep), Operator ratio/fixed (DXOscFreq)', () => {
		expect(text(7, 0, 64, { 1: 64, 4: 0 })).toBe('+0\xa0\xa0\xa0+0');
		expect(text(7, 0, 69, { 1: 64, 4: 1 })).toBe('440.00Hz');
		expect(text(7, 0, 127, { 1: 64, 4: 2 })).toBe('x38.055');
		expect(text(7, 0, 40, { 1: 64, 4: 3 })).toBe('1:25\xa0\xa0\xa0+0');
		expect(text(180, 3, 0, { 2: 0, 4: 50 })).toBe('x0.75');
		expect(text(180, 3, 3, { 2: 1, 4: 99 })).toBe('9772 Hz');
	});

	it('Resonator (PANL only, not in the binary) and LevScaler BP (ButtonIncDec InfoFunc)', () => {
		expect(text(56, 0, 69, { 1: 64, 4: 1 })).toBe('440.00Hz');
		expect(text(56, 0, 127, { 1: 64, 4: 2 })).toBe('x38.055');
		expect(text(115, 1, 60)).toBe('C4');
	});

	it('DrumSynth SlaveRatio: integer ratio only on exact octaves (DrumSlvMult)', () => {
		expect(text(58, 1, 0)).toBe('1:1');
		expect(text(58, 1, 48)).toBe('2:1');
		expect(text(58, 1, 76)).toBe('x3.00'); // 2^(19/12) is not within 1/128 semitone of 3
		expect(text(58, 1, 127)).toBe('x6.26');
	});

	it('Level_100 uses the official 0..100 steps', () => {
		expect(text(12, 1, 126)).toBe('98.4'); // Reverb Brightness
		expect(text(12, 1, 96)).toBe('75');
	});
});
