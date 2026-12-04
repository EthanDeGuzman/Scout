import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, ApiError } from "@/api";
import type { Profile } from "@/types";

export function useProfile() {
  return useQuery({
    queryKey: ["profile"],
    // 404 only means "no profile saved yet", so it becomes null instead of an error.
    queryFn: async (): Promise<Profile | null> => {
      try {
        return await api.profile();
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) return null;
        throw err;
      }
    },
  });
}

export function useSaveProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: api.saveProfile,
    onSuccess: (profile) => {
      queryClient.setQueryData(["profile"], profile);
      toast.success("Profile saved");
    },
    onError: (err) =>
      toast.error(
        err instanceof ApiError ? err.message : "Couldn't save the profile",
      ),
  });
}
