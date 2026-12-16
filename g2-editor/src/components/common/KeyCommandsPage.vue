<template>
	<Teleport to="body">
		<div class="fixed inset-0 z-50 bg-black/90 flex items-center justify-center" @click.self="emit('close')">
			<div
				role="dialog"
				aria-modal="true"
				aria-label="Keyboard Shortcuts"
				class="bg-surface-1 border border-line-default rounded shadow-xl w-full max-w-3xl max-h-[90vh] overflow-y-auto p-6"
			>
				<div class="flex items-center justify-between mb-5">
					<h2 class="text-content-primary text-lg font-semibold">Keyboard Shortcuts</h2>
					<button class="text-content-secondary hover:text-content-primary text-xl leading-none px-2" aria-label="Close" @click="emit('close')">
						&times;
					</button>
				</div>

				<section v-for="(section, i) in sections" :key="section.title" :class="{ 'mt-12': i > 0 }">
					<h3 class="text-content-primary text-sm font-semibold border-b border-line-default pb-1 mb-8">{{ section.title }}</h3>
					<!-- Balanced columns: groups flow top-to-bottom and a short group fills the space below another one -->
					<div class="columns-2 gap-12 text-sm">
						<KeyCommandTable
							v-for="group in section.groups"
							:key="group.title"
							class="break-inside-avoid mb-12 [&>h3]:mb-4"
							:title="group.title"
							:rows="group.rows"
						/>
					</div>
				</section>
			</div>
		</div>
	</Teleport>
</template>

<script setup lang="ts">
	import { computed } from 'vue';
	import { useSettingsStore } from '../../store/settings';
	import KeyCommandTable, { type KeyCommandGroup } from './KeyCommandTable.vue';
	import { isMac } from '../../utils/platform';
	import { MOD, ALT, SHIFT } from '../../constants/statusHints';

	const emit = defineEmits<{ close: [] }>();

	const settingsStore = useSettingsStore();

	// Mac: glyphs separated by spaces (⇧ ⌘ S); elsewhere: key names joined with '+' (Ctrl+Shift+S).
	const key = (...parts: string[]) => parts.join(isMac ? ' ' : '+');
	const CMD_CTRL = isMac ? '⌘/⌃' : 'Ctrl';
	const CTRL = isMac ? '⌃' : 'Ctrl';
	const SHIFT_MOD = isMac ? key(SHIFT, MOD) : key(MOD, SHIFT); // ⇧ ⌘ on Mac, Ctrl+Shift elsewhere
	const ALT_MOD = isMac ? key(ALT, MOD) : key(MOD, ALT); // ⌥ ⌘ on Mac, Ctrl+Alt elsewhere
	const ALT_SHIFT_MOD = isMac ? key(ALT, SHIFT, MOD) : key(MOD, ALT, SHIFT); // ⌥ ⇧ ⌘ on Mac, Ctrl+Alt+Shift elsewhere

	const sections = computed<{ title: string; groups: KeyCommandGroup[] }[]>(() => [
		{
			title: 'Menu',
			groups: [
				{
					title: 'File',
					rows: [
						{ keys: [key(MOD, 'N')], action: 'New patch' },
						{ keys: [key(MOD, 'O')], action: 'Open file' },
						{ keys: [key(MOD, 'S')], action: 'Save' },
						{ keys: [key(SHIFT_MOD, 'S')], action: 'Save As' },
					],
				},
				{
					title: 'Edit',
					rows: [
						{ keys: [key(MOD, 'Z')], action: 'Undo' },
						{ keys: [key(SHIFT_MOD, 'Z')], action: 'Redo' },
						{ keys: [key(MOD, 'X')], action: 'Cut selected modules' },
						{ keys: [key(MOD, 'C')], action: 'Copy selected modules' },
						{ keys: [key(MOD, 'V')], action: 'Paste modules' },
						{ keys: ['Backspace'], action: 'Delete selection or hovered cables' },
						{ keys: [key(MOD, 'E')], action: 'Paste Params' },
						{ keys: [key(SHIFT_MOD, 'E')], action: 'Copy params to all variations' },
						{ keys: [key(ALT_SHIFT_MOD, 'E')], action: 'Same, including morphs' },
						{ keys: [key(MOD, 'A')], action: 'Select all modules' },
					],
				},
				{
					title: 'Patch & Performance',
					rows: [
						{ keys: [key(MOD, 'P')], action: 'Open Patch Settings' },
						{ keys: [key(MOD, 'J')], action: 'Toggle Text pane' },
						{ keys: [key(MOD, 'D')], action: 'Download to Slot' },
						{ keys: [key(MOD, 'R')], action: 'Open Performance Settings' },
					],
				},
				{
					title: 'Setup, Device & Help',
					rows: [
						{ keys: [key(MOD, ',')], action: 'Toggle Settings pane' },
						{ keys: [key(ALT_MOD, 'M')], action: 'Open Editor MIDI Control' },
						{ keys: [key(CMD_CTRL, '`')], action: 'Next G2 device' },
						{ keys: ['F1'], action: 'Show module help' },
					],
				},
				{
					title: 'View',
					rows: [
						{ keys: ['V'], action: 'Voice area (again: Split)' },
						{ keys: ['F'], action: 'FX area (again: Split)' },
						{ keys: ['A-D'], action: 'Select slot' },
						{ keys: ['1–8'], action: 'Select variation' },
						{ keys: [key(MOD, '= - 0')], action: 'Zoom in / out / actual size' },
					],
				},
				{
					title: 'Synth',
					rows: [
						{ keys: [key(MOD, 'G')], action: 'Open Synth Settings' },
						{ keys: [key(MOD, 'U')], action: 'Upload Active Slot' },
						{ keys: [key(ALT, 'S')], action: 'Save in Synth' },
						{ keys: [key(MOD, 'M')], action: 'Send Controller Snapshot' },
						{ keys: [key(MOD, '1')], action: 'Dump One' },
					],
				},
				{
					title: 'Tools',
					rows: [
						{ keys: [key(MOD, 'F')], action: 'Toggle Parameter Pages' },
						{ keys: [key(MOD, 'K')], action: 'Toggle Keyboard pane' },
						{ keys: [key(MOD, 'B')], action: 'Toggle Browser pane' },
						{ keys: [key(MOD, 'L')], action: 'Toggle Modules pane' },
						{ keys: [key(SHIFT_MOD, 'L')], action: 'Toggle Library pane' },
						{ keys: [key(SHIFT_MOD, 'F')], action: 'Toggle Parameter Overview' },
						{ keys: [key(MOD, 'I')], action: 'Toggle Midi CC pane' },
						{ keys: [key(SHIFT_MOD, 'I')], action: 'Toggle Morph pane' },
						{ keys: [key(MOD, '2')], action: 'Toggle Patch Mutator' },
						{ keys: [key(MOD, '3')], action: 'Toggle Bank Organizer' },
						{ keys: [key(MOD, '4')], action: 'Toggle Meter Graph' },
						{ keys: [key(ALT_MOD, 'F')], action: 'Toggle Find & Replace (ESC clears)' },
						{ keys: [key(MOD, 'T')], action: 'Toggle Extended Toolbar' },
					],
				},
			],
		},
		{
			title: 'Panes & Toolbars',
			groups: [
				{
					title: 'Browser Pane',
					rows: [
						{ keys: ['↑', '↓'], action: 'Move cursor' },
						{ keys: ['←', '→'], action: 'Switch tab (no cursor set)' },
						{ keys: ['←'], action: 'Collapse bank / folder up' },
						{ keys: ['→', '↵', 'Space'], action: 'Expand / open / load item' },
						{ keys: ['ESC'], action: 'Reset cursor' },
						{ keys: ['Double-click'], action: 'Load item (single click selects)' },
					],
				},
				{
					title: 'Module Picker Toolbar',
					rows: [
						{ keys: ['Tab', key(SHIFT, 'Tab')], action: 'Cycle module category' },
						{ keys: [',', '.'], action: 'Select module' },
						{ keys: ['Enter'], action: 'Add selected module' },
					],
				},
				{
					title: 'Keyboard Pane (Use Keyboard on)',
					rows: [
						{ keys: ["A S D F G H J K L ; '"], action: 'White keys, from C' },
						{ keys: ['W E T Y U O P'], action: 'Black keys' },
						{ keys: ['Caps Lock'], action: 'Use Keyboard on / off' },
						{ keys: ['Z', 'X'], action: 'Shift the keys an octave down / up' },
						{ keys: ['C', 'V'], action: 'Velocity down / up (virtual G2)' },
						{ keys: ['Other keys'], action: 'Blocked, except the arrows; shortcuts with a modifier still work' },
					],
				},
				{
					title: 'General',
					rows: [
						{ keys: ['/'], action: 'Focus search (Modules / Browser pane)' },
						{ keys: ['ESC'], action: 'Close dialog/menu, cancel, clear search' },
						...(isMac ? [{ keys: ['⌘ `'], action: 'Next device window (macOS)' }] : []),
					],
				},
			],
		},
		{
			title: 'Patch Window',
			groups: [
				{
					title: 'Modules',
					rows: [
						{ keys: ['M'], action: 'Quick add module' },
						{ keys: [key(SHIFT, 'Click'), key(SHIFT, 'Drag')], action: 'Add to selection' },
						{ keys: [key(CMD_CTRL, 'Drag')], action: 'Copy module(s)' },
						{ keys: [key(ALT, 'Click')], action: 'Module context menu' },
						{ keys: [key(SHIFT, '← → ↑ ↓')], action: 'Navigate between modules' },
						{ keys: ['Double-click'], action: 'Module name (empty area)' },
					],
				},
				{
					title: 'Cabling',
					rows: [
						...(settingsStore.cableConnectMode === 'click'
							? [
									{ keys: ['Click', 'Click'], action: 'Arm a jack, then connect (click armed jack to cancel)' },
									{ keys: ['Enter'], action: 'Connect to highlighted jack' },
								]
							: [
									{ keys: ['Drag'], action: 'Connect two jacks' },
									{ keys: ['Click'], action: 'Cycle a jack’s connections' },
								]),
						...(settingsStore.autoSuggestCable
							? [
									{ keys: ['Click', 'Enter'], action: 'Confirm suggested cable' },
									{ keys: ['Space'], action: 'Next suggested cable' },
								]
							: []),
						{ keys: [key(CMD_CTRL, 'Click')], action: 'Grab jack’s cables to re-route' },
						{ keys: [key(CMD_CTRL, 'Drag')], action: 'Move the grabbed cable' },
						{ keys: ['Right-click'], action: 'Jack menu' },
					],
				},
				{
					title: 'Slots',
					rows: [
						{ keys: [key(CTRL, 'Tab'), key(CTRL, SHIFT, 'Tab')], action: 'Next / previous slot' },
						{ keys: [key(SHIFT, 'Click slot')], action: 'Toggle slot Active' },
						{ keys: [key(CMD_CTRL, 'Click slot')], action: 'Toggle slot Keyboard' },
						{ keys: [key(SHIFT, 'Click Perf')], action: 'Toggle Perf mode with SHIFT' },
					],
				},
				{
					title: 'Cable Display',
					rows: [
						{ keys: ['Space', 'H'], action: 'Show / hide all cables' },
						{ keys: ['S', key(SHIFT, 'Space')], action: 'Shake cables' },
					],
				},
				{
					title: 'Variations & Clock',
					rows: [
						{ keys: ['U', 'N'], action: 'Mutate / Randomize (selection or patch)' },
						{ keys: ['R'], action: 'Clock run / stop' },
					],
				},
			],
		},
		{
			title: 'Parameters',
			groups: [
				{
					title: 'Values',
					rows: [
						{ keys: ['←', '→'], action: 'Previous / next parameter' },
						{ keys: ['↑', '↓'], action: 'Value ±1' },
						{ keys: [key(ALT, '↑ / ↓')], action: 'Value ±16' },
						{ keys: [key(SHIFT, 'Drag knob')], action: 'Fine adjust' },
						{ keys: ['Double-click'], action: 'Default value' },
						{ keys: ['Enter'], action: 'Default value (on focus)' },
						{ keys: [key(SHIFT, 'Click'), '='], action: 'Type a value (Hz, ms, note, …)' },
						{ keys: ['L'], action: 'Assign last received MIDI CC' },
					],
				},
				{
					title: 'Parameter Pages',
					rows: [
						{ keys: ['Drag cell', key(ALT, 'Drag')], action: 'Drop to assign' },
						{ keys: ['Right-click'], action: 'Assign all (via menu)' },
					],
				},
				{
					title: 'Morph Groups',
					rows: [
						{ keys: [key(CMD_CTRL, 'Click')], action: '(De)assign to active group' },
						{ keys: [key(CMD_CTRL, 'Drag')], action: 'Set morph range' },
						{ keys: [key(CMD_CTRL, '↑'), key(CMD_CTRL, '↓')], action: 'Nudge morph range' },
						{ keys: [key(ALT, '1–8')], action: 'Select active group' },
						{ keys: [key(CMD_CTRL, '↵')], action: '(De)assign selected param to active group' },
					],
				},
				{
					title: 'Overlays (hold key)',
					rows: [
						{ keys: ['F5'], action: 'Parameter values' },
						{ keys: ['F6'], action: 'Morph group assignments' },
						{ keys: ['F7'], action: 'Parameter Pages assignments' },
						{ keys: ['F8'], action: 'Midi CC assignments' },
						{ keys: [key(CTRL, 'F8')], action: 'Values as Midi CC values' },
						{ keys: ['Morph knob'], action: 'Morph ranges of that group' },
					],
				},
			],
		},
	]);
</script>
