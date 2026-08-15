#!/bin/sh
set -eu
root=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
if node "$root/scripts/check-workspace.mjs" "$root/tests/tooling/fixtures/malformed-workspace"; then exit 1; fi
printf '%s\n' 'workspace fixture rejected'
