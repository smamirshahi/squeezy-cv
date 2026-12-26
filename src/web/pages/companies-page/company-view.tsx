import { nanoid } from "@reduxjs/toolkit";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  IconButton,
  Link,
  Tooltip,
  Typography,
} from "@components/ui";
import {
  CheckOutlined as CheckIcon,
  DeleteOutlined as DeleteIcon,
  PublicOutlined as WebsiteIcon,
  WorkOutlineOutlined as CareerPageIcon,
} from "@components/ui/icons";
import { ApplicationSummary } from "@custom-types/application-types";
import { Company, CompanyPatch } from "@custom-types/company-types";
import { navigate, onAppLinkClick } from "@hooks/navigation";
import { useDebouncedFlush } from "@hooks/use-debounced-flush";
import {
  STATUS_LABELS,
  formatDay,
  toIsoDay,
} from "@shared/application/application-utils";
import { isSameCompany, isWebUrl } from "@shared/company/company-utils";
import { Route, formatRoute } from "@shared/routing/routes";
import { styleSelector } from "@store/cv-data/cv-data-slice";
import {
  createJob,
  isPlaceholderSelector,
  jobsSelector,
  setJobDetails,
} from "@store/jobs/jobs-slice";
import { createApiClient } from "@store/persistence/api-client";
import { useAppDispatch, useAppSelector } from "@store/store-helper";
import { vaultSelector } from "@store/vault/vault-slice";
import {
  CompanyFields,
  draftOf,
  tagsOf,
} from "@pages/companies-page/company-fields";
import { WORKSPACE_COLORS } from "@pages/workspace/workspace-tokens";

interface Props {
  company: Company;
  /** Reads the list again after a change */
  onSaved: () => Promise<void>;
}

/** One company: its details, what has been done for it, and a new job for it */
export function CompanyView({ company, onSaved }: Props): JSX.Element {
  const api = useMemo(() => createApiClient(), []);
  const [draft, setDraft] = useState(() => draftOf(company));
  const [error, setError] = useState<string>("");
  const [isDeleting, setIsDeleting] = useState<boolean>(false);
  // What has been sent to storage; typing saves by itself, like the other editors
  const [saved, setSaved] = useState(draft);
  const isDirty = JSON.stringify(draft) !== JSON.stringify(saved);

  const flush = useCallback((): void => {
    const before = saved;
    setSaved(draft);
    setError("");
    const { name, tags: _tags, ...rest } = draft;
    api
      .updateCompany(company.id, {
        ...rest,
        // A company keeps its name while the box is empty
        ...(name.trim() === "" ? {} : { name }),
        tags: tagsOf(draft),
      })
      .then(onSaved)
      .catch((caught: unknown) => {
        setSaved(before);
        setError(caught instanceof Error ? caught.message : String(caught));
      });
  }, [api, company.id, draft, saved, onSaved]);
  useDebouncedFlush(isDirty, flush);

  async function run(action: () => Promise<unknown>): Promise<void> {
    setError("");
    try {
      await action();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    }
  }

  async function change(patch: CompanyPatch): Promise<void> {
    await api.updateCompany(company.id, patch);
    await onSaved();
  }

  function remove(): void {
    // Nothing is left to save once it is gone
    setSaved(draft);
    void run(async () => {
      await api.deleteCompany(company.id);
      navigate({ kind: "companies" }, { replace: true });
    });
  }

  const today = toIsoDay(new Date());

  return (
    <>
      <Link
        href="/companies"
        underline="hover"
        onClick={(event) => onAppLinkClick(event, { kind: "companies" })}
      >
        ← All companies
      </Link>
      <CompanyHeader
        company={company}
        onChecked={() => void run(() => change({ lastChecked: today }))}
        isCheckedToday={company.lastChecked === today}
      />
      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      <CompanyFields draft={draft} onChange={setDraft} />
      {draft.name.trim() === "" && (
        <Alert severity="warning" sx={{ mt: 2 }}>
          A company needs a name; the last one is kept.
        </Alert>
      )}
      <Box sx={{ display: "flex", justifyContent: "flex-end", mt: 2 }}>
        <Button
          variant="text"
          color="error"
          startIcon={<DeleteIcon />}
          onClick={() => setIsDeleting(true)}
        >
          Delete
        </Button>
      </Box>
      <CompanyWork company={company} />
      <Dialog
        open={isDeleting}
        onClose={() => setIsDeleting(false)}
        maxWidth="xs"
        aria-labelledby="delete-company-title"
      >
        <DialogTitle id="delete-company-title">Delete company?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            {company.name} is removed from your companies. Its jobs and
            applications stay.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button
            color="neutral"
            variant="outlined"
            onClick={() => setIsDeleting(false)}
          >
            Cancel
          </Button>
          <Button variant="contained" color="error" onClick={remove}>
            Delete company
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

/** The name, with "Checked today" and the links at the right end, and when the page was last checked */
function CompanyHeader({
  company,
  isCheckedToday,
  onChecked,
}: {
  company: Company;
  isCheckedToday: boolean;
  onChecked: () => void;
}): JSX.Element {
  return (
    <Box sx={{ mt: 1, mb: 2 }}>
      {/* The actions go under a name that leaves them no room */}
      <Box
        sx={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "flex-start",
          columnGap: 1,
          rowGap: 0.5,
        }}
      >
        {/* As tall as an icon button, so a one-line name is level with the actions */}
        <Box
          sx={{
            flex: "1 1 12rem",
            minWidth: 0,
            minHeight: 40,
            display: "flex",
            alignItems: "center",
          }}
        >
          <Typography
            variant="h5"
            component="h1"
            sx={{ minWidth: 0, overflowWrap: "anywhere" }}
          >
            {company.name}
          </Typography>
        </Box>
        <Box
          sx={{
            ml: "auto",
            minHeight: 40,
            display: "flex",
            alignItems: "center",
            gap: 0.5,
          }}
        >
          <Button
            variant="outlined"
            size="small"
            startIcon={<CheckIcon />}
            disabled={isCheckedToday}
            onClick={onChecked}
          >
            Checked today
          </Button>
          {isWebUrl(company.careerUrl) && (
            <CompanyLink href={company.careerUrl} label="Open career page">
              <CareerPageIcon />
            </CompanyLink>
          )}
          {isWebUrl(company.website) && (
            <CompanyLink href={company.website} label="Open website">
              <WebsiteIcon />
            </CompanyLink>
          )}
        </Box>
      </Box>
      <Typography
        variant="body2"
        sx={{ color: WORKSPACE_COLORS.muted, mt: 0.5 }}
      >
        {company.lastChecked
          ? `Career page last checked ${formatDay(company.lastChecked)}`
          : "Career page not checked yet"}
      </Typography>
    </Box>
  );
}

/** An icon-only link to one of the company's pages, in a new tab */
function CompanyLink({
  href,
  label,
  children,
}: {
  href?: string;
  label: string;
  children: JSX.Element;
}): JSX.Element {
  return (
    <Tooltip title={label}>
      <IconButton
        component="a"
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`${label} (opens in a new tab)`}
      >
        {children}
      </IconButton>
    </Tooltip>
  );
}

/** The jobs and applications with the same company name, and a button for a new job */
function CompanyWork({ company }: { company: Company }): JSX.Element {
  const api = useMemo(() => createApiClient(), []);
  const dispatch = useAppDispatch();
  const vault = useAppSelector(vaultSelector);
  const style = useAppSelector(styleSelector);
  const allJobs = useAppSelector(jobsSelector);
  const isPlaceholder = useAppSelector(isPlaceholderSelector);
  const isLoading = useAppSelector((s) => s.persistence.status === "loading");
  const [applications, setApplications] = useState<ApplicationSummary[]>([]);
  const [error, setError] = useState<string>("");

  useEffect(() => {
    api
      .listApplications()
      .then(setApplications)
      .catch(() => setError("The applications could not be read."));
  }, [api]);

  const jobs = isPlaceholder
    ? []
    : allJobs.filter(
        (job) => !job.deletedAt && isSameCompany(job.company, company.name)
      );
  const sent = applications.filter(
    (entry) => !entry.deletedAt && isSameCompany(entry.company, company.name)
  );

  function startJob(): void {
    const id = nanoid();
    dispatch(createJob({ vault, style, name: company.name, id }));
    dispatch(setJobDetails({ id, details: { company: company.name } }));
    navigate({ kind: "jobs", jobId: id, view: "details" });
  }

  function linkTo(route: Route, text: string, key: string): JSX.Element {
    return (
      <li key={key}>
        <Link
          href={formatRoute(route)}
          onClick={(event) => onAppLinkClick(event, route)}
        >
          {text}
        </Link>
      </li>
    );
  }

  return (
    <Box component="section" aria-label="Jobs and applications" sx={{ mt: 4 }}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 2, mb: 1 }}>
        <Typography variant="h6" component="h2" sx={{ flex: 1 }}>
          Jobs and applications
        </Typography>
        <Button variant="outlined" disabled={isLoading} onClick={startJob}>
          Create job
        </Button>
      </Box>
      {error && <Alert severity="warning">{error}</Alert>}
      {jobs.length + sent.length === 0 ? (
        <Typography variant="body2" sx={{ color: WORKSPACE_COLORS.muted }}>
          Nothing with the name {company.name} yet.
        </Typography>
      ) : (
        <Box component="ul" sx={{ m: 0, pl: 3 }}>
          {jobs.map((job) =>
            linkTo(
              { kind: "jobs", jobId: job.id, view: "details" },
              `Job: ${job.name}`,
              `job-${job.id}`
            )
          )}
          {sent.map((entry) =>
            linkTo(
              { kind: "application", id: entry.id },
              `Application: ${entry.role || entry.company} (${STATUS_LABELS[entry.status]}, ${formatDay(entry.appliedAt)})`,
              `application-${entry.id}`
            )
          )}
        </Box>
      )}
    </Box>
  );
}
