import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { api } from "@/api/client";
import type { EmailDetail, JobListItem } from "@/api/types";
import { AddToTrackerButton } from "@/components/email/AddToTrackerButton";
import { renderWithProviders } from "@/test/render";

const email: EmailDetail = {
  id: "e1",
  subject: "Backend Engineer at Acme",
  senderName: "Recruiter",
  senderAddress: "r@acme.example",
  receivedAt: "2026-12-01T10:00:00Z",
  isRead: true,
  processingStatus: "CLASSIFIED",
  category: "JOB_OPPORTUNITY",
  requiresAction: true,
  needsReview: false,
  confidence: 0.9,
  toAddresses: null,
  bodyText: "Hi",
  reason: null,
  extracted: {
    company: "Acme",
    jobTitle: "Backend Engineer",
    location: null,
    salary: null,
    recruiterName: null,
  },
  lastError: null,
};

const job = (overrides: Partial<JobListItem>): JobListItem => ({
  id: "j1",
  sourceEmailId: null,
  companyName: "Acme",
  jobTitle: "Backend Engineer",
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
  ...overrides,
});

const page = (data: JobListItem[]) => ({
  data,
  page: 1,
  pageSize: 100,
  total: data.length,
});

describe("AddToTrackerButton", () => {
  it("links to the tracker when a job already comes from this email", async () => {
    vi.spyOn(api, "jobs").mockResolvedValue(
      page([job({ id: "other" }), job({ id: "j7", sourceEmailId: "e1" })]),
    );
    renderWithProviders(<AddToTrackerButton email={email} />);

    const link = await screen.findByRole("link", { name: "View in tracker" });
    expect(link).toHaveAttribute("href", "/jobs/j7");
  });

  it("offers to add the job when none comes from this email", async () => {
    vi.spyOn(api, "jobs").mockResolvedValue(
      page([job({ sourceEmailId: "another-email" })]),
    );
    renderWithProviders(<AddToTrackerButton email={email} />);

    const add = await screen.findByRole("button", {
      name: "Add to job tracker",
    });
    await waitFor(() => expect(add).toBeEnabled());
    expect(
      screen.queryByRole("link", { name: "View in tracker" }),
    ).not.toBeInTheDocument();
  });
});
