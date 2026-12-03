---
title: "Hidden Modules: Driver & Resonator"
description: Use the hidden Driver and Resonator modules of the Nord Modular G2, physical-modelling modules the original Clavia editor cannot add.
---

# Hidden modules <span class="badge-new ignore-header">new</span>

Two modules run on the G2 but can't be added in the original Clavia editor: **Driver** and **Resonator** (Res). Turn on [Options](options) → **Hidden Modules**: they appear at the end of the **Filter** group, in the module picker, the Modules panel and quick add.

<Shot name="hidden-modules-picker" alt="Driver and Resonator at the end of the Filter group" width="420px" />

They are a physical-modelling pair: the **Resonator** models a string or tube, the **Driver** excites it, like a reed or a bow. The jack labels and bverhue's example patch them in a loop through the **Drv** jacks, with an envelope on the Driver's **Excitation** input.

<Shot name="hidden-modules" alt="Driver and Resonator patched in a loop" width="270px">A starting point: Keyboard Gate → EnvD → Excitation; Res Drv → Driver, Driver → Res In; Res Out → 2-Out.</Shot>

| Module | Controls | Jacks |
|---|---|---|
| Driver | **Type** (Reed, Bow, Lip, Mallet; click to step through), **Embouchure**, **Stiffness** | Excitation in; Drv in and out |
| Resonator | Pitch (**Semi/Freq/Fac/Part**, **Cent**, **KBT**), **PitchMod**, **Algorithm** (String1, String2, Tube1, Tube2, Tube3), **Pos**, **Damp**, **Decay** | Pitch and PitchMod in; In; Drv out; Out |

Clavia never documented what the knobs do exactly, so experiment. Bverhue: they are "mostly used to simulate acoustic instruments, you can also get some reverb like sounds out of them".

## What is known

- Bverhue found them in the G2 firmware while writing his editor: see "Hidden driver & resonator modules" on the [G2Dev site](https://www.bverhue.nl/g2dev/) and his [source code](https://github.com/BVerhue/nord_g2_editor).
- The original editor (v1.62) still contains their panel layouts (with the names, knobs and choices above), but no module code: it can't add them, and according to bverhue it reports patches that use them as corrupt. **Patches with these modules don't open in the original editor.**
- Their DSP code is in the G2's firmware (that's why they work); the OS update contains no names or documentation for them.
- The original panel layout draws the Driver types as text, with **Lip** and **Mallet** struck through in red, as if Clavia meant to drop them. On the G2 all four types make sound, Lip and Mallet included (tested 2026-11-29).
- None of the editor changelogs (2003–2006) mention them.
