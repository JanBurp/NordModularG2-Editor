<template>
	<!-- Narrowing steps, by the toolbar's width (@container/toolbar in ToolBar.vue):
	       < 1550px  the Undo/New/Init column hides
	       < 1489px  every ToolBarLabel hides, so PatchToolBar.vue keeps to one row
	       < 1414px  the load meter becomes two vertical bars, VA | FX (CPU.vue)
	       then      the ModulePicker shrinks, icons scaled so every module stays visible, down to its flex basis
	       < 980px   the load meter hides
	       then      the groups wrap (sooner with the Mini Mutator shown: the user's choice)
	     Spacing is gap, not margins, so wrapped rows start flush left.
	     Short window (useShortWindow): slim rows — Undo/New/Init as a 2×2 grid, mini load meter; ModulePicker and
	     MorphGroups slim themselves. -->
	<ToolBar class="gap-x-2!">
		<div class="gap-1.5 -ml-1 @max-[1550px]/toolbar:hidden" :class="short ? 'grid grid-cols-2' : 'flex flex-col'">
			<UndoRedo />
			<Button variant="default" size="xs" hint="newPatch" @click="patchFile.newPatch()">New</Button>
			<Button variant="default" size="xs" hint="initPatch" @click="patchFile.loadInitPatch(1)">Init 1</Button>
			<Button variant="default" size="xs" hint="initPatch" @click="patchFile.loadInitPatch(2)">Init 2</Button>
		</div>

		<template v-if="mode === 'classic'">
			<ModulePicker />
		</template>

		<ParameterPagesGroup v-if="mode === 'compact'" compact />

		<div class="@max-[980px]/toolbar:hidden" :class="short ? 'self-center' : 'self-stretch'">
			<CPU :compact="mode === 'compact'" :mini="short" />
		</div>

		<!-- user preference, set in the Patch Mutator pane (hides the U/N keys too, see App.vue); shown, it may make
		     the bar wrap. Short window: after MorphGroups, sharing their row instead of heightening the picker's. -->
		<MiniMutator v-if="settingsStore.showMiniMutator && !short" />
		<MorphGroups />
		<MiniMutator v-if="settingsStore.showMiniMutator && short" />
	</ToolBar>
</template>

<script setup lang="ts">
	import ToolBar from './ToolBar.vue';
	import Button from './Button.vue';
	import ModulePicker from './ModulePicker.vue';
	import UndoRedo from './UndoRedo.vue';
	import CPU from './CPU.vue';
	import MorphGroups from './MorphGroups.vue';
	import ParameterPagesGroup from './ParameterPagesGroup.vue';
	import MiniMutator from './MiniMutator.vue';
	import { usePatchFile } from '../../composables/usePatchFile';
	import { useShortWindow } from '../../composables/useShortWindow';
	import { useSettingsStore } from '../../store/settings';

	withDefaults(defineProps<{ mode?: 'classic' | 'compact' }>(), { mode: 'classic' });

	const patchFile = usePatchFile();
	const settingsStore = useSettingsStore();
	const short = useShortWindow();
</script>
