import {
  type Capability,
  GLOBAL_ROLES,
  type GlobalRole,
  PROJECT_CAPABILITIES,
  PROJECT_ROLES,
  type ProjectRole,
} from "@canvas/contracts";

const MEMBER_ROLE_PERMISSIONS: Readonly<
  Record<ProjectRole, readonly Capability[]>
> = {
  Owner: [
    "organization:read",
    "project:manage",
    "project:manage_members",
    "project:read",
    "canvas:read",
    "canvas:write",
    "asset:read",
    "asset:write",
    "prompt:read",
    "prompt:write",
    "generation:submit",
    "audit:read",
  ],
  Editor: [
    "organization:read",
    "project:read",
    "canvas:read",
    "canvas:write",
    "asset:read",
    "asset:write",
    "prompt:read",
    "prompt:write",
    "generation:submit",
    "audit:read",
  ],
  Viewer: [
    "organization:read",
    "project:read",
    "canvas:read",
    "asset:read",
    "prompt:read",
    "audit:read",
  ],
};

export type RoleCapabilityInput = {
  readonly globalRole: GlobalRole;
  readonly projectRole: ProjectRole;
  readonly capability: Capability;
};

export type RoleCapabilityCell = RoleCapabilityInput & {
  readonly allowed: boolean;
};

const memberAllows = (
  projectRole: ProjectRole,
  capability: Capability,
): boolean => MEMBER_ROLE_PERMISSIONS[projectRole].includes(capability);

export const ROLE_CAPABILITY_MATRIX: readonly RoleCapabilityCell[] =
  Object.freeze(
    GLOBAL_ROLES.flatMap((globalRole) =>
      PROJECT_ROLES.flatMap((projectRole) =>
        PROJECT_CAPABILITIES.map((capability) =>
          Object.freeze({
            globalRole,
            projectRole,
            capability,
            allowed:
              globalRole === "Admin" || memberAllows(projectRole, capability),
          }),
        ),
      ),
    ),
  );

export const isRoleCapabilityAllowed = (input: RoleCapabilityInput): boolean =>
  ROLE_CAPABILITY_MATRIX.find(
    (cell) =>
      cell.globalRole === input.globalRole &&
      cell.projectRole === input.projectRole &&
      cell.capability === input.capability,
  )?.allowed ?? false;
