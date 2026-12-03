---
description: "Assign MIDI CCs to Nord Modular G2 parameters: assign menu, MIDI Learn, auto assign, and the MIDI CC panel."
---

# MIDI CC

## Assign a CC

Right-click a parameter → **Assign CC…** and pick a CC. Or move a control on your MIDI controller, select the parameter and press **L** (MIDI Learn: assign the last received CC).

<Shot name="midi-cc-assign" alt="Assign CC menu" width="420px" />

## MIDI CC panel <span class="badge-new ignore-header">new</span> {#midi-cc-panel}

⌘/Ctrl I. Lists all CCs with their module and parameter. The top line shows the last CC received.

<Shot name="midi-cc" alt="MIDI CC panel" width="310px" />

| Do | Result |
|---|---|
| Click · Shift-click · ⌘/Ctrl-click | Select · range · add/remove |
| Drag a row onto another CC | Reassign it |
| **Remove** / **Remove All** | Deassign the selected / all CCs |
| **Auto Assign** | Free CCs for the parameters of the selected modules |
| Hold F8 | Show the CCs on the patch (Ctrl F8: values as MIDI values) |

To send and receive these CCs from a computer or DAW over USB, see [MIDI Ports & Controllers](midi-controllers).
