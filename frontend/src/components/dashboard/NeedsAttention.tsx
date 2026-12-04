import { Link } from "react-router";
import { Skeleton } from "@/components/ui/skeleton";
import { useEmails } from "@/hooks/emails";
import { formatListTime } from "@/lib/format";

// The newest emails that need a reply.
export function NeedsAttention() {
  const emails = useEmails({ page: 1, requiresAction: true });

  if (emails.isPending) {
    return <Skeleton className="h-24 w-full" />;
  }
  if (emails.isError) {
    return (
      <p className="py-2 text-sm text-muted-foreground">
        Can't load emails that need a reply.
      </p>
    );
  }
  const rows = emails.data.data.slice(0, 5);
  if (rows.length === 0) {
    return (
      <p className="py-4 text-sm text-muted-foreground">
        You're all caught up. Nothing is waiting for a reply.
      </p>
    );
  }
  return (
    <ul className="divide-y">
      {rows.map((email) => (
        <li key={email.id}>
          <Link
            to={`/inbox/${email.id}`}
            className="flex items-center gap-3 py-3 hover:bg-muted/50"
          >
            <p className="min-w-0 flex-1 truncate">
              <span className="font-medium">
                {email.senderName ?? email.senderAddress}
              </span>
              <span className="text-muted-foreground"> · {email.subject}</span>
            </p>
            <span className="shrink-0 rounded-full border border-amber-400 px-2 py-0.5 text-xs text-amber-700 dark:text-amber-300">
              Reply needed
            </span>
            <span className="w-14 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
              {formatListTime(email.receivedAt)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
