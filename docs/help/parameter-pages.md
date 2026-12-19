---
description: "The Nord Modular G2's Parameter Pages in the editor: assign knobs to pages A–E, Global pages, and the Parameter Overview."
---

# Parameter Pages

The G2's knob pages: ⌘/Ctrl F shows them as a toolbar. A more compact version is also shown in the [Extended Toolbar](toolbars#extended-toolbar) version 2. Page A–E, bank 1–3; **Global** switches to the Global pages.

<Shot name="parameter-pages" alt="Parameter Pages toolbar" />

- Right-click a parameter → **Assign to Page** (or **Assign to Global Page**).
- Right-click a module → **Assign** / **Global Assign** to put all its parameters on a page.
- Alt-drag a parameter onto a cell, or a cell onto another cell to move/swap it.
- [VU meters](vu-meters) can be put on a page too; they show as live meters.

## Parameter Overview

All pages (A–E, three banks each) at once in a side panel: ⇧⌘/Ctrl F or **Tools → Parameter Overview**.

<Shot name="parameter-overview" alt="Parameter Overview" />

- Alt-drag a cell onto a canvas parameter or morph knob to assign it, or onto another cell to move/swap it.
- Right-click a cell to deassign it or set its morph.
- **View MIDI**, **Show Values**, **View Buttons** and **Global Pages** switch what is shown.

### Show Values

**Show Values** adds each parameter's value below its name. With **View MIDI** that line shows the CC instead (`CC# 12`, or `---` when none is assigned), so the names stay visible.

<Shot name="parameter-overview-values" alt="Parameter Overview with Show Values" />

With **Show Values** on, the Overview is also a control panel:

- Drag a cell up/down to change its value, just like a knob; the mouse wheel changes the selected cell (elsewhere it scrolls the list). Shift-drag gives finer steps, and a double-click resets it to its default.
- Click a cell to select it. The arrow keys ↑/↓ change its value (Alt for big steps), and it becomes the [MIDI controller](editor-midi-control) **Focused parameter**. With **Focus on hover** on in the [Settings](settings), hovering a cell selects it.
- ⇧ + arrow keys move the selection to the next cell, just like moving the module selection on the canvas.
