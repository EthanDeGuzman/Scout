import { useQuery } from "@tanstack/react-query";
import { api } from "@/api";

export function useHealth() {
  return useQuery({
    queryKey: ["health"],
    queryFn: api.health,
    // Ollama can be started or stopped at any time, so look again now and then.
    refetchInterval: 30_000,
    retry: false,
  });
}
