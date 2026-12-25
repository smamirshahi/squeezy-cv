import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildServer } from "@server/app";
import { FileCvStorage } from "@server/storage/file-cv-storage";

let dir: string;
let app: FastifyInstance;

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "cv-companies-"));
  app = buildServer({
    storage: new FileCvStorage(dir),
    now: () => new Date(2026, 11, 6),
  });
});

afterEach(async () => {
  await app.close();
  await rm(dir, { recursive: true, force: true });
});

async function add(payload: object) {
  return app.inject({ method: "POST", url: "/api/companies", payload });
}

const list = async () =>
  (await app.inject({ method: "GET", url: "/api/companies" })).json();

describe("/api/companies", () => {
  it("adds, saves to its own file with meta, changes and deletes", async () => {
    const created = (await add({ name: "Acme" })).json();
    expect(created).toMatchObject({ name: "Acme", createdAt: "2026-12-06" });
    const stored = JSON.parse(
      await readFile(path.join(dir, "companies", `${created.id}.json`), "utf8")
    );
    expect(stored.meta.kind).toBe("company");

    const patched = await app.inject({
      method: "PATCH",
      url: `/api/companies/${created.id}`,
      payload: { why: "Good" },
    });
    expect(patched.json().why).toBe("Good");
    expect(await list()).toHaveLength(1);

    await app.inject({
      method: "DELETE",
      url: `/api/companies/${created.id}`,
    });
    expect(await list()).toEqual([]);
  });

  it("writes a whole record back only under its own id", async () => {
    const created = (await add({ name: "Acme" })).json();
    const put = (id: string) =>
      app.inject({
        method: "PUT",
        url: `/api/companies/${id}`,
        payload: created,
      });
    expect((await put(created.id)).statusCode).toBe(200);
    expect((await put("other")).statusCode).toBe(400);
  });

  it("refuses bad input and unknown ids", async () => {
    expect((await add({ name: " " })).statusCode).toBe(400);
    expect((await add({})).statusCode).toBe(400);
    const missing = await app.inject({
      method: "PATCH",
      url: "/api/companies/nope",
      payload: {},
    });
    expect(missing.statusCode).toBe(404);
  });

  it("leaves a damaged file out of the list and in place", async () => {
    await add({ name: "Acme" });
    await writeFile(path.join(dir, "companies", "bad.json"), "{");
    expect(await list()).toHaveLength(1);
    expect(
      await readFile(path.join(dir, "companies", "bad.json"), "utf8")
    ).toBe("{");
  });

  it("is part of the backup and comes back from it", async () => {
    await add({ name: "Acme" });
    const backup = (
      await app.inject({ method: "GET", url: "/api/backup/file" })
    ).json();
    expect(backup.companies).toHaveLength(1);
    await app.inject({
      method: "DELETE",
      url: `/api/companies/${backup.companies[0].id}`,
    });
    await app.inject({
      method: "POST",
      url: "/api/backup/file",
      payload: backup,
    });
    expect(await list()).toHaveLength(1);
  });
});
