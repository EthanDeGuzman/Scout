import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import { Route, Routes, useLocation } from "react-router";
import { describe, expect, it } from "vitest";
import { useInboxShortcuts } from "@/hooks/useInboxShortcuts";
import { renderWithProviders } from "@/test/render";

const IDS = ["a", "b", "c"];
const searchRef = createRef<HTMLInputElement>();

function Harness() {
  useInboxShortcuts(IDS, searchRef);
  const { pathname } = useLocation();
  return (
    <>
      <input ref={searchRef} aria-label="Search" />
      <p data-testid="path">{pathname}</p>
    </>
  );
}

function setup(route: string) {
  renderWithProviders(
    <Routes>
      <Route path="/inbox" element={<Harness />} />
      <Route path="/inbox/:id" element={<Harness />} />
    </Routes>,
    route,
  );
  return userEvent.setup();
}

const path = () => screen.getByTestId("path").textContent;

describe("useInboxShortcuts", () => {
  it("j opens the first email, then the next", async () => {
    const user = setup("/inbox");

    await user.keyboard("j");
    expect(path()).toBe("/inbox/a");
    await user.keyboard("j");
    expect(path()).toBe("/inbox/b");
  });

  it("k goes back, and stops at the first email", async () => {
    const user = setup("/inbox/b");

    await user.keyboard("k");
    expect(path()).toBe("/inbox/a");
    await user.keyboard("k");
    expect(path()).toBe("/inbox/a");
  });

  it("j stops at the last email", async () => {
    const user = setup("/inbox/c");

    await user.keyboard("j");
    expect(path()).toBe("/inbox/c");
  });

  it("/ focuses the search box without typing a slash", async () => {
    const user = setup("/inbox");

    await user.keyboard("/");
    expect(screen.getByLabelText("Search")).toHaveFocus();
    expect(screen.getByLabelText("Search")).toHaveValue("");
  });

  it("Esc closes the open email", async () => {
    const user = setup("/inbox/b");

    await user.keyboard("{Escape}");
    expect(path()).toBe("/inbox");
  });

  it("ignores keys while typing in a field", async () => {
    const user = setup("/inbox");

    await user.click(screen.getByLabelText("Search"));
    await user.keyboard("jk");
    expect(path()).toBe("/inbox");
    expect(screen.getByLabelText("Search")).toHaveValue("jk");
  });
});
