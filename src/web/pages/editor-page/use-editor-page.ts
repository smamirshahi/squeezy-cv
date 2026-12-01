import {
  appSelector,
  setIsEditorDirty,
  setShouldApplyChanges,
  setShouldDiscardChanges,
} from "@store/app/app-slice";
import { useAppDispatch, useAppSelector } from "@store/store-helper";
import { useEffect } from "react";

interface Props {
  onApplyChanges: () => void;
  onDiscardChanges: () => void;
  /** Whether there are edits to apply; the footer's Apply and Discard are enabled only then */
  isDirty: boolean;
}

export function useEditorPage({
  onApplyChanges,
  onDiscardChanges,
  isDirty,
}: Props): void {
  const dispatch = useAppDispatch();
  const { shouldApplyChanges, shouldDiscardChanges } =
    useAppSelector(appSelector);

  useEffect(() => {
    if (shouldApplyChanges) {
      onApplyChanges();
      dispatch(setShouldApplyChanges(false));
    }
  }, [dispatch, onApplyChanges, shouldApplyChanges]);

  useEffect(() => {
    if (shouldDiscardChanges) {
      onDiscardChanges();
      dispatch(setShouldDiscardChanges(false));
    }
  }, [dispatch, onDiscardChanges, shouldDiscardChanges]);

  useEffect(() => {
    dispatch(setIsEditorDirty(isDirty));
  }, [dispatch, isDirty]);

  // Leaving the page: the next page starts clean
  useEffect(() => () => void dispatch(setIsEditorDirty(false)), [dispatch]);
}
