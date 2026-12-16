// Computer keys that play the Virtual Keyboard, Logic "Musical Typing" layout: the home row is the white
// keys from C, the row above the black keys. By KeyboardEvent.code (physical position), so QWERTZ/AZERTY
// keep the same shape. Value: semitones above the base note.
export const KEY_OFFSETS: Record<string, number> = {
	KeyA: 0,
	KeyW: 1,
	KeyS: 2,
	KeyE: 3,
	KeyD: 4,
	KeyF: 5,
	KeyT: 6,
	KeyG: 7,
	KeyY: 8,
	KeyH: 9,
	KeyU: 10,
	KeyJ: 11,
	KeyK: 12,
	KeyO: 13,
	KeyL: 14,
	KeyP: 15,
	Semicolon: 16,
	Quote: 17,
};

// US-layout label of a code, for when the real layout can't be read
export const US_KEY_LABEL: Record<string, string> = Object.fromEntries(
	Object.keys(KEY_OFFSETS).map((code) => [code, code.startsWith('Key') ? code.slice(3) : code === 'Semicolon' ? ';' : "'"]),
);

// The MIDI note a computer key plays, or null when the key plays none or the note is beyond 127.
export function computerKeyNote(code: string, baseNote: number): number | null {
	const offset = KEY_OFFSETS[code];
	if (offset === undefined) return null;
	const note = baseNote + offset;
	return note >= 0 && note <= 127 ? note : null;
}
