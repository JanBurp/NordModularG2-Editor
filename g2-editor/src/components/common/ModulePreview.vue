<template>
	<svg width="256" :height="(module.height || 2) * 16" xmlns="http://www.w3.org/2000/svg" style="pointer-events: none">
		<Module :instance="getModuleInstance(module.id)" />
	</svg>
</template>

<script lang="ts">
	import { reactive } from 'vue';
	import { getDefaultParamValues } from '../../renderer/nmg2mods';
	import type { ModuleInstance } from '@/types';

	// Default instances, shared by every preview (Modules pane, ModulePicker pop-up)
	const moduleInstances = reactive(new Map<number, ModuleInstance>());

	function getModuleInstance(moduleId: number) {
		if (!moduleInstances.has(moduleId)) {
			moduleInstances.set(moduleId, {
				type: moduleId,
				index: 0,
				horiz: 0,
				vert: 0,
				colour: 0,
				uprate: 0,
				mutaLock: 0,
				pcnt: 0,
				lv: getDefaultParamValues(moduleId),
				modes: [],
			});
		}
		return moduleInstances.get(moduleId);
	}
</script>

<script setup lang="ts">
	import Module from '../canvas/Module.vue';
	import type { ModuleDefinition } from '@/types';

	// Full-size, non-interactive rendering of a module with its default values
	defineProps<{ module: ModuleDefinition }>();
</script>
