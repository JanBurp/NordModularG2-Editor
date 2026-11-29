---
title: Development Setup
---

# Development Setup

## Tech Stack

- **CLI** (`cli/`) — C tool handling all USB communication with the G2 hardware. Outputs JSON to stdout; accepts JSON commands on stdin.
- **Electron app** (`g2-editor/`) — Vue 3 + TypeScript desktop app. Communicates with the G2 through the CLI daemon.

## Prerequisites

- **macOS**: `brew install libusb`
- **Windows**: MSYS2 with the UCRT64 environment: `pacman -S make mingw-w64-ucrt-x86_64-gcc mingw-w64-ucrt-x86_64-libusb`, then build in a UCRT64 shell with `make LIBUSB_CFLAGS="-I/ucrt64/include/libusb-1.0" LIBUSB_LIBS="-L/ucrt64/lib -Wl,-Bstatic -lusb-1.0 -lpthread -Wl,-Bdynamic -lsetupapi"`, as `.github/workflows/build.yml` does natively on `windows-latest`

## Building the CLI

```bash
cd cli
make                    # build
make test               # unit + cli + e2e (hardware suites are skipped without a G2)
make test-unit          # unit tests (no G2 needed)
make test-cli           # one-shot CLI tests (needs connected G2)
make test-e2e           # daemon tests (needs connected G2)
make test-e2e-slow      # bank-transfer daemon tests, takes minutes (needs connected G2)
```

## Building the Electron App

```bash
cd g2-editor
npm install
cd ../cli && make && cd ../g2-editor   # rebuild CLI first
npm run postinstall                     # copies CLI binary into app resources
npm run dev                             # development server
npm run build                           # production build + package
npm test                                # unit + e2e + g2 (g2 is skipped without a G2)
npm run test:unit                       # Vitest unit tests
npm run typecheck                       # vue-tsc type check
npm run lint                            # ESLint
npm run test:e2e                        # Playwright E2E tests, headless (builds first)
npm run test:g2                         # hardware suite (test-g2/): needs a connected G2, drives the CLI and the real editor
npm run test:duration -- --hours 1      # hours-long hardware duration test; --help lists all options
```

## Development Environment

### My Setup

![Development setup](/screenshots/development-setup.jpg)

Developed on M1 Apple Silicon, macOS 15.7.3, with an expanded Nord Modular G2.

### Daemon Development (tmux)

For interactive daemon testing, use the tmux launcher (requires [tmux](https://github.com/tmux/tmux/wiki/Installing)):

```bash
cd cli
./g2tmux.sh
```

This opens a split-pane tmux session:
- **Left pane**: daemon output (watch events, responses)
- **Right pane**: command shell with autocomplete

See [CLI Commands](cli-commands) for available commands.

## Website

The site is built with [VitePress](https://vitepress.dev) from the Markdown in `docs/`.

```bash
./docs/preview.sh                       # live preview at http://localhost:5173/NordModularG2-Editor/
cd g2-editor && npm run docs:shots      # regenerate the help screenshots (light + dark)
cd g2-editor && npm run docs:shots:g2   # the shots that need a connected G2 (only reads from it)
cd docs && npm run build && npm run preview   # check the production build
```

- Saving a page reloads the preview at once.
- Pages, sidebar and nav: `docs/.vitepress/config.ts`. Colours: `docs/.vitepress/theme/custom.css`, kept in sync with `g2-editor/src/style.css`.
- Screenshots: `<Shot name="morphs" />` shows `docs/public/help/shots/morphs-light.png` or `-dark.png`, following the theme. They are made by `g2-editor/help-shots/` (`basics.shots.ts`, `help.shots.ts`, and `connected.shots.ts` for the G2-only ones). The home image puts `private/NordG2-transparent.png` (not in the repository) over the editor; without it that composite is skipped.
- A push to `main` that changes `docs/` publishes the site (`.github/workflows/pages.yml`).
