import { BrowserWindow, WebContentsView, app, ipcMain, dialog, Menu, shell, nativeTheme, clipboard, type WebContents } from 'electron';
import installExtension, { VUEJS_DEVTOOLS } from 'electron-devtools-installer';

if (process.env.TEST_USER_DATA) {
	app.setPath('userData', process.env.TEST_USER_DATA);
}

import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import { format } from 'node:util';
import { spawn, type ChildProcess } from 'child_process';
import { loadWindowState, trackWindowState } from './windowState';
import type { ConnectedDeviceInfo, DeviceAction, DeviceSummary, MenuState, NativeEditCommand } from '../src/types/index';
import type { DeviceStatus } from '../src/store/device';
import { confirmedNewDevices } from '../src/utils/deviceScan';
import { safeFileName } from '../src/utils/path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/* Main-process log file (userData/logs/main.log), so users can send us one: a packaged Windows app
 * has no console. Mirrors console.log/warn/error. Every daemon event is logged (LEDs: many per
 * second), so the file is rotated to main.old.log at startup and whenever it passes LOG_MAX_BYTES. */
const LOG_DIR = path.join(app.getPath('userData'), 'logs');
const LOG_MAX_BYTES = 10_000_000;
try {
	fs.mkdirSync(LOG_DIR, { recursive: true });
	const logFile = path.join(LOG_DIR, 'main.log');
	// A write error (disk full, file locked) only stops the log: unhandled, it would crash the main process.
	const createLog = (flags: 'a' | 'w') => fs.createWriteStream(logFile, { flags }).on('error', () => {});
	const openLog = () => {
		if (fs.existsSync(logFile)) fs.renameSync(logFile, path.join(LOG_DIR, 'main.old.log'));
		return createLog('a');
	};
	let logStream = openLog();
	for (const level of ['log', 'warn', 'error'] as const) {
		const orig = console[level].bind(console);
		console[level] = (...args: unknown[]) => {
			orig(...args);
			const text = format(...args); // like the console itself; JSON.stringify threw on circular objects
			logStream.write(`${new Date().toISOString()} ${level === 'log' ? '' : level.toUpperCase() + ' '}${text}\n`);
			if (logStream.bytesWritten + logStream.writableLength > LOG_MAX_BYTES) {
				logStream.end();
				try {
					logStream = openLog();
				} catch {
					// rename refused: truncate instead
					logStream = createLog('w');
				}
			}
		};
	}
} catch (e) {
	console.error('[app] log file unavailable:', e);
}

process.env.APP_ROOT = path.join(__dirname, '..', '..');

const VITE_DEV_SERVER_URL = process.env.ELECTRON_RENDERER_URL;
const RENDERER_DIST = path.join(process.env.APP_ROOT, 'dist');

/* One WebContentsView (a full renderer with its own stores) + one daemon subprocess per connected G2.
 * A host BrowserWindow holds several views and shows only its active one, so switching devices
 * reloads nothing and every device stays live. A device can be moved to a host window of its own.
 * A view usually gets its DeviceSession once its renderer calls devices:connect, except a device
 * found by the hot-plug scan (see scanForDevices) which is pre-registered right away, so it starts
 * connecting in the background. */
interface DeviceSession {
	id: string;
	bus: number;
	device: number;
	contents: WebContents;
	daemonProcess: ChildProcess | null;
	cmdId: number;
	pendingCmds: Map<number, { resolve: (v: string) => void; reject: (e: Error) => void; timeout: ReturnType<typeof setTimeout> }>;
	menuState: MenuState;
	// Set while the daemon was started before its renderer attached (see the startup loop in
	// app.whenReady): watch events are held here and flushed by cli:watch-start.
	earlyEvents?: string[] | null;
	// The daemon lost its G2 and waits for it (device_disconnected until device_reconnected).
	lost?: boolean;
	// Address before the daemon moved to another G2 (retarget, or followed on its port): where a
	// "release" (devices:wrong-g2) sends it back. Only until the next disconnect, like the daemon's own.
	previousId?: string;
	// USB port path of its G2 (from list-devices): a waiting daemon follows its G2 there by itself.
	ports?: string;
	// Resolve nextEvent(): the next device_disconnected / device_reconnected line.
	onDisconnected?: () => void;
	onReconnected?: () => void;
}
const MAX_EARLY_EVENTS = 10_000;
const sessions = new Map<string, DeviceSession>();
const sessionByWebContentsId = new Map<number, DeviceSession>();
// Sessions whose view was brought forward for a driver error (once: the daemon retries).
const driverErrorShown = new WeakSet<DeviceSession>();

interface Host {
	window: BrowserWindow;
	views: DeviceView[];
	active: DeviceView | null;
	// Last focus time: the front one of overlapping windows under a module drag (dragTargetAt)
	focusedAt: number;
}
interface DeviceView {
	view: WebContentsView;
	host: Host;
	// Fixed at creation: the device order shown in every toolbar and the Window menu.
	order: number;
	summary: DeviceSummary;
}
// hosts[0] is the main window; any others hold devices moved to a window of their own. When the main
// window closes (with its devices), the oldest remaining one becomes the main window.
const hosts: Host[] = [];
const deviceViews = new Map<number, DeviceView>();
let nextViewOrder = 0;
const sortedViews = (): DeviceView[] => Array.from(deviceViews.values()).sort((a, b) => a.order - b.order);
const hostOf = (window: BrowserWindow | null): Host | undefined => hosts.find((h) => h.window === window);
// The window a renderer's dialogs belong to.
const hostWindow = (sender: WebContents): BrowserWindow | undefined => deviceViews.get(sender.id)?.host.window;
// The active view of the focused host window, not its session id: a session's id changes (G2 re-enumerated at a
// new address, daemon restart re-claim), which left the menu showing the not-connected default until a refocus.
let activeWebContentsId: number | null = null;
const activeSession = (): DeviceSession | undefined => (activeWebContentsId === null ? undefined : sessionByWebContentsId.get(activeWebContentsId));

// Pre-assigns a device view to a specific physical device (set right after the
// view is created, before its renderer loads) so parallel startup views each
// bind to a distinct device instead of racing on devices:list's "first unclaimed".
// showSplash is decided here too, synchronously, in creation order — deterministic,
// unlike leaving it to whichever renderer's onMounted happens to run first (a real
// race between independent renderer processes, which one lost was effectively random).
const pendingAssignment = new Map<number, { bus: number; device: number; showSplash: boolean }>();

// Shows the About/credits splash only for the first view of an app launch; every
// other view just shows its own connecting spinner instead — see devices:get-assignment
// / claim-startup-splash. Used directly by parallel-launch views' showSplash above; kept
// as a fallback IPC for the single-view (no devices found) case, which has no assignment.
let startupSplashClaimed = false;

const isMac = process.platform === 'darwin';
const platformNames: Record<string, string> = { darwin: 'macOS', win32: 'Windows', linux: 'Linux' };
const platformLabel = `${platformNames[process.platform] ?? process.platform} ${process.getSystemVersion()}`;
const DONATE_URL = 'https://www.paypal.com/donate/?hosted_button_id=UZE943PYKY5S6';
const HELP_URL = 'https://janburp.github.io/NordModularG2-Editor/help/';

const cliName = process.platform === 'win32' ? 'g2-cli.exe' : 'g2-cli';
const cliPath = app.isPackaged ? path.join(process.resourcesPath, cliName) : path.join(process.env.APP_ROOT!, 'resources', cliName);

function safeSend(contents: WebContents, channel: string, ...args: unknown[]): void {
	if (!contents.isDestroyed()) contents.send(channel, ...args);
}

function focusedView(): WebContents | undefined {
	return hostOf(BrowserWindow.getFocusedWindow())?.active?.view.webContents;
}

function sendToFocused(channel: string, ...args: unknown[]): void {
	const contents = focusedView();
	if (contents) safeSend(contents, channel, ...args);
}

// Files handed to us by the OS (open-file / argv). Held until a renderer has registered its
// listener (app:open-file-ready), since on a cold start they arrive before any window exists.
const pendingOpenFiles: string[] = [];
const openFileReadyIds = new Set<number>();

function openFileInApp(filepath: string): void {
	if (!/\.(pch2|prf2)$/i.test(filepath)) return;
	const ready = sortedViews().filter((dv) => openFileReadyIds.has(dv.view.webContents.id));
	const target = ready.find((dv) => dv.host.window.isFocused() && dv.host.active === dv) ?? ready[0];
	if (!target) {
		pendingOpenFiles.push(filepath);
		return;
	}
	selectView(target);
	target.view.webContents.send('file:open', filepath);
}

ipcMain.handle('app:open-file-ready', (event) => {
	openFileReadyIds.add(event.sender.id);
	for (const filepath of pendingOpenFiles.splice(0)) openFileInApp(filepath);
});

app.on('open-file', (event, filepath) => {
	event.preventDefault();
	openFileInApp(filepath);
});

// Windows/Linux pass the file as an argument; a second launch is forwarded to the running instance.
// Packaged builds only, so parallel dev/e2e instances (which share no userData) aren't blocked.
const gotInstanceLock = !app.isPackaged || app.requestSingleInstanceLock();
if (!gotInstanceLock) app.quit();
app.on('second-instance', (_event, argv, workingDirectory) => argv.slice(1).forEach((arg) => openFileInApp(path.resolve(workingDirectory, arg))));
if (!isMac) pendingOpenFiles.push(...process.argv.slice(1).filter((arg) => /\.(pch2|prf2)$/i.test(arg)));

function resolveSession(event: { sender: { id: number } }): DeviceSession | undefined {
	return sessionByWebContentsId.get(event.sender.id);
}

// Frees a session's claim on its bus:device id (sessions, the map that gates rediscovery
// and the device scan) without touching sessionByWebContentsId — that map's
// lifetime is tied to the window, not the daemon, so a window can keep routing IPC to a
// session whose daemon just died (see startDaemon's retry-in-place re-claim below).
function unregisterSession(session: DeviceSession): void {
	if (sessions.get(session.id) === session) sessions.delete(session.id);
}

// menu=false: nothing the Window menu shows (names, order, active view) changed.
function broadcastDevicesChanged(menu = true): void {
	const views = sortedViews();
	// The view MIDI controllers drive: the last focused one, which stays so while another app (a DAW) has focus.
	const activeId = activeWebContentsId ?? views[0]?.view.webContents.id;
	const list: ConnectedDeviceInfo[] = views.map((dv) => ({
		viewId: dv.view.webContents.id,
		detached: dv.host !== hosts[0],
		active: dv.view.webContents.id === activeId,
		...dv.summary,
	}));
	for (const dv of deviceViews.values()) safeSend(dv.view.webContents, 'devices:changed', list);
	if (menu) refreshMenu();
}

// Shows (maximizing first, matching a freshly-created window's usual state) and focuses a
// window that may still be hidden. A no-op beyond focus() if the window is already visible,
// so it never re-maximizes a window the user resized. A no-op when HEADLESS (E2E tests):
// show() and, on macOS, focus() would put the hidden window on screen.
function revealWindow(window: BrowserWindow): void {
	if (process.env.HEADLESS === '1') return;
	if (!window.isVisible()) {
		window.maximize();
		window.show();
	}
	window.focus();
}

function createHost(cascadeIndex = 0): Host {
	const headless = process.env.HEADLESS === '1';
	const state = loadWindowState();
	// All windows share one saved position (window-state.json has no per-window slot), so
	// cascade a separate device window so it doesn't open exactly on top of the main one.
	const cascade = cascadeIndex * 32;
	const window = new BrowserWindow({
		width: state?.width ?? 800,
		height: state?.height ?? 600,
		// the official 7" Raspberry Pi touchscreen
		minWidth: 800,
		minHeight: 480,
		x: state?.x !== undefined ? state.x + cascade : undefined,
		y: state?.y !== undefined ? state.y + cascade : undefined,
		show: !headless,
		icon: path.join(process.env.APP_ROOT!, 'resources', 'icon.png'),
	});
	if (!headless) {
		if (state?.isMaximized ?? true) window.maximize();
		window.show();
	}
	trackWindowState(window, cascade);

	const host: Host = { window, views: [], active: null, focusedAt: Date.now() };
	hosts.push(host);
	if (!isMac) applyWindowMenu(window);
	window.on('resize', () => layoutHost(host));
	window.on('focus', () => {
		host.focusedAt = Date.now();
		host.active?.view.webContents.focus();
	});
	window.on('close', () => console.log(`[window] close requested (${host.views.length} device view(s))`));
	window.on('closed', () => {
		hosts.splice(hosts.indexOf(host), 1);
		for (const dv of [...host.views]) dv.view.webContents.close();
	});
	return host;
}

function layoutHost(host: Host): void {
	if (host.window.isDestroyed()) return;
	const { width, height } = host.window.getContentBounds();
	for (const dv of host.views) dv.view.setBounds({ x: 0, y: 0, width, height });
}

// Shows `dv` in its host and hides the host's other views.
function setActiveView(dv: DeviceView): void {
	const host = dv.host;
	host.active = dv;
	for (const v of host.views) v.view.setVisible(v === dv);
	if (!host.window.isDestroyed()) {
		const title = dv.view.webContents.getTitle();
		if (title) host.window.setTitle(title);
		if (host.window.isFocused()) {
			activeWebContentsId = dv.view.webContents.id;
			dv.view.webContents.focus();
		}
	}
	broadcastDevicesChanged();
}

// The single "pick this device" action: toolbar device groups, the Window menu, opened files.
function selectView(dv: DeviceView): void {
	activeWebContentsId = dv.view.webContents.id;
	setActiveView(dv);
	revealWindow(dv.host.window);
	dv.view.webContents.focus();
}

function addToHost(dv: DeviceView, host: Host): void {
	dv.host = host;
	host.views.push(dv);
	host.window.contentView.addChildView(dv.view);
	layoutHost(host);
	if (host.active) dv.view.setVisible(false);
	else setActiveView(dv);
}

// Takes `dv` out of its host; a host left without views closes.
function removeFromHost(dv: DeviceView): void {
	const host = dv.host;
	const idx = host.views.indexOf(dv);
	if (idx < 0) return;
	host.views.splice(idx, 1);
	if (host.window.isDestroyed()) return;
	host.window.contentView.removeChildView(dv.view);
	if (host.views.length === 0) host.window.close();
	else if (host.active === dv) setActiveView(host.views[0]);
}

function createDeviceView(host: Host): DeviceView {
	const view = new WebContentsView({
		webPreferences: {
			preload: path.join(__dirname, '../preload/preload.js'),
			nodeIntegration: false,
			contextIsolation: true,
		},
	});
	const contents = view.webContents;
	const dv: DeviceView = {
		view,
		host,
		order: nextViewOrder++,
		summary: {
			name: null,
			status: 'disconnected' as DeviceStatus,
			perfMode: false,
			selectedSlot: null,
			slotsActive: [],
			slotsKeyed: [],
		},
	};
	deviceViews.set(contents.id, dv);
	addToHost(dv, host);

	if (VITE_DEV_SERVER_URL) {
		contents.loadURL(VITE_DEV_SERVER_URL);
	} else {
		contents.loadFile(path.join(RENDERER_DIST, 'index.html'));
	}

	// Session (if any) is bound later via devices:connect; look it up by id at
	// close time rather than capturing it now, since binding is asynchronous.
	const wcId = contents.id;
	contents.on('page-title-updated', (_e, title) => {
		if (dv.host.active === dv && !dv.host.window.isDestroyed()) dv.host.window.setTitle(title);
	});
	// Diagnostics: log why a renderer died, which otherwise leaves nothing in the log.
	contents.on('render-process-gone', (_e, details) =>
		console.log(`[window] renderer gone (webContents ${wcId}): ${details.reason} (exit ${details.exitCode})`),
	);
	contents.on('destroyed', () => {
		deviceViews.delete(wcId);
		removeFromHost(dv);
		pendingAssignment.delete(wcId);
		openFileReadyIds.delete(wcId);
		storageDirByWc.delete(wcId);
		pruneStorageWatchers();
		const session = sessionByWebContentsId.get(wcId);
		if (session) {
			sessionByWebContentsId.delete(wcId);
			unregisterSession(session);
			void stopDaemon(session);
		}
		broadcastDevicesChanged();
	});

	return dv;
}

function startDaemon(session: DeviceSession) {
	if (session.daemonProcess) return;
	if (!fs.existsSync(cliPath)) {
		console.error('[daemon] CLI binary not found at', cliPath, '— skipping daemon start');
		return;
	}
	// Re-claim the id if a prior crash freed it (see unregisterSession) — but never steal
	// it from a different session that claimed it in the meantime; that window just stays
	// local (routes IPC via sessionByWebContentsId only, absent from sessions).
	const owner = sessions.get(session.id);
	if (!owner) {
		sessions.set(session.id, session);
		broadcastDevicesChanged();
	} else if (owner !== session) {
		console.warn(
			`[daemon] ${session.id} was claimed by another window while this one was disconnected — continuing locally without rejoining the device list.`,
		);
	}
	console.warn(`[daemon] Starting daemon process for ${session.id}...`);
	const proc = spawn(cliPath, ['daemon', String(session.bus), String(session.device)]);
	session.daemonProcess = proc;
	proc.stdin?.on('error', () => {
		// swallow EPIPE — expected when daemon exits while a write is in flight
	});
	let buffer = '';
	proc.stdout?.on('data', (data: Buffer) => {
		buffer += data.toString();
		const lines = buffer.split('\n');
		buffer = lines.pop() ?? '';
		for (const line of lines) {
			const trimmed = line.trim();
			if (!trimmed) continue;
			const quietId = quietIds.size ? Number(/^\{"id":(\d+)/.exec(trimmed)?.[1]) : NaN;
			// Truncated: slot_data/names lines are multi-KB and this runs on the main thread.
			if (!quietIds.delete(quietId))
				console.log(`[daemon-watch:${session.id}]`, line.length > 300 ? `${line.slice(0, 300)}… (${line.length} chars)` : line);
			// Only command responses ({"id":...}) need parsing here; events go to the renderer verbatim.
			let msg: any;
			if (trimmed.startsWith('{"id":')) {
				try {
					msg = JSON.parse(trimmed);
				} catch {
					// forward as an event below
				}
			}
			// A G2 that joined in the background (hidden view) with a driver error: show its view once, otherwise its
			// driver dialog goes unseen.
			if (trimmed.startsWith('{"type":"usb_driver_error"') && !driverErrorShown.has(session)) {
				driverErrorShown.add(session);
				const dv = deviceViews.get(session.contents.id);
				if (dv && activeWebContentsId !== dv.view.webContents.id) selectView(dv);
			}
			// Lost: the daemon waits for its G2 to come back (see adoptMovedG2s).
			if (trimmed === '{"type":"device_disconnected"}') {
				session.lost = true;
				session.previousId = undefined;
				session.onDisconnected?.();
			}
			if (trimmed.startsWith('{"type":"device_reconnected"') || trimmed === '{"type":"watch_armed"}') session.lost = false;
			if (trimmed.startsWith('{"type":"device_reconnected"')) session.onReconnected?.();
			// The daemon followed the G2 to a new address on the same port (G2 self-reboot): keep the claim map in
			// step, otherwise the device scan finds the same G2 again as unclaimed.
			if (trimmed.startsWith('{"type":"device_retargeted"')) {
				try {
					const { bus, device } = JSON.parse(trimmed);
					if (`${bus}:${device}` !== session.id) session.previousId = session.id;
					if (sessions.get(session.id) === session) sessions.delete(session.id);
					rekeySession(session, bus, device);
					if (!sessions.has(session.id)) sessions.set(session.id, session);
					broadcastDevicesChanged();
				} catch {
					// malformed: leave the session as it was
				}
			}
			if (msg?.id !== undefined) {
				const pending = session.pendingCmds.get(msg.id);
				if (pending) {
					clearTimeout(pending.timeout);
					session.pendingCmds.delete(msg.id);
					if (msg.ok) {
						pending.resolve(msg.data ? JSON.stringify(msg.data) : '');
					} else {
						pending.reject(new Error(msg.error ?? `G2 error code: ${msg.code}`));
					}
				}
			} else if (session.earlyEvents) {
				if (session.earlyEvents.length < MAX_EARLY_EVENTS) session.earlyEvents.push(trimmed);
			} else {
				safeSend(session.contents, 'cli:watch-event', trimmed);
			}
		}
	});
	proc.stderr?.on('data', (data: Buffer) => {
		console.error(`[daemon-error:${session.id}] ${data.toString().trim()}`);
	});
	const onExit = (code: number | null) => {
		const wasActive = session.daemonProcess === proc;
		console.error(`[daemon:${session.id}] Exited with code ${code ?? 'null'}`);
		if (wasActive) session.daemonProcess = null;
		for (const pending of session.pendingCmds.values()) {
			clearTimeout(pending.timeout);
			pending.reject(new Error('Daemon exited'));
		}
		session.pendingCmds.clear();
		if (!wasActive) return;
		unregisterSession(session);
		if (code !== null && code !== 0) {
			safeSend(session.contents, 'cli:device-disconnected');
		} else {
			safeSend(session.contents, 'cli:watch-done');
		}
		broadcastDevicesChanged();
	};
	// Spawn failure (e.g. EACCES/ENOENT): 'close' may never fire, so report the disconnect here.
	proc.on('error', (err) => {
		console.error(`[daemon:${session.id}] Failed to run:`, err);
		onExit(1);
	});
	proc.on('close', onExit);
}

async function stopDaemon(session: DeviceSession): Promise<void> {
	if (!session.daemonProcess) return;
	const proc = session.daemonProcess;
	session.daemonProcess = null;
	if (proc.exitCode !== null || proc.signalCode !== null) return;
	return new Promise<void>((resolve) => {
		// The daemon finishes its in-flight command before exiting on SIGTERM (reload-names takes ~6 s).
		// SIGKILL mid-command leaves the G2 unresponsive until power-cycled, so only use it as a last
		// resort for a truly stuck daemon; resolve regardless so close/quit never hang.
		const killTimer = setTimeout(() => proc.kill('SIGKILL'), 30000);
		const giveUpTimer = setTimeout(() => done(), 32000);
		const done = () => {
			clearTimeout(killTimer);
			clearTimeout(giveUpTimer);
			resolve();
		};
		proc.on('close', done);
		proc.kill('SIGTERM');
	});
}

/* Spawns g2-cli fresh for a single one-shot command (list-devices, get-device-name)
 * and resolves with its full stdout once it exits — no persistent daemon needed. */
function runCliOneShot(args: string[]): Promise<string> {
	return new Promise((resolve, reject) => {
		if (!fs.existsSync(cliPath)) {
			reject(new Error('CLI binary not found'));
			return;
		}
		const proc = spawn(cliPath, args);
		let stdout = '';
		let stderr = '';
		proc.stdout?.on('data', (d: Buffer) => {
			stdout += d.toString();
		});
		proc.stderr?.on('data', (d: Buffer) => {
			stderr += d.toString();
		});
		proc.on('error', reject);
		proc.on('close', (code) => {
			if (code === 0) resolve(stdout);
			else reject(new Error(stderr.trim() || `g2-cli exited with code ${code}`));
		});
	});
}

/* A bank is 128 locations of flash writes/clears — minutes, not seconds. The
 * generic 30 s timeout rejects the promise while the daemon is still working,
 * so the UI reports failure over a run that is actually succeeding. A single
 * put-location/clear-patch waits up to 20 x 2 s for the G2's flash result
 * (await_flash_result), also past 30 s. */
const LONG_CMDS = new Set(['send-bank', 'get-bank', 'put-location', 'clear-patch']);

// Commands whose byte-array arg carries a whole patch/performance payload - sent
// base64-encoded instead of a JSON array of decimal numbers, which is ~3-4x larger
// on the wire. Kept to a known command allowlist so small numeric-array args to
// other commands (e.g. RGB tuples) aren't accidentally base64-encoded.
const BASE64_ARG_CMDS = new Set(['upload-patch-data', 'upload-perf-data']);

function sendCmd(session: DeviceSession, cmd: string, args: (string | number[])[]): Promise<string> {
	return new Promise((resolve, reject) => {
		if (!session.daemonProcess) {
			reject(new Error('Daemon not running'));
			return;
		}
		const id = ++session.cmdId;
		const timeout = setTimeout(
			() => {
				session.pendingCmds.delete(id);
				reject(new Error(`CLI timeout: ${cmd}`));
			},
			LONG_CMDS.has(cmd) ? 600_000 : 30_000,
		);
		session.pendingCmds.set(id, { resolve, reject, timeout });
		const wireArgs: (string | number[])[] = BASE64_ARG_CMDS.has(cmd) ? args.map((a) => (Array.isArray(a) ? Buffer.from(a).toString('base64') : a)) : args;
		const json = JSON.stringify({ id, cmd, args: wireArgs });
		// Elide inline byte-array payloads (e.g. upload-patch-data) from the log line.
		const logArgs = args.map((a) => (Array.isArray(a) ? `<${a.length} bytes>` : a));
		if (QUIET_CMDS.has(cmd)) quietIds.add(id);
		else console.log(`[daemon-cmd:${session.id}]->`, JSON.stringify({ id, cmd, args: logArgs }));
		session.daemonProcess.stdin?.write(json + '\n');
	});
}

// Polled every 100 ms (Virtual Keyboard notes): neither the request nor its reply is logged.
const QUIET_CMDS = new Set(['get-current-note']);
const quietIds = new Set<number>();

// Commands the renderer actually sends (derived from cli.run/runBatch usages in src/).
const ALLOWED_CMDS = new Set([
	'add-cable',
	'add-module',
	'assign-global-knob',
	'assign-knob',
	'assign-midicc',
	'assign-midicc-batch',
	'clear-bank',
	'clear-patch',
	'copy-variation',
	'deassign-global-knob',
	'deassign-knob',
	'deassign-midicc',
	'deassign-midicc-batch',
	'del-cable',
	'del-module',
	'disconnect',
	'dump-patch',
	'get-bank',
	'get-current-note',
	'get-global-knobs',
	'get-global-page',
	'get-location',
	'get-param-page',
	'get-patch',
	'get-perf-file-buf',
	'get-perf-settings',
	'get-resources',
	'list',
	'move-module',
	'play-note',
	'put-location',
	'reload-names',
	'select-global-page',
	'select-param',
	'select-param-page',
	'select-patch',
	'select-perf',
	'send-bank',
	'send-controller-snapshot',
	'set-cable-color',
	'set-knob-source',
	'set-master-clock-bpm',
	'set-master-clock-run',
	'set-module-color',
	'set-module-labels',
	'set-module-mode',
	'set-module-uprate',
	'send-sections',
	'set-module-name',
	'set-morph-range',
	'set-mutation-lock',
	'set-param',
	'set-patch-description',
	'set-patch-name',
	'set-perf-mode',
	'set-perf-name',
	'set-range-enable',
	'set-slot-enabled',
	'set-slot-hold',
	'set-slot-key',
	'set-slot-range',
	'set-synth-settings',
	'slot',
	'store-patch',
	'upload-patch',
	'upload-patch-data',
	'upload-perf',
	'upload-perf-data',
	'variation',
]);

function assertAllowedCmd(cmd: unknown): asserts cmd is string {
	if (typeof cmd !== 'string' || !ALLOWED_CMDS.has(cmd)) throw new Error(`Command not allowed: ${String(cmd)}`);
}

ipcMain.handle('cli:run', async (event, args: (string | number[])[]) => {
	const [cmd, ...rest] = args as [string, ...(string | number[])[]];
	assertAllowedCmd(cmd);
	const session = resolveSession(event);
	if (cmd === 'disconnect') {
		if (session) await stopDaemon(session);
		return '';
	}
	if (!session) throw new Error('Daemon not running');
	// A polled command fails routinely while the G2 is busy (e.g. ~2 s after a mode change): no stack trace for that.
	if (QUIET_CMDS.has(cmd)) return sendCmd(session, cmd, rest).catch(() => 'null');
	return await sendCmd(session, cmd, rest);
});

function sendSeq(session: DeviceSession, ops: string[][]): Promise<string> {
	return new Promise((resolve, reject) => {
		if (!session.daemonProcess) {
			reject(new Error('Daemon not running'));
			return;
		}
		const id = ++session.cmdId;
		const timeout = setTimeout(() => {
			session.pendingCmds.delete(id);
			reject(new Error('CLI timeout: seq'));
		}, 30_000);
		session.pendingCmds.set(id, { resolve, reject, timeout });
		const json = JSON.stringify({ id, cmd: 'seq', args: ops });
		console.log(`[daemon-cmd:${session.id}]->`, json);
		session.daemonProcess.stdin?.write(json + '\n');
	});
}

ipcMain.handle('cli:run-batch', async (event, argsList: string[][]) => {
	const session = resolveSession(event);
	if (!session) throw new Error('Daemon not running');
	if (argsList.length === 0) return [];
	argsList.forEach(([cmd]) => assertAllowedCmd(cmd));
	if (argsList.length === 1) {
		const [cmd, ...rest] = argsList[0];
		return [await sendCmd(session, cmd, rest)];
	}
	return [await sendSeq(session, argsList)];
});

// A G2 plugged in whose driver Windows couldn't start (none installed: status Error, not OK).
function hasDriverlessG2(): Promise<boolean> {
	return new Promise((resolve) => {
		const proc = spawn('powershell.exe', [
			'-NoProfile',
			'-Command',
			"if (Get-PnpDevice -PresentOnly | ? { $_.InstanceId -like 'USB\\VID_0FFC&PID_0002\\*' -and $_.Status -ne 'OK' }) { exit 0 } else { exit 1 }",
		]);
		proc.on('error', () => resolve(false));
		proc.on('close', (code) => resolve(code === 0));
	});
}

ipcMain.handle('cli:watch-start', async (event) => {
	const session = resolveSession(event);
	if (!session) {
		// libusb doesn't list a G2 that has no driver at all (fresh Windows install: "Unknown device"),
		// so no daemon ever reports usb_driver_error. Ask Windows instead, and offer the driver install.
		if (process.platform === 'win32' && (await hasDriverlessG2())) {
			event.sender.send('cli:watch-event', JSON.stringify({ type: 'usb_driver_error', code: 'NO_DRIVER' }));
			return;
		}
		throw new Error('No device bound to this window');
	}
	if (session.earlyEvents && session.daemonProcess) {
		// Daemon was started ahead of the renderer: the listener is registered now, hand over what it missed.
		const held = session.earlyEvents;
		session.earlyEvents = null;
		for (const line of held) safeSend(session.contents, 'cli:watch-event', line);
		return;
	}
	session.earlyEvents = null;
	await stopDaemon(session);
	startDaemon(session);
});
ipcMain.on('cli:watch-stop', (event) => {
	const session = resolveSession(event);
	if (session) stopDaemon(session);
});

// --- Device discovery / multi-window management ---

type AttachedDevice = { bus: number; device: number; id: string; alreadyConnected: boolean; ports?: string };
async function listAttachedDevices(): Promise<AttachedDevice[]> {
	// Set by e2e specs so neither startup nor the renderer ever binds to real attached hardware.
	if (process.env.G2_HIDE_DEVICES === '1') return [];
	const out = await runCliOneShot(['--json', 'list-devices']);
	const parsed = JSON.parse(out);
	const all: any[] = parsed.all ?? [];
	return all
		.filter((d) => d.isG2)
		.map((d) => {
			const id = `${d.bus}:${d.device}`;
			const session = sessions.get(id);
			// Remembered for when it is lost (see adoptMovedG2s)
			if (session && d.ports) session.ports = d.ports;
			return { bus: d.bus, device: d.device, id, alreadyConnected: !!session, ports: d.ports };
		});
}

ipcMain.handle('devices:list', async () => listAttachedDevices());

ipcMain.handle('devices:get-assignment', (event) => {
	const assignment = pendingAssignment.get(event.sender.id) ?? null;
	pendingAssignment.delete(event.sender.id);
	return assignment;
});

ipcMain.handle('app:claim-startup-splash', () => {
	const isFirst = !startupSplashClaimed;
	startupSplashClaimed = true;
	return isFirst;
});

function newSession(id: string, bus: number, device: number, contents: WebContents): DeviceSession {
	return {
		id,
		bus,
		device,
		contents,
		daemonProcess: null,
		cmdId: 0,
		pendingCmds: new Map(),
		menuState: { ...defaultMenuState },
	};
}

// Moves a session to a new bus:device id. Callers drop the old id from `sessions` first when needed.
function rekeySession(session: DeviceSession, bus: number, device: number): void {
	session.id = `${bus}:${device}`;
	session.bus = bus;
	session.device = device;
}

ipcMain.handle('devices:connect', async (event, bus: number, device: number) => {
	const id = `${bus}:${device}`;
	let session = sessionByWebContentsId.get(event.sender.id);
	const owner = sessions.get(id);
	if (owner && owner !== session) {
		throw new Error(`Device ${id} is already connected in another window`);
	}
	if (session) {
		if (session.id !== id) {
			// Rebinding this view to a different device — stop any daemon still bound to
			// the old bus/device first, so it never keeps routing commands to it (main.ts's
			// startDaemon guard would otherwise treat the daemon as still "this session's").
			await stopDaemon(session);
			sessions.delete(session.id);
		}
		rekeySession(session, bus, device);
	} else {
		session = newSession(id, bus, device, event.sender);
		sessionByWebContentsId.set(event.sender.id, session);
	}
	sessions.set(id, session);
	broadcastDevicesChanged();
	return { id };
});

ipcMain.handle('devices:self', (event) => event.sender.id);

ipcMain.handle('devices:report', (event, summary: DeviceSummary) => {
	const dv = deviceViews.get(event.sender.id);
	if (!dv) return;
	const nameChanged = dv.summary.name !== summary.name;
	dv.summary = summary;
	broadcastDevicesChanged(nameChanged);
});

// Switches to a device, then runs the toolbar button clicked in its group there.
ipcMain.handle('devices:select', (_, viewId: number, action?: DeviceAction) => {
	const dv = deviceViews.get(viewId);
	if (!dv) return;
	selectView(dv);
	if (action) safeSend(dv.view.webContents, 'devices:action', action);
});

// Moves a device to a window of its own (detach) or back into the main window.
function moveView(dv: DeviceView, detach: boolean): void {
	if (detach ? dv.host.views.length < 2 : dv.host === hosts[0]) return;
	removeFromHost(dv);
	addToHost(dv, detach ? createHost(hosts.length) : hosts[0]);
	selectView(dv);
}

ipcMain.handle('devices:detach', (_, viewId: number) => {
	const dv = deviceViews.get(viewId);
	if (dv) moveView(dv, true);
});

ipcMain.handle('devices:attach', (_, viewId: number) => {
	const dv = deviceViews.get(viewId);
	if (dv) moveView(dv, false);
});

ipcMain.handle('devices:close', (_, viewId: number) => {
	const dv = deviceViews.get(viewId);
	// The last view keeps the app open.
	if (!dv || deviceViews.size < 2) return;
	const session = sessionByWebContentsId.get(viewId);
	if (session) closedIds.add(session.id);
	dv.view.webContents.close();
});

// --- Clipboard (routed through the OS clipboard, not renderer state, so
// copy/paste works across separate per-device windows/renderer processes) ---

ipcMain.handle('clipboard:write', (_, entry: unknown) => {
	clipboard.writeText(JSON.stringify({ __g2Clipboard: true, ...(entry as object) }));
});

ipcMain.handle('clipboard:read', () => {
	try {
		const parsed = JSON.parse(clipboard.readText());
		if (parsed && parsed.__g2Clipboard === true) {
			const { __g2Clipboard, ...rest } = parsed;
			return rest;
		}
	} catch {
		// clipboard holds non-JSON or non-G2 text — not ours to paste
	}
	return null;
});

// Edit-menu accelerators swallow Cmd-C/V/X/A/Z; the renderer sends them back here when a
// text field has focus, so the native editing command runs on that field.
const NATIVE_EDIT_COMMANDS: NativeEditCommand[] = ['cut', 'copy', 'paste', 'selectAll', 'delete', 'undo', 'redo'];
ipcMain.on('edit:native', (event, cmd: NativeEditCommand) => {
	if (NATIVE_EDIT_COMMANDS.includes(cmd)) event.sender[cmd]();
});

// --- Module drag between device windows: the source renderer keeps the mouse while the
// button is held, so it reports screen positions outside its window here; this forwards them,
// in client coordinates, to the device view under the cursor (useRemoteModuleDrop.ts).
// Overlapping windows: the most recently focused one is taken as the front one (there is no
// z-order API); the source itself is in front, pressing the mouse on it raised it. ---

let dragHoverTarget: WebContents | null = null;

function dragTargetAt(sender: WebContents, screenX: number, screenY: number) {
	for (const host of [...hosts].sort((a, b) => b.focusedAt - a.focusedAt)) {
		const view = host.active?.view;
		if (!view || view.webContents === sender || !host.window.isVisible() || host.window.isMinimized()) continue;
		const content = host.window.getContentBounds();
		const bounds = view.getBounds();
		const clientX = screenX - content.x - bounds.x;
		const clientY = screenY - content.y - bounds.y;
		if (clientX >= 0 && clientY >= 0 && clientX < bounds.width && clientY < bounds.height) return { host, contents: view.webContents, clientX, clientY };
	}
	return null;
}

function leaveDragTarget(next: WebContents | null = null): void {
	if (dragHoverTarget && dragHoverTarget !== next && !dragHoverTarget.isDestroyed()) dragHoverTarget.send('drag:leave');
	dragHoverTarget = next;
}

ipcMain.on('drag:move', (e, screenX: number, screenY: number, entry: unknown) => {
	const target = dragTargetAt(e.sender, screenX, screenY);
	leaveDragTarget(target?.contents);
	target?.contents.send('drag:hover', { clientX: target.clientX, clientY: target.clientY, entry });
});

ipcMain.on('drag:leave', () => leaveDragTarget());

ipcMain.on('drag:drop', (e, screenX: number, screenY: number, entry: unknown) => {
	const target = dragTargetAt(e.sender, screenX, screenY);
	leaveDragTarget();
	if (!target) return;
	target.host.window.focus();
	target.contents.send('drag:drop', { clientX: target.clientX, clientY: target.clientY, entry });
});

ipcMain.handle('patches:list', async (_, folder: string) => {
	try {
		const names = fs.readdirSync(folder).sort();
		const entries = names.flatMap((name) => {
			const full = path.join(folder, name);
			try {
				const stat = fs.statSync(full);
				const isDir = stat.isDirectory();
				return isDir || /\.(pch2|prf2)$/i.test(name) ? [{ name, path: full, isDir, mtime: stat.mtimeMs }] : [];
			} catch {
				return []; // broken symlink / unreadable entry
			}
		});
		return { success: true, entries };
	} catch (e: any) {
		return { success: false, error: e.message, code: e.code, entries: [] };
	}
});

ipcMain.handle('patches:load', async (_, filepath: string) => {
	try {
		const lower = filepath.toLowerCase();
		if (!lower.endsWith('.pch2') && !lower.endsWith('.prf2')) return { success: false, error: 'Invalid file type' };
		const buf = fs.readFileSync(filepath);
		return { success: true, data: Array.from(buf) };
	} catch (e: any) {
		return { success: false, error: e.message };
	}
});

function builtinPatchesDir(): string {
	return app.isPackaged ? path.join(process.resourcesPath, 'patches') : path.join(process.env.APP_ROOT!, 'resources', 'patches');
}

ipcMain.handle('patches:builtin-path', (_, name: string) => {
	return path.join(builtinPatchesDir(), name);
});

// Resolves the path to load for "Init N": a user-saved snapshot in userData if one
// exists, else the bundled EmptyPatch.pch2 (same fallback "New Patch" always uses).
function assertSlot(slot: unknown): asserts slot is number {
	if (!Number.isInteger(slot) || (slot as number) < 0 || (slot as number) > 3) throw new Error('Invalid slot');
}

ipcMain.handle('patches:init-load-path', (_, slot: number) => {
	assertSlot(slot);
	const initPath = path.join(app.getPath('userData'), 'patches', `init-${slot}.pch2`);
	if (fs.existsSync(initPath)) return initPath;
	return path.join(builtinPatchesDir(), 'EmptyPatch.pch2');
});

// Resolves the write target for "Save Init Patch N", ensuring its directory exists.
ipcMain.handle('patches:init-save-path', (_, slot: number) => {
	assertSlot(slot);
	const dir = path.join(app.getPath('userData'), 'patches');
	fs.mkdirSync(dir, { recursive: true });
	return path.join(dir, `init-${slot}.pch2`);
});

// Bank Organizer storage area: userData/bank-storage, or the folder chosen in Editor Options.
// Each window has its own (its settings aren't live-synced to the others); windows sharing a folder
// share one watcher, which tells them when it changes (also catches the files the CLI writes there).
const storageDirByWc = new Map<number, string>();
const storageWatchers = new Map<string, fs.FSWatcher>();
// The organizer's undo history keeps its patch copies in <storage>/.g2-organizer-history; it lives until the
// app quits, so whatever an earlier run left there is removed the first time a folder is used. The folder
// itself is (re)created on every call: the CLI writes its get-location copies straight into it.
const historyCleaned = new Set<string>();

// Closes the watchers of folders no window uses any more.
function pruneStorageWatchers(): void {
	const inUse = new Set(storageDirByWc.values());
	for (const [dir, watcher] of storageWatchers) {
		if (inUse.has(dir)) continue;
		watcher.close();
		storageWatchers.delete(dir);
	}
}

function storageDir(wcId: number, custom?: string): string {
	const dir = custom || path.join(app.getPath('userData'), 'bank-storage');
	fs.mkdirSync(dir, { recursive: true });
	if (!historyCleaned.has(dir)) {
		historyCleaned.add(dir);
		fs.rmSync(path.join(dir, '.g2-organizer-history'), { recursive: true, force: true });
	}
	fs.mkdirSync(path.join(dir, '.g2-organizer-history'), { recursive: true });
	storageDirByWc.set(wcId, dir);
	if (!storageWatchers.has(dir)) {
		let timer: NodeJS.Timeout | null = null;
		const watcher = fs.watch(dir, () => {
			if (timer) clearTimeout(timer);
			// Sent only to the windows still using `dir` when it fires (none once it's pruned).
			timer = setTimeout(() => {
				for (const [wcId, dv] of deviceViews) {
					if (storageDirByWc.get(wcId) === dir) safeSend(dv.view.webContents, 'storage:changed');
				}
			}, 200);
		});
		// E.g. the folder was deleted or its drive unmounted: drop the watcher (an unhandled 'error'
		// would throw in the main process); the next storageDir() call recreates folder and watcher.
		watcher.on('error', () => {
			watcher.close();
			if (storageWatchers.get(dir) === watcher) storageWatchers.delete(dir);
		});
		storageWatchers.set(dir, watcher);
	}
	pruneStorageWatchers();
	return dir;
}

ipcMain.handle('patches:storage-dir', (event, custom?: string) => storageDir(event.sender.id, custom));

// Only files inside the calling window's storage folder (its .g2-organizer-history included) may be removed or copied.
function assertInStorage(wcId: number, filepath: string): string {
	const dir = storageDirByWc.get(wcId);
	const resolved = path.resolve(filepath);
	const rel = dir ? path.relative(path.resolve(dir), resolved) : '';
	if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('Not a storage file');
	return resolved;
}

ipcMain.handle('patches:storage-remove', (event, filepath: string) => {
	fs.rmSync(assertInStorage(event.sender.id, filepath), { recursive: true, force: true });
});

// A send-bank source holding old-format files is sent from a copy in a hidden storage folder, where the
// renderer writes their converted versions: the folder's patch files, and the .pchList when given.
ipcMain.handle('patches:storage-bank-copy', (event, folder: string, pchList?: string) => {
	const dir = storageDirByWc.get(event.sender.id);
	if (!dir) throw new Error('No storage folder');
	const tmp = fs.mkdtempSync(path.join(dir, '.tmp-bank-'));
	for (const name of fs.readdirSync(folder)) if (/\.(pch2|prf2)$/i.test(name)) fs.copyFileSync(path.join(folder, name), path.join(tmp, name));
	if (pchList) fs.copyFileSync(pchList, path.join(tmp, path.basename(pchList)));
	return tmp;
});

ipcMain.handle('patches:storage-copy', (event, from: string, to: string) => {
	const dst = assertInStorage(event.sender.id, to);
	fs.mkdirSync(path.dirname(dst), { recursive: true });
	fs.copyFileSync(assertInStorage(event.sender.id, from), dst);
});

// Library pane's items (plain .pch2 files): userData/library, or the folder chosen in the settings.
const libraryDirByWc = new Map<number, string>();

ipcMain.handle('patches:library-dir', (event, custom?: string) => {
	const dir = custom || path.join(app.getPath('userData'), 'library');
	fs.mkdirSync(dir, { recursive: true });
	libraryDirByWc.set(event.sender.id, dir);
	return dir;
});

// Only .pch2 files inside the calling window's library folder may be written or removed.
function assertInLibrary(wcId: number, filepath: string): string {
	const dir = libraryDirByWc.get(wcId);
	const resolved = path.resolve(filepath);
	const rel = dir ? path.relative(path.resolve(dir), resolved) : '';
	if (!rel || rel.startsWith('..') || path.isAbsolute(rel) || !/\.pch2$/i.test(rel)) throw new Error('Not a library file');
	return resolved;
}

// Saves a library item, creating its group (subfolder) when it's new.
ipcMain.handle('patches:library-save', (event, filepath: string, data: number[]) => {
	const file = assertInLibrary(event.sender.id, filepath);
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, Buffer.from(data));
});

// Removes the folder of a library item that was moved away, and its parents, when they're left empty (up to the library
// folder). Hidden files (.DS_Store) don't count, as the pane skips them.
function removeEmptyLibraryDirs(wcId: number, file: string): void {
	const root = path.resolve(libraryDirByWc.get(wcId)!);
	for (let dir = path.dirname(file); dir !== root && fs.readdirSync(dir).every((n) => n.startsWith('.')); dir = path.dirname(dir))
		fs.rmSync(dir, { recursive: true });
}

// Renames/moves a library item, creating its new group (subfolder) when it's new, removing the old one when left empty.
ipcMain.handle('patches:library-move', (event, from: string, to: string) => {
	const src = assertInLibrary(event.sender.id, from);
	const dst = assertInLibrary(event.sender.id, to);
	fs.mkdirSync(path.dirname(dst), { recursive: true });
	fs.renameSync(src, dst);
	removeEmptyLibraryDirs(event.sender.id, src);
});

// Moves a library item to the Trash, its group's folder too when left empty.
ipcMain.handle('patches:library-remove', async (event, filepath: string) => {
	const file = assertInLibrary(event.sender.id, filepath);
	await shell.trashItem(file);
	removeEmptyLibraryDirs(event.sender.id, file);
});

ipcMain.handle('patches:reveal', (event, filepath: string) => shell.showItemInFolder(assertInLibrary(event.sender.id, filepath)));

ipcMain.handle('patches:set-folder', async (event) => {
	const browserWin = hostWindow(event.sender);
	const result = await dialog.showOpenDialog(browserWin!, {
		properties: ['openDirectory'],
	});
	if (result.canceled || !result.filePaths[0]) return { success: false };
	return { success: true, folder: result.filePaths[0] };
});

ipcMain.handle('patch:save', async (_, filepath: string, data: number[]) => {
	if (typeof filepath !== 'string' || !/\.(pch2|prf2)$/i.test(filepath)) throw new Error('Invalid file type');
	fs.writeFileSync(filepath, Buffer.from(data));
});

ipcMain.handle('patch:save-dialog', async (event, defaultName?: string, folder?: string) => {
	const browserWin = hostWindow(event.sender);
	const filename = `${safeFileName(defaultName ?? '', 'patch')}.pch2`;
	const result = await dialog.showSaveDialog(browserWin!, {
		filters: [{ name: 'Patch Files', extensions: ['pch2'] }],
		defaultPath: folder ? path.join(folder, filename) : filename,
	});
	if (result.canceled || !result.filePath) return { success: false };
	return { success: true, filepath: result.filePath };
});

ipcMain.handle('perf:save-dialog', async (event, defaultName?: string, folder?: string) => {
	const browserWin = hostWindow(event.sender);
	const filename = `${safeFileName(defaultName ?? '', 'performance')}.prf2`;
	const result = await dialog.showSaveDialog(browserWin!, {
		filters: [{ name: 'Performance Files', extensions: ['prf2'] }],
		defaultPath: folder ? path.join(folder, filename) : filename,
	});
	if (result.canceled || !result.filePath) return { success: false };
	return { success: true, filepath: result.filePath };
});

ipcMain.handle('bank:select-folder', async (event, defaultPath?: string) => {
	const browserWin = hostWindow(event.sender);
	const result = await dialog.showOpenDialog(browserWin!, {
		defaultPath: defaultPath || undefined,
		properties: ['openDirectory'],
	});
	if (result.canceled || !result.filePaths[0]) return { success: false };
	return { success: true, folder: result.filePaths[0] };
});

// MIDI controller profiles (.g2midi, JSON): the file name is the profile name.
ipcMain.handle('midi:export-profile', async (event, name: string, json: string) => {
	if (typeof name !== 'string' || typeof json !== 'string') throw new Error('Invalid profile');
	const result = await dialog.showSaveDialog(hostWindow(event.sender)!, {
		filters: [{ name: 'MIDI Controller Profiles', extensions: ['g2midi'] }],
		defaultPath: `${safeFileName(name, 'Controller')}.g2midi`,
	});
	if (result.canceled || !result.filePath) return { success: false };
	fs.writeFileSync(result.filePath, json);
	return { success: true };
});

ipcMain.handle('midi:import-profiles', async (event) => {
	const result = await dialog.showOpenDialog(hostWindow(event.sender)!, {
		filters: [{ name: 'MIDI Controller Profiles', extensions: ['g2midi'] }],
		properties: ['openFile', 'multiSelections'],
	});
	if (result.canceled) return [];
	return result.filePaths.map((f) => ({ name: path.basename(f, path.extname(f)), json: fs.readFileSync(f, 'utf-8') }));
});

// Patch canvas background image: copied into userData (the settings keep only its file name, a new name per
// choice so every view reloads it) and handed to the renderer as a data URL, hence the size limit.
const CANVAS_BG_MAX_BYTES = 1024 * 1024;
const CANVAS_BG_PREFIX = 'canvas-background-';
const IMAGE_MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' };
const imageMime = (file: string): string | undefined => IMAGE_MIME[path.extname(file).slice(1).toLowerCase()];
ipcMain.handle('canvas:choose-background', async (event) => {
	const result = await dialog.showOpenDialog(hostWindow(event.sender)!, {
		filters: [{ name: 'Images', extensions: Object.keys(IMAGE_MIME) }],
		properties: ['openFile'],
	});
	if (result.canceled || !result.filePaths[0]) return { success: false };
	const file = result.filePaths[0];
	if (!imageMime(file)) return { success: false, error: 'Not a supported image file' };
	if (fs.statSync(file).size > CANVAS_BG_MAX_BYTES) return { success: false, error: 'Image too large (max 1 MB): use a small tile, it is repeated' };
	const dir = app.getPath('userData');
	for (const old of fs.readdirSync(dir).filter((f) => f.startsWith(CANVAS_BG_PREFIX))) fs.rmSync(path.join(dir, old));
	const name = `${CANVAS_BG_PREFIX}${Date.now()}${path.extname(file).toLowerCase()}`;
	fs.copyFileSync(file, path.join(dir, name));
	return { success: true, name };
});
// Only the copied background files can be read back (basename + prefix: no other path gets through).
ipcMain.handle('canvas:read-background', (_, name: string) => {
	const file = path.join(app.getPath('userData'), path.basename(String(name)));
	const mime = imageMime(file);
	if (!path.basename(file).startsWith(CANVAS_BG_PREFIX) || !mime || !fs.existsSync(file)) return null;
	return `data:${mime};base64,${fs.readFileSync(file).toString('base64')}`;
});

ipcMain.handle('bank:select-pchlist', async (event) => {
	const browserWin = hostWindow(event.sender);
	const result = await dialog.showOpenDialog(browserWin!, {
		filters: [{ name: 'Patch List Files', extensions: ['pchList'] }],
		properties: ['openFile'],
	});
	if (result.canceled || !result.filePaths[0]) return { success: false };
	return { success: true, filepath: result.filePaths[0] };
});

ipcMain.handle('help:load', (_, shortName: string) => {
	const helpDir = app.isPackaged ? path.join(process.resourcesPath, 'doc', 'help') : path.join(process.env.APP_ROOT!, '..', 'doc', 'help');
	if (typeof shortName !== 'string' || !/^[\w.&-]+$/.test(shortName)) return null;
	const filePath = path.join(helpDir, `${shortName}.html`);
	try {
		return fs.readFileSync(filePath, 'utf-8');
	} catch {
		return null;
	}
});

let cachedGraphicsFontFace: string | null | undefined;

function loadGraphicsFontFace(): string | null {
	if (cachedGraphicsFontFace !== undefined) return cachedGraphicsFontFace;
	try {
		// Packaged: vite copies public/ into dist/ (which electron-builder ships); dev reads public/ directly.
		const fontPath = path.join(app.isPackaged ? RENDERER_DIST : path.join(process.env.APP_ROOT!, 'public'), 'fonts', 'SairaCondensed-Bold.ttf');
		const b64 = fs.readFileSync(fontPath).toString('base64');
		cachedGraphicsFontFace = `@font-face{font-family:'Saira Condensed';font-weight:700;font-style:normal;src:url(data:font/ttf;base64,${b64}) format('truetype');}`;
	} catch (e) {
		console.warn('Failed to load Saira Condensed font; module graphics will fall back to system fonts:', e);
		cachedGraphicsFontFace = null;
	}
	return cachedGraphicsFontFace;
}

function injectGraphicsFont(svg: string, fontFace: string): string {
	const swapped = svg
		.replace(/font-family:Bahnschrift/g, "font-family:'Saira Condensed'")
		.replace(/font-family:["']Bahnschrift["']/g, "font-family:'Saira Condensed'");
	const defs = `<defs><style>${fontFace}</style></defs>`;
	return swapped.replace(/(<svg\b[^>]*>)/, `$1${defs}`);
}

ipcMain.handle('modules:load-graphics', () => {
	const graphicsDir = app.isPackaged
		? path.join(process.resourcesPath, 'designs', 'mini-modules')
		: path.join(process.env.APP_ROOT!, '..', 'designs', 'mini-modules');
	const fontFace = loadGraphicsFontFace();
	const graphics: Record<number, string> = {};
	try {
		for (const category of fs.readdirSync(graphicsDir)) {
			const categoryDir = path.join(graphicsDir, category);
			if (!fs.statSync(categoryDir).isDirectory()) continue;
			for (const file of fs.readdirSync(categoryDir)) {
				if (!file.endsWith('.svg')) continue;
				const idToken = file.split('_')[0];
				const id = idToken.toLowerCase().startsWith('0x') ? parseInt(idToken, 16) : parseInt(idToken, 10);
				if (Number.isNaN(id)) continue;
				let svg = fs.readFileSync(path.join(categoryDir, file), 'utf-8');
				if (fontFace) svg = injectGraphicsFont(svg, fontFace);
				graphics[id] = `data:image/svg+xml;base64,${Buffer.from(svg, 'utf-8').toString('base64')}`;
			}
		}
	} catch {
		// designs folder missing — return whatever was collected (likely empty)
	}
	return graphics;
});

ipcMain.handle('patch:open-dialog', async (event, kind?: 'patch' | 'performance') => {
	const browserWin = hostWindow(event.sender);
	const filters =
		kind === 'patch'
			? [{ name: 'Patch Files', extensions: ['pch2'] }]
			: kind === 'performance'
				? [{ name: 'Performance Files', extensions: ['prf2'] }]
				: [{ name: 'Patch Files', extensions: ['pch2', 'prf2'] }];
	const result = await dialog.showOpenDialog(browserWin!, {
		filters,
		properties: ['openFile'],
	});
	if (result.canceled || !result.filePaths[0]) return { success: false };
	const filepath = result.filePaths[0];
	try {
		const buf = fs.readFileSync(filepath);
		return { success: true, filepath, data: Array.from(buf) };
	} catch (e: any) {
		return { success: false, error: e.message };
	}
});

ipcMain.handle('app:info', () => ({
	version: app.getVersion(),
	platform: platformLabel,
	iconDataUrl: `data:image/png;base64,${fs.readFileSync(path.join(process.env.APP_ROOT!, 'resources', 'icon.png')).toString('base64')}`,
}));

ipcMain.handle('app:latestVersion', async (): Promise<string | null> => {
	// Tests never reach GitHub.
	if (process.env.NODE_ENV === 'test') return null;
	try {
		const res = await fetch('https://api.github.com/repos/JanBurp/NordModularG2-Editor/releases/latest', { signal: AbortSignal.timeout(5000) });
		if (!res.ok) return null;
		const { tag_name } = (await res.json()) as { tag_name?: string };
		return tag_name ? tag_name.replace(/^v/, '') : null;
	} catch {
		return null;
	}
});

ipcMain.on('shell:openExternal', (_, url: string) => {
	try {
		if (new URL(url).protocol === 'https:') void shell.openExternal(url);
	} catch {
		// not a valid URL
	}
});

/* "Install USB helper" / "Install G2 driver" from the driver-error dialog.
 * Windows: run libwdi's wdi-simple elevated (UAC prompt), like Zadig: it installs a WinUSB driver
 * package for the G2's VID/PID and force-switches every connected G2 to it. An elevated process's
 * output can't be captured, so cmd redirects it to a log file.
 * Linux: install the udev rule that gives the logged-in user access to the G2 (pkexec password
 * prompt), then re-apply rules to a G2 already plugged in. The rule's text is read here and passed
 * as an argument: root often can't read an AppImage's FUSE mount, so it can't copy the file itself. */
const UDEV_RULES = '70-nord-g2.rules';
function runHelper(cmd: string, args: string[]): Promise<{ ok: boolean; error?: string; code?: number | null }> {
	return new Promise((resolve) => {
		const proc = spawn(cmd, args);
		let stderr = '';
		proc.stderr.on('data', (d) => (stderr += d));
		proc.on('error', (e) => resolve({ ok: false, error: e.message }));
		// pkexec: 126 = password dialog dismissed, 127 = not authorized; powershell: see UAC_DECLINED
		proc.on('close', (code) => resolve(code === 0 ? { ok: true } : { ok: false, code, error: stderr.trim() || `exit code ${code}` }));
	});
}
const UAC_DECLINED = 1223; // Win32 ERROR_CANCELLED
// The driver switch re-enumerates every G2 at a new address: views take them back right away (see
// adoptMovedG2s), instead of the device scan adding them as new G2s. Views without a G2 (it had no
// driver, so libusb never listed it) are assigned one like addDevice does, and connect on that themselves.
async function rebindAfterDriverSwitch(): Promise<void> {
	const devices = await listAttachedDevices().catch(() => []);
	const owned = new Set(Array.from(sessionByWebContentsId.values(), (s) => s.id));
	const free = adoptMovedG2s(
		devices,
		devices.filter((d) => !owned.has(d.id)),
	);
	for (const dv of sortedViews()) {
		if (sessionByWebContentsId.has(dv.view.webContents.id)) continue;
		const d = free.shift();
		if (!d) break;
		claimForView(dv.view.webContents, d.bus, d.device);
	}
	broadcastDevicesChanged();
}

// Resolves on the session's next device_disconnected / device_reconnected line, or after `ms` regardless.
function nextEvent(session: DeviceSession, key: 'onDisconnected' | 'onReconnected', ms: number): Promise<void> {
	return new Promise((resolve) => {
		const done = () => {
			clearTimeout(timer);
			session[key] = undefined;
			resolve();
		};
		const timer = setTimeout(done, ms);
		session[key] = done;
	});
}

// The renderer found that the G2 its daemon moved to (adoptMovedG2s, or followed on its port) has another
// name than the one it lost: the daemon lets go of it and waits for its own again, and the other G2 gets
// a view of its own. Once released (device_disconnected), so the new view's daemon can open it.
ipcMain.handle('devices:wrong-g2', async (event) => {
	const session = resolveSession(event);
	if (!session?.daemonProcess || !session.previousId) return;
	const other = { bus: session.bus, device: session.device };
	const [bus, device] = session.previousId.split(':').map(Number);
	session.previousId = undefined;
	session.ports = undefined; // the other G2's: the daemon no longer follows a port after a release
	const released = nextEvent(session, 'onDisconnected', 5000);
	await sendCmd(session, 'release', []);
	await released;
	console.log(`[devices] ${session.id} is another G2: back to waiting for ${bus}:${device}`);
	unregisterSession(session);
	rekeySession(session, bus, device);
	sessions.set(session.id, session);
	addDevice(other.bus, other.device);
});

ipcMain.handle('usb:install-helper', async (event): Promise<{ ok: boolean; error?: string; connectsItself?: boolean }> => {
	const resource = (devDir: string, name: string) =>
		app.isPackaged ? path.join(process.resourcesPath, name) : path.join(process.env.APP_ROOT!, 'resources', devDir, name);
	if (process.platform === 'win32') {
		const log = path.join(LOG_DIR, 'winusb-install.log');
		const dest = path.join(app.getPath('temp'), 'g2-winusb-driver');
		const args = `--vid 0x0FFC --pid 0x0002 --type 0 --name "Nord Modular G2" --manufacturer "Clavia DMI" --dest "${dest}"`;
		// After a successful switch, restart the G2s: with the editor running, Windows sometimes fails to
		// start a G2 that had no driver on WinUSB (code 10) until it is restarted. Exit code stays wdi-simple's.
		const restart = `pnputil /restart-device /deviceid "USB\\VID_0FFC&PID_0002" >> "${log}" 2>&1`;
		const cmdLine = `/c ""${resource('', 'wdi-simple.exe')}" ${args} > "${log}" 2>&1 && (${restart} & exit 0)"`;
		fs.rmSync(log, { force: true }); // no stale output when the UAC prompt is declined
		driverSwitchInFlight = true;
		try {
			// Windows can't switch the driver of a G2 that a daemon holds open without a restart: connected daemons
			// close theirs for the install and reconnect after it, following their G2 on its USB port to its new
			// address (same name: the editor re-sends its patches). Before the rebind, which would hand those
			// new addresses to other views.
			const suspended = [...sessionByWebContentsId.values()].filter((s) => s.daemonProcess && !s.lost);
			await Promise.all(
				suspended.map(async (s) => {
					const closed = nextEvent(s, 'onDisconnected', 5000);
					await sendCmd(s, 'suspend', []).catch(() => {});
					await closed;
				}),
			);
			const res = await runHelper('powershell.exe', [
				'-NoProfile',
				'-Command',
				// Process.Start, not Start-Process: a declined UAC prompt then throws a Win32Exception with
				// code UAC_DECLINED (Start-Process only gives a localised message, and exits 0 unless caught).
				`$s = New-Object Diagnostics.ProcessStartInfo cmd.exe, '${cmdLine.replace(/'/g, "''")}'; $s.Verb = 'runas'; $s.UseShellExecute = $true; $s.WindowStyle = 'Hidden'; ` +
					`try { $p = [Diagnostics.Process]::Start($s) } catch { $e = $_.Exception.InnerException; [Console]::Error.WriteLine($e.Message); if ($e.NativeErrorCode) { exit $e.NativeErrorCode } else { exit 1 } }; $p.WaitForExit(); exit $p.ExitCode`,
			]);
			if (res.code === UAC_DECLINED) res.error = 'administrator permission was declined. Click Install G2 driver to try again.';
			const reconnected = Promise.all(suspended.map((s) => nextEvent(s, 'onReconnected', 15000)));
			for (const s of suspended) s.daemonProcess?.stdin?.write(JSON.stringify({ cmd: 'resume' }) + '\n');
			await reconnected;
			const requester = sessionByWebContentsId.get(event.sender.id);
			if (res.ok) await rebindAfterDriverSwitch();
			const output = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim() : '';
			console.log(`[usb-helper] wdi-simple: ${res.ok ? 'ok' : res.error}\n${output}`);
			// wdi-simple prints each step's result; its last line is the failing one
			// The asking view connects without the dialog's retry: it had no G2 and was assigned one (devices:assigned),
			// or its daemon still waits for its G2 and was retargeted (a retry would restart it and skip the re-send).
			const connectsItself = requester ? !!(requester.daemonProcess && requester.lost) : sessionByWebContentsId.has(event.sender.id);
			if (res.ok) return { ok: true, connectsItself };
			return { ok: false, error: output.split('\n').pop()?.trim() || res.error };
		} finally {
			// Also on an exception: the background scan stays off while this is set.
			driverSwitchInFlight = false;
			lastUnclaimed = [];
		}
	}
	if (process.platform !== 'linux') return { ok: false, error: 'not supported on this platform' };
	const script = `printf '%s' "$1" > /etc/udev/rules.d/${UDEV_RULES} && chmod 644 /etc/udev/rules.d/${UDEV_RULES} && udevadm control --reload-rules && udevadm trigger --subsystem-match=usb --attr-match=idVendor=0ffc && udevadm settle`;
	try {
		return await runHelper('pkexec', ['sh', '-c', script, 'sh', fs.readFileSync(resource('linux', UDEV_RULES), 'utf8')]);
	} catch (e) {
		return { ok: false, error: (e as Error).message };
	}
});

ipcMain.handle('theme:set', (_, mode: 'system' | 'light' | 'dark') => {
	nativeTheme.themeSource = mode;
});

const SLOT_LABELS = ['A', 'B', 'C', 'D'] as const;
type RecentFileEntry = { path: string; kind: 'patch' | 'performance' };
const defaultMenuState: MenuState = {
	connected: false,
	canUndo: false,
	canRedo: false,
	hasSelection: false,
	canCopyToVariations: false,
	hasClipboard: false,
	canPasteParams: false,
	hasCurrentPatch: false,
	hasPerformanceContext: false,
	isPerformanceMode: false,
	showStatusBar: true,
};

// Selects the next (or previous) device in toolbar order, wrapping around.
function cycleDevice(direction: 1 | -1): void {
	const list = sortedViews();
	if (list.length < 2) return;
	const idx = list.findIndex((dv) => dv.view.webContents.id === activeWebContentsId);
	const nextIdx = idx === -1 ? 0 : (idx + direction + list.length) % list.length;
	selectView(list[nextIdx]);
}

// Pre-binds a view to (bus, device): registers its DeviceSession into both maps synchronously
// (before the renderer even loads or asks) so the id is claimed immediately, closing the
// window between "decided to claim this device" and "renderer eventually calls devices:connect"
// that a caller could otherwise race through twice.
function claimForView(contents: WebContents, bus: number, device: number): void {
	const id = `${bus}:${device}`;
	const session = newSession(id, bus, device, contents);
	sessions.set(id, session);
	sessionByWebContentsId.set(contents.id, session);
	// Both: a renderer still loading asks for its assignment, one that already asked (and got none) binds on
	// the event. The latter leaves the pending entry unused; it is dropped when the view closes.
	pendingAssignment.set(contents.id, { bus, device, showSplash: false });
	safeSend(contents, 'devices:assigned', { bus, device });
}

// Adds a newly found G2 as a background device: it connects right away but stays hidden (no
// focus stolen) until picked. A view without a device (no G2 at launch) takes it instead.
function addDevice(bus: number, device: number): void {
	const unbound = sortedViews().find((dv) => !sessionByWebContentsId.has(dv.view.webContents.id));
	const contents = unbound?.view.webContents ?? createDeviceView(hosts[0] ?? createHost()).view.webContents;
	claimForView(contents, bus, device);
	broadcastDevicesChanged();
}

// e2e: the end of the hot-plug path, without USB (see e2e/multi-device.spec.ts).
if (process.env.NODE_ENV === 'test') (globalThis as { __g2AddDevice?: typeof addDevice }).__g2AddDevice = addDevice;

// A G2 counts as new once it is seen unclaimed on two scans in a row: a G2 that rebooted itself
// re-enumerates at a new address, which its own daemon follows (device_retargeted) within a scan.
const SCAN_INTERVAL_MS = 2000;
let scanInFlight: Promise<void> | null = null;
let lastUnclaimed: string[] = [];
// Devices closed by the user: the background scan leaves them alone until they are unplugged.
const closedIds = new Set<string>();
// Set while "Install G2 driver" runs: the G2s re-enumerate, see rebindAfterDriverSwitch.
let driverSwitchInFlight = false;

// The background scan adds hot-plugged G2s; the Window menu's "Scan for Devices" adds them at once
// and says so when there are none.
async function scanForDevices(manual = false): Promise<void> {
	if (scanInFlight) {
		// A background scan is running: let it finish, then run the menu's own scan instead of ignoring the click.
		if (manual) await scanInFlight.then(() => scanForDevices(true));
		return;
	}
	scanInFlight = scan(manual).finally(() => (scanInFlight = null));
	await scanInFlight;
}

async function scan(manual: boolean): Promise<void> {
	if (driverSwitchInFlight && !manual) return;
	const devices = await listAttachedDevices().catch(() => []);
	for (const id of closedIds) if (manual || !devices.some((d) => d.id === id)) closedIds.delete(id);
	// A view whose daemon exited still owns its G2 (it reconnects from that view): no second view for it.
	const owned = new Set(Array.from(sessionByWebContentsId.values(), (s) => s.id));
	const unclaimed = devices.filter((d) => !d.alreadyConnected && !owned.has(d.id) && !closedIds.has(d.id));
	const ids = unclaimed.map((d) => d.id);
	const confirmed = manual ? ids : confirmedNewDevices(lastUnclaimed, ids);
	lastUnclaimed = ids;
	if (manual && unclaimed.length === 0) {
		await dialog.showMessageBox({
			type: 'info',
			message: 'No new devices found.',
			icon: path.join(process.env.APP_ROOT!, 'resources', 'icon.png'),
		});
		return;
	}
	const fresh = unclaimed.filter((d) => confirmed.includes(d.id));
	const left = adoptMovedG2s(devices, fresh);
	if (left.length < fresh.length) broadcastDevicesChanged();
	for (const d of left) addDevice(d.bus, d.device);
}

// A view whose G2 vanished takes the next unowned G2 in `free` instead of it becoming a new device,
// like the official editor (a synth appearing on any port joins the top performance if that has lost
// its synth): the active view first. Covers a driver switch, a device restart, another USB port.
// - Daemon waiting for its G2 (lost): it is retargeted and reconnects itself; the renderer then checks
//   the G2's name before re-sending its patches (devices:wrong-g2 if it is another one).
// - No daemon (it stopped on a driver error): the view connects on Retry.
// Returns the G2s left over.
function adoptMovedG2s(devices: AttachedDevice[], free: AttachedDevice[]): AttachedDevice[] {
	// A waiting daemon follows its G2 on its USB port by itself (device_retargeted, e.g. after a driver switch,
	// however late): a G2 on that port is neither another view's nor a new device.
	const followed = new Set(Array.from(sessionByWebContentsId.values(), (s) => (s.daemonProcess && s.lost && s.ports) || '').filter(Boolean));
	const left = free.filter((d) => !d.ports || !followed.has(d.ports));
	const views = sortedViews().sort((a, b) => Number(b.view.webContents.id === activeWebContentsId) - Number(a.view.webContents.id === activeWebContentsId));
	for (const dv of views) {
		const session = sessionByWebContentsId.get(dv.view.webContents.id);
		if (!session || devices.some((d) => d.id === session.id)) continue;
		const waiting = session.daemonProcess && session.lost;
		if (session.daemonProcess && (!waiting || devices.some((d) => d.ports && d.ports === session.ports))) continue;
		const d = left.shift();
		if (!d) break;
		console.log(`[devices] ${session.id} gone, ${waiting ? 'retargeting its daemon' : 'taking'} ${d.id}`);
		if (waiting) {
			session.previousId = session.id;
			session.daemonProcess!.stdin?.write(JSON.stringify({ cmd: 'retarget', args: [d.bus, d.device] }) + '\n');
		}
		unregisterSession(session);
		rekeySession(session, d.bus, d.device);
		sessions.set(session.id, session);
	}
	return left;
}

function windowMenuItems(): Electron.MenuItemConstructorOptions[] {
	return sortedViews().map((dv) => ({
		label: dv.summary.name ?? 'No Device',
		type: 'checkbox' as const,
		checked: dv.view.webContents.id === activeWebContentsId,
		click: () => selectView(dv),
	}));
}

// Device-menu twin of the toolbar group's context menu, for the active device.
function separateWindowMenuItem(): Electron.MenuItemConstructorOptions {
	const dv = activeWebContentsId === null ? undefined : deviceViews.get(activeWebContentsId);
	const detached = !!dv && dv.host !== hosts[0];
	return {
		label: detached ? 'Move to Main Window' : 'Open in Separate Window',
		enabled: !!dv && (detached || dv.host.views.length > 1),
		click: () => {
			if (dv) moveView(dv, !detached);
		},
	};
}

function buildMenu(recentFiles: RecentFileEntry[], menuState: MenuState): Electron.MenuItemConstructorOptions[] {
	const slotSubmenu = (actionPrefix: string): Electron.MenuItemConstructorOptions[] =>
		SLOT_LABELS.map((s) => ({ label: `Slot ${s}`, click: () => sendToFocused('menu:action', `${actionPrefix}-${s}`) }));
	// Selected modules' params from the current variation (the renderer leaves that one out) to all or one variation.
	const copyParamsToVariationsMenu = (label: string, action: string, accelerator: string): Electron.MenuItemConstructorOptions => ({
		label,
		enabled: menuState.canCopyToVariations,
		submenu: [
			{ label: 'All Variations', accelerator, click: () => sendToFocused('menu:action', `${action}:all`) },
			{ type: 'separator' as const },
			...Array.from({ length: 8 }, (_, v) => ({ label: `Variation ${v + 1}`, click: () => sendToFocused('menu:action', `${action}:${v}`) })),
		],
	});

	return [
		...(isMac
			? [
					{
						label: 'G2 Editor',
						submenu: [
							{ label: 'About G2 Editor...', click: () => sendToFocused('menu:action', 'show-about') },
							{ label: 'Preferences...', click: () => sendToFocused('menu:action', 'toggle-settings'), accelerator: 'CommandOrControl+,' },
							{ type: 'separator' as const },
							{ role: 'services' as const },
							{ type: 'separator' as const },
							{ role: 'hide' as const },
							{ role: 'hideOthers' as const },
							{ role: 'unhide' as const },
							{ type: 'separator' as const },
							{ role: 'quit' as const },
						],
					},
				]
			: []),
		{
			label: 'File',
			submenu: [
				{ label: 'New Patch', click: () => sendToFocused('menu:action', 'new-patch'), accelerator: 'CommandOrControl+N' },
				{ label: 'New Performance', click: () => sendToFocused('menu:action', 'new-performance') },
				{ label: 'New To', submenu: slotSubmenu('new-to') },
				{ type: 'separator' as const },
				{ label: 'Open', click: () => sendToFocused('menu:action', 'open'), accelerator: 'CommandOrControl+O' },
				{ label: 'Open Performance', click: () => sendToFocused('menu:action', 'open-performance') },
				{ label: 'Open To', submenu: slotSubmenu('open-to') },
				{ type: 'separator' as const },
				{ label: 'Save', click: () => sendToFocused('menu:action', 'save'), accelerator: 'CommandOrControl+S' },
				{ label: 'Save As', click: () => sendToFocused('menu:action', 'save-as'), accelerator: 'Shift+CommandOrControl+S' },
				{ label: 'Save All', click: () => sendToFocused('menu:action', 'save-all') },
				{ type: 'separator' as const },
				{ label: 'Save From', submenu: slotSubmenu('save-from') },
				{ label: 'Save Init Patch 1', click: () => sendToFocused('menu:action', 'save-init-1') },
				{ label: 'Save Init Patch 2', click: () => sendToFocused('menu:action', 'save-init-2') },
				{ type: 'separator' as const },
				{
					label: 'Recent Files',
					submenu: recentFiles.length
						? recentFiles.map((f, i) => ({ label: path.basename(f.path), click: () => sendToFocused('menu:action', `open-recent:${i}`) }))
						: [{ label: '(Empty)', enabled: false }],
				},
			],
		},
		{
			label: 'Edit',
			submenu: [
				{ label: 'Undo', click: () => sendToFocused('menu:action', 'undo'), accelerator: 'CommandOrControl+Z', enabled: menuState.canUndo },
				{
					label: 'Redo',
					click: () => sendToFocused('menu:action', 'redo'),
					accelerator: 'Shift+CommandOrControl+Z',
					enabled: menuState.canRedo,
				},
				{ type: 'separator' as const },
				{ label: 'Cut', click: () => sendToFocused('menu:action', 'cut'), accelerator: 'CommandOrControl+X' },
				{
					label: 'Copy',
					click: () => sendToFocused('menu:action', 'copy'),
					accelerator: 'CommandOrControl+C',
				},
				{
					label: 'Paste',
					click: () => sendToFocused('menu:action', 'paste'),
					accelerator: 'CommandOrControl+V',
					enabled: menuState.hasClipboard,
				},
				{
					label: 'Clear',
					click: () => sendToFocused('menu:action', 'delete'),
					accelerator: 'Backspace',
				},
				{ type: 'separator' as const },
				{
					label: 'Paste Params',
					click: () => sendToFocused('menu:action', 'paste-params'),
					accelerator: 'CommandOrControl+E',
					enabled: menuState.canPasteParams,
				},
				copyParamsToVariationsMenu('Copy Params to Variations', 'copy-params-to-variations', 'Shift+CommandOrControl+E'),
				copyParamsToVariationsMenu('Copy Params with Morphs to Variations', 'copy-params-morphs-to-variations', 'Alt+Shift+CommandOrControl+E'),
				{ type: 'separator' as const },
				{ label: 'Save Selection to Library…', click: () => sendToFocused('menu:action', 'save-to-library'), enabled: menuState.hasSelection },
				{ type: 'separator' as const },
				{ label: 'Select All', click: () => sendToFocused('menu:action', 'select-all'), accelerator: 'CommandOrControl+A' },
			],
		},
		{
			label: 'View',
			submenu: [
				{ label: 'Voice Area', click: () => sendToFocused('menu:action', 'area-voice'), accelerator: 'V' },
				{ label: 'Split Area', click: () => sendToFocused('menu:action', 'area-split') },
				{ label: 'FX Area', click: () => sendToFocused('menu:action', 'area-fx'), accelerator: 'F' },
				{ type: 'separator' as const },
				{ label: 'Slot A', click: () => sendToFocused('menu:action', 'slot-A'), accelerator: 'A' },
				{ label: 'Slot B', click: () => sendToFocused('menu:action', 'slot-B'), accelerator: 'B' },
				{ label: 'Slot C', click: () => sendToFocused('menu:action', 'slot-C'), accelerator: 'C' },
				{ label: 'Slot D', click: () => sendToFocused('menu:action', 'slot-D'), accelerator: 'D' },
				{ type: 'separator' as const },
				{ label: 'Variation 1', click: () => sendToFocused('menu:action', 'variation-1'), accelerator: '1' },
				{ label: 'Variation 2', click: () => sendToFocused('menu:action', 'variation-2'), accelerator: '2' },
				{ label: 'Variation 3', click: () => sendToFocused('menu:action', 'variation-3'), accelerator: '3' },
				{ label: 'Variation 4', click: () => sendToFocused('menu:action', 'variation-4'), accelerator: '4' },
				{ label: 'Variation 5', click: () => sendToFocused('menu:action', 'variation-5'), accelerator: '5' },
				{ label: 'Variation 6', click: () => sendToFocused('menu:action', 'variation-6'), accelerator: '6' },
				{ label: 'Variation 7', click: () => sendToFocused('menu:action', 'variation-7'), accelerator: '7' },
				{ label: 'Variation 8', click: () => sendToFocused('menu:action', 'variation-8'), accelerator: '8' },
				{ type: 'separator' as const },
				{ label: 'Zoom In', click: () => sendToFocused('menu:action', 'zoom-in'), accelerator: 'CommandOrControl+=' },
				{ label: 'Zoom Out', click: () => sendToFocused('menu:action', 'zoom-out'), accelerator: 'CommandOrControl+-' },
				{ label: 'Actual Size', click: () => sendToFocused('menu:action', 'zoom-reset'), accelerator: 'CommandOrControl+0' },
				{ type: 'separator' as const },
				{
					label: 'Show Status Bar',
					type: 'checkbox' as const,
					checked: menuState.showStatusBar,
					click: () => sendToFocused('menu:action', 'toggle-status-bar'),
				},
			],
		},
		{
			label: 'Patch',
			submenu: [
				{
					label: 'Patch Settings',
					click: () => sendToFocused('menu:action', 'open-patch-settings'),
					accelerator: 'CommandOrControl+P',
					enabled: menuState.hasCurrentPatch,
				},
				{ label: 'Text Panel', click: () => sendToFocused('menu:action', 'toggle-text-panel'), accelerator: 'CommandOrControl+J' },
				{ type: 'separator' as const },
				{ label: 'Delete Unused Modules', click: () => sendToFocused('menu:action', 'delete-unused-modules') },
				{ label: 'Delete Unused Cables', click: () => sendToFocused('menu:action', 'delete-unused-cables') },
				{ type: 'separator' as const },
				{
					label: 'Download to Slot',
					click: () => sendToFocused('menu:action', 'download-to-slot'),
					accelerator: 'CommandOrControl+D',
					enabled: menuState.connected && menuState.hasCurrentPatch,
				},
			],
		},
		{
			label: 'Performance',
			submenu: [
				{
					label: 'Performance Settings',
					click: () => sendToFocused('menu:action', 'open-performance-settings'),
					accelerator: 'CommandOrControl+R',
					enabled: menuState.isPerformanceMode,
				},
				{ type: 'separator' as const },
				{
					label: 'Download',
					click: () => sendToFocused('menu:action', 'download-performance'),
					enabled: menuState.connected && menuState.hasPerformanceContext,
				},
			],
		},
		{
			label: 'Synth',
			submenu: [
				{
					label: 'Synth Settings',
					click: () => sendToFocused('menu:action', 'open-synth-settings'),
					accelerator: 'CommandOrControl+G',
					enabled: menuState.connected,
				},
				{ type: 'separator' as const },
				{
					label: 'Upload Active Slot',
					click: () => sendToFocused('menu:action', 'upload-active-slot'),
					accelerator: 'CommandOrControl+U',
					enabled: menuState.connected,
				},
				{
					label: 'Save in Synth',
					click: () => sendToFocused('menu:action', 'store-in-synth'),
					accelerator: 'Alt+S',
					enabled: menuState.connected && menuState.hasCurrentPatch,
				},
				{ type: 'separator' as const },
				{ label: 'Bank Upload (from G2)', click: () => sendToFocused('menu:action', 'bank-upload'), enabled: menuState.connected },
				{ label: 'Bank Download (to G2)', click: () => sendToFocused('menu:action', 'bank-download'), enabled: menuState.connected },
				{ type: 'separator' as const },
				{
					label: 'Send Controller Snapshot',
					click: () => sendToFocused('menu:action', 'send-controller-snapshot'),
					accelerator: 'CommandOrControl+M',
					enabled: menuState.connected,
				},
				{
					label: 'Dump One',
					click: () => sendToFocused('menu:action', 'dump-one'),
					accelerator: 'CommandOrControl+1',
					enabled: menuState.connected,
				},
			],
		},
		{
			label: 'Setup',
			submenu: [
				{ label: 'Editor Options', click: () => sendToFocused('menu:action', 'toggle-settings'), accelerator: 'CommandOrControl+,' },
				{ label: 'Editor MIDI Control', click: () => sendToFocused('menu:action', 'open-midi-settings'), accelerator: 'Alt+CommandOrControl+M' },
			],
		},
		{
			label: 'Tools',
			submenu: [
				{ label: 'Parameter Pages', click: () => sendToFocused('menu:action', 'toggle-parameter-pages'), accelerator: 'CommandOrControl+F' },
				{ label: 'Keyboard', click: () => sendToFocused('menu:action', 'toggle-keyboard'), accelerator: 'CommandOrControl+K' },
				{ label: 'Browser', click: () => sendToFocused('menu:action', 'toggle-browser'), accelerator: 'CommandOrControl+B' },
				{ type: 'separator' as const },
				{ label: 'Modules', click: () => sendToFocused('menu:action', 'toggle-modules'), accelerator: 'CommandOrControl+L' },
				{ label: 'Library', click: () => sendToFocused('menu:action', 'toggle-library'), accelerator: 'Shift+CommandOrControl+L' },
				{
					label: 'Parameter Overview',
					click: () => sendToFocused('menu:action', 'toggle-parameter-overview'),
					accelerator: 'Shift+CommandOrControl+F',
				},
				{ label: 'Midi CC Panel', click: () => sendToFocused('menu:action', 'toggle-midi-cc-panel'), accelerator: 'CommandOrControl+I' },
				{ label: 'Morph Panel', click: () => sendToFocused('menu:action', 'toggle-morph-panel'), accelerator: 'Shift+CommandOrControl+I' },
				{ type: 'separator' as const },
				{ label: 'Patch Adjuster && Mutator', click: () => sendToFocused('menu:action', 'toggle-patch-mutator'), accelerator: 'CommandOrControl+2' },
				{ label: 'Bank Organizer', click: () => sendToFocused('menu:action', 'toggle-bank-organizer'), accelerator: 'CommandOrControl+3' },
				{ label: 'Meter Graph', click: () => sendToFocused('menu:action', 'toggle-meter-graph'), accelerator: 'CommandOrControl+4' },
				{
					label: 'Find && Replace',
					click: () => sendToFocused('menu:action', 'toggle-search-replace'),
					accelerator: 'Alt+CommandOrControl+F',
					enabled: menuState.hasCurrentPatch,
				},
				{ type: 'separator' as const },
				{ label: 'Extended Toolbar', click: () => sendToFocused('menu:action', 'toggle-extended-toolbar'), accelerator: 'CommandOrControl+T' },
			],
		},
		{
			label: 'Device',
			submenu: [
				...windowMenuItems(),
				{ type: 'separator' as const },
				{
					// Replaces macOS's own Cmd+` window cycling: this also cycles through the devices in one window.
					label: 'Next Device',
					accelerator: 'CommandOrControl+`',
					enabled: deviceViews.size > 1,
					click: () => cycleDevice(1),
				},
				separateWindowMenuItem(),
				{ type: 'separator' as const },
				{
					label: 'Scan for Devices',
					click: () => {
						void scanForDevices(true);
					},
				},
			],
		},
		{
			label: 'Help',
			submenu: [
				{ label: 'Module Help', accelerator: 'F1', click: () => sendToFocused('menu:action', 'show-module-help') },
				{ label: 'Key Commands', click: () => sendToFocused('menu:action', 'show-key-commands') },
				{ label: 'Online Help…', click: () => void shell.openExternal(HELP_URL) },
				{ type: 'separator' as const },
				{ label: 'Toggle DevTools', click: () => focusedView()?.toggleDevTools(), accelerator: 'CommandOrControl+Option+I' },
				{ label: 'Open Log Folder', click: () => void shell.openPath(LOG_DIR) },
				// { label: 'ShowSVG', click: () => sendToFocused('menu:action', 'toggle-svg-viewer') },
				{ type: 'separator' as const },
				{
					label: 'Donate...',
					click: () => {
						void shell.openExternal(DONATE_URL);
					},
				},
				{ label: 'About G2 Editor...', click: () => sendToFocused('menu:action', 'show-about') },
			],
		},
	];
}

let lastRecentFiles: RecentFileEntry[] = [];
// Fallback menu state for a window that has no bound DeviceSession yet (e.g. the
// initial window before a device is chosen).
let lastMenuState: MenuState = defaultMenuState;

function currentMenuState(): MenuState {
	return activeSession()?.menuState ?? lastMenuState;
}

// Windows/Linux: each window has its own menu bar showing its own session's state. Swapping
// every window's menu (via setApplicationMenu) on focus change breaks all accelerators on Windows
// after switching windows, while clicking the menu items still works.
function applyWindowMenu(window: BrowserWindow): void {
	if (window.isDestroyed()) return;
	const active = hostOf(window)?.active;
	const menuState = (active && sessionByWebContentsId.get(active.view.webContents.id)?.menuState) ?? lastMenuState;
	window.setMenu(Menu.buildFromTemplate(buildMenu(lastRecentFiles, menuState)));
}

function refreshMenu(): void {
	if (isMac) Menu.setApplicationMenu(Menu.buildFromTemplate(buildMenu(lastRecentFiles, currentMenuState())));
	else for (const host of hosts) applyWindowMenu(host.window);
}

ipcMain.on('recent-files:update', (_, files: RecentFileEntry[]) => {
	lastRecentFiles = files;
	refreshMenu();
});

ipcMain.on('menu-state:update', (event, state: MenuState) => {
	const session = resolveSession(event);
	if (session) session.menuState = state;
	else lastMenuState = state;
	if (!isMac) {
		const window = hostWindow(event.sender);
		if (window) applyWindowMenu(window);
	} else if (session ? session === activeSession() : !activeSession()) refreshMenu();
});

app.on('browser-window-focus', (_event, window) => {
	const prev = activeWebContentsId;
	activeWebContentsId = hostOf(window)?.active?.view.webContents.id ?? null;
	if (activeWebContentsId !== prev) broadcastDevicesChanged(false);
	if (isMac) refreshMenu();
});

app.on('child-process-gone', (_e, details) => console.log(`[app] child process gone: ${details.type} ${details.reason} (exit ${details.exitCode})`));

let quitting = false;
app.on('before-quit', (e) => {
	if (!quitting) console.log('[app] quit requested');
	if (quitting) return;
	e.preventDefault();
	quitting = true;
	(async () => {
		await Promise.all(Array.from(sessions.values()).map((s) => stopDaemon(s)));
		app.quit();
	})();
});

app.whenReady().then(async () => {
	if (!gotInstanceLock) return;
	console.log(`[startup] G2 Editor v${app.getVersion()} — ${platformLabel}`);

	if (isMac) {
		app.dock.setIcon(path.join(process.env.APP_ROOT!, 'resources', 'icon.png'));
	}

	if (VITE_DEV_SERVER_URL) {
		try {
			const name = await installExtension(VUEJS_DEVTOOLS);
			console.log(`Added Extension: ${name}`);
		} catch (err) {
			console.log('An error occurred while installing Vue DevTools:', err);
		}
	}

	// Auto-bind every not-yet-connected G2 found, one view each in the main window — no
	// picker, matching devices:connect's existing single-device "no picker" behavior.
	// Falls back to one plain view (today's offline/no-device behavior) if
	// enumeration fails (e.g. CLI binary missing in dev), nothing is attached, or
	// VITE_DEV_OFFLINE is set (renderer-side offline mode expects exactly one
	// hardware-agnostic view — see isOffline in preload.ts).
	const offline = process.env.VITE_DEV_OFFLINE === 'true';
	const devices = offline ? [] : await listAttachedDevices().catch(() => []);
	const unclaimed = devices.filter((d) => !d.alreadyConnected);
	const main = createHost();
	if (unclaimed.length === 0) {
		createDeviceView(main);
	} else {
		// The first device is the one shown, so it gets the splash.
		startupSplashClaimed = true;
		unclaimed.forEach((d, i) => {
			const contents = createDeviceView(main).view.webContents;
			pendingAssignment.set(contents.id, { bus: d.bus, device: d.device, showSplash: i === 0 });
			// Start the daemon now instead of after the renderer has loaded and mounted, so USB init
			// overlaps renderer boot; its events are held until the renderer calls cli:watch-start.
			const session = newSession(d.id, d.bus, d.device, contents);
			session.earlyEvents = [];
			sessionByWebContentsId.set(contents.id, session);
			startDaemon(session);
		});
	}
	if (!offline) setInterval(() => void scanForDevices(), SCAN_INTERVAL_MS);

	refreshMenu();
});
