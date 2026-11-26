<template>
	<!-- Two rows: Find (scopes, result, hint, close), then Replace (Prev/Next, Replace, Replace All) -->
	<ToolBar data-search-replace @keydown.esc.stop="clearInputs" @focusin="focused = true" @focusout="focused = false">
		<ToolBarLabel class="w-13">Find:</ToolBarLabel>
		<TextInput
			ref="findInput"
			v-model="term"
			class="w-40!"
			:class="{ 'border-red-500!': regexError }"
			:title="regexError ?? FIND_TITLE"
			:placeholder="findPlaceholder"
			data-testid="search-term"
			@keydown.enter.prevent="$event.shiftKey ? prev() : next()"
			@keydown.tab.exact.prevent="focusInput(replaceInput)"
		/>
		<Button variant="toggle" size="xs" :active="caseSensitive" title="Match case" @click="caseSensitive = !caseSensitive">Aa</Button>
		<Button variant="toggle" size="xs" :active="regex" title="Regular expression" @click="regex = !regex">.*</Button>
		<Button
			v-for="(t, kind) in SCOPES"
			:key="kind"
			variant="toggle"
			size="xs"
			:active="include[kind]"
			:title="t.title"
			@click="include[kind] = !include[kind]"
		>
			{{ t.label }}
		</Button>

		<ToolBarDivider />

		<span v-if="term && !regexError" class="text-xs text-content-secondary whitespace-pre" :title="countTitle" data-testid="search-count">{{
			countText
		}}</span>
		<Button
			variant="default"
			size="xs"
			class="ml-auto w-5 h-5! px-0!"
			title="Close"
			data-testid="search-close"
			@click="settingsStore.toggleSearchReplace()"
		>
			<Icon name="close" class="w-2.5 h-2.5" />
		</Button>

		<div class="basis-full h-0"></div>

		<ToolBarLabel class="w-13">Replace:</ToolBarLabel>
		<TextInput
			ref="replaceInput"
			v-model="replacement"
			class="w-40!"
			:placeholder="replacePlaceholder"
			:title="REPLACE_TITLE + (regex ? '\n$1, $2… insert capture groups' : '')"
			data-testid="search-replacement"
			@keydown.enter.prevent="replaceCurrent"
			@keydown.shift.tab.exact.prevent="focusInput(findInput)"
		/>
		<Button variant="default" size="xs" title="Previous match (⇧Enter)" :disabled="!matches.length" @click="prev">▲</Button>
		<Button variant="default" size="xs" title="Next match (Enter)" :disabled="!matches.length" @click="next">▼</Button>
		<Button variant="default" title="Replace the current match (Enter)" :disabled="!current" @click="replaceCurrent">Replace</Button>
		<Button variant="default" :disabled="!matches.length" data-testid="search-replace-all" @click="replaceAll">Replace All</Button>
		<span v-if="hint" class="ml-auto text-xs text-content-secondary" data-testid="search-hint">{{ hint }}</span>
	</ToolBar>
</template>

<script setup lang="ts">
	import { computed, onMounted, onUnmounted, ref } from 'vue';
	import ToolBar from './ToolBar.vue';
	import ToolBarLabel from './ToolBarLabel.vue';
	import ToolBarDivider from './ToolBarDivider.vue';
	import Button from './Button.vue';
	import TextInput from '../common/TextInput.vue';
	import Icon from '../common/Icon.vue';
	import { useSearchReplace } from '@/composables/useSearchReplace';
	import { useSettingsStore } from '@/store/settings';

	const SCOPES = {
		module: { label: 'Modules (name)', title: 'Search module names' },
		type: { label: 'Modules (type)', title: 'Search module types' },
		value: { label: 'Params', title: 'Search parameter names' },
		param: { label: 'Labels', title: 'Search switch parameter labels' },
		morph: { label: 'Morph', title: 'Search Morph Group labels' },
	} as const;
	const FIND_TITLE = [
		'Module names and types, parameter names, switch labels and Morph Group labels (as switched on).',
		'Parameter filters (search parameters only):',
		'  =440Hz  >1kHz  <=-6dB  =Saw  !=Off   shown value in the current variation (=, !=, <, >, <=, >=)',
		'  >#64  =#0   raw value (0-127)',
		'  morph:  morph:Wheel   assigned to a Morph Group',
		'  knob:  knob:1A1   on a Parameter Pages knob (bank, page, knob)',
		'  cc:  cc:7   assigned to a MIDI CC',
		'  free:   not assigned',
		'Examples: Cutoff >1kHz   Attack >#64   Wave =Saw',
		'Combine (spaces around & and |):',
		'  A | B   either',
		'  A & B   both in one module; the last part is found: OscB & Freq >1kHz',
		'  !A   a module without A: Osc & !Noise',
		'  type:A  name:A   module types / names, whatever the scope buttons: type:Osc & Freq',
	].join('\n');
	const REPLACE_TITLE = [
		'Names: {n} numbers the matches (Osc{n} → Osc1, Osc2…)',
		'Parameters: a shown value (440Hz, -6dB, Saw), a change (+=1, -=3dB),',
		'  or raw (#64) and raw steps (#+=10, #-=5)',
	].join('\n');
	const {
		term,
		replacement,
		caseSensitive,
		regex,
		include,
		regexError,
		matches,
		current,
		counts,
		next,
		prev,
		replaceCurrent,
		replaceAll,
		foundModuleCount,
		kinds,
	} = useSearchReplace();
	const settingsStore = useSettingsStore();

	// Placeholders follow the scope buttons: what Find searches, what Replace accepts.
	const FIND_WORDS = { module: 'name', param: 'label', morph: 'morph', type: 'type', value: 'param' } as const;
	const findPlaceholder = computed(() => {
		const words = kinds.value.map((k) => FIND_WORDS[k]);
		if (words.length === 0) return 'Switch on a scope';
		if (words.length === 1 && words[0] === 'param') return 'Param, e.g. Cutoff >1kHz';
		const text = words.length > 1 ? `${words.slice(0, -1).join(', ')} or ${words.at(-1)}` : words[0];
		return text[0].toUpperCase() + text.slice(1);
	});
	const replacePlaceholder = computed(() => {
		const values = kinds.value.includes('value');
		const names = kinds.value.some((k) => k === 'module' || k === 'param' || k === 'morph');
		if (values && names) return 'Name{n} or value (440Hz)';
		if (values) return 'Value: 440Hz, +=1 or #64';
		if (!names) return '';
		return regex.value ? 'New name: $1 group, {n} number' : 'New name, {n} = number';
	});

	// Only the kinds being searched: "Voice 2/1   FX 1/2   Morph 1", "Voice 2   FX 1" with Labels and Morph off.
	const AREA_KINDS = { module: 'module names', param: 'labels', type: 'types', value: 'parameters' } as const;
	const areaKinds = computed(() => kinds.value.filter((k): k is keyof typeof AREA_KINDS => k in AREA_KINDS));
	const countText = computed(() => {
		const ks = areaKinds.value;
		const parts = ks.length ? [`Voice ${ks.map((k) => counts.value.voice[k]).join('/')}`, `FX ${ks.map((k) => counts.value.fx[k]).join('/')}`] : [];
		if (kinds.value.includes('morph')) parts.push(`Morph ${counts.value.morph}`);
		return parts.join('   ');
	});
	const countTitle = computed(() => `Matches per area: ${areaKinds.value.map((k) => AREA_KINDS[k]).join(' / ')}`);

	// Clue about the found modules being the selection, and where the keys go.
	const focused = ref(false);
	const hint = computed(() => {
		if (!foundModuleCount.value) return '';
		return focused.value
			? 'Found modules are selected. Move the mouse onto the patch to Delete, Copy or Move them.'
			: 'Found modules are selected: Delete, Copy, Move as normal.';
	});

	// Esc: empty Find and Replace; the bar stays open (the menu key toggles it).
	function clearInputs() {
		term.value = '';
		replacement.value = '';
	}

	const findInput = ref<InstanceType<typeof TextInput> | null>(null);
	const replaceInput = ref<InstanceType<typeof TextInput> | null>(null);
	onMounted(() => focusInput(findInput.value));
	// Tab in Find goes straight to Replace, Shift+Tab in Replace back to Find (the buttons in between are skipped).
	const focusInput = (input: InstanceType<typeof TextInput> | null) => (input?.$el as HTMLInputElement | undefined)?.focus();

	// Moving the mouse onto the patch canvas takes the focus out of Find/Replace, keeping the selection of
	// found modules, so Delete (and the other Edit keys) act on them instead of on the input's text.
	function blurOnCanvas(e: PointerEvent) {
		const el = document.activeElement;
		if (el instanceof HTMLElement && el.closest('[data-search-replace]') && (e.target as Element).closest?.('[data-testid^="canvas-"]')) el.blur();
	}
	onMounted(() => document.addEventListener('pointerover', blurOnCanvas));
	onUnmounted(() => document.removeEventListener('pointerover', blurOnCanvas));
</script>
