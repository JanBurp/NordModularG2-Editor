// Copyright (C) 2026 Jan den Besten
// SPDX-License-Identifier: AGPL-3.0-or-later

import './style.css';

import App from './App.vue';
import { createApp, watch } from 'vue';
import { createPinia } from 'pinia';
import piniaPluginPersistedstate from 'pinia-plugin-persistedstate';
import { useSettingsStore } from './store/settings';
import { useUiStore } from './store/ui';
import { useMidiStore } from './store/midi';

const app = createApp(App);
const pinia = createPinia();
pinia.use(piniaPluginPersistedstate);
app.use(pinia);

const settings = useSettingsStore();
const midi = useMidiStore();
window.electronAPI?.setTheme(settings.theme);
// Every device view shares localStorage; follow setting changes made in another view.
window.addEventListener('storage', (e) => {
	if (e.key === settings.$id) settings.$hydrate({ runHooks: true });
	if (e.key === midi.$id) midi.$hydrate();
});

// The Bank Organizer is open in every device view or in none; not saved, so it starts closed.
// null = a view that just started asks; a view with it open answers. The echo of a received
// value changes nothing in the sender, so it stops there.
const ui = useUiStore();
const organizer = new BroadcastChannel('bank-organizer');
organizer.onmessage = (e) => {
	if (e.data === null) {
		if (ui.showBankOrganizer) organizer.postMessage(true);
	} else ui.showBankOrganizer = e.data;
};
watch(
	() => ui.showBankOrganizer,
	(open) => organizer.postMessage(open),
);
organizer.postMessage(null);

app.mount('#app');
