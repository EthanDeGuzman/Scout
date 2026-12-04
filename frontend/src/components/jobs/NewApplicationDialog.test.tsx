import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { api } from "@/api";
import { NewApplicationDialog } from "@/components/NewApplicationDialog";
import { renderWithProviders } from "@/test/render";
import type { Job } from "@/types";

function setup(
  props: Partial<Parameters<typeof NewApplicationDialog>[0]> = {},
) {
  const onClose = vi.fn();
  renderWithProviders(
    <NewApplicationDialog open onClose={onClose} {...props} />,
  );
  return { onClose, user: userEvent.setup() };
}

describe("NewApplicationDialog", () => {
  it("asks for a company and a title before saving", async () => {
    const createJob = vi.spyOn(api, "createJob");
    const { user } = setup();

    await user.click(
      screen.getByRole("button", { name: "Create application" }),
    );

    expect(await screen.findByText("Company is required")).toBeInTheDocument();
    expect(screen.getByText("Job title is required")).toBeInTheDocument();
    expect(createJob).not.toHaveBeenCalled();
  });

  it("sends the trimmed values and links the source email", async () => {
    const createJob = vi
      .spyOn(api, "createJob")
      .mockResolvedValue({ id: "job-1" } as Job);
    const onCreated = vi.fn();
    const { user, onClose } = setup({ sourceEmailId: "email-1", onCreated });

    await user.type(screen.getByLabelText("Company"), "  Acme  ");
    await user.type(screen.getByLabelText("Job title"), "Backend Engineer");
    await user.click(
      screen.getByRole("button", { name: "Create application" }),
    );

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    // TanStack Query passes an extra context argument, so check the first one.
    expect(createJob.mock.calls[0][0]).toEqual({
      companyName: "Acme",
      jobTitle: "Backend Engineer",
      status: "INTERESTED",
      location: undefined,
      notes: undefined,
      sourceEmailId: "email-1",
    });
    expect(onCreated).toHaveBeenCalledWith({ id: "job-1" });
  });

  it("starts with the values the email gave", () => {
    setup({ initialValues: { companyName: "Northwind", jobTitle: "SRE" } });

    expect(screen.getByLabelText("Company")).toHaveValue("Northwind");
    expect(screen.getByLabelText("Job title")).toHaveValue("SRE");
  });

  it("stays open when the server rejects the request", async () => {
    vi.spyOn(api, "createJob").mockRejectedValue(new Error("boom"));
    const { user, onClose } = setup();

    await user.type(screen.getByLabelText("Company"), "Acme");
    await user.type(screen.getByLabelText("Job title"), "Dev");
    await user.click(
      screen.getByRole("button", { name: "Create application" }),
    );

    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Create application" }),
      ).toBeEnabled(),
    );
    expect(onClose).not.toHaveBeenCalled();
  });
});
