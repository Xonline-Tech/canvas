export const expectedDependencies = Object.freeze({
  "@aws-sdk/client-s3": "3.1116.0",
  "@aws-sdk/lib-storage": "3.1116.0",
  "@aws-sdk/s3-request-presigner": "3.1115.0",
  "@biomejs/biome": "2.2.4",
  "@hocuspocus/server": "3.2.4",
  "@playwright/test": "1.55.0",
  "@types/node": "24.3.0",
  "@types/react": "19.1.12",
  "@types/react-dom": "19.1.9",
  antd: "6.6.0",
  "better-auth": "1.6.23",
  bullmq: "5.58.0",
  "drizzle-orm": "0.45.2",
  "drizzle-kit": "0.31.5",
  "fast-check": "4.3.0",
  fastify: "5.12.0",
  postgres: "3.4.9",
  react: "19.2.8",
  "react-dom": "19.2.8",
  tailwindcss: "4.3.3",
  testcontainers: "11.5.1",
  turbo: "2.5.6",
  typescript: "5.9.3",
  vite: "7.3.1",
  vitest: "4.1.8",
  yjs: "13.6.27",
  zod: "4.4.3",
});

export const expectedImages = Object.freeze({
  node: Object.freeze({
    reference: "node:24-bookworm-slim",
    digest: "3638d9a6fe4030bd716be989438248074489337ba3275657f93595428be4fc03",
    source:
      "https://registry-1.docker.io/v2/library/node/manifests/24-bookworm-slim",
  }),
  postgres: Object.freeze({
    reference: "postgres:17-bookworm",
    digest: "84560e3b9c6874893fc4e2854f5dc3e7c1a37bc9d1dfd7a8c641310ae22ba5ad",
    source:
      "https://registry-1.docker.io/v2/library/postgres/manifests/17-bookworm",
  }),
  valkey: Object.freeze({
    reference: "valkey/valkey:8-bookworm",
    digest: "fea8b3e67b15729d4bb70589eb03367bab9ad1ee89c876f54327fc7c6e618571",
    source:
      "https://registry-1.docker.io/v2/valkey/valkey/manifests/8-bookworm",
  }),
  caddy: Object.freeze({
    reference: "caddy:2.10.2-alpine",
    digest: "4c6e91c6ed0e2fa03efd5b44747b625fec79bc9cd06ac5235a779726618e530d",
    source:
      "https://registry-1.docker.io/v2/library/caddy/manifests/2.10.2-alpine",
  }),
  minio: Object.freeze({
    reference: "minio/minio:RELEASE.2025-07-23T15-54-02Z",
    digest: "d249d1fb6966de4d8ad26c04754b545205ff15a62e4fd19ebd0f26fa5baacbc0",
    source:
      "https://registry-1.docker.io/v2/minio/minio/manifests/RELEASE.2025-07-23T15-54-02Z",
  }),
  playwright: Object.freeze({
    reference: "mcr.microsoft.com/playwright:v1.55.0-noble",
    digest: "b27e719ecbfef153e13fd24e8341736733bf2658b229677eb21ff57ff5d7fb29",
    childDigest:
      "sha256:ffc33305f7b4b04057ae4a0caa70aad4fde87454fb403a1a22e7f931707dfcf9",
    user: "pwuser",
    chromiumRevision: "1187",
    browserVersion: "140.0.7339.16",
    source: "https://mcr.microsoft.com/v2/playwright/manifests/v1.55.0-noble",
  }),
});
