import { CategoryBadge } from "@/components/email/CategoryBadge";
import type { EmailDetail } from "@/api/types";
import { AddToTrackerButton } from "@/components/email/AddToTrackerButton";
import { CategorySelect } from "@/components/email/CategorySelect";
import { DetailItem } from "@/components/shared/DetailItem";

export function ClassificationCard({ email }: { email: EmailDetail }) {
  const {
    processingStatus,
    category,
    confidence,
    requiresAction,
    needsReview,
    reason,
    extracted,
  } = email;

  if (processingStatus === "FAILED") {
    return (
      <section
        className="rounded-lg border border-destructive/40 bg-card p-4 text-sm"
        role="alert"
      >
        <h2 className="font-semibold">Classification failed</h2>
        <p className="mt-1 text-muted-foreground">
          {email.lastError ?? "The model could not classify this email."}
        </p>
      </section>
    );
  }

  if (processingStatus !== "CLASSIFIED" || !category) {
    return (
      <section className="rounded-lg border bg-card p-4 text-sm">
        <h2 className="font-semibold">Not classified yet</h2>
        <p className="mt-1 text-muted-foreground">
          This email is waiting to be classified.
        </p>
      </section>
    );
  }

  const percent = confidence === null ? null : Math.round(confidence * 100);

  return (
    <section
      aria-label="Classification"
      className="rounded-lg border bg-card p-4 text-sm shadow-xs"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-semibold">Classification</h2>
        <CategoryBadge category={category} />
        {requiresAction && (
          <span className="rounded-full border px-2 py-0.5 text-xs">
            Needs reply
          </span>
        )}
        {needsReview && (
          <span className="rounded-full border border-amber-400 px-2 py-0.5 text-xs text-amber-700 dark:text-amber-300">
            Needs review
          </span>
        )}
        {percent !== null && (
          <span className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
            <span
              role="progressbar"
              aria-label="Confidence"
              aria-valuenow={percent}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-1.5 w-16 overflow-hidden rounded-full bg-muted"
            >
              <span
                className="block h-full bg-primary"
                style={{ width: `${percent}%` }}
              />
            </span>
            {percent}% confidence
          </span>
        )}
      </div>

      {reason && <p className="mt-3 text-muted-foreground">{reason}</p>}

      {extracted && (
        <dl className="mt-4 grid grid-cols-2 gap-x-6 xl:grid-cols-3 gap-y-3">
          <DetailItem label="Company">{extracted.company}</DetailItem>
          <DetailItem label="Role">{extracted.jobTitle}</DetailItem>
          <DetailItem label="Location">{extracted.location}</DetailItem>
          <DetailItem label="Salary">{extracted.salary}</DetailItem>
          <DetailItem label="Recruiter">{extracted.recruiterName}</DetailItem>
        </dl>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <AddToTrackerButton email={email} />
        <CategorySelect email={email} />
      </div>
    </section>
  );
}
