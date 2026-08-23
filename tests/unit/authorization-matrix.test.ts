import { expect, test } from "bun:test";
import {
  isRoleCapabilityAllowed,
  ROLE_CAPABILITY_MATRIX,
} from "../../packages/authorization/src/index";
import {
  type Capability,
  GLOBAL_ROLES,
  PROJECT_CAPABILITIES,
  PROJECT_ROLES,
  type ProjectRole,
} from "../../packages/contracts/src/index";

const READ_CAPABILITIES = [
  "organization:read",
  "project:read",
  "canvas:read",
  "asset:read",
  "prompt:read",
  "audit:read",
] as const satisfies readonly Capability[];

const MEMBER_PERMISSIONS = {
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
  Viewer: READ_CAPABILITIES,
} as const satisfies Record<ProjectRole, readonly Capability[]>;

test("@canvas/authorization matrix has no holes or duplicate cells", () => {
  // Given
  const expectedCells =
    GLOBAL_ROLES.length * PROJECT_ROLES.length * PROJECT_CAPABILITIES.length;

  // When
  const keys = ROLE_CAPABILITY_MATRIX.map(
    (cell) => `${cell.globalRole}|${cell.projectRole}|${cell.capability}`,
  );

  // Then
  expect(ROLE_CAPABILITY_MATRIX).toHaveLength(expectedCells);
  expect(new Set(keys).size).toBe(expectedCells);
  expect(ROLE_CAPABILITY_MATRIX.filter((cell) => cell.allowed)).toHaveLength(
    73,
  );
  expect(ROLE_CAPABILITY_MATRIX.filter((cell) => !cell.allowed)).toHaveLength(
    17,
  );
});

test("@canvas/authorization matrix decides all 90 role capability cells", () => {
  // Given / When / Then
  for (const globalRole of GLOBAL_ROLES) {
    for (const projectRole of PROJECT_ROLES) {
      for (const capability of PROJECT_CAPABILITIES) {
        const expected =
          globalRole === "Admin" ||
          MEMBER_PERMISSIONS[projectRole].includes(capability);
        expect(
          isRoleCapabilityAllowed({ globalRole, projectRole, capability }),
        ).toBe(expected);
      }
    }
  }
});

test("@canvas/authorization role behavior is explicit", () => {
  // Given / When
  const allowedByMemberRole = Object.fromEntries(
    PROJECT_ROLES.map((projectRole) => [
      projectRole,
      PROJECT_CAPABILITIES.filter((capability) =>
        isRoleCapabilityAllowed({
          globalRole: "Member",
          projectRole,
          capability,
        }),
      ),
    ]),
  );

  // Then
  expect(allowedByMemberRole).toEqual(MEMBER_PERMISSIONS);
});
