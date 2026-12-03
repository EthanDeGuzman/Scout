import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, ApiError } from "@/api";

// A full page load clears every cached query, and /me then answers 401,
// which shows the sign-in screen.
function leaveApp() {
  window.location.assign("/");
}

export function useSignOut() {
  return useMutation({
    mutationFn: api.logout,
    onSuccess: leaveApp,
    onError: (err) =>
      toast.error(err instanceof ApiError ? err.message : "Couldn't sign out"),
  });
}

export function useDeleteAccount() {
  return useMutation({
    mutationFn: api.deleteAccount,
    onSuccess: leaveApp,
    onError: (err) =>
      toast.error(
        err instanceof ApiError ? err.message : "Couldn't delete your data",
      ),
  });
}
