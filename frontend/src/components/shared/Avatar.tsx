import { initials } from "@/lib/format";
import { cn } from "@/lib/utils";

// A round badge with someone's initials. Pass a size class, e.g. "size-8".
export function Avatar({
  name,
  address = "",
  className,
}: {
  name: string | null;
  address?: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "grid shrink-0 place-items-center rounded-full bg-muted text-xs text-muted-foreground",
        className,
      )}
      aria-hidden
    >
      {initials(name, address)}
    </span>
  );
}
