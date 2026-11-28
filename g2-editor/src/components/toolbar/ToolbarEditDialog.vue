<template>
	<!-- Edit an editable bar's layout (constants/toolbarLayouts.ts). Changes apply live, so there is only Close.
	     Shown items first, drag ≡ to reorder; the others below, unchecked; checking one appends it. -->
	<Dialog :model-value="modelValue" :title="title" confirm-label="Close" :show-cancel="false" @update:model-value="emit('update:modelValue', $event)">
		<div class="flex flex-col gap-0.5 text-xs text-content-primary select-none" data-testid="toolbar-edit">
			<div
				v-for="(id, i) in ids"
				:key="id"
				class="flex items-center gap-2 px-1 py-1 rounded"
				:class="{ 'bg-surface-3': dropIndex === i }"
				draggable="true"
				:data-testid="`toolbar-item-${id}`"
				@dragstart="dragFrom = i"
				@dragover.prevent="dropIndex = i"
				@dragleave="dropIndex = null"
				@drop.prevent="onDrop(i)"
				@dragend="dragFrom = dropIndex = null"
			>
				<span class="w-3 cursor-grab text-content-muted">≡</span>
				<template v-if="isSpacer(id)">
					<span class="w-4" />
					<span class="flex-1 text-content-secondary">{{ id.startsWith('flex:') ? '⇥ Flexible Space ⇤' : '── Space ──' }}</span>
					<button type="button" class="cursor-pointer text-content-secondary hover:text-content-primary" title="Remove" @click="remove(i)">
						<Icon name="close" class="w-2.5 h-2.5" />
					</button>
				</template>
				<template v-else>
					<CheckBox :model-value="true" @update:model-value="remove(i)" />
					<span class="flex-1">{{ items[id] }}</span>
				</template>
			</div>
			<div v-for="id in unused" :key="id" class="flex items-center gap-2 px-1 py-1" :data-testid="`toolbar-item-${id}`">
				<span class="w-3" />
				<CheckBox :model-value="false" @update:model-value="set([...ids, id])" />
				<span class="flex-1 text-content-secondary">{{ items[id] }}</span>
			</div>
			<div class="flex gap-2 mt-3">
				<template v-if="spacers">
					<Button variant="default" size="xs" @click="set([...ids, newSpacerId(ids, 'space')])">+ Space</Button>
					<Button variant="default" size="xs" @click="set([...ids, newSpacerId(ids, 'flex')])">+ Flexible Space</Button>
				</template>
				<Button variant="default" size="xs" class="ml-auto" @click="settings.resetToolbarLayout(layout)">Reset to Default</Button>
			</div>
		</div>
	</Dialog>
</template>

<script setup lang="ts">
	import { computed, ref } from 'vue';
	import Dialog from '../common/Dialog.vue';
	import CheckBox from '../common/CheckBox.vue';
	import Icon from '../common/Icon.vue';
	import Button from './Button.vue';
	import { useSettingsStore } from '../../store/settings';
	import { TOOLBAR_ITEMS, isSpacer, moveItem, newSpacerId, type ToolbarLayoutKey } from '../../constants/toolbarLayouts';

	const props = withDefaults(defineProps<{ modelValue: boolean; layout: ToolbarLayoutKey; title?: string; spacers?: boolean }>(), {
		title: 'Edit Toolbar',
		spacers: true,
	});
	const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>();

	const settings = useSettingsStore();
	const items = computed(() => TOOLBAR_ITEMS[props.layout]);
	const ids = computed(() => settings.toolbarLayouts[props.layout]);
	const unused = computed(() => Object.keys(items.value).filter((id) => !ids.value.includes(id)));

	const set = (next: string[]) => settings.setToolbarLayout(props.layout, next);
	const remove = (i: number) => set(ids.value.filter((_, j) => j !== i));

	const dragFrom = ref<number | null>(null);
	const dropIndex = ref<number | null>(null);
	function onDrop(to: number) {
		if (dragFrom.value !== null && dragFrom.value !== to) set(moveItem(ids.value, dragFrom.value, to));
		dragFrom.value = dropIndex.value = null;
	}
</script>
