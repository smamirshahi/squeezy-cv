import { ValidationError } from "runtypes";
import {
  ApplicationPatchSchema,
  NewApplicationSchema,
} from "@custom-types/application-types";
import {
  CandidatePatchSchema,
  NewCandidateSchema,
} from "@custom-types/candidate-types";
import { CvFileSchema } from "@custom-types/vault-types";
import { JobSchema } from "@custom-types/job-types";
import { TemplateSchema } from "@custom-types/template-types";
import {
  ApplicationInputError,
  ApplicationSource,
  createApplication,
  toIsoDay,
  updateApplication,
} from "@shared/application/application-utils";
import {
  CandidateInputError,
  createCandidate,
  updateCandidate,
} from "@shared/candidate/candidate-utils";
import {
  CompanyInputError,
  createCompany,
  updateCompany,
} from "@shared/company/company-utils";
import {
  CompanyPatchSchema,
  CompanySchema,
  NewCompanySchema,
} from "@custom-types/company-types";
import { aiErrorResult } from "@server/ai/ai-routes";
import { AiError } from "@server/ai/ai-types";
import { AI_USAGE_HEADER } from "@shared/ai/pricing";
import { handleBrowserAi } from "@store/persistence/browser/ai/browser-ai";
import { buildBackup, restoreBackup } from "@shared/backup/full-backup";
import { extractPdfText, PdfTextError } from "@shared/pdf/extract-pdf-text";
import { CvStorage, StorageError } from "@shared/storage/cv-storage";
import { resolveVariant } from "@shared/variant/template-job";

const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const HTTP_PAYLOAD_TOO_LARGE = 413;
const HTTP_SERVER_ERROR = 500;
const HTTP_NOT_IMPLEMENTED = 501;
const ID_SUFFIX_BYTES = 3;
const HEX_RADIX = 16;
const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46];

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

function json(
  status: number,
  body: unknown,
  headers: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(body), {
    status,

    headers: { "Content-Type": "application/json", ...headers },
  });
}

function failure(status: number, code: string, message: string): Response {
  return json(status, { code, message });
}

function randomHex(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(ID_SUFFIX_BYTES));
  return [...bytes].map((b) => b.toString(HEX_RADIX).padStart(2, "0")).join("");
}

function statusOf(error: StorageError): number {
  switch (error.code) {
    case "not_found":
      return HTTP_NOT_FOUND;
    case "invalid_id":
      return HTTP_BAD_REQUEST;
    case "corrupt":
      return HTTP_SERVER_ERROR;
  }
}

/** Routes the browser version does not answer (they need the server) */
function unavailable(): Response {
  return failure(
    HTTP_NOT_IMPLEMENTED,
    "browser_unavailable",
    "This feature is not available in the browser version yet."
  );
}

/**
 * The server's storage routes, answered in the browser from a `CvStorage`. It has the same
 * addresses, bodies and error codes as the Fastify routes in `server/app.ts`, so the API client
 * (and everything above it) works the same in browser mode. Routes that need the server
 * answer 501 `browser_unavailable`.
 */
export function createLocalFetch(
  storage: CvStorage,
  now: () => Date = () => new Date()
): FetchLike {
  async function loadSource(id: string): Promise<{
    variant: ReturnType<typeof resolveVariant>;
    source: ApplicationSource;
  }> {
    const job = await storage.loadJob(id);
    const template = await storage.loadTemplate(job.templateId);
    return {
      variant: resolveVariant(template, job),
      source: {
        jobId: job.id,
        templateId: template.id,
        jobName: job.name,
        templateName: template.name,
      },
    };
  }

  async function route(
    method: string,
    path: string,
    body: unknown,
    rawBody: BodyInit | null | undefined,
    isPreview: boolean
  ): Promise<Response> {
    const parts = path
      .split("/")
      .filter(Boolean)
      .slice(1)
      .map(decodeURIComponent);
    const [area, id, sub] = parts;

    if (area === "health") {
      return json(HTTP_OK, { status: "ok" });
    }
    if (area === "backup" && id === "file") {
      if (method === "GET") {
        const { backup } = await buildBackup(storage, now());
        return json(HTTP_OK, backup);
      }
      if (method === "POST") {
        try {
          return json(HTTP_OK, await restoreBackup(storage, body));
        } catch (error) {
          if (error instanceof StorageError) {
            throw error;
          }
          return failure(
            HTTP_BAD_REQUEST,
            "invalid",
            error instanceof Error
              ? error.message
              : "The backup cannot be read."
          );
        }
      }
    }
    if (area === "import" && id === "pdf" && method === "POST") {
      // Reads the PDF on this device: the file goes nowhere, only the text comes back
      const bytes =
        rawBody instanceof Blob
          ? new Uint8Array(await rawBody.arrayBuffer())
          : new Uint8Array();
      return json(HTTP_OK, await extractPdfText(bytes));
    }
    if (area === "ai") {
      const result = await handleBrowserAi(
        storage,
        method,
        path,
        body,
        isPreview
      );
      if (result) {
        return json(
          result.status,
          result.body,
          result.usage
            ? { [AI_USAGE_HEADER]: JSON.stringify(result.usage) }
            : {}
        );
      }
    }

    if (area === "vault" && !id) {
      if (method === "GET") {
        return json(HTTP_OK, await storage.loadVault());
      }
      if (method === "PUT") {
        await storage.saveVault(CvFileSchema.check(body));
        return json(HTTP_OK, { status: "saved" });
      }
    }

    if (area === "templates") {
      if (!id && method === "GET") {
        return json(HTTP_OK, await storage.listTemplates());
      }
      if (id && method === "GET") {
        return json(HTTP_OK, await storage.loadTemplate(id));
      }
      if (id && method === "PUT") {
        const template = TemplateSchema.check(body);
        if (template.id !== id) {
          return failure(
            HTTP_BAD_REQUEST,
            "invalid",
            "The id in the body must match the id in the URL."
          );
        }
        await storage.saveTemplate(template);
        return json(HTTP_OK, { status: "saved" });
      }
      if (id && method === "DELETE") {
        // A template that cannot be read may still be removed (a copy is kept)
        try {
          await storage.loadTemplate(id);
        } catch (error) {
          if (!(error instanceof StorageError && error.code === "corrupt")) {
            throw error;
          }
        }
        const users = (await storage.listJobs()).filter(
          (job) => job.templateId === id
        );
        if (users.length > 0) {
          return failure(
            HTTP_CONFLICT,
            "in_use",
            `This template is used by ${users.length} job(s): ${users
              .map((job) => job.name)
              .join(", ")}. Move them to another template first.`
          );
        }
        await storage.deleteTemplate(id);
        return json(HTTP_OK, { status: "deleted" });
      }
    }

    if (area === "jobs") {
      if (!id && method === "GET") {
        return json(HTTP_OK, await storage.listJobs());
      }
      if (id && sub === "resolved" && method === "GET") {
        const job = await storage.loadJob(id);
        return json(
          HTTP_OK,
          resolveVariant(await storage.loadTemplate(job.templateId), job)
        );
      }
      if (id && !sub && method === "GET") {
        return json(HTTP_OK, await storage.loadJob(id));
      }
      if (id && !sub && method === "PUT") {
        const job = JobSchema.check(body);
        if (job.id !== id) {
          return failure(
            HTTP_BAD_REQUEST,
            "invalid",
            "The id in the body must match the id in the URL."
          );
        }
        try {
          await storage.loadTemplate(job.templateId);
        } catch (error) {
          if (error instanceof StorageError && error.code !== "invalid_id") {
            return failure(
              HTTP_BAD_REQUEST,
              "invalid",
              `The job's template ${job.templateId} cannot be used: ${error.message}`
            );
          }
          throw error;
        }
        await storage.saveJob(job);
        return json(HTTP_OK, { status: "saved" });
      }
      if (id && !sub && method === "DELETE") {
        await storage.deleteJob(id);
        return json(HTTP_OK, { status: "deleted" });
      }
    }

    if (area === "applications") {
      if (!id && method === "GET") {
        return json(HTTP_OK, await storage.listApplications());
      }
      if (id && id !== "export" && !sub && method === "GET") {
        return json(HTTP_OK, await storage.loadApplication(id));
      }
      if (id && sub === "pdf" && method === "GET") {
        const bytes = await storage.loadApplicationPdf(id);
        return new Response(bytes as BlobPart, {
          status: HTTP_OK,

          headers: { "Content-Type": "application/pdf" },
        });
      }
      if (!id && method === "POST") {
        const input = NewApplicationSchema.check(body);
        if (!input.withoutCv) {
          // The CV that was sent is frozen as data; the browser has no PDF to store, so the PDF
          // is drawn from that frozen copy when it is opened (see `PrintApplicationView`)
          if (!input.jobId) {
            return failure(
              HTTP_BAD_REQUEST,
              "invalid_request",
              "Choose the job whose CV was sent."
            );
          }
          const { vault } = await storage.loadVault();
          const { variant, source } = await loadSource(input.jobId);
          const application = createApplication(
            input,
            vault,
            variant,
            toIsoDay(now()),
            randomHex(),
            source
          );
          await storage.saveApplication(application);
          return json(HTTP_OK, application);
        }
        const source = input.jobId
          ? (await loadSource(input.jobId).catch(() => undefined))?.source
          : undefined;
        const application = createApplication(
          input,
          undefined,
          undefined,
          toIsoDay(now()),
          randomHex(),
          source
        );
        await storage.saveApplication(application);
        return json(HTTP_OK, application);
      }
      if (id && sub === "pdf" && method === "PUT") {
        const bytes =
          rawBody instanceof Blob
            ? new Uint8Array(await rawBody.arrayBuffer())
            : undefined;
        if (!bytes || !PDF_MAGIC.every((byte, i) => bytes[i] === byte)) {
          return failure(
            HTTP_BAD_REQUEST,
            "invalid_pdf",
            "That file is not a PDF."
          );
        }
        const existing = await storage.loadApplication(id);
        if (existing.submitted) {
          return failure(
            HTTP_CONFLICT,
            "conflict",
            "This application already has the CV that was sent."
          );
        }
        await storage.saveApplication(existing, bytes);
        return json(HTTP_OK, { status: "saved" });
      }
      if (id && !sub && method === "PATCH") {
        const patch = ApplicationPatchSchema.check(body);
        const updated = updateApplication(
          await storage.loadApplication(id),
          patch,
          toIsoDay(now())
        );
        await storage.saveApplication(updated);
        return json(HTTP_OK, updated);
      }
      if (id && !sub && method === "DELETE") {
        await storage.deleteApplication(id);
        return json(HTTP_OK, { status: "deleted" });
      }
    }

    if (area === "candidates") {
      if (!id && method === "GET") {
        return json(HTTP_OK, await storage.listCandidates());
      }
      if (!id && method === "POST") {
        const candidate = createCandidate(
          NewCandidateSchema.check(body),
          randomHex(),
          toIsoDay(now())
        );
        await storage.saveCandidate(candidate);
        return json(HTTP_OK, candidate);
      }
      if (id && method === "PATCH") {
        const updated = updateCandidate(
          await storage.loadCandidate(id),
          CandidatePatchSchema.check(body)
        );
        await storage.saveCandidate(updated);
        return json(HTTP_OK, updated);
      }
      if (id && method === "DELETE") {
        await storage.deleteCandidate(id);
        return json(HTTP_OK, { status: "deleted" });
      }
    }

    if (area === "companies") {
      if (!id && method === "GET") {
        return json(HTTP_OK, await storage.listCompanies());
      }
      if (!id && method === "POST") {
        const company = createCompany(
          NewCompanySchema.check(body),
          randomHex(),
          toIsoDay(now())
        );
        await storage.saveCompany(company);
        return json(HTTP_OK, company);
      }
      if (id && method === "PATCH") {
        const updated = updateCompany(
          await storage.loadCompany(id),
          CompanyPatchSchema.check(body)
        );
        await storage.saveCompany(updated);
        return json(HTTP_OK, updated);
      }
      if (id && method === "PUT") {
        const company = CompanySchema.check(body);
        if (company.id !== id) {
          throw new CompanyInputError("The ids do not match.");
        }
        await storage.saveCompany(company);
        return json(HTTP_OK, company);
      }
      if (id && method === "DELETE") {
        await storage.deleteCompany(id);
        return json(HTTP_OK, { status: "deleted" });
      }
    }

    return unavailable();
  }

  return async (input, init) => {
    const method = (init?.method ?? "GET").toUpperCase();
    const path = new URL(input, "http://local").pathname;
    const rawBody = init?.body;
    let body: unknown;
    if (typeof rawBody === "string") {
      try {
        body = JSON.parse(rawBody);
      } catch {
        return failure(
          HTTP_BAD_REQUEST,
          "invalid",
          "The body is not valid JSON."
        );
      }
    }
    try {
      const isPreview = new Headers(init?.headers).get("x-ai-preview") === "1";
      return await route(method, path, body, rawBody, isPreview);
    } catch (error) {
      if (error instanceof StorageError) {
        return failure(statusOf(error), error.code, error.message);
      }
      if (error instanceof AiError) {
        const result = aiErrorResult(error);
        return json(result.status, result.body);
      }
      if (error instanceof PdfTextError) {
        return failure(
          error.code === "too_large"
            ? HTTP_PAYLOAD_TOO_LARGE
            : HTTP_BAD_REQUEST,
          error.code,
          error.message
        );
      }
      if (
        error instanceof ValidationError ||
        error instanceof ApplicationInputError ||
        error instanceof CandidateInputError ||
        error instanceof CompanyInputError
      ) {
        return failure(HTTP_BAD_REQUEST, "invalid", error.message);
      }
      return failure(HTTP_SERVER_ERROR, "internal", "Something went wrong.");
    }
  };
}
