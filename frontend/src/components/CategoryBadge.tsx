import { CATEGORIES } from "@/lib/categories";
import type { EmailCategory } from "@/types";

export function CategoryBadge({ category }: { category: EmailCategory }) {
  const { label, dot } = CATEGORIES[category];
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border bg-card px-2 py-0.5 text-xs font-medium">
      <span className={`size-1.5 rounded-full ${dot}`} aria-hidden />
      {label}
    </span>
  );
}
