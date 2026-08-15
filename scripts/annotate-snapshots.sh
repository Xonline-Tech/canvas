#!/bin/sh
set -eu
for body in toolchain-resolution-inputs/npm/*.json; do
  name=$(basename "$body" .json | sed 's|_|/|')
  case "$name" in @types/node) name=@types/node;; @types/react) name=@types/react;; @types/react-dom) name=@types/react-dom;; @biomejs/biome) name=@biomejs/biome;; @hocuspocus/server) name=@hocuspocus/server;; @playwright/test) name=@playwright/test;; esac
  header=${body%.json}.headers
  { cat "$header"; printf 'x-task1-source-url: https://registry.npmjs.org/%s\nx-task1-body-sha256: %s\n:status: 200\n' "$name" "$(sha256sum "$body" | cut -d ' ' -f1)"; } > "$header.part"
  mv "$header.part" "$header"
done
for header in toolchain-resolution-inputs/oci/*.headers; do printf ':status: 200\n' >> "$header"; done
