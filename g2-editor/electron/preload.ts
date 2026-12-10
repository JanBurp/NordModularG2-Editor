import { contextBridge, ipcRenderer } from 'electron';
import type { ConnectedDeviceInfo, DeviceAction, DeviceSummary, MenuAction, MenuState, NativeEditCommand } from '../src/types/index';

function now(): string {
	const d = new Date();
	return [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, '0')).join(':') + '.' + String(d.getMilliseconds()).padStart(3, '0');
}

/* on/off pair that only removes the listeners registered through it, so unrelated
 * listeners on the same channel are left alone. */
function listenerGroup(channel: string) {
	const wrapped = new Set<(...args: any[]) => void>();
	return {
		on: (handler: (...args: any[]) => void) => {
			const w = (_: unknown, ...args: any[]) => handler(...args);
			wrapped.add(w);
			ipcRenderer.on(channel, w);
		},
		off: () => {
			for (const w of wrapped) ipcRenderer.removeListener(channel, w);
			wrapped.clear();
		},
	};
}

const menuAction = listenerGroup('menu:action');
const openFile = listenerGroup('file:open');
const devicesChanged = listenerGroup('devices:changed');
const devicesAction = listenerGroup('devices:action');
const devicesAssigned = listenerGroup('devices:assigned');
const watchEvent = listenerGroup('cli:watch-event');
const watchDone = listenerGroup('cli:watch-done');
const deviceDisconnected = listenerGroup('cli:device-disconnected');
const storageChanged = listenerGroup('storage:changed');
const dragHover = listenerGroup('drag:hover');
const dragLeave = listenerGroup('drag:leave');
const dragDrop = listenerGroup('drag:drop');

contextBridge.exposeInMainWorld('electronAPI', {
	isOffline: process.env.VITE_DEV_OFFLINE === 'true',
	isMac: process.platform === 'darwin',
	platform: process.platform,
	patches: {
		list: (folder: string) => ipcRenderer.invoke('patches:list', folder),
		load: (filepath: string) => ipcRenderer.invoke('patches:load', filepath),
		setFolder: () => ipcRenderer.invoke('patches:set-folder'),
		builtinPath: (name: string) => ipcRenderer.invoke('patches:builtin-path', name),
		initLoadPath: (slot: number) => ipcRenderer.invoke('patches:init-load-path', slot),
		initSavePath: (slot: number) => ipcRenderer.invoke('patches:init-save-path', slot),
		storageDir: (custom?: string) => ipcRenderer.invoke('patches:storage-dir', custom),
		storageRemove: (filepath: string) => ipcRenderer.invoke('patches:storage-remove', filepath),
		storageCopy: (from: string, to: string) => ipcRenderer.invoke('patches:storage-copy', from, to),
		storageBankCopy: (folder: string, pchList?: string) => ipcRenderer.invoke('patches:storage-bank-copy', folder, pchList),
		libraryDir: (custom?: string) => ipcRenderer.invoke('patches:library-dir', custom),
		librarySave: (filepath: string, data: number[]) => ipcRenderer.invoke('patches:library-save', filepath, data),
		libraryMove: (from: string, to: string) => ipcRenderer.invoke('patches:library-move', from, to),
		libraryRemove: (filepath: string) => ipcRenderer.invoke('patches:library-remove', filepath),
		reveal: (filepath: string) => ipcRenderer.invoke('patches:reveal', filepath),
		onStorageChanged: (cb: () => void) => storageChanged.on(cb),
		offStorageChanged: () => storageChanged.off(),
	},

	loadHelp: (shortName: string) => ipcRenderer.invoke('help:load', shortName),
	loadModuleGraphics: () => ipcRenderer.invoke('modules:load-graphics'),

	onMenuAction: (cb: (action: MenuAction) => void) => menuAction.on(cb),
	offMenuAction: () => menuAction.off(),
	// Registers the listener, then tells main this window can take files (flushes any queued ones).
	onOpenFile: (cb: (filepath: string) => void) => {
		openFile.on(cb);
		ipcRenderer.invoke('app:open-file-ready');
	},
	offOpenFile: () => openFile.off(),
	updateRecentFiles: (files: { path: string; kind: 'patch' | 'performance' }[]) => ipcRenderer.send('recent-files:update', files),
	updateMenuState: (state: MenuState) => ipcRenderer.send('menu-state:update', state),

	savePatch: (filepath: string, data: number[]) => ipcRenderer.invoke('patch:save', filepath, data),
	showSaveDialog: (defaultName?: string, folder?: string) => ipcRenderer.invoke('patch:save-dialog', defaultName, folder),
	showSavePerfDialog: (defaultName?: string, folder?: string) => ipcRenderer.invoke('perf:save-dialog', defaultName, folder),
	openPatchDialog: (kind?: 'patch' | 'performance') => ipcRenderer.invoke('patch:open-dialog', kind),
	selectBankFolder: (defaultPath?: string) => ipcRenderer.invoke('bank:select-folder', defaultPath),
	selectPchListFile: () => ipcRenderer.invoke('bank:select-pchlist'),
	exportMidiProfile: (name: string, json: string) => ipcRenderer.invoke('midi:export-profile', name, json),
	importMidiProfiles: () => ipcRenderer.invoke('midi:import-profiles'),
	chooseCanvasBackground: () => ipcRenderer.invoke('canvas:choose-background'),
	readCanvasBackground: (name: string) => ipcRenderer.invoke('canvas:read-background', name),
	getAppInfo: () => ipcRenderer.invoke('app:info'),
	getLatestVersion: () => ipcRenderer.invoke('app:latestVersion'),
	claimStartupSplash: () => ipcRenderer.invoke('app:claim-startup-splash'),
	openExternal: (url: string) => ipcRenderer.send('shell:openExternal', url),
	installUsbHelper: () => ipcRenderer.invoke('usb:install-helper'),
	setTheme: (mode: 'system' | 'light' | 'dark') => ipcRenderer.invoke('theme:set', mode),

	devices: {
		list: () => ipcRenderer.invoke('devices:list'),
		connect: (bus: number, device: number) => ipcRenderer.invoke('devices:connect', bus, device),
		self: () => ipcRenderer.invoke('devices:self'),
		report: (summary: DeviceSummary) => ipcRenderer.invoke('devices:report', summary),
		select: (viewId: number, action?: DeviceAction) => ipcRenderer.invoke('devices:select', viewId, action),
		detach: (viewId: number) => ipcRenderer.invoke('devices:detach', viewId),
		attach: (viewId: number) => ipcRenderer.invoke('devices:attach', viewId),
		close: (viewId: number) => ipcRenderer.invoke('devices:close', viewId),
		getAssignment: () => ipcRenderer.invoke('devices:get-assignment'),
		wrongG2: () => ipcRenderer.invoke('devices:wrong-g2'),
		onChanged: (cb: (list: ConnectedDeviceInfo[]) => void) => devicesChanged.on(cb),
		offChanged: () => devicesChanged.off(),
		onAction: (cb: (action: DeviceAction) => void) => devicesAction.on(cb),
		offAction: () => devicesAction.off(),
		onAssigned: (cb: (assignment: { bus: number; device: number }) => void) => devicesAssigned.on(cb),
		offAssigned: () => devicesAssigned.off(),
	},
	clipboard: {
		write: (entry: unknown) => ipcRenderer.invoke('clipboard:write', entry),
		read: () => ipcRenderer.invoke('clipboard:read'),
	},
	nativeEdit: (cmd: NativeEditCommand) => ipcRenderer.send('edit:native', cmd),
	drag: {
		move: (screenX: number, screenY: number, entry: unknown) => ipcRenderer.send('drag:move', screenX, screenY, entry),
		leave: () => ipcRenderer.send('drag:leave'),
		drop: (screenX: number, screenY: number, entry: unknown) => ipcRenderer.send('drag:drop', screenX, screenY, entry),
		onHover: (cb: (drag: { clientX: number; clientY: number; entry: unknown }) => void) => dragHover.on(cb),
		onLeave: (cb: () => void) => dragLeave.on(() => cb()),
		onDrop: (cb: (drag: { clientX: number; clientY: number; entry: unknown }) => void) => dragDrop.on(cb),
		off: () => {
			dragHover.off();
			dragLeave.off();
			dragDrop.off();
		},
	},
});

/* Formats a command's args for the USB log, replacing any inline byte-array payload
 * (e.g. upload-patch-data) with its length so a patch's raw bytes never flood the log. */
function fmtArgs(args: (string | number[])[]): string {
	return args.map((a) => (Array.isArray(a) ? `<${a.length} bytes>` : a)).join(' ');
}

/* Commands sent but not yet answered, so the renderer can tell when no edit is mid-flight. */
let pending = 0;
function track<T>(p: Promise<T>): Promise<T> {
	pending++;
	return p.finally(() => pending--);
}

contextBridge.exposeInMainWorld('cli', {
	run: (args: (string | number[])[]) => {
		console.log(`[USB] ${now()} → Cmd ${fmtArgs(args)}`);
		return track(ipcRenderer.invoke('cli:run', args));
	},
	runBatch: (argsList: string[][]) => {
		argsList.forEach((a) => console.log(`[USB] ${now()} → Cmd ${a.join(' ')}`));
		return track(ipcRenderer.invoke('cli:run-batch', argsList));
	},
	pending: () => pending,
	watchStart: () => ipcRenderer.invoke('cli:watch-start'),
	watchStop: () => ipcRenderer.send('cli:watch-stop'),
	onWatchEvent: (cb: (line: string) => void) => watchEvent.on(cb),
	offWatchEvent: () => watchEvent.off(),
	onWatchDone: (cb: () => void) => watchDone.on(() => cb()),
	offWatchDone: () => watchDone.off(),
	onDeviceDisconnected: (cb: () => void) => deviceDisconnected.on(() => cb()),
	offDeviceDisconnected: () => deviceDisconnected.off(),
});
