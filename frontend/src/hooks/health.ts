import { useQuery } from "@tanstack/react-query";
import { api } from "@/api/client";
import { queryKeys } from "@/api/queryKeys";

export function useHealth() {
  return useQuery({
    queryKey: queryKeys.health,
    queryFn: api.health,
    // Ollama can be started or stopped at any time, so look again now and then.
    refetchInterval: 30_000,
    retry: false,
  });
}
