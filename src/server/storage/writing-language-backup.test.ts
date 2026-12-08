import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import oldCvFile from "@fixtures/vault-v3.json";
import { FileCvStorage } from "@server/storage/file-cv-storage";
import { buildBackup, restoreBackup } from "@shared/backup/full-backup";
import { migrateCvFile } from "@shared/vault/migrate-vault";

const dirs: string[] = [];

async function emptyStorage(): Promise<FileCvStorage> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cv-language-"));
  dirs.push(dir);
  return new FileCvStorage(dir);
}

afterEach(async () => {
  for (const dir of dirs.splice(0)) {
    await rm(dir, { recursive: true, force: true });
  }
});

describe("the default writing language in a full backup (#501)", () => {
  it("is backed up with the vault and restored", async () => {
    const source = await emptyStorage();
    const file = migrateCvFile(structuredClone(oldCvFile));
    await source.saveVault({
      ...file,
      vault: { ...file.vault, defaultWritingLanguage: "en-US" },
    });
    const { backup } = await buildBackup(source);

    const target = await emptyStorage();
    await restoreBackup(target, JSON.parse(JSON.stringify(backup)));
    expect((await target.loadVault()).vault.defaultWritingLanguage).toBe(
      "en-US"
    );
  });
});
