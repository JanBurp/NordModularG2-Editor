import { ref, toValue, type MaybeRefOrGetter } from 'vue';
import { useContextMenu } from './useContextMenu';
import { useSettingsStore } from '../store/settings';
import type { ContextMenuItem } from '../types';
import type { ToolbarLayoutKey } from '../constants/toolbarLayouts';

// Context-menu entries of an editable bar: open its ToolbarEditDialog (bind `editing`) or reset its layout.
export function useToolbarEdit(layout: MaybeRefOrGetter<ToolbarLayoutKey>, what = 'Toolbar') {
	const settings = useSettingsStore();
	const { open } = useContextMenu();
	const editing = ref(false);

	const menuItems = (): ContextMenuItem[] => [
		{ label: `Edit ${what}…`, action: () => (editing.value = true) },
		{ label: `Reset ${what} to Default`, action: () => settings.resetToolbarLayout(toValue(layout)) },
	];
	const onContextMenu = (e: MouseEvent) => open(e, menuItems());

	return { editing, menuItems, onContextMenu };
}
