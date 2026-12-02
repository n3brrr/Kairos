import { QueryClient } from "@tanstack/react-query";

/** One place for the cache defaults; tests build their own with no retries. */
export function makeQueryClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}
