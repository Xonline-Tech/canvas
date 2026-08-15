#!/bin/sh
set -eu

if unshare -Urn sh scripts/bootstrap-toolchain.sh --resolve-offline; then
  exit 0
fi

if command -v strace >/dev/null 2>&1; then
  trace=.task1-tmp/resolve-offline-network.trace
  mkdir -p .task1-tmp
  strace -f -e trace=network -o "$trace" sh scripts/bootstrap-toolchain.sh --resolve-offline
  test ! -s "$trace"
  rm -f "$trace"
  exit 0
fi

printf '%s\n' 'offline network namespace unavailable and no deterministic syscall fallback exists' >&2
exit 1
