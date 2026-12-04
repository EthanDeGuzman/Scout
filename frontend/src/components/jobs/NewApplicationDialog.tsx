import { zodResolver } from "@hookform/resolvers/zod";
import { X } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCreateJob } from "@/hooks/useCreateJob";
import { JOB_STATUSES } from "@/lib/jobStatus";
import type { Job, JobStatus } from "@/types";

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
  status: z.enum([
    "DISCOVERED",
    "INTERESTED",
    "CONTACTED",
    "APPLIED",
    "INTERVIEW",
    "OFFER",
    "REJECTED",
    "WITHDRAWN",
  ]),
  notes: z.string().trim().max(5000, "Keep it under 5000 characters"),
});
type FormValues = z.infer<typeof schema>;

export type NewApplicationDefaults = Partial<
  Pick<FormValues, "companyName" | "jobTitle" | "location">
>;

const field =
  "w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive";

function Field({
  label,
  htmlFor,
  error,
  children,
}: {
  label: string;
  htmlFor: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1">
      <label htmlFor={htmlFor} className="text-xs font-medium">
        {label}
      </label>
      {children}
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

function NewApplicationForm({
  onClose,
  initialValues,
  sourceEmailId,
  onCreated,
}: {
  onClose: () => void;
  initialValues?: NewApplicationDefaults;
  sourceEmailId?: string;
  onCreated?: (job: Job) => void;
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
      {
        onSuccess: (job) => {
          onCreated?.(job);
          onClose();
        },
      },
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate>
      <div className="space-y-3 px-5 pb-5">
        <Field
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
        </Field>
        <Field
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
        </Field>
        <div className="grid grid-cols-[1fr_auto] gap-3">
          <Field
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
          </Field>
          <Field label="Status" htmlFor={`${id}-status`}>
            <select
              id={`${id}-status`}
              className={field}
              {...register("status")}
            >
              {(Object.keys(JOB_STATUSES) as JobStatus[]).map((s) => (
                <option key={s} value={s}>
                  {JOB_STATUSES[s].label}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field
          label="Notes"
          htmlFor={`${id}-notes`}
          error={errors.notes?.message}
        >
          <textarea
            id={`${id}-notes`}
            rows={3}
            className={field}
            aria-invalid={!!errors.notes}
            {...register("notes")}
          />
        </Field>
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
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  initialValues?: NewApplicationDefaults;
  sourceEmailId?: string;
  onCreated?: (job: Job) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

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
          onCreated={onCreated}
        />
      )}
    </dialog>
  );
}
