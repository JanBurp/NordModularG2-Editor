# Changelog

All notable changes to G2 Editor are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
Versions follow [Semantic Versioning](https://semver.org/).

<!-- When releasing: run `git cliff --unreleased --prepend CHANGELOG.md` to auto-generate from commits -->

## [Unreleased]

## [0.9.3] - 2026-12-29

### New
- Keyboard keys can be used when VirtualKeyboard is visible
- New compact view for Parameter Overview Panel on smaller panels
- Added 'Show Values' on Parameter Overview Panel: shows values, and they can be changed as well

### Fixed
- Some modules reacting wrong on LED changes (ADConv, BinCounter, Compressor)
- On startup, assigned voices where not visible
- Improved vertical centering module labels
- OscShpB dropdown width was a bit off
- LfoC dropdown waveforms where vertically centered wrong
- Module layout tweaks
- Collapsing all module categories leaves modules lists empty
- Module-replace naming
- Rubber-band over jacks
- Keep LED and meter values when a slot's patch is reloaded or edited

### Changed
- UX for VirtualKeyboard

### Internal
- Prepare VirtualKeyboard for Virtual G2 (curious who will read this ;-)

## [0.9.2] - 2026-12-12

### New
- User can pick canvas background color or image
- User can pick different styles for controls (Knobs, Sliders, etc)
- Double-click-hold a connected jack to re-route its cable

### Fixed
- Copy/Paste in text input fields did not work (used by patch)
- Saving performance now suggest name instead of bank number
- Better responsive Toolbars
- Nicer aligned mon and lines on several modules
- Mouse wheel moves a knob exactly one step per notch
- Knob-ring meters on the G2 could freeze after quitting the editor
- Operator breakpoint curve buttons

## [0.9.1] - 2026-12-06

### Changed
- Sequencer Adjuster Improved

## [0.9.0] - 2026-12-05

### New
- Drag 'n Drop between Voice/FX area
- VU Meter Graph
- MIDI controlling the editor: focused parameter, morph knobs, Parameter Pages, variations, slots, clock, and more. With Learn, pickup/relative modes and value feedback.
- MIDI CC's over USB: Editor sends MIDI CCs (from midi controller) as param changes over USB.
- MIDI note over USB: Editor sends MIDI note (from midi controller, mono, fixed velocity) over USB.
- Polling for played notes on G2 shows all played and/or stored notes.
- Mini Mutator in Patch Toolbar (with keycommands)
- Find & Replace improvements: More search types, filter on param values as shown (Hz, dB, Saw…) and edit them, numbering {n}, combine searches & (same module), | (either), ! (not), use type: and name:
- Editable Toolbars and some new components (PatchAdjuster, Meter versions)
- Sequencer Adjuster: Euclidean events (Length, Pulses, Density), Rotate, and values/notes (Wave, Spread, Quantize) for the selected Seq modules; linked sequencers count as one sequence
- Windows: the editor installs the G2's USB driver (WinUSB) itself, in one click; replaces the UsbDk helper from 0.8.1
- New website: follows light/dark theme, with search
- Help → Online Help…: compact, visual help for everything the original editor doesn't have
- Added option to show an (estimated) time cursor in LFO, Env and Operator graphs

### Changed
- Find & Replace: found modules are now a normal selection
- Find & Replace: bar visibility, scope buttons, Match case and Regular expression are remembered
- Set Value: a number without a unit counts in Hz or ms (1500 = 1.5kHz, 200 = 200ms), as in Find & Replace
- ModulePicker has a full module preview
- Better visible hover/selected param
- Hidden modules now in Filter category (saves space in toolbar)
- A lot of (sometimes very) small UX improvements: Tighter, Better responsive, Less clutter, Faster workflow
- USB: Morph commands now in batches, follows original editor, with ack
- Smaller builds
- Bank Organizer shown/hidden in sync across multiple devices

### Fixed
- Sequencer Loop/Once button showed the wrong picture (loop when set to Once and vice versa)
- About window stayed open behind the "USB Driver Problem" dialog and after the driver install
- After a reconnect the editor only sends its patches to a G2 with the same name as the one it lost
- Parameter values were off for several modules (Reverb Time, Delay times, Osc Coarse, Resonator Freq, Level Scaler BP, Compressor Threshold, EnvFollow, NoiseGate)
- Fix DX router graph preview
- cli fix: `select-perf` without the daemon made the G2 hang until power-off
- cli fix: the daemon's `select-patch` swallowed the G2's reply instead of passing it on as a `patch_version` event
- fix: BankOrganizer delete did not work when 'undo' folder was not created
- fix: a module drag released over a jack did not move the module; an edit during saving patch notes could break the upload

## [0.8.3] - 2026-11-19

### New
- Bar below MorphGroups shows how many morphs are assigned, click on it to show the Morph SidePanel
- Morph SidePanel: shows all morph assigments, and edit them in place
- Copy Morph Groups (or All) to other Variations
- Block non morphable assignments
- Ctrl/Cmd-click on a knob, slider or NoteSeq step assigns a Morph from the current value to the clicked position, instead of always the full range

### Changed
- Buttons that have Morph assigned now are colored fully instead of only a small line.

### Fixed
- fix #21: NoteSeq should show note names when hovering over step value
- cli fix: accept bank location 128 in select-patch / select-perf
- fix: SidePanels opened slow, now instant
- fix #30: Disk browser could not go up a folder on Windows (and showed the full path)
- fix: Saving name from New/Init patch had wrong name (Bug described in [bonedo.de](https://www.bonedo.de/artikel/nord-modular-g2-open-source-projekt-bringt-den-editor-zurueck/) article)
- fix: with hover focus, Cmd/Ctrl+Enter (assign Morph), Cmd/Ctrl+Up/Down (Morph range) and L (MIDI Learn) used the last selected param instead of the hovered one

## [0.8.2] - 2026-11-12

### New
- Statusbar can be hidden (option in View menu)
- Wide SidePanel has adjustable width
- Copy param(s) to all/other Variations (in ContextMenu's and Edit menu)
- Responsiveness, now even works on 7” Pi screens
- SplitBar a bit bigger and now with small buttons to change area
- Show names of assigned params in MidiCC/ParamPages ContextMenu

### Fixed
- Help → Open Log Folder: the editor now writes a log file (main.log) you can send along with a bug report
- Windows: installer asks for the install folder (default Program Files) instead of installing silently in AppData
- Windows: the "USB Driver Problem" dialog can be closed
- fix: order of categories in ModulePicker, swapped rows/columns ordering
- Windows: with multiple devices in separate windows, closing one would show an error popup
- Update node versions on build scripts
- Help of module (F1 or via context-menu) did not open immediately, needs sometimes three attempts

### Changed
- Added split view to View menu
- Module help now uses the original help pages (including "Common … parameters")
- Changed Settings to the wider SidePanel

## [0.8.1] - 2026-11-06

### New
- Linux builds (x64 and Raspberry Pi arm64) as AppImage and .deb
- "Install USB helper" button on Linux: sets up USB permission for the G2 in one click
- Windows: no more Zadig/WinUSB. The installer sets up UsbDk once; Clavia's driver stays, so the original editor keeps working and multiple G2s need no extra steps
- Old patch and performance files are converted to new version
- Graph: You can add a graph for each VU meter in patch to analyse signal in time. Meters are stored with patch notes.

### Changed
- Improved and more auto-suggesting cables
- Minor UX changes to Bank Organizer
- Added close icon to Find & Replace bar
- Better responsiveness
- A USB driver/permission problem now shows the driver dialog immediately
- Order of module categories, and grouping of modules
- Patch and performance files are written in exactly the original editor's layout (section and module order)
- A variation missing from a file gets the original editor's default patch settings

### Fixed
- Some typos in docs
- Some e2e test where not headless
- A patch loaded on the G2's front panel now shows up in the editor as a new patch (no file name, no undo history)
- Patches with an unknown module, and performances with 16-character slot names, now load
- Changing a synth setting no longer resets others (sort modes, vibrato rate)
- Performance categories are shown in the Patch Browser
- Performance files keep their category, keyboard clock trigger and slot MIDI channels
- Damaged USB messages are detected and ignored; a file with a bad checksum gives a warning
- More robust USB communication (short writes, USB errors, message queue)
- Patch notes are capped at 1024 characters, as on the G2
- Patches saved from the G2 include its current-note data, as the original editor's do
- Fix for copy/paste key commands in Windows & Linux
- Edited patch notes did not save implicitly (saving patch)

### Others
- CLI warns when it uploads an old-format file unconverted
- Test patches in file formats 13–18, with the original editor's saves of all old-format test files

## [0.8.0] - 2026-11-01

### New
- Patch Adjuster
- Patch Mutator
- Parameter Pages Overview
- Bank Organizer
- Library of building blocks
- Find & Replace (module names, param labels)
- G2's memory meter
- Show assigned VU meters in ParamPages as real VU-meters.
- Click on CPU meter, shows detailed CPU/Mem usage
- Warnings of mem-protect/full
- Param popup shows when param has focus
- Module popup shows long name and module's long description

### Changed
- Tests better organized
- New tests added
- CPU a bit bigger in ExtendedToolbar, and if no ExtendedToolbar, a small CPU in PatchToolbar
- All param popups (F5..F*, and when focus) have same color and work as original editor.
- Param popups use user friendly values
- Finetune right-click on jack, remove opt+click
- Improved module move/copy change mode
- Improved cable(s) moving change mode
- Whole module body is used for selecting module, instead of only the header
- Improved selection logic when hover select is on
- ContextMenu->SetValue now for all Params
- Refactured multi-device UX
- Drag'n drop modules between G2 windows
- Added auto-connect for new device
- Keep settings (zoom, pane) synced betwee multiple G2's
- Menu Window renamed to Device
- Improve 'unused modules', modules without cabling, but with midiCC or assigned parameter are now seen as in use

### Fixed
- Wrong calculation of CPU
- Scrolling-over non empty banks in PatchBrowser
- Copy modules did not copy params & morph assigments
- Undo module Mode did not work
- Paste Params did not work (only on modules with same order instead of id)
- Module ContextMenu sometimes had double dividers
- Possible to rename modules with empty names
- Seq modules: Loop/Once button 1px wider, Once graphic improved
- Env modules: curve shape button wider (20px), graphics 1px lower
- Resonator: KBT text was hidden under its button

### Others
- Added logging to investigate copy/paste between devices (for some Windows users it did not work)

## [0.7.2] - 2026-10-22

### New
- Added option for cable style
- Added option for module params to have focus on hover, so arrow keys can adjust value
- Added option for dimming unused modules
- Added option for jumping back mouse after change param
- For selected param added '=' to open SetValue, and 'ENTER' to set to default value
- Assigned MorphGroups Knobs are blue now

### Changed
- Splash screen stays when update available
- Improved SetValue dialog, uses param values, searching etc.
- Searching modules improved (search on short module name first)
- Improved param gestures (default, circular mode)
- Improved keyboard UX
- Less clutter/hints when dragging or other edit in progress.
- Improved and more hints
- Shake cables is now `S` or `Shift+Space` (was Ctrl+Space, which collided with OS input-source switching); `H` also shows/hides all cables
- Updated documentation and removed userguide (help is already in the app itself); added docs for multiple devices on Windows

### Fixed
- #17 Modules did not uprate in G2 during patching, so patches could sound degraded.
- A handful of cli/daemon bugs (get-perf-settings slot flags, get-perf-file failing, set-perf-mode)
- Empty patch/performance names are now allowed
- Better rendering of modules
- Some Module Graphs improved
- Reset Triangle on Knobs, improved
- Some Knobs did not use full range (e.g. EQ gain could not go below 0 dB)
- SetValue on Scratch modules used wrong params
- Windows: Key commands when switching to window of other G2
- Windows: Copy/Paste when switching to window of other G2
- Windows: Keyboard Shortcuts page showed Mac key symbols (⌘ ⌥ ⇧) instead of Ctrl/Alt/Shift
- Opening a performance file offline lost its performance settings (focus, BPM, range, clock)
- After connecting, the editor now focuses the G2's focused slot instead of the first keyed slot
- Improved reconnect when the G2 re-enumerates / reboots
- CLI commands left the G2 streaming after exit

## [0.7.1] - 2026-10-12

### New
- Setting "Prevent wheel scroll": a mouse wheel no longer scrolls the patch canvas (knobs/sliders still respond; trackpad scrolling unaffected)

### Changed
- Improved click behaviour on switches
- Improved status-bar hints

### Fixed
- Fixed In/Out mini-module icons (arrows)
- Some mini-modules not visible in Module Picker
- Cable coloring with undo/redo
- Typo in About dialog
- Dead changelog link in documentation

## [0.7.0] - 2026-10-10

### New
- Assigning Morph Groups
- Assigning Parameter Pages
- Patch text notes
- Bank (patch & performance) upload/download, with Patch Browser integration
- Replace Module (swap a module in place)
- Selected module follows/sync selected module on synth
- Mini-modules picker
- Cable hovering emphasizes the whole connected nest
- Mouse-wheel interaction
- Zoom for patch area only
- New / Init 1 / Init 2 patch buttons
- Recent files in File menu
- Window size/position persisted across sessions
- Toasts, error popups, and contextual hints (UX review pass)
- Compact mode for the Extended Toolbar
- Click-click cabling mode, auto-connect/auto-suggest cabling, configurable cable snap range
- Delete a cable via keyboard while it's highlighted
- SeqNote piano-roll editor
- Sequencer Random/Clear
- Drum Synth presets
- Vocoder graph & preset selector
- RndPattern dropdown graphics
- Vertical spinner on selected knobs
- Open .pch2 / .prf2 files with the editor (file association)
- Double-click on canvas opens QuickAdd module popup
- VU meters can be assigned to Parameter Pages
- Reconnect dialog; editor re-uploads its slots after a reconnect

### Changed
- Toolbar layout reorganized
- Styling/UX polish across canvas, Morph Groups, Parameter Pages
- Undo/redo history improvements
- Improved MIDI Learn
- CMD-L / CMD-M shortcuts swapped
- Module graph visualizations fixed and now all modules have graphs
- Auto-connect / auto-suggest cabling
- Module default parameter values now match the hardware (e.g. Env KB and Mixer switches default on)

### Fixed
- Saving settings did not work allways (Windows)
- Patch category not saving correctly
- Editing actions not registering in undo history (offline mode)
- Light theme issues
- File saving (pch2 & prf2)
- Patch parser/serializer bugs (roundtrip issues)
- Voice mode not picked up / patch reloaded
- Label/name handling
- Several causes of the G2 hanging / not responding (USB timeouts, module index limit, deleting morphed modules, cable color changes, performance settings)
- Bank transfers producing wrong files or "Error" slots
- Performance shown as Patch mode (synth settings misread)
- Setting performance name gave an error
- Performance Settings menu item wrongly dimmed
- Edits overwritten by stale synth data after reconnect
- Cable colors for uprated signals, and some modules with mixed-up connectors/parameters

### Breaking
- Files saved before this version of this editor could be badly formatted

---

## [0.6.1] - 2026-07-04

### Fixed
- Windows CI build

---

## [0.6.0] - 2026-07-04

### Added
- Undo/Redo
- Copy Variation
- Midi CC assignments
- Popups for MidiCC and values
- New Patch / New Performance implemented (#14)
- Patch browser: Load/Store/Delete/Sort actions implemented and UX improvements
- Module category search improvements
- Context menu and QuickAdd popup (M) for adding modules to patch
- Graphics & Params for several modules improved/finished
- Knob reset (double-click to reset to default)
- Themes: System, Light, Dark
- Cable editing improvements
- Cable rendering options
- Knob dial options
- Area position stored in patch (voice/fx/split)
- SidePanel open/closed state persisted as user preference
- Settings pane auto-opens last section
- Key commands help

### Changed
- Parameter sending smoother (#8)
- Documentation restructured
- Patch browser UX fully revised
- Faster performance loading (`select-perf`)
- SidePanel default state as setting
- Jack and cable coloring improved
- Key commands revised and documentation updated

### Fixed
- Swapped Gate LEDs
- Sequencer and VU LED rendering issues (#10)
- Sequencer Random/Clear buttons not working (#9)
- Performance name bug when switching from patch mode
- Switching slots, also changes key (#11)
- Cable editing bug (split area)
- Windows scrollbar consuming layout space
- Error popup when closing editor (#12)
- Patch load from synth (#15)
- Input focus bug
- Enter key in SetValue dialog
- VU meters mixed up in renderer
- Module rename not area-aware
- Corrupted paramname length in parser
- Label rename bug (CLI and editor)
- Performance file upload flow robustness
- Missing VU meter's on Modules
- Compressor module outputs swapped (R-L)
- Input pad parameter mapping

---

## [0.5.6] - 2026-06-14

### Added
- System requirements section in documentation
- USB driver documentation for Windows
- Download links for latest builds in documentation (no need to look at Releases)
- All remaining CLI commands wired up in doc
- Loading status indicator during connection
- Editor version and platform logged on startup

### Fixed
- libusb detection on older macOS versions (make build)
- Cleaner usb-could-not-claim error messages on macOS and Windows
- More robust error logging when USB device cannot be claimed


---

## [0.5.5] - 2026-06-12


### Added
- Extensive logging and help output for CLI tool
- CLI and daemon binaries available as downloads
- Content-Security-Policy header for Electron renderer

### Fixed
- Settings panel now only shows options relevant to the current context (#3)
- Color picker was not area-aware; UX improved (#1)
- Save As dialog did not open for new (unsaved) patches (#2)

---

## [0.5.4] - 2026-06-11

### Fixed
- Help link on documentation page
- Install instructions and build artifact naming

---

## [0.5.0] - 2026-06-11

### Added
- About dialog
- New application icons
- Module help integrated into build
- E2E test suite (headless + offline modes)
- Test patches for development

### Changed
- Modules panel as default side panel
- Local build script made more robust and clean

### Fixed
- Connection timeout handling
- Resources parsing

---

## Notes on versioning

To prepare a release with git-cliff:

```bash
# Install once (macOS)
brew install git-cliff

# Generate CHANGELOG entries from unreleased conventional commits
git cliff --unreleased --prepend CHANGELOG.md

# Bump version and tag
cd g2-editor && npm version patch   # or minor / major
git add CHANGELOG.md g2-editor/package.json
git commit -m "chore: release v$(node -p "require('./g2-editor/package.json').version")"
git tag "v$(node -p "require('./g2-editor/package.json').version")"
git push && git push --tags
```

Commit messages in `type: description` format (e.g. `feat:`, `fix:`, `chore:`) give git-cliff richer output.
