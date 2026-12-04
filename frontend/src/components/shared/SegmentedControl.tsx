import { Button } from "@/components/ui/button";

// A row of buttons where exactly one is chosen, like Board / Table.
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { id: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div
      className="inline-flex gap-1 rounded-lg bg-muted p-1"
      role="group"
      aria-label={label}
    >
      {options.map((option) => (
        <Button
          key={option.id}
          size="sm"
          variant={value === option.id ? "outline" : "ghost"}
          aria-pressed={value === option.id}
          onClick={() => onChange(option.id)}
        >
          {option.label}
        </Button>
      ))}
    </div>
  );
}
