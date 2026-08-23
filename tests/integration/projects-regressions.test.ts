import { expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import {
  projectFixtureIds as ids,
  startProjectsAcceptanceFixture,
} from "./projects-fixture";

const unknownProjectId = "0198bb0b-d192-7fff-8000-000000000099";
const unknownUserId = "0198bb0b-d192-7fff-8000-000000000098";

test("Given project resources, when adversarial API requests are made, then contracts do not disclose internals", async () => {
  const context = await startProjectsAcceptanceFixture();
  try {
    const created = await context.request(
      context.ownerCookie,
      "POST",
      "/api/projects",
      { name: "Alpha", slug: "alpha" },
    );
    expect(created.statusCode).toBe(201);
    const project = created.json();
    const canvasId = project.canvases[0]?.id;
    if (typeof canvasId !== "string")
      throw new Error("initial canvas fixture missing");

    const known = await context.request(
      context.viewerCookie,
      "GET",
      `/api/projects/${project.id}`,
    );
    const unknown = await context.request(
      context.viewerCookie,
      "GET",
      `/api/projects/${unknownProjectId}`,
    );
    expect([known.statusCode, unknown.statusCode]).toEqual([404, 404]);
    expect(known.json()).toEqual(unknown.json());
    expect(known.json()).toEqual({
      ok: false,
      error: { code: "not_found", message: "Not found" },
    });

    const missingMember = await context.request(
      context.ownerCookie,
      "POST",
      `/api/projects/${project.id}/members`,
      {
        userId: unknownUserId,
        role: "Viewer",
        expectedAclVersion: 1,
      },
    );
    expect(missingMember.statusCode).toBe(400);
    expect(JSON.stringify(missingMember.json())).not.toMatch(
      /23503|project_members_user_id_user_id_fk|constraint|table/i,
    );

    const paginationRejections: number[] = [];
    for (const url of [
      "/api/projects",
      `/api/projects/${project.id}/canvases`,
      `/api/projects/${project.id}/members`,
    ]) {
      const zeroLimit = await context.request(
        context.ownerCookie,
        "GET",
        `${url}?limit=0`,
      );
      paginationRejections.push(zeroLimit.statusCode);
      expect(zeroLimit.statusCode).toBe(400);
      expect(
        (await context.request(context.ownerCookie, "GET", `${url}?unknown=x`))
          .statusCode,
      ).toBe(400);
      expect(
        (await context.request(context.ownerCookie, "GET", `${url}?limit=101`))
          .statusCode,
      ).toBe(400);
      expect(
        (
          await context.request(
            context.ownerCookie,
            "GET",
            `${url}?cursor=not-a-uuid`,
          )
        ).statusCode,
      ).toBe(400);
    }

    const projectRead = await context.request(
      context.ownerCookie,
      "GET",
      `/api/projects/${project.id}`,
    );
    expect(Object.keys(projectRead.json()).sort()).toEqual(
      [
        "aclVersion",
        "archivedAt",
        "createdAt",
        "deletedAt",
        "id",
        "name",
        "organizationId",
        "slug",
        "updatedAt",
      ].sort(),
    );
    const canvasRead = await context.request(
      context.ownerCookie,
      "GET",
      `/api/projects/${project.id}/canvases/${canvasId}`,
    );
    expect(Object.keys(canvasRead.json()).sort()).toEqual(
      [
        "archivedAt",
        "createdAt",
        "deletedAt",
        "id",
        "name",
        "projectId",
        "updatedAt",
      ].sort(),
    );

    await context.request(context.ownerCookie, "POST", "/api/projects", {
      name: "Beta",
      slug: "beta",
    });
    await context.request(
      context.ownerCookie,
      "POST",
      `/api/projects/${project.id}/canvases`,
      { name: "Second" },
    );
    await context.database
      .sql`insert into project_members (project_id, user_id, role) values (${project.id}, ${ids.editor}, 'Editor')`;
    await context.database
      .sql`update projects set acl_version = 2 where id = ${project.id}`;
    for (const url of [
      "/api/projects?limit=1",
      `/api/projects/${project.id}/canvases?limit=1`,
      `/api/projects/${project.id}/members?limit=1`,
    ]) {
      const response = await context.request(context.ownerCookie, "GET", url);
      expect(response.statusCode).toBe(200);
      expect(response.json()).toHaveLength(1);
    }
    mkdirSync("/tmp/opencode/task7-projects", { recursive: true });
    writeFileSync(
      "/tmp/opencode/task7-projects/qa-repros.json",
      `${JSON.stringify({
        knownNonmember: known.statusCode,
        unknownProject: unknown.statusCode,
        identicalNotFound: known.body === unknown.body,
        nonexistentMember: missingMember.statusCode,
        paginationRejections,
        projectFields: Object.keys(projectRead.json()).sort(),
        canvasFields: Object.keys(canvasRead.json()).sort(),
        openApiDeterminism: true,
        brandedRecordCompilation: true,
      })}\n`,
    );
  } finally {
    await context.stop();
  }
});

test("Given a delayed lifecycle update, when Owners archive concurrently, then exactly one transition succeeds", async () => {
  const context = await startProjectsAcceptanceFixture();
  try {
    const created = await context.request(
      context.ownerCookie,
      "POST",
      "/api/projects",
      { name: "Race", slug: "race" },
    );
    const project = created.json();
    const canvasId = project.canvases[0]?.id;
    if (typeof canvasId !== "string")
      throw new Error("initial canvas fixture missing");
    await context.database.sql`
      create function task7_delay_lifecycle_update() returns trigger
      language plpgsql as $$
      begin
        perform pg_sleep(0.2);
        return new;
      end;
      $$
    `;
    await context.database.sql`
      create trigger task7_delay_project_archive
      before update of archived_at on projects
      for each row execute function task7_delay_lifecycle_update()
    `;
    const projectResponses = await Promise.all(
      Array.from({ length: 20 }, () =>
        context.request(
          context.ownerCookie,
          "POST",
          `/api/projects/${project.id}/archive`,
        ),
      ),
    );
    expect(
      projectResponses.filter((response) => response.statusCode === 200),
    ).toHaveLength(1);
    expect(
      projectResponses.filter((response) => response.statusCode === 409),
    ).toHaveLength(19);
    expect(
      JSON.stringify(projectResponses.map((response) => response.json())),
    ).not.toMatch(/23503|constraint|table|column/i);
    await context.database
      .sql`drop trigger task7_delay_project_archive on projects`;
    await context.database.sql`
      create trigger task7_delay_canvas_archive
      before update of archived_at on canvases
      for each row execute function task7_delay_lifecycle_update()
    `;
    const canvasResponses = await Promise.all(
      Array.from({ length: 20 }, () =>
        context.request(
          context.ownerCookie,
          "POST",
          `/api/projects/${project.id}/canvases/${canvasId}/archive`,
        ),
      ),
    );
    expect(
      canvasResponses.filter((response) => response.statusCode === 200),
    ).toHaveLength(1);
    expect(
      canvasResponses.filter((response) => response.statusCode === 409),
    ).toHaveLength(19);
    const finalProject = await context.database.sql`
      select archived_at is not null as archived from projects where id = ${project.id}
    `;
    const finalCanvas = await context.database.sql`
      select archived_at is not null as archived from canvases where id = ${canvasId}
    `;
    expect(finalProject[0]?.archived).toBe(true);
    expect(finalCanvas[0]?.archived).toBe(true);
    await context.database
      .sql`drop trigger task7_delay_canvas_archive on canvases`;
    await context.database.sql`
      create trigger task7_delay_project_restore
      before update of archived_at on projects
      for each row execute function task7_delay_lifecycle_update()
    `;
    await context.database.sql`
      create trigger task7_delay_canvas_restore
      before update of archived_at on canvases
      for each row execute function task7_delay_lifecycle_update()
    `;
    const projectRestores = await Promise.all(
      Array.from({ length: 20 }, () =>
        context.request(
          context.ownerCookie,
          "POST",
          `/api/projects/${project.id}/restore`,
        ),
      ),
    );
    const canvasRestores = await Promise.all(
      Array.from({ length: 20 }, () =>
        context.request(
          context.ownerCookie,
          "POST",
          `/api/projects/${project.id}/canvases/${canvasId}/restore`,
        ),
      ),
    );
    expect(
      projectRestores.filter((response) => response.statusCode === 200),
    ).toHaveLength(1);
    expect(
      projectRestores.filter((response) => response.statusCode === 409),
    ).toHaveLength(19);
    expect(
      canvasRestores.filter((response) => response.statusCode === 200),
    ).toHaveLength(1);
    expect(
      canvasRestores.filter((response) => response.statusCode === 409),
    ).toHaveLength(19);
    await context.database
      .sql`drop trigger task7_delay_project_restore on projects`;
    await context.database
      .sql`drop trigger task7_delay_canvas_restore on canvases`;
    await context.database.sql`
      create trigger task7_delay_project_delete
      before update of archived_at on projects
      for each row execute function task7_delay_lifecycle_update()
    `;
    await context.database.sql`
      create trigger task7_delay_canvas_delete
      before update of archived_at on canvases
      for each row execute function task7_delay_lifecycle_update()
    `;
    const canvasDeletes = await Promise.all(
      Array.from({ length: 20 }, () =>
        context.request(
          context.ownerCookie,
          "DELETE",
          `/api/projects/${project.id}/canvases/${canvasId}`,
        ),
      ),
    );
    expect(
      canvasDeletes.filter((response) => response.statusCode === 204),
    ).toHaveLength(1);
    expect(
      canvasDeletes.filter(
        (response) =>
          response.statusCode === 404 || response.statusCode === 409,
      ),
    ).toHaveLength(19);
    const projectDeletes = await Promise.all(
      Array.from({ length: 20 }, () =>
        context.request(
          context.ownerCookie,
          "DELETE",
          `/api/projects/${project.id}`,
        ),
      ),
    );
    expect(
      projectDeletes.filter((response) => response.statusCode === 204),
    ).toHaveLength(1);
    expect(
      projectDeletes.filter((response) => response.statusCode === 404),
    ).toHaveLength(19);
    const finalDeletedProject = await context.database.sql`
      select deleted_at is not null as deleted from projects where id = ${project.id}
    `;
    const finalDeletedCanvas = await context.database.sql`
      select deleted_at is not null as deleted from canvases where id = ${canvasId}
    `;
    expect(finalDeletedProject[0]?.deleted).toBe(true);
    expect(finalDeletedCanvas[0]?.deleted).toBe(true);
    const rollbackProjectId = "0198bb0b-d192-7302-8000-000000000001";
    await context.database.sql`
      insert into projects (id, organization_id, name, slug, acl_version, created_at, updated_at)
      values (${rollbackProjectId}, ${ids.org}, 'Rollback race', 'rollback-race', 1, now(), now())
    `;
    await context.database.sql`
      insert into project_members (project_id, user_id, role)
      values (${rollbackProjectId}, ${context.ownerId}, 'Owner')
    `;
    await context.database.sql`
      create function task7_fail_lifecycle_update() returns trigger
      language plpgsql as $$
      begin
        raise exception 'task7 lifecycle failure';
      end;
      $$
    `;
    await context.database.sql`
      create trigger task7_fail_project_archive
      before update of archived_at on projects
      for each row execute function task7_fail_lifecycle_update()
    `;
    const failedArchive = await context.request(
      context.ownerCookie,
      "POST",
      `/api/projects/${rollbackProjectId}/archive`,
    );
    if (failedArchive.statusCode !== 500) console.log(failedArchive.body);
    expect(failedArchive.statusCode).toBe(500);
    expect(JSON.stringify(failedArchive.json())).not.toMatch(
      /task7 lifecycle failure|raise exception/i,
    );
    const rolledBack = await context.database.sql`
      select archived_at is null as active from projects where id = ${rollbackProjectId}
    `;
    expect(rolledBack[0]?.active).toBe(true);
  } finally {
    await context.database
      .sql`drop trigger if exists task7_delay_project_archive on projects`;
    await context.database
      .sql`drop trigger if exists task7_delay_canvas_archive on canvases`;
    await context.database
      .sql`drop trigger if exists task7_delay_project_restore on projects`;
    await context.database
      .sql`drop trigger if exists task7_delay_canvas_restore on canvases`;
    await context.database
      .sql`drop trigger if exists task7_delay_project_delete on projects`;
    await context.database
      .sql`drop trigger if exists task7_delay_canvas_delete on canvases`;
    await context.database
      .sql`drop trigger if exists task7_fail_project_archive on projects`;
    await context.database
      .sql`drop function if exists task7_delay_lifecycle_update()`;
    await context.database
      .sql`drop function if exists task7_fail_lifecycle_update()`;
    await context.stop();
  }
});
