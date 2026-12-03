import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, ApiError } from "@/api";
import type { EmailDetail } from "@/types";

export function useAddToTracker() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (email: EmailDetail) =>
      api.createJob({
        companyName: email.extracted?.company ?? "",
        jobTitle: email.extracted?.jobTitle ?? "",
        location: email.extracted?.location ?? undefined,
        salaryText: email.extracted?.salary ?? undefined,
        recruiterName: email.extracted?.recruiterName ?? undefined,
        sourceEmailId: email.id,
      }),
    onSuccess: () => {
      toast.success("Added to job tracker");
      void queryClient.invalidateQueries({ queryKey: ["jobs"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err) => {
      if (err instanceof ApiError && err.status === 409) {
        toast.info("This email is already in your tracker");
      } else {
        toast.error(
          err instanceof ApiError ? err.message : "Couldn't add the job",
        );
      }
    },
  });
}
