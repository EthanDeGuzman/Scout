import { cn } from "@/lib/utils";

// The small coloured circle next to a status. `color` is a Tailwind bg-* class.
export function StatusDot({
  color,
  size = "md",
}: {
  color: string;
  size?: "sm" | "md";
}) {
  return (
    <span
      className={cn(
        "shrink-0 rounded-full",
        size === "sm" ? "size-1.5" : "size-2",
        color,
      )}
      aria-hidden
    />
  );
}
