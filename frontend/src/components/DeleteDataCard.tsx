import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "@/api";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { useDeleteAccount } from "@/hooks/useAccount";
import { useDashboardSummary } from "@/hooks/useDashboardSummary";

export function DeleteDataCard() {
  const me = useQuery({ queryKey: ["me"], queryFn: api.me });
  const summary = useDashboardSummary();
  const remove = useDeleteAccount();
  const [open, setOpen] = useState(false);

  const demo = me.data?.authMode === "demo";
  const applications =
    summary.data?.applicationsByStatus.reduce((sum, s) => sum + s.count, 0) ??
    0;
  const counts = summary.data
    ? `${summary.data.totalEmails} emails, ${applications} applications and your career profile`
    : "your emails, applications and career profile";

  return (
    <section
      aria-labelledby="delete-heading"
      className="space-y-3 rounded-lg border bg-card p-5"
    >
      <div>
        <h2 id="delete-heading" className="font-semibold">
          Delete all data
        </h2>
        <p className="text-sm text-muted-foreground">
          Removes your account, emails, classifications, drafts and applications
          from this machine. Messages in Outlook are not touched.
        </p>
      </div>
      <Button
        variant="destructive"
        disabled={demo || me.isPending}
        onClick={() => setOpen(true)}
      >
        Delete all my data…
      </Button>
      {demo && (
        <p className="text-sm text-muted-foreground">
          Not available in demo mode.
        </p>
      )}

      <ConfirmDialog
        open={open}
        title="Delete all data?"
        description={`This permanently removes ${counts}. This cannot be undone.`}
        confirmLabel="Delete everything"
        pending={remove.isPending}
        onConfirm={() => remove.mutate()}
        onCancel={() => setOpen(false)}
      />
    </section>
  );
}
