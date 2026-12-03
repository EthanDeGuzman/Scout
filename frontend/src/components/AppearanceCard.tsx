import { Monitor, Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { setTheme, useThemePreference, type Theme } from "@/lib/theme";

const OPTIONS: { value: Theme; label: string; icon: typeof Sun }[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
];

export function AppearanceCard() {
  const theme = useThemePreference();

  return (
    <section
      aria-labelledby="appearance-heading"
      className="space-y-3 rounded-lg border bg-card p-5"
    >
      <div>
        <h2 id="appearance-heading" className="font-semibold">
          Appearance
        </h2>
        <p className="text-sm text-muted-foreground">
          {theme === "system"
            ? "System follows your operating system."
            : `Always ${theme}.`}
        </p>
      </div>
      <div className="flex gap-2" role="group" aria-label="Theme">
        {OPTIONS.map(({ value, label, icon: Icon }) => (
          <Button
            key={value}
            variant={theme === value ? "secondary" : "outline"}
            aria-pressed={theme === value}
            onClick={() => setTheme(value)}
          >
            <Icon /> {label}
          </Button>
        ))}
      </div>
    </section>
  );
}
