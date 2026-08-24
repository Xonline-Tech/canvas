# Dependency Provenance

Runtime, package, and image inputs are frozen in `toolchain.lock.json` and `toolchain-resolution-inputs/`.

- Bun: https://github.com/oven-sh/bun/releases/tag/bun-v1.2.21
- Better Auth: https://github.com/better-auth/better-auth/tree/v1.6.23
- Postgres.js 3.4.9 source commit: https://github.com/porsager/postgres/tree/e7dfa14519f363229ccc3ead7b1b2f2051937efb
- Drizzle Kit 0.31.5 source tag: https://github.com/drizzle-team/drizzle-orm/tree/drizzle-kit%400.31.5
- Playwright Docker v1.55.0 Noble linux/amd64 index `mcr.microsoft.com/playwright@sha256:b27e719ecbfef153e13fd24e8341736733bf2658b229677eb21ff57ff5d7fb29`, child `sha256:ffc33305f7b4b04057ae4a0caa70aad4fde87454fb403a1a22e7f931707dfcf9`, Chromium revision 1187 / Chrome 140.0.7339.16.
- Task 8 AWS SDK v3: `@aws-sdk/client-s3@3.1116.0`, `@aws-sdk/lib-storage@3.1116.0`, and `@aws-sdk/s3-request-presigner@3.1115.0`. Official immutable npm registry responses, headers, tarball integrity, AWS source repository, and npm signature metadata are archived under `toolchain-resolution-inputs/npm/`.
