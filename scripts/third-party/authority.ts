export const SOURCE_URL =
  "https://github.com/Xonline-Tech/infinite-canvas.git" as const;
export const SOURCE_COMMIT =
  "d58b989c4f7e21a313e4eeddb93a9702c21520af" as const;
export const SOURCE_TREE = "16394973275a7f1d60790a4e441f64425a0639bf" as const;
export const LICENSE_ID = "AGPL-3.0-only" as const;
export const VENDOR_ROOT = "vendor/reference/infinite-canvas" as const;

export const COPYRIGHT_OBSERVATION = {
  status: "not-observed",
  detail:
    "No project-level copyright, SPDX, license, or later-version notice was present in selected source blobs; FSF copyright belongs to the copied license text only",
} as const;

export const PINNED_ENTRIES = [
  {
    sourcePath: "LICENSE",
    gitBlobSha1: "29ebfa545f5580919a4e884d7014d7a3eb2df762",
    byteSha256:
      "20b067f86de375aae6db0f283ab2e65de24d537733b89bd58432c101259d84cf",
    size: 34522,
    mode: "100644",
    headerStatus: "license-text-copyright-not-project-notice",
  },
  {
    sourcePath: "web/src/components/canvas/canvas-connections.tsx",
    gitBlobSha1: "95cbb7a914bee2a79ba92a4adf4526baee2adb6b",
    byteSha256:
      "877a068eb577d4a03bb079aa9b4b4108c2606b82a94c04707d68bf5b886b16b8",
    size: 3565,
    mode: "100644",
    headerStatus: "no-copyright-or-license-header-observed",
  },
  {
    sourcePath: "web/src/components/canvas/canvas-node-generation.ts",
    gitBlobSha1: "9d46e5b40435ab0ae78a2da2659f9de3df570902",
    byteSha256:
      "f9a7b88b131d29f3de54b3297b66798e2fc1df8f93deb4fb9de231e4e3a4acd6",
    size: 8310,
    mode: "100644",
    headerStatus: "no-copyright-or-license-header-observed",
  },
  {
    sourcePath: "web/src/components/canvas/infinite-canvas.tsx",
    gitBlobSha1: "31cbbbf4bd979cc5d568056beac90e3b7bd16c47",
    byteSha256:
      "804aaf5c270b5b5c2106953f0d10894556dadd0f18c3a7da2a4649d62ce7415e",
    size: 10860,
    mode: "100644",
    headerStatus: "no-copyright-or-license-header-observed",
  },
  {
    sourcePath: "web/src/services/api/image.ts",
    gitBlobSha1: "e062a0936b4bdb5f70923446f224fcfc3f8a9d82",
    byteSha256:
      "f5d09fb2512f88fd02ea43e4e7dc802da996d2c927af337569d8aeb83e580b1f",
    size: 41398,
    mode: "100644",
    headerStatus: "no-copyright-or-license-header-observed",
  },
  {
    sourcePath: "web/src/services/app-sync.ts",
    gitBlobSha1: "22d87a4b221396249770dff0450cebe187a08c07",
    byteSha256:
      "402baea3b914cff65c06c81e0bf7089f08f8dd6fccb8979dee7b168a783a77a4",
    size: 39510,
    mode: "100644",
    headerStatus: "no-copyright-or-license-header-observed",
  },
  {
    sourcePath: "web/src/services/image-storage.ts",
    gitBlobSha1: "e38e170d9ebfd93a5607d757d5eb5a08f6ead1b4",
    byteSha256:
      "45338fe64fe3694704a843b5c55827eb9394a1af58a985a3529d3b0ec8978be5",
    size: 3878,
    mode: "100644",
    headerStatus: "no-copyright-or-license-header-observed",
  },
  {
    sourcePath: "web/src/stores/canvas/use-canvas-store.ts",
    gitBlobSha1: "9d4547297facf0a1cd917c37bacf00f87ec0c4df",
    byteSha256:
      "72cf1635a9ace148889f202ebe29500b927fbeb92a5e1fe6ba68128214a0c5d6",
    size: 6193,
    mode: "100644",
    headerStatus: "no-copyright-or-license-header-observed",
  },
  {
    sourcePath: "web/src/stores/use-config-store.ts",
    gitBlobSha1: "d00e32eba0a4d20370c1473a83ea087f586fef1c",
    byteSha256:
      "8d7a30a2f6884c0ea6d4a2b391850d8f7b0ad74c20147416cbfc7ed0a083f267",
    size: 17626,
    mode: "100644",
    headerStatus: "no-copyright-or-license-header-observed",
  },
  {
    sourcePath: "web/src/types/canvas-plugin.ts",
    gitBlobSha1: "e190b20167c87ddab53f15001aac9e663663afcf",
    byteSha256:
      "62dfe2a62e20222aaf7deabce31930efa02faef677e5bfcf3fa8dcbde93e4538",
    size: 7369,
    mode: "100644",
    headerStatus: "no-copyright-or-license-header-observed",
  },
  {
    sourcePath: "web/src/types/canvas.ts",
    gitBlobSha1: "20375b98930900871b1e5f7e9248f543d1f8e60e",
    byteSha256:
      "be0dae9a8abfa2897f6cbbbefbb62c0696e0dec8419301eb749f33d0e117a060",
    size: 3827,
    mode: "100644",
    headerStatus: "no-copyright-or-license-header-observed",
  },
] as const;

export const EXCLUDED_SOURCE_PATHS = [
  "web/package.json",
  "web/src/stores/use-user-store.ts",
] as const;
