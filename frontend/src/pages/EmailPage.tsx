import { TriangleAlert } from "lucide-react";
import { useParams } from "react-router";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ClassificationCard } from "@/components/ClassificationCard";
import { HighlightedText } from "@/components/HighlightedText";
import { ApiError } from "@/api";
import { initials } from "@/format";
import { useEmail } from "@/hooks/useEmail";
import { ReplyDraft } from "@/components/ReplyDraft";

export function EmailPage() {
  const { id = "" } = useParams();
  const { data: email, isPending, isError, error, refetch } = useEmail(id);

  if (isPending) {
    return (
      <div
        className="space-y-4 p-8"
        aria-busy="true"
        aria-label="Loading email"
      >
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-10 w-1/2" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (isError) {
    const notFound = error instanceof ApiError && error.status === 404;
    return (
      <div className="space-y-3 p-8 text-sm" role="alert">
        <p className="flex items-center gap-2 font-medium">
          <TriangleAlert className="size-4" />{" "}
          {notFound ? "Email not found" : "Can't load this email"}
        </p>
        <p className="text-muted-foreground">
          {error instanceof ApiError ? error.message : "Something went wrong"}
        </p>
        {!notFound && (
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            Try again
          </Button>
        )}
      </div>
    );
  }

  const terms = email.extracted
    ? [
        email.extracted.company,
        email.extracted.jobTitle,
        email.extracted.location,
        email.extracted.salary,
        email.extracted.recruiterName,
      ]
    : [];

  return (
    <article key={email.id} className="mx-auto max-w-3xl space-y-6 p-8">
      <header className="space-y-3">
        <h1 className="text-2xl font-semibold tracking-tight">
          {email.subject}
        </h1>
        <div className="flex items-center gap-3">
          <span
            className="grid size-9 place-items-center rounded-full bg-muted text-xs text-muted-foreground"
            aria-hidden
          >
            {initials(email.senderName, email.senderAddress)}
          </span>
          <div className="text-sm">
            <p>
              <span className="font-semibold">
                {email.senderName ?? email.senderAddress}
              </span>
              {email.senderName && (
                <span className="text-muted-foreground">
                  {" "}
                  &lt;{email.senderAddress}&gt;
                </span>
              )}
            </p>
            <p className="text-xs text-muted-foreground">
              {new Date(email.receivedAt).toLocaleString("en-GB", {
                dateStyle: "medium",
                timeStyle: "short",
              })}
            </p>
          </div>
        </div>
      </header>

      <ClassificationCard email={email} />

      <div className="whitespace-pre-wrap text-sm leading-relaxed">
        <HighlightedText text={email.bodyText} terms={terms} />
      </div>

      {email.processingStatus === "CLASSIFIED" && email.requiresAction && (
        <ReplyDraft email={email} />
      )}
    </article>
  );
}
