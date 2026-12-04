import { zodResolver } from "@hookform/resolvers/zod";
import { X } from "lucide-react";
import { useId } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { useModalDialog } from "@/hooks/useModalDialog";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/shared/FormField";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { JobStatusOptions } from "@/components/jobs/JobStatusOptions";
import { Textarea } from "@/components/ui/textarea";
import { useCreateJob } from "@/hooks/jobs";
import { JOB_STATUS_VALUES } from "@/domain/jobStatus";

const schema = z.object({
  companyName: z
    .string()
    .trim()
    .min(1, "Company is required")
    .max(200, "Keep it under 200 characters"),
  jobTitle: z
    .string()
    .trim()
    .min(1, "Job title is required")
    .max(200, "Keep it under 200 characters"),
  location: z.string().trim().max(200, "Keep it under 200 characters"),
  status: z.enum(JOB_STATUS_VALUES),
  notes: z.string().trim().max(5000, "Keep it under 5000 characters"),
});
type FormValues = z.infer<typeof schema>;

export type NewApplicationDefaults = Partial<
  Pick<FormValues, "companyName" | "jobTitle" | "location">
>;

function NewApplicationForm({
  onClose,
  initialValues,
  sourceEmailId,
}: {
  onClose: () => void;
  initialValues?: NewApplicationDefaults;
  sourceEmailId?: string;
}) {
  const create = useCreateJob();
  const id = useId();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      companyName: initialValues?.companyName ?? "",
      jobTitle: initialValues?.jobTitle ?? "",
      location: initialValues?.location ?? "",
      status: "INTERESTED",
      notes: "",
    },
  });

  function onSubmit(values: FormValues) {
    create.mutate(
      {
        companyName: values.companyName,
        jobTitle: values.jobTitle,
        status: values.status,
        location: values.location || undefined,
        notes: values.notes || undefined,
        sourceEmailId,
      },
      { onSuccess: onClose },
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate>
      <div className="space-y-3 px-5 pb-5">
        <FormField
          label="Company"
          htmlFor={`${id}-company`}
          error={errors.companyName?.message}
        >
          <Input
            id={`${id}-company`}
            placeholder="e.g. Northwind Labs"
            autoFocus
            aria-invalid={!!errors.companyName}
            {...register("companyName")}
          />
        </FormField>
        <FormField
          label="Job title"
          htmlFor={`${id}-title`}
          error={errors.jobTitle?.message}
        >
          <Input
            id={`${id}-title`}
            placeholder="e.g. Backend Engineer"
            aria-invalid={!!errors.jobTitle}
            {...register("jobTitle")}
          />
        </FormField>
        <div className="grid grid-cols-[1fr_auto] gap-3">
          <FormField
            label="Location"
            htmlFor={`${id}-location`}
            error={errors.location?.message}
          >
            <Input
              id={`${id}-location`}
              placeholder="e.g. Dublin"
              aria-invalid={!!errors.location}
              {...register("location")}
            />
          </FormField>
          <FormField label="Status" htmlFor={`${id}-status`}>
            <NativeSelect id={`${id}-status`} {...register("status")}>
              <JobStatusOptions />
            </NativeSelect>
          </FormField>
        </div>
        <FormField
          label="Notes"
          htmlFor={`${id}-notes`}
          error={errors.notes?.message}
        >
          <Textarea
            id={`${id}-notes`}
            rows={3}
            aria-invalid={!!errors.notes}
            {...register("notes")}
          />
        </FormField>
      </div>
      <div className="flex justify-end gap-2 border-t p-3">
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={create.isPending}>
          {create.isPending ? "Creating…" : "Create application"}
        </Button>
      </div>
    </form>
  );
}

export function NewApplicationDialog({
  open,
  onClose,
  initialValues,
  sourceEmailId,
}: {
  open: boolean;
  onClose: () => void;
  initialValues?: NewApplicationDefaults;
  sourceEmailId?: string;
}) {
  const ref = useModalDialog(open);
  const titleId = useId();

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      // A click on the dimmed backdrop lands on the <dialog> element itself.
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      aria-labelledby={titleId}
      className="m-auto w-full max-w-md rounded-xl border bg-card p-0 text-card-foreground shadow-lg backdrop:bg-black/40"
    >
      <div className="flex items-start justify-between gap-4 p-5 pb-3">
        <div className="space-y-1">
          <h2 id={titleId} className="font-semibold">
            New application
          </h2>
          <p className="text-sm text-muted-foreground">
            Track a job you found or applied for. You can link it to an email
            later.
          </p>
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Close"
          onClick={onClose}
        >
          <X />
        </Button>
      </div>
      {/* Only mounted while open, so every open starts from the initial values. */}
      {open && (
        <NewApplicationForm
          onClose={onClose}
          initialValues={initialValues}
          sourceEmailId={sourceEmailId}
        />
      )}
    </dialog>
  );
}
