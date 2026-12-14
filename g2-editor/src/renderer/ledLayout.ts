import type { ModuleDefinition } from '@/types';
import { getAllModules } from './nmg2mods';

// A module's lamps in the order the G2 streams them, keyed as Module.vue keys its visual elements:
// `leds` = the single LEDs of led_data (0x39), `strips` = the multi-LED values of volume_data (0x3A).
// In sequencer modules the lone `led` is the Park LED, which the hardware groups with the step
// `ledArray` (one strip entry) rather than streaming it as a single led_data LED. So a single `led`
// only counts in led_data when the module has no step array. (Sequencers are the only module class
// with both a `led` and a `ledArray`.)
export function moduleLedKeys(def: ModuleDefinition): { leds: string[]; strips: string[] } {
	const ves = def.ve || [];
	const hasStepArray = ves.some((v: any) => v.type === 'ledArray');
	const leds: string[] = [];
	const strips: string[] = [];
	const count: Record<string, number> = {};
	const key = (type: string) => `${type}-${(count[type] = (count[type] ?? -1) + 1)}`;
	for (const ve of ves) {
		if (ve.type === 'led') {
			if (!hasStepArray) leds.push(key('led'));
		} else if (ve.type === 'ledArray' || ve.type === 'vu' || ve.type === 'ledGroup') {
			strips.push(key(ve.type));
		}
	}
	return { leds, strips };
}

// The same layout as a C table for the virtual G2 (cli/include/g2_led_layout.h), which builds the G2's
// led_data/volume_data bytes from the sound engine. Strip kinds: 'v' = level meter (its leg is its
// rank among the module's meters), 's' = any other multi-LED value.
export function ledLayoutHeader(): string {
	const rows = getAllModules()
		.map((def) => ({ id: def.id, ...moduleLedKeys(def) }))
		.filter((r) => r.leds.length || r.strips.length)
		.sort((a, b) => a.id - b.id)
		.map((r) => `\t[${r.id}] = {${r.leds.length}, "${r.strips.map((k) => (k.startsWith('vu-') ? 'v' : 's')).join('')}"},`);
	return [
		'/* Generated from g2-editor/src/renderer/nmg2mods.ts by ledLayout.ts: do not edit.',
		' * Regenerate: cd g2-editor && UPDATE_LED_LAYOUT=1 npx vitest run src/renderer/__tests__/ledLayout.test.ts',
		' *',
		' * Per module type: the single LEDs it streams in led_data (0x39), and its multi-LED values in',
		" * volume_data (0x3A) in stream order: 'v' = level meter, 's' = any other. */",
		'#ifndef G2_LED_LAYOUT_H',
		'#define G2_LED_LAYOUT_H',
		'',
		'static const struct {',
		'\tunsigned char leds;',
		'\tconst char *strips;',
		'} G2_LED_LAYOUT[256] = {',
		...rows,
		'};',
		'',
		'#endif',
		'',
	].join('\n');
}
