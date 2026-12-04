import { RefreshCw, Search, Sparkles, type LucideIcon } from "lucide-react";
import { Fragment, useId, useState, type KeyboardEvent } from "react";
import { useNavigate } from "react-router";
import { NAV } from "@/components/layout/nav";
import { useModalDialog } from "@/hooks/useModalDialog";
import { useClassifyPending } from "@/hooks/emails";
import { useSyncAction } from "@/hooks/sync";
import { setTheme, THEME_OPTIONS } from "@/lib/theme";
import { cn } from "@/lib/utils";

type Command = {
  id: string;
  group: string;
  label: string;
  icon: LucideIcon;
  hint?: string;
  disabled?: boolean;
  run: () => void;
};

function PaletteBody({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const sync = useSyncAction();
  const classify = useClassifyPending();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();

  const commands: Command[] = [
    ...NAV.map((item) => ({
      id: `go-${item.label.toLowerCase()}`,
      group: "Go to",
      label: item.label,
      icon: item.icon,
      run: () => navigate(item.to),
    })),
    {
      id: "sync",
      group: "Actions",
      label: "Sync now",
      icon: RefreshCw,
      hint: sync.blockedReason ?? (sync.syncing ? "Syncing…" : undefined),
      disabled: Boolean(sync.blockedReason) || sync.syncing,
      run: sync.start,
    },
    {
      id: "classify",
      group: "Actions",
      label: "Classify pending emails",
      icon: Sparkles,
      disabled: classify.isPending,
      run: () => classify.mutate(),
    },
    ...THEME_OPTIONS.map((option) => ({
      id: `theme-${option.value}`,
      group: "Theme",
      label: `Theme: ${option.label}`,
      icon: option.icon,
      run: () => setTheme(option.value),
    })),
  ];

  const needle = query.trim().toLowerCase();
  const visible = commands.filter((c) =>
    c.label.toLowerCase().includes(needle),
  );
  // The list can shrink while typing, so keep the highlight inside it.
  const current = Math.min(active, visible.length - 1);

  function execute(command: Command | undefined) {
    if (!command || command.disabled) return;
    onClose();
    command.run();
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (visible.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((current + 1) % visible.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((current - 1 + visible.length) % visible.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      execute(visible[current]);
    }
  }

  return (
    <div>
      <div className="flex items-center gap-2 border-b px-3">
        <Search className="size-4 text-muted-foreground" aria-hidden />
        <input
          autoFocus
          role="combobox"
          aria-label="Command"
          aria-expanded
          aria-controls={listId}
          aria-activedescendant={
            visible[current] ? `${listId}-${visible[current].id}` : undefined
          }
          placeholder="Type a command or search…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          className="h-11 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
      </div>
      <ul
        id={listId}
        role="listbox"
        aria-label="Commands"
        className="max-h-72 overflow-y-auto p-2"
      >
        {visible.length === 0 && (
          <li
            role="presentation"
            className="px-2 py-6 text-center text-sm text-muted-foreground"
          >
            No matching command
          </li>
        )}
        {visible.map((c, i) => (
          <Fragment key={c.id}>
            {visible[i - 1]?.group !== c.group && (
              <li
                role="presentation"
                className="px-2 pb-1 pt-2 text-xs font-medium text-muted-foreground"
              >
                {c.group}
              </li>
            )}
            <li
              id={`${listId}-${c.id}`}
              role="option"
              aria-selected={i === current}
              aria-disabled={c.disabled}
              onMouseEnter={() => setActive(i)}
              onClick={() => execute(c)}
              className={cn(
                "flex cursor-pointer items-center gap-2 rounded-md px-2 py-2 text-sm",
                i === current && "bg-accent text-accent-foreground",
                c.disabled && "cursor-not-allowed opacity-60",
              )}
            >
              <c.icon className="size-4" aria-hidden />
              <span className="flex-1">{c.label}</span>
              {c.hint && (
                <span className="text-xs text-muted-foreground">{c.hint}</span>
              )}
            </li>
          </Fragment>
        ))}
      </ul>
      <p className="border-t px-3 py-2 text-xs text-muted-foreground">
        ↑↓ to move, Enter to run, Esc to close
      </p>
    </div>
  );
}

export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const ref = useModalDialog(open);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      aria-label="Command palette"
      className="mx-auto mt-[12vh] w-full max-w-lg rounded-xl border bg-card p-0 text-card-foreground shadow-lg backdrop:bg-black/40"
    >
      {/* Only mounted while open, so the search box starts empty every time. */}
      {open && <PaletteBody onClose={onClose} />}
    </dialog>
  );
}
