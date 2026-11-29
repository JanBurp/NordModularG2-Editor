#!/bin/sh
# Live preview of the website: opens http://localhost:5173/NordModularG2-Editor/ and reloads on every save.
cd "$(dirname "$0")" || exit 1
[ -d node_modules ] || npm install
exec npm run dev
