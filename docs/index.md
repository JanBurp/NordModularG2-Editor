---
title: Nord Modular G2 Editor for macOS, Windows & Linux
titleTemplate: false
description: Free, open-source editor for the Clavia Nord Modular G2 synthesizer (G2 Engine, G2 Keyboard, G2X) on macOS, Windows and Linux. Edit patches, performances and banks over USB, with the familiar look of the original Clavia editor.
---

# Nord Modular G2 Editor

A modern, free and open-source patch editor for the Clavia Nord Modular G2 synthesizer (G2 Engine, G2 Keyboard and G2X). For modern macOS, Windows and Linux.

**Goal:** A modern and familiar editor for all Nord Modular G2 synthesizers. Familiar because of the same look and feel as the original Clavia editor, so G2 users feel at home. Modern due to some extras that the original editor does not have, such as a Bank Organizer, MIDI controlling the editor, Find & Replace, VU meters/graph, user adaptable toolbars, and lots of more big and small tweaks to improve the patching experience.


<Shot name="home" alt="Nord Modular G2 Editor with a Nord Modular G2" />

<div class="buttons">
  <a class="btn btn-primary" href="getting-started/">Download & Install</a>
  <a class="btn" href="help/">Help</a>
  <a class="btn" href="https://www.paypal.com/donate/?hosted_button_id=UZE943PYKY5S6">♥ Donate</a>
</div>

---

## Project Status

See the [Changelog](https://github.com/JanBurp/NordModularG2-Editor/blob/main/CHANGELOG.md) for more details

| Goal | Status |
|---|---|
| Core USB, Parsing, Basic Editing, etc. | ✅ Done |
| Undo/Redo, MIDI CC assignment, Browser, Variation copy, Led's in patch, etc. | ✅ Done |
| Morph Editing, Parameter Pages Assignment | ✅ Done |
| Patch Adjuster, Sequencer Adjuster, Mutator, Parameter Overview, new: Bank organizer, [Find & Replace](help/find-replace), Library of building blocks  | ✅ Done |
| Easier Windows install, Linux build, Midi-CC over USB, Midi controlling the editor, VU Graphs, and more | ✅ Done |
| Sound Engine | 🗓 Being investigated |

### Video of version v0.8.0 (november 2026)

[![Nord Modular G2 Editor v0.8.0 video](https://img.youtube.com/vi/JfptPZ5R9fo/0.jpg)](https://youtu.be/JfptPZ5R9fo)

### Video of version v0.7.0 (october 2026)

[![Nord Modular G2 Editor v0.7.0 video](https://img.youtube.com/vi/B54kW9GCC20/0.jpg)](https://youtu.be/B54kW9GCC20)

### Editor and terminal

- **Editor:** the desktop app for creating and editing patches and performances. Everything for normal use.
- **CLI / daemon (`g2-cli`):** USB layer that the editor uses, without a GUI. For headless control, scripting etc. The editor itself talks to the G2 through this daemon. See [CLI Commands](technical/cli-commands).

## Acknowledgements

Protocol knowledge from the Nord G2 community at [electro-music.com](https://electro-music.com): the [Delphi Editor by bverhue](https://www.bverhue.nl/g2dev/), [patchviewer by ian-s](https://electro-music.com/patchviewer/), and [g2ools by qfingers](https://electro-music.com/forum/viewtopic.php?t=15405). Also thanks to Chris Purusha for technical discussions and a copy of the reverse engineered editor. Åke Danielson for graphics of the mini modules, BlueHell for lending an Engine and all who tested and or donated to this project.

## Donate

This editor is free and built in spare time.

[![Donate](https://www.paypalobjects.com/en_US/i/btn/btn_donate_LG.gif)](https://www.paypal.com/donate/?hosted_button_id=UZE943PYKY5S6)
