import { zodResolver } from "@hookform/resolvers/zod";
import { CalendarClock, MessageSquare, RefreshCw } from "lucide-react";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { FormField } from "@/components/shared/FormField";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { formatDate, formatInterview } from "@/lib/format";
import { useAddJobEvent } from "@/hooks/jobs";
import type { JobDetail, JobEventType } from "@/api/types";

const ICONS: Record<JobEventType, typeof CalendarClock> = {
  INTERVIEW: CalendarClock,
  STATUS_CHANGE: RefreshCw,
  NOTE: MessageSquare,
};

const schema = z
  .object({
    eventType: z.enum(["INTERVIEW", "NOTE"]),
    description: z
      .string()
      .trim()
      .min(1, "Describe the interview or note")
      .max(2000, "Keep it under 2000 characters"),
    eventDate: z.string(),
  })
  .refine((v) => v.eventType !== "INTERVIEW" || v.eventDate !== "", {
    message: "Pick a date and time for the interview",
    path: ["eventDate"],
  });
type FormValues = z.infer<typeof schema>;

function AddEventForm({
  jobId,
  onDone,
}: {
  jobId: string;
  onDone: () => void;
}) {
  const add = useAddJobEvent(jobId);
  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { eventType: "INTERVIEW", description: "", eventDate: "" },
  });
  const isInterview = useWatch({ control, name: "eventType" }) === "INTERVIEW";

  const onSubmit = handleSubmit((values) =>
    add.mutate(
      {
        eventType: values.eventType,
        description: values.description,
        eventDate: isInterview
          ? new Date(values.eventDate).toISOString() // the server needs a timezone
          : undefined,
      },
      { onSuccess: onDone },
    ),
  );

  return (
    <form
      onSubmit={onSubmit}
      className="space-y-3 rounded-lg border bg-muted/40 p-3"
      noValidate
    >
      <FormField label="Type" htmlFor="event-type">
        <NativeSelect
          id="event-type"
          className="w-full"
          {...register("eventType")}
        >
          <NativeSelectOption value="INTERVIEW">Interview</NativeSelectOption>
          <NativeSelectOption value="NOTE">Note</NativeSelectOption>
        </NativeSelect>
      </FormField>
      <FormField
        label={
          isInterview ? "Interview type, e.g. Technical, video call" : "Note"
        }
        htmlFor="event-text"
        error={errors.description?.message}
      >
        <Input
          id="event-text"
          aria-invalid={Boolean(errors.description)}
          {...register("description")}
        />
      </FormField>
      {isInterview && (
        <FormField
          label="Date and time"
          htmlFor="event-date"
          error={errors.eventDate?.message}
        >
          <Input
            id="event-date"
            type="datetime-local"
            aria-invalid={Boolean(errors.eventDate)}
            {...register("eventDate")}
          />
        </FormField>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={add.isPending}>
          {add.isPending ? "Adding…" : "Add"}
        </Button>
      </div>
    </form>
  );
}

export function JobHistory({ job }: { job: JobDetail }) {
  const [adding, setAdding] = useState(false);
  const [now] = useState(() => new Date());
  const events = [...job.events].sort((a, b) =>
    b.eventDate.localeCompare(a.eventDate),
  );

  return (
    <section
      aria-label="History"
      className="space-y-4 rounded-lg border bg-card p-4 text-sm shadow-xs"
    >
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">History</h2>
        {!adding && (
          <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
            Add interview or note
          </Button>
        )}
      </div>

      {adding && (
        <AddEventForm jobId={job.id} onDone={() => setAdding(false)} />
      )}

      {events.length === 0 ? (
        <p className="text-muted-foreground">Nothing has happened yet.</p>
      ) : (
        <ul className="divide-y">
          {events.map((event) => {
            const Icon = ICONS[event.eventType];
            const upcoming =
              event.eventType === "INTERVIEW" &&
              new Date(event.eventDate) > now;
            return (
              <li key={event.id} className="flex items-start gap-3 py-2.5">
                <Icon
                  className="mt-0.5 size-4 shrink-0 text-primary"
                  aria-hidden
                />
                <div className="min-w-0 flex-1">
                  <p>{event.description}</p>
                  {event.eventType === "INTERVIEW" && (
                    <p className="text-xs text-muted-foreground">
                      {formatInterview(event.eventDate)}
                    </p>
                  )}
                </div>
                {upcoming ? (
                  <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">
                    Upcoming
                  </span>
                ) : (
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {formatDate(event.eventDate)}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
