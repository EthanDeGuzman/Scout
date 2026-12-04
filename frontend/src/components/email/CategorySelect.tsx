import { useSetCategory } from "@/hooks/emails";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { CATEGORIES, CATEGORY_VALUES } from "@/domain/categories";
import type { EmailCategory, EmailDetail } from "@/api/types";

export function CategorySelect({ email }: { email: EmailDetail }) {
  const setCategory = useSetCategory();

  return (
    <label className="flex items-center gap-2">
      <span className="text-muted-foreground">Category</span>
      <NativeSelect
        value={email.category ?? ""}
        disabled={setCategory.isPending}
        onChange={(e) =>
          setCategory.mutate({
            id: email.id,
            category: e.target.value as EmailCategory,
          })
        }
      >
        {CATEGORY_VALUES.map((category) => (
          <NativeSelectOption key={category} value={category}>
            {CATEGORIES[category].label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </label>
  );
}
