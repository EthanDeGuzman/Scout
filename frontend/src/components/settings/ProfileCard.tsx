import { zodResolver } from "@hookform/resolvers/zod";
import { useId, type ReactNode } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { ApiError } from "@/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useProfile, useSaveProfile } from "@/hooks/useProfile";
import { TONES } from "@/lib/tones";
import type { Profile } from "@/types";

const splitList = (value: string) =>
  value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

// Lists are typed as "a, b, c" in one box and sent to the API as an array.
function listField(noun: string, max: number) {
  return z
    .string()
    .refine((v) => splitList(v).length <= max, `Add at most ${max} ${noun}`)
    .refine(
      (v) => splitList(v).every((item) => item.length <= 100),
      "Keep each item under 100 characters",
    );
}

const schema = z.object({
  fullName: z
    .string()
    .trim()
    .min(1, "Full name is required")
    .max(200, "Keep it under 200 characters"),
  currentTitle: z
    .string()
    .trim()
    .min(1, "Current title is required")
    .max(200, "Keep it under 200 characters"),
  yearsExperience: z
    .string()
    .trim()
    .regex(/^\d+$/, "Enter a whole number")
    .refine((v) => Number(v) <= 60, "Enter a number from 0 to 60"),
  summary: z
    .string()
    .trim()
    .min(1, "Summary is required")
    .max(2000, "Keep it under 2000 characters"),
  skills: listField("skills", 50),
  preferredTitles: listField("titles", 20),
  preferredLocations: listField("locations", 20),
  preferredTone: z.enum([
    "PROFESSIONAL",
    "FRIENDLY",
    "ENTHUSIASTIC",
    "CONCISE",
  ]),
});
type FormValues = z.infer<typeof schema>;

function toFormValues(profile: Profile | null): FormValues {
  return {
    fullName: profile?.fullName ?? "",
    currentTitle: profile?.currentTitle ?? "",
    yearsExperience: String(profile?.yearsExperience ?? ""),
    summary: profile?.summary ?? "",
    skills: profile?.skills.join(", ") ?? "",
    preferredTitles: profile?.preferredTitles.join(", ") ?? "",
    preferredLocations: profile?.preferredLocations.join(", ") ?? "",
    preferredTone: profile?.preferredTone ?? "PROFESSIONAL",
  };
}

const field =
  "w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive";

function Field({
  label,
  htmlFor,
  error,
  hint,
  children,
}: {
  label: string;
  htmlFor: string;
  error?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1">
      <label htmlFor={htmlFor} className="text-xs font-medium">
        {label}
      </label>
      {children}
      {hint && !error && (
        <p className="text-xs text-muted-foreground">{hint}</p>
      )}
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

function ProfileForm({ profile }: { profile: Profile | null }) {
  const save = useSaveProfile();
  const id = useId();
  const {
    register,
    handleSubmit,
    reset,
    control,
    formState: { errors, isDirty },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: toFormValues(profile),
  });
  const skills = splitList(useWatch({ control, name: "skills" }));

  const onSubmit = handleSubmit(async (values) => {
    try {
      const saved = await save.mutateAsync({
        fullName: values.fullName,
        currentTitle: values.currentTitle,
        yearsExperience: Number(values.yearsExperience),
        summary: values.summary,
        skills: splitList(values.skills),
        preferredTitles: splitList(values.preferredTitles),
        preferredLocations: splitList(values.preferredLocations),
        preferredTone: values.preferredTone,
      });
      reset(toFormValues(saved)); // the form now matches what the server stored
    } catch {
      // the hook already showed the error
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <Field
          label="Full name"
          htmlFor={`${id}-name`}
          error={errors.fullName?.message}
        >
          <Input
            id={`${id}-name`}
            aria-invalid={!!errors.fullName}
            {...register("fullName")}
          />
        </Field>
        <Field
          label="Current title"
          htmlFor={`${id}-title`}
          error={errors.currentTitle?.message}
        >
          <Input
            id={`${id}-title`}
            aria-invalid={!!errors.currentTitle}
            {...register("currentTitle")}
          />
        </Field>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Field
          label="Years of experience"
          htmlFor={`${id}-years`}
          error={errors.yearsExperience?.message}
        >
          <Input
            id={`${id}-years`}
            inputMode="numeric"
            aria-invalid={!!errors.yearsExperience}
            {...register("yearsExperience")}
          />
        </Field>
        <Field label="Reply tone" htmlFor={`${id}-tone`}>
          <select
            id={`${id}-tone`}
            className={field}
            {...register("preferredTone")}
          >
            {TONES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <Field
        label="Professional summary"
        htmlFor={`${id}-summary`}
        error={errors.summary?.message}
      >
        <textarea
          id={`${id}-summary`}
          rows={3}
          className={field}
          aria-invalid={!!errors.summary}
          {...register("summary")}
        />
      </Field>

      <Field
        label="Skills"
        htmlFor={`${id}-skills`}
        error={errors.skills?.message}
        hint="Separate with commas"
      >
        <Input
          id={`${id}-skills`}
          aria-invalid={!!errors.skills}
          {...register("skills")}
        />
      </Field>
      {skills.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Skills preview">
          {skills.map((skill, i) => (
            <li
              key={`${skill}-${i}`}
              className="rounded-full border bg-background px-2 py-0.5 text-xs font-medium"
            >
              {skill}
            </li>
          ))}
        </ul>
      )}

      <Field
        label="Preferred titles"
        htmlFor={`${id}-titles`}
        error={errors.preferredTitles?.message}
        hint="Separate with commas"
      >
        <Input
          id={`${id}-titles`}
          aria-invalid={!!errors.preferredTitles}
          {...register("preferredTitles")}
        />
      </Field>
      <Field
        label="Preferred locations"
        htmlFor={`${id}-locations`}
        error={errors.preferredLocations?.message}
        hint="Separate with commas"
      >
        <Input
          id={`${id}-locations`}
          aria-invalid={!!errors.preferredLocations}
          {...register("preferredLocations")}
        />
      </Field>

      <Button
        type="submit"
        disabled={save.isPending || (profile !== null && !isDirty)}
      >
        {save.isPending ? "Saving…" : "Save profile"}
      </Button>
    </form>
  );
}

export function ProfileCard() {
  const profile = useProfile();

  return (
    <section
      aria-labelledby="profile-heading"
      className="space-y-4 rounded-lg border bg-card p-5"
    >
      <div>
        <h2 id="profile-heading" className="font-semibold">
          Career profile
        </h2>
        <p className="text-sm text-muted-foreground">
          Used as context when Scout drafts replies.
          {profile.isSuccess &&
            profile.data === null &&
            " You haven't saved one yet."}
        </p>
      </div>

      {profile.isPending && <Skeleton className="h-64 w-full" />}

      {profile.isError && (
        <div className="space-y-3 text-sm" role="alert">
          <p className="text-muted-foreground">
            {profile.error instanceof ApiError
              ? profile.error.message
              : "Couldn't load your profile"}
          </p>
          <Button variant="outline" size="sm" onClick={() => profile.refetch()}>
            Try again
          </Button>
        </div>
      )}

      {profile.isSuccess && <ProfileForm profile={profile.data} />}
    </section>
  );
}
