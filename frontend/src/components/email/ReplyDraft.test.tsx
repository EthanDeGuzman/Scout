import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { api } from "@/api/client";
import type { Draft, EmailDetail } from "@/api/types";
import { ReplyDraft } from "@/components/email/ReplyDraft";
import { EmailPage } from "@/pages/EmailPage";
import { renderWithProviders } from "@/test/render";

const email: EmailDetail = {
  id: "e1",
  subject: "Newsletter",
  senderName: "News",
  senderAddress: "news@example.com",
  receivedAt: "2026-12-01T10:00:00Z",
  isRead: false,
  processingStatus: "CLASSIFIED",
  category: "NEWSLETTER",
  requiresAction: false, // nothing to reply to, but a draft is still allowed
  needsReview: false,
  confidence: 0.9,
  toAddresses: null,
  bodyText: "Hello",
  reason: null,
  extracted: null,
  lastError: null,
};

const draft: Draft = {
  id: "d1",
  emailId: "e1",
  tone: "PROFESSIONAL",
  generatedBody: "Thanks for your email.",
  editedBody: null,
  status: "DRAFT",
  graphDraftId: null,
  modelName: "test-model",
  promptVersion: "v1",
  durationMs: 10,
  createdAt: "2026-12-01T10:00:00Z",
  updatedAt: null,
};

async function setup() {
  vi.spyOn(api, "drafts").mockResolvedValue([draft]);
  const user = userEvent.setup();
  renderWithProviders(<ReplyDraft email={email} />);
  const box = await screen.findByLabelText("Reply text");
  return { user, box };
}

describe("ReplyDraft", () => {
  it("writes a new reply at once when nothing was edited", async () => {
    const generate = vi.spyOn(api, "generateDraft").mockResolvedValue(draft);
    const { user } = await setup();

    await user.click(screen.getByRole("button", { name: "Friendly" }));

    await waitFor(() =>
      expect(generate).toHaveBeenCalledWith("e1", "FRIENDLY"),
    );
    expect(screen.queryByText(/Discard your edits/)).not.toBeVisible();
  });

  it("asks before replacing unsaved edits, and Cancel keeps them", async () => {
    const generate = vi.spyOn(api, "generateDraft").mockResolvedValue(draft);
    const { user, box } = await setup();

    await user.type(box, " Extra line.");
    await user.click(screen.getByRole("button", { name: "Friendly" }));

    expect(screen.getByText(/Discard your edits/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(generate).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Reply text")).toHaveValue(
      "Thanks for your email. Extra line.",
    );
  });

  it("writes the new reply after Discard", async () => {
    const generate = vi.spyOn(api, "generateDraft").mockResolvedValue(draft);
    const { user, box } = await setup();

    await user.type(box, " Extra line.");
    await user.click(screen.getByRole("button", { name: "Concise" }));
    await user.click(screen.getByRole("button", { name: "Discard" }));

    await waitFor(() => expect(generate).toHaveBeenCalledWith("e1", "CONCISE"));
  });

  it("saves the edits before it saves to Outlook", async () => {
    const calls: string[] = [];
    vi.spyOn(api, "updateDraft").mockImplementation(async (id, editedBody) => {
      calls.push(`update:${editedBody}`);
      return { ...draft, id, editedBody };
    });
    vi.spyOn(api, "saveDraftToOutlook").mockImplementation(async (id) => {
      calls.push(`outlook:${id}`);
      return { ...draft, status: "SAVED_TO_OUTLOOK" };
    });
    const { user, box } = await setup();

    await user.clear(box);
    await user.type(box, "My own reply");
    await user.click(screen.getByRole("button", { name: "Save to Outlook" }));

    await waitFor(() =>
      expect(calls).toEqual(["update:My own reply", "outlook:d1"]),
    );
  });
});

describe("EmailPage", () => {
  it("offers a reply draft on a classified email that needs no reply", async () => {
    vi.spyOn(api, "email").mockResolvedValue(email);
    vi.spyOn(api, "emailHtml").mockResolvedValue({ html: null });
    vi.spyOn(api, "drafts").mockResolvedValue([]);
    vi.spyOn(api, "jobs").mockResolvedValue({
      data: [],
      page: 1,
      pageSize: 100,
      total: 0,
    });

    renderWithProviders(
      <Routes>
        <Route path="/inbox/:id" element={<EmailPage />} />
      </Routes>,
      "/inbox/e1",
    );

    expect(
      await screen.findByRole("region", { name: "Reply draft" }),
    ).toBeInTheDocument();
  });

  it("offers no reply draft before the email is classified", async () => {
    vi.spyOn(api, "email").mockResolvedValue({
      ...email,
      processingStatus: "PENDING",
      category: null,
    });
    vi.spyOn(api, "emailHtml").mockResolvedValue({ html: null });
    vi.spyOn(api, "jobs").mockResolvedValue({
      data: [],
      page: 1,
      pageSize: 100,
      total: 0,
    });

    renderWithProviders(
      <Routes>
        <Route path="/inbox/:id" element={<EmailPage />} />
      </Routes>,
      "/inbox/e1",
    );

    await screen.findByRole("heading", { name: "Newsletter" });
    expect(
      screen.queryByRole("region", { name: "Reply draft" }),
    ).not.toBeInTheDocument();
  });
});
