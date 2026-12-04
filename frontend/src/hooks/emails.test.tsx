import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "@/api/client";
import type { EmailListItem, ProcessingStatus } from "@/api/types";
import { useEmails } from "@/hooks/emails";

const email = (processingStatus: ProcessingStatus): EmailListItem => ({
  id: "e1",
  subject: "Hi",
  senderName: null,
  senderAddress: "a@example.com",
  receivedAt: "2026-12-01T10:00:00Z",
  isRead: false,
  processingStatus,
  category: null,
  requiresAction: null,
  needsReview: null,
  confidence: null,
});

const page = (status: ProcessingStatus) => ({
  data: [email(status)],
  page: 1,
  pageSize: 25,
  total: 1,
});

function render() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(() => useEmails({ page: 1 }), { wrapper });
}

afterEach(() => vi.useRealTimers());

describe("useEmails polling", () => {
  it.each(["PENDING", "PROCESSING"] as const)(
    "asks again every 5 seconds while an email is %s, then stops",
    async (status) => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const emails = vi
        .spyOn(api, "emails")
        .mockResolvedValueOnce(page(status))
        .mockResolvedValue(page("CLASSIFIED"));

      const { result } = render();
      await waitFor(() => expect(result.current.isSuccess).toBe(true));
      expect(emails).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(5000);
      await waitFor(() => expect(emails).toHaveBeenCalledTimes(2));
      await vi.advanceTimersByTimeAsync(100); // let the second answer arrive

      await vi.advanceTimersByTimeAsync(20_000);
      expect(emails).toHaveBeenCalledTimes(2);
    },
  );

  it("does not poll when nothing is pending", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const emails = vi
      .spyOn(api, "emails")
      .mockResolvedValue(page("CLASSIFIED"));

    const { result } = render();
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    await vi.advanceTimersByTimeAsync(20_000);

    expect(emails).toHaveBeenCalledTimes(1);
  });
});
