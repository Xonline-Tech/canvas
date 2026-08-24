#!/bin/sh
set -eu

TESTCONTAINERS_RYUK_DISABLED='true'
TASK3_DOCKER_LIFECYCLE='explicit-label-reaper-v1'
RYUK_CONTAINER_IMAGE='testcontainers/ryuk:0.12.0@sha256:dd3f023a6ed7015b3f95a49ccd65a2daf0c56e681422c12952b19a810dfa6298'
export RYUK_CONTAINER_IMAGE TASK3_DOCKER_LIFECYCLE TESTCONTAINERS_RYUK_DISABLED

database=false
compose_smoke=false
auth_local=false
projects=false
storage_upload=false
prompts=false
audit_writer=false
migrations_only=false

while [ "$#" -gt 0 ]; do
  case "$1" in
    --filter)
      [ "$#" -ge 2 ] || { printf '%s\n' 'missing --filter value' >&2; exit 2; }
      case "$2" in
        @canvas/db) database=true ;;
        auth-local) auth_local=true ;;
        projects) projects=true ;;
        storage-upload) storage_upload=true ;;
        prompts) prompts=true ;;
        audit-writer) audit_writer=true ;;
        compose-smoke) compose_smoke=true ;;
        *) printf 'unsupported integration package filter: %s\n' "$2" >&2; exit 2 ;;
      esac
      shift 2
      ;;
    --migrations-only)
      migrations_only=true
      shift
      ;;
    *)
      printf 'unsupported test:integration argument: %s\n' "$1" >&2
      exit 2
      ;;
  esac
done

if [ "$migrations_only" = true ] && [ "$database" = false ]; then
  printf '%s\n' '--migrations-only requires --filter @canvas/db' >&2
  exit 2
fi

if [ "$compose_smoke" = true ]; then
  exec bun test --timeout 900000 tests/integration/compose-smoke.test.ts
fi

if [ "$auth_local" = true ]; then
  exec bun test --timeout 240000 tests/integration/auth-local.test.ts tests/integration/auth-local-edge.test.ts
fi

if [ "$projects" = true ]; then
  exec bun test --timeout 240000 tests/integration/projects.test.ts tests/integration/projects-regressions.test.ts
fi

if [ "$storage_upload" = true ]; then
  exec bun test --timeout 240000 tests/integration/storage-upload.test.ts
fi

if [ "$prompts" = true ]; then
  exec bun test --timeout 240000 tests/integration/prompts.test.ts tests/integration/prompts-database.test.ts tests/integration/prompts-security.test.ts
fi

if [ "$audit_writer" = true ]; then
  exec bun test --timeout 240000 \
    tests/integration/audit-writer.test.ts \
    tests/integration/audit-writer-security.test.ts \
    tests/integration/audit-writer-retention.test.ts
fi

if [ "$migrations_only" = true ]; then
  exec bun test --timeout 240000 \
    --test-name-pattern 'fresh database|failed migration|long migration statement|migration metadata|manifest drift|altered migration|missing migration|extra migration|older schema' \
    tests/integration/db.test.ts \
    tests/integration/db-metadata-drift.test.ts \
    tests/integration/db-manifest-drift.test.ts \
    tests/integration/db-old-schema.test.ts
fi
exec bun test --timeout 240000 \
  tests/integration/db.test.ts \
  tests/integration/db-boundaries.test.ts \
  tests/integration/db-client.test.ts \
  tests/integration/db-concurrency.test.ts \
  tests/integration/db-metadata-drift.test.ts \
  tests/integration/db-manifest-drift.test.ts \
  tests/integration/db-old-schema.test.ts \
  tests/integration/docker-lifecycle.test.ts
