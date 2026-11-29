import { defineConfig } from 'vitepress';

const REPO = 'https://github.com/JanBurp/NordModularG2-Editor';
const DONATE = 'https://www.paypal.com/donate/?hosted_button_id=UZE943PYKY5S6';

// Help sidebar groups: [text, page in /help/, NEW for what this editor adds to the original Clavia editor].
const NEW = ' <span class="badge-new">new</span>';
const group = (text: string, pages: [string, string, string?][]) => ({
	text,
	collapsed: false,
	items: pages.map(([t, page, badge = '']) => ({ text: t + badge, link: `/help/${page}` })),
});

export default defineConfig({
	title: 'Nord Modular G2 Editor',
	description: 'Cross-platform editor for the Nord Modular G2 synthesizer',
	base: '/NordModularG2-Editor/',
	cleanUrls: true,
	lastUpdated: false,
	head: [['link', { rel: 'icon', href: '/NordModularG2-Editor/favicon.png' }]],
	// IPv4: Vite's default "localhost" binds to ::1 only on macOS, which Firefox may not reach.
	vite: { server: { host: '127.0.0.1', port: 5173 } },

	themeConfig: {
		search: { provider: 'local' },
		outline: 'deep',

		nav: [
			{ text: 'Download', link: '/getting-started/' },
			{ text: 'Help', link: '/help/' },
			{ text: 'Technical', link: '/technical/' },
			{ text: '♥ Donate', link: DONATE },
		],

		sidebar: [
			{ text: 'Home', link: '/' },
			{ text: 'Getting Started', link: '/getting-started/' },
			{ text: 'Help', link: '/help/' },
			group('Basics', [
				['Overview', 'overview'],
				['Toolbars', 'toolbars'],
				['Patch area', 'patch-area'],
				['Modules', 'modules'],
				['Hidden modules', 'hidden-modules', NEW],
				['Cables', 'cables'],
				['Parameters', 'parameters'],
				['Files & the G2', 'files'],
				['Key commands', 'key-commands'],
			]),
			group('Sound', [
				['Variations', 'variations'],
				['Morphs', 'morphs'],
				['Parameter Pages', 'parameter-pages'],
				['Keyboard', 'keyboard'],
				['Synth, Performance & Patch Settings', 'settings'],
				['Patch notes', 'patch-notes'],
				['VU Meters & Graph', 'vu-meters', NEW],
			]),
			group('Patch tools', [
				['Patch Adjuster', 'patch-adjuster'],
				['Sequence Adjuster', 'sequence-adjuster', NEW],
				['Patch Mutator', 'patch-mutator'],
				['Find & Replace', 'find-replace', NEW],
				['Library', 'library', NEW],
			]),
			group('G2 & banks', [
				['Browser', 'browser'],
				['Bank Organizer', 'bank-organizer', NEW],
				['CPU & Memory', 'cpu'],
			]),
			group('MIDI', [
				['MIDI CC', 'midi-cc'],
				['MIDI Ports & Controllers', 'midi-controllers', NEW],
			]),
			group('Editor', [
				['Workspace', 'workspace', NEW],
				['Editor options', 'options'],
			]),
			{ text: 'Other Editors', link: '/alternatives' },
			{
				text: 'Contributing',
				link: '/contributing/',
				collapsed: true,
				items: [{ text: 'Bug Reports', link: '/contributing/bug-reports' }],
			},
			{
				text: 'Technical Reference',
				link: '/technical/',
				collapsed: true,
				items: [
					{ text: 'Development Setup', link: '/technical/development-setup' },
					{ text: 'CLI Commands', link: '/technical/cli-commands' },
					{ text: 'USB Protocol', link: '/technical/usb-protocol' },
					{ text: 'Patch File Format', link: '/technical/patch-format' },
				],
			},
		],

		socialLinks: [{ icon: 'github', link: REPO }],

		footer: { message: 'Nord Modular G2 Editor — open source, cross-platform.' },
	},
});
