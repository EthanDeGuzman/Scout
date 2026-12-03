import { useQuery } from "@tanstack/react-query";
import { api } from "@/api";

// The original HTML is fetched from Outlook when you open an email.
// If it fails or there is none, the page shows the stored text instead.
export function useEmailHtml(id: string) {
  return useQuery({
    queryKey: ["email-html", id],
    queryFn: () => api.emailHtml(id),
    retry: false,
    staleTime: 5 * 60 * 1000,
  });
}
