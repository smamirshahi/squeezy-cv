import { nanoid } from "@reduxjs/toolkit";
import { DEFAULT_GENERAL_CV_NAME, Job } from "@custom-types/job-types";
import { navigate } from "@hooks/navigation";
import { styleSelector } from "@store/cv-data/cv-data-slice";
import {
  createJob,
  isPlaceholderSelector,
  jobsSelector,
} from "@store/jobs/jobs-slice";
import { useAppDispatch, useAppSelector } from "@store/store-helper";
import { vaultSelector } from "@store/vault/vault-slice";

/** "General CV", or "General CV 2", "General CV 3" ... when that name is taken */
function generalCvName(jobs: readonly Pick<Job, "name">[]): string {
  const taken = new Set(jobs.map((job) => job.name.trim().toLowerCase()));
  if (!taken.has(DEFAULT_GENERAL_CV_NAME.toLowerCase())) {
    return DEFAULT_GENERAL_CV_NAME;
  }
  let number = 2;
  while (taken.has(`${DEFAULT_GENERAL_CV_NAME} ${number}`.toLowerCase())) {
    number += 1;
  }
  return `${DEFAULT_GENERAL_CV_NAME} ${number}`;
}

/**
 * Starts a CV without a job offer (#623): a job of kind "general" on the current template, made
 * active and opened in Apply. No company, role or advert is asked for.
 */
export function useStartGeneralCv(): () => void {
  const dispatch = useAppDispatch();
  const vault = useAppSelector(vaultSelector);
  const style = useAppSelector(styleSelector);
  const jobs = useAppSelector(jobsSelector);
  const isPlaceholder = useAppSelector(isPlaceholderSelector);
  return () => {
    const id = nanoid();
    dispatch(
      createJob({
        vault,
        style,
        id,
        // the stand-in job is about to go, so its name does not count
        name: generalCvName(isPlaceholder ? [] : jobs),
        kind: "general",
      })
    );
    navigate({ kind: "jobs", jobId: id, view: "details" });
  };
}
