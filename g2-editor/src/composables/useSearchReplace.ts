import { computed, effectScope, ref, watch } from 'vue';
import { useSlotsStore } from '@/store/slots';
import { useUiStore } from '@/store/ui';
import { useSettingsStore } from '@/store/settings';
import { useHistoryStore } from '@/store/history';
import { storeToRefs } from 'pinia';
import { showToast } from './useToast';
import { revealModule } from './useRevealModule';
import {
	collectItems,
	compileQuery,
	computeReplacements,
	computeValueChanges,
	isRenameItem,
	itemKey,
	searchItems,
	splitMatches,
	type SearchItem,
	type ValueItem,
} from '@/utils/searchReplace';

// Shared Find & Replace state: the toolbar edits it, every canvas Module and the Morph Groups
// toolbar read the match sets to highlight. Created once, in a detached scope, so the matches are
// computed once (not per Module) and survive any single component unmounting.
let shared: ReturnType<typeof createSearchReplace> | undefined;
export function useSearchReplace() {
	return (shared ??= effectScope(true).run(createSearchReplace)!);
}

function createSearchReplace() {
	const term = ref('');
	const replacement = ref('');
	const currentIndex = ref(0);
	const nextNumber = ref(1); // the # of the next single Replace
	const revealed = ref(false); // has the current match been jumped to since the search changed?
	const revealedArea = ref<'voice' | 'fx' | null>(null); // area of the match last jumped to
	const slotsStore = useSlotsStore();
	const uiStore = useUiStore();
	const settingsStore = useSettingsStore();
	// Remembered between sessions: which kinds are searched, Match case, Regular expression.
	const { searchCaseSensitive: caseSensitive, searchRegex: regex, searchInclude: include } = storeToRefs(settingsStore);

	// The scope buttons switched on; a part with parameter conditions (>64, morph:…) or type:/name: searches those instead.
	const scope = computed(() => (Object.keys(include.value) as SearchItem['kind'][]).filter((k) => include.value[k]));
	const queryOrError = computed(() => compileQuery(term.value, { caseSensitive: caseSensitive.value, regex: regex.value }, scope.value));
	const query = computed(() => (queryOrError.value && !('error' in queryOrError.value) ? queryOrError.value : null));
	const regexError = computed(() => (queryOrError.value && 'error' in queryOrError.value ? queryOrError.value.error : null));
	const matcher = computed(() => query.value?.highlight ?? null); // highlights the found names
	// The kinds found, in toolbar order (as the counter shows them).
	const kinds = computed(() =>
		query.value ? (Object.keys(include.value) as SearchItem['kind'][]).filter((k) => query.value!.kinds.includes(k)) : scope.value,
	);

	const found = computed(() => {
		const slot = slotsStore.slots[uiStore.slotInFocus];
		if (!settingsStore.showSearchReplace || !query.value || !slot?.patch) return { matches: [], reOf: new Map<string, RegExp>() };
		const params = query.value.needsValues
			? { variation: slot.variations?.[uiStore.variation], paramPages: slot.paramPages, controllers: slot.controllers }
			: undefined;
		return searchItems(collectItems(slot.patch, params), query.value);
	});
	const matches = computed<SearchItem[]>(() => found.value.matches);
	const matchKeys = computed(() => new Set(matches.value.map(itemKey)));
	// Modules with any match (name or label) stay opaque; every other module is dimmed while searching.
	const matchedModules = computed(() => new Set(matches.value.flatMap((m) => (m.kind === 'morph' ? [] : [`${m.area}:${m.moduleIndex}`]))));
	const searching = computed(() => matcher.value !== null && settingsStore.showSearchReplace);
	const current = computed<SearchItem | null>(() => matches.value[Math.min(currentIndex.value, matches.value.length - 1)] ?? null);
	const currentKey = computed(() => (current.value ? itemKey(current.value) : null));
	// Match counts split by area and kind, for the toolbar counter.
	const counts = computed(() => {
		const area = () => ({ module: 0, param: 0, type: 0, value: 0 });
		const c = { voice: area(), fx: area(), morph: 0 };
		for (const m of matches.value) {
			if (m.kind === 'morph') c.morph++;
			else c[m.area][m.kind]++;
		}
		return c;
	});

	function moduleState(area: 'voice' | 'fx', moduleIndex: number): 'match' | 'dimmed' | null {
		if (!searching.value) return null;
		return matchedModules.value.has(`${area}:${moduleIndex}`) ? 'match' : 'dimmed';
	}

	// Bring a match into view: show its area and scroll to it (the found modules are already the selection).
	// A found parameter becomes the selected param as by keyboard navigation, so it's marked also with Focus on hover.
	async function reveal(item: SearchItem | null): Promise<void> {
		if (!item || item.kind === 'morph') return;
		revealedArea.value = item.area; // in split view the selection follows it (see below)
		await revealModule(item.area, item.moduleIndex, false);
		if (item.kind === 'value') uiStore.setSelectedParam(item.moduleIndex, item.paramIndex, true);
	}

	watch(
		[term, caseSensitive, regex, include, () => uiStore.slotInFocus],
		() => {
			currentIndex.value = 0;
			revealed.value = false;
		},
		{ deep: true },
	);
	watch([term, replacement], () => (nextNumber.value = 1));

	// The first Next/Prev after the search changed jumps to the first match instead of skipping it.
	function step(delta: number): void {
		const n = matches.value.length;
		if (n === 0) return;
		if (revealed.value) currentIndex.value = (currentIndex.value + delta + n) % n;
		revealed.value = true;
		void reveal(current.value);
	}

	// Names are renamed ({n} numbers them from `first`), parameters get the value in Replace: one undo step.
	async function replace(items: SearchItem[], first = 1): Promise<void> {
		if (!matcher.value || items.length === 0) return;
		const reOf = found.value.reOf; // before setting values changes the matches
		const names = items.filter(isRenameItem);
		const values = items.filter((i): i is ValueItem => i.kind === 'value');
		await useHistoryStore().group(uiStore.slotInFocus, async () => {
			if (values.length) {
				const { changes, skipped } = computeValueChanges(values, replacement.value);
				if (changes.length) await slotsStore.setParamsMulti(changes, uiStore.variation);
				if (skipped.length > 0)
					showToast(
						`Set ${changes.length}, skipped ${skipped.length}: ` + skipped.map((s) => `${s.item.text} "${s.newText}" (${s.reason})`).join(', '),
					);
			}
			if (!names.length) return;
			const { changes, skipped } = computeReplacements(names, (i) => reOf.get(itemKey(i))!, replacement.value, first);
			await slotsStore.renameItems(changes);
			if (skipped.length > 0)
				showToast(`Renamed ${changes.length}, skipped ${skipped.length}: ` + skipped.map((s) => `"${s.newText}" (${s.reason})`).join(', '));
		});
	}

	// Replaces the current match and moves on to the next one. A replaced item drops out of the
	// matches, so the next one slides into its place; one that still matches (or was skipped) is stepped past.
	async function replaceCurrent(): Promise<void> {
		const item = current.value;
		if (!item) return;
		const index = matches.value.indexOf(item);
		await replace([item], isRenameItem(item) ? nextNumber.value++ : nextNumber.value); // {n} counts renamed names only
		const n = matches.value.length;
		if (n === 0) return;
		currentIndex.value = (matchKeys.value.has(itemKey(item)) ? index + 1 : index) % n;
		revealed.value = true;
		void reveal(current.value);
	}

	// While searching, the found modules in the active area are the canvas selection, so every selection
	// action (move, copy, colour, delete, copy to variations) works on them. In split view both areas show,
	// so the area of the match last jumped to (the selection holds one area only).
	watch(
		() => {
			if (!searching.value) return null;
			const area = uiStore.area === 2 && revealedArea.value ? revealedArea.value : uiStore.activeArea === 1 ? 'voice' : 'fx';
			const ids = [...matchedModules.value].filter((k) => k.startsWith(`${area}:`)).map((k) => k.split(':')[1]);
			return `${area}|${ids.join(',')}`; // a string, so only a real change re-selects
		},
		(found) => {
			if (found === null) return;
			const [area, ids] = found.split('|');
			uiStore.selectModules(ids ? ids.split(',').map(Number) : [], area === 'voice' ? 'va' : 'fx');
		},
	);

	return {
		term,
		replacement,
		caseSensitive,
		regex,
		include,
		regexError,
		matches,
		counts,
		matchKeys,
		current,
		currentKey,
		searching,
		moduleState,
		split: (text: string) => (matcher.value ? splitMatches(text, matcher.value) : [{ text, hit: false }]),
		next: () => step(1),
		prev: () => step(-1),
		replaceCurrent,
		replaceAll: () => replace(matches.value),
		kinds,
		foundModuleCount: computed(() => matchedModules.value.size),
	};
}
