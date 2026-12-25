import { promises as fs } from "node:fs";
import path from "node:path";
import {
  APPLICATION_ID_PATTERN,
  Application,
  ApplicationSchema,
  ApplicationSummary,
} from "@custom-types/application-types";
import {
  CANDIDATE_ID_PATTERN,
  Candidate,
  CandidateSchema,
} from "@custom-types/candidate-types";
import {
  COMPANY_ID_PATTERN,
  Company,
  CompanySchema,
} from "@custom-types/company-types";
import { CvFile } from "@custom-types/vault-types";
import { Job, JobSchema, JOB_ID_PATTERN } from "@custom-types/job-types";
import {
  Template,
  TemplateSchema,
  TEMPLATE_ID_PATTERN,
} from "@custom-types/template-types";
import {
  Variant,
  VariantSchema,
  VARIANT_ID_PATTERN,
} from "@custom-types/variant-types";
import { summariseApplication } from "@shared/application/application-utils";
import { splitVariant } from "@shared/variant/template-job";
import {
  withExportMeta,
  withoutExportMeta,
} from "@shared/migration/export-meta";
import { ChainKind, upgradeFile } from "@shared/migration/migration-chains";
import { CURRENT_VAULT_VERSION } from "@custom-types/vault-types";
import { migrateCvFile } from "@shared/vault/migrate-vault";
import {
  CvStorage,
  JobSummary,
  StorageError,
  TemplateSummary,
} from "@shared/storage/cv-storage";
import {
  KeyedQueue,
  fileExists,
  readJsonFile,
  writeBytesAtomic,
  writeJsonAtomic,
} from "@server/storage/file-utils";

/** Longest id of a template made from a legacy variant */
const MAX_TEMPLATE_ID_LENGTH = 64;
const VAULT_FILE = "vault.json";
const VARIANTS_DIR = "variants";
const TEMPLATES_DIR = "templates";
const JOBS_DIR = "jobs";
const LEGACY_TEMPLATE_PREFIX = "template-";
const CANDIDATES_DIR = "candidates";
const COMPANIES_DIR = "companies";
const APPLICATIONS_DIR = "applications";
const APPLICATION_FILE = "application.json";
const APPLICATION_PDF = "cv.pdf";

function isReadableVault(raw: unknown): boolean {
  try {
    migrateCvFile(raw);
    return true;
  } catch {
    return false;
  }
}

function isReadableTemplate(raw: unknown): boolean {
  return TemplateSchema.guard(raw);
}

function isReadableJob(raw: unknown): boolean {
  return JobSchema.guard(raw);
}

/** Id of the template made from the legacy variant `variantId` (at most 64 characters) */
function legacyTemplateId(variantId: string): string {
  return `${LEGACY_TEMPLATE_PREFIX}${variantId}`.slice(
    0,
    MAX_TEMPLATE_ID_LENGTH
  );
}

function isMissing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException).code === "ENOENT";
}

function isReadableApplication(raw: unknown): boolean {
  return ApplicationSchema.guard(raw);
}

function isReadableCandidate(raw: unknown): boolean {
  return CandidateSchema.guard(raw);
}

function isReadableCompany(raw: unknown): boolean {
  return CompanySchema.guard(raw);
}

/** Always readable: an upgrade copies the old file to `.bak` whatever it looks like */
function isAnyFile(): boolean {
  return true;
}

/** The vault format version of a stored file; 0 when it has no vault yet (the oldest format) */
function storedVaultFormat(raw: unknown): number {
  const vault = (raw as { vault?: { version?: unknown } } | null)?.vault;
  return typeof vault?.version === "number" ? vault.version : 0;
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Keeps everything as JSON files in one folder: `vault.json`, `templates/`, `jobs/`, `applications/<id>/` (and old `variants/`, read-only) */
export class FileCvStorage implements CvStorage {
  private readonly queue = new KeyedQueue();

  constructor(private readonly dataDir: string) {}

  private vaultPath(): string {
    return path.join(this.dataDir, VAULT_FILE);
  }

  private variantPath(id: string): string {
    if (!VARIANT_ID_PATTERN.test(id)) {
      throw new StorageError(
        "invalid_id",
        "An old variant id may only contain letters, digits, - and _ (at most 64)."
      );
    }
    return path.join(this.dataDir, VARIANTS_DIR, `${id}.json`);
  }

  /**
   * Upgrades an old job, template, application or candidate file and writes the result back. The
   * old file is kept as `.bak`. A file from a newer app is refused and left untouched.
   */
  private async upgradeOnDisk(
    kind: ChainKind,
    raw: unknown,
    filePath: string,
    label: string
  ): Promise<unknown> {
    let result: ReturnType<typeof upgradeFile>;
    try {
      result = upgradeFile(raw, kind);
    } catch (error) {
      throw new StorageError(
        "corrupt",
        `${label} cannot be opened: ${describe(error)} The file was left untouched.`
      );
    }
    if (result.notice) {
      const upgraded = withExportMeta(
        result.file as object,
        kind,
        result.notice.toFormat
      );
      try {
        await this.queue.run(filePath, () =>
          writeJsonAtomic(filePath, upgraded, isAnyFile)
        );
      } catch {
        // The upgraded copy is still returned; saving is tried again on the next change
      }
    }
    return result.file;
  }

  async loadVault(): Promise<CvFile> {
    const filePath = this.vaultPath();
    let raw: unknown;
    try {
      raw = await readJsonFile(filePath);
    } catch (error) {
      throw new StorageError(
        "corrupt",
        `${VAULT_FILE} cannot be read: ${describe(error)}. The file was left untouched.`
      );
    }
    if (raw === undefined) {
      throw new StorageError("not_found", "No CV has been saved yet.");
    }
    try {
      const file = withoutExportMeta(migrateCvFile(raw));
      if (storedVaultFormat(raw) < CURRENT_VAULT_VERSION) {
        // Write the upgraded file back; `.bak` keeps the old one
        try {
          await this.queue.run(filePath, () =>
            writeJsonAtomic(
              filePath,
              withExportMeta(file, "vault", file.vault.version),
              isAnyFile
            )
          );
        } catch {
          // The upgraded copy is still returned; saving is tried again on the next change
        }
      }
      return file;
    } catch (error) {
      throw new StorageError(
        "corrupt",
        `${VAULT_FILE} is not a valid CV file: ${describe(error)}. The file was left untouched.`
      );
    }
  }

  async saveVault(file: CvFile): Promise<void> {
    const filePath = this.vaultPath();
    await this.queue.run(filePath, () =>
      writeJsonAtomic(
        filePath,
        withExportMeta(file, "vault", file.vault.version),
        isReadableVault
      )
    );
  }

  /** Reads an old `variants/<id>.json` (only used to split it into a template and a job) */
  private async loadVariant(id: string): Promise<Variant> {
    const filePath = this.variantPath(id);
    let raw: unknown;
    try {
      raw = await readJsonFile(filePath);
    } catch (error) {
      throw new StorageError(
        "corrupt",
        `Variant ${id} cannot be read: ${describe(error)}. The file was left untouched.`
      );
    }
    if (raw === undefined) {
      throw new StorageError("not_found", `There is no variant ${id}.`);
    }
    if (!VariantSchema.guard(raw) || raw.id !== id) {
      throw new StorageError(
        "corrupt",
        `Variant ${id} is not a valid variant file. The file was left untouched.`
      );
    }
    return raw;
  }

  private templatePath(id: string): string {
    if (!TEMPLATE_ID_PATTERN.test(id)) {
      throw new StorageError(
        "invalid_id",
        "A template id may only contain letters, digits, - and _ (at most 64)."
      );
    }
    return path.join(this.dataDir, TEMPLATES_DIR, `${id}.json`);
  }

  private jobPath(id: string): string {
    if (!JOB_ID_PATTERN.test(id)) {
      throw new StorageError(
        "invalid_id",
        "A job id may only contain letters, digits, - and _ (at most 64)."
      );
    }
    return path.join(this.dataDir, JOBS_DIR, `${id}.json`);
  }

  /** Ids of the `*.json` files in a folder that are valid ids, sorted; empty if no folder */
  private async idsIn(dirName: string, pattern: RegExp): Promise<string[]> {
    let names: string[];
    try {
      names = await fs.readdir(path.join(this.dataDir, dirName));
    } catch (error) {
      if (isMissing(error)) {
        return [];
      }
      throw error;
    }
    return names
      .sort()
      .filter((name) => name.endsWith(".json"))
      .map((name) => name.slice(0, -".json".length))
      .filter((id) => pattern.test(id));
  }

  private async hasEntries(dirName: string): Promise<boolean> {
    try {
      return (await fs.readdir(path.join(this.dataDir, dirName))).length > 0;
    } catch (error) {
      if (isMissing(error)) {
        return false;
      }
      throw error;
    }
  }

  /**
   * Old data: variant files and no job files yet. Each readable variant is split into a
   * template and a job; a damaged variant is skipped and left untouched.
   */
  private async legacyPairs(): Promise<{ template: Template; job: Job }[]> {
    // Once either folder has anything (even a `.deleted` copy), the new files are the truth
    if (
      (await this.hasEntries(JOBS_DIR)) ||
      (await this.hasEntries(TEMPLATES_DIR))
    ) {
      return [];
    }
    const pairs: { template: Template; job: Job }[] = [];
    for (const id of await this.idsIn(VARIANTS_DIR, VARIANT_ID_PATTERN)) {
      try {
        const variant = await this.loadVariant(id);
        const stat = await fs.stat(this.variantPath(id));
        pairs.push(
          splitVariant(
            variant,
            legacyTemplateId(id),
            stat.mtime.toISOString().slice(0, 10)
          )
        );
      } catch {
        continue;
      }
    }
    return pairs;
  }

  /** Writes the legacy templates and jobs as real files, so they stay once a job exists */
  private async materialiseLegacy(): Promise<void> {
    for (const { template, job } of await this.legacyPairs()) {
      const templatePath = this.templatePath(template.id);
      await this.queue.run(templatePath, () =>
        writeJsonAtomic(
          templatePath,
          withExportMeta(template, "template", template.version),
          isReadableTemplate
        )
      );
      const jobPath = this.jobPath(job.id);
      await this.queue.run(jobPath, () =>
        writeJsonAtomic(
          jobPath,
          withExportMeta(job, "job", job.version),
          isReadableJob
        )
      );
    }
  }

  async listTemplates(): Promise<TemplateSummary[]> {
    const legacy = await this.legacyPairs();
    if (legacy.length > 0) {
      return legacy.map(({ template }) => ({
        id: template.id,
        name: template.name,
        isCorrupt: false,
      }));
    }
    const result: TemplateSummary[] = [];
    for (const id of await this.idsIn(TEMPLATES_DIR, TEMPLATE_ID_PATTERN)) {
      try {
        const template = await this.loadTemplate(id);
        result.push({ id, name: template.name, isCorrupt: false });
      } catch {
        result.push({ id, name: "", isCorrupt: true });
      }
    }
    return result;
  }

  async loadTemplate(id: string): Promise<Template> {
    const filePath = this.templatePath(id);
    let raw: unknown;
    try {
      raw = await readJsonFile(filePath);
    } catch (error) {
      throw new StorageError(
        "corrupt",
        `Template ${id} cannot be read: ${describe(error)}. The file was left untouched.`
      );
    }
    if (raw === undefined) {
      const legacy = (await this.legacyPairs()).find(
        (pair) => pair.template.id === id
      );
      if (legacy) {
        return legacy.template;
      }
      throw new StorageError("not_found", `There is no template ${id}.`);
    }
    raw = await this.upgradeOnDisk("template", raw, filePath, `Template ${id}`);
    if (!TemplateSchema.guard(raw) || raw.id !== id) {
      throw new StorageError(
        "corrupt",
        `Template ${id} is not a valid template file. The file was left untouched.`
      );
    }
    return withoutExportMeta(raw);
  }

  async saveTemplate(template: Template): Promise<void> {
    const filePath = this.templatePath(template.id);
    await this.materialiseLegacy();
    await this.queue.run(filePath, () =>
      writeJsonAtomic(
        filePath,
        withExportMeta(template, "template", template.version),
        isReadableTemplate
      )
    );
  }

  async deleteTemplate(id: string): Promise<void> {
    const filePath = this.templatePath(id);
    await this.materialiseLegacy();
    await this.queue.run(filePath, async () => {
      if (!(await fileExists(filePath))) {
        throw new StorageError("not_found", `There is no template ${id}.`);
      }
      await fs.copyFile(filePath, `${filePath}.deleted`);
      await fs.rm(filePath);
    });
  }

  async listJobs(): Promise<JobSummary[]> {
    const legacy = await this.legacyPairs();
    if (legacy.length > 0) {
      return legacy.map(({ job }) => this.summariseJob(job));
    }
    const result: JobSummary[] = [];
    for (const id of await this.idsIn(JOBS_DIR, JOB_ID_PATTERN)) {
      try {
        result.push(this.summariseJob(await this.loadJob(id)));
      } catch {
        result.push({
          id,
          name: "",
          templateId: "",
          createdAt: "",
          isCorrupt: true,
        });
      }
    }
    return result;
  }

  private summariseJob(job: Job): JobSummary {
    return {
      id: job.id,
      name: job.name,
      templateId: job.templateId,
      ...(job.company === undefined ? {} : { company: job.company }),
      ...(job.role === undefined ? {} : { role: job.role }),
      ...(job.stage === undefined ? {} : { stage: job.stage }),
      ...(job.kind === undefined ? {} : { kind: job.kind }),
      ...(job.deletedAt === undefined ? {} : { deletedAt: job.deletedAt }),
      createdAt: job.createdAt,
      isCorrupt: false,
    };
  }

  async loadJob(id: string): Promise<Job> {
    const filePath = this.jobPath(id);
    let raw: unknown;
    try {
      raw = await readJsonFile(filePath);
    } catch (error) {
      throw new StorageError(
        "corrupt",
        `Job ${id} cannot be read: ${describe(error)}. The file was left untouched.`
      );
    }
    if (raw === undefined) {
      const legacy = (await this.legacyPairs()).find(
        (pair) => pair.job.id === id
      );
      if (legacy) {
        return legacy.job;
      }
      throw new StorageError("not_found", `There is no job ${id}.`);
    }
    raw = await this.upgradeOnDisk("job", raw, filePath, `Job ${id}`);
    if (!JobSchema.guard(raw) || raw.id !== id) {
      throw new StorageError(
        "corrupt",
        `Job ${id} is not a valid job file. The file was left untouched.`
      );
    }
    return withoutExportMeta(raw);
  }

  async saveJob(job: Job): Promise<void> {
    const filePath = this.jobPath(job.id);
    await this.materialiseLegacy();
    await this.queue.run(filePath, () =>
      writeJsonAtomic(
        filePath,
        withExportMeta(job, "job", job.version),
        isReadableJob
      )
    );
  }

  async deleteJob(id: string): Promise<void> {
    const filePath = this.jobPath(id);
    await this.materialiseLegacy();
    await this.queue.run(filePath, async () => {
      if (!(await fileExists(filePath))) {
        throw new StorageError("not_found", `There is no job ${id}.`);
      }
      await fs.copyFile(filePath, `${filePath}.deleted`);
      await fs.rm(filePath);
    });
  }

  private applicationDir(id: string): string {
    if (!APPLICATION_ID_PATTERN.test(id)) {
      throw new StorageError(
        "invalid_id",
        "An application id may only contain letters, digits, - and _ (at most 64)."
      );
    }
    return path.join(this.dataDir, APPLICATIONS_DIR, id);
  }

  async listApplications(): Promise<ApplicationSummary[]> {
    const dir = path.join(this.dataDir, APPLICATIONS_DIR);
    let names: string[];
    try {
      names = await fs.readdir(dir);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return [];
      }
      throw error;
    }

    const result: ApplicationSummary[] = [];
    // Names with a dot (e.g. "<id>.deleted") are not applications
    for (const id of names.sort()) {
      if (!APPLICATION_ID_PATTERN.test(id)) {
        continue;
      }
      try {
        result.push(summariseApplication(await this.loadApplication(id)));
      } catch (error) {
        if (error instanceof StorageError && error.code === "not_found") {
          continue;
        }
        result.push({
          id,
          company: "",
          role: "",
          status: "applied",
          appliedAt: "",
          jobId: "",
          templateId: "",
          jobName: "",
          templateName: "",
          updatedAt: "",
          isCorrupt: true,
        });
      }
    }
    return result;
  }

  async loadApplication(id: string): Promise<Application> {
    const filePath = path.join(this.applicationDir(id), APPLICATION_FILE);
    let raw: unknown;
    try {
      raw = await readJsonFile(filePath);
    } catch (error) {
      throw new StorageError(
        "corrupt",
        `Application ${id} cannot be read: ${describe(error)}. The file was left untouched.`
      );
    }
    if (raw === undefined) {
      throw new StorageError("not_found", `There is no application ${id}.`);
    }
    raw = await this.upgradeOnDisk(
      "application",
      raw,
      filePath,
      `Application ${id}`
    );
    if (!ApplicationSchema.guard(raw) || raw.id !== id) {
      throw new StorageError(
        "corrupt",
        `Application ${id} is not a valid application file. The file was left untouched.`
      );
    }
    return withoutExportMeta(raw);
  }

  async loadApplicationPdf(id: string): Promise<Buffer> {
    const filePath = path.join(this.applicationDir(id), APPLICATION_PDF);
    try {
      return await fs.readFile(filePath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        throw new StorageError(
          "not_found",
          `Application ${id} has no saved PDF.`
        );
      }
      throw error;
    }
  }

  async saveApplication(
    application: Application,
    pdf?: Uint8Array
  ): Promise<void> {
    const dir = this.applicationDir(application.id);
    const filePath = path.join(dir, APPLICATION_FILE);
    await this.queue.run(dir, async () => {
      // PDF first: a readable application file always has its PDF next to it
      if (pdf) {
        await writeBytesAtomic(path.join(dir, APPLICATION_PDF), pdf);
      }
      await writeJsonAtomic(
        filePath,
        withExportMeta(application, "application", application.version),
        isReadableApplication
      );
    });
  }

  async deleteApplication(id: string): Promise<void> {
    const dir = this.applicationDir(id);
    await this.queue.run(dir, async () => {
      if (!(await fileExists(dir))) {
        throw new StorageError("not_found", `There is no application ${id}.`);
      }
      // Keep it aside instead of destroying it for good (git history has it too)

      await fs.rm(`${dir}.deleted`, { recursive: true, force: true });
      await fs.rename(dir, `${dir}.deleted`);
    });
  }

  private candidatePath(id: string): string {
    if (!CANDIDATE_ID_PATTERN.test(id)) {
      throw new StorageError(
        "invalid_id",
        "A candidate id may only contain letters, digits, - and _ (at most 64)."
      );
    }
    return path.join(this.dataDir, CANDIDATES_DIR, `${id}.json`);
  }

  async listCandidates(): Promise<Candidate[]> {
    const result: Candidate[] = [];
    for (const id of await this.idsIn(CANDIDATES_DIR, CANDIDATE_ID_PATTERN)) {
      try {
        result.push(await this.loadCandidate(id));
      } catch (error) {
        if (error instanceof StorageError) {
          // a damaged or vanished file is left untouched and not listed
          continue;
        }
        throw error;
      }
    }
    return result;
  }

  async loadCandidate(id: string): Promise<Candidate> {
    const filePath = this.candidatePath(id);
    let raw: unknown;
    try {
      raw = await readJsonFile(filePath);
    } catch (error) {
      throw new StorageError(
        "corrupt",
        `Candidate ${id} cannot be read: ${describe(error)}. The file was left untouched.`
      );
    }
    if (raw === undefined) {
      throw new StorageError("not_found", `There is no candidate ${id}.`);
    }
    raw = await this.upgradeOnDisk(
      "candidate",
      raw,
      filePath,
      `Candidate ${id}`
    );
    if (!CandidateSchema.guard(raw) || raw.id !== id) {
      throw new StorageError(
        "corrupt",
        `Candidate ${id} is not a valid candidate file. The file was left untouched.`
      );
    }
    return withoutExportMeta(raw);
  }

  async saveCandidate(candidate: Candidate): Promise<void> {
    const filePath = this.candidatePath(candidate.id);
    await this.queue.run(filePath, () =>
      writeJsonAtomic(
        filePath,
        withExportMeta(candidate, "candidate", candidate.version),
        isReadableCandidate
      )
    );
  }

  async deleteCandidate(id: string): Promise<void> {
    const filePath = this.candidatePath(id);
    await this.queue.run(filePath, async () => {
      if (!(await fileExists(filePath))) {
        throw new StorageError("not_found", `There is no candidate ${id}.`);
      }
      await fs.copyFile(filePath, `${filePath}.deleted`);
      await fs.rm(filePath);
    });
  }

  private companyPath(id: string): string {
    if (!COMPANY_ID_PATTERN.test(id)) {
      throw new StorageError(
        "invalid_id",
        "A company id may only contain letters, digits, - and _ (at most 64)."
      );
    }
    return path.join(this.dataDir, COMPANIES_DIR, `${id}.json`);
  }

  async listCompanies(): Promise<Company[]> {
    const result: Company[] = [];
    for (const id of await this.idsIn(COMPANIES_DIR, COMPANY_ID_PATTERN)) {
      try {
        result.push(await this.loadCompany(id));
      } catch (error) {
        if (error instanceof StorageError) {
          // a damaged or vanished file is left untouched and not listed
          continue;
        }
        throw error;
      }
    }
    return result;
  }

  async loadCompany(id: string): Promise<Company> {
    const filePath = this.companyPath(id);
    let raw: unknown;
    try {
      raw = await readJsonFile(filePath);
    } catch (error) {
      throw new StorageError(
        "corrupt",
        `Company ${id} cannot be read: ${describe(error)}. The file was left untouched.`
      );
    }
    if (raw === undefined) {
      throw new StorageError("not_found", `There is no company ${id}.`);
    }
    raw = await this.upgradeOnDisk("company", raw, filePath, `Company ${id}`);
    if (!CompanySchema.guard(raw) || raw.id !== id) {
      throw new StorageError(
        "corrupt",
        `Company ${id} is not a valid company file. The file was left untouched.`
      );
    }
    return withoutExportMeta(raw);
  }

  async saveCompany(company: Company): Promise<void> {
    const filePath = this.companyPath(company.id);
    await this.queue.run(filePath, () =>
      writeJsonAtomic(
        filePath,
        withExportMeta(company, "company", company.version),
        isReadableCompany
      )
    );
  }

  async deleteCompany(id: string): Promise<void> {
    const filePath = this.companyPath(id);
    await this.queue.run(filePath, async () => {
      if (!(await fileExists(filePath))) {
        throw new StorageError("not_found", `There is no company ${id}.`);
      }
      await fs.copyFile(filePath, `${filePath}.deleted`);
      await fs.rm(filePath);
    });
  }
}
