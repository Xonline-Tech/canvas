import { expect, test } from "bun:test";
import { projectFixtureIds as ids } from "./projects-fixture";
import { startPromptsAcceptanceFixture } from "./prompts-fixture";

const versionInput = (body: string) => ({
  body,
  variables: [{ name: "topic", type: "string", required: true }],
  metadata: { category: "writing" },
});

test("Given project roles and stale scope, when prompt endpoints are called, then writes and disclosure fail closed", async () => {
  const context = await startPromptsAcceptanceFixture();
  try {
    // Given
    const project = (
      await context.request(context.ownerCookie, "POST", "/api/projects", {
        name: "ACL project",
        slug: "acl-project",
      })
    ).json();
    await context.database.sql`
      insert into project_members (project_id, user_id, role)
      values (${project.id}, ${ids.viewer}, 'Viewer')
    `;
    await context.database
      .sql`update projects set acl_version = 2 where id = ${project.id}`;
    const prompt = (
      await context.request(
        context.ownerCookie,
        "POST",
        `/api/projects/${project.id}/prompts`,
        { name: "ACL", slug: "acl", ...versionInput("ACL {{topic}}") },
      )
    ).json();
    const unknownPromptId = "0198bb0b-d192-7fff-8000-000000000010";

    // When / Then
    const viewerRead = await context.request(
      context.viewerCookie,
      "GET",
      `/api/projects/${project.id}/prompts/${prompt.id}`,
    );
    expect(viewerRead.statusCode).toBe(200);
    expect(
      (
        await context.request(
          context.viewerCookie,
          "POST",
          `/api/projects/${project.id}/prompts/${prompt.id}/versions`,
          versionInput("denied {{topic}}"),
        )
      ).statusCode,
    ).toBe(403);
    const unknown = await context.request(
      context.viewerCookie,
      "GET",
      `/api/projects/${project.id}/prompts/${unknownPromptId}`,
    );
    expect(unknown.statusCode).toBe(404);
    const otherProject = (
      await context.request(context.ownerCookie, "POST", "/api/projects", {
        name: "Other ACL project",
        slug: "other-acl-project",
      })
    ).json();
    const crossProject = await context.request(
      context.ownerCookie,
      "GET",
      `/api/projects/${otherProject.id}/prompts/${prompt.id}`,
    );
    expect(crossProject.statusCode).toBe(404);
    expect(crossProject.json()).toEqual(unknown.json());
    expect(Object.keys(viewerRead.json()).sort()).toEqual(
      [
        "createdAt",
        "currentVersion",
        "hiddenAt",
        "id",
        "name",
        "projectId",
        "slug",
        "updatedAt",
      ].sort(),
    );
    for (const suffix of ["limit=0", "limit=101", "unknown=x", "cursor=nope"]) {
      expect(
        (
          await context.request(
            context.ownerCookie,
            "GET",
            `/api/projects/${project.id}/prompts?${suffix}`,
          )
        ).statusCode,
      ).toBe(400);
    }
    await context.database
      .sql`delete from project_members where project_id = ${project.id} and user_id = ${ids.viewer}`;
    await context.database
      .sql`update projects set acl_version = acl_version + 1 where id = ${project.id}`;
    expect(
      (
        await context.request(
          context.viewerCookie,
          "GET",
          `/api/projects/${project.id}/prompts/${prompt.id}`,
        )
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await context.request(
          context.ownerCookie,
          "DELETE",
          `/api/projects/${project.id}`,
        )
      ).statusCode,
    ).toBe(204);
    expect(
      (
        await context.request(
          context.ownerCookie,
          "GET",
          `/api/projects/${project.id}/prompts/${prompt.id}`,
        )
      ).statusCode,
    ).toBe(404);
    await context.database.sql`
      update "user" set session_version = session_version + 1
      where id = ${context.ownerId}
    `;
    expect(
      (
        await context.request(
          context.ownerCookie,
          "GET",
          `/api/projects/${otherProject.id}/prompts`,
        )
      ).statusCode,
    ).toBe(401);
  } finally {
    await context.stop();
  }
});

test("Given prompt names and slugs, when duplicates are created, then names may repeat but project slugs remain unique", async () => {
  const context = await startPromptsAcceptanceFixture();
  try {
    // Given
    const project = (
      await context.request(context.ownerCookie, "POST", "/api/projects", {
        name: "Names project",
        slug: "names-project",
      })
    ).json();

    // When
    const first = await context.request(
      context.ownerCookie,
      "POST",
      `/api/projects/${project.id}/prompts`,
      { name: "Repeated", slug: "one", ...versionInput("one {{topic}}") },
    );
    const second = await context.request(
      context.ownerCookie,
      "POST",
      `/api/projects/${project.id}/prompts`,
      { name: "Repeated", slug: "two", ...versionInput("two {{topic}}") },
    );
    const duplicateSlug = await context.request(
      context.ownerCookie,
      "POST",
      `/api/projects/${project.id}/prompts`,
      { name: "Other", slug: "one", ...versionInput("three {{topic}}") },
    );
    const malformedVariables = await context.request(
      context.ownerCookie,
      "POST",
      `/api/projects/${project.id}/prompts`,
      {
        name: "Malformed",
        slug: "malformed",
        body: "bad",
        variables: [
          { name: "same", type: "string", required: true },
          { name: "same", type: "boolean", required: true },
        ],
        metadata: {},
      },
    );

    // Then
    expect([
      first.statusCode,
      second.statusCode,
      duplicateSlug.statusCode,
    ]).toEqual([201, 201, 409]);
    expect(malformedVariables.statusCode).toBe(400);
    const page = await context.request(
      context.ownerCookie,
      "GET",
      `/api/projects/${project.id}/prompts?limit=1`,
    );
    expect(page.statusCode).toBe(200);
    expect(page.json()).toHaveLength(1);
  } finally {
    await context.stop();
  }
});
