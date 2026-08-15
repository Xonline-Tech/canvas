#!/bin/sh
set -eu
case "${1:-}" in --verify-only|--resolve-offline) ;; *) exit 2;; esac
root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$root"
if [ "$1" = --resolve-offline ]; then sh scripts/with-verified-bun.sh scripts/verify-toolchain.mjs; exit 0; fi
archive=".toolchain/bun-linux-x64-baseline.zip"
archive_part="$archive.part"
binary=".toolchain/bun-linux-x64-baseline/bun-linux-x64-baseline/bun"
binary_dir=".toolchain/bun-linux-x64-baseline"
binary_part="$binary_dir.part"
url="https://github.com/oven-sh/bun/releases/download/bun-v1.2.21/bun-linux-x64-baseline.zip"
sha="b7bf4b53a57c8dc3d1589222ce0a2af90210f720d2a8a79512a3e601b793590a"
mkdir -p .toolchain
rm -f "$archive_part"
if [ -f "$archive" ] && [ "$(sha256sum "$archive" | cut -d ' ' -f1)" != "$sha" ]; then rm -f "$archive"; fi
if [ ! -f "$archive" ]; then
  curl --fail --silent --show-error --location --connect-timeout 30 --max-time 300 "$url" -o "$archive_part"
  [ "$(sha256sum "$archive_part" | cut -d ' ' -f1)" = "$sha" ] || { rm -f "$archive_part"; printf '%s\n' "Bun SHA mismatch"; exit 1; }
  mv "$archive_part" "$archive"
fi
expected_binary_sha=$(node -e 'console.log(JSON.parse(require("node:fs").readFileSync("toolchain.lock.json")).bun.binarySha256)')
binary_sha=""
if [ -x "$binary" ]; then binary_sha=$(sha256sum "$binary" | cut -d ' ' -f1); fi
if [ "$binary_sha" != "$expected_binary_sha" ]; then
  rm -rf "$binary_dir" "$binary_part"
  unzip -q "$archive" -d "$binary_part"
  binary_part_path="$binary_part/bun-linux-x64-baseline/bun"
  [ -x "$binary_part_path" ] && [ "$(sha256sum "$binary_part_path" | cut -d ' ' -f1)" = "$expected_binary_sha" ] || { rm -rf "$binary_part"; printf '%s\n' 'Bun binary SHA mismatch'; exit 1; }
  mv "$binary_part" "$binary_dir"
  binary_sha=$(sha256sum "$binary" | cut -d ' ' -f1)
fi
test "$binary_sha" = "$expected_binary_sha" || { printf '%s\n' 'Bun binary SHA mismatch'; exit 1; }
"$binary" --version | grep -qx '1.2.21'
printf '%s\n' 'Bun baseline verified'
