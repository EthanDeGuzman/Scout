import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { api, ApiError } from "@/api/client";
import { ProfileCard } from "@/components/settings/ProfileCard";
import { renderWithProviders } from "@/test/render";
import type { Profile } from "@/api/types";

const saved: Profile = {
  id: "p1",
  fullName: "Sam Lee",
  currentTitle: "Engineer",
  yearsExperience: 5,
  summary: "Builds APIs.",
  skills: ["Node", "SQL"],
  preferredTitles: [],
  preferredLocations: [],
  preferredTone: "PROFESSIONAL",
  updatedAt: "2026-12-01T00:00:00Z",
};

const notFound = () => new ApiError(404, "NOT_FOUND", "No profile", null);

describe("ProfileCard", () => {
  it("opens a blank form when no profile exists yet", async () => {
    vi.spyOn(api, "profile").mockRejectedValue(notFound());
    renderWithProviders(<ProfileCard />);

    expect(await screen.findByLabelText("Full name")).toHaveValue("");
    expect(screen.getByText(/haven't saved one yet/)).toBeInTheDocument();
  });

  it("shows an error with a retry when the profile can't load", async () => {
    vi.spyOn(api, "profile").mockRejectedValue(
      new ApiError(500, "INTERNAL_ERROR", "Server is down", null),
    );
    renderWithProviders(<ProfileCard />);

    expect(await screen.findByText("Server is down")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
  });

  it("fills the form from the saved profile and splits lists on save", async () => {
    vi.spyOn(api, "profile").mockResolvedValue(saved);
    const save = vi.spyOn(api, "saveProfile").mockResolvedValue(saved);
    const user = userEvent.setup();
    renderWithProviders(<ProfileCard />);

    expect(await screen.findByLabelText("Full name")).toHaveValue("Sam Lee");
    expect(screen.getByLabelText("Skills")).toHaveValue("Node, SQL");

    await user.clear(screen.getByLabelText("Skills"));
    await user.type(screen.getByLabelText("Skills"), "Go, , Rust ,");
    await user.click(screen.getByRole("button", { name: "Save profile" }));

    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0][0]).toMatchObject({
      yearsExperience: 5,
      skills: ["Go", "Rust"],
    });
  });

  it("rejects a years value that isn't a whole number", async () => {
    vi.spyOn(api, "profile").mockRejectedValue(notFound());
    const save = vi.spyOn(api, "saveProfile");
    const user = userEvent.setup();
    renderWithProviders(<ProfileCard />);

    await user.type(await screen.findByLabelText("Full name"), "Sam");
    await user.type(screen.getByLabelText("Current title"), "Dev");
    await user.type(screen.getByLabelText("Years of experience"), "2.5");
    await user.type(screen.getByLabelText("Professional summary"), "Hi");
    await user.click(screen.getByRole("button", { name: "Save profile" }));

    expect(await screen.findByText("Enter a whole number")).toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
  });
});
