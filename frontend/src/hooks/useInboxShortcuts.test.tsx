import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import { Route, Routes, useLocation } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { useInboxShortcuts } from "@/hooks/useInboxShortcuts";
import { renderWithProviders } from "@/test/render";

const IDS = ["a", "b", "c"];
const searchRef = createRef<HTMLInputElement>();

function Harness() {
  useInboxShortcuts(IDS, searchRef);
  const { pathname, search } = useLocation();
  return (
    <>
      <input ref={searchRef} aria-label="Search" />
      <p data-testid="path">{pathname}</p>
      <p data-testid="search">{search}</p>
      {/* The sidebar's Inbox link is also "the current page", and comes first in the document. */}
      <a href="/inbox" aria-current="page" data-testid="sidebar-link">
        Inbox
      </a>
      <ul>
        {IDS.map((id) => (
          <li key={id}>
            <a href={`/inbox/${id}`} data-email-id={id}>
              {id}
            </a>
          </li>
        ))}
      </ul>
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
const search = () => screen.getByTestId("search").textContent;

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

  it("keeps the search, filter and page while moving between emails", async () => {
    const user = setup("/inbox/a?q=acme&filter=action&page=2");

    await user.keyboard("j");
    expect(path()).toBe("/inbox/b");
    expect(search()).toBe("?q=acme&filter=action&page=2");
    await user.keyboard("k");
    expect(path()).toBe("/inbox/a");
    expect(search()).toBe("?q=acme&filter=action&page=2");
    await user.keyboard("{Escape}");
    expect(path()).toBe("/inbox");
    expect(search()).toBe("?q=acme&filter=action&page=2");
  });

  it("scrolls the selected email into view, not the sidebar link", async () => {
    const scrolled: string[] = [];
    vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(function (
      this: Element,
    ) {
      scrolled.push((this as HTMLElement).dataset.emailId ?? "other");
    });
    const user = setup("/inbox");

    await user.keyboard("j");
    await user.keyboard("j");

    expect(scrolled).toEqual(["a", "b"]);
  });
});
