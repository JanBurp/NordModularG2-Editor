import type { MarkdownRenderer } from 'vitepress';

// Key commands are written once for both systems ("⌘/Ctrl F", "⇧⌘/Ctrl L", "Alt-drag", "Shift-click", "Ctrl F8").
// This rule renders each as a Mac and a PC variant, in the editor's own notation (KeyCommandsPage.vue):
// Mac "⇧ ⌘ L", elsewhere "Ctrl+Shift+L". The head script in config.ts shows the one for the reader's OS.
// A key ("F8", "1–8", "Enter", "↑") or a key list ("↑ / ↓", "C · X · V"), all boxed with their modifiers.
const KEY = String.raw`(?:F\d{1,2}|\d–\d|[A-Z][a-z]+|\S)(?=[\s.,;:)]|$)`;
const KEYS = `${KEY}(?: [/·] ${KEY})*`;
// "⇧⌘/Ctrl F" | "Ctrl F8", "Alt 1–8", "Shift+Enter" | a bare "Alt"/"Shift" before "-drag", ": ±16".
const KEY_RE = new RegExp(`([⌥⇧]*)⌘/Ctrl(?: (${KEYS}))?|(?<!/)\\b(Ctrl|Alt|Shift)(?:[ +](${KEYS})|(?=[-:]))`, 'g');
const MAC: Record<string, string> = { Ctrl: '⌃', Alt: '⌥', Shift: '⇧' };

function variants(mods: string | undefined, single: string | undefined, keys: string | undefined): [string, string] {
	const mac = single ? MAC[single] : [...mods!, '⌘'].join(' ');
	const pc = single ?? ['Ctrl', ...(mods!.includes('⌥') ? ['Alt'] : []), ...(mods!.includes('⇧') ? ['Shift'] : [])].join('+');
	return keys ? [`${mac} ${keys}`, `${pc}+${keys}`] : [mac, pc];
}

export function osKeys(md: MarkdownRenderer) {
	const esc = md.utils.escapeHtml;
	md.core.ruler.push('os_keys', (state) => {
		for (const block of state.tokens) {
			for (const [i, token] of (block.children ?? []).entries()) {
				if (token.type !== 'text' || !KEY_RE.test(token.content)) continue;
				KEY_RE.lastIndex = 0;
				const html = esc(token.content).replace(KEY_RE, (_match, mods, cmdKeys, single, singleKeys) => {
					const [mac, pc] = variants(mods, single, cmdKeys ?? singleKeys);
					return `<kbd class="key-mac">${mac}</kbd><kbd class="key-pc">${pc}</kbd>`;
				});
				const out = new state.Token('html_inline', '', 0);
				out.content = html;
				block.children![i] = out;
			}
		}
	});
}
