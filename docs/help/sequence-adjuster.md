---
title: Sequencer Adjuster
description: "The Sequencer Adjuster reshapes Nord Modular G2 sequencers: Euclidean rhythms, rotate, waves, spread and scale quantize."
---

# Sequencer Adjuster <span class="badge-new ignore-header">new</span>

⌘/Ctrl 2. Reshapes the selected Seq modules, or all of them when none is selected.

<Shot name="seq-adjuster" alt="Sequencer Adjuster" />

| Knob | Does |
|---|---|
| Length | Shorter (left) or longer (right) |
| Pulses | Euclidean events: that many hits, spread evenly |
| Density | Turn hits off (left) or rests on (right), in random order |
| Rotate | Shift the steps |
| Wave | Morph the values Sin → Tri → Saw → Inv Saw → Square → Pulse (down to the last step) |
| Spread | Scale the values around their average |
| Quantize | Snap the values to levels, or notes to a scale |

Pulses sets an even pattern, Density then thins or fills it. Wave stays on each pure shape for a few knob positions, so Sin, Tri, Saw, Inv Saw and Square are easy to hit.

**Row 1 / 2** (checkboxes) choose which rows of every Seq module the knobs change: row 1 holds the values or notes (events on Seq Event), row 2 the events. Pulses and Density change event rows, Wave, Spread and Quantize value rows, Rotate both. A row you switch off keeps its steps as they are. With both rows off, Length does nothing either.

The knobs only work on the steps that play: steps past the Length are left alone.

## Linked sequencers

Sequencers linked with Link → Rst or Link → Loop count as one sequence, also when only one of them is selected: Pulses, Rotate and Wave run across all of them. Length shortens the last sequencer first until it has 1 step, then the one before it; longer fills the first sequencer that isn't full yet. Each chain changes in proportion to its own length.

<Shot name="seq-adjuster-modules" alt="Sequencers after Pulses and Wave" width="300px">Pulses 7 and Wave Tri›Saw</Shot>

Undo (⌘/Ctrl Z) restores the steps.

All knobs and the Row 1 / 2 checkboxes can be controlled from a MIDI controller, see [Editor MIDI control](editor-midi-control) (group **Sequencer Adjuster**).
