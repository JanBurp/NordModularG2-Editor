---
description: "Patch cables in the Nord Modular G2 Editor: drag or click-click connecting, re-routing, deleting, cable colours and auto-suggest."
---

# Cables

## Adding cables

Drag from one jack to another. Close to a jack, the cable snaps onto it.

<Shot name="cable-add" alt="Dragging a cable to a jack" width="400px" />

## Removing cables

| Do | Result |
|---|---|
| Hover a jack, Backspace | Disconnect that jack (the rest of the nest stays connected) |
| Right-click a jack → **Delete connected** | Delete the cables at that jack |
| Right-click a jack → **Break** | Disconnect that jack (the rest of the nest stays connected) |

<Shot name="cable-menu" alt="Jack menu" width="400px" />

## Other cable edits

| Do | Result |
|---|---|
| ⌘/Ctrl-click a jack, drag | Grab its cable(s) and re-route |
| Double-click-hold a connected jack, drag <span class="badge-new">new</span> | Same: drop on a jack to re-route, on empty space to disconnect |
| Click a connected jack | Cycle through its connections |
| Hover a jack <span class="badge-new">new</span> | Its whole connected nest is highlighted |
| Right-click a jack → **Set Cable Color** | Colour its cables |

<Shot name="cable-color" alt="Set Cable Color" width="400px" />

## Hide/Show Cables

The colour dots in the patch toolbar show or hide the cables per colour; **H** hides or shows all cables, **S** shakes them.

<Shot name="cable-toolbar" alt="Cable buttons in the patch toolbar" width="240px" />

## Options

In the [Editor options](options):

| Option | |
|---|---|
| **Cable rendering** | Curve, opacity <span class="badge-new">new</span>, thickness and style of the cables |
| Snap range <span class="badge-new">new</span> | How close to a jack a dragged cable snaps onto it |
| Connect Mode: Click <span class="badge-new">new</span> | Connect with click jack → click jack instead of dragging |
| Auto-suggest Cable (experimental) <span class="badge-new">new</span> | Suggests a next cable: Enter confirms it, Space shows the next one |

<Shot name="cable-options" alt="Cable options" width="500px" />
