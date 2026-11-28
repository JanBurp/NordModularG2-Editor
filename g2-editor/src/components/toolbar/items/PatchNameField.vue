<template>
	<div class="flex items-center gap-2">
		<ToolBarLabel class="w-10">Patch:</ToolBarLabel>
		<ToolBarText class="w-36 cursor-pointer hover:text-input" data-testid="patch-name" hint="renamePatch" @click="emit('click')">{{ name }}</ToolBarText>
	</div>
</template>

<script setup lang="ts">
	import ToolBarLabel from '../ToolBarLabel.vue';
	import ToolBarText from '../ToolBarText.vue';

	defineProps<{ name: string }>();
	const emit = defineEmits<{ click: [] }>();
</script>
