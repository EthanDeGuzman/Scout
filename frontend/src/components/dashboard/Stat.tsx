import { cn } from "@/lib/utils";

// A number tile. With `warn`, it turns amber when the number is above zero.
export function Stat({
  label,
  value,
  hint,
  warn = false,
}: {
  label: string;
  value: number;
  hint: string;
  warn?: boolean;
}) {
  // Only colour a tile when there is something to do.
  const alert = warn && value > 0;
  return (
    <div
      className={cn(
        "rounded-lg border bg-card p-4",
        alert &&
          "border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/30",
      )}
    >
      <p className="text-sm text-muted-foreground">{label}</p>
      <p
        className={cn(
          "mt-1 text-3xl font-semibold tabular-nums",
          alert && "text-amber-700 dark:text-amber-400",
        )}
      >
        {value}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}
