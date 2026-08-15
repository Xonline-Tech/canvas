#!/bin/sh
set -eu
for name in web api collab worker; do printf '{"extends":"../../tsconfig.base.json","compilerOptions":{"composite":true},"include":["src"]}\n' > "apps/$name/tsconfig.json"; done
for name in contracts config db auth authorization audit media jobs canvas-model canvas-renderer canvas-sdk template-dsl testkit; do printf '{"extends":"../../tsconfig.base.json","compilerOptions":{"composite":true},"include":["src"]}\n' > "packages/$name/tsconfig.json"; done
