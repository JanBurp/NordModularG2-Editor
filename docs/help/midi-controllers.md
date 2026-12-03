---
title: MIDI Ports & Controllers
description: Control the Nord Modular G2 Editor with a MIDI controller, and send the G2 CCs and notes over USB to a DAW without MIDI cables.
---

# MIDI Ports & Controllers <span class="badge-new ignore-header">new</span>

The editor talks MIDI itself, over your computer's MIDI ports: **Setup → MIDI Ports & Controllers** (Alt+Cmd+M / Alt+Ctrl+M), also in **Settings**. Each profile has a MIDI In and Out port and can do two things:

- **Controller assignments**: a MIDI controller drives the *editor* (focused parameter, morph knobs, Parameter Pages, variations, slots, clock, Mutator, …).
- **Send CC to G2**: the CCs assigned in the patch ([MIDI CC panel](midi-cc)) go to and from the G2 over USB, so a computer or DAW sees the G2 as a MIDI device, without MIDI cables.

<Shot name="midi" alt="A controller profile" width="480px" />

| Do | Result |
|---|---|
| **+** in **Add controller** | New profile: pick its MIDI In / Out |
| Header checkbox | Profile on/off (several can be on at once) |
| **Assignments** row | Open the assignments table |
| **Learn**, then move a control | Assign it (channel, CC/Note and encoder mode are detected) |
| **Send CC to G2** · **Send snapshot** | CC mirror on/off · send every assigned CC now |
| **Play notes** | Notes without an assignment play the G2 over USB (mono) |
| Save · folder · trash icon | Save as `.g2midi` · load profiles · remove |

## Reference

Ports are remembered by name, so a controller that is unplugged and plugged back in is picked up again automatically.

### Send CC to G2

Tick **Send CC to G2** in a profile to send and receive the patches' CCs on that profile's MIDI In and Out. For a DAW, a profile with no assignments and only **Send CC to G2** ticked is enough. **Send snapshot** sends the current value of every assigned CC.

The channels are the slot and Global channels from the G2's Synth Settings. The editor also sends a full snapshot whenever a patch is loaded, the focused slot changes or the variation changes. Like the G2 itself, it sends only on the slot channels. If the profile has its own assignment for a CC on the same channel, that assignment wins: the CC drives the editor and is not passed to the patch. A CC received on the G2's **Global** channel acts like the G2's own keyboard: it controls the slots that have the keyboard. CC#80 on the Global channel starts and stops the master clock.

> **Note:** the G2 also sends these CCs out of its own MIDI OUT socket. If both reach the same device or DAW, you get every CC twice, so turn one of them off.

### Controllers

Each controller has its own profile: a name, its **MIDI In / Out** ports (one row, In left, Out right) and its assignments. You can have several profiles, and every profile whose header checkbox is ticked works at the same time.

Click **+** in the **Add controller** row below the profiles and pick its **MIDI In / Out** ports. The **Assignments** row shows the assignments by name when there are one to three, otherwise how many there are; click it to open the assignments table. The table is split into groups of functions, each with its name and how many of its functions are assigned in the header row: **Patch**, **Clock**, **Global** (global octave shift, Patch/Performance mode), **Focus**, **Morph**, **Parameter Pages**, **Slots**, **Variations**, **Patch Settings**, **Adjuster** (the Patch Adjuster knobs of the Mutator pane: Attack, Decay, Sustain, Release, Mod. Rate, Timbre, Resonance, Effects, for the focused slot and variation), **Mini Mutator** (Mutate, Randomize, probability), **Mutator** and **Editor**. Its columns are **Channel**, **Type** (CC or Note), **CC / Note** number and **Mode**. Click **Learn** next to a function, then move a knob or press a button on the controller. The assignment takes the channel the controller sent on, so one profile can mix channels. Every assignment can be edited afterwards:

| Mode | Use for |
|---|---|
| Absolute | Ordinary knobs and faders: the value jumps to the knob's position. |
| Pickup | Ordinary knobs: the value only follows once the knob passes the current value (no jumps). |
| Rel. 2s compl. / Rel. offset 64 / Rel. sign bit | Endless encoders. Learn picks Rel. 2s compl. or Rel. offset 64 automatically when the first two turns repeat an encoder step; set Rel. sign bit by hand. Check your controller's manual if the direction is wrong. |

The editor sends values back on the MIDI Out port, so motorised faders, LED rings and button LEDs follow the editor. **Focused parameter** is the parameter the arrow keys change, on the canvas or a toolbar knob (Morph Groups, Parameter Pages, Patch Level); when the focus moves, the controller receives the new parameter's value. With **Play notes**, notes on any channel that have no assignment play the G2's keyed slots over USB, and the Virtual Keyboard shows them. The G2 takes only one note at a time over USB, so this is mono with last-note priority: the newest held key sounds, and releasing it falls back to the newest key still held. The G2 plays these notes at full velocity. To let a patch follow the controller's velocity, name a module **Velocity** in its Voice area (for example a Constant): just before each note it gets the key's velocity as its first parameter.

The save icon in a profile's header saves it to a `.g2midi` file named after the profile; the folder icon in the **Add controller** row loads one or more of these files. The file name becomes the profile name, and a profile with the same name is replaced (it keeps its checkbox state), so an edited file can be imported again. The trash icon removes a profile.

With several G2s open, controllers drive the device window that was focused last; that stays so while another application, such as a DAW, is in front.

### Setups

**A controller connected to the computer:** pick its ports in a profile. Nothing else is needed.

**Through a DAW:** the editor can only use ports that already exist, so create a virtual MIDI port that both the DAW and the editor use:

- macOS: open *Audio MIDI Setup → Window → Show MIDI Studio*, double-click **IAC Driver** and tick *Device is online*.
- Windows: install [loopMIDI](https://www.tobias-erichsen.de/software/loopmidi.html) and add a port.
- Linux: `sudo modprobe snd-virmidi` gives virtual raw MIDI ports.

Then select the IAC, loopMIDI or VirMIDI port in the editor and in the DAW. On Windows a MIDI port can usually be open in only one application at a time. If the editor shows an error next to a port, close the other application or use a loopMIDI port.

**Raspberry Pi:** USB MIDI devices plugged into the Pi and MIDI ports of other software on the Pi (ALSA) appear in the port lists directly. To let another computer see the Pi as a USB MIDI device, use a Pi with USB OTG (gadget) support, such as a Pi 4 or Pi Zero: enable `dtoverlay=dwc2` and load the `g_midi` gadget module, and its port appears in the lists like any other.
