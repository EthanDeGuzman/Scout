import { useSetCategory } from "@/hooks/useSetCategory";
import { CATEGORIES } from "@/lib/categories";
import type { EmailCategory, EmailDetail } from "@/types";

export function CategorySelect({ email }: { email: EmailDetail }) {
  const setCategory = useSetCategory();

  return (
    <label className="flex items-center gap-2">
      <span className="text-muted-foreground">Category</span>
      <select
        className="h-8 rounded-md border border-input bg-card px-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
        value={email.category ?? ""}
        disabled={setCategory.isPending}
        onChange={(e) =>
          setCategory.mutate({
            id: email.id,
            category: e.target.value as EmailCategory,
          })
        }
      >
        {Object.entries(CATEGORIES).map(([value, { label }]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}
