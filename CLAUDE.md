# CLAUDE.md

## Project Context
Editor for the Nord Modular G2 synthesizer. USB layer in C, Electron (Vue 3 + TypeScript) frontend. Changes often flow across all layers.

## Workflow Discipline
- Bug fixes: stay focused on the file/command mentioned. Don't explore unrelated files.
- Code review: clarify scope (commit, branch range, or working tree) before starting.
- After multi-file TypeScript edits: run `npm run typecheck` before reporting success.

## Coding Guidelines

### 1. Think Before Coding
- Never guess.
- State assumptions explicitly. If uncertain or multiple interpretations exist, ask.
- If something is unclear, name it and ask — even for typos.

### 2. Simplicity First
- Minimum code that solves the problem. Nothing speculative.
- If similar code exist allready, propose a refacturing, goal is minimal code redundancy.
- No features, flexibility, or error handling beyond what was asked. Except when refacturing will result in less code.
- If you write 200 lines and it could be 50, rewrite it.

### 3. Surgical Changes
- Touch only what the task requires. Match existing style.
- Mention (don't fix) unrelated improvements, dead code, or simplification opportunities you notice.
- Remove imports/variables YOUR changes made unused; leave pre-existing dead code alone.

### 4. Goal-Driven Execution
- For multi-step tasks, state a brief plan with verify steps before starting.
- Loop until criteria are met. Avoid weak criteria like "make it work".

## Repository Structure
- `cli/` — C CLI tool for USB communication with the Nord G2 hardware
- `g2-editor/` — Electron desktop app (Vue 3 + TypeScript)
- `test-patches/` — Sample `.pch2` patch files for testing
- `doc/` — Module help files (used by in-app help system)
- `docs/` — GitHub Pages website (VitePress): `./docs/preview.sh` for a live preview; help screenshots via `cd g2-editor && npm run docs:shots`

## Commands

### CLI (C tool)
```bash
cd cli && make          # build
cd cli && make test      # unit + cli + e2e; without a G2 the hardware suites print NOT RUN and are skipped
cd cli && make test-unit # unit tests, no G2
cd cli && make test-cli  # one-shot CLI tests (no daemon), needs a G2
cd cli && make test-e2e  # daemon tests, needs a G2
cd cli && make test-e2e-slow  # bank-transfer daemon tests (get-bank/send-bank, minutes); not part of `make test`
# standalone hardware suites exit 1 "NOT RUN" without a G2 unless G2_ALLOW_NO_DEVICE=1
./cli/build/bin/g2-cli --help
cd cli && ./g2tmux.sh   # tmux split: daemon output + command shell (recommended)
```

### Electron GUI
```bash
cd g2-editor && npm install
cd ../cli && make && cd ../g2-editor   # rebuild CLI first
npm run postinstall         # copies CLI binary into Electron app
npm run dev                 # development server
npm run build               # production build + package
npm test                    # unit + e2e + g2; g2 is skipped when no G2 is found
npm run test:unit           # Vitest unit tests
npm run typecheck           # vue-tsc type check
npm run lint                # ESLint
npm run test:e2e            # Playwright E2E tests, headless, no G2 (builds first)
npm run test:g2             # hardware suite (test-g2/): needs a switched-on G2 (never switches the Shelly plug)
npm run test:g2:slow        # slow hardware tests (test-g2/*.g2-slow.test.ts, bank transfers, minutes)
npm run test:duration -- --hours 1  # hours-long hardware duration test; --help lists options
```
`@/` resolves to `g2-editor/src/`.

## State & Business Logic
Pinia stores (`src/store/`) are the single source of truth.

| Store | File | Purpose |
|-------|------|---------|
| slots | `slots.ts` | Patch data for 4 slots (A–D): loading, parsing, mutations |
| device | `device.ts` | Connection state, device info, slot info, BPM |
| ui | `ui.ts` | Active slot/area, right pane tab, selected module/cable |
| browser | `browser.ts` | Patch browser state, synth patches, performances, disk nav |
| history | `history.ts` | Per-slot undo/redo stacks |
| led | `led.ts` | Live LED/VU-meter/sequencer-step state from hardware |
| settings | `settings.ts` | Persisted UI preferences |

`slotHelpers.ts` — shared slot/area/jack/cable resolution helpers (not a store).

### Key Composables (`src/composables/`)
- `useG2.ts` — device connection/startup/status polling
- `usePatchFile.ts` — file load/save via IPC bridge
- `useJackPatching.ts` — cable add/delete logic
- `useCableVisibility.ts` — cable filtering/visibility
- `useModuleParams.ts` — knob/slider/mode parameter get/set

Many smaller composables exist for drag interactions, dialogs, and event handling — this list covers only the entry points most relevant to cross-cutting features.

### Parser & Mutations (`src/parser/`)
- `nmg2PatchParser.ts` — parses `.pch2` binary format into JS objects
- `nmg2PatchSerializer.ts` — serializes patches back to binary
- `patchMutations.ts` — immutable mutations (add/delete/move modules & cables, set color/label)
- `cableGraph.ts` — BFS over cables to find transitively-connected jacks
- `constants.ts` — binary section-type constants

### Renderer Data (`src/renderer/`)
- `nmg2mods.ts` — module definition database (~170 modules, ~220KB)
- `parammap.ts` — parameter metadata mappings
- `cableRenderer.ts`, `patchcord.ts`, `jackGeometry.ts`, `svgUtils.ts`, `bitmapPaths.ts` — SVG rendering (cable math, jack geometry, DOM helpers, bitmap symbol paths)

### Components (`src/components/`)
- `canvas/` — `PatchCanvas.vue`, `Module.vue`, knob/slider/switch/jack/visual elements
- `panels/` — `SidePanel.vue`, `ModulesPane.vue`, `PatchBrowser.vue`, `MidiCCPane.vue`, `SettingsPane.vue`
- `browser/` — `ListItem.vue`, `StateMessage.vue` (list rows / empty-state helpers for `PatchBrowser.vue`)
- `toolbar/` — `ToolBar.vue`, `StatusBar.vue`, `Button.vue`, `BtnGroup.vue`
- `common/` — `ColorPicker.vue`, `Dialog.vue` (title, slot, OK/Cancel, ESC/Enter)

### Styling
Tailwind CSS v4 (`@tailwindcss/vite`). Global styles in `src/style.css`. No separate config file. Use inline classes for unique styles; add shared styles to `src/style.css`.

### Testing
Vitest (`npm run test:unit`) — unit tests in `src/{parser,store,renderer,composables,midi,utils}/__tests__/` and `e2e-duration/**/*.test.ts`.
Playwright (`npm run test:e2e`) — end-to-end specs in `g2-editor/e2e/`.
Hardware (`npm run test:g2`) — Vitest suite in `g2-editor/test-g2/` that drives the CLI and the real editor against a connected G2.
