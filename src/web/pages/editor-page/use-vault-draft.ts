import { Dispatch, useEffect, useMemo, useReducer, useRef } from "react";
import { UnknownAction } from "@reduxjs/toolkit";
import { setVault, vaultReducer, VaultState } from "@store/vault/vault-slice";
import { useDebouncedFlush } from "@hooks/use-debounced-flush";

interface ReturnProps {
  /** The vault as edited so far (it reaches the store a moment after typing pauses) */
  draft: VaultState;

  /** Applies a vault action to the draft only */
  draftDispatch: Dispatch<UnknownAction>;

  /**
   * Call this right before you also put a change into the store that the draft already
   * contains (e.g. a visibility toggle), so the draft is not reset and keeps the
   * user's other edits that have not reached the store yet.
   */
  skipNextReset: () => void;
}

/**
 * A local copy of (part of) the vault that an editor changes with the same reducers as
 * the store. It is written to the store through `apply` a moment after typing pauses, and when
 * the editor closes (autosave, there is no Apply button). A change of `source` resets it.
 */
export function useVaultDraft(
  source: VaultState,
  apply: (draft: VaultState) => void
): ReturnProps {
  const [draft, draftDispatch] = useReducer(vaultReducer, source);
  const shouldSkipReset = useRef(false);

  useEffect(() => {
    if (shouldSkipReset.current) {
      shouldSkipReset.current = false;
      return;
    }
    draftDispatch(setVault(source));
  }, [source]);

  // By content, so an edit typed back to the stored text is not an edit
  const isDirty = useMemo(
    () => draft !== source && JSON.stringify(draft) !== JSON.stringify(source),
    [draft, source]
  );
  useDebouncedFlush(isDirty, () => {
    // the store is about to equal the draft, so the draft must not be reset (and lose keystrokes)
    shouldSkipReset.current = true;
    apply(draft);
  });

  return {
    draft,
    draftDispatch,
    skipNextReset: () => {
      shouldSkipReset.current = true;
    },
  };
}
