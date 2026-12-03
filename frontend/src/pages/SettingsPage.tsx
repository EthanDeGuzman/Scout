import { AppearanceCard } from "@/components/AppearanceCard";
import { OutlookCard } from "@/components/OutlookCard";
import { ProfileCard } from "@/components/ProfileCard";

export function SettingsPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-4 px-10 py-8">
      <header>
        <h1 className="text-[26px] font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">
          Connection, appearance and your data
        </p>
      </header>
      <OutlookCard />
      <AppearanceCard />
      <ProfileCard />
    </div>
  );
}
