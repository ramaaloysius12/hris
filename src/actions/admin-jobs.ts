"use server";

import { createJobAction, updateJobAction, toggleJobStatusAction as toggleJob, deleteJobAction } from "@/actions/jobs";
import { jobOpeningSchema, type JobOpeningInput } from "@/lib/validations/recruitment";
import type { ActionResult } from "@/types/database";

// Keep earlier imports working while sharing one validated implementation.
export async function saveJobOpeningAction(input: JobOpeningInput): Promise<ActionResult> {
  const parsed = jobOpeningSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: "Periksa kembali data lowongan.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }
  return parsed.data.id
    ? updateJobAction(parsed.data.id, parsed.data)
    : createJobAction(parsed.data);
}

export async function toggleJobStatusAction(jobId: string, isActive: boolean): Promise<ActionResult> {
  return toggleJob(jobId, isActive);
}

export async function deleteJobOpeningAction(jobId: string): Promise<ActionResult> {
  return deleteJobAction(jobId);
}
