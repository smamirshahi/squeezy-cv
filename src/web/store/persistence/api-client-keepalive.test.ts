import { describe, expect, it, vi } from "vitest";
import sample from "@fixtures/sample-cv.json";
import { migrateCvFile } from "@shared/vault/migrate-vault";
import { createApiClient } from "@store/persistence/api-client";

type FetchFake = (input: string, init?: RequestInit) => Promise<Response>;

function fakeFetch(body = "{}"): ReturnType<typeof vi.fn<FetchFake>> {
  return vi.fn<FetchFake>(() =>
    Promise.resolve(new Response(body, { status: 200 }))
  );
}

describe("saving while the page is being left", () => {
  it("sends a normal-sized save with keepalive, so the browser finishes it", async () => {
    const fetchImpl = fakeFetch();
    await createApiClient(fetchImpl).saveVault(migrateCvFile(sample));
    const init = fetchImpl.mock.calls[0][1] ?? {};
    expect(init.method).toBe("PUT");
    expect(init.keepalive).toBe(true);
  });

  it("does not use keepalive for a body over the browser's 64 KB limit", async () => {
    const fetchImpl = fakeFetch();
    const file = migrateCvFile(sample);
    file.vault.profile.fullName = "x".repeat(70_000);
    await createApiClient(fetchImpl).saveVault(file);
    const init = fetchImpl.mock.calls[0][1] ?? {};
    expect(init.keepalive).toBe(false);
  });

  it("never uses keepalive for reads", async () => {
    const fetchImpl = fakeFetch("[]");
    await createApiClient(fetchImpl).listJobs();
    const init = fetchImpl.mock.calls[0][1] ?? {};
    expect(init.keepalive).toBeUndefined();
  });
});
