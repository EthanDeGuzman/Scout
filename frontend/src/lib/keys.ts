// True when a shortcut key should be left alone: the user is typing, holding
// a modifier, or a dialog (like the command palette) is open.
export function shouldIgnoreShortcut(e: KeyboardEvent): boolean {
  if (e.metaKey || e.ctrlKey || e.altKey) return true;
  if (document.querySelector("dialog[open]")) return true;
  const el = e.target;
  return (
    el instanceof HTMLElement &&
    (el.isContentEditable ||
      ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName))
  );
}
