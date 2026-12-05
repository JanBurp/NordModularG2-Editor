<template>
	<div
		ref="rootRef"
		class="relative flex flex-col shrink-0 bg-surface-1 text-xs text-content-primary"
		:style="{ height: settingsStore.meterGraphHeight + 'px' }"
		data-testid="meter-graph"
	>
		<div
			class="absolute inset-x-0 -top-1 h-2 z-10 cursor-row-resize"
			title="Drag to resize, double-click to reset"
			data-testid="meter-graph-splitbar"
			@mousedown.prevent="startResize"
			@dblclick="settingsStore.meterGraphHeight = DEFAULT_METER_GRAPH_HEIGHT"
		/>
		<div class="flex flex-wrap items-center gap-1 px-2 py-1 border-b border-line-subtle shrink-0">
			<span v-if="traces.length === 0" class="text-content-muted italic">No connected VU meters in this patch</span>
			<div v-for="g in groups" :key="g.name" class="flex flex-wrap items-center gap-1 mr-3" data-testid="meter-graph-group">
				<span
					class="text-content-muted cursor-pointer select-none hover:text-content-primary"
					:title="g.traces.some((t) => !t.hidden) ? 'Hide all in graph' : 'Show all in graph'"
					data-testid="meter-graph-group-label"
					@click="store.toggleHidden(g.traces)"
					>{{ g.name }}:</span
				>
				<span
					v-for="t in g.traces"
					:key="t.id"
					class="flex items-center gap-1 px-1.5 rounded-xs border cursor-pointer select-none"
					:class="[
						clipped[t.id] ? 'border-danger' : store.isHovered(t) ? 'border-content-primary' : 'border-line-default',
						{ 'bg-surface-3': store.isHovered(t), 'opacity-40': t.hidden },
					]"
					:title="t.hidden ? 'Show in graph' : 'Hide from graph'"
					data-testid="meter-graph-trace"
					@click="store.toggleHidden([t])"
					@mouseenter="store.hovered = t"
					@mouseleave="store.hovered = null"
				>
					<span class="inline-block w-2.5 h-2.5 rounded-full" :style="{ background: t.color }" />
					<span>{{ store.label(t) }}</span>
					<svg :width="CHIP_VU.w" :height="CHIP_VU.h" class="shrink-0" data-testid="meter-graph-vu">
						<LevelMeter :ve="CHIP_VU" :value="store.level(t)" />
					</svg>
				</span>
			</div>
			<div class="flex-1" />
			<BtnGroup
				:model-value="store.windowSec"
				:options="windowOptions"
				variant="toggle"
				size="small"
				@update:model-value="(v) => (store.windowSec = v as WindowSec)"
			/>
			<Button variant="default" size="small" @click="onClear">Clear</Button>
			<Button variant="default" size="small" @click="settingsStore.showMeterGraph = false">×</Button>
		</div>
		<div ref="bodyRef" class="flex-1 min-h-0 relative">
			<canvas ref="canvasRef" class="absolute inset-0" />
		</div>
	</div>
</template>

<script setup lang="ts">
	// Level of the connected meters of the focused patch over time (store/meterGraph.ts), "now" at the right edge.
	// Y = dB re full scale by the G2's measured meter law (vuLevelDb), with dB scales left and right.
	import { computed, ref, watch, onMounted, onUnmounted } from 'vue';
	import Button from '../toolbar/Button.vue';
	import BtnGroup from '../toolbar/BtnGroup.vue';
	import LevelMeter from './LevelMeter.vue';
	import { useMeterGraphStore, WINDOW_OPTIONS, BUFFER_CAPACITY, type SampleBuffer, type WindowSec } from '../../store/meterGraph';
	import { useSettingsStore, DEFAULT_METER_GRAPH_HEIGHT } from '../../store/settings';
	import { useUiStore } from '../../store/ui';
	import { VU_DB_FLOOR, vuLevelDb, vuClipped } from '../../utils/vuLevel';
	import { VU_ZONES, METER_GRAPH } from '../../constants/colors';

	const store = useMeterGraphStore();
	const settingsStore = useSettingsStore();
	const uiStore = useUiStore();

	// Only the focused slot's meters are shown; the others keep recording in the background
	const traces = computed(() => store.traces.filter((t) => t.slot === uiStore.slotInFocus));
	// Chips grouped by area, Voice first (the traces' own order)
	const groups = computed(() =>
		[
			{ name: 'Voice', traces: traces.value.filter((t) => t.location === 1) },
			{ name: 'FX', traces: traces.value.filter((t) => t.location === 0) },
		].filter((g) => g.traces.length > 0),
	);

	const rootRef = ref<HTMLElement | null>(null);
	const bodyRef = ref<HTMLElement | null>(null);
	const canvasRef = ref<HTMLCanvasElement | null>(null);

	const windowOptions = WINDOW_OPTIONS.map((s) => ({ label: s < 60 ? `${s}s` : `${s / 60}m`, value: s }));
	const GAP_MS = 500; // longer between two samples = no data, line breaks
	const STATS_INTERVAL_MS = 250;
	const TRACE_ALPHA = 0.75;
	const DB_TOP = 18; // headroom above the +12 dB (clip) step
	const AXIS_W = 30; // px for the dB labels, each side
	// The meter's own colours: steps up to −6 dB green, 0 and +6 dB yellow, +12 dB red
	const BANDS = [
		{ from: VU_DB_FLOOR, to: 0, color: VU_ZONES[0].dim },
		{ from: 0, to: 12, color: VU_ZONES[1].dim },
		{ from: 12, to: DB_TOP, color: VU_ZONES[2].dim },
	];

	// The chip's live meter: the module's level meter, smaller
	const CHIP_VU = { type: 'vu', x: 0, y: 0, w: 4, h: 12 } as const;

	// Per trace: did it clip within the visible window
	const clipped = ref<Record<string, boolean>>({});

	const formatDb = (db: number) => (db <= VU_DB_FLOOR ? '<−42' : db > 0 ? `+${db}` : String(db).replace('-', '−'));

	let dirty = true;
	let raf = 0;
	let lastStats = 0;
	let resizeObserver: ResizeObserver | null = null;

	watch([traces, () => store.windowSec], () => (dirty = true));

	function onClear() {
		store.clear();
		dirty = true;
	}

	// Samples of one buffer inside [from, ∞), oldest first
	function* samples(b: SampleBuffer, from: number) {
		for (let i = 0; i < b.count; i++) {
			const idx = (b.head - b.count + i + BUFFER_CAPACITY) % BUFFER_CAPACITY;
			if (b.t[idx] >= from) yield { t: b.t[idx], db: vuLevelDb(b.v[idx]), clip: vuClipped(b.v[idx]) };
		}
	}

	function draw(now: number) {
		const canvas = canvasRef.value;
		const ctx = canvas?.getContext('2d');
		if (!canvas || !ctx) return;
		const dpr = window.devicePixelRatio || 1;
		const w = canvas.width / dpr;
		const h = canvas.height / dpr;
		const left = AXIS_W;
		const right = w - AXIS_W;
		const plotW = right - left;
		const windowMs = store.windowSec * 1000;
		const from = now - windowMs;
		const x = (t: number) => right - (plotW * (now - t)) / windowMs;
		const y = (db: number) => h - 1 - ((db - VU_DB_FLOOR) / (DB_TOP - VU_DB_FLOOR)) * (h - 6); // top 5px: clip ticks

		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx.fillStyle = METER_GRAPH.bg;
		ctx.fillRect(0, 0, w, h);
		ctx.globalAlpha = 0.6;
		for (const b of BANDS) {
			ctx.fillStyle = b.color;
			ctx.fillRect(left, y(b.to), plotW, y(b.from) - y(b.to));
		}
		ctx.globalAlpha = 1;

		ctx.strokeStyle = METER_GRAPH.grid;
		ctx.fillStyle = METER_GRAPH.axisText;
		ctx.font = '10px sans-serif';
		ctx.lineWidth = 1;

		// dB grid, one line per meter step (6 dB), or every other one when the graph is low
		const dbStep = (h - 6) / ((DB_TOP - VU_DB_FLOOR) / 6) < 14 ? 12 : 6;
		ctx.textBaseline = 'middle';
		for (let db = 12; db > VU_DB_FLOOR; db -= dbStep) {
			const gy = Math.round(y(db)) + 0.5;
			ctx.beginPath();
			ctx.moveTo(left, gy);
			ctx.lineTo(right, gy);
			ctx.stroke();
			ctx.textAlign = 'right';
			ctx.fillText(formatDb(db), left - 4, gy);
			ctx.textAlign = 'left';
			ctx.fillText(formatDb(db), right + 4, gy);
		}
		ctx.textBaseline = 'top';
		ctx.textAlign = 'right';
		ctx.fillText('dB', left - 4, 1);
		ctx.textAlign = 'left';
		ctx.fillText('dB', right + 4, 1);
		ctx.textBaseline = 'alphabetic';

		// Time grid: 10 lines per window, labelled in seconds before now
		const step = windowMs / 10;
		for (let i = 1; i < 10; i++) {
			const gx = Math.round(x(now - i * step)) + 0.5;
			ctx.beginPath();
			ctx.moveTo(gx, 0);
			ctx.lineTo(gx, h);
			ctx.stroke();
			ctx.fillText(`-${(i * step) / 1000}s`, gx + 2, h - 3);
		}

		const newClipped: Record<string, boolean> = {};
		for (const tr of traces.value) {
			const b = store.buffers.get(tr.id);
			if (!b) continue;
			let peak: number | null = null;
			let clip = false;
			let prevT = -Infinity;
			let px = 0;
			let py = 0;
			// See-through, so a line doesn't cover the ones behind it. A hidden trace is drawn fully
			// transparent: nothing shows, but its chip still turns red on a clip.
			const alpha = tr.hidden ? 0 : TRACE_ALPHA;
			ctx.globalAlpha = alpha;
			ctx.strokeStyle = tr.color;
			ctx.fillStyle = tr.color;
			ctx.lineWidth = 1.5;
			ctx.lineJoin = 'round';
			ctx.beginPath();
			// Smoothed: each sample is the control point of a curve between the midpoints around it,
			// so the line rounds the 6 dB steps without overshooting any measured level.
			for (const s of samples(b, from)) {
				const sx = x(s.t);
				const sy = y(s.db);
				if (s.t - prevT > GAP_MS) {
					if (prevT > -Infinity) ctx.lineTo(px, py); // end the previous run at its last sample
					ctx.moveTo(sx, sy);
				} else ctx.quadraticCurveTo(px, py, (px + sx) / 2, (py + sy) / 2);
				[px, py] = [sx, sy];
				prevT = s.t;
				if (peak === null || s.db > peak) peak = s.db;
				if (s.clip) {
					clip = true;
					ctx.fillRect(sx - 1, 0, 2, 4);
				}
			}
			if (prevT > -Infinity) ctx.lineTo(px, py);
			ctx.stroke();
			if (peak !== null && peak > VU_DB_FLOOR) {
				ctx.globalAlpha = alpha * 0.4;
				ctx.setLineDash([2, 4]);
				ctx.lineWidth = 1;
				ctx.beginPath();
				ctx.moveTo(left, y(peak));
				ctx.lineTo(right, y(peak));
				ctx.stroke();
				ctx.setLineDash([]);
			}
			ctx.globalAlpha = 1;
			newClipped[tr.id] = clip;
		}
		if (now - lastStats > STATS_INTERVAL_MS || dirty) {
			clipped.value = newClipped;
			lastStats = now;
		}
	}

	function loop() {
		raf = requestAnimationFrame(loop);
		draw(performance.now());
		dirty = false;
	}

	function resizeCanvas() {
		const canvas = canvasRef.value;
		const body = bodyRef.value;
		if (!canvas || !body) return;
		const dpr = window.devicePixelRatio || 1;
		canvas.width = Math.round(body.clientWidth * dpr);
		canvas.height = Math.round(body.clientHeight * dpr);
		canvas.style.width = `${body.clientWidth}px`;
		canvas.style.height = `${body.clientHeight}px`;
		dirty = true;
	}

	// Drag the top edge: up = taller. Kept between 80px and 60% of the canvas column.
	function startResize(event: MouseEvent) {
		const startY = event.clientY;
		const startH = settingsStore.meterGraphHeight;
		const max = (rootRef.value?.parentElement?.clientHeight ?? 600) * 0.6;
		function onMove(e: MouseEvent) {
			settingsStore.meterGraphHeight = Math.round(Math.max(80, Math.min(max, startH + startY - e.clientY)));
		}
		function onUp() {
			window.removeEventListener('mousemove', onMove);
			window.removeEventListener('mouseup', onUp);
		}
		window.addEventListener('mousemove', onMove);
		window.addEventListener('mouseup', onUp);
	}

	onMounted(() => {
		resizeObserver = new ResizeObserver(resizeCanvas);
		if (bodyRef.value) resizeObserver.observe(bodyRef.value);
		loop();
	});

	onUnmounted(() => {
		cancelAnimationFrame(raf);
		resizeObserver?.disconnect();
	});
</script>
