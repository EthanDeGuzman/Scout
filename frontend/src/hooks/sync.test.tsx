import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { describe, expect, it, vi } from "vitest";
import { api, ApiError } from "@/api/client";
import { queryKeys } from "@/api/queryKeys";
import type { SyncStatus } from "@/api/types";
import { useSyncCompletion, useSyncNow, useSyncStatus } from "@/hooks/sync";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), info: vi.fn() } }));

const status = (overrides: Partial<SyncStatus>): SyncStatus => ({
  status: "NEVER",
  lastSyncedAt: null,
  lastError: null,
  lastErrorCode: null,
  ...overrides,
});

async function setup() {
  vi.spyOn(api, "syncStatus").mockResolvedValue(status({ status: "RUNNING" }));
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const invalidate = vi.spyOn(client, "invalidateQueries");
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(
    () => {
      useSyncCompletion();
      return useSyncStatus().data?.status;
    },
    { wrapper },
  );
  // Wait for a render that has seen RUNNING, so the hook remembers it.
  await waitFor(() => expect(result.current).toBe("RUNNING"));
  const finish = async (next: SyncStatus) => {
    await act(async () => {
      client.setQueryData(queryKeys.syncStatus, next);
    });
    await waitFor(() => expect(result.current).toBe(next.status));
  };
  const invalidatedKeys = () =>
    invalidate.mock.calls.map(([filters]) =>
      JSON.stringify((filters as { queryKey: unknown }).queryKey),
    );
  return { finish, invalidatedKeys };
}

const key = (k: readonly unknown[]) => JSON.stringify(k);

describe("useSyncCompletion", () => {
  it("refreshes emails and the dashboard when a sync succeeds", async () => {
    const { finish, invalidatedKeys } = await setup();
    expect(invalidatedKeys()).toEqual([]);

    await finish(
      status({ status: "SUCCESS", lastSyncedAt: "2026-12-01T10:00:00Z" }),
    );

    expect(invalidatedKeys()).toEqual([
      key(queryKeys.emails.all),
      key(queryKeys.dashboard),
    ]);
  });

  it("also refreshes `me` when the sync failed because Outlook needs reconnecting", async () => {
    const { finish, invalidatedKeys } = await setup();

    await finish(
      status({
        status: "FAILED",
        lastError: "Reconnect",
        lastErrorCode: "OUTLOOK_RECONNECT_REQUIRED",
      }),
    );

    expect(invalidatedKeys()).toContain(key(queryKeys.me));
    expect(invalidatedKeys()).toContain(key(queryKeys.emails.all));
  });

  it("leaves `me` alone when the sync failed for another reason", async () => {
    const { finish, invalidatedKeys } = await setup();

    await finish(
      status({
        status: "FAILED",
        lastError: "Boom",
        lastErrorCode: "UPSTREAM_ERROR",
      }),
    );

    expect(invalidatedKeys()).not.toContain(key(queryKeys.me));
  });
});

describe("useSyncNow", () => {
  // POST /sync answers 409 for two different reasons, so only the code tells them apart.
  async function startSyncFailingWith(err: ApiError) {
    vi.mocked(toast.error).mockClear();
    vi.mocked(toast.info).mockClear();
    vi.spyOn(api, "startSync").mockRejectedValue(err);
    const client = new QueryClient({
      defaultOptions: { mutations: { retry: false } },
    });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useSyncNow(), { wrapper });
    await act(async () => {
      result.current.mutate();
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
  }

  it("asks to reconnect Outlook on a 409 OUTLOOK_RECONNECT_REQUIRED", async () => {
    await startSyncFailingWith(
      new ApiError(409, "OUTLOOK_RECONNECT_REQUIRED", "Reconnect", null),
    );
    expect(toast.error).toHaveBeenCalledWith(
      "Outlook needs reconnecting. Reconnect it in Settings.",
    );
    expect(toast.info).not.toHaveBeenCalled();
  });

  it("only informs on a 409 CONFLICT, because a sync is already running", async () => {
    await startSyncFailingWith(
      new ApiError(409, "CONFLICT", "A sync is already running", null),
    );
    expect(toast.info).toHaveBeenCalledWith("A sync is already running");
    expect(toast.error).not.toHaveBeenCalled();
  });
});
