import { useState } from "react";
import { Link } from "react-router";
import { NewApplicationDialog } from "@/components/NewApplicationDialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { useAddToTracker } from "@/hooks/useAddToTracker";
import type { EmailDetail } from "@/types";

export function AddToTrackerButton({ email }: { email: EmailDetail }) {
  const add = useAddToTracker();
  const [formOpen, setFormOpen] = useState(false);
  const [createdId, setCreatedId] = useState<string | null>(null);

  const company = email.extracted?.company ?? "";
  const jobTitle = email.extracted?.jobTitle ?? "";
  const jobId = add.data?.id ?? createdId;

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
      <Button onClick={() => add.mutate(email)} disabled={add.isPending}>
        {add.isPending ? "Adding…" : "Add to job tracker"}
      </Button>
    );
  }

  return (
    <>
      <Button onClick={() => setFormOpen(true)}>Add to job tracker…</Button>
      <NewApplicationDialog
        open={formOpen}
        onClose={() => setFormOpen(false)}
        initialValues={{
          companyName: company,
          jobTitle,
          location: email.extracted?.location ?? "",
        }}
        sourceEmailId={email.id}
        onCreated={(job) => setCreatedId(job.id)}
      />
    </>
  );
}
