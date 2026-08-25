#!/bin/sh
set -eu

image='mcr.microsoft.com/playwright:v1.55.0-noble@sha256:b27e719ecbfef153e13fd24e8341736733bf2658b229677eb21ff57ff5d7fb29'
expected_repo_digest='mcr.microsoft.com/playwright@sha256:b27e719ecbfef153e13fd24e8341736733bf2658b229677eb21ff57ff5d7fb29'
expected_child_digest='sha256:ffc33305f7b4b04057ae4a0caa70aad4fde87454fb403a1a22e7f931707dfcf9'
expected_revision='1187'
expected_browser_version='140.0.7339.16'
container="canvas-task15-browser-${PPID}-$$"
browser_port=$((24000 + ($$ % 10000)))
container_started=false
cleanup() {
  [ "$container_started" = true ] || return 0
  owned_run="$(docker inspect --format '{{index .Config.Labels "com.xonline.canvas.run"}}' "$container")"
  [ "$owned_run" = "$container" ] || exit 1
  docker rm -f "$container" >/dev/null
}
trap cleanup EXIT
node scripts/verify-toolchain.mjs >/dev/null
child_digest="$(node -e "const value=require('./toolchain-resolution-inputs/oci/playwright.json');const selected=value.manifests.filter((manifest)=>manifest.platform?.os==='linux'&&manifest.platform?.architecture==='amd64');if(selected.length!==1)process.exit(1);process.stdout.write(selected[0].digest)")"
[ "$child_digest" = "$expected_child_digest" ]
docker image inspect "$image" --format '{{range .RepoDigests}}{{println .}}{{end}}' | grep -Fx "$expected_repo_digest" >/dev/null
docker run -d --pull=never --name "$container" \
  --label com.xonline.canvas.task=task15-browser-evidence \
  --label com.xonline.canvas.run="$container" \
  --network host --user pwuser --init --ipc=host \
  -v "$PWD/node_modules:/workspace/node_modules:ro" --workdir /workspace \
  --entrypoint node "$image" node_modules/playwright-core/cli.js run-server \
  --port "$browser_port" --host 127.0.0.1 >/dev/null
container_started=true
for attempt in $(seq 1 30); do
  timeout 2s node -e "const ws=new WebSocket('ws://127.0.0.1:${browser_port}/');ws.onopen=()=>process.exit(0);ws.onerror=()=>process.exit(1)" && break
  [ "$attempt" -lt 30 ] || { docker logs "$container" >&2; exit 1; }
  sleep 1
done
revision_path="/ms-playwright/chromium-${expected_revision}/chrome-linux/chrome"
docker exec "$container" test -x "$revision_path"
browser_label="$(docker exec "$container" "$revision_path" --version)"
set -- $browser_label
[ "$1" = "Chromium" ] && [ "$#" -eq 2 ]
[ "$2" = "$expected_browser_version" ]
mkdir -p .omo/evidence/task15-viewport
TASK15_BROWSER_WS_ENDPOINT="ws://127.0.0.1:${browser_port}/" \
  "$BUN_EXE" test --timeout 240000 e2e/viewport.test.ts
