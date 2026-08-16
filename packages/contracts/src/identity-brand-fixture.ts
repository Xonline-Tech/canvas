import type {
  AssetId,
  AssetVersionId,
  AuditId,
  CanvasId,
  EventId,
  InvitationId,
  JobId,
  NodeId,
  OrgId,
  PluginId,
  PluginVersionId,
  ProjectId,
  PromptId,
  PromptVersionId,
  ProviderChannelId,
  PublicationId,
  SessionId,
  TemplateId,
  TemplateVersionId,
  UploadId,
  UserId,
} from "./ids";

type IdentityTypes = {
  readonly OrgId: OrgId;
  readonly UserId: UserId;
  readonly SessionId: SessionId;
  readonly ProjectId: ProjectId;
  readonly CanvasId: CanvasId;
  readonly NodeId: NodeId;
  readonly AssetId: AssetId;
  readonly AssetVersionId: AssetVersionId;
  readonly PromptId: PromptId;
  readonly PromptVersionId: PromptVersionId;
  readonly JobId: JobId;
  readonly ProviderChannelId: ProviderChannelId;
  readonly TemplateId: TemplateId;
  readonly TemplateVersionId: TemplateVersionId;
  readonly PluginId: PluginId;
  readonly PluginVersionId: PluginVersionId;
  readonly PublicationId: PublicationId;
  readonly EventId: EventId;
  readonly AuditId: AuditId;
  readonly InvitationId: InvitationId;
  readonly UploadId: UploadId;
};

type IdentityName = keyof IdentityTypes;
type IsAssignable<From, To> = [From] extends [To] ? true : false;
type ExpectTrue<Value extends true> = Value;
type ExpectFalse<Value extends false> = Value;

type IdentityStringAssignments = {
  [Name in IdentityName]: IsAssignable<IdentityTypes[Name], string>;
}[IdentityName];

type PlainStringAssignments = {
  [Name in IdentityName]: IsAssignable<string, IdentityTypes[Name]>;
}[IdentityName];

type PairwiseIdentityAssignments = {
  [From in IdentityName]: {
    [To in Exclude<IdentityName, From>]: IsAssignable<
      IdentityTypes[From],
      IdentityTypes[To]
    >;
  }[Exclude<IdentityName, From>];
}[IdentityName];

type AssertAllStringAssignable = ExpectTrue<
  Exclude<IdentityStringAssignments, true> extends never ? true : false
>;
type AssertNoPlainStringAssignments = ExpectFalse<
  Extract<PlainStringAssignments, true>
>;
type AssertNoPairwiseAssignments = ExpectFalse<
  Extract<PairwiseIdentityAssignments, true>
>;

export type IdentityBrandFixture =
  | AssertAllStringAssignable
  | AssertNoPlainStringAssignments
  | AssertNoPairwiseAssignments;
