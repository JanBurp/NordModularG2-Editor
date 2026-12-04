---
title: Editor MIDI Control
description: Control the Nord Modular G2 Editor with a MIDI controller, and send the G2 CCs and notes over USB to a DAW without MIDI cables.
---

# Editor MIDI Control <span class="badge-new ignore-header">new</span>

You can control the editor by MIDI: **Setup → Editor MIDI Control** (⌥⌘/Ctrl M). It is setup by profile's. Each profile has a MIDI In and Out port and can do two things:

- **Send CC to G2**: the CCs assigned in the patch ([MIDI CC panel](midi-cc)) go to and from the G2 over USB, so a computer or DAW sees the G2 as a MIDI device, without MIDI cables.
- **Controller assignments**: a MIDI controller drives the *editor* (focused parameter, morph knobs, Parameter Pages, variations, slots, clock, Mutator, etc).

## Profile

<Shot name="midi" alt="A controller profile" width="480px" />

| Do | Result |
|---|---|
| **+** in **Add controller** | New profile: pick its MIDI In / Out |
| Header checkbox | Profile on/off (several can be on at once) |
| Save · folder · trash icon | Save as `.g2midi` · load profiles · remove |
| Name | You can give each profile a unique name |
| MIDI In/Out | Select the ports of your controller for this profile |
| **Play notes** | Notes without an assignment play the G2 over USB (monophonic with fixed velocity) |
| **Send CC to G2** | CC mirror on/off |
| **Send snapshot** | send every assigned CC now |
| **Assignments** row | Open the assignments table |
| **Learn**, then move a control | Assign it (channel, CC/Note and encoder mode are detected) |

## Send CC to G2

For a DAW, a profile with only **Send CC to G2** on is enough.

The channels are the slot and Global channels from the G2's Synth Settings. The editor also sends a full snapshot whenever a patch is loaded, the focused slot changes or the variation changes. Like the G2 itself, it sends only on the slot channels.

> **Note:**: If the profile has assignment for a CC on the same channel, that assignment wins and that CC is not passed to the patch.

> **Note:**: the G2 also sends these CCs out of its own MIDI OUT socket. If both reach the same device or DAW, you get every CC twice, so turn one of them off.

## Controllers assignments

Here you can assign MIDI commands to control the editor or standard patch parameters. You can choose a lot of functions, to make it easier to find what you need the functions are split into groups **Patch**, **Clock**, **Global**, **Focus**, **Morph**, **Parameter Pages**, **Slots**, **Variations**, **Patch Settings**, **Adjuster**, **Sequencer Adjuster**, **Mini Mutator**, **Mutator** and **Editor**. Its columns are **Channel**, **Type** (CC or Note), **CC / Note** number and **Mode**. A learned assignment takes the channel the controller sent on, so one profile can mix channels. Every assignment can be edited afterwards.

| Mode | Use for |
|---|---|
| Absolute | Ordinary knobs and faders: the value jumps to the knob's position. |
| Pickup | Ordinary knobs: the value only follows once the knob passes the current value (no jumps). |
| Rel. 2s compl. / Rel. offset 64 / Rel. sign bit | Endless encoders. Learn picks Rel. 2s compl. or Rel. offset 64 automatically when the first two turns repeat an encoder step; set Rel. sign bit by hand. Check your controller's manual if the direction is wrong. |

The editor sends values back on the MIDI Out port, so motorised faders, LED rings and button LEDs follow the editor. **Focused parameter** is the parameter the arrow keys change, on the canvas or a toolbar knob (Morph Groups, Parameter Pages, Patch Level); when the focus moves, the controller receives the new parameter's value. **Play notes** plays the G2's keyed slots, and the Virtual Keyboard shows the notes. The G2 takes only one note at a time over USB, so this is mono with last-note priority: the newest held key sounds, and releasing it falls back to the newest key still held. The G2 plays these notes at full velocity. To let a patch follow the controller's velocity, name a module **Velocity** in its Voice area (for example a Constant): just before each note it gets the key's velocity as its first parameter.

A `.g2midi` file is named after its profile. On loading, the file name becomes the profile name, and a profile with the same name is replaced (it keeps its checkbox state), so an edited file can be imported again.

With several G2s open, controllers drive the device window that was focused last; that stays so while another application, such as a DAW, is in front.

## Setups

**A controller connected to the computer:** pick its ports in a profile. Nothing else is needed.

**Through a DAW:** the editor can only use ports that already exist, so create a virtual MIDI port that both the DAW and the editor use:

- macOS: open *Audio MIDI Setup → Window → Show MIDI Studio*, double-click **IAC Driver** and tick *Device is online*.
- Windows: install [loopMIDI](https://www.tobias-erichsen.de/software/loopmidi.html) and add a port.
- Linux: `sudo modprobe snd-virmidi` gives virtual raw MIDI ports.

Then select the IAC, loopMIDI or VirMIDI port in the editor and in the DAW. On Windows a MIDI port can usually be open in only one application at a time. If the editor shows an error next to a port, close the other application or use a loopMIDI port.

**Raspberry Pi:** USB MIDI devices plugged into the Pi and MIDI ports of other software on the Pi (ALSA) appear in the port lists directly. To let another computer see the Pi as a USB MIDI device, use a Pi with USB OTG (gadget) support, such as a Pi 4 or Pi Zero: enable `dtoverlay=dwc2` and load the `g_midi` gadget module, and its port appears in the lists like any other.
