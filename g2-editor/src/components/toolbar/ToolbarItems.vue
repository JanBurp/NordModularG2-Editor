<template>
	<!-- The user's layout of an editable bar (constants/toolbarLayouts.ts): a space is a fixed gap, a flexible space
	     takes the free width, pushing the items after it to the right (on a wrapped row too). -->
	<template v-for="id in settings.toolbarLayouts[layout]" :key="id">
		<span v-if="id.startsWith('space:')" class="w-4 shrink-0" />
		<span v-else-if="id.startsWith('flex:')" class="flex-1" />
		<component :is="components[id]" v-else-if="components[id]" v-bind="itemProps?.[id]" />
	</template>
</template>

<script setup lang="ts">
	import type { Component } from 'vue';
	import { useSettingsStore } from '../../store/settings';
	import type { ToolbarLayoutKey } from '../../constants/toolbarLayouts';

	defineProps<{
		layout: ToolbarLayoutKey;
		components: Record<string, Component>;
		itemProps?: Record<string, Record<string, unknown>>; // props and listeners (onXxx) per item id
	}>();

	const settings = useSettingsStore();
</script>
