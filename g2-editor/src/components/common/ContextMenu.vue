<template>
	<Teleport to="body">
		<div v-if="isRoot" class="fixed inset-0 z-40" @click="emit('close')" @contextmenu.prevent="emit('close')" />

		<ul
			ref="menuEl"
			role="menu"
			tabindex="-1"
			data-testid="context-menu"
			class="fixed z-50 min-w-40 max-h-[90vh] overflow-y-auto bg-surface-2 border border-line-default rounded shadow-xl py-1 text-sm text-content-primary list-none m-0 p-0 outline-none"
			:style="{ left: adjustedX + 'px', top: adjustedY + 'px' }"
			@mouseenter="cancelClose"
			@mouseleave="scheduleClose(300)"
		>
			<template v-for="(item, idx) in items" :key="idx">
				<li v-if="item.type === 'separator'" class="border-t border-line-default my-1 mx-2" />

				<li v-else-if="item.type === 'header'" class="px-3 pt-1.5 pb-0.5 text-xs text-content-muted select-none">{{ item.label }}</li>

				<li v-else-if="item.type === 'swatches'" class="grid grid-cols-4">
					<button
						v-for="(sw, si) in item.swatches"
						:key="si"
						class="h-8 border border-line-default hover:border-2 hover:border-content-primary cursor-pointer"
						:class="sw.fullWidth ? 'col-span-4 w-full' : 'w-10'"
						:style="{ backgroundColor: sw.color, backgroundImage: sw.image ? `url(&quot;${sw.image}&quot;)` : undefined }"
						:title="sw.title"
						@click.stop="onSwatchClick(sw)"
					>
						<span v-if="sw.label" class="text-xs text-content-primary">{{ sw.label }}</span>
					</button>
				</li>

				<li
					v-else
					role="menuitem"
					tabindex="-1"
					:ref="(el) => setItemRef(idx, el as HTMLElement | null)"
					class="flex items-center justify-between px-3 py-1.5 select-none"
					:class="[
						item.disabled ? 'text-content-muted cursor-not-allowed' : 'hover:bg-surface-3 cursor-pointer',
						activeSubmenu === idx ? 'bg-surface-3' : '',
						item.bgColor ? 'text-neutral-900' : '',
					]"
					:style="item.bgColor ? { backgroundColor: item.bgColor } : {}"
					@mouseenter="onItemEnter(idx)"
					@click.stop="onItemClick(item)"
				>
					<span class="flex items-center gap-2 min-w-0">
						<img v-if="item.icon" :src="item.icon" class="w-8 h-8 shrink-0 bg-white" alt="" />
						<span class="truncate">{{ item.label }}</span>
						<span v-if="item.hint" class="shrink-0 whitespace-nowrap text-content-muted">{{ item.hint }}</span>
					</span>
					<Icon v-if="item.children" name="chevronRight" class="w-2.5 h-2.5 text-content-muted ml-6" />
				</li>
			</template>
		</ul>

		<ContextMenu
			v-if="activeSubmenu !== null && items[activeSubmenu]?.children"
			:items="items[activeSubmenu!].children!"
			:x="submenuPos.x"
			:y="submenuPos.y"
			:is-root="false"
			@close="emit('close')"
		/>
	</Teleport>
</template>
<script setup lang="ts">
	import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
	import { useContextMenu } from '../../composables/useContextMenu';
	import type { ContextMenuItem, ContextMenuSwatch } from '../../types';
	import Icon from './Icon.vue';

	defineOptions({ name: 'ContextMenu' });

	const props = withDefaults(
		defineProps<{
			items: ContextMenuItem[];
			x: number;
			y: number;
			isRoot?: boolean;
		}>(),
		{ isRoot: true },
	);

	const emit = defineEmits<{ close: [] }>();

	const { scheduleClose, cancelClose } = useContextMenu();

	const menuEl = ref<HTMLElement | null>(null);
	const adjustedX = ref(props.x);
	const adjustedY = ref(props.y);
	const activeSubmenu = ref<number | null>(null);
	const submenuPos = ref({ x: 0, y: 0 });
	const itemRefs = new Map<number, HTMLElement>();

	function setItemRef(idx: number, el: HTMLElement | null) {
		if (el) itemRefs.set(idx, el);
		else itemRefs.delete(idx);
	}

	async function clampToViewport() {
		await nextTick();
		if (!menuEl.value) return;
		const { clientWidth: w, clientHeight: h } = menuEl.value;
		adjustedX.value = Math.min(props.x, window.innerWidth - w - 4);
		adjustedY.value = Math.min(props.y, window.innerHeight - h - 4);
	}

	watch(() => [props.x, props.y, props.items], clampToViewport, { immediate: true });

	function onItemEnter(idx: number) {
		cancelClose();
		const item = props.items[idx];
		if (!item.children) {
			activeSubmenu.value = null;
			return;
		}
		activeSubmenu.value = idx;
		const el = itemRefs.get(idx);
		if (el) {
			const rect = el.getBoundingClientRect();
			const submenuWidth = 160;
			const x = rect.right + submenuWidth + 4 > window.innerWidth ? rect.left - submenuWidth : rect.right;
			submenuPos.value = { x, y: rect.top };
		}
	}

	function onItemClick(item: ContextMenuItem) {
		if (item.disabled || item.children) return;
		item.action?.();
		emit('close');
	}

	function onSwatchClick(sw: ContextMenuSwatch) {
		sw.action();
		emit('close');
	}

	// Keyboard: Up/Down moves focus over enabled items, Enter/Space activates, Right opens a submenu.
	function onKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape') return emit('close');
		const enabled = [...itemRefs.keys()].filter((i) => !props.items[i].disabled).sort((a, b) => a - b);
		const cur = enabled.findIndex((i) => itemRefs.get(i) === document.activeElement);
		if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
			e.preventDefault();
			const next =
				cur < 0 ? (e.key === 'ArrowDown' ? 0 : enabled.length - 1) : (cur + (e.key === 'ArrowDown' ? 1 : -1) + enabled.length) % enabled.length;
			itemRefs.get(enabled[next])?.focus();
		} else if (cur >= 0 && (e.key === 'Enter' || e.key === ' ')) {
			e.preventDefault();
			onItemClick(props.items[enabled[cur]]);
		} else if (cur >= 0 && e.key === 'ArrowRight' && props.items[enabled[cur]].children) {
			e.preventDefault();
			onItemEnter(enabled[cur]);
		}
	}

	onMounted(() => {
		if (props.isRoot) {
			window.addEventListener('keydown', onKeydown);
			nextTick(() => menuEl.value?.focus()); // so arrow keys go to the menu, not the canvas shortcuts
		}
	});

	onUnmounted(() => {
		if (props.isRoot) window.removeEventListener('keydown', onKeydown);
	});
</script>
