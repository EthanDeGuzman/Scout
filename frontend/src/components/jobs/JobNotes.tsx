import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { FormField } from "@/components/shared/FormField";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useUpdateJob } from "@/hooks/jobs";
import type { JobDetail } from "@/api/types";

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

  const onSubmit = handleSubmit((values) =>
    update.mutate(
      { notes: values.notes },
      {
        onSuccess: (saved) => {
          reset({ notes: saved.notes ?? "" });
          toast.success("Notes saved");
        },
      },
    ),
  );

  return (
    <form onSubmit={onSubmit} className="space-y-3" noValidate>
      <FormField
        label="Notes"
        htmlFor="job-notes"
        error={errors.notes?.message}
      >
        <Textarea
          id="job-notes"
          rows={5}
          aria-invalid={Boolean(errors.notes)}
          {...register("notes")}
        />
      </FormField>
      <Button type="submit" disabled={!isDirty || update.isPending}>
        {update.isPending ? "Saving…" : "Save notes"}
      </Button>
    </form>
  );
}
