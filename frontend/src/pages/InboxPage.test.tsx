import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, Route, Routes, useLocation, useNavigate } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { api } from "@/api/client";
import { InboxPage } from "@/pages/InboxPage";
import { renderWithProviders } from "@/test/render";

function Where() {
  const { search } = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <button onClick={() => navigate(-1)}>Back</button>
      <p data-testid="search">{search}</p>
      <Link to="/inbox">Inbox link</Link>
    </>
  );
}

function setup(route: string, total = 0) {
  const emails = vi.spyOn(api, "emails").mockResolvedValue({
    data: [],
    page: 1,
    pageSize: 25,
    total,
  });
  renderWithProviders(
    <>
      <Routes>
        <Route path="/inbox" element={<InboxPage />} />
      </Routes>
      <Where />
    </>,
    route,
  );
  return { emails, user: userEvent.setup() };
}

const search = () => screen.getByTestId("search").textContent;

describe("InboxPage", () => {
  it("reads the search, filter and page from the URL", async () => {
    const { emails } = setup("/inbox?q=acme&filter=action&page=3");

    await waitFor(() => expect(emails).toHaveBeenCalled());
    expect(emails.mock.calls[0][0]).toEqual({
      page: 3,
      q: "acme",
      requiresAction: true,
      needsReview: undefined,
    });
    expect(screen.getByLabelText("Search emails")).toHaveValue("acme");
    expect(screen.getByRole("button", { name: "Needs reply" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("writes the filter to the URL and goes back to page 1", async () => {
    const { user } = setup("/inbox?page=2");

    await user.click(screen.getByRole("button", { name: "Needs review" }));
    expect(search()).toBe("?filter=review");

    await user.click(screen.getByRole("button", { name: "All" }));
    expect(search()).toBe("");
  });

  it("writes the search to the URL after a pause, starting on page 1", async () => {
    const { user } = setup("/inbox?page=2");

    await user.type(screen.getByLabelText("Search emails"), "acme");

    await waitFor(() => expect(search()).toBe("?q=acme"));
  });

  it("clears the search, filter and page together", async () => {
    const { user } = setup("/inbox?q=zzz&filter=review&page=2");

    await user.click(
      await screen.findByRole("button", { name: "Clear filters" }),
    );

    expect(search()).toBe("");
    expect(screen.getByLabelText("Search emails")).toHaveValue("");
  });

  it("shows an outside change of the URL's search in the box", async () => {
    const { user } = setup("/inbox?q=acme");
    expect(screen.getByLabelText("Search emails")).toHaveValue("acme");

    await user.click(screen.getByRole("link", { name: "Inbox link" }));

    expect(search()).toBe("");
    expect(screen.getByLabelText("Search emails")).toHaveValue("");
    // Give the debounce time to settle: the old search must not come back.
    await new Promise((r) => setTimeout(r, 450));
    expect(search()).toBe("");
  });

  it("restores the search from the URL after Back", async () => {
    const { user } = setup("/inbox?q=acme");

    await user.click(screen.getByRole("button", { name: "Needs reply" }));
    await user.click(
      await screen.findByRole("button", { name: "Clear filters" }),
    );
    expect(search()).toBe("");

    await user.click(screen.getByRole("button", { name: "Back" }));

    expect(search()).toBe("?q=acme&filter=action");
    expect(screen.getByLabelText("Search emails")).toHaveValue("acme");
    await new Promise((r) => setTimeout(r, 450));
    expect(search()).toBe("?q=acme&filter=action");
  });

  it("offers page 1 when the page is past the end", async () => {
    // The server has 3 emails, but none on page 9.
    const { user } = setup("/inbox?page=9", 3);
    await user.click(
      await screen.findByRole("button", { name: "Go to page 1" }),
    );
    await waitFor(() => expect(search()).toBe(""));
  });
});
