import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";
import { api, ApiError, errorMessage, JOBS_PAGE_SIZE } from "@/api/client";
import { queryKeys } from "@/api/queryKeys";
import type {
  CreateJobEventBody,
  EmailDetail,
  UpdateJobBody,
} from "@/api/types";

// Any change to a job shows on the board, the table and the dashboard.
function invalidateJobs(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: queryKeys.jobs.list() });
  void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard });
}

const isConflict = (err: unknown) =>
  err instanceof ApiError && err.code === "CONFLICT";

export function useJobs() {
  return useQuery({
    queryKey: queryKeys.jobs.list(),
    // The board and table show every job, so load every page (a person's tracker stays small).
    queryFn: async () => {
      const first = await api.jobs(1);
      const lastPage = Math.ceil(first.total / JOBS_PAGE_SIZE);
      const rest = await Promise.all(
        Array.from({ length: Math.max(0, lastPage - 1) }, (_, i) =>
          api.jobs(i + 2),
        ),
      );
      return {
        data: [first, ...rest].flatMap((page) => page.data),
        total: first.total,
      };
    },
  });
}

export function useJob(id: string) {
  return useQuery({
    queryKey: queryKeys.jobs.detail(id),
    queryFn: () => api.job(id),
  });
}

export function useCreateJob() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: api.createJob,
    onSuccess: () => {
      toast.success("Application created");
      invalidateJobs(queryClient);
    },
    // A conflict means the email is already linked (for example from another tab),
    // so refresh the list and let "View in tracker" show up.
    onError: (err) => {
      if (isConflict(err)) invalidateJobs(queryClient);
    },
    meta: { errorMessage: "Couldn't create the application" },
  });
}

export function useUpdateJob(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateJobBody) => api.updateJob(id, body),
    onSuccess: (job) => {
      queryClient.setQueryData(queryKeys.jobs.detail(id), job); // the page updates at once
      invalidateJobs(queryClient);
    },
    meta: { errorMessage: "Couldn't update the job" },
  });
}

export function useAddJobEvent(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateJobEventBody) => api.createJobEvent(id, body),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.jobs.detail(id), // refetch the history
      });
      // An interview changes the card's "next interview" chip.
      invalidateJobs(queryClient);
    },
    meta: { errorMessage: "Couldn't add that" },
  });
}

export function useDeleteJob(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.deleteJob(id),
    onSuccess: () => {
      invalidateJobs(queryClient);
      toast.success("Application deleted");
    },
    meta: { errorMessage: "Couldn't delete the job" },
  });
}

// One click from an email: the job is built from what the classifier extracted.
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
      invalidateJobs(queryClient);
    },
    onError: (err) => {
      if (isConflict(err)) {
        // Another tab or an earlier click added it, so the cached list is out of date.
        toast.info("This email is already in your tracker");
        invalidateJobs(queryClient);
      } else {
        toast.error(errorMessage(err, "Couldn't add the job"));
      }
    },
  });
}
