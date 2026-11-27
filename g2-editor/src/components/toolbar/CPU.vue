<template>
	<div
		class="relative bg-surface-2 rounded px-1 flex cursor-pointer"
		:class="mini ? 'h-6 gap-3 items-center' : 'h-22 py-1 flex-col justify-around'"
		data-testid="load-meter"
		@click="detailsOpen = !detailsOpen"
		@mouseenter="showHint('loadMeter', countsHint)"
		@mouseleave="
			clearHint();
			detailsOpen = false;
		"
	>
		<!-- toolbar narrower than 1414px (@container in ToolBar.vue): two vertical bars, VA | FX, each its area's
		     highest load (cycles or memory); the click table has the details -->
		<div v-if="!mini" class="hidden @max-[1414px]/toolbar:flex h-full gap-1.5" data-testid="load-meter-bars">
			<div v-for="bar in bars" :key="bar.label" class="flex flex-col items-center gap-0.5">
				<div class="flex-1 w-2 flex flex-col justify-end bg-surface-1 border border-line-default overflow-hidden">
					<div :class="bar.value > 100 ? 'bg-red-500' : 'bg-green-500'" :style="{ height: Math.min(bar.value, 100) + '%' }" />
				</div>
				<span class="text-[8px] leading-none text-content-secondary">{{ bar.label }}</span>
			</div>
		</div>
		<div class="flex gap-1 items-center" :class="{ '@max-[1414px]/toolbar:hidden': !mini }">
			<span class="w-4 text-xs text-content-secondary">VA</span>
			<CPUpart :value="va.cycles" :large="!mini" />
			<CPUpart :value="va.memory" :large="!mini" />
			<span v-if="!compact && !mini" class="text-[10px] text-content-muted ml-1 whitespace-nowrap" data-testid="area-counts-va"
				>{{ va.modules }}m<br />{{ va.cables }}c</span
			>
		</div>
		<div class="flex gap-1 items-center" :class="{ '@max-[1414px]/toolbar:hidden': !mini }">
			<span class="w-4 text-xs text-content-secondary">FX</span>
			<CPUpart :value="fx.cycles" :large="!mini" />
			<CPUpart :value="fx.memory" :large="!mini" />
			<span v-if="!compact && !mini" class="text-[10px] text-content-muted ml-1 whitespace-nowrap" data-testid="area-counts-fx"
				>{{ fx.modules }}m<br />{{ fx.cables }}c</span
			>
		</div>
		<!-- Per-resource breakdown, as in the early official Patch Settings dialog ("Resources used, PVA / CVA in %") -->
		<table
			v-if="detailsOpen"
			class="z-50 absolute top-full left-0 bg-surface-2 border border-line-default rounded text-[11px] font-mono cursor-default"
			data-testid="load-details"
			@click.stop
		>
			<thead>
				<tr class="text-content-secondary">
					<th class="px-2 py-0.5 text-left font-normal">%</th>
					<th class="px-2 py-0.5 text-right font-normal">VA</th>
					<th class="px-2 py-0.5 text-right font-normal">FX</th>
				</tr>
			</thead>
			<tbody>
				<tr v-for="row in rows" :key="row.label">
					<td class="px-2 text-left text-content-secondary whitespace-nowrap">{{ row.label }}</td>
					<td v-for="(value, i) in row.values" :key="i" class="px-2 text-right" :class="valueClass(value, row.critical[i])">
						{{ value.toFixed(1) }}
					</td>
				</tr>
				<tr v-for="row in countRows" :key="row.label">
					<td class="px-2 text-left text-content-secondary">{{ row.label }}</td>
					<td v-for="(value, i) in row.values" :key="i" class="px-2 text-right text-content-secondary">{{ value }}</td>
				</tr>
			</tbody>
		</table>
	</div>
</template>

<script setup lang="ts">
	import { computed, ref } from 'vue';
	import CPUpart from './CPUpart.vue';
	import { useSlotsStore, type MemoryUsage } from '../../store/slots';
	import { useUiStore } from '../../store/ui';
	import { areaConfig } from '../../store/slotHelpers';
	import { useStatusHint } from '@/composables/useStatusHint';

	withDefaults(defineProps<{ compact?: boolean; mini?: boolean }>(), { compact: false, mini: false });

	const slotsStore = useSlotsStore();
	const uiStore = useUiStore();
	const { showHint, clearHint } = useStatusHint();
	const detailsOpen = ref(false);

	const currentPatch = computed(() => slotsStore.getPatchForSlot(uiStore.slotInFocus));

	function areaCount(area: 'voice' | 'fx', type: 'modules' | 'cables'): number {
		const i = areaConfig(area).areaIdx;
		return type === 'modules' ? (currentPatch.value?.areas?.[i]?.modules?.length ?? 0) : (currentPatch.value?.areas?.[i]?.cableList?.length ?? 0);
	}

	const va = computed(() => ({
		...slotsStore.activeSlotResources.va,
		modules: areaCount('voice', 'modules'),
		cables: areaCount('voice', 'cables'),
	}));
	const fx = computed(() => ({
		...slotsStore.activeSlotResources.fx,
		modules: areaCount('fx', 'modules'),
		cables: areaCount('fx', 'cables'),
	}));

	// Status-bar hint text for the m/c counts (also shown when the counts themselves are hidden)
	const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
	const areaCounts = (area: string, c: { modules: number; cables: number }) =>
		`${area}: ${plural(c.modules, 'module')} (m), ${plural(c.cables, 'cable')} (c)`;
	const countsHint = computed(() => `${areaCounts('Voice', va.value)} · ${areaCounts('FX', fx.value)}`);

	// Row names from the early official Patch Settings dialog; Q mem and R mem were not in it.
	const MEMORY_ROWS: [keyof MemoryUsage, string][] = [
		['pmem', 'Prog mem'],
		['xmem', 'X mem'],
		['ymem', 'Y mem'],
		['zpmem', 'Zero page'],
		['ram', 'Dyn mem'],
		['qmem', 'Q mem'],
		['rmem', 'R mem'],
	];

	// critical marks what each meter shows, per area: cycles, and the memory type at the maximum
	const rows = computed(() => [
		{ label: 'Cycles', values: [va.value.cycles, fx.value.cycles], critical: [va.value.cycles > 0, fx.value.cycles > 0] },
		...MEMORY_ROWS.map(([key, label]) => ({
			label,
			values: [va.value.mem[key], fx.value.mem[key]],
			critical: [va.value.memory > 0 && va.value.mem[key] === va.value.memory, fx.value.memory > 0 && fx.value.mem[key] === fx.value.memory],
		})),
	]);

	const bars = computed(() => [
		{ label: 'VA', value: Math.max(va.value.cycles, va.value.memory) },
		{ label: 'FX', value: Math.max(fx.value.cycles, fx.value.memory) },
	]);
	const countRows = computed(() => [
		{ label: 'Modules', values: [va.value.modules, fx.value.modules] },
		{ label: 'Cables', values: [va.value.cables, fx.value.cables] },
	]);

	function valueClass(value: number, critical: boolean): string {
		if (value > 100) return 'text-danger';
		return critical ? 'text-content-secondary' : 'text-content-muted';
	}
</script>
