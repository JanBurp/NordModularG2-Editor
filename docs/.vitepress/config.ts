import { defineConfig } from 'vitepress';
import { osKeys } from './osKeys';

const REPO = 'https://github.com/JanBurp/NordModularG2-Editor';
const DONATE = 'https://www.paypal.com/donate/?hosted_button_id=UZE943PYKY5S6';
const SITE = 'https://janburp.github.io/NordModularG2-Editor/';
const TITLE = 'Nord Modular G2 Editor';
const DESCRIPTION =
	'Free, open-source editor for the Clavia Nord Modular G2 synthesizer (G2 Engine, G2 Keyboard, G2X) on macOS, Windows and Linux. Edit patches, performances and banks over USB.';

// Help sidebar groups: [text, page in /help/, NEW for what this editor adds to the original Clavia editor].
const NEW = ' <span class="badge-new">new</span>';
const group = (text: string, pages: [string, string, string?][]) => ({
	text,
	collapsed: false,
	items: pages.map(([t, page, badge = '']) => ({ text: t + badge, link: `/help/${page}` })),
});

export default defineConfig({
	lang: 'en-GB',
	title: TITLE,
	description: DESCRIPTION,
	base: '/NordModularG2-Editor/',
	cleanUrls: true,
	lastUpdated: false,
	sitemap: { hostname: SITE },
	head: [
		['link', { rel: 'icon', href: '/NordModularG2-Editor/favicon.png' }],
		// Show the key commands of the reader's OS (see osKeys.ts); set before the first paint.
		['script', {}, "document.documentElement.classList.add(/Mac|iPhone|iPad/.test(navigator.platform) ? 'os-mac' : 'os-pc');"],
		[
			'meta',
			{
				name: 'keywords',
				content:
					'Nord Modular G2, Nord G2 editor, Clavia, G2 Engine, G2X, patch editor, modular synthesizer, macOS, Windows, Linux, open source',
			},
		],
		['meta', { property: 'og:type', content: 'website' }],
		['meta', { property: 'og:site_name', content: TITLE }],
		['meta', { property: 'og:image', content: `${SITE}help/shots/home-light.png` }],
		['meta', { property: 'og:image:alt', content: 'Nord Modular G2 Editor with a Nord Modular G2' }],
		['meta', { name: 'twitter:card', content: 'summary_large_image' }],
		['meta', { name: 'twitter:image', content: `${SITE}help/shots/home-light.png` }],
		[
			'script',
			{ type: 'application/ld+json' },
			JSON.stringify({
				'@context': 'https://schema.org',
				'@type': 'SoftwareApplication',
				name: TITLE,
				description: DESCRIPTION,
				url: SITE,
				softwareVersion: '0.9.1',
				downloadUrl: `${SITE}getting-started/`,
				operatingSystem: 'macOS, Windows, Linux',
				applicationCategory: 'MultimediaApplication',
				isAccessibleForFree: true,
				offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
				screenshot: `${SITE}help/shots/home-light.png`,
				codeRepository: REPO,
			}),
		],
	],
	// Per page: canonical URL and Open Graph title/description/url.
	transformPageData(page) {
		const url = SITE + page.relativePath.replace(/(^|\/)index\.md$/, '$1').replace(/\.md$/, '');
		const title = page.frontmatter.title ?? page.title ?? TITLE;
		((page.frontmatter.head ??= []) as unknown[]).push(
			['link', { rel: 'canonical', href: url }],
			['meta', { property: 'og:url', content: url }],
			['meta', { property: 'og:title', content: title }],
			['meta', { property: 'og:description', content: page.frontmatter.description ?? DESCRIPTION }],
		);
	},
	markdown: { config: osKeys },
	// IPv4: Vite's default "localhost" binds to ::1 only on macOS, which Firefox may not reach.
	vite: { server: { host: '127.0.0.1', port: 5173 } },

	themeConfig: {
		search: { provider: 'local' },
		outline: 'deep',

		nav: [
			{ text: 'Download', link: '/getting-started/' },
			{ text: 'Help', link: '/help/' },
			{ text: 'Videos', link: '/videos' },
			{ text: 'Technical', link: '/technical/' },
			{ text: 'About', link: '/about' },
			{ text: '♥ Donate', link: DONATE },
		],

		sidebar: [
			{ text: 'Home', link: '/' },
			{ text: 'Getting Started', link: '/getting-started/' },
			{ text: 'Videos', link: '/videos' },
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
				['Sequencer Adjuster', 'sequence-adjuster', NEW],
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
				['Editor MIDI Control', 'editor-midi-control', NEW],
			]),
			group('Editor', [
				['Workspace', 'workspace', NEW],
				['Editor options', 'options'],
			]),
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
			{ text: 'About', link: '/about' },
		],

		socialLinks: [{ icon: 'github', link: REPO }],

		footer: { message: 'Nord Modular G2 Editor — open source, cross-platform.' },
	},
});
