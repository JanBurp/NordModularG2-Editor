---
title: MIDI Ports & Controllers
parent: Getting Started
nav_order: 2
---

# MIDI Ports & Controllers

The editor can talk MIDI itself, over your computer's MIDI ports. Set this up under **Settings → MIDI Ports & Controllers**. There are two separate features:

- **G2 CC mirror**: the parameters that have a MIDI CC assigned in the patches (the **MIDI** pane) are sent and received by the editor, translated to and from the USB connection. A computer, DAW or Raspberry Pi sees the G2 as a MIDI device, with no MIDI cables needed.
- **Controllers**: a MIDI controller drives the *editor*: the focused parameter, the morph knobs, the Parameter Pages knobs and buttons, variations, slots, the clock, the Patch Mutator, zoom and cables, and more.

Ports are remembered by name, so a controller that is unplugged and plugged back in is picked up again automatically.

## G2 CC mirror

| Setting | Meaning |
|---|---|
| Checkbox in the header | Turns the mirror on for this G2 (each G2 has its own settings). |
| MIDI In / MIDI Out | The ports the CCs come in on and go out to. |
| Channel A–D | **As G2** uses the slot channels from the G2's Synth Settings; pick a channel to override it. |
| Snapshot → Send | Sends the current value of every assigned CC. |

The editor also sends a full snapshot whenever a patch is loaded, the focused slot changes or the variation changes. Like the G2 itself, it sends only on the slot channels. A CC received on the G2's **Global** channel acts like the G2's own keyboard: it controls the slots that have the keyboard. CC#80 on the Global channel starts and stops the master clock.

> **Note:** the G2 also sends these CCs out of its own MIDI OUT socket. If both reach the same device or DAW, you get every CC twice, so turn one of them off.

## Controllers

Each controller has its own profile: a name, its **MIDI In** and **MIDI Out** ports and its assignments. You can have several profiles, and every profile whose header checkbox is ticked works at the same time.

Click **+** (Add controller), pick its **MIDI In** and **MIDI Out** ports, open a group of functions and click **Learn** next to a function, then move a knob or press a button on the controller. The assignment takes the channel the controller sent on, so one profile can mix channels. Every assignment can be edited afterwards:

| Mode | Use for |
|---|---|
| Absolute | Ordinary knobs and faders: the value jumps to the knob's position. |
| Pickup | Ordinary knobs: the value only follows once the knob passes the current value (no jumps). |
| Rel. 2s compl. / Rel. offset 64 / Rel. sign bit | Endless encoders. Learn picks one automatically when the first two turns repeat an encoder step; check your controller's manual if the direction is wrong. |

The editor sends values back on the MIDI Out port, so motorised faders, LED rings and button LEDs follow the editor. **Focused parameter** is the parameter the arrow keys change, on the canvas or a toolbar knob (Morph Groups, Parameter Pages, Patch Level); when the focus moves, the controller receives the new parameter's value. With **Play notes**, notes on the chosen channel play the G2 over USB.

The export icon in a profile's header saves it to a `.g2midi` file named after the profile; the import icon next to **+** loads one or more of these files. The file name becomes the profile name, and a profile with the same name is replaced (it keeps its checkbox state), so an edited file can be imported again. The trash icon removes a profile.

With several G2s open, controllers drive the device window that was focused last; that stays so while another application, such as a DAW, is in front.

## Setups

**A controller connected to the computer:** pick its ports under Controllers. Nothing else is needed.

**Through a DAW:** the editor can only use ports that already exist, so create a virtual MIDI port that both the DAW and the editor use:

- macOS: open *Audio MIDI Setup → Window → Show MIDI Studio*, double-click **IAC Driver** and tick *Device is online*.
- Windows: install [loopMIDI](https://www.tobias-erichsen.de/software/loopmidi.html) and add a port.
- Linux: `sudo modprobe snd-virmidi` gives virtual raw MIDI ports.

Then select the IAC, loopMIDI or VirMIDI port in the editor and in the DAW. On Windows a MIDI port can usually be open in only one application at a time. If the editor shows an error next to a port, close the other application or use a loopMIDI port.

**Raspberry Pi:** USB MIDI devices plugged into the Pi and MIDI ports of other software on the Pi (ALSA) appear in the port lists directly. To let another computer see the Pi as a USB MIDI device, use a Pi with USB OTG (gadget) support, such as a Pi 4 or Pi Zero: enable `dtoverlay=dwc2` and load the `g_midi` gadget module, and its port appears in the lists like any other.
