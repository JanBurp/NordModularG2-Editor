---
title: Download & Install
description: Download the free Nord Modular G2 Editor for macOS (Apple Silicon and Intel), Windows, Linux and Raspberry Pi, and install it step by step.
---

# Getting Started

## Latest version

**v0.9.1** — released 2026-12-06 ([changelog](https://github.com/JanBurp/NordModularG2-Editor/blob/main/CHANGELOG.md))

## Download

| Platform | Minimum OS | Editor | CLI (optional) |
|---|---|---|---|
| macOS Apple Silicon (M1/M2/M3/M4) | macOS 11 (Big Sur) | [G2-Editor-arm64.dmg](https://github.com/JanBurp/NordModularG2-Editor/releases/latest/download/G2-Editor-arm64.dmg) | [g2-cli-macos-arm64](https://github.com/JanBurp/NordModularG2-Editor/releases/latest/download/g2-cli-macos-arm64) |
| macOS Intel | macOS 11 (Big Sur) | [G2-Editor-x64.dmg](https://github.com/JanBurp/NordModularG2-Editor/releases/latest/download/G2-Editor-x64.dmg) | [g2-cli-macos-x64](https://github.com/JanBurp/NordModularG2-Editor/releases/latest/download/g2-cli-macos-x64) |
| Windows | Windows 10 (64-bit) | [G2-Editor-Setup.exe](https://github.com/JanBurp/NordModularG2-Editor/releases/latest/download/G2-Editor-Setup.exe) | [g2-cli-windows-x64.exe](https://github.com/JanBurp/NordModularG2-Editor/releases/latest/download/g2-cli-windows-x64.exe) |
| Linux x64 | 64-bit, glibc 2.35+ (e.g. Ubuntu 22.04, Debian 12) | [.deb](https://github.com/JanBurp/NordModularG2-Editor/releases/latest/download/G2-Editor-linux-amd64.deb) · [AppImage](https://github.com/JanBurp/NordModularG2-Editor/releases/latest/download/G2-Editor-linux-x86_64.AppImage) | [g2-cli-linux-x64](https://github.com/JanBurp/NordModularG2-Editor/releases/latest/download/g2-cli-linux-x64) |
| Raspberry Pi (arm64) | Pi 4/5, Raspberry Pi OS 64-bit (Bookworm) | [.deb](https://github.com/JanBurp/NordModularG2-Editor/releases/latest/download/G2-Editor-linux-arm64.deb) · [AppImage](https://github.com/JanBurp/NordModularG2-Editor/releases/latest/download/G2-Editor-linux-arm64.AppImage) | [g2-cli-linux-arm64](https://github.com/JanBurp/NordModularG2-Editor/releases/latest/download/g2-cli-linux-arm64) |

> The CLI is optional — most users only need the editor app. See [Technical Reference](../technical/cli-commands) for CLI details.

> The editor is free. If it's useful to you, a [donation](https://www.paypal.com/donate/?hosted_button_id=UZE943PYKY5S6) helps keep it going.

### Code signing policy

Free code signing will be provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org) (application in progress). Until then the Windows installer is not code-signed, which is why Windows may warn about it (see [Install: Windows](#install-windows)).

All release files are built by GitHub Actions directly from the [public source code](https://github.com/JanBurp/NordModularG2-Editor), and each file's SHA-256 is shown on the [release page](https://github.com/JanBurp/NordModularG2-Editor/releases/latest).

Team roles:
- Committers and reviewers: [Jan den Besten](https://github.com/JanBurp) (sole maintainer; outside contributions are reviewed before merging)
- Approvers: [Jan den Besten](https://github.com/JanBurp)

### Privacy

The editor collects no data: no accounts, no analytics, no telemetry. It talks only to your G2 over USB and to MIDI devices you enable. The one exception is that opening the **About** dialog asks GitHub which version is the latest, to tell you whether an update is available.

## Install: macOS

1. Open the `.dmg` and drag **G2 Editor** to your Applications folder.
2. On first launch macOS may block the app because it is not notarized:
   - **"unidentified developer"**: Right-click the app icon → **Open** → confirm.
   - **"damaged and can't be opened"**: open Terminal and run:
     ```
     xattr -cr /Applications/G2\ Editor.app
     ```
     Then launch the app normally.

## Install: Windows

1. Run the `.exe` installer and follow the steps.
2. The installer is not code-signed yet, so Windows may warn about it:
   - **Edge: "isn't commonly downloaded"**: click **…** → **Keep** → **Keep anyway**.
   - **"Windows protected your PC"**: click **More info** → **Run anyway**.
   - **Microsoft Defender reports a threat** (for example `Wacatac.B!ml`): the `!ml` means a machine-learning guess about new, unsigned files, not a known virus. If you like, check the file first (step 3).
3. To verify your download, compare its SHA-256 with the `sha256:` digest shown next to the file on the [release page](https://github.com/JanBurp/NordModularG2-Editor/releases/latest). In PowerShell:
   ```
   Get-FileHash .\G2-Editor-Setup.exe
   ```

Windows requires a USB driver for the G2. If the app reports a USB driver problem, see [Windows USB Driver](windows-driver).

## Install: Linux & Raspberry Pi

Install the `.deb` (Ubuntu, Debian, Mint, Raspberry Pi OS) or run the AppImage (any distribution). No driver is needed, only USB permission, which the `.deb` or the editor sets up for you. See [Linux & Raspberry Pi](linux).
