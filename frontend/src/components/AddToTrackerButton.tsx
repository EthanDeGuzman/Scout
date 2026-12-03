import { Link } from "react-router";
import { Button, buttonVariants } from "@/components/ui/button";
import { useAddToTracker } from "@/hooks/useAddToTracker";
import type { EmailDetail } from "@/types";

export function AddToTrackerButton({ email }: { email: EmailDetail }) {
  const add = useAddToTracker();

  // A job needs a company and a role. Without both there is nothing sensible to add.
  if (!email.extracted?.company || !email.extracted.jobTitle) return null;

  if (add.data) {
    return (
      <Link
        to={`/jobs/${add.data.id}`}
        className={buttonVariants({ variant: "outline" })}
      >
        View in tracker
      </Link>
    );
  }

  return (
    <Button onClick={() => add.mutate(email)} disabled={add.isPending}>
      {add.isPending ? "Adding…" : "Add to job tracker"}
    </Button>
  );
}
