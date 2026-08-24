import { expect, test } from "bun:test";
import { promptsOpenApiJson } from "../../apps/api/src/modules/prompts/openapi";

test("Given prompt routes, when OpenAPI is generated twice, then bytes and protected operations are deterministic", () => {
  // Given / When
  const first = promptsOpenApiJson();
  const second = promptsOpenApiJson();
  const document = JSON.parse(first);

  // Then
  expect(first).toBe(second);
  expect(first.endsWith("\n")).toBe(true);
  expect(
    document.paths["/api/projects/{projectId}/prompts"].get.security,
  ).toEqual([{ session: [] }]);
  expect(
    document.paths["/api/projects/{projectId}/prompts/{promptId}/versions"].post
      .requestBody.content["application/json"].schema,
  ).toBeDefined();
  expect(
    document.paths["/api/projects/{projectId}/prompts/{promptId}/references"]
      .post.responses["201"],
  ).toBeDefined();
  expect(
    Object.keys(
      document.paths[
        "/api/projects/{projectId}/prompts/{promptId}/references/{referenceId}"
      ],
    )
      .filter((key) => key !== "parameters")
      .sort(),
  ).toEqual(["get"]);
  expect(
    document.components.schemas.PromptVersion.properties,
  ).not.toHaveProperty("nextVersion");
});
