import { expect, test } from "bun:test";
import { projectsOpenApiJson } from "../../apps/api/src/modules/projects/openapi";

test("Given project schemas, when OpenAPI is generated twice, then bytes are deterministic and protected", () => {
  const first = projectsOpenApiJson();
  const second = projectsOpenApiJson();
  expect(first).toBe(second);
  expect(first.endsWith("\n")).toBe(true);
  const document = JSON.parse(first);
  expect(document.paths["/api/projects"].get.security).toEqual([
    { session: [] },
  ]);
  expect(first).not.toContain("public");
  const expectedMethods = {
    "/api/projects": ["get", "post"],
    "/api/projects/{projectId}": ["delete", "get", "patch"],
    "/api/projects/{projectId}/archive": ["post"],
    "/api/projects/{projectId}/restore": ["post"],
    "/api/projects/{projectId}/canvases": ["get", "post"],
    "/api/projects/{projectId}/canvases/{canvasId}": ["delete", "get", "patch"],
    "/api/projects/{projectId}/canvases/{canvasId}/archive": ["post"],
    "/api/projects/{projectId}/canvases/{canvasId}/restore": ["post"],
    "/api/projects/{projectId}/members": ["get", "post"],
    "/api/projects/{projectId}/members/{userId}": ["delete", "patch"],
  } as const;
  expect(Object.keys(document.paths).sort()).toEqual(
    Object.keys(expectedMethods).sort(),
  );
  for (const [path, methods] of Object.entries(expectedMethods)) {
    expect(
      Object.keys(document.paths[path])
        .filter((key) => key !== "parameters")
        .sort(),
    ).toEqual([...methods].sort());
  }
  expect(
    document.paths["/api/projects"].post.requestBody.content["application/json"]
      .schema,
  ).toBeDefined();
  expect(
    document.paths["/api/projects/{projectId}"].parameters[0],
  ).toMatchObject({ in: "path", name: "projectId", required: true });
  expect(document.paths["/api/projects"].get.parameters[0]).toMatchObject({
    in: "query",
    name: "limit",
    required: false,
  });
  expect(document.paths["/api/projects"].get.responses["200"]).toBeDefined();
  expect(document.paths["/api/projects"].get.responses["400"]).toBeDefined();
  expect(document.paths["/api/projects"].get.responses["401"]).toBeDefined();
  expect(
    document.paths["/api/projects/{projectId}"].delete.responses["204"],
  ).toBeDefined();
  expect(document.components.schemas.ProjectRecord).toBeDefined();
  expect(document.components.schemas.CanvasRecord).toBeDefined();
  expect(document.components.schemas.MemberRecord).toBeDefined();
  expect(document.components.schemas.ProjectError).toBeDefined();
});
