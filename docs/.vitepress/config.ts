import { defineConfig } from 'vitepress';

const REPO = 'https://github.com/JanBurp/NordModularG2-Editor';
const DONATE = 'https://www.paypal.com/donate/?hosted_button_id=UZE943PYKY5S6';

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
			{
				text: 'Basics',
				collapsed: false,
				items: [
					{ text: 'Overview', link: '/help/overview' },
					{ text: 'Toolbars', link: '/help/toolbars' },
					{ text: 'Patch area', link: '/help/patch-area' },
					{ text: 'Modules', link: '/help/modules' },
					{ text: 'Parameters', link: '/help/parameters' },
					{ text: 'Cables', link: '/help/cables' },
					{ text: 'Parameter Pages', link: '/help/parameter-pages' },
					{ text: 'Patch notes', link: '/help/patch-notes' },
					{ text: 'Keyboard', link: '/help/keyboard' },
					{ text: 'Browser', link: '/help/browser' },
					{ text: 'Synth, Performance & Patch Settings', link: '/help/settings' },
					{ text: 'Files & the G2', link: '/help/files' },
					{ text: 'Key commands', link: '/help/key-commands' },
				],
			},
			{
				text: 'Editor extras',
				collapsed: false,
				items: [
					{ text: 'Workspace', link: '/help/workspace' },
					{ text: 'Faster patching', link: '/help/patching' },
					{ text: 'Morphs', link: '/help/morphs' },
					{ text: 'Variations', link: '/help/variations' },
					{ text: 'Parameter Pages Overview', link: '/help/parameter-overview' },
					{ text: 'Mini Mutator', link: '/help/mini-mutator' },
					{ text: 'Patch Adjuster & Mutator', link: '/help/patch-mutator' },
					{ text: 'Sequence Adjuster', link: '/help/sequence-adjuster' },
					{ text: 'Find & Replace', link: '/getting-started/find-replace' },
					{ text: 'Bank Organizer', link: '/help/bank-organizer' },
					{ text: 'Library', link: '/help/library' },
					{ text: 'CPU & Memory', link: '/help/cpu' },
					{ text: 'VU Meters & Graph', link: '/help/vu-meters' },
					{ text: 'MIDI CC', link: '/help/midi-cc' },
					{ text: 'MIDI controllers', link: '/getting-started/midi' },
					{ text: 'Editor options', link: '/help/options' },
				],
			},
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
