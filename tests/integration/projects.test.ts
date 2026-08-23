import { expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import {
  projectFixtureIds as ids,
  startProjectsAcceptanceFixture,
} from "./projects-fixture";

test("Given authenticated members, when project and canvas APIs are exercised, then ACL and lifecycle remain scoped", async () => {
  const context = await startProjectsAcceptanceFixture();
  const {
    app,
    database,
    editorCookie,
    ownerCookie,
    ownerId,
    request,
    viewerCookie,
  } = context;
  expect(context.authObservations).toEqual({
    setup: 201,
    signIns: [200, 200, 200],
    cookieName: "__Secure-canvas.session",
  });

  const created = await request(ownerCookie, "POST", "/api/projects", {
    name: "Alpha",
    slug: "alpha",
  });
  expect(created.statusCode).toBe(201);
  const project = created.json();
  expect(project.canvases).toHaveLength(1);
  const rows =
    await database.sql`select (select count(*)::int from projects) projects, (select count(*)::int from project_members) members, (select count(*)::int from canvases) canvases`;
  expect(rows[0]).toEqual({ projects: 1, members: 1, canvases: 1 });

  const createdCanvasId = project.canvases[0]?.id;
  if (typeof createdCanvasId !== "string")
    throw new Error("initial canvas fixture missing");
  const rollback = await request(ownerCookie, "POST", "/api/projects", {
    name: "Rollback",
    slug: "rollback",
  });
  expect(rollback.statusCode).toBe(409);
  const afterRollback =
    await database.sql`select (select count(*)::int from projects) projects, (select count(*)::int from project_members) members, (select count(*)::int from canvases) canvases`;
  expect(afterRollback[0]).toEqual({ projects: 1, members: 1, canvases: 1 });

  const collision = await request(ownerCookie, "POST", "/api/projects", {
    name: "Again",
    slug: "alpha",
  });
  expect(collision.statusCode).toBe(409);
  expect(
    (await database.sql`select count(*)::int count from projects`)[0]?.count,
  ).toBe(1);

  await database.sql`insert into project_members (project_id, user_id, role) values (${project.id}, ${ids.editor}, 'Editor'), (${project.id}, ${ids.viewer}, 'Viewer')`;
  await database.sql`update projects set acl_version = 3 where id = ${project.id}`;
  const second = await request(
    ownerCookie,
    "POST",
    `/api/projects/${project.id}/canvases`,
    { name: "Second" },
  );
  expect(second.statusCode).toBe(201);
  const canvas = second.json();
  for (const cookie of [ownerCookie, editorCookie, viewerCookie]) {
    const projectRead = await request(
      cookie,
      "GET",
      `/api/projects/${project.id}`,
    );
    expect(projectRead.statusCode).toBe(200);
    expect(projectRead.json().id).toBe(project.id);
    const canvasRead = await request(
      cookie,
      "GET",
      `/api/projects/${project.id}/canvases/${canvas.id}`,
    );
    expect(canvasRead.statusCode).toBe(200);
    expect(canvasRead.json().id).toBe(canvas.id);
  }
  expect(
    (
      await request(editorCookie, "PATCH", `/api/projects/${project.id}`, {
        name: "Alpha renamed",
      })
    ).statusCode,
  ).toBe(200);
  const editorRename = await request(
    editorCookie,
    "PATCH",
    `/api/projects/${project.id}/canvases/${canvas.id}`,
    { name: "Renamed" },
  );
  expect(editorRename.statusCode).toBe(200);
  const viewerWrite = await request(
    viewerCookie,
    "PATCH",
    `/api/projects/${project.id}/canvases/${canvas.id}`,
    { name: "No" },
  );
  expect(viewerWrite.statusCode).toBe(403);
  expect(
    (
      await request(
        ownerCookie,
        "POST",
        `/api/projects/${project.id}/canvases/${canvas.id}/archive`,
      )
    ).statusCode,
  ).toBe(200);
  expect(
    (
      await request(
        ownerCookie,
        "POST",
        `/api/projects/${project.id}/canvases/${canvas.id}/restore`,
      )
    ).statusCode,
  ).toBe(200);
  expect(
    (
      await request(ownerCookie, "POST", "/api/projects", {
        name: "Unknown",
        slug: "unknown",
        unexpected: true,
      })
    ).statusCode,
  ).toBe(400);
  expect(
    (await request(ownerCookie, "GET", "/api/projects/not-a-uuid")).statusCode,
  ).toBe(400);

  const other = await request(ownerCookie, "POST", "/api/projects", {
    name: "Beta",
    slug: "beta",
  });
  expect(other.statusCode).toBe(201);
  const concurrentCreates = await Promise.all([
    request(ownerCookie, "POST", "/api/projects", {
      name: "Concurrent A",
      slug: "concurrent",
    }),
    request(ownerCookie, "POST", "/api/projects", {
      name: "Concurrent B",
      slug: "concurrent",
    }),
  ]);
  expect(
    concurrentCreates.map((response) => response.statusCode).sort(),
  ).toEqual([201, 409]);
  const concurrentProject = concurrentCreates.find(
    (response) => response.statusCode === 201,
  );
  if (concurrentProject === undefined)
    throw new Error("concurrent project fixture missing");
  const concurrentProjectId = concurrentProject.json().id;
  const concurrentMembers = await Promise.all([
    request(
      ownerCookie,
      "POST",
      `/api/projects/${concurrentProjectId}/members`,
      {
        userId: ids.editor,
        role: "Editor",
        expectedAclVersion: 1,
      },
    ),
    request(
      ownerCookie,
      "POST",
      `/api/projects/${concurrentProjectId}/members`,
      {
        userId: ids.editor,
        role: "Editor",
        expectedAclVersion: 1,
      },
    ),
  ]);
  expect(
    concurrentMembers.map((response) => response.statusCode).sort(),
  ).toEqual([201, 409]);
  const crossProject = await request(
    ownerCookie,
    "GET",
    `/api/projects/${other.json().id}/canvases/${canvas.id}`,
  );
  expect(crossProject.statusCode).toBe(404);
  const lastOwner = await request(
    ownerCookie,
    "DELETE",
    `/api/projects/${project.id}/members/${ownerId}`,
    { expectedAclVersion: 3 },
  );
  expect(lastOwner.statusCode).toBe(409);
  expect(
    (await request(ownerCookie, "POST", `/api/projects/${project.id}/archive`))
      .statusCode,
  ).toBe(200);
  expect(
    (await request(ownerCookie, "POST", `/api/projects/${project.id}/restore`))
      .statusCode,
  ).toBe(200);
  expect(
    (await request(ownerCookie, "DELETE", `/api/projects/${project.id}`))
      .statusCode,
  ).toBe(204);
  const deletedProject = await request(
    ownerCookie,
    "GET",
    `/api/projects/${project.id}`,
  );
  expect(deletedProject.statusCode).toBe(404);
  const anonymous = await app.inject({ method: "GET", url: "/api/projects" });
  expect(anonymous.statusCode).toBe(401);
  mkdirSync("/tmp/opencode/task7-projects", { recursive: true });
  writeFileSync(
    "/tmp/opencode/task7-projects/qa.json",
    `${JSON.stringify({
      projectId: project.id,
      canvasCount: 2,
      ownerCreate: created.statusCode,
      editorRename: editorRename.statusCode,
      viewerWrite: viewerWrite.statusCode,
      crossProject: crossProject.statusCode,
      deletedProject: deletedProject.statusCode,
      anonymous: anonymous.statusCode,
      lastOwner: lastOwner.statusCode,
      authentication: context.authObservations,
      failedAtomicCreate: { before: rows[0], after: afterRollback[0] },
    })}\n`,
  );
  await context.stop();
});
