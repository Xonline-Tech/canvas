import { existsSync } from "node:fs";
import { EvidenceError } from "./errors";
import { type FileProof, fileProof } from "./files";

const planIdPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const sha256Pattern = /^[a-f0-9]{64}$/;

export const resolvePlanRevision = (
  root: string,
  plan: string,
  expectedSha256: string,
): FileProof => {
  if (!planIdPattern.test(plan)) {
    throw new EvidenceError("plan", `invalid plan id: ${plan}`);
  }
  if (!sha256Pattern.test(expectedSha256)) {
    throw new EvidenceError("plan", `invalid plan SHA-256: ${expectedSha256}`);
  }
  const currentPath = `.omo/plans/${plan}.md`;
  const current = fileProof(root, currentPath);
  if (current.sha256 === expectedSha256) return current;

  const revisionPath = `planning/plan-revisions/${expectedSha256}.md`;
  if (!existsSync(`${root}/${revisionPath}`)) {
    throw new EvidenceError(
      "plan",
      `plan revision is missing: ${expectedSha256}`,
    );
  }
  const revision = fileProof(root, revisionPath);
  if (revision.sha256 !== expectedSha256) {
    throw new EvidenceError(
      "plan",
      "plan revision SHA does not match its name",
    );
  }
  return revision;
};
