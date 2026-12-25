import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  InputAdornment,
  Link,
  MenuItem,
  Paper,
  TextField,
  Typography,
} from "@components/ui";
import {
  AddOutlined as AddIcon,
  OpenInNewOutlined as OpenInNewIcon,
  SearchOutlined as SearchIcon,
} from "@components/ui/icons";
import { Company } from "@custom-types/company-types";
import { navigate, onAppLinkClick } from "@hooks/navigation";
import { useViewport } from "@hooks/use-viewport";
import { formatDay } from "@shared/application/application-utils";
import {
  COMPANY_SORT_LABELS,
  CompanySort,
  INTEREST_LABELS,
  WORK_MODE_LABELS,
  arrangeCompanies,
  isWebUrl,
} from "@shared/company/company-utils";
import { formatRoute } from "@shared/routing/routes";
import { createApiClient } from "@store/persistence/api-client";
import {
  CompanyFields,
  draftOf,
  tagsOf,
} from "@pages/companies-page/company-fields";
import { CompanyView } from "@pages/companies-page/company-view";
import { WORKSPACE_COLORS } from "@pages/workspace/workspace-tokens";

type LoadState =
  | { status: "loading" }
  | { status: "ready"; companies: Company[] }
  | { status: "error"; message: string };

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The companies the user would like to apply to: the list, or one of them */
export function CompaniesPage({
  companyId,
}: {
  companyId?: string;
}): JSX.Element {
  const api = useMemo(() => createApiClient(), []);
  const [state, setState] = useState<LoadState>({ status: "loading" });

  const reload = useCallback(async (): Promise<void> => {
    try {
      setState({ status: "ready", companies: await api.listCompanies() });
    } catch (error) {
      setState({ status: "error", message: messageOf(error) });
    }
  }, [api]);

  useEffect(() => {
    void reload();
  }, [reload, companyId]);

  const company =
    state.status === "ready"
      ? state.companies.find((entry) => entry.id === companyId)
      : undefined;

  return (
    <Box sx={{ flex: 1, minWidth: 0, overflow: "auto" }}>
      <Box sx={{ maxWidth: 800, mx: "auto", p: { xs: 2, sm: 3 } }}>
        {state.status === "loading" && <Typography>Loading…</Typography>}
        {state.status === "error" && (
          <Alert severity="error">{state.message}</Alert>
        )}
        {state.status === "ready" &&
          (companyId === undefined ? (
            <CompanyList companies={state.companies} />
          ) : company ? (
            <CompanyView key={company.id} company={company} onSaved={reload} />
          ) : (
            <Alert severity="warning">
              There is no such company.{" "}
              <Link
                href="/companies"
                onClick={(event) =>
                  onAppLinkClick(event, { kind: "companies" })
                }
              >
                Back to the companies
              </Link>
            </Alert>
          ))}
      </Box>
    </Box>
  );
}

function CompanyList({ companies }: { companies: Company[] }): JSX.Element {
  const [search, setSearch] = useState<string>("");
  const [sort, setSort] = useState<CompanySort>("name");
  const [isAdding, setIsAdding] = useState<boolean>(false);
  const shown = arrangeCompanies(companies, search, sort);

  return (
    <>
      <Box sx={{ display: "flex", alignItems: "center", gap: 2, mb: 2 }}>
        <Typography variant="h5" component="h1" sx={{ flex: 1 }}>
          Companies
        </Typography>
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          onClick={() => setIsAdding(true)}
        >
          Add company
        </Button>
      </Box>
      {companies.length === 0 ? (
        <Typography sx={{ color: WORKSPACE_COLORS.muted }}>
          Keep the companies you would like to apply to here, with their career
          page and why they interest you.
        </Typography>
      ) : (
        <>
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 2, mb: 2 }}>
            <TextField
              size="small"
              sx={{ flex: 1, minWidth: 200 }}
              placeholder="Search companies"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              slotProps={{
                htmlInput: { "aria-label": "Search companies" },
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchIcon fontSize="small" />
                    </InputAdornment>
                  ),
                },
              }}
            />
            <TextField
              select
              size="small"
              label="Sort by"
              sx={{ minWidth: 200 }}
              value={sort}
              onChange={(event) => setSort(event.target.value as CompanySort)}
            >
              {Object.entries(COMPANY_SORT_LABELS).map(([value, label]) => (
                <MenuItem key={value} value={value}>
                  {label}
                </MenuItem>
              ))}
            </TextField>
          </Box>
          {shown.length === 0 && (
            <Typography>No company matches your search.</Typography>
          )}
          <Box
            component="ul"
            aria-label="Companies"
            sx={{
              listStyle: "none",
              m: 0,
              p: 0,
              display: "flex",
              flexDirection: "column",
              gap: 1.5,
            }}
          >
            {shown.map((company) => (
              <CompanyRow key={company.id} company={company} />
            ))}
          </Box>
        </>
      )}
      {isAdding && <AddCompanyDialog onClose={() => setIsAdding(false)} />}
    </>
  );
}

function CompanyRow({ company }: { company: Company }): JSX.Element {
  const route = { kind: "companies", id: company.id } as const;
  const details = [
    company.location,
    company.workMode && WORK_MODE_LABELS[company.workMode],
    company.lastChecked
      ? `Checked ${formatDay(company.lastChecked)}`
      : "Career page not checked",
  ].filter(Boolean);

  return (
    <Paper component="li" variant="outlined" sx={{ p: 2 }}>
      <Box
        sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}
      >
        <Link
          href={formatRoute(route)}
          onClick={(event) => onAppLinkClick(event, route)}
          variant="subtitle1"
          underline="hover"
          sx={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}
        >
          {company.name}
        </Link>
        {company.interest && (
          <Chip
            size="small"
            label={`${INTEREST_LABELS[company.interest]} interest`}
          />
        )}
        {isWebUrl(company.careerUrl) && (
          <Button
            size="small"
            variant="outlined"
            endIcon={<OpenInNewIcon />}
            href={company.careerUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Career page of ${company.name} (opens in a new tab)`}
          >
            Career page
          </Button>
        )}
      </Box>
      <Typography variant="body2" sx={{ color: WORKSPACE_COLORS.muted }}>
        {details.join(" · ")}
      </Typography>
      {company.why && (
        <Typography variant="body2" noWrap sx={{ mt: 0.5 }}>
          {company.why}
        </Typography>
      )}
      {company.tags.length > 0 && (
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5, mt: 1 }}>
          {company.tags.map((tag) => (
            <Chip key={tag} size="small" label={tag} />
          ))}
        </Box>
      )}
    </Paper>
  );
}

function AddCompanyDialog({ onClose }: { onClose: () => void }): JSX.Element {
  const api = useMemo(() => createApiClient(), []);
  const isPhone = useViewport() === "phone";
  const [draft, setDraft] = useState(() => draftOf());
  const [error, setError] = useState<string>("");
  const [isSaving, setIsSaving] = useState<boolean>(false);

  async function add(event: FormEvent): Promise<void> {
    event.preventDefault();
    setIsSaving(true);
    setError("");
    try {
      const { interest, workMode, tags: _tags, ...text } = draft;
      const created = await api.createCompany({
        ...text,
        ...(interest ? { interest } : {}),
        ...(workMode ? { workMode } : {}),
        tags: tagsOf(draft),
      });
      navigate({ kind: "companies", id: created.id });
    } catch (caught) {
      setError(messageOf(caught));
      setIsSaving(false);
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      fullWidth
      fullScreen={isPhone}
      maxWidth="sm"
      aria-labelledby="add-company-title"
    >
      <Box
        component="form"
        noValidate
        onSubmit={add}
        sx={{ display: "contents" }}
      >
        <DialogTitle id="add-company-title">Add company</DialogTitle>
        <DialogContent>
          {error && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {error}
            </Alert>
          )}
          <Box sx={{ pt: 1 }}>
            <CompanyFields draft={draft} onChange={setDraft} />
          </Box>
        </DialogContent>
        <DialogActions>
          <Button color="neutral" variant="outlined" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="contained"
            disabled={draft.name.trim() === "" || isSaving}
          >
            Add
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}
