---
title: Windows USB Driver for the Nord G2
description: "Set up the WinUSB driver for the Nord Modular G2 on Windows 10/11: one-click install, Zadig, driver signature enforcement and the Clavia driver."
---

# Windows USB Driver

The editor requires the **WinUSB** driver for the Nord G2. Out of the box a G2 uses Clavia's driver (in Device Manager: *Clavia 64-bit USB Driver* under *Sound, video and game controllers*), so the first time the editor shows a **USB Driver Problem** dialog.

Click **Install G2 driver** and allow the administrator prompt. Installing takes about a minute. The editor switches every connected G2 to WinUSB and connects. It works the same way as Zadig (below), with one click.

> **Note:** This replaces Clavia's original USB driver. The original Clavia editor no longer sees the G2 until you reinstall Clavia's driver.

### Another USB port or a second G2

Windows treats a G2 on another USB port, or a second G2, as a new device, and may give it Clavia's driver again (see below). The dialog then appears again: click **Install G2 driver** once more.

- **Another USB port:** the G2 stays in the same window. Once it connects, the editor sends its patches to it again, as after any reconnect.
- **A second G2:** it opens as a separate device, and its dialog comes to the front.
- **During the install** the editor briefly disconnects the other connected G2s, so Windows can switch their driver too without a restart. They reconnect by themselves and get their patches sent again.

The editor only sends its patches to a G2 with the same name as the one it lost. A G2 has no serial number, so give each of your G2s its own name (*Synth → Synth Settings*); two G2s with the same name (for example both unnamed) count as the same one.

## Manual install with Zadig

If the button doesn't work, install the driver by hand using [Zadig](https://zadig.akeo.ie/).

> **Important:** Run Zadig as Administrator (right-click → *Run as administrator*), otherwise it cannot replace or install the driver.

1. Open Zadig and select the **Nord G2** device.
2. Choose **WinUSB** as the driver.
3. Click **Replace/Install Driver**.

## Log files

If something doesn't work, please send us the log files: **Help → Open Log Folder** opens the folder with `main.log` and, after **Install G2 driver**, `winusb-install.log`.

## Windows 11: Driver Signature Enforcement

Windows 11 may block the self-signed WinUSB driver package. If the install fails, boot with signature enforcement disabled:

1. **Start → Power**, hold **Shift** and click **Restart**.
2. Go to **Troubleshoot → Advanced options → Startup Settings → Restart**.
3. Press **F7** — *Disable driver signature enforcement*.
4. Once Windows has booted, click **Install G2 driver** in the editor again (or run Zadig as Administrator as described above).
5. Reboot normally — the driver persists across reboots.

## Windows Keeps Restoring the Clavia Driver

Windows prefers Clavia's signed driver over Zadig's self-signed WinUSB driver. Whenever it sees a G2 as a "new" device — another G2, the same G2 on a different USB port, or a Windows Update driver pass — it may install the Clavia driver again.

This is most likely to happen with **multiple G2s**: each G2 (and each USB port it is plugged into) counts as a separate device, so every new combination is another chance for Windows to pick the Clavia driver.

- **Turn off automatic driver installs:** *Settings → System → About → Advanced system settings → Hardware → Device Installation Settings → No*.
- **Keep each G2 on the same USB port**, so Windows keeps recognising it as the same device.

### Permanent fix: remove the Clavia G2 driver from the driver store

Windows keeps all installed drivers in a system-wide *driver store*; a driver can't be removed for just one G2. Removing Clavia's G2 package once makes every G2 fall back to WinUSB. Open a Command Prompt as Administrator with all G2s connected:

1. **Find the driver each G2 uses:**

   ```
   pnputil /enum-devices /connected /drivers
   ```

   Look for the entries containing `VID_0FFC&PID_0002` (Clavia's vendor ID, G2 product ID). The *Driver Name* line shows the package in use, e.g. `oem14.inf`. (Device Manager → G2 → Properties → Driver → Driver Details shows the same: `winusb.sys` means WinUSB, anything else is the Clavia driver.)
2. **Delete that Clavia package** (use your own number):

   ```
   pnputil /delete-driver oem14.inf /uninstall
   ```

   Only delete the package a G2 is actually bound to. You may see several Clavia packages in `pnputil /enum-drivers` (e.g. `claviacd.inf`, `claviawinusb.inf`, `clavia.inf`); the others may belong to other Nord instruments or Nord Sound Manager.
3. **Unplug and replug each G2** and check Driver Details shows `winusb.sys`. Any Zadig package already in the store fits every G2, so Windows usually picks WinUSB on its own. If not, run Zadig for that G2 as described above.

The original Clavia editor won't work until you reinstall the Clavia driver.

### Optional: clean up duplicate Zadig drivers

Each Zadig run adds a new package to the driver store (shown with provider `libwdi` and names like `nord_modular_g2x.inf` or `nord_modular_g2_engine.inf`). They are harmless, but can pile up. With all G2s connected, run for each libwdi entry:

```
pnputil /delete-driver oemNN.inf
```

Without `/force`, Windows refuses to delete a package a device is using, so the ones your G2s need stay. Replug and check again that each G2 shows `winusb.sys`.


## Removing the Zadig/WinUSB Driver on Windows 11

### Uninstall the WinUSB driver

1. Connect the Nord G2 to your PC
2. Open Device Manager (Win + X → Device Manager)
3. Find the Nord G2 — it will likely appear under "Universal Serial Bus devices" or "WinUSB devices" (not as a MIDI device)
4. Right-click the device → Uninstall device
5. Check "Attempt to remove the driver for this device" (or "Delete the driver software for this device")
6. Click Uninstall
7. Disconnect the G2

If Windows reverts to WinUSB automatically on reconnect:

- After uninstalling, also open Device Manager → View → Show hidden devices
- Look under "Ports (COM & LPT)" or "Sound, video and game controllers" for any ghost entries and uninstall those too
- Then run the Clavia installer

Tip: If the Clavia driver installer doesn't detect the device properly, try running it as Administrator.
