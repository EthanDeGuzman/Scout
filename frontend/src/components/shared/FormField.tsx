import type { ReactNode } from "react";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";

// A label above a control, with an optional hint and an error message below it.
export function FormField({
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
    <Field className="gap-1" data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={htmlFor} className="text-xs">
        {label}
      </FieldLabel>
      {children}
      {hint && !error && (
        <FieldDescription className="text-xs">{hint}</FieldDescription>
      )}
      <FieldError className="text-xs">{error}</FieldError>
    </Field>
  );
}
