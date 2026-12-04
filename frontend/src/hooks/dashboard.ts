import { useQuery } from "@tanstack/react-query";
import { api } from "@/api";

export function useDashboardSummary() {
  return useQuery({
    queryKey: ["dashboard"],
    queryFn: () => api.dashboardSummary(),
  });
}
