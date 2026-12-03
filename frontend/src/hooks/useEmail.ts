import { useQuery } from "@tanstack/react-query";
import { api } from "@/api";

export function useEmail(id: string) {
  return useQuery({
    queryKey: ["email", id],
    queryFn: () => api.email(id),
  });
}
