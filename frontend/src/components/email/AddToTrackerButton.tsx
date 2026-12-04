import { useState } from "react";
import { Link } from "react-router";
import { NewApplicationDialog } from "@/components/jobs/NewApplicationDialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { useAddToTracker, useJobs } from "@/hooks/jobs";
import type { EmailDetail } from "@/api/types";

export function AddToTrackerButton({ email }: { email: EmailDetail }) {
  const add = useAddToTracker();
  const jobs = useJobs();
  const [formOpen, setFormOpen] = useState(false);

  const company = email.extracted?.company ?? "";
  const jobTitle = email.extracted?.jobTitle ?? "";
  // The tracker is the source of truth, so the link survives a reload.
  // `add.data` covers the moment before the list refetches after a one-click add.
  const linked = jobs.data?.data.find((j) => j.sourceEmailId === email.id);
  const jobId = linked?.id ?? add.data?.id;

  if (jobId) {
    return (
      <Link
        to={`/jobs/${jobId}`}
        className={buttonVariants({ variant: "outline" })}
      >
        View in tracker
      </Link>
    );
  }

  // Both found: one click. Otherwise ask the user to fill in the gaps.
  if (company && jobTitle) {
    return (
      <Button
        onClick={() => add.mutate(email)}
        disabled={add.isPending || jobs.isPending}
      >
        {add.isPending ? "Adding…" : "Add to job tracker"}
      </Button>
    );
  }

  return (
    <>
      <Button onClick={() => setFormOpen(true)} disabled={jobs.isPending}>
        Add to job tracker…
      </Button>
      <NewApplicationDialog
        open={formOpen}
        onClose={() => setFormOpen(false)}
        initialValues={{
          companyName: company,
          jobTitle,
          location: email.extracted?.location ?? "",
        }}
        sourceEmailId={email.id}
      />
    </>
  );
}
