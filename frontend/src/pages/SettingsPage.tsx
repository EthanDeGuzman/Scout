import { AppearanceCard } from "@/components/AppearanceCard";
import { DeleteDataCard } from "@/components/DeleteDataCard";
import { OutlookCard } from "@/components/OutlookCard";
import { ProfileCard } from "@/components/ProfileCard";
import { SignOutButton } from "@/components/SignOutButton";

export function SettingsPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-4 px-10 py-8">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight">Settings</h1>
          <p className="text-sm text-muted-foreground">
            Connection, career profile, appearance and your data
          </p>
        </div>
        <SignOutButton />
      </header>
      <OutlookCard />
      <AppearanceCard />
      <ProfileCard />
      <DeleteDataCard />
    </div>
  );
}
