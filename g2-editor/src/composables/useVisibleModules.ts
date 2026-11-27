import { getAllCategories, HIDDEN_MODULE_IDS } from '../renderer/nmg2mods';
import { filterCategoryModules } from '../renderer/moduleSearch';
import { useSettingsStore } from '../store/settings';
import type { ModuleDefinition } from '@/types';

// Modules to show: all of them, except the hidden ones (Driver, Res) unless the user has "Hidden Modules" turned on.
export function useVisibleModules() {
	const settings = useSettingsStore();
	const isVisible = (m: ModuleDefinition) => settings.hidden_modules || !HIDDEN_MODULE_IDS.has(m.id);
	// a category's visible modules, filtered by a search query (moduleSearch.ts)
	const modulesOf = (category: string, query = '') => filterCategoryModules(category, query).filter(isVisible);
	return { categories: getAllCategories(), modulesOf, isVisible };
}
