import { zodResolver } from "@hookform/resolvers/zod";
import { useId } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { QueryError } from "@/components/shared/QueryError";
import { FormField } from "@/components/shared/FormField";
import { Input } from "@/components/ui/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { useProfile, useSaveProfile } from "@/hooks/profile";
import { TONE_VALUES, TONES } from "@/domain/tones";
import type { Profile } from "@/api/types";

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
  preferredTone: z.enum(TONE_VALUES),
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

  const onSubmit = handleSubmit((values) =>
    save.mutate(
      {
        fullName: values.fullName,
        currentTitle: values.currentTitle,
        yearsExperience: Number(values.yearsExperience),
        summary: values.summary,
        skills: splitList(values.skills),
        preferredTitles: splitList(values.preferredTitles),
        preferredLocations: splitList(values.preferredLocations),
        preferredTone: values.preferredTone,
      },
      // The form now matches what the server stored.
      { onSuccess: (saved) => reset(toFormValues(saved)) },
    ),
  );

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <FormField
          label="Full name"
          htmlFor={`${id}-name`}
          error={errors.fullName?.message}
        >
          <Input
            id={`${id}-name`}
            aria-invalid={!!errors.fullName}
            {...register("fullName")}
          />
        </FormField>
        <FormField
          label="Current title"
          htmlFor={`${id}-title`}
          error={errors.currentTitle?.message}
        >
          <Input
            id={`${id}-title`}
            aria-invalid={!!errors.currentTitle}
            {...register("currentTitle")}
          />
        </FormField>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <FormField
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
        </FormField>
        <FormField label="Reply tone" htmlFor={`${id}-tone`}>
          <NativeSelect
            id={`${id}-tone`}
            className="w-full"
            {...register("preferredTone")}
          >
            {TONE_VALUES.map((tone) => (
              <NativeSelectOption key={tone} value={tone}>
                {TONES[tone].label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </FormField>
      </div>

      <FormField
        label="Professional summary"
        htmlFor={`${id}-summary`}
        error={errors.summary?.message}
      >
        <Textarea
          id={`${id}-summary`}
          rows={3}
          aria-invalid={!!errors.summary}
          {...register("summary")}
        />
      </FormField>

      <FormField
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
      </FormField>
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

      <FormField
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
      </FormField>
      <FormField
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
      </FormField>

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
        <QueryError
          error={profile.error}
          fallback="Couldn't load your profile"
          onRetry={() => profile.refetch()}
        />
      )}

      {profile.isSuccess && <ProfileForm profile={profile.data} />}
    </section>
  );
}
