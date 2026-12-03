import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, ApiError } from "@/api";
import type { CreateJobEventBody, UpdateJobBody } from "@/types";

const message = (err: unknown, fallback: string) =>
  err instanceof ApiError ? err.message : fallback;

export function useJob(id: string) {
  return useQuery({ queryKey: ["job", id], queryFn: () => api.job(id) });
}

export function useUpdateJob(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateJobBody) => api.updateJob(id, body),
    onSuccess: (job) => {
      queryClient.setQueryData(["job", id], job); // the page updates at once
      void queryClient.invalidateQueries({ queryKey: ["jobs"] }); // board and table
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err) => toast.error(message(err, "Couldn't update the job")),
  });
}

export function useAddJobEvent(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateJobEventBody) => api.createJobEvent(id, body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["job", id] }); // refetch the history
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err) => toast.error(message(err, "Couldn't add that")),
  });
}

export function useDeleteJob(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.deleteJob(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["jobs"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      toast.success("Application deleted");
    },
    onError: (err) => toast.error(message(err, "Couldn't delete the job")),
  });
}
