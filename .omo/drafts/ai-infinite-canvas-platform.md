---
slug: ai-infinite-canvas-platform
status: complete
intent: clear
review_required: false
plan_path: .omo/plans/ai-infinite-canvas-platform.md
plan_sha256: 47ee8fe5f4feda112c5c3b0d9f15200b39ebef02b7672982e810631c3f44ca1d
review_round_id: har-20260815-006-8ed8ce1d
round_status: cancelled_to_standard
pending-action: execute .omo/plans/ai-infinite-canvas-platform.md with start-work
approach: 在空仓库初始化 Bun/Turborepo TypeScript monorepo，依法复用参考项目的自研 DOM/SVG 画布；以 PostgreSQL 领域模型和项目级 RBAC 为业务权威，每画布一个 Yjs 文档通过 Hocuspocus/Valkey 实时同步并由 y-indexeddb 离线缓存；媒体和版本写入私有 S3/MinIO；Fastify 模型网关以版本化声明式模板、PostgreSQL outbox/租约和 BullMQ worker 安全调用第三方模型；同源插件按完全可信代码管理并固定签名摘要；同一 Web 应用提供用户和管理员界面；全部能力按 TDD 执行波次交付，并以权限、SSRF、故障注入、多用户离线 E2E、WCAG、负载和异机恢复证据验收。
---

# Draft: ai-infinite-canvas-platform

## Components (topology ledger)
<!-- Lock the SHAPE before depth. One row per top-level component that can succeed or fail independently. -->
<!-- id | outcome (one line) | status: active|deferred | evidence path -->
1. web-application | 同一浏览器应用提供画布创作、浏览器缓存/同步客户端及管理员专属运维路由 | active | /home/code/Repository/github.com/Xonline-Tech/infinite-canvas/web/src/components/canvas/infinite-canvas.tsx:21
2. application-backend | 单组织账号/项目/角色、服务端鉴权、业务数据与媒体 S3 能力 | active | /home/code/Repository/github.com/Xonline-Tech/infinite-canvas/web/src/stores/use-user-store.ts:1
3. collaboration-sync | 服务端权威数据、CRDT/事件同步、多人编辑、在线状态、光标/选区与断线恢复 | active | /home/code/Repository/github.com/Xonline-Tech/infinite-canvas/web/src/services/app-sync.ts:121
4. model-gateway | 管理员配置第三方 API 与密钥；后端代用户调用、流式/异步处理并把结果写入 S3 | active | /home/code/Repository/github.com/Xonline-Tech/infinite-canvas/web/src/services/api/image.ts:716
5. plugin-platform | 任意插件节点的 SDK、注册表、签名固定的可信同源运行时、能力 API、版本/数据迁移与供应链信任 | active | /home/code/Repository/github.com/Xonline-Tech/infinite-canvas/web/src/types/canvas-plugin.ts:100
6. admin-operations | 同一 Web 应用的管理员入口及后端用户、存储、模型、插件、审计、部署和可观测性服务 | active | /home/code/Repository/github.com/Xonline-Tech/infinite-canvas/web/package.json:6

## Open assumptions (announced defaults)
<!-- Record any default you adopt instead of asking, so the user can veto it at the gate. -->
<!-- assumption | adopted default | rationale | reversible? -->
1. 技术基线 | React 19/Vite 7/TypeScript Web；Fastify 5/Zod 4 API；PostgreSQL/Drizzle；Yjs/Hocuspocus；BullMQ/Valkey；S3/MinIO | 与参考项目一致且覆盖实时协作、模型任务和私有部署边界 | adopted
2. 本地数据分层 | Yjs 文档保存协作画布状态，y-indexeddb 离线持久化；Dexie 保存可查询元数据、资产索引和 outbox | Yjs 支持状态向量增量同步并可同时挂载本地/网络 provider；Dexie 提供版本化 schema 和事务 | reversible before schema freeze
3. 大文件边界 | 图片、音视频二进制只存浏览器 Blob 与对象存储，画布只保存不可变资产引用和元数据 | 避免 CRDT 膨胀并支持 CDN、分片上传和生命周期策略 | difficult after public API
4. AI 调用边界 | 后端模型网关使用管理员配置的第三方 API 与密钥；普通用户不能配置或读取密钥 | 浏览器无法对终端用户隐藏其直接请求使用的密钥；后端网关不等同于 AI Agent | product constraint
5. 请求模板 | 内置 OpenAI 预设；管理员可配置、导入和导出版本化声明式请求模板，不执行任意 JavaScript | 满足扩展性并限制 SSRF、密钥泄漏和远程代码执行风险 | difficult after public template format
6. 测试策略 | TDD；单元/集成测试加 Playwright 多浏览器、多用户协作 E2E | 参考项目的画布和协作边界缺少自动化覆盖，新项目没有遗留约束 | reversible

## Findings (cited - path:lines)
1. 当前 canvas 仓库没有提交、跟踪文件、应用代码、清单、测试或远端配置；需要从零初始化。
2. 参考项目采用自研 DOM/SVG 画布：世界层通过 translate/scale 变换，节点为 React DOM，连线为 SVG 贝塞尔路径。/home/code/Repository/github.com/Xonline-Tech/infinite-canvas/web/src/components/canvas/infinite-canvas.tsx:210；/home/code/Repository/github.com/Xonline-Tech/infinite-canvas/web/src/components/canvas/canvas-connections.tsx:22
3. 参考节点模型含文本、图片、视频、音频、配置、分组及 generation 状态；连线只保存上下游节点 ID。/home/code/Repository/github.com/Xonline-Tech/infinite-canvas/web/src/types/canvas.ts:12；/home/code/Repository/github.com/Xonline-Tech/infinite-canvas/web/src/types/canvas.ts:77
4. 上游节点会被解析成文本、图片、视频和音频生成输入，适合复用其资源聚合语义。/home/code/Repository/github.com/Xonline-Tech/infinite-canvas/web/src/components/canvas/canvas-node-generation.ts:31
5. 参考项目把项目 JSON 和媒体 Blob 放在 localForage/IndexedDB；项目整体以 400ms 防抖持久化。/home/code/Repository/github.com/Xonline-Tech/infinite-canvas/web/src/stores/canvas/use-canvas-store.ts:39；/home/code/Repository/github.com/Xonline-Tech/infinite-canvas/web/src/services/image-storage.ts:16
6. 参考项目不存在真实账号、组织、权限或托管后端；use-user-store 仅有空的本地用户状态。/home/code/Repository/github.com/Xonline-Tech/infinite-canvas/web/src/stores/use-user-store.ts:1
7. 参考项目的远程保存是浏览器直连 WebDAV 的手动 pull/merge/push，以时间戳、基线和 tombstone 合并，不是实时事件同步或 CRDT。/home/code/Repository/github.com/Xonline-Tech/infinite-canvas/web/src/services/app-sync.ts:121；/home/code/Repository/github.com/Xonline-Tech/infinite-canvas/web/src/services/app-sync.ts:360
8. 参考项目把 AI Key 放在浏览器并直连供应商；这无法满足管理员配置且普通用户不可见的新约束，因此需要服务端模型网关。/home/code/Repository/github.com/Xonline-Tech/infinite-canvas/web/src/stores/use-config-store.ts:18；/home/code/Repository/github.com/Xonline-Tech/infinite-canvas/web/src/services/api/image.ts:335
9. 参考项目为 AGPL-3.0；复制或改编代码进入网络服务会带来强 copyleft 与源代码提供义务，除非获得另行商业授权。/home/code/Repository/github.com/Xonline-Tech/infinite-canvas/LICENSE:42；/home/code/Repository/github.com/Xonline-Tech/infinite-canvas/LICENSE:196
10. Yjs 官方文档支持 y-indexeddb 离线持久化和基于 state vector 的最小增量同步；Hocuspocus 提供认证、加载/存储 hook 及 Redis/S3 横向扩展路径。https://github.com/yjs/docs/blob/main/getting-started/allowing-offline-editing.md；https://github.com/ueberdosis/hocuspocus/blob/main/packages/server/README.md
11. Fastify 当前提供 Zod type provider、schema 驱动验证/序列化和内置 Pino 结构化请求日志，适合作为模块化 API 边界。https://github.com/fastify/fastify/blob/main/docs/Reference/Type-Providers.md
12. Better Auth 1.6.23 支持本地邮箱密码、数据库会话、可信 Origin 与管理访问控制；项目级角色仍由业务层统一鉴权。https://github.com/better-auth/better-auth/blob/v1.6.23/docs/content/docs/reference/options.mdx
13. Drizzle Kit 可生成并执行 PostgreSQL SQL migration，Drizzle 支持事务隔离配置和约束驱动的 upsert。https://github.com/drizzle-team/drizzle-orm-docs/blob/main/src/content/docs/pg/transactions.mdx
14. 单机不运行模型或转码时，主要压力依次是活跃 Yjs 文档内存、PostgreSQL/MinIO 共盘 I/O、媒体网络吞吐、Valkey 队列保留和观测数据，而不是静态 Web 或模型计算。
15. Hocuspocus 会在最后连接断开后持久化并卸载文档；必须开启空闲卸载、限制更新/文档大小并监控活跃文档 RSS。https://github.com/ueberdosis/hocuspocus/blob/main/packages/server/src/Hocuspocus.ts
16. PostgreSQL 官方说明 shared_buffers 在专用数据库机上可从主机内存约 25% 起步，但本项目为共置主机，应更保守；work_mem 会按查询操作和并发连接放大。https://www.postgresql.org/docs/current/runtime-config-resource.html
17. BullMQ job data 以 JSON 存入 Valkey；队列只应保存 job/asset/template ID 等小引用，不保存提示词大对象、CRDT 快照、base64 或媒体。生产 Valkey 必须 AOF 且 maxmemory-policy=noeviction。https://docs.bullmq.io/guide/jobs/job-data；https://docs.bullmq.io/guide/going-to-production
18. 单机对象存储无节点级高可用；MinIO 与 PostgreSQL 应尽量使用不同物理卷，备份必须写往另一台主机或外部对象存储。
19. 参考插件 loader 从任意 URL 获取源码后以 Blob ESM 在应用同源直接 import，仅校验 id 和 nodes；没有隔离、签名、哈希固定、minAppVersion 执行或权限模型。/home/code/Repository/github.com/Xonline-Tech/infinite-canvas/web/src/lib/canvas/plugin-loader.ts:11
20. 参考插件可读取完整图、修改任意节点/连线、调用宿主 AI、注入全局 CSS并直接使用浏览器网络/存储；其 SDK 类型可参考，但运行时只适合完全可信代码。/home/code/Repository/github.com/Xonline-Tech/infinite-canvas/web/src/types/canvas-plugin.ts:41；/home/code/Repository/github.com/Xonline-Tech/infinite-canvas/web/src/lib/canvas/plugin-runtime.ts:16
21. 对任意第三方插件，可靠隔离应来自跨源 sandboxed iframe/独立进程/WASM 加能力代理；Worker、CSP、签名和权限提示本身都不是完整安全边界。https://html.spec.whatwg.org/multipage/iframe-embed-object.html；https://wasi.dev/security
22. 设计核验确定 monorepo deployable 边界为 web/api/collab/worker，公共包承载 contracts/db/auth/authorization/canvas-model/plugin-sdk/template-dsl/jobs/media/audit；路由只作传输适配，领域模块拥有验证、授权与事务。
23. 每个画布一个 Y.Doc，节点/边使用细粒度 Y.Map、顺序使用 Y.Array/显式 order；协作服务使用短期单用途 ticket、ACL 版本失效、append update、durable snapshot、单飞压缩和空闲卸载。
24. PostgreSQL 是生成任务、配额、租约、输出和 outbox 的唯一权威；BullMQ/Valkey 可丢失后重建，只携带 job/attempt/outbox ID。
25. 模型网关安全边界必须包含 DNS 解析后 IP 校验、IPv4/IPv6/映射地址私网拒绝、重定向逐跳复验、DNS rebinding 防护、响应/事件/时间限制和网络层 egress deny。
26. 资产、提示词、发布快照、插件包、生成输出和画布快照均使用不可变版本；删除先 tombstone，GC 只处理无 live/history/queue/trash/restore 引用且超过保留期的对象，并支持 dry-run、重试和审计。
27. 发布验收必须包含 WCAG 2.2 AA 键盘/读屏场景、真实 PostgreSQL/Valkey/MinIO/Hocuspocus、伪模型供应商、SSRF harness、故障注入、跨浏览器多用户离线 E2E、负载证据和异机备份恢复。
28. 强制 Metis 缺口审查在四次调用（两次原会话、两次缩小新会话）中均无活动且未返回交付物；按回退纪律，已将五条完整设计通道和独立对抗审查的缺口逐项折入正式计划，并在交付时披露该工具不可用事实。

## Decisions (with rationale)
1. 允许复用/改编参考项目的画布模式与源码，但实施时必须保留适用的版权、来源和 AGPL 声明，并提供对应源码。
2. 不沿用 WebDAV 清单合并作为多人协作核心；原因是其缺少并发写入序列化、细粒度冲突收敛和实时 presence。
3. 不建设可自主规划/调用工具的 AI Agent 服务；服务端模型网关与生成任务执行属于普通 API 基础设施，正式纳入范围。
4. 采用 AGPL-3.0 开源策略，可在保留原始版权与法律声明的前提下复用/改编参考代码，并为网络用户提供对应源码。
5. 采用单组织私有化部署，不规划公有多租户 SaaS；仍保留组织内用户、项目成员和角色授权。
6. 实时协作与自动同步均需支持，包括多人同时编辑、presence、光标/选区和断线重连。
7. 运维后台前端与画布前端属于同一 Web 应用，通过管理员角色保护的专属入口访问。
8. 后端模型网关正式纳入范围：密钥永不下发浏览器；文本可流式转发，图片/视频采用持久化异步任务，结果写入 S3 后通过事件通道通知前端。
9. 模型网关内置 OpenAI 请求模板；管理员可创建声明式模板并进行导入/导出，后续版本增加其他官方预设。
10. 需要 URL 输入的第三方模型使用任务期短签名公网 URL；有效期覆盖排队、供应商拉取和重试，媒体本体保持私有。
11. 浏览器支持离线编辑；画布 CRDT 和已访问资源缓存在本地，重连后自动合并，服务器保存持久副本并负责权限与备份。
12. 连线只表达节点输入/上下文关系；仅支持用户手动运行单个节点，不自动执行下游、响应式触发或提供工作流编排器。
13. 生成成功后更新当前节点内容；画布只显示当前版本，但后端保留任务记录和可恢复的节点版本快照。
14. 身份系统内置本地账号，并允许管理员可选配置 OIDC；未选择外部身份源时平台仍可独立运行。
15. 权限采用全局 Admin/Member 与项目 Owner/Editor/Viewer 两层模型；HTTP API、协作通道和媒体签名使用同一服务端授权规则。
16. 项目仅对已登录且获授权的组织成员开放；不提供匿名分享、外部访客协作或公开发布页。
17. 手动运行节点时只读取直接连入的父节点，不递归收集祖先节点。
18. 连接图禁止有向环；创建边时服务端与前端均执行环检测，避免上下游和版本语义歧义。
19. 多输入默认按连线创建时间形成稳定顺序，并在节点编辑框中以列表展示和拖动重排；重排后持久化显式 edge order。
20. 请求模板 schema 覆盖同步 JSON/表单/multipart、SSE 流式文本、创建后轮询任务和供应商 Webhook 回调四种执行模式。
21. 模型网关使用管理员维护的全局域名白名单；模板不得绕过白名单、访问私网/云元数据地址，重定向后的目标也必须重新校验。
22. 模板导出不包含渠道密钥；导入后默认禁用，必须由管理员审查差异、绑定渠道并通过测试后才能启用。
23. Webhook 模板必须声明供应商签名校验、时间窗和幂等事件 ID；未验证、重放或未知任务回调拒绝处理。
24. 私有化交付以 Docker Compose 为主，编排 Web/API、协作服务、生成 worker、PostgreSQL、Valkey 和可选 MinIO，并允许外接同类托管依赖。
25. 媒体统一使用 S3 协议；默认 Compose 可启动 MinIO，同时支持切换到外部 S3 兼容对象存储。
26. 项目版本、生成记录、媒体回收站和审计日志保留期由管理员分别配置；后台清理任务可预览、执行和记录释放容量。
27. 运维后台包含总览/容量、用户/权限、模型/模板、配额/清理/审计全部能力；所有写操作单独鉴权并记录审计事件。
28. 节点编辑框的多输入列表允许拖动重排；重排后写入显式 edge order，并通过协作协议同步。
29. 测试采用 TDD，覆盖单元测试、API/数据库/对象存储集成测试及 Playwright 多用户、离线、重连协作 E2E。
30. 技术栈采用 React 19 + Vite 7 + TypeScript、Tailwind 4 + Ant Design 6、Fastify 5 + Zod 4 + OpenAPI、Better Auth 1.6.x、PostgreSQL + Drizzle、Yjs + y-indexeddb + Hocuspocus、BullMQ + Valkey、AWS SDK v3 S3 + MinIO。
31. 仓库采用 Bun workspaces + Turborepo + Biome + strict TypeScript；生产 API、协作和 worker 使用 Node LTS 运行，以降低生态兼容风险。
32. 同一 monorepo 和 Docker Compose 下分为 web、api、collab、worker 进程；管理员 UI 是 web 的受保护路由，不建立独立前端应用。
33. 资源基线暂定：轻载最低 4 vCPU/8 GiB/100-250 GB SSD；正式默认 8 vCPU/16 GiB/250 GB-1 TB NVMe；高负载 16+ vCPU/32+ GiB，并优先外置 S3 或 PostgreSQL。最终值待用户规模输入后校准。
34. 单机 Compose 为单故障点；生产验收必须包含异机备份、恢复演练、容器资源上限、磁盘 70-80% 告警、队列背压与媒体生命周期清理。
35. 用户暂不提供精确并发和媒体日增量；容量不作为规划阻塞项，交付中提供分档 sizing、可配置上限和上线前代表性负载测试，默认生产基线 8 vCPU/16 GiB。
36. 文本、图片和视频采用统一内容节点 schema：节点同时保存类型、提示词、模型/模板参数、当前内容、状态与模态特定结果引用；空节点可生成，有内容节点可重新生成。
37. 插件平台纳入完整范围，允许扩展任意节点类型；内置文本/图片/视频仍使用同一注册契约，音频等其他模态可由插件提供。
38. 文本生成成功后不保留用户可见历史；图片/视频节点保留全部历史，在卡片内分页画廊展示，可设置任意历史为主结果、手动删除，并从任意历史快速复制为新节点。
39. 插件仅由管理员安装；用户跳过来源问题，采用推荐默认：从注册表或文件导入固定摘要、发布者签名的版本化包，审核声明后启用并可回滚。
40. 管理员信任的插件以宿主同源 ESM/React 运行，不使用 iframe 隔离；这意味着插件拥有当前页面完整权限，能力 API 只保证兼容性而非安全边界，安装界面必须明确警告。
41. 插件不得包含或部署服务端自定义代码；请求模板承担第三方模型协议扩展，插件只在浏览器运行并调用宿主画布、模型网关、媒体和存储 API。
42. 模型供应商密钥始终留在后端；同源插件可代表当前用户调用其已有权限的模型网关，但不能读取密钥明文或获得管理员权限。
43. 插件由管理员安装到组织可信目录，项目 Owner 按项目启用；项目内所有协作者使用同一固定插件版本。
44. 插件更新必须由管理员手动审核权限与 schema 差异，在备份受影响节点后执行迁移，验证成功再切换，并保留回滚能力。
45. 一个项目包含多个独立画布；每个画布使用独立 Yjs 文档，项目是成员权限、插件集合、资产库和提示词库的共享边界。
46. 项目资产库管理文本、图片、视频等媒体，项目提示词库管理可复用提示词；项目内多个画布通过稳定资源 ID 引用。
47. 项目资产和提示词可由获授权用户选择发布到组织级公共库，发布时创建独立不可变版本快照。
48. 发布到组织公共库时创建带来源信息的独立不可变版本快照；源项目修改/删除不自动影响组织版本，更新必须显式发布新版。
49. 已被画布引用的项目资产/提示词删除时只从库中隐藏；节点继续固定引用原版本，待引用归零且超过管理员保留期后才物理清理。
50. 权限仅在项目级计算；项目 Owner/Editor/Viewer 覆盖项目内全部画布、资产和提示词，不增加画布级 ACL。
51. 同一节点同一时刻只允许一个活动模型任务；服务端租约锁记录操作者/任务，所有协作者实时看到状态，有权限者可取消后重试。
52. 仅项目 Owner/Editor 可运行模型，Viewer 只读；管理员可按用户/项目配置并发、日调用量、估算成本和存储配额，并继承组织默认值。
53. 浏览器断线不取消服务端任务；删除运行中节点会请求取消，无法取消的迟到结果进入任务记录/临时资产供手动恢复，不自动重建节点。
54. 协作连接使用 API 签发的短期单用途 canvas ticket；Hocuspocus 不接受客户端自报身份/角色，项目 ACL 变更会递增版本并断开已撤权连接。
55. 本地 undo 仅追踪当前用户 origin，远端编辑不进入本地撤销栈；撤销仍生成普通 Yjs 事务并受当前权限和已清理资产约束。
56. 节点任务使用 PostgreSQL partial unique constraint、租约与 fencing token；结果只有在 job、lock token、node revision/input hash 都匹配时才能写回。
57. S3 私有对象通过授权后短签名 URL 访问；API 不代理大文件，上传 finalize 必须校验对象存在、长度、MIME 与摘要，GC 与恢复均以数据库引用为准。
58. 同源插件明确归类为“完全可信前端代码”，不宣称沙箱或权限隔离；固定摘要、发布者签名、管理员审核、项目版本锁定与回滚只降低供应链风险。
59. AGPL 合规纳入发布门：保留版权/修改声明/法律入口、提供对应源码入口，并在 CI 生成 notices、依赖许可证清单和构建来源记录。
60. 首次部署通过短期、单次使用的 Setup Token 初始化首位 Admin；创建成功后令牌永久失效，后续管理员只能由现有 Admin 授权。
61. OIDC 不依据相同邮箱自动关联本地账号；必须由已登录用户显式绑定或由 Admin 审批，关联/解除均写审计事件。
62. 默认灾备目标为 RPO 24 小时、RTO 8 小时；每日生成 PostgreSQL 与 S3 清单的一致性加密备份到异机目标，加密密钥由部署者持有，并执行自动恢复验证。
63. 模型成本使用管理员选择的组织基准币种与渠道价格/汇率；并发、调用量、存储和估算成本均采用硬配额，Admin 临时覆盖必须记录原因和审计。
64. 默认保留策略优先保护创作历史：所有 live 引用及图片/视频成功历史永久保留；删除结果回收站30天，失败/迟到临时输出7天，任务元数据180天，审计365天，管理员可调整。
65. 第三方渠道强制 HTTPS；worker 在实际提交前即时生成默认15分钟的媒体签名 URL，模板最多申请2小时，所有重定向逐跳重新执行域名、DNS 与地址策略。
66. 执行环境为无 AVX 的 Westmere 级 KVM vCPU；固定 Bun 1.2.21 标准构建在已验证字节的 AVX 指令处 SIGILL。用户明确批准改用同版本官方 `bun-linux-x64-baseline.zip`，固定 SHA-256 `b7bf4b53a57c8dc3d1589222ce0a2af90210f720d2a8a79512a3e601b793590a`；当前 CPU 满足其 SSE4.2 最低要求，不允许改用主机 Bun。
67. 用户明确批准 Task 3 增补官方 `postgres@3.4.9` 与 `drizzle-kit@0.31.5`，保持与现有 `drizzle-orm@0.45.2` 兼容；生产继续使用 Node 24 LTS 以维持生态兼容性，运行时采用 `drizzle-orm/postgres-js`，迁移专用客户端固定 `max=1`。Docker 初始延期后已用于真实验收；因标准 Ryuk 启动在该执行环境中被独立 QA 证实不稳定，Task 3 测试进程明确采用进程级 `TESTCONTAINERS_RYUK_DISABLED=true`，并以 `/usr/bin/docker` 固定 argv、任务/所有者/PID 标签、启动时仅清理死亡所有者记录、信号处理与 `finally` 精确清理的显式 reaper 取代。禁止主机 PostgreSQL、模拟 Compose、全局 prune 或删除并发存活/无关 Docker 资源。
68. 用户批准 Task 4 使用官方 `mcr.microsoft.com/playwright:v1.55.0-noble` linux/amd64 OCI index `sha256:b27e719ecbfef153e13fd24e8341736733bf2658b229677eb21ff57ff5d7fb29`、amd64 child `sha256:ffc33305f7b4b04057ae4a0caa70aad4fde87454fb403a1a22e7f931707dfcf9`，固定 Chromium revision 1187 / Chrome 140.0.7339.16。浏览器作为非 root `pwuser` 在任务标签容器中运行，通过进程级 CDP endpoint 连接；不得安装主机库、使用主机浏览器或改变 Task 3 Docker 生命周期。
69. Task 8 使用官方 AWS SDK v3 包的精确版本 `@aws-sdk/client-s3@3.1116.0`、`@aws-sdk/lib-storage@3.1116.0`、`@aws-sdk/s3-request-presigner@3.1115.0`。这些版本来自官方 npm registry 的版本锁定端点，发布元数据指向 `aws/aws-sdk-js-v3` 且包含 npm 签名与 tarball integrity；原始响应和 headers 按字节归档在 `toolchain-resolution-inputs/npm/`，依赖版本、来源 URL 和快照路径绑定在 `toolchain.lock.json` 与 `docs/dependency-provenance.md`。Task 8 必须使用 `forcePathStyle: true`、`HeadObject` 的 `ChecksumMode: "ENABLED"`，不得引入替代 S3 客户端、浏览器交付 URL 或未冻结解码依赖。

## Scope IN
1. B/S 全栈平台、单组织账号体系、项目与成员权限；一个项目包含多个独立画布。
2. 无限画布、文本/图片/视频多媒体节点、前后连线、节点提示词编辑与模型生成结果。
3. 浏览器缓存、服务器持久化、事件驱动自动同步、离线写入、断线恢复、CRDT 合并和组织内实时协作。
4. 后端多模态第三方 API 能力适配、管理员凭据保管、文本流式响应、图片/视频异步任务、进度/错误/重试/取消与生成结果落盘。
5. 版本化请求模板 DSL、OpenAI 预设、管理员编辑、校验、导入与导出。
6. 后端媒体对象存储、短期签名图床 URL、访问控制、容量统计与清理。
7. 任意节点插件 SDK、注册表、可信同源运行时、能力声明、摘要/签名校验、版本兼容、节点数据迁移、安装/更新/回滚和安全测试。
8. 运维管理面板、全自动测试、安全、可观测性与私有化部署。
9. 项目级文本/图片/视频资产库与提示词库、跨画布稳定引用，以及可选发布到组织公共库。

## Scope OUT (Must NOT have)
1. 闭源发布或移除参考项目要求保留的 AGPL、版权与来源声明。
2. 可自主规划或调用工具的服务端 AI Agent，以及平台自托管基础模型推理。
3. 在请求模板中执行 JavaScript、Shell 或其他任意代码，或允许模板绕过目标主机策略读取内部网络。
4. 把图片/视频 base64 或二进制直接写入 CRDT/画布 JSON/PostgreSQL 主表。
5. 依赖客户端时间戳 last-write-wins 作为多人协作的唯一冲突策略。
6. 原生桌面客户端、移动客户端或本地常驻 Agent。
7. 自动执行下游节点、上游变化自动触发、条件/循环编排或完整工作流引擎。
8. 从任意 URL 下载并在主页面同源直接执行未经隔离、未固定摘要的第三方插件 JavaScript。

## Open questions
无。

## Approval gate
status: approved-plan-written
approach: full-scope architecture plan with TDD execution waves; no product implementation in this planning session
next-action: execute the delivered standard-review plan with start-work

## High-accuracy review state
phase: task4_recovery_plan_approved_pending_digest_binding
workspace_root: /home/code/Repository/github.com/Xonline-Tech/canvas
runtime_home: null
target: .omo/plans/ai-infinite-canvas-platform.md
plan_sha256: 47ee8fe5f4feda112c5c3b0d9f15200b39ebef02b7672982e810631c3f44ca1d
prior_review_plan_sha256: 74186833ca52e296cc7bbb39f40682e0f635282b3cca12f5ccb29a2c44b64551
review_round_id: har-20260815-006-8ed8ce1d
round_status: cancelled_to_standard
completion_cas: status=in_flight + exact workspace/runtime/target/launch/round/digest/session receipt + live digest match + echoed binding
momus:
  status: failed
  launch_id: launch-momus-har-20260815-006
  session: ses_ffcb0c4fdffeITMkO4cTgpfyZm
  result: protocol_failure_bracketed_okay_missing_receipt
independent:
  reviewer: oracle
  status: failed
  launch_id: launch-oracle-har-20260815-006
  session: ses_ffcb0c362ffejCHxeS0a4dM6pW
  result: okay

### Round har-20260815-001-dab470e1 findings
- Archived receipts: Momus launch `launch-momus-har-20260815-001`, session `ses_ffd2c246effe5kBkgD1VCNCv1Z`; Oracle launch `launch-oracle-har-20260815-001`, session `ses_ffd2c2457ffeJjdBtGWCtckupt`.
- Momus: hard protocol failure because the response omitted the required binding echo/receipt and returned `[REJECT]` instead of strict `CHANGES_REQUESTED`; substantive finding was systematic drift in draft line references.
- Oracle: `CHANGES_REQUESTED` with 25 findings covering reproducible source/toolchain pins, invalid DAG/oversized tasks, generation snapshot validation, arbitrary Yjs update validation, crash-safe writeback, sequence-bound GC, provider reconciliation, Valkey durability, presigned URL revocation, media-origin isolation, secondary-fetch SSRF, plugin review/trust/signing/migration semantics, backup epochs/key escrow, missing management UI, evidence provenance, isolated final verification, and fixed performance/security gates.
- Required action: modify the plan, recompute its digest, create fresh launch IDs and sessions, and rerun both reviewers together.

### Round har-20260815-002-d88fd305 repair record
- Expanded the plan from 54 broad tasks to 79 atomic TDD tasks and 14 waves; a canonical 79-node direct-dependency DAG plus implicit evidence edges is acyclic and body/wave-consistent.
- Pinned the only permitted reference source URL/commit/license, prohibited developer-local checkout bytes, added vendoring provenance, exact runtime/package/image lock generation and immutable documentation provenance.
- Added mandatory evidence manifests, freshness/provenance validation and isolated final verifier resources.
- Added PostgreSQL-durable Yjs ACK, server-side raw-update validation, Valkey rebuildable fanout, fenced canonical generation snapshots, deduplicated node-writeback outbox and sequence-bound reference projector/GC token protocol.
- Added provider capability/reconciliation states, comprehensive secondary-fetch SSRF routing, cookieless media origin and bounded pre-signed URL revocation semantics.
- Added canonical plugin archive signing, separate-origin preapproval runner, explicit current-user/Admin same-origin authority and recoverable migration saga.
- Added consistent backup epochs/historical-key escrow, project invitation and quota/pricing UIs, fixed load budgets, immutable vulnerability database/waiver policy and operator-CLI restore gates.
- Pre-review verifier PASS: 135029 bytes; SHA-256 `d88fd30583cd7512639a25776fdbbf8b2fc2c6c814e60e6ab0a43e455dd113e3`; 79/79 task grammar; 79/79 DAG nodes; no unknown/self/cyclic dependency, body/wave drift, mutable reference, draft line citation, stale count or fixed-contract contradiction.

### Round har-20260815-002-d88fd305 findings
- Archived receipts: Momus launch `launch-momus-har-20260815-002`, session `ses_ffd03e95dffeFP5jLpc1Cd259U`; Oracle launch `launch-oracle-har-20260815-002`, session `ses_ffd03e951ffe5EIMmvE6aoBuih`.
- Momus: hard protocol failure again because it returned `[REJECT]` without the required binding echo/receipt; substantive finding was missing task-55 dependency for tasks referencing vendored source.
- Oracle: valid bound `CHANGES_REQUESTED` with 12 findings: same-wave dependencies contradict parallel naming; source/evidence prerequisites drift; two-phase tree/commit evidence and cache isolation; time-dependent task-1 bootstrap; cross-process serialized Yjs admission; authoritative rejection/reset/replay and encoded-state limits; revoked-plugin differential validation; detached/domain-separated plugin signature; missing account/reconciliation/duplication UI/behavior; WAL/RPO/RTO/p99/WCAG/vulnerability-age gates; frozen security limits/signature algorithms; and out-of-scope audio/JSON outputs.
- Required action: repair all findings, compute a new digest, allocate fresh launch/session identities, and rerun both reviewers together.

### Round har-20260815-003-ba93451c repair record
- Renamed parallel waves to sequential phases; parallel dispatch is now only a ready-set antichain from the canonical DAG.
- Added global task-55 vendor-reference dependency expansion, excluded task 55 itself, and verified every vendored reference has a path to the pinned source task.
- Corrected task 18/19, 31/57, 47/57 and 79/57 evidence prerequisites; task 5 now validates policy contracts without claiming future channel integration.
- Added staged-tree pre-commit receipts, exact-tree post-commit receipts, isolated forced no-cache verification and F1 tree/commit/cache rejection.
- Pinned Bun 1.2.21 Linux x64 bootstrap archive SHA-256 and froze all registry/OCI resolution inputs before offline resolution.
- Added serialized per-canvas PostgreSQL admission, update ID/digest receipts, rejection quarantine/canonical reset/replay, encoded Yjs limits and cross-process jointly-invalid race tests.
- Added unavailable-plugin differential validation and detached versioned domain-separated length-framed plugin signatures.
- Added tasks 80-83 for normal account/OIDC UI, Admin manual reconciliation, canonical canvas duplication and typed node duplication.
- Added continuous WAL/hourly S3 deltas, stale alarms, deletion-resistant backup credentials, fixed 600-GiB/40-MiB/s restore qualification, p99 gates, no standard-profile escape, all WCAG A/AA failure and vulnerability DB maximum age 7 days.
- Added frozen CRDT/upload/provider/webhook/archive/time/rate maxima, exact preview MIME and webhook algorithms, and removed core audio/JSON canonical outputs.
- Pre-review verifier PASS: 146284 bytes; SHA-256 `ba93451c511c9889ee80c55f45f83e66ad46f0c47684211c267585e766916d53`; 83/83 task grammar and DAG nodes; no unknown/self/cyclic edge, phase/body drift, stale reference or unresolved round-2 semantic finding.

### Round har-20260815-003-ba93451c findings
- Archived receipts: Momus launch `launch-momus-har-20260815-003`, session `ses_ffcdae064ffei9kXuw6ukPkjQL`; Oracle launch `launch-oracle-har-20260815-003`, session `ses_ffcdadf15ffeMxjCPtt2FZYDyT`.
- Momus: substantive review approved the exact digest and echoed all binding fields, but returned bracketed `**[OKAY]**` instead of the required standalone `OKAY`; this is a hard protocol failure.
- Oracle: valid bound `CHANGES_REQUESTED` with two task-83 contradictions: an asynchronous projector failure cannot roll back an already committed/ACKed Yjs duplicate, and running-source duplication was simultaneously allowed by implementation text and rejected by QA.
- Required action: make task 83 preserve an admitted duplicate under projector retry/hold semantics, allow a running-source canonical snapshot to create an idle clone, recompute digest, and rerun both fresh reviewers.

### Round har-20260815-004-fa73afd7 repair record
- Task 83 now snapshots a running source at its admitted sequence into an idle/unlocked clone; source task identity/lease/status are never copied and later source writeback cannot affect the clone.
- Task 83 now distinguishes pre-admission atomic failure from post-ACK asynchronous projection: a projector failure preserves the admitted clone, retains a conservative GC hold and retries/rebuilds task 71 to the acknowledged sequence.
- Pre-review verifier PASS: 146570 bytes; SHA-256 `fa73afd7d59f30044c9054975b96fbcef8145f4e88a086c3f2bf8194cc1102a5`; all 83 task grammar/DAG/implicit-rule/phase and prior semantic checks pass.

### Round har-20260815-004-fa73afd7 findings
- Archived receipts: Momus launch `launch-momus-har-20260815-004`, session `ses_ffcce345fffebKpxMREwdXeJyo`; Oracle launch `launch-oracle-har-20260815-004`, session `ses_ffcce3432ffeC0CVQb7er0sfUN`.
- Momus: substantive review approved the digest but again returned bracketed `**[OKAY]**` and omitted the required binding/process receipt; hard protocol failure.
- Oracle: valid bound `CHANGES_REQUESTED` with four findings: raw Yjs updates cannot replay across rejected client-clock gaps; task 83 must execute server-side under admission lock after tasks 21/67/71; S3 delta backup must replicate object bytes off-host before publishing manifests; media decode dimension/pixel/duration/frame-rate/track limits must be exact.
- Required action: repair all four findings, recompute digest, and launch two fresh review sessions.

### Round har-20260815-005-b73df32f repair record
- Replaced raw Yjs pending replay with typed-intent journaling and re-execution against a fresh Y.Doc/client identity; rejected update and causal raw suffix are quarantined/export-only, while unrelated typed intents receive new clocks/IDs/digests.
- Moved task 83 to Phase/Wave 12 with dependencies 21/67/71; server executes commandId/sourceRevision intent under per-canvas admission lock and orders deterministically against source writeback.
- Required encrypted off-host replication and checksum/key confirmation of each changed S3 object-version payload before delta-manifest publication/hold release; restore destroys primary S3.
- Fixed image dimensions/pixels/animation frames and video resolution/duration/fps/track defaults and maxima, applied during bounded header/probe before expensive decode.
- Pre-review verifier PASS: 146949 bytes; SHA-256 `b73df32f23705c411fdedd8bbcfcabb6151517cf843680f454b7c298e8f67088`; all 83 grammar/DAG/phase/prior semantic checks pass.

### Round har-20260815-005-b73df32f findings
- Archived receipts: Momus launch `launch-momus-har-20260815-005`, session `ses_ffcc2302affezR5VXq3zgtVCzn`; Oracle launch `launch-oracle-har-20260815-005`, session `ses_ffcc23030ffeEK69bJ5BNSehJo`.
- Momus: substantive approval but fifth bracketed `**[OKAY]**` with omitted binding/process receipt despite explicit prohibition; hard protocol failure.
- Oracle: valid bound `CHANGES_REQUESTED` with four findings: cumulative media decode/probe budgets and both ingestion paths; explicit inline-byte versus remote-stream provenance; byte-exact plugin signature grammar plus fixed hexadecimal vector; task 47 typo assigning membership to task 73 instead of 79.
- Required action: repair all four, recompute digest and rerun fresh reviewers.

### Round har-20260815-006-8ed8ce1d repair record
- Added exact cumulative animation pixels/RGBA bytes/peak RSS and media probe read/time/RSS/sample/concurrency budgets; tasks 8/9 and 31 test default and hard boundaries.
- Defined provider provenance: tasks 29/30 own bounded inline bytes and task 62 exclusively owns remote URL streams consumed by task 31.
- Defined RFC8785 file-table bytes, exact SHA-256 inputs, u64be-framed Ed25519 wire grammar and complete 154-byte hexadecimal vector/public key/hash/signature; independent Node/OpenSSL recomputation passed.
- Corrected task 47 membership UI ownership from task 73 to task 79.
- Pre-review verifier PASS: 148891 bytes; SHA-256 `8ed8ce1d21d0ce211a0cbf81552b40c16d1fc6a295c42fd36794b92867705055`; all 83 structure/DAG/phase/prior semantics and fixed vector verification pass.

### Round har-20260815-006-8ed8ce1d findings
- Archived receipts: Momus launch `launch-momus-har-20260815-006`, session `ses_ffcb0c4fdffeITMkO4cTgpfyZm`; Oracle launch `launch-oracle-har-20260815-006`, session `ses_ffcb0c362ffejCHxeS0a4dM6pW`.
- Oracle: valid descriptor-bound, process-identified, unconditional standalone `OKAY` for exact digest `8ed8ce1d21d0ce211a0cbf81552b40c16d1fc6a295c42fd36794b92867705055`; no findings remain.
- Momus: substantive sixth approval of task/DAG/reference/QA consistency, but native response again returned `**[OKAY]**` and omitted all mandatory binding/process fields despite explicit format prohibition; hard protocol failure.
- Blocker: six fresh Momus launches demonstrate a stable native response-format incompatibility. The strict high-accuracy workflow cannot mark review complete or deliver while this lane lacks a valid receipt/token.

### User resolution of reviewer-protocol blocker
- User explicitly selected `切换标准交付`, cancelling the strict high-accuracy completion condition.
- Delivery basis: exact plan digest `8ed8ce1d21d0ce211a0cbf81552b40c16d1fc6a295c42fd36794b92867705055`; full structural pre-review PASS; valid unconditional Oracle `OKAY`; six substantive Momus approvals whose native formatting was retained as non-binding review evidence only.

### Execution amendment: official Bun baseline
- Runtime evidence confirmed the previously pinned standard Bun 1.2.21 executable traps on an AVX `vmovdqu ymm0` instruction while the KVM guest exposes Westmere/SSE4.2 without AVX/AVX2/xsave; archive corruption, loader, environment and seccomp were excluded.
- User explicitly approved the official same-version baseline artifact and fixed SHA recorded in Decision 66; host Bun substitution remains forbidden.
- Amended plan structural validation PASS: 149045 bytes, SHA-256 `24c98884d13532a3fb504c6c61a7e3ec7f7eb0813ea907abf45c9daa35720a30`; 83 tasks, DAG and 14 phases unchanged.

### Execution amendment: Task 3 PostgreSQL toolchain
- The user explicitly approved the exact official package additions and Docker deferral recorded in Decision 67.
- Real-container QA later replaced nondeterministic Ryuk startup with the Decision 67 explicit label-scoped lifecycle; this changes test resource ownership mechanics only, not Task 3 database behavior or scheduling.
- Previous plan SHA-256 `24c98884d13532a3fb504c6c61a7e3ec7f7eb0813ea907abf45c9daa35720a30` is archived at `planning/plan-revisions/24c98884d13532a3fb504c6c61a7e3ec7f7eb0813ea907abf45c9daa35720a30.md`; historical receipts resolve by that exact SHA while new receipts bind the current plan.
- Current amended plan metadata: 149348 bytes, SHA-256 `74186833ca52e296cc7bbb39f40682e0f635282b3cca12f5ccb29a2c44b64551`; 83 tasks, dependencies and 14 phases unchanged.
- Blocked-state governance amendment: predecessor plan SHA-256 `cd0f91c6df309cb769321af0a6ed327d63182acf20a484422a30c26db27c947f` is archived at `planning/plan-revisions/cd0f91c6df309cb769321af0a6ed327d63182acf20a484422a30c26db27c947f.md`; current plan SHA-256 is `135d7ef3f6139268c831e2c74756b716764f11d72da45f2f74cbe13f5a9fa617`, with `[~]` Task 8 blocked and completed checkboxes preserved.
- Governance reconciliation: predecessor plan SHA-256 `62597dcc429c9d53f2cabc2ec04f14f218b6e9113f2aa7102ff0403d006a2cc8` is archived at `planning/plan-revisions/62597dcc429c9d53f2cabc2ec04f14f218b6e9113f2aa7102ff0403d006a2cc8.md`; current plan SHA-256 is `47ee8fe5f4feda112c5c3b0d9f15200b39ebef02b7672982e810631c3f44ca1d`, with `[~]` Tasks 8, 9, 11, 12 and 57 blocked, Tasks 10 and 78 checked, and all other checkbox markers preserved.

### Execution amendment: Task 4 containerized browser evidence
- The user approved the exact official Playwright image and browser versions recorded in Decision 68 after the host proved unable to load Chromium without system libraries.
- Previous plan SHA-256 `74186833ca52e296cc7bbb39f40682e0f635282b3cca12f5ccb29a2c44b64551` is archived at `planning/plan-revisions/74186833ca52e296cc7bbb39f40682e0f635282b3cca12f5ccb29a2c44b64551.md`; Task 1/2/3/55/74 historical receipts continue resolving by exact SHA.
- Current amended plan metadata: 150339 bytes, SHA-256 `bd139f834e91fcf428ccc5898bf3fe52b363762f965b1fbd76f780858a09416d`; 83 tasks, dependencies and 14 phases unchanged.

### Task 4 recovery planning state
- Intent: CLEAR. Review modifier: absent; dual high-accuracy review is not required.
- Topology lock:
  1. `auth-implementation` | preserve the committed Better Auth/PostgreSQL/Fastify/setup UI behavior and apply only evidence-driven hardening | active | `packages/auth/src/local/`, `apps/api/src/modules/auth/`, `apps/web/src/setup.tsx`
  2. `browser-toolchain-amendment` | finish Decision 68, archived-plan resolution, frozen Playwright OCI inputs and container lifecycle without host libraries | active | `.omo/plans/ai-infinite-canvas-platform.md`, `planning/plan-revisions/`, `toolchain-resolution-inputs/oci/playwright.*`, `scripts/test-e2e.sh`
  3. `acceptance-regressions` | cover expiry, concurrent setup, preexisting account, session rotation/revoke, Fetch Metadata, secret storage/log scans, setup disappearance and viewport/accessibility evidence | active | `tests/integration/auth-local*.test.ts`, `e2e/setup*.ts`
  4. `evidence-and-commit` | generate a new verified-Bun browser red artifact, run the exact ten-command fresh sequence, publish pre receipt, amend the sole Task 4 commit and finalize | active | `packages/testkit/src/evidence/`, `scripts/evidence-pre-operation.ts`, `.omo/evidence/`
  5. `cleanup-and-independent-gate` | remove only Task 4 browser/DB/server/cache/secret resources, preserve unrelated Docker state and require independent confirmation | active | Task 3 label-scoped Docker lifecycle and Task 74 evidence verifier
- Verified facts:
  - HEAD `379b789f6ac0cce203744912c964f1e0ecac67cd` contains the Task 4 implementation; its parent is confirmed Task 6 `233a7b9e13c4433893562296ee36221691ce9268`.
  - The feature worktree has 15 modified tracked plus 6 untracked Task 4 recovery paths, zero staged paths, zero unrelated paths and no post-commit changes under `apps/` or core auth/db/config packages.
  - The amended plan and DAG agree on SHA-256 `bd139f834e91fcf428ccc5898bf3fe52b363762f965b1fbd76f780858a09416d`; the previous plan archive hashes to its filename.
  - Containerized Chromium E2E passed with Playwright 1.55.0/Chrome 140, but no valid new failing-first, pre receipt or final receipt exists.
  - Existing receipt schema records screenshot metadata but does not yet require DOM/accessibility evidence named by the plan.
- Adopted reversible defaults:
  - Preserve the implementation instead of rewriting it.
  - Move token/state validation before password hashing to bound unauthenticated CPU work.
  - Inject a clock into setup-token config expiry validation rather than calling `Date.now()` directly.
  - Treat `/api/setup/status` as intentionally unauthenticated and non-identifying; add response-shape/rate-limit-ready tests rather than adding session auth.
  - Keep Chromium-only Task 4 E2E because cross-engine application coverage belongs to later accessibility/release tasks; record exact container/browser identity now.
  - Test strategy remains TDD plus real PostgreSQL and real containerized browser QA.
- Dirty-worktree guard: preserve all 21 current recovery paths; no reset, checkout, clean or broad staging. The execution worker must derive owned files mechanically from the confirmed Task 6 parent and reject unrelated additions.
- Approval gate: user approved writing the Task 4 recovery plan. The plan binding remains the existing Decision 68 plan SHA; execution resumes later through `$start-work` in a separate worker session.
- Metis gap review: inconclusive after two bounded no-delivery attempts; repository facts and the three read-only explorer passes above are the authoritative planning basis. No implementation authorization is inferred from this fallback.
<!-- When exploration is exhausted and unknowns are answered, set status: awaiting-approval. -->
<!-- That durable record is the loop guard: on a later turn read it and resume at the gate instead of re-running exploration. -->
