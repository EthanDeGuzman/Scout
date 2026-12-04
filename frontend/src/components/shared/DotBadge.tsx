import { StatusDot } from "@/components/shared/StatusDot";
import { cn } from "@/lib/utils";

// A pill with a coloured dot and a label, used for categories and job statuses.
export function DotBadge({
  label,
  dot,
  className,
}: {
  label: string;
  dot: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium",
        className,
      )}
    >
      <StatusDot color={dot} size="sm" />
      {label}
    </span>
  );
}
