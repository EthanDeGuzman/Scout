import { useMutation, useQuery } from "@tanstack/react-query";
import { api } from "@/api/client";
import { queryKeys } from "@/api/queryKeys";

export function useMe() {
  return useQuery({ queryKey: queryKeys.me, queryFn: api.me });
}

// A full page load clears every cached query, and /me then answers 401,
// which shows the sign-in screen.
function leaveApp() {
  window.location.assign("/");
}

export function useSignOut() {
  return useMutation({
    mutationFn: api.logout,
    onSuccess: leaveApp,
    meta: { errorMessage: "Couldn't sign out" },
  });
}

export function useDeleteAccount() {
  return useMutation({
    mutationFn: api.deleteAccount,
    onSuccess: leaveApp,
    meta: { errorMessage: "Couldn't delete your data" },
  });
}
