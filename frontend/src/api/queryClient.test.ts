import { QueryClient, type QueryClient as Client } from "@tanstack/react-query";
import { toast } from "sonner";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/api/client";
import { createQueryClient, shouldRetry } from "@/api/queryClient";
import { queryKeys } from "@/api/queryKeys";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

const apiError = (status: number, code: ApiError["code"]) =>
  new ApiError(status, code, "Nope", null);

// A client whose queries never retry, so a failure is reported at once.
function setup() {
  const client = createQueryClient();
  client.setDefaultOptions({ queries: { retry: false } });
  const invalidate = vi.spyOn(client, "invalidateQueries");
  return { client, invalidate };
}

async function failQuery(
  client: Client,
  key: readonly unknown[],
  err: unknown,
) {
  await client
    .fetchQuery({ queryKey: key, queryFn: () => Promise.reject(err) })
    .catch(() => undefined);
}

const invalidatedMe = (invalidate: { mock: { calls: unknown[][] } }) =>
  invalidate.mock.calls.some(
    ([filters]) =>
      JSON.stringify((filters as { queryKey: unknown }).queryKey) ===
      JSON.stringify(queryKeys.me),
  );

describe("global error handling", () => {
  it("refreshes `me` on a 401 from another query", async () => {
    const { client, invalidate } = setup();

    await failQuery(
      client,
      queryKeys.dashboard,
      apiError(401, "UNAUTHENTICATED"),
    );

    expect(invalidatedMe(invalidate)).toBe(true);
  });

  it("does not refresh `me` on a 401 from `me` itself", async () => {
    const { client, invalidate } = setup();

    await failQuery(client, queryKeys.me, apiError(401, "UNAUTHENTICATED"));

    expect(invalidatedMe(invalidate)).toBe(false);
  });

  it("refreshes `me` when Outlook must be reconnected", async () => {
    const { client, invalidate } = setup();

    await failQuery(
      client,
      queryKeys.dashboard,
      apiError(502, "OUTLOOK_RECONNECT_REQUIRED"),
    );

    expect(invalidatedMe(invalidate)).toBe(true);
  });

  it("ignores other errors", async () => {
    const { client, invalidate } = setup();

    await failQuery(
      client,
      queryKeys.dashboard,
      apiError(500, "INTERNAL_ERROR"),
    );

    expect(invalidate).not.toHaveBeenCalled();
  });

  it("shows meta.errorMessage as a toast when a mutation fails", async () => {
    const { client } = setup();

    await client
      .getMutationCache()
      .build(client, {
        mutationFn: () => Promise.reject(new Error("boom")),
        meta: { errorMessage: "Couldn't save" },
      })
      .execute(undefined)
      .catch(() => undefined);

    expect(toast.error).toHaveBeenCalledWith("Couldn't save");
  });

  it("prefers the server's message in that toast", async () => {
    const { client } = setup();

    await client
      .getMutationCache()
      .build(client, {
        mutationFn: () => Promise.reject(apiError(400, "VALIDATION_ERROR")),
        meta: { errorMessage: "Couldn't save" },
      })
      .execute(undefined)
      .catch(() => undefined);

    expect(toast.error).toHaveBeenCalledWith("Nope");
  });

  it("stays quiet for a mutation with no meta", async () => {
    const { client } = setup();
    vi.mocked(toast.error).mockClear();

    await client
      .getMutationCache()
      .build(client, { mutationFn: () => Promise.reject(new Error("x")) })
      .execute(undefined)
      .catch(() => undefined);

    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe("shouldRetry", () => {
  it("does not retry a 4xx", () => {
    expect(shouldRetry(0, apiError(404, "NOT_FOUND"))).toBe(false);
    expect(shouldRetry(0, apiError(499, "UNKNOWN"))).toBe(false);
  });

  it("retries network errors and 5xx once", () => {
    expect(shouldRetry(0, apiError(0, "NETWORK_ERROR"))).toBe(true);
    expect(shouldRetry(0, apiError(503, "SERVICE_UNAVAILABLE"))).toBe(true);
    expect(shouldRetry(1, apiError(503, "SERVICE_UNAVAILABLE"))).toBe(false);
  });

  it("is what the client uses for queries", () => {
    const client: QueryClient = createQueryClient();
    expect(client.getDefaultOptions().queries?.retry).toBe(shouldRetry);
  });
});
