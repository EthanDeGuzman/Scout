import { useEffect, useRef } from "react";

// The ref for a <dialog> that opens and closes with `open`. The browser's own dialog
// traps focus, closes on Escape and dims the page.
export function useModalDialog(open: boolean) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return ref;
}
