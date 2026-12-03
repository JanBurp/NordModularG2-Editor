---
description: "Breed new Nord Modular G2 sounds with the Patch Mutator: mutate, randomize, interpolate and cross, plus the Mini Mutator in the toolbar."
---

# Patch Mutator

Breeds new sounds from the focused patch. It is the last section of the Patch Adjuster & Mutator panel (⌘/Ctrl 2), after the [Patch Adjuster](patch-adjuster) and the [Sequencer Adjuster](sequence-adjuster); the panel also lists its key commands. The [Mini Mutator](#mini-mutator) puts Mutate and Randomize in the toolbar.

<Shot name="patch-mutator" alt="Patch Mutator" width="600px" />

| Do | Result |
|---|---|
| **Mutate** | Six children: variations on the Mother |
| **Randomize** | Six random children |
| **Interpolate** / **Cross** | Six children from Mother and Father (both parents) |
| Click a box | Listen to it |
| Double-click a box | Mutate from this sound |
| Drag a box onto another | Copy it (storage → storage moves it; not onto a child). Shift-drop: interpolate, Alt-drop: cross |
| × / ⌄ next to a storage row | Clear the row / copy it to the variations |
| Right-click a storage box | Delete |
| **Link** | Probability and Range move together |

**Quick Locks** keep a category (oscillators, envelopes, sequencers, delays, effects…) unchanged; **Solo** changes only that category. **Selected Modules** mutates only the selected modules. Right-click a module → **Exclude From Mutation** to leave it alone.

| Key (panel has focus) | |
|---|---|
| 1–8 · arrows | Focus Mother / Child 1–6 / Father · nearest filled box |
| O · T | Copy to Mother · Father |
| S | Copy to the first empty storage box |
| U · E · N | Mutate Mother · mutate focused · Randomize |
| I · X | Interpolate · Cross |

## Mini Mutator <span class="badge-new ignore-header">new</span> {#mini-mutator}

The Mutator in the toolbar. It rewrites the **current variation**: the selected modules, or the whole patch when nothing is selected.

<Shot name="mini-mutator" alt="Mini Mutator" width="210px" />

| Do | Result |
|---|---|
| **Mutate** / U | Small random changes |
| **Randomize** / N | New random values |
| Knob | Mutation probability (few big jumps ↔ many small ones) |
| ⛶ | Open the full Patch Mutator (⌘/Ctrl 2) |

Undo (⌘/Ctrl Z) steps back.
