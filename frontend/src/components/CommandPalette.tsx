import {
  Briefcase,
  Inbox,
  LayoutDashboard,
  Monitor,
  Moon,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Sun,
} from "lucide-react";
import {
  Fragment,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { useNavigate } from "react-router";
import { useClassifyPending } from "@/hooks/useClassifyPending";
import { useSyncAction } from "@/hooks/useSyncAction";
import { setTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";

type Command = {
  id: string;
  group: string;
  label: string;
  icon: typeof Inbox;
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
    {
      id: "go-dashboard",
      group: "Go to",
      label: "Dashboard",
      icon: LayoutDashboard,
      run: () => navigate("/"),
    },
    {
      id: "go-inbox",
      group: "Go to",
      label: "Inbox",
      icon: Inbox,
      run: () => navigate("/inbox"),
    },
    {
      id: "go-jobs",
      group: "Go to",
      label: "Jobs",
      icon: Briefcase,
      run: () => navigate("/jobs"),
    },
    {
      id: "go-settings",
      group: "Go to",
      label: "Settings",
      icon: Settings,
      run: () => navigate("/settings"),
    },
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
    {
      id: "theme-light",
      group: "Theme",
      label: "Theme: Light",
      icon: Sun,
      run: () => setTheme("light"),
    },
    {
      id: "theme-dark",
      group: "Theme",
      label: "Theme: Dark",
      icon: Moon,
      run: () => setTheme("dark"),
    },
    {
      id: "theme-system",
      group: "Theme",
      label: "Theme: System",
      icon: Monitor,
      run: () => setTheme("system"),
    },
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
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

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
