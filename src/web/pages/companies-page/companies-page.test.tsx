// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import sample from "@fixtures/sample-cv.json";
import { createCompany, updateCompany } from "@shared/company/company-utils";
import { migrateCvFile } from "@shared/vault/migrate-vault";
import { Company } from "@custom-types/company-types";
import { rootReducer } from "@store/store";
import { AppStore } from "@store/store-helper";
import { setStorageStatus } from "@store/persistence/persistence-slice";
import { setVault } from "@store/vault/vault-slice";
import { CompaniesPage } from "@pages/companies-page/companies-page";

let companies: Company[];

/** A stand-in for the server: the company routes and an empty list of applications */
function fakeFetch(url: string, init?: RequestInit): Promise<Response> {
  const method = init?.method ?? "GET";
  const id = url.split("/")[3];
  const body = init?.body ? JSON.parse(init.body as string) : undefined;
  let answer: unknown = [];
  if (url.startsWith("/api/companies")) {
    if (method === "GET") {
      answer = companies;
    } else if (method === "POST") {
      answer = createCompany(body, "new", "2026-12-06");
      companies.push(answer as Company);
    } else if (method === "PATCH") {
      const index = companies.findIndex((c) => c.id === id);
      companies[index] = updateCompany(companies[index], body);
      answer = companies[index];
    } else {
      companies = companies.filter((c) => c.id !== id);
      answer = { status: "deleted" };
    }
  }
  return Promise.resolve(
    new Response(JSON.stringify(answer), {
      headers: { "Content-Type": "application/json" },
    })
  );
}

function setup(companyId?: string): AppStore {
  window.history.replaceState({}, "", "/companies");
  const store: AppStore = configureStore({ reducer: rootReducer });
  store.dispatch(setVault(migrateCvFile(sample).vault));
  store.dispatch(setStorageStatus({ status: "ready" }));
  render(
    <Provider store={store}>
      <CompaniesPage companyId={companyId} />
    </Provider>
  );
  return store;
}

beforeEach(() => {
  companies = [
    createCompany(
      { name: "Acme", careerUrl: "acme.test/jobs", why: "Nice tools" },
      "a",
      "2026-12-01"
    ),
    createCompany(
      { name: "Bad Link", careerUrl: "javascript:alert(1)" },
      "b",
      "2026-12-01"
    ),
  ];
  vi.stubGlobal("fetch", fakeFetch);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the companies list", () => {
  it("shows a safe career link only, and searches", async () => {
    setup();
    const link = await screen.findByRole("link", {
      name: "Career page of Acme (opens in a new tab)",
    });
    expect(link.getAttribute("href")).toBe("https://acme.test/jobs");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(
      screen.queryByRole("link", { name: /Career page of Bad/ })
    ).toBeNull();

    fireEvent.change(screen.getByLabelText("Search companies"), {
      target: { value: "tools" },
    });
    expect(screen.queryByRole("link", { name: "Bad Link" })).toBeNull();
  });

  it("adds a company and goes to it", async () => {
    setup();
    fireEvent.click(await screen.findByRole("button", { name: "Add company" }));
    const add = screen.getByRole("button", { name: "Add" });
    expect((add as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByRole("textbox", { name: /Company name/ }), {
      target: { value: "Zed" },
    });
    fireEvent.click(add);
    await waitFor(() =>
      expect(window.location.pathname).toBe("/companies/new")
    );
  });
});

describe("one company", () => {
  it("saves typed text by itself, also when the page is left", async () => {
    setup("a");
    fireEvent.change(await screen.findByRole("textbox", { name: "Notes" }), {
      target: { value: "Ask Sam" },
    });
    cleanup();
    await waitFor(() => expect(companies[0].notes).toBe("Ask Sam"));
  });

  it("keeps the name while the box is empty", async () => {
    setup("a");
    fireEvent.change(
      await screen.findByRole("textbox", { name: /Company name/ }),
      { target: { value: "" } }
    );
    screen.getByText(/A company needs a name/);
    cleanup();
    expect(companies[0].name).toBe("Acme");
  });

  it("shows icon links beside the name, with names and tooltips", async () => {
    companies[0] = updateCompany(companies[0], { website: "acme.test" });
    setup("a");
    const career = await screen.findByRole("link", {
      name: "Open career page (opens in a new tab)",
    });
    const website = screen.getByRole("link", {
      name: "Open website (opens in a new tab)",
    });
    expect(career.getAttribute("href")).toBe("https://acme.test/jobs");
    expect(website.getAttribute("href")).toBe("https://acme.test");
    for (const link of [career, website]) {
      expect(link.textContent).toBe("");
      expect(link.getAttribute("target")).toBe("_blank");
      expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    }
    expect(career.innerHTML).not.toBe(website.innerHTML);
    fireEvent.mouseOver(website);
    expect((await screen.findByRole("tooltip")).textContent).toBe(
      "Open website"
    );
    screen.getByText("Career page not checked yet");
  });

  it("leaves out missing and unsafe links", async () => {
    setup("b");
    await screen.findByRole("button", { name: "Checked today" });
    expect(
      screen.queryByRole("link", { name: /opens in a new tab/ })
    ).toBeNull();
  });

  it("records that the career page was checked", async () => {
    setup("a");
    fireEvent.click(
      await screen.findByRole("button", { name: "Checked today" })
    );
    await waitFor(() => expect(companies[0].lastChecked).toBeTruthy());
    await screen.findByText(/^Career page last checked /);
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Checked today" })
        .disabled
    ).toBe(true);
  });

  it("makes a job with the company name", async () => {
    const store = setup("a");
    fireEvent.click(await screen.findByRole("button", { name: "Create job" }));
    const { jobs, activeJobId } = store.getState().jobs;
    expect(jobs.find((j) => j.id === activeJobId)?.company).toBe("Acme");
    expect(window.location.pathname).toBe(`/jobs/${activeJobId}`);
  });

  it("asks before deleting", async () => {
    setup("a");
    fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
    expect(companies).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Delete company" }));
    await waitFor(() => expect(companies).toHaveLength(1));
  });

  it("says when there is no such company", async () => {
    setup("zzz");
    await screen.findByText(/There is no such company/);
  });
});
