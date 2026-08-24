# ai-infinite-canvas-platform - Work Plan

## TL;DR (For humans)
<!-- Fill this LAST, after the detailed plan below is written, so it summarizes the REAL plan. -->
<!-- Plain English for a non-engineer: NO file paths, NO todo numbers, NO wave/agent/tool names. -->

**What you'll get:** 一个可私有化部署、支持多人实时与离线协作的 AI 无限画布平台。它包含多画布项目、项目资产与提示词库、文本/图片/视频生成、可配置第三方模型网关、可信插件节点、账号权限和完整运维后台。

**Why this approach:** 画布使用本地优先的冲突收敛数据模型，既能离线编辑又能多人协作；模型密钥和长任务全部留在后端，避免浏览器泄密并让生成、媒体、配额和恢复具备一致的权威状态。

**What it will NOT do:** 不部署自主 AI Agent 或本地模型，不提供自动工作流、匿名公开分享或原生客户端。插件只允许管理员审核的签名版本，并明确视为拥有页面完整权限的可信前端代码。

**Effort:** XL
**Risk:** High - 实时离线协作、可扩展模型协议、媒体生命周期和可信同源插件同时跨越浏览器、数据库、队列、对象存储与安全边界。
**Decisions to sanity-check:** AGPL-3.0 开源、单组织私有部署、后端模型网关、管理员完全信任同源插件、成功媒体历史默认永久保留、RPO 24 小时/RTO 8 小时。

Your next move: 选择直接交给独立 worker 会话执行，或先运行双通道高精度计划复审。Full execution detail follows below.

---

> TL;DR (machine): XL effort/high risk; 83 atomic TDD implementation tasks deliver the full React/Fastify/PostgreSQL/Yjs/BullMQ/S3 private collaborative AI canvas, followed by four mandatory isolated verification approvals.

## Scope
### Must have
- Bun workspaces + Turborepo TypeScript monorepo with deployable `web`, `api`, `collab`, and `worker` applications; an exact checked-in runtime/package/container lock, strict `tsc`, Biome, CI, Docker Compose, and Caddy.
- React/Vite DOM/SVG infinite canvas adapted from the AGPL reference with typed commands, viewport culling/spatial indexing, keyboard accessibility, unified text/image/video nodes, ordered direct-parent edges, cycle rejection, and per-modality result history.
- Single-organization private deployment with local accounts, optional OIDC, one-time Setup Token, global Admin/Member roles, project Owner/Editor/Viewer roles, multiple canvases per project, and no anonymous access.
- Project asset and prompt libraries with immutable versions, cross-canvas references, soft deletion, organization publication snapshots, reference-aware retention, and S3-backed media.
- One Y.Doc per canvas with y-indexeddb offline persistence, Hocuspocus/Valkey realtime synchronization, awareness/presence, ACL revocation, local-origin undo, mandatory PostgreSQL-durable ACK, server-side raw-update validation, sequence-bound snapshots/reference projection, limits, and recovery.
- Fastify model gateway with server-only administrator credentials, versioned declarative request templates, OpenAI presets, JSON/form/multipart/SSE/poll/webhook modes, global domain allowlist, SSRF protection, and private S3 output ingestion.
- PostgreSQL-authoritative generation jobs, transactional outbox, node lease/fencing, BullMQ delivery, quotas/cost accounting, cancellation, retries, late-result recovery, streaming text, and image/video gallery history.
- Administrator-installed, signed, digest-pinned, fully trusted same-origin browser plugins; project-level version pinning, SDK capabilities, data migrations, rollback, missing-plugin fallback, and no plugin server code.
- Protected admin routes for users, sessions, OIDC, roles, channels, templates, plugins, quotas, storage, retention, GC, audit, health, queue/provider metrics, backups, and capacity.
- AGPL compliance, WCAG 2.2 AA, observability, resource/backpressure limits, encrypted off-host backup with RPO 24h/RTO 8h, restore drills, security/fault/load tests, and full operator documentation.

### Must NOT have (guardrails, anti-slop, scope boundaries)
- No autonomous AI agent, self-hosted model inference, native/mobile/desktop client, local agent, public/guest sharing, or canvas-level ACL.
- No automatic downstream/reactive graph execution, conditional workflow builder, or cycles; generation remains an explicit single-node action using direct parents only.
- No browser-exposed provider secret, arbitrary JavaScript in request templates, arbitrary plugin URL execution, or plugin code in API/worker processes.
- No claim that trusted same-origin plugins are sandboxed; signatures and permission manifests provide provenance/review, not runtime containment.
- No media/base64/provider URL in Yjs documents, BullMQ payloads, or primary relational rows; use immutable asset/version references and private S3 objects.
- No client-authoritative identity/role, timestamp-only merge, stale job result overwrite, unaudited admin mutation, or events/Valkey as durable business state.
- No physical deletion while any live/history/queue/trash/restore/publication reference exists; no GC without dry-run, idempotency, and audit.
- No removal of AGPL copyright/source/modification notices. Preserve unrelated `.omo/` state and any future user changes; never stage broadly with `git add -A`.

## Verification strategy
> Zero human intervention - all verification is agent-executed.
- Test decision: TDD. Unit/property/component tests use Vitest + Testing Library + fast-check; API/DB/Valkey/MinIO/Hocuspocus tests use Testcontainers; browser flows use Playwright on Chromium/Firefox/WebKit with axe; load/fault/restore checks use k6 plus repository scripts.
- Global commands: `bun run check`, `bun run test:unit`, `bun run test:integration`, `bun run test:e2e`, `bun run test:security`, `bun run test:load`, `bun run test:restore`, and `bun run build`.
- Every todo begins with a failing test or executable fixture, then implements only enough to pass. Each task stores machine-readable command output plus named screenshots/traces/dumps and a provenance manifest under its evidence path.
- Evidence: `<attemptDir>/task-<N>-ai-infinite-canvas-platform.<ext>` where `attemptDir` is the current `omo ulw-loop status --json` attempt; outside ulw-loop use `.omo/evidence/`.
- Security harnesses must prove immediate role revocation across REST/WebSocket/jobs/plugins and new S3 URL issuance, bounded expiry of already issued media URLs, SSRF resistance across alternate IP forms/DNS rebinding/redirects, secret redaction, webhook replay protection, idempotency under crashes, and reference-safe GC.
- Collaboration evidence must compare canonical Y.Doc exports after concurrent/offline/reordered/duplicate updates, refreshes, schema migrations, compaction, server restart, and ACL revocation.
- Release evidence must include SBOM/notices/source-link checks, WCAG 2.2 AA, representative render/collaboration/media load budgets, queue backpressure, clean-host encrypted backup restore, and measured RPO/RTO.

## Fixed execution contracts
### Reproducible source and toolchain
- The only permitted reference-code source is `https://github.com/Xonline-Tech/infinite-canvas.git` at commit `d58b989c4f7e21a313e4eeddb93a9702c21520af`, licensed AGPL-3.0. Any developer-local checkout is untrusted and evidence-only; executors must fetch the pinned commit, verify its commit/tree identity, copy only reviewed files into `vendor/reference/infinite-canvas/`, and record source path, blob SHA-256, license, copyright, local destination and modification status in `THIRD_PARTY.yml`.
- Task 1 bootstraps on Linux x64 only from official Bun `1.2.21` baseline archive `https://github.com/oven-sh/bun/releases/download/bun-v1.2.21/bun-linux-x64-baseline.zip` with SHA-256 `b7bf4b53a57c8dc3d1589222ce0a2af90210f720d2a8a79512a3e601b793590a`; this official Nehalem-target build requires SSE4.2 and was explicitly approved after the execution VM proved Westmere-class without AVX. A POSIX shell plus `curl` and `sha256sum` verifies bytes before execution. Other host architectures use the same exact x64 baseline bytes in a digest-locked Linux VM/container produced by a plan amendment; no host Bun substitution is allowed.
- Root version lines after bootstrap are fixed: Node 24 LTS production, TypeScript 5.x, React/React DOM 19.x, Vite 7.x, Tailwind CSS 4.x, Ant Design 6.x, Fastify 5.x, Zod 4.x, Better Auth exactly 1.6.23, Drizzle compatible 0.x, Yjs 13.x, Hocuspocus 3.x, BullMQ 5.x, PostgreSQL 17.x, Valkey 8.x, Caddy 2.x and S3-compatible MinIO. Task 3 additionally freezes official `postgres@3.4.9` and `drizzle-kit@0.31.5`, compatible with `drizzle-orm@0.45.2`; runtime connections use `drizzle-orm/postgres-js`, and the dedicated migration client has `max=1`. Before package/image resolution, task 1 stores every registry packument and OCI manifest response byte-for-byte with URL, status, ETag/date and SHA-256 under `toolchain-resolution-inputs/`; resolution runs offline only from that snapshot. Any major-line or snapshot change requires a plan amendment.
- Task 1 creates `toolchain.lock.json`, one `bun.lock` and image digests from those frozen inputs. CI/release reject floating tags, branch URLs, mutable Git dependencies, a second lockfile, a documentation URL outside the locked version and any resolver network access after snapshot capture. All later todos implicitly depend on this lock.
- Documentation links using `main` are discovery pointers only. Task 1 replaces each with a tag/commit-pinned URL in `docs/dependency-provenance.md`; no implementation task may cite mutable documentation as authority.
- Draft references are supplemental provenance only and use stable section plus numbered Finding/Decision, never line numbers. The hashed plan's task text, fixed contracts, DAG and acceptance criteria are the complete execution authority; an executor must not infer or override behavior from mutable draft/review state.
- Task 4 browser evidence uses the official linux/amd64 `mcr.microsoft.com/playwright:v1.55.0-noble` OCI index pinned to `sha256:b27e719ecbfef153e13fd24e8341736733bf2658b229677eb21ff57ff5d7fb29` and amd64 child manifest `sha256:ffc33305f7b4b04057ae4a0caa70aad4fde87454fb403a1a22e7f931707dfcf9`; it contains Chromium revision 1187 / Chrome 140.0.7339.16. The container runs the browser as `pwuser` with a task label, and tests connect through a process-only CDP endpoint; no host browser libraries or system installs are permitted.

### Evidence and canonical DAG
- Task 74 defines a two-phase receipt. Before commit, the task stages only owned files, records `git write-tree` as `sourceTree`, plan/task IDs, dirty-state exclusions, exact argv/exit/start/end UTC, tool/container versions, isolated Compose resources, frozen input hashes and artifact checksums; all mandatory commands run through `bun run verify:fresh` with empty task-owned Bun/Turbo/browser/test caches, remote cache disabled and force execution. After the atomic commit, `evidence:finalize` records `commitId`, verifies `git show -s --format=%T <commitId>` equals `sourceTree`, and seals a final receipt without changing the commit. F1 rejects missing pre/final phases, tree/commit mismatch, cache hit, pre-task timestamp, empty/reused artifact or wrong plan/task.
- Task 4's exact receipt argv is plan lint, evidence fixtures, database generation/migration, real auth integration, real Playwright E2E through the pinned browser container, check, unit, build, and post-check. The pre receipt includes the fresh verified-Bun failing-first artifact, browser/container image and endpoint evidence, screenshots/DOM evidence, and unique per-command caches; the final receipt binds the amended commit and exact tested source tree.
- Task 8 dependency amendment (Decision 69): use only official `@aws-sdk/client-s3@3.1116.0`, `@aws-sdk/lib-storage@3.1116.0`, and `@aws-sdk/s3-request-presigner@3.1115.0`; immutable registry response/header snapshots are archived under `toolchain-resolution-inputs/npm/`, with package/source bindings in `toolchain.lock.json` and `docs/dependency-provenance.md`. The S3 adapter must use `forcePathStyle: true` for MinIO and `ChecksumMode: "ENABLED"` for checksum-aware `HeadObject`; no decoder dependency is added without a later frozen amendment.
- Task 8's exact receipt argv is plan lint, evidence fixtures, database generation/migration, real `storage-upload` MinIO/PostgreSQL integration, check, full unit, build and post-check. Its fresh verified-Bun failing-first artifact is bound to Task 7 parent `a584523515baa6f0ba462a00dcf7c96736457c6f`; the pre receipt must include Task 8 QA and frozen AWS registry inputs before the single feature commit.
- The dependency table plus two explicit expansion rules is the sole scheduling source: every task except 1/74 depends on task 74, and every task except 55 whose References contain `vendor/reference/infinite-canvas/` depends on task 55. `planning/execution-dag.json` expands both, and `bun run plan:lint` rejects missing nodes, cycles, body/table/rule drift, execution before prerequisites or any parallel dispatch where one ready node reaches another. `Blocks` is derived, never hand-maintained.
- Each todo has one primary behavior, one initial failing test, one focused implementation and one atomic commit. Cross-cutting verification todos may run many checks but may not introduce unrelated product behavior.

### Collaboration, generation and GC consistency
- Every collaboration update carries a client update ID and SHA-256. An authoritative admission transaction acquires a per-canvas PostgreSQL advisory/row lock, loads the latest committed sequence, applies the update to an isolated candidate Y.Doc, validates all invariants, assigns the next sequence and commits before ACK/relay; two collab processes cannot validate against the same prior sequence concurrently. Valkey provides fanout/coordination only and is rebuildable.
- ACK/rejection frames correlate update ID/digest and authoritative sequence/state vector. Browsers journal host mutations as typed intents/commands with preconditions, not replayable raw Yjs bytes. On rejection, quarantine the rejected raw update and every raw update sharing its causal client-clock suffix, fetch canonical snapshot+tail into a fresh Y.Doc/client identity, reset y-indexeddb, then re-execute still-valid typed intents to produce new update IDs/digests; raw updates without an intent are export-only. This lets an unrelated typed U2 survive invalid U1 without crossing U1's clock gap. Admission also bounds encoded state/struct/tombstone/deleted-content growth.
- Plugin validation is differential: existing unavailable/revoked/future plugin nodes may remain only if byte-equivalent, but cannot be created, modified or newly referenced. Unrelated core edits/generation continue; generation with an unavailable direct-parent plugin input fails typed admission until the exact plugin is restored.
- Generation admission obtains the canonical document from the collaboration service under a fenced read lease and verifies canvas sequence, state vector, node revision, ordered direct parents, project-owned resource versions and active plugin pins. The API derives the immutable prompt/input snapshot server-side; client-supplied prompt, parent, asset or stale state cannot substitute it.
- Job finalization is two durable steps: PostgreSQL commits terminal job/output plus a stable node-writeback outbox command; collaboration applies and deduplicates that command, persists/ACKs its Yjs sequence, then an outbox reconciler records the ACK. Crash injection covers both sides of both commits. Fencing prevents stale writes; the outbox guarantees eventual retry.
- Every accepted Yjs sequence feeds a rebuildable relational reference projector. GC records a projector high-water sequence per canvas, places conservative holds while any document is behind, and never promises protection for edits that were never server-acknowledged. Offline data receives export/recovery UX when authorization or retention prevents replay.
- GC preview returns a signed/versioned plan token containing policy version, projector high-water marks, backup holds and candidate hashes. Execution revalidates them transactionally and aborts on drift; preview/execution equality is asserted only for a successfully revalidated token.

### Provider and media security
- Each template declares provider operation semantics: `idempotency_key`, `lookup_reconcile`, or `none`. Ambiguous timeout after a potentially billable submission enters `manual_reconciliation_required` and is never automatically retried unless provider lookup proves no operation. “Exactly one charge” means one internal settlement; one provider operation is claimed only for providers with tested idempotency/reconciliation.
- All outbound and secondary fetches, including provider result URLs, redirects, MIME/dimension/duration probes and malware hooks, use the same pinned connector and explicit input/output CDN-domain policies. No helper reconnects by hostname. Webhook and provider-input reachability, body limits and route rate limits are deployment-tested.
- Provider output provenance is exhaustive: bounded inline text/base64/body bytes come only from task 29 sync/SSE or task 30 callback/poll records; every remote URL byte stream comes only through task 62's pinned connector. Task 31 accepts these typed byte-stream handles and no other source.
- Browser media is served from a separate cookieless origin; inline preview allows only `image/jpeg`, `image/png`, `image/webp`, `image/gif`, `image/avif`, `video/mp4` and `video/webm`, with `nosniff` and restrictive CORS/CSP. Every other type, including SVG/HTML/JSON/audio, is attachment-only. Browser URLs default to 60 seconds/max 5 minutes; revocation blocks new issuance immediately while an issued bearer expires within that bound. Provider input URLs remain just-in-time 15 minutes default/2 hours max.

### Frozen safety limits
- Defaults are administrator-lowerable but cannot exceed these hard maxima without a versioned plan/schema change: Yjs update 1 MiB default/4 MiB max; encoded canvas state 64 MiB/128 MiB; 10,000/25,000 nodes; 50,000/100,000 edges; 1,000,000/2,000,000 encoded structs; tombstone+deleted content 16 MiB/32 MiB; prompt/string 64 KiB; pluginData 256 KiB per node; metadata 64 KiB per node; update rate 30/s with burst 60; 8 sockets/user and 200/project.
- Upload maxima are image 50 MiB, video 2 GiB and plugin archive 25 MiB compressed/100 MiB expanded with <=100:1 expansion, 2,000 files, depth 16 and path 240 bytes. Image default/hard limits are 8,192/16,384 px per dimension, 64/128 MP per frame, 300/1,000 frames, 256 MP/1 GP cumulative decoded pixels, 1/4 GiB cumulative RGBA bytes and 256/512 MiB peak decode RSS. Video limits are 3,840x2,160/7,680x4,320, 2h/6h, 60/120 fps and 4/8 tracks.
- Every upload/provider probe runs in a killed-on-limit subprocess before expensive decode. Default/hard probe budgets are 16/64 MiB input read, 2/10 s wall time, 256/512 MiB RSS, 8/32 sampled video frames, 64/256 MP cumulative sampled pixels and 2/8 concurrent probes per worker. User upload tasks 8/9 and provider task 31 enforce identical hard limits. Provider JSON/SSE text is 8 MiB, provider media 2 GiB, webhook body 1 MiB; no audio/JSON canonical core asset. Webhooks allow exactly HMAC-SHA256 or Ed25519 with 5-minute skew/unique event ID.
- Network maxima are connect 5 s, TLS/first byte 30 s, idle read 60 s, sync/text total 10 min, image total 30 min, video operation 6 h, webhook request 10 s and at most 5 redirects. Default rate limits are model submit 10/min/user burst 5, webhook 60/min/channel burst 20, Admin mutation 30/min/user burst 10 and unauthenticated auth/setup 10/min/IP burst 5; all overload responses are typed and audited without echoing secrets.

### Trusted plugin protocol
- A plugin release is an unsigned payload ZIP plus detached raw 64-byte `signature.ed25519`. `manifest.json` has no signature. `manifestBytes` is RFC 8785 canonical UTF-8; `fileTableBytes` is RFC 8785 canonical UTF-8 of an array sorted by ascending unsigned-byte lexicographic order of NFC-normalized UTF-8 path, each entry exactly `{path,mode,length,sha256}` where mode is string `0644` or `0755`, length is nonnegative integer and sha256 is lowercase 64-hex of exact file bytes; manifest appears once. Compute SHA-256 of `manifestBytes`, `fileTableBytes` and exact payload ZIP bytes.
- Signed bytes are exactly `u64be(26) || UTF8("canvas-plugin-signature/v1") || u64be(32) || manifestSha256 || u64be(32) || fileTableSha256 || u64be(32) || payloadSha256`; every digest is raw 32 bytes and every `u64be` is unsigned eight-byte network order. Signature bytes are outside payload. Fixed vector uses RFC8032 seed `9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60`, public key `d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a`, digest inputs `00..1f`, `20..3f`, `40..5f`, message hex `000000000000001a63616e7661732d706c7567696e2d7369676e61747572652f76310000000000000020000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f0000000000000020202122232425262728292a2b2c2d2e2f303132333435363738393a3b3c3d3e3f0000000000000020404142434445464748494a4b4c4d4e4f505152535455565758595a5b5c5d5e5f`, message SHA-256 `524f5ac32e37d1a2ea5c4badd9c45eddf82972b6dc64600e1ff0829db2a24b25`, signature `af04414eb63be0243046a4295902ab2f634e3b1e496df221f1e44a303529e963bdb4afd253d3cf0c82095d8900029a6072cc7d2f64239e13aea7ed3017357305`. Reject collisions, traversal, special files, links, duplicates and noncanonical bytes.
- Unapproved plugin code never executes on the authenticated production origin. Review is static by default; dynamic fixtures run only in a disposable separate-origin environment with no production cookies, API credentials, private network or persistent storage. Only approved digest-pinned packages receive the accepted same-origin authority.
- An approved plugin has the current page/user's full browser and API authority, including Admin authority when an Admin loads it. The SDK merely avoids intentionally handing out stores/Y.Doc/secrets; cleanup and CSS isolation are cooperative behavior, not containment. Offline revocation becomes enforceable only after renewed server contact.
- Plugin migration is a persisted maintenance saga, not a cross-store transaction: acquire fencing lease, record phase ID, hold GC, snapshot exact Yjs/S3/catalog versions, run the reviewed browser patch, validate/deduplicate and persist Yjs ACK, switch catalog at the recoverable commit point, then release holds. Every phase is idempotent; pre-commit failure rolls back, post-commit recovery rolls forward or executes an explicit compensating rollback.

### Backup, management and release gates
- A full backup epoch binds PostgreSQL snapshot/LSN to Yjs sequence/state-vector and S3 object versions under holds. Continuous off-host WAL plus hourly encrypted replication of every changed S3 object-version payload occurs before its immutable delta manifest publishes; retention/GC holds remain until payload checksum and historical key are confirmed off-host. This keeps RPO below 24h after a missed daily full. Alarms fire at 2h WAL/object-delta lag and 24h full age. Writer credentials are append-only/object-lock; deletion credentials and every historical key are independently escrowed offline.
- Standard restore qualification fixes 100 GiB PostgreSQL plus 500 GiB S3 payload and at least 40 MiB/s measured off-host throughput on the 8-vCPU/16-GiB profile; budgets are 4.5h transfer/decrypt, 1.5h DB replay, 1h integrity/application verification and 1h cutover, totaling <=8h. Larger datasets must provision proportionally measured bandwidth/compute or are not certified for the 8h target.
- Required UI includes normal sign-in/sign-out/account/password and user OIDC link/unlink, project invitation/member roles, Admin manual provider reconciliation, and Admin quota/channel-price/exchange-rate editors. Invite delivery uses configured SMTP or emits a one-time short-lived activation link visible once to Admin; no email-success claim exists without SMTP.
- Standard performance profile is frozen before tuning: 8 vCPU/16 GiB, 50 editors/20 canvases, 5,000 nodes/10,000 edges and 20 generation fixtures. Gates are API read p95 <=300 ms/p99 <=800 ms, mutation p95 <=500 ms/p99 <=1.2 s, durable ACK p95 <=250 ms/p99 <=750 ms, event p95 <=500 ms/p99 <=1.5 s, queue age p95 <=30 s/p99 <=90 s, RSS/disk <=75% and >=25% CPU/RAM/disk headroom. Standard profile must meet all gates; a separate overload profile must prove controlled backpressure. More than 35% headroom succeeds.
- WCAG release gates fail every detected or manually asserted WCAG 2.2 level A/AA violation regardless of axe severity. Vulnerability DB snapshots must be <=7 days old at release and digest-pinned; any unwaived critical/high fails, while medium exceptions require signed owner/rationale/control/expiry. Final verifiers use isolated checkout/Compose/ports/volumes/evidence; operator CLI performs restore and Playwright only validates restored behavior.

## Execution strategy
### Sequential execution phases
> Phases are reporting/batching boundaries, not antichains and not parallel promises. Within the current phase, the scheduler repeatedly dispatches only the canonical DAG's ready-set antichain; later phases do not start until all earlier-phase tasks pass. The legacy task field text `Parallelization: Wave N` means membership in sequential Phase N only.

- Phase 1, reproducible foundation: todos 1-6, 55, 74.
- Phase 2, project/storage domain: todos 7-12, 57, 78.
- Phase 3, canvas model: todos 13-14, 58.
- Phase 4, canvas application: todos 15-19, 59.
- Phase 5, collaboration safety: todos 20-25, 67-68.
- Phase 6, provider foundations: todos 26-28, 60-62.
- Phase 7, durable provider execution: todos 29-34, 69-70.
- Phase 8, generation product flows: todos 35-39.
- Phase 9, plugin control plane: todos 40-42, 63-64.
- Phase 10, plugin runtime: todos 43-45, 65-66.
- Phase 11, management controls: todos 46-47, 56, 73, 79-81.
- Phase 12, data lifecycle: todos 48-49, 71, 82-83.
- Phase 13, reliability qualification: todos 50-51, 72, 76.
- Phase 14, release hardening: todos 52-54, 75, 77.

### Canonical direct-dependency DAG
> All todos except 1/74 implicitly depend on task 74; every task except 55 that cites vendored reference files implicitly depends on task 55. The checked-in DAG expands both rules. Parallel dispatch is restricted to the current phase's ready-set antichain.

| Todo | Direct dependencies |
| --- | --- |
| 1 | none |
| 74 | 1 |
| 2 | 1 |
| 3 | 1, 2 |
| 4 | 2, 3 |
| 5 | 2, 4 |
| 6 | 1, 2 |
| 55 | 1 |
| 7 | 3, 4, 5 |
| 8 | 3, 5, 6, 7 |
| 9 | 7, 8 |
| 10 | 3, 5, 7 |
| 11 | 7, 9, 10 |
| 12 | 3, 5, 7, 9, 10, 11 |
| 57 | 5, 6, 8 |
| 13 | 2, 7 |
| 58 | 13 |
| 14 | 13, 58 |
| 15 | 13, 14 |
| 59 | 15 |
| 16 | 14, 15 |
| 17 | 9, 13, 14, 16, 57 |
| 18 | 7, 9, 10, 11, 16, 17, 19 |
| 19 | 13, 15 |
| 20 | 4, 5, 7, 13, 14 |
| 21 | 3, 6, 13, 20 |
| 22 | 5, 13, 20 |
| 67 | 9, 14, 20, 21 |
| 68 | 6, 20, 21, 22, 67 |
| 23 | 14, 15, 19, 20, 21, 22, 58, 67, 68 |
| 24 | 20, 21, 23 |
| 25 | 20, 21, 22, 23, 24, 67, 68 |
| 26 | 3, 5, 8, 12 |
| 27 | 2, 3, 26 |
| 28 | 6, 26, 27 |
| 60 | 3, 5, 12, 14, 26, 27 |
| 61 | 27, 28, 60 |
| 62 | 8, 28 |
| 29 | 27, 28, 60, 61 |
| 30 | 27, 28, 29, 60, 61 |
| 31 | 8, 9, 28, 29, 30, 60, 61, 62 |
| 32 | 5, 26, 27, 28, 29, 30, 31 |
| 69 | 20, 21, 23, 24, 67 |
| 33 | 3, 5, 12, 14, 26, 27, 31, 60, 69 |
| 34 | 6, 33, 61 |
| 70 | 21, 33, 34, 67, 69 |
| 35 | 12, 33, 34 |
| 36 | 24, 31, 33, 34, 61, 70 |
| 37 | 16, 23, 24, 29, 33, 34, 35, 36, 69, 70 |
| 38 | 9, 17, 18, 23, 24, 31, 33, 34, 35, 36, 57, 69, 70 |
| 39 | 25, 28-38, 60-62, 69-70 |
| 63 | 2, 8, 27 |
| 40 | 5, 7, 8, 27, 63 |
| 64 | 6, 40 |
| 41 | 32, 40, 64 |
| 42 | 5, 7, 40, 41 |
| 43 | 14, 16, 27, 40, 42, 63 |
| 65 | 20, 22, 42, 43 |
| 44 | 13, 40-43, 58 |
| 66 | 21, 42-44, 65 |
| 45 | 40-44, 63-66 |
| 56 | 4, 5 |
| 78 | 3, 5 |
| 46 | 12, 32, 35, 41 |
| 47 | 4, 5, 46, 56, 57 |
| 71 | 9, 12, 21, 31, 38, 67 |
| 48 | 8, 10, 11, 12, 31, 38, 46, 71 |
| 49 | 5, 41, 46, 78 |
| 73 | 12, 32, 46 |
| 79 | 7, 47, 57 |
| 80 | 4, 56 |
| 81 | 32, 61 |
| 82 | 7, 9, 10, 21, 67, 71 |
| 83 | 9, 10, 14, 16, 17, 21, 67, 71 |
| 50 | 6, 21-25, 34, 39, 45, 57, 68, 70-71, 78 |
| 72 | 3, 6, 8, 21, 48, 71, 78 |
| 51 | 3, 6, 8, 21, 48, 50, 72, 78 |
| 52 | 15-18, 25, 37-39, 45, 47-49, 59, 65, 83 |
| 75 | 18, 32, 41, 46-49, 56, 73, 79-82 |
| 76 | 6, 25, 39, 45, 50, 51 |
| 53 | 25, 39, 45, 50, 51, 59, 76 |
| 77 | 1, 6, 45, 49, 51 |
| 54 | 1-53, 55-83 |

## Todos
> Implementation + Test = ONE todo. Never separate.
<!-- APPEND TASK BATCHES BELOW THIS LINE WITH edit/apply_patch - never rewrite the headers above. -->
- [x] 1. Initialize the typed monorepo and continuous quality gates
  What to do / Must NOT do: Use the fixed Bun 1.2.21 archive/SHA bootstrap, capture and hash all registry/OCI resolver inputs before offline resolution, then create Bun workspaces/Turborepo, `toolchain.lock.json`, one `bun.lock`, digest-pinned images, strict TypeScript/Biome/Vitest/Playwright/Testcontainers/fast-check and CI. Do not execute unverified Bun, resolve against live mutable metadata after capture, add product behavior or create a second lockfile.
  Parallelization: Wave 1 | Depends on: none
  References: Fixed execution contracts > Reproducible source and toolchain; `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 30-32; planned `toolchain.lock.json`, `package.json`, `bun.lock`, `turbo.json`, `biome.json`, `tsconfig.base.json`, `.github/workflows/ci.yml`
  Acceptance criteria (agent-executable): `sh scripts/bootstrap-toolchain.sh --verify-only && sh scripts/bootstrap-toolchain.sh --resolve-offline && bun install --frozen-lockfile && bun run check && bun run test:unit && bun run build` succeeds; resolver traces prove no network after the hashed snapshot and every package/image/runtime matches locks.
  QA scenarios: happy: verify the fixed archive, capture inputs once and reproduce the offline workspace; failure: wrong Bun hash, changed registry body/ETag, resolver network attempt, mutable image/tag, missing manifest response and malformed TypeScript fixture each fail before product output. Evidence `<attemptDir>/task-1-ai-infinite-canvas-platform.log`
  Commit: Y | `chore(repo): initialize typed monorepo and CI`

- [x] 2. Define shared IDs, JSON values, errors, events and runtime configuration
  What to do / Must NOT do: In `packages/contracts` and `packages/config`, define branded UUIDv7 IDs, bounded `JsonValue`, pagination, error envelopes, event cursors, role/capability enums, clock abstraction, redaction markers and Zod-parsed browser/server env. Generate OpenAPI-compatible schemas. Do not use `any`, unchecked casts, process-env reads outside config, or unbounded recursive payloads.
  Parallelization: Wave 1 | Depends on: 1, 74
  References: `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 30-32; planned `packages/contracts/src/{ids,json,error,event,roles}.ts`, `packages/config/src/{server,web}.ts`
  Acceptance criteria: `bun run test:unit --filter @canvas/contracts --filter @canvas/config` proves valid round-trips, maximum depth/size enforcement, exhaustive error discrimination and secret redaction; `bun run check` has zero diagnostics.
  QA scenarios: happy: Vitest parses production-like web/api/collab/worker configs; failure: missing master key, invalid URL, unknown role and oversized JSON each return typed startup/config errors. Evidence `<attemptDir>/task-2-ai-infinite-canvas-platform.json`
  Commit: Y | `feat(contracts): add shared typed boundaries and config`

- [x] 3. Establish Drizzle/PostgreSQL schema ownership and migration safety
  What to do / Must NOT do: Create the Drizzle client, migration runner/lock, transaction helper, UUIDv7/timestamptz conventions, schema-version table and Testcontainers fixture. Add empty-to-head and production-shaped migration tests plus startup refusal on incompatible schema. Do not run unbounded data backfills at startup or hide generated SQL.
  Parallelization: Wave 1 | Depends on: 1, 2, 74
  References: `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 30-32 and 67; pinned Postgres.js and Drizzle Kit sources in `docs/dependency-provenance.md`; planned `packages/db/src/{client,schema,index,transaction}.ts`, `packages/db/drizzle/`, `packages/testkit/src/postgres.ts`
  Acceptance criteria: `bun run db:generate && bun run db:migrate:test && bun run test:integration --filter @canvas/db` succeeds against fresh and fixture databases and verifies rollback leaves no partial rows.
  QA scenarios: happy: migrate fresh PostgreSQL to head and rerun idempotently; failure: hold the migration lock and present a future schema version, asserting startup refusal and unchanged database. Evidence `<attemptDir>/task-3-ai-infinite-canvas-platform.log`
  Commit: Y | `feat(db): add migration-safe PostgreSQL foundation`

- [x] 4. Implement local Better Auth sessions and one-time Admin setup
  What to do / Must NOT do: Add local email/password accounts, secure database sessions/cookies, exact trusted origins, CSRF/session rotation, short-lived one-use Setup Token and disabled-user/session revocation. Never expose hashes/tokens, leave setup active after success or couple this task to OIDC.
  Parallelization: Wave 1 | Depends on: 2, 3, 74
  References: `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 14 and 60; Better Auth `v1.6.23` pinned documentation in `docs/dependency-provenance.md`; planned `packages/auth/src/local/`, `apps/api/src/modules/auth/`, `apps/web/src/routes/setup/`
  Acceptance criteria: `bun run test:integration --filter auth-local && bun run test:e2e -- --grep @setup` proves password/session security, setup-token single use/expiry, disable/revoke behavior, exact origins and exactly one initial Admin.
  QA scenarios: happy: initialize and rotate a local session; failure: reuse Setup Token, stale cookie, CSRF, untrusted Origin and disabled user fail closed. Evidence `<attemptDir>/task-4-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(auth): add local identity and one-time setup`

- [x] 5. Centralize organization/project authorization, revocation and immutable audit
  What to do / Must NOT do: Implement one authorization service for global Admin/Member and project Owner/Editor/Viewer, active-organization membership, last-Owner invariant, ACL versioning, service-to-service actor context and append-only audit/outbox helpers. Every REST, WebSocket ticket, job, signed URL, plugin and admin operation must call it. Do not rely on frontend visibility or duplicate policy logic.
  Parallelization: Wave 1 | Depends on: 2, 4, 74
  References: `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 15, 50 and 54; planned `packages/authorization/src/{policy,matrix,revocation}.ts`, `packages/audit/src/`, `apps/api/src/plugins/actor-context.ts`
  Acceptance criteria: `bun run test:unit --filter @canvas/authorization && bun run test:integration --filter authz-policy-contracts` exhaustively covers every role/operation, ID substitution, last Owner, ACL-version transition and audit/outbox atomicity through typed fake transport adapters; later channel tasks own end-to-end enforcement.
  QA scenarios: happy: Owner-to-Editor policy transition increments ACL version and all fake adapters consume the same decision; failure: Viewer mutation, removed-member policy, stale service actor and cross-project ID return non-disclosing denial without claiming not-yet-built REST/WS/job/S3/plugin integration. Evidence `<attemptDir>/task-5-ai-infinite-canvas-platform.json`
  Commit: Y | `feat(authz): unify project policy and audit events`

- [x] 6. Create Docker Compose, Caddy, health checks and AGPL delivery baseline
  What to do / Must NOT do: Build only digest-locked Node/Caddy/PostgreSQL/Valkey/MinIO images and Compose services for web/api/collab/worker and dependencies, with external-dependency profiles, persistent volumes, health/readiness, graceful shutdown, resource limits, Valkey AOF `noeviction`, secret files and non-root users. Add AGPL license, modification/source notices and source-link endpoint. Do not claim single-node HA or embed secrets.
  Parallelization: Wave 1 | Depends on: 1, 2, 74
  References: Fixed execution contracts; `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 4, 24, 32, 34 and 59; planned `compose.yaml`, `deploy/caddy/Caddyfile`, `Dockerfile`, `LICENSE`, `NOTICE.md`
  Acceptance criteria: `bun run compose:validate && bun run test:integration --filter compose-smoke` boots a clean stack, reports readiness only after dependencies, serves legal/source links and shuts down without stalled jobs or corrupt volumes.
  QA scenarios: happy: boot bundled and external-S3 profiles; failure: unavailable DB/Valkey, read-only volume, missing secret and SIGTERM during work produce bounded unhealthy/draining states. Evidence `<attemptDir>/task-6-ai-infinite-canvas-platform.log`
  Commit: Y | `feat(deploy): add private Compose and AGPL baseline`

- [x] 7. Build project, membership and multi-canvas domain APIs
  What to do / Must NOT do: Add `projects`, `project_members`, `canvases` schemas/services/routes with one organization, many canvases per project, initial Owner transaction, last-Owner protection, archive/restore/soft-delete and project-wide ACL. Create an initial canvas with each project. Do not add canvas ACL, guests, public links or anonymous enumeration.
  Parallelization: Wave 2 | Depends on: 3, 4, 5, 74
  References: `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 5, 15, 45 and 50; `vendor/reference/infinite-canvas/web/src/stores/canvas/use-canvas-store.ts`; planned `packages/db/src/schema/projects.ts`, `apps/api/src/modules/{projects,canvases}/`
  Acceptance criteria: `bun run test:integration --filter projects` proves transactional creation, membership matrix, multi-canvas CRUD, slug uniqueness, last Owner, restore and non-disclosing authorization; OpenAPI snapshot is stable.
  QA scenarios: happy: Owner creates project and two canvases then Editor renames a canvas; failure: Viewer writes, member removes last Owner, cross-project canvas ID and deleted project ticket all fail. Evidence `<attemptDir>/task-7-ai-infinite-canvas-platform.json`
  Commit: Y | `feat(projects): add project and multi-canvas domain`

- [~] 8. Implement private S3 object registry and multipart upload finalization
  What to do / Must NOT do: Create `storage_objects`, S3/MinIO adapter, project key builder, multipart presign/finalize, checksum/MIME/size sniffing and isolated bounded media probe enforcing every byte/dimension/cumulative-decode/video/probe/concurrency limit before finalize; add encryption metadata/orphan reconciliation. Task 57 owns delivery. Do not trust client metadata, decode outside limits or finalize invalid/cross-project objects.
  Parallelization: Wave 2 | Depends on: 3, 5, 6, 7, 74
  References: `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 3, 25 and 57; `vendor/reference/infinite-canvas/web/src/services/image-storage.ts`; planned `packages/media/src/storage/`, `apps/api/src/modules/storage/uploads/`, `packages/db/src/schema/storage.ts`
  Acceptance criteria: `bun run test:integration --filter storage-upload` proves multipart/checksum/MIME plus default/hard media and probe boundaries against MinIO, killed probe resource caps, encryption metadata and orphan reconciliation without browser URLs.
  QA scenarios: happy: finalize image/video at default and exact hard boundaries; failure: cumulative animation pixels/bytes, peak RSS, dimensions, duration/fps/tracks, probe read/time/memory/concurrency, key/checksum/type/length and incomplete multipart fail closed before asset publication. Evidence `<attemptDir>/task-8-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(media): add private S3 object lifecycle`

- [ ] 9. Add immutable project asset versions and reference tracking
  What to do / Must NOT do: Implement assets/versions/references for text/image/video/plugin files, immutable measured probe metadata, project CRUD, hide/restore/copy/import and authoritative refs. Asset creation accepts only task 8/provider-31 probe receipts matching object digest and frozen limits; it cannot bypass decode/probe enforcement. Do not mutate versions or infer GC refs from arbitrary JSON.
  Parallelization: Wave 2 | Depends on: 7, 8, 74
  References: `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 46, 49 and 64; `vendor/reference/infinite-canvas/docs/content/docs/development/canvas-data-structure.mdx`; planned `packages/db/src/schema/assets.ts`, `apps/api/src/modules/assets/`
  Acceptance criteria: `bun run test:integration --filter assets` proves immutable numbering, digest-bound media probe receipt/default-hard boundaries, cross-canvas refs, hide/restore/copy and zero-ref eligibility without early S3 deletion.
  QA scenarios: happy: upload image, reference it from two canvases, hide and restore; failure: mutate existing version, delete while referenced, cross-project read and duplicate finalize are rejected/idempotent. Evidence `<attemptDir>/task-9-ai-infinite-canvas-platform.json`
  Commit: Y | `feat(assets): add immutable project asset library`

- [ ] 10. Add immutable prompt versions and project prompt library
  What to do / Must NOT do: Implement prompts/prompt_versions/prompt_references with body, typed variables, metadata, immutable versions, project CRUD, stable cross-canvas references, soft deletion and restore. Node insertion must pin a version and display provenance. Do not let later edits silently change node meaning.
  Parallelization: Wave 2 | Depends on: 3, 5, 7, 74
  References: `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 46 and 49; planned `packages/db/src/schema/prompts.ts`, `apps/api/src/modules/prompts/`, `packages/contracts/src/prompt.ts`
  Acceptance criteria: `bun run test:integration --filter prompts` proves concurrent version allocation, variable validation, pinned references, hide/restore and project authorization.
  QA scenarios: happy: create prompt v1/v2 and use v1 on one canvas, v2 on another; failure: malformed variable schema, in-place update, Viewer write and deleting referenced prompt do not corrupt nodes. Evidence `<attemptDir>/task-10-ai-infinite-canvas-platform.json`
  Commit: Y | `feat(prompts): add versioned project prompt library`

- [ ] 11. Implement organization publication snapshots for assets and prompts
  What to do / Must NOT do: Add publication items/versions, provenance, independent immutable snapshot copy, explicit republish, organization browse/import and hide/restore. Source project edits/deletion must not change published data. Preserve object references without unauthorized source access. Do not create a public/anonymous endpoint or live alias to source records.
  Parallelization: Wave 2 | Depends on: 7, 9, 10, 74
  References: `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 47-49; planned `packages/db/src/schema/publications.ts`, `apps/api/src/modules/publications/`
  Acceptance criteria: `bun run test:integration --filter publications` proves snapshot independence, provenance, explicit new version, organization-only access, source deletion survival and reference-aware hide/restore.
  QA scenarios: happy: publish prompt/asset then modify source and republish; failure: Viewer publish, cross-org access, source purge affecting snapshot and hidden-item new selection all fail. Evidence `<attemptDir>/task-11-ai-infinite-canvas-platform.json`
  Commit: Y | `feat(library): add organization publication snapshots`

- [ ] 12. Implement quota, usage and configurable retention policy foundations
  What to do / Must NOT do: Add organization/project/user quota policies, most-specific inheritance, daily usage buckets, base currency/channel price/exchange-rate versions, hard reservations, storage accounting and default retention: live/success history retained, trash 30d, temporary/late 7d, jobs 180d, audit 365d. Admin overrides require reason/audit. Do not use floating-point money or queue counters as authority.
  Parallelization: Wave 2 | Depends on: 3, 5, 7, 9, 10, 11, 74
  References: `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 52, 63 and 64; planned `packages/db/src/schema/{quota,usage,retention}.ts`, `apps/api/src/modules/quotas/`
  Acceptance criteria: `bun run test:unit --filter quota-policy && bun run test:integration --filter quota-reservation` proves integer-micro currency math, inheritance, concurrent hard-stop reservation, settlement, overrides and configurable/default retention.
  QA scenarios: happy: reserve and settle project/user usage in base currency; failure: concurrent overrun, stale exchange rate, negative usage, unaudited override and referenced-history expiry are prevented. Evidence `<attemptDir>/task-12-ai-infinite-canvas-platform.json`
  Commit: Y | `feat(quotas): add authoritative usage and retention policies`

- [ ] 13. Define the bounded versioned Yjs canvas document schema
  What to do / Must NOT do: In `packages/canvas-model`, define one Y.Doc per canvas with schema/minReader fields, fine-grained node/edge Y.Maps, authoritative order Y.Arrays, bounded metadata/pluginData, asset/prompt version refs and deterministic canonical export/import. Task 58 owns migrations. Never store Blob/base64/data URLs/secrets/functions/classes or replace whole nodes for scalar edits.
  Parallelization: Wave 3 | Depends on: 2, 7, 74
  References: `.omo/drafts/ai-infinite-canvas-platform.md` Findings 3 and Decisions 36, 45; `vendor/reference/infinite-canvas/web/src/types/canvas.ts`; planned `packages/canvas-model/src/{document,node,edge,schema,canonical}.ts`
  Acceptance criteria: `bun run test:unit --filter canvas-schema` plus fast-check proves deterministic canonical export, merge commutativity/idempotency, all bounds and unknown-plugin preservation.
  QA scenarios: happy: import/export a multi-node media/plugin-reference fixture and merge concurrent scalar edits; failure: future minReader, media bytes, oversized metadata and duplicate IDs are rejected without modifying source bytes. Evidence `<attemptDir>/task-13-ai-infinite-canvas-platform.bin`
  Commit: Y | `feat(canvas-model): add versioned Yjs document`

- [ ] 14. Implement the typed canvas command bus and graph invariants
  What to do / Must NOT do: Define exhaustive create/update/delete/move/resize/edge/reorder/result commands, schema validation, one-transaction application, direct-parent extraction, edge sequence/order, duplicate/self-edge rejection, DAG cycle detection and server-reusable command checks. No component or plugin may mutate Yjs directly; do not add workflow execution.
  Parallelization: Wave 3 | Depends on: 13, 58, 74
  References: `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 12 and 17-19; `vendor/reference/infinite-canvas/web/src/lib/canvas/{canvas-agent-ops,canvas-resource-references}.ts`; planned `packages/canvas-model/src/{commands,graph,resources}.ts`
  Acceptance criteria: `bun run test:unit --filter canvas-commands` proves every command, cycle/path property, ordered direct parents, atomic rollback and exhaustive match; server/client validation returns identical decisions.
  QA scenarios: happy: create/reorder multiple direct inputs and delete a node with edges; failure: cycle, stale endpoint, duplicate command, Viewer origin and unknown command produce typed non-mutating rejection. Evidence `<attemptDir>/task-14-ai-infinite-canvas-platform.json`
  Commit: Y | `feat(canvas-model): add command bus and DAG invariants`

- [ ] 15. Extract the DOM/SVG viewport and connection renderer
  What to do / Must NOT do: Adapt the pinned reference's viewport/pan/zoom/world layer and SVG curves/hit paths into `packages/canvas-renderer`, preserving editable DOM/plugin content and command-only mutations. Task 59 owns selection/drag/resize/minimap/culling/performance. Do not migrate primary rendering to WebGL/canvas or retain a page orchestrator.
  Parallelization: Wave 4 | Depends on: 13, 14, 74
  References: `vendor/reference/infinite-canvas/web/src/components/canvas/{infinite-canvas,canvas-connections}.tsx`; `THIRD_PARTY.yml`; planned `packages/canvas-renderer/src/{viewport,connections}.tsx`
  Acceptance criteria: `bun run test:unit --filter canvas-viewport && bun run test:e2e -- --grep @viewport` proves world/screen math, pan/zoom anchoring, SVG hit paths and editable DOM rendering.
  QA scenarios: happy: pan/zoom and connect nodes without remounting editors; failure: extreme zoom/coordinates, transformed overlays and invalid endpoint connections remain bounded/non-mutating. Evidence `<attemptDir>/task-15-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(canvas): extract DOM SVG renderer`

- [ ] 16. Build unified text, image and video node shells and editor
  What to do / Must NOT do: Implement one node contract with title, prompt, selected model/template/params, current content, status, active task, bounded plugin data and modality renderer; click opens the editor with ordered direct-input list and drag reorder. Empty nodes generate; populated nodes regenerate in place. Text editing commits through commands. Do not merge prompt with result content or expose channel secrets.
  Parallelization: Wave 4 | Depends on: 14, 15, 74
  References: `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 36 and 51-53; `vendor/reference/infinite-canvas/web/src/components/canvas/{canvas-node-prompt-panel,canvas-node}.tsx`; planned `apps/web/src/features/canvas/nodes/`, `apps/web/src/features/canvas/editor/`
  Acceptance criteria: `bun run test:unit --filter core-nodes && bun run test:e2e -- --grep @node-editor` proves each modality, prompt/content separation, input order, Viewer read-only state and schema round-trip.
  QA scenarios: happy: create each empty node, edit prompt/params and reorder parents; failure: missing/hidden input, unsupported model params, oversized prompt and Viewer submit are surfaced without corrupting node state. Evidence `<attemptDir>/task-16-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(nodes): add unified multimodal node editor`

- [ ] 17. Implement image/video paginated history galleries and result actions
  What to do / Must NOT do: Model immutable result refs for image/video history, primary selection, pagination, preview/download, soft delete, restore and copy-history-as-new-node; retain successful history by default and reference-count assets. Text replaces current content without user-visible history. Do not expand galleries into unbounded off-canvas DOM or physically delete a referenced result.
  Parallelization: Wave 4 | Depends on: 9, 13, 14, 16, 57, 74
  References: `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 38, 49 and 64; `vendor/reference/infinite-canvas/web/src/components/canvas/canvas-node.tsx`; `vendor/reference/infinite-canvas/web/src/types/canvas.ts`; planned `apps/web/src/features/canvas/history/`
  Acceptance criteria: `bun run test:unit --filter node-history && bun run test:e2e -- --grep @media-history` proves pagination, primary switch, soft delete/restore, copy node, reference updates and text no-history behavior.
  QA scenarios: happy: generate several image/video results, switch primary and duplicate an old result; failure: delete primary, delete last visible item, concurrent primary changes and expired signed preview resolve deterministically/retry safely. Evidence `<attemptDir>/task-17-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(canvas): add media result galleries`

- [ ] 18. Build project workspace, multi-canvas navigation and shared libraries UI
  What to do / Must NOT do: Add project list/workspace, canvas switcher/create/rename/archive, role display, project asset/prompt libraries, organization snapshot browser, upload/import, canvas insertion and reference-aware hide/restore. Task 82 owns canvas duplication and task 79 owns members. Load only the active Y.Doc and preserve task 19's unsynced journal across switches. No public screen, canvas ACL or nested decorative card layout.
  Parallelization: Wave 4 | Depends on: 7, 9, 10, 11, 16, 17, 19, 74
  References: `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 45-50; `vendor/reference/infinite-canvas/web/src/pages/{canvas/index,assets/index}.tsx`; planned `apps/web/src/routes/projects/`, `apps/web/src/features/{projects,assets,prompts}/`
  Acceptance criteria: `bun run test:e2e -- --grep @project-workspace` on three browsers proves multiple independent canvases, shared references, project roles, organization snapshots and hide/restore behavior.
  QA scenarios: happy: create project/two canvases, reuse an asset/prompt and import an organization snapshot; failure: Viewer mutation, stale/deleted library item, cross-project URL and switching during unsynced edit do not lose or disclose data. Evidence `<attemptDir>/task-18-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(web): add multi-canvas project workspace`

- [ ] 19. Implement browser local persistence, cache and multi-tab leadership
  What to do / Must NOT do: Configure y-indexeddb per canvas, Dexie summaries/indexes/outbox/task/cache metadata, content-addressed Blob/thumbnail cache, persistent-storage request, quota estimates, LRU eviction that pins unsynced/referenced data, BroadcastChannel leader lease and takeover. Do not use a 400ms whole-project JSON save or duplicate active WebSockets per tab.
  Parallelization: Wave 4 | Depends on: 13, 15, 74
  References: `.omo/drafts/ai-infinite-canvas-platform.md` Findings 5 and Decisions 11 and 55; `vendor/reference/infinite-canvas/web/src/lib/localforage-storage.ts`; `vendor/reference/infinite-canvas/web/src/stores/canvas/use-canvas-store.ts`; planned `apps/web/src/cache/`
  Acceptance criteria: `bun run test:unit --filter web-cache && bun run test:e2e -- --grep @multitab` proves schema migration, leader failover, no duplicate connection, unsynced pinning and deterministic eviction.
  QA scenarios: happy: open same canvas in two tabs, kill leader and continue; failure: quota exceeded, private mode IndexedDB failure, crash during write and corrupted cache recover without dropping acknowledged edits. Evidence `<attemptDir>/task-19-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(web): add local-first cache and tab leadership`

- [ ] 20. Secure Hocuspocus connections with short-lived canvas tickets and ACL revocation
  What to do / Must NOT do: Add API ticket issuance bound to user/org/project/canvas/role/ACL version/nonce/expiry, Hocuspocus authentication, Viewer connection mode, nonce replay rejection, exact Origin and ACL-version revocation disconnect. Task 67 owns arbitrary update validation. Do not accept client-declared roles, long-lived query tokens or cache authorization beyond ACL version.
  Parallelization: Wave 5 | Depends on: 4, 5, 7, 13, 14, 74
  References: `.omo/drafts/ai-infinite-canvas-platform.md` Decision 54; Hocuspocus documentation pinned in `docs/dependency-provenance.md`; planned `apps/api/src/modules/collaboration/tickets.ts`, `apps/collab/src/authorization.ts`
  Acceptance criteria: `bun run test:integration --filter collab-auth` proves ticket purpose/expiry/single use, role enforcement, ACL version revocation, Origin checks and non-disclosing document lookup.
  QA scenarios: happy: Owner/Editor connect read-write and Viewer read-only; failure: replayed/expired/swapped ticket, removed member and Viewer update are rejected and active sockets close. Evidence `<attemptDir>/task-20-ai-infinite-canvas-platform.log`
  Commit: Y | `feat(collab): secure canvas websocket authorization`

- [ ] 21. Persist Yjs updates with verified snapshots, compaction and recovery
  What to do / Must NOT do: Implement append-only PostgreSQL-sequenced updates, per-canvas admission lock primitive used by task 67, ACK only after sequence commit, durable S3 snapshots with state vectors/checksums, single-flight compaction, graceful flush, idle unload and snapshot+tail recovery. Task 68 owns fanout. Do not ACK memory/Valkey-only state or delete a tail before verified snapshot.
  Parallelization: Wave 5 | Depends on: 3, 6, 13, 20, 74
  References: Fixed execution contracts > Collaboration, generation and GC consistency; `.omo/drafts/ai-infinite-canvas-platform.md` Findings 10 and 15; pinned Hocuspocus unload documentation; planned `apps/collab/src/{persistence,snapshot,compaction}.ts`, `packages/db/src/schema/canvas-documents.ts`
  Acceptance criteria: `bun run test:integration --filter collab-persistence` compares canonical documents and sequence/state-vector receipts after duplicate/reordered updates, crash before/after PostgreSQL commit/ACK, compaction and restart; checksum mismatch fails closed.
  QA scenarios: happy: snapshot then restore snapshot+tail byte-equivalent state; failure: S3 outage, DB rollback, corrupt snapshot, simultaneous compaction and SIGTERM preserve tail and report recoverable status. Evidence `<attemptDir>/task-21-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(collab): add durable Yjs persistence and compaction`

- [ ] 22. Add awareness/presence privacy, limits, throttling and backpressure
  What to do / Must NOT do: Implement ephemeral awareness for user display/color/cursor/selection/active node/tab, privacy filtering, disconnect expiry, per-user/project connections, unauthenticated queue limits, update/document/node/edge/string/depth/rate caps, active-doc limits and typed retryable overload errors. Never persist awareness or silently drop local updates.
  Parallelization: Wave 5 | Depends on: 5, 13, 20, 74
  References: `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 6 and 54; pinned Hocuspocus limits documentation; planned `apps/collab/src/{presence,limits,throttle}.ts`
  Acceptance criteria: `bun run test:integration --filter collab-limits` proves expiry/privacy, bounded messages, throttling recovery, document admission and no persistence of awareness in snapshot.
  QA scenarios: happy: two users see cursors/selections and expiry; failure: message flood, oversized update, connection storm, hidden field injection and over-capacity canvas receive controlled close/retry without affecting other canvases. Evidence `<attemptDir>/task-22-ai-infinite-canvas-platform.json`
  Commit: Y | `feat(collab): add presence and resource backpressure`

- [ ] 23. Connect browser Yjs providers, offline merge, reconnect and local-origin undo
  What to do / Must NOT do: Integrate y-indexeddb/Hocuspocus receipts with accepted base plus typed-intent journal. On rejection quarantine bad update and causal raw suffix, rebuild a fresh Y.Doc/client identity from canonical snapshot+tail, then re-execute precondition-valid intents into new update IDs/digests; raw no-intent bytes are export-only. Track local origins in bounded undo. Never raw-replay across a rejected client-clock gap.
  Parallelization: Wave 5 | Depends on: 14, 15, 19-22, 58, 67, 68, 74
  References: `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 6, 11 and 55; pinned Yjs offline documentation; planned `apps/web/src/features/collaboration/`
  Acceptance criteria: `bun run test:e2e -- --grep @offline-sync` proves convergence, receipts, local undo, rejection quarantine, fresh-client reset and intent re-execution/export; fixture invalid U1 then unrelated typed U2 re-executes U2 with new clocks while raw dependent suffix remains quarantined.
  QA scenarios: happy: accepted/pending intents reconnect and rebase; failure: invalid U1, dependent raw U1b, unrelated typed U2, ACL revocation and schema change quarantine non-replayable bytes, re-execute only valid intents and never silently bridge a clock gap. Evidence `<attemptDir>/task-23-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(collab): integrate offline browser synchronization`

- [ ] 24. Define durable project/task event cursors and collaborative node-lock status
  What to do / Must NOT do: Add sequence-numbered persisted project events and resume API for generation/asset/plugin/ACL status, map active job lease/operator to node UI, and broadcast through SSE/Hocuspocus without treating delivery as authority. Refetch on cursor gap; ACL-filter payloads. Do not write provider progress chatter into Y.Doc or let stale events set node content.
  Parallelization: Wave 5 | Depends on: 20, 21, 23, 74
  References: `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 51 and 53; planned `packages/contracts/src/project-event.ts`, `apps/api/src/modules/events/`, `apps/web/src/features/generation/node-lock.ts`
  Acceptance criteria: `bun run test:integration --filter project-events && bun run test:e2e -- --grep @node-lock` proves monotonic replay, gap refetch, role filtering, one visible operator and no stale state application.
  QA scenarios: happy: reconnect with Last-Event-ID and recover progress; failure: duplicate/out-of-order/late event, expired lease and unauthorized subscription never alter canonical node state. Evidence `<attemptDir>/task-24-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(events): add resumable project task events`

- [ ] 25. Build deterministic collaboration fault and load test infrastructure
  What to do / Must NOT do: Add controllable Hocuspocus/Valkey servers, fake time/IDs, two-plus Playwright contexts, partition/reorder/duplicate proxy, crash hooks and canonical Y.Doc/sequence/reference comparators. Cover refresh, leader death, ACL revocation, restart, compaction, raw-update attacks and reconnect storms. Task 76 owns release load profiles; do not accept screenshots or self-reported convergence without state artifacts.
  Parallelization: Wave 5 | Depends on: 20-24, 67, 68, 74
  References: `.omo/drafts/ai-infinite-canvas-platform.md` Decision 29; `vendor/reference/infinite-canvas/web/src/services/__tests__/app-sync-trash.test.ts`; planned `packages/testkit/src/collaboration/`, `tests/e2e/collaboration/`
  Acceptance criteria: `bun run test:e2e -- --grep @collaboration-faults` passes with byte-equivalent canonical exports, correlated receipts, equal acknowledged sequences/reference projections and deterministic cross-process crash/race traces.
  QA scenarios: happy: representative editors/canvases sustain baseline; failure: two individually valid concurrent edge updates that jointly cycle, partitions, duplicate updates, rejection/reset/replay, restart, encoded-state/tombstone limits and reconnect storm yield one serial decision, typed backpressure and no acknowledged loss. Evidence `<attemptDir>/task-25-ai-infinite-canvas-platform.zip`
  Commit: Y | `test(collab): add deterministic failure and load harness`

- [ ] 26. Implement administrator model channels, encrypted secrets and global domain policy
  What to do / Must NOT do: Add channels/models/capabilities, versioned envelope-encrypted credentials, master-key rotation, enable/revoke/test, exact hostname/subdomain/scheme/port policy, HTTPS-only default and admin audit. APIs return metadata only. Do not persist plaintext, log auth headers, accept channel hosts outside the global allowlist or allow ordinary users to configure channels.
  Parallelization: Wave 6 | Depends on: 3, 5, 8, 12, 74
  References: `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 8, 21 and 63; `vendor/reference/infinite-canvas/web/src/stores/use-config-store.ts`; planned `packages/db/src/schema/model-channels.ts`, `apps/api/src/modules/model-channels/`, `packages/config/src/crypto.ts`
  Acceptance criteria: `bun run test:integration --filter model-channels` proves encryption/rotation, redacted APIs/logs, allowlist binding, capability catalog and Admin-only lifecycle; secret scans return zero values.
  QA scenarios: happy: Admin creates/tests/rotates an HTTPS OpenAI-compatible channel; failure: Member access, plaintext export/log, disallowed host/port, revoked key and missing master-key version fail closed. Evidence `<attemptDir>/task-26-ai-infinite-canvas-platform.json`
  Commit: Y | `feat(gateway): add secure provider channels`

- [ ] 27. Define the versioned declarative request-template DSL and OpenAI presets
  What to do / Must NOT do: Create Zod schema/compiler for capability, typed inputs/params, bounded literal/input/binding/generated/response sources, fixed transforms, request/response mappings, retry/cost, schema/app compatibility and modes. Add immutable built-in OpenAI text/image/edit/video presets; clone-to-edit. Implement size-limited import/export without secrets, disabled review/diff/channel binding/test/activation. No JavaScript, eval, arbitrary URLs, unbounded loops/dynamic properties or unknown transforms.
  Parallelization: Wave 6 | Depends on: 2, 3, 26, 74
  References: `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 9, 20 and 22; `vendor/reference/infinite-canvas/web/src/services/api/{image,video}.ts`; planned `packages/template-dsl/src/`, `apps/api/src/modules/templates/`
  Acceptance criteria: `bun run test:unit --filter template-dsl && bun run test:integration --filter template-import` validates/fuzzes schema, deterministic compile, presets/fixtures, compatibility, review diff and secret-free round-trip.
  QA scenarios: happy: clone OpenAI preset, bind channel, test, export/import/review/activate; failure: executable expression, unknown source/transform, oversized/deep JSON, embedded secret/URL and incompatible schema remain rejected/disabled. Evidence `<attemptDir>/task-27-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(templates): add declarative provider DSL`

- [ ] 28. Build an SSRF-safe outbound HTTP executor and egress policy harness
  What to do / Must NOT do: Implement canonical URL parsing, HTTPS enforcement, exact allowlist, DNS resolve-and-connect pinning, IPv4/IPv6/mapped/alternate-number private/loopback/link-local/CGNAT/multicast/metadata rejection, redirect disabled-by-default/step revalidation, proxy bypass prevention, connect/total/read timeouts, response/event byte caps, MIME checks and sanitized errors. Add network-level egress deny where Compose supports it. Never validate hostname then reconnect by name.
  Parallelization: Wave 6 | Depends on: 6, 26, 27, 74
  References: Fixed execution contracts > Provider and media security; `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 21 and 65; OWASP SSRF guidance pinned in `docs/dependency-provenance.md`; planned `apps/worker/src/gateway/http/`, `packages/testkit/src/ssrf/`
  Acceptance criteria: `bun run test:security -- --suite ssrf` blocks the full alternate-address, DNS rebinding, redirect and metadata corpus while allowing pinned approved provider fixtures; no hang exceeds configured deadlines.
  QA scenarios: happy: approved HTTPS endpoint returns bounded stream; failure: `127.0.0.1`, `[::1]`, mapped IPv6, decimal/octal IP, private DNS, rebinding, metadata redirect, slowloris and oversized response fail with redacted typed errors. Evidence `<attemptDir>/task-28-ai-infinite-canvas-platform.json`
  Commit: Y | `feat(security): add SSRF-safe gateway executor`

- [ ] 29. Execute bounded JSON, form, multipart and SSE template transports
  What to do / Must NOT do: Implement pure JSON/form/multipart/SSE adapters over task 28 and task 60's durable request/event interfaces; stream S3 parts without buffering and parse fragmented UTF-8 SSE with byte/time/part caps. Do not define persistence here, buffer media, trust content type, write deltas to Yjs or let client disconnect own completion.
  Parallelization: Wave 7 | Depends on: 27, 28, 60, 61, 74
  References: `vendor/reference/infinite-canvas/web/src/services/api/{image,video}.ts`; planned `apps/worker/src/gateway/transports/`, `apps/api/src/modules/generation/events.ts`
  Acceptance criteria: `bun run test:integration --filter gateway-transports` passes OpenAI-compatible JSON/base64/URL, multipart and fragmented SSE fixtures with byte/time/part limits and cursor replay.
  QA scenarios: happy: stream text and upload references directly from MinIO; failure: malformed UTF-8/JSON, missing `[DONE]`, mid-stream disconnect, overlarge event/file, wrong MIME and client disconnect preserve durable terminal/error state. Evidence `<attemptDir>/task-29-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(gateway): add synchronous and streaming transports`

- [ ] 30. Implement create-poll and signed Webhook template modes
  What to do / Must NOT do: Implement create/poll/cancel and webhook adapters over task 60 records using only HMAC-SHA256 or Ed25519 over template-declared canonical raw bytes, constant-time verification, 5-minute skew, unique event ID, fixed body/rate/time limits and durable callback insert before response. Task 61 owns ambiguity. Do not busy-poll, accept other/unsigned algorithms or let payloads select jobs/URLs.
  Parallelization: Wave 7 | Depends on: 27-29, 60, 61, 74
  References: `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 20 and 23; `vendor/reference/infinite-canvas/web/src/services/api/video.ts`; planned `apps/worker/src/gateway/{poll,webhook}.ts`, `apps/api/src/modules/provider-webhooks/`
  Acceptance criteria: `bun run test:integration --filter poll-webhook && bun run test:security -- --suite webhook` proves terminal/retry/deadline/cancel and valid/invalid/rotated/replayed/duplicate callbacks idempotently.
  QA scenarios: happy: create video, poll then complete and process signed callback; failure: stale/bad signature, duplicate event, unknown job, payload substitution, poll timeout and callback/poll race yield one terminal logical result. Evidence `<attemptDir>/task-30-ai-infinite-canvas-platform.json`
  Commit: Y | `feat(gateway): add polling and signed webhooks`

- [ ] 31. Normalize provider outputs into private immutable S3 assets
  What to do / Must NOT do: Normalize text/image/video from typed provenance: bounded inline bytes from tasks 29/30, remote byte streams only from task 62. Sniff/checksum, enforce all per-frame/cumulative/probe limits in killed subprocess, invoke constrained malware hook and write task-9-compatible immutable versions with sanitized metadata. JSON remains internal metadata; no audio/JSON core asset or independent fetch.
  Parallelization: Wave 7 | Depends on: 8, 9, 28-30, 60-62, 74
  References: Fixed execution contracts > Provider and media security; `vendor/reference/infinite-canvas/web/src/services/api/{image,video}.ts`; planned `apps/worker/src/gateway/output/`, `packages/media/src/provider-input.ts`
  Acceptance criteria: `bun run test:integration --filter output-ingestion` proves inline sync/SSE/poll/webhook bytes and remote task-62 streams, private versions/checksums, every default/hard media/probe boundary and idempotent ingestion without preview assertions.
  QA scenarios: happy: ingest task-29 base64 image, task-30 callback text and task-62 remote video; failure: untyped URL/bytes, cumulative decode/probe cap, audio/JSON asset, HTML masquerade, redirect, checksum mismatch and duplicate finalize quarantine safely. Evidence `<attemptDir>/task-31-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(gateway): normalize outputs into S3 assets`

- [ ] 32. Build administrator channel, domain and template management UI
  What to do / Must NOT do: Add protected admin routes to list/create/test/rotate/revoke channels, manage global domains, browse built-in presets, edit declarative templates with schema help, import/export, review diff, bind models/channels, run low-cost fixtures, activate/disable/version rollback and view redacted errors. Never render or return credential plaintext, enable imports automatically or allow unsupported code fields.
  Parallelization: Wave 7 | Depends on: 5, 26-31, 74
  References: `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 7, 9, 21, 22 and 27; `vendor/reference/infinite-canvas/web/src/components/layout/channel-editor-drawer.tsx`; planned `apps/web/src/routes/admin/{channels,templates,domains}/`
  Acceptance criteria: `bun run test:e2e -- --grep @admin-models` proves Admin lifecycle and audit; Member/Owner routes/API deny access; accessibility scan has zero serious/critical issues.
  QA scenarios: happy: create channel, review imported template, test and activate; failure: secret appears nowhere in DOM/network trace/export, unsafe host/template cannot activate and revoked version disappears from user model catalog. Evidence `<attemptDir>/task-32-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(admin): add model channel and template management`

- [ ] 33. Implement generation admission and transactional job creation
  What to do / Must NOT do: Use task 69's server-derived immutable snapshot and task 60's schema/state machine to enforce unique `(org,idempotencyKey)`, request hash, one active `(canvas,node)`, quota reservation, revision/input hash and lease/fencing. Commit request+reservation+dispatch outbox atomically; external calls occur after commit. Do not accept client-substituted inputs or redefine transport persistence.
  Parallelization: Wave 7 | Depends on: 3, 5, 12, 14, 26, 27, 31, 60, 69, 74
  References: Fixed execution contracts > Collaboration, generation and GC consistency; `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 51-53 and 56; planned `apps/api/src/modules/generation/submit.ts`, `packages/jobs/src/admission.ts`
  Acceptance criteria: `bun run test:integration --filter generation-admission` proves canonical-snapshot binding, concurrent idempotency, same-key/different-hash 409, one active node and atomic reservation/outbox rollback.
  QA scenarios: happy: submit request and return existing record on exact retry; failure: concurrent runs, DB failure after reservation, stale revision/input, duplicate key mismatch and unauthorized role create no duplicate provider work. Evidence `<attemptDir>/task-33-ai-infinite-canvas-platform.json`
  Commit: Y | `feat(jobs): add durable generation state machine`

- [ ] 34. Add BullMQ outbox dispatch, worker leases, recovery and Valkey production policy
  What to do / Must NOT do: Dispatch pending outbox rows to ID-only BullMQ payloads, claim/renew/release PostgreSQL leases, reconcile queued/running/expired jobs, classify retryable provider failures, enforce provider/global rate limits, graceful drain/stalled recovery and bounded completed/failed retention. Configure Valkey AOF and `noeviction`. Queue loss/restart must rebuild from DB. Never include prompt/template/media/secret in queue or blindly retry ambiguous billable submissions.
  Parallelization: Wave 7 | Depends on: 6, 33, 61, 74
  References: `.omo/drafts/ai-infinite-canvas-platform.md` Findings 17 and Decision 56; pinned BullMQ production documentation; planned `apps/worker/src/{dispatcher,processor,reconciler}.ts`, `packages/jobs/src/queue.ts`
  Acceptance criteria: `bun run test:integration --filter worker-recovery` proves outbox replay, Valkey flush/restart, lease expiry/takeover, graceful SIGTERM, provider ambiguity reconciliation and bounded retention.
  QA scenarios: happy: dispatch/process/settle then restart cleanly; failure: crash before/after provider acceptance/result upload/DB commit, 429 Retry-After, Valkey outage and stalled lock converge to one logical request/result. Evidence `<attemptDir>/task-34-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(worker): add recoverable BullMQ execution`

- [ ] 35. Enforce hard generation/storage quotas and versioned cost settlement
  What to do / Must NOT do: At admission, evaluate organization/project/user concurrency/call/storage/cost policy, estimate with versioned channel price/exchange rate in integer micros, reserve atomically and settle provider-reported/fallback actual usage once per logical job. Expose denial/remaining quota and audited Admin override. Do not represent provider retry count as additional internal charges, use floats or retry quota failures.
  Parallelization: Wave 8 | Depends on: 12, 33, 34, 74
  References: `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 52 and 63; Fixed execution contracts > Provider and media security; planned `packages/jobs/src/{quota,cost}.ts`, `apps/api/src/modules/generation/quota.ts`
  Acceptance criteria: `bun run test:unit --filter generation-cost && bun run test:integration --filter hard-quotas` proves precedence, concurrent reservations, currency/rate versions, retry settlement and overrides.
  QA scenarios: happy: reserve/settle below quota and show cost; failure: two requests race at boundary, price/rate changes mid-job, duplicate callback and override without reason never exceed/double-charge. Evidence `<attemptDir>/task-35-ai-infinite-canvas-platform.json`
  Commit: Y | `feat(quotas): enforce generation budgets`

- [ ] 36. Implement cancellation, replacement and late-result recovery semantics
  What to do / Must NOT do: Persist cancel request, enqueue provider cancel when template supports it, check before call/poll/finalize, retain operation IDs, fence completion by active job/token/node revision/input hash, mark stale/deleted/late output recoverable without recreating node, and expose authorized recover/purge. Disconnect never cancels. Do not turn succeeded into cancelled or overwrite newer node content.
  Parallelization: Wave 8 | Depends on: 24, 31, 33, 34, 61, 70, 74
  References: `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 51 and 53; planned `packages/jobs/src/cancellation.ts`, `apps/worker/src/finalize.ts`, `apps/api/src/modules/generation/recovery.ts`
  Acceptance criteria: `bun run test:integration --filter generation-cancel-late` covers cancel at every state, provider-no-cancel, delete/recreate node, lease loss and explicit recovery with one valid writeback.
  QA scenarios: happy: cancel poll task and recover a paid late image manually; failure: old task completes after new task/delete, duplicate cancel/finalize and offline client reconnect never resurrect/overwrite. Evidence `<attemptDir>/task-36-ai-infinite-canvas-platform.json`
  Commit: Y | `feat(jobs): add cancellation and late recovery`

- [ ] 37. Integrate streaming text generation with collaborative nodes
  What to do / Must NOT do: From the node editor request task 69's server-derived direct-parent snapshot, show the server lock/operator, consume durable SSE cursors and render bounded transient deltas; terminal text is applied exactly once through task 70's writeback command. Reload/reconnect resumes and text has no visible history. Do not persist every token to Yjs, trust client input snapshots or let local abort imply provider cancellation.
  Parallelization: Wave 8 | Depends on: 16, 23, 24, 29, 33-36, 69, 70, 74
  References: `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 13, 17 and 38; `vendor/reference/infinite-canvas/web/src/services/api/image.ts`; planned `apps/web/src/features/generation/text/`, `apps/api/src/modules/generation/text.ts`
  Acceptance criteria: `bun run test:e2e -- --grep @text-generation` proves Owner/Editor stream, all collaborators see lock/final, refresh/reconnect resume, text replacement/no gallery and quota/error states.
  QA scenarios: happy: stream final text across two users; failure: stream disconnect/malformed event, concurrent run, node edit/delete, Viewer action and stale final event do not corrupt current content. Evidence `<attemptDir>/task-37-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(generation): integrate collaborative text streaming`

- [ ] 38. Integrate image/video jobs, media history and project assets
  What to do / Must NOT do: Request task 69's server-derived direct-parent media/text refs, issue task 57 provider URLs only at dispatch, show durable status, ingest task 31 assets and append history/select primary through task 70 writeback commands. Support retry/delete/copy/library insertion while preserving successful referenced history. Do not use provider/blob URLs as identity or write client-substituted references.
  Parallelization: Wave 8 | Depends on: 9, 17, 18, 23, 24, 31, 33-36, 57, 69, 70, 74
  References: `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 38, 51 and 53; `vendor/reference/infinite-canvas/web/src/components/canvas/{canvas-node-generation,canvas-node}.tsx`; planned `apps/web/src/features/generation/media/`
  Acceptance criteria: `bun run test:e2e -- --grep @media-generation` proves image/video submit/status/result/gallery/primary/delete/copy/retry across collaborators and refresh/offline reconnect.
  QA scenarios: happy: generate multiple images and one video then manage history; failure: input URL expiry/renewal, partial batch failure, provider timeout, node deletion, stale job and S3 failure preserve recoverable task/assets without invalid refs. Evidence `<attemptDir>/task-38-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(generation): integrate media jobs and histories`

- [ ] 39. Create fake providers and end-to-end gateway fault/security contract suites
  What to do / Must NOT do: Implement deterministic fixture server for JSON/form/multipart/SSE fragmentation/poll/webhook/base64/URL, idempotency, 4xx/429/5xx, ambiguity, slow/oversize/malformed output, signature rotation and crashes. Run full submit-to-canvas tests with PostgreSQL/Valkey/MinIO/Hocuspocus. Do not count mocked unit calls as provider/queue evidence.
  Parallelization: Wave 8 | Depends on: 25, 28-38, 60-62, 69, 70, 74
  References: Fixed execution contracts > Provider and media security; `.omo/drafts/ai-infinite-canvas-platform.md` Decision 29; planned `packages/testkit/src/provider/`, `tests/integration/gateway/`, `tests/e2e/generation/`
  Acceptance criteria: `bun run test:security -- --suite gateway && bun run test:integration --filter generation-faults && bun run test:e2e -- --grep @gateway-contract` passes with one logical internal settlement/result; providers declaring idempotency/reconciliation prove one operation, while `none` fixtures prove `manual_reconciliation_required` without retry.
  QA scenarios: happy: every template mode reaches a normalized result; failure: crashes at each side-effect/writeback boundary, ambiguous timeout, duplicate webhook, SSRF corpus, secret scan and quota race converge to an explicit durable state without unsupported exactly-once claims. Evidence `<attemptDir>/task-39-ai-infinite-canvas-platform.zip`
  Commit: Y | `test(gateway): add provider contract and fault suites`

- [ ] 40. Store verified plugin artifacts and organization trust records
  What to do / Must NOT do: Build immutable S3 artifact/version records, globally namespaced plugin/node IDs, app/API compatibility, organization publisher trust store and key rotation/revocation around task 63's canonical verifier. Do not parse archives differently here, accept mutable URLs, unsigned artifacts, install scripts or server entrypoints.
  Parallelization: Wave 9 | Depends on: 5, 7, 8, 27, 63, 74
  References: `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 39-44 and 58; `vendor/reference/infinite-canvas/web/src/{types/canvas-plugin,lib/canvas/plugin-registry}.ts`; planned `packages/db/src/schema/plugins.ts`, `apps/api/src/modules/plugins/registry.ts`
  Acceptance criteria: `bun run test:integration --filter plugin-registry` proves immutable artifact import after task 63 verification, compatibility/ID uniqueness, key lifecycle and organization authorization.
  QA scenarios: happy: verify/import a signed package and immutable registry version; failure: tampered bytes, wrong/revoked key, zip bomb/traversal, mutable URL, missing license/SBOM, duplicate type and server code are rejected/quarantined. Evidence `<attemptDir>/task-40-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(plugins): define signed package registry`

- [ ] 41. Build administrator plugin review, install, update, revoke and rollback UI
  What to do / Must NOT do: Add protected Admin workflow to import, verify, statically inspect manifest/license/capability/schema/version diff, display unavoidable full-page/current-user trust warning, store disabled, invoke task 64's isolated fixture runner when requested, approve, revoke, stage updates and rollback. Never execute unapproved code on the production origin, claim sandboxing, auto-enable/update or let non-Admin approve.
  Parallelization: Wave 9 | Depends on: 32, 40, 64, 74
  References: Fixed execution contracts > Trusted plugin protocol; `vendor/reference/infinite-canvas/web/src/components/canvas/canvas-plugin-manager-modal.tsx`; planned `apps/web/src/routes/admin/plugins/`, `apps/api/src/modules/plugins/admin.ts`
  Acceptance criteria: `bun run test:e2e -- --grep @admin-plugins` proves review/approval/revocation/update/rollback, full-trust acknowledgment, immutable audit and role denial.
  QA scenarios: happy: Admin approves v1, stages v2 then rolls back; failure: Member route/API, unsigned/digest-mismatch/incompatible package and unacknowledged trust warning cannot activate. Evidence `<attemptDir>/task-41-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(admin): add trusted plugin lifecycle`

- [ ] 42. Implement project plugin enablement and exact-version collaboration pinning
  What to do / Must NOT do: Let project Owner enable/disable only organization-approved exact versions, publish project plugin catalog/version to clients, require all editors to load matching digest before editing plugin nodes, and react to organization revocation. Viewer may render but not enable. Do not allow personal plugin sets, floating ranges or mixed versions in one project.
  Parallelization: Wave 9 | Depends on: 5, 7, 40, 41, 74
  References: `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 43-44; `vendor/reference/infinite-canvas/web/src/stores/canvas/use-plugin-store.ts`; planned `apps/api/src/modules/plugins/project.ts`, `apps/web/src/features/plugins/project-plugins.tsx`
  Acceptance criteria: `bun run test:integration --filter project-plugins && bun run test:e2e -- --grep @plugin-pinning` proves Owner/Admin matrix, exact digest consistency, revocation disconnect/read-only fallback and project isolation.
  QA scenarios: happy: Owner enables approved v1 and two collaborators render same definition; failure: Editor enables, stale/missing/different digest edits, revoked plugin and cross-project catalog access fail safely. Evidence `<attemptDir>/task-42-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(plugins): pin trusted versions per project`

- [ ] 43. Define the typed trusted-plugin SDK contract
  What to do / Must NOT do: Adapt reviewed reference types into `packages/canvas-sdk`: React singleton, node definitions, host-owned shell/panel/toolbar/resource output, typed command dispatch, read-only graph view, gateway task handle, asset picker/upload, namespaced quota storage and lifecycle hooks. Capability declarations are compatibility/audit metadata only. Task 65 owns loading/runtime behavior. Do not intentionally expose provider secrets, Y.Doc/store internals or a privileged Admin API.
  Parallelization: Wave 10 | Depends on: 14, 16, 27, 40, 42, 63, 74
  References: Fixed execution contracts > Trusted plugin protocol; `vendor/reference/infinite-canvas/web/src/types/canvas-plugin.ts`; `vendor/reference/infinite-canvas/plugins/canvas/sdk/README.md`; planned `packages/canvas-sdk/src/{types,host,storage}.ts`
  Acceptance criteria: `bun run test:unit --filter canvas-sdk-contract` proves type compatibility, bounded pluginData, command/gateway/asset/storage delegation and no secret/store/Y.Doc fields in the SDK surface.
  QA scenarios: happy: fixture typechecks a custom node and delegated model call; failure: unknown capability, raw Yjs mutation API, unbounded storage, Admin-only call and provider-secret type are absent/rejected. Evidence `<attemptDir>/task-43-ai-infinite-canvas-platform.json`
  Commit: Y | `feat(plugins): define trusted browser SDK`

- [ ] 44. Preserve missing, revoked and future plugin nodes read-only
  What to do / Must NOT do: Store pluginId/version/schemaVersion and render unavailable definitions as host-owned read-only cards preserving bounded JSON/resource refs. Differential validation permits byte-equivalent preservation and unrelated core edits, rejects creation/modification/new refs, and rejects generation whose direct parent is unavailable. Export remains authorized. Do not execute code or discard unknown data.
  Parallelization: Wave 10 | Depends on: 13, 40-43, 58, 74
  References: `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 43-44; `vendor/reference/infinite-canvas/web/src/{lib/canvas/node-registry,components/canvas/canvas-node}.tsx`; planned `apps/web/src/features/plugins/fallback/`
  Acceptance criteria: `bun run test:e2e -- --grep @plugin-fallback` proves byte-equivalent preservation/export, no code execution, unrelated core edit/generation availability and typed rejection of unavailable-node mutation/direct-parent generation.
  QA scenarios: happy: edit/run an unrelated core node and export while unavailable node bytes stay equal; failure: create/modify/reference unavailable node, use it as direct generation parent, malformed data or reinstall mismatch never silently changes preserved data. Evidence `<attemptDir>/task-44-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(plugins): preserve unavailable plugin nodes`

- [ ] 45. Create plugin conformance, supply-chain and collaboration E2E suites
  What to do / Must NOT do: Ship signed fixture publisher/plugins for normal lifecycle, type collision, cleanup leak, migration failure, data bounds and malicious same-origin behavior; test registry/import/review/pin/load/disable/revoke/update/rollback across users and offline reconnect. Scan artifacts/SBOM/licenses and assert mutable/unsigned URLs cannot load. Do not claim prevention of actions available to fully trusted same-origin code; instead verify explicit trust disclosure, backend authz and secret non-disclosure.
  Parallelization: Wave 10 | Depends on: 40-44, 63-66, 74
  References: Fixed execution contracts > Trusted plugin protocol; `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 39-44 and 58; planned `packages/testkit/src/plugins/`, `tests/e2e/plugins/`, `tests/security/plugin-supply-chain.test.ts`
  Acceptance criteria: `bun run test:security -- --suite plugins && bun run test:e2e -- --grep @plugins` passes signature/digest/SBOM/license, RBAC, fixed-version collaboration, migration/rollback and trust-boundary assertions.
  QA scenarios: happy: full approved lifecycle across two collaborators; failure: compromised update, revoked key, digest drift, missing plugin and offline old version fail after renewed contact; a malicious approved plugin may act with the current user's page/API authority, while provider secrets remain server-only and backend RBAC remains authoritative. Evidence `<attemptDir>/task-45-ai-infinite-canvas-platform.zip`
  Commit: Y | `test(plugins): add conformance and supply-chain suites`

- [ ] 46. Build the protected operations overview and capacity dashboard
  What to do / Must NOT do: In the same Web app admin routes, add overview for users/projects/canvases/active collaborators, PostgreSQL/Valkey/S3 capacity, object/media growth, queue age/depth/rates, provider/channel health, generation outcomes/cost/quota and backup status. APIs aggregate bounded metrics with caching and role/audit checks. Do not expose prompts/provider payloads/secrets, create a separate admin app or run expensive full-table/S3 scans per request.
  Parallelization: Wave 11 | Depends on: 12, 32, 35, 41, 74
  References: `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 7 and 27; planned `apps/api/src/modules/admin/overview/`, `apps/web/src/routes/admin/overview/`
  Acceptance criteria: `bun run test:integration --filter admin-overview && bun run test:e2e -- --grep @admin-overview` proves accurate fixture aggregates, redaction, Admin-only access, bounded query plans and responsive desktop/mobile layout.
  QA scenarios: happy: view realistic capacity/queue/provider metrics; failure: Member access, empty/degraded dependency, high-cardinality dataset and stale cache show safe status without leakage or unbounded query. Evidence `<attemptDir>/task-46-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(admin): add operations and capacity overview`

- [ ] 47. Add administrator account, role, session and OIDC operations
  What to do / Must NOT do: Build Admin UI/APIs to create/disable/unlock users, assign global role, inspect memberships, revoke sessions, reset local credentials and review/configure task 56 OIDC identities/providers. Task 79 owns invitations and project-member mutation UI. Preserve last Admin/Owner invariants. Do not impersonate by default, reveal secrets or auto-link email.
  Parallelization: Wave 11 | Depends on: 4, 5, 46, 56, 57, 74
  References: `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 14, 15, 60 and 61; planned `apps/api/src/modules/admin/users/`, `apps/web/src/routes/admin/{users,oidc,sessions}/`
  Acceptance criteria: `bun run test:e2e -- --grep @admin-users` proves lifecycle, session revocation, role invariants, OIDC approval and denial for all non-Admins with accessibility checks.
  QA scenarios: happy: disable user and immediately revoke REST/WS/job/new-S3-signing access; failure: remove last Admin/Owner, approve mismatched OIDC identity, reuse revoked session and expose secret fields are prevented/audited, and any earlier media URL expires within its recorded bound. Evidence `<attemptDir>/task-47-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(admin): add identity and session operations`

- [ ] 48. Implement retention preview, trash/restore and reference-safe garbage collection
  What to do / Must NOT do: Add Admin retention editor and mark/sweep execution over task 71's sequence-bound reference index. Preview returns a signed versioned token containing policy/projector/backup-hold/candidate hashes; execution transactionally revalidates, aborts on drift, tombstones then idempotently deletes S3 and reports released bytes. Do not promise equality without token revalidation or delete on client scan/age alone.
  Parallelization: Wave 12 | Depends on: 8, 10-12, 31, 38, 46, 71, 74
  References: Fixed execution contracts > Collaboration, generation and GC consistency; `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 26, 49 and 64; `vendor/reference/infinite-canvas/web/src/services/image-storage.ts`; planned `apps/worker/src/retention/`, `apps/api/src/modules/admin/retention/`, `apps/web/src/routes/admin/storage/`
  Acceptance criteria: `bun run test:integration --filter retention-gc && bun run test:e2e -- --grep @retention` proves revalidated-token equality, abort-on-drift, all reference/hold classes, restore window, idempotent S3 retry and capacity reconciliation.
  QA scenarios: happy: preview then execute unchanged candidates and restore inside window; failure: concurrent publish/edit/restore/job/writeback/backup changes a token and aborts, while S3 outage/rerun leaves auditable recoverable tombstones. Evidence `<attemptDir>/task-48-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(retention): add reference-safe garbage collection`

- [ ] 49. Build the protected audit explorer and resumable export
  What to do / Must NOT do: Build filtered/paginated Admin explorer and resumable streaming export over task 78's immutable/redacted integrity records, with stable cursors and configured retention visibility. Do not define a second writer, record full prompts/signed URLs or permit user edits/deletes.
  Parallelization: Wave 12 | Depends on: 5, 41, 46, 78, 74
  References: `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 26-27; planned `apps/api/src/modules/admin/audit/`, `apps/web/src/routes/admin/audit/`
  Acceptance criteria: `bun run test:integration --filter audit-export && bun run test:e2e -- --grep @audit` proves filters, stable cursor/resume, redaction display and integrity checkpoint verification.
  QA scenarios: happy: trace and export a user/channel/plugin/job/GC lifecycle; failure: Member access, export disconnect, secret/full-prompt fixture and broken integrity checkpoint fail or redact visibly. Evidence `<attemptDir>/task-49-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(audit): add immutable admin audit explorer`

- [ ] 50. Add observability, health, resource limits and backpressure controls
  What to do / Must NOT do: Instrument OpenTelemetry traces/metrics/log correlation and Pino redaction for API/collab/worker/storage/DB/Valkey/provider; add readiness/liveness/dependency state, event-loop/RSS/active-doc/update lag, pool waits, queue age/retries, S3 throughput/capacity, provider latency/cost and GC/backup metrics. Configure Collector memory limiter, bounded Prometheus labels/retention, Compose limits, alerts at RAM/Valkey 70%, disk 70/80%, queue age and controlled admission/backpressure. Do not put IDs/prompts/URLs in metrics or let observability outage block work.
  Parallelization: Wave 13 | Depends on: 6, 21-25, 34, 39, 45, 57, 68, 70, 71, 78, 74
  References: `.omo/drafts/ai-infinite-canvas-platform.md` Findings 14-18 and Decisions 33-35; pinned OpenTelemetry documentation; planned `packages/observability/`, `deploy/observability/`, `apps/*/src/health/`
  Acceptance criteria: `bun run test:integration --filter observability && bun run test:load -- --scenario backpressure` proves correlated/redacted telemetry, bounded cardinality/memory, health transitions and typed overload without acknowledged loss.
  QA scenarios: happy: dashboard/alerts reflect injected load/dependency recovery; failure: exporter down, DB/Valkey/S3 slow, memory/doc/queue/disk thresholds and log-secret corpus remain bounded/redacted. Evidence `<attemptDir>/task-50-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(ops): add observability and backpressure`

- [ ] 51. Implement encrypted off-host backup and clean-host restore drills
  What to do / Must NOT do: Operate task 72's daily full epochs, continuous WAL and hourly S3 deltas off-host, enforce stale alarms/retention, reconstruct BullMQ from DB and automate isolated operator-CLI restore. Qualify the fixed 100-GiB DB+500-GiB S3 dataset at >=40 MiB/s against 4.5h transfer, 1.5h replay, 1h verify, 1h cutover. Do not certify slower/larger profiles without measured proportional resources.
  Parallelization: Wave 13 | Depends on: 3, 6, 8, 21, 48, 50, 72, 78, 74
  References: Fixed execution contracts > Backup, management and release gates; `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 34 and 62; planned `deploy/backup/`, `scripts/{backup,restore,verify-backup}.ts`, `tests/restore/`
  Acceptance criteria: `bun run test:restore -- --epoch-id fixture-standard-001` verifies the immutable 600-GiB manifest, bandwidth/environment receipt and each time segment, reconstructs queues and validates all domain/Yjs/S3/audit checksums with RPO <24h/RTO <=8h.
  QA scenarios: happy: recover after a missed full epoch using WAL/deltas and finish each segment on budget; failure: throughput <40 MiB/s, stale WAL/delta, missing object, corrupt archive, wrong historical key, interrupted backup and stale outbox block certification/cutover. Evidence `<attemptDir>/task-51-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(backup): add encrypted restore-tested backups`

- [ ] 52. Complete WCAG 2.2 AA canvas interaction accessibility
  What to do / Must NOT do: Make canvas nodes semantic/focusable, add keyboard spatial/list navigation and create/edit/connect/reorder/delete/duplicate/history actions, accessible incoming-edge list, focus restoration, generation/collaboration live regions, reduced motion, 200% zoom/reflow, visible focus/contrast and Viewer disabled semantics. Task 75 owns non-canvas routes. Do not rely on hover/color/pointer/SVG stroke.
  Parallelization: Wave 14 | Depends on: 15-18, 25, 37-39, 45, 47-49, 59, 65, 83, 74
  References: `.omo/drafts/ai-infinite-canvas-platform.md` Decision 29; `vendor/reference/infinite-canvas/web/src/components/canvas/canvas-node.tsx`; planned `packages/canvas-renderer/src/accessibility.ts`, `tests/e2e/accessibility/canvas.spec.ts`
  Acceptance criteria: `bun run test:e2e -- --grep @canvas-a11y && bun run test:a11y -- --scope canvas` on three engines reports zero WCAG 2.2 A/AA violations at any axe severity and passes all manual-rule keyboard/focus/zoom assertions.
  QA scenarios: happy: complete node/generation/history/plugin canvas paths without pointer; failure: errors announce once, focus restores, and zoom/reduced-motion/long CJK labels do not overlap or clip. Evidence `<attemptDir>/task-52-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(a11y): make canvas interactions WCAG compliant`

- [ ] 53. Prove performance and single-server capacity budgets under representative load
  What to do / Must NOT do: Execute task 76's already committed small/standard/heavy profiles against spatial culling, galleries, active docs/editors, reconnect, API/DB, worker/provider/S3, GC/backup and observability; publish measured capacity/externalization guidance. Do not redefine budgets while tuning, present estimates as guarantees or raise unbounded concurrency/connections/memory.
  Parallelization: Wave 14 | Depends on: 25, 39, 45, 50, 51, 59, 76, 74
  References: Fixed execution contracts > Backup, management and release gates; `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 33-35; pinned PostgreSQL/BullMQ docs; planned `tests/load/`, `docs/operations/capacity.md`
  Acceptance criteria: `bun run test:load -- --profile standard` produces a machine-readable report meeting every frozen p95/RSS/disk/queue threshold with at least 25% headroom, no acknowledged edit/job loss and an actionable sizing table.
  QA scenarios: happy: standard collaboration/media workload stays within budgets; failure: large doc, slow S3, queue backlog, disk 70/80/90%, reconnect storm and memory cap trigger controlled backpressure/alerts rather than cascade failure. Evidence `<attemptDir>/task-53-ai-infinite-canvas-platform.zip`
  Commit: Y | `perf(platform): enforce capacity and load budgets`

- [ ] 54. Finalize release automation, operator documentation, upgrades and compliance artifacts
  What to do / Must NOT do: Integrate task 77's immutable release/security/provenance pipeline with schema/plugin/template compatibility gates and operator architecture, install, upgrade/rollback, secret rotation, capacity, backup/restore and incident runbooks. Verify clean install and supported upgrade fixture. Do not release on grep-only evidence, skip gates or overwrite user volumes/config.
  Parallelization: Wave 14 | Depends on: 1-53, 55-83
  References: Fixed execution contracts; `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 4, 24, 34, 59 and 62; `vendor/reference/infinite-canvas/LICENSE`; planned `docs/{architecture,operations,security,licenses}/`, `CHANGELOG.md`
  Acceptance criteria: `bun run release:verify` runs all checks from an isolated clean clone, verifies task 77 artifacts and validates operator runbooks against digest-locked Compose.
  QA scenarios: happy: clean install, prior-version fixture upgrade, rollback and source retrieval; failure: incompatible DB/plugin/template, missing notice/source, vulnerable/forbidden license, corrupt backup/image and dirty broad staging block release with no data mutation. Evidence `<attemptDir>/task-54-ai-infinite-canvas-platform.zip`
  Commit: Y | `chore(release): add verified deployment and compliance gates`

- [x] 55. Vendor the pinned canvas reference with license provenance
  What to do / Must NOT do: Fetch only `https://github.com/Xonline-Tech/infinite-canvas.git@d58b989c4f7e21a313e4eeddb93a9702c21520af`, verify commit/tree/blob identities, copy only files needed by later references into `vendor/reference/infinite-canvas/`, and record source path/blob SHA-256/license/copyright/destination/modification in `THIRD_PARTY.yml`. Do not copy from any developer-local checkout, include unrelated reference code or lose AGPL notices.
  Parallelization: Wave 1 | Depends on: 1, 74
  References: Fixed execution contracts > Reproducible source and toolchain; reference `LICENSE` at the pinned commit; planned `vendor/reference/infinite-canvas/`, `THIRD_PARTY.yml`, `scripts/verify-third-party.ts`
  Acceptance criteria: `bun run third-party:verify` performs a clean network fetch into a temporary directory, matches every vendored blob/source/license entry and proves no unlisted file or dirty-local byte entered the repository.
  QA scenarios: happy: re-fetch and reproduce the vendor manifest byte-for-byte; failure: changed commit/blob, missing notice, unexpected file, modified source without declaration and injected dirty-local fixture each fail. Evidence `<attemptDir>/task-55-ai-infinite-canvas-platform.json`
  Commit: Y | `chore(legal): pin canvas reference provenance`

- [ ] 56. Implement optional OIDC providers and explicit account linking
  What to do / Must NOT do: Add versioned envelope-encrypted OIDC provider secrets, exact redirect/origin validation, Admin enable/test/disable, logged-in user linking or Admin-reviewed pending link, unlink and audit events. Never auto-link by email, expose provider secrets or make an unlinked/first OIDC login Admin.
  Parallelization: Wave 11 | Depends on: 4, 5, 74
  References: `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 14 and 61; Better Auth `v1.6.23` pinned docs; planned `packages/auth/src/oidc/`, `apps/api/src/modules/auth/oidc/`
  Acceptance criteria: `bun run test:integration --filter auth-oidc` proves encrypted secret rotation, exact callback state/nonce/PKCE, explicit link/unlink/Admin approval and immediate provider/session revocation.
  QA scenarios: happy: link a signed-in local account then authenticate via OIDC; failure: same-email auto-link, callback substitution, stale state, disabled provider, mismatched issuer and first-login escalation all fail closed. Evidence `<attemptDir>/task-56-ai-infinite-canvas-platform.json`
  Commit: Y | `feat(auth): add explicit OIDC account linking`

- [ ] 57. Enforce cookieless media delivery and bounded URL revocation
  What to do / Must NOT do: Configure separate cookieless origin with the fixed seven-type inline preview allowlist, restrictive CORS/CSP and `nosniff`; force every other MIME attachment. Issue browser URLs 60s default/5m max and provider inputs 15m default/2h max; revoke future issuance immediately while recording bearer TTL. Do not inline SVG/HTML/JSON/audio or claim immediate revocation of issued URLs.
  Parallelization: Wave 2 | Depends on: 5, 6, 8, 74
  References: Fixed execution contracts > Provider and media security; `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 10, 57 and 65; planned `packages/media/src/{delivery,signing,mime-policy}.ts`, `deploy/caddy/media.Caddyfile`
  Acceptance criteria: `bun run test:integration --filter media-delivery && bun run test:security -- --suite active-media` proves origin/cookie/header/MIME policy, TTL bounds, authorization and bounded revocation behavior.
  QA scenarios: happy: preview an allowed image and download an unsafe SVG as attachment; failure: cross-project signing, post-revocation new URL, cookie leakage, inline HTML/SVG and TTL above policy fail, while a pre-revocation URL expires within its recorded bound. Evidence `<attemptDir>/task-57-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(media): isolate delivery and bound revocation`

- [ ] 58. Add idempotent Yjs schema migrations with recovery snapshots
  What to do / Must NOT do: Create a pure migration registry keyed by schema/minReader version, deterministic reference-array conversions, idempotent rerun markers and pre-migration canonical snapshots. Validate the candidate document before commit and preserve unknown plugin data. Do not mutate the source on failure, run future schemas or mix plugin package migration into core schema migration.
  Parallelization: Wave 3 | Depends on: 13, 74
  References: `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 11 and 45; planned `packages/canvas-model/src/migrations/`, `packages/testkit/src/fixtures/canvas-versions/`
  Acceptance criteria: `bun run test:unit --filter canvas-migrations` proves every supported version path, deterministic/idempotent output, pre-snapshot restore and minReader refusal using golden canonical exports.
  QA scenarios: happy: migrate a multi-version media/plugin-reference fixture twice with identical bytes; failure: future schema, thrown/oversized/invalid result and interrupted commit leave the original byte-equivalent and recoverable. Evidence `<attemptDir>/task-58-ai-infinite-canvas-platform.bin`
  Commit: Y | `feat(canvas-model): add recoverable schema migrations`

- [ ] 59. Implement stable canvas interactions, spatial culling and minimap
  What to do / Must NOT do: Add selection, pointer capture, drag/resize, keyboard equivalents, minimap, spatial index, viewport culling, RAF batching and stable geometry constraints over task 15's renderer, dispatching only typed commands. Do not remount active editors during movement, let hover/content resize the board or scan every node per frame.
  Parallelization: Wave 4 | Depends on: 15, 74
  References: Fixed execution contracts > Backup, management and release gates; `vendor/reference/infinite-canvas/web/src/pages/canvas/project.tsx`; planned `packages/canvas-renderer/src/{interactions,spatial-index,culling,minimap}.ts`
  Acceptance criteria: `bun run test:unit --filter canvas-interactions && bun run test:e2e -- --grep @canvas-interactions` proves pointer/keyboard parity, cancelled capture recovery, offscreen unmounting and deterministic visibility at the frozen large-canvas fixture.
  QA scenarios: happy: select/drag/resize/connect and navigate minimap without layout shift; failure: pointer cancellation, extreme coordinates, overlapping handles, 5,000-node pan and active editor crossing viewport remain bounded and command-correct. Evidence `<attemptDir>/task-59-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(canvas): add scalable stable interactions`

- [ ] 60. Define durable generation records and the exhaustive state machine
  What to do / Must NOT do: Add request/job/attempt/provider-operation/callback/output/event/dispatch-outbox records, immutable input-snapshot slots, idempotency/request hashes, active-node constraint, lease/fencing fields and exhaustive transitions independent of transport adapters. Do not call providers, enqueue BullMQ work or accept free-form status strings in this task.
  Parallelization: Wave 6 | Depends on: 3, 5, 12, 14, 26, 27, 74
  References: Fixed execution contracts > Collaboration, generation and GC consistency; `.omo/drafts/ai-infinite-canvas-platform.md` Findings 24 and Decisions 51-56; planned `packages/db/src/schema/generation.ts`, `packages/jobs/src/state-machine.ts`
  Acceptance criteria: `bun run test:unit --filter job-state-machine && bun run test:integration --filter generation-schema` proves exhaustive legal/illegal transitions, constraints, callback/event cursors and transactional rollback without any external call.
  QA scenarios: happy: create and transition sync/stream/poll/webhook logical jobs through terminal states; failure: duplicate active node, illegal regression, stale fence, same-key/different-hash and partial transaction fail without side effects. Evidence `<attemptDir>/task-60-ai-infinite-canvas-platform.json`
  Commit: Y | `feat(jobs): define durable generation contracts`

- [ ] 61. Enforce provider idempotency and ambiguous-operation reconciliation
  What to do / Must NOT do: Extend template compilation with `idempotency_key`, `lookup_reconcile` or `none`; persist operation keys/correlation and implement pre-retry lookup. A potentially accepted timeout without provable lookup enters non-retryable `manual_reconciliation_required`; Admin can record a reasoned resolution. Do not generically promise one provider charge or auto-retry ambiguous billable calls.
  Parallelization: Wave 6 | Depends on: 27, 28, 60, 74
  References: Fixed execution contracts > Provider and media security; planned `packages/template-dsl/src/reconciliation.ts`, `packages/jobs/src/reconciliation.ts`, `apps/api/src/modules/admin/reconciliation/`
  Acceptance criteria: `bun run test:integration --filter provider-reconciliation` proves one provider operation for supported fixtures, lookup-before-retry, durable ambiguous state for unsupported fixtures and exactly one internal settlement.
  QA scenarios: happy: timeout then lookup recovers one provider operation; failure: `none` capability timeout, conflicting lookup, reused provider key and Admin resolution without reason never auto-retry or double-settle. Evidence `<attemptDir>/task-61-ai-infinite-canvas-platform.json`
  Commit: Y | `feat(gateway): reconcile ambiguous provider operations`

- [ ] 62. Route every provider output fetch through the pinned connector
  What to do / Must NOT do: Add explicit output/CDN-domain policy and make provider-returned URLs, redirects, metadata probes and malware hooks consume task 28's already-pinned connection/byte stream. Define route-level body/rate limits and deployment reachability checks for webhooks/provider input URLs. Do not let image/video parsers, scanners or redirects independently resolve/reconnect by hostname.
  Parallelization: Wave 6 | Depends on: 8, 28, 74
  References: Fixed execution contracts > Provider and media security; `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 20-23 and 65; planned `apps/worker/src/gateway/output/fetch.ts`, `packages/media/src/probes/`, `tests/security/secondary-fetch.test.ts`
  Acceptance criteria: `bun run test:security -- --suite secondary-fetch` proves one pinned socket chain through every fetch/probe/scan, output-domain enforcement, redirect revalidation, route limits and private-deployment reachability diagnostics.
  QA scenarios: happy: approved CDN video is fetched/probed/scanned from one pinned stream; failure: rebinding redirect, scanner reconnect, metadata IP, oversized callback/input and unreachable private callback fail before internal access. Evidence `<attemptDir>/task-62-ai-infinite-canvas-platform.json`
  Commit: Y | `feat(security): pin all secondary provider fetches`

- [ ] 63. Canonicalize and verify signed plugin archives
  What to do / Must NOT do: Implement the fixed unsigned-payload archive and detached `signature.ed25519` protocol, RFC 8785 manifest without signature field, canonical file table including manifest, whole-payload digest and versioned domain-separated length-framed signed bytes. Reject collisions, duplicate entries, traversal, special files, links and non-canonical encodings. Do not place signature bytes inside the payload or let registry reinterpret accepted bytes.
  Parallelization: Wave 9 | Depends on: 2, 8, 27, 74
  References: Fixed execution contracts > Trusted plugin protocol; `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 39 and 58; planned `packages/canvas-sdk/src/package/{canonical,archive,signature}.ts`
  Acceptance criteria: `bun run test:unit --filter plugin-canonical && bun run test:security -- --suite plugin-archive` proves exact JCS file-table bytes, all three SHA-256 inputs, complete concatenation grammar and fixed public-key/message-hash/signature hex vector in independent signer/verifier implementations.
  QA scenarios: happy: reproduce the fixed 154-byte vector and sign/verify a detached archive; failure: object-key/path order, mode/length encoding, embedded signature, missing/repeated length, wrong domain/digest algorithm, collision/link/traversal/tampered ZIP all reject. Evidence `<attemptDir>/task-63-ai-infinite-canvas-platform.json`
  Commit: Y | `feat(plugins): canonicalize signed archives`

- [ ] 64. Create a disposable separate-origin plugin review runner
  What to do / Must NOT do: Build an optional dynamic fixture environment on a separate origin/container with no production cookies, API credentials, private-network route, persistent storage or app-origin authority; default review remains static. Destroy it after each digest-bound run and return capped logs/screenshots only. Do not import unapproved code into the production web bundle/origin.
  Parallelization: Wave 9 | Depends on: 6, 40, 74
  References: Fixed execution contracts > Trusted plugin protocol; planned `apps/plugin-review/`, `deploy/plugin-review/`, `tests/security/plugin-review-isolation.test.ts`
  Acceptance criteria: `bun run test:security -- --suite plugin-review` proves network/cookie/storage/API isolation, digest binding, resource/time caps, teardown and zero production-origin execution before approval.
  QA scenarios: happy: run a benign fixture and return bounded artifacts; failure: cookie/API/private-IP/storage escape, digest swap, infinite loop and browser crash remain contained and the package stays disabled. Evidence `<attemptDir>/task-64-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(plugins): isolate preapproval fixture review`

- [ ] 65. Load approved same-origin plugins with explicit full-authority semantics
  What to do / Must NOT do: Load only approved exact-digest artifacts at content-addressed same-origin URLs, wire task 43 SDK, host-owned node shell and cooperative setup/cleanup/CSS conventions, and display current-user/full-page authority including Admin authority. Enforce backend RBAC normally and revocation on renewed contact. Do not claim runtime containment, guaranteed CSS/internal isolation or offline-immediate revocation.
  Parallelization: Wave 10 | Depends on: 20, 22, 42, 43, 74
  References: Fixed execution contracts > Trusted plugin protocol; `vendor/reference/infinite-canvas/web/src/lib/canvas/plugin-runtime.ts`; planned `packages/canvas-sdk/src/runtime.ts`, `apps/web/src/features/plugins/runtime/`
  Acceptance criteria: `bun run test:e2e -- --grep @plugin-runtime && bun run test:security -- --suite trusted-plugin` proves digest/pin checks, SDK delegation, current-user backend authorization, renewed-contact revocation and accurate trust disclosure without unsupported containment assertions.
  QA scenarios: happy: approved plugin renders, delegates a model task and cooperatively cleans up; failure: stale digest, Viewer write, renewed revoked version and setup exception fall back safely, while a malicious approved fixture demonstrates documented current-user authority rather than a false sandbox claim. Evidence `<attemptDir>/task-65-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(plugins): host explicitly trusted same-origin code`

- [ ] 66. Execute plugin upgrades as a recoverable maintenance saga
  What to do / Must NOT do: Persist phase/fencing IDs, acquire project maintenance and GC holds, snapshot exact Yjs/S3/catalog versions, run an Admin-reviewed trusted-browser patch, validate/deduplicate/persist Yjs ACK, switch catalog at the declared commit point, release holds and support idempotent resume/compensation. Do not claim cross-store atomicity or run plugin code on the server.
  Parallelization: Wave 10 | Depends on: 21, 42-44, 65, 74
  References: Fixed execution contracts > Trusted plugin protocol; `.omo/drafts/ai-infinite-canvas-platform.md` Decision 44; planned `packages/canvas-sdk/src/migration.ts`, `apps/api/src/modules/plugins/migration-saga.ts`, `apps/web/src/features/plugins/migration/`
  Acceptance criteria: `bun run test:integration --filter plugin-migration-saga && bun run test:e2e -- --grep @plugin-migration` proves every phase/commit point, idempotent resume, pre-commit rollback, post-commit roll-forward/compensation and byte-equivalent snapshot restore.
  QA scenarios: happy: migrate v1 to v2 and release holds; failure: browser close, invalid/oversized patch, concurrent edit, crash before/after Yjs ACK/catalog switch and compensation crash converge without mixed visible versions. Evidence `<attemptDir>/task-66-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(plugins): add recoverable migration saga`

- [ ] 67. Validate arbitrary Yjs updates before durability and relay
  What to do / Must NOT do: Correlate update ID/digest, acquire per-canvas PostgreSQL admission lock, reload latest sequence, apply to candidate, enforce all frozen visible/encoded-state/struct/tombstone/deleted-content limits, DAG/resource invariants and differential plugin rules, then assign sequence/ACK or durable rejection frame. Simultaneous cross-process updates serialize. Do not trust typed commands/plugins or validate against stale in-memory state.
  Parallelization: Wave 5 | Depends on: 9, 14, 20, 21, 74
  References: Fixed execution contracts > Collaboration, generation and GC consistency; `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 18, 43, 49 and 54; planned `apps/collab/src/update-validation.ts`, `packages/canvas-model/src/server-validator.ts`
  Acceptance criteria: `bun run test:integration --filter collab-raw-update-security` proves serial next-sequence admission across two collab processes, receipt correlation, every frozen encoded/visible bound, jointly-invalid race rejection and differential unavailable-plugin preservation.
  QA scenarios: happy: valid Editor update persists/ACKs/relays once and unrelated core edit leaves unavailable plugin bytes equal; failure: concurrent individually-valid edges forming a joint cycle, foreign ref, modified/created revoked plugin, struct/tombstone/state overflow, schema downgrade or Viewer update gets correlated rejection and no sequence/relay. Evidence `<attemptDir>/task-67-ai-infinite-canvas-platform.bin`
  Commit: Y | `feat(collab): validate raw Yjs updates server-side`

- [ ] 68. Add Valkey collaboration fanout without weakening durable ACKs
  What to do / Must NOT do: Implement Valkey-backed multi-process Hocuspocus fanout, connection/ACL-version invalidation and active-document coordination while retaining PostgreSQL sequence transactions as the only update ACK authority. Recover after Valkey flush/restart by document state-vector resync and DB tail replay. Do not store unique updates or business state only in Valkey.
  Parallelization: Wave 5 | Depends on: 6, 20-22, 67, 74
  References: Fixed execution contracts > Collaboration, generation and GC consistency; `.omo/drafts/ai-infinite-canvas-platform.md` Findings 10, 17 and Decisions 6, 54; planned `apps/collab/src/{fanout,coordination}.ts`
  Acceptance criteria: `bun run test:integration --filter collab-valkey` with two collab processes proves cross-process update/presence/revocation fanout, mandatory DB-before-ACK order and complete recovery after Valkey loss.
  QA scenarios: happy: users on different collab processes converge; failure: Valkey restart/partition/duplicate pubsub, stale ACL and process crash never ACK uncommitted data or require Valkey for canonical recovery. Evidence `<attemptDir>/task-68-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(collab): add rebuildable Valkey fanout`

- [ ] 69. Derive generation inputs from a fenced canonical canvas snapshot
  What to do / Must NOT do: Add API-to-collab fenced read protocol returning canvas sequence/state vector, node revision, ordered direct parents, node prompt/params, project-owned immutable resource refs and plugin pins; build and hash the immutable generation snapshot server-side. Reject stale reads and compare admission precondition before job commit. Do not accept client-substituted prompts, parents, assets, revisions or state vectors.
  Parallelization: Wave 7 | Depends on: 20, 21, 23, 24, 67, 74
  References: Fixed execution contracts > Collaboration, generation and GC consistency; `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 17-19 and 56; planned `apps/collab/src/canonical-read.ts`, `apps/api/src/modules/generation/snapshot.ts`
  Acceptance criteria: `bun run test:integration --filter generation-canonical-snapshot` proves deterministic ordered snapshots bound to sequence/state-vector/revision and rejection of stale/client-substituted/cross-project inputs.
  QA scenarios: happy: admit a node using its latest canonical direct parents; failure: concurrent edit between read/commit, forged prompt/parent/asset, stale revision and foreign plugin pin produce no job/reservation. Evidence `<attemptDir>/task-69-ai-infinite-canvas-platform.json`
  Commit: Y | `feat(generation): derive canonical input snapshots`

- [ ] 70. Deliver terminal node updates through a deduplicated writeback outbox
  What to do / Must NOT do: Commit terminal job/output and a stable command-ID node-writeback row in one PostgreSQL transaction; have collab validate/fence/deduplicate/apply it, persist a Yjs sequence and return an ACK; reconcile until the ACK is recorded. Do not perform best-effort direct writes, mark writeback complete before collab durability or apply stale node revisions/tokens.
  Parallelization: Wave 7 | Depends on: 21, 33, 34, 67, 69, 74
  References: Fixed execution contracts > Collaboration, generation and GC consistency; `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 13, 53 and 56; planned `packages/db/src/schema/node-writeback.ts`, `apps/worker/src/writeback/`, `apps/collab/src/server-commands.ts`
  Acceptance criteria: `bun run test:integration --filter node-writeback-outbox` injects crashes before/after job commit, Yjs commit, ACK and ACK-recording and proves eventual one-time command application or explicit fenced stale result.
  QA scenarios: happy: terminal media result commits once to job and node; failure: each four-boundary crash, duplicate delivery, lost ACK, lease takeover and newer node revision never lose a valid pending command or overwrite newer state. Evidence `<attemptDir>/task-70-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(jobs): make node writeback crash recoverable`

- [ ] 71. Project acknowledged CRDT references into a GC high-water index
  What to do / Must NOT do: Consume every accepted canvas sequence into rebuildable relational asset/prompt/plugin/history references, record per-canvas high-water marks and place conservative holds for lagging/error/rebuild canvases plus active jobs, migrations and backups. Rebuild from verified snapshot+tail. Do not scan arbitrary client JSON at delete time or consider unacknowledged offline edits durable references.
  Parallelization: Wave 12 | Depends on: 9, 12, 21, 31, 38, 67, 74
  References: Fixed execution contracts > Collaboration, generation and GC consistency; `.omo/drafts/ai-infinite-canvas-platform.md` Findings 26 and Decisions 49 and 64; planned `apps/worker/src/reference-projector/`, `packages/db/src/schema/canvas-references.ts`
  Acceptance criteria: `bun run test:integration --filter reference-projector` proves ordered/idempotent projection, snapshot+tail rebuild, exact high-water marks and conservative GC holds under lag/corruption/restart.
  QA scenarios: happy: acknowledged add/remove refs advance index and eligibility; failure: projector lag, missing sequence, rebuild, offline unacknowledged edit and active job/migration/backup keep candidates held or expose local recovery without deleting acknowledged reachability. Evidence `<attemptDir>/task-71-ai-infinite-canvas-platform.json`
  Commit: Y | `feat(retention): project sequence-bound references`

- [ ] 72. Capture consistent backup epochs and escrow historical keys
  What to do / Must NOT do: Implement full epochs, continuous off-host WAL and hourly encrypted replication of changed S3 object-version payload bytes; publish delta manifest only after off-host payload checksum/key confirmation and hold GC until then. Add 2h lag/24h full-age alarms, append-only/object-lock writers, offline deletion credentials and key escrow. Do not publish manifests without payloads or let routine credentials delete backups.
  Parallelization: Wave 13 | Depends on: 3, 6, 8, 21, 48, 71, 78, 74
  References: Fixed execution contracts > Backup, management and release gates; `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 34 and 62; planned `deploy/backup/epoch/`, `packages/db/src/schema/backup-epochs.ts`, `scripts/escrow-keys.ts`
  Acceptance criteria: `bun run test:restore -- --suite backup-epoch` destroys primary S3, restores full+WAL+replicated object payload deltas to sampled points, and proves holds, 2h/24h alarms, deletion denial, checksums and historical keys.
  QA scenarios: happy: miss a daily full, destroy primary DB/S3 and restore <24h loss; failure: manifest before payload, payload checksum/key missing, WAL/object lag, writer deletion, concurrent GC and corrupt delta block publication/cutover. Evidence `<attemptDir>/task-72-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(backup): define consistent encrypted epochs`

- [ ] 73. Build Admin quota, channel-price and exchange-rate editors
  What to do / Must NOT do: Add protected UI/API flows for organization/project/user quota inheritance, concurrency/call/storage/cost limits, versioned channel prices, base currency and exchange-rate versions, effective-policy preview and reasoned Admin override. Do not use floats, silently mutate historical rates/prices or combine this with project membership.
  Parallelization: Wave 11 | Depends on: 12, 32, 46, 74
  References: Fixed execution contracts > Backup, management and release gates; `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 52 and 63; planned `apps/web/src/routes/admin/{quotas,pricing}/`, `apps/api/src/modules/admin/pricing/`
  Acceptance criteria: `bun run test:e2e -- --grep @admin-quota-pricing` proves all policy scopes/inheritance, immutable versions, integer-micro display/round-trip, effective preview, override reason and non-Admin denial.
  QA scenarios: happy: set org default then project/user override and new channel price/rate; failure: stale version edit, float/negative/overflow, missing override reason and Member access fail without changing effective historical settlement. Evidence `<attemptDir>/task-73-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(admin): add quota and pricing controls`

- [x] 74. Enforce evidence provenance and the canonical execution DAG
  What to do / Must NOT do: Implement pre-commit staged-tree and post-commit final receipts, `verify:fresh` isolated cache wrapper, and `planning/execution-dag.json` expansion for implicit task-74 plus vendor-reference task-55 edges. Bootstrap task 1 evidence is imported once with archive/resolver-input hashes. Do not accept filenames/summaries, remote/Turbo cache hits, commit/tree mismatch or manually maintained Blocks.
  Parallelization: Wave 1 | Depends on: 1
  References: Fixed execution contracts > Evidence and canonical DAG; planned `planning/execution-dag.json`, `packages/testkit/src/evidence/`, `scripts/{evidence,plan-lint}.ts`
  Acceptance criteria: `bun run plan:lint && bun run evidence:verify -- --fixtures` proves all 83 nodes/rule-expanded edges, no cycles/body drift/illegal ready-set dispatch and rejects missing pre/final receipt, sourceTree/commit mismatch, cache hit, stale/wrong-plan/command/checksum fixtures.
  QA scenarios: happy: test staged tree with empty caches, commit that exact tree and finalize receipt; failure: remote/local cache hit, changed stage after test, wrong commit tree, reused artifact, dirty mismatch, altered argv/version/exit/checksum and unsatisfied dependency reject. Evidence `<attemptDir>/task-74-ai-infinite-canvas-platform.json`
  Commit: Y | `chore(quality): enforce DAG and evidence provenance`

- [ ] 75. Complete WCAG 2.2 AA for project and Admin application routes
  What to do / Must NOT do: Apply semantic landmarks/forms/tables/dialogs, keyboard order, focus restoration, live validation, 200% reflow, reduced motion, contrast and long CJK text handling to project/library/auth and every Admin route, complementing task 52's canvas scope. Do not add visible instructional copy, rely on placeholder/hover/color or waive inaccessible third-party defaults without a tested adapter.
  Parallelization: Wave 14 | Depends on: 18, 32, 41, 46-49, 56, 73, 79-82, 74
  References: Fixed execution contracts > Backup, management and release gates; `.omo/drafts/ai-infinite-canvas-platform.md` Decision 29; planned `apps/web/src/a11y/`, `tests/e2e/accessibility/application.spec.ts`
  Acceptance criteria: `bun run test:a11y -- --scope application && bun run test:e2e -- --grep @application-a11y` on three engines reports zero WCAG 2.2 A/AA violations at any severity, passes manual-rule assertions and completes every critical non-canvas flow keyboard-only.
  QA scenarios: happy: setup/project/library/invite/provider/plugin/quota/GC/audit flows work without pointer; failure: modal/error focus, 200% zoom, reduced motion, high contrast and longest CJK labels never overlap, clip or become unreachable. Evidence `<attemptDir>/task-75-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(a11y): make application routes WCAG compliant`

- [ ] 76. Freeze reproducible load profiles and release budgets before tuning
  What to do / Must NOT do: Check in immutable small/standard/heavy and overload workloads, p95/p99 thresholds, the fixed 100-GiB PostgreSQL+500-GiB S3 restore dataset, >=40-MiB/s bandwidth precondition and environment capture. Baseline untuned build and require plan amendment for budget changes. Do not redefine gates in task 53, let standard pass via backpressure or treat >35% headroom as failure.
  Parallelization: Wave 13 | Depends on: 6, 25, 39, 45, 50, 51, 74
  References: Fixed execution contracts > Backup, management and release gates; `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 33-35; planned `tests/load/profiles/`, `tests/load/budgets.json`, `scripts/capture-load-environment.ts`
  Acceptance criteria: `bun run test:load -- --validate-profiles` reproduces fixture hashes/workload counts, verifies all fixed thresholds/environment fields and emits an immutable pre-tuning baseline report.
  QA scenarios: happy: validate standard profile and baseline on the declared cgroup; failure: missing hardware field, changed fixture/budget, shared Compose resources, less than allocated capacity and “25-35% only” comparator reject before tuning. Evidence `<attemptDir>/task-76-ai-infinite-canvas-platform.json`
  Commit: Y | `perf(test): freeze capacity profiles and budgets`

- [ ] 77. Build immutable release provenance and vulnerability gates
  What to do / Must NOT do: Produce digest-pinned images, SBOM/notices/source/AGPL bundle, signed release manifest and checked-in vulnerability DB snapshot/digest whose release-time age is <=7 days. Fail unwaived critical/high; require signed owner/rationale/control/expiry for medium. Do not use a moving or stale DB, sign dirty input or accept grep-only checks.
  Parallelization: Wave 14 | Depends on: 1, 6, 45, 49, 51, 74
  References: Fixed execution contracts > Backup, management and release gates; `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 4 and 59; `THIRD_PARTY.yml`; planned `.github/workflows/release.yml`, `security/vulnerability-db.lock`, `security/waivers/`, `scripts/release-provenance.ts`
  Acceptance criteria: `bun run release:provenance` reproduces/signs images and source bundle, verifies SBOM/notices/license/AGPL endpoint and enforces the fixed vulnerability snapshot/severity/waiver policy.
  QA scenarios: happy: clean source with a <=7-day pinned DB produces matching signed manifests; failure: DB age 8 days, digest drift, mutable image, dirty tree, missing source/notice, critical/high finding and expired/unsigned waiver block signing. Evidence `<attemptDir>/task-77-ai-infinite-canvas-platform.zip`
  Commit: Y | `chore(release): enforce provenance and security gates`

- [ ] 78. Implement the append-only redacted audit writer and integrity checkpoints
  What to do / Must NOT do: Define typed event classes for auth/roles/sessions/OIDC, project/library/publication, provider/template/domain, plugin, signed URL, job/quota, deletion/restore/GC, backup and Admin override; write in the business transaction where possible, apply central field redaction and append integrity checkpoints under a DB role denied UPDATE/DELETE. Do not store secrets, full prompts, signed URLs or mutable audit rows.
  Parallelization: Wave 2 | Depends on: 3, 5, 74
  References: `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 26-27 and 63; planned `packages/audit/src/{events,writer,redaction,integrity}.ts`, `packages/db/src/schema/audit.ts`
  Acceptance criteria: `bun run test:integration --filter audit-writer` proves typed coverage, transaction atomicity, redaction, append-only DB privileges, integrity-chain/checkpoint verification and 365-day configurable retention holds.
  QA scenarios: happy: write and verify representative lifecycle events; failure: UPDATE/DELETE DB role, secret/prompt/signed-URL corpus, missing actor/reason and checkpoint tampering fail or redact without weakening the source transaction. Evidence `<attemptDir>/task-78-ai-infinite-canvas-platform.json`
  Commit: Y | `feat(audit): add immutable integrity-checked writer`

- [ ] 79. Build project invitations and membership role management UI
  What to do / Must NOT do: Add Owner/Admin UI/APIs to invite/add/remove members and change Owner/Editor/Viewer roles with last-Owner enforcement, non-disclosing activation and immediate ACL-version revocation. Deliver via configured SMTP or display a one-time short-lived activation link once to Admin; do not claim email delivery without SMTP, add canvas ACL or expose reusable invitation tokens.
  Parallelization: Wave 11 | Depends on: 7, 47, 57, 74
  References: Fixed execution contracts > Backup, management and release gates; `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 15, 16 and 50; planned `apps/api/src/modules/projects/invitations/`, `apps/web/src/features/projects/members/`
  Acceptance criteria: `bun run test:integration --filter project-invitations && bun run test:e2e -- --grep @project-members` proves SMTP and one-time-link modes, expiry/single use, role matrix, last Owner, immediate REST/WS/job/new-S3-signing revocation and bounded expiry of earlier media URLs.
  QA scenarios: happy: Owner invites Editor and later changes Viewer/removes them; failure: absent SMTP success claim, token replay/expiry/enumeration, Editor role grant, last-Owner removal and stale revoked access all fail/audit. Evidence `<attemptDir>/task-79-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(projects): add invitations and member controls`

- [ ] 80. Build normal sign-in, account, password and OIDC-link UI
  What to do / Must NOT do: Add signed-out sign-in, signed-in sign-out, account/session view, local password change/reset completion and user-initiated OIDC link/unlink/approval status using tasks 4 and 56. Preserve CSRF/session rotation and require recent authentication for sensitive changes. Do not expose setup/Admin controls, auto-link by email or reveal provider/token fields.
  Parallelization: Wave 11 | Depends on: 4, 56, 74
  References: Fixed execution contracts > Backup, management and release gates; `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 14 and 61; planned `apps/web/src/routes/{sign-in,account}/`, `apps/web/src/features/auth/`
  Acceptance criteria: `bun run test:e2e -- --grep @account-auth` on three engines proves local sign-in/out, session list/revoke, password change, explicit OIDC link/unlink and correct signed-out/signed-in route guards.
  QA scenarios: happy: sign in locally, link OIDC, change password, revoke another session and sign out; failure: wrong password, CSRF, stale recent-auth, same-email auto-link, disabled provider and unlink-last-login-method fail without account lockout. Evidence `<attemptDir>/task-80-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(auth): add user account and sign-in flows`

- [ ] 81. Build Admin manual provider reconciliation workflow
  What to do / Must NOT do: Add protected queue/detail UI and APIs for task 61 `manual_reconciliation_required` operations, showing redacted request/provider correlation, lookup evidence, internal settlement and allowed reasoned actions: mark no-provider-operation/retry, attach confirmed operation, accept cost-only late result or close unrecoverable. Every transition is idempotent/audited. Do not expose secrets/payloads or permit blind retry.
  Parallelization: Wave 11 | Depends on: 32, 61, 74
  References: Fixed execution contracts > Provider and media security; planned `apps/api/src/modules/admin/reconciliation/`, `apps/web/src/routes/admin/reconciliation/`
  Acceptance criteria: `bun run test:integration --filter manual-reconciliation && bun run test:e2e -- --grep @manual-reconciliation` proves role checks, redaction, all reasoned transitions, one internal settlement and no duplicate provider operation.
  QA scenarios: happy: resolve a lookup-confirmed timeout and recover its output; failure: Member access, missing reason, stale version, blind retry for `none`, duplicate resolution and secret payload display all fail/audit. Evidence `<attemptDir>/task-81-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(admin): add provider reconciliation workflow`

- [ ] 82. Duplicate canvases through a canonical reference-safe backend operation
  What to do / Must NOT do: Under project authorization and a source-canvas fenced read, create a new canvas row/Y.Doc, remap node/edge IDs deterministically, preserve immutable asset/prompt/plugin-version references, clear active jobs/presence/undo state, persist through normal Yjs admission and wait for task 71 projector high-water before success. Add the workspace duplicate action. Do not clone raw S3 bytes, copy pending local edits or expose a partially projected canvas.
  Parallelization: Wave 12 | Depends on: 7, 9, 10, 21, 67, 71, 74
  References: Fixed execution contracts > Collaboration, generation and GC consistency; `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 45-50; planned `apps/api/src/modules/canvases/duplicate.ts`, `apps/web/src/features/projects/duplicate-canvas.tsx`
  Acceptance criteria: `bun run test:integration --filter canvas-duplication && bun run test:e2e -- --grep @duplicate-canvas` proves canonical remap, independent subsequent edits, exact shared references/plugin pins, cleared ephemeral/task state and projector completion.
  QA scenarios: happy: duplicate a populated multi-node canvas then edit source/copy independently; failure: concurrent source edit, Viewer request, missing/revoked referenced version, projector lag, crash before publication and cross-project ID leave no visible partial canvas or leaked ref. Evidence `<attemptDir>/task-82-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(canvases): add canonical duplication`

- [ ] 83. Implement a typed node-duplication command
  What to do / Must NOT do: Define client intent `{commandId,sourceNodeId,expectedSourceRevision,offset}` but execute it server-side under task 67's per-canvas admission lock against latest committed sequence. Order by admitted sequence versus source writeback: revision mismatch returns typed retry; otherwise snapshot source, allocate node ID, copy bounded fields/refs, reset task identity idle and create no edges. ACKed sequence feeds task 71 with GC hold/retry. Never accept client clone payload or roll back after ACK.
  Parallelization: Wave 12 | Depends on: 9, 10, 14, 16, 17, 21, 67, 71, 74
  References: `.omo/drafts/ai-infinite-canvas-platform.md` Decisions 36 and 38; planned `packages/canvas-model/src/commands/duplicate-node.ts`, `apps/web/src/features/canvas/actions/duplicate-node.tsx`
  Acceptance criteria: `bun run test:integration --filter duplicate-node-admission && bun run test:e2e -- --grep @duplicate-node` proves server execution, command idempotency, revision precondition, deterministic ordering against writeback, idle clone, ref projection and UI invocation.
  QA scenarios: happy: duplicate-before-writeback yields pre-writeback idle clone and writeback-before-duplicate yields retry/fresh snapshot deterministically; failure: stale revision, forged payload, missing ref, Viewer/duplicate command fail before commit, while post-ACK projector failure preserves clone/hold and rebuilds. Evidence `<attemptDir>/task-83-ai-infinite-canvas-platform.zip`
  Commit: Y | `feat(canvas): add typed node duplication`

## Final verification wave
> Runs after all 83 todos. F1-F4 may execute concurrently only after task 74 allocates each verifier an isolated checkout, unique Compose project/port range/volumes and separate evidence directory. ALL must APPROVE; surface results and wait for explicit user acceptance.
- [ ] F1. Plan compliance audit
  In verifier allocation `F1`, validate every todo 1-83 against the live diff and two-phase evidence receipts, including decisions, references, commands, QA, expanded DAG, commits and guardrails. Run `bun run evidence:verify && bun run plan:lint && bun run release:verify`; reject cache hits, tree/commit mismatch, missing/empty/stale/wrong-plan evidence or summary-only claims. Evidence `<attemptDir>/F1/final-plan-compliance.json`.
- [ ] F2. Code quality review
  In verifier allocation `F2`, independently inspect strict typing, module size (250 pure LOC ceiling unless justified), errors, authorization, raw CRDT validation, DB constraints/migrations, idempotency/reconciliation/writeback, S3/GC, plugin trust, backup and tests. Run `bun run check && bun run test:unit && bun run test:integration && bun run test:security`; approve only with zero unresolved critical/high findings. Evidence `<attemptDir>/F2/final-code-quality.md`.
- [ ] F3. Real manual QA
  In verifier allocation `F3`, use the operator CLI to restore its own clean Compose project, then use Playwright on Chromium/Firefox/WebKit to initialize Admin, configure fixtures, create/invite/collaborate online/offline, generate all modalities, manage histories/libraries/publication/plugins/Admin controls, revoke access and execute a revalidated GC token. Capture manifests/screenshots/traces/network/console; fail on overlap, console error, broken media or inconsistent canonical state. Evidence `<attemptDir>/F3/final-manual-qa.zip`.
- [ ] F4. Scope fidelity
  In verifier allocation `F4`, audit diff/manifests/images/docs for exact scope, fixed source provenance, AGPL/source/notices, no anonymous/native/agent/workflow/server-plugin additions, no arbitrary URL code, no browser keys/media in CRDT/queue and no unrelated overwrite. Run clean-install, supported upgrade and operator-CLI restore only in F4's resources, then compare canonical state to Success criteria. Evidence `<attemptDir>/F4/final-scope-fidelity.json`.

## Commit strategy
- Use one atomic commit per todo 1-83: pre-commit receipt must pass on the staged tree, then commit that exact tree and finalize its receipt. Preserve each conventional commit message; do not batch phases or rewrite user commits.
- Keep schema changes and their migration/rollback fixtures in the same commit as the domain behavior they support. Never land an API/schema change without generated contracts, compatibility tests and operator notes.
- Commit generated lockfile/OpenAPI/SBOM/notices only when their source change is in the same todo. Never commit `.omo/evidence`, local secrets, provider payloads, media fixtures above repository limits, database volumes or runtime `.omo/run-continuation` state.
- Before each commit run task commands plus `bun run check` through `verify:fresh`; before each phase boundary run all transitive tests with fresh isolated caches. Before handoff run `bun run release:verify` from a clean task worktree.
- If execution is intended for a PR, start via `$start-work ai-infinite-canvas-platform --make-pr`; this creates an isolated task worktree and prevents the empty root repository’s planning artifacts or future user changes from being accidentally swept into broad staging.

## Success criteria
- A clean clone verifies exact runtime/package/image/source locks, installs with one Bun lockfile, builds all four apps, passes every verification command and boots documented digest-pinned Compose profiles without manual code/config edits beyond declared secrets and domains.
- First-run Setup Token creates exactly one Admin; local auth, explicit OIDC linking, session revocation and global/project role matrix are enforced identically by REST, collaboration, S3 signing, generation, plugins and admin routes.
- Projects contain multiple independent canvases and shared immutable asset/prompt libraries; organization publication snapshots are independent, referenced soft-deleted resources remain usable and GC never removes a reachable object.
- Two or more browsers edit the same canvas in realtime, show privacy-bounded presence, continue offline, reconnect and converge to the same canonical Y.Doc; PostgreSQL-durable ACK, raw-update validation, Valkey loss, ACL revocation, compaction, duplicate/reordered updates and local-origin undo behave as specified.
- Text/image/video nodes use ordered direct parents, reject cycles and run only by explicit single-node action; text replaces current content, media histories paginate/set primary/delete/copy, and node-level execution locks prevent concurrent/stale overwrites.
- Provider credentials never reach the browser/logs/queue/exports. Every declarative template mode passes contract tests; all primary/secondary fetches resist SSRF/rebinding/redirect and webhook replay; outputs become private immutable S3 assets on a cookieless media origin with explicitly bounded bearer-URL revocation.
- PostgreSQL remains authoritative through queue loss, process restart and crash injection. Idempotency/reconciliation, dispatch/writeback outboxes, fencing, quota settlement, cancellation and late recovery yield one logical job, one internal charge and one deduplicated valid node writeback; ambiguous non-reconcilable provider operations require manual resolution.
- Only canonically verified Admin-reviewed digest-pinned plugin packages install; unapproved code runs only in the disposable separate-origin reviewer; project Owners pin exact versions; approved same-origin code's current-user/Admin authority is disclosed; migration sagas recover; missing/revoked plugins render read-only; no plugin code runs server-side or sees provider secrets.
- Admin routes expose accurate redacted user/storage/queue/provider/cost/backup metrics and audited controls for identity, channels/templates/plugins, quotas, retention and GC. Observability remains bounded and outage-independent.
- Every WCAG 2.2 A/AA violation fails regardless of severity; critical flows pass keyboard/zoom/reduced-motion checks. The standard load profile meets every fixed p95/p99/RSS/disk/queue gate without an escape, while a separate overload profile proves controlled backpressure.
- Full encrypted epochs plus continuous WAL/hourly S3 deltas and deletion-resistant credentials keep RPO <24h after a missed full run; the fixed 600-GiB restore profile completes operator-CLI verification/cutover within 8h and independently escrows all retained keys.
- Release artifacts are reproducible/signed, include AGPL modification/copyright/notices/corresponding-source access, SBOM/license/vulnerability results, upgrade/rollback/runbooks and complete F1-F4 approval receipts.
