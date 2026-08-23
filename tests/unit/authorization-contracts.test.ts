import { expect, test } from "bun:test";
import {
  AclVersionSchema,
  ROLE_CAPABILITY_MATRIX,
  ServiceVersionSchema,
  SessionVersionSchema,
} from "../../packages/authorization/src/index";
import {
  CapabilitySchema,
  GLOBAL_ROLES,
  GlobalRoleSchema,
  PROJECT_CAPABILITIES,
  PROJECT_ROLES,
  ProjectRoleSchema,
} from "../../packages/contracts/src/index";

test("@canvas/authorization characterizes every declared authorization literal", () => {
  // Given / When
  const globalRoles = GLOBAL_ROLES.map((role) => GlobalRoleSchema.parse(role));
  const projectRoles = PROJECT_ROLES.map((role) =>
    ProjectRoleSchema.parse(role),
  );
  const capabilities = PROJECT_CAPABILITIES.map((capability) =>
    CapabilitySchema.parse(capability),
  );

  // Then
  expect(globalRoles).toEqual(GLOBAL_ROLES);
  expect(projectRoles).toEqual(PROJECT_ROLES);
  expect(capabilities).toEqual(PROJECT_CAPABILITIES);
  expect(globalRoles).toHaveLength(2);
  expect(projectRoles).toHaveLength(3);
  expect(capabilities).toHaveLength(15);
});

test("@canvas/authorization characterizes rejection of unknown authorization literals", () => {
  // Given
  const unknownGlobalRole = "SuperAdmin";
  const unknownProjectRole = "Contributor";
  const unknownCapability = "canvas:delete";

  // When / Then
  expect(GlobalRoleSchema.safeParse(unknownGlobalRole).success).toBe(false);
  expect(ProjectRoleSchema.safeParse(unknownProjectRole).success).toBe(false);
  expect(CapabilitySchema.safeParse(unknownCapability).success).toBe(false);
});

test("@canvas/authorization covers every declared role and capability exactly once", () => {
  // Given / When
  const keys = ROLE_CAPABILITY_MATRIX.map(
    ({ globalRole, projectRole, capability }) =>
      `${globalRole}:${projectRole}:${capability}`,
  );

  // Then
  expect(ROLE_CAPABILITY_MATRIX).toHaveLength(
    GLOBAL_ROLES.length * PROJECT_ROLES.length * PROJECT_CAPABILITIES.length,
  );
  expect(new Set(keys).size).toBe(ROLE_CAPABILITY_MATRIX.length);
});

test("@canvas/authorization versions are positive branded integers", () => {
  // Given
  const schemas = [
    AclVersionSchema,
    SessionVersionSchema,
    ServiceVersionSchema,
  ];

  // When / Then
  for (const schema of schemas) {
    expect(schema.safeParse(1).success).toBe(true);
    expect(schema.safeParse(0).success).toBe(false);
    expect(schema.safeParse(-1).success).toBe(false);
    expect(schema.safeParse(1.5).success).toBe(false);
  }
});
