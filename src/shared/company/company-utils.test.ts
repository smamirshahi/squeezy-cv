import { describe, expect, it } from "vitest";
import fixture from "@fixtures/company-v1.json";
import { CompanySchema } from "@custom-types/company-types";
import {
  arrangeCompanies,
  createCompany,
  isSameCompany,
  isWebUrl,
  updateCompany,
} from "@shared/company/company-utils";
import { upgradeFile } from "@shared/migration/migration-chains";

const make = (name: string, extra: object = {}) =>
  createCompany({ name, ...extra }, name, "2026-12-01");

describe("createCompany", () => {
  it("needs only a name and drops empty fields", () => {
    const company = createCompany(
      { name: "  Acme  ", why: "  ", tags: ["a", " a ", "", "b"] },
      "c1",
      "2026-12-01"
    );
    expect(company).toEqual({
      id: "c1",
      version: 1,
      name: "Acme",
      tags: ["a", "b"],
      createdAt: "2026-12-01",
    });
    expect(() => make(" ")).toThrow(/name/);
  });

  it("adds https to an address without a scheme", () => {
    expect(make("A", { careerUrl: "acme.test/jobs" }).careerUrl).toBe(
      "https://acme.test/jobs"
    );
    expect(make("A", { website: "http://acme.test" }).website).toBe(
      "http://acme.test"
    );
  });
});

describe("updateCompany", () => {
  const company = make("Acme", {
    why: "Good",
    interest: "high",
    workMode: "remote",
    tags: ["x"],
  });

  it("changes fields and clears them with an empty text", () => {
    const next = updateCompany(company, {
      why: "",
      interest: "",
      workMode: "",
      tags: [],
      lastChecked: "2026-12-05",
    });
    expect(next.why).toBeUndefined();
    expect(next.interest).toBeUndefined();
    expect(next.workMode).toBeUndefined();
    expect(next.tags).toEqual([]);
    expect(next.lastChecked).toBe("2026-12-05");
    expect(
      updateCompany(next, { lastChecked: "" }).lastChecked
    ).toBeUndefined();
  });

  it("refuses an empty name and a bad day", () => {
    expect(() => updateCompany(company, { name: " " })).toThrow(/name/);
    expect(() => updateCompany(company, { lastChecked: "today" })).toThrow();
  });
});

describe("isWebUrl", () => {
  it("allows only http and https", () => {
    expect(isWebUrl("https://acme.test")).toBe(true);
    expect(isWebUrl("javascript:alert(1)")).toBe(false);
    expect(isWebUrl("data:text/html,x")).toBe(false);
    expect(isWebUrl("not a url")).toBe(false);
    expect(isWebUrl(undefined)).toBe(false);
  });
});

describe("isSameCompany", () => {
  it("ignores case and surrounding spaces, never matches nothing", () => {
    expect(isSameCompany(" ACME ", "acme")).toBe(true);
    expect(isSameCompany("Acme Ltd", "Acme")).toBe(false);
    expect(isSameCompany("", "")).toBe(false);
    expect(isSameCompany(undefined, "")).toBe(false);
  });
});

describe("arrangeCompanies", () => {
  const list = [
    make("Beta", { interest: "low", tags: ["health"] }),
    make("Alpha"),
    { ...make("Gamma", { interest: "high" }), lastChecked: "2026-12-02" },
  ];
  const names = (...args: [string, "name" | "interest" | "lastChecked"]) =>
    arrangeCompanies(list, ...args).map((c) => c.name);

  it("sorts and searches", () => {
    expect(names("", "name")).toEqual(["Alpha", "Beta", "Gamma"]);
    expect(names("", "interest")).toEqual(["Gamma", "Beta", "Alpha"]);
    expect(names("", "lastChecked")).toEqual(["Alpha", "Beta", "Gamma"]);
    expect(names("HEALTH", "name")).toEqual(["Beta"]);
    expect(names("nothing", "name")).toEqual([]);
  });
});

describe("the company file format", () => {
  it("opens the version 1 fixture unchanged", () => {
    const { file, notice } = upgradeFile(fixture, "company");
    expect(notice).toBeUndefined();
    expect(CompanySchema.guard(file)).toBe(true);
  });

  it("refuses a file from a newer app", () => {
    expect(() =>
      upgradeFile(
        { ...fixture, meta: { ...fixture.meta, appVersion: "99.0.0" } },
        "company"
      )
    ).toThrow(/99\.0\.0/);
  });
});
