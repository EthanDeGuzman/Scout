import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ApiError, errorMessage } from "@/api/client";
import { queryKeys } from "@/api/queryKeys";

declare module "@tanstack/react-query" {
  interface Register {
    mutationMeta: { errorMessage?: string };
  }
}

// Problems every query and mutation can run into, handled once here.
function handleGlobalError(
  client: QueryClient,
  err: unknown,
  queryKey?: readonly unknown[],
) {
  if (!(err instanceof ApiError)) return;
  // The session ended. Re-checking `me` makes AuthGate show the sign-in page.
  // `me` itself is skipped, or its own 401 would trigger another request, forever.
  // `cancelRefetch: false` lets a burst of 401s share one `me` request.
  if (err.status === 401 && queryKey?.[0] !== queryKeys.me[0]) {
    void client.invalidateQueries(
      { queryKey: queryKeys.me },
      { cancelRefetch: false },
    );
  }
  // Microsoft no longer accepts the stored login, so `me` now says NEEDS_RECONNECT.
  if (err.code === "OUTLOOK_RECONNECT_REQUIRED") {
    void client.invalidateQueries(
      { queryKey: queryKeys.me },
      { cancelRefetch: false },
    );
  }
}

// A 4xx answer won't change by asking again. Network errors and 5xx get one more try.
export function shouldRetry(failureCount: number, err: unknown): boolean {
  if (err instanceof ApiError && err.status >= 400 && err.status < 500) {
    return false;
  }
  return failureCount < 1;
}

export function createQueryClient(): QueryClient {
  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      onError: (err, query) => handleGlobalError(client, err, query.queryKey),
    }),
    mutationCache: new MutationCache({
      onError: (err, _vars, _ctx, mutation) => {
        handleGlobalError(client, err, mutation.options.mutationKey);
        const fallback = mutation.meta?.errorMessage;
        if (fallback) toast.error(errorMessage(err, fallback));
      },
    }),
    defaultOptions: {
      queries: { retry: shouldRetry, refetchOnWindowFocus: false },
    },
  });
  return client;
}
