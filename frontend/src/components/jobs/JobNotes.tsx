import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { useUpdateJob } from "@/hooks/useJob";
import type { JobDetail } from "@/types";

const schema = z.object({
  notes: z.string().max(5000, "Keep notes under 5000 characters"),
});
type FormValues = z.infer<typeof schema>;

export function JobNotes({ job }: { job: JobDetail }) {
  const update = useUpdateJob(job.id);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { notes: job.notes ?? "" },
  });

  const onSubmit = handleSubmit(async (values) => {
    try {
      const saved = await update.mutateAsync({ notes: values.notes });
      reset({ notes: saved.notes ?? "" });
      toast.success("Notes saved");
    } catch {
      // the hook already showed the error
    }
  });

  return (
    <form onSubmit={onSubmit} className="space-y-3" noValidate>
      <div className="space-y-1">
        <label htmlFor="job-notes" className="text-xs text-muted-foreground">
          Notes
        </label>
        <textarea
          id="job-notes"
          rows={5}
          className="w-full rounded-md border border-input bg-background p-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive"
          aria-invalid={Boolean(errors.notes)}
          {...register("notes")}
        />
        {errors.notes && (
          <p className="text-xs text-destructive" role="alert">
            {errors.notes.message}
          </p>
        )}
      </div>
      <Button type="submit" disabled={!isDirty || update.isPending}>
        {update.isPending ? "Saving…" : "Save notes"}
      </Button>
    </form>
  );
}
