import { zodResolver } from "@hookform/resolvers/zod";
import { CalendarClock, MessageSquare, RefreshCw } from "lucide-react";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { formatDate, formatInterview } from "@/format";
import { useAddJobEvent } from "@/hooks/useJob";
import type { JobDetail, JobEventType } from "@/types";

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

const field =
  "w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive";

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

  const onSubmit = handleSubmit(async (values) => {
    try {
      await add.mutateAsync({
        eventType: values.eventType,
        description: values.description,
        eventDate: isInterview
          ? new Date(values.eventDate).toISOString() // the server needs a timezone
          : undefined,
      });
      onDone();
    } catch {
      // the hook already showed the error
    }
  });

  return (
    <form
      onSubmit={onSubmit}
      className="space-y-3 rounded-lg border bg-muted/40 p-3"
      noValidate
    >
      <div className="space-y-1">
        <label htmlFor="event-type" className="text-xs text-muted-foreground">
          Type
        </label>
        <select id="event-type" className={field} {...register("eventType")}>
          <option value="INTERVIEW">Interview</option>
          <option value="NOTE">Note</option>
        </select>
      </div>
      <div className="space-y-1">
        <label htmlFor="event-text" className="text-xs text-muted-foreground">
          {isInterview ? "Interview type, e.g. Technical, video call" : "Note"}
        </label>
        <input
          id="event-text"
          className={field}
          aria-invalid={Boolean(errors.description)}
          {...register("description")}
        />
        {errors.description && (
          <p className="text-xs text-destructive" role="alert">
            {errors.description.message}
          </p>
        )}
      </div>
      {isInterview && (
        <div className="space-y-1">
          <label htmlFor="event-date" className="text-xs text-muted-foreground">
            Date and time
          </label>
          <input
            id="event-date"
            type="datetime-local"
            className={field}
            aria-invalid={Boolean(errors.eventDate)}
            {...register("eventDate")}
          />
          {errors.eventDate && (
            <p className="text-xs text-destructive" role="alert">
              {errors.eventDate.message}
            </p>
          )}
        </div>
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
