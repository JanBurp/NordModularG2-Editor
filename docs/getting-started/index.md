---
title: Download & Install
description: Download the free Nord Modular G2 Editor for macOS (Apple Silicon and Intel), Windows, Linux and Raspberry Pi, and install it step by step.
---

# Getting Started

## Latest version

**v0.9.0** — released 2026-12-05 ([changelog](https://github.com/JanBurp/NordModularG2-Editor/blob/main/CHANGELOG.md))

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

Run the `.exe` installer and follow the steps.

Windows requires a USB driver for the G2. If the app reports a USB driver problem, see [Windows USB Driver](windows-driver).

## Install: Linux & Raspberry Pi

Install the `.deb` (Ubuntu, Debian, Mint, Raspberry Pi OS) or run the AppImage (any distribution). No driver is needed, only USB permission, which the `.deb` or the editor sets up for you. See [Linux & Raspberry Pi](linux).
