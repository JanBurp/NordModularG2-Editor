<template>
	<div class="flex flex-col gap-1" data-hint-bounds>
		<Collapsible title="Editor Options" :model-value="isOpen('Editor Settings')" @update:model-value="onToggle('Editor Settings', $event)">
			<div class="flex flex-col gap-1">
				<p class="settings-subheader">Styling:</p>
				<SettingsRow :label="L.editorTheme">
					<BtnGroup
						:model-value="settings.theme"
						variant="variation"
						:options="THEME_OPTIONS"
						@update:model-value="settings.setTheme($event as ThemeMode)"
					/>
				</SettingsRow>
				<SettingsRow :label="L.canvasBackground">
					<div class="flex items-center gap-1">
						<div class="w-6 h-6 border border-line-default rounded" :style="bgPreviewStyle" />
						<Button variant="default" size="xs" title="Choose the patch canvas background" @click="openContextMenu($event, backgroundMenuItems())">
							Choose…
						</Button>
					</div>
				</SettingsRow>
				<SettingsRow :label="L.moduleBevel">
					<Slider
						:model-value="settings.moduleBevel"
						:min="0"
						:max="DEFAULT_MODULE_BEVEL * 3"
						:step="1"
						@update:model-value="settings.setModuleBevel($event)"
					/>
				</SettingsRow>
				<SettingsRow :label="L.moduleCornerRadius">
					<Slider
						:model-value="settings.moduleCornerRadius"
						:min="0"
						:max="MAX_MODULE_CORNER_RADIUS"
						:step="1"
						@update:model-value="settings.setModuleCornerRadius($event)"
					/>
				</SettingsRow>
				<SettingsRow :label="L.showModuleGraphics">
					<CheckBox :model-value="settings.showModuleGraphics" @update:model-value="settings.setShowModuleGraphics($event)" />
					<span class="text-xs text-content-secondary">Lines and symbols</span>
				</SettingsRow>
				<SettingsRow label="Control Style">
					<Select
						:model-value="settings.controlStyle"
						:options="CONTROL_STYLE_OPTIONS"
						@update:model-value="settings.setControlStyle($event as ControlStyle)"
					/>
				</SettingsRow>

				<p class="settings-subheader">Knob control:</p>
				<SettingsRow label="Knob Mode">
					<BtnGroup
						:model-value="settings.knobMode"
						variant="variation"
						:options="KNOB_MODE_OPTIONS"
						@update:model-value="settings.setKnobMode($event as KnobMode)"
					/>
				</SettingsRow>
				<SettingsRow label="Sensitivity">
					<Slider
						:model-value="settings.knobSensitivity"
						:min="0.1"
						:max="4"
						:step="0.01"
						@update:model-value="settings.setKnobSensitivity($event)"
					/>
				</SettingsRow>
				<SettingsRow label="Return cursor after drag">
					<CheckBox :model-value="settings.knobReturnCursor" @update:model-value="settings.setKnobReturnCursor($event)" />
				</SettingsRow>
				<SettingsRow label="Focus on hover">
					<CheckBox :model-value="settings.hoverKeyTarget" @update:model-value="settings.setHoverKeyTarget($event)" />
				</SettingsRow>
				<p class="settings-subheader">Mouse Wheel control:</p>
				<SettingsRow label="Wheel Sensitivity">
					<Slider
						:model-value="settings.wheelSensitivity"
						:min="0.25"
						:max="4"
						:step="0.25"
						@update:model-value="settings.setWheelSensitivity($event)"
					/>
				</SettingsRow>
				<SettingsRow label="Reverse Wheel">
					<CheckBox :model-value="settings.wheelReverse" @update:model-value="settings.setWheelReverse($event)" />
				</SettingsRow>
				<SettingsRow label="Prevent wheel scroll">
					<CheckBox :model-value="settings.wheelPreventScroll" @update:model-value="settings.setWheelPreventScroll($event)" />
				</SettingsRow>

				<p class="settings-subheader">Cable rendering:</p>
				<SettingsRow :label="L.cableGravity">
					<Slider
						:model-value="toPercent(settings.cableGravity, CABLE_GRAVITY_MAX)"
						:min="0"
						:max="100"
						:step="1"
						@update:model-value="settings.setCableGravity(fromPercent($event, CABLE_GRAVITY_MAX))"
					/>
				</SettingsRow>
				<SettingsRow :label="L.cableOpacity">
					<Slider :model-value="settings.cableOpacity" :min="0" :max="100" :step="1" @update:model-value="settings.setCableOpacity($event)" />
				</SettingsRow>
				<SettingsRow :label="L.cableThickness">
					<Slider
						:model-value="toPercent(settings.cableThickness, CABLE_THICKNESS_MAX)"
						:min="0"
						:max="100"
						:step="1"
						@update:model-value="settings.setCableThickness(fromPercent($event, CABLE_THICKNESS_MAX))"
					/>
				</SettingsRow>
				<SettingsRow :label="L.cableStyle">
					<BtnGroup
						:model-value="settings.cableStyle"
						variant="variation"
						:options="CABLE_STYLE_OPTIONS"
						@update:model-value="settings.setCableStyle($event as CableStyle)"
					/>
				</SettingsRow>

				<p class="settings-subheader">Cable connecting:</p>
				<SettingsRow :label="L.cableMagneticRadius">
					<Slider
						:model-value="settings.cableMagneticRadius"
						:min="0"
						:max="100"
						:step="1"
						@update:model-value="settings.setCableMagneticRadius($event)"
					/>
				</SettingsRow>
				<SettingsRow :label="L.cableConnectMode">
					<BtnGroup
						:model-value="settings.cableConnectMode"
						variant="variation"
						:options="CABLE_CONNECT_MODE_OPTIONS"
						@update:model-value="settings.setCableConnectMode($event as CableConnectMode)"
					/>
				</SettingsRow>
				<SettingsRow :label="L.autoSuggestCable">
					<CheckBox :model-value="settings.autoSuggestCable" @update:model-value="settings.setAutoSuggestCable($event)" />
				</SettingsRow>

				<p class="settings-subheader">Others:</p>
				<SettingsRow :label="L.editorDimUnusedModules">
					<CheckBox :model-value="settings.dimUnusedModules" @update:model-value="settings.setDimUnusedModules($event)" />
				</SettingsRow>
				<SettingsRow :label="L.editorShowGraphCursor">
					<CheckBox :model-value="settings.showGraphCursor" @update:model-value="settings.setShowGraphCursor($event)" />
					<span class="text-xs text-content-secondary">LFO, Env and Operator graphs</span>
				</SettingsRow>
				<SettingsRow :label="L.editorHiddenModules">
					<CheckBox :model-value="settings.hidden_modules" @update:model-value="settings.setHiddenModules($event)" />
					<span class="text-xs text-content-secondary">Driver and Resonator, in Filter</span>
				</SettingsRow>

				<p class="settings-subheader">Bank Organizer:</p>
				<!-- Temporary Storage folder: the default lives in the app's data folder -->
				<SettingsRow :label="L.editorStorageFolder">
					<div class="flex items-center gap-1 min-w-0">
						<span class="truncate text-xs text-content-primary" :title="browser.storageDir">{{ storageFolderName }}</span>
						<Button variant="default" size="xs" title="Choose another folder" @click="chooseStorageFolder">Choose…</Button>
						<Button v-if="settings.storageFolder" variant="default" size="xs" title="Back to the default folder" @click="setStorageFolder('')">
							Default
						</Button>
					</div>
				</SettingsRow>

				<p class="settings-subheader">Library:</p>
				<!-- Library folder: the default lives in the app's data folder -->
				<SettingsRow :label="L.editorLibraryFolder">
					<div class="flex items-center gap-1 min-w-0">
						<span class="truncate text-xs text-content-primary" :title="settings.libraryFolder || 'library in the app data folder'">{{
							libraryFolderName
						}}</span>
						<Button variant="default" size="xs" title="Choose another folder" @click="library.chooseFolder">Choose…</Button>
						<Button v-if="settings.libraryFolder" variant="default" size="xs" title="Back to the default folder" @click="library.setFolder('')">
							Default
						</Button>
					</div>
				</SettingsRow>
			</div>
		</Collapsible>
		<Collapsible title="Editor MIDI Control" :model-value="isOpen('MIDI Settings')" @update:model-value="onToggle('MIDI Settings', $event)">
			<MidiSettings />
		</Collapsible>
		<Collapsible
			v-if="device.connected"
			title="Synth Settings"
			:model-value="isOpen('Synth Settings')"
			@update:model-value="onToggle('Synth Settings', $event)"
		>
			<div class="flex flex-col gap-1">
				<SettingsRow :label="L.synthName">
					<TextInput :model-value="device.device?.synthName ?? ''" @update:model-value="device.setSynthName($event)" />
				</SettingsRow>

				<SettingsRow label="Memory Protect">
					<CheckBox :model-value="device.device?.memProtect ?? false" @update:model-value="device.setMemProtect($event)" />
				</SettingsRow>
				<SettingsRow label="Memory used">
					<FlashMemoryMeter :label="false" />
				</SettingsRow>

				<p class="settings-subheader">MIDI Channels:</p>
				<SettingsRow v-for="slot in MIDI_SLOTS" :key="slot.key" :label="slot.label">
					<div class="flex items-center gap-2">
						<NumberInput
							:model-value="midiChannelDisplay(slot.key)"
							:min="1"
							:max="16"
							:disabled="isMidiOff(slot.key)"
							class="w-16"
							@update:model-value="device.setMidiSlot(slot.key, $event)"
						/>
						<CheckBox :model-value="isMidiOff(slot.key)" @update:model-value="setMidiOff(slot.key, $event)" />
						<span class="text-xs text-content-secondary">Off</span>
					</div>
				</SettingsRow>

				<p class="settings-subheader">MIDI Settings</p>
				<SettingsRow :label="L.midiLocal">
					<CheckBox :model-value="device.device?.midi.local ?? false" @update:model-value="device.setMidiLocal($event)" />
				</SettingsRow>
				<SettingsRow label="Clock">
					<BtnGroup :model-value="clockValue" variant="variation" :options="OFF_SEND_RECV_BOTH" @update:model-value="setClock(Number($event))" />
				</SettingsRow>
				<SettingsRow :label="L.midiPrgCh">
					<BtnGroup
						variant="variation"
						:model-value="device.device?.midi.prgch ?? 0"
						:options="OFF_SEND_RECV_BOTH"
						@update:model-value="device.setMidiPrgCh(Number($event))"
					/>
				</SettingsRow>
				<SettingsRow label="CC">
					<BtnGroup :model-value="ccValue" variant="variation" :options="OFF_SEND_RECV_BOTH" @update:model-value="setCC(Number($event))" />
				</SettingsRow>
				<SettingsRow :label="L.midiSysex">
					<div class="flex items-center gap-2">
						<NumberInput
							:model-value="sysex.display()"
							:min="1"
							:max="16"
							:disabled="sysex.isOff()"
							class="w-16"
							@update:model-value="device.setMidiSysex($event)"
						/>
						<CheckBox :model-value="sysex.isOff()" @update:model-value="sysex.setOff($event)" />
						<span class="text-xs text-content-secondary">All</span>
					</div>
				</SettingsRow>

				<SettingsRowDuo label="Tuning" label1="Semi" label2="Cents">
					<template #first>
						<NumberInput
							:model-value="device.device?.tuning.semi ?? 0"
							:min="-6"
							:max="6"
							class="w-16"
							@update:model-value="device.setTuningSemi($event)"
						/>
					</template>
					<template #second>
						<NumberInput
							:model-value="device.device?.tuning.cent ?? 0"
							:min="-100"
							:max="100"
							class="w-16"
							@update:model-value="device.setTuningCent($event)"
						/>
					</template>
				</SettingsRowDuo>
				<SettingsRowDuo label="Pedal" label1="Polarity" label2="Gain">
					<template #first>
						<CheckBox :model-value="device.device?.pedal.polarity ?? false" @update:model-value="device.setPedalPolarity($event)" />
					</template>
					<template #second>
						<NumberInput
							:model-value="device.device?.pedal.gain ?? 0"
							:min="0"
							:max="32"
							class="w-16"
							@update:model-value="device.setPedalGain($event)"
						/>
					</template>
				</SettingsRowDuo>
				<SettingsRow label="Global Oct.">
					<BtnGroup
						:model-value="device.device?.globalOctaveShift ?? 0"
						variant="variation"
						:options="[
							{ label: '-2', value: -2 },
							{ label: '-1', value: -1 },
							{ label: '0', value: 0 },
							{ label: '+1', value: 1 },
							{ label: '+2', value: 2 },
						]"
						@update:model-value="device.setGlobalOctaveShift(Number($event))"
					/>
				</SettingsRow>
				<SettingsRow label="Active">
					<CheckBox :model-value="device.device?.globalOctaveShiftActive ?? false" @update:model-value="device.setGlobalOctaveShiftActive($event)" />
				</SettingsRow>
			</div>
		</Collapsible>

		<Collapsible
			v-if="device.device || anyPatchLoaded"
			title="Performance Settings"
			:model-value="isOpen('Performance Settings')"
			@update:model-value="onToggle('Performance Settings', $event)"
		>
			<div class="flex flex-col gap-1">
				<SettingsRow :label="L.perfName">
					<TextInput
						:model-value="device.device?.performance?.name ?? ''"
						maxlength="16"
						:debounce="500"
						@update:model-value="device.setPerfName($event)"
						:disabled="!device.isHardwarePerformanceMode"
					/>
				</SettingsRow>
				<SettingsRow :label="L.bpm">
					<NumberInput :model-value="device.bpm" :min="30" :max="240" class="w-16" @update:model-value="device.setBpm($event)" />
				</SettingsRow>
				<SettingsRow :label="L.clockRunning">
					<CheckBox :model-value="device.clockRunning" @update:model-value="device.setClockRunning($event)" />
				</SettingsRow>
				<SettingsRow :label="L.rangeEnable">
					<CheckBox :model-value="device.device?.performance?.rangeEnable ?? false" @update:model-value="device.setRangeEnable($event)" />
				</SettingsRow>

				<p class="settings-subheader">Slot Info:</p>
				<div
					class="grid text-xs text-content-muted mb-0.5 px-0.5"
					style="grid-template-columns: 1.25rem 3rem 1fr 1fr 1fr 1.75rem 1.75rem; gap: 0.25rem"
				>
					<span></span>
					<span class="text-center">{{ L.slotActive }}</span>
					<span class="text-center">{{ L.slotKey }}</span>
					<span class="text-center">{{ L.slotHold }}</span>
					<span class="text-center">{{ L.slotRangeLower }}</span>
					<span class="text-center">{{ L.slotRangeUpper }}</span>
				</div>
				<div
					v-for="slot in SLOT_LABELS"
					:key="slot"
					class="grid items-center text-xs px-0.5 py-0.5"
					style="grid-template-columns: 1.25rem 3rem 1fr 1fr 1fr 1.75rem 1.75rem; gap: 0.25rem"
				>
					<span class="text-content-secondary font-medium">{{ slot }}</span>
					<span class="flex justify-center">
						<CheckBox :model-value="slotEntry(slot)?.active ?? false" @update:model-value="device.toggleSlotActive(slot)" />
					</span>
					<span class="flex justify-center">
						<CheckBox :model-value="slotEntry(slot)?.key ?? false" @update:model-value="device.toggleSlotKey(slot)" />
					</span>
					<span class="flex justify-center">
						<CheckBox :model-value="slotEntry(slot)?.hold ?? false" @update:model-value="device.setSlotHold(slot, $event)" />
					</span>
					<NumberInput
						:model-value="slotEntry(slot)?.range?.lower ?? 0"
						:min="0"
						:max="127"
						:midi-note="true"
						class="px-0 min-w-14"
						@update:model-value="device.setSlotRangeLower(slot, $event)"
					/>
					<NumberInput
						:model-value="slotEntry(slot)?.range?.upper ?? 127"
						:min="0"
						:max="127"
						:midi-note="true"
						class="px-0 min-w-14"
						@update:model-value="device.setSlotRangeUpper(slot, $event)"
					/>
				</div>
			</div>
		</Collapsible>

		<Collapsible
			v-if="currentPatch"
			title="Patch Settings"
			:model-value="isOpen('Patch Settings')"
			@update:model-value="onToggle('Patch Settings', $event)"
		>
			<div class="flex flex-col gap-1">
				<SettingsRow :label="L.patchName">
					<TextInput
						:model-value="slotsStore.getPatchName(uiStore.slotInFocus)"
						maxlength="16"
						:debounce="500"
						@update:model-value="slotsStore.setPatchName($event)"
					/>
				</SettingsRow>
				<SettingsRow :label="L.patchCategory">
					<Select v-model="selectedCategory" :options="soundCategories" />
				</SettingsRow>

				<template v-for="group in PATCH_PARAM_GROUPS" :key="group.header">
					<div class="settings-subheader flex items-center" @contextmenu="onPatchSettingsContextMenu($event, group.header, groupKeys(group))">
						<span class="w-20">{{ group.header }}</span>
						<CheckBox
							class="ml-px"
							v-if="group.toggleKey"
							:model-value="!!patchParam(group.toggleKey)"
							v-on="patchHints[group.toggleKey].on"
							@update:model-value="setPatchParam(group.toggleKey!, $event ? 1 : 0)"
						/>
					</div>
					<SettingsRow
						v-for="param in group.params"
						:key="param.key"
						:label="param.label"
						@contextmenu="onPatchSettingsContextMenu($event, `${group.header} ${param.label}`, [param.key])"
					>
						<BtnGroup
							v-if="param.btnOptions"
							:model-value="patchParam(param.key)"
							variant="variation"
							:options="param.btnOptions"
							v-on="patchHints[param.key].on"
							@update:model-value="setPatchParam(param.key, Number($event))"
							@btn-contextmenu="(_, e) => onPatchSettingsContextMenu(e, `${group.header} ${param.label}`, [param.key])"
						/>
						<NumberInput
							v-else
							:model-value="patchParam(param.key)"
							class="w-16"
							v-on="patchHints[param.key].on"
							@update:model-value="setPatchParam(param.key, $event)"
						/>
					</SettingsRow>
				</template>
			</div>
		</Collapsible>
	</div>
</template>

<script setup lang="ts">
	import { computed, onMounted, ref, watch } from 'vue';
	import { makeOffMemory } from '@/composables/useOffMemory';
	import Collapsible from '@/components/common/Collapsible.vue';
	import Slider from '@/components/common/Slider.vue';
	import SettingsRow from '@/components/common/SettingsRow.vue';
	import SettingsRowDuo from '@/components/common/SettingsRowDuo.vue';
	import TextInput from '@/components/common/TextInput.vue';
	import NumberInput from '@/components/common/NumberInput.vue';
	import CheckBox from '@/components/common/CheckBox.vue';
	import Select from '@/components/common/Select.vue';
	import FlashMemoryMeter from '@/components/common/FlashMemoryMeter.vue';
	import MidiSettings from './MidiSettings.vue';
	import BtnGroup from '@/components/toolbar/BtnGroup.vue';
	import Button from '@/components/toolbar/Button.vue';
	import { useBrowserStore } from '@/store/browser';
	import { useLibrary } from '@/composables/useLibrary';
	import { useDeviceStore } from '@/store/device';
	import {
		useSettingsStore,
		DEFAULT_MODULE_BEVEL,
		MAX_MODULE_CORNER_RADIUS,
		type ThemeMode,
		type KnobMode,
		type ControlStyle,
		type SettingsSection,
		type CableConnectMode,
		type CableStyle,
	} from '@/store/settings';
	import { useSlotsStore } from '@/store/slots';
	import { useUiStore } from '@/store/ui';
	import { SLOT_LABELS, SETTINGS_LABELS, SOUND_CATEGORIES as soundCategories } from '@/constants';
	import type { SlotLabel } from '@/types';
	import { PATCH_PARAM_KEYS, type PatchParamVariation } from '@/types/patch';
	import { TOOLBAR_HINT, useToolbarValueHint } from '@/composables/useValueHint';
	import { useContextMenu } from '@/composables/useContextMenu';
	import { useCanvasBackground } from '@/composables/useCanvasBackground';
	import { buildCopyToVariationsItem } from '@/composables/useCopyToVariations';
	import { copyPatchParams } from '@/store/slotHelpers';
	import { baseName } from '@/utils/path';

	const L = SETTINGS_LABELS;

	// Cable sliders show 0-100 whatever the internal range is (cosmetic only).
	const CABLE_GRAVITY_MAX = 200;
	const CABLE_THICKNESS_MAX = 3;
	const toPercent = (value: number, max: number) => Math.round((value / max) * 100);
	const fromPercent = (percent: number, max: number) => (percent / 100) * max;

	const device = useDeviceStore();
	const settings = useSettingsStore();
	const browser = useBrowserStore();
	const { previewStyle: bgPreviewStyle, menuItems: backgroundMenuItems } = useCanvasBackground();

	// Bank Organizer's Temporary Storage folder: the default (app data) or a chosen one.
	const storageFolderName = computed(() => (settings.storageFolder ? baseName(settings.storageFolder) : 'Default (app data)'));
	async function setStorageFolder(folder: string) {
		settings.setStorageFolder(folder);
		await browser.loadStorage(); // re-points the folder watcher and reloads the list
	}
	async function chooseStorageFolder() {
		const result = await window.electronAPI.patches.setFolder();
		if (result.success && result.folder) await setStorageFolder(result.folder);
	}
	onMounted(() => browser.loadStorage()); // fills browser.storageDir for the folder's tooltip

	// Library pane's folder: the default (app data) or a chosen one.
	const library = useLibrary();
	const libraryFolderName = computed(() => (settings.libraryFolder ? baseName(settings.libraryFolder) : 'Default (app data)'));
	const slotsStore = useSlotsStore();
	const uiStore = useUiStore();

	const currentPatch = computed(() => slotsStore.getPatchForSlot(uiStore.slotInFocus));
	const anyPatchLoaded = computed(() => SLOT_LABELS.some((slot) => !!slotsStore.getPatchForSlot(slot as SlotLabel)));

	const activeSection = computed(() => {
		if (settings.settingsSection) return settings.settingsSection;
		if (currentPatch.value) return 'Patch Settings';
		if (device.connected) return 'Synth Settings';
		return 'Editor Settings';
	});

	const openSections = ref(new Set([activeSection.value]));

	watch([() => settings.rightPaneTab, () => settings.showRightPane, () => settings.settingsSection], ([tab, show]) => {
		if (tab === 'settings' && show) openSections.value = new Set([activeSection.value]);
	});

	function isOpen(section: SettingsSection) {
		return openSections.value.has(section);
	}
	function onToggle(section: SettingsSection, v: boolean) {
		openSections.value = v ? new Set([section]) : new Set();
		// Remembered (persisted), so the pane reopens on it, also after a restart.
		if (v) settings.settingsSection = section;
	}

	const selectedCategory = computed({
		get: () => (currentPatch.value as any)?.description?.category ?? 0,
		set: (cat: number) => {
			const desc = (currentPatch.value as any)?.description;
			if (desc) {
				slotsStore.setPatchDescriptionField('category', cat);
				slotsStore.setPatchDescription();
			}
		},
	});

	const MIDI_SLOTS: { key: 'A' | 'B' | 'C' | 'D' | 'global'; label: string }[] = [
		{ key: 'A', label: L.midiSlotA },
		{ key: 'B', label: L.midiSlotB },
		{ key: 'C', label: L.midiSlotC },
		{ key: 'D', label: L.midiSlotD },
		{ key: 'global', label: L.midiGlobal },
	];

	type BtnOpt = { label: string; value: number };
	const PATCH_PARAM_GROUPS: {
		header: string;
		toggleKey?: keyof PatchParamVariation;
		params: { key: keyof PatchParamVariation; label: string; btnOptions?: BtnOpt[] }[];
	}[] = [
		{
			header: 'Arpeggiator',
			toggleKey: 'arpeggiator',
			params: [
				{
					key: 'arpTime',
					label: 'Time',
					btnOptions: [
						{ label: '1/8', value: 0 },
						{ label: '1/8T', value: 1 },
						{ label: '1/16', value: 2 },
						{ label: '1/16T', value: 3 },
					],
				},
				{
					key: 'arpType',
					label: 'Mode',
					btnOptions: [
						{ label: 'Up', value: 0 },
						{ label: 'Dn', value: 1 },
						{ label: 'Up/Dn', value: 2 },
						{ label: 'Rnd', value: 3 },
					],
				},
				{
					key: 'octaves',
					label: 'Octaves',
					btnOptions: [
						{ label: '1', value: 0 },
						{ label: '2', value: 1 },
						{ label: '3', value: 2 },
						{ label: '4', value: 3 },
					],
				},
			],
		},
		{
			header: 'Vibrato',
			params: [
				{
					key: 'vibrato',
					label: 'Source',
					btnOptions: [
						{ label: 'Off', value: 0 },
						{ label: 'AfTch', value: 1 },
						{ label: 'Wheel', value: 2 },
					],
				},
				{ key: 'cents', label: 'Rate' },
			],
		},
		{
			header: 'Glide',
			params: [
				{
					key: 'glide',
					label: 'Type',
					btnOptions: [
						{ label: 'Off', value: 0 },
						{ label: 'Normal', value: 1 },
						{ label: 'Auto', value: 2 },
					],
				},
				{ key: 'glideTime', label: 'Time' },
			],
		},
		{ header: 'Bend', toggleKey: 'bend', params: [{ key: 'semi', label: 'Semitones' }] },
		{
			header: 'Octave Shift',
			params: [
				{
					key: 'octaveShift',
					label: 'Shift',
					btnOptions: [
						{ label: '-2', value: 0 },
						{ label: '-1', value: 1 },
						{ label: '0', value: 2 },
						{ label: '+1', value: 3 },
						{ label: '+2', value: 4 },
					],
				},
			],
		},
	];

	const THEME_OPTIONS = [
		{ label: 'System', value: 'system' },
		{ label: 'Light', value: 'light' },
		{ label: 'Dark', value: 'dark' },
	];

	const CONTROL_STYLE_OPTIONS = [
		{ name: 'Classic', id: 'classic' },
		{ name: 'Indented', id: 'indented' },
		{ name: 'Flat', id: 'flat' },
		{ name: 'Dot', id: 'dot' },
	];

	const KNOB_MODE_OPTIONS = [
		{ label: 'Vert', value: 'vertical' },
		{ label: 'Horz', value: 'horizontal' },
		{ label: 'Circular', value: 'circular' },
	];

	const CABLE_STYLE_OPTIONS = [
		{ label: '3D', value: '3d' },
		{ label: 'Outline', value: 'outline' },
		{ label: 'Flat', value: 'flat' },
	];

	const CABLE_CONNECT_MODE_OPTIONS = [
		{ label: 'Drag', value: 'drag' },
		{ label: 'Click', value: 'click' },
	];

	const OFF_SEND_RECV_BOTH = [
		{ label: 'Off', value: 0 },
		{ label: 'Send', value: 1 },
		{ label: 'Recv', value: 2 },
		{ label: 'Both', value: 3 },
	];

	type MidiKey = 'A' | 'B' | 'C' | 'D' | 'global';
	const midiSlots = Object.fromEntries(
		MIDI_SLOTS.map(({ key }) => [
			key,
			makeOffMemory(
				() => device.device?.midi.slots[key] ?? 1,
				(v) => device.setMidiSlot(key, v),
			),
		]),
	) as Record<MidiKey, ReturnType<typeof makeOffMemory>>;

	function isMidiOff(key: MidiKey) {
		return midiSlots[key].isOff();
	}
	function midiChannelDisplay(key: MidiKey) {
		return midiSlots[key].display();
	}
	function setMidiOff(key: MidiKey, off: boolean) {
		midiSlots[key].setOff(off);
	}

	const sysex = makeOffMemory(
		() => device.device?.midi.sysex ?? 1,
		(v) => device.setMidiSysex(v),
	);

	const clockValue = computed(() => (device.device?.midi.clkse ? 1 : 0) + (device.device?.midi.clkre ? 2 : 0));
	function setClock(value: number) {
		device.setMidiClkSend(!!(value & 1));
		device.setMidiClkReceive(!!(value & 2));
	}

	const ccValue = computed(() => (device.device?.midi.ctrlsSend ? 1 : 0) + (device.device?.midi.ctrlsRecv ? 2 : 0));
	function setCC(value: number) {
		device.setMidiCtrlsSend(!!(value & 1));
		device.setMidiCtrlsRecv(!!(value & 2));
	}

	function slotEntry(slot: SlotLabel) {
		return device.device?.slots.find((s) => s.slot === slot);
	}

	function patchParam(key: keyof PatchParamVariation): number {
		const val = slotsStore.slots[uiStore.slotInFocus]?.variations?.[uiStore.variation]?.patch?.[key];
		return typeof val === 'number' ? val : 0;
	}

	// Value hints, as on the official Patch Settings window's controls: the selected option, On/Off
	// for a section toggle, else the number.
	const toolbarHint = useToolbarValueHint();
	type HintedParam = { key: keyof PatchParamVariation; btnOptions?: BtnOpt[]; toggle?: boolean };
	const patchHints = Object.fromEntries(
		PATCH_PARAM_GROUPS.flatMap((g): HintedParam[] => [...(g.toggleKey ? [{ key: g.toggleKey, toggle: true }] : []), ...g.params]).map((p) => [
			p.key,
			toolbarHint(TOOLBAR_HINT.patchSettings, PATCH_PARAM_KEYS.indexOf(p.key), () => {
				const v = patchParam(p.key);
				if (p.toggle) return v ? 'On' : 'Off';
				return p.btnOptions?.find((o) => o.value === v)?.label ?? String(v);
			}),
		]),
	) as Record<keyof PatchParamVariation, ReturnType<typeof toolbarHint>>;
	function setPatchParam(key: keyof PatchParamVariation, value: number) {
		slotsStore.setPatchParam(uiStore.variation, key, value);
		patchHints[key].changed();
	}

	// Copy to Variations: the right-clicked setting or section, or all patch settings (Patch Level included).
	type PatchParamGroup = (typeof PATCH_PARAM_GROUPS)[number];
	const groupKeys = (g: PatchParamGroup) => [...(g.toggleKey ? [g.toggleKey] : []), ...g.params.map((p) => p.key)];
	const { open: openContextMenu } = useContextMenu();
	function onPatchSettingsContextMenu(e: MouseEvent, name: string, keys: (keyof PatchParamVariation)[]) {
		openContextMenu(e, [
			buildCopyToVariationsItem(`Copy ${name} to Variations`, copyPatchParams(keys)),
			buildCopyToVariationsItem('Copy All Patch Settings to Variations', copyPatchParams(PATCH_PARAM_KEYS)),
		]);
	}
</script>
