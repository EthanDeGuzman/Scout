import { useEffect, type RefObject } from "react";
import { useLocation, useNavigate, useParams } from "react-router";
import { shouldIgnoreShortcut } from "@/lib/shortcuts";

// j / k move through the emails on this page, "/" focuses the search box and
// Escape closes the open email.
export function useInboxShortcuts(
  ids: string[],
  searchRef: RefObject<HTMLInputElement | null>,
) {
  const navigate = useNavigate();
  const { id } = useParams();
  const { search } = useLocation(); // keeps the search, filter and page while you move

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (shouldIgnoreShortcut(e)) return;
      const index = id ? ids.indexOf(id) : -1;

      if (e.key === "j" && index < ids.length - 1) {
        navigate({ pathname: `/inbox/${ids[index + 1]}`, search });
      } else if (e.key === "k" && index > 0) {
        navigate({ pathname: `/inbox/${ids[index - 1]}`, search });
      } else if (e.key === "/") {
        e.preventDefault(); // or the "/" would be typed into the box
        searchRef.current?.focus();
      } else if (e.key === "Escape" && id) {
        navigate({ pathname: "/inbox", search });
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [ids, id, search, navigate, searchRef]);

  // Keep the selected email visible when j / k move past the edge of the list.
  // Only rows in the email list carry data-email-id. (The sidebar's Inbox link is also
  // marked as the current page, so asking for aria-current would find that one first.)
  useEffect(() => {
    if (!id) return;
    [...document.querySelectorAll<HTMLElement>("[data-email-id]")]
      .find((el) => el.dataset.emailId === id)
      ?.scrollIntoView({ block: "nearest" });
  }, [id, ids]);
}
