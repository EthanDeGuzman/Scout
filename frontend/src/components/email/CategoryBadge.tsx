import { DotBadge } from "@/components/shared/DotBadge";
import { CATEGORIES } from "@/domain/categories";
import type { EmailCategory } from "@/api/types";

export function CategoryBadge({ category }: { category: EmailCategory }) {
  return <DotBadge {...CATEGORIES[category]} className="border bg-card" />;
}
