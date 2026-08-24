import {
  planDescriptor,
  readContainedText,
} from "../../packages/testkit/src/evidence/paths";
import { parsePlan } from "../../packages/testkit/src/evidence/plan-parser";
import {
  COPYRIGHT_OBSERVATION,
  LICENSE_ID,
  SOURCE_COMMIT,
  SOURCE_TREE,
  SOURCE_URL,
} from "./authority";
import { CONSUMER_TASK_IDS } from "./consumer-contract";
import { ThirdPartyError } from "./errors";

const PLAN_SHA256 =
  "135d7ef3f6139268c831e2c74756b716764f11d72da45f2f74cbe13f5a9fa617";
const PLAN_PATH = ".omo/plans/ai-infinite-canvas-platform.md";
const SOURCE_URL_CONTRACT =
  "https://github.com/Xonline-Tech/infinite-canvas.git";
const SOURCE_COMMIT_CONTRACT = "d58b989c4f7e21a313e4eeddb93a9702c21520af";
const SOURCE_TREE_CONTRACT = "16394973275a7f1d60790a4e441f64425a0639bf";
const LICENSE_CONCLUSION_CONTRACT = "AGPL-3.0-only";
const COPYRIGHT_OBSERVATION_CONTRACT =
  "No project-level copyright, SPDX, license, or later-version notice was present in selected source blobs; FSF copyright belongs to the copied license text only";
const fixedSourcePattern =
  /only permitted reference-code source is `([^`]+)` at commit `([a-f0-9]{40})`, licensed (AGPL-3\.0)\./;
const task55Pattern =
  /- \[[ x~]\] 55\.[\s\S]+?Fetch only `([^`]+)@([a-f0-9]{40})`[\s\S]+?Acceptance criteria: `bun run third-party:verify`/;

export const verifyPlanContract = (root: string): void => {
  verifyPlanAuthority(root, {
    sourceUrl: SOURCE_URL,
    sourceCommit: SOURCE_COMMIT,
    sourceTree: SOURCE_TREE,
    licenseConclusion: LICENSE_ID,
    copyrightObservation: COPYRIGHT_OBSERVATION.detail,
    consumerTaskIds: CONSUMER_TASK_IDS,
  });
};

export type PlanAuthority = {
  readonly sourceUrl: string;
  readonly sourceCommit: string;
  readonly sourceTree: string;
  readonly licenseConclusion: string;
  readonly copyrightObservation: string;
  readonly consumerTaskIds: readonly number[];
};

export const verifyPlanAuthority = (
  root: string,
  authority: PlanAuthority,
): void => {
  const descriptor = planDescriptor(root, "ai-infinite-canvas-platform");
  const parsed = parsePlan(descriptor);
  if (parsed.sha256 !== PLAN_SHA256) {
    throw new ThirdPartyError("plan SHA-256 differs from Task55 authority");
  }
  const source = readContainedText(root, PLAN_PATH, "Task55 plan contract");
  const fixed = fixedSourcePattern.exec(source);
  const task55 = task55Pattern.exec(source);
  if (
    authority.sourceUrl !== SOURCE_URL_CONTRACT ||
    authority.sourceCommit !== SOURCE_COMMIT_CONTRACT ||
    authority.sourceTree !== SOURCE_TREE_CONTRACT
  ) {
    throw new ThirdPartyError("plan machine source contract drifted");
  }
  if (
    authority.licenseConclusion !== LICENSE_CONCLUSION_CONTRACT ||
    authority.copyrightObservation !== COPYRIGHT_OBSERVATION_CONTRACT
  ) {
    throw new ThirdPartyError("plan machine legal contract drifted");
  }
  if (
    fixed?.[1] !== SOURCE_URL_CONTRACT ||
    fixed[2] !== SOURCE_COMMIT_CONTRACT ||
    fixed[3] !== "AGPL-3.0" ||
    task55?.[1] !== SOURCE_URL_CONTRACT ||
    task55[2] !== SOURCE_COMMIT_CONTRACT
  ) {
    throw new ThirdPartyError("plan source, commit, or AGPL contract drifted");
  }
  const referenced = parsed.tasks
    .filter((task) => task.referencesVendor)
    .map((task) => Number(task.id));
  if (
    JSON.stringify(referenced) !== JSON.stringify(authority.consumerTaskIds)
  ) {
    throw new ThirdPartyError("plan vendor consumer tasks drifted");
  }
};
