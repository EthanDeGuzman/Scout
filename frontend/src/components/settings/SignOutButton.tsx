import { LogOut } from "lucide-react";
import { useMe } from "@/hooks/account";
import { Button } from "@/components/ui/button";
import { useSignOut } from "@/hooks/account";

export function SignOutButton() {
  const me = useMe();
  const signOut = useSignOut();

  // Demo mode signs you in automatically, so there is nothing to sign out of.
  if (me.data?.authMode !== "microsoft") return null;

  return (
    <Button
      variant="outline"
      disabled={signOut.isPending}
      onClick={() => signOut.mutate()}
    >
      <LogOut /> {signOut.isPending ? "Signing out…" : "Sign out"}
    </Button>
  );
}
