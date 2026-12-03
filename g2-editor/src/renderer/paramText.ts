// Module param value texts, ported from the official v1.62 editor (ParamText::* in the decompiled
// G2Editor.c; lookup tables read from the Mac binary). Which param uses which function, with which
// arguments: PARAM_TEXT (generated from the official binary and PANL layouts).
import { PARAM_TEXT } from './paramTypeIds';

// C "%.*f": like toFixed, but exact ties round to even (printf gives "8.12" for 8.125).
function fix(x: number, digits: number): string {
	const exact = x.toFixed(100); // the double's exact decimal expansion
	const tie = new RegExp(`\\.\\d{${digits}}50*$`).test(exact);
	const last = Number(exact[exact.indexOf('.') + digits - (digits ? 0 : 1)]);
	return tie && last % 2 === 0 ? exact.slice(0, exact.indexOf('.') + (digits ? digits + 1 : 0)) : x.toFixed(digits);
}

// ParamText::Default / From0to100: 0..100 in 1/128 steps, round quarters and 127 shown whole.
function from0to100(v: number): string {
	if (v === 127) return '100';
	if (v % 32 === 0) return String((v * 100) / 128);
	return fix((v * 100) / 128, 1);
}

const uniPol = (v: number) => (v === 127 ? '64.0' : `${v >> 1}.${v & 1 ? 5 : 0}`);
const biPol = (v: number) => (v === 127 ? '64' : String(v - 64));

// ParamText::dB (mixer levels in dB mode). The official text for 0 is "-oo"; we show "-∞" like elsewhere.
function dB(v: number): string {
	if (v === 0) return '-∞';
	if (v === 1) return '-99.9';
	if (v === 2) return '-99.0';
	if (v === 127) return '-0';
	const x = v / 127;
	return fix(20 * Math.log10(x * 0.01 + x * x * x * 0.99), 1);
}

const bpm = (v: number) => (v < 32 ? v * 2 + 24 : v < 97 ? v + 56 : v * 2 - 40);

// Tempo sync ratios: delays (DelayTimeTapHelp gSync) and LFOs (LFOFreq gSyncRatios), indexed by value >> 2.
// prettier-ignore
export const DELAY_SYNC = ['1/64T', '1/64', '1/32T', '1/64D', '1/32', '1/16T', '1/32D', '1/16', '1/16', '1/8T', '1/8T', '1/16D', '1/16D', '1/8', '1/8', '1/4T', '1/4T', '1/8D', '1/8D', '1/4', '1/4', '1/2T', '1/2T', '1/4D', '1/4D', '1/2', '1/2', '1/1T', '1/2D', '1/1', '1/1D', '2/1'];
// prettier-ignore
const LFO_SYNC = ['64/1', '48/1', '32/1', '24/1', '16/1', '12/1', '8/1', '6/1', '4/1', '3/1', '2/1', '1/1D', '1/1', '1/2D', '1/1T', '1/2', '1/4D', '1/2T', '1/4', '1/8D', '1/4T', '1/8', '1/16D', '1/8T', '1/16', '1/32D', '1/16T', '1/32', '1/64D', '1/32T', '1/64', '1/64T'];

// FloatToStrSci: milli-prefix below 1, precision by magnitude.
function floatToStrSci(x: number, unit: string): string {
	if (x < 0.1) return fix(x * 1000, 1) + 'm' + unit;
	if (x < 1) return fix(x * 1000, 0) + 'm' + unit;
	if (x < 1000) return fix(x, x < 10 ? 3 : x < 100 ? 2 : 1) + unit;
	return fix(x / 1000, x < 10000 ? 2 : 1) + 'k' + unit;
}

// FloatToStrTimeShort (seconds in, 'm' = ms).
function floatToStrTimeShort(s: number): string {
	const ms = s * 1000;
	if (ms < 10) return fix(ms, 1) + 'm';
	if (ms < 999.5) return fix(ms, 0) + 'm';
	return fix((ms < 10000 ? ms : ms + 50) / 1000, 1) + 's';
}

// ParamText::ReverbTime: linear, 3 s full scale per room type (Small..Hall = 3/6/9/12 s).
const reverbTime = (v: number, room: number) => floatToStrSci(((room * 3 + 3) * v) / 127, 's');

// DelayTimeTapHelp: (value * kRange[range] + 1) samples at 96 kHz, 'm' = ms; clk = tempo sync.
// kRange tables: ParamText::DelayTimeStereo / DelayTimeFx / DelayTimeTap (also DelayTime2, DelayTimeTap8).
const DELAY_RANGE_STEREO = [378, 756, 1021];
const DELAY_RANGE_FX = [378, 756, 1512, 2041];
const DELAY_RANGE_TAP = [4, 19, 76, 378, 756, 1512, 2041];

function delayTime(v: number, k: number, clk = 0, div = 1): string {
	if (clk === 1) return DELAY_SYNC[v >> 2];
	const s = (v * k + 1) / div / 96000;
	if (s < 0.01) return fix(s * 1000, 2) + 'm';
	if (s < 0.1) return fix(s * 1000, 1) + 'm';
	if (s < 1) return fix(s * 1000, 0) + 'm';
	return fix(s, 3) + 's';
}

const lfoSubPeriod = (v: number) => 699.0506666667 / (v + 1);
const lfoHz = (v: number, range: number) => Math.pow(2, v / 12) * (range === 1 ? 0.0159 : 0.2555);

// ParamText::LFOFreq: range Sub (period), Lo/Hi (Hz, slow rates as period), BPM, Clk.
function lfoFreq(v: number, range: number): string {
	if (range === 3) return String(bpm(v));
	if (range === 4) return LFO_SYNC[v >> 2];
	if (range === 0) {
		const s = lfoSubPeriod(v);
		return fix(s, s < 0.1 ? 1 : s < 10 ? 2 : s < 100 ? 1 : 0) + 's';
	}
	const hz = lfoHz(v, range);
	if (hz < 0.1) return fix(1 / hz, 1) + 's';
	return fix(hz, hz < 10 ? 2 : hz < 100 ? 1 : 0) + 'Hz';
}

// LFO period in seconds. Hardware-measured: range BPM = one beat; range Clk = the LFO_SYNC note
// value at the master clock tempo (masterBpm), "1/4" = one beat, D = dotted, T = triplet.
export function lfoPeriodSeconds(v: number, range: number, masterBpm: number): number {
	if (range === 0) return lfoSubPeriod(v);
	if (range === 3) return 60 / bpm(v);
	if (range === 4) {
		const [, num, den, mod] = LFO_SYNC[v >> 2].match(/^(\d+)\/(\d+)([DT]?)$/)!;
		const beats = ((4 * Number(num)) / Number(den)) * (mod === 'D' ? 1.5 : mod === 'T' ? 2 / 3 : 1);
		return (beats * 60) / masterBpm;
	}
	return 1 / lfoHz(v, range);
}

// ParamText::LogicTime: exponential, full scale 1 s / 10 s / 100 s per range.
function logicTime(v: number, range: number): string {
	// x^100 in the official multiplication order (results sit right on the format boundaries)
	const x = v * -0.000643966018031 + 0.933269244944;
	let p = x * x * x * x;
	p = p * p;
	p = p * x * p * p;
	p = p * p;
	const ms = (1 / (p * p * 96000)) * (range === 0 ? 10 : range === 1 ? 100 : 1000);
	if (ms < 10) return fix(ms, 2) + 'm';
	if (ms < 100) return fix(ms + 0.005, 1) + 'm';
	if (ms < 999.9) return fix(ms + 0.05, 0) + 'm';
	if (ms < 10000) return fix((ms + 5) / 1000, 2) + 's';
	return fix((ms + 50) / 1000, 1) + 's';
}

// ParamText::BodeFreq: cubic, full scale 8.78 / 97.6 / 1568 Hz for Sub / Lo / Hi.
function bodeFreq(v: number, range: number): string {
	const hz = (v * v * v * ([8.78, 97.6, 1568][range] ?? 1)) / 2048383;
	return fix(hz, hz < 0.1 ? 3 : hz < 10 ? 2 : hz < 100 ? 1 : 0) + 'Hz';
}

// _ampGainNew (gain << 21), from the binary.
// prettier-ignore
const AMP_GAIN = [0, 21845, 43690, 65536, 87381, 109226, 131072, 152917, 174762, 196608, 218453, 240298, 262144, 283989, 305834, 327680, 349525, 371370, 393216, 415061, 436906, 458752, 480597, 502442, 524288, 542776, 561917, 581733, 602248, 623487, 645474, 668236, 691802, 716198, 741455, 767602, 794672, 822696, 851708, 881743, 912838, 945029, 978356, 1012857, 1048576, 1085553, 1123835, 1163467, 1204497, 1246974, 1290948, 1336473, 1383604, 1432397, 1482910, 1535205, 1589344, 1645392, 1703416, 1763487, 1825676, 1890059, 1956712, 2025715, 2097152, 2143073, 2190000, 2237955, 2286960, 2337038, 2388212, 2440507, 2493948, 2548558, 2604364, 2661392, 2719669, 2779222, 2840079, 2902269, 2965820, 3030763, 3097128, 3164947, 3234250, 3305071, 3377443, 3451399, 3526975, 3604205, 3683127, 3763777, 3846193, 3930414, 4016479, 4104428, 4194304, 4289143, 4386126, 4485303, 4586722, 4690435, 4796492, 4904948, 5015856, 5129271, 5245251, 5363854, 5485139, 5609165, 5735997, 5865696, 5998328, 6133959, 6272656, 6414490, 6559531, 6707851, 6859525, 7014629, 7173240, 7335437, 7501302, 7670917, 7844368, 8021740, 8203123, 8388607];

// ParamText::AmpGainNew: Lin "x1.00", dB "0.0".
function ampGain(v: number, type: number): string {
	const gain = AMP_GAIN[v] / 2 ** 21;
	if (type === 0) return 'x' + fix(gain, 2);
	return gain === 0 ? '-∞' : fix(20 * Math.log10(gain), 1);
}

// _envDcyMult and _envLinAdd, from the binary.
// prettier-ignore
const ENV_DCY_MULT = [5715092, 6120511, 6467022, 6761176, 7009758, 7219245, 7395527, 7543798, 7668543, 7773584, 7862145, 7936930, 8000197, 8053827, 8099382, 8138163, 8171250, 8199544, 8223792, 8244621, 8262552, 8278022, 8291399, 8302990, 8313054, 8321811, 8329445, 8336114, 8341951, 8347070, 8351566, 8355523, 8359011, 8362092, 8364817, 8367231, 8369373, 8371277, 8372972, 8374482, 8375831, 8377036, 8378115, 8379083, 8379951, 8380731, 8381433, 8382065, 8382636, 8383151, 8383616, 8384038, 8384420, 8384766, 8385080, 8385366, 8385626, 8385863, 8386079, 8386276, 8386455, 8386620, 8386770, 8386908, 8387034, 8387150, 8387256, 8387354, 8387444, 8387526, 8387602, 8387672, 8387737, 8387797, 8387852, 8387903, 8387950, 8387993, 8388034, 8388071, 8388106, 8388138, 8388168, 8388196, 8388221, 8388245, 8388268, 8388289, 8388308, 8388326, 8388343, 8388359, 8388373, 8388387, 8388400, 8388412, 8388423, 8388433, 8388443, 8388452, 8388461, 8388469, 8388477, 8388484, 8388491, 8388497, 8388503, 8388508, 8388514, 8388519, 8388523, 8388528, 8388532, 8388535, 8388539, 8388543, 8388546, 8388549, 8388552, 8388555, 8388557, 8388560, 8388562, 8388564, 8388566, 8388568, 8388570, 8388572];
// prettier-ignore
const ENV_LIN_ADD = [699050, 574209, 473895, 392870, 327100, 273460, 229515, 193356, 163481, 138699, 118064, 100819, 86357, 74187, 63912, 55211, 47820, 41524, 36145, 31537, 27580, 24172, 21231, 18687, 16480, 14562, 12892, 11434, 10159, 9042, 8061, 7198, 6438, 5766, 5173, 4647, 4181, 3767, 3398, 3069, 2776, 2514, 2279, 2069, 1880, 1711, 1558, 1421, 1297, 1185, 1084, 992, 909, 834, 766, 704, 647, 596, 549, 506, 467, 431, 399, 369, 341, 316, 293, 272, 252, 234, 218, 203, 189, 176, 164, 153, 142, 133, 124, 116, 108, 101, 95, 89, 83, 78, 73, 69, 65, 61, 57, 54, 50, 47, 45, 42, 40, 37, 35, 33, 31, 30, 28, 26, 25, 24, 22, 21, 20, 19, 18, 17, 16, 15, 14, 14, 13, 12, 12, 11, 10, 10, 9, 9, 8, 8, 8, 7];

// ParamText::GlideTimeRate: Log = time to 1 % (24 kHz control rate), Lin = time per octave.
function glideTime(v: number, shape: number): string {
	if (shape === 0) return floatToStrTimeShort(Math.log(0.01) / (Math.log((ENV_DCY_MULT[v] * 2 - 0x800000) / 0x800000) * 24000));
	return floatToStrTimeShort(245760 / (ENV_LIN_ADD[v] * 1500)) + '/oct';
}

// Official string tables (fixed-width C strings, trimmed) and curve tables, from the binary.
// prettier-ignore
const ENV_TIME = ['0.5m', '0.6m', '0.7m', '0.9m', '1.1m', '1.3m', '1.5m', '1.8m', '2.1m', '2.5m', '3.0m', '3.5m', '4.0m', '4.7m', '5.5m', '6.3m', '7.3m', '8.4m', '9.7m', '11.1m', '12.7m', '14.5m', '16.5m', '18.7m', '21.2m', '24.0m', '27.1m', '30.6m', '34.4m', '38.7m', '43.4m', '48.6m', '54.3m', '60.6m', '67.6m', '75.2m', '83.6m', '92.8m', '103m', '114m', '126m', '139m', '153m', '169m', '186m', '204m', '224m', '246m', '269m', '295m', '322m', '352m', '384m', '419m', '456m', '496m', '540m', '586m', '636m', '690m', '748m', '810m', '876m', '947m', '1.02s', '1.10s', '1.19s', '1.28s', '1.38s', '1.49s', '1.60s', '1.72s', '1.85s', '1.99s', '2.13s', '2.28s', '2.45s', '2.62s', '2.81s', '3.00s', '3.21s', '3.43s', '3.66s', '3.91s', '4.17s', '4.45s', '4.74s', '5.05s', '5.37s', '5.72s', '6.08s', '6.47s', '6.87s', '7.30s', '7.75s', '8.22s', '8.72s', '9.25s', '9.80s', '10.4s', '11.0s', '11.6s', '12.3s', '13.0s', '13.8s', '14.6s', '15.4s', '16.2s', '17.1s', '18.1s', '19.1s', '20.1s', '21.2s', '22.4s', '23.5s', '24.8s', '26.1s', '27.5s', '28.9s', '30.4s', '32.0s', '33.6s', '35.3s', '37.1s', '38.9s', '40.9s', '42.9s', '45.0s'];
// ParamText::EnvTime in seconds (the official texts: 'm' = ms, 's' = s).
export const envTimeSeconds = (v: number): number => parseFloat(ENV_TIME[v]) * (ENV_TIME[v].endsWith('m') ? 0.001 : 1);
// prettier-ignore
const NOISE_GATE_ATTACK = ['0.2m', '0.3m', '0.4m', '0.5m', '0.6m', '0.8m', '0.9m', '1.0m', '1.2m', '1.4m', '1.6m', '1.7m', '2.0m', '2.2m', '2.4m', '2.6m', '2.9m', '3.1m', '3.4m', '3.7m', '4.0m', '4.3m', '4.6m', '4.9m', '5.3m', '5.6m', '6.0m', '6.3m', '6.7m', '7.1m', '7.5m', '7.9m', '8.4m', '8.8m', '9.3m', '9.7m', '10.2m', '10.7m', '11.2m', '11.7m', '12.2m', '12.7m', '13.3m', '13.8m', '14.4m', '14.9m', '15.5m', '16.1m', '16.7m', '17.4m', '18.0m', '18.6m', '19.3m', '19.9m', '20.6m', '21.3m', '22.0m', '22.7m', '23.4m', '24.1m', '24.9m', '25.6m', '26.4m', '27.2m', '28.0m', '28.8m', '29.6m', '30.4m', '31.2m', '32.1m', '32.9m', '33.8m', '34.6m', '35.5m', '36.4m', '37.3m', '38.3m', '39.2m', '40.1m', '41.1m', '42.0m', '43.0m', '44.0m', '45.0m', '46.0m', '47.0m', '48.1m', '49.1m', '50.2m', '51.2m', '52.3m', '53.4m', '54.5m', '55.6m', '56.7m', '57.9m', '59.0m', '60.2m', '61.3m', '62.5m', '63.7m', '64.9m', '66.1m', '67.3m', '68.6m', '69.8m', '71.1m', '72.3m', '73.6m', '74.9m', '76.2m', '77.5m', '78.8m', '80.2m', '81.5m', '82.9m', '84.2m', '85.6m', '87.0m', '88.4m', '89.8m', '91.2m', '92.7m', '94.1m', '95.6m', '97.0m', '98.5m', '100m'];
// prettier-ignore
const COMPRESSOR_ATTACK = ['Fast', '0.53m', '0.56m', '0.59m', '0.63m', '0.67m', '0.71m', '0.75m', '0.79m', '0.84m', '0.89m', '0.94m', '1.00m', '1.06m', '1.12m', '1.19m', '1.26m', '1.33m', '1.41m', '1.50m', '1.59m', '1.68m', '1.78m', '1.89m', '2.00m', '2.12m', '2.24m', '2.38m', '2.52m', '2.67m', '2.83m', '3.00m', '3.17m', '3.36m', '3.56m', '3.78m', '4.00m', '4.24m', '4.49m', '4.76m', '5.04m', '5.34m', '5.66m', '5.99m', '6.35m', '6.73m', '7.13m', '7.55m', '8.00m', '8.48m', '8.98m', '9.51m', '10.1m', '10.7m', '11.3m', '12.0m', '12.7m', '13.5m', '14.3m', '15.1m', '16.0m', '17.0m', '18.0m', '19.0m', '20.2m', '21.4m', '22.6m', '24.0m', '25.4m', '26.9m', '28.5m', '30.2m', '32.0m', '33.9m', '35.9m', '38.1m', '40.3m', '42.7m', '45.3m', '47.9m', '50.8m', '53.8m', '57.0m', '60.4m', '64.0m', '67.8m', '71.8m', '76.1m', '80.6m', '85.4m', '90.5m', '95.9m', '102m', '108m', '114m', '121m', '128m', '136m', '144m', '152m', '161m', '171m', '181m', '192m', '203m', '215m', '228m', '242m', '256m', '271m', '287m', '304m', '323m', '342m', '362m', '384m', '406m', '431m', '456m', '483m', '512m', '542m', '575m', '609m', '645m', '683m', '724m', '767m'];
// prettier-ignore
const COMPRESSOR_RELEASE = ['125m', '129m', '134m', '139m', '144m', '149m', '154m', '159m', '165m', '171m', '177m', '183m', '189m', '196m', '203m', '210m', '218m', '225m', '233m', '241m', '250m', '259m', '268m', '277m', '287m', '297m', '308m', '319m', '330m', '342m', '354m', '366m', '379m', '392m', '406m', '420m', '435m', '451m', '467m', '483m', '500m', '518m', '536m', '555m', '574m', '595m', '616m', '637m', '660m', '683m', '707m', '732m', '758m', '785m', '812m', '841m', '871m', '901m', '933m', '966m', '1.00s', '1.04s', '1.07s', '1.11s', '1.15s', '1.19s', '1.23s', '1.27s', '1.32s', '1.37s', '1.41s', '1.46s', '1.52s', '1.57s', '1.62s', '1.68s', '1.74s', '1.80s', '1.87s', '1.93s', '2.00s', '2.07s', '2.14s', '2.22s', '2.30s', '2.38s', '2.46s', '2.55s', '2.64s', '2.73s', '2.83s', '2.93s', '3.03s', '3.14s', '3.25s', '3.36s', '3.48s', '3.61s', '3.73s', '3.86s', '4.00s', '4.14s', '4.29s', '4.44s', '4.59s', '4.76s', '4.92s', '5.10s', '5.28s', '5.46s', '5.66s', '5.86s', '6.06s', '6.28s', '6.50s', '6.73s', '6.96s', '7.21s', '7.46s', '7.73s', '8.00s', '8.28s', '8.57s', '8.88s', '9.19s', '9.51s', '9.85s', '10.2s'];
// prettier-ignore
const ENV_FOLLOW_ATTACK = [8388607, 724814, 684475, 646285, 610140, 575942, 543592, 512999, 484074, 456733, 430893, 406478, 383412, 361626, 341051, 321623, 303280, 285965, 269623, 254199, 239645, 225912, 212956, 200734, 189205, 178331, 168075, 158404, 149284, 140685, 132577, 124932, 117726, 110932, 104528, 98491, 92801, 87438, 82384, 77620, 73130, 68899, 64912, 61155, 57614, 54278, 51135, 48172, 45381, 42752, 40274, 37940, 35740, 33668, 31716, 29877, 28144, 26512, 24974, 23525, 22160, 20874, 19663, 18522, 17447, 16434, 15480, 14582, 13735, 12938, 12187, 11479, 10813, 10185, 9594, 9037, 8512, 8018, 7552, 7113, 6700, 6311, 5945, 5599, 5274, 4968, 4679, 4408, 4152, 3910, 3683, 3469, 3268, 3078, 2899, 2731, 2572, 2423, 2282, 2149, 2024, 1907, 1796, 1692, 1593, 1501, 1414, 1331, 1254, 1181, 1113, 1048, 987, 930, 876, 825, 777, 732, 689, 649, 611, 576, 542, 511, 481, 453, 427, 402];
// prettier-ignore
const ENV_FOLLOW_RELEASE = [40144, 38385, 36703, 35094, 33556, 32085, 30678, 29333, 28047, 26817, 25641, 24517, 23442, 22414, 21430, 20490, 19591, 18732, 17910, 17124, 16373, 15655, 14968, 14311, 13683, 13082, 12508, 11959, 11434, 10932, 10453, 9994, 9555, 9136, 8735, 8351, 7985, 7634, 7299, 6978, 6672, 6379, 6099, 5831, 5575, 5330, 5096, 4873, 4659, 4454, 4259, 4072, 3893, 3722, 3558, 3402, 3253, 3110, 2973, 2843, 2718, 2598, 2484, 2375, 2271, 2171, 2076, 1985, 1897, 1814, 1734, 1658, 1585, 1516, 1449, 1385, 1325, 1266, 1211, 1158, 1107, 1058, 1012, 967, 925, 884, 845, 808, 773, 739, 706, 675, 645, 617, 590, 564, 539, 516, 493, 471, 450, 431, 412, 394, 376, 360, 344, 329, 314, 301, 287, 275, 263, 251, 240, 229, 219, 210, 200, 192, 183, 175, 167, 160, 153, 146, 140, 134];
// prettier-ignore
const NOISE_GATE_REL_MULT = [5715092, 6044476, 6298676, 6523910, 6723194, 6899390, 7055147, 7192872, 7314729, 7422638, 7518299, 7603207, 7678672, 7745840, 7805714, 7859166, 7906961, 7949765, 7988159, 8022652, 8053689, 8081660, 8106906, 8129726, 8150385, 8169114, 8186117, 8201576, 8215650, 8228480, 8240192, 8250896, 8260691, 8269666, 8277900, 8285461, 8292414, 8298813, 8304710, 8310150, 8315173, 8319817, 8324113, 8328092, 8331781, 8335203, 8338382, 8341337, 8344086, 8346646, 8349031, 8351256, 8353332, 8355272, 8357085, 8358782, 8360370, 8361858, 8363252, 8364561, 8365789, 8366943, 8368028, 8369048, 8370008, 8370912, 8371764, 8372568, 8373325, 8374041, 8374716, 8375354, 8375958, 8376528, 8377068, 8377580, 8378064, 8378523, 8378959, 8379372, 8379764, 8380136, 8380490, 8380826, 8381145, 8381449, 8381738, 8382013, 8382275, 8382525, 8382763, 8382990, 8383206, 8383413, 8383610, 8383798, 8383978, 8384150, 8384314, 8384471, 8384621, 8384765, 8384902, 8385034, 8385160, 8385280, 8385396, 8385507, 8385613, 8385715, 8385813, 8385907, 8385997, 8386084, 8386167, 8386247, 8386324, 8386398, 8386468, 8386537, 8386602, 8386665, 8386726, 8386785, 8386841, 8386895, 8386948, 8386998];
// prettier-ignore
const MIDI_OUT_CHANNEL = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13', '14', '15', '16', 'This', 'SlotA', 'SlotB', 'SlotC', 'SlotD'];
// prettier-ignore
const MIDI_IN_CHANNEL = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13', '14', '15', '16', 'This', 'Keyb'];
const NOTE_NAMES = ['A', 'Bb', 'B', 'C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#'];

const pow2 = (semitones: number) => Math.pow(2, semitones / 12);
const plusMinusHalfSteps = (v: number) => (v === 0 ? '0' : v === 127 ? '±64' : '±' + fix(v * 0.5, 1));
const uniPolCompact = (v: number) => (v === 127 ? '64' : `${v >> 1}${v & 1 ? '.' : ''}`);
const percent = (v: number) => Math.trunc((v * 100) / 127) + '%';
const cents = (fine: number) => ((fine - 64) * 50) / 64;
const signed = (x: number, digits = 0) => (x >= 0 ? '+' : '') + fix(x, digits);

// FloatToStrTime (seconds in, 'm' = ms).
function floatToStrTime(s: number): string {
	const ms = s * 1000;
	if (ms < 10) return fix(ms, 2) + 'm';
	if (ms < 100) return fix(ms, 1) + 'm';
	if (ms < 999.5) return fix(ms, 0) + 'm';
	return ms < 10000 ? fix(ms / 1000, 2) + 's' : fix((ms + 50) / 1000, 1) + 's';
}

// FloatToStrSci6: two more digits than FloatToStrSci (oscillator frequencies).
function floatToStrSci6(x: number, unit: string): string {
	if (x < 0.01) return fix(x * 1000, 3) + 'm' + unit;
	if (x < 0.1) return fix(x * 1000, 2) + 'm' + unit;
	if (x < 1) return fix(x * 1000, 1) + 'm' + unit;
	if (x < 1000) return fix(x, x < 10 ? 4 : x < 100 ? 3 : 2) + unit;
	return x < 10000 ? fix(x / 1000, 3) + 'k' + unit : fix((x + 5) / 1000, 2) + 'k' + unit;
}

// Scratch ratio — official ParamText::PitchShuttle: 1/16 per step from centre, top step pinned to x4.00
export function pitchShuttle(i: number): string {
	if (i === 64) return 'x0';
	if (i === 127) return 'x4.00';
	return (i < 64 ? '- x' : 'x') + (Math.abs(i - 64) / 16).toFixed(2);
}

const oscHz = (coarse: number, fine: number) => 440 * pow2((fine - 64) / 128 + coarse - 69);

// ParamText::OscFreqDep: Semi / Freq / Fac / Part (and Sub) by FreqMode; padding kept as nbsp.
function oscFreq(coarse: number, fine: number, mode: number): string {
	const pad = (text: string) => text.trim().replace(/ /g, '\xa0');
	if (mode === 0) return pad(`${signed(coarse - 64).padStart(3)} ${signed(cents(fine)).padStart(4)}`);
	if (mode === 1) return floatToStrSci6(oscHz(coarse, fine), 'Hz');
	if (mode === 2) {
		const factor = oscHz(coarse, fine) / 329.6275569;
		return 'x' + fix(factor, factor <= 10 ? 4 : 3);
	}
	if (coarse === 0) return '0 Hz';
	if (mode === 3) {
		if (coarse < 33) return fix(oscHz(coarse * 4 - 4, fine) * 0.21484375, 3) + 'Hz';
		return pad(`${coarse < 64 ? `1:${65 - coarse}` : `${coarse - 63}:1`} ${signed(cents(fine)).padStart(4)}`);
	}
	return fix(oscHz(coarse, fine) * 0.21484375, 4) + 'Hz'; // OscSubFreq
}

// ParamText::DXOscFreq: Operator ratio (x0.50 .. x31.99) or fixed frequency.
function dxOscFreq(coarse: number, fine: number, mode: number): string {
	if (mode === 0) {
		const ratio = coarse === 0 ? 0.5 : coarse;
		return 'x' + fix(ratio + (ratio * fine) / 100, 2);
	}
	const hz = 10 ** (coarse & 3) * 10 ** (fine / 100);
	return [fix(hz, 3) + 'Hz', fix(hz, 2) + 'Hz', fix(hz, 1) + 'Hz', fix(hz, 0) + ' Hz'][coarse & 3];
}

function compressorRatio(v: number): string {
	const high = v > 34;
	const n = high ? v - 35 : v;
	let r = n < 10 ? n + 10 : n < 25 ? n * 2 : n * 5 - 75;
	if (high) r *= 10;
	return r > 99 ? `${Math.trunc(r / 10)}:1` : `${Math.trunc(r / 10)}.${r % 10}:1`;
}

function fade(prefix: string, v: number): string {
	if (v === 64) return 'Mute';
	if (v === 0 || v === 127) return `${prefix}${v ? 2 : 1}:127`;
	return v < 64 ? `${prefix}1:${(64 - v) * 2}` : `${prefix}2:${v * 2 - 128}`;
}

function filterResonance(v: number): string {
	const f = (v * 0.9) / -127 + 1;
	const q = 0.5 / (f * f);
	return fix(q, q < 10 ? 2 : 0);
}

const envFollow = (mult: number, rate: number) => floatToStrTime(Math.log10(0.01) / Math.log10(mult) / rate);

function from0to200Percent(v: number): string {
	if (v === 127) return '200%';
	return (v % 16 === 0 ? String((v * 200) / 128) : fix((v * 200) / 128, 1)) + '%';
}

function eqFreq100To8k(v: number): string {
	const hz = 100 * Math.pow(80, v / 127);
	return hz < 1000 ? fix(hz, 0) + 'Hz' : fix(hz / 1000, hz < 10000 ? 2 : 1) + 'kHz';
}

function noiseGateLevel(v: number): string {
	if (v === 0) return '-∞';
	if (v === 127) return '-0dB';
	return fix(20 * Math.log10(v / 127), 1) + 'dB';
}

// DrumSlvMult (i386 slice): an integer ratio "n:1" when n lies within ±1/128 semitone of the ratio.
// The official code also handles ratios < 1, which a 0..127 value never reaches.
function drumSlvMult(v: number): string {
	const semis = v >> 2;
	const steps = (v & 3) * 32; // in 1/128 semitone
	const ratioAt = (s: number) => Math.exp(((s / 128 + semis) / 12) * Math.log(2));
	const r = Math.exp(((steps / 128 + semis) / 12) * Math.fround(Math.log(2)));
	const n = Math.floor(r + 0.5);
	const d = n - r;
	const dn = n - ratioAt(d >= 0 ? steps + 1 : steps - 1);
	if (Math.abs(d) <= Math.abs(dn) && d * dn <= 0) return (semis > 0 ? n : 1) + ':1';
	return 'x' + fix(Math.fround(r), r < 10 ? 2 : 1);
}

type TextFunction = (...args: number[]) => string;

// Keyed by official function id: ParamText::GetSingel/Dual/TripleDependencyTextFunction.
// Not ported: 0x63-0x65 SwitchCtrl (buttons show names).
const SINGLE: Record<number, TextFunction> = {
	0x00: from0to100, // Default
	0x02: (v) => String(v + 1), // Enum
	0x0d: (v) => NOTE_NAMES[(v + 3) % 12] + (Math.trunc(v / 12) - 1), // Semitone
	0x10: uniPol,
	0x11: biPol,
	0x13: (v) => (v > 64 ? '+' : '') + (v - 64), // Sym
	0x15: (v) => floatToStrSci(440 * pow2(v - 65), 'Hz'), // FilterCutOff
	0x16: (v) => {
		const hz = 440 * pow2(((v & 1) * 64 - 64) / 128 + (v >> 1) + 16 - 69);
		return fix(hz, hz < 100 ? 1 : 0) + 'Hz';
	}, // DrumMstFreq
	0x17: drumSlvMult,
	0x1c: (v) => ENV_TIME[v], // EnvelopeTime
	0x23: plusMinusHalfSteps,
	0x24: (v) => fix(((v === 127 ? 128 : v) - 64) * 0.28125, 1) + 'dB', // EqGain
	0x26: (v) => floatToStrSci(20 * Math.pow(800, v / 127), 'Hz'), // EqFreq
	0x27: (v) => floatToStrSci(100 * Math.pow(160, v / 127), 'Hz'), // PhaserFreq
	0x34: (v) => fade('I', v), // Fade2to1
	0x35: (v) => fade('O', v), // Fade1to2
	0x37: (v) => (v === 0 ? 'None' : v === 64 ? 'Am' : v === 127 ? 'Rm' : String(v)), // AmRm
	0x38: from0to100, // not in the official switch → Default
	0x3b: (v) => signed(cents(v), 1), // OscFine
	0x44: (v) => `±${v >> 1}${v > 64 ? '*' : ''}`, // PartialGen
	0x45: (v) => plusMinusHalfSteps(v) + ({ 0: '-Oct', 14: '-5th', 20: '-7th' }[(v + 120) % 24] ?? ''), // NoteScaler
	0x46: (v) => (v === 127 ? '8.0dB' : fix(((v - 64) * 8) / 64, 1) + 'dB'), // NoteVelScale
	0x4c: (v) => fix((128 - v) / 64, 2) + 'Oct', // EQParBW
	0x58: (v) => floatToStrSci(1760 * pow2(v - 69), 'Hz'), // SampleRate
	0x6c: (v) => MIDI_OUT_CHANNEL[v] ?? '', // PatchMIDIOutChannel
	0x6d: (v) => MIDI_IN_CHANNEL[v] ?? '', // PatchMIDIInChannel
	0x7b: (v) => floatToStrSci(440 * pow2(v - 60), 'Hz'), // FilterCutOff2
	0x7c: filterResonance,
	0x7e: (v) => fix((v * 49) / 127 + 50, 0) + '%', // PulseWidthHalf
	0x80: (v) => ((v * 0xc58b16 + 0x1000000) >> 24) + '%', // LfoShape
	0x81: (v) => (v === 0 ? 'Fast' : envFollow(1 - ENV_FOLLOW_ATTACK[v] / 2 ** 23, 96000)), // EnvFollowerAttack
	0x82: (v) => envFollow(1 - ENV_FOLLOW_RELEASE[v] / 2 ** 23, 96000), // EnvFollowerRelease
	0x84: (v) => (v === 127 ? '±64.0' : `±${v >> 1}.${v & 1 ? 5 : 0}`), // NotePlusMinus
	0x9f: (v) => NOISE_GATE_ATTACK[v], // NoiseGateAtkTime
	0xa0: (v) => envFollow(NOISE_GATE_REL_MULT[v] / 2 ** 23, 24000), // NoiseGateRelTime
	0xa3: (v) => fix((v * 360) / 128, 0), // LFOPhase
	0xa6: (v) => ['1', '2', '4', '8', '16', '32'][v] ?? '', // ClkGenSync
	0xad: (v) => floatToStrSci6(oscHz(v, 64), 'Hz'), // OscFreqSingle
	0xae: (v) => COMPRESSOR_ATTACK[v], // CompressorAttack
	0xaf: (v) => COMPRESSOR_RELEASE[v], // CompressorRelease
	0xb0: (v) => (v === 42 ? 'Off' : v - 30 + 'dB'), // CompressorThreshold
	0xb1: compressorRatio,
	0xb2: (v) => v - 30 + 'dB', // CompressorLevel
	0xb3: (v) => String(v), // MIDIValue
	0xb8: eqFreq100To8k,
	0xb9: (v) => fix((v * 360) / 128, 0), // OscPhase
	0xbe: (v) => fix(v / 5.08 + 50, 1) + '%', // ClkGenSwing
	0xbf: from0to200Percent,
	0xcd: percent, // RndStep
	0xd1: pitchShuttle,
	0xd4: percent, // RndDensity
	0xd7: (v) => fix(v === 0 ? 0.011444091796875 : (v * 0x5dc00) / 2 ** 24, 2) + 'Hz', // FlangerRate
	0xd8: (v) => fix((((v * v) >> 1) * 24000 + 0xbb800) / 2 ** 24, v < 119 ? 2 : 1) + 'Hz', // PhaserRate
	0xdc: noiseGateLevel,
};

const DUAL: Record<number, TextFunction> = {
	0x60: (v, bipUni) => (bipUni === 0 ? biPol(v) : uniPol(v)), // BiUniPol
	0x66: (v, expLin) => (expLin === 2 ? dB(v) : from0to100(v)), // dBLin
	0x67: lfoFreq,
	0x6b: reverbTime,
	0x7a: logicTime,
	0x85: (v, bipUni) => (bipUni === 0 ? biPol(v) : uniPolCompact(v)), // BiUniPolCompact
	0x89: (v, outputType) => (outputType < 4 ? uniPol(v) : biPol(v)), // MultiEnvBiUni
	0x8d: (v, range) => delayTime(v, DELAY_RANGE_TAP[range]), // DelayTime2
	0x8e: bodeFreq,
	0x91: (v, range) => delayTime(v, DELAY_RANGE_TAP[range], 0, 8), // DelayTimeTap8
	0x93: ampGain,
	0xc9: (semi, fine) => `${signed((semi - 64) * 0.25, 1)} ${signed(cents(fine)).padStart(4)}`.replace(/ /g, '\xa0'), // PitchShift
	0xd9: glideTime,
};

const TRIPLE: Record<number, TextFunction> = {
	0x3c: oscFreq, // OscFreqDep
	0xc6: dxOscFreq,
	0x6e: (v, active, master) => (active === 0 ? '--' : master !== 0 ? 'Master' : bpm(v) + 'BPM'), // ClkGenTempo
	0x8c: (v, clk, range) => delayTime(v, DELAY_RANGE_TAP[range], clk), // DelayTimeTap
	0x8f: (v, clk, range) => delayTime(v, DELAY_RANGE_FX[range], clk), // DelayTimeFx
	0x92: (v, clk, range) => delayTime(v, DELAY_RANGE_STEREO[range], clk), // DelayTimeStereo
};

const BY_ARG_COUNT = [undefined, SINGLE, DUAL, TRIPLE];

// The official value text of a module param, or undefined when its function isn't ported.
export function officialParamText(moduleType: number, paramIndex: number, values: number[], modes?: number[]): string | undefined {
	const [id, ...args] = PARAM_TEXT[moduleType]?.[paramIndex] ?? [];
	const fn = BY_ARG_COUNT[args.length]?.[id];
	return fn?.(...args.map((a) => (a >= 0x80 ? (modes?.[a - 0x80] ?? 0) : (values[a] ?? 0))));
}
