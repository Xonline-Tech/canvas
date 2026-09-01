#!/bin/sh
set -eu

grep_value=
while [ "$#" -gt 0 ]; do
  case "$1" in
    --grep)
      [ "$#" -ge 2 ] || { printf '%s\n' 'missing --grep value' >&2; exit 2; }
       [ "$2" = "@setup" ] || [ "$2" = "@viewport" ] || [ "$2" = "@node-editor" ] || [ "$2" = "@multitab" ] || { printf 'unsupported e2e grep: %s\n' "$2" >&2; exit 2; }
      grep_value="$2"
      shift 2
      ;;
    *)
      printf 'unsupported test:e2e argument: %s\n' "$1" >&2
      exit 2
      ;;
  esac
done

[ "$grep_value" = "@viewport" ] && exec sh scripts/test-e2e-viewport.sh
[ "$grep_value" = "@node-editor" ] && exec sh scripts/test-e2e-node-editor.sh
[ "$grep_value" = "@multitab" ] && exec sh scripts/test-e2e-multitab.sh
[ "$grep_value" = "@setup" ] || { printf '%s\n' 'test:e2e requires --grep @setup or @viewport' >&2; exit 2; }

image='mcr.microsoft.com/playwright:v1.55.0-noble@sha256:b27e719ecbfef153e13fd24e8341736733bf2658b229677eb21ff57ff5d7fb29'
expected_repo_digest='mcr.microsoft.com/playwright@sha256:b27e719ecbfef153e13fd24e8341736733bf2658b229677eb21ff57ff5d7fb29'
expected_child_digest='sha256:ffc33305f7b4b04057ae4a0caa70aad4fde87454fb403a1a22e7f931707dfcf9'
expected_revision='1187'
expected_browser_version='140.0.7339.16'
container="canvas-task4-browser-${PPID}-$$"
browser_port=$((20000 + ($$ % 20000)))
container_started=false
screenshot='.omo/evidence/task4-setup-success.png'
desktop_screenshot='.omo/evidence/task4-setup-desktop.png'
reflow_screenshot='.omo/evidence/task4-setup-reflow200.png'
dom='.omo/evidence/task4-setup-dom.json'
started_at="$(date -u +%Y-%m-%dT%H:%M:%S.%3NZ)"
cleanup() {
  [ "$container_started" = true ] || return 0
  owned_run="$(docker inspect --format '{{index .Config.Labels "com.xonline.canvas.run"}}' "$container")"
  [ "$owned_run" = "$container" ] || {
    printf '%s\n' "Task4 refused to remove an unowned browser container: $container" >&2
    return 1
  }
  docker rm -f "$container" >/dev/null
}
signal_exit() {
  code="$1"
  trap - EXIT INT TERM
  cleanup
  exit "$code"
}
trap cleanup EXIT
trap 'signal_exit 130' INT
trap 'signal_exit 143' TERM

node scripts/verify-toolchain.mjs >/dev/null
child_digest="$(node -e "const value=require('./toolchain-resolution-inputs/oci/playwright.json');const selected=value.manifests.filter((manifest)=>manifest.platform?.os==='linux'&&manifest.platform?.architecture==='amd64');if(selected.length!==1)process.exit(1);process.stdout.write(selected[0].digest)")"
[ "$child_digest" = "$expected_child_digest" ] || { printf '%s\n' 'Playwright amd64 child digest mismatch' >&2; exit 1; }
docker image inspect "$image" --format '{{range .RepoDigests}}{{println .}}{{end}}' | grep -Fx "$expected_repo_digest" >/dev/null || { printf '%s\n' 'Pinned Playwright image is unavailable' >&2; exit 1; }
if timeout 2s node -e "const ws=new WebSocket('ws://127.0.0.1:${browser_port}/');ws.onopen=()=>process.exit(0);ws.onerror=()=>process.exit(1)"; then
  printf '%s\n' "Task4 browser port is already in use: ${browser_port}" >&2
  exit 1
fi
docker run -d --pull=never --name "$container" \
  --label com.xonline.canvas.task=task4-browser-evidence \
  --label com.xonline.canvas.run="$container" \
  --network host --user pwuser --init --ipc=host \
  -v "$PWD/node_modules:/workspace/node_modules:ro" --workdir /workspace \
  --entrypoint node "$image" node_modules/playwright-core/cli.js run-server \
  --port "$browser_port" --host 127.0.0.1 >/dev/null
container_started=true
for attempt in $(seq 1 30); do
  timeout 2s node -e "const ws=new WebSocket('ws://127.0.0.1:${browser_port}/');ws.onopen=()=>process.exit(0);ws.onerror=()=>process.exit(1)" && break
  [ "$attempt" -lt 30 ] || { docker logs "$container" >&2; printf '%s\n' 'Playwright container CDP did not become ready' >&2; exit 1; }
  sleep 1
done
container_id="$(docker inspect --format '{{.Id}}' "$container")"
container_image="$(docker inspect --format '{{.Config.Image}}' "$container")"
configured_user="$(docker inspect --format '{{.Config.User}}' "$container")"
container_user="$(docker exec "$container" id -un)"
revision_path="/ms-playwright/chromium-${expected_revision}/chrome-linux/chrome"
docker exec "$container" test -x "$revision_path" || { printf '%s\n' 'Pinned Chromium revision is unavailable' >&2; exit 1; }
browser_label="$(docker exec "$container" "$revision_path" --version)"
set -- $browser_label
[ "$1" = "Chromium" ] && [ "$#" -eq 2 ] || { printf '%s\n' 'Playwright browser label drifted' >&2; exit 1; }
browser_version="$2"
[ "$container_image" = "$image" ] || { printf '%s\n' 'Playwright container image drifted' >&2; exit 1; }
[ "$configured_user" = "pwuser" ] && [ "$container_user" = "pwuser" ] || { printf '%s\n' 'Playwright container user drifted' >&2; exit 1; }
[ "$browser_version" = "$expected_browser_version" ] || { printf '%s\n' 'Playwright browser version drifted' >&2; exit 1; }

export BUN_EXE="${BUN_EXE:-$(command -v bun)}"
"$BUN_EXE" run --cwd apps/web build
mkdir -p .omo/evidence
TASK4_BROWSER_WS_ENDPOINT="ws://127.0.0.1:${browser_port}/" \
  "$BUN_EXE" test --timeout 240000 e2e/setup.test.ts
ended_at="$(date -u +%Y-%m-%dT%H:%M:%S.%3NZ)"
TASK4_IMAGE="$image" \
TASK4_CHILD_DIGEST="$child_digest" \
TASK4_CONTAINER_ID="$container_id" \
TASK4_CONTAINER_USER="$container_user" \
TASK4_CHROMIUM_REVISION="$expected_revision" \
TASK4_BROWSER_VERSION="$browser_version" \
TASK4_STARTED_AT="$started_at" \
TASK4_ENDED_AT="$ended_at" \
  node scripts/task4-browser-evidence.mjs \
  "$screenshot" "$dom" "$desktop_screenshot" "$reflow_screenshot"
