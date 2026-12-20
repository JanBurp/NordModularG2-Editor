<template>
	<div ref="rootEl" tabindex="-1" class="flex select-none outline-none" data-testid="virtual-keyboard" @pointerdown="focusPanel">
		<div class="flex flex-col gap-2 px-2 py-2 border-line-subtle shrink-0 justify-between">
			<div class="flex gap-2 justify-between">
				<Button class="w-6" variant="default" size="small" hint="keyboardScroll" @click="scrollOctave(-1)">&lt;&lt;</Button>
				<Button class="w-6" variant="default" size="small" hint="keyboardScroll" @click="scrollBy(-1)">&lt;</Button>
				<Button class="w-6" variant="default" size="small" hint="keyboardScroll" @click="scrollBy(1)">&gt;</Button>
				<Button class="w-6" variant="default" size="small" hint="keyboardScroll" @click="scrollOctave(1)">&gt;&gt;</Button>
			</div>
			<div class="flex gap-1 justify-between">
				<Button variant="toggle" :active="drone" hint="keyboardDrone" @click="toggleDrone">Drone</Button>
				<Button variant="toggle" :active="repeat" hint="keyboardRepeat" @click="toggleRepeat">Repeat</Button>
			</div>
		</div>

		<div ref="keysEl" class="relative flex-1 bg-surface-1 overflow-hidden touch-none" :style="{ height: `${WHITE_H}px` }">
			<div
				v-for="k in keys"
				:key="k.note"
				class="absolute top-0 rounded-b-sm cursor-pointer"
				:class="k.black ? 'bg-black' : 'bg-white border border-neutral-400'"
				:style="keyStyle(k)"
				@pointerdown.prevent="pointerDown($event, k.note)"
				@pointerenter="glideTo(k.note)"
				@mouseenter="showHint('keyboardKeys')"
				@mouseleave="clearHint"
			>
				<div v-if="k.note % 12 === 0" class="absolute bottom-1 text-xs leading-none text-neutral-500 pointer-events-none w-full text-center">
					{{ midiNoteName(k.note) }}
				</div>
				<div
					v-if="settings.computerKeyboard && keyLabels.has(k.note)"
					class="absolute top-1 text-center text-[10px] leading-none pointer-events-none"
					:class="k.black ? 'w-full text-neutral-300' : 'text-neutral-500'"
					:style="k.black ? undefined : labelGapStyle(k.note)"
				>
					{{ keyLabels.get(k.note) }}
				</div>
				<span v-if="dotFull(k.note) || lastPlayed.has(k.note)" class="absolute left-1/2 -translate-x-1/2 w-3 h-3 rounded-full" :class="dotClass(k)" />
			</div>
		</div>
		<div class="flex flex-col gap-2 px-2 py-2 shrink-0 justify-center">
			<label class="flex items-center gap-2 cursor-pointer" @mouseenter="showHint('keyboardStoredNotes')" @mouseleave="clearHint">
				<CheckBox v-model="settings.showStoredNotes" />
				<span class="text-xs text-content-secondary" @click="settings.toggleShowStoredNotes()">Show stored</span>
			</label>
			<label class="flex items-center gap-2 cursor-pointer" @mouseenter="showHint('keyboardPollNotes')" @mouseleave="clearHint">
				<CheckBox v-model="settings.pollPlayingNotes" />
				<span class="text-xs text-content-secondary" @click="settings.togglePollPlayingNotes()">Show played</span>
			</label>
			<label class="flex items-center gap-2 cursor-pointer" @mouseenter="showHint('keyboardComputerKeys')" @mouseleave="clearHint">
				<CheckBox v-model="settings.computerKeyboard" />
				<span class="text-xs text-content-secondary" @click="settings.toggleComputerKeyboard()">Use Keyboard</span>
			</label>
		</div>

		<!-- Velocity reaches only the virtual G2: a G2's play-note always plays 127 -->
		<div v-if="device.isVirtual" class="flex flex-col py-2 pr-2 shrink-0" @mouseenter="showHint('keyboardVelocity')" @mouseleave="clearHint">
			<Slider v-model="velocity" vertical :min="1" :max="127" />
		</div>
	</div>
</template>

<script setup lang="ts">
	import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
	import Button from './Button.vue';
	import CheckBox from '../common/CheckBox.vue';
	import Slider from '../common/Slider.vue';
	import { noteSentRecently, useDeviceStore } from '../../store/device';
	import { useSlotsStore } from '../../store/slots';
	import { useUiStore } from '../../store/ui';
	import { useLedStore } from '../../store/led';
	import { useSettingsStore } from '../../store/settings';
	import { getModule } from '../../renderer/nmg2mods';
	import { MidiNote as midiNoteName } from '../../renderer/parammap';
	import { isBlackNote } from '../../renderer/pianoRoll';
	import { parseCurrentVoices, playedNotes, type CurrentVoice } from '../../parser/nmg2PatchParser';
	import { useStatusHint } from '../../composables/useStatusHint';
	import { computerKeyNote, KEY_OFFSETS, US_KEY_LABEL } from '../../midi/computerKeyboard';
	import { isFormField } from '../../utils/focus';

	const { showHint, clearHint } = useStatusHint();

	interface KeyInfo {
		note: number;
		black: boolean;
		x: number;
	}

	// Proportions and black-key placement follow a real keyboard (Wikimedia Commons PianoKeyboard.svg:
	// 23-wide white keys, 13×80 black keys on 120-high whites). Black keys aren't centred on the
	// white-key boundary: C#/D# lean outward within C–E, F#/G#/A# are spread across F–B.
	const WHITE_W = 22;
	const WHITE_H = 80; // also the panel's height: just room for the three checkboxes
	const BLACK_W_FRAC = 13 / 23;
	const BLACK_H_FRAC = 80 / 120;
	// Black key's left edge relative to the left edge of the white key just below it, in white-key widths.
	const BLACK_OFFSET: Record<number, number> = {
		1: 14.333 / 23,
		3: 18.667 / 23,
		6: 13.25 / 23,
		8: 16.25 / 23,
		10: 19.75 / 23,
	};
	const REPEAT_MS = 500; // A guess: the manual says only "play repeatedly" with no rate given.

	const device = useDeviceStore();
	const slotsStore = useSlotsStore();
	const uiStore = useUiStore();
	const ledStore = useLedStore();
	const settings = useSettingsStore();

	// Full dot: a note the editor is sounding now (always shown) or, with setting Playing, a key played
	// on the G2. The Virtual Keyboard's own notes follow its Repeat blink; others (e.g. MIDI note
	// forward) come from the device store.
	function dotFull(note: number): boolean {
		return sounding.value.has(note) ? dotVisible.value : device.heldNotes.includes(note) || g2Held.value.has(note);
	}

	function dotClass(k: KeyInfo): string {
		if (dotFull(k.note)) return k.black ? 'bg-white bottom-2' : 'bg-black bottom-4';
		return k.black ? 'bg-neutral-500 bottom-2' : 'bg-neutral-300 bottom-4'; // dimmed, without opacity so it stays visible on black keys
	}

	// Dimmed dot (setting Stored): the focused slot's G2 voice table, i.e. what the G2 would store with
	// the patch now. Live while polling (setting Playing; get-current-note, ~7 ms a request), else the
	// notes saved in the patch. The poll runs only while this keyboard is shown (mounted via v-if).
	const CURRENT_NOTE_POLL_MS = 100;
	const liveNotes = ref<number[] | null>(null);
	// Keys played into the G2 itself (e.g. its MIDI IN), guessed from successive polls (there is no held
	// flag):
	// - press: a voice's note or attack changed;
	// - release: the last-event note changed to a held note without a press of it (a release only
	//   rewrites last.note). Missed when the released note was already the last event, or when several
	//   events fall between two polls;
	// - silence: an Env module's LED in the focused patch went off, so nothing sounds any more; this
	//   clears whatever the two rules above missed, at the latest once the envelope has faded.
	const SENT_BY_EDITOR_MS = 500; // the editor's own notes (always 127/127) are shown via heldNotes
	let prev: { last: CurrentVoice; voices: CurrentVoice[] } | null = null;
	let prevSlot: string | null = null; // slot `prev` was read from
	const heldVoices = ref(new Map<number, number>()); // voice index → held note
	const g2Held = computed(() => new Set(heldVoices.value.values()));

	function trackHeld(cur: { last: CurrentVoice; voices: CurrentVoice[] }) {
		const held = new Map(heldVoices.value);
		if (prev?.voices.length === cur.voices.length) {
			const pressed = new Set<number>();
			cur.voices.forEach((v, i) => {
				const p = prev!.voices[i];
				if (v.note === p.note && v.attack === p.attack) return;
				pressed.add(v.note);
				if (noteSentRecently(v.note, SENT_BY_EDITOR_MS)) held.delete(i);
				else held.set(i, v.note);
			});
			const n = cur.last.note;
			if (n !== prev.last.note && !pressed.has(n)) for (const [i, h] of held) if (h === n) held.delete(i);
		}
		prev = cur;
		heldVoices.value = held;
	}

	// Any LED on of an Env module with KB on (keyboard-gated) in the focused slot's voice area. LEDs are
	// pushed by the G2, not polled. Envelopes without a KB button (EnvH, EnvD) or with KB off may be
	// gated by anything (LFO, sequencer), so they say nothing about the keyboard.
	const envLedOn = computed(() => {
		const slot = uiStore.slotInFocus;
		const modules = slot ? (slotsStore.getPatchForSlot(slot)?.areas[1]?.modules ?? []) : [];
		return modules.some((m) => {
			const def = getModule(m.type);
			const kb = def?.params?.findIndex((p) => p.name === 'KB') ?? -1;
			return def?.page?.name === 'Env' && kb >= 0 && m.lv?.[uiStore.variation * m.pcnt + kb] === 1 && ledStore.getLedState('va', m.index, 'led-0');
		});
	});
	watch(envLedOn, (on) => {
		if (!on) heldVoices.value = new Map();
	});

	function resetLive() {
		liveNotes.value = null;
		prev = null;
		heldVoices.value = new Map();
	}
	let notePollTimer: ReturnType<typeof setInterval> | null = null;
	let notePollPending = false; // skip a tick while the previous request is still in the daemon queue

	async function pollCurrentNotes() {
		const slot = uiStore.slotInFocus;
		if (!slot || !device.connected || !settings.pollPlayingNotes) {
			resetLive();
			return;
		}
		if (notePollPending || document.hidden) return; // no polling while the window is minimised/hidden
		notePollPending = true;
		try {
			const hex: string | null = JSON.parse(await window.cli.run(['get-current-note', slot]));
			if (hex === null) return resetLive(); // no reply (G2 busy)
			const bytes = Uint8Array.from(hex.match(/../g) ?? [], (h) => parseInt(h, 16));
			if (slot !== uiStore.slotInFocus || slot !== prevSlot) resetLive(); // another slot's table: start over
			prevSlot = slot;
			if (slot !== uiStore.slotInFocus) return;
			const cur = parseCurrentVoices(bytes.subarray(3)); // skip the section header
			liveNotes.value = playedNotes(cur.voices);
			trackHeld(cur);
		} catch {
			resetLive();
		} finally {
			notePollPending = false;
		}
	}

	const lastPlayed = computed(() => {
		const slot = uiStore.slotInFocus;
		if (!settings.showStoredNotes) return new Set<number>();
		return new Set(liveNotes.value ?? (slot ? (slotsStore.getPatchForSlot(slot)?.currentNotes ?? []) : []));
	});

	// The panel takes the focus when shown or clicked (a key's pointerdown is prevented, so it wouldn't),
	// so the keys typed next aren't held by e.g. a text field
	const rootEl = ref<HTMLElement | null>(null);
	// Not over the velocity slider, which takes the focus itself (for its arrow keys)
	function focusPanel(e: PointerEvent) {
		if (!(e.target as Element).closest('[role=slider]')) rootEl.value?.focus();
	}
	const keysEl = ref<HTMLElement | null>(null);
	const containerWidth = ref(600);
	let resizeObserver: ResizeObserver | null = null;

	const visibleWhiteCount = computed(() => Math.max(7, Math.floor(containerWidth.value / WHITE_W)));

	// Opens where the computer keys are (default C3, the middle of the range), so their letters are in view
	const firstNote = ref(settings.computerKeyboardBase);

	function whiteCountFrom(note: number): number {
		let count = 0;
		for (let n = note; n <= 127; n++) if (!isBlackNote(n)) count++;
		return count;
	}

	// firstNote is the scroll position the user set; if the window is wider than what's needed to
	// reach note 127 from there, pull the start down to actually use the extra width instead of
	// leaving it blank — capped at 0, since note 127 is a real ceiling (there are no higher notes).
	// Steps a full octave at a time (not note-by-note) so the leftmost note only ever changes in
	// whole-octave jumps as the window resizes, instead of drifting unpredictably.
	const renderFirstNote = computed(() => {
		let start = firstNote.value;
		while (start > 0 && whiteCountFrom(start) < visibleWhiteCount.value) start = Math.max(0, start - 12);
		return start;
	});

	const keys = computed<KeyInfo[]>(() => {
		const result: KeyInfo[] = [];
		let whiteIdx = 0;
		let note = renderFirstNote.value;
		while (whiteIdx < visibleWhiteCount.value && note <= 127) {
			if (isBlackNote(note)) {
				result.push({ note, black: true, x: (whiteIdx - 1 + BLACK_OFFSET[note % 12]) * WHITE_W });
			} else {
				result.push({ note, black: false, x: whiteIdx * WHITE_W });
				whiteIdx++;
			}
			note++;
		}
		return result;
	});

	// A white key's letter sits at the black keys' level: centred in the white gap between its neighbouring
	// black keys (positions as in `keys`, in this key's own white-key widths).
	function labelGapStyle(note: number) {
		const pc = note % 12;
		const from = isBlackNote(note - 1) ? BLACK_OFFSET[(pc + 11) % 12] - 1 + BLACK_W_FRAC : 0;
		const to = isBlackNote(note + 1) ? BLACK_OFFSET[(pc + 1) % 12] : 1;
		return { left: `${from * WHITE_W}px`, width: `${(to - from) * WHITE_W}px` };
	}

	function keyStyle(k: KeyInfo) {
		if (!k.black) return { left: `${k.x}px`, width: `${WHITE_W}px`, height: `${WHITE_H}px`, zIndex: 1 };
		return { left: `${k.x}px`, width: `${WHITE_W * BLACK_W_FRAC}px`, height: `${WHITE_H * BLACK_H_FRAC}px`, zIndex: 2 };
	}

	// The notes the Virtual Keyboard is sounding now → the velocity they were struck with (undefined:
	// the default). Several only on the virtual G2: a G2's play-note has one key.
	const sounding = ref(new Map<number, number | undefined>());
	const dotVisible = ref(true); // only ever false between Repeat strikes
	const velocity = ref(100); // of keys played here; reaches only the virtual G2 (a G2 plays 127)
	const drone = ref(false);
	const repeat = ref(false);
	let repeatTimer: ReturnType<typeof setInterval> | null = null;

	function noteOn(note: number, velocity?: number) {
		device.playNote(note, true, velocity);
		sounding.value = new Map(sounding.value).set(note, velocity);
	}

	function noteOff(note: number) {
		device.playNote(note, false);
		const s = new Map(sounding.value);
		s.delete(note);
		sounding.value = s;
		if (s.size === 0) dotVisible.value = true;
	}

	function silence() {
		for (const note of sounding.value.keys()) noteOff(note);
	}

	// `poly`: add the note to those sounding instead of replacing them.
	function pressKey(note: number, poly = false, velocity?: number) {
		if (sounding.value.has(note)) {
			// With Drone/Repeat a key latches: clicking the sounding key again turns it off.
			if (drone.value || repeat.value) noteOff(note);
			return;
		}
		if (!poly) silence();
		noteOn(note, velocity);
		dotVisible.value = true;
		if (repeat.value) startRepeatTimer(); // fresh press resets the re-strike window, matching the reference
	}

	// Mirrors the reference: a key release only silences the note when neither Drone nor Repeat
	// is engaged — that's exactly what those two toggles mean.
	function releaseNote(note: number) {
		if (!drone.value && !repeat.value && sounding.value.has(note)) noteOff(note);
	}

	let pointerHeld = false;
	let pointerNote: number | null = null; // the note the mouse/touch pointer played

	function pointerDown(e: PointerEvent, note: number) {
		// Touch implicitly captures the pointer to the first key, which would stop pointerenter firing
		// on the others — release it so a held finger can glide across keys like the mouse does.
		(e.target as Element).releasePointerCapture(e.pointerId);
		pointerHeld = true;
		pointerNote = note;
		pressKey(note, false, velocity.value);
	}

	// Moving onto another key while the pointer is held plays that key instead.
	function glideTo(note: number) {
		if (!pointerHeld || sounding.value.has(note)) return;
		pointerNote = note;
		pressKey(note, false, velocity.value);
	}

	function releaseKey() {
		pointerHeld = false;
		if (pointerNote !== null) releaseNote(pointerNote);
		pointerNote = null;
	}

	function scrollBy(semitones: number) {
		silence(); // the sounding keys may be about to scroll out of view
		firstNote.value = Math.max(0, Math.min(127, firstNote.value + semitones));
	}

	// << >>: the computer keys move along by the octave too
	function scrollOctave(octaves: number) {
		scrollBy(octaves * 12);
		settings.setComputerKeyboardBase(settings.computerKeyboardBase + octaves * 12);
	}

	// Computer keys play the keyboard (Logic "Musical Typing") while Use Keyboard is on; Caps Lock switches it (Bitwig).
	// Then every key without Cmd/Ctrl/Alt except the arrows, modifiers and F-keys is taken, also those that play nothing, so a slip
	// can't fire a plain-key shortcut. Keys typed into a text field or a dialog are left alone.
	const VELOCITY_STEP = 10;
	const PASS_THROUGH_KEYS = /^(Shift|Control|Alt|AltGraph|Meta|CapsLock|F\d{1,2})$/;
	const COMPUTER_KEY_SPAN = Math.max(...Object.values(KEY_OFFSETS)); // semitones from key A to the last key
	const typedKeys = new Map<string, number>(); // KeyboardEvent.code held down → the note it played

	// Z/X: the computer keys move along the keyboard; the view follows only when they'd leave it.
	function shiftTypingOctave(octaves: number) {
		settings.setComputerKeyboardBase(settings.computerKeyboardBase + octaves * 12);
		const base = settings.computerKeyboardBase;
		const lastShown = keys.value[keys.value.length - 1]?.note ?? 127;
		if (base < renderFirstNote.value || Math.min(127, base + COMPUTER_KEY_SPAN) > lastShown) firstNote.value = base;
	}
	const layoutLabels = ref<Record<string, string>>(US_KEY_LABEL); // the user's layout once read

	const keyLabels = computed(() => {
		const labels = new Map<number, string>();
		for (const code of Object.keys(KEY_OFFSETS)) {
			const note = computerKeyNote(code, settings.computerKeyboardBase);
			if (note !== null) labels.set(note, layoutLabels.value[code].toUpperCase());
		}
		return labels;
	});

	function keysOwnedElsewhere(e: KeyboardEvent): boolean {
		return (
			isFormField(document.activeElement) ||
			isFormField(e.target) ||
			uiStore.showQuickAdd ||
			uiStore.showKeyCommandsPage ||
			!!document.querySelector('[role=dialog], [role=menu]')
		);
	}

	function takesKey(e: KeyboardEvent): boolean {
		// Not while typing into a field, where Caps Lock means capitals
		if (e.code === 'CapsLock' && !keysOwnedElsewhere(e)) settings.computerKeyboard = e.getModifierState('CapsLock');
		// The arrows play nothing and stay with the parameter in focus. Modifiers (also their own keyup, where
		// e.altKey etc. are already false) and F-keys stay with the editor's hold modes and overlays.
		if (
			!settings.computerKeyboard ||
			e.ctrlKey ||
			e.metaKey ||
			e.altKey ||
			e.key.startsWith('Arrow') ||
			PASS_THROUGH_KEYS.test(e.key) ||
			keysOwnedElsewhere(e)
		)
			return false;
		e.preventDefault();
		e.stopImmediatePropagation();
		return true;
	}

	function onTypingKeyDown(e: KeyboardEvent) {
		if (!takesKey(e) || e.repeat) return;
		if (e.code === 'KeyZ' || e.code === 'KeyX') shiftTypingOctave(e.code === 'KeyZ' ? -1 : 1);
		else if (e.code === 'KeyC' || e.code === 'KeyV')
			velocity.value = Math.max(1, Math.min(127, velocity.value + (e.code === 'KeyC' ? -VELOCITY_STEP : VELOCITY_STEP)));
		else {
			const note = computerKeyNote(e.code, settings.computerKeyboardBase);
			if (note === null) return;
			typedKeys.set(e.code, note);
			pressKey(note, device.isVirtual, velocity.value);
		}
	}

	// A held key is released even when typing has been switched off meanwhile.
	function onTypingKeyUp(e: KeyboardEvent) {
		const note = typedKeys.get(e.code);
		if (note !== undefined) {
			typedKeys.delete(e.code);
			releaseNote(note);
		}
		takesKey(e);
	}

	// The window gets no keyup for keys released while it's in the background.
	function releaseTypedKeys() {
		for (const note of typedKeys.values()) releaseNote(note);
		typedKeys.clear();
	}

	// The daemon runs commands one at a time, so a strike is skipped while the previous one is still
	// in flight — otherwise a slow device lets the timer pile up an unbounded backlog that outlives
	// Repeat being switched off and delays every other command (e.g. Save to Synth).
	let strikePending = false;

	function strikeRepeat() {
		if (sounding.value.size === 0 || strikePending) return;
		strikePending = true;
		const notes = [...sounding.value];
		for (const [note] of notes) device.playNote(note, false);
		Promise.all(notes.map(([note, vel]) => device.playNote(note, true, vel))).finally(() => (strikePending = false));
		dotVisible.value = true; // blink: visible for the first half of each repeat period
		setTimeout(() => {
			if (repeat.value) dotVisible.value = false;
		}, REPEAT_MS / 2);
	}

	function startRepeatTimer() {
		stopRepeatTimer();
		repeatTimer = setInterval(strikeRepeat, REPEAT_MS);
	}

	function stopRepeatTimer() {
		if (repeatTimer !== null) {
			clearInterval(repeatTimer);
			repeatTimer = null;
		}
	}

	// Drone and Repeat are mutually exclusive. Switching from one to the other keeps the latched notes
	// (now held, or now repeated); switching the active one off silences them.
	function toggleDrone() {
		drone.value = !drone.value;
		if (drone.value) {
			repeat.value = false;
			stopRepeatTimer();
			dotVisible.value = true;
		} else {
			silence();
		}
	}

	function toggleRepeat() {
		repeat.value = !repeat.value;
		if (repeat.value) {
			drone.value = false;
			// No immediate strike: stay silent until a key is clicked (or re-strike the notes Drone was holding).
			startRepeatTimer();
		} else {
			stopRepeatTimer();
			silence();
		}
	}

	onMounted(() => {
		window.addEventListener('pointerup', releaseKey);
		window.addEventListener('pointercancel', releaseKey);
		// Capture: ahead of the plain-key shortcuts (App.vue, useModuleKeyboard) on the same window
		window.addEventListener('keydown', onTypingKeyDown, true);
		window.addEventListener('keyup', onTypingKeyUp, true);
		window.addEventListener('blur', releaseTypedKeys);
		// Keyboard Map API (Chromium): the labels of the user's own layout, e.g. Z on QWERTZ's KeyY
		(navigator as typeof navigator & { keyboard?: { getLayoutMap(): Promise<Map<string, string>> } }).keyboard
			?.getLayoutMap()
			.then((map) => (layoutLabels.value = Object.fromEntries(Object.keys(US_KEY_LABEL).map((code) => [code, map.get(code) ?? US_KEY_LABEL[code]]))))
			.catch(() => {});
		rootEl.value?.focus();
		notePollTimer = setInterval(pollCurrentNotes, CURRENT_NOTE_POLL_MS);
		if (keysEl.value) {
			resizeObserver = new ResizeObserver((entries) => {
				containerWidth.value = entries[0].contentRect.width;
			});
			resizeObserver.observe(keysEl.value);
		}
	});

	onUnmounted(() => {
		window.removeEventListener('pointerup', releaseKey);
		window.removeEventListener('pointercancel', releaseKey);
		window.removeEventListener('keydown', onTypingKeyDown, true);
		window.removeEventListener('keyup', onTypingKeyUp, true);
		window.removeEventListener('blur', releaseTypedKeys);
		resizeObserver?.disconnect();
		if (notePollTimer !== null) clearInterval(notePollTimer);
		stopRepeatTimer();
		// Drone and Repeat deliberately do not survive a close, and any sounding note is silenced —
		// reopening the toolbar should never inherit a drone.
		silence();
	});
</script>
