<template>
	<div class="flex flex-col gap-1">
		<p v-if="midiAvailable === false" class="text-xs text-content-secondary">MIDI is not available on this system.</p>

		<Collapsible v-for="profile in midi.profiles" :key="profile.id" :title="profile.name" header-class="bg-surface-2" data-testid="midi-profile">
			<template #header>
				<button class="icon-btn" title="Save this controller to a .g2midi file" aria-label="Save" @click="exportProfile(profile)">
					<Icon name="save" class="w-3.5 h-3.5 -mr-4.5" />
				</button>
				<button class="icon-btn" title="Remove this controller" aria-label="Remove" @click="midi.removeProfile(profile.id)">
					<Icon name="trash" class="w-3.5 h-3.5 -mr-2" />
				</button>
				<span class="w-6 h-6 flex items-center justify-center">
					<CheckBox :model-value="profile.enabled" title="Controller on/off" @update:model-value="profile.enabled = $event" />
				</span>
			</template>
			<SettingsRow label="Name">
				<TextInput :model-value="profile.name" @update:model-value="profile.name = $event" />
			</SettingsRow>
			<SettingsRow label="MIDI In / Out">
				<Select
					:model-value="profile.inPort"
					:options="portOptions(midiInputs, profile.inPort)"
					class="min-w-0 flex-1"
					@update:model-value="profile.inPort = String($event)"
				/>
				<Select
					:model-value="profile.outPort"
					:options="portOptions(midiOutputs, profile.outPort)"
					class="min-w-0 flex-1"
					@update:model-value="profile.outPort = String($event)"
				/>
			</SettingsRow>
			<p v-if="midiPortErrors[profile.inPort]" class="text-xs text-red-500">{{ midiPortErrors[profile.inPort] }}</p>
			<SettingsRow label="Play notes">
				<div class="flex items-center gap-2">
					<CheckBox :model-value="profile.noteForward" @update:model-value="profile.noteForward = $event" />
					<span class="text-xs text-content-secondary whitespace-nowrap">on channel</span>
					<NumberInput :model-value="profile.noteChannel" :min="1" :max="16" class="w-14" @update:model-value="profile.noteChannel = $event" />
				</div>
			</SettingsRow>
			<SettingsRow label="Send CC to G2">
				<div class="flex items-center gap-2">
					<CheckBox
						:model-value="profile.mirror"
						title="Send and receive the CCs the patches have assigned"
						@update:model-value="profile.mirror = $event"
					/>
					<Button
						variant="default"
						size="xs"
						:disabled="!profile.enabled || !profile.mirror || !profile.outPort"
						title="Send every assigned CC's value"
						@click="sendMirrorSnapshot(profile.id)"
					>
						Send snapshot
					</Button>
				</div>
			</SettingsRow>
			<p v-if="profile.mirror" class="text-xs text-content-secondary">
				The G2 also sends these CCs on its own MIDI OUT; if both reach the same device, turn one off.
			</p>

			<SettingsRow label="Assignments" class="mt-2 cursor-pointer" data-testid="midi-assignments" @click="toggleOpen(profile)">
				<span class="flex-1 min-w-0 truncate text-xs" :title="assignmentSummary(profile)">{{ assignmentSummary(profile) }}</span>
				<Icon :name="isOpen(profile) ? 'chevronDown' : 'chevronRight'" class="w-2.5 h-2.5 shrink-0 mr-1 text-content-secondary" />
			</SettingsRow>
			<template v-if="isOpen(profile)">
				<template v-for="group in groups" :key="group.name">
					<!-- table-fixed + the same column widths: every group's columns line up -->
					<table class="w-full table-fixed text-xs mt-2">
						<colgroup>
							<col />
							<col class="w-14" />
							<col class="w-16" />
							<col class="w-16" />
							<col class="w-28" />
							<col class="w-5" />
							<col class="w-11" />
						</colgroup>
						<thead>
							<tr class="text-left text-content-secondary">
								<th class="truncate font-semibold" :data-group="group.name">
									{{ group.name }}
									<span class="font-normal text-content-muted">({{ mappedCount(profile, group) }}/{{ group.targets.length }})</span>
								</th>
								<th class="font-normal">Channel</th>
								<th class="font-normal">Type</th>
								<th class="font-normal">CC / Note</th>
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
			</template>
		</Collapsible>
		<!-- looks like a profile header (Collapsible), without the fold chevron -->
		<div class="flex items-center gap-2 py-2 px-2 bg-surface-2 text-content-secondary text-sm">
			<span class="w-2.5 shrink-0" />
			<span class="font-medium">Add controller</span>
			<span class="ml-auto" />
			<button class="icon-btn" title="Add a controller" aria-label="Add controller" @click="midi.addProfile()">
				<Icon name="plus" class="w-3.5 h-3.5 -mr-4" />
			</button>
			<button class="icon-btn" title="Load controllers from .g2midi files (one with the same name is replaced)" aria-label="Load" @click="importProfiles">
				<Icon name="folder" class="w-3.5 h-3.5 -mr-1" />
			</button>
		</div>
	</div>
</template>

<script setup lang="ts">
	import { computed, onMounted, reactive } from 'vue';
	import SettingsRow from '@/components/common/SettingsRow.vue';
	import CheckBox from '@/components/common/CheckBox.vue';
	import Select from '@/components/common/Select.vue';
	import NumberInput from '@/components/common/NumberInput.vue';
	import TextInput from '@/components/common/TextInput.vue';
	import Button from '@/components/toolbar/Button.vue';
	import { profileToFile, useMidiStore, type ControllerProfile } from '@/store/midi';
	import { initMidi, midiAvailable, midiInputs, midiOutputs, midiPortErrors } from '@/midi/webMidi';
	import { sendMirrorSnapshot } from '@/midi/ccMirror';
	import { midiTargets } from '@/midi/controlEngine';
	import type { MidiTarget } from '@/midi/targets';
	import type { MappingMode } from '@/midi/scale';
	import Icon from '../common/Icon.vue';
	import Collapsible from '../common/Collapsible.vue';
	import { showErrorToast } from '@/composables/useToast';

	const midi = useMidiStore();

	onMounted(() => void initMidi());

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

	const groups = computed(() => {
		const map = new Map<string, MidiTarget[]>();
		for (const t of midiTargets.value) map.set(t.group, [...(map.get(t.group) ?? []), t]);
		return [...map].map(([name, targets]) => ({ name, targets }));
	});

	const mappingOf = (profile: ControllerProfile, target: string) => profile.mappings.find((m) => m.target === target);
	const isLearning = (profile: ControllerProfile, target: string) => midi.learning?.profileId === profile.id && midi.learning.target === target;

	// The assignments table folds per profile, closed until opened.
	const open = reactive(new Set<string>());
	const isOpen = (profile: ControllerProfile) => open.has(profile.id);
	function toggleOpen(profile: ControllerProfile) {
		if (!open.delete(profile.id)) open.add(profile.id);
	}
	// Up to three assignments by name, otherwise just how many.
	function assignmentSummary(profile: ControllerProfile): string {
		const n = profile.mappings.length;
		if (n === 0 || n > 3) return String(n);
		return profile.mappings.map((m) => midiTargets.value.find((t) => t.id === m.target)?.label ?? m.target).join(', ');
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
