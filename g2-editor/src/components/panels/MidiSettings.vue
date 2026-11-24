<template>
	<div class="flex flex-col gap-1">
		<p v-if="midiAvailable === false" class="text-xs text-content-secondary">MIDI is not available on this system.</p>

		<Collapsible v-if="mirror" :title="`G2 CC mirror (${synthName})`">
			<template #header>
				<CheckBox :model-value="mirror.enabled" title="Mirror on/off" @update:model-value="mirror.enabled = $event" />
			</template>
			<SettingsRow label="MIDI In">
				<Select :model-value="mirror.inPort" :options="portOptions(midiInputs, mirror.inPort)" @update:model-value="mirror.inPort = String($event)" />
				<span v-if="midiPortErrors[mirror.inPort]" class="text-xs text-red-500 ml-2">{{ midiPortErrors[mirror.inPort] }}</span>
			</SettingsRow>
			<SettingsRow label="MIDI Out">
				<Select
					:model-value="mirror.outPort"
					:options="portOptions(midiOutputs, mirror.outPort)"
					@update:model-value="mirror.outPort = String($event)"
				/>
			</SettingsRow>
			<SettingsRow v-for="slot in SLOT_LABELS" :key="slot" :label="`Channel ${slot}`">
				<Select
					:model-value="mirror.channelOverride[slot] ?? ''"
					:options="channelOptions(slot)"
					@update:model-value="mirror.channelOverride[slot] = $event === '' ? null : Number($event)"
				/>
			</SettingsRow>
			<SettingsRow label="Snapshot">
				<Button
					variant="default"
					size="xs"
					:disabled="!mirror.enabled || !mirror.outPort"
					title="Send every assigned CC's value"
					@click="sendMirrorSnapshot"
				>
					Send
				</Button>
			</SettingsRow>
			<p class="text-xs text-content-secondary">The G2 also sends these CCs on its own MIDI OUT; if both reach the same device, turn one off.</p>
		</Collapsible>

		<Collapsible v-for="profile in midi.profiles" :key="profile.id" :title="profile.name" data-testid="midi-profile">
			<template #header>
				<button class="icon-btn" title="Export this controller to a .g2midi file" aria-label="Export" @click="exportProfile(profile)">
					<Icon name="export" class="w-3.5 h-3.5" />
				</button>
				<button class="icon-btn" title="Remove this controller" aria-label="Remove" @click="midi.removeProfile(profile.id)">
					<Icon name="trash" class="w-3.5 h-3.5" />
				</button>
				<CheckBox :model-value="profile.enabled" title="Controller on/off" @update:model-value="profile.enabled = $event" />
			</template>
			<SettingsRow label="Name">
				<TextInput :model-value="profile.name" @update:model-value="profile.name = $event" />
			</SettingsRow>
			<SettingsRow label="MIDI In">
				<Select
					:model-value="profile.inPort"
					:options="portOptions(midiInputs, profile.inPort)"
					@update:model-value="profile.inPort = String($event)"
				/>
				<span v-if="midiPortErrors[profile.inPort]" class="text-xs text-red-500 ml-2">{{ midiPortErrors[profile.inPort] }}</span>
			</SettingsRow>
			<SettingsRow label="MIDI Out">
				<Select
					:model-value="profile.outPort"
					:options="portOptions(midiOutputs, profile.outPort)"
					@update:model-value="profile.outPort = String($event)"
				/>
			</SettingsRow>
			<SettingsRow label="Play notes">
				<div class="flex items-center gap-2">
					<CheckBox :model-value="profile.noteForward" @update:model-value="profile.noteForward = $event" />
					<span class="text-xs text-content-secondary">on channel</span>
					<NumberInput :model-value="profile.noteChannel" :min="1" :max="16" class="w-14" @update:model-value="profile.noteChannel = $event" />
				</div>
			</SettingsRow>

			<div class="flex items-center mt-2">
				<span class="flex-1 text-xs text-content-secondary">Assignments</span>
				<button
					class="shrink-0 text-content-secondary hover:text-content-primary px-1 cursor-pointer"
					:title="allExpanded(profile) ? 'Collapse All' : 'Expand All'"
					@click="toggleAllGroups(profile)"
				>
					<Icon :name="allExpanded(profile) ? 'chevronDown' : 'chevronRight'" class="w-2.5 h-2.5" />
				</button>
			</div>
			<template v-for="group in groups" :key="group.name">
				<CategoryHeader
					:open="isExpanded(profile, group.name)"
					:label="group.name"
					:count="`${mappedCount(profile, group)}/${group.targets.length}`"
					:data-group="group.name"
					@click="toggleGroup(profile, group.name)"
				/>
				<!-- table-fixed + the same column widths: every group's columns line up -->
				<table v-if="isExpanded(profile, group.name)" class="w-full table-fixed text-xs mb-1">
					<colgroup>
						<col />
						<col class="w-16" />
						<col class="w-16" />
						<col class="w-14" />
						<col class="w-28" />
						<col class="w-5" />
						<col class="w-11" />
					</colgroup>
					<thead>
						<tr class="text-left text-content-secondary">
							<th />
							<th class="font-normal">Type</th>
							<th class="font-normal">CC / Note</th>
							<th class="font-normal">Channel</th>
							<th class="font-normal">Mode</th>
							<th />
							<th />
						</tr>
					</thead>
					<tbody>
						<tr
							v-for="target in group.targets"
							:key="target.id"
							class="border-t border-line-default/40 h-6"
							data-testid="midi-mapping"
							:data-target="target.id"
						>
							<td class="truncate" :title="target.label">{{ target.label }}</td>
							<template v-if="mappingOf(profile, target.id)">
								<td>
									<Select
										:model-value="mappingOf(profile, target.id)!.msg"
										:options="MSG_OPTIONS"
										class="w-full"
										@update:model-value="mappingOf(profile, target.id)!.msg = $event as 'cc' | 'note'"
									/>
								</td>
								<td>
									<NumberInput
										:model-value="mappingOf(profile, target.id)!.number"
										:min="0"
										:max="127"
										class="w-full"
										@update:model-value="mappingOf(profile, target.id)!.number = $event"
									/>
								</td>
								<td>
									<NumberInput
										:model-value="mappingOf(profile, target.id)!.channel"
										:min="1"
										:max="16"
										class="w-full"
										@update:model-value="mappingOf(profile, target.id)!.channel = $event"
									/>
								</td>
								<td>
									<Select
										v-if="target.kind === 'continuous'"
										:model-value="mappingOf(profile, target.id)!.mode"
										:options="MODE_OPTIONS"
										class="w-full"
										@update:model-value="mappingOf(profile, target.id)!.mode = $event as MappingMode"
									/>
								</td>
								<td class="text-center">
									<Icon name="close" class="h-4 text-danger" @click="midi.removeMapping(profile.id, target.id)" />
								</td>
							</template>
							<td v-else colspan="5" />
							<td>
								<!-- flashes while waiting for a control: a fixed label keeps the column width -->
								<Button
									variant="default"
									size="xs"
									:active="isLearning(profile, target.id)"
									:class="{ 'animate-pulse': isLearning(profile, target.id) }"
									title="Learn: move a control on the controller"
									@click="isLearning(profile, target.id) ? midi.cancelLearn() : midi.startLearn(profile.id, target.id)"
								>
									Learn
								</Button>
							</td>
						</tr>
					</tbody>
				</table>
			</template>
		</Collapsible>
		<div class="flex gap-1 px-1">
			<button class="icon-btn" title="Add a controller" aria-label="Add controller" @click="midi.addProfile()">
				<Icon name="plus" class="w-3.5 h-3.5" />
			</button>
			<button
				class="icon-btn"
				title="Import controllers from .g2midi files (one with the same name is replaced)"
				aria-label="Import"
				@click="importProfiles"
			>
				<Icon name="import" class="w-3.5 h-3.5" />
			</button>
		</div>
	</div>
</template>

<script setup lang="ts">
	import { computed, onMounted, reactive, watch } from 'vue';
	import SettingsRow from '@/components/common/SettingsRow.vue';
	import CheckBox from '@/components/common/CheckBox.vue';
	import Select from '@/components/common/Select.vue';
	import NumberInput from '@/components/common/NumberInput.vue';
	import TextInput from '@/components/common/TextInput.vue';
	import Button from '@/components/toolbar/Button.vue';
	import { SLOT_LABELS } from '@/constants';
	import type { SlotLabel } from '@/types';
	import { useDeviceStore } from '@/store/device';
	import { profileToFile, useMidiStore, type ControllerProfile } from '@/store/midi';
	import { initMidi, midiAvailable, midiInputs, midiOutputs, midiPortErrors } from '@/midi/webMidi';
	import { sendMirrorSnapshot } from '@/midi/ccMirror';
	import { midiTargets } from '@/midi/controlEngine';
	import type { MidiTarget } from '@/midi/targets';
	import type { MappingMode } from '@/midi/scale';
	import Icon from '../common/Icon.vue';
	import Collapsible from '../common/Collapsible.vue';
	import CategoryHeader from '../common/CategoryHeader.vue';
	import { showErrorToast } from '@/composables/useToast';

	const device = useDeviceStore();
	const midi = useMidiStore();

	onMounted(() => void initMidi());

	const synthName = computed(() => device.device?.synthName ?? '');
	watch(synthName, (name) => name && midi.mirrorFor(name), { immediate: true });
	const mirror = computed(() => midi.mirror[synthName.value] ?? null);

	const MSG_OPTIONS = [
		{ id: 'cc', name: 'CC' },
		{ id: 'note', name: 'Note' },
	];
	const MODE_OPTIONS = [
		{ id: 'absolute', name: 'Absolute' },
		{ id: 'pickup', name: 'Pickup' },
		{ id: 'rel2c', name: 'Rel. 2s compl.' },
		{ id: 'relBin', name: 'Rel. offset 64' },
		{ id: 'relSign', name: 'Rel. sign bit' },
	];

	// Ports by name; a configured port that is not connected right now stays listed.
	function portOptions(ports: string[], current: string) {
		const names = current && !ports.includes(current) ? [...ports, current] : ports;
		return [{ id: '', name: '—' }, ...names.map((n) => ({ id: n, name: ports.includes(n) ? n : `${n} (not connected)` }))];
	}

	function channelOptions(slot: SlotLabel) {
		const g2 = device.device?.midi.slots[slot];
		const g2Label = g2 && g2 >= 1 && g2 <= 16 ? String(g2) : 'Off';
		return [{ id: '', name: `As G2 (${g2Label})` }, ...Array.from({ length: 16 }, (_, i) => ({ id: i + 1, name: String(i + 1) }))];
	}

	const groups = computed(() => {
		const map = new Map<string, MidiTarget[]>();
		for (const t of midiTargets.value) map.set(t.group, [...(map.get(t.group) ?? []), t]);
		return [...map].map(([name, targets]) => ({ name, targets }));
	});

	const mappingOf = (profile: ControllerProfile, target: string) => profile.mappings.find((m) => m.target === target);
	const isLearning = (profile: ControllerProfile, target: string) => midi.learning?.profileId === profile.id && midi.learning.target === target;

	// Folded mapping groups, like the Modules pane categories: closed until opened, per profile.
	const expanded = reactive(new Set<string>());
	const groupKey = (profile: ControllerProfile, group: string) => `${profile.id}|${group}`;
	const isExpanded = (profile: ControllerProfile, group: string) => expanded.has(groupKey(profile, group));
	function toggleGroup(profile: ControllerProfile, group: string) {
		const key = groupKey(profile, group);
		if (!expanded.delete(key)) expanded.add(key);
	}
	const allExpanded = (profile: ControllerProfile) => groups.value.every((g) => isExpanded(profile, g.name));
	function toggleAllGroups(profile: ControllerProfile) {
		const open = !allExpanded(profile);
		for (const g of groups.value) {
			if (open) expanded.add(groupKey(profile, g.name));
			else expanded.delete(groupKey(profile, g.name));
		}
	}
	const mappedCount = (profile: ControllerProfile, group: { targets: MidiTarget[] }) => group.targets.filter((t) => mappingOf(profile, t.id)).length;

	function exportProfile(profile: ControllerProfile) {
		void window.electronAPI.exportMidiProfile(profile.name, profileToFile(profile));
	}
	async function importProfiles() {
		for (const { name, json } of await window.electronAPI.importMidiProfiles()) {
			try {
				midi.importProfile(name, json);
			} catch (e) {
				showErrorToast(`Could not import "${name}": ${e instanceof Error ? e.message : String(e)}`);
			}
		}
	}
</script>
