import { useQuery } from "@tanstack/react-query";
import { api } from "@/api";

export function useJobs() {
  return useQuery({ queryKey: ["jobs"], queryFn: () => api.jobs() });
}
