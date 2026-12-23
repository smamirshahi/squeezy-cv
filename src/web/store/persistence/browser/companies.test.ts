import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { createApiClient } from "@store/persistence/api-client";
import { IdbCvStorage } from "@store/persistence/browser/idb-cv-storage";
import { openKvStore } from "@store/persistence/browser/idb-kv";
import { createLocalFetch } from "@store/persistence/browser/local-api";

let counter = 0;
function freshApi() {
  counter += 1;
  return createApiClient(
    createLocalFetch(new IdbCvStorage(openKvStore(`companies-db-${counter}`)))
  );
}

describe("companies in browser mode", () => {
  it("adds, changes, writes back and deletes", async () => {
    const api = freshApi();
    const created = await api.createCompany({ name: "Acme" });
    const changed = await api.updateCompany(created.id, {
      careerUrl: "acme.test",
    });
    expect(changed.careerUrl).toBe("https://acme.test");
    await api.deleteCompany(created.id);
    expect(await api.listCompanies()).toEqual([]);
    await api.saveCompany(changed);
    expect(await api.listCompanies()).toEqual([changed]);
  });

  it("refuses a nameless company", async () => {
    await expect(freshApi().createCompany({ name: "" })).rejects.toThrow(
      /name/
    );
  });
});
