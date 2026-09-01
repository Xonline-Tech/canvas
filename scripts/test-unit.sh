#!/bin/sh
set -eu

timeout=120000
contracts=false
config=false
canvas_schema=false
migrations=false
commands=false
canvas_viewport=false
core_nodes=false
web_cache=false

while [ "$#" -gt 0 ]; do
  case "$1" in
    --filter)
      [ "$#" -ge 2 ] || { printf '%s\n' 'missing --filter value' >&2; exit 2; }
      case "$2" in
        @canvas/contracts) contracts=true ;;
        @canvas/config) config=true ;;
        canvas-schema) canvas_schema=true ;;
        canvas-migrations) migrations=true ;;
        canvas-commands) commands=true ;;
         canvas-viewport) canvas_viewport=true ;;
         core-nodes) core_nodes=true ;;
         web-cache) web_cache=true ;;
        *) printf 'unsupported unit package filter: %s\n' "$2" >&2; exit 2 ;;
      esac
      shift 2
      ;;
    *)
      printf 'unsupported test:unit argument: %s\n' "$1" >&2
      exit 2
      ;;
  esac
done

 if [ "$contracts" = false ] && [ "$config" = false ] && [ "$canvas_schema" = false ] && [ "$migrations" = false ] && [ "$commands" = false ] && [ "$canvas_viewport" = false ] && [ "$core_nodes" = false ] && [ "$web_cache" = false ]; then
  exec bun test --timeout "$timeout" tests/unit
fi

set --
if [ "$contracts" = true ]; then
  set -- "$@" tests/unit/contracts.test.ts tests/unit/contracts-remediation.test.ts
fi
if [ "$config" = true ]; then
  set -- "$@" tests/unit/config.test.ts tests/unit/config-remediation.test.ts tests/unit/config-env-audit.test.ts
fi
if [ "$canvas_schema" = true ]; then
  set -- "$@" tests/unit/canvas-schema.test.ts tests/unit/canvas-yjs.test.ts
fi
if [ "$migrations" = true ]; then
  set -- "$@" tests/unit/canvas-migrations.test.ts
fi
if [ "$commands" = true ]; then
  set -- "$@" tests/unit/canvas-commands.test.ts
fi
if [ "$canvas_viewport" = true ]; then
  set -- "$@" tests/unit/canvas-viewport.test.ts
fi
if [ "$core_nodes" = true ]; then
  set -- "$@" tests/unit/core-nodes.test.ts
fi
if [ "$web_cache" = true ]; then
  set -- "$@" tests/unit/web-cache-storage.test.ts tests/unit/web-cache-leadership.test.ts
fi
exec bun test --timeout "$timeout" "$@"
