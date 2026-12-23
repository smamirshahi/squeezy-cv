import { describe, expect, it } from "vitest";
import {
  Route,
  formatRoute,
  isWorkspaceRoute,
  legacyRedirect,
  parseRoute,
} from "@shared/routing/routes";

describe("parseRoute", () => {
  it("reads every tool", () => {
    expect(parseRoute("/vault")).toEqual({ kind: "vault" });
    expect(parseRoute("/vault/experience")).toEqual({
      kind: "vault",
      sectionId: "experience",
      itemId: undefined,
    });
    expect(parseRoute("/vault/experience/i1")).toEqual({
      kind: "vault",
      sectionId: "experience",
      itemId: "i1",
    });
    expect(parseRoute("/jobs/main")).toEqual({
      kind: "jobs",
      jobId: "main",
      view: "page",
    });
    expect(parseRoute("/jobs/main", "?view=settings")).toEqual({
      kind: "jobs",
      jobId: "main",
      view: "settings",
    });
    expect(parseRoute("/jobs/main", "?view=ats")).toEqual({
      kind: "jobs",
      jobId: "main",
      view: "ats",
    });
    expect(formatRoute({ kind: "jobs", jobId: "main", view: "ats" })).toBe(
      "/jobs/main?view=ats"
    );
    expect(parseRoute("/templates")).toEqual({
      kind: "templates",
      tab: "templates",
    });
    expect(parseRoute("/templates/design")).toEqual({
      kind: "templates",
      tab: "design",
    });
    expect(parseRoute("/templates/t1/design")).toEqual({
      kind: "templates",
      tab: "design",
      templateId: "t1",
    });
    expect(parseRoute("/templates/a%20b/design")).toEqual({
      kind: "templates",
      tab: "design",
      templateId: "a b",
    });
    expect(parseRoute("/templates/sections")).toEqual({
      kind: "templates",
      tab: "sections",
    });
    expect(parseRoute("/templates/t1/sections")).toEqual({
      kind: "templates",
      tab: "sections",
      templateId: "t1",
    });
    // the earlier Page layout and Style settings addresses no longer exist
    expect(parseRoute("/templates/t1/layout").kind).toBe("notFound");
    expect(parseRoute("/templates/style").kind).toBe("notFound");
    // Tailor is now part of the job pages (Score sections), it has no address of its own
    expect(parseRoute("/tailor").kind).toBe("notFound");
    expect(parseRoute("/chat/main")).toEqual({ kind: "chat", jobId: "main" });
    expect(parseRoute("/ai")).toEqual({ kind: "ai" });
    expect(parseRoute("/print/main")).toEqual({ kind: "print", jobId: "main" });
    expect(parseRoute("/print-application/acme-1")).toEqual({
      kind: "printApplication",
      id: "acme-1",
    });
  });

  it("reads the applications list with its query, and one application", () => {
    expect(parseRoute("/applications", "?status=offer&q=co")).toEqual({
      kind: "applications",
      search: "?status=offer&q=co",
    });
    expect(parseRoute("/applications/abc")).toEqual({
      kind: "application",
      id: "abc",
    });
  });

  it("treats / as the Jobs tool", () => {
    expect(parseRoute("/")).toEqual({ kind: "jobs", view: "page" });
  });

  it("decodes ids", () => {
    expect(parseRoute("/jobs/a%20b")).toMatchObject({ jobId: "a b" });
  });

  it("says not found for anything else", () => {
    for (const path of [
      "/nope",
      "/vault/a/b/c",
      "/jobs/a/b",
      "/templates/colours",
      "/templates/t1",
      "/templates/t1/colours",
      "/templates/t1/templates",
      "/templates/t1/design/x",
      "/tailor/x",
      "/print",
      "/applications/a/b",
    ]) {
      expect(parseRoute(path).kind, path).toBe("notFound");
    }
  });
});

describe("formatRoute", () => {
  const routes: Route[] = [
    { kind: "vault" },
    { kind: "vault", sectionId: "experience" },
    { kind: "vault", sectionId: "experience", itemId: "i1" },
    { kind: "jobs", jobId: "main", view: "page" },
    { kind: "jobs", jobId: "main", view: "settings" },
    { kind: "templates", tab: "templates" },
    { kind: "templates", tab: "sections" },
    { kind: "templates", tab: "sections", templateId: "t1" },
    { kind: "templates", tab: "design" },
    { kind: "templates", tab: "design", templateId: "t1" },
    { kind: "templates", tab: "design", templateId: "a b/c" },
    { kind: "chat", jobId: "main" },
    { kind: "chat" },
    { kind: "ai" },
    { kind: "applications", search: "" },
    { kind: "applications", search: "?status=offer" },
    { kind: "application", id: "abc" },
    { kind: "print", jobId: "main" },
    { kind: "printApplication", id: "acme-1" },
  ];

  it("is the inverse of parseRoute", () => {
    for (const route of routes) {
      const url = formatRoute(route);
      const [path, ...query] = url.split("?");
      const parsed = parseRoute(
        path,
        query.length ? `?${query.join("?")}` : ""
      );
      expect(formatRoute(parsed), url).toBe(url);
    }
  });

  it("encodes ids and leaves out an item without a section", () => {
    expect(formatRoute({ kind: "jobs", jobId: "a b", view: "page" })).toBe(
      "/jobs/a%20b"
    );
    expect(formatRoute({ kind: "vault", itemId: "i1" })).toBe("/vault");
  });
});

describe("legacyRedirect", () => {
  it("maps the old query addresses to the new ones", () => {
    expect(legacyRedirect("/", "?applications")).toBe("/applications");
    expect(legacyRedirect("/", "?applications&status=offer&q=co")).toBe(
      "/applications?status=offer&q=co"
    );
    expect(legacyRedirect("/", "?application=abc")).toBe("/applications/abc");
    expect(legacyRedirect("/", "?print=main")).toBe("/print/main");
    expect(legacyRedirect("/", "")).toBe("/vault");
    expect(legacyRedirect("/", "?utm_source=x")).toBe("/vault");
  });

  it("leaves current addresses alone", () => {
    expect(legacyRedirect("/jobs/main", "")).toBeNull();
    expect(legacyRedirect("/applications", "?status=offer")).toBeNull();
  });
});

describe("isWorkspaceRoute", () => {
  it("is true for the tools, false for the other pages", () => {
    expect(isWorkspaceRoute({ kind: "vault" })).toBe(true);
    expect(isWorkspaceRoute({ kind: "application", id: "a" })).toBe(false);
    expect(isWorkspaceRoute({ kind: "print", jobId: "a" })).toBe(false);
  });
});

describe("companies addresses", () => {
  it("reads and writes the list and one company", () => {
    expect(parseRoute("/companies")).toEqual({
      kind: "companies",
      id: undefined,
    });
    expect(parseRoute("/companies/abc")).toEqual({
      kind: "companies",
      id: "abc",
    });
    expect(parseRoute("/companies/a/b").kind).toBe("notFound");
    expect(formatRoute({ kind: "companies" })).toBe("/companies");
    expect(formatRoute({ kind: "companies", id: "a b" })).toBe(
      "/companies/a%20b"
    );
  });
});
