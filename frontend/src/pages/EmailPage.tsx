import { QueryError } from "@/components/shared/QueryError";
import { useParams } from "react-router";
import { Skeleton } from "@/components/ui/skeleton";
import { ClassificationCard } from "@/components/email/ClassificationCard";
import { EmailBody } from "@/components/email/EmailBody";
import { ApiError } from "@/api/client";
import { Avatar } from "@/components/shared/Avatar";
import { useEmail } from "@/hooks/emails";
import { ReplyDraft } from "@/components/email/ReplyDraft";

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
      <QueryError
        title={notFound ? "Email not found" : "Can't load this email"}
        error={error}
        onRetry={notFound ? undefined : () => refetch()}
        className="p-8"
      />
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
    <article key={email.id} className="mx-auto max-w-3xl space-y-6 p-5 xl:p-8">
      <header className="space-y-3">
        {/* The Inbox heading beside this pane is the page's h1. */}
        <h2 className="text-2xl font-semibold tracking-tight">
          {email.subject}
        </h2>
        <div className="flex items-center gap-3">
          <Avatar
            name={email.senderName}
            address={email.senderAddress}
            className="size-9"
          />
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

      <EmailBody emailId={email.id} text={email.bodyText} terms={terms} />

      {email.processingStatus === "CLASSIFIED" && <ReplyDraft email={email} />}
    </article>
  );
}
