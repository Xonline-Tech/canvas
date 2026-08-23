import type { CanvasId, OrgId, ProjectId, UserId } from "@canvas/contracts";
import type { CanvasRecord, MemberRecord, ProjectRecord } from "./types";

type IsAssignable<From, To> = [From] extends [To] ? true : false;
type ExpectTrue<Value extends true> = Value;
type ExpectFalse<Value extends false> = Value;

type ProjectIdIsBranded = ExpectTrue<
  IsAssignable<ProjectRecord["id"], ProjectId>
>;
type ProjectOrgIdIsBranded = ExpectTrue<
  IsAssignable<ProjectRecord["organizationId"], OrgId>
>;
type CanvasIdIsBranded = ExpectTrue<IsAssignable<CanvasRecord["id"], CanvasId>>;
type CanvasProjectIdIsBranded = ExpectTrue<
  IsAssignable<CanvasRecord["projectId"], ProjectId>
>;
type MemberUserIdIsBranded = ExpectTrue<
  IsAssignable<MemberRecord["userId"], UserId>
>;
type PlainProjectIdIsRejected = ExpectFalse<
  IsAssignable<string, ProjectRecord["id"]>
>;
type WrongProjectIdBrandIsRejected = ExpectFalse<
  IsAssignable<CanvasId, ProjectRecord["id"]>
>;
type WrongCanvasIdBrandIsRejected = ExpectFalse<
  IsAssignable<ProjectId, CanvasRecord["id"]>
>;

export type ProjectRecordBrandFixture =
  | ProjectIdIsBranded
  | ProjectOrgIdIsBranded
  | CanvasIdIsBranded
  | CanvasProjectIdIsBranded
  | MemberUserIdIsBranded
  | PlainProjectIdIsRejected
  | WrongProjectIdBrandIsRejected
  | WrongCanvasIdBrandIsRejected;
