#!/bin/sh
set -eu
root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
bun="$root/.toolchain/bun-linux-x64-baseline/bun-linux-x64-baseline/bun"
test -x "$bun" && test "$($bun --version)" = 1.2.21 || { printf '%s\n' 'verified Bun assertion failed'; exit 1; }
PATH="$(dirname "$bun"):$PATH"
export BUN_EXE="$bun" PATH
exec "$bun" "$@"
