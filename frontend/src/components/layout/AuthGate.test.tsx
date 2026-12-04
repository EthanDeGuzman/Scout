import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { api, ApiError } from "@/api/client";
import type { Me } from "@/api/types";
import { AuthGate } from "@/components/layout/AuthGate";
import { renderWithProviders } from "@/test/render";

const unauthenticated = () =>
  new ApiError(401, "UNAUTHENTICATED", "Sign in first", null);

describe("AuthGate", () => {
  it("renders nothing of the app while `me` is loading", () => {
    vi.spyOn(api, "me").mockReturnValue(new Promise<Me>(() => {}));
    renderWithProviders(
      <AuthGate>
        <p>app</p>
      </AuthGate>,
    );
    expect(screen.getByLabelText("Loading Scout")).toBeInTheDocument();
    expect(screen.queryByText("app")).not.toBeInTheDocument();
  });

  it("renders the app once `me` resolves", async () => {
    vi.spyOn(api, "me").mockResolvedValue({} as Me);
    renderWithProviders(
      <AuthGate>
        <p>app</p>
      </AuthGate>,
    );
    expect(await screen.findByText("app")).toBeInTheDocument();
  });

  it("shows the sign-in page when `me` later returns 401", async () => {
    const me = vi.spyOn(api, "me").mockResolvedValue({} as Me);
    const { client } = renderWithProviders(
      <AuthGate>
        <p>app</p>
      </AuthGate>,
    );
    await screen.findByText("app");

    // The session expired: the next check of `me` fails, though it had data before.
    me.mockRejectedValue(unauthenticated());
    await client.invalidateQueries({ queryKey: ["me"] });

    await waitFor(() =>
      expect(screen.getByText("Sign in to Scout")).toBeInTheDocument(),
    );
    expect(screen.queryByText("app")).not.toBeInTheDocument();
  });
});
