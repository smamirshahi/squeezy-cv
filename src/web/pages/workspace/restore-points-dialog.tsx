import { useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  IconButton,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField,
  Typography,
} from "@components/ui";
import { DeleteOutlined as DeleteOutlinedIcon } from "@components/ui/icons";
import { useRestorePoints } from "@hooks/use-restore-points";
import { useViewport } from "@hooks/use-viewport";
import { WORKSPACE_COLORS } from "@pages/workspace/workspace-tokens";
import {
  RestorePoint,
  MAX_RESTORE_POINTS,
  RestorePointKind,
  describeAge,
  describeLoss,
} from "@store/restore-points/restore-points";
import { useAppSelector } from "@store/store-helper";

const KIND_WORDS: Record<RestorePointKind, string> = {
  session: "Taken when the app opened",
  manual: "Captured by you",
  "before-restore": "Taken before going back",
};

/**
 * "Restore points": copies of your vault, templates and jobs that you can go back to. The CV
 * saves by itself, so this is the way back. Going back says what will change first, and keeps
 * your current version as a restore point so it can be undone.
 */
export function RestorePointsDialog({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}): JSX.Element {
  const isPhone = useViewport() === "phone";
  const { points, error, currentState, capture, remove, goBackTo } =
    useRestorePoints(isOpen);
  const status = useAppSelector((s) => s.persistence.status);
  const [name, setName] = useState<string>("");
  const [chosen, setChosen] = useState<RestorePoint | null>(null);
  // One restore point, or "all" of them, waiting for a yes before they are deleted
  const [toDelete, setToDelete] = useState<RestorePoint | "all" | null>(null);
  const [message, setMessage] = useState<string>("");
  const [isBusy, setBusy] = useState<boolean>(false);

  useEffect(() => {
    if (isOpen) {
      setName("");
      setChosen(null);
      setToDelete(null);
      setMessage("");
    }
  }, [isOpen]);

  async function captureNow(): Promise<void> {
    setBusy(true);
    await capture(name.trim() || `Restore point ${timeOfDay()}`, "manual");
    setName("");
    setMessage("Captured.");
    setBusy(false);
  }

  async function goBack(point: RestorePoint): Promise<void> {
    setBusy(true);
    await goBackTo(point);
    setChosen(null);
    setMessage(
      `Went back to “${point.name}”. Your previous version is kept as “Before going back”.`
    );
    setBusy(false);
  }

  async function deleteConfirmed(): Promise<void> {
    if (!toDelete) {
      return;
    }
    setBusy(true);
    await remove(
      toDelete === "all" ? points.map((point) => point.id) : [toDelete.id]
    );
    setMessage(
      toDelete === "all"
        ? "All restore points deleted."
        : `Deleted “${toDelete.name}”.`
    );
    setToDelete(null);
    setBusy(false);
  }

  const canGoBack = status === "ready";

  if (toDelete) {
    return (
      <Dialog
        open={isOpen}
        onClose={isBusy ? undefined : () => setToDelete(null)}
        fullWidth
        maxWidth="xs"
        aria-labelledby="restore-delete-title"
      >
        <DialogTitle id="restore-delete-title">
          {toDelete === "all"
            ? "Delete all restore points?"
            : `Delete “${toDelete.name}”?`}
        </DialogTitle>
        <DialogContent>
          <Typography>
            {toDelete === "all"
              ? "These copies are removed from this browser for good. Your CV itself is not changed."
              : "This copy is removed from this browser for good. Your CV itself is not changed."}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button autoFocus disabled={isBusy} onClick={() => setToDelete(null)}>
            Keep
          </Button>
          <Button
            variant="contained"
            color="error"
            disabled={isBusy}
            onClick={() => void deleteConfirmed()}
          >
            Delete
          </Button>
        </DialogActions>
      </Dialog>
    );
  }

  if (chosen) {
    const lines = describeLoss(currentState(), chosen.state);
    return (
      <Dialog
        open={isOpen}
        onClose={isBusy ? undefined : () => setChosen(null)}
        fullWidth
        maxWidth="sm"
        fullScreen={isPhone}
        aria-labelledby="restore-confirm-title"
      >
        <DialogTitle id="restore-confirm-title">
          Go back to “{chosen.name}”?
        </DialogTitle>
        <DialogContent>
          <Typography variant="body2" sx={{ color: WORKSPACE_COLORS.muted }}>
            {KIND_WORDS[chosen.kind]} · {describeAge(chosen.at)}
          </Typography>
          {lines.length === 0 ? (
            <Typography sx={{ mt: 2 }}>
              Nothing would change: your CV is the same as this restore point.
            </Typography>
          ) : (
            <>
              <Typography sx={{ mt: 2, mb: 1 }}>
                Going back will change this:
              </Typography>
              <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
                {lines.map((line) => (
                  <li key={line.area}>
                    <b>{line.area}:</b> {line.text}
                  </li>
                ))}
              </Box>
            </>
          )}
          <Alert severity="info" sx={{ mt: 2 }}>
            Nothing is thrown away. Your current version is saved as a restore
            point first, so you can undo this. CVs you already sent are not
            changed.
          </Alert>
          {!canGoBack && (
            <Alert severity="warning" sx={{ mt: 2 }}>
              The CV cannot be saved right now, so it cannot go back yet.
            </Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button autoFocus disabled={isBusy} onClick={() => setChosen(null)}>
            Keep my current version
          </Button>
          <Button
            variant="contained"
            disabled={isBusy || !canGoBack}
            onClick={() => void goBack(chosen)}
          >
            {isBusy ? "Going back…" : "Go back to this version"}
          </Button>
        </DialogActions>
      </Dialog>
    );
  }

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      fullWidth
      maxWidth="sm"
      fullScreen={isPhone}
      aria-labelledby="restore-points-title"
    >
      <DialogTitle id="restore-points-title">Restore points</DialogTitle>
      <DialogContent>
        <Typography variant="body2" sx={{ mb: 1 }}>
          Your work is saved automatically. A restore point is a copy of your
          vault, templates and jobs that you can go back to.
        </Typography>
        <Box
          component="ul"
          sx={{
            m: 0,
            mb: 2,
            pl: 2.5,
            fontSize: 14,
            color: WORKSPACE_COLORS.muted,
          }}
        >
          <li>
            One is taken when the app opens, one before every time you go back,
            and one when you press Capture now.
          </li>
          <li>
            Up to {MAX_RESTORE_POINTS} are kept, newest first. When there are
            more, the oldest automatic ones go first and the ones you captured
            stay longest.
          </li>
          <li>
            They have no time limit. A restore point stays in this browser until
            newer ones push it out, you delete it, or you clear this site's
            data.
          </li>
        </Box>
        <Box sx={{ display: "flex", gap: 1, mb: 2 }}>
          <TextField
            size="small"
            fullWidth
            label="Name (optional)"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <Button
            variant="contained"
            disabled={isBusy}
            onClick={() => void captureNow()}
            sx={{ whiteSpace: "nowrap" }}
          >
            Capture now
          </Button>
        </Box>
        {message && (
          <Alert severity="success" sx={{ mb: 2 }}>
            {message}
          </Alert>
        )}
        {error && (
          <Alert severity="warning" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}
        {points.length === 0 && !error && (
          <Typography variant="body2" sx={{ color: WORKSPACE_COLORS.muted }}>
            No restore points yet.
          </Typography>
        )}
        <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0 }}>
          {points.map((point) => (
            <Box
              component="li"
              key={point.id}
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 1,
                minHeight: 56,
                borderTop: `1px solid ${WORKSPACE_COLORS.border}`,
              }}
            >
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography noWrap>{point.name}</Typography>
                <Typography
                  variant="body2"
                  sx={{ color: WORKSPACE_COLORS.muted }}
                  title={new Date(point.at).toLocaleString()}
                >
                  {KIND_WORDS[point.kind]} · {describeAge(point.at)}
                </Typography>
              </Box>
              <Button onClick={() => setChosen(point)}>Go back</Button>
              <IconButton
                size="small"
                aria-label={`Delete ${point.name}`}
                onClick={() => setToDelete(point)}
              >
                <DeleteOutlinedIcon fontSize="small" />
              </IconButton>
            </Box>
          ))}
        </Box>
      </DialogContent>
      <DialogActions>
        {points.length > 0 && (
          <Button color="error" onClick={() => setToDelete("all")}>
            Delete all
          </Button>
        )}
        <Box sx={{ flex: 1 }} />
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}

function timeOfDay(): string {
  return new Date().toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });
}
