import { useEffect, type RefObject } from "react";
import { useNavigate, useParams } from "react-router";
import { shouldIgnoreShortcut } from "@/lib/keys";

// j / k move through the emails on this page, "/" focuses the search box and
// Escape closes the open email.
export function useInboxShortcuts(
  ids: string[],
  searchRef: RefObject<HTMLInputElement | null>,
) {
  const navigate = useNavigate();
  const { id } = useParams();

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (shouldIgnoreShortcut(e)) return;
      const index = id ? ids.indexOf(id) : -1;

      if (e.key === "j" && index < ids.length - 1) {
        navigate(`/inbox/${ids[index + 1]}`);
      } else if (e.key === "k" && index > 0) {
        navigate(`/inbox/${ids[index - 1]}`);
      } else if (e.key === "/") {
        e.preventDefault(); // or the "/" would be typed into the box
        searchRef.current?.focus();
      } else if (e.key === "Escape" && id) {
        navigate("/inbox");
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [ids, id, navigate, searchRef]);

  // Keep the selected email visible when j / k move past the edge of the list.
  useEffect(() => {
    document
      .querySelector('a[aria-current="page"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [id]);
}
