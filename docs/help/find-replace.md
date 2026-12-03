---
title: Find & Replace
description: "Find & Replace in Nord Modular G2 patches: search modules, parameters and labels, filter by value, rename and set values in one go."
---

# Find & Replace <span class="badge-new ignore-header">new</span>

Find modules, parameters and labels in the focused patch, then rename them or set their values in one go. **Tools → Find & Replace** (Alt+Cmd+F / Alt+Ctrl+F).

<Shot name="find-replace" alt="Find & Replace bar" />

Modules without a match are dimmed; found names are highlighted and found parameters get a white frame. The found modules are selected, so Delete, Copy, Move and Colour work on them (move the mouse onto the patch first, so the keys don't go to Find).

<Shot name="find-replace-canvas" alt="Found modules highlighted on the canvas" />

| Do | Result |
|---|---|
| Scope buttons | Search **Modules (name)**, **Modules (type)** (OscB, FltLP…), **Params** (names and values), **Labels** (switch labels), **Morph** (Morph Group labels) |
| **Aa** · **.\*** | Match case · regular expression |
| Enter / Shift+Enter (in Find) | Next / previous match (also ▲ ▼) |
| Enter (in Replace) | Replace the current match, go to the next |
| **Replace All** | Replace all matches (one undo step) |
| Tab · Esc | Jump between Find and Replace · empty both |

The counter shows the matches per area and kind, e.g. `Voice 2/1   FX 0/0   Morph 1`; hover it to see which is which.

| Find | Replace | Does |
|---|---|---|
| `Lead` | `Bass` | Changes Lead into Bass in the module names |
| `Freq >1kHz` | `-=200Hz` | Lowers every Freq above 1 kHz by 200 Hz |
| `Attack >#64` | `#64` | Sets every Attack above raw value 64 to 64 |
| `Lead & Kbt =Off` | `On` | Turns Kbt on in the modules named Lead |

## Reference

### Finding parameters by value

With **Params** on, add a condition after a parameter name. A condition limits the search to parameters, and works on the values of the current variation.

| Condition | Finds parameters whose value |
|---|---|
| `=440Hz` `>1kHz` `<=-6dB` | as shown on the module (units Hz/kHz, dB, ms/s… scale as expected; a number without a unit counts in Hz or ms) |
| `=Saw` `!=Off` | shows this name (switches, waveforms) |
| `>#64` `=#0` | raw value (0-127) |
| `morph:` `morph:Wheel` | is assigned to a Morph Group (any, or by name) |
| `knob:` `knob:1A1` | is on a Parameter Pages knob (bank, page, knob) |
| `cc:` `cc:7` | is assigned to a MIDI CC |
| `free:` | has no assignment |

The operators are `=`, `!=`, `<`, `>`, `<=` and `>=`. Several conditions must all be true. A condition without a name searches all parameters.

`=` and `!=` compare to the precision you type: `=554` finds 554.40Hz, `=0.55kHz` too. `<` and `>` compare exactly: `>1kHz` finds 1.047kHz. Without a unit, a number counts in Hz or ms: `>500` finds 554.40Hz and 1.32kHz, `>200` finds 1.2s.

Examples: `Cutoff >1kHz`, `Attack >#64`, `Wave =Saw`, `Freq morph:`.

### Combining searches

Put spaces around `&` and `|`. Without spaces they are normal characters, so `S&H` is found as a name.

| Find | Finds |
|---|---|
| `Osc \| Flt` | either one |
| `OscB & Freq >1kHz` | the Freq parameters above 1kHz of modules named OscB |
| `Osc & !Noise` | names with Osc, in modules without a match of Noise |
| `type:Osc & Freq` | the Freq parameters of all modules whose type matches Osc |
| `name:Lead` | module names only, whatever the scope buttons |

- **`A & B`**: both must match in the same module. The earlier parts only choose the modules; the last part is what is found, highlighted and replaced. So `Lead & Kbt =Off` with Replace `On` sets Kbt, it does not rename the Lead modules.
- **`A | B`**: the matches of either side. Each side can have its own `&` parts.
- **`!A`**: a module without a match of A. A part with `!` is never the found part: the last part without `!` is. `!=` stays a value condition.
- **`type:` and `name:`** at the start of a part search module types or module names, whatever the scope buttons.

Some things to know:

- `!` works per module: `Freq & !morph:` finds the Freq parameters of modules with no morph assignment at all.
- Morph Group labels do not belong to a module, so a search with `&` never finds them.
- Put value conditions in a part of their own after `type:` or `name:`: `type:Osc & >#64`, not `type:Osc >#64`.

### Replacing

**Replace** changes the current match and goes to the next one. **Replace All** changes all matches. Each is one undo step.

#### Names and labels

The found text is replaced by the text in Replace:

- `{n}` numbers the matches: `Osc{n}` gives Osc1, Osc2… (with Replace, the numbering goes on from match to match).
- With **.\*** on, `$1`, `$2`… insert the regular expression's groups. With `|`, each side uses its own groups.

The G2 stores module names up to 16 characters and labels up to 7, plain ASCII only, and a module name can't be empty. Names that don't fit are skipped and listed in a message.

#### Parameter values

| Replace | Sets |
|---|---|
| `440Hz` `-6dB` `Saw` | this shown value, or the nearest one the parameter has |
| `+=1` `-=3dB` `+=100Hz` | a change of the shown value (`+=100` on 1.32kHz gives 1.42kHz) |
| `#64` | this raw value |
| `#+=10` `#-=5` | raw steps, within the parameter's range |

As in Find, a number without a unit counts in Hz or ms: `1500` sets 1.5kHz, `-=200` on 1.2s gives 1.0s.

The values are set in the current variation. A value a parameter can't take (`Saw` on a frequency) is skipped and listed in a message. A change smaller than the parameter's step can round back to the same value.

With names and parameters found at once, names are renamed and parameters get the value.
