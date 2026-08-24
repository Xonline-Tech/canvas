import { expect, test } from "bun:test";
import { projectFixtureIds as ids } from "./projects-fixture";
import { startPromptsAcceptanceFixture } from "./prompts-fixture";

const versionInput = (body: string) => ({
  body,
  variables: [
    {
      name: "topic",
      type: "string",
      required: true,
      minLength: 1,
      maxLength: 200,
    },
  ],
  metadata: { category: "writing" },
});

test("Given real project sessions, when prompt versions and references are managed, then immutable pins survive later lifecycle changes", async () => {
  const context = await startPromptsAcceptanceFixture();
  try {
    // Given
    const projectResponse = await context.request(
      context.ownerCookie,
      "POST",
      "/api/projects",
      { name: "Prompt project", slug: "prompt-project" },
    );
    const project = projectResponse.json();
    const firstCanvasId = project.canvases[0]?.id;
    if (typeof firstCanvasId !== "string")
      throw new Error("prompt fixture canvas missing");
    await context.database.sql`
      insert into project_members (project_id, user_id, role)
      values (${project.id}, ${ids.editor}, 'Editor'), (${project.id}, ${ids.viewer}, 'Viewer')
    `;
    await context.database
      .sql`update projects set acl_version = 3 where id = ${project.id}`;
    const secondCanvas = await context.request(
      context.ownerCookie,
      "POST",
      `/api/projects/${project.id}/canvases`,
      { name: "Second canvas" },
    );

    // When
    const created = await context.request(
      context.ownerCookie,
      "POST",
      `/api/projects/${project.id}/prompts`,
      {
        name: "Writer",
        slug: "writer",
        ...versionInput("Write v1 about {{topic}}"),
      },
    );
    expect(created.statusCode).toBe(201);
    const prompt = created.json();
    const v1 = prompt.currentVersion;
    const v2Response = await context.request(
      context.editorCookie,
      "POST",
      `/api/projects/${project.id}/prompts/${prompt.id}/versions`,
      versionInput("Write v2 about {{topic}}"),
    );
    expect(v2Response.statusCode).toBe(201);
    const v2 = v2Response.json();
    const firstReference = await context.request(
      context.ownerCookie,
      "POST",
      `/api/projects/${project.id}/prompts/${prompt.id}/references`,
      {
        id: "0198bb0b-d192-7610-8000-000000000001",
        canvasId: firstCanvasId,
        promptVersionId: v1.id,
        referenceKey: "node:first",
      },
    );
    const secondReference = await context.request(
      context.editorCookie,
      "POST",
      `/api/projects/${project.id}/prompts/${prompt.id}/references`,
      {
        id: "0198bb0b-d192-7610-8000-000000000002",
        canvasId: secondCanvas.json().id,
        promptVersionId: v2.id,
        referenceKey: "node:second",
      },
    );

    // Then
    expect([firstReference.statusCode, secondReference.statusCode]).toEqual([
      201, 201,
    ]);
    expect(v1.version).toBe(1);
    expect(v2.version).toBe(2);
    expect(v1.id).not.toBe(v2.id);
    expect(v1.body).toBe("Write v1 about {{topic}}");
    expect(v2.body).toBe("Write v2 about {{topic}}");
    const hidden = await context.request(
      context.editorCookie,
      "DELETE",
      `/api/projects/${project.id}/prompts/${prompt.id}`,
    );
    expect(hidden.statusCode).toBe(204);
    const hiddenPin = await context.request(
      context.ownerCookie,
      "POST",
      `/api/projects/${project.id}/prompts/${prompt.id}/references`,
      {
        id: "0198bb0b-d192-7610-8000-000000000003",
        canvasId: firstCanvasId,
        promptVersionId: v2.id,
        referenceKey: "node:hidden",
      },
    );
    expect(hiddenPin.statusCode).toBe(409);
    const unknownPromptId = "0198bb0b-d192-7fff-8000-000000000011";
    const unknownVersionId = "0198bb0b-d192-7fff-8000-000000000012";
    const hiddenPromptRead = await context.request(
      context.viewerCookie,
      "GET",
      `/api/projects/${project.id}/prompts/${prompt.id}`,
    );
    const unknownPromptRead = await context.request(
      context.viewerCookie,
      "GET",
      `/api/projects/${project.id}/prompts/${unknownPromptId}`,
    );
    expect(hiddenPromptRead.statusCode).toBe(404);
    expect(hiddenPromptRead.body).toBe(unknownPromptRead.body);
    const hiddenVersionRead = await context.request(
      context.viewerCookie,
      "GET",
      `/api/projects/${project.id}/prompts/${prompt.id}/versions/${v1.id}`,
    );
    const unknownVersionRead = await context.request(
      context.viewerCookie,
      "GET",
      `/api/projects/${project.id}/prompts/${prompt.id}/versions/${unknownVersionId}`,
    );
    expect(hiddenVersionRead.statusCode).toBe(404);
    expect(hiddenVersionRead.body).toBe(unknownVersionRead.body);
    const hiddenList = await context.request(
      context.viewerCookie,
      "GET",
      `/api/projects/${project.id}/prompts`,
    );
    expect(hiddenList.statusCode).toBe(200);
    expect(hiddenList.json()).toEqual([]);
    const existing = await context.request(
      context.viewerCookie,
      "GET",
      `/api/projects/${project.id}/prompts/${prompt.id}/references/${firstReference.json().id}`,
    );
    expect(existing.statusCode).toBe(200);
    expect(existing.json().promptVersion.id).toBe(v1.id);
    expect(existing.json().promptVersion.body).toBe(v1.body);
    const restored = await context.request(
      context.ownerCookie,
      "POST",
      `/api/projects/${project.id}/prompts/${prompt.id}/restore`,
    );
    expect(restored.statusCode).toBe(200);
    const restoredRead = await context.request(
      context.viewerCookie,
      "GET",
      `/api/projects/${project.id}/prompts/${prompt.id}`,
    );
    expect(restoredRead.statusCode).toBe(200);
    const restoredList = await context.request(
      context.viewerCookie,
      "GET",
      `/api/projects/${project.id}/prompts`,
    );
    expect(restoredList.statusCode).toBe(200);
    expect(
      restoredList.json().map((entry: { readonly id: string }) => entry.id),
    ).toEqual([prompt.id]);
  } finally {
    await context.stop();
  }
});

test("Given one prompt, when versions are allocated concurrently and one insert fails, then numbering is monotonic without gaps", async () => {
  const context = await startPromptsAcceptanceFixture();
  try {
    // Given
    const project = (
      await context.request(context.ownerCookie, "POST", "/api/projects", {
        name: "Race project",
        slug: "race-project",
      })
    ).json();
    const prompt = (
      await context.request(
        context.ownerCookie,
        "POST",
        `/api/projects/${project.id}/prompts`,
        { name: "Race", slug: "race", ...versionInput("v1 {{topic}}") },
      )
    ).json();

    // When
    const responses = await Promise.all(
      Array.from({ length: 12 }, (_, index) =>
        context.request(
          context.ownerCookie,
          "POST",
          `/api/projects/${project.id}/prompts/${prompt.id}/versions`,
          versionInput(`v${index + 2} {{topic}}`),
        ),
      ),
    );

    // Then
    expect(responses.every((response) => response.statusCode === 201)).toBe(
      true,
    );
    expect(
      responses
        .map((response) => response.json().version)
        .sort((left, right) => left - right),
    ).toEqual(Array.from({ length: 12 }, (_, index) => index + 2));
    await context.database.sql`
      create function task10_fail_version_insert() returns trigger
      language plpgsql as $$
      begin
        raise exception 'task10 forced rollback';
      end;
      $$
    `;
    await context.database.sql`
      create trigger task10_fail_version_insert
      before insert on prompt_versions
      for each row execute function task10_fail_version_insert()
    `;
    const failed = await context.request(
      context.ownerCookie,
      "POST",
      `/api/projects/${project.id}/prompts/${prompt.id}/versions`,
      versionInput("failed {{topic}}"),
    );
    expect(failed.statusCode).toBe(500);
    await context.database
      .sql`drop trigger task10_fail_version_insert on prompt_versions`;
    const afterFailure = await context.request(
      context.ownerCookie,
      "POST",
      `/api/projects/${project.id}/prompts/${prompt.id}/versions`,
      versionInput("after failure {{topic}}"),
    );
    expect(afterFailure.statusCode).toBe(201);
    expect(afterFailure.json().version).toBe(14);
  } finally {
    await context.database
      .sql`drop trigger if exists task10_fail_version_insert on prompt_versions`;
    await context.database
      .sql`drop function if exists task10_fail_version_insert()`;
    await context.stop();
  }
});
