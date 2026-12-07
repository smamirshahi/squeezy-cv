import { Box, Button, Typography } from "@components/ui";
import {
  MIDDLE_AREA_SX,
  WORKSPACE_COLORS,
} from "@pages/workspace/workspace-tokens";
import { onAppLinkClick } from "@hooks/navigation";
import { formatRoute } from "@shared/routing/routes";
import { useStartGeneralCv } from "@pages/workspace/use-start-general-cv";

const DETAILS = { kind: "jobs", view: "details" } as const;

/** What the pages of a job show until the first job application has been started */
export function NoJobs(): JSX.Element {
  const startGeneralCv = useStartGeneralCv();
  return (
    <Box
      component="main"
      aria-label="No job added yet"
      sx={{
        ...MIDDLE_AREA_SX,
        flex: 1,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 1.5,
        p: 4,
      }}
    >
      <Typography sx={{ fontSize: 18, fontWeight: 700 }}>
        Start with the job application
      </Typography>
      <Typography sx={{ color: WORKSPACE_COLORS.muted, textAlign: "center" }}>
        Fill in the job (company, role, advert) first. This page then works on
        that job.
      </Typography>
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
        <Button
          variant="contained"
          href={formatRoute(DETAILS)}
          onClick={(event) => onAppLinkClick(event, DETAILS)}
        >
          Go to Apply
        </Button>
        <Button variant="outlined" onClick={startGeneralCv}>
          Start a general CV
        </Button>
      </Box>
      <Typography sx={{ fontSize: 12, color: WORKSPACE_COLORS.muted }}>
        No job offer? A general CV needs only a name and a template.
      </Typography>
    </Box>
  );
}
