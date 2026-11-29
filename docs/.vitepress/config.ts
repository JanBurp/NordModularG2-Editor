import { defineConfig } from 'vitepress';
import { fileURLToPath } from 'node:url';

const REPO = 'https://github.com/JanBurp/NordModularG2-Editor';
const DONATE = 'https://www.paypal.com/donate/?hosted_button_id=UZE943PYKY5S6';

// Local dev server: "Edit this page" opens the Markdown file in VS Code; the live site links to GitHub.
const isDev = process.argv.includes('dev');
const docsDir = fileURLToPath(new URL('..', import.meta.url));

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
			{
				text: 'Getting Started',
				link: '/getting-started/',
				items: [
					{ text: 'Windows USB Driver', link: '/getting-started/windows-driver' },
					{ text: 'Linux & Raspberry Pi', link: '/getting-started/linux' },
					{ text: 'MIDI Ports & Controllers', link: '/getting-started/midi' },
					{ text: 'Find & Replace', link: '/getting-started/find-replace' },
				],
			},
			{
				text: 'Help',
				link: '/help/',
				collapsed: false,
				items: [
					{ text: 'Workspace', link: '/help/workspace' },
					{ text: 'Faster patching', link: '/help/patching' },
					{ text: 'Morphs', link: '/help/morphs' },
					{ text: 'Variations', link: '/help/variations' },
					{ text: 'Parameter Pages Overview', link: '/help/parameter-overview' },
					{ text: 'Mini Mutator', link: '/help/mini-mutator' },
					{ text: 'Sequencers', link: '/help/sequencers' },
					{ text: 'Find & Replace', link: '/getting-started/find-replace' },
					{ text: 'Bank Organizer', link: '/help/bank-organizer' },
					{ text: 'Library', link: '/help/library' },
					{ text: 'Meters', link: '/help/meters' },
					{ text: 'MIDI controllers', link: '/getting-started/midi' },
					{ text: 'Module extras', link: '/help/module-extras' },
					{ text: 'Notes & multiple G2s', link: '/help/notes-devices' },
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

		editLink: {
			pattern: isDev ? `vscode://file${docsDir}:path` : `${REPO}/edit/main/docs/:path`,
			text: isDev ? 'Edit this page (VS Code)' : 'Edit this page on GitHub',
		},

		footer: { message: 'Nord Modular G2 Editor — open source, cross-platform.' },
	},
});
