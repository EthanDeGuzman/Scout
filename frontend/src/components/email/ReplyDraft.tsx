import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useDrafts,
  useGenerateDraft,
  useSaveToOutlook,
  useUpdateDraft,
} from "@/hooks/useDrafts";
import { TONES } from "@/lib/tones";
import type { Draft, EmailDetail } from "@/types";

const schema = z.object({
  editedBody: z
    .string()
    .trim()
    .min(1, "Write something before saving")
    .max(3000, "Keep the reply under 3000 characters"),
});
type FormValues = z.infer<typeof schema>;

function DraftEditor({ draft, emailId }: { draft: Draft; emailId: string }) {
  const update = useUpdateDraft(emailId);
  const saveToOutlook = useSaveToOutlook(emailId);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { editedBody: draft.editedBody ?? draft.generatedBody },
  });

  // Saves the text if it changed. The hooks already show an error toast, so a failure just stops here.
  async function saveEdits(values: FormValues): Promise<boolean> {
    if (!isDirty) return true;
    try {
      const saved = await update.mutateAsync({
        id: draft.id,
        editedBody: values.editedBody,
      });
      reset({ editedBody: saved.editedBody ?? saved.generatedBody });
      return true;
    } catch {
      return false;
    }
  }

  const onSaveEdits = handleSubmit(async (values) => {
    await saveEdits(values);
  });

  const onSaveToOutlook = handleSubmit(async (values) => {
    if (!(await saveEdits(values))) return;
    try {
      await saveToOutlook.mutateAsync(draft.id);
    } catch {
      // the hook already showed the error
    }
  });

  const busy = update.isPending || saveToOutlook.isPending;

  return (
    <form className="space-y-3" onSubmit={onSaveEdits} noValidate>
      <label className="sr-only" htmlFor={`draft-${draft.id}`}>
        Reply text
      </label>
      <textarea
        id={`draft-${draft.id}`}
        rows={9}
        className="w-full rounded-md border border-input bg-background p-3 text-sm leading-relaxed outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive"
        aria-invalid={Boolean(errors.editedBody)}
        aria-describedby={
          errors.editedBody ? `draft-${draft.id}-error` : undefined
        }
        {...register("editedBody")}
      />
      {errors.editedBody && (
        <p
          id={`draft-${draft.id}-error`}
          className="text-xs text-destructive"
          role="alert"
        >
          {errors.editedBody.message}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">
          {draft.status === "SAVED_TO_OUTLOOK"
            ? "Saved as a draft in Outlook."
            : "Not saved to Outlook yet."}{" "}
          Scout never sends email. Written by {draft.modelName}.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="outline" disabled={!isDirty || busy}>
            Save edits
          </Button>
          <Button type="button" onClick={onSaveToOutlook} disabled={busy}>
            {saveToOutlook.isPending ? "Saving…" : "Save to Outlook"}
          </Button>
        </div>
      </div>
    </form>
  );
}

export function ReplyDraft({ email }: { email: EmailDetail }) {
  const drafts = useDrafts(email.id);
  const generate = useGenerateDraft(email.id);
  const latest = drafts.data?.[0];

  return (
    <section
      aria-label="Reply draft"
      className="space-y-3 rounded-lg border bg-card p-4 text-sm shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Reply draft</h2>
        <div
          className="flex flex-wrap gap-2"
          role="group"
          aria-label="Write a reply in this tone"
        >
          {TONES.map((tone) => (
            <Button
              key={tone.id}
              size="sm"
              variant={latest?.tone === tone.id ? "secondary" : "outline"}
              aria-pressed={latest?.tone === tone.id}
              disabled={generate.isPending}
              onClick={() => generate.mutate(tone.id)}
            >
              {tone.label}
            </Button>
          ))}
        </div>
      </div>

      {generate.isPending && (
        <p role="status" className="text-muted-foreground">
          Writing a reply with the local model. This can take up to a minute.
        </p>
      )}

      {drafts.isPending && <Skeleton className="h-40 w-full" />}
      {drafts.isError && (
        <p className="text-muted-foreground" role="alert">
          Couldn't load drafts.{" "}
          <button
            type="button"
            className="underline"
            onClick={() => drafts.refetch()}
          >
            Try again
          </button>
        </p>
      )}
      {latest && (
        <DraftEditor key={latest.id} draft={latest} emailId={email.id} />
      )}
      {drafts.isSuccess && !latest && !generate.isPending && (
        <p className="text-muted-foreground">
          Pick a tone to write a reply. Nothing is sent.
        </p>
      )}
    </section>
  );
}
