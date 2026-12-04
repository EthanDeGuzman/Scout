import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { api } from "@/api/client";
import type { JobListItem } from "@/api/types";
import { useJobs } from "@/hooks/jobs";

const job = (n: number): JobListItem => ({
  id: `j${n}`,
  sourceEmailId: null,
  companyName: `Co ${n}`,
  jobTitle: "Engineer",
  location: null,
  salaryText: null,
  recruiterName: null,
  recruiterEmail: null,
  status: "INTERESTED",
  notes: null,
  appliedAt: null,
  createdAt: "2026-12-01T10:00:00Z",
  updatedAt: null,
  nextInterviewAt: null,
});

function render() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(() => useJobs(), { wrapper });
}

describe("useJobs", () => {
  it("loads every page and merges the rows", async () => {
    const jobs = vi.spyOn(api, "jobs").mockImplementation(async (page) => ({
      data:
        page === 1
          ? Array.from({ length: 100 }, (_, i) => job(i))
          : Array.from({ length: 50 }, (_, i) => job(100 + i)),
      page,
      pageSize: 100,
      total: 150,
    }));

    const { result } = render();

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(jobs.mock.calls.map(([page]) => page)).toEqual([1, 2]);
    expect(result.current.data?.total).toBe(150);
    expect(result.current.data?.data).toHaveLength(150);
    expect(result.current.data?.data[149].id).toBe("j149");
  });

  it("makes one request when everything fits on one page", async () => {
    const jobs = vi.spyOn(api, "jobs").mockResolvedValue({
      data: [job(1)],
      page: 1,
      pageSize: 100,
      total: 1,
    });

    const { result } = render();

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(jobs).toHaveBeenCalledTimes(1);
  });
});
