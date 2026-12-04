import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, ApiError } from "@/api/client";
import { queryKeys } from "@/api/queryKeys";
import type { Profile } from "@/api/types";

export function useProfile() {
  return useQuery({
    queryKey: queryKeys.profile,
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
      queryClient.setQueryData(queryKeys.profile, profile);
      toast.success("Profile saved");
    },
    meta: { errorMessage: "Couldn't save the profile" },
  });
}
