import {
  Box,
  Checkbox,
  IconButton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from "@components/ui";
import {
  ArrowDownwardOutlined as ArrowDownwardIcon,
  ArrowUpwardOutlined as ArrowUpwardIcon,
} from "@components/ui/icons";
import { RelevanceBadge } from "@pages/workspace/relevance-badge";
import { SectionTailor } from "@pages/workspace/section-tailor";
import { WORKSPACE_COLORS } from "@pages/workspace/workspace-tokens";
import {
  JOB_TITLES_SECTION,
  MIN_TITLES_TO_CHOOSE,
  jobTitlesOf,
  shownJobTitles,
} from "@shared/vault/job-titles";
import { useAppDispatch, useAppSelector } from "@store/store-helper";
import {
  activeJobSelector,
  activeVariantSelector,
  setJobHeadlines,
} from "@store/jobs/jobs-slice";
import { vaultSelector } from "@store/vault/vault-slice";

/**
 * Which of the vault's job titles this CV shows under the name, and in which order: a table
 * with the AI's relevance for each title (after "Score job titles" or "Score all sections").
 * The chosen titles come first, in their CV order; the others follow, the best first.
 */
/** `hasScoring`: show the "Score job titles" card here (the Apply wizard puts it at the top of the step instead) */
export function JobHeadline({
  hasScoring = true,
}: {
  hasScoring?: boolean;
}): JSX.Element | null {
  const dispatch = useAppDispatch();
  const { profile } = useAppSelector(vaultSelector);
  const variant = useAppSelector(activeVariantSelector);
  const job = useAppSelector(activeJobSelector);
  const titles = jobTitlesOf(profile);
  const chosen = shownJobTitles(profile, variant.headlines);
  // A chosen title that was since removed from the vault is still on the CV, so it is listed
  const others = titles.filter((title) => !chosen.includes(title));

  if (chosen.length + others.length < MIN_TITLES_TO_CHOOSE) {
    return null;
  }

  const scores = job.titleScores ?? {};
  // Best first once scored (equal scores keep the vault order); unscored titles come last
  const rows = [
    ...chosen,
    ...others.sort(
      (a, b) => (scores[b]?.relevance ?? -1) - (scores[a]?.relevance ?? -1)
    ),
  ];

  function save(next: string[]): void {
    // Only the main title is not a choice of its own: it follows later edits in the vault
    const isMainOnly =
      next.length === 1 && next[0] === (profile.headline ?? "").trim();
    dispatch(
      setJobHeadlines({
        jobId: variant.id,
        headlines: isMainOnly ? undefined : next,
      })
    );
  }

  function toggle(title: string): void {
    save(
      chosen.includes(title)
        ? chosen.filter((other) => other !== title)
        : [...chosen, title]
    );
  }

  function move(index: number, step: -1 | 1): void {
    const next = [...chosen];
    [next[index], next[index + step]] = [next[index + step], next[index]];
    save(next);
  }

  return (
    <Box
      sx={{
        px: 2.5,
        py: 1.5,
        borderTop: `1px solid ${WORKSPACE_COLORS.border}`,
        display: "grid",
        gap: 1,
      }}
    >
      <Box>
        <Typography sx={{ fontWeight: 600, fontSize: 14 }}>
          Job title
        </Typography>
        <Typography sx={{ fontSize: 12.5, color: WORKSPACE_COLORS.muted }}>
          The titles shown under your name on this CV, in this order. With none
          ticked, your main title shows. Edit the list in the vault (Main Info);
          the sign between titles is set in the template (header).
        </Typography>
      </Box>
      {hasScoring && <SectionTailor sectionId={JOB_TITLES_SECTION} />}
      <Table
        size="small"
        aria-label="Job titles for this job"
        sx={{ "& td, & th": { px: 1, py: 0.5 } }}
      >
        <TableHead>
          <TableRow>
            <TableCell padding="checkbox">
              <Box component="span" sx={{ visibility: "hidden" }}>
                Use
              </Box>
            </TableCell>
            <TableCell>Title</TableCell>
            {/* Only as wide as its badges, so the titles get the room */}
            <TableCell sx={{ width: "1%", whiteSpace: "nowrap" }}>
              Relevance
            </TableCell>
            {chosen.length > 1 && <TableCell>Order</TableCell>}
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((title, index) => {
            const isChosen = index < chosen.length;
            return (
              <TableRow
                key={title}
                hover
                selected={isChosen}
                onClick={() => toggle(title)}
                sx={{ cursor: "pointer" }}
              >
                <TableCell padding="checkbox">
                  <Checkbox
                    size="small"
                    checked={isChosen}
                    slotProps={{ input: { "aria-label": `Show ${title}` } }}
                    onChange={() => undefined}
                  />
                </TableCell>
                <TableCell>
                  <Typography sx={{ fontSize: 13 }}>{title}</Typography>
                  {scores[title]?.reason && (
                    <Typography
                      sx={{ fontSize: 11.5, color: WORKSPACE_COLORS.muted }}
                    >
                      {scores[title].reason}
                    </Typography>
                  )}
                </TableCell>
                <TableCell>
                  <RelevanceBadge
                    relevance={scores[title]?.relevance}
                    reason={scores[title]?.reason}
                  />
                </TableCell>
                {chosen.length > 1 && (
                  <TableCell
                    sx={{ whiteSpace: "nowrap" }}
                    onClick={(event) => event.stopPropagation()}
                  >
                    {isChosen && (
                      <>
                        <IconButton
                          size="small"
                          aria-label={`Move ${title} up`}
                          disabled={index === 0}
                          onClick={() => move(index, -1)}
                        >
                          <ArrowUpwardIcon sx={{ fontSize: 14 }} />
                        </IconButton>
                        <IconButton
                          size="small"
                          aria-label={`Move ${title} down`}
                          disabled={index === chosen.length - 1}
                          onClick={() => move(index, 1)}
                        >
                          <ArrowDownwardIcon sx={{ fontSize: 14 }} />
                        </IconButton>
                      </>
                    )}
                  </TableCell>
                )}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </Box>
  );
}
