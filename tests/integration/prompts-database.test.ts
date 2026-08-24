import { expect, test } from "bun:test";
import { startPromptsAcceptanceFixture } from "./prompts-fixture";

test("Given prompt rows, when direct mutation or deletion is attempted, then PostgreSQL preserves immutable referenced versions", async () => {
  const context = await startPromptsAcceptanceFixture();
  try {
    // Given
    const project = (
      await context.request(context.ownerCookie, "POST", "/api/projects", {
        name: "Immutable project",
        slug: "immutable-project",
      })
    ).json();
    const canvasId = project.canvases[0]?.id;
    if (typeof canvasId !== "string") throw new Error("canvas missing");
    const prompt = (
      await context.request(
        context.ownerCookie,
        "POST",
        `/api/projects/${project.id}/prompts`,
        {
          name: "Immutable",
          slug: "immutable",
          body: "original {{topic}}",
          variables: [{ name: "topic", type: "string", required: true }],
          metadata: { category: "writing" },
        },
      )
    ).json();
    const version = prompt.currentVersion;
    const referenceResponse = await context.request(
      context.ownerCookie,
      "POST",
      `/api/projects/${project.id}/prompts/${prompt.id}/references`,
      {
        id: "0198bb0b-d192-7620-8000-000000000001",
        canvasId,
        promptVersionId: version.id,
        referenceKey: "node:immutable",
      },
    );
    expect(referenceResponse.statusCode).toBe(201);
    const reference = referenceResponse.json();

    // When / Then
    await expect(
      context.database
        .sql`update prompt_versions set body = 'mutated' where id = ${version.id}`.execute(),
    ).rejects.toThrow();
    await expect(
      context.database
        .sql`delete from prompt_versions where id = ${version.id}`.execute(),
    ).rejects.toThrow();
    await expect(
      context.database
        .sql`delete from prompts where id = ${prompt.id}`.execute(),
    ).rejects.toThrow();
    await expect(
      context.database
        .sql`update prompt_references set reference_key = 'changed' where id = ${reference.id}`.execute(),
    ).rejects.toThrow();
    await expect(
      context.database
        .sql`delete from prompt_references where id = ${reference.id}`.execute(),
    ).rejects.toThrow();
    await expect(
      context.database.sql.begin(async (transaction) => {
        await transaction`update prompts set name = 'rolled back' where id = ${prompt.id}`;
        await transaction`delete from prompt_references where id = ${reference.id}`;
      }),
    ).rejects.toThrow();
    const unchanged = await context.database.sql`
      select body, variables, metadata from prompt_versions where id = ${version.id}
    `;
    expect(unchanged[0]).toEqual({
      body: "original {{topic}}",
      variables: version.variables,
      metadata: version.metadata,
    });
    const preserved = await context.database.sql`
      select p.name, pr.reference_key as "referenceKey"
      from prompts p join prompt_references pr on pr.prompt_id = p.id
      where p.id = ${prompt.id} and pr.id = ${reference.id}
    `;
    expect(preserved[0]).toEqual({
      name: "Immutable",
      referenceKey: "node:immutable",
    });
    const removeRoute = await context.request(
      context.ownerCookie,
      "DELETE",
      `/api/projects/${project.id}/prompts/${prompt.id}/references/${reference.id}`,
    );
    expect(removeRoute.statusCode).toBe(404);
  } finally {
    await context.stop();
  }
});
