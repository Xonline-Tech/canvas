import { runLifecycleCases } from "./fixture-lifecycle-cases";
import { runLegacyReceiptMutationCases } from "./fixture-receipt-cases";
import { invokeAccepted, verifyArguments, withFixture } from "./fixture-runner";
import { runSecurityReceiptCases } from "./fixture-security-cases";
import { runStateMutationCases } from "./fixture-state-cases";

export type FixtureOptions = {
  readonly cliPath: string;
  readonly programRoot: string;
};

export const runEvidenceFixtures = (options: FixtureOptions): number => {
  withFixture(options.cliPath, options.programRoot, (context) =>
    invokeAccepted(context, "valid receipt", verifyArguments(context.fixture)),
  );
  return (
    runLegacyReceiptMutationCases(options) +
    runLifecycleCases(options) +
    runSecurityReceiptCases(options) +
    runStateMutationCases(options)
  );
};
